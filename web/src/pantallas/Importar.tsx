'use client';
import { useEffect, useRef, useState } from 'react';
import { pedir } from '@/lib/base';
import { diaMes, dinero } from '@/lib/formato';
import type { Columnas, EstadoFila } from '@/core/importar';
import type { Acciones } from '@/worker/base.worker';
import { BOTON, BOTON_2, CAMPO, MensajeError, Selector, Tarjeta, useCatalogo } from '@/ui/comunes';
import { CampoCotizacion, useCotizacion } from '@/ui/dolar';

type Resultado = ReturnType<Acciones['proponerImportacion']>;

const ETIQUETA: Record<EstadoFila, string> = {
  nueva: 'Nuevo',
  duplicada: 'Ya estaba cargado',
  repetida_en_archivo: 'Repetido en el archivo',
  invalida: 'No se pudo leer',
  pago_tarjeta: 'Pago de la tarjeta',
};

/** Importar movimientos desde el CSV que descargás del banco o de la billetera. */
export function Importar({ alCambiar }: { alCambiar: (t: string) => void }) {
  const catalogo = useCatalogo();
  const [texto, setTexto] = useState('');
  const [archivo, setArchivo] = useState('');
  const [cuentaId, setCuentaId] = useState('');
  const [columnas, setColumnas] = useState<Columnas | null>(null);
  const [encabezado, setEncabezado] = useState<number | undefined>();
  const [res, setRes] = useState<Resultado>();
  const [elegidas, setElegidas] = useState<Set<number>>(new Set());
  const [error, setError] = useState('');
  const [importando, setImportando] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const cuentas = catalogo?.medios ?? [];
  const cta = cuentas.some((c) => c.id === cuentaId) ? cuentaId : cuentas[0]?.id ?? '';
  const enDolares = cuentas.find((c) => c.id === cta)?.moneda === 'USD';
  const cot = useCotizacion(new Date().toISOString().slice(0, 10), enDolares);

  // Cada vez que cambia el archivo, la cuenta o las columnas, se recalcula la propuesta.
  useEffect(() => {
    if (!texto || !cta) return;
    setError('');
    pedir('proponerImportacion', { texto, cuentaId: cta, columnas: columnas ?? undefined, encabezado })
      .then((r) => {
        setRes(r);
        if (!columnas && r.columnas) setColumnas(r.columnas);
        setElegidas(new Set(r.propuesta.filter((f) => f.estado === 'nueva').map((f) => f.indice)));
      })
      .catch((e) => setError((e as Error).message));
  }, [texto, cta, columnas, encabezado]);

  async function leerArchivo(f: File) {
    setArchivo(f.name); setColumnas(null); setEncabezado(undefined); setRes(undefined);
    const bytes = new Uint8Array(await f.arrayBuffer());
    // Algunos bancos exportan en Windows-1252 en vez de UTF-8: si hay caracteres inválidos, se reintenta.
    let t = new TextDecoder('utf-8').decode(bytes);
    if (t.includes('�')) t = new TextDecoder('windows-1252').decode(bytes);
    setTexto(t);
  }

  async function importar() {
    if (!res) return;
    const filas = res.propuesta.filter((f) => elegidas.has(f.indice) && f.fecha && f.importe)
      .map((f) => ({ fecha: f.fecha!, descripcion: f.descripcion, importe: f.importe!, categoriaId: f.categoriaId, ...(archivo ? { ref: `${archivo}#${f.indice + 1}` } : {}) }));
    if (!filas.length) { setError('No elegiste ningún movimiento para importar'); return; }
    if (enDolares && !cot.valor()) { setError('Es una cuenta en dólares: escribí la cotización'); return; }
    setImportando(true);
    try {
      await pedir('importarFilas', { cuentaId: cta, filas, ...(enDolares ? { cotizacion: { valor: cot.valor() ?? 0, tipo: cot.tipo } } : {}) });
      alCambiar(`${filas.length === 1 ? 'Importado 1 movimiento' : `Importados ${filas.length} movimientos`}. Revisalos en Movimientos → Para revisar.`);
      setTexto(''); setArchivo(''); setRes(undefined); setColumnas(null);
    } catch (e) { setError((e as Error).message); }
    setImportando(false);
  }

  const cuenta = (n: EstadoFila) => res?.propuesta.filter((f) => f.estado === n).length ?? 0;
  const opcionesColumna = (res?.encabezados ?? []).map((h, i) => ({ id: String(i), nombre: h || `Columna ${i + 1}`, icono: null }));
  const total = res?.propuesta.filter((f) => elegidas.has(f.indice)).reduce((s, f) => s + (f.importe ?? 0), 0) ?? 0;

  return (
    <>
      <Tarjeta titulo="1 · Elegí el archivo">
        <p className="mb-3 text-sm text-tenue">Descargá los movimientos desde tu home banking o tu billetera en formato <b>CSV</b> (a veces dice “Excel / CSV”) y elegilo acá. El archivo se lee en tu teléfono: no se sube a ningún lado.</p>
        <button type="button" className={`${BOTON_2} w-full`} onClick={() => input.current?.click()}>📥 {archivo || 'Elegir archivo CSV'}</button>
        <input ref={input} type="file" accept=".csv,text/csv,.txt" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) leerArchivo(f); }} />
      </Tarjeta>

      {texto && catalogo && (
        <Tarjeta titulo="2 · ¿De qué cuenta son?">
          <Selector etiqueta="Cuenta" valor={cta} opciones={cuentas} alCambiar={setCuentaId} />
          {enDolares && <CampoCotizacion c={cot} etiqueta="Cotización para ver estos gastos en pesos" />}
          {res && (
            <details open={!res.columnas}>
              <summary className="cursor-pointer text-sm font-semibold text-positivo">Columnas del archivo {res.columnas ? '(detectadas)' : '(elegilas)'}</summary>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <SelectorColumna etiqueta="Fecha" valor={columnas?.fecha} opciones={opcionesColumna} alCambiar={(v) => setColumnas({ ...(columnas ?? base()), fecha: v! })} />
                <SelectorColumna etiqueta="Descripción" valor={columnas?.descripcion} opciones={opcionesColumna} alCambiar={(v) => setColumnas({ ...(columnas ?? base()), descripcion: v! })} />
                <SelectorColumna etiqueta="Importe (con signo)" valor={columnas?.importe} opciones={opcionesColumna} opcional
                  alCambiar={(v) => setColumnas({ ...(columnas ?? base()), importe: v, ...(v !== null ? { debito: null, credito: null } : {}) })} />
                <div />
                <SelectorColumna etiqueta="Débito (salidas)" valor={columnas?.debito} opciones={opcionesColumna} opcional
                  alCambiar={(v) => setColumnas({ ...(columnas ?? base()), debito: v, importe: null })} />
                <SelectorColumna etiqueta="Crédito (entradas)" valor={columnas?.credito} opciones={opcionesColumna} opcional
                  alCambiar={(v) => setColumnas({ ...(columnas ?? base()), credito: v, importe: null })} />
              </div>
              <label className="mt-2 block text-xs text-tenue">Fila de títulos (1 = la primera)
                <input type="number" min={1} className={`${CAMPO} mt-1 py-1.5 text-sm`} value={(encabezado ?? res.encabezado) + 1}
                  onChange={(e) => { setEncabezado(Math.max(0, Number(e.target.value) - 1)); setColumnas(null); }} />
              </label>
            </details>
          )}
        </Tarjeta>
      )}

      <MensajeError texto={error} />

      {res && res.columnas && (
        <Tarjeta titulo="3 · Revisá antes de importar">
          <p className="mb-2 text-sm">
            <b>{cuenta('nueva')}</b> {cuenta('nueva') === 1 ? 'nuevo' : 'nuevos'} · <b>{cuenta('duplicada')}</b> {cuenta('duplicada') === 1 ? 'ya estaba cargado' : 'ya estaban cargados'}
            {cuenta('repetida_en_archivo') > 0 && <> · {cuenta('repetida_en_archivo')} {cuenta('repetida_en_archivo') === 1 ? 'repetido' : 'repetidos'}</>}
            {cuenta('pago_tarjeta') > 0 && <> · {cuenta('pago_tarjeta')} {cuenta('pago_tarjeta') === 1 ? 'pago' : 'pagos'} de tarjeta</>}
            {cuenta('invalida') > 0 && <> · {cuenta('invalida')} sin leer</>}
          </p>
          <p className="mb-3 text-xs text-tenue">Lo “ya cargado” coincide en importe con un movimiento tuyo de hasta 3 días de diferencia: viene destildado para no duplicarlo. Los pagos del resumen de una tarjeta se cargan desde la cuenta que paga (Entre cuentas).</p>
          <ul className="max-h-[50vh] overflow-auto">
            {res.propuesta.map((f) => {
              const seleccionable = f.estado === 'nueva' || f.estado === 'duplicada';
              return (
                <li key={f.indice} className="border-b border-linea py-2 last:border-0">
                  <label className={`flex items-start gap-3 ${seleccionable ? '' : 'opacity-50'}`}>
                    <input type="checkbox" className="mt-1 size-5 accent-[var(--color-tinta)]" disabled={!seleccionable} checked={elegidas.has(f.indice)}
                      onChange={(e) => { const s = new Set(elegidas); if (e.target.checked) s.add(f.indice); else s.delete(f.indice); setElegidas(s); }} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{f.descripcion || '(sin descripción)'}</span>
                      <span className="block text-[12px] text-tenue">
                        {f.fecha ? diaMes(f.fecha) : '—'} · {ETIQUETA[f.estado]}
                        {f.coincideCon && ` con “${f.coincideCon.descripcion || 'movimiento'}” del ${diaMes(f.coincideCon.fecha)}`}
                        {f.estado === 'nueva' && f.importe! < 0 && catalogo && ` · ${catalogo.categoriasGasto.find((c) => c.id === f.categoriaId)?.nombre ?? 'Otros gastos'}`}
                      </span>
                    </span>
                    <span className={`num font-semibold ${f.importe && f.importe > 0 ? 'text-positivo' : ''}`}>{f.importe ? dinero(f.importe, true, enDolares ? 'USD' : 'ARS') : ''}</span>
                  </label>
                </li>
              );
            })}
          </ul>
          <div className="mt-3 flex items-center justify-between text-sm">
            <span className="text-tenue">{elegidas.size} elegidos · neto <b className="num">{dinero(total, true, enDolares ? 'USD' : 'ARS')}</b></span>
          </div>
          <button type="button" className={`${BOTON} mt-3 w-full`} disabled={importando || elegidas.size === 0} onClick={importar}>
            {importando ? 'Importando…' : `Importar ${elegidas.size} ${elegidas.size === 1 ? 'movimiento' : 'movimientos'}`}
          </button>
        </Tarjeta>
      )}
    </>
  );
}

const base = (): Columnas => ({ fecha: 0, descripcion: 1, importe: 2, debito: null, credito: null });

function SelectorColumna({ etiqueta, valor, opciones, alCambiar, opcional }: {
  etiqueta: string; valor: number | null | undefined; opciones: { id: string; nombre: string }[]; alCambiar: (v: number | null) => void; opcional?: boolean;
}) {
  return (
    <label className="block text-xs text-tenue">{etiqueta}
      <select className={`${CAMPO} mt-1 py-1.5 text-sm`} value={valor === null || valor === undefined ? '' : String(valor)}
        onChange={(e) => alCambiar(e.target.value === '' ? null : Number(e.target.value))}>
        {opcional && <option value="">—</option>}
        {opciones.map((o) => <option key={o.id} value={o.id}>{o.nombre}</option>)}
      </select>
    </label>
  );
}
