import "server-only";

import { randomUUID } from "crypto";
import { FacturapiError } from "facturapi";
import db, { ITransactionClient } from "@/database/connection";
import { buildDate } from "@/utils/date_helpper";

export type TreatmentAttemptState = "PREPARED" | "ISSUING" | "UNCERTAIN" | "ISSUED" | "CANCELLATION_PENDING" | "CANCELLED" | "FAILED";

/** Solo un rechazo explícito de validación de timbrado demuestra que no se emitió. */
export function isDefinitiveStampingFailure(error: unknown): boolean {
  return error instanceof FacturapiError && error.status === 400 && error.code === "invoice_stamping_validation_error";
}

const transitions: Record<TreatmentAttemptState, TreatmentAttemptState[]> = {
  PREPARED: ["ISSUING", "FAILED"],
  ISSUING: ["ISSUED", "UNCERTAIN", "FAILED"],
  UNCERTAIN: ["ISSUED", "FAILED"],
  ISSUED: ["CANCELLATION_PENDING", "CANCELLED"],
  CANCELLATION_PENDING: ["ISSUED", "CANCELLED"],
  CANCELLED: [],
  FAILED: [],
};

export interface TreatmentGroup {
  treatmentId: number;
  paymentType: number;
}

/** Debe llamarse dentro de la transacción de cada escritor del grupo. */
export async function lockTreatmentPaymentGroup(tx: ITransactionClient, group: TreatmentGroup): Promise<void> {
  const rows = await tx.queryParams(
    `DECLARE @result int;
     EXEC @result = sys.sp_getapplock @Resource = @resource, @LockMode = 'Exclusive',
       @LockOwner = 'Transaction', @LockTimeout = 10000;
     SELECT @result AS result`,
    { resource: `treatment-invoice:${group.treatmentId}:${group.paymentType}` }
  );
  if (Number(rows[0]?.result) < 0 || rows.length === 0) throw new Error("No se pudo bloquear el grupo de pagos.");
}

/** Comprueba la reserva después de adquirir el bloqueo transaccional del grupo. */
export async function assertTreatmentGroupAvailable(tx: ITransactionClient, group: TreatmentGroup): Promise<void> {
  const rows = await tx.queryParams(
    `SELECT TOP (1) state FROM [BILLING].[treatment_invoice_attempts]
      WHERE id_tratamiento = @treatmentId AND id_tratamiento_pago_tipo = @paymentType
        AND reservation_active = 1`, { ...group }
  );
  if (rows.length) throw new Error("El cobro está bloqueado por un intento de facturación.");
}

export async function assertTreatmentPaymentMutable(tx: ITransactionClient, paymentId: number): Promise<void> {
  const rows = await tx.queryParams(
    `SELECT status, facturado, uuid_cfdi FROM [dbo].[Tratamiento_onicomicosis_pagos]
      WHERE id_tratamiento_pago = @paymentId`, { paymentId }
  );
  const row = rows[0];
  if (!row || !row.status || row.facturado || String(row.uuid_cfdi ?? "").trim()) {
    throw new Error("El pago está inactivo o vinculado a un CFDI y no puede modificarse.");
  }
}

export interface ReserveTreatmentInput extends TreatmentGroup {
  companyId: number;
  branchId: number;
  orgUid: string;
  mode: "test" | "live";
  providerReference: string;
}

/** Captura el cobro bajo el mismo bloqueo que deberán respetar sus escritores. */
export async function reserveTreatmentInvoice(input: ReserveTreatmentInput) {
  return db.transaction(async (tx) => {
    await lockTreatmentPaymentGroup(tx, input);
    await assertTreatmentGroupAvailable(tx, input);
    const rows = await tx.queryParams(
      `SELECT p.id_tratamiento_pago, p.total, p.idMetodoPago, p.referencia,
              p.facturado, p.uuid_cfdi, mp.clave AS payment_form,
              mp.descripcion AS payment_form_label, tt.total AS expected_total,
              SUM(p.total) OVER () AS group_total
         FROM dbo.Tratamiento_onicomicosis_pagos p
         JOIN dbo.Tratamiento_onicomicosis t ON t.id_tratamiento = p.id_tratamiento
         JOIN dbo.consultas c ON c.id_consulta = t.id_consulta
         JOIN dbo.Tratamiento_pagos_tipos tt ON tt.id_tratamiento_pago_tipo = p.id_tratamiento_pago_tipo
         LEFT JOIN dbo.MetodosPagos mp ON mp.idMetodoPago = p.idMetodoPago
        WHERE p.id_tratamiento = @treatmentId AND p.id_tratamiento_pago_tipo = @paymentType
          AND p.status = 1 AND c.id_empresa = @companyId AND c.id_sucursal = @branchId
          AND c.deleted_at IS NULL AND ISNULL(c.cancelada, 0) = 0
        ORDER BY p.total DESC, p.id_tratamiento_pago ASC`, { ...input }
    );
    if (!rows.length || rows.some((p) => p.facturado || String(p.uuid_cfdi ?? "").trim() || !p.payment_form) ||
        !(Number(rows[0].expected_total) > 0) || Number(rows[0].group_total) < Number(rows[0].expected_total)) {
      throw new Error("El cobro no está disponible para facturación.");
    }
    const attemptId = randomUUID();
    const now = buildDate(new Date());
    await tx.queryParams(
      `INSERT INTO BILLING.treatment_invoice_attempts
       (attempt_id, id_empresa, id_tratamiento, id_tratamiento_pago_tipo, org_uid, mode, state,
        reservation_active, provider_reference, total, payment_form, created_at, updated_at)
       VALUES (@attemptId, @companyId, @treatmentId, @paymentType, @orgUid, @mode, 'PREPARED',
        1, @providerReference, @total, @paymentForm, @now, @now)`,
      { ...input, attemptId, total: Number(rows[0].group_total), paymentForm: rows[0].payment_form, now }
    );
    for (const row of rows) {
      await tx.queryParams(
        `INSERT INTO BILLING.treatment_invoice_attempt_payments
         (attempt_id, id_tratamiento_pago, total, idMetodoPago, referencia)
         VALUES (@attemptId, @paymentId, @total, @methodId, @reference)`,
        { attemptId, paymentId: row.id_tratamiento_pago, total: Number(row.total), methodId: row.idMetodoPago, reference: row.referencia }
      );
    }
    return { attemptId, total: Number(rows[0].group_total), payment_form: String(rows[0].payment_form),
      payment_form_label: String(rows[0].payment_form_label), payment_ids: rows.map((row) => Number(row.id_tratamiento_pago)) };
  }, { serializable: true });
}

/** La actualización condicional evita sobrescribir una transición concurrente. */
export async function transitionTreatmentAttempt(
  tx: ITransactionClient, attemptId: string, from: TreatmentAttemptState, to: TreatmentAttemptState,
  provider: { facturapiId?: string; uuid?: string } = {}
): Promise<void> {
  if (!transitions[from].includes(to)) throw new Error(`Transición de facturación inválida: ${from} → ${to}.`);
  const rows = await tx.queryParams(
    `UPDATE BILLING.treatment_invoice_attempts
        SET state = @to, reservation_active = @active, updated_at = @now,
            facturapi_id = COALESCE(@facturapiId, facturapi_id), uuid_cfdi = COALESCE(@uuid, uuid_cfdi)
      OUTPUT inserted.attempt_id
      WHERE attempt_id = @attemptId AND state = @from`,
    { attemptId, from, to, active: to !== "FAILED" && to !== "CANCELLED", now: buildDate(new Date()),
      facturapiId: provider.facturapiId ?? null, uuid: provider.uuid ?? null }
  );
  if (rows.length !== 1) throw new Error("El estado del intento cambió o el intento no existe.");
}
