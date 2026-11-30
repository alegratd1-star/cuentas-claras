'use client';
import { useCallback, useEffect, useState } from 'react';
import { pedir } from '@/lib/base';
import { dinero } from '@/lib/formato';
import type { Acciones } from '@/worker/base.worker';
import { BOTON_2, Cargando, Icono, Tarjeta } from '@/ui/comunes';

type Cuenta = ReturnType<Acciones['cuentas']>[number];

export function Cuentas({ hoy, version, alAgregar, alReiniciar }: { hoy: string; version: number; alAgregar: () => void; alReiniciar: () => void }) {
  const [lista, setLista] = useState<Cuenta[]>();
  const cargar = useCallback(() => pedir('cuentas', { hoy }).then(setLista), [hoy]);
  useEffect(() => { cargar(); }, [cargar, version]);

  if (!lista) return <Cargando />;
  const liquidas = lista.filter((c) => c.tipo === 'activo');
  const tarjetas = lista.filter((c) => c.subtipo === 'tarjeta');
  const agregar = <button type="button" onClick={alAgregar} className="text-sm font-semibold text-positivo">＋ Agregar</button>;

  return (
    <>
      <Tarjeta titulo="Cuentas y billeteras" accion={agregar}>
        {liquidas.length === 0 && <p className="text-sm text-tenue">Todavía no cargaste cuentas.</p>}
        {liquidas.map((c) => <FilaCuenta key={c.id} c={c} detalle={SUBTIPO[c.subtipo ?? ''] ?? ''} />)}
        {liquidas.length > 0 && (
          <p className="num mt-2 flex justify-between border-t border-dashed border-linea pt-2 text-sm font-semibold">
            <span>Total</span><span>{dinero(liquidas.reduce((s, c) => s + c.saldo, 0))}</span>
          </p>
        )}
      </Tarjeta>

      <Tarjeta titulo="Tarjetas · deuda total" accion={agregar}>
        {tarjetas.length === 0 && <p className="text-sm text-tenue">No cargaste tarjetas.</p>}
        {tarjetas.map((c) => <FilaCuenta key={c.id} c={c} detalle={`Cierra el ${c.cierre_dia} · vence el ${c.vencimiento_dia}`} />)}
      </Tarjeta>

      <Tarjeta titulo="Tus datos">
        <p className="text-sm text-tenue">Todo se guarda solo en este dispositivo. Si borrás los datos del navegador, se pierden: pronto vas a poder exportarlos.</p>
        <button type="button" onClick={alReiniciar} className={`${BOTON_2} mt-3 w-full text-sm text-alerta`}>Empezar de cero</button>
      </Tarjeta>
    </>
  );
}

const ICONO: Record<string, string> = { banco: '🏦', billetera: '📱', efectivo: '💵', tarjeta: '💳', inversion: '📈' };
const SUBTIPO: Record<string, string> = { banco: 'Banco', billetera: 'Billetera virtual', efectivo: 'Efectivo', inversion: 'Inversión' };

function FilaCuenta({ c, detalle }: { c: Cuenta; detalle: string }) {
  return (
    <div className="flex items-center gap-3 border-b border-linea py-2.5 last:border-0">
      <Icono>{c.icono ?? ICONO[c.subtipo ?? ''] ?? '🏦'}</Icono>
      <div className="min-w-0 flex-1"><p className="truncate font-semibold">{c.nombre}</p><p className="truncate text-[12.5px] text-tenue">{detalle}</p></div>
      <p className={`num font-semibold ${c.tipo === 'activo' && c.saldo < 0 ? 'text-alerta' : ''}`}>{dinero(c.saldo)}</p>
    </div>
  );
}
