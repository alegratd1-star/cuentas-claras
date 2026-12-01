'use client';
import { useCallback, useEffect, useState } from 'react';
import { pedir } from '@/lib/base';
import { aCentavos, dinero } from '@/lib/formato';
import { sumarMes } from '@/core/presupuesto';
import type { Acciones } from '@/worker/base.worker';
import { BOTON, BOTON_2, Botones, CAMPO, Cargando, Hoja, Icono, MensajeError, Selector, Tarjeta, useCatalogo } from '@/ui/comunes';

type Datos = ReturnType<Acciones['presupuesto']>;
type Linea = Datos['lineas'][number];

const nombreMes = (m: string) => new Intl.DateTimeFormat('es-AR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${m}-01T00:00:00Z`));
export const colorUso = (porcentaje: number, disponible: number) =>
  disponible < 0 ? { barra: 'bg-alerta', texto: 'text-alerta' } : porcentaje >= 80 ? { barra: 'bg-atencion', texto: 'text-atencion' } : { barra: 'bg-positivo', texto: 'text-positivo' };

/** Presupuesto mensual por categoría, con saldo acumulable e historial de meses anteriores. */
export function Presupuesto({ hoy, version, alCambiar }: { hoy: string; version: number; alCambiar: (t: string) => void }) {
  const actual = hoy.slice(0, 7);
  const [mes, setMes] = useState(actual);
  const [d, setD] = useState<Datos>();
  const [editando, setEditando] = useState<{ categoriaId: string; linea?: Linea }>();
  const [agregando, setAgregando] = useState(false);
  const cargar = useCallback(() => pedir('presupuesto', { mes }).then(setD), [mes]);
  useEffect(() => { cargar(); }, [cargar, version]);
  if (!d) return <Cargando />;

  const t = d.totales;
  const base = t.asignado + Math.max(0, t.arrastre);
  const maxHist = Math.max(1, ...d.historial.map((h) => Math.max(h.asignado, h.gastado)));

  return (
    <>
      <div className="mt-3 flex items-center justify-between">
        <button type="button" aria-label="Mes anterior" className={`${BOTON_2} min-h-10 px-3`} onClick={() => setMes(sumarMes(mes, -1))}>‹</button>
        <p className="font-semibold first-letter:uppercase">{nombreMes(mes)}{mes === actual ? ' · este mes' : ''}</p>
        <button type="button" aria-label="Mes siguiente" className={`${BOTON_2} min-h-10 px-3 disabled:opacity-40`} disabled={mes >= actual} onClick={() => setMes(sumarMes(mes, 1))}>›</button>
      </div>

      <Tarjeta>
        {d.lineas.length === 0 ? (
          <div className="py-2 text-center">
            <p className="text-sm text-tenue">Todavía no hay presupuesto para este mes. Poné un tope a las categorías en las que querés cuidar el gasto.</p>
            <button type="button" className={`${BOTON} mt-3`} onClick={() => setAgregando(true)}>＋ Crear presupuesto</button>
          </div>
        ) : (
          <>
            <p className="text-sm text-tenue">{t.disponible < 0 ? 'Te pasaste' : 'Te queda'}</p>
            <p className={`num font-serif text-[32px] font-semibold ${t.disponible < 0 ? 'text-alerta' : 'text-tinta'}`}>{dinero(Math.abs(t.disponible))}</p>
            <p className="num text-[13px] text-tenue">Gastaste {dinero(t.gastado)} de {dinero(base)}{t.arrastre ? ` (incluye ${dinero(t.arrastre, true)} del mes anterior)` : ''}</p>
            <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-linea">
              <i className={`block h-full rounded-full ${colorUso(base ? Math.round((t.gastado / base) * 100) : 0, t.disponible).barra}`} style={{ width: `${Math.min(100, base ? (t.gastado / base) * 100 : 0)}%` }} />
            </div>
          </>
        )}
      </Tarjeta>

      {d.lineas.length > 0 && (
        <Tarjeta titulo="Por categoría" accion={<button type="button" onClick={() => setAgregando(true)} className="text-sm font-semibold text-positivo">＋ Agregar</button>}>
          {d.lineas.map((l) => {
            const c = colorUso(l.porcentaje, l.disponible);
            return (
              <button key={l.categoriaId} type="button" onClick={() => setEditando({ categoriaId: l.categoriaId, linea: l })} className="block w-full border-b border-linea py-2.5 text-left last:border-0">
                <div className="flex items-center gap-3">
                  <Icono>{l.icono ?? '•'}</Icono>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="truncate font-semibold">{l.nombre}</p>
                      <p className={`num text-sm font-semibold ${c.texto}`}>{l.disponible < 0 ? `te pasaste ${dinero(-l.disponible)}` : `quedan ${dinero(l.disponible)}`}</p>
                    </div>
                    <div className="mt-1 h-2 overflow-hidden rounded-full bg-linea"><i className={`block h-full rounded-full ${c.barra}`} style={{ width: `${Math.min(100, l.porcentaje)}%` }} /></div>
                    <p className="num mt-0.5 text-[12px] text-tenue">
                      {dinero(l.gastado)} de {dinero(l.asignado + Math.max(0, l.arrastre))}
                      {l.arrastre ? ` · ${l.arrastre > 0 ? 'sobró' : 'faltó'} ${dinero(Math.abs(l.arrastre))} el mes anterior` : ''}
                      {l.acumula ? ' · acumula' : ''}
                    </p>
                  </div>
                </div>
              </button>
            );
          })}
        </Tarjeta>
      )}

      {d.sinPresupuesto.length > 0 && (
        <Tarjeta titulo="Gastos sin presupuesto">
          {d.sinPresupuesto.map((s) => (
            <button key={s.categoriaId} type="button" onClick={() => setEditando({ categoriaId: s.categoriaId })} className="num flex w-full items-center justify-between border-b border-linea py-2 text-left text-sm last:border-0">
              <span>{s.icono} {s.nombre}</span><span className="flex items-center gap-2">{dinero(s.gastado)}<span className="text-xs font-semibold text-positivo">Poner tope</span></span>
            </button>
          ))}
        </Tarjeta>
      )}

      <Tarjeta titulo="Últimos 6 meses">
        <div className="flex h-28 items-end gap-2" role="img" aria-label="Presupuesto y gasto de los últimos seis meses">
          {d.historial.map((h) => (
            <button key={h.mes} type="button" onClick={() => setMes(h.mes)} className="flex flex-1 flex-col items-center gap-1" aria-label={`${nombreMes(h.mes)}: gastado ${dinero(h.gastado)} de ${dinero(h.asignado)}`}>
              <div className="flex h-20 w-full items-end justify-center gap-0.5">
                <i className="block w-2.5 rounded-t bg-linea" style={{ height: `${(h.asignado / maxHist) * 100}%` }} />
                <i className={`block w-2.5 rounded-t ${h.gastado > h.asignado + Math.max(0, h.arrastre) && h.asignado ? 'bg-alerta' : 'bg-tinta'}`} style={{ height: `${(h.gastado / maxHist) * 100}%` }} />
              </div>
              <span className={`text-[11px] ${h.mes === mes ? 'font-semibold text-tinta' : 'text-tenue'}`}>{nombreMes(h.mes).slice(0, 3)}</span>
            </button>
          ))}
        </div>
        <p className="mt-2 text-xs text-tenue">Barra clara: presupuesto · oscura: gastado. Tocá un mes para verlo.</p>
      </Tarjeta>

      <p className="px-2 text-xs text-tenue">Las compras en cuotas cuentan por el total en el mes de la compra; los gastos en dólares, con la cotización guardada en cada uno.</p>

      {agregando && <HojaElegirCategoria excluir={d.lineas.map((l) => l.categoriaId)} alCerrar={() => setAgregando(false)} alElegir={(id) => { setAgregando(false); setEditando({ categoriaId: id }); }} />}
      {editando && <HojaPresupuesto mes={mes} categoriaId={editando.categoriaId} linea={editando.linea} alCerrar={() => setEditando(undefined)} alGuardar={(t) => { setEditando(undefined); alCambiar(t); }} />}
    </>
  );
}

function HojaElegirCategoria({ excluir, alCerrar, alElegir }: { excluir: string[]; alCerrar: () => void; alElegir: (id: string) => void }) {
  const catalogo = useCatalogo();
  const opciones = (catalogo?.categoriasGasto ?? []).filter((c) => !excluir.includes(c.id));
  const [id, setId] = useState('');
  const elegido = opciones.some((c) => c.id === id) ? id : opciones[0]?.id ?? '';
  return (
    <Hoja titulo="Elegí una categoría" alCerrar={alCerrar} alEnviar={() => { if (elegido) alElegir(elegido); }}>
      {opciones.length ? <Selector etiqueta="Categoría" valor={elegido} opciones={opciones} alCambiar={setId} /> : <p className="mb-3 text-sm text-tenue">Todas las categorías ya tienen presupuesto.</p>}
      <button className={`${BOTON} w-full`} disabled={!elegido}>Seguir</button>
    </Hoja>
  );
}

function HojaPresupuesto({ mes, categoriaId, linea, alCerrar, alGuardar }: { mes: string; categoriaId: string; linea?: Linea; alCerrar: () => void; alGuardar: (t: string) => void }) {
  const catalogo = useCatalogo();
  const nombre = linea?.nombre ?? catalogo?.categoriasGasto.find((c) => c.id === categoriaId)?.nombre ?? '';
  const [monto, setMonto] = useState(linea ? new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 }).format(linea.asignado / 100) : '');
  const [acumula, setAcumula] = useState(linea?.acumula ?? false);
  const [negativo, setNegativo] = useState(linea?.acumulaNegativo ?? false);
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);

  async function guardar() {
    setError('');
    const c = aCentavos(monto);
    if (c === null) { setError('Escribí un importe válido, por ejemplo 150.000'); return; }
    setGuardando(true);
    try {
      await pedir('guardarPresupuesto', { categoriaId, mes, monto: c, acumula, acumulaNegativo: negativo });
      alGuardar(`Presupuesto de ${nombre} guardado`);
    } catch (e) { setError((e as Error).message); setGuardando(false); }
  }

  return (
    <Hoja titulo={`Presupuesto · ${nombre}`} alCerrar={alCerrar} alEnviar={guardar}>
      <label className="mb-3 block text-sm">Tope por mes
        <input className={`${CAMPO} num mt-1 text-xl`} inputMode="decimal" placeholder="$ 0" autoFocus value={monto} onChange={(e) => setMonto(e.target.value)} />
      </label>
      <p className="-mt-1 mb-3 text-xs text-tenue">Vale desde {nombreMes(mes)} y para los meses siguientes, hasta que lo cambies. Los meses anteriores no cambian.</p>
      <label className="mb-2 flex min-h-11 items-center gap-3 text-sm">
        <input type="checkbox" className="size-5 accent-[var(--color-tinta)]" checked={acumula} onChange={(e) => setAcumula(e.target.checked)} />
        Lo que sobra pasa al mes siguiente
      </label>
      {acumula && (
        <label className="mb-3 ml-8 flex min-h-11 items-center gap-3 text-sm">
          <input type="checkbox" className="size-5 accent-[var(--color-tinta)]" checked={negativo} onChange={(e) => setNegativo(e.target.checked)} />
          Si me paso, descontarlo el mes siguiente
        </label>
      )}
      <MensajeError texto={error} />
      <Botones guardando={guardando} alCancelar={alCerrar} />
      {linea && (
        <button type="button" className="mt-3 w-full text-sm font-semibold text-tenue"
          onClick={async () => { await pedir('quitarPresupuesto', { categoriaId, mes }); alGuardar(`Sin presupuesto para ${nombre} desde ${nombreMes(mes)}`); }}>
          Quitar presupuesto desde este mes
        </button>
      )}
    </Hoja>
  );
}
