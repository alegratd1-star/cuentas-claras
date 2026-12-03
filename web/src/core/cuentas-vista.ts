import type { BaseDatos } from './db';
import type { FechaISO } from './fechas';
import type { Moneda, Subtipo } from './libro';
import { saldosPorCuenta } from './panel';
import { deudaTotal } from './tarjetas';
import { ultimasConciliaciones } from './conciliacion';
import { aPesos, cotizacionVigente, tipoPreferido, type Cotizacion } from './cotizaciones';
import type { TipoCuentaBanco } from './alta';

/*
 * Cuentas: tarjetas por cuenta, panel consolidado e historial de cada una.
 * Solo lee el libro: los saldos salen siempre de los movimientos (partida doble), nunca de un número guardado.
 * Grupos:
 * - Disponible: banco, billetera y efectivo (las mismas que usa el disponible real de Inicio).
 * - Ahorros e inversiones: cuentas de inversión (plazo fijo, fondos, comitente). No cuentan como disponible.
 * - Deudas: tarjetas (deuda total, con las cuotas por venir) y préstamos.
 * Pesos y dólares nunca se suman entre sí; el total en pesos solo se muestra con una cotización cargada por la persona.
 */

export type Grupo = 'disponible' | 'ahorros' | 'deudas';

export interface TarjetaCuenta {
  id: string;
  nombre: string;
  grupo: Grupo;
  tipo: 'activo' | 'pasivo';
  subtipo: Subtipo | null;
  tipoCuenta: TipoCuentaBanco | null;
  moneda: Moneda;
  /** En deudas, lo que se debe (positivo). En el resto, el saldo (negativo si está en descubierto). */
  saldo: number;
  icono: string | null;
  cierre_dia: number | null;
  vencimiento_dia: number | null;
  /** Último movimiento o última conciliación, lo que sea más reciente. Null si nunca tuvo ninguno. */
  actualizada: FechaISO | null;
  conciliadaAl: FechaISO | null;
}

export interface TotalMoneda { disponible: number; ahorros: number; deudas: number; neto: number }

export interface PanelCuentas {
  pesos: TotalMoneda;
  dolares: TotalMoneda;
  /** Cotización cargada por la persona (la más reciente del tipo preferido), si hay. */
  cotizacion: Cotizacion | null;
  /** Neto de las cuentas en pesos, con los dólares convertidos a esa cotización. Null si hay dólares y no hay cotización. */
  netoEnPesos: number | null;
  hayDolares: boolean;
}

export function grupoDe(subtipo: Subtipo | null, tipo: string): Grupo {
  if (tipo === 'pasivo') return 'deudas';
  return subtipo === 'inversion' ? 'ahorros' : 'disponible';
}

export function vistaCuentas(db: BaseDatos, hoy: FechaISO): { cuentas: TarjetaCuenta[]; panel: PanelCuentas } {
  const conciliadas = ultimasConciliaciones(db);
  const ultimoMov = Object.fromEntries(db.todas<{ cuenta_id: string; f: string }>(
    `SELECT a.cuenta_id, MAX(o.fecha) AS f FROM asientos a JOIN operaciones o ON o.id = a.operacion_id
      WHERE o.fecha <= ? GROUP BY a.cuenta_id`, [hoy]).map((r) => [r.cuenta_id, r.f]));
  const tipos = Object.fromEntries(db.todas<{ id: string; tipo_cuenta: TipoCuentaBanco | null }>(
    "SELECT id, tipo_cuenta FROM cuentas WHERE tipo IN ('activo','pasivo')").map((r) => [r.id, r.tipo_cuenta]));

  const cuentas: TarjetaCuenta[] = saldosPorCuenta(db, hoy).map((c) => {
    const grupo = grupoDe(c.subtipo, c.tipo);
    const fechas = [ultimoMov[c.id], conciliadas[c.id]].filter(Boolean).sort();
    return {
      id: c.id, nombre: c.nombre, grupo, tipo: c.tipo as 'activo' | 'pasivo', subtipo: c.subtipo, tipoCuenta: tipos[c.id] ?? null, moneda: c.moneda,
      // La tarjeta muestra lo mismo que en Cuentas hasta hoy: la deuda total, con las cuotas que faltan facturar.
      saldo: c.subtipo === 'tarjeta' ? deudaTotal(db, c.id) : c.saldo,
      icono: c.icono, cierre_dia: c.cierre_dia, vencimiento_dia: c.vencimiento_dia,
      actualizada: (fechas[fechas.length - 1] as FechaISO | undefined) ?? null,
      conciliadaAl: conciliadas[c.id] ?? null,
    };
  });

  const total = (m: Moneda): TotalMoneda => {
    const suma = (g: Grupo) => cuentas.filter((c) => c.moneda === m && c.grupo === g).reduce((s, c) => s + c.saldo, 0);
    const disponible = suma('disponible'), ahorros = suma('ahorros'), deudas = suma('deudas');
    return { disponible, ahorros, deudas, neto: disponible + ahorros - deudas };
  };
  const pesos = total('ARS'), dolares = total('USD');
  const hayDolares = cuentas.some((c) => c.moneda === 'USD');
  const cotizacion = cotizacionVigente(db, tipoPreferido(db), hoy);
  const netoEnPesos = !hayDolares || dolares.neto === 0 ? pesos.neto : cotizacion ? pesos.neto + aPesos(dolares.neto, cotizacion.valor) : null;
  return { cuentas, panel: { pesos, dolares, cotizacion, netoEnPesos, hayDolares } };
}

export interface RenglonHistorial {
  operacionId: string;
  fecha: FechaISO;
  descripcion: string;
  tipo: string;
  /** Cómo movió el saldo que se muestra: en cuentas, + entra y − sale; en deudas, + es deuda nueva y − es pago. */
  importe: number;
  /** Saldo (o deuda) que quedó después de este movimiento. */
  saldoDespues: number;
  /** Categoría, o la otra cuenta si fue un movimiento entre cuentas. */
  detalle: string | null;
}

/**
 * Historial de una cuenta, del más nuevo al más viejo, con el saldo que quedó después de cada movimiento.
 * Solo hasta hoy: así el último saldo coincide con el de la cuenta (en tarjetas, sin las cuotas por venir).
 */
export function historialCuenta(db: BaseDatos, cuentaId: string, hoy: FechaISO, limite = 200): RenglonHistorial[] {
  const c = db.una<{ tipo: string }>('SELECT tipo FROM cuentas WHERE id = ?', [cuentaId]);
  if (!c) throw new Error('No existe esa cuenta');
  const signo = c.tipo === 'pasivo' ? -1 : 1;
  const filas = db.todas<{ operacionId: string; fecha: FechaISO; descripcion: string; tipo: string; importe: number; acumulado: number; detalle: string | null }>(
    `WITH mov AS (
       SELECT o.id AS operacionId, o.fecha, o.descripcion, o.tipo, o.creada_en, SUM(a.importe) AS importe
         FROM asientos a JOIN operaciones o ON o.id = a.operacion_id
        WHERE a.cuenta_id = ? AND o.fecha <= ?
        GROUP BY o.id)
     SELECT m.operacionId, m.fecha, m.descripcion, m.tipo, m.importe,
            SUM(m.importe) OVER (ORDER BY m.fecha, m.creada_en, m.operacionId ROWS UNBOUNDED PRECEDING) AS acumulado,
            COALESCE(
              (SELECT group_concat(x.nombre, ' + ') FROM (SELECT k.nombre FROM asientos b JOIN cuentas k ON k.id = b.cuenta_id
                 WHERE b.operacion_id = m.operacionId AND k.tipo IN ('gasto','ingreso') ORDER BY ABS(b.importe) DESC) x),
              (SELECT group_concat(k.nombre, ', ') FROM asientos b JOIN cuentas k ON k.id = b.cuenta_id
                 WHERE b.operacion_id = m.operacionId AND k.id <> ? AND k.tipo IN ('activo','pasivo'))
            ) AS detalle
       FROM mov m
      ORDER BY m.fecha DESC, m.creada_en DESC, m.operacionId DESC
      LIMIT ?`, [cuentaId, hoy, cuentaId, limite]);
  return filas.map((f) => ({
    operacionId: f.operacionId, fecha: f.fecha, descripcion: f.descripcion, tipo: f.tipo,
    importe: signo * f.importe, saldoDespues: signo * f.acumulado, detalle: f.detalle,
  }));
}
