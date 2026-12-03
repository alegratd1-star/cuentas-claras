'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { pedir } from '@/lib/base';
import { aCentavos, diaMes, dinero, dineroExacto } from '@/lib/formato';
import type { Acciones } from '@/worker/base.worker';
import { BOTON_2, Botones, CAMPO, Cargando, Hoja, Icono, MensajeError, Selector, Tarjeta } from '@/ui/comunes';
import { HojaCotizaciones } from './HojaCotizaciones';
import { HojaInstalar } from './HojaInstalar';
import { almacenamientoPersistente, descargar, descargarCopia, estaInstalada } from '@/lib/cuidado';

type Datos = ReturnType<Acciones['cuentas']>;
type Cuenta = Datos['activas'][number];

const ICONO: Record<string, string> = { banco: '🏦', billetera: '📱', efectivo: '💵', tarjeta: '💳', inversion: '📈', prestamo: '🤝', deuda: '🤝' };
const SUBTIPO: Record<string, string> = { banco: 'Banco', billetera: 'Billetera virtual', efectivo: 'Efectivo', inversion: 'Inversión' };

export function Cuentas({ hoy, version, alAgregar, alReiniciar, alCambiar }: {
  hoy: string; version: number; alAgregar: () => void; alReiniciar: () => void; alCambiar: (texto: string) => void;
}) {
  const [datos, setDatos] = useState<Datos>();
  const [editando, setEditando] = useState<Cuenta>();
  const [cuotas, setCuotas] = useState(false);
  const [dolar, setDolar] = useState(false);
  const [conciliando, setConciliando] = useState<Cuenta>();
  const cargar = useCallback(() => pedir('cuentas', { hoy }).then(setDatos), [hoy]);
  useEffect(() => { cargar(); }, [cargar, version]);

  if (!datos) return <Cargando />;
  const liquidas = datos.activas.filter((c) => c.tipo === 'activo');
  const tarjetas = datos.activas.filter((c) => c.subtipo === 'tarjeta');
  const prestamos = datos.activas.filter((c) => c.subtipo === 'prestamo' || c.subtipo === 'deuda');
  const agregar = <button type="button" onClick={alAgregar} className="text-sm font-semibold text-positivo">＋ Agregar</button>;
  const listo = (t: string) => { setEditando(undefined); setCuotas(false); setConciliando(undefined); alCambiar(t); };

  return (
    <>
      <Tarjeta titulo="Cuentas y billeteras" accion={agregar}>
        {liquidas.length === 0 && <p className="text-sm text-tenue">Todavía no cargaste cuentas.</p>}
        {liquidas.map((c) => <FilaCuenta key={c.id} c={c} detalle={(SUBTIPO[c.subtipo ?? ''] ?? '') + (c.moneda === 'USD' ? ' · en dólares' : '')} alTocar={() => setEditando(c)} />)}
        {/* Un total por moneda: pesos y dólares nunca se suman entre sí. */}
        {(['ARS', 'USD'] as const).filter((m) => liquidas.some((c) => c.moneda === m)).map((m) => (
          <p key={m} className="num mt-2 flex justify-between border-t border-dashed border-linea pt-2 text-sm font-semibold">
            <span>Total en {m === 'USD' ? 'dólares' : 'pesos'}</span><span>{dinero(liquidas.filter((c) => c.moneda === m).reduce((s, c) => s + c.saldo, 0), false, m)}</span>
          </p>
        ))}
        <button type="button" onClick={() => setDolar(true)} className={`${BOTON_2} mt-3 w-full text-sm`}>💵 Dólar y cotizaciones</button>
      </Tarjeta>

      <Tarjeta titulo="Tarjetas · deuda total" accion={agregar}>
        {tarjetas.length === 0 && <p className="text-sm text-tenue">No cargaste tarjetas.</p>}
        {tarjetas.map((c) => <FilaCuenta key={c.id} c={c} detalle={`Cierra el ${c.cierre_dia} · vence el ${c.vencimiento_dia}`} alTocar={() => setEditando(c)} />)}
        {tarjetas.length > 0 && (
          <button type="button" onClick={() => setCuotas(true)} className={`${BOTON_2} mt-2 w-full text-sm`}>Cargar cuotas que ya venías pagando</button>
        )}
      </Tarjeta>

      {prestamos.length > 0 && (
        <Tarjeta titulo="Préstamos y deudas">
          {prestamos.map((c) => <FilaCuenta key={c.id} c={c} detalle="Lo que debés hoy" alTocar={() => setEditando(c)} />)}
          <p className="mt-2 text-xs text-tenue">Las cuotas se pagan desde Registrar → Entre cuentas, eligiendo el préstamo como destino. Si la cuota incluye intereses, registralos aparte como gasto.</p>
        </Tarjeta>
      )}

      <button type="button" onClick={() => { location.hash = 'patrimonio'; }}
        className="my-3 flex w-full items-center gap-3 rounded-[18px] border border-linea bg-superficie px-4 py-3 text-left">
        <span className="text-lg">🏠</span>
        <span className="flex-1"><span className="block font-semibold">Bienes y patrimonio</span><span className="block text-[12.5px] text-tenue">Casa, auto, inversiones: fuera del disponible</span></span>
        <span aria-hidden className="text-tenue">›</span>
      </button>

      {datos.archivadas.length > 0 && (
        <Tarjeta titulo="Archivadas">
          {datos.archivadas.map((c) => (
            <div key={c.id} className="flex items-center gap-3 border-b border-linea py-2 last:border-0">
              <Icono>{c.icono ?? ICONO[c.subtipo ?? ''] ?? '🏦'}</Icono>
              <p className="flex-1 truncate text-tenue">{c.nombre}</p>
              <button type="button" className="text-sm font-semibold text-positivo"
                onClick={async () => { await pedir('archivarCuenta', { id: c.id, archivar: false }); alCambiar(`${c.nombre} volvió a tus cuentas`); }}>
                Recuperar
              </button>
            </div>
          ))}
        </Tarjeta>
      )}

      <TusDatos hoy={hoy} alCambiar={alCambiar} alReiniciar={alReiniciar} />

      {editando && <HojaEditar hoy={hoy} cuenta={editando} otras={datos.activas.filter((c) => c.id !== editando.id && (c.tipo === 'activo' || c.tipo === 'pasivo') && c.moneda === editando.moneda)}
        alCerrar={() => setEditando(undefined)} alGuardar={listo} alConciliar={() => { setConciliando(editando); setEditando(undefined); }} />}
      {conciliando && <HojaConciliar hoy={hoy} cuenta={conciliando} alCerrar={() => setConciliando(undefined)} alGuardar={listo} />}
      {dolar && <HojaCotizaciones hoy={hoy} alCerrar={() => setDolar(false)} alCambiar={alCambiar} />}
      {cuotas && <HojaCuotasEnCurso hoy={hoy} tarjetas={tarjetas} alCerrar={() => setCuotas(false)} alGuardar={listo} />}
    </>
  );
}

function FilaCuenta({ c, detalle, alTocar }: { c: Cuenta; detalle: string; alTocar: () => void }) {
  return (
    <button type="button" onClick={alTocar} className="flex w-full items-center gap-3 border-b border-linea py-2.5 text-left last:border-0">
      <Icono>{c.icono ?? ICONO[c.subtipo ?? ''] ?? '🏦'}</Icono>
      <div className="min-w-0 flex-1"><p className="truncate font-semibold">{c.nombre}</p><p className="truncate text-[12.5px] text-tenue">{detalle}{c.conciliadaAl ? ` · ⚖️ conciliada al ${diaMes(c.conciliadaAl)}` : ''}</p></div>
      <p className={`num font-semibold ${c.tipo === 'activo' && c.saldo < 0 ? 'text-alerta' : ''}`}>{dinero(c.saldo, false, c.moneda)}</p>
      <span className="text-tenue" aria-hidden>›</span>
    </button>
  );
}

/**
 * Conciliar: la persona escribe el saldo que ve en su banco, billetera o resumen. Si no coincide con el de
 * la app, se registra un ajuste visible por la diferencia (no es gasto ni ingreso). Nada se graba sin confirmar.
 */
function HojaConciliar({ hoy, cuenta, alCerrar, alGuardar }: { hoy: string; cuenta: Cuenta; alCerrar: () => void; alGuardar: (t: string) => void }) {
  const esDeuda = cuenta.tipo === 'pasivo';
  const [fecha, setFecha] = useState(hoy);
  const [texto, setTexto] = useState('');
  const [saldoApp, setSaldoApp] = useState<number>();
  const [historial, setHistorial] = useState<ReturnType<Acciones['conciliaciones']>>([]);
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);
  useEffect(() => { if (fecha) pedir('saldoAl', { cuentaId: cuenta.id, fecha }).then(setSaldoApp).catch(() => setSaldoApp(undefined)); }, [cuenta.id, fecha]);
  useEffect(() => { pedir('conciliaciones', { cuentaId: cuenta.id }).then(setHistorial); }, [cuenta.id]);

  const negativo = texto.trim().startsWith('-');
  const absoluto = aCentavos(texto.trim().replace(/^-/, ''));
  const declarado = absoluto == null ? null : negativo ? -absoluto : absoluto;
  const diferencia = declarado != null && saldoApp != null ? declarado - saldoApp : null;

  async function guardar() {
    setError('');
    if (declarado == null) { setError('Escribí el saldo, por ejemplo 125.430,50 (con un "-" adelante si está en negativo)'); return; }
    setGuardando(true);
    try {
      const r = await pedir('conciliarSaldo', { cuentaId: cuenta.id, fecha, saldoDeclarado: declarado });
      alGuardar(r.diferencia === 0 ? `${cuenta.nombre}: el saldo coincide` : `${cuenta.nombre}: ajuste de ${dineroExacto(r.diferencia, true, cuenta.moneda)} registrado`);
    } catch (e) { setError((e as Error).message); setGuardando(false); }
  }

  return (
    <Hoja titulo={`Conciliar · ${cuenta.nombre}`} alCerrar={alCerrar} alEnviar={guardar}>
      <p className="mb-3 text-sm text-tenue">{esDeuda ? 'Mirá en tu resumen o home banking cuánto debés a esa fecha' : 'Mirá en tu home banking o billetera el saldo a esa fecha'} y escribilo acá.</p>
      <div className="mb-3 grid grid-cols-2 gap-3">
        <label className="block text-sm">Fecha
          <input type="date" className={`${CAMPO} mt-1`} value={fecha} max={hoy} onChange={(e) => setFecha(e.target.value)} />
        </label>
        <label className="block text-sm">{esDeuda ? 'Lo que debés' : 'Saldo real'}
          <input className={`${CAMPO} num mt-1`} inputMode="decimal" placeholder="0,00" value={texto} onChange={(e) => setTexto(e.target.value)} />
        </label>
      </div>
      <div className="mb-3 rounded-xl bg-suave px-3 py-2 text-sm">
        <p className="flex justify-between"><span>En la app al {diaMes(fecha || hoy)}</span><span className="num font-semibold">{saldoApp == null ? '…' : dineroExacto(saldoApp, false, cuenta.moneda)}</span></p>
        {diferencia != null && (
          <p className="mt-1 flex justify-between"><span>Diferencia</span>
            <span className={`num font-semibold ${diferencia === 0 ? 'text-positivo' : 'text-alerta'}`}>{diferencia === 0 ? 'Coincide ✓' : dineroExacto(diferencia, true, cuenta.moneda)}</span></p>
        )}
        {diferencia != null && diferencia !== 0 && (
          <p className="mt-1 text-xs text-tenue">Se registra un ajuste por esa diferencia en “Diferencias de conciliación”. No cuenta como gasto ni ingreso, se ve en Movimientos y se puede anular. Antes de ajustar, conviene revisar si falta cargar algún movimiento.</p>
        )}
      </div>
      <MensajeError texto={error} />
      <Botones guardando={guardando} texto={diferencia ? 'Registrar ajuste' : 'Guardar'} alCancelar={alCerrar} />
      {historial.length > 0 && (
        <div className="mt-4">
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-tenue">Conciliaciones anteriores</p>
          {historial.slice(0, 6).map((k) => (
            <p key={k.id} className="flex justify-between border-b border-linea py-1.5 text-sm last:border-0">
              <span>{diaMes(k.fecha)}{k.ajusteAnulado ? ' · ajuste anulado' : ''}</span>
              <span className="num text-tenue">{k.diferencia === 0 ? 'coincidía' : dineroExacto(k.diferencia, true, k.moneda)}</span>
            </p>
          ))}
        </div>
      )}
    </Hoja>
  );
}

function HojaEditar({ hoy, cuenta, otras, alCerrar, alGuardar, alConciliar }: { hoy: string; cuenta: Cuenta; otras: Cuenta[]; alCerrar: () => void; alGuardar: (t: string) => void; alConciliar: () => void }) {
  const esTarjeta = cuenta.subtipo === 'tarjeta';
  const [nombre, setNombre] = useState(cuenta.nombre);
  const [cierre, setCierre] = useState(String(cuenta.cierre_dia ?? ''));
  const [vence, setVence] = useState(String(cuenta.vencimiento_dia ?? ''));
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);
  // Vencimientos pendientes que se pagan desde esta cuenta: al archivarla hay que elegir otra.
  const [usan, setUsan] = useState<{ id: string; nombre: string; vence: string }[]>();
  const [reasignarA, setReasignarA] = useState(otras[0]?.id ?? '');

  async function guardar() {
    setError(''); setGuardando(true);
    try {
      await pedir('editarCuenta', { id: cuenta.id, nombre, cierre_dia: esTarjeta ? Number(cierre) || 0 : null, vencimiento_dia: esTarjeta ? Number(vence) || 0 : null, hoy });
      alGuardar('Cambios guardados');
    } catch (e) { setError((e as Error).message); setGuardando(false); }
  }

  async function archivar() {
    setError('');
    try {
      const pendientes = usan ?? await pedir('vencimientosQueUsan', { id: cuenta.id });
      if (pendientes.length && !usan) { setUsan(pendientes); return; } // primero se muestra a qué cuenta pasarlos
      if (pendientes.length && !reasignarA) { setError('Elegí otra cuenta para pagar esos vencimientos.'); return; }
      if (!window.confirm(`¿Archivar "${cuenta.nombre}"? Deja de aparecer, pero sus movimientos se conservan y la podés recuperar.`)) return;
      await pedir('archivarCuenta', { id: cuenta.id, archivar: true, ...(pendientes.length ? { reasignarA } : {}) });
      alGuardar(`${cuenta.nombre} archivada`);
    } catch (e) { setError((e as Error).message); }
  }

  return (
    <Hoja titulo="Editar cuenta" alCerrar={alCerrar} alEnviar={guardar}>
      {cuenta.subtipo !== 'prestamo' && cuenta.subtipo !== 'deuda' && (
        <button type="button" onClick={alConciliar} className={`${BOTON_2} mb-3 w-full text-sm`}>⚖️ Conciliar con el saldo real</button>
      )}
      {(cuenta.subtipo === 'tarjeta' || cuenta.subtipo === 'prestamo' || cuenta.subtipo === 'deuda') && (
        <button type="button" onClick={() => { location.hash = 'deudas'; }} className={`${BOTON_2} mb-3 w-full text-sm`}>📉 Tasa, pago mínimo y plan para salir</button>
      )}
      <label className="mb-3 block text-sm">Nombre
        <input className={`${CAMPO} mt-1`} value={nombre} onChange={(e) => setNombre(e.target.value)} />
      </label>
      {esTarjeta && (
        <>
          <div className="mb-1 grid grid-cols-2 gap-3">
            <label className="block text-sm">Día de cierre
              <input className={`${CAMPO} num mt-1`} inputMode="numeric" value={cierre} onChange={(e) => setCierre(e.target.value.replace(/\D/g, ''))} />
            </label>
            <label className="block text-sm">Día de vencimiento
              <input className={`${CAMPO} num mt-1`} inputMode="numeric" value={vence} onChange={(e) => setVence(e.target.value.replace(/\D/g, ''))} />
            </label>
          </div>
          <p className="mb-3 text-xs text-tenue">Los días nuevos rigen desde el próximo cierre. Los resúmenes ya cerrados no cambian.</p>
        </>
      )}
      {usan && usan.length > 0 && (
        <div className="mb-3 rounded-xl border border-linea p-3 text-sm">
          <p className="mb-2">Desde esta cuenta se pagan {usan.length === 1 ? 'un vencimiento' : `${usan.length} vencimientos`}: {usan.map((v) => v.nombre).join(', ')}. ¿Desde qué cuenta se pagan ahora?</p>
          {otras.length ? (
            <select aria-label="Nueva cuenta de pago" className={CAMPO} value={reasignarA} onChange={(e) => setReasignarA(e.target.value)}>
              {otras.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
            </select>
          ) : <p className="text-alerta">No tenés otra cuenta en la misma moneda. Agregá una o cambiá esos vencimientos antes de archivar.</p>}
        </div>
      )}
      <MensajeError texto={error} />
      <Botones guardando={guardando} alCancelar={alCerrar} />
      <button type="button" onClick={archivar} className="mt-3 w-full text-sm font-semibold text-tenue">{usan?.length ? 'Pasar los vencimientos y archivar' : 'Archivar esta cuenta'}</button>
    </Hoja>
  );
}

function HojaCuotasEnCurso({ hoy, tarjetas, alCerrar, alGuardar }: { hoy: string; tarjetas: Cuenta[]; alCerrar: () => void; alGuardar: (t: string) => void }) {
  const [tarjetaId, setTarjetaId] = useState(tarjetas[0]?.id ?? '');
  const [descripcion, setDescripcion] = useState('');
  const [cuota, setCuota] = useState('');
  const [total, setTotal] = useState('6');
  const [facturadas, setFacturadas] = useState('1');
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);
  const n = Number(total); const k = Number(facturadas);
  const importe = aCentavos(cuota);

  async function guardar() {
    setError('');
    if (!importe) { setError('Escribí el valor de cada cuota'); return; }
    setGuardando(true);
    try {
      await pedir('cargarCuotasEnCurso', { datos: { tarjetaId, descripcion, importeCuota: importe, cuotas: n, yaFacturadas: k }, hoy });
      alGuardar(`Cargadas ${n - k} cuotas de ${dinero(importe)}`);
    } catch (e) { setError((e as Error).message); setGuardando(false); }
  }

  return (
    <Hoja titulo="Cuotas que ya venías pagando" alCerrar={alCerrar} alEnviar={guardar}>
      <p className="mb-3 text-sm text-tenue">Para compras hechas antes de empezar a usar Cuentas Claras. Solo se cargan las cuotas que todavía no aparecieron en ningún resumen: las anteriores ya están en el saldo que cargaste.</p>
      <Selector etiqueta="Tarjeta" valor={tarjetaId} opciones={tarjetas} alCambiar={setTarjetaId} />
      <label className="mb-3 block text-sm">Qué compraste
        <input className={`${CAMPO} mt-1`} placeholder="Ej.: Heladera" value={descripcion} onChange={(e) => setDescripcion(e.target.value)} />
      </label>
      <label className="mb-3 block text-sm">Valor de cada cuota
        <input className={`${CAMPO} num mt-1`} inputMode="decimal" placeholder="$ 0" value={cuota} onChange={(e) => setCuota(e.target.value)} />
      </label>
      <div className="mb-3 grid grid-cols-2 gap-3">
        <label className="block text-sm">Cuotas en total
          <input className={`${CAMPO} num mt-1`} inputMode="numeric" value={total} onChange={(e) => setTotal(e.target.value.replace(/\D/g, ''))} />
        </label>
        <label className="block text-sm">Ya facturadas
          <input className={`${CAMPO} num mt-1`} inputMode="numeric" value={facturadas} onChange={(e) => setFacturadas(e.target.value.replace(/\D/g, ''))} />
        </label>
      </div>
      <p className="mb-3 text-xs text-tenue">
        {n > k && k >= 0 && importe ? `Quedan ${n - k} cuotas (de la ${k + 1} a la ${n}): ${dinero(importe * (n - k))}. La próxima entra en el resumen que viene.` : '“Ya facturadas” incluye la cuota del último resumen que te llegó.'}
      </p>
      <MensajeError texto={error} />
      <Botones guardando={guardando} alCancelar={alCerrar} />
    </Hoja>
  );
}

/** Exportar a Excel, copia de seguridad y empezar de cero. */
function TusDatos({ hoy, alCambiar, alReiniciar }: { hoy: string; alCambiar: (t: string) => void; alReiniciar: () => void }) {
  const [periodo, setPeriodo] = useState<'mes' | 'anio' | 'todo'>('mes');
  const [error, setError] = useState('');
  const archivo = useRef<HTMLInputElement>(null);
  const [protegido, setProtegido] = useState<boolean | null>(null);
  const [instalada, setInstalada] = useState(true);
  const [verInstalar, setVerInstalar] = useState(false);
  useEffect(() => { almacenamientoPersistente().then(setProtegido); setInstalada(estaInstalada()); }, []);

  async function exportar() {
    const desde = periodo === 'mes' ? hoy.slice(0, 8) + '01' : periodo === 'anio' ? hoy.slice(0, 5) + '01-01' : '1900-01-01';
    const csv = await pedir('exportarCSV', { desde, hasta: hoy });
    descargar(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }), `cuentas-claras-movimientos-${periodo === 'todo' ? 'todo' : desde.slice(0, periodo === 'mes' ? 7 : 4)}.csv`);
  }

  async function copia() {
    await descargarCopia(hoy);
    alCambiar('Copia de seguridad descargada');
  }

  async function restaurar(f: File) {
    setError('');
    if (!window.confirm(`¿Restaurar "${f.name}"? Reemplaza TODO lo que hay ahora en este dispositivo por el contenido de la copia.`)) return;
    try {
      await pedir('importarBase', { bytes: new Uint8Array(await f.arrayBuffer()) });
      alCambiar('Copia restaurada');
    } catch (e) { setError((e as Error).message); }
  }

  return (
    <Tarjeta titulo="Tus datos">
      <p className="text-sm text-tenue">Todo se guarda solo en este dispositivo. Si borrás los datos del navegador o cambiás de teléfono, se pierden: descargá una copia de seguridad de vez en cuando.</p>
      {protegido !== null && (
        <p className={`mt-2 text-xs ${protegido ? 'text-positivo' : 'text-tenue'}`}>
          {protegido ? '✓ Este navegador marcó tus datos como protegidos: no los borra solo si falta espacio.' : 'El navegador todavía no protege tus datos: podría borrarlos solo si el teléfono se queda sin espacio.'}
          {!instalada && <>{' '}<button type="button" onClick={() => setVerInstalar(true)} className="font-semibold text-positivo underline">Instalala para cuidarlos mejor</button></>}
        </p>
      )}
      {protegido === null && !instalada && (
        <button type="button" onClick={() => setVerInstalar(true)} className="mt-2 text-xs font-semibold text-positivo underline">📲 Cómo instalarla en tu teléfono</button>
      )}
      {verInstalar && <HojaInstalar alCerrar={() => setVerInstalar(false)} />}

      <div className="mt-3 flex gap-2">
        <select aria-label="Período a exportar" className={`${CAMPO} flex-1 py-2 text-sm`} value={periodo} onChange={(e) => setPeriodo(e.target.value as typeof periodo)}>
          <option value="mes">Este mes</option>
          <option value="anio">Este año</option>
          <option value="todo">Todo</option>
        </select>
        <button type="button" onClick={exportar} className={`${BOTON_2} text-sm`}>📊 Exportar a Excel</button>
      </div>

      <button type="button" onClick={() => { location.hash = 'reglas'; }} className={BOTON_2 + ' mt-2 w-full text-sm'}>🏷️ Reglas de categorías</button>
      <button type="button" onClick={() => { location.hash = 'importar'; }} className={BOTON_2 + ' mt-2 w-full text-sm'}>📥 Importar movimientos del banco (CSV)</button>
      <button type="button" onClick={() => { location.hash = 'resumen'; }} className={`${BOTON_2} mt-2 w-full text-sm`}>📄 Resumen del mes en PDF</button>

      <div className="mt-2 grid grid-cols-2 gap-2">
        <button type="button" onClick={copia} className={`${BOTON_2} text-sm`}>💾 Descargar copia</button>
        <button type="button" onClick={() => archivo.current?.click()} className={`${BOTON_2} text-sm`}>📂 Restaurar copia</button>
        <input ref={archivo} type="file" accept=".sqlite3,.sqlite,.db" className="hidden"
          onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) restaurar(f); }} />
      </div>
      <p className="mt-2 text-xs text-tenue">La copia es un archivo con todos tus datos, sin cifrar: guardalo en un lugar privado.</p>
      <div className="mt-3"><MensajeError texto={error} /></div>

      <button type="button" onClick={alReiniciar} className={`${BOTON_2} w-full text-sm text-alerta`}>Empezar de cero</button>
    </Tarjeta>
  );
}

