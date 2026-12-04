'use client';
import { useCallback, useEffect, useState } from 'react';
import { pedir } from '@/lib/base';
import { diaMes, dinero } from '@/lib/formato';
import type { Acciones } from '@/worker/base.worker';
import { CAMPO, Cargando, Tarjeta } from '@/ui/comunes';

type Datos = ReturnType<Acciones['monotributo']>;

export const COLOR_SEMAFORO = {
  verde: { barra: 'bg-positivo', texto: 'text-positivo', etiqueta: 'Vas bien' },
  amarillo: { barra: 'bg-atencion', texto: 'text-atencion', etiqueta: 'Cerca del tope' },
  rojo: { barra: 'bg-alerta', texto: 'text-alerta', etiqueta: 'Pasaste el tope' },
} as const;

export function Monotributo({ hoy, version, alCambiar }: { hoy: string; version: number; alCambiar: (t: string) => void }) {
  const [d, setD] = useState<Datos>();
  const [verCobros, setVerCobros] = useState(false);
  const cargar = useCallback(() => pedir('monotributo', { hoy }).then(setD), [hoy]);
  useEffect(() => { cargar(); }, [cargar, version]);
  if (!d) return <Cargando />;

  const c = d.color ? COLOR_SEMAFORO[d.color] : null;
  return (
    <>
      <Tarjeta titulo="Tu categoría">
        <label className="block text-sm">Categoría en la que estás inscripta/o
          <select className={`${CAMPO} mt-1`} value={d.categoria ?? ''}
            onChange={async (e) => { await pedir('guardarCategoriaMonotributo', { letra: (e.target.value || null) as never }); alCambiar('Categoría guardada'); }}>
            <option value="">Elegí tu categoría</option>
            {d.letras.map((l) => <option key={l} value={l}>Categoría {l}{d.tabla ? ` · tope ${dinero(d.tabla.topes[l])}` : ''}</option>)}
          </select>
        </label>
        <p className="mt-2 text-xs text-tenue">La ves en tu credencial de Monotributo o en el sitio de ARCA.</p>
      </Tarjeta>

      <Tarjeta titulo="Últimos 12 meses">
        <p className="text-sm text-tenue">Cobrado entre el {diaMes(d.desde)}/{d.desde.slice(2, 4)} y hoy</p>
        <p className="num my-1 font-serif text-[34px] font-semibold text-tinta">{dinero(d.ingresos)}</p>
        {d.tope !== null && d.porcentaje !== null && c ? (
          <>
            <div className="mt-2 h-3 overflow-hidden rounded-full bg-linea" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, d.porcentaje)} aria-label="Porcentaje del tope usado">
              <i className={`block h-full rounded-full ${c.barra}`} style={{ width: `${Math.min(100, d.porcentaje)}%` }} />
            </div>
            <p className={`mt-2 font-semibold ${c.texto}`}>{c.etiqueta}: {d.porcentaje.toLocaleString('es-AR')} % del tope de la {d.categoria}</p>
            <p className="mt-1 text-sm text-tenue">
              {d.margen! >= 0 ? `Podés cobrar ${dinero(d.margen!)} más en 12 meses sin pasarte.` : `Te pasaste por ${dinero(-d.margen!)}.`}
              {d.categoriaSegunIngresos && d.categoriaSegunIngresos !== d.categoria ? ` Por lo cobrado, la tabla te ubica en la categoría ${d.categoriaSegunIngresos}.` : ''}
              {!d.categoriaSegunIngresos ? ' Lo cobrado supera el tope de la categoría más alta (K).' : ''}
            </p>
          </>
        ) : (
          <p className="mt-1 text-sm text-tenue">Elegí tu categoría arriba para ver cuánto margen te queda.</p>
        )}
        <button type="button" onClick={() => setVerCobros(!verCobros)} className="mt-3 text-sm font-semibold text-positivo" aria-expanded={verCobros}>
          {verCobros ? 'Ocultar' : 'Ver'} {d.operaciones.length === 1 ? 'el cobro que suma' : `los ${d.operaciones.length} cobros que suman`}
        </button>
        {verCobros && (
          <ul className="mt-2 text-sm">
            {d.operaciones.length === 0 && <li className="text-tenue">No hay cobros en "Ventas y cobros" en los últimos 12 meses.</li>}
            {d.operaciones.map((o) => (
              <li key={o.id} className="num flex justify-between border-b border-linea py-1.5 last:border-0">
                <span className="truncate">{diaMes(o.fecha)} · {o.descripcion || 'Cobro'}</span><span>{dinero(o.importe)}</span>
              </li>
            ))}
          </ul>
        )}
      </Tarjeta>

      <Tarjeta titulo="Cómo se calcula">
        <ul className="list-disc space-y-1 pl-4 text-sm text-tenue">
          <li>Se suman los ingresos que registraste en la categoría <b>Ventas y cobros</b> en los últimos 12 meses. Sueldos y otros ingresos no cuentan.</li>
          <li>Verde: menos del 80 % del tope. Amarillo: entre 80 % y 100 %. Rojo: más del tope.</li>
          {d.tabla && <li>Topes de la tabla de ARCA vigente desde el {diaMes(d.tabla.vigenteDesde)}/{d.tabla.vigenteDesde.slice(0, 4)}, consultada el {diaMes(d.tabla.consultada)}/{d.tabla.consultada.slice(0, 4)}. <a className="font-semibold text-positivo underline" href={d.tabla.fuente} target="_blank" rel="noreferrer">Ver en ARCA</a></li>}
          <li>La recategorización es un trámite formal ante ARCA con sus propias reglas y fechas. Esto es una referencia para que no te agarre de sorpresa: confirmalo con tu contador.</li>
        </ul>
      </Tarjeta>
    </>
  );
}
