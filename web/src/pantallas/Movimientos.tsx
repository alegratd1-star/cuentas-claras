'use client';
import { useCallback, useEffect, useState } from 'react';
import { pedir } from '@/lib/base';
import { dinero } from '@/lib/formato';
import type { Acciones } from '@/worker/base.worker';
import { BOTON, BOTON_2, CAMPO, Cargando, Icono, Tarjeta, useCatalogo } from '@/ui/comunes';
import { diaMes } from '@/lib/formato';
import { HojaAprender } from './HojaAprender';

type Pendiente = ReturnType<Acciones['paraRevisar']>[number];

/** Lo cargado por texto/voz o en "Otros": se confirma o se corrige la categoría. */
function BandejaRevision({ version, alCambiar, alCorregir }: { version: number; alCambiar: (t: string) => void; alCorregir: (operacionId: string) => void }) {
  const [items, setItems] = useState<Pendiente[]>();
  const catalogo = useCatalogo();
  useEffect(() => { pedir('paraRevisar').then(setItems); }, [version]);
  if (!items?.length || !catalogo) return null;

  return (
    <Tarjeta titulo={`Para revisar · ${items.length}`}>
      <p className="-mt-1 mb-2 text-xs text-tenue">Movimientos dictados, escritos, importados o cargados en “Otros”. Confirmá la categoría o cambiala.</p>
      {items.map((m) => {
        const opciones = m.tipoCategoria === 'ingreso' ? catalogo.categoriasIngreso : catalogo.categoriasGasto;
        return (
          <div key={m.id} className="border-b border-linea py-2.5 last:border-0">
            <div className="flex items-baseline justify-between gap-2">
              <p className="min-w-0 truncate font-semibold">{m.descripcion || m.categoria}</p>
              <p className={`num font-semibold ${m.tipoCategoria === 'ingreso' ? 'text-positivo' : ''}`}>{dinero(m.tipoCategoria === 'ingreso' ? m.importe : -m.importe, true, m.moneda)}</p>
            </div>
            <p className="text-[12px] text-tenue">{diaMes(m.fecha)} · {m.cuenta} · {m.origen === 'voz' ? '🎤 dictado' : m.origen === 'texto' ? '✍️ escrito' : m.origen === 'importacion' ? '📥 importado' : 'cargado a mano'}</p>
            <div className="mt-1.5 flex gap-2">
              <select aria-label={`Categoría de ${m.descripcion || m.categoria}`} className={`${CAMPO} flex-1 py-2 text-sm`} defaultValue={m.categoriaId}
                onChange={async (e) => { await pedir('cambiarCategoria', { id: m.id, categoriaId: e.target.value }); alCambiar('Categoría cambiada'); alCorregir(m.id); }}>
                {opciones.map((c) => <option key={c.id} value={c.id}>{c.icono ? `${c.icono} ` : ''}{c.nombre}</option>)}
              </select>
              <button type="button" className={`${BOTON} min-h-10 text-sm`}
                onClick={async () => { await pedir('marcarRevisada', { id: m.id }); alCambiar('Listo, revisado'); }}>Está bien</button>
            </div>
          </div>
        );
      })}
    </Tarjeta>
  );
}

type Movimiento = ReturnType<Acciones['movimientos']>[number];

const ICONO_TIPO: Record<string, string> = { transferencia: '🔁', pago_tarjeta: '💳', ajuste: '🏁', cambio: '💱' };
const ETIQUETA_TIPO: Record<string, string> = { transferencia: 'Entre cuentas', pago_tarjeta: 'Pago de tarjeta', ajuste: 'Saldo inicial', cambio: 'Cambio de moneda' };

export function Movimientos({ version, alCambiar }: { version: number; alCambiar: (texto: string) => void }) {
  const [lista, setLista] = useState<Movimiento[]>();
  const [buscar, setBuscar] = useState('');
  const [abierto, setAbierto] = useState<string>();
  // Después de corregir una categoría se ofrece aprender la regla (solo si la persona confirma).
  const [aprender, setAprender] = useState<string>();

  const catalogo = useCatalogo();
  const cargar = useCallback(() => pedir('movimientos', { limite: 300 }).then(setLista), []);
  useEffect(() => { cargar(); }, [cargar, version]);

  if (!lista) return <Cargando />;

  const q = buscar.trim().toLowerCase();
  const filtrada = q ? lista.filter((m) => [m.descripcion, m.categoria, m.cuenta].some((t) => t?.toLowerCase().includes(q))) : lista;
  const porDia = new Map<string, Movimiento[]>();
  for (const m of filtrada) porDia.set(m.fecha, [...(porDia.get(m.fecha) ?? []), m]);

  async function anular(m: Movimiento) {
    const texto = `¿Anular "${m.descripcion || m.categoria}" por ${dinero(Math.abs(m.importe), false, m.moneda)}? Sale de saldos y reportes y va a la papelera, desde donde lo podés restaurar.\n\nSi querés, escribí el motivo (opcional):`;
    const motivo = window.prompt(texto, '');
    if (motivo === null) return;
    await pedir('anularOperacion', { id: m.id, motivo: motivo.trim() });
    setAbierto(undefined);
    alCambiar('Movimiento anulado');
  }

  async function recategorizar(m: Movimiento, categoriaId: string) {
    try {
      await pedir('cambiarCategoria', { id: m.id, categoriaId });
      alCambiar('Categoría cambiada');
      setAprender(m.id);
    } catch (e) { window.alert((e as Error).message); }
  }

  return (
    <>
      <BandejaRevision version={version} alCambiar={alCambiar} alCorregir={setAprender} />
      {aprender && <HojaAprender operacionId={aprender} alCerrar={() => setAprender(undefined)} alCambiar={(t) => { setAprender(undefined); alCambiar(t); }} />}
      <input type="search" aria-label="Buscar movimientos" placeholder="🔍 Buscar por detalle, categoría o cuenta"
        className="mt-3 w-full rounded-xl border border-linea bg-superficie px-3 py-3 text-base" value={buscar} onChange={(e) => setBuscar(e.target.value)} />

      {filtrada.length === 0 && <Tarjeta><p className="text-sm text-tenue">{q ? 'No hay movimientos que coincidan.' : 'Todavía no registraste movimientos. Tocá ＋ para empezar.'}</p></Tarjeta>}

      {[...porDia].map(([fecha, items]) => (
        <Tarjeta key={fecha} titulo={fechaDia(fecha)}>
          {items.map((m) => {
            const positivo = m.importe > 0;
            const neutro = m.tipo === 'transferencia' || m.tipo === 'pago_tarjeta' || m.tipo === 'ajuste' || m.tipo === 'cambio';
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
                    {neutro && m.tipo !== 'cambio' ? dinero(Math.abs(m.importe), false, m.moneda) : dinero(m.importe, true, m.moneda)}
                  </p>
                </button>
                {abierto === m.id && catalogo && (m.tipo === 'gasto' || m.tipo === 'ingreso' || m.tipo === 'compra_cuotas') && (
                  <label className="block pb-2 text-xs text-tenue">Categoría
                    <select className={`${CAMPO} mt-1 py-2 text-sm`}
                      value={(m.tipo === 'ingreso' ? catalogo.categoriasIngreso : catalogo.categoriasGasto).find((c) => c.nombre === m.categoria)?.id ?? ''}
                      onChange={(e) => recategorizar(m, e.target.value)}>
                      {(m.tipo === 'ingreso' ? catalogo.categoriasIngreso : catalogo.categoriasGasto).map((c) => (
                        <option key={c.id} value={c.id}>{c.icono ? `${c.icono} ` : ''}{c.nombre}</option>
                      ))}
                    </select>
                  </label>
                )}
                {abierto === m.id && (
                  <div className="flex items-center justify-between gap-2 pb-3">
                    <p className="text-xs text-tenue">{m.tipo === 'compra_cuotas' ? 'Se cuenta como gasto una sola vez, por el total.' : m.tipo === 'cambio' ? `Cambio de moneda a ${dinero(m.cotizacion ?? 0)} por dólar. No es gasto ni ingreso.` : neutro ? 'No es gasto ni ingreso.' : m.moneda === 'USD' && m.cotizacion ? `Cotización guardada: ${dinero(m.cotizacion)} por dólar.` : ''}</p>
                    <button type="button" onClick={() => anular(m)} className={`${BOTON_2} text-sm text-alerta`}>Anular</button>
                  </div>
                )}
              </div>
            );
          })}
        </Tarjeta>
      ))}
      {lista.length >= 300 && <p className="text-center text-xs text-tenue">Se muestran los últimos 300 movimientos.</p>}
      <Papelera version={version} alCambiar={alCambiar} />
    </>
  );
}

type Anulada = ReturnType<Acciones['papelera']>[number];

/** Lo anulado no se borra: queda acá y se puede restaurar tal cual estaba. */
function Papelera({ version, alCambiar }: { version: number; alCambiar: (t: string) => void }) {
  const [items, setItems] = useState<Anulada[]>();
  const [ver, setVer] = useState(false);
  useEffect(() => { pedir('papelera').then(setItems); }, [version]);
  if (!items?.length) return null;

  async function restaurar(a: Anulada) {
    try {
      await pedir('restaurarOperacion', { id: a.id });
      alCambiar('Movimiento restaurado');
    } catch (e) { window.alert((e as Error).message); }
  }

  return (
    <Tarjeta>
      <button type="button" onClick={() => setVer(!ver)} aria-expanded={ver} className="flex w-full items-center justify-between text-left text-sm font-semibold">
        <span>🗑️ Papelera · {items.length} anulado{items.length === 1 ? '' : 's'}</span>
        <span className="text-tenue">{ver ? 'Ocultar' : 'Ver'}</span>
      </button>
      {ver && items.map((a) => (
        <div key={a.id} className="flex items-center gap-3 border-b border-linea py-2.5 last:border-0">
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold">{a.descripcion || ETIQUETA_TIPO[a.tipo] || 'Movimiento'}</p>
            <p className="truncate text-[12px] text-tenue">{diaMes(a.fecha)} · {dinero(a.importe, false, a.moneda)}{a.motivo ? ` · ${a.motivo}` : ''}</p>
          </div>
          <button type="button" onClick={() => restaurar(a)} className={`${BOTON_2} text-sm`}>Restaurar</button>
        </div>
      ))}
    </Tarjeta>
  );
}

function fechaDia(f: string) {
  return new Intl.DateTimeFormat('es-AR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(f + 'T00:00:00Z'));
}
