'use client';
import { useEffect, useRef, useState } from 'react';
import { pedir } from '@/lib/base';
import { aCentavos, dinero } from '@/lib/formato';
import { interpretar } from '@/core/texto';
import { describirComprobante, esNotaDeCredito, leerQRArca, referenciaComprobante } from '@/core/qr-arca';
import { leerQRDeImagen } from '@/lib/qr';
import { BOTON_2, Botones, CAMPO, Hoja, MensajeError, Selector, useCatalogo } from '@/ui/comunes';
import { CampoCotizacion, useCotizacion } from '@/ui/dolar';
import { HojaConviene, OPCIONES_CUOTAS } from './HojaConviene';

/* Dictado: usa el reconocimiento de voz que trae el navegador (Web Speech API). */
interface Reconocedor {
  lang: string; interimResults: boolean; maxAlternatives: number;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void; stop(): void;
}
function crearReconocedor(): Reconocedor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { SpeechRecognition?: new () => Reconocedor; webkitSpeechRecognition?: new () => Reconocedor };
  const C = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  return C ? new C() : null;
}

function EntradaFrase({ frase, setFrase, alInterpretar }: { frase: string; setFrase: (s: string) => void; alInterpretar: (t: string, via: 'texto' | 'voz') => void }) {
  const [escuchando, setEscuchando] = useState(false);
  const [aviso, setAviso] = useState('');
  const [hayVoz, setHayVoz] = useState(false);
  const rec = useRef<Reconocedor | null>(null);
  useEffect(() => { setHayVoz(crearReconocedor() !== null); return () => rec.current?.stop(); }, []);

  function dictar() {
    if (escuchando) { rec.current?.stop(); return; }
    const r = crearReconocedor();
    if (!r) return;
    r.lang = 'es-AR'; r.interimResults = false; r.maxAlternatives = 1;
    r.onresult = (e) => {
      const t = e.results[0]?.[0]?.transcript ?? '';
      setFrase(t);
      alInterpretar(t, 'voz');
    };
    r.onerror = (e) => setAviso(e.error === 'not-allowed' ? 'No hay permiso para usar el micrófono.' : e.error === 'no-speech' ? 'No te escuché. Probá de nuevo.' : 'No se pudo usar el dictado en este navegador.');
    r.onend = () => setEscuchando(false);
    rec.current = r;
    setAviso('');
    setEscuchando(true);
    r.start();
  }

  return (
    <div className="mb-4">
      <div className="flex gap-2">
        <input aria-label="Escribí el movimiento en una frase" className={`${CAMPO} flex-1 py-2.5 text-[15px]`}
          placeholder="Ej.: 18.900 de nafta con Mercado Pago" value={frase} onChange={(e) => setFrase(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); alInterpretar(frase, 'texto'); } }} />
        {hayVoz && (
          <button type="button" onClick={dictar} aria-label={escuchando ? 'Dejar de escuchar' : 'Dictar el movimiento'} aria-pressed={escuchando}
            className={`${BOTON_2} min-w-11 px-3 text-lg ${escuchando ? 'animate-pulse border-alerta' : ''}`}>{escuchando ? '⏹' : '🎤'}</button>
        )}
        <button type="button" onClick={() => alInterpretar(frase, 'texto')} disabled={!frase.trim()} className={`${BOTON_2} px-3 text-sm disabled:opacity-50`}>Completar</button>
      </div>
      {escuchando && <p className="mt-1 text-xs text-tenue">Escuchando… decí, por ejemplo: “gasté veinte mil en el súper con débito”.</p>}
      {aviso && <p className="mt-1 text-xs text-alerta">{aviso}</p>}
      {hayVoz && !escuchando && <p className="mt-1 text-[11px] text-tenue">El dictado usa el reconocimiento de voz del navegador: en Chrome, el audio se procesa en servidores de Google. Escribir no envía nada.</p>}
    </div>
  );
}

type Tipo = 'gasto' | 'ingreso' | 'transferencia' | 'cuotas';
const PESTANAS: { tipo: Tipo; texto: string }[] = [
  { tipo: 'gasto', texto: 'Gasto' },
  { tipo: 'ingreso', texto: 'Ingreso' },
  { tipo: 'transferencia', texto: 'Entre cuentas' },
  { tipo: 'cuotas', texto: 'En cuotas' },
];

/** Registrar un movimiento. Cada pestaña usa la operación contable que corresponde. */
export function HojaRegistrar({ hoy, alCerrar, alGuardar }: { hoy: string; alCerrar: () => void; alGuardar: (texto: string) => void }) {
  const catalogo = useCatalogo();
  const [tipo, setTipo] = useState<Tipo>('gasto');
  const [importe, setImporte] = useState('');
  const [cuotas, setCuotas] = useState('3');
  const [categoriaId, setCategoriaId] = useState('');
  const [cuentaId, setCuentaId] = useState('');
  const [destinoId, setDestinoId] = useState('');
  const [fecha, setFecha] = useState(hoy);
  const [descripcion, setDescripcion] = useState('');
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [origen, setOrigen] = useState<'manual' | 'texto' | 'voz' | 'qr'>('manual');
  const [avisoQR, setAvisoQR] = useState('');
  const [refQR, setRefQR] = useState('');
  /** Gasto cargado a mano que se parece a uno ya cargado: el aviso y la combinación importe|fecha|cuenta que ya se avisó. */
  const [avisoDup, setAvisoDup] = useState<{ clave: string; texto: string } | null>(null);
  // Un gasto o ingreso que completa otro ya cargado en otra cuenta propia: probablemente es una transferencia.
  const [avisoTra, setAvisoTra] = useState<{ clave: string; id: string; cuenta: string; fecha: string; descripcion: string } | null>(null);
  /** A7: la hoja "¿Me conviene en cuotas?" reemplaza a esta mientras está abierta, sin perder lo escrito. */
  const [simulando, setSimulando] = useState(false);
  const cot = useCotizacion(fecha, true);
  const fotoQR = useRef<HTMLInputElement>(null);
  const [frase, setFrase] = useState('');
  const [faltan, setFaltan] = useState<string[] | null>(null);

  /** Completa el formulario a partir de una frase. No guarda: la persona revisa y confirma. */
  async function aplicarFrase(texto: string, via: 'texto' | 'voz') {
    if (!catalogo || !texto.trim()) return;
    const r = interpretar(texto, { categoriasGasto: catalogo.categoriasGasto, categoriasIngreso: catalogo.categoriasIngreso, cuentas: catalogo.medios }, hoy);
    setTipo(r.tipo);
    if (r.importe) setImporte(new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 }).format(r.importe / 100));
    if (r.cuotas) setCuotas(String(r.cuotas));
    if (r.categoriaId) setCategoriaId(r.categoriaId);
    if (r.cuentaId) setCuentaId(r.cuentaId);
    if (r.destinoId) setDestinoId(r.destinoId);
    setFecha(r.fecha);
    setDescripcion(r.descripcion);
    setOrigen(via);
    setFaltan(r.faltan);
    setError('');
    // Las reglas propias (aprendidas de tus correcciones) tienen prioridad sobre las palabras clave.
    if (r.tipo === 'gasto' || r.tipo === 'ingreso' || r.tipo === 'cuotas') {
      const c = await pedir('categorizar', { descripcion: texto, tipo: r.tipo === 'ingreso' ? 'ingreso' : 'gasto', cuentaId: r.cuentaId });
      if (c.fuente === 'regla' && c.categoriaId) {
        setCategoriaId(c.categoriaId);
        setFaltan(r.faltan.filter((f) => f !== 'categoría'));
      }
    }
  }

  /** Completa el formulario con el QR de una factura de ARCA y avisa si parece ya cargada. */
  async function aplicarQR(archivo: File) {
    setError(''); setAvisoQR('');
    const contenido = await leerQRDeImagen(archivo).catch(() => null);
    if (!contenido) { setError('No encontré un código QR en la foto. Probá acercarte más y con buena luz.'); return; }
    const c = leerQRArca(contenido);
    if (!c) { setError('El QR no es de una factura electrónica de ARCA.'); return; }
    const pesos = c.moneda === 'PES' ? c.importe : Math.round(c.importe * c.cotizacion);
    const nc = esNotaDeCredito(c.tipo);
    setTipo(nc ? 'ingreso' : 'gasto');
    setImporte(new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 }).format(pesos / 100));
    setFecha(c.fecha <= hoy ? c.fecha : hoy);
    setDescripcion(describirComprobante(c));
    setOrigen('qr');
    setFaltan(null);
    const ref = referenciaComprobante(c);
    setRefQR(ref);
    const yaCargada = await pedir('comprobanteYaCargado', { ref });
    const regla = await pedir('categorizar', { descripcion: describirComprobante(c), tipo: nc ? 'ingreso' : 'gasto', cuit: c.cuit });
    if (regla.categoriaId) setCategoriaId(regla.categoriaId);
    const avisos: string[] = [];
    if (yaCargada) avisos.push(`Ya cargaste esta misma factura el ${yaCargada.fecha.slice(8)}/${yaCargada.fecha.slice(5, 7)} (“${yaCargada.descripcion || 'sin detalle'}”). Si la guardás de nuevo, va a quedar dos veces.`);
    if (nc) avisos.push('Es una nota de crédito: se carga como ingreso (devolución).');
    if (c.moneda !== 'PES') avisos.push(`El comprobante está en ${c.moneda}; lo pasé a pesos con la cotización del QR (${c.cotizacion}).`);
    if (!nc && !yaCargada) {
      const dup = await pedir('posiblesDuplicados', { importe: pesos, fecha: c.fecha });
      if (dup.length) avisos.push(`Ojo: ya cargaste un gasto igual el ${dup[0].fecha.slice(8)}/${dup[0].fecha.slice(5, 7)} (“${dup[0].descripcion || 'sin detalle'}”, ${dup[0].cuenta}). Si es el mismo, no lo guardes.`);
    }
    setAvisoQR(avisos.join(' ') || 'Leí la factura. Elegí la categoría y con qué pagaste, y guardá.');
  }

  if (!catalogo) return <Hoja titulo="Registrar" alCerrar={alCerrar}><p className="animate-pulse text-tenue">Cargando…</p></Hoja>;

  const categorias = tipo === 'ingreso' ? catalogo.categoriasIngreso : catalogo.categoriasGasto;
  const origenes = tipo === 'ingreso' ? catalogo.liquidas : tipo === 'cuotas' ? catalogo.tarjetas : tipo === 'transferencia' ? catalogo.liquidas : catalogo.medios;
  // Si lo elegido no está en la lista de esta pestaña, se toma el primero.
  // Sin elección, se propone "Otros" (y el movimiento queda en la bandeja de revisión).
  const otros = tipo === 'ingreso' ? 'cat-otros-ingresos' : 'cat-otros-gastos';
  const cat = categorias.some((c) => c.id === categoriaId) ? categoriaId : categorias.find((c) => c.id === otros)?.id ?? categorias[0]?.id ?? '';
  const cta = origenes.some((c) => c.id === cuentaId) ? cuentaId : origenes[0]?.id ?? '';
  const destinos = catalogo.medios.filter((c) => c.id !== cta);
  const dst = destinos.some((c) => c.id === destinoId) ? destinoId : destinos[0]?.id ?? '';
  const n = Number(cuotas);
  const centavos = aCentavos(importe);
  // Monedas de las cuentas elegidas: si hay dólares se pide la cotización (y queda guardada en el movimiento).
  const monedaCta = catalogo.medios.find((c) => c.id === cta)?.moneda ?? 'ARS';
  const monedaDst = catalogo.medios.find((c) => c.id === dst)?.moneda ?? 'ARS';
  const esCambio = tipo === 'transferencia' && monedaCta !== monedaDst;
  const pideCotizacion = esCambio || ((tipo === 'gasto' || tipo === 'ingreso') && monedaCta === 'USD');
  const valorCot = cot.valor();
  const recibe = esCambio && centavos && valorCot ? (monedaCta === 'ARS' ? Math.round((centavos * 100) / valorCot) : Math.round((centavos * valorCot) / 100)) : null;
  const conCot = pideCotizacion ? { cotizacion: valorCot, tipoCotizacion: cot.tipo } : {};
  // Solo se guarda la referencia si el formulario sigue viniendo del QR.
  const conRef = origen === 'qr' && refQR ? { ref: { tipo: 'qr' as const, valor: refQR } } : {};

  const traVigente = !!avisoTra && avisoTra.clave === `${tipo}|${centavos}|${fecha}|${cta}`;

  async function guardar() {
    setError('');
    if (!centavos) { setError('Escribí un importe válido, por ejemplo 18.900'); return; }
    if (!cta) { setError(tipo === 'cuotas' ? 'Primero cargá una tarjeta de crédito en Cuentas' : 'Primero cargá una cuenta en Cuentas'); return; }
    if (pideCotizacion && !valorCot) { setError('Escribí la cotización del dólar, por ejemplo 1.200'); return; }
    setGuardando(true);
    try {
      // H-05: antes de guardar un gasto a mano, se busca uno igual (mismo importe, ±3 días). El QR ya lo revisa al leerlo.
      // Se avisa una vez; si se vuelve a tocar Guardar con los mismos datos, se guarda.
      if (tipo === 'gasto' && origen !== 'qr') {
        const claveDup = `${centavos}|${fecha}|${cta}`;
        if (avisoDup?.clave !== claveDup) {
          const dup = await pedir('posiblesDuplicados', { importe: centavos, fecha });
          if (dup.length) {
            const d = dup[0];
            setAvisoDup({ clave: claveDup, texto: `Ya cargaste un gasto de ${dinero(centavos, false, monedaCta)} el ${d.fecha.slice(8)}/${d.fecha.slice(5, 7)} (“${d.descripcion || 'sin detalle'}”, ${d.cuenta}). Si es otro gasto, tocá Guardar de nuevo.` });
            setGuardando(false);
            return;
          }
        }
      }
      if ((tipo === 'gasto' || tipo === 'ingreso') && origen !== 'qr') {
        const claveTra = `${tipo}|${centavos}|${fecha}|${cta}`;
        if (avisoTra?.clave !== claveTra) {
          const c = await pedir('posibleTransferencia', { tipo, cuentaId: cta, importe: centavos, fecha });
          if (c) { setAvisoTra({ clave: claveTra, ...c }); setGuardando(false); return; }
        }
      }
      if (tipo === 'gasto') {
        await pedir('registrarGasto', { fecha, importe: centavos, categoriaId: cat, cuentaId: cta, descripcion, origen, ...conCot, ...conRef });
        alGuardar(`Gasto guardado: ${dinero(centavos, false, monedaCta)}`);
      } else if (tipo === 'ingreso') {
        await pedir('registrarIngreso', { fecha, importe: centavos, categoriaId: cat, cuentaId: cta, descripcion, origen, ...conCot, ...conRef });
        alGuardar(`Ingreso guardado: ${dinero(centavos, false, monedaCta)}`);
      } else if (tipo === 'transferencia') {
        if (!dst) throw new Error('Necesitás al menos dos cuentas');
        await pedir('registrarTransferencia', { fecha, importe: centavos, desdeId: cta, haciaId: dst, descripcion, ...conCot });
        const destino = catalogo!.medios.find((c) => c.id === dst);
        alGuardar(esCambio ? `${monedaCta === 'ARS' ? 'Compra' : 'Venta'} de dólares guardada: ${dinero(centavos, false, monedaCta)} → ${dinero(recibe ?? 0, false, monedaDst)}` : destino?.subtipo === 'tarjeta' ? `Pago de tarjeta guardado: ${dinero(centavos)}` : `Movimiento guardado: ${dinero(centavos, false, monedaCta)}`);
      } else {
        // El usuario escribe el total de la compra; el núcleo guarda el valor de cada cuota.
        if (!Number.isInteger(n) || n < 2 || n > 72) throw new Error('Las cuotas van de 2 a 72');
        if (centavos % n !== 0) throw new Error(`El total no se divide exacto en ${n} cuotas. Revisá el importe o escribí el total que figura en el ticket.`);
        await pedir('registrarCompraEnCuotas', { fecha, importeCuota: centavos / n, cuotas: n, categoriaId: cat, tarjetaId: cta, descripcion });
        alGuardar(`Compra en ${n} cuotas de ${dinero(centavos / n)} guardada`);
      }
    } catch (err) {
      setError((err as Error).message);
      setGuardando(false);
    }
  }

  if (simulando) {
    const fmt = (c: number) => new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 }).format(c / 100);
    return (
      <HojaConviene hoy={hoy} tarjetas={catalogo.tarjetas} inicial={{ total: centavos, cuotas: n, tarjetaId: tipo === 'cuotas' ? cta : '' }}
        alVolver={() => setSimulando(false)}
        alUsarCuotas={(d) => { setTipo('cuotas'); setImporte(fmt(d.total)); setCuotas(String(d.cuotas)); setCuentaId(d.tarjetaId); setSimulando(false); }}
        alUsarContado={(c) => { setTipo('gasto'); setImporte(fmt(c)); setCuentaId(''); setSimulando(false); }} />
    );
  }

  return (
    <Hoja titulo="Registrar" alCerrar={alCerrar} alEnviar={guardar}>
      <EntradaFrase frase={frase} setFrase={setFrase} alInterpretar={aplicarFrase} />
      <button type="button" onClick={() => fotoQR.current?.click()} className={`${BOTON_2} -mt-2 mb-3 w-full text-sm`}>🧾 Escanear el QR de una factura</button>
      <input ref={fotoQR} type="file" accept="image/*" capture="environment" className="hidden"
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) aplicarQR(f); }} />
      {avisoQR && <p className="-mt-1 mb-3 rounded-xl bg-suave px-3 py-2 text-xs text-tinta">{avisoQR}</p>}
      {faltan && (
        <p className={`-mt-1 mb-3 rounded-xl px-3 py-2 text-xs ${faltan.length ? 'bg-atencion-suave text-atencion' : 'bg-suave text-tinta'}`}>
          {faltan.length ? `Completé lo que entendí. Revisá: ${faltan.join(', ')}.` : 'Completé el formulario. Revisalo y tocá Guardar.'}
        </p>
      )}
      <div role="tablist" className="mb-4 grid grid-cols-4 gap-1 rounded-xl bg-suave p-1 text-[13px]">
        {PESTANAS.map((p) => (
          <button key={p.tipo} type="button" role="tab" aria-selected={tipo === p.tipo} onClick={() => { setTipo(p.tipo); setError(''); }}
            className={`min-h-10 rounded-lg font-semibold ${tipo === p.tipo ? 'bg-superficie text-tinta shadow-sm' : 'text-tenue'}`}>
            {p.texto}
          </button>
        ))}
      </div>

      <label className="mb-3 block text-sm">{tipo === 'cuotas' ? 'Total de la compra' : esCambio ? `Importe que sale (${monedaCta === 'USD' ? 'US$' : '$'})` : monedaCta === 'USD' && tipo !== 'transferencia' ? 'Importe en dólares (US$)' : 'Importe'}
        <input className={`${CAMPO} num mt-1 text-2xl`} inputMode="decimal" placeholder="$ 0" autoFocus value={importe} onChange={(e) => setImporte(e.target.value)} />
      </label>

      {tipo === 'cuotas' && (
        <label className="mb-3 block text-sm">Cantidad de cuotas
          <select className={`${CAMPO} mt-1`} value={cuotas} onChange={(e) => setCuotas(e.target.value)}>
            {OPCIONES_CUOTAS.map((c) => <option key={c} value={c}>{c} cuotas{centavos && centavos % c === 0 ? ` de ${dinero(centavos / c)}` : ''}</option>)}
          </select>
        </label>
      )}
      {tipo === 'cuotas' && (
        <button type="button" onClick={() => setSimulando(true)} className={`${BOTON_2} -mt-1 mb-3 w-full text-sm`}>🤔 ¿Me conviene en cuotas o de contado?</button>
      )}

      {tipo !== 'transferencia' && (
        <Selector etiqueta="Categoría" valor={cat} opciones={categorias} alCambiar={setCategoriaId} />
      )}

      <Selector
        etiqueta={tipo === 'ingreso' ? 'A qué cuenta entró' : tipo === 'cuotas' ? 'Tarjeta' : tipo === 'transferencia' ? 'Desde' : 'Con qué pagaste'}
        valor={cta} opciones={origenes} alCambiar={setCuentaId} />

      {tipo === 'transferencia' && (
        <>
          <Selector etiqueta="Hacia" valor={dst} opciones={destinos} alCambiar={setDestinoId} />
          <p className="-mt-1 mb-3 text-xs text-tenue">{esCambio ? (monedaCta === 'ARS' ? 'Compra de dólares' : 'Venta de dólares') + ': no es un gasto, cambia la moneda de tu plata.' : 'Pasar plata entre tus cuentas o pagar una tarjeta no es un gasto: no cambia lo que tenés, solo dónde está.'}</p>
        </>
      )}

      {pideCotizacion && (
        <>
          <CampoCotizacion c={cot} />
          {esCambio && recibe !== null && <p className="-mt-1 mb-3 rounded-xl bg-suave px-3 py-2 text-sm">Recibís <b className="num">{dinero(recibe, false, monedaDst)}</b> en la cuenta de destino.</p>}
        </>
      )}

      <div className="mb-3 grid grid-cols-2 gap-3">
        <label className="block text-sm">Fecha<input type="date" className={`${CAMPO} mt-1`} value={fecha} max={hoy} onChange={(e) => setFecha(e.target.value)} /></label>
        <label className="block text-sm">Detalle<input className={`${CAMPO} mt-1`} placeholder={tipo === 'ingreso' ? 'Ej.: Factura 12' : 'Ej.: YPF'} value={descripcion} onChange={(e) => setDescripcion(e.target.value)} /></label>
      </div>

      <MensajeError texto={error} />
      {avisoDup && tipo === 'gasto' && avisoDup.clave === `${centavos}|${fecha}|${cta}` && (
        <p className="mb-3 rounded-xl border border-atencion bg-atencion-suave px-3 py-2 text-sm text-atencion">🔁 {avisoDup.texto}</p>
      )}
      {traVigente && avisoTra && (
        <div className="mb-3 rounded-xl border border-atencion bg-atencion-suave px-3 py-2 text-sm text-atencion">
          <p>🔄 En {avisoTra.cuenta} ya cargaste {tipo === 'gasto' ? 'un ingreso' : 'un gasto'} igual el {avisoTra.fecha.slice(8)}/{avisoTra.fecha.slice(5, 7)} (“{avisoTra.descripcion || 'sin detalle'}”). Si pasaste plata entre tus cuentas, guardalo como transferencia: no cuenta como gasto ni ingreso. Si es otro movimiento, tocá Guardar igual.</p>
          <button type="button" disabled={guardando} className="mt-2 min-h-9 rounded-lg bg-tinta px-3 text-[13px] font-semibold text-papel disabled:opacity-60"
            onClick={async () => {
              setError(''); setGuardando(true);
              try {
                await pedir('transferenciaConContraparte', { contraparteId: avisoTra.id, tipo: tipo as 'gasto' | 'ingreso', cuentaId: cta, importe: centavos!, fecha, descripcion });
                alGuardar('Guardado como transferencia entre cuentas');
              } catch (err) { setError((err as Error).message); setGuardando(false); }
            }}>Guardar como transferencia</button>
        </div>
      )}
      <Botones guardando={guardando} alCancelar={alCerrar} texto={(avisoDup && tipo === 'gasto' && avisoDup.clave === `${centavos}|${fecha}|${cta}`) || traVigente ? 'Guardar igual' : 'Guardar'} />
    </Hoja>
  );
}
