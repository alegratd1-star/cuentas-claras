'use client';
import { useEffect, useState } from 'react';
import { pedir } from '@/lib/base';
import { diaMes, dinero, diasHasta } from '@/lib/formato';
import type { Acciones } from '@/worker/base.worker';
import { Cargando, Fila, Icono, Tarjeta, textoVence, tonoVence } from '@/ui/comunes';
import { COLOR_SEMAFORO } from './Monotributo';
import { colorUso } from './Presupuesto';
import { HojaInstalar } from './HojaInstalar';
import { alCambiarInstalable, descargarCopia, invitarAInstalar, plataforma, posponerInvitacionInstalar, puedeInstalarConBoton } from '@/lib/cuidado';

type Panel = ReturnType<Acciones['panel']>;
export const DIAS_HORIZONTE = 14;

type Aviso = Panel['avisos'][number];

/**
 * Etapa 2 del lanzamiento: recordar la copia de seguridad y, si no hay nada que recordar, invitar a instalar la app.
 * Se muestra una sola tarjeta por vez para no llenar Inicio de carteles.
 */
function CuidarDatos({ hoy, copia, alCambiar }: { hoy: string; copia: Panel['copia']; alCambiar: (texto: string) => void }) {
  const [invitar, setInvitar] = useState(false);
  const [verInstalar, setVerInstalar] = useState(false);
  useEffect(() => {
    const revisar = () => setInvitar(invitarAInstalar() && (plataforma() !== 'otro' || puedeInstalarConBoton()));
    revisar();
    return alCambiarInstalable(revisar);
  }, []);

  if (copia) {
    const cuando = copia.ultima ? `La última es del ${diaMes(copia.ultima)}` : 'Todavía no descargaste ninguna';
    return (
      <section className="my-3 rounded-[18px] border border-linea bg-superficie p-4">
        <p className="text-sm font-semibold text-tinta">💾 Guardá una copia de tus datos</p>
        <p className="mt-1 text-sm text-tenue">
          {cuando}, y cargaste {copia.movimientos} {copia.movimientos === 1 ? 'movimiento' : 'movimientos'} desde entonces.
          Tus datos están solo en este teléfono: si se borran o lo cambiás, la copia es lo único que los recupera. Guardala en un lugar privado.
        </p>
        <div className="mt-3 flex gap-2">
          <button type="button" className="min-h-11 flex-1 rounded-xl bg-tinta px-4 text-sm font-semibold text-papel"
            onClick={async () => { await descargarCopia(hoy); alCambiar('Copia de seguridad descargada'); }}>Descargar copia</button>
          <button type="button" className="min-h-11 rounded-xl border border-linea bg-superficie px-4 text-sm font-semibold"
            onClick={async () => { await pedir('posponerCopia', { hoy }); alCambiar('Te lo recordamos en una semana'); }}>Más tarde</button>
        </div>
      </section>
    );
  }

  if (!invitar) return null;
  return (
    <>
      <section className="my-3 flex items-center gap-3 rounded-[18px] border border-linea bg-superficie px-4 py-3">
        <span className="text-lg" aria-hidden>📲</span>
        <button type="button" onClick={() => setVerInstalar(true)} className="flex-1 text-left text-sm">
          <span className="font-semibold text-tinta">Instalala en tu teléfono</span>
          <span className="block text-tenue">Se abre desde su ícono y cuida mejor tus datos.</span>
        </button>
        <button type="button" aria-label="Ocultar por ahora" className="grid size-11 place-items-center text-tenue"
          onClick={() => { posponerInvitacionInstalar(); setInvitar(false); }}>✕</button>
      </section>
      {verInstalar && <HojaInstalar alCerrar={() => setVerInstalar(false)} />}
    </>
  );
}


/** Tarjeta de avisos (A3): solo informa. Un duplicado se resuelve anulando uno (va a la papelera) o descartando el aviso. */
function Avisos({ avisos, alCambiar }: { avisos: Aviso[]; alCambiar: (texto: string) => void }) {
  const [abiertos, setAbiertos] = useState(false);
  const [ocupado, setOcupado] = useState('');
  const [error, setError] = useState('');
  if (avisos.length === 0) return null;
  const visibles = abiertos ? avisos : avisos.slice(0, 3);

  async function hacer(clave: string, accion: () => Promise<unknown>, texto: string) {
    setOcupado(clave); setError('');
    try { await accion(); alCambiar(texto); } catch (e) { setError((e as Error).message); } finally { setOcupado(''); }
  }
  const descartar = (a: Aviso, texto: string) => hacer(a.clave, () => pedir('descartarAviso', { clave: a.clave }), texto);
  const det = (d: string) => (d ? `“${d}”` : 'sin detalle');
  const chico = 'min-h-9 rounded-lg px-3 text-[13px] font-semibold disabled:opacity-60';

  return (
    <Tarjeta titulo={`Avisos (${avisos.length})`}>
      {visibles.map((a) => (
        <div key={a.clave} className="border-b border-linea py-3 first:pt-0 last:border-0 last:pb-0">
          {a.tipo === 'duplicado' && (
            <>
              <p className="text-sm"><b>🔁 ¿Cargado dos veces?</b> {dinero(a.importe, false, a.moneda)} en {a.cuenta}: el {diaMes(a.primero.fecha)} ({det(a.primero.descripcion)}) y el {diaMes(a.segundo.fecha)} ({det(a.segundo.descripcion)}).</p>
              <p className="mt-0.5 text-[12.5px] text-tenue">Si es el mismo gasto, anulá el segundo: va a la papelera de Movimientos y lo podés restaurar.</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button type="button" disabled={!!ocupado} className={`${chico} bg-tinta text-papel`}
                  onClick={() => hacer(a.clave, () => pedir('anularOperacion', { id: a.segundo.id, motivo: 'Duplicado (aviso)' }), 'Anulado: quedó en la papelera de Movimientos')}>Anular el del {diaMes(a.segundo.fecha)}</button>
                <button type="button" disabled={!!ocupado} className={`${chico} border border-linea`} onClick={() => descartar(a, 'Listo, no vuelvo a avisar de esos dos')}>Son dos gastos distintos</button>
              </div>
            </>
          )}
          {a.tipo === 'transferencia' && (
            <>
              <p className="text-sm"><b>🔄 ¿Es una transferencia entre tus cuentas?</b> Salieron {dinero(a.importe, false, a.moneda)} de {a.salida.cuenta} el {diaMes(a.salida.fecha)} (gasto en {a.salida.categoria}) y entraron en {a.entrada.cuenta} el {diaMes(a.entrada.fecha)} (ingreso en {a.entrada.categoria}).</p>
              <p className="mt-0.5 text-[12.5px] text-tenue">Si pasaste plata de una cuenta a otra, no es gasto ni ingreso. Al unirlos, los saldos quedan iguales y los dos movimientos van a la papelera (se pueden restaurar).</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button type="button" disabled={!!ocupado} className={`${chico} bg-tinta text-papel`}
                  onClick={() => hacer(a.clave, () => pedir('unirTransferencia', { gastoId: a.salida.id, ingresoId: a.entrada.id }), 'Unidos en una transferencia entre cuentas')}>Unir como transferencia</button>
                <button type="button" disabled={!!ocupado} className={`${chico} border border-linea`} onClick={() => descartar(a, 'Listo, quedan como gasto e ingreso')}>Son movimientos distintos</button>
              </div>
            </>
          )}
          {a.tipo === 'aumento' && (
            <>
              <p className="text-sm"><b>📈 {a.nombre} subió {a.porcentaje} %</b>: pagaste {dinero(a.ahora, false, a.moneda)} el {diaMes(a.movimiento.fecha)}; antes solía ser {dinero(a.antes, false, a.moneda)}.</p>
              <p className="mt-0.5 text-[12.5px] text-tenue">Comparado con tus {a.pagosAnteriores} pagos anteriores desde {a.cuenta}. Si tenés un vencimiento o presupuesto para esto, quizás quieras actualizarlo.</p>
              <div className="mt-2"><button type="button" disabled={!!ocupado} className={`${chico} border border-linea`} onClick={() => descartar(a, 'Entendido')}>Entendido</button></div>
            </>
          )}
          {a.tipo === 'inusual' && (
            <>
              <p className="text-sm"><b>{a.icono ?? '⚠️'} Gasto alto en {a.categoria}</b>: {dinero(a.importe, false, a.moneda)} el {diaMes(a.movimiento.fecha)} ({det(a.movimiento.descripcion)}), {a.veces.toLocaleString('es-AR')} veces lo que gastás en promedio por vez ({dinero(a.promedio, false, a.moneda)}).</p>
              <p className="mt-0.5 text-[12.5px] text-tenue">Promedio de los 3 meses anteriores. Si lo reconocés, está todo bien.</p>
              <div className="mt-2"><button type="button" disabled={!!ocupado} className={`${chico} border border-linea`} onClick={() => descartar(a, 'Entendido')}>Lo reconozco</button></div>
            </>
          )}
        </div>
      ))}
      {avisos.length > 3 && (
        <button type="button" onClick={() => setAbiertos(!abiertos)} className="mt-2 text-sm font-semibold text-positivo">{abiertos ? 'Ver menos' : `Ver los ${avisos.length}`}</button>
      )}
      {error && <p className="mt-2 text-sm text-alerta">{error}</p>}
    </Tarjeta>
  );
}

export function Inicio({ hoy, version, irA, alCambiar }: { hoy: string; version: number; alCambiar: (texto: string) => void; irA: (p: 'vencimientos' | 'monotributo' | 'asistente' | 'movimientos' | 'presupuesto' | 'metas' | 'calendario' | 'proyeccion' | 'deudas' | 'patrimonio') => void }) {
  const [panel, setPanel] = useState<Panel>();
  useEffect(() => { pedir('panel', { hoy, dias: DIAS_HORIZONTE }).then(setPanel); }, [hoy, version]);
  if (!panel) return <Cargando texto="Abriendo tus datos…" />;

  const d = panel.disponible;
  const maxCat = Math.max(1, ...panel.gastosMes.map((c) => c.total));
  const aItem = (c: Panel['proximos'][number]) => ({ clave: c.id, icono: c.icono ?? '📅', nombre: c.nombre, detalle: c.recurrencia ? 'Todos los meses' : 'Única vez', vence: c.vence, importe: c.importe, moneda: c.moneda });
  const vencimientos = [
    ...d.compromisos.map(aItem),
    ...panel.proximos.filter((c) => !d.compromisos.some((x) => x.id === c.id)).map(aItem),
    ...d.tarjetas.map((t) => ({ clave: t.tarjetaId, icono: '💳', nombre: `Resumen ${t.nombre}`, detalle: `Cerró el ${diaMes(t.cierre)}`, vence: t.vence, importe: t.importe, moneda: 'ARS' as const })),
  ].sort((a, b) => a.vence.localeCompare(b.vence)).slice(0, 5);
  // Corte del disponible: lo que vence hasta el horizonte ya está descontado; lo de después, todavía no.
  const despues = vencimientos.filter((v) => v.vence > d.horizonte);
  const despuesPesos = despues.filter((v) => v.moneda === 'ARS').reduce((s, v) => s + v.importe, 0);

  return (
    <>
      <Tarjeta>
        <p className="text-sm text-tenue">Disponible real</p>
        <p className={`num my-1 font-serif text-[40px] font-semibold leading-tight ${d.disponible < 0 ? 'text-alerta' : 'text-tinta'}`}>{dinero(d.disponible)}</p>
        <p className="text-[13px] text-tenue">después de pagar lo que vence hasta el {diaMes(d.horizonte)}</p>
        <dl className="num mt-3 grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 border-t border-dashed border-linea pt-3 text-sm">
          <dt>Saldos en tus cuentas</dt><dd className="text-right">{dinero(d.totalSaldos)}</dd>
          {d.compromisos.map((c) => (<Fila key={c.id} izq={`− ${c.nombre} (${diaMes(c.vence)})`} der={dinero(-c.importe)} />))}
          {d.tarjetas.map((t) => (<Fila key={t.tarjetaId} izq={`− Resumen ${t.nombre} (${diaMes(t.vence)})`} der={dinero(-t.importe)} />))}
          {d.apartadoMetas > 0 && <Fila izq="− Apartado para metas" der={dinero(-d.apartadoMetas)} />}
          <dt className="font-bold text-tinta">Disponible real</dt><dd className="text-right font-bold text-tinta">{dinero(d.disponible)}</dd>
        </dl>
        {despuesPesos > 0 && (
          <p className="mt-2 text-[12.5px] text-tenue">
            {despues.length === 1 ? `${despues[0].nombre} (${diaMes(despues[0].vence)})` : `${despues.length} vencimientos de la lista de abajo`} cae{despues.length === 1 ? '' : 'n'} después del {diaMes(d.horizonte)}: {dinero(despuesPesos)} que todavía no se descuenta{despues.length === 1 ? '' : 'n'}.
          </p>
        )}
        {panel.proyeccion.diasRestantes > 0 && (
          <button type="button" onClick={() => irA('proyeccion')} className="mt-3 block w-full rounded-xl bg-suave px-3 py-2 text-left text-[13px] text-tenue">
            📈 Si seguís gastando como hasta ahora (unos {dinero(panel.proyeccion.gastoDiario)} por día de tus cuentas), llegarías a fin de mes con
            {' '}<b className={`num ${panel.proyeccion.estimado < 0 ? 'text-alerta' : 'text-tinta'}`}>{dinero(panel.proyeccion.estimado)}</b>
            {panel.proyeccion.cobros > 0 ? `, contando ${dinero(panel.proyeccion.cobros)} que esperás cobrar` : ''}. Es una estimación.
            {' '}<span className="font-semibold text-positivo">Ver día por día ›</span>
          </button>
        )}
      </Tarjeta>

      {panel.saldoBajo?.primerDiaBajo && (
        <button type="button" onClick={() => irA('proyeccion')}
          className="my-3 flex w-full items-center gap-3 rounded-[18px] border border-alerta bg-superficie px-4 py-3 text-left text-alerta">
          <span className="text-lg">⚠️</span>
          <span className="flex-1 text-sm">
            <b>El {diaMes(panel.saldoBajo.primerDiaBajo.fecha)} te quedarías con {dinero(panel.saldoBajo.primerDiaBajo.saldo)}</b>
            {panel.saldoBajo.umbral > 0 ? `, menos de tu mínimo de ${dinero(panel.saldoBajo.umbral)}` : ''}, con lo agendado y tu gasto de cada día.
          </span>
          <span aria-hidden>›</span>
        </button>
      )}

      {panel.disponible.dolares.saldos.length > 0 && (
        <Tarjeta titulo="Tus dólares">
          <div className="flex items-baseline justify-between">
            <p className="num font-serif text-[28px] font-semibold text-tinta">{dinero(panel.disponible.dolares.totalSaldos, false, 'USD')}</p>
            {panel.dolar.equivalente !== null && <p className="num text-sm text-tenue">≈ {dinero(panel.dolar.equivalente)}</p>}
          </div>
          <p className="text-[12.5px] text-tenue">
            {panel.dolar.cotizacion ? `Equivalente informativo con el dólar ${panel.dolar.nombre} del ${diaMes(panel.dolar.cotizacion.fecha)}: no se suma a tu disponible en pesos.` : 'Cargá una cotización en Cuentas → Dólar y cotizaciones para ver el equivalente en pesos.'}
          </p>
          {panel.disponible.dolares.compromisos.length > 0 && (
            <p className="mt-1 text-[12.5px] text-tenue">Vencen en dólares {dinero(panel.disponible.dolares.totalSaldos - panel.disponible.dolares.disponible, false, 'USD')}; te quedan {dinero(panel.disponible.dolares.disponible, false, 'USD')}.</p>
          )}
        </Tarjeta>
      )}

      {panel.porRevisar > 0 && (
        <button type="button" onClick={() => irA('movimientos')}
          className="my-3 flex w-full items-center gap-3 rounded-[18px] border border-atencion bg-atencion-suave px-4 py-3 text-left text-atencion">
          <span className="text-lg">📝</span>
          <span className="flex-1 text-sm font-semibold">Tenés {panel.porRevisar} {panel.porRevisar === 1 ? 'movimiento' : 'movimientos'} para revisar</span>
          <span aria-hidden>›</span>
        </button>
      )}

      <Avisos avisos={panel.avisos} alCambiar={alCambiar} />

      <CuidarDatos hoy={hoy} copia={panel.copia} alCambiar={alCambiar} />

      <button type="button" onClick={() => irA('asistente')}
        className="my-3 flex w-full items-center gap-3 rounded-[18px] border border-linea bg-superficie px-4 py-3 text-left text-tenue">
        <span className="text-lg">💬</span><span className="flex-1">Preguntale a tus números…</span><span aria-hidden>›</span>
      </button>

      <nav aria-label="Atajos" className="mb-3 grid grid-cols-3 gap-2">
        {([['calendario', '🗓️', 'Calendario'], ['patrimonio', '🏠', 'Patrimonio'], ['deudas', '📉', 'Deudas']] as const).map(([p, i, t]) => (
          <button key={p} type="button" onClick={() => irA(p)} className="flex min-h-14 flex-col items-center justify-center rounded-[18px] border border-linea bg-superficie text-[13px] font-semibold">
            <span className="text-lg" aria-hidden>{i}</span>{t}
          </button>
        ))}
      </nav>

      {/* El acceso al calendario está en los atajos de arriba: el encabezado queda en un renglón. */}
      <Tarjeta titulo="Próximos vencimientos" accion={<button type="button" onClick={() => irA('vencimientos')} className="text-sm font-semibold text-positivo">Ver todos</button>}>
        {vencimientos.length === 0 && <p className="text-sm text-tenue">No tenés vencimientos cargados.</p>}
        {vencimientos.map((v, n) => {
          const dias = diasHasta(hoy, v.vence);
          const fuera = v.vence > d.horizonte;
          const corte = fuera && (n === 0 || vencimientos[n - 1].vence <= d.horizonte);
          return (
            <div key={v.clave + v.vence}>
              {corte && (
                <p className="flex items-center gap-2 pb-1 pt-3 text-[12px] font-semibold text-tenue">
                  <span className="h-px flex-1 border-t border-dashed border-linea" aria-hidden />
                  Después del {diaMes(d.horizonte)} · todavía no se descuenta
                  <span className="h-px flex-1 border-t border-dashed border-linea" aria-hidden />
                </p>
              )}
              <div className={`flex items-center gap-3 border-b border-linea py-2.5 ${n === vencimientos.length - 1 ? 'border-b-0' : ''}`}>
                <Icono>{v.icono}</Icono>
                <div className="min-w-0 flex-1"><p className="truncate font-semibold">{v.nombre}</p><p className="text-[12.5px] text-tenue">{v.detalle}</p></div>
                <div className="text-right">
                  <p className={`num font-semibold ${fuera ? 'text-tenue' : ''}`}>{dinero(v.importe, false, v.moneda)}</p>
                  <span className={`inline-block rounded-full px-2 py-0.5 text-[11.5px] font-semibold ${tonoVence(dias)}`}>{textoVence(dias)}</span>
                </div>
              </div>
            </div>
          );
        })}
      </Tarjeta>

      {panel.tarjetas.deuda > 0 && (
        <Tarjeta titulo="Tarjetas" accion={<button type="button" onClick={() => irA('deudas')} className="text-sm font-semibold text-positivo">Plan para salir</button>}>
          <div className="flex items-center gap-3">
            <Icono>💳</Icono>
            <div className="flex-1"><p className="font-semibold">Deuda total en tarjetas</p><p className="text-[12.5px] text-tenue">incluye {panel.tarjetas.cuotasFuturas.length} {panel.tarjetas.cuotasFuturas.length === 1 ? 'cuota que todavía no entró' : 'cuotas que todavía no entraron'} en un resumen</p></div>
            <p className="num font-semibold">{dinero(panel.tarjetas.deuda)}</p>
          </div>
        </Tarjeta>
      )}

      <Tarjeta titulo="Presupuesto del mes" accion={<button type="button" onClick={() => irA('presupuesto')} className="text-sm font-semibold text-positivo">{panel.presupuesto.lineas.length ? 'Ver detalle' : 'Crear'}</button>}>
        {panel.presupuesto.lineas.length === 0 ? (
          <p className="text-sm text-tenue">Poné un tope a las categorías que querés cuidar y mirá cuánto te queda en cada una.</p>
        ) : (
          <>
            <div className="flex items-baseline justify-between text-sm">
              <span className={`font-semibold ${panel.presupuesto.totales.disponible < 0 ? 'text-alerta' : 'text-tinta'}`}>{panel.presupuesto.totales.disponible < 0 ? `Te pasaste ${dinero(-panel.presupuesto.totales.disponible)}` : `Te quedan ${dinero(panel.presupuesto.totales.disponible)}`}</span>
              <span className="num text-tenue">de {dinero(panel.presupuesto.totales.asignado + Math.max(0, panel.presupuesto.totales.arrastre))}</span>
            </div>
            {panel.presupuesto.lineas.slice(0, 3).map((l) => (
              <div key={l.categoriaId} className="mt-2 grid grid-cols-[110px_1fr_auto] items-center gap-2 text-[13px]">
                <span className="truncate">{l.icono} {l.nombre}</span>
                <div className="h-2 overflow-hidden rounded-full bg-linea"><i className={`block h-full rounded-full ${colorUso(l.porcentaje, l.disponible).barra}`} style={{ width: `${Math.min(100, l.porcentaje)}%` }} /></div>
                <span className={`num ${l.disponible < 0 ? 'text-alerta' : 'text-tenue'}`}>{l.porcentaje} %</span>
              </div>
            ))}
          </>
        )}
      </Tarjeta>

      <Tarjeta titulo="Metas" accion={<button type="button" onClick={() => irA('metas')} className="text-sm font-semibold text-positivo">{panel.metas.length ? 'Ver todas' : 'Crear'}</button>}>
        {panel.metas.length === 0 ? (
          <p className="text-sm text-tenue">Ponete un objetivo (vacaciones, un fondo de emergencia, algo en dólares) y seguí cuánto te falta.</p>
        ) : panel.metas.slice(0, 3).map((m) => (
          <div key={m.id} className="mt-1.5 first:mt-0">
            <div className="flex items-baseline justify-between text-[13px]">
              <span className="truncate font-semibold">{m.icono ?? '🎯'} {m.nombre}</span>
              <span className="num text-tenue">{dinero(m.acumulado, false, m.moneda)} de {dinero(m.objetivo, false, m.moneda)}</span>
            </div>
            <div className="mt-1 h-2 overflow-hidden rounded-full bg-linea"><i className={`block h-full rounded-full ${m.completada ? 'bg-positivo' : 'bg-tinta'}`} style={{ width: `${m.porcentaje}%` }} /></div>
          </div>
        ))}
      </Tarjeta>

      <Tarjeta titulo="Monotributo" accion={<button type="button" onClick={() => irA('monotributo')} className="text-sm font-semibold text-positivo">Ver detalle</button>}>
        {panel.monotributo.porcentaje !== null && panel.monotributo.color ? (
          <>
            <div className="flex items-baseline justify-between text-sm">
              <span className={`font-semibold ${COLOR_SEMAFORO[panel.monotributo.color].texto}`}>{COLOR_SEMAFORO[panel.monotributo.color].etiqueta}</span>
              <span className="num text-tenue">{panel.monotributo.porcentaje.toLocaleString('es-AR')} % del tope {panel.monotributo.categoria}</span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-linea"><i className={`block h-full rounded-full ${COLOR_SEMAFORO[panel.monotributo.color].barra}`} style={{ width: `${Math.min(100, panel.monotributo.porcentaje)}%` }} /></div>
          </>
        ) : (
          <p className="text-sm text-tenue">Elegí tu categoría para ver si te acercás al tope.</p>
        )}
      </Tarjeta>

      <Tarjeta titulo={`Gastos de ${new Intl.DateTimeFormat('es-AR', { month: 'long', timeZone: 'UTC' }).format(new Date(hoy + 'T00:00:00Z'))}`}>
        {panel.gastosMes.length === 0 && <p className="text-sm text-tenue">Todavía no registraste gastos este mes.</p>}
        {panel.gastosMes.map((c) => (
          <div key={c.id} className="grid grid-cols-[130px_1fr_auto] items-center gap-2.5 py-1.5 text-sm">
            <span className="truncate">{c.icono} {c.nombre}</span>
            <div className="h-2 overflow-hidden rounded-full bg-linea"><i className="block h-full rounded-full bg-tinta" style={{ width: `${(c.total / maxCat) * 100}%` }} /></div>
            <span className="num">{dinero(c.total)}</span>
          </div>
        ))}
      </Tarjeta>
    </>
  );
}
