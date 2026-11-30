'use client';
import { useEffect, useState } from 'react';
import { pedir } from '@/lib/base';
import { diaMes, dinero, diasHasta } from '@/lib/formato';
import type { Acciones } from '@/worker/base.worker';
import { Cargando, Fila, Icono, Tarjeta, textoVence, tonoVence } from '@/ui/comunes';

type Panel = ReturnType<Acciones['panel']>;
export const DIAS_HORIZONTE = 14;

export function Inicio({ hoy, version, irA }: { hoy: string; version: number; irA: (p: 'vencimientos') => void }) {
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
          <dt className="font-bold text-tinta">Disponible real</dt><dd className="text-right font-bold text-tinta">{dinero(d.disponible)}</dd>
        </dl>
      </Tarjeta>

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
