import type { BaseDatos } from './db';
import { armar, partes, sumarMeses, type FechaISO } from './fechas';

/*
 * Reglas de tarjeta de crédito argentina:
 * - Una compra entra en el resumen que cierra el próximo día de cierre (incluido).
 * - El resumen vence el día de vencimiento siguiente al cierre
 *   (mismo mes si el día de vencimiento es mayor que el de cierre; si no, el mes siguiente).
 * - Una compra en N cuotas: la cuota 1 entra en el primer cierre y cada cuota siguiente un mes después.
 */

export function cierreDelMes(anio: number, mes: number, cierreDia: number): FechaISO {
  return armar(anio, mes, cierreDia);
}

export function cierreParaFecha(fecha: FechaISO, cierreDia: number): FechaISO {
  const { anio, mes } = partes(fecha);
  const esteMes = cierreDelMes(anio, mes, cierreDia);
  if (fecha <= esteMes) return esteMes;
  const s = sumarMeses(anio, mes, 1);
  return cierreDelMes(s.anio, s.mes, cierreDia);
}

export function vencimientoDeCierre(cierre: FechaISO, cierreDia: number, vencimientoDia: number): FechaISO {
  const { anio, mes } = partes(cierre);
  const m = vencimientoDia > cierreDia ? { anio, mes } : sumarMeses(anio, mes, 1);
  return armar(m.anio, m.mes, vencimientoDia);
}

/** Cierre número k (0 = el primero) a partir de un primer cierre. */
export function cierreN(primerCierre: FechaISO, cierreDia: number, k: number): FechaISO {
  const { anio, mes } = partes(primerCierre);
  const m = sumarMeses(anio, mes, k);
  return cierreDelMes(m.anio, m.mes, cierreDia);
}

interface TarjetaRow { id: string; nombre: string; cierre_dia: number; vencimiento_dia: number }
interface PlanRow { operacion_id: string; cuotas: number; importe_cuota: number; primer_cierre: string; descripcion: string; fecha: string }

function tarjeta(db: BaseDatos, tarjetaId: string): TarjetaRow {
  const t = db.una<TarjetaRow>("SELECT id, nombre, cierre_dia, vencimiento_dia FROM cuentas WHERE id = ? AND subtipo = 'tarjeta'", [tarjetaId]);
  if (!t) throw new Error(`La tarjeta "${tarjetaId}" no existe`);
  return t;
}

export function planes(db: BaseDatos, tarjetaId: string): PlanRow[] {
  return db.todas<PlanRow>(
    `SELECT p.operacion_id, p.cuotas, p.importe_cuota, p.primer_cierre, o.descripcion, o.fecha
       FROM planes_cuotas p JOIN operaciones o ON o.id = p.operacion_id
      WHERE p.tarjeta_id = ? ORDER BY o.fecha`, [tarjetaId]);
}

/** Cuántas cuotas de un plan ya entraron en resúmenes cerrados hasta la fecha X (inclusive). */
export function cuotasCerradasHasta(plan: Pick<PlanRow, 'cuotas' | 'primer_cierre'>, cierreDia: number, x: FechaISO): number {
  let k = 0;
  while (k < plan.cuotas && cierreN(plan.primer_cierre, cierreDia, k) <= x) k++;
  return k;
}

/**
 * Lo que la tarjeta "exige" hasta el cierre X, con el signo del libro (negativo = deuda):
 * movimientos comunes con fecha ≤ X más las cuotas ya cerradas de cada plan.
 */
function exigibleHasta(db: BaseDatos, t: TarjetaRow, x: FechaISO): number {
  const comunes = db.una<{ s: number | null }>(
    `SELECT SUM(a.importe) AS s FROM asientos a JOIN operaciones o ON o.id = a.operacion_id
      WHERE a.cuenta_id = ? AND o.fecha <= ?
        AND a.operacion_id NOT IN (SELECT operacion_id FROM planes_cuotas)`, [t.id, x])?.s ?? 0;
  let cuotas = 0;
  for (const p of planes(db, t.id)) cuotas += cuotasCerradasHasta(p, t.cierre_dia, x) * p.importe_cuota;
  return comunes - cuotas;
}

function pagosEntre(db: BaseDatos, tarjetaId: string, desdeExcl: FechaISO, hastaIncl: FechaISO): number {
  return db.una<{ s: number | null }>(
    `SELECT SUM(a.importe) AS s FROM asientos a JOIN operaciones o ON o.id = a.operacion_id
      WHERE a.cuenta_id = ? AND a.importe > 0 AND o.fecha > ? AND o.fecha <= ?`, [tarjetaId, desdeExcl, hastaIncl])?.s ?? 0;
}

export interface ResumenAPagar {
  tarjetaId: string;
  nombre: string;
  cierre: FechaISO;
  vence: FechaISO;
  /** Centavos, positivo = lo que falta pagar. */
  importe: number;
  cerrado: boolean;
}

/** Resumen de la tarjeta X (cierre) con lo que falta pagar al día `hoy`. */
export function resumen(db: BaseDatos, tarjetaId: string, cierre: FechaISO, hoy: FechaISO): ResumenAPagar {
  const t = tarjeta(db, tarjetaId);
  const pendiente = -exigibleHasta(db, t, cierre) - pagosEntre(db, t.id, cierre, hoy);
  return {
    tarjetaId: t.id, nombre: t.nombre, cierre,
    vence: vencimientoDeCierre(cierre, t.cierre_dia, t.vencimiento_dia),
    importe: Math.max(0, pendiente), cerrado: cierre <= hoy,
  };
}

/**
 * El último resumen cuyo vencimiento cae hasta `horizonte`, con lo pendiente al día de hoy.
 * Como el cálculo es acumulado, incluye cualquier saldo anterior impago.
 */
export function aPagarHasta(db: BaseDatos, tarjetaId: string, hoy: FechaISO, horizonte: FechaISO): ResumenAPagar | null {
  const t = tarjeta(db, tarjetaId);
  const { anio, mes } = partes(hoy);
  let elegido: FechaISO | null = null;
  for (let k = -2; k <= 3; k++) {
    const m = sumarMeses(anio, mes, k);
    const c = cierreDelMes(m.anio, m.mes, t.cierre_dia);
    if (vencimientoDeCierre(c, t.cierre_dia, t.vencimiento_dia) <= horizonte && (!elegido || c > elegido)) elegido = c;
  }
  if (!elegido) return null;
  const r = resumen(db, tarjetaId, elegido, hoy);
  return r.importe > 0 ? r : null;
}

/** Deuda total de la tarjeta, incluidas las cuotas que todavía no entraron en ningún resumen. */
export function deudaTotal(db: BaseDatos, tarjetaId: string): number {
  return -(db.una<{ s: number | null }>('SELECT SUM(importe) AS s FROM asientos WHERE cuenta_id = ?', [tarjetaId])?.s ?? 0);
}

export interface CuotaFutura { tarjetaId: string; operacionId: string; descripcion: string; numero: number; de: number; cierre: FechaISO; vence: FechaISO; importe: number }

/** Cuotas que todavía no cerraron al día `hoy`, de todas las tarjetas. */
export function cuotasFuturas(db: BaseDatos, hoy: FechaISO): CuotaFutura[] {
  const out: CuotaFutura[] = [];
  for (const t of db.todas<TarjetaRow>("SELECT id, nombre, cierre_dia, vencimiento_dia FROM cuentas WHERE subtipo = 'tarjeta' AND archivada = 0")) {
    for (const p of planes(db, t.id)) {
      for (let k = 0; k < p.cuotas; k++) {
        const cierre = cierreN(p.primer_cierre, t.cierre_dia, k);
        if (cierre <= hoy) continue;
        out.push({ tarjetaId: t.id, operacionId: p.operacion_id, descripcion: p.descripcion, numero: k + 1, de: p.cuotas, cierre,
          vence: vencimientoDeCierre(cierre, t.cierre_dia, t.vencimiento_dia), importe: p.importe_cuota });
      }
    }
  }
  return out.sort((a, b) => a.vence.localeCompare(b.vence));
}
