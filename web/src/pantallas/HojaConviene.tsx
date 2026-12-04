'use client';
import { useEffect, useState } from 'react';
import { pedir } from '@/lib/base';
import { aCentavos, diaMes, dinero } from '@/lib/formato';
import type { Acciones } from '@/worker/base.worker';
import { BOTON, BOTON_2, CAMPO, Hoja, MensajeError, Selector } from '@/ui/comunes';

type Simulacion = ReturnType<Acciones['simularCuotas']>;
type Item = { id: string; nombre: string; icono: string | null };
export const OPCIONES_CUOTAS = [2, 3, 6, 9, 12, 18, 24];

const pct = (centesimas: number) => (centesimas / 100).toLocaleString('es-AR', { maximumFractionDigits: 2 });
/** "2,5" → 250 (centésimas de punto). */
function aCentesimas(texto: string): number | null {
  const t = texto.replace('%', '').trim().replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  return Math.round(Number(t) * 100);
}
const textoNumero = (c: number) => new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 }).format(c / 100);

/**
 * A7 · ¿Me conviene en cuotas? Compara contado contra cuotas con la inflación que estima la persona.
 * Simula sin grabar: si se decide, vuelve al formulario de Registrar con los datos elegidos.
 */
export function HojaConviene({ hoy, tarjetas, inicial, alVolver, alUsarCuotas, alUsarContado }: {
  hoy: string; tarjetas: Item[];
  inicial: { total: number | null; cuotas: number; tarjetaId: string };
  alVolver: () => void;
  alUsarCuotas: (d: { total: number; cuotas: number; tarjetaId: string }) => void;
  alUsarContado: (contado: number) => void;
}) {
  const [contado, setContado] = useState('');
  const [cuotas, setCuotas] = useState(String(inicial.cuotas));
  const [cuota, setCuota] = useState(inicial.total && inicial.total % inicial.cuotas === 0 ? textoNumero(inicial.total / inicial.cuotas) : '');
  const [tarjetaId, setTarjetaId] = useState(inicial.tarjetaId || tarjetas[0]?.id || '');
  const [inflacion, setInflacion] = useState('');
  const [guardada, setGuardada] = useState<number | null>(null);
  const [sim, setSim] = useState<Simulacion>();
  const [error, setError] = useState('');

  useEffect(() => {
    pedir('inflacionEstimada', { hoy }).then((v) => { setGuardada(v); if (v !== null) setInflacion(pct(v)); });
  }, [hoy]);

  const n = Number(cuotas);
  const vContado = aCentavos(contado);
  const vCuota = aCentavos(cuota);
  const vInfl = inflacion.trim() === '' ? null : aCentesimas(inflacion);

  // Se recalcula solo al cambiar cualquier dato.
  useEffect(() => {
    setError('');
    if (!vContado || !vCuota || !tarjetaId || (inflacion.trim() !== '' && vInfl === null)) { setSim(undefined); return; }
    let vigente = true;
    pedir('simularCuotas', { datos: { contado: vContado, cuotas: n, importeCuota: vCuota, tarjetaId, fecha: hoy, inflacion: vInfl }, hoy })
      .then((s) => { if (vigente) setSim(s); })
      .catch((e) => { if (vigente) { setSim(undefined); setError((e as Error).message); } });
    return () => { vigente = false; };
  }, [vContado, vCuota, n, tarjetaId, vInfl, inflacion, hoy]);

  async function guardarInflacion() {
    if (vInfl === null) return;
    try { await pedir('guardarInflacion', { valor: vInfl, hoy }); setGuardada(vInfl); } catch (e) { setError((e as Error).message); }
  }

  const titulo: Record<Simulacion['resultado'], string> = {
    cuotas: 'En valor de hoy, en cuotas pagás menos',
    contado: 'En valor de hoy, de contado pagás menos',
    igual: 'En valor de hoy, da prácticamente lo mismo',
    depende: 'Depende de la inflación que esperes',
  };

  return (
    <Hoja titulo="¿Me conviene en cuotas?" alCerrar={alVolver}>
      <div className="mb-3 grid grid-cols-2 gap-3">
        <label className="block text-sm">Precio de contado
          <input className={`${CAMPO} num mt-1`} inputMode="decimal" placeholder="$ 0" autoFocus value={contado} onChange={(e) => setContado(e.target.value)} />
        </label>
        <label className="block text-sm">Cuotas
          <select className={`${CAMPO} mt-1`} value={cuotas} onChange={(e) => setCuotas(e.target.value)}>
            {OPCIONES_CUOTAS.map((c) => <option key={c} value={c}>{c} cuotas</option>)}
          </select>
        </label>
      </div>
      <div className="mb-3 grid grid-cols-2 gap-3">
        <label className="block text-sm">Valor de cada cuota
          <input className={`${CAMPO} num mt-1`} inputMode="decimal" placeholder="$ 0" value={cuota} onChange={(e) => setCuota(e.target.value)} />
        </label>
        <label className="block text-sm">Inflación mensual que esperás
          <input className={`${CAMPO} num mt-1`} inputMode="decimal" placeholder="Ej.: 2,5 %" value={inflacion} onChange={(e) => setInflacion(e.target.value)} />
        </label>
      </div>
      {tarjetas.length > 0 && <Selector etiqueta="Tarjeta" valor={tarjetaId} opciones={tarjetas} alCambiar={setTarjetaId} />}
      <p className="-mt-1 mb-3 text-xs text-tenue">
        La inflación la ponés vos: la app no la estima ni la busca en internet.
        {vInfl !== null && vInfl !== guardada && <> <button type="button" onClick={guardarInflacion} className="font-semibold text-positivo">Recordar {pct(vInfl)} %</button></>}
        {guardada !== null && vInfl === guardada && ' Es la que guardaste.'}
      </p>
      <MensajeError texto={error} />

      {sim && (
        <div className="mb-3 rounded-2xl border border-linea bg-suave p-3 text-sm">
          <p className="font-serif text-lg font-semibold text-tinta">{titulo[sim.resultado]}</p>
          <dl className="num mt-2 grid grid-cols-[1fr_auto] gap-x-3 gap-y-1">
            <dt>De contado, hoy</dt><dd className="text-right">{dinero(vContado!)}</dd>
            <dt>En {n} cuotas, en total</dt><dd className="text-right">{dinero(sim.totalCuotas)}</dd>
            <dt className="text-tenue">{sim.recargo >= 0 ? 'Recargo por cuotas' : 'Descuento por cuotas'}</dt>
            <dd className="text-right text-tenue">{sim.recargo === 0 ? 'sin interés' : `${dinero(Math.abs(sim.recargo))} (${Math.abs(sim.recargoPorcentaje).toLocaleString('es-AR')} %)`}</dd>
            {sim.valorHoyCuotas !== null && (<>
              <dt className="font-semibold">Las cuotas en valor de hoy</dt><dd className="text-right font-semibold">{dinero(sim.valorHoyCuotas)}</dd>
            </>)}
          </dl>
          <p className="mt-2 text-[13px] text-tenue">
            {sim.ahorroEnCuotas !== null && sim.resultado !== 'igual' && (sim.ahorroEnCuotas > 0
              ? `Con ${pct(sim.inflacion!)} % de inflación mensual, las cuotas valen hoy ${dinero(sim.ahorroEnCuotas)} menos que el contado. `
              : `Con ${pct(sim.inflacion!)} % de inflación mensual, las cuotas valen hoy ${dinero(-sim.ahorroEnCuotas)} más que el contado. `)}
            {sim.costoImplicitoMensual !== null
              ? `Las cuotas tienen un costo implícito de ${sim.costoImplicitoMensual.toLocaleString('es-AR')} % por mes: si esperás una inflación mensual mayor, en valor de hoy las cuotas salen menos que el contado.`
              : sim.recargo <= 0 ? 'Sin recargo, con cualquier inflación mayor a 0 las cuotas valen hoy menos que el contado.' : ''}
            {sim.resultado === 'depende' && ' Escribí la inflación que esperás para ver la comparación.'}
          </p>

          <p className="mt-3 font-semibold text-tinta">Cómo quedan tus resúmenes</p>
          <ul className="num mt-1 text-[13px]">
            {sim.plan.slice(0, 6).map((c) => (
              <li key={c.numero} className="flex justify-between gap-2 border-b border-linea py-1 last:border-0">
                <span>Vence {diaMes(c.vence)} · cuota {c.numero}</span>
                <span className="text-tenue">{dinero(c.resumenAntes)} → <b className="text-tinta">{dinero(c.resumenDespues)}</b></span>
              </li>
            ))}
            {sim.plan.length > 6 && <li className="pt-1 text-tenue">y {sim.plan.length - 6} cuotas más de {dinero(sim.plan[0].importe)}.</li>}
          </ul>

          <p className="mt-3 font-semibold text-tinta">Tu saldo en los próximos {Math.round(sim.proyeccion.dias / 30)} meses</p>
          {(['contado', 'cuotas'] as const).map((k) => {
            const b = sim.proyeccion[k].primerDiaBajo;
            return (
              <p key={k} className={`text-[13px] ${b ? 'text-alerta' : 'text-tenue'}`}>
                {k === 'contado' ? 'De contado (sale hoy de tus cuentas)' : 'En cuotas'}: {b
                  ? `el ${diaMes(b.fecha)} bajarías a ${dinero(b.saldo)}${sim.proyeccion.umbral > 0 ? `, menos de tu mínimo de ${dinero(sim.proyeccion.umbral)}` : ''}.`
                  : `no bajás de ${sim.proyeccion.umbral > 0 ? `tu mínimo de ${dinero(sim.proyeccion.umbral)}` : dinero(0)} (lo más bajo: ${dinero(sim.proyeccion[k].minimo)}).`}
              </p>
            );
          })}
          <p className="mt-3 text-xs text-tenue">Es una cuenta con tus números y tu estimación de inflación, no un consejo financiero. El contado se compara pagando hoy con tus cuentas.</p>
        </div>
      )}

      <div className="grid grid-cols-2 gap-2">
        <button type="button" disabled={!sim} className={`${BOTON_2} text-sm`} onClick={() => vContado && alUsarContado(vContado)}>Cargar de contado</button>
        <button type="button" disabled={!sim} className={`${BOTON} text-sm`} onClick={() => sim && alUsarCuotas({ total: sim.totalCuotas, cuotas: n, tarjetaId })}>Cargar en cuotas</button>
      </div>
      <button type="button" onClick={alVolver} className="mt-2 min-h-11 w-full text-sm font-semibold text-tenue">Volver sin cargar</button>
    </Hoja>
  );
}
