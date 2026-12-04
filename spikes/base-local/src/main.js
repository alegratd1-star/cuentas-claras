import { generar, OP_MALA } from './datos.js';
import * as dexie from './dexie.js';

const worker = new Worker(new URL('./sqlite.worker.js', import.meta.url), { type: 'module' });
let seq = 0;
const pendientes = new Map();
worker.onmessage = (e) => {
  const p = pendientes.get(e.data.id);
  pendientes.delete(e.data.id);
  if (e.data.ok) p.res(e.data.res); else p.rej(new Error(e.data.error));
};
const sqlite = (cmd, datos) => new Promise((res, rej) => {
  const id = ++seq;
  pendientes.set(id, { res, rej });
  worker.postMessage({ id, cmd, datos });
});

const $ = (s) => document.querySelector(s);
const ms = (v) => (typeof v === 'number' && !Number.isInteger(v) ? v.toFixed(1) + ' ms' : v);
const FILAS = [
  ['carga', 'Carga inicial (todas las operaciones)'],
  ['invarianteResultado', 'Operación desbalanceada'],
  ['registrarUna', 'Registrar 1 gasto (con control)'],
  ['saldos', 'Saldos por cuenta'],
  ['gastosMes', 'Gastos por categoría (octubre 2026)'],
  ['conciliacion200', '200 búsquedas de conciliación'],
  ['candidatos', 'Candidatos encontrados'],
];
const fmtC = (c) => (c ? `${c.operaciones} op · ${c.asientos} asientos · suma ${c.sumaTotal}` : '—');
function pintar(a, b) {
  $('#tabla tbody').innerHTML =
    FILAS.map(([k, n]) => `<tr><td>${n}</td><td>${ms(a?.[k] ?? '—')}</td><td>${ms(b?.[k] ?? '—')}</td></tr>`).join('') +
    `<tr><td>Datos guardados</td><td>${fmtC(a?.conteo)}</td><td>${fmtC(b?.conteo)}</td></tr>`;
}

$('#correr').onclick = async () => {
  try {
    const n = +$('#n').value;
    const datos = { ...generar(n), opMala: OP_MALA };
    $('#estado').textContent = `Corriendo SQLite-WASM con ${n} operaciones…`;
    const a = await sqlite('correr', datos);
    pintar(a, null);
    $('#estado').textContent = `Corriendo IndexedDB con ${n} operaciones…`;
    const b = await dexie.correr(datos);
    pintar(a, b);
    const iguales = JSON.stringify(a.saldos_datos) === JSON.stringify(b.saldos_datos) &&
      JSON.stringify(a.gastosMes_datos) === JSON.stringify(b.gastosMes_datos) && a.candidatos === b.candidatos;
    $('#estado').textContent = `Listo (${n} operaciones). Resultados idénticos entre motores: ${iguales ? 'sí' : 'NO'}.`;
    const est = navigator.storage?.estimate ? await navigator.storage.estimate() : null;
    window.__resultado = { n, iguales, sqlite: a, indexeddb: b, almacenamientoUsadoMB: est && +(est.usage / 1048576).toFixed(1), navegador: navigator.userAgent };
    $('#out').textContent = JSON.stringify(window.__resultado, null, 1);
  } catch (err) {
    $('#estado').textContent = 'Error: ' + err.message;
    window.__error = err.message;
  }
};

$('#contar').onclick = async () => {
  $('#estado').textContent = 'Contando lo guardado…';
  const a = await sqlite('contar');
  const b = await dexie.contar();
  pintar({ conteo: a }, { conteo: b });
  $('#estado').textContent = 'Conteo de los datos que siguen guardados después de recargar.';
  window.__conteo = { a, b };
};
