'use client';
import { useCallback, useEffect, useState } from 'react';
import { pedir } from '@/lib/base';
import { aCentavos, diaMes, dinero, diasHasta } from '@/lib/formato';
import type { CompromisoPendiente } from '@/worker/base.worker';
import { BOTON, BOTON_2, Botones, CAMPO, Cargando, Hoja, Icono, MensajeError, Selector, Tarjeta, textoVence, tonoVence, useCatalogo } from '@/ui/comunes';

/** Vencimientos a pagar (alquiler, servicios, monotributo…): cargar, pagar y quitar. */
export function Vencimientos({ hoy, version, alCambiar }: { hoy: string; version: number; alCambiar: (texto: string) => void }) {
  const [lista, setLista] = useState<CompromisoPendiente[]>();
  const [nuevo, setNuevo] = useState(false);
  const [pagando, setPagando] = useState<CompromisoPendiente>();

  const cargar = useCallback(() => pedir('compromisos').then(setLista), []);
  useEffect(() => { cargar(); }, [cargar, version]);

  if (!lista) return <Cargando />;
  const total = lista.reduce((s, c) => s + c.importe, 0);

  async function quitar(c: CompromisoPendiente) {
    if (!window.confirm(`¿Quitar "${c.nombre}" del ${diaMes(c.vence)}? No se registra ningún pago.`)) return;
    await pedir('borrarCompromiso', { id: c.id });
    alCambiar('Vencimiento quitado');
  }

  return (
    <>
      <Tarjeta titulo="Por pagar" accion={<button type="button" onClick={() => setNuevo(true)} className="text-sm font-semibold text-positivo">＋ Agregar</button>}>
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
                      <p className="num font-semibold">{dinero(c.importe)}</p>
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
            <p className="num mt-2 flex justify-between border-t border-dashed border-linea pt-2 text-sm font-semibold"><span>Total pendiente</span><span>{dinero(total)}</span></p>
          </>
        )}
      </Tarjeta>
      <p className="px-2 text-xs text-tenue">Los resúmenes de tarjeta se calculan solos a partir de tus compras: no hace falta cargarlos acá.</p>

      {nuevo && <HojaCompromiso hoy={hoy} alCerrar={() => setNuevo(false)} alGuardar={(t) => { setNuevo(false); alCambiar(t); }} />}
      {pagando && <HojaPagar hoy={hoy} compromiso={pagando} alCerrar={() => setPagando(undefined)} alGuardar={(t) => { setPagando(undefined); alCambiar(t); }} />}
    </>
  );
}

function HojaCompromiso({ hoy, alCerrar, alGuardar }: { hoy: string; alCerrar: () => void; alGuardar: (t: string) => void }) {
  const catalogo = useCatalogo();
  const [nombre, setNombre] = useState('');
  const [importe, setImporte] = useState('');
  const [vence, setVence] = useState(hoy);
  const [categoriaId, setCategoriaId] = useState('cat-servicios');
  const [cuentaId, setCuentaId] = useState('');
  const [mensual, setMensual] = useState(true);
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);
  const cuentas = catalogo?.liquidas ?? [];
  const cta = cuentas.some((c) => c.id === cuentaId) ? cuentaId : cuentas[0]?.id ?? '';

  async function guardar() {
    setError('');
    const centavos = aCentavos(importe);
    if (!nombre.trim()) { setError('Poné un nombre, por ejemplo "Alquiler"'); return; }
    if (!centavos) { setError('Escribí un importe válido'); return; }
    setGuardando(true);
    try {
      const icono = catalogo?.categoriasGasto.find((c) => c.id === categoriaId)?.icono ?? null;
      await pedir('crearCompromiso', { nombre, importe: centavos, vence, categoriaId, cuentaPagoId: cta || null, recurrencia: mensual ? 'mensual' : null, icono });
      alGuardar(`Vencimiento agregado: ${nombre.trim()}`);
    } catch (err) {
      setError((err as Error).message);
      setGuardando(false);
    }
  }

  return (
    <Hoja titulo="Nuevo vencimiento" alCerrar={alCerrar} alEnviar={guardar}>
      <label className="mb-3 block text-sm">Qué es
        <input className={`${CAMPO} mt-1`} placeholder="Ej.: Alquiler, Internet, Monotributo" autoFocus value={nombre} onChange={(e) => setNombre(e.target.value)} />
      </label>
      <div className="mb-3 grid grid-cols-2 gap-3">
        <label className="block text-sm">Importe
          <input className={`${CAMPO} num mt-1`} inputMode="decimal" placeholder="$ 0" value={importe} onChange={(e) => setImporte(e.target.value)} />
        </label>
        <label className="block text-sm">Vence
          <input type="date" className={`${CAMPO} mt-1`} value={vence} onChange={(e) => setVence(e.target.value)} />
        </label>
      </div>
      {catalogo && <Selector etiqueta="Categoría" valor={categoriaId} opciones={catalogo.categoriasGasto} alCambiar={setCategoriaId} />}
      {cuentas.length > 0 && <Selector etiqueta="Lo pagás normalmente desde" valor={cta} opciones={cuentas} alCambiar={setCuentaId} />}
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
  const cuentas = catalogo?.medios ?? [];
  const cta = cuentas.some((c) => c.id === cuentaId) ? cuentaId : cuentas[0]?.id ?? '';

  async function guardar() {
    setError('');
    const centavos = aCentavos(importe);
    if (!centavos) { setError('Escribí un importe válido'); return; }
    if (!cta) { setError('Primero cargá una cuenta en Cuentas'); return; }
    // Pagar algo que vence dentro de mucho suele ser un error (por ejemplo, el del mes que viene recién creado).
    const dias = diasHasta(fecha, compromiso.vence);
    if (dias > 20 && !window.confirm(`Este vencimiento es del ${diaMes(compromiso.vence)}, dentro de ${dias} días. ¿Lo estás pagando por adelantado?`)) return;
    setGuardando(true);
    try {
      await pedir('pagarCompromiso', { id: compromiso.id, fecha, cuentaId: cta, importe: centavos });
      alGuardar(`${compromiso.nombre} pagado${compromiso.recurrencia ? ' · ya quedó el del mes que viene' : ''}`);
    } catch (err) {
      setError((err as Error).message);
      setGuardando(false);
    }
  }

  return (
    <Hoja titulo={`Pagar ${compromiso.nombre}`} alCerrar={alCerrar} alEnviar={guardar}>
      <div className="mb-3 grid grid-cols-2 gap-3">
        <label className="block text-sm">Importe pagado
          <input className={`${CAMPO} num mt-1`} inputMode="decimal" value={importe} onChange={(e) => setImporte(e.target.value)} />
        </label>
        <label className="block text-sm">Fecha
          <input type="date" className={`${CAMPO} mt-1`} value={fecha} max={hoy} onChange={(e) => setFecha(e.target.value)} />
        </label>
      </div>
      <Selector etiqueta="Desde" valor={cta} opciones={cuentas} alCambiar={setCuentaId} />
      <p className="mb-3 text-xs text-tenue">Se registra como gasto{compromiso.recurrencia ? ' y se agenda el vencimiento del mes siguiente' : ''}.</p>
      <MensajeError texto={error} />
      <Botones guardando={guardando} texto="Registrar pago" alCancelar={alCerrar} />
    </Hoja>
  );
}
