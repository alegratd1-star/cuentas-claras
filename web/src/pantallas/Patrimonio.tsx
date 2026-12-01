'use client';
import { useEffect, useState } from 'react';
import { pedir } from '@/lib/base';
import { aCentavos, diaMes, dinero } from '@/lib/formato';
import type { Acciones } from '@/worker/base.worker';
import { BOTON_2, Botones, CAMPO, Cargando, Hoja, Icono, MensajeError, Tarjeta } from '@/ui/comunes';

type Datos = ReturnType<Acciones['patrimonio']>;
type Activo = Datos['activos'][number];
type TipoActivo = Activo['tipo'];

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const mesCorto = (f: string) => `${MESES[Number(f.slice(5, 7)) - 1]} ${f.slice(2, 4)}`;
const ICONO_BIEN: Record<TipoActivo, string> = { inmueble: '🏠', vehiculo: '🚗', inversion: '📈', otro: '📦' };
const NOMBRE_BIEN: Record<TipoActivo, string> = { inmueble: 'Inmueble', vehiculo: 'Vehículo', inversion: 'Inversión', otro: 'Otro' };
const ICONO_CUENTA: Record<string, string> = { banco: '🏦', billetera: '📱', efectivo: '💵', tarjeta: '💳', inversion: '📈', prestamo: '🤝', deuda: '🤝' };
const fmt = (c: number) => new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 }).format(c / 100);

// Geometría del gráfico.
const AN = 340, AL = 150, IZQ = 4, DER = 4, ARR = 10, ABA = 20;

/** Evolución mensual: una sola serie (el título la nombra). Al tocar, muestra el mes. */
function Evolucion({ puntos, combinada }: { puntos: Datos['evolucion']; combinada: boolean }) {
  const [i, setI] = useState<number | null>(null);
  const v = puntos.map((p) => (combinada ? p.totalEnPesos! : p.pesos));
  const min = Math.min(0, ...v), max = Math.max(0, ...v), rango = max - min || 1;
  const x = (k: number) => IZQ + (k / Math.max(1, puntos.length - 1)) * (AN - IZQ - DER);
  const y = (n: number) => ARR + (1 - (n - min) / rango) * (AL - ARR - ABA);
  const linea = v.map((n, k) => `${k ? 'L' : 'M'}${x(k).toFixed(1)},${y(n).toFixed(1)}`).join('');
  function mover(e: React.PointerEvent<SVGSVGElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * AN;
    setI(Math.max(0, Math.min(puntos.length - 1, Math.round(((px - IZQ) / (AN - IZQ - DER)) * (puntos.length - 1)))));
  }
  return (
    <div>
      <p className="num mb-1 h-5 text-[13px] text-tenue" aria-live="polite">
        {i !== null ? <>{mesCorto(puntos[i].fecha)}: <b className="text-tinta">{dinero(v[i])}</b></> : 'Tocá el gráfico para ver cada mes'}
      </p>
      <svg viewBox={`0 0 ${AN} ${AL}`} className="w-full touch-none select-none" role="img"
        aria-label={`Patrimonio de ${mesCorto(puntos[0].fecha)} a ${mesCorto(puntos[puntos.length - 1].fecha)}: de ${dinero(v[0])} a ${dinero(v[v.length - 1])}`}
        onPointerMove={mover} onPointerDown={mover} onPointerLeave={() => setI(null)}>
        <line x1={IZQ} x2={AN - DER} y1={y(0)} y2={y(0)} className="stroke-linea" strokeWidth={1} />
        <path d={linea} fill="none" className="stroke-tinta" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {v.map((n, k) => <circle key={k} cx={x(k)} cy={y(n)} r={k === i ? 4.5 : 2.5} className="fill-tinta stroke-superficie" strokeWidth={k === i ? 2 : 1} />)}
        {[0, Math.floor((puntos.length - 1) / 2), puntos.length - 1].map((k, n) => (
          <text key={k} x={x(k)} y={AL - 5} textAnchor={n === 0 ? 'start' : n === 2 ? 'end' : 'middle'} className="fill-tenue text-[10px]">{mesCorto(puntos[k].fecha)}</text>
        ))}
      </svg>
    </div>
  );
}

/** A4 · Patrimonio en pesos y dólares. Solo muestra: los bienes se valúan a mano y no tocan el disponible. */
export function Patrimonio({ hoy, version, alCambiar }: { hoy: string; version: number; alCambiar: (t: string) => void }) {
  const [d, setD] = useState<Datos>();
  const [nuevo, setNuevo] = useState(false);
  const [valuando, setValuando] = useState<Activo>();
  useEffect(() => { pedir('patrimonio', { hoy }).then(setD); }, [hoy, version]);
  if (!d) return <Cargando texto="Sumando todo…" />;
  const p = d.actual;
  const combinada = d.evolucion.every((x) => x.totalEnPesos !== null);
  const hayDolares = p.dolares.activos > 0 || p.dolares.pasivos > 0;
  const renglon = (r: (typeof p.tienes)[number], signo: 1 | -1) => (
    <div key={r.id} className="flex items-center gap-3 border-b border-linea py-2 last:border-0">
      <Icono>{r.origen === 'bien' ? ICONO_BIEN[r.subtipo as TipoActivo] ?? '📦' : ICONO_CUENTA[r.subtipo ?? ''] ?? '•'}</Icono>
      <p className="min-w-0 flex-1 truncate text-sm">{r.nombre}{r.origen === 'bien' && <span className="text-tenue"> · {NOMBRE_BIEN[r.subtipo as TipoActivo]}</span>}</p>
      <p className="num text-sm font-semibold">{dinero(signo * r.valor, false, r.moneda)}</p>
    </div>
  );

  return (
    <>
      <Tarjeta>
        <p className="text-sm text-tenue">Tu patrimonio</p>
        {p.totalEnPesos !== null ? (
          <>
            <p className={`num my-1 font-serif text-[36px] font-semibold leading-tight ${p.totalEnPesos < 0 ? 'text-alerta' : 'text-tinta'}`}>{dinero(p.totalEnPesos)}</p>
            {p.totalEnDolares !== null && hayDolares && <p className="num text-sm text-tenue">≈ {dinero(p.totalEnDolares, false, 'USD')}</p>}
          </>
        ) : (
          <p className="num my-1 font-serif text-[28px] font-semibold leading-tight text-tinta">{dinero(p.pesos.neto)} <span className="text-tenue">+</span> {dinero(p.dolares.neto, false, 'USD')}</p>
        )}
        <dl className="num mt-3 grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 border-t border-dashed border-linea pt-3 text-sm">
          <dt>En pesos: tenés − debés</dt><dd className="text-right">{dinero(p.pesos.activos)} − {dinero(p.pesos.pasivos)}</dd>
          {hayDolares && (<><dt>En dólares: tenés − debés</dt><dd className="text-right">{dinero(p.dolares.activos, false, 'USD')} − {dinero(p.dolares.pasivos, false, 'USD')}</dd></>)}
        </dl>
        <p className="mt-2 text-[12.5px] text-tenue">
          {p.cotizacion
            ? `Los dólares se pasan a pesos con el dólar ${p.tipoDolar === 'mep' ? 'MEP' : p.tipoDolar === 'blue' ? 'blue' : 'oficial'} del ${diaMes(p.cotizacion.fecha)} (${dinero(p.cotizacion.valor)}). `
            : hayDolares ? 'Para sumar pesos y dólares en un solo número, cargá una cotización en Cuentas → Dólar y cotizaciones. ' : ''}
          No es tu disponible: incluye bienes y deudas a largo plazo.
        </p>
      </Tarjeta>

      {d.evolucion.length > 1 && (
        <Tarjeta titulo={combinada ? 'Cómo cambió, todo en pesos' : 'Cómo cambió, solo la parte en pesos'}>
          <Evolucion puntos={d.evolucion} combinada={combinada} />
          {!combinada && hayDolares && <p className="mt-1 text-[12.5px] text-tenue">Faltan cotizaciones de algunos meses para sumar los dólares.</p>}
          <p className="mt-1 text-[12.5px] text-tenue">Al cierre de cada mes, con los valores y cotizaciones de ese momento.</p>
        </Tarjeta>
      )}

      <Tarjeta titulo="Lo que tenés">
        {p.tienes.length === 0 && <p className="text-sm text-tenue">Todavía nada cargado.</p>}
        {p.tienes.map((r) => renglon(r, 1))}
      </Tarjeta>

      <Tarjeta titulo="Lo que debés">
        {p.debes.length === 0 && <p className="text-sm text-tenue">No tenés deudas. 🎉</p>}
        {p.debes.map((r) => renglon(r, -1))}
      </Tarjeta>

      <Tarjeta titulo="Bienes e inversiones" accion={<button type="button" onClick={() => setNuevo(true)} className="text-sm font-semibold text-positivo">＋ Agregar</button>}>
        {d.activos.length === 0 && <p className="text-sm text-tenue">Sumá tu casa, el auto o un plazo fijo para ver tu patrimonio completo. No se mezclan con tu disponible.</p>}
        {d.activos.map((a) => (
          <div key={a.id} className="flex items-center gap-3 border-b border-linea py-2.5 last:border-0">
            <Icono>{ICONO_BIEN[a.tipo]}</Icono>
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{a.nombre}</p>
              <p className="text-[12.5px] text-tenue">{NOMBRE_BIEN[a.tipo]}{a.valuadoEl ? ` · valor del ${diaMes(a.valuadoEl)}/${a.valuadoEl.slice(0, 4)}` : ''}</p>
            </div>
            <div className="text-right">
              <p className="num font-semibold">{a.valor !== null ? dinero(a.valor, false, a.moneda) : '—'}</p>
              <button type="button" onClick={() => setValuando(a)} className="text-[12.5px] font-semibold text-positivo">Actualizar</button>
            </div>
          </div>
        ))}
        <p className="mt-2 text-[12.5px] text-tenue">El valor lo ponés vos (una tasación, un precio de referencia). La app no busca precios de mercado.</p>
      </Tarjeta>

      {nuevo && <HojaBien hoy={hoy} alCerrar={() => setNuevo(false)} alGuardar={(t) => { setNuevo(false); alCambiar(t); }} />}
      {valuando && <HojaValuar hoy={hoy} activo={valuando} alCerrar={() => setValuando(undefined)} alGuardar={(t) => { setValuando(undefined); alCambiar(t); }} />}
    </>
  );
}

function HojaBien({ hoy, alCerrar, alGuardar }: { hoy: string; alCerrar: () => void; alGuardar: (t: string) => void }) {
  const [tipo, setTipo] = useState<TipoActivo>('inmueble');
  const [nombre, setNombre] = useState('');
  const [moneda, setMoneda] = useState<'ARS' | 'USD'>('USD');
  const [valor, setValor] = useState('');
  const [fecha, setFecha] = useState(hoy);
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);

  async function guardar() {
    setError('');
    const c = aCentavos(valor);
    if (!c) { setError('Escribí cuánto vale, por ejemplo 85.000'); return; }
    setGuardando(true);
    try {
      await pedir('crearActivo', { nombre, tipo, moneda, fecha, valor: c });
      alGuardar(`${nombre.trim()} agregado a tu patrimonio`);
    } catch (e) { setError((e as Error).message); setGuardando(false); }
  }

  return (
    <Hoja titulo="Agregar un bien" alCerrar={alCerrar} alEnviar={guardar}>
      <div role="radiogroup" aria-label="Tipo" className="mb-3 grid grid-cols-4 gap-1.5">
        {(Object.keys(ICONO_BIEN) as TipoActivo[]).map((t) => (
          <button key={t} type="button" role="radio" aria-checked={tipo === t} onClick={() => setTipo(t)}
            className={`rounded-xl border px-1 py-2 text-center text-[12px] ${tipo === t ? 'border-tinta bg-suave font-semibold' : 'border-linea'}`}>
            <span className="block text-lg">{ICONO_BIEN[t]}</span>{NOMBRE_BIEN[t]}
          </button>
        ))}
      </div>
      <label className="mb-3 block text-sm">Qué es
        <input className={`${CAMPO} mt-1`} placeholder={tipo === 'inmueble' ? 'Ej.: Departamento' : tipo === 'vehiculo' ? 'Ej.: Auto' : tipo === 'inversion' ? 'Ej.: Plazo fijo, acciones' : 'Ej.: Equipo de trabajo'} autoFocus value={nombre} onChange={(e) => setNombre(e.target.value)} />
      </label>
      <div role="radiogroup" aria-label="Moneda" className="mb-3 grid grid-cols-2 gap-1 rounded-xl bg-suave p-1 text-sm">
        {([['ARS', '$ Pesos'], ['USD', 'US$ Dólares']] as const).map(([m, t]) => (
          <button key={m} type="button" role="radio" aria-checked={moneda === m} onClick={() => setMoneda(m)}
            className={`min-h-10 rounded-lg font-semibold ${moneda === m ? 'bg-superficie text-tinta shadow-sm' : 'text-tenue'}`}>{t}</button>
        ))}
      </div>
      <div className="mb-3 grid grid-cols-2 gap-3">
        <label className="block text-sm">Cuánto vale {moneda === 'USD' ? '(US$)' : ''}
          <input className={`${CAMPO} num mt-1`} inputMode="decimal" placeholder="$ 0" value={valor} onChange={(e) => setValor(e.target.value)} />
        </label>
        <label className="block text-sm">A la fecha
          <input type="date" className={`${CAMPO} mt-1`} max={hoy} value={fecha} onChange={(e) => setFecha(e.target.value)} />
        </label>
      </div>
      <p className="mb-3 text-xs text-tenue">Suma a tu patrimonio, no a tu disponible. Si es una inversión que además tenés como cuenta, no la cargues dos veces.</p>
      <MensajeError texto={error} />
      <Botones guardando={guardando} alCancelar={alCerrar} />
    </Hoja>
  );
}

function HojaValuar({ hoy, activo, alCerrar, alGuardar }: { hoy: string; activo: Activo; alCerrar: () => void; alGuardar: (t: string) => void }) {
  const [valor, setValor] = useState(activo.valor !== null ? fmt(activo.valor) : '');
  const [fecha, setFecha] = useState(hoy);
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);

  async function guardar() {
    setError('');
    const c = aCentavos(valor);
    if (c === null) { setError('Escribí cuánto vale'); return; }
    setGuardando(true);
    try { await pedir('valuarActivo', { id: activo.id, fecha, valor: c }); alGuardar(`Valor de ${activo.nombre} actualizado`); }
    catch (e) { setError((e as Error).message); setGuardando(false); }
  }
  async function baja() {
    if (!window.confirm(`¿Ya no tenés "${activo.nombre}"? Desde el ${diaMes(fecha)} deja de sumar a tu patrimonio; su historia queda en la evolución.`)) return;
    try { await pedir('darDeBajaActivo', { id: activo.id, fecha }); alGuardar(`${activo.nombre} ya no suma a tu patrimonio`); }
    catch (e) { setError((e as Error).message); }
  }

  return (
    <Hoja titulo={`Valor de ${activo.nombre}`} alCerrar={alCerrar} alEnviar={guardar}>
      <div className="mb-3 grid grid-cols-2 gap-3">
        <label className="block text-sm">Cuánto vale {activo.moneda === 'USD' ? '(US$)' : ''}
          <input className={`${CAMPO} num mt-1`} inputMode="decimal" autoFocus value={valor} onChange={(e) => setValor(e.target.value)} />
        </label>
        <label className="block text-sm">A la fecha
          <input type="date" className={`${CAMPO} mt-1`} max={hoy} value={fecha} onChange={(e) => setFecha(e.target.value)} />
        </label>
      </div>
      {activo.historial.length > 0 && (
        <ul className="num mb-3 text-[13px] text-tenue">
          {activo.historial.slice(0, 5).map((h) => <li key={h.fecha} className="flex justify-between"><span>{diaMes(h.fecha)}/{h.fecha.slice(0, 4)}</span><span>{dinero(h.valor, false, activo.moneda)}</span></li>)}
        </ul>
      )}
      <MensajeError texto={error} />
      <Botones guardando={guardando} alCancelar={alCerrar} />
      <button type="button" onClick={baja} className={`${BOTON_2} mt-2 w-full text-sm text-tenue`}>Ya no lo tengo</button>
    </Hoja>
  );
}
