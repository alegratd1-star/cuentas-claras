/// <reference lib="webworker" />
// Toda la base vive acá, fuera del hilo de la interfaz. Los datos quedan en el dispositivo (OPFS).
import type sqlite3InitModuleTipo from '@sqlite.org/sqlite-wasm';
import { adaptarOo1, type BaseDatos } from '@/core/db';
import { migrar } from '@/core/esquema';
import { sembrarCategorias } from '@/core/plan-de-cuentas';
import { cargarEjemplo } from '@/core/ejemplo';
import {
  anularOperacion, archivarCuenta, borrarCompromiso, crearCompromiso, editarCuenta, ErrorContable, pagarCompromiso,
  registrarCompraEnCuotas, registrarGasto, registrarIngreso, registrarTransferencia,
} from '@/core/libro';
import { altaCuenta, cargarCuotasEnCurso, reiniciar, type DatosAlta } from '@/core/alta';
import { compromisosPendientes, disponibleReal, gastosPorCategoria, movimientos, resumenTarjetas, saldosPorCuenta } from '@/core/panel';
import { deudaTotal } from '@/core/tarjetas';
import { movimientosCSV } from '@/core/exportar';
import { guardarCategoria, LETRAS, semaforo, type Letra } from '@/core/monotributo';
import { responder } from '@/core/asistente';
import { sumarDias, type FechaISO } from '@/core/fechas';

const ARCHIVO = '/cuentas-claras.sqlite3';

type Sqlite3 = Awaited<ReturnType<typeof sqlite3InitModuleTipo>>;
type Pool = Awaited<ReturnType<Sqlite3['installOpfsSAHPoolVfs']>>;
type DbCruda = InstanceType<Pool['OpfsSAHPoolDb']>;

let db: BaseDatos | undefined;
let cruda: DbCruda | undefined;
let pool: Pool | undefined;
let abriendo: Promise<BaseDatos> | undefined;

// Varios pedidos pueden llegar juntos al arrancar: todos esperan la MISMA apertura.
function abrir(): Promise<BaseDatos> {
  abriendo ??= abrirUnaVez().catch((e) => { abriendo = undefined; throw e; });
  return abriendo;
}

async function abrirUnaVez(): Promise<BaseDatos> {
  if (db) return db;
  // SQLite se sirve desde /public (ver scripts/copiar-sqlite.mjs) y se carga sin pasar por el empaquetador.
  const url = '/sqlite-wasm/index.mjs';
  const mod = (await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ url)) as { default: typeof sqlite3InitModuleTipo };
  const sqlite3 = await mod.default();
  // OPFS permite una sola conexión. Al recargar, la página anterior tarda un instante en soltarla:
  // se reintenta unos segundos antes de concluir que hay otra pestaña abierta.
  for (let intento = 0; ; intento++) {
    try {
      pool = await sqlite3.installOpfsSAHPoolVfs({ name: 'cuentas-claras' });
      break;
    } catch (e) {
      if (intento >= 12) {
        console.warn('No se pudo abrir la base local', e);
        throw new Error('OTRA_PESTANA');
      }
      await new Promise((r) => setTimeout(r, 250 * Math.min(intento + 1, 4)));
    }
  }
  return conectar();
}

function conectar(): BaseDatos {
  cruda = new pool!.OpfsSAHPoolDb(ARCHIVO);
  db = adaptarOo1(cruda as never);
  migrar(db);
  sembrarCategorias(db);
  return db;
}

/** Reemplaza la base por una copia de seguridad. Si la copia no sirve, vuelve a la que había. */
async function restaurar(bytes: Uint8Array): Promise<boolean> {
  const cabecera = new TextDecoder().decode(bytes.slice(0, 15));
  if (cabecera !== 'SQLite format 3') throw new Error('Ese archivo no es una copia de seguridad de Cuentas Claras');
  const anterior = pool!.exportFile(ARCHIVO);
  const probar = async (datos: Uint8Array) => {
    cruda?.close();
    await pool!.importDb(ARCHIVO, datos);
    const b = conectar();
    const ok = b.una<{ n: number }>("SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name IN ('operaciones','asientos','cuentas')")!.n === 3;
    if (!ok) throw new Error('Ese archivo no es una copia de seguridad de Cuentas Claras');
    const suma = b.una<{ s: number | null }>('SELECT SUM(importe) AS s FROM asientos')?.s ?? 0;
    if (suma !== 0) throw new Error('La copia está dañada: los asientos no cuadran');
  };
  try {
    await probar(bytes);
    return true;
  } catch (e) {
    await probar(anterior);
    throw e;
  }
}

type Item = { id: string; nombre: string; icono: string | null; subtipo: string | null };
export type CompromisoPendiente = {
  id: string; nombre: string; importe: number; vence: string; icono: string | null;
  recurrencia: string | null; categoria_id: string | null; cuenta_pago_id: string | null;
};

const acciones = {
  estado(b: BaseDatos) {
    const n = b.una<{ n: number }>("SELECT COUNT(*) AS n FROM cuentas WHERE tipo IN ('activo','pasivo')")!.n;
    return { vacia: n === 0 };
  },
  cargarEjemplo(b: BaseDatos) {
    b.transaccion(() => cargarEjemplo(b));
    return true;
  },
  panel(b: BaseDatos, p: { hoy: FechaISO; dias: number }) {
    const horizonte = sumarDias(p.hoy, p.dias);
    const mesDesde = p.hoy.slice(0, 8) + '01';
    return {
      disponible: disponibleReal(b, p.hoy, horizonte),
      tarjetas: resumenTarjetas(b, p.hoy),
      gastosMes: gastosPorCategoria(b, mesDesde, p.hoy),
      proximos: compromisosPendientes(b).slice(0, 5),
      saldos: saldosPorCuenta(b, p.hoy),
      monotributo: semaforo(b, p.hoy),
    };
  },
  catalogo(b: BaseDatos) {
    const cuentas = b.todas<Item>("SELECT id, nombre, icono, subtipo FROM cuentas WHERE tipo IN ('activo','pasivo') AND archivada = 0 AND moneda = 'ARS' ORDER BY tipo, nombre");
    return {
      categoriasGasto: b.todas<Item>("SELECT id, nombre, icono, subtipo FROM cuentas WHERE tipo = 'gasto' AND archivada = 0 ORDER BY nombre"),
      categoriasIngreso: b.todas<Item>("SELECT id, nombre, icono, subtipo FROM cuentas WHERE tipo = 'ingreso' AND archivada = 0 ORDER BY nombre"),
      medios: cuentas,
      liquidas: cuentas.filter((c) => c.subtipo !== 'tarjeta'),
      tarjetas: cuentas.filter((c) => c.subtipo === 'tarjeta'),
    };
  },
  /** Saldos de cada cuenta; en tarjetas, la deuda total (con cuotas futuras). Incluye las archivadas. */
  cuentas(b: BaseDatos, p: { hoy: FechaISO }) {
    const activas = saldosPorCuenta(b, p.hoy).map((c) => ({ ...c, saldo: c.subtipo === 'tarjeta' ? deudaTotal(b, c.id) : c.saldo }));
    const archivadas = b.todas<{ id: string; nombre: string; subtipo: string | null; icono: string | null }>(
      "SELECT id, nombre, subtipo, icono FROM cuentas WHERE tipo IN ('activo','pasivo') AND archivada = 1 ORDER BY nombre");
    return { activas, archivadas };
  },
  movimientos(b: BaseDatos, p: { limite?: number }) {
    return movimientos(b, p?.limite ?? 200);
  },
  compromisos(b: BaseDatos) {
    return b.todas<CompromisoPendiente>(
      "SELECT id, nombre, importe, vence, icono, recurrencia, categoria_id, cuenta_pago_id FROM compromisos WHERE estado = 'pendiente' ORDER BY vence");
  },
  altaCuenta(b: BaseDatos, p: { datos: DatosAlta; hoy: FechaISO }) {
    return altaCuenta(b, p.datos, p.hoy);
  },
  editarCuenta(b: BaseDatos, p: { id: string; nombre: string; cierre_dia: number | null; vencimiento_dia: number | null }) {
    editarCuenta(b, p.id, p);
    return true;
  },
  archivarCuenta(b: BaseDatos, p: { id: string; archivar: boolean }) {
    archivarCuenta(b, p.id, p.archivar);
    return true;
  },
  cargarCuotasEnCurso(b: BaseDatos, p: { datos: Parameters<typeof cargarCuotasEnCurso>[1]; hoy: FechaISO }) {
    return cargarCuotasEnCurso(b, p.datos, p.hoy);
  },
  registrarGasto(b: BaseDatos, p: Parameters<typeof registrarGasto>[1]) {
    return registrarGasto(b, p);
  },
  registrarIngreso(b: BaseDatos, p: Parameters<typeof registrarIngreso>[1]) {
    return registrarIngreso(b, p);
  },
  registrarTransferencia(b: BaseDatos, p: Parameters<typeof registrarTransferencia>[1]) {
    return registrarTransferencia(b, p);
  },
  registrarCompraEnCuotas(b: BaseDatos, p: Parameters<typeof registrarCompraEnCuotas>[1]) {
    return registrarCompraEnCuotas(b, p);
  },
  anularOperacion(b: BaseDatos, p: { id: string }) {
    anularOperacion(b, p.id);
    return true;
  },
  crearCompromiso(b: BaseDatos, p: Parameters<typeof crearCompromiso>[1]) {
    return crearCompromiso(b, p);
  },
  pagarCompromiso(b: BaseDatos, p: { id: string; fecha: FechaISO; cuentaId: string; importe?: number }) {
    return pagarCompromiso(b, p.id, { fecha: p.fecha, cuentaId: p.cuentaId, importe: p.importe });
  },
  borrarCompromiso(b: BaseDatos, p: { id: string }) {
    borrarCompromiso(b, p.id);
    return true;
  },
  monotributo(b: BaseDatos, p: { hoy: FechaISO }) {
    return { ...semaforo(b, p.hoy), letras: LETRAS };
  },
  guardarCategoriaMonotributo(b: BaseDatos, p: { letra: Letra | null }) {
    guardarCategoria(b, p.letra);
    return true;
  },
  preguntar(b: BaseDatos, p: { pregunta: string; hoy: FechaISO }) {
    return responder(b, p.pregunta, p.hoy);
  },
  exportarCSV(b: BaseDatos, p: { desde: FechaISO; hasta: FechaISO }) {
    return movimientosCSV(b, p.desde, p.hasta);
  },
  exportarBase() {
    return pool!.exportFile(ARCHIVO);
  },
  reiniciar(b: BaseDatos) {
    reiniciar(b);
    return true;
  },
};

/** Acciones asíncronas: reemplazan la base entera. */
const accionesAsync = {
  importarBase(_b: BaseDatos, p: { bytes: Uint8Array }) {
    return restaurar(p.bytes);
  },
};

export type Acciones = typeof acciones & typeof accionesAsync;

self.onmessage = async (e: MessageEvent<{ id: number; accion: keyof Acciones; params?: unknown }>) => {
  const { id, accion, params } = e.data;
  try {
    await abrir();
    const b = db!; // siempre la conexión actual (restaurar una copia la reemplaza)
    const fn = ({ ...acciones, ...accionesAsync })[accion] as (b: BaseDatos, p?: unknown) => unknown;
    self.postMessage({ id, ok: true, res: await fn(b, params) });
  } catch (err) {
    const mensaje = err instanceof Error ? err.message : String(err);
    const zod = err && typeof err === 'object' && 'issues' in err ? (err as { issues: { message: string }[] }).issues[0]?.message : undefined;
    self.postMessage({ id, ok: false, error: zod ?? mensaje, contable: err instanceof ErrorContable });
  }
};
