import test from "node:test";
import assert from "node:assert/strict";
import { FacturapiError } from "facturapi";
import { assertTreatmentGroupAvailable, assertTreatmentPaymentMutable, isDefinitiveStampingFailure, transitionTreatmentAttempt, type TreatmentAttemptState } from "../lib/billing/treatmentInvoiceAttempts";
import type { ITransactionClient } from "../database/connection";

const mockClient = (query: (sql: string, params: Record<string, unknown>) => Promise<unknown[]>): ITransactionClient =>
  ({ queryParams: query } as ITransactionClient);

test("solo las transiciones terminales liberan la reserva", async () => {
  const cases: [TreatmentAttemptState, TreatmentAttemptState, boolean][] = [
    ["PREPARED", "ISSUING", true], ["ISSUING", "UNCERTAIN", true],
    ["UNCERTAIN", "ISSUED", true], ["ISSUED", "CANCELLATION_PENDING", true],
    ["CANCELLATION_PENDING", "CANCELLED", false], ["UNCERTAIN", "FAILED", false],
  ];
  for (const [from, to, active] of cases) {
    let received: Record<string, unknown> | undefined;
    await transitionTreatmentAttempt(mockClient(async (_sql, params) => { received = params; return [{ attempt_id: "id" }]; }), "id", from, to);
    assert.equal(received?.active, active);
    assert.equal(received?.from, from);
    assert.equal(received?.to, to);
  }
});

test("no se libera un intento incierto sin transición autorizada ni se pisa otro estado", async () => {
  let calls = 0;
  const tx = mockClient(async () => { calls++; return []; });
  await assert.rejects(() => transitionTreatmentAttempt(tx, "id", "UNCERTAIN", "CANCELLED"), /inválida/);
  assert.equal(calls, 0);
  await assert.rejects(() => transitionTreatmentAttempt(tx, "id", "UNCERTAIN", "ISSUED"), /cambió/);
});

test("una reserva y las marcas históricas impiden modificar pagos", async () => {
  await assert.rejects(() => assertTreatmentGroupAvailable(mockClient(async () => [{ state: "UNCERTAIN" }]), { treatmentId: 1, paymentType: 2 }), /bloqueado/);
  for (const row of [undefined, { status: 0 }, { status: 1, facturado: 1 }, { status: 1, uuid_cfdi: "uuid" }]) {
    await assert.rejects(() => assertTreatmentPaymentMutable(mockClient(async () => row ? [row] : []), 1), /no puede modificarse/);
  }
  await assertTreatmentPaymentMutable(mockClient(async () => [{ status: 1, facturado: 0, uuid_cfdi: " " }]), 1);
});

test("un fallo de persistencia se propaga y no se presenta como éxito", async () => {
  await assert.rejects(() => transitionTreatmentAttempt({ queryParams: async () => { throw new Error("persistencia"); } }, "id", "ISSUING", "ISSUED"), /persistencia/);
});

test("solo el rechazo explícito de validación de timbrado permite liberar", () => {
  const error = (status: number, code: string) => new FacturapiError({ message: "prueba", status, code });
  assert.equal(isDefinitiveStampingFailure(error(400, "invoice_stamping_validation_error")), true);
  assert.equal(isDefinitiveStampingFailure(error(500, "invoice_stamping_validation_error")), false);
  assert.equal(isDefinitiveStampingFailure(error(400, "stamping_in_progress")), false);
  assert.equal(isDefinitiveStampingFailure(new Error("timeout")), false);
  assert.equal(isDefinitiveStampingFailure({ status: 400, code: "invoice_stamping_validation_error" }), false);
});
