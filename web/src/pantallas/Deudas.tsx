'use client';
import { useEffect, useState } from 'react';
import { pedir } from '@/lib/base';
import { aCentavos, dinero } from '@/lib/formato';
import type { Acciones } from '@/worker/base.worker';
import { Botones, CAMPO, Cargando, Hoja, Icono, MensajeError, Tarjeta } from '@/ui/comunes';

type Plan = ReturnType<Acciones['planDeudas']>;
type Deuda = Plan['deudas'][number];
type Resultado = NonNullable<Plan['plan']>;

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const mesAnio = (f: string) => `${MESES[Number(f.slice(5, 7)) - 1]} de ${f.slice(0, 4)}`;
const pct = (c: number) => (c / 100).toLocaleString('es-AR', { maximumFractionDigits: 2 });
const fmt = (c: number) => new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 }).format(c / 100);
const ESTRATEGIAS = [
  { e: 'avalancha' as const, titulo: 'Primero la más cara', texto: 'Pagás menos interés en total' },
  { e: 'bola' as const, titulo: 'Primero la más chica', texto: 'Te sacás deudas de encima antes' },
];

function textoCondiciones(d: Deuda) {
  const c = d.condiciones;
  if (!c) return null;
  const pago = c.pagoFijo !== null ? `cuota de ${dinero(c.pagoFijo)}` : c.pagoMinimoPct !== null ? `mínimo ${pct(c.pagoMinimoPct)} % del saldo` : 'sin pago mínimo';
  return `${pct(c.tasaNominalAnual)} % anual · ${pago}`;
}

const terminaEn = (r: Resultado) => (r.fechaLibre ? `terminás en ${mesAnio(r.fechaLibre)}` : 'no terminás en 50 años');

/** A5 · Plan para salir de deudas. Solo calcula: los pagos se registran en Registrar → Entre cuentas. */
export function Deudas({ hoy, version, alCambiar }: { hoy: string; version: number; alCambiar: (t: string) => void }) {
  const [estrategia, setEstrategia] = useState<'avalancha' | 'bola'>('avalancha');
  const [presupuesto, setPresupuesto] = useState<string | null>(null);
  const [plan, setPlan] = useState<Plan>();
  const [editando, setEditando] = useState<Deuda>();
  const [error, setError] = useState('');

  const centavos = presupuesto === null ? 0 : aCentavos(presupuesto) ?? -1;
  useEffect(() => {
    if (centavos < 0) { setError('Escribí un importe válido, por ejemplo 150.000'); return; }
    setError('');
    pedir('planDeudas', { hoy, presupuesto: centavos, estrategia }).then((p) => {
      setPlan(p);
      // La primera vez se propone pagar lo mismo que los mínimos de este mes; la persona lo ajusta.
      if (presupuesto === null && p.minimoHoy > 0) setPresupuesto(fmt(Math.ceil(p.minimoHoy / 100) * 100));
    }).catch((e) => setError((e as Error).message));
  }, [hoy, centavos, estrategia, version, presupuesto]);

  if (!plan) return <Cargando texto="Calculando…" />;
  const r = plan.plan;

  return (
    <>
      <p className="mt-2 px-1 text-sm text-tenue">Con lo que podés pagar por mes y las condiciones de cada deuda, calculamos en qué orden pagarlas y cuándo terminás. Es una cuenta con tus números, no un consejo financiero.</p>

      <Tarjeta titulo="Tus deudas">
        {plan.deudas.length === 0 && <p className="text-sm text-tenue">No tenés deudas en pesos: ni saldo de tarjetas ni préstamos. 🎉</p>}
        {plan.deudas.map((d) => (
          <div key={d.id} className="flex items-center gap-3 border-b border-linea py-2.5 last:border-0">
            <Icono>{d.icono ?? (d.subtipo === 'tarjeta' ? '💳' : '🤝')}</Icono>
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{d.nombre}</p>
              {d.condiciones
                ? <p className="text-[12.5px] text-tenue">{textoCondiciones(d)}</p>
                : <p className="text-[12.5px] font-semibold text-alerta">Falta la tasa: sin ella no entra en el plan</p>}
              {d.total !== d.saldo && <p className="num text-[12px] text-tenue">{dinero(d.total - d.saldo)} son cuotas que todavía no vencieron</p>}
            </div>
            <div className="text-right">
              <p className="num font-semibold">{dinero(d.total)}</p>
              <button type="button" onClick={() => setEditando(d)} className="text-[12.5px] font-semibold text-positivo">{d.condiciones ? 'Cambiar' : 'Cargar tasa'}</button>
            </div>
          </div>
        ))}
        {plan.faltan.length > 0 && (
          <p className="mt-2 text-[12.5px] text-tenue">La tasa nominal anual (TNA) figura en el resumen de la tarjeta o en el contrato del préstamo. No la inventamos: cargala y la deuda entra en el plan.</p>
        )}
      </Tarjeta>

      {r && (
        <Tarjeta titulo="Tu plan">
          <label className="mb-3 block text-sm">Cuánto podés pagar por mes, entre todas
            <input className={`${CAMPO} num mt-1 text-xl`} inputMode="decimal" placeholder="$ 0" value={presupuesto ?? ''} onChange={(e) => setPresupuesto(e.target.value)} />
          </label>
          <p className="-mt-2 mb-3 text-[12.5px] text-tenue">Los mínimos de este mes suman {dinero(plan.minimoHoy)}. Todo lo que pongas por encima acelera el plan.</p>
          <div role="radiogroup" aria-label="Estrategia" className="mb-3 grid grid-cols-2 gap-1.5">
            {ESTRATEGIAS.map((x) => (
              <button key={x.e} type="button" role="radio" aria-checked={estrategia === x.e} onClick={() => setEstrategia(x.e)}
                className={`rounded-xl border px-3 py-2 text-left ${estrategia === x.e ? 'border-tinta bg-suave' : 'border-linea'}`}>
                <span className="block text-sm font-semibold">{x.titulo}</span>
                <span className="block text-[12px] text-tenue">{x.texto}</span>
              </button>
            ))}
          </div>
          <MensajeError texto={error} />
          {r.faltaParaMinimos > 0 && (
            <p className="mb-3 rounded-xl border border-alerta px-3 py-2 text-sm text-alerta">Con ese importe no llegás a los mínimos: te faltan {dinero(r.faltaParaMinimos)} este mes.</p>
          )}

          <div className="rounded-2xl bg-suave p-3">
            <p className="font-serif text-xl font-semibold text-tinta">{r.fechaLibre ? `Sin deudas en ${mesAnio(r.fechaLibre)}` : 'Con este pago la deuda no baja'}</p>
            {r.fechaLibre ? (
              <p className="num mt-1 text-sm text-tenue">{r.meses} {r.meses === 1 ? 'mes' : 'meses'} · pagás {dinero(r.interes)} de interés en total</p>
            ) : (
              <p className="mt-1 text-sm text-tenue">Este mes tus deudas generan unos <b className="num text-tinta">{dinero(plan.interesMensualHoy)}</b> de interés. Pagando menos que eso (más las cuotas que vencen), la deuda crece. Probá con un importe mayor.</p>
            )}
            {r.orden.length > 0 && (
              <ol className="mt-2 text-sm">
                {r.orden.map((o, n) => (
                  <li key={o.id} className="flex justify-between gap-2 border-b border-linea py-1 last:border-0">
                    <span>{n + 1}. {o.nombre}</span><span className="text-tenue">cancelada en {mesAnio(o.fecha)}</span>
                  </li>
                ))}
              </ol>
            )}
          </div>

          <dl className="mt-3 grid gap-2 text-[13px]">
            {plan.otra && (plan.otra.fechaLibre || r.fechaLibre) && (
              <div>
                <dt className="font-semibold">Con la otra forma ({plan.otra.estrategia === 'avalancha' ? 'primero la más cara' : 'primero la más chica'})</dt>
                <dd className="num text-tenue">
                  {plan.otra.fechaLibre
                    ? <>{terminaEn(plan.otra)} y pagás {dinero(plan.otra.interes)} de interés
                      {r.fechaLibre ? (plan.otra.interes === r.interes ? ': lo mismo' : ` (${dinero(Math.abs(plan.otra.interes - r.interes))} ${plan.otra.interes > r.interes ? 'más' : 'menos'})`) : ''}.</>
                    : 'con este importe no terminás.'}
                </dd>
              </div>
            )}
            {plan.soloMinimos && (
              <div>
                <dt className="font-semibold">Pagando solo el mínimo</dt>
                <dd className="num text-tenue">
                  {plan.soloMinimos.fechaLibre
                    ? `${terminaEn(plan.soloMinimos)} y pagás ${dinero(plan.soloMinimos.interes)} de interés${r.fechaLibre && plan.soloMinimos.interes > r.interes ? `: con tu plan te ahorrás ${dinero(plan.soloMinimos.interes - r.interes)}` : ''}.`
                    : 'la deuda no se termina de pagar en 50 años: el interés se come casi todo el pago.'}
                  {plan.soloMinimos.fechaLibre === null && r.fechaLibre ? ` Con tu plan, en cambio, terminás en ${mesAnio(r.fechaLibre)}.` : ''}
                </dd>
              </div>
            )}
          </dl>
          <p className="mt-3 text-xs text-tenue">El interés se calcula como la TNA dividida por 12 sobre lo que queda sin pagar cada mes. Las cuotas de tarjeta que todavía no vencieron no generan interés. Los pagos los registrás como siempre, en Registrar → Entre cuentas.</p>
        </Tarjeta>
      )}

      {editando && <HojaCondiciones hoy={hoy} deuda={editando} alCerrar={() => setEditando(undefined)} alGuardar={(t) => { setEditando(undefined); alCambiar(t); }} />}
    </>
  );
}

function HojaCondiciones({ hoy, deuda, alCerrar, alGuardar }: { hoy: string; deuda: Deuda; alCerrar: () => void; alGuardar: (t: string) => void }) {
  const c = deuda.condiciones;
  const [tna, setTna] = useState(c ? pct(c.tasaNominalAnual) : '');
  const [modo, setModo] = useState<'pct' | 'fijo'>(c ? (c.pagoFijo !== null ? 'fijo' : 'pct') : deuda.subtipo === 'tarjeta' ? 'pct' : 'fijo');
  const [valor, setValor] = useState(c ? (c.pagoFijo !== null ? fmt(c.pagoFijo) : c.pagoMinimoPct !== null ? pct(c.pagoMinimoPct) : '') : '');
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);
  const aCentesimas = (t: string) => { const s = t.replace('%', '').trim().replace(',', '.'); return /^\d+(\.\d{1,2})?$/.test(s) ? Math.round(Number(s) * 100) : null; };

  async function guardar() {
    setError('');
    const tasa = aCentesimas(tna);
    if (tasa === null) { setError('Escribí la tasa nominal anual, por ejemplo 85 o 85,5'); return; }
    const v = valor.trim() === '' ? null : modo === 'fijo' ? aCentavos(valor) : aCentesimas(valor);
    if (valor.trim() !== '' && v === null) { setError(modo === 'fijo' ? 'Escribí la cuota, por ejemplo 45.000' : 'Escribí el porcentaje, por ejemplo 5'); return; }
    setGuardando(true);
    try {
      await pedir('guardarCondiciones', { cuentaId: deuda.id, desde: hoy, tasaNominalAnual: tasa, pagoMinimoPct: modo === 'pct' ? v : null, pagoFijo: modo === 'fijo' ? v : null });
      alGuardar(`Condiciones de ${deuda.nombre} guardadas`);
    } catch (e) { setError((e as Error).message); setGuardando(false); }
  }

  return (
    <Hoja titulo={`Condiciones de ${deuda.nombre}`} alCerrar={alCerrar} alEnviar={guardar}>
      <label className="mb-3 block text-sm">Tasa nominal anual (TNA), en %
        <input className={`${CAMPO} num mt-1`} inputMode="decimal" placeholder="Ej.: 85" autoFocus value={tna} onChange={(e) => setTna(e.target.value)} />
      </label>
      <div role="radiogroup" aria-label="Cómo es el pago" className="mb-3 grid grid-cols-2 gap-1 rounded-xl bg-suave p-1 text-sm">
        {([['pct', 'Mínimo en % del saldo'], ['fijo', 'Cuota fija']] as const).map(([m, t]) => (
          <button key={m} type="button" role="radio" aria-checked={modo === m} onClick={() => { setModo(m); setValor(''); }}
            className={`min-h-10 rounded-lg px-1 text-[13px] font-semibold ${modo === m ? 'bg-superficie text-tinta shadow-sm' : 'text-tenue'}`}>{t}</button>
        ))}
      </div>
      <label className="mb-3 block text-sm">{modo === 'fijo' ? 'Cuota por mes' : 'Pago mínimo, en % del saldo'} <span className="text-tenue">(opcional)</span>
        <input className={`${CAMPO} num mt-1`} inputMode="decimal" placeholder={modo === 'fijo' ? '$ 0' : 'Ej.: 5'} value={valor} onChange={(e) => setValor(e.target.value)} />
      </label>
      <p className="mb-3 text-xs text-tenue">Los datos están en el resumen de la tarjeta o en el contrato del préstamo. Si cambian, cargalos de nuevo: se guardan con la fecha de hoy y los anteriores quedan.</p>
      <MensajeError texto={error} />
      <Botones guardando={guardando} alCancelar={alCerrar} />
    </Hoja>
  );
}
