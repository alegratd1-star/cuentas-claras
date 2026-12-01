'use client';
import { useCallback, useEffect, useState } from 'react';
import { pedir } from '@/lib/base';
import { aCentavos, diaMes, dinero, diasHasta } from '@/lib/formato';
import type { CompromisoPendiente } from '@/worker/base.worker';
import { CampoCotizacion, useCotizacion } from '@/ui/dolar';
import { SugerenciasRecurrentes } from './Recurrentes';
import { BOTON, BOTON_2, Botones, CAMPO, Cargando, Hoja, Icono, MensajeError, Selector, Tarjeta, textoVence, tonoVence, useCatalogo } from '@/ui/comunes';

/** Vencimientos a pagar (alquiler, servicios, monotributo…): cargar, pagar y quitar. */
export function Vencimientos({ hoy, version, alCambiar }: { hoy: string; version: number; alCambiar: (texto: string) => void }) {
  const [todos, setTodos] = useState<CompromisoPendiente[]>();
  const [nuevo, setNuevo] = useState<'pago' | 'cobro'>();
  const [pagando, setPagando] = useState<CompromisoPendiente>();

  const cargar = useCallback(() => pedir('compromisos').then(setTodos), []);
  useEffect(() => { cargar(); }, [cargar, version]);

  if (!todos) return <Cargando />;
  const lista = todos.filter((c) => c.tipo !== 'cobro');
  const cobros = todos.filter((c) => c.tipo === 'cobro');
  // Un total por moneda.
  const totales = (['ARS', 'USD'] as const).map((m) => ({ m, t: lista.filter((c) => c.moneda === m).reduce((s, c) => s + c.importe, 0) })).filter((x) => x.t > 0);

  async function quitar(c: CompromisoPendiente) {
    const cobro = c.tipo === 'cobro';
    if (!window.confirm(`¿Quitar "${c.nombre}" del ${diaMes(c.vence)}? No se registra ningún ${cobro ? 'cobro' : 'pago'}.`)) return;
    await pedir('borrarCompromiso', { id: c.id });
    alCambiar(cobro ? 'Cobro esperado quitado' : 'Vencimiento quitado');
  }

  return (
    <>
      <button type="button" onClick={() => { location.hash = 'calendario'; }}
        className="my-3 flex w-full items-center gap-3 rounded-[18px] border border-linea bg-superficie px-4 py-3 text-left">
        <span className="text-lg">🗓️</span><span className="flex-1 font-semibold">Ver el calendario del mes</span><span aria-hidden className="text-tenue">›</span>
      </button>
      <Tarjeta titulo="Por pagar" accion={<button type="button" onClick={() => setNuevo('pago')} className="text-sm font-semibold text-positivo">＋ Agregar</button>}>
        {lista.length === 0 ? (
          <div className="py-2 text-sm text-tenue">
            <p>No tenés vencimientos cargados.</p>
            <p className="mt-1">Cargá lo que pagás todos los meses (alquiler, internet, monotributo) y Cuentas Claras lo descuenta de tu disponible antes de que venza.</p>
          </div>
        ) : (
          <>
            {lista.map((c) => {
              const dias = diasHasta(hoy, c.vence);
              return (
                <div key={c.id} className="border-b border-linea py-2.5 last:border-0">
                  <div className="flex items-center gap-3">
                    <Icono>{c.icono ?? '📅'}</Icono>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">{c.nombre}</p>
                      <p className="text-[12.5px] text-tenue">{diaMes(c.vence)} · {c.recurrencia ? 'Todos los meses' : 'Única vez'}</p>
                    </div>
                    <div className="text-right">
                      <p className="num font-semibold">{dinero(c.importe, false, c.moneda)}</p>
                      <span className={`inline-block rounded-full px-2 py-0.5 text-[11.5px] font-semibold ${tonoVence(dias)}`}>{textoVence(dias)}</span>
                    </div>
                  </div>
                  <div className="mt-2 flex justify-end gap-2">
                    <button type="button" onClick={() => quitar(c)} className={`${BOTON_2} min-h-9 text-sm text-tenue`}>Quitar</button>
                    <button type="button" onClick={() => setPagando(c)} className={`${BOTON} min-h-9 text-sm`}>Ya lo pagué</button>
                  </div>
                </div>
              );
            })}
            {totales.map(({ m, t }) => <p key={m} className="num mt-2 flex justify-between border-t border-dashed border-linea pt-2 text-sm font-semibold"><span>Total pendiente{totales.length > 1 ? (m === 'USD' ? ' en dólares' : ' en pesos') : ''}</span><span>{dinero(t, false, m)}</span></p>)}
          </>
        )}
      </Tarjeta>
      <Tarjeta titulo="Por cobrar" accion={<button type="button" onClick={() => setNuevo('cobro')} className="text-sm font-semibold text-positivo">＋ Agregar</button>}>
        {cobros.length === 0 ? (
          <p className="py-1 text-sm text-tenue">Anotá lo que esperás cobrar (un cliente, el sueldo, un alquiler) para verlo en el calendario. No se suma a tu disponible hasta que lo cobres.</p>
        ) : cobros.map((c) => {
          const dias = diasHasta(hoy, c.vence);
          return (
            <div key={c.id} className="border-b border-linea py-2.5 last:border-0">
              <div className="flex items-center gap-3">
                <Icono>{c.icono ?? '💰'}</Icono>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{c.nombre}</p>
                  <p className="text-[12.5px] text-tenue">{diaMes(c.vence)} · {c.recurrencia ? 'Todos los meses' : 'Única vez'}{dias < 0 ? ' · todavía no lo registraste' : ''}</p>
                </div>
                <p className="num font-semibold text-positivo">+ {dinero(c.importe, false, c.moneda)}</p>
              </div>
              <div className="mt-2 flex justify-end gap-2">
                <button type="button" onClick={() => quitar(c)} className={`${BOTON_2} min-h-9 text-sm text-tenue`}>Quitar</button>
                <button type="button" onClick={() => setPagando(c)} className={`${BOTON} min-h-9 text-sm`}>Ya lo cobré</button>
              </div>
            </div>
          );
        })}
      </Tarjeta>
      <SugerenciasRecurrentes hoy={hoy} version={version} alCambiar={alCambiar} />
      <p className="px-2 text-xs text-tenue">Los resúmenes de tarjeta se calculan solos a partir de tus compras: no hace falta cargarlos acá.</p>

      {nuevo && <HojaCompromiso hoy={hoy} tipo={nuevo} alCerrar={() => setNuevo(undefined)} alGuardar={(t) => { setNuevo(undefined); alCambiar(t); }} />}
      {pagando && <HojaPagar hoy={hoy} compromiso={pagando} alCerrar={() => setPagando(undefined)} alGuardar={(t) => { setPagando(undefined); alCambiar(t); }} />}
    </>
  );
}

function HojaCompromiso({ hoy, tipo, alCerrar, alGuardar }: { hoy: string; tipo: 'pago' | 'cobro'; alCerrar: () => void; alGuardar: (t: string) => void }) {
  const catalogo = useCatalogo();
  const cobro = tipo === 'cobro';
  const [nombre, setNombre] = useState('');
  const [importe, setImporte] = useState('');
  const [vence, setVence] = useState(hoy);
  const [categoriaId, setCategoriaId] = useState(cobro ? 'cat-ventas' : 'cat-servicios');
  const categorias = (cobro ? catalogo?.categoriasIngreso : catalogo?.categoriasGasto) ?? [];
  const cat = categorias.some((c) => c.id === categoriaId) ? categoriaId : categorias[0]?.id ?? '';
  const [cuentaId, setCuentaId] = useState('');
  const [mensual, setMensual] = useState(true);
  const [moneda, setMoneda] = useState<'ARS' | 'USD'>('ARS');
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);
  const cuentas = (catalogo?.liquidas ?? []).filter((c) => (c.moneda ?? 'ARS') === moneda);
  const cta = cuentas.some((c) => c.id === cuentaId) ? cuentaId : cuentas[0]?.id ?? '';

  async function guardar() {
    setError('');
    const centavos = aCentavos(importe);
    if (!nombre.trim()) { setError(cobro ? 'Poné un nombre, por ejemplo "Cliente Acme"' : 'Poné un nombre, por ejemplo "Alquiler"'); return; }
    if (!centavos) { setError('Escribí un importe válido'); return; }
    setGuardando(true);
    try {
      const icono = categorias.find((c) => c.id === cat)?.icono ?? null;
      await pedir('crearCompromiso', { nombre, importe: centavos, vence, categoriaId: cat || null, cuentaPagoId: cta || null, recurrencia: mensual ? 'mensual' : null, icono, moneda, tipo });
      alGuardar(`${cobro ? 'Cobro esperado' : 'Vencimiento'} agregado: ${nombre.trim()}`);
    } catch (err) {
      setError((err as Error).message);
      setGuardando(false);
    }
  }

  return (
    <Hoja titulo={cobro ? 'Nuevo cobro esperado' : 'Nuevo vencimiento'} alCerrar={alCerrar} alEnviar={guardar}>
      <label className="mb-3 block text-sm">{cobro ? 'De quién o de qué' : 'Qué es'}
        <input className={`${CAMPO} mt-1`} placeholder={cobro ? 'Ej.: Cliente Acme, Sueldo, Alquiler del depto' : 'Ej.: Alquiler, Internet, Monotributo'} autoFocus value={nombre} onChange={(e) => setNombre(e.target.value)} />
      </label>
      <div className="mb-3 grid grid-cols-2 gap-3">
        <label className="block text-sm">Importe
          <input className={`${CAMPO} num mt-1`} inputMode="decimal" placeholder="$ 0" value={importe} onChange={(e) => setImporte(e.target.value)} />
        </label>
        <label className="block text-sm">{cobro ? 'Lo cobrás el' : 'Vence'}
          <input type="date" className={`${CAMPO} mt-1`} value={vence} onChange={(e) => setVence(e.target.value)} />
        </label>
      </div>
      {catalogo && <Selector etiqueta="Categoría" valor={cat} opciones={categorias} alCambiar={setCategoriaId} />}
      {cuentas.length > 0 && <Selector etiqueta={cobro ? 'Lo cobrás normalmente en' : 'Lo pagás normalmente desde'} valor={cta} opciones={cuentas} alCambiar={setCuentaId} />}
      {cobro && <p className="mb-3 text-xs text-tenue">Es una estimación: aparece en el calendario, pero no se suma a tu disponible hasta que marques que lo cobraste.</p>}
      <div role="radiogroup" aria-label="Moneda del vencimiento" className="mb-3 grid grid-cols-2 gap-1 rounded-xl bg-suave p-1 text-sm">
        {([['ARS', '$ Pesos'], ['USD', 'US$ Dólares']] as const).map(([m, t]) => (
          <button key={m} type="button" role="radio" aria-checked={moneda === m} onClick={() => setMoneda(m)}
            className={`min-h-10 rounded-lg font-semibold ${moneda === m ? 'bg-superficie text-tinta shadow-sm' : 'text-tenue'}`}>{t}</button>
        ))}
      </div>
      <label className="mb-4 flex min-h-11 items-center gap-3 text-sm">
        <input type="checkbox" className="size-5 accent-[var(--color-tinta)]" checked={mensual} onChange={(e) => setMensual(e.target.checked)} />
        Se repite todos los meses
      </label>
      <MensajeError texto={error} />
      <Botones guardando={guardando} alCancelar={alCerrar} />
    </Hoja>
  );
}

function HojaPagar({ hoy, compromiso, alCerrar, alGuardar }: { hoy: string; compromiso: CompromisoPendiente; alCerrar: () => void; alGuardar: (t: string) => void }) {
  const catalogo = useCatalogo();
  const [importe, setImporte] = useState(String(compromiso.importe / 100).replace('.', ','));
  const [fecha, setFecha] = useState(hoy);
  const [cuentaId, setCuentaId] = useState(compromiso.cuenta_pago_id ?? '');
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);
  const cobro = compromiso.tipo === 'cobro';
  // Un vencimiento en dólares se paga desde una cuenta en dólares (y guarda la cotización). Un cobro entra en una cuenta líquida.
  const cuentas = ((cobro ? catalogo?.liquidas : catalogo?.medios) ?? []).filter((c) => (c.moneda ?? 'ARS') === compromiso.moneda);
  const cot = useCotizacion(fecha, compromiso.moneda === 'USD');
  const cta = cuentas.some((c) => c.id === cuentaId) ? cuentaId : cuentas[0]?.id ?? '';

  async function guardar() {
    setError('');
    const centavos = aCentavos(importe);
    if (!centavos) { setError('Escribí un importe válido'); return; }
    if (!cta) { setError(compromiso.moneda === 'USD' ? `Necesitás una cuenta en dólares para ${cobro ? 'cobrarlo' : 'pagarlo'}` : 'Primero cargá una cuenta en Cuentas'); return; }
    if (compromiso.moneda === 'USD' && !cot.valor()) { setError('Escribí la cotización del dólar'); return; }
    // Pagar algo que vence dentro de mucho suele ser un error (por ejemplo, el del mes que viene recién creado).
    const dias = diasHasta(fecha, compromiso.vence);
    if (dias > 20 && !window.confirm(cobro ? `Este cobro es del ${diaMes(compromiso.vence)}, dentro de ${dias} días. ¿Ya lo cobraste por adelantado?` : `Este vencimiento es del ${diaMes(compromiso.vence)}, dentro de ${dias} días. ¿Lo estás pagando por adelantado?`)) return;
    setGuardando(true);
    try {
      await pedir('pagarCompromiso', { id: compromiso.id, fecha, cuentaId: cta, importe: centavos, ...(compromiso.moneda === 'USD' ? { cotizacion: cot.valor(), tipoCotizacion: cot.tipo } : {}) });
      alGuardar(`${compromiso.nombre} ${cobro ? 'cobrado' : 'pagado'}${compromiso.recurrencia ? ' · ya quedó el del mes que viene' : ''}`);
    } catch (err) {
      setError((err as Error).message);
      setGuardando(false);
    }
  }

  return (
    <Hoja titulo={`${cobro ? 'Cobrar' : 'Pagar'} ${compromiso.nombre}`} alCerrar={alCerrar} alEnviar={guardar}>
      <div className="mb-3 grid grid-cols-2 gap-3">
        <label className="block text-sm">{cobro ? 'Importe cobrado' : 'Importe pagado'}
          <input className={`${CAMPO} num mt-1`} inputMode="decimal" value={importe} onChange={(e) => setImporte(e.target.value)} />
        </label>
        <label className="block text-sm">Fecha
          <input type="date" className={`${CAMPO} mt-1`} value={fecha} max={hoy} onChange={(e) => setFecha(e.target.value)} />
        </label>
      </div>
      <Selector etiqueta={cobro ? 'En' : 'Desde'} valor={cta} opciones={cuentas} alCambiar={setCuentaId} />
      {compromiso.moneda === 'USD' && <CampoCotizacion c={cot} />}
      <p className="mb-3 text-xs text-tenue">Se registra como {cobro ? 'ingreso' : 'gasto'}{compromiso.recurrencia ? ` y se agenda el ${cobro ? 'cobro' : 'vencimiento'} del mes siguiente` : ''}.</p>
      <MensajeError texto={error} />
      <Botones guardando={guardando} texto={cobro ? 'Registrar cobro' : 'Registrar pago'} alCancelar={alCerrar} />
    </Hoja>
  );
}
