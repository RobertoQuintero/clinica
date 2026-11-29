import test from "node:test";
import assert from "node:assert/strict";
import sql from "mssql";
import { lockTreatmentPaymentGroup } from "../lib/billing/treatmentInvoiceAttempts";

test("el bloqueo de grupo serializa dos transacciones y libera al terminar", async () => {
  assert.equal(process.env.SPEC111_TEST_DATABASE, "yes", "Use solo una base de pruebas y establezca SPEC111_TEST_DATABASE=yes");
  const pool = await sql.connect({ server: process.env.DB_HOST!, database: process.env.DB_NAME!, user: process.env.DB_USERNAME!, password: process.env.DB_PASSWORD!, options: { encrypt: false, trustServerCertificate: true, cryptoCredentialsDetails: { minVersion: "TLSv1" } } });
  const first = new sql.Transaction(pool);
  const second = new sql.Transaction(pool);
  let firstOpen = false;
  let secondOpen = false;
  try {
    await first.begin(); firstOpen = true;
    await second.begin(); secondOpen = true;
    const client = (transaction: sql.Transaction) => ({ queryParams: async (query: string, params: Record<string, unknown>) => {
      const request = new sql.Request(transaction);
      for (const [key, value] of Object.entries(params)) request.input(key, value);
      return (await request.query(query)).recordset;
    } });
    // Identificador sintético: sp_getapplock no necesita filas ni modifica datos.
    const group = { treatmentId: -111111, paymentType: 111 };
    await lockTreatmentPaymentGroup(client(first), group);
    const waiting = lockTreatmentPaymentGroup(client(second), group);
    assert.equal(await Promise.race([waiting.then(() => false), new Promise<boolean>((resolve) => setTimeout(() => resolve(true), 500))]), true);
    await first.rollback(); firstOpen = false;
    await waiting;
    await second.rollback(); secondOpen = false;
  } finally {
    if (firstOpen) await first.rollback();
    if (secondOpen) await second.rollback();
    await pool.close();
  }
});
