'use client';
// Cliente de la base local: manda pedidos al worker y espera la respuesta.
import type { Acciones } from '@/worker/base.worker';

type Params<K extends keyof Acciones> = Parameters<Acciones[K]>[1];
type Resultado<K extends keyof Acciones> = ReturnType<Acciones[K]>;

// Un solo worker por página: la base OPFS admite una sola conexión. Se guarda en globalThis
// para que la recarga en caliente de desarrollo no cree un segundo worker que choque con el primero.
type Pendientes = Map<number, { res: (v: unknown) => void; rej: (e: Error) => void }>;
const g = globalThis as typeof globalThis & { __ccWorker?: Worker; __ccPendientes?: Pendientes; __ccSeq?: number };
const pendientes: Pendientes = (g.__ccPendientes ??= new Map());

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

export function pedir<K extends keyof Acciones>(accion: K, params?: Params<K>): Promise<Resultado<K>> {
  return new Promise((res, rej) => {
    const id = (g.__ccSeq = (g.__ccSeq ?? 0) + 1);
    pendientes.set(id, { res: res as (v: unknown) => void, rej });
    obtenerWorker().postMessage({ id, accion, params });
  });
}
