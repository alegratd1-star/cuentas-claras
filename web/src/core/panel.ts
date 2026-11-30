import type { BaseDatos } from './db';
import type { FechaISO } from './fechas';
import type { Cuenta } from './libro';
import { aPagarHasta, cuotasFuturas, deudaTotal, type ResumenAPagar } from './tarjetas';

/*
 * Consultas del panel. Todas son determinísticas y devuelven, además del número,
 * los elementos que lo componen: así cada cifra de la interfaz puede mostrar de dónde sale.
 */

export interface SaldoCuenta extends Cuenta {
  /** Saldo "natural": activos en positivo; pasivos como deuda positiva. Centavos. */
  saldo: number;
}

export function saldosPorCuenta(db: BaseDatos, hasta?: FechaISO): SaldoCuenta[] {
  const filas = db.todas<Cuenta & { suma: number | null }>(
    `SELECT c.*, (
        SELECT SUM(a.importe) FROM asientos a JOIN operaciones o ON o.id = a.operacion_id
         WHERE a.cuenta_id = c.id ${hasta ? 'AND o.fecha <= ?' : ''}
      ) AS suma
       FROM cuentas c WHERE c.tipo IN ('activo','pasivo') AND c.archivada = 0
      ORDER BY c.tipo, c.nombre`, hasta ? [hasta] : []);
  return filas.map(({ suma, ...c }) => ({ ...c, saldo: c.tipo === 'pasivo' ? -(suma ?? 0) : (suma ?? 0) }));
}

export interface Compromiso { id: string; nombre: string; importe: number; vence: FechaISO; icono: string | null; recurrencia: string | null }

export function compromisosPendientes(db: BaseDatos, hasta?: FechaISO): Compromiso[] {
  return db.todas<Compromiso>(
    `SELECT id, nombre, importe, vence, icono, recurrencia FROM compromisos
      WHERE estado = 'pendiente' ${hasta ? 'AND vence <= ?' : ''} ORDER BY vence`, hasta ? [hasta] : []);
}

export interface DisponibleReal {
  hoy: FechaISO;
  horizonte: FechaISO;
  /** Solo cuentas líquidas en pesos: banco, billetera y efectivo. */
  saldos: { id: string; nombre: string; saldo: number }[];
  totalSaldos: number;
  compromisos: Compromiso[];
  tarjetas: ResumenAPagar[];
  totalAPagar: number;
  disponible: number;
}

/** Lo que queda de verdad: saldos líquidos menos todo lo que vence hasta el horizonte. */
export function disponibleReal(db: BaseDatos, hoy: FechaISO, horizonte: FechaISO): DisponibleReal {
  const saldos = saldosPorCuenta(db, hoy)
    .filter((c) => c.tipo === 'activo' && c.moneda === 'ARS' && ['banco', 'billetera', 'efectivo'].includes(c.subtipo ?? ''))
    .map(({ id, nombre, saldo }) => ({ id, nombre, saldo }));
  const compromisos = compromisosPendientes(db, horizonte);
  const tarjetas = db.todas<{ id: string }>("SELECT id FROM cuentas WHERE subtipo = 'tarjeta' AND archivada = 0 AND moneda = 'ARS'")
    .map((t) => aPagarHasta(db, t.id, hoy, horizonte))
    .filter((r): r is ResumenAPagar => r !== null);
  const totalSaldos = saldos.reduce((s, c) => s + c.saldo, 0);
  const totalAPagar = compromisos.reduce((s, c) => s + c.importe, 0) + tarjetas.reduce((s, t) => s + t.importe, 0);
  return { hoy, horizonte, saldos, totalSaldos, compromisos, tarjetas, totalAPagar, disponible: totalSaldos - totalAPagar };
}

export interface GastoCategoria { id: string; nombre: string; icono: string | null; total: number; movimientos: number }

export function gastosPorCategoria(db: BaseDatos, desde: FechaISO, hasta: FechaISO): GastoCategoria[] {
  return db.todas<GastoCategoria>(
    `SELECT c.id, c.nombre, c.icono, SUM(a.importe) AS total, COUNT(*) AS movimientos
       FROM asientos a JOIN operaciones o ON o.id = a.operacion_id JOIN cuentas c ON c.id = a.cuenta_id
      WHERE c.tipo = 'gasto' AND o.fecha BETWEEN ? AND ?
      GROUP BY c.id ORDER BY total DESC`, [desde, hasta]);
}

export interface Movimiento {
  id: string; fecha: FechaISO; descripcion: string; tipo: string;
  importe: number; categoria: string | null; categoriaIcono: string | null; cuenta: string | null; cuotas: string | null;
}

/** Lista de movimientos para la pantalla, con el importe visto desde el bolsillo del usuario. */
export function movimientos(db: BaseDatos, limite = 50): Movimiento[] {
  return db.todas<Movimiento>(
    `SELECT o.id, o.fecha, o.descripcion, o.tipo,
            CASE
              WHEN o.tipo IN ('transferencia','pago_tarjeta') THEN -(SELECT MAX(importe) FROM asientos WHERE operacion_id = o.id)
              WHEN o.tipo = 'ajuste' THEN (SELECT SUM(a.importe) FROM asientos a JOIN cuentas c ON c.id = a.cuenta_id WHERE a.operacion_id = o.id AND c.tipo IN ('activo','pasivo'))
              WHEN o.tipo = 'ingreso' THEN (SELECT SUM(a.importe) FROM asientos a JOIN cuentas c ON c.id = a.cuenta_id WHERE a.operacion_id = o.id AND c.tipo = 'activo')
              ELSE -(SELECT SUM(a.importe) FROM asientos a JOIN cuentas c ON c.id = a.cuenta_id WHERE a.operacion_id = o.id AND c.tipo = 'gasto')
            END AS importe,
            (SELECT c.nombre FROM asientos a JOIN cuentas c ON c.id = a.cuenta_id WHERE a.operacion_id = o.id AND c.tipo IN ('gasto','ingreso') LIMIT 1) AS categoria,
            (SELECT c.icono FROM asientos a JOIN cuentas c ON c.id = a.cuenta_id WHERE a.operacion_id = o.id AND c.tipo IN ('gasto','ingreso') LIMIT 1) AS categoriaIcono,
            (SELECT group_concat(c.nombre, ' → ') FROM (SELECT c.nombre FROM asientos a JOIN cuentas c ON c.id = a.cuenta_id
                WHERE a.operacion_id = o.id AND c.tipo IN ('activo','pasivo') ORDER BY a.importe) c) AS cuenta,
            (SELECT cuotas || ' cuotas' FROM planes_cuotas WHERE operacion_id = o.id) AS cuotas
       FROM operaciones o ORDER BY o.fecha DESC, o.creada_en DESC LIMIT ?`, [limite]);
}

export interface ResumenTarjetas { deuda: number; cuotasFuturas: ReturnType<typeof cuotasFuturas> }

export function resumenTarjetas(db: BaseDatos, hoy: FechaISO): ResumenTarjetas {
  const ids = db.todas<{ id: string }>("SELECT id FROM cuentas WHERE subtipo = 'tarjeta' AND archivada = 0");
  return { deuda: ids.reduce((s, t) => s + deudaTotal(db, t.id), 0), cuotasFuturas: cuotasFuturas(db, hoy) };
}
