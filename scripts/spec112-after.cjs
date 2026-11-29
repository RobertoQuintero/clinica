// Read-only comparison: node --env-file=.env.local scripts/spec112-after.cjs
const fs = require('node:fs');
const sql = require('mssql');

async function main() {
  const source = fs.readFileSync('app/dashboard/tratamientos/actions.ts', 'utf8');
  function extract(name) {
    const section = source.indexOf(`export async function ${name}(`);
    const start = source.indexOf('`SELECT', section);
    const end = source.indexOf('`', start + 1);
    if (section < 0 || start < 0 || end < 0) throw new Error(`Consulta no encontrada: ${name}`);
    return source.slice(start + 1, end).replaceAll('${especialistaFilter}', '').replaceAll('${branchPlaceholders}', '@sucursal0');
  }
  const pool = await sql.connect({ server: process.env.DB_HOST, database: process.env.DB_NAME, user: process.env.DB_USERNAME, password: process.env.DB_PASSWORD, options: { encrypt: false, trustServerCertificate: true, cryptoCredentialsDetails: { minVersion: 'TLSv1' } } });
  try {
    const metadata = (await pool.request().query(`SELECT ty.name AS data_type, col.max_length, col.scale, col.is_nullable
      FROM CentroPodologico.sys.columns col JOIN CentroPodologico.sys.types ty ON col.user_type_id = ty.user_type_id
      WHERE col.object_id = OBJECT_ID('CentroPodologico.dbo.Tratamiento_onicomicosis') AND col.name = 'created_at';
      SELECT COUNT_BIG(*) AS total, COUNT_BIG(created_at) AS non_null, COUNT_BIG(*) - COUNT_BIG(created_at) AS nulls FROM CentroPodologico.dbo.Tratamiento_onicomicosis;
      SELECT TOP 1 c.id_empresa, c.id_sucursal, COUNT_BIG(*) AS treatments
      FROM CentroPodologico.dbo.Tratamiento_onicomicosis t JOIN CentroPodologico.dbo.consultas c ON c.id_consulta = t.id_consulta
      GROUP BY c.id_empresa, c.id_sucursal ORDER BY COUNT_BIG(*) DESC;`)).recordsets;
    const context = metadata[2][0];
    if (!context) throw new Error('No hay tratamientos para medir');
    const selected = (await pool.request().input('company', sql.Int, context.id_empresa).input('branch', sql.Int, context.id_sucursal).query(`SELECT TOP 1 t.id_tratamiento, COUNT_BIG(c2.id_consulta) AS consultations
      FROM CentroPodologico.dbo.Tratamiento_onicomicosis t JOIN CentroPodologico.dbo.consultas c ON c.id_consulta = t.id_consulta
      LEFT JOIN CentroPodologico.dbo.consultas c2 ON c2.id_tratamiento = t.id_tratamiento
      WHERE c.id_empresa = @company AND c.id_sucursal = @branch GROUP BY t.id_tratamiento ORDER BY COUNT_BIG(c2.id_consulta) DESC`)).recordset[0];
    const directory = 'audits/spec112-after';
    fs.mkdirSync(directory, { recursive: true });
    const results = [];
    for (const name of ['getTratamientos', 'searchTratamientos', 'getConsultasByTratamiento', 'getTratamientoResumen', 'hasPagoTipo2']) {
      const request = pool.request();
      request.input('id_empresa', sql.Int, context.id_empresa).input('id_sucursal', sql.Int, context.id_sucursal)
        .input('sucursal0', sql.Int, context.id_sucursal).input('id_tratamiento', sql.Int, selected.id_tratamiento)
        .input('q', sql.NVarChar(sql.MAX), 'an').input('cursor_id', sql.Int, null).input('cursor_date', sql.VarChar(23), null);
      const messages = [];
      request.on('info', message => messages.push(message.message));
      const start = performance.now();
      const result = await request.query(`SET STATISTICS IO ON; SET STATISTICS TIME ON; SET STATISTICS XML ON; ${extract(name)}; SET STATISTICS XML OFF; SET STATISTICS TIME OFF; SET STATISTICS IO OFF;`);
      const elapsedMs = performance.now() - start;
      const rows = result.recordsets[0];
      const plan = result.recordsets.slice(1).flat().map(row => Object.values(row)[0]).find(value => typeof value === 'string' && value.includes('ShowPlanXML'));
      if (plan) fs.writeFileSync(`${directory}/${name}.sqlplan`, plan);
      results.push({ name, elapsedMs: Math.round(elapsedMs * 100) / 100, rows: rows.length, jsonBytes: Buffer.byteLength(JSON.stringify(rows), 'utf8'), statistics: messages, planSaved: Boolean(plan) });
    }
    const report = { measuredAt: new Date().toISOString(), conditions: 'Una ejecución por consulta, caché sin limpiar; búsqueda an; sin filtro de especialista; una sucursal y primera página. Tiempo incluye red y transferencia. JSON UTF-8 aproximado de filas SQL, no tamaño HTTP; incluye cursor interno y hasta 16 filas. El resumen y la comprobación de pago se miden por separado; no incluyen autorización.', metadata: metadata[0][0], counts: metadata[1][0], contextTreatments: context.treatments, maxConsultations: selected.consultations, results };
    fs.writeFileSync(`${directory}/results.json`, JSON.stringify(report, null, 2) + '\n');
    console.log(JSON.stringify(report, null, 2));
  } finally { await pool.close(); }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
