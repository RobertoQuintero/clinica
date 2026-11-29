import test, { mock } from "node:test";
import assert from "node:assert/strict";
import sql from "mssql";
import db from "../database/connection";
import { getOrgClient, getOrgClientForStoredMode } from "../lib/billing/facturapiClient";
import { getOrganizationByUid } from "../lib/billing/organizationsRepository";

// These fixtures are disposable test records, never production data.
const uid = "6a8f774a737bfce2b9286303";
const customer = "6af385d677785570eb588871";
const treatmentId = 30;
let providerMode: "real" | "pending" | "failed" = "real";
let reference = "";
mock.module("@/lib/auth/session", { namedExports: { requireBillingAccess: async () => ({ id_empresa: 1, id_user: 2 }) } });
mock.module("next/cache", { namedExports: { revalidatePath: () => {} } });
mock.module("@/lib/billing/facturapiClient", { namedExports: {
  getOrgClient,
  getOrgClientForStoredMode: async (org: string, company: number, live: boolean) => {
    const client = await getOrgClientForStoredMode(org, company, live);
    if (providerMode !== "real") {
      client.invoices.create = async (payload: any) => {
        reference = payload.external_id;
        return { id: "spec111-simulated-pending", status: "pending", uuid: null, livemode: false, external_id: reference } as any;
      };
      client.invoices.retrieve = async () => ({ id: "spec111-simulated-pending", status: providerMode === "failed" ? "failed" : "pending", uuid: null, livemode: false, external_id: reference } as any);
    }
    return client;
  },
} });

test("acción de timbrado: rechazo real y resultado pendiente simulado", async () => {
  assert.equal(process.env.SPEC111_TEST_DATABASE, "yes", "Use exclusivamente la base de pruebas.");
  const organization = await getOrganizationByUid(db, uid, 1);
  assert.ok(organization && !organization.is_live, "El emisor debe estar en modo Test.");
  const rows = await db.queryParams("SELECT id_tratamiento_pago_tipo FROM dbo.Tratamiento_onicomicosis_pagos WHERE id_tratamiento_pago = 70 AND id_tratamiento = @treatmentId AND status = 1", { treatmentId });
  assert.equal(rows.length, 1);
  const source = Number(rows[0].id_tratamiento_pago_tipo) === 1 ? "tratamiento_revision" : "tratamiento";
  const { createBillableInvoiceAction, reconcileTreatmentInvoiceAction } = await import("../app/dashboard/facturacion/[id]/pending/actions");
  const input = { source, source_id: treatmentId, customer_id: customer, description: "PRUEBA SPEC111 acción completa", use: "G03" };
  try {
    providerMode = "real";
    const rejected = await createBillableInvoiceAction(uid, 1, input);
    assert.equal(rejected.ok, false);
    let attempts = await db.queryParams("SELECT TOP 1 attempt_id, state, reservation_active FROM BILLING.treatment_invoice_attempts WHERE id_tratamiento = @treatmentId ORDER BY created_at DESC", { treatmentId });
    assert.equal(attempts[0].state, "FAILED");
    assert.equal(Number(attempts[0].reservation_active), 0);
    console.log(`Rechazo real registrado en FAILED: ${attempts[0].attempt_id}`);

    providerMode = "pending";
    const pending = await createBillableInvoiceAction(uid, 1, { ...input, use: "S01" });
    assert.equal(pending.ok, false);
    attempts = await db.queryParams("SELECT TOP 1 attempt_id, state, reservation_active, facturapi_id FROM BILLING.treatment_invoice_attempts WHERE id_tratamiento = @treatmentId ORDER BY created_at DESC", { treatmentId });
    const attempt = attempts[0];
    assert.equal(attempt.state, "UNCERTAIN");
    assert.equal(Number(attempt.reservation_active), 1);
    assert.equal(attempt.facturapi_id, "spec111-simulated-pending");
    const query = await reconcileTreatmentInvoiceAction(uid, attempt.attempt_id);
    assert.ok(query.ok);
    assert.equal(query.data.state, "UNCERTAIN");
    providerMode = "failed";
    const failed = await reconcileTreatmentInvoiceAction(uid, attempt.attempt_id);
    assert.ok(failed.ok);
    assert.equal(failed.data.state, "FAILED");
    const final = await db.queryParams("SELECT state, reservation_active FROM BILLING.treatment_invoice_attempts WHERE attempt_id = @attemptId", { attemptId: attempt.attempt_id });
    assert.equal(final[0].state, "FAILED");
    assert.equal(Number(final[0].reservation_active), 0);
    console.log(`Pendiente y conciliación simulados: ${attempt.attempt_id}`);
  } finally {
    await (sql as unknown as { close(): Promise<void> }).close();
  }
});
