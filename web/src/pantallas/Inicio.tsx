'use client';
import { useEffect, useState } from 'react';
import { pedir } from '@/lib/base';
import { diaMes, dinero, diasHasta } from '@/lib/formato';
import type { Acciones } from '@/worker/base.worker';
import { Cargando, Fila, Icono, Tarjeta, textoVence, tonoVence } from '@/ui/comunes';
import { COLOR_SEMAFORO } from './Monotributo';
import { colorUso } from './Presupuesto';

type Panel = ReturnType<Acciones['panel']>;
export const DIAS_HORIZONTE = 14;

export function Inicio({ hoy, version, irA }: { hoy: string; version: number; irA: (p: 'vencimientos' | 'monotributo' | 'asistente' | 'movimientos' | 'presupuesto' | 'metas') => void }) {
  const [panel, setPanel] = useState<Panel>();
  useEffect(() => { pedir('panel', { hoy, dias: DIAS_HORIZONTE }).then(setPanel); }, [hoy, version]);
  if (!panel) return <Cargando texto="Abriendo tus datos…" />;

  const d = panel.disponible;
  const maxCat = Math.max(1, ...panel.gastosMes.map((c) => c.total));
  const aItem = (c: Panel['proximos'][number]) => ({ clave: c.id, icono: c.icono ?? '📅', nombre: c.nombre, detalle: c.recurrencia ? 'Todos los meses' : 'Única vez', vence: c.vence, importe: c.importe });
  const vencimientos = [
    ...d.compromisos.map(aItem),
    ...panel.proximos.filter((c) => !d.compromisos.some((x) => x.id === c.id)).map(aItem),
    ...d.tarjetas.map((t) => ({ clave: t.tarjetaId, icono: '💳', nombre: `Resumen ${t.nombre}`, detalle: `Cerró el ${diaMes(t.cierre)}`, vence: t.vence, importe: t.importe })),
  ].sort((a, b) => a.vence.localeCompare(b.vence)).slice(0, 5);

  return (
    <>
      <Tarjeta>
        <p className="text-sm text-tenue">Disponible real</p>
        <p className={`num my-1 font-serif text-[40px] font-semibold leading-tight ${d.disponible < 0 ? 'text-alerta' : 'text-tinta'}`}>{dinero(d.disponible)}</p>
        <p className="text-[13px] text-tenue">después de pagar lo que vence hasta el {diaMes(d.horizonte)}</p>
        <dl className="num mt-3 grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 border-t border-dashed border-linea pt-3 text-sm">
          <dt>Saldos en tus cuentas</dt><dd className="text-right">{dinero(d.totalSaldos)}</dd>
          {d.compromisos.map((c) => (<Fila key={c.id} izq={`− ${c.nombre} (${diaMes(c.vence)})`} der={dinero(-c.importe)} />))}
          {d.tarjetas.map((t) => (<Fila key={t.tarjetaId} izq={`− Resumen ${t.nombre} (${diaMes(t.vence)})`} der={dinero(-t.importe)} />))}
          {d.apartadoMetas > 0 && <Fila izq="− Apartado para metas" der={dinero(-d.apartadoMetas)} />}
          <dt className="font-bold text-tinta">Disponible real</dt><dd className="text-right font-bold text-tinta">{dinero(d.disponible)}</dd>
        </dl>
        {panel.proyeccion.diasRestantes > 0 && (
          <p className="mt-3 rounded-xl bg-suave px-3 py-2 text-[13px] text-tenue">
            📈 Si seguís gastando como hasta ahora (unos {dinero(panel.proyeccion.gastoDiario)} por día de tus cuentas), llegarías a fin de mes con
            {' '}<b className={`num ${panel.proyeccion.estimado < 0 ? 'text-alerta' : 'text-tinta'}`}>{dinero(panel.proyeccion.estimado)}</b>. Es una estimación.
          </p>
        )}
      </Tarjeta>

      {panel.disponible.dolares.saldos.length > 0 && (
        <Tarjeta titulo="Tus dólares">
          <div className="flex items-baseline justify-between">
            <p className="num font-serif text-[28px] font-semibold text-tinta">{dinero(panel.disponible.dolares.totalSaldos, false, 'USD')}</p>
            {panel.dolar.equivalente !== null && <p className="num text-sm text-tenue">≈ {dinero(panel.dolar.equivalente)}</p>}
          </div>
          <p className="text-[12.5px] text-tenue">
            {panel.dolar.cotizacion ? `Equivalente informativo con el dólar ${panel.dolar.nombre} del ${diaMes(panel.dolar.cotizacion.fecha)}: no se suma a tu disponible en pesos.` : 'Cargá una cotización en Cuentas → Dólar y cotizaciones para ver el equivalente en pesos.'}
          </p>
          {panel.disponible.dolares.compromisos.length > 0 && (
            <p className="mt-1 text-[12.5px] text-tenue">Vencen en dólares {dinero(panel.disponible.dolares.totalSaldos - panel.disponible.dolares.disponible, false, 'USD')}; te quedan {dinero(panel.disponible.dolares.disponible, false, 'USD')}.</p>
          )}
        </Tarjeta>
      )}

      {panel.porRevisar > 0 && (
        <button type="button" onClick={() => irA('movimientos')}
          className="my-3 flex w-full items-center gap-3 rounded-[18px] border border-atencion bg-atencion-suave px-4 py-3 text-left text-atencion">
          <span className="text-lg">📝</span>
          <span className="flex-1 text-sm font-semibold">Tenés {panel.porRevisar} {panel.porRevisar === 1 ? 'movimiento' : 'movimientos'} para revisar</span>
          <span aria-hidden>›</span>
        </button>
      )}

      <button type="button" onClick={() => irA('asistente')}
        className="my-3 flex w-full items-center gap-3 rounded-[18px] border border-linea bg-superficie px-4 py-3 text-left text-tenue">
        <span className="text-lg">💬</span><span className="flex-1">Preguntale a tus números…</span><span aria-hidden>›</span>
      </button>

      <Tarjeta titulo="Próximos vencimientos" accion={<button type="button" onClick={() => irA('vencimientos')} className="text-sm font-semibold text-positivo">Ver todos</button>}>
        {vencimientos.length === 0 && <p className="text-sm text-tenue">No tenés vencimientos cargados.</p>}
        {vencimientos.map((v) => {
          const dias = diasHasta(hoy, v.vence);
          return (
            <div key={v.clave + v.vence} className="flex items-center gap-3 border-b border-linea py-2.5 last:border-0">
              <Icono>{v.icono}</Icono>
              <div className="min-w-0 flex-1"><p className="truncate font-semibold">{v.nombre}</p><p className="text-[12.5px] text-tenue">{v.detalle}</p></div>
              <div className="text-right">
                <p className="num font-semibold">{dinero(v.importe)}</p>
                <span className={`inline-block rounded-full px-2 py-0.5 text-[11.5px] font-semibold ${tonoVence(dias)}`}>{textoVence(dias)}</span>
              </div>
            </div>
          );
        })}
      </Tarjeta>

      {panel.tarjetas.deuda > 0 && (
        <Tarjeta titulo="Tarjetas">
          <div className="flex items-center gap-3">
            <Icono>💳</Icono>
            <div className="flex-1"><p className="font-semibold">Deuda total en tarjetas</p><p className="text-[12.5px] text-tenue">incluye {panel.tarjetas.cuotasFuturas.length} {panel.tarjetas.cuotasFuturas.length === 1 ? 'cuota que todavía no entró' : 'cuotas que todavía no entraron'} en un resumen</p></div>
            <p className="num font-semibold">{dinero(panel.tarjetas.deuda)}</p>
          </div>
        </Tarjeta>
      )}

      <Tarjeta titulo="Presupuesto del mes" accion={<button type="button" onClick={() => irA('presupuesto')} className="text-sm font-semibold text-positivo">{panel.presupuesto.lineas.length ? 'Ver detalle' : 'Crear'}</button>}>
        {panel.presupuesto.lineas.length === 0 ? (
          <p className="text-sm text-tenue">Poné un tope a las categorías que querés cuidar y mirá cuánto te queda en cada una.</p>
        ) : (
          <>
            <div className="flex items-baseline justify-between text-sm">
              <span className={`font-semibold ${panel.presupuesto.totales.disponible < 0 ? 'text-alerta' : 'text-tinta'}`}>{panel.presupuesto.totales.disponible < 0 ? `Te pasaste ${dinero(-panel.presupuesto.totales.disponible)}` : `Te quedan ${dinero(panel.presupuesto.totales.disponible)}`}</span>
              <span className="num text-tenue">de {dinero(panel.presupuesto.totales.asignado + Math.max(0, panel.presupuesto.totales.arrastre))}</span>
            </div>
            {panel.presupuesto.lineas.slice(0, 3).map((l) => (
              <div key={l.categoriaId} className="mt-2 grid grid-cols-[110px_1fr_auto] items-center gap-2 text-[13px]">
                <span className="truncate">{l.icono} {l.nombre}</span>
                <div className="h-2 overflow-hidden rounded-full bg-linea"><i className={`block h-full rounded-full ${colorUso(l.porcentaje, l.disponible).barra}`} style={{ width: `${Math.min(100, l.porcentaje)}%` }} /></div>
                <span className={`num ${l.disponible < 0 ? 'text-alerta' : 'text-tenue'}`}>{l.porcentaje} %</span>
              </div>
            ))}
          </>
        )}
      </Tarjeta>

      <Tarjeta titulo="Metas" accion={<button type="button" onClick={() => irA('metas')} className="text-sm font-semibold text-positivo">{panel.metas.length ? 'Ver todas' : 'Crear'}</button>}>
        {panel.metas.length === 0 ? (
          <p className="text-sm text-tenue">Ponete un objetivo (vacaciones, un fondo de emergencia, algo en dólares) y seguí cuánto te falta.</p>
        ) : panel.metas.slice(0, 3).map((m) => (
          <div key={m.id} className="mt-1.5 first:mt-0">
            <div className="flex items-baseline justify-between text-[13px]">
              <span className="truncate font-semibold">{m.icono ?? '🎯'} {m.nombre}</span>
              <span className="num text-tenue">{dinero(m.acumulado, false, m.moneda)} de {dinero(m.objetivo, false, m.moneda)}</span>
            </div>
            <div className="mt-1 h-2 overflow-hidden rounded-full bg-linea"><i className={`block h-full rounded-full ${m.completada ? 'bg-positivo' : 'bg-tinta'}`} style={{ width: `${m.porcentaje}%` }} /></div>
          </div>
        ))}
      </Tarjeta>

      <Tarjeta titulo="Monotributo" accion={<button type="button" onClick={() => irA('monotributo')} className="text-sm font-semibold text-positivo">Ver detalle</button>}>
        {panel.monotributo.porcentaje !== null && panel.monotributo.color ? (
          <>
            <div className="flex items-baseline justify-between text-sm">
              <span className={`font-semibold ${COLOR_SEMAFORO[panel.monotributo.color].texto}`}>{COLOR_SEMAFORO[panel.monotributo.color].etiqueta}</span>
              <span className="num text-tenue">{panel.monotributo.porcentaje.toLocaleString('es-AR')} % del tope {panel.monotributo.categoria}</span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-linea"><i className={`block h-full rounded-full ${COLOR_SEMAFORO[panel.monotributo.color].barra}`} style={{ width: `${Math.min(100, panel.monotributo.porcentaje)}%` }} /></div>
          </>
        ) : (
          <p className="text-sm text-tenue">Elegí tu categoría para ver si te acercás al tope.</p>
        )}
      </Tarjeta>

      <Tarjeta titulo={`Gastos de ${new Intl.DateTimeFormat('es-AR', { month: 'long', timeZone: 'UTC' }).format(new Date(hoy + 'T00:00:00Z'))}`}>
        {panel.gastosMes.length === 0 && <p className="text-sm text-tenue">Todavía no registraste gastos este mes.</p>}
        {panel.gastosMes.map((c) => (
          <div key={c.id} className="grid grid-cols-[130px_1fr_auto] items-center gap-2.5 py-1.5 text-sm">
            <span className="truncate">{c.icono} {c.nombre}</span>
            <div className="h-2 overflow-hidden rounded-full bg-linea"><i className="block h-full rounded-full bg-tinta" style={{ width: `${(c.total / maxCat) * 100}%` }} /></div>
            <span className="num">{dinero(c.total)}</span>
          </div>
        ))}
      </Tarjeta>
    </>
  );
}
