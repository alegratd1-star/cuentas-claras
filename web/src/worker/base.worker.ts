/// <reference lib="webworker" />
// Toda la base vive acá, fuera del hilo de la interfaz. Los datos quedan en el dispositivo (OPFS).
import type sqlite3InitModuleTipo from '@sqlite.org/sqlite-wasm';
import { adaptarOo1, type BaseDatos } from '@/core/db';
import { migrar } from '@/core/esquema';
import { sembrarCategorias } from '@/core/plan-de-cuentas';
import { cargarEjemplo } from '@/core/ejemplo';
import { registrarGasto, ErrorContable } from '@/core/libro';
import { compromisosPendientes, disponibleReal, gastosPorCategoria, movimientos, resumenTarjetas, saldosPorCuenta } from '@/core/panel';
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
    return {
      categoriasGasto: b.todas("SELECT id, nombre, icono FROM cuentas WHERE tipo = 'gasto' AND archivada = 0 ORDER BY nombre"),
      medios: b.todas("SELECT id, nombre, subtipo FROM cuentas WHERE tipo IN ('activo','pasivo') AND archivada = 0 ORDER BY tipo, nombre"),
    };
  },
  movimientos(b: BaseDatos, p: { limite?: number }) {
    return movimientos(b, p?.limite ?? 50);
  },
  registrarGasto(b: BaseDatos, p: Parameters<typeof registrarGasto>[1]) {
    return registrarGasto(b, p);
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
