import type { BaseDatos } from './db';
import { armar, diasDelMes, sumarMeses, type FechaISO } from './fechas';
import type { Moneda } from './libro';
import { estadoMetas } from './metas';
import { calendarioTarjeta, planes, resumen } from './tarjetas';

/*
 * A2 · Calendario financiero. Solo lee: junta en cada día lo que ya existe en la app.
 * - Vencimientos y cobros esperados (compromisos): pendientes o ya resueltos.
 * - Tarjetas: el día de cierre (informativo) y el día en que vence cada resumen (lo que hay que pagar),
 *   con las cuotas que entran en ese resumen como detalle. Las cuotas NO son eventos aparte: ya están
 *   dentro del resumen, y mostrarlas sueltas las contaría dos veces.
 * - Metas: la fecha objetivo, si todavía falta plata.
 * Cada evento aparece una sola vez, en su día. Los totales del mes suman solo lo pendiente.
 */

export type TipoEvento = 'pago' | 'cobro' | 'resumen' | 'cierre' | 'meta';
export type EstadoEvento = 'pendiente' | 'hecho' | 'informativo';

export interface Evento {
  /** Identificador estable (sirve como clave en pantalla). */
  clave: string;
  fecha: FechaISO;
  tipo: TipoEvento;
  titulo: string;
  detalle: string;
  importe: number;
  moneda: Moneda;
  estado: EstadoEvento;
  icono: string | null;
  /** Compromiso (pago o cobro) o tarjeta, según el tipo. */
  refId: string;
  /** Solo en resúmenes: las cuotas que entran en ese resumen. */
  cuotas?: { descripcion: string; numero: number; de: number; importe: number }[];
}

export interface MesCalendario {
  anio: number;
  mes: number;
  desde: FechaISO;
  hasta: FechaISO;
  eventos: Evento[];
  /** Lo pendiente del mes, por moneda: lo que falta pagar y lo que falta cobrar. */
  totales: Record<Moneda, { pagar: number; cobrar: number }>;
}

const dm = (f: FechaISO) => `${Number(f.slice(8))}/${Number(f.slice(5, 7))}`;
const ORDEN: Record<TipoEvento, number> = { cobro: 0, pago: 1, resumen: 2, cierre: 3, meta: 4 };

export function calendarioDelMes(db: BaseDatos, anio: number, mes: number, hoy: FechaISO): MesCalendario {
  const desde = armar(anio, mes, 1);
  const hasta = armar(anio, mes, diasDelMes(anio, mes));
  const eventos: Evento[] = [];

  // Vencimientos y cobros esperados. Si ya se resolvieron, se muestra lo que realmente se pagó o cobró.
  const compromisos = db.todas<{ id: string; nombre: string; importe: number; vence: string; icono: string | null; recurrencia: string | null; moneda: Moneda; tipo: 'pago' | 'cobro'; estado: string; real: number | null; fechaReal: string | null }>(
    `SELECT c.id, c.nombre, c.importe, c.vence, c.icono, c.recurrencia, c.moneda, c.tipo, c.estado,
            (SELECT MAX(ABS(a.importe)) FROM asientos a WHERE a.operacion_id = c.operacion_id AND a.moneda = c.moneda) AS real,
            (SELECT o.fecha FROM operaciones o WHERE o.id = c.operacion_id) AS fechaReal
       FROM compromisos c WHERE c.vence BETWEEN ? AND ? ORDER BY c.vence`, [desde, hasta]);
  for (const c of compromisos) {
    const hecho = c.estado === 'pagado';
    const cobro = c.tipo === 'cobro';
    eventos.push({
      clave: `${c.tipo}|${c.id}`, fecha: c.vence, tipo: c.tipo, titulo: c.nombre, moneda: c.moneda, icono: c.icono ?? (cobro ? '💰' : '📅'), refId: c.id,
      importe: hecho ? (c.real ?? c.importe) : c.importe, estado: hecho ? 'hecho' : 'pendiente',
      detalle: hecho
        ? `${cobro ? 'Cobrado' : 'Pagado'}${c.fechaReal ? ` el ${dm(c.fechaReal)}` : ''}`
        : `${cobro ? 'Cobro esperado' : 'Vencimiento'}${c.recurrencia ? ' · todos los meses' : ''}${c.vence < hoy ? (cobro ? ' · todavía no lo registraste' : ' · vencido') : ''}`,
    });
  }

  // Tarjetas: cierres del mes y resúmenes que vencen en el mes (su cierre puede ser del mes anterior).
  const tarjetas = db.todas<{ id: string; nombre: string; moneda: Moneda }>("SELECT id, nombre, moneda FROM cuentas WHERE subtipo = 'tarjeta' AND archivada = 0 ORDER BY nombre");
  for (const t of tarjetas) {
    const cal = calendarioTarjeta(db, t.id);
    const ps = planes(db, t.id);
    const cierreDelMes = cal.cierreDelMes(anio, mes);
    for (let k = -2; k <= 1; k++) {
      const m = sumarMeses(anio, mes, k);
      const cierre = cal.cierreDelMes(m.anio, m.mes);
      const vence = cal.vencimiento(cierre);
      if (vence < desde || vence > hasta) continue;
      const r = resumen(db, t.id, cierre, hoy);
      const cuotas: NonNullable<Evento['cuotas']> = [];
      for (const p of ps) {
        for (let n = 0; n < p.cuotas; n++) {
          if (cal.cierreN(p.primer_cierre, n) === cierre) cuotas.push({ descripcion: p.descripcion, numero: n + 1, de: p.cuotas, importe: p.importe_cuota });
        }
      }
      const pagado = r.importe === 0 && r.cerrado;
      eventos.push({
        clave: `resumen|${t.id}|${cierre}`, fecha: vence, tipo: 'resumen', titulo: `Resumen ${t.nombre}`, moneda: t.moneda, icono: '💳', refId: t.id,
        importe: r.importe, estado: pagado ? 'hecho' : 'pendiente', cuotas,
        detalle: pagado ? `Cerró el ${dm(cierre)} · pagado o sin saldo` : `Cierra el ${dm(cierre)}${r.cerrado ? '' : ' · puede sumar más compras hasta el cierre'}`,
      });
    }
    // El día de cierre es informativo: lo que se paga es el resumen, el día que vence.
    const r = resumen(db, t.id, cierreDelMes, hoy);
    eventos.push({
      clave: `cierre|${t.id}|${cierreDelMes}`, fecha: cierreDelMes, tipo: 'cierre', titulo: `Cierra ${t.nombre}`, moneda: t.moneda, icono: '✂️', refId: t.id,
      importe: r.importe, estado: 'informativo',
      detalle: `Las compras desde el día siguiente van al próximo resumen · este vence el ${dm(r.vence)}`,
    });
  }

  // Metas con fecha objetivo en el mes, si todavía falta.
  for (const m of estadoMetas(db, hoy)) {
    if (!m.fechaObjetivo || m.fechaObjetivo < desde || m.fechaObjetivo > hasta || m.completada) continue;
    eventos.push({
      clave: `meta|${m.id}`, fecha: m.fechaObjetivo, tipo: 'meta', titulo: `Meta: ${m.nombre}`, moneda: m.moneda, icono: m.icono ?? '🎯', refId: m.id,
      importe: m.falta, estado: 'informativo', detalle: 'Fecha objetivo · lo que falta juntar',
    });
  }

  eventos.sort((a, b) => a.fecha.localeCompare(b.fecha) || ORDEN[a.tipo] - ORDEN[b.tipo] || a.titulo.localeCompare(b.titulo));
  const totales: MesCalendario['totales'] = { ARS: { pagar: 0, cobrar: 0 }, USD: { pagar: 0, cobrar: 0 } };
  for (const e of eventos) {
    if (e.estado !== 'pendiente') continue;
    if (e.tipo === 'cobro') totales[e.moneda].cobrar += e.importe;
    else totales[e.moneda].pagar += e.importe;
  }
  return { anio, mes, desde, hasta, eventos, totales };
}
