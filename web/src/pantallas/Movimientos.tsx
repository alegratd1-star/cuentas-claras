'use client';
import { useCallback, useEffect, useState } from 'react';
import { pedir } from '@/lib/base';
import { dinero } from '@/lib/formato';
import type { Acciones } from '@/worker/base.worker';
import { BOTON_2, Cargando, Icono, Tarjeta } from '@/ui/comunes';

type Movimiento = ReturnType<Acciones['movimientos']>[number];

const ICONO_TIPO: Record<string, string> = { transferencia: '🔁', pago_tarjeta: '💳', ajuste: '🏁' };
const ETIQUETA_TIPO: Record<string, string> = { transferencia: 'Entre cuentas', pago_tarjeta: 'Pago de tarjeta', ajuste: 'Saldo inicial' };

export function Movimientos({ version, alCambiar }: { version: number; alCambiar: (texto: string) => void }) {
  const [lista, setLista] = useState<Movimiento[]>();
  const [buscar, setBuscar] = useState('');
  const [abierto, setAbierto] = useState<string>();

  const cargar = useCallback(() => pedir('movimientos', { limite: 300 }).then(setLista), []);
  useEffect(() => { cargar(); }, [cargar, version]);

  if (!lista) return <Cargando />;

  const q = buscar.trim().toLowerCase();
  const filtrada = q ? lista.filter((m) => [m.descripcion, m.categoria, m.cuenta].some((t) => t?.toLowerCase().includes(q))) : lista;
  const porDia = new Map<string, Movimiento[]>();
  for (const m of filtrada) porDia.set(m.fecha, [...(porDia.get(m.fecha) ?? []), m]);

  async function anular(m: Movimiento) {
    const texto = `¿Anular "${m.descripcion || m.categoria}" por ${dinero(Math.abs(m.importe))}? Se borra el movimiento y se recalculan los saldos.`;
    if (!window.confirm(texto)) return;
    await pedir('anularOperacion', { id: m.id });
    setAbierto(undefined);
    alCambiar('Movimiento anulado');
  }

  return (
    <>
      <input type="search" aria-label="Buscar movimientos" placeholder="🔍 Buscar por detalle, categoría o cuenta"
        className="mt-3 w-full rounded-xl border border-linea bg-superficie px-3 py-3 text-base" value={buscar} onChange={(e) => setBuscar(e.target.value)} />

      {filtrada.length === 0 && <Tarjeta><p className="text-sm text-tenue">{q ? 'No hay movimientos que coincidan.' : 'Todavía no registraste movimientos. Tocá ＋ para empezar.'}</p></Tarjeta>}

      {[...porDia].map(([fecha, items]) => (
        <Tarjeta key={fecha} titulo={fechaDia(fecha)}>
          {items.map((m) => {
            const positivo = m.importe > 0;
            const neutro = m.tipo === 'transferencia' || m.tipo === 'pago_tarjeta' || m.tipo === 'ajuste';
            return (
              <div key={m.id} className="border-b border-linea last:border-0">
                <button type="button" onClick={() => setAbierto(abierto === m.id ? undefined : m.id)} aria-expanded={abierto === m.id}
                  className="flex w-full items-center gap-3 py-2.5 text-left">
                  <Icono>{m.categoriaIcono ?? ICONO_TIPO[m.tipo] ?? '•'}</Icono>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{m.descripcion || m.categoria || ETIQUETA_TIPO[m.tipo]}</p>
                    <p className="truncate text-[12.5px] text-tenue">
                      {[m.categoria ?? ETIQUETA_TIPO[m.tipo], m.cuenta, m.cuotas].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  <p className={`num font-semibold ${neutro ? 'text-tenue' : positivo ? 'text-positivo' : ''}`}>
                    {neutro ? dinero(Math.abs(m.importe)) : dinero(m.importe, true)}
                  </p>
                </button>
                {abierto === m.id && (
                  <div className="flex items-center justify-between gap-2 pb-3">
                    <p className="text-xs text-tenue">{m.tipo === 'compra_cuotas' ? 'Se cuenta como gasto una sola vez, por el total.' : neutro ? 'No es gasto ni ingreso.' : ''}</p>
                    <button type="button" onClick={() => anular(m)} className={`${BOTON_2} text-sm text-alerta`}>Anular</button>
                  </div>
                )}
              </div>
            );
          })}
        </Tarjeta>
      ))}
      {lista.length >= 300 && <p className="text-center text-xs text-tenue">Se muestran los últimos 300 movimientos.</p>}
    </>
  );
}

function fechaDia(f: string) {
  return new Intl.DateTimeFormat('es-AR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(f + 'T00:00:00Z'));
}
