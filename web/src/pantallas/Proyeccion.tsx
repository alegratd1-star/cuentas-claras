'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { pedir } from '@/lib/base';
import { aCentavos, diaMes, dinero } from '@/lib/formato';
import type { Acciones } from '@/worker/base.worker';
import { BOTON, CAMPO, Cargando, Tarjeta, fechaLarga } from '@/ui/comunes';

type Datos = ReturnType<Acciones['proyeccion']>;
const HORIZONTES = [30, 90, 365] as const;

// Geometría del gráfico (coordenadas del viewBox).
const AN = 340, AL = 170, IZQ = 4, DER = 4, ARR = 12, ABA = 22;

/** Un importe que nunca se corta entre el "$" y el número. */
const M = ({ c, signo = false }: { c: number; signo?: boolean }) => <span className="whitespace-nowrap">{dinero(c, signo)}</span>;

/**
 * Línea del saldo proyectado. Una sola serie: el título la nombra, sin leyenda.
 * Cada día con vencimientos, resúmenes o cobros lleva un punto; al tocar el gráfico (o un día de "Lo que viene")
 * se marca ese día y debajo se ve su detalle.
 */
function Grafico({ d, dias, sel, alElegir }: { d: Datos; dias: number; sel: string | null; alElegir: (fecha: string | null) => void }) {
  const valores = d.puntos.map((p) => p.saldo);
  const min = Math.min(0, d.umbral, ...valores), max = Math.max(0, d.umbral, ...valores);
  const rango = max - min || 1;
  const x = (k: number) => IZQ + (k / (d.puntos.length - 1)) * (AN - IZQ - DER);
  const y = (v: number) => ARR + (1 - (v - min) / rango) * (AL - ARR - ABA);
  const linea = d.puntos.map((p, k) => `${k ? 'L' : 'M'}${x(k).toFixed(1)},${y(p.saldo).toFixed(1)}`).join('');
  const eventos = d.puntos.map((p, k) => ({ p, k })).filter(({ p }) => p.movimientos.length > 0);
  const i = sel ? d.puntos.findIndex((p) => p.fecha === sel) : -1;
  const punto = i >= 0 ? d.puntos[i] : null;
  // Marcas del eje: inicio, mitad y fin.
  const marcas = [0, Math.floor((d.puntos.length - 1) / 2), d.puntos.length - 1];
  // Con el dedo es difícil acertar a un día exacto: si hay un día con movimientos cerca, se elige ese.
  const iman = Math.max(1, Math.round(d.puntos.length / 60));

  function elegir(e: React.PointerEvent<SVGSVGElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * AN;
    const k = Math.max(0, Math.min(d.puntos.length - 1, Math.round(((px - IZQ) / (AN - IZQ - DER)) * (d.puntos.length - 1))));
    const cerca = eventos.filter((ev) => Math.abs(ev.k - k) <= iman).sort((a, b) => Math.abs(a.k - k) - Math.abs(b.k - k))[0];
    alElegir(d.puntos[cerca ? cerca.k : k].fecha);
  }

  return (
    <div>
      <svg viewBox={`0 0 ${AN} ${AL}`} className="w-full touch-none select-none" role="img"
        aria-label={`Saldo proyectado a ${dias} días: empieza en ${dinero(valores[0])} y termina en ${dinero(d.final)}`}
        onPointerDown={elegir} onPointerMove={(e) => { if (e.buttons || e.pointerType === 'mouse') elegir(e); }}>
        {/* Cero y mínimo: referencias recesivas. */}
        <line x1={IZQ} x2={AN - DER} y1={y(0)} y2={y(0)} className="stroke-linea" strokeWidth={1} />
        {d.umbral > 0 && <line x1={IZQ} x2={AN - DER} y1={y(d.umbral)} y2={y(d.umbral)} className="stroke-tenue" strokeWidth={1} strokeDasharray="4 4" />}
        {punto && <line x1={x(i)} x2={x(i)} y1={ARR} y2={AL - ABA} className="stroke-tenue" strokeWidth={1} />}
        <path d={linea} fill="none" className="stroke-tinta" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {/* Un punto por cada día con movimientos: rojo si ese día quedás por debajo del mínimo. */}
        {eventos.map(({ p, k }) => (
          <circle key={p.fecha} cx={x(k)} cy={y(p.saldo)} r={k === i ? 5.5 : 3.5}
            className={`${p.saldo < d.umbral ? 'fill-alerta' : 'fill-tinta'} stroke-superficie`} strokeWidth={2} />
        ))}
        {(() => {
          // El primer día bajo el mínimo puede no tener movimientos (lo baja el gasto de todos los días): se marca igual.
          const b = d.primerDiaBajo ? d.puntos.findIndex((p) => p.fecha === d.primerDiaBajo!.fecha) : -1;
          return b >= 0 && d.puntos[b].movimientos.length === 0 ? <circle cx={x(b)} cy={y(d.puntos[b].saldo)} r={4} className="fill-alerta stroke-superficie" strokeWidth={2} /> : null;
        })()}
        {punto && punto.movimientos.length === 0 && <circle cx={x(i)} cy={y(punto.saldo)} r={4.5} className="fill-tinta stroke-superficie" strokeWidth={2} />}
        {marcas.map((k, n) => (
          <text key={k} x={x(k)} y={AL - 6} textAnchor={n === 0 ? 'start' : n === 2 ? 'end' : 'middle'} className="fill-tenue text-[10px]">{diaMes(d.puntos[k].fecha)}</text>
        ))}
      </svg>
      <div className="mt-1 flex justify-between gap-2 text-[11.5px] text-tenue">
        <span>● Día con movimientos · línea fina: <M c={0} /></span>
        {d.umbral > 0 && <span>Punteada: tu mínimo</span>}
      </div>

      {/* Detalle del día elegido. */}
      <div className="mt-2 min-h-[64px] rounded-xl bg-suave px-3 py-2" aria-live="polite">
        {punto ? (
          <>
            <div className="flex items-baseline justify-between gap-2 text-[13px]">
              <span className="font-semibold">{fechaLarga(punto.fecha)}</span>
              <span className={`num ${punto.saldo < d.umbral ? 'font-semibold text-alerta' : 'text-tenue'}`}>queda <M c={punto.saldo} /></span>
            </div>
            {punto.movimientos.length > 0 ? punto.movimientos.map((m, k) => (
              <p key={k} className="num flex justify-between gap-2 text-sm">
                <span className="truncate">{m.tipo === 'cobro' ? '💰' : m.tipo === 'resumen' ? '💳' : '📅'} {m.titulo}</span>
                <span className={m.importe > 0 ? 'text-positivo' : ''}><M c={m.importe} signo /></span>
              </p>
            )) : (
              <p className="text-sm text-tenue">Sin vencimientos ni cobros: solo el gasto de todos los días{d.gastoDiario > 0 ? <> (<M c={d.gastoDiario} />)</> : ''}.</p>
            )}
          </>
        ) : (
          <p className="py-2 text-[13px] text-tenue">Tocá el gráfico o un día de “Lo que viene” para ver el detalle.</p>
        )}
      </div>
    </div>
  );
}

/** A1 · Proyección diaria del saldo con alerta de saldo bajo. Solo calcula: no graba movimientos. */
// `alCambiar` queda en la firma por compatibilidad con la página; el mínimo confirma en el lugar.
export function Proyeccion({ hoy, version }: { hoy: string; version: number; alCambiar: (t: string) => void }) {
  const [dias, setDias] = useState<number>(30);
  const [d, setD] = useState<Datos>();
  const [minimo, setMinimo] = useState('');
  const [error, setError] = useState('');
  const [sel, setSel] = useState<string | null>(null);
  const [guardado, setGuardado] = useState<string | null>(null);
  const grafico = useRef<HTMLDivElement>(null);

  const cargar = useCallback(() => pedir('proyeccion', { hoy, dias }).then((r) => {
    setD(r);
    setMinimo(r.umbral ? new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 }).format(r.umbral / 100) : '');
  }), [hoy, dias]);
  useEffect(() => { cargar(); }, [cargar, version]);
  // Al cambiar de horizonte se limpia la selección; la confirmación de "Guardado" dura unos segundos.
  useEffect(() => { setSel(null); }, [dias]);
  useEffect(() => { if (!guardado) return; const t = setTimeout(() => setGuardado(null), 2500); return () => clearTimeout(t); }, [guardado]);
  if (!d || d.puntos.length !== dias + 1) return <Cargando texto="Proyectando…" />;

  async function guardarMinimo() {
    setError(''); setGuardado(null);
    const c = minimo.trim() === '' ? 0 : aCentavos(minimo);
    if (c === null) { setError('Escribí un importe válido, por ejemplo 50.000'); return; }
    try {
      await pedir('guardarUmbralSaldoBajo', { centavos: c });
      setGuardado(c ? `Te aviso si bajás de ${dinero(c)}` : 'Te aviso si quedarías en negativo');
      await cargar();
    } catch (e) { setError((e as Error).message); }
  }
  function verEnGrafico(fecha: string) {
    setSel(fecha);
    grafico.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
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
            ⚠️ <b>El {diaMes(d.primerDiaBajo.fecha)} te quedarías con <M c={d.primerDiaBajo.saldo} /></b>{d.umbral > 0 ? <>, por debajo de tu mínimo de <M c={d.umbral} /></> : ''}.
          </p>
        ) : (
          <p className="mb-3 rounded-xl bg-suave px-3 py-2 text-sm text-tinta">
            ✅ En los próximos {dias === 365 ? '12 meses' : `${dias} días`} no bajás de {d.umbral > 0 ? <>tu mínimo de <M c={d.umbral} /></> : <M c={0} />}. El punto más bajo: <b className="num"><M c={d.minimo.saldo} /></b> el {diaMes(d.minimo.fecha)}.
          </p>
        )}
        <div ref={grafico}><Grafico d={d} dias={dias} sel={sel} alElegir={setSel} /></div>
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
          <input className={`${CAMPO} num`} inputMode="decimal" placeholder="$ 0" aria-label="Saldo mínimo" aria-describedby="ayuda-minimo"
            value={minimo} onChange={(e) => { setMinimo(e.target.value); setGuardado(null); }} />
          <button type="button" onClick={guardarMinimo} className={`${BOTON} shrink-0`}>Guardar</button>
        </div>
        <p className="mt-2 min-h-5 text-sm font-semibold text-positivo transition-opacity" role="status">{guardado ? `✓ Guardado. ${guardado}.` : ''}</p>
        {error && <p className="text-sm text-alerta">{error}</p>}
        <p id="ayuda-minimo" className="text-[12.5px] text-tenue">Vacío o en <M c={0} />: te avisa solo si quedarías en negativo. El aviso aparece en Inicio cuando, en los próximos 30 días, tu saldo proyectado baja de este mínimo.</p>
      </Tarjeta>

      <Tarjeta titulo="Lo que viene">
        {proximos.length === 0 && <p className="text-sm text-tenue">No hay vencimientos, resúmenes ni cobros agendados en este período.</p>}
        {proximos.slice(0, 40).map((p) => (
          <button key={p.fecha} type="button" onClick={() => verEnGrafico(p.fecha)} aria-pressed={sel === p.fecha}
            className={`-mx-2 block w-[calc(100%+1rem)] rounded-xl border-b border-linea px-2 py-2 text-left last:border-0 ${sel === p.fecha ? 'bg-suave' : ''}`}>
            <span className="flex items-baseline justify-between text-[13px]">
              <span className="font-semibold">{fechaLarga(p.fecha)}</span>
              <span className={`num ${p.saldo < d.umbral ? 'text-alerta' : 'text-tenue'}`}>queda <M c={p.saldo} /></span>
            </span>
            {p.movimientos.map((m, k) => (
              <span key={k} className="num flex justify-between gap-2 text-sm">
                <span className="truncate">{m.tipo === 'cobro' ? '💰' : m.tipo === 'resumen' ? '💳' : '📅'} {m.titulo}</span>
                <span className={m.importe > 0 ? 'text-positivo' : ''}><M c={m.importe} signo /></span>
              </span>
            ))}
          </button>
        ))}
        {proximos.length > 0 && <p className="mt-2 text-xs text-tenue">Tocá un día para verlo en el gráfico.</p>}
        {proximos.length > 40 && <p className="mt-2 text-xs text-tenue">Y {proximos.length - 40} días más con movimientos.</p>}
      </Tarjeta>
    </>
  );
}
