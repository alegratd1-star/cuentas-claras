'use client';
import { useEffect, useState } from 'react';
import { pedir } from '@/lib/base';
import { aCentavos, diaMes, dinero } from '@/lib/formato';
import type { Acciones } from '@/worker/base.worker';
import { BOTON, CAMPO, Cargando, Tarjeta, fechaLarga } from '@/ui/comunes';

type Datos = ReturnType<Acciones['proyeccion']>;
const HORIZONTES = [30, 90, 365] as const;

// Geometría del gráfico (coordenadas del viewBox).
const AN = 340, AL = 170, IZQ = 4, DER = 4, ARR = 12, ABA = 22;

/** Línea del saldo proyectado. Una sola serie: el título la nombra, sin leyenda. Al tocar o pasar el mouse, muestra el día. */
function Grafico({ d, dias }: { d: Datos; dias: number }) {
  const [i, setI] = useState<number | null>(null);
  const valores = d.puntos.map((p) => p.saldo);
  const min = Math.min(0, d.umbral, ...valores), max = Math.max(0, d.umbral, ...valores);
  const rango = max - min || 1;
  const x = (k: number) => IZQ + (k / (d.puntos.length - 1)) * (AN - IZQ - DER);
  const y = (v: number) => ARR + (1 - (v - min) / rango) * (AL - ARR - ABA);
  const linea = d.puntos.map((p, k) => `${k ? 'L' : 'M'}${x(k).toFixed(1)},${y(p.saldo).toFixed(1)}`).join('');
  const bajo = d.primerDiaBajo ? d.puntos.findIndex((p) => p.fecha === d.primerDiaBajo!.fecha) : -1;
  const sel = i === null ? null : d.puntos[i];
  // Marcas del eje: inicio, mitad y fin.
  const marcas = [0, Math.floor((d.puntos.length - 1) / 2), d.puntos.length - 1];

  function mover(e: React.PointerEvent<SVGSVGElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * AN;
    setI(Math.max(0, Math.min(d.puntos.length - 1, Math.round(((px - IZQ) / (AN - IZQ - DER)) * (d.puntos.length - 1)))));
  }

  return (
    <div>
      <p className="num mb-1 h-5 text-[13px] text-tenue" aria-live="polite">
        {sel ? <>{diaMes(sel.fecha)}: <b className={sel.saldo < d.umbral ? 'text-alerta' : 'text-tinta'}>{dinero(sel.saldo)}</b>{sel.movimientos.length ? ` · ${sel.movimientos.map((m) => m.titulo).join(', ')}` : ''}</> : 'Tocá el gráfico para ver cada día'}
      </p>
      <svg viewBox={`0 0 ${AN} ${AL}`} className="w-full touch-none select-none" role="img"
        aria-label={`Saldo proyectado a ${dias} días: empieza en ${dinero(valores[0])} y termina en ${dinero(d.final)}`}
        onPointerMove={mover} onPointerDown={mover} onPointerLeave={() => setI(null)}>
        {/* Cero y mínimo: referencias recesivas. */}
        <line x1={IZQ} x2={AN - DER} y1={y(0)} y2={y(0)} className="stroke-linea" strokeWidth={1} />
        {d.umbral > 0 && <line x1={IZQ} x2={AN - DER} y1={y(d.umbral)} y2={y(d.umbral)} className="stroke-tenue" strokeWidth={1} strokeDasharray="4 4" />}
        <path d={linea} fill="none" className="stroke-tinta" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {bajo >= 0 && <circle cx={x(bajo)} cy={y(d.puntos[bajo].saldo)} r={5} className="fill-alerta stroke-superficie" strokeWidth={2} />}
        {sel && i !== null && (<>
          <line x1={x(i)} x2={x(i)} y1={ARR} y2={AL - ABA} className="stroke-tenue" strokeWidth={1} />
          <circle cx={x(i)} cy={y(sel.saldo)} r={4.5} className="fill-tinta stroke-superficie" strokeWidth={2} />
        </>)}
        {marcas.map((k, n) => (
          <text key={k} x={x(k)} y={AL - 6} textAnchor={n === 0 ? 'start' : n === 2 ? 'end' : 'middle'} className="fill-tenue text-[10px]">{diaMes(d.puntos[k].fecha)}</text>
        ))}
      </svg>
      <div className="mt-1 flex justify-between text-[11.5px] text-tenue">
        <span>Línea fina: $ 0</span>
        {d.umbral > 0 && <span>Punteada: tu mínimo ({dinero(d.umbral)})</span>}
      </div>
    </div>
  );
}

/** A1 · Proyección diaria del saldo con alerta de saldo bajo. Solo calcula: no graba movimientos. */
export function Proyeccion({ hoy, version, alCambiar }: { hoy: string; version: number; alCambiar: (t: string) => void }) {
  const [dias, setDias] = useState<number>(30);
  const [d, setD] = useState<Datos>();
  const [minimo, setMinimo] = useState('');
  const [error, setError] = useState('');
  useEffect(() => { pedir('proyeccion', { hoy, dias }).then((r) => { setD(r); setMinimo(r.umbral ? String(r.umbral / 100) : ''); }); }, [hoy, dias, version]);
  if (!d || d.puntos.length !== dias + 1) return <Cargando texto="Proyectando…" />;

  async function guardarMinimo() {
    setError('');
    const c = minimo.trim() === '' ? 0 : aCentavos(minimo);
    if (c === null) { setError('Escribí un importe válido, por ejemplo 50.000'); return; }
    try { await pedir('guardarUmbralSaldoBajo', { centavos: c }); alCambiar(c ? `Te aviso si bajás de ${dinero(c)}` : 'Te aviso si te quedarías en negativo'); }
    catch (e) { setError((e as Error).message); }
  }
  const proximos = d.puntos.filter((p) => p.movimientos.length > 0);

  return (
    <>
      <div role="radiogroup" aria-label="Cuántos días proyectar" className="my-3 grid grid-cols-3 gap-1 rounded-xl bg-suave p-1 text-sm">
        {HORIZONTES.map((h) => (
          <button key={h} type="button" role="radio" aria-checked={dias === h} onClick={() => setDias(h)}
            className={`min-h-10 rounded-lg font-semibold ${dias === h ? 'bg-superficie text-tinta shadow-sm' : 'text-tenue'}`}>{h === 365 ? '1 año' : `${h} días`}</button>
        ))}
      </div>

      <Tarjeta titulo={`Tu saldo en pesos, día por día`}>
        {d.primerDiaBajo ? (
          <p className="mb-3 rounded-xl border border-alerta px-3 py-2 text-sm text-alerta">
            ⚠️ <b>El {diaMes(d.primerDiaBajo.fecha)} te quedarías con {dinero(d.primerDiaBajo.saldo)}</b>{d.umbral > 0 ? `, por debajo de tu mínimo de ${dinero(d.umbral)}` : ''}.
          </p>
        ) : (
          <p className="mb-3 rounded-xl bg-suave px-3 py-2 text-sm text-tinta">
            ✅ En los próximos {dias === 365 ? '12 meses' : `${dias} días`} no bajás de {d.umbral > 0 ? `tu mínimo de ${dinero(d.umbral)}` : dinero(0)}. El punto más bajo: <b className="num">{dinero(d.minimo.saldo)}</b> el {diaMes(d.minimo.fecha)}.
          </p>
        )}
        <Grafico d={d} dias={dias} />
        <dl className="num mt-3 grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 border-t border-dashed border-linea pt-3 text-sm">
          <dt>Hoy en tus cuentas</dt><dd className="text-right">{dinero(d.saldos)}</dd>
          {d.apartadoMetas > 0 && (<><dt>− Apartado para metas</dt><dd className="text-right">{dinero(-d.apartadoMetas)}</dd></>)}
          <dt>Gasto de todos los días (estimado)</dt><dd className="text-right">{dinero(-d.gastoDiario)} por día</dd>
          <dt className="font-bold text-tinta">En {dias === 365 ? '1 año' : `${dias} días`}</dt><dd className={`text-right font-bold ${d.final < 0 ? 'text-alerta' : 'text-tinta'}`}>{dinero(d.final)}</dd>
        </dl>
        <p className="mt-2 text-[12.5px] text-tenue">Suma tus vencimientos, resúmenes de tarjeta y cobros esperados, y resta lo que gastás por día con tus cuentas (promedio de los últimos 30 días). Los cobros atrasados no se cuentan, y las compras con tarjeta que todavía no hiciste no están. Es una estimación.</p>
      </Tarjeta>

      <Tarjeta titulo="Avisarme si baja de">
        <div className="flex gap-2">
          <input className={`${CAMPO} num`} inputMode="decimal" placeholder="$ 0 (avisa si quedás en negativo)" value={minimo} onChange={(e) => setMinimo(e.target.value)} />
          <button type="button" onClick={guardarMinimo} className={`${BOTON} shrink-0`}>Guardar</button>
        </div>
        {error && <p className="mt-2 text-sm text-alerta">{error}</p>}
        <p className="mt-2 text-[12.5px] text-tenue">El aviso aparece en Inicio cuando, en los próximos 30 días, tu saldo proyectado baja de este mínimo.</p>
      </Tarjeta>

      <Tarjeta titulo="Lo que viene">
        {proximos.length === 0 && <p className="text-sm text-tenue">No hay vencimientos, resúmenes ni cobros agendados en este período.</p>}
        {proximos.slice(0, 40).map((p) => (
          <div key={p.fecha} className="border-b border-linea py-2 last:border-0">
            <div className="flex items-baseline justify-between text-[13px]">
              <span className="font-semibold">{fechaLarga(p.fecha)}</span>
              <span className={`num ${p.saldo < d.umbral ? 'text-alerta' : 'text-tenue'}`}>queda {dinero(p.saldo)}</span>
            </div>
            {p.movimientos.map((m, k) => (
              <p key={k} className="num flex justify-between gap-2 text-sm">
                <span className="truncate">{m.tipo === 'cobro' ? '💰' : m.tipo === 'resumen' ? '💳' : '📅'} {m.titulo}</span>
                <span className={m.importe > 0 ? 'text-positivo' : ''}>{dinero(m.importe, true)}</span>
              </p>
            ))}
          </div>
        ))}
        {proximos.length > 40 && <p className="mt-2 text-xs text-tenue">Y {proximos.length - 40} días más con movimientos.</p>}
      </Tarjeta>
    </>
  );
}
