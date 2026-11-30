'use client';
// Cliente de la base local: manda pedidos al worker y espera la respuesta.
import type { Acciones } from '@/worker/base.worker';

type Params<K extends keyof Acciones> = Parameters<Acciones[K]>[1];
type Resultado<K extends keyof Acciones> = Awaited<ReturnType<Acciones[K]>>;

// Un solo worker por página: la base OPFS admite una sola conexión. Se guarda en globalThis
// para que la recarga en caliente de desarrollo no cree un segundo worker que choque con el primero.
type Pendientes = Map<number, { res: (v: unknown) => void; rej: (e: Error) => void }>;
const g = globalThis as typeof globalThis & {
  __ccWorker?: Worker; __ccPendientes?: Pendientes; __ccSeq?: number; __ccPermiso?: Promise<boolean>;
};
const pendientes: Pendientes = (g.__ccPendientes ??= new Map());

/** Evento que avisa que esta pestaña consiguió la base (porque se cerró la otra). */
export const EVENTO_BASE_LISTA = 'cuentas-claras:base-lista';

/*
 * Solo una pestaña por vez puede usar la base. Se pide un candado del navegador (Web Locks):
 * si otra pestaña lo tiene, se avisa enseguida y esta queda en espera; cuando la otra se cierra,
 * el candado pasa a esta y se dispara EVENTO_BASE_LISTA.
 */
function permiso(): Promise<boolean> {
  if (g.__ccPermiso) return g.__ccPermiso;
  if (typeof navigator === 'undefined' || !navigator.locks) return (g.__ccPermiso = Promise.resolve(true));
  g.__ccPermiso = new Promise<boolean>((resolver) => {
    const retener = () => new Promise<void>(() => {}); // el candado se suelta solo al cerrar la pestaña
    navigator.locks.request('cuentas-claras-base', { ifAvailable: true }, (candado) => {
      if (candado) { resolver(true); return retener(); }
      resolver(false);
      navigator.locks.request('cuentas-claras-base', () => {
        g.__ccPermiso = Promise.resolve(true);
        window.dispatchEvent(new Event(EVENTO_BASE_LISTA));
        return retener();
      });
      return undefined;
    });
  });
  return g.__ccPermiso;
}

function obtenerWorker(): Worker {
  if (g.__ccWorker) return g.__ccWorker;
  const worker = new Worker(new URL('../worker/base.worker.ts', import.meta.url), { type: 'module' });
  g.__ccWorker = worker;
  worker.onmessage = (e: MessageEvent<{ id: number; ok: boolean; res?: unknown; error?: string }>) => {
    const p = pendientes.get(e.data.id);
    if (!p) return;
    pendientes.delete(e.data.id);
    if (e.data.ok) p.res(e.data.res);
    else p.rej(new Error(e.data.error));
  };
  return worker;
}

export async function pedir<K extends keyof Acciones>(accion: K, params?: Params<K>): Promise<Resultado<K>> {
  if (!(await permiso())) throw new Error('OTRA_PESTANA');
  return new Promise<Resultado<K>>((res, rej) => {
    const id = (g.__ccSeq = (g.__ccSeq ?? 0) + 1);
    pendientes.set(id, { res: res as (v: unknown) => void, rej });
    obtenerWorker().postMessage({ id, accion, params });
  });
}
