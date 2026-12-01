'use client';
import { useCallback, useEffect, useState } from 'react';
import { pedir } from '@/lib/base';
import { aCentavos, diaMes, dinero } from '@/lib/formato';
import type { Acciones } from '@/worker/base.worker';
import { BOTON, BOTON_2, Botones, CAMPO, Cargando, Hoja, MensajeError, Tarjeta } from '@/ui/comunes';

type Meta = ReturnType<Acciones['metas']>[number];
type Detectado = ReturnType<Acciones['gastosAnualesDetectados']>[number];
type Plantilla = { tipo: 'normal' | 'anual' | 'emergencia'; nombre?: string; objetivo?: number; fecha?: string };
const TIPOS: { t: Plantilla['tipo']; titulo: string; texto: string }[] = [
  { t: 'normal', titulo: '🎯 Una meta', texto: 'Vacaciones, un auto, algo en dólares' },
  { t: 'anual', titulo: '📆 Un gasto anual', texto: 'Seguro, patente, matrícula: lo juntás de a poco' },
  { t: 'emergencia', titulo: '🛟 Fondo de emergencia', texto: 'Unos meses de tus gastos fijos, por si acaso' },
];
const fmt = (c: number) => new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 }).format(c / 100);
const fechaLarga = (f: string) => new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(f + 'T00:00:00Z'));
const ICONOS = ['🎯', '✈️', '🏖️', '🏠', '🚗', '💻', '🎓', '🛟', '💍', '🎁'];

/** Metas de ahorro: objetivo, aportes, avance y proyección. Lo apartado se descuenta del disponible real. */
export function Metas({ hoy, version, alCambiar }: { hoy: string; version: number; alCambiar: (t: string) => void }) {
  const [lista, setLista] = useState<Meta[]>();
  const [verArchivadas, setVerArchivadas] = useState(false);
  const [nueva, setNueva] = useState<Plantilla | true | false>(false);
  const [aporte, setAporte] = useState<{ meta: Meta; retiro: boolean }>();
  const [editando, setEditando] = useState<Meta>();
  const [abierta, setAbierta] = useState<string>();
  const [detectados, setDetectados] = useState<Detectado[]>([]);
  const cargar = useCallback(() => pedir('metas', { hoy, archivadas: verArchivadas }).then(setLista), [hoy, verArchivadas]);
  useEffect(() => { cargar(); pedir('gastosAnualesDetectados', { hoy }).then(setDetectados); }, [cargar, version, hoy]);
  if (!lista) return <Cargando />;

  return (
    <>
      <p className="mt-2 px-1 text-sm text-tenue">Cada aporte aparta plata para la meta: no se mueve de tu cuenta, pero deja de contarse como disponible para que no la gastes sin querer.</p>

      {lista.length === 0 && (
        <Tarjeta>
          <div className="py-2 text-center">
            <div className="text-3xl">🎯</div>
            <p className="mt-1 text-sm text-tenue">Todavía no tenés metas. Ponete un objetivo y seguí cuánto te falta.</p>
            <button type="button" className={`${BOTON} mt-3`} onClick={() => setNueva(true)}>＋ Nueva meta</button>
          </div>
        </Tarjeta>
      )}

      {detectados.length > 0 && (
        <Tarjeta titulo="Gastos que pagás una vez por año">
          <p className="mb-2 text-[13px] text-tenue">Los detectamos en tus movimientos. Juntar un poco cada mes evita que te tomen por sorpresa.</p>
          {detectados.map((d) => (
            <div key={d.clave} className="flex items-center gap-3 border-b border-linea py-2 last:border-0">
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{d.nombre}</p>
                <p className="num text-[12.5px] text-tenue">unos {dinero(d.importe, false, d.moneda)} · el próximo, cerca del {fechaLarga(d.proximaFecha)}</p>
              </div>
              <button type="button" className={`${BOTON_2} min-h-9 shrink-0 text-sm`}
                onClick={() => setNueva({ tipo: 'anual', nombre: d.nombre, objetivo: d.importe, fecha: d.proximaFecha })}>Juntarlo</button>
            </div>
          ))}
        </Tarjeta>
      )}

      {lista.map((m) => (
        <Tarjeta key={m.id}>
          <button type="button" className="w-full text-left" onClick={() => setAbierta(abierta === m.id ? undefined : m.id)} aria-expanded={abierta === m.id}>
            <div className="flex items-baseline justify-between gap-2">
              <p className="truncate font-serif text-lg font-semibold text-tinta">{m.icono ?? '🎯'} {m.nombre}</p>
              <p className={`num text-sm font-semibold ${m.completada ? 'text-positivo' : 'text-tenue'}`}>{m.completada ? '¡Lograda!' : `${m.porcentaje} %`}</p>
            </div>
            {m.tipo === 'anual' && <p className="text-[12.5px] text-tenue">📆 Gasto anual{m.fechaObjetivo ? ` · se paga el ${fechaLarga(m.fechaObjetivo)}` : ''}{m.renovar ? ' · se renueva cada año' : ''}</p>}
            {m.tipo === 'emergencia' && (
              <p className="text-[12.5px] text-tenue">🛟 Fondo de emergencia{m.cobertura ? ` · cubre ${m.cobertura.meses.toLocaleString('es-AR')} ${m.cobertura.meses === 1 ? 'mes' : 'meses'} de tus gastos fijos (${dinero(m.cobertura.fijoMensual)} por mes)` : ''}</p>
            )}
            <div className="mt-2 h-3 overflow-hidden rounded-full bg-linea" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={m.porcentaje} aria-label={`Avance de ${m.nombre}`}>
              <i className={`block h-full rounded-full ${m.completada ? 'bg-positivo' : 'bg-tinta'}`} style={{ width: `${m.porcentaje}%` }} />
            </div>
            <p className="num mt-1.5 text-sm">{dinero(m.acumulado, false, m.moneda)} <span className="text-tenue">de {dinero(m.objetivo, false, m.moneda)}</span></p>
            {!m.completada && (
              <p className="mt-1 text-[13px] text-tenue">
                Te faltan <b className="num text-tinta">{dinero(m.falta, false, m.moneda)}</b>
                {m.fechaObjetivo && m.aporteMensualNecesario !== null && (m.mesesRestantes
                  ? ` · para el ${fechaLarga(m.fechaObjetivo)} necesitás unos ${dinero(m.aporteMensualNecesario, false, m.moneda)} por mes`
                  : ` · la fecha deseada (${fechaLarga(m.fechaObjetivo)}) ya pasó`)}
                {m.fechaEstimada ? ` · a tu ritmo (${dinero(m.ritmoMensual, false, m.moneda)}/mes) llegarías el ${fechaLarga(m.fechaEstimada)}` : m.sinAportesRecientes ? ' · sin aportes en los últimos 3 meses' : ''}.
              </p>
            )}
          </button>

          {!m.archivada && (
            <div className="mt-3 flex gap-2">
              <button type="button" className={`${BOTON} min-h-10 flex-1 text-sm`} onClick={() => setAporte({ meta: m, retiro: false })}>＋ Aportar</button>
              <button type="button" className={`${BOTON_2} min-h-10 text-sm`} disabled={m.acumulado <= 0} onClick={() => setAporte({ meta: m, retiro: true })}>Retirar</button>
              <button type="button" className={`${BOTON_2} min-h-10 text-sm`} onClick={() => setEditando(m)}>Editar</button>
            </div>
          )}

          {abierta === m.id && (
            <div className="mt-3 border-t border-dashed border-linea pt-2">
              <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-tenue">Aportes</h3>
              {m.aportes.length === 0 && <p className="text-sm text-tenue">Todavía no aportaste.</p>}
              <ul className="text-sm">
                {m.aportes.map((a) => (
                  <li key={a.id} className="num flex justify-between border-b border-linea py-1.5 last:border-0">
                    <span className="min-w-0 truncate">{diaMes(a.fecha)}{a.nota ? ` · ${a.nota}` : ''}</span>
                    <span className={a.importe < 0 ? 'text-alerta' : ''}>{dinero(a.importe, true, m.moneda)}</span>
                  </li>
                ))}
              </ul>
              <button type="button" className="mt-2 text-sm font-semibold text-tenue"
                onClick={async () => { await pedir('archivarMeta', { id: m.id, archivar: !m.archivada }); alCambiar(m.archivada ? 'Meta recuperada' : 'Meta archivada: lo apartado vuelve a tu disponible'); }}>
                {m.archivada ? 'Recuperar meta' : 'Archivar meta'}
              </button>
            </div>
          )}
        </Tarjeta>
      ))}

      {lista.length > 0 && (
        <div className="flex items-center justify-between px-1">
          <button type="button" className={`${BOTON} min-h-10 text-sm`} onClick={() => setNueva(true)}>＋ Nueva meta</button>
          <label className="flex items-center gap-2 text-sm text-tenue">
            <input type="checkbox" className="size-4 accent-[var(--color-tinta)]" checked={verArchivadas} onChange={(e) => setVerArchivadas(e.target.checked)} /> Ver archivadas
          </label>
        </div>
      )}

      {nueva && <HojaMeta hoy={hoy} plantilla={nueva === true ? undefined : nueva} alCerrar={() => setNueva(false)} alGuardar={(t) => { setNueva(false); alCambiar(t); }} />}
      {editando && <HojaMeta hoy={hoy} meta={editando} alCerrar={() => setEditando(undefined)} alGuardar={(t) => { setEditando(undefined); alCambiar(t); }} />}
      {aporte && <HojaAporte hoy={hoy} meta={aporte.meta} retiro={aporte.retiro} alCerrar={() => setAporte(undefined)} alGuardar={(t) => { setAporte(undefined); alCambiar(t); }} />}
    </>
  );
}

function HojaMeta({ hoy, meta, plantilla, alCerrar, alGuardar }: { hoy: string; meta?: Meta; plantilla?: Plantilla; alCerrar: () => void; alGuardar: (t: string) => void }) {
  const [tipo, setTipo] = useState<Plantilla['tipo']>(meta?.tipo ?? plantilla?.tipo ?? 'normal');
  const [nombre, setNombre] = useState(meta?.nombre ?? plantilla?.nombre ?? '');
  const [moneda, setMoneda] = useState<'ARS' | 'USD'>(meta?.moneda ?? 'ARS');
  const [objetivo, setObjetivo] = useState(meta ? fmt(meta.objetivo) : plantilla?.objetivo ? fmt(plantilla.objetivo) : '');
  const [fecha, setFecha] = useState(meta?.fechaObjetivo ?? plantilla?.fecha ?? '');
  const [icono, setIcono] = useState(meta?.icono ?? (plantilla?.tipo === 'anual' ? '📆' : '🎯'));
  const [renovar, setRenovar] = useState(meta ? meta.renovar : true);
  const [meses, setMeses] = useState(3);
  const [fondo, setFondo] = useState<ReturnType<Acciones['sugerenciaFondoEmergencia']>>();
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);

  // Fondo de emergencia: el objetivo sugerido se recalcula con los meses elegidos.
  useEffect(() => {
    if (tipo !== 'emergencia') return;
    pedir('sugerenciaFondoEmergencia', { meses }).then((s) => { setFondo(s); if (!meta && s.objetivo > 0) setObjetivo(fmt(s.objetivo)); });
  }, [tipo, meses, meta]);

  function elegirTipo(t: Plantilla['tipo']) {
    setTipo(t);
    if (t === 'emergencia') { setIcono('🛟'); setMoneda('ARS'); setFecha(''); if (!nombre.trim()) setNombre('Fondo de emergencia'); }
    else if (t === 'anual') { setIcono('📆'); setMoneda('ARS'); if (nombre === 'Fondo de emergencia') setNombre(''); }
    else { setIcono('🎯'); if (nombre === 'Fondo de emergencia') setNombre(''); }
  }

  async function guardar() {
    setError('');
    const c = aCentavos(objetivo);
    if (!c) { setError(tipo === 'anual' ? 'Escribí cuánto vas a pagar, por ejemplo 180.000' : 'Escribí el monto objetivo, por ejemplo 600.000'); return; }
    if (tipo === 'anual' && !fecha) { setError('Poné la fecha en que lo pagás'); return; }
    setGuardando(true);
    try {
      if (meta) await pedir('editarMeta', { id: meta.id, nombre, objetivo: c, fechaObjetivo: fecha || null, renovar });
      else await pedir('crearMeta', { nombre, moneda, objetivo: c, fechaObjetivo: fecha || null, icono, tipo, renovar: tipo === 'anual' && renovar });
      alGuardar(meta ? 'Meta actualizada' : `Meta “${nombre.trim()}” creada`);
    } catch (e) { setError((e as Error).message); setGuardando(false); }
  }

  return (
    <Hoja titulo={meta ? 'Editar meta' : 'Nueva meta'} alCerrar={alCerrar} alEnviar={guardar}>
      {!meta && (
        <div role="radiogroup" aria-label="Tipo de meta" className="mb-3 grid gap-1.5">
          {TIPOS.map((x) => (
            <button key={x.t} type="button" role="radio" aria-checked={tipo === x.t} onClick={() => elegirTipo(x.t)}
              className={`rounded-xl border px-3 py-2 text-left ${tipo === x.t ? 'border-tinta bg-suave' : 'border-linea'}`}>
              <span className="block text-sm font-semibold">{x.titulo}</span>
              <span className="block text-[12.5px] text-tenue">{x.texto}</span>
            </button>
          ))}
        </div>
      )}
      {tipo === 'emergencia' && fondo && (
        <div className="mb-3 rounded-xl bg-suave px-3 py-2 text-[13px]">
          <label className="flex items-center justify-between gap-2">Cuántos meses querés cubrir
            <select className="rounded-lg border border-linea bg-superficie px-2 py-1" value={meses} onChange={(e) => setMeses(Number(e.target.value))}>
              {[3, 6, 9, 12].map((n) => <option key={n} value={n}>{n} meses</option>)}
            </select>
          </label>
          {fondo.fijoMensual > 0 ? (
            <p className="mt-1 text-tenue">Tus gastos fijos son <b className="num text-tinta">{dinero(fondo.fijoMensual)}</b> por mes ({fondo.detalle.slice(0, 3).map((d) => d.nombre).join(', ')}{fondo.detalle.length > 3 ? '…' : ''}): {meses} meses son <b className="num text-tinta">{dinero(fondo.objetivo)}</b>.</p>
          ) : (
            <p className="mt-1 text-tenue">Cargá tus vencimientos mensuales (alquiler, servicios) para que calculemos cuánto necesitás. Mientras, poné el objetivo a mano.</p>
          )}
        </div>
      )}
      {!meta && tipo === 'normal' && (
        <div className="mb-3 flex flex-wrap gap-1.5" role="radiogroup" aria-label="Ícono">
          {ICONOS.map((i) => (
            <button key={i} type="button" role="radio" aria-checked={icono === i} onClick={() => setIcono(i)}
              className={`grid size-10 place-items-center rounded-xl border text-lg ${icono === i ? 'border-tinta bg-suave' : 'border-linea'}`}>{i}</button>
          ))}
        </div>
      )}
      <label className="mb-3 block text-sm">{tipo === 'anual' ? 'Qué gasto es' : 'Para qué ahorrás'}
        <input className={`${CAMPO} mt-1`} placeholder={tipo === 'anual' ? 'Ej.: Seguro del auto, patente' : 'Ej.: Vacaciones en la costa'} autoFocus value={nombre} onChange={(e) => setNombre(e.target.value)} />
      </label>
      {!meta && tipo === 'normal' && (
        <div role="radiogroup" aria-label="Moneda" className="mb-3 grid grid-cols-2 gap-1 rounded-xl bg-suave p-1 text-sm">
          {([['ARS', '$ Pesos'], ['USD', 'US$ Dólares']] as const).map(([m, t]) => (
            <button key={m} type="button" role="radio" aria-checked={moneda === m} onClick={() => setMoneda(m)}
              className={`min-h-10 rounded-lg font-semibold ${moneda === m ? 'bg-superficie text-tinta shadow-sm' : 'text-tenue'}`}>{t}</button>
          ))}
        </div>
      )}
      <div className="mb-3 grid grid-cols-2 gap-3">
        <label className="block text-sm">{tipo === 'anual' ? 'Cuánto pagás' : 'Objetivo'} {moneda === 'USD' ? '(US$)' : ''}
          <input className={`${CAMPO} num mt-1`} inputMode="decimal" placeholder="$ 0" value={objetivo} onChange={(e) => setObjetivo(e.target.value)} />
        </label>
        {tipo !== 'emergencia' && (
          <label className="block text-sm">{tipo === 'anual' ? 'Cuándo lo pagás' : <>Para cuándo <span className="text-tenue">(opcional)</span></>}
            <input type="date" className={`${CAMPO} mt-1`} min={hoy} value={fecha} onChange={(e) => setFecha(e.target.value)} />
          </label>
        )}
      </div>
      {tipo === 'anual' && (
        <>
          <label className="mb-2 flex min-h-11 items-center gap-3 text-sm">
            <input type="checkbox" className="size-5 accent-[var(--color-tinta)]" checked={renovar} onChange={(e) => setRenovar(e.target.checked)} />
            Renovarlo cada año
          </label>
          <p className="mb-3 text-xs text-tenue">Te decimos cuánto apartar por mes para llegar. {renovar ? 'Pasada la fecha, lo juntado se da por usado en el pago (deja de estar apartado) y la meta arranca de nuevo para el año siguiente.' : ''} El pago en sí lo registrás como siempre, en Registrar o en Vencimientos.</p>
        </>
      )}
      <MensajeError texto={error} />
      <Botones guardando={guardando} alCancelar={alCerrar} />
    </Hoja>
  );
}

function HojaAporte({ hoy, meta, retiro, alCerrar, alGuardar }: { hoy: string; meta: Meta; retiro: boolean; alCerrar: () => void; alGuardar: (t: string) => void }) {
  const sugerido = !retiro && meta.aporteMensualNecesario ? new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 }).format(meta.aporteMensualNecesario / 100) : '';
  const [importe, setImporte] = useState(sugerido);
  const [fecha, setFecha] = useState(hoy);
  const [nota, setNota] = useState('');
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);

  async function guardar() {
    setError('');
    const c = aCentavos(importe);
    if (!c) { setError('Escribí un importe válido'); return; }
    setGuardando(true);
    try {
      await pedir('aportar', { metaId: meta.id, fecha, importe: retiro ? -c : c, nota });
      alGuardar(retiro ? `Retiraste ${dinero(c, false, meta.moneda)} de ${meta.nombre}` : `Aportaste ${dinero(c, false, meta.moneda)} a ${meta.nombre}`);
    } catch (e) { setError((e as Error).message); setGuardando(false); }
  }

  return (
    <Hoja titulo={`${retiro ? 'Retirar de' : 'Aportar a'} ${meta.nombre}`} alCerrar={alCerrar} alEnviar={guardar}>
      <div className="mb-3 grid grid-cols-2 gap-3">
        <label className="block text-sm">Importe {meta.moneda === 'USD' ? '(US$)' : ''}
          <input className={`${CAMPO} num mt-1 text-xl`} inputMode="decimal" placeholder="$ 0" autoFocus value={importe} onChange={(e) => setImporte(e.target.value)} />
        </label>
        <label className="block text-sm">Fecha
          <input type="date" className={`${CAMPO} mt-1`} max={hoy} value={fecha} onChange={(e) => setFecha(e.target.value)} />
        </label>
      </div>
      <label className="mb-3 block text-sm">Nota <span className="text-tenue">(opcional)</span>
        <input className={`${CAMPO} mt-1`} placeholder={retiro ? 'Ej.: Arreglo del auto' : 'Ej.: Aguinaldo'} value={nota} onChange={(e) => setNota(e.target.value)} />
      </label>
      <p className="mb-3 text-xs text-tenue">
        {retiro ? 'Lo retirado vuelve a contarse como disponible.' : `Queda apartado: se descuenta de tu disponible ${meta.moneda === 'USD' ? 'en dólares' : 'real'}, pero la plata sigue en tu cuenta.`}
        {!retiro && sugerido ? ' Te sugerimos el aporte mensual que necesitás para llegar a tiempo.' : ''}
      </p>
      <MensajeError texto={error} />
      <Botones guardando={guardando} texto={retiro ? 'Retirar' : 'Aportar'} alCancelar={alCerrar} />
    </Hoja>
  );
}
