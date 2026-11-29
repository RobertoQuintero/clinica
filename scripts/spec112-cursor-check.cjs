// Read-only SQL Server check of the actual cursor predicate and ordering.
const fs = require('node:fs');
const sql = require('mssql');

async function main() {
  const source = fs.readFileSync('app/dashboard/tratamientos/actions.ts', 'utf8');
  const queries = ['getTratamientos', 'searchTratamientos'].map(name => {
    const start = source.indexOf(`export async function ${name}(`);
    const end = source.indexOf('ORDER BY t.[created_at] DESC, t.[id_tratamiento] DESC', start);
    const section = source.slice(start, end);
    const predicate = section.slice(section.lastIndexOf('AND (@cursor_id IS NULL OR'));
    if (!predicate.startsWith('AND (@cursor_id IS NULL OR')) throw new Error(`Predicado ausente: ${name}`);
    return predicate;
  });
  if (queries[0] !== queries[1]) throw new Error('Los predicados difieren');
  const pool = await sql.connect({ server: process.env.DB_HOST, database: process.env.DB_NAME, user: process.env.DB_USERNAME, password: process.env.DB_PASSWORD, options: { encrypt: false, trustServerCertificate: true, cryptoCredentialsDetails: { minVersion: 'TLSv1' } } });
  try {
    const seen = [];
    let cursor = null;
    for (;;) {
      const request = pool.request().input('cursor_id', sql.Int, cursor?.id ?? null).input('cursor_date', sql.VarChar(23), cursor?.date ?? null);
      const rows = (await request.query(`WITH numbers AS (SELECT TOP (40) ROW_NUMBER() OVER (ORDER BY (SELECT NULL)) AS n FROM sys.all_objects),
        t AS (SELECT CONVERT(int, n) AS id_tratamiento, CASE WHEN n <= 7 THEN CAST(NULL AS datetime) WHEN n <= 30 THEN CAST('2026-01-01T12:00:00.003' AS datetime) ELSE CAST('2026-01-02T12:00:00.007' AS datetime) END AS created_at FROM numbers)
        SELECT TOP 16 t.id_tratamiento, COALESCE(CONVERT(varchar(23), t.created_at, 121), 'null') AS cursor_created_at FROM t WHERE 1=1 ${queries[0]}
        ORDER BY t.[created_at] DESC, t.[id_tratamiento] DESC`)).recordset;
      const page = rows.slice(0, 15);
      seen.push(...page.map(row => row.id_tratamiento));
      if (rows.length <= 15) break;
      const last = page.at(-1);
      cursor = { id: last.id_tratamiento, date: last.cursor_created_at };
    }
    const expected = Array.from({ length: 40 }, (_, i) => 40 - i);
    if (JSON.stringify(seen) !== JSON.stringify(expected)) throw new Error(`Recorrido incorrecto: ${JSON.stringify(seen)}`);
    console.log('OK: 40 filas, tres páginas, fechas iguales y nulas; sin omisiones ni duplicados.');
  } finally { await pool.close(); }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
