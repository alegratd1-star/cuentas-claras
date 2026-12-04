import { z } from 'zod';
import type { BaseDatos } from './db';
import { armar, diasDelMes, esFechaISO, partes, sumarMeses, type FechaISO } from './fechas';
import { auditar, ErrorContable, type Moneda } from './libro';
import { aPesos, cotizacionVigente, tipoPreferido, type Cotizacion, type TipoDolar } from './cotizaciones';

/*
 * A4 · Patrimonio en pesos y dólares = lo que tenés (cuentas + bienes valuados) − lo que debés.
 *
 * - Los saldos salen del libro a cada fecha (las operaciones anuladas ya no están en él).
 * - Los bienes (inmuebles, vehículos, inversiones) quedan fuera del libro: no son plata disponible ni
 *   movimientos. Su valor lo carga la persona con fecha (nunca se busca ni se inventa un precio de mercado),
 *   y cada fecha usa la última valuación anterior. Vender o dejar de tener un bien lo valúa en 0 desde ese día.
 * - Pesos y dólares se suman por separado. El total combinado usa la cotización vigente a esa fecha del tipo de
 *   dólar elegido; si no hay ninguna cargada, no se combina.
 * Nada de esto toca el disponible real.
 */

export type TipoActivo = 'inmueble' | 'vehiculo' | 'inversion' | 'otro';
export const NOMBRE_TIPO_ACTIVO: Record<TipoActivo, string> = { inmueble: 'Inmueble', vehiculo: 'Vehículo', inversion: 'Inversión', otro: 'Otro' };

const fecha = z.string().refine(esFechaISO, 'Fecha inválida');
const valor = z.number().int('Valor inválido').min(0, 'El valor no puede ser negativo');
const esquemaActivo = z.object({
  nombre: z.string().trim().min(1, 'Poné un nombre, por ejemplo "Departamento"'),
  tipo: z.enum(['inmueble', 'vehiculo', 'inversion', 'otro']),
  moneda: z.enum(['ARS', 'USD']).default('ARS'),
  fecha, valor,
});

export function crearActivo(db: BaseDatos, datos: z.input<typeof esquemaActivo>): string {
  const a = esquemaActivo.parse(datos);
  const id = crypto.randomUUID();
  db.transaccion(() => {
    db.ejecutar('INSERT INTO activos_valuados(id, nombre, tipo, moneda, creado_en) VALUES (?,?,?,?,?)', [id, a.nombre, a.tipo, a.moneda, new Date().toISOString()]);
    db.ejecutar('INSERT INTO valuaciones(activo_id, fecha, valor) VALUES (?,?,?)', [id, a.fecha, a.valor]);
    auditar(db, 'crear_activo', { id, ...a });
  });
  return id;
}

/** Nueva valuación (o corrige la de esa fecha). Las anteriores quedan para la evolución. */
export function valuarActivo(db: BaseDatos, activoId: string, f: FechaISO, v: number): void {
  fecha.parse(f); valor.parse(v);
  const a = db.una<{ archivado: number }>('SELECT archivado FROM activos_valuados WHERE id = ?', [activoId]);
  if (!a) throw new ErrorContable('Ese bien no existe');
  if (a.archivado) throw new ErrorContable('Ese bien ya no está entre los tuyos');
  db.ejecutar('INSERT OR REPLACE INTO valuaciones(activo_id, fecha, valor) VALUES (?,?,?)', [activoId, f, v]);
  auditar(db, 'valuar_activo', { activoId, fecha: f, valor: v });
}

/** "Ya no lo tengo" (vendido, regalado…): vale 0 desde esa fecha y sale de la lista; su historia queda. */
export function darDeBajaActivo(db: BaseDatos, activoId: string, f: FechaISO): void {
  fecha.parse(f);
  db.transaccion(() => {
    db.ejecutar('INSERT OR REPLACE INTO valuaciones(activo_id, fecha, valor) VALUES (?,?,0)', [activoId, f]);
    db.ejecutar('UPDATE activos_valuados SET archivado = 1 WHERE id = ?', [activoId]);
    auditar(db, 'baja_activo', { activoId, fecha: f });
  });
}

export interface Activo {
  id: string; nombre: string; tipo: TipoActivo; moneda: Moneda;
  /** Valor vigente a la fecha consultada (null si todavía no tenía valuación). */
  valor: number | null; valuadoEl: FechaISO | null;
  historial: { fecha: FechaISO; valor: number }[];
}

export function listarActivos(db: BaseDatos, f: FechaISO): Activo[] {
  const activos = db.todas<{ id: string; nombre: string; tipo: TipoActivo; moneda: Moneda }>('SELECT id, nombre, tipo, moneda FROM activos_valuados WHERE archivado = 0 ORDER BY nombre');
  return activos.map((a) => {
    const historial = db.todas<{ fecha: string; valor: number }>('SELECT fecha, valor FROM valuaciones WHERE activo_id = ? ORDER BY fecha DESC', [a.id]);
    const vigente = historial.find((h) => h.fecha <= f) ?? null;
    return { ...a, valor: vigente?.valor ?? null, valuadoEl: vigente?.fecha ?? null, historial };
  });
}

export interface Renglon { id: string; nombre: string; origen: 'cuenta' | 'bien'; subtipo: string | null; moneda: Moneda; valor: number }
interface PorMoneda { activos: number; pasivos: number; neto: number }

export interface Patrimonio {
  fecha: FechaISO;
  tipoDolar: TipoDolar;
  cotizacion: Cotizacion | null;
  pesos: PorMoneda;
  dolares: PorMoneda;
  /** Todo junto en pesos y en dólares (null si hay dólares o pesos que convertir y no hay cotización). */
  totalEnPesos: number | null;
  totalEnDolares: number | null;
  tienes: Renglon[];
  debes: Renglon[];
}

export function patrimonioAl(db: BaseDatos, f: FechaISO, tipo: TipoDolar = tipoPreferido(db)): Patrimonio {
  // Todas las cuentas, también las archivadas: en el pasado pudieron tener saldo.
  const cuentas = db.todas<{ id: string; nombre: string; tipo: 'activo' | 'pasivo'; subtipo: string | null; moneda: Moneda; suma: number | null }>(
    `SELECT c.id, c.nombre, c.tipo, c.subtipo, c.moneda,
            (SELECT SUM(a.importe) FROM asientos a JOIN operaciones o ON o.id = a.operacion_id WHERE a.cuenta_id = c.id AND o.fecha <= ?) AS suma
       FROM cuentas c WHERE c.tipo IN ('activo','pasivo') ORDER BY c.nombre`, [f]);
  const tienes: Renglon[] = [], debes: Renglon[] = [];
  for (const c of cuentas) {
    const v = c.tipo === 'pasivo' ? -(c.suma ?? 0) : (c.suma ?? 0);
    if (v === 0) continue;
    const r: Renglon = { id: c.id, nombre: c.nombre, origen: 'cuenta', subtipo: c.subtipo, moneda: c.moneda, valor: Math.abs(v) };
    // Un saldo negativo en una cuenta es deuda (descubierto); uno a favor en una tarjeta es plata tuya.
    if ((c.tipo === 'activo') === (v > 0)) tienes.push(r); else debes.push(r);
  }
  const bienes = db.todas<{ id: string; nombre: string; tipo: string; moneda: Moneda; valor: number | null }>(
    `SELECT a.id, a.nombre, a.tipo, a.moneda,
            (SELECT v.valor FROM valuaciones v WHERE v.activo_id = a.id AND v.fecha <= ? ORDER BY v.fecha DESC LIMIT 1) AS valor
       FROM activos_valuados a ORDER BY a.nombre`, [f]);
  for (const b of bienes) if (b.valor) tienes.push({ id: b.id, nombre: b.nombre, origen: 'bien', subtipo: b.tipo, moneda: b.moneda, valor: b.valor });

  const suma = (xs: Renglon[], m: Moneda) => xs.filter((x) => x.moneda === m).reduce((s, x) => s + x.valor, 0);
  const por = (m: Moneda): PorMoneda => { const a = suma(tienes, m), p = suma(debes, m); return { activos: a, pasivos: p, neto: a - p }; };
  const pesos = por('ARS'), dolares = por('USD');
  const cotizacion = cotizacionVigente(db, tipo, f);
  const totalEnPesos = cotizacion ? pesos.neto + aPesos(dolares.neto, cotizacion.valor) : dolares.neto === 0 ? pesos.neto : null;
  const totalEnDolares = cotizacion ? dolares.neto + Math.round((pesos.neto * 100) / cotizacion.valor) : pesos.neto === 0 ? dolares.neto : null;
  return { fecha: f, tipoDolar: tipo, cotizacion, pesos, dolares, totalEnPesos, totalEnDolares, tienes, debes };
}

export interface PuntoEvolucion { fecha: FechaISO; pesos: number; dolares: number; totalEnPesos: number | null; totalEnDolares: number | null }

/** Patrimonio al cierre de cada uno de los últimos N meses (el actual, a hoy). */
export function evolucionPatrimonio(db: BaseDatos, hoy: FechaISO, meses = 12): PuntoEvolucion[] {
  const { anio, mes } = partes(hoy);
  const tipo = tipoPreferido(db);
  const out: PuntoEvolucion[] = [];
  for (let k = meses - 1; k >= 0; k--) {
    const m = sumarMeses(anio, mes, -k);
    const f = k === 0 ? hoy : armar(m.anio, m.mes, diasDelMes(m.anio, m.mes));
    const p = patrimonioAl(db, f, tipo);
    out.push({ fecha: f, pesos: p.pesos.neto, dolares: p.dolares.neto, totalEnPesos: p.totalEnPesos, totalEnDolares: p.totalEnDolares });
  }
  return out;
}
