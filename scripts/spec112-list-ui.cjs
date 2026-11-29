/* eslint-disable @typescript-eslint/no-require-imports */
// Exercises the real list component in Chromium with controlled server-action responses.
const { build } = require('esbuild');
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

async function main() {
  const virtual = {
    '@/contexts/SucursalContext': `import {useSyncExternalStore} from 'react'; export const useSucursal=()=>({selectedId:useSyncExternalStore(cb=>{window.addEventListener('test-branch',cb);return ()=>window.removeEventListener('test-branch',cb)},()=>window.branch)});`,
    '@/contexts/AuthContext': `export const useAuth=()=>({user:{id_role:4}});`,
    './actions': `export const getTratamientos=(branch, specialist, cursor)=>window.testRequest('list',cursor); export const searchTratamientos=(branch,q,specialist,cursor)=>window.testRequest(q,cursor);`,
    './componentes/TratamientoFila': `import React from 'react'; export default function Row({tratamiento}) { return <tr><td>{tratamiento.nombre_paciente}</td></tr> }`,
    '../componentes/SucursalName': `export const SucursalName=()=>null;`,
  };
  const result = await build({
    stdin: { contents: `import React from 'react'; import {createRoot} from 'react-dom/client'; import Page from './app/dashboard/tratamientos/page'; createRoot(document.getElementById('root')).render(<Page />);`, resolveDir: process.cwd(), loader: 'tsx' },
    bundle: true, write: false, platform: 'browser', format: 'iife', jsx: 'automatic',
    plugins: [{ name: 'controlled-actions', setup(builder) {
      builder.onResolve({ filter: /.*/ }, args => virtual[args.path] ? { path: args.path, namespace: 'fixture' } : null);
      builder.onLoad({ filter: /.*/, namespace: 'fixture' }, args => ({ contents: virtual[args.path], loader: 'tsx', resolveDir: process.cwd() }));
    } }],
  });
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.setContent('<div id="root"></div>');
    await page.evaluate(() => {
      window.requests = [];
      window.branch = 1;
      window.testRequest = (query, cursor) => new Promise((resolve, reject) => window.requests.push({ query, cursor, resolve, reject }));
      window.reply = (index, names, more = false) => window.requests[index].resolve({ items: names.map((name, i) => ({ id_tratamiento: index * 100 + i + 1, nombre_paciente: name })), nextCursor: more ? { createdAt: '2026-01-01 12:00:00.000', treatmentId: 1 } : null });
    });
    await page.addScriptTag({ content: result.outputFiles[0].text });
    await page.waitForFunction(() => window.requests.length === 1);
    await page.evaluate(() => window.reply(0, ['Inicial'], true));
    await page.getByText('Inicial').waitFor();
    await page.getByRole('button', { name: 'Cargar más' }).click();
    await page.waitForFunction(() => window.requests.length === 2);
    await page.evaluate(() => window.reply(1, ['Página siguiente']));
    await page.getByText('Página siguiente').waitFor();
    assert.equal(await page.locator('tbody tr').count(), 2);
    const search = page.getByRole('searchbox', { name: 'Buscar tratamientos' });
    await search.fill('anterior'); await search.press('Enter');
    await page.waitForFunction(() => window.requests.length === 3);
    await search.fill('actual'); await search.press('Enter');
    await page.waitForFunction(() => window.requests.length === 4);
    await page.evaluate(() => window.reply(3, ['Resultado actual']));
    await page.getByText('Resultado actual').waitFor();
    await page.evaluate(() => window.reply(2, ['Resultado obsoleto']));
    await page.waitForTimeout(100);
    assert.equal(await page.getByText('Resultado obsoleto').count(), 0);
    await search.fill('');
    await page.waitForFunction(() => window.requests.length === 5);
    await page.evaluate(() => window.requests[4].reject(new Error('fallo de prueba')));
    await page.getByText('No se pudieron cargar los tratamientos.').waitFor();
    await page.getByRole('button', { name: 'Reintentar' }).click();
    await page.waitForFunction(() => window.requests.length === 6);
    await page.evaluate(() => window.reply(5, ['Listado recuperado']));
    await page.getByText('Listado recuperado').waitFor();
    assert.equal(await page.getByText('Cargando…').count(), 0);
    await search.fill('sucursal anterior'); await search.press('Enter');
    await page.waitForFunction(() => window.requests.length === 7);
    await page.evaluate(() => { window.branch = 2; window.dispatchEvent(new Event('test-branch')); });
    await page.waitForFunction(() => window.requests.length === 8);
    await page.evaluate(() => window.reply(7, ['Sucursal nueva'], true));
    await page.getByText('Sucursal nueva').waitFor();
    await page.evaluate(() => window.reply(6, ['Sucursal anterior']));
    await page.waitForTimeout(100);
    assert.equal(await page.getByText('Sucursal anterior').count(), 0);
    assert.equal(await search.inputValue(), '');
    await page.getByRole('button', { name: 'Cargar más' }).click();
    await page.waitForFunction(() => window.requests.length === 9);
    await page.evaluate(() => window.requests[8].reject(new Error('fallo de página posterior')));
    await page.getByText('No se pudieron cargar los tratamientos.').waitFor();
    await page.getByRole('button', { name: 'Reintentar' }).click();
    await page.waitForFunction(() => window.requests.length === 10);
    await page.evaluate(() => window.reply(9, ['Página recuperada']));
    await page.getByText('Página recuperada').waitFor();
    assert.equal(await page.getByText('Sucursal nueva').count(), 1);
    console.log('OK: Cargar más, respuestas invertidas en búsquedas y cambio de sucursal, limpieza y reintento tras rechazo.');
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
