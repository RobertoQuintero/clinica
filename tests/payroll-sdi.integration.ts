import test from "node:test";
import assert from "node:assert/strict";
import sql from "mssql";
import { INSERT_HISTORICAL_SDI_SQL } from "../lib/payroll/sdiSql";
import { calculateSdi } from "../lib/payroll/sdiCalculation";

test("historical SDI is persisted with its frozen inputs and reused on retry", async () => {
  const pool = await sql.connect({
    server: process.env.DB_HOST!, database: process.env.DB_NAME!,
    user: process.env.DB_USERNAME!, password: process.env.DB_PASSWORD!,
    options: { encrypt: false, trustServerCertificate: true, cryptoCredentialsDetails: { minVersion: "TLSv1" } },
  });
  const tx = new sql.Transaction(pool);
  await tx.begin();
  try {
    const candidate = await new sql.Request(tx).query(`
      SELECT TOP (1) pe.id_period_employee, pe.salario_diario,
             CONVERT(char(10), e.fecha_ingreso, 23) AS fecha_ingreso,
             CONVERT(char(10), p.fecha_fin, 23) AS fecha_fin
        FROM payroll.period_employees pe WITH (UPDLOCK, HOLDLOCK)
        JOIN payroll.periods p ON p.id_period = pe.id_period
        JOIN RH.empleados e ON e.id_empleado = pe.id_empleado
        LEFT JOIN payroll.period_employee_sdi s ON s.id_period_employee = pe.id_period_employee
        OUTER APPLY (SELECT TOP (1) sbc.sdi_manual FROM RH.employee_sbc sbc
          WHERE sbc.id_empleado = pe.id_empleado AND sbc.vigente_desde <= p.fecha_fin
          ORDER BY sbc.vigente_desde DESC) vigente
       WHERE pe.tipo_nomina = 'F' AND s.id_period_employee IS NULL
         AND pe.salario_diario > 0 AND e.fecha_ingreso <= p.fecha_fin
         AND vigente.sdi_manual IS NULL
       ORDER BY pe.id_period_employee`);
    assert.equal(candidate.recordset.length, 1, "No fiscal historical row without an SDI snapshot is available");
    const row = candidate.recordset[0];
    const insert = new sql.Request(tx);
    insert.input("id_period_employee", sql.Int, row.id_period_employee);
    await insert.query(INSERT_HISTORICAL_SDI_SQL);

    const read = async () => {
      const request = new sql.Request(tx);
      request.input("id_period_employee", sql.Int, row.id_period_employee);
      return (await request.query(`SELECT estado, motivo, salario_diario_integrado, dias_vacaciones, origen
        FROM payroll.period_employee_sdi WHERE id_period_employee = @id_period_employee`)).recordset[0];
    };
    const saved = await read();
    const expected = calculateSdi(Number(row.salario_diario), row.fecha_ingreso, row.fecha_fin);
    assert.equal(expected.ok, true);
    if (expected.ok) {
      assert.equal(saved.estado, "C");
      assert.equal(saved.origen, "timbrado");
      assert.equal(Number(saved.salario_diario_integrado), expected.salarioDiarioIntegrado);
      assert.equal(saved.dias_vacaciones, expected.diasVacaciones);
    }
    // A retry reads the same snapshot rather than calculating it again.
    assert.deepEqual(await read(), saved);
  } finally {
    await tx.rollback();
    await pool.close();
  }
});

test("manual SDI uses the latest effective SBC and remains frozen until regenerated", async (t) => {
  const pool = await sql.connect({
    server: process.env.DB_HOST!, database: process.env.DB_NAME!,
    user: process.env.DB_USERNAME!, password: process.env.DB_PASSWORD!,
    options: { encrypt: false, trustServerCertificate: true, cryptoCredentialsDetails: { minVersion: "TLSv1" } },
  });
  const tx = new sql.Transaction(pool);
  await tx.begin();
  try {
    const candidate = await new sql.Request(tx).query(`
      SELECT TOP (1) pe.id_period_employee, latest.id_employee_sbc, older.id_employee_sbc AS older_id
        FROM payroll.period_employees pe WITH (UPDLOCK, HOLDLOCK)
        JOIN payroll.periods p ON p.id_period = pe.id_period
        JOIN RH.empleados e ON e.id_empleado = pe.id_empleado
        CROSS APPLY (SELECT TOP (1) s.id_employee_sbc, s.vigente_desde FROM RH.employee_sbc s
          WHERE s.id_empleado = pe.id_empleado AND s.vigente_desde <= p.fecha_fin
          ORDER BY s.vigente_desde DESC) latest
        CROSS APPLY (SELECT TOP (1) s.id_employee_sbc FROM RH.employee_sbc s
          WHERE s.id_empleado = pe.id_empleado AND s.vigente_desde < latest.vigente_desde
          ORDER BY s.vigente_desde DESC) older
       WHERE pe.tipo_nomina = 'F' AND pe.salario_diario > 0 AND e.fecha_ingreso <= p.fecha_fin
       ORDER BY pe.id_period_employee`);
    if (!candidate.recordset.length) {
      t.skip("No fiscal row with two effective SBC records is available");
      return;
    }
    const row = candidate.recordset[0];
    const request = () => new sql.Request(tx).input("id", sql.Int, row.id_period_employee)
      .input("latest", sql.Int, row.id_employee_sbc).input("older", sql.Int, row.older_id);
    await request().query(`DELETE FROM payroll.period_employee_sdi WHERE id_period_employee = @id;
      UPDATE RH.employee_sbc SET sdi_manual = 111.11 WHERE id_employee_sbc = @older;
      UPDATE RH.employee_sbc SET sdi_manual = 222.22 WHERE id_employee_sbc = @latest;`);
    const insert = async () => new sql.Request(tx).input("id_period_employee", sql.Int, row.id_period_employee).query(INSERT_HISTORICAL_SDI_SQL);
    const read = async () => (await request().query(`SELECT estado, origen, salario_diario_integrado, fecha_referencia,
      antiguedad_anios, dias_vacaciones, dias_aguinaldo, porcentaje_prima_vacacional, factor_integracion
      FROM payroll.period_employee_sdi WHERE id_period_employee = @id`)).recordset[0];
    await insert();
    const saved = await read();
    assert.equal(saved.estado, "C");
    assert.equal(saved.origen, "manual");
    assert.equal(Number(saved.salario_diario_integrado), 222.22);
    assert.ok(saved.fecha_referencia);
    for (const field of ["antiguedad_anios", "dias_vacaciones", "dias_aguinaldo", "porcentaje_prima_vacacional", "factor_integracion"]) {
      assert.equal(saved[field], null);
    }
    await request().query("UPDATE RH.employee_sbc SET sdi_manual = NULL WHERE id_employee_sbc = @latest");
    assert.deepEqual(await read(), saved);
    await request().query("DELETE FROM payroll.period_employee_sdi WHERE id_period_employee = @id");
    await insert();
    const regenerated = await read();
    assert.equal(regenerated.origen, "timbrado");
    assert.equal(regenerated.estado, "C");
  } finally {
    await tx.rollback();
    await pool.close();
  }
});
