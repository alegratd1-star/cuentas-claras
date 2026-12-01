'use client';
import { useEffect, useState } from 'react';
import { pedir } from '@/lib/base';
import { dinero } from '@/lib/formato';
import type { Acciones } from '@/worker/base.worker';
import { Cargando, Icono, Tarjeta, fechaLarga } from '@/ui/comunes';

type Mes = ReturnType<Acciones['calendario']>;
type Evento = Mes['eventos'][number];

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DIAS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
/** Color del punto según lo que pasa ese día. */
const PUNTO: Record<Evento['tipo'], string> = {
  pago: 'bg-alerta', resumen: 'bg-alerta', cobro: 'bg-positivo', cierre: 'bg-tenue', meta: 'bg-atencion',
};

/** A2 · Calendario financiero: el mes con puntos por día; al tocar un día, su detalle. Solo muestra; no cambia nada. */
export function Calendario({ hoy, version, irA }: { hoy: string; version: number; irA: (p: 'vencimientos') => void }) {
  const [anio, setAnio] = useState(Number(hoy.slice(0, 4)));
  const [mes, setMes] = useState(Number(hoy.slice(5, 7)));
  const [datos, setDatos] = useState<Mes>();
  const [dia, setDia] = useState<string | null>(hoy);
  useEffect(() => { pedir('calendario', { anio, mes, hoy }).then(setDatos); }, [anio, mes, hoy, version]);

  function mover(n: number) {
    const m = mes - 1 + n;
    const a = anio + Math.floor(m / 12);
    const nuevoMes = ((m % 12) + 12) % 12 + 1;
    setAnio(a); setMes(nuevoMes);
    const esteMes = `${a}-${String(nuevoMes).padStart(2, '0')}`;
    setDia(hoy.startsWith(esteMes) ? hoy : null);
  }

  if (!datos || datos.anio !== anio || datos.mes !== mes) return <Cargando texto="Armando el calendario…" />;
  const porDia = new Map<string, Evento[]>();
  for (const e of datos.eventos) porDia.set(e.fecha, [...(porDia.get(e.fecha) ?? []), e]);
  const diasMes = Number(datos.hasta.slice(8));
  // Lunes = 0.
  const primero = (new Date(`${datos.desde}T12:00:00Z`).getUTCDay() + 6) % 7;
  const celdas: (string | null)[] = [...Array(primero).fill(null), ...Array.from({ length: diasMes }, (_, i) => `${datos.desde.slice(0, 8)}${String(i + 1).padStart(2, '0')}`)];
  const delDia = dia ? porDia.get(dia) ?? [] : [];
  const { ARS, USD } = datos.totales;

  return (
    <>
      <Tarjeta>
        <div className="mb-3 flex items-center justify-between">
          <button type="button" aria-label="Mes anterior" onClick={() => mover(-1)} className="min-h-11 min-w-11 rounded-xl text-xl text-tenue">‹</button>
          <h2 className="font-serif text-lg font-semibold capitalize text-tinta">{MESES[mes - 1]} {anio}</h2>
          <button type="button" aria-label="Mes siguiente" onClick={() => mover(1)} className="min-h-11 min-w-11 rounded-xl text-xl text-tenue">›</button>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center text-[11.5px] font-semibold text-tenue">
          {DIAS.map((d, i) => <span key={i}>{d}</span>)}
        </div>
        <div className="mt-1 grid grid-cols-7 gap-1">
          {celdas.map((f, i) => {
            if (!f) return <span key={`v${i}`} />;
            const ev = porDia.get(f) ?? [];
            const tipos = [...new Set(ev.map((e) => e.tipo === 'resumen' ? 'pago' : e.tipo))];
            const elegido = f === dia;
            return (
              <button key={f} type="button" onClick={() => setDia(f)} aria-label={`${Number(f.slice(8))}${ev.length ? `, ${ev.length} ${ev.length === 1 ? 'evento' : 'eventos'}` : ''}`}
                className={`flex aspect-square flex-col items-center justify-center rounded-xl text-sm ${elegido ? 'bg-tinta text-papel' : f === hoy ? 'border border-tinta' : ''}`}>
                <span className={`num ${f < hoy && !elegido ? 'text-tenue' : ''}`}>{Number(f.slice(8))}</span>
                <span className="mt-0.5 flex h-1.5 gap-0.5">
                  {tipos.slice(0, 3).map((t) => <i key={t} className={`block size-1.5 rounded-full ${PUNTO[t as Evento['tipo']]}`} />)}
                </span>
              </button>
            );
          })}
        </div>
        <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-[11.5px] text-tenue">
          <span className="flex items-center gap-1"><i className="block size-2 rounded-full bg-alerta" />A pagar</span>
          <span className="flex items-center gap-1"><i className="block size-2 rounded-full bg-positivo" />A cobrar</span>
          <span className="flex items-center gap-1"><i className="block size-2 rounded-full bg-tenue" />Cierre de tarjeta</span>
          <span className="flex items-center gap-1"><i className="block size-2 rounded-full bg-atencion" />Meta</span>
        </div>
      </Tarjeta>

      <Tarjeta titulo={dia ? fechaLarga(dia) : 'Tocá un día para ver el detalle'}>
        {dia && delDia.length === 0 && <p className="text-sm text-tenue">Nada agendado para este día.</p>}
        {delDia.map((e) => (
          <div key={e.clave} className="border-b border-linea py-2.5 last:border-0">
            <div className="flex items-center gap-3">
              <Icono>{e.icono ?? '📅'}</Icono>
              <div className="min-w-0 flex-1">
                <p className={`truncate font-semibold ${e.estado === 'hecho' ? 'text-tenue line-through decoration-1' : ''}`}>{e.titulo}</p>
                <p className="text-[12.5px] text-tenue">{e.detalle}</p>
              </div>
              <div className="text-right">
                <p className={`num font-semibold ${e.tipo === 'cobro' ? 'text-positivo' : e.estado === 'informativo' ? 'text-tenue' : ''}`}>
                  {e.tipo === 'cobro' ? '+ ' : ''}{dinero(e.importe, false, e.moneda)}
                </p>
                {e.estado === 'hecho' && <span className="text-[11.5px] font-semibold text-positivo">✓ {e.tipo === 'cobro' ? 'Cobrado' : 'Listo'}</span>}
                {e.estado === 'informativo' && <span className="text-[11.5px] text-tenue">{e.tipo === 'cierre' ? 'Resumen hasta hoy' : 'Falta'}</span>}
              </div>
            </div>
            {e.cuotas && e.cuotas.length > 0 && (
              <ul className="ml-12 mt-1 text-[12.5px] text-tenue">
                {e.cuotas.map((c, i) => <li key={i} className="num flex justify-between gap-2"><span className="truncate">Cuota {c.numero}/{c.de} · {c.descripcion || 'Compra en cuotas'}</span><span>{dinero(c.importe)}</span></li>)}
              </ul>
            )}
          </div>
        ))}
        {delDia.some((e) => (e.tipo === 'pago' || e.tipo === 'cobro') && e.estado === 'pendiente') && (
          <button type="button" onClick={() => irA('vencimientos')} className="mt-2 text-sm font-semibold text-positivo">Registrarlo en Vencimientos ›</button>
        )}
      </Tarjeta>

      <Tarjeta titulo={`Lo que falta en ${MESES[mes - 1]}`}>
        <dl className="num grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-sm">
          <dt>A pagar (vencimientos y resúmenes)</dt><dd className="text-right font-semibold">{dinero(ARS.pagar)}</dd>
          <dt>A cobrar (cobros esperados)</dt><dd className="text-right font-semibold text-positivo">+ {dinero(ARS.cobrar)}</dd>
          {(USD.pagar > 0 || USD.cobrar > 0) && (<>
            <dt>En dólares, a pagar</dt><dd className="text-right font-semibold">{dinero(USD.pagar, false, 'USD')}</dd>
            <dt>En dólares, a cobrar</dt><dd className="text-right font-semibold text-positivo">+ {dinero(USD.cobrar, false, 'USD')}</dd>
          </>)}
        </dl>
        <p className="mt-2 text-[12.5px] text-tenue">Los resúmenes de meses que todavía no cerraron pueden subir con compras nuevas. Los cobros son lo que esperás: se cuentan en tu disponible recién cuando los registrás.</p>
      </Tarjeta>
    </>
  );
}
