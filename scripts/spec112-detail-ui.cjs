/* eslint-disable @typescript-eslint/no-require-imports */
// Chromium exercises the real detail page and tab components with controlled action responses.
const { build } = require('esbuild');
const { chromium } = require('playwright');
const path = require('node:path');
const assert = require('node:assert/strict');

async function main() {
  const functions = ['getTratamientoDetalle','getArchivosByConsulta','markTratamientoRevisado','updateTratamientoStage','getTratamientoResumen','createConsultaOnicomicosis','getPagosByTratamiento','getMetodosPagoTratamiento','getDefaultTotalTipo1','createPagoTratamiento','deletePagoTratamiento','updatePagoTratamiento','getEgresosByTratamiento','getEgresoTipos','getEgresoStages','createEgreso','getRecetasByTratamiento','saveRecetaTratamiento','getConsultasByTratamiento'];
  const stubs = {
    '@/app/dashboard/tratamientos/actions': functions.map(f => `export const ${f}=(...args)=>window.action('${f}',...args);`).join('\n'),
    '@/contexts/AuthContext': `const user={id_user:2,id_role:4,id_empresa:1}; export const useAuth=()=>({user,isLoading:false});`,
    '@/contexts/SucursalContext': `export const useSucursal=()=>({selectedId:1});`,
    '@/hooks/useAsyncData': `export const useAsyncData=()=>({data:[]});`,
    '@/app/dashboard/citas/actions': `export const getPodologos=async()=>[];`,
    '@/app/dashboard/sucursales/actions': `export const getSucursalCalendarios=async()=>[];`,
    'next/navigation': `export const useRouter=()=>({push:()=>{},back:()=>{}});`,
    '@/app/dashboard/componentes/CopyButton': `export default function CopyButton(){return null}; export const WhatsAppIcon=()=>null;`,
    '@/app/dashboard/componentes/ConfirmModal': `import React from 'react'; export default function ConfirmModal({onConfirm}){return <button onClick={onConfirm}>Confirmar prueba</button>}`,
    '@/app/dashboard/pacientes/[id]/expediente/componentes/ConsultaModal': `import React from 'react'; export default function ConsultaModal({onSubmit}){return <form onSubmit={onSubmit}><button>Enviar consulta prueba</button></form>}`,
    '@/app/dashboard/pacientes/[id]/expediente/componentes/ConsultaFila': `export default function ConsultaFila(){return null}`,
    './AccordionSolicitud': `export default function Solicitud(){return null}`,
    './EgresoForm': `export default function EgresoForm(){return null}`,
    './EgresoItem': `export default function EgresoItem(){return null}`,
    './ImageSliderModal': `export default function ImageSliderModal(){return null}`,
  };
  const bundle = await build({ stdin: { contents: `import React from 'react'; import {createRoot} from 'react-dom/client'; import Page from './app/dashboard/tratamientos/[id_tratamiento]/page'; const root=createRoot(document.getElementById('root')); window.mount=(id)=>root.render(<Page params={Promise.resolve({id_tratamiento:String(id)})}/>); window.mount(31);`, resolveDir: process.cwd(), loader: 'tsx' }, bundle: true, write: false, platform: 'browser', format: 'iife', jsx: 'automatic', plugins: [{ name: 'stubs', setup(builder) {
    builder.onResolve({ filter: /.*/ }, args => stubs[args.path] ? { path: args.path, namespace: 'fixture' } : null);
    builder.onResolve({ filter: /^@\// }, args => builder.resolve(path.resolve(process.cwd(), args.path.replace(/^@\//, '')), { kind: args.kind, resolveDir: process.cwd() }));
    builder.onLoad({ filter: /.*/, namespace: 'fixture' }, args => ({ contents: stubs[args.path], loader: 'tsx', resolveDir: process.cwd() }));
  } }] });
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(8000);
    page.on('pageerror', error => console.error('Error de interfaz:', error.message));
    await page.setContent('<div id="root"></div>');
    await page.evaluate(() => {
      window.calls = []; window.fail = {}; window.summary = { numConsultas: 0, tienePagoTipo2: false };
      window.action = async (name, ...args) => {
        window.calls.push({ name, args });
        if (window.fail[name]) { window.fail[name]--; throw new Error('fallo controlado'); }
        if (name === 'getTratamientoDetalle') {
          const row = { id_tratamiento: args[0], id_consulta: 1, id_paciente: 1, id_podologo: 2, id_sucursal: 1, id_stage: 1, nombre_paciente: 'PRUEBA SPEC112', nombre_usuario: 'Prueba', nombre_especialista: 'Prueba', created_at: '2026-01-01', new_message: false };
          if (args[0] === 37) return new Promise(resolve => { window.finishOldDetail = () => resolve(row); });
          return row;
        }
        if (name === 'getTratamientoResumen') return { ...window.summary };
        if (name === 'getMetodosPagoTratamiento') return [{ idMetodoPago: 1, descripcion: 'Efectivo' }];
        if (name === 'getDefaultTotalTipo1') return 100;
        if (name === 'createPagoTratamiento') { window.summary.tienePagoTipo2 = true; return { ok: true }; }
        if (name === 'createConsultaOnicomicosis') { window.summary.numConsultas = 6; return { ok: true, id_consulta: 100 }; }
        if (name.startsWith('get')) return [];
        return { ok: true };
      };
    });
    await page.addScriptTag({ content: bundle.outputFiles[0].text });
    await page.getByText('Detalle del Tratamiento #31').waitFor();
    const callCount = name => page.evaluate(n => window.calls.filter(c => c.name === n).length, name);
    for (const name of ['getPagosByTratamiento','getEgresosByTratamiento','getRecetasByTratamiento','getConsultasByTratamiento']) assert.equal(await callCount(name), 0);
    const nav = page.getByRole('navigation', { name: 'Secciones del tratamiento' });
    for (const [tab, action] of [['Pagos','getPagosByTratamiento'],['Egresos','getEgresosByTratamiento'],['Recetas','getRecetasByTratamiento'],['Consultas','getConsultasByTratamiento']]) {
      console.log(`Comprobando ${tab}`);
      await nav.getByRole('button', { name: tab }).click();
      await page.waitForFunction(name => window.calls.some(c => c.name === name), action);
      assert.equal(await callCount(action), 1);
      await nav.getByRole('button', { name: 'Solicitud' }).click();
      await nav.getByRole('button', { name: tab }).click();
      assert.equal(await callCount(action), 1);
    }
    await nav.getByRole('button', { name: 'Pagos' }).click();
    await page.getByRole('button', { name: /Agregar pago/ }).click();
    await nav.getByRole('button', { name: 'Solicitud' }).click();
    await nav.getByRole('button', { name: 'Pagos' }).click();
    assert.equal(await page.getByText('Nuevo pago').count(), 1, 'el formulario debe conservar su estado');
    await page.getByRole('button', { name: 'Guardar pago' }).click();
    await page.getByRole('button', { name: 'Crear consulta' }).waitFor();
    await page.getByRole('button', { name: 'Crear consulta' }).click();
    await page.getByRole('button', { name: 'Enviar consulta prueba' }).click();
    await page.getByRole('button', { name: 'Finalizar' }).waitFor();
    assert.equal(await callCount('createPagoTratamiento'), 1);
    assert.equal(await callCount('createConsultaOnicomicosis'), 1);
    for (const [index, tab, action, message] of [
      [0,'Pagos','getPagosByTratamiento','No se pudieron cargar los pagos'],
      [1,'Egresos','getEgresosByTratamiento','No se pudieron cargar los egresos'],
      [2,'Recetas','getRecetasByTratamiento','No se pudieron cargar las recetas'],
      [3,'Consultas','getConsultasByTratamiento','Error al cargar las consultas'],
    ]) {
      await page.evaluate(({ id, action }) => { window.fail[action] = 1; window.mount(id); }, { id: 32 + index, action });
      await page.getByText(`Detalle del Tratamiento #${32 + index}`).waitFor();
      await nav.getByRole('button', { name: tab }).click();
      await page.getByText(message, { exact: false }).waitFor();
      await page.getByRole('button', { name: 'Reintentar' }).click();
      await page.getByText(message, { exact: false }).waitFor({ state: 'hidden' });
      assert.equal(await page.getByText(/Cargando (pagos|egresos|consultas)/).count(), 0);
    }
    await page.evaluate(() => { window.fail.getTratamientoDetalle = 1; window.mount(36); });
    await page.getByText('No se pudo cargar el tratamiento.', { exact: false }).waitFor();
    await page.getByRole('button', { name: 'Reintentar' }).click();
    await page.getByText('Detalle del Tratamiento #36').waitFor();
    await page.evaluate(() => { window.summary = { numConsultas: 0, tienePagoTipo2: false }; window.mount(39); });
    await page.getByText('Detalle del Tratamiento #39').waitFor();
    await nav.getByRole('button', { name: 'Pagos' }).click();
    await page.getByRole('button', { name: /Agregar pago/ }).click();
    const beforeCreate = await callCount('createPagoTratamiento');
    await page.evaluate(() => { window.fail.getPagosByTratamiento = 1; window.fail.getTratamientoResumen = 1; });
    await page.getByRole('button', { name: 'Guardar pago' }).click();
    const summaryError = page.getByText('No se pudo actualizar el resumen.', { exact: false });
    const paymentError = page.getByText('No se pudieron cargar los pagos', { exact: false });
    await summaryError.waitFor(); await paymentError.waitFor();
    await summaryError.getByRole('button', { name: 'Reintentar' }).click();
    await page.getByRole('button', { name: 'Crear consulta' }).waitFor();
    await paymentError.getByRole('button', { name: 'Reintentar' }).click();
    await paymentError.waitFor({ state: 'hidden' });
    assert.equal(await callCount('createPagoTratamiento'), beforeCreate + 1, 'el reintento no debe repetir el pago');
    await page.evaluate(() => window.mount(37));
    await page.waitForFunction(() => typeof window.finishOldDetail === 'function');
    await page.evaluate(() => window.mount(38));
    await page.getByText('Detalle del Tratamiento #38').waitFor();
    await page.evaluate(() => window.finishOldDetail());
    await page.waitForTimeout(100);
    assert.equal(await page.getByText('Detalle del Tratamiento #37').count(), 0);
    console.log('OK: pestañas diferidas, estado conservado, resumen tras pago y consulta simulados, errores y reintentos, y respuesta tardía de otro tratamiento.');
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
