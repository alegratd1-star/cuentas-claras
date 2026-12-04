'use client';
import { useEffect, useState } from 'react';
import { pedir } from '@/lib/base';
import { diaMes, dinero } from '@/lib/formato';
import { armar, partes } from '@/core/fechas';
import type { Acciones } from '@/worker/base.worker';
import { BOTON, CAMPO, Cargando } from '@/ui/comunes';

type Datos = ReturnType<Acciones['resumenMes']>;

/** Últimos 12 meses como opciones "AAAA-MM". */
function meses(hoy: string) {
  const { anio, mes } = partes(hoy);
  return Array.from({ length: 12 }, (_, i) => armar(anio, mes - i, 1).slice(0, 7));
}
const nombreMes = (am: string) => new Intl.DateTimeFormat('es-AR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(am + '-01T00:00:00Z'));

/** Resumen mensual pensado para imprimir o "Guardar como PDF" desde el navegador. */
export function Resumen({ hoy }: { hoy: string }) {
  const [mes, setMes] = useState(hoy.slice(0, 7));
  const [d, setD] = useState<Datos>();

  useEffect(() => {
    const { anio, mes: m } = partes(mes + '-01');
    const fin = armar(anio, m, 31);
    setD(undefined);
    pedir('resumenMes', { desde: mes + '-01', hasta: fin < hoy ? fin : hoy }).then(setD);
  }, [mes, hoy]);

  return (
    <>
      <div className="mt-3 flex gap-2 print:hidden">
        <select aria-label="Mes del resumen" className={`${CAMPO} flex-1 py-2`} value={mes} onChange={(e) => setMes(e.target.value)}>
          {meses(hoy).map((m) => <option key={m} value={m}>{nombreMes(m)}</option>)}
        </select>
        <button type="button" className={BOTON} onClick={() => window.print()} disabled={!d}>📄 Guardar PDF</button>
      </div>
      <p className="mt-2 px-1 text-xs text-tenue print:hidden">Se abre la ventana de impresión: elegí “Guardar como PDF” como destino.</p>

      {!d ? <Cargando /> : (
        <article className="mt-3 rounded-[18px] border border-linea bg-superficie p-5 text-[14px] print:mt-0 print:border-0 print:p-0 print:text-black">
          <header className="border-b border-linea pb-3">
            <p className="text-xs uppercase tracking-wide text-tenue">Cuentas Claras · Resumen mensual</p>
            <h2 className="font-serif text-2xl font-semibold text-tinta first-letter:uppercase print:text-black">{nombreMes(mes)}</h2>
            <p className="text-xs text-tenue">Del {diaMes(d.desde)} al {diaMes(d.hasta)} · generado el {diaMes(hoy)}/{hoy.slice(0, 4)}</p>
          </header>

          <section className="num mt-4 grid grid-cols-3 gap-2 text-center">
            <Cifra titulo="Ingresos" valor={d.totalIngresos} />
            <Cifra titulo="Gastos" valor={-d.totalGastos} />
            <Cifra titulo="Resultado" valor={d.totalIngresos - d.totalGastos} />
          </section>

          <Bloque titulo="Gastos por categoría">
            {d.gastos.length === 0 ? <Vacio /> : d.gastos.map((g) => (
              <Linea key={g.id} izq={`${g.icono ?? ''} ${g.nombre}`} der={dinero(g.total)} nota={`${Math.round((g.total / d.totalGastos) * 100)} %`} />
            ))}
          </Bloque>

          <Bloque titulo="Ingresos por categoría">
            {d.ingresos.length === 0 ? <Vacio /> : d.ingresos.map((i) => <Linea key={i.id} izq={`${i.icono ?? ''} ${i.nombre}`} der={dinero(i.total)} />)}
          </Bloque>

          <Bloque titulo={`Saldos al ${diaMes(d.hasta)}`}>
            {d.saldos.map((s) => <Linea key={s.id} izq={s.nombre} der={dinero(s.saldo, false, s.moneda)} nota={s.tipo === 'pasivo' ? 'deuda' : undefined} />)}
            <Linea izq="Deuda total en tarjetas (con cuotas futuras)" der={dinero(d.deudaTarjetas)} />
          </Bloque>

          {d.proximos.length > 0 && (
            <Bloque titulo="Próximos vencimientos">
              {d.proximos.map((c) => <Linea key={c.id} izq={`${diaMes(c.vence)} · ${c.nombre}`} der={dinero(c.importe)} />)}
            </Bloque>
          )}

          {d.monotributo.categoria && d.monotributo.porcentaje !== null && (
            <Bloque titulo="Monotributo">
              <Linea izq={`Cobrado en 12 meses (categoría ${d.monotributo.categoria})`} der={dinero(d.monotributo.ingresos)} nota={`${d.monotributo.porcentaje.toLocaleString('es-AR')} % del tope`} />
            </Bloque>
          )}

          <p className="mt-5 border-t border-linea pt-3 text-[11px] text-tenue">
            Elaborado con los datos que cargaste en Cuentas Claras. Las compras en cuotas se cuentan como gasto una sola vez, por el total, en el mes de la compra.
            No es un documento contable ni reemplaza el asesoramiento de un contador matriculado.
          </p>
        </article>
      )}
    </>
  );
}

function Cifra({ titulo, valor }: { titulo: string; valor: number }) {
  return (
    <div className="rounded-xl bg-suave px-2 py-2.5 print:border print:border-gray-300 print:bg-white">
      <p className="text-[11px] uppercase tracking-wide text-tenue">{titulo}</p>
      <p className={`font-semibold ${valor < 0 ? 'text-alerta' : 'text-tinta'} print:text-black`}>{dinero(valor)}</p>
    </div>
  );
}

function Bloque({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section className="mt-5 break-inside-avoid">
      <h3 className="mb-1 text-[12px] font-semibold uppercase tracking-wide text-tenue">{titulo}</h3>
      {children}
    </section>
  );
}

function Linea({ izq, der, nota }: { izq: string; der: string; nota?: string }) {
  return (
    <div className="num flex items-baseline justify-between gap-3 border-b border-linea py-1.5 last:border-0 print:border-gray-200">
      <span className="min-w-0 truncate">{izq}</span>
      <span className="flex items-baseline gap-2">{nota && <span className="text-[11px] text-tenue">{nota}</span>}<span className="font-semibold">{der}</span></span>
    </div>
  );
}

function Vacio() { return <p className="text-tenue">Sin movimientos.</p>; }
