import { z } from 'zod';
import type { BaseDatos } from './db';
import { armar, esFechaISO, partes, type FechaISO } from './fechas';
import { auditar, ErrorContable, obtenerCuenta } from './libro';
import { cuotasFuturas, deudaTotal } from './tarjetas';

/*
 * A5 · Plan para salir de deudas. Solo calcula: los pagos se registran como siempre ("Entre cuentas").
 *
 * Las condiciones de cada deuda las carga la persona desde su resumen o contrato (tasa nominal anual y pago
 * mínimo como % del saldo, o una cuota fija). Nunca se inventa una tasa: una deuda sin condiciones queda fuera
 * del plan y se pide cargarla.
 *
 * Simulación mes a mes (mes 0 = el actual): a lo que quedó sin pagar se le suma el interés del mes (TNA / 12);
 * entran las cuotas de tarjeta de ese mes; se pagan los mínimos y lo que sobra del presupuesto va a una deuda
 * según la estrategia:
 *   - "avalancha": primero la de tasa más alta (paga menos interés).
 *   - "bola de nieve": primero la de saldo más chico (se cancelan antes, una por una).
 * En las tarjetas, las cuotas que todavía no entraron en un resumen no generan interés: se suman el mes en que vencen.
 */

export type Estrategia = 'avalancha' | 'bola';
/** Tope de la simulación: 50 años. */
const MESES_MAXIMOS = 600;

export interface Condiciones { desde: FechaISO; tasaNominalAnual: number; pagoMinimoPct: number | null; pagoFijo: number | null }

const esquemaCondiciones = z.object({
  cuentaId: z.string().min(1),
  desde: z.string().refine(esFechaISO, 'Fecha inválida'),
  /** Centésimas de punto: 8000 = 80 % nominal anual. */
  tasaNominalAnual: z.number().int().min(0, 'La tasa no puede ser negativa').max(100000, 'Revisá la tasa: parece demasiado alta'),
  pagoMinimoPct: z.number().int().min(0).max(10000).nullable().default(null),
  pagoFijo: z.number().int().min(0).nullable().default(null),
});

export function guardarCondiciones(db: BaseDatos, datos: z.input<typeof esquemaCondiciones>): void {
  const c = esquemaCondiciones.parse(datos);
  const cuenta = obtenerCuenta(db, c.cuentaId);
  if (cuenta.tipo !== 'pasivo') throw new ErrorContable('Las condiciones son para tarjetas, préstamos o deudas');
  db.ejecutar('INSERT OR REPLACE INTO deuda_condiciones(cuenta_id, desde, tasa_nominal_anual, pago_minimo_pct, pago_fijo) VALUES (?,?,?,?,?)',
    [c.cuentaId, c.desde, c.tasaNominalAnual, c.pagoMinimoPct, c.pagoFijo]);
  auditar(db, 'guardar_condiciones_deuda', c);
}

export function condicionesVigentes(db: BaseDatos, cuentaId: string, fecha: FechaISO): Condiciones | null {
  const r = db.una<{ desde: string; tasa_nominal_anual: number; pago_minimo_pct: number | null; pago_fijo: number | null }>(
    'SELECT desde, tasa_nominal_anual, pago_minimo_pct, pago_fijo FROM deuda_condiciones WHERE cuenta_id = ? AND desde <= ? ORDER BY desde DESC LIMIT 1', [cuentaId, fecha]);
  return r ? { desde: r.desde, tasaNominalAnual: r.tasa_nominal_anual, pagoMinimoPct: r.pago_minimo_pct, pagoFijo: r.pago_fijo } : null;
}

export interface Deuda {
  id: string; nombre: string; subtipo: string | null; icono: string | null;
  /** Lo que debés hoy en total (en tarjetas, incluidas las cuotas que todavía no entraron en un resumen). */
  total: number;
  /** La parte que genera interés si no se paga (en tarjetas, sin las cuotas futuras). */
  saldo: number;
  /** Cuotas de tarjeta por mes (0 = este mes). */
  cuotas: Record<number, number>;
  condiciones: Condiciones | null;
}

const indiceMes = (f: FechaISO) => { const p = partes(f); return p.anio * 12 + p.mes; };

/** Deudas en pesos (tarjetas, préstamos y deudas) con saldo, y sus condiciones vigentes. */
export function deudasActuales(db: BaseDatos, hoy: FechaISO): Deuda[] {
  const pasivos = db.todas<{ id: string; nombre: string; subtipo: string | null; icono: string | null }>(
    "SELECT id, nombre, subtipo, icono FROM cuentas WHERE tipo = 'pasivo' AND archivada = 0 AND moneda = 'ARS' ORDER BY nombre");
  const futuras = cuotasFuturas(db, hoy);
  const out: Deuda[] = [];
  for (const c of pasivos) {
    const total = c.subtipo === 'tarjeta'
      ? deudaTotal(db, c.id)
      : 0 - (db.una<{ s: number | null }>('SELECT SUM(importe) AS s FROM asientos WHERE cuenta_id = ?', [c.id])?.s ?? 0);
    if (total <= 0) continue;
    const cuotas: Record<number, number> = {};
    let enCuotas = 0;
    for (const q of futuras.filter((q) => q.tarjetaId === c.id)) {
      const k = Math.max(0, indiceMes(q.vence) - indiceMes(hoy));
      cuotas[k] = (cuotas[k] ?? 0) + q.importe;
      enCuotas += q.importe;
    }
    out.push({ ...c, total, saldo: Math.max(0, total - enCuotas), cuotas, condiciones: condicionesVigentes(db, c.id, hoy) });
  }
  return out;
}

export interface ResultadoPlan {
  estrategia: Estrategia | 'minimos';
  /** Cuántos meses hasta pagar todo (contando el actual); null si no se termina en 50 años. */
  meses: number | null;
  /** Primer día del mes en que se termina de pagar. */
  fechaLibre: FechaISO | null;
  interes: number;
  /** En qué orden y en qué mes se cancela cada deuda. */
  orden: { id: string; nombre: string; mes: number; fecha: FechaISO }[];
  /** Si el presupuesto no alcanza para los mínimos de este mes. */
  faltaParaMinimos: number;
}

function minimo(d: { saldo: number; c: Condiciones }): number {
  if (d.saldo <= 0) return 0;
  const m = d.c.pagoFijo ?? (d.c.pagoMinimoPct !== null ? Math.round((d.saldo * d.c.pagoMinimoPct) / 10000) : 0);
  return Math.min(d.saldo, m);
}

/** Simula el plan. Con `soloMinimos`, se paga solo el mínimo de cada deuda todos los meses. */
export function simularPlan(deudas: Deuda[], hoy: FechaISO, presupuesto: number, estrategia: Estrategia | 'minimos'): ResultadoPlan {
  const estado = deudas.filter((d) => d.condiciones).map((d) => ({ id: d.id, nombre: d.nombre, saldo: d.saldo, cuotas: { ...d.cuotas }, c: d.condiciones!, fin: -1 }));
  const { anio, mes } = partes(hoy);
  const fechaMes = (k: number) => armar(anio, mes + k, 1);
  const pendientesDesde = (e: (typeof estado)[number], k: number) => Object.entries(e.cuotas).some(([m, v]) => Number(m) > k && v > 0);
  let interes = 0, faltaParaMinimos = 0;
  for (let k = 0; k < MESES_MAXIMOS; k++) {
    for (const e of estado) {
      if (k > 0 && e.saldo > 0) { const i = Math.round((e.saldo * e.c.tasaNominalAnual) / 10000 / 12); e.saldo += i; interes += i; }
      e.saldo += e.cuotas[k] ?? 0;
    }
    const minimos = estado.map((e) => minimo(e));
    const totalMinimos = minimos.reduce((s, m) => s + m, 0);
    if (k === 0 && estrategia !== 'minimos' && totalMinimos > presupuesto) faltaParaMinimos = totalMinimos - presupuesto;
    estado.forEach((e, n) => { e.saldo -= minimos[n]; });
    let extra = estrategia === 'minimos' ? 0 : Math.max(0, presupuesto - totalMinimos);
    if (extra > 0) {
      const orden = estado.filter((e) => e.saldo > 0).sort((a, b) => estrategia === 'avalancha'
        ? b.c.tasaNominalAnual - a.c.tasaNominalAnual || a.saldo - b.saldo
        : a.saldo - b.saldo || b.c.tasaNominalAnual - a.c.tasaNominalAnual);
      for (const e of orden) {
        const pago = Math.min(extra, e.saldo);
        e.saldo -= pago; extra -= pago;
        if (extra <= 0) break;
      }
    }
    for (const e of estado) if (e.fin < 0 && e.saldo <= 0 && !pendientesDesde(e, k)) e.fin = k;
    if (estado.every((e) => e.fin >= 0)) {
      const orden = [...estado].sort((a, b) => a.fin - b.fin).map((e) => ({ id: e.id, nombre: e.nombre, mes: e.fin, fecha: fechaMes(e.fin) }));
      return { estrategia, meses: k + 1, fechaLibre: fechaMes(k), interes, orden, faltaParaMinimos };
    }
  }
  const orden = estado.filter((e) => e.fin >= 0).sort((a, b) => a.fin - b.fin).map((e) => ({ id: e.id, nombre: e.nombre, mes: e.fin, fecha: fechaMes(e.fin) }));
  return { estrategia, meses: null, fechaLibre: null, interes, orden, faltaParaMinimos };
}

export interface PlanDeudas {
  deudas: Deuda[];
  /** Deudas sin tasa cargada: no entran en el plan. */
  faltan: { id: string; nombre: string }[];
  /** Interés que generan este mes las deudas con condiciones: pagando menos que eso, la deuda crece. */
  interesMensualHoy: number;
  /** Suma de los pagos mínimos de este mes (de las deudas con condiciones). */
  minimoHoy: number;
  plan: ResultadoPlan | null;
  /** La otra estrategia, para comparar. */
  otra: ResultadoPlan | null;
  soloMinimos: ResultadoPlan | null;
}

export function planDeudas(db: BaseDatos, hoy: FechaISO, p: { presupuesto: number; estrategia: Estrategia }): PlanDeudas {
  if (!Number.isInteger(p.presupuesto) || p.presupuesto < 0) throw new ErrorContable('Escribí cuánto podés pagar por mes');
  const deudas = deudasActuales(db, hoy);
  const con = deudas.filter((d) => d.condiciones);
  const faltan = deudas.filter((d) => !d.condiciones).map(({ id, nombre }) => ({ id, nombre }));
  const minimoHoy = con.reduce((s, d) => s + minimo({ saldo: d.saldo + (d.cuotas[0] ?? 0), c: d.condiciones! }), 0);
  const interesMensualHoy = con.reduce((s, d) => s + Math.round(((d.saldo + (d.cuotas[0] ?? 0)) * d.condiciones!.tasaNominalAnual) / 10000 / 12), 0);
  if (con.length === 0) return { deudas, faltan, minimoHoy, interesMensualHoy, plan: null, otra: null, soloMinimos: null };
  return {
    deudas, faltan, minimoHoy, interesMensualHoy,
    plan: simularPlan(con, hoy, p.presupuesto, p.estrategia),
    otra: simularPlan(con, hoy, p.presupuesto, p.estrategia === 'avalancha' ? 'bola' : 'avalancha'),
    soloMinimos: simularPlan(con, hoy, 0, 'minimos'),
  };
}
