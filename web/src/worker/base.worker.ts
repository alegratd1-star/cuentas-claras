/// <reference lib="webworker" />
// Toda la base vive acá, fuera del hilo de la interfaz. Los datos quedan en el dispositivo (OPFS).
import type sqlite3InitModuleTipo from '@sqlite.org/sqlite-wasm';
import { adaptarOo1, type BaseDatos } from '@/core/db';
import { migrar } from '@/core/esquema';
import { sembrarCategorias } from '@/core/plan-de-cuentas';
import { cargarEjemplo } from '@/core/ejemplo';
import {
  anularOperacion, borrarCompromiso, crearCompromiso, ErrorContable, pagarCompromiso, registrarCompraEnCuotas,
  registrarGasto, registrarIngreso, registrarTransferencia,
} from '@/core/libro';
import { altaCuenta, reiniciar, type DatosAlta } from '@/core/alta';
import { compromisosPendientes, disponibleReal, gastosPorCategoria, movimientos, resumenTarjetas, saldosPorCuenta } from '@/core/panel';
import { deudaTotal } from '@/core/tarjetas';
import { sumarDias, type FechaISO } from '@/core/fechas';

let db: BaseDatos | undefined;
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
  let pool;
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
  db = adaptarOo1(new pool.OpfsSAHPoolDb('/cuentas-claras.sqlite3') as never);
  migrar(db);
  sembrarCategorias(db);
  return db;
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
  /** Saldos de cada cuenta; en tarjetas, la deuda total (con cuotas futuras). */
  cuentas(b: BaseDatos, p: { hoy: FechaISO }) {
    return saldosPorCuenta(b, p.hoy).map((c) => ({ ...c, saldo: c.subtipo === 'tarjeta' ? deudaTotal(b, c.id) : c.saldo }));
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
  reiniciar(b: BaseDatos) {
    reiniciar(b);
    return true;
  },
};

export type Acciones = typeof acciones;

self.onmessage = async (e: MessageEvent<{ id: number; accion: keyof Acciones; params?: unknown }>) => {
  const { id, accion, params } = e.data;
  try {
    const b = await abrir();
    const fn = acciones[accion] as (b: BaseDatos, p?: unknown) => unknown;
    self.postMessage({ id, ok: true, res: fn(b, params) });
  } catch (err) {
    const mensaje = err instanceof Error ? err.message : String(err);
    const zod = err && typeof err === 'object' && 'issues' in err ? (err as { issues: { message: string }[] }).issues[0]?.message : undefined;
    self.postMessage({ id, ok: false, error: zod ?? mensaje, contable: err instanceof ErrorContable });
  }
};
