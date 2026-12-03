'use client';
import { useEffect, useRef, useState } from 'react';
import { pedir } from '@/lib/base';
import type { Acciones } from '@/worker/base.worker';

export type Catalogo = ReturnType<Acciones['catalogo']>;

export const CAMPO = 'w-full rounded-xl border border-linea bg-superficie px-3 py-3 text-base';
export const BOTON = 'min-h-11 rounded-xl bg-tinta px-4 font-semibold text-papel disabled:opacity-60';
export const BOTON_2 = 'min-h-11 rounded-xl border border-linea bg-superficie px-4 font-semibold';

export function Tarjeta({ titulo, accion, children }: { titulo?: string; accion?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="my-3 rounded-[18px] border border-linea bg-superficie p-4 shadow-[0_1px_2px_rgba(20,52,43,.06),0_4px_14px_rgba(20,52,43,.06)]">
      {(titulo || accion) && (
        <div className="mb-2.5 flex items-center justify-between gap-2">
          {/* Sin ::first-letter: el título ya va en mayúsculas, y en Safari/Samsung esa regla separa la primera letra ("P RÓXIMOS"). */}
          {titulo && <h2 className="min-w-0 text-[13px] font-semibold uppercase leading-snug tracking-normal text-tenue">{titulo}</h2>}
          {accion && <div className="shrink-0 whitespace-nowrap">{accion}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export function Fila({ izq, der }: { izq: string; der: string }) {
  return (<><dt className="text-tenue">{izq}</dt><dd className="text-right text-tenue">{der}</dd></>);
}

export function Icono({ children }: { children: React.ReactNode }) {
  return <div className="grid size-[38px] flex-none place-items-center rounded-xl bg-suave text-lg">{children}</div>;
}

export function Cargando({ texto = 'Cargando…' }: { texto?: string }) {
  return <Tarjeta><p className="animate-pulse text-tenue">{texto}</p></Tarjeta>;
}

/** Hoja que sube desde abajo, con fondo oscuro que la cierra. */
export function Hoja({ titulo, alCerrar, alEnviar, children }: {
  titulo: string; alCerrar: () => void; alEnviar?: (e: React.FormEvent) => void | Promise<void>; children: React.ReactNode;
}) {
  // Un toque doble (común en el celular) no debe grabar dos veces: mientras se guarda, se ignoran nuevos envíos.
  const enviando = useRef(false);
  const enviar = (e: React.FormEvent) => {
    e.preventDefault();
    if (enviando.current || !alEnviar) return;
    enviando.current = true;
    Promise.resolve(alEnviar(e)).finally(() => { enviando.current = false; });
  };
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') alCerrar(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [alCerrar]);
  return (
    <>
      <div className="fixed inset-0 z-30 bg-black/45" onClick={alCerrar} />
      <form role="dialog" aria-label={titulo} onSubmit={enviar}
        className="fixed inset-x-0 bottom-0 z-31 mx-auto max-h-[90vh] max-w-[420px] overflow-auto rounded-t-3xl bg-papel px-5 pb-[calc(24px+env(safe-area-inset-bottom))] pt-3">
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-linea" />
        <h2 className="mb-3 font-serif text-[22px] font-semibold text-tinta">{titulo}</h2>
        {children}
      </form>
    </>
  );
}

export function MensajeError({ texto }: { texto: string }) {
  if (!texto) return null;
  return <p className="mb-3 rounded-xl bg-alerta-suave px-3 py-2 text-sm text-alerta">{texto}</p>;
}

export function Botones({ guardando, texto = 'Guardar', alCancelar }: { guardando: boolean; texto?: string; alCancelar: () => void }) {
  return (
    <div className="flex gap-2">
      <button disabled={guardando} className={`${BOTON} flex-1`}>{guardando ? 'Guardando…' : texto}</button>
      <button type="button" onClick={alCancelar} className={BOTON_2}>Cancelar</button>
    </div>
  );
}

/** Selector con opciones del catálogo (cuentas o categorías). */
export function Selector({ etiqueta, valor, opciones, alCambiar }: {
  etiqueta: string; valor: string; opciones: { id: string; nombre: string; icono: string | null }[]; alCambiar: (v: string) => void;
}) {
  return (
    <label className="mb-3 block text-sm">{etiqueta}
      <select className={`${CAMPO} mt-1`} value={valor} onChange={(e) => alCambiar(e.target.value)}>
        {opciones.map((c) => <option key={c.id} value={c.id}>{c.icono ? `${c.icono} ` : ''}{c.nombre}</option>)}
      </select>
    </label>
  );
}

export function useCatalogo() {
  const [catalogo, setCatalogo] = useState<Catalogo>();
  useEffect(() => { pedir('catalogo').then(setCatalogo); }, []);
  return catalogo;
}

export function fechaLarga(f: string) {
  return new Intl.DateTimeFormat('es-AR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(f + 'T00:00:00Z'));
}

export function textoVence(dias: number) {
  if (dias < 0) return `⚠ Venció hace ${-dias} ${-dias === 1 ? 'día' : 'días'}`;
  if (dias === 0) return '⏰ Vence hoy';
  if (dias === 1) return '⏰ Vence mañana';
  return `${dias <= 5 ? '⏰ ' : ''}Vence en ${dias} días`;
}

export function tonoVence(dias: number) {
  return dias < 0 ? 'bg-alerta-suave text-alerta' : dias <= 5 ? 'bg-atencion-suave text-atencion' : 'bg-suave text-tinta';
}
