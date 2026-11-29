"use server";

/**
 * Server actions de la pestaña "Por facturar" (spec 34): listado de cobros de
 * consultas y tratamientos totalmente pagados y aún no facturados, y su
 * timbrado como CFDI de ingreso de un solo concepto por operación.
 *
 * El SQL del dominio clínico vive en `lib/billing/billableOperations.ts` (lo
 * comparte con `../invoices/actions.ts`, que lo usa para revertir el
 * estampado al cancelar); aquí solo la orquestación de la pestaña.
 */

import { revalidatePath } from "next/cache";
import type { Invoice, Product } from "facturapi";
import { InvoiceStatus } from "facturapi";
import { randomUUID } from "crypto";

import db from "@/database/connection";
import { ActionResult } from "@/app/actions/auth";
import { requireBillingAccess } from "@/lib/auth/session";
import { getOrgClient, getOrgClientForStoredMode } from "@/lib/billing/facturapiClient";
import { toUserMessage } from "@/lib/billing/errors";
import { CreateBillableInvoiceSchema } from "@/lib/billing/schemas";
import { getOrganizationByUid, writeAuditEntry } from "@/lib/billing/organizationsRepository";
import {
  listBillableOperations,
  resolveBillableOperation,
  markOperationInvoiced,
  markReservedTreatmentPaymentsInvoiced,
  clearReservedTreatmentInvoice,
  TREATMENT_PAYMENT_TYPE_BY_SOURCE,
} from "@/lib/billing/billableOperations";
import { isDefinitiveStampingFailure, reserveTreatmentInvoice, transitionTreatmentAttempt } from "@/lib/billing/treatmentInvoiceAttempts";
import { IBillableOperation } from "@/interfaces/organization";

/**
 * Confirma que `uid` pertenece a `idEmpresa` antes de tocar Facturapi o el
 * dominio clínico — mismo chequeo duplicado en cada `actions.ts` de pestaña
 * (ver nota en `../customize/actions.ts` sobre por qué no está compartido).
 */
async function assertOwnedOrganization(uid: string, idEmpresa: number) {
  const organization = await getOrganizationByUid(db, uid, idEmpresa);
  if (!organization) {
    throw new Error("Organización no encontrada en la base de datos");
  }
  return organization;
}

export interface PendingTreatmentAttempt {
  attempt_id: string;
  id_tratamiento: number;
  id_tratamiento_pago_tipo: number;
  state: string;
  mode: string;
  total: number;
  created_at: string;
}

export async function listPendingTreatmentAttemptsAction(uid: string, branchId: number): Promise<ActionResult<PendingTreatmentAttempt[]>> {
  try {
    const { id_empresa } = await requireBillingAccess();
    await assertOwnedOrganization(uid, id_empresa);
    const rows = await db.queryParams(
      `SELECT a.attempt_id, a.id_tratamiento, a.id_tratamiento_pago_tipo, a.state, a.mode, a.total,
              CONVERT(varchar(19), a.created_at, 120) AS created_at
         FROM BILLING.treatment_invoice_attempts a
         JOIN dbo.Tratamiento_onicomicosis t ON t.id_tratamiento = a.id_tratamiento
         JOIN dbo.consultas c ON c.id_consulta = t.id_consulta
        WHERE a.id_empresa = @id_empresa AND a.org_uid = @uid AND c.id_empresa = @id_empresa
          AND c.id_sucursal = @branchId AND a.reservation_active = 1
          AND a.state IN ('PREPARED', 'ISSUING', 'UNCERTAIN', 'CANCELLATION_PENDING')
        ORDER BY a.created_at DESC`, { id_empresa, uid, branchId }
    );
    return { ok: true, data: rows as PendingTreatmentAttempt[] };
  } catch (err) { return { ok: false, message: toUserMessage(err) }; }
}

/** Consulta el intento original sin repetir la emisión. */
export async function reconcileTreatmentInvoiceAction(uid: string, attemptId: string): Promise<ActionResult<{ state: string }>> {
  try {
    const { id_empresa, id_user } = await requireBillingAccess();
    await assertOwnedOrganization(uid, id_empresa);
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(attemptId)) throw new Error("Intento inválido");
    const rows = await db.queryParams(
      `SELECT state, mode, provider_reference, facturapi_id FROM BILLING.treatment_invoice_attempts
        WHERE attempt_id = @attemptId AND id_empresa = @id_empresa AND org_uid = @uid`, { attemptId, id_empresa, uid }
    );
    if (!rows.length) throw new Error("Intento no encontrado");
    const attempt = rows[0];
    if (!["ISSUING", "UNCERTAIN", "CANCELLATION_PENDING"].includes(attempt.state)) return { ok: true, data: { state: attempt.state } };
    const client = await getOrgClientForStoredMode(uid, id_empresa, attempt.mode === "live");
    let invoice: Invoice | undefined;
    if (attempt.facturapi_id) invoice = await client.invoices.retrieve(attempt.facturapi_id);
    else {
      for (let page = 1; page <= 100; page++) {
        const result = await client.invoices.list({ page, limit: 100 });
        const matches = result.data.filter((item) => item.external_id === attempt.provider_reference);
        if (matches.length > 1 || (matches.length && invoice)) throw new Error("Hay varios CFDI para la referencia del intento.");
        if (matches.length) invoice = matches[0];
        if (page >= result.total_pages) break;
        if (page === 100) return { ok: true, data: { state: attempt.state } };
      }
    }
    if (!invoice || invoice.external_id !== attempt.provider_reference || invoice.livemode !== (attempt.mode === "live")) return { ok: true, data: { state: attempt.state } };
    let state: string = attempt.state;
    await db.transaction(async (tx) => {
      if (attempt.state === "CANCELLATION_PENDING") {
        if (invoice!.status === InvoiceStatus.CANCELED) {
          await clearReservedTreatmentInvoice(tx, attemptId, invoice!.uuid);
          await transitionTreatmentAttempt(tx, attemptId, "CANCELLATION_PENDING", "CANCELLED");
          state = "CANCELLED";
        }
      } else if (invoice!.status === InvoiceStatus.FAILED && !invoice!.uuid) {
        await transitionTreatmentAttempt(tx, attemptId, attempt.state, "FAILED", { facturapiId: invoice!.id });
        state = "FAILED";
      } else if ((invoice!.status === InvoiceStatus.VALID || invoice!.status === InvoiceStatus.CANCELED) && invoice!.uuid) {
        await markReservedTreatmentPaymentsInvoiced(tx, attemptId, invoice!.uuid);
        await transitionTreatmentAttempt(tx, attemptId, attempt.state, "ISSUED", { facturapiId: invoice!.id, uuid: invoice!.uuid });
        state = "ISSUED";
        if (invoice!.status === InvoiceStatus.CANCELED) {
          await clearReservedTreatmentInvoice(tx, attemptId, invoice!.uuid);
          await transitionTreatmentAttempt(tx, attemptId, "ISSUED", "CANCELLED");
          state = "CANCELLED";
        }
      }
      if (state !== attempt.state) await writeAuditEntry(tx, { id_empresa, id_user, action: "invoice.reconcile", org_uid: uid, target_id: attemptId, mode: attempt.mode, detail: JSON.stringify({ state }) });
    });
    revalidatePath(`/dashboard/facturacion/${uid}/pending`);
    return { ok: true, data: { state } };
  } catch (err) { return { ok: false, message: toUserMessage(err) }; }
}

// ---------------------------------------------------------------------------
// Listado
// ---------------------------------------------------------------------------

/**
 * Filtros que manda el cliente. `id_sucursal` sale de `SucursalContext`
 * (estado de cliente), igual que `getSaleProducts(id_sucursal)` en
 * `../../ventas/actions.ts` — no se valida contra las sucursales del usuario
 * porque hoy ningún listado de este tipo en el repo lo hace; `id_empresa` (del
 * JWT vía `requireBillingAccess`) es el límite de tenant real.
 */
export interface IBillableOperationsQuery {
  id_sucursal: number;
  date_from?: string | null;
  date_to?: string | null;
  id_podologo?: number | null;
  search?: string | null;
}

export async function getBillableOperationsAction(
  uid: string,
  filters: IBillableOperationsQuery
): Promise<ActionResult<IBillableOperation[]>> {
  try {
    const { id_empresa } = await requireBillingAccess();
    await assertOwnedOrganization(uid, id_empresa);

    const operations = await listBillableOperations({ id_empresa, ...filters });
    return { ok: true, data: operations };
  } catch (err) {
    return { ok: false, message: toUserMessage(err) };
  }
}

// ---------------------------------------------------------------------------
// Timbrado
// ---------------------------------------------------------------------------

/**
 * Facturapi rechaza `items[0].price` cuando `product` es el `id` de un producto
 * del catálogo — con un `id`, el precio y la descripción son los que ya tiene
 * guardado ese producto, no se pueden sobreescribir a su lado. Para facturar el
 * total real de la operación (que no es el precio de catálogo del producto por
 * defecto) hay que mandar el renglón como un producto **inline**: mismo
 * `product_key`/`unit_key`/`taxes` que el producto configurado en Personalizar,
 * pero con el cobro como precio con impuestos incluidos y descripción propia.
 */
function toFacturapiBillablePayload(input: {
  customerId: string;
  description: string;
  use: string;
  defaultProduct: Product;
  price: number;
  paymentForm: string;
}): Record<string, unknown> {
  return {
    customer: input.customerId,
    items: [
      {
        quantity: 1,
        product: {
          description: input.description,
          product_key: input.defaultProduct.product_key,
          unit_key: input.defaultProduct.unit_key,
          price: input.price,
          // El importe del cobro ya es el total pagado por el paciente.
          tax_included: true,
          taxes: input.defaultProduct.taxes,
        },
      },
    ],
    payment_form: input.paymentForm,
    payment_method: "PUE",
    use: input.use,
  };
}

/**
 * Timbra un CFDI de ingreso de un solo concepto por el cobro de una operación
 * (consulta o tratamiento) totalmente pagada y no facturada.
 *
 * `idSucursal` viaja como parámetro aparte del payload validado — mismo
 * criterio que `orgId` en `../products/actions.ts` — porque sale de
 * `SucursalContext`, no de datos capturados en el modal.
 *
 * El importe, la forma de pago y el producto **nunca** llegan del cliente:
 * `resolveBillableOperation` los recalcula contra la base de datos en este
 * mismo instante, cerrando la ventana entre el render de la lista y el clic.
 */
export async function createBillableInvoiceAction(
  uid: string,
  idSucursal: number,
  input: unknown
): Promise<ActionResult<Invoice>> {
  try {
    const { id_empresa, id_user } = await requireBillingAccess();

    const parsed = CreateBillableInvoiceSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, message: parsed.error.issues[0]?.message ?? "Datos inválidos" };
    }
    const data = parsed.data;

    const organization = await assertOwnedOrganization(uid, id_empresa);
    if (!organization.default_product_id) {
      return {
        ok: false,
        message: "Configura un producto por defecto en la pestaña Personalizar antes de facturar cobros",
      };
    }

    await getOrgClient(uid, id_empresa);
    const client = await getOrgClientForStoredMode(uid, id_empresa, Boolean(organization.is_live));
    const defaultProduct = await client.products.retrieve(organization.default_product_id);
    const providerReference = randomUUID();
    const reservation = data.source === "consulta" ? null : await reserveTreatmentInvoice({
      treatmentId: data.source_id, paymentType: TREATMENT_PAYMENT_TYPE_BY_SOURCE[data.source],
      companyId: id_empresa, branchId: idSucursal, orgUid: uid,
      mode: organization.is_live ? "live" : "test", providerReference,
    });
    const resolved = reservation ?? await resolveBillableOperation(data.source, data.source_id, id_empresa, idSucursal);
    if (!resolved) return { ok: false, message: "Este cobro ya no está pendiente de facturar" };

    const payload = toFacturapiBillablePayload({
        customerId: data.customer_id,
        description: data.description,
        use: data.use,
        defaultProduct,
        price: resolved.total,
        paymentForm: resolved.payment_form,
      });
    if (reservation) {
      payload.external_id = providerReference;
      payload.idempotency_key = providerReference;
      await db.transaction((tx) => transitionTreatmentAttempt(tx, reservation.attemptId, "PREPARED", "ISSUING"));
    }
    let invoice: Invoice;
    try {
      invoice = await client.invoices.create(payload);
    } catch (error) {
      if (reservation) {
        // Solo la validación de timbrado rechazada de forma explícita libera la reserva.
        const state = isDefinitiveStampingFailure(error) ? "FAILED" : "UNCERTAIN";
        try { await db.transaction((tx) => transitionTreatmentAttempt(tx, reservation.attemptId, "ISSUING", state)); }
        catch (stateError) { console.error("[billing] No se pudo registrar la incertidumbre", stateError); }
      }
      throw error;
    }

    if (reservation && (invoice.status !== InvoiceStatus.VALID || !invoice.uuid)) {
      await db.transaction((tx) => transitionTreatmentAttempt(tx, reservation.attemptId, "ISSUING", "UNCERTAIN", { facturapiId: invoice.id }));
      return { ok: false, message: "El resultado del timbrado está pendiente. Consulta el intento antes de volver a facturar." };
    }

    await db.transaction(async (tx) => {
      if (reservation) {
        await markReservedTreatmentPaymentsInvoiced(tx, reservation.attemptId, invoice.uuid);
        await transitionTreatmentAttempt(tx, reservation.attemptId, "ISSUING", "ISSUED", { facturapiId: invoice.id, uuid: invoice.uuid });
      } else {
        await markOperationInvoiced(tx, data.source, data.source_id, invoice.uuid);
      }
      await writeAuditEntry(tx, {
        id_empresa,
        id_user,
        action: "invoice.create",
        org_uid: uid,
        target_id: String(invoice.folio_number),
        mode: organization.is_live ? "live" : "test",
        detail: JSON.stringify({ source: data.source, source_id: data.source_id }),
      });
    });

    revalidatePath(`/dashboard/facturacion/${uid}/pending`);
    revalidatePath(`/dashboard/facturacion/${uid}/invoices`);
    return { ok: true, data: invoice };
  } catch (err) {
    return { ok: false, message: toUserMessage(err) };
  }
}
