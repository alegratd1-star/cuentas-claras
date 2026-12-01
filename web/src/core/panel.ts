import type { BaseDatos } from './db';
import { armar, partes, type FechaISO } from './fechas';
import type { Cuenta } from './libro';
import { aPagarHasta, cuotasFuturas, deudaTotal, type ResumenAPagar } from './tarjetas';
import { apartadoEnMetas } from './metas';
import { estimarGastoDiario, proyeccionDiaria } from './proyeccion';

/**
 * Importe de un asiento expresado en pesos: si es en dólares, se convierte con la cotización GUARDADA
 * en su operación (nunca con una cotización posterior). Requiere los alias a (asientos) y o (operaciones).
 */
export const EN_PESOS = "(CASE a.moneda WHEN 'USD' THEN CAST(ROUND(a.importe * COALESCE(o.cotizacion, 0) / 100.0) AS INTEGER) ELSE a.importe END)";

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

export interface Compromiso { id: string; nombre: string; importe: number; vence: FechaISO; icono: string | null; recurrencia: string | null; moneda: 'ARS' | 'USD' }

/** Vencimientos (pagos) pendientes; con tipo 'cobro', los ingresos esperados. Los cobros nunca suman al disponible: se cuentan cuando entran. */
export function compromisosPendientes(db: BaseDatos, hasta?: FechaISO, tipo: 'pago' | 'cobro' = 'pago'): Compromiso[] {
  return db.todas<Compromiso>(
    `SELECT id, nombre, importe, vence, icono, recurrencia, moneda FROM compromisos
      WHERE estado = 'pendiente' AND tipo = ? ${hasta ? 'AND vence <= ?' : ''} ORDER BY vence`, hasta ? [tipo, hasta] : [tipo]);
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
  /** Plata apartada para metas de ahorro en pesos (se descuenta para no gastarla dos veces). */
  apartadoMetas: number;
  disponible: number;
  /** Dólares, siempre aparte: nunca se mezclan con el disponible en pesos. */
  dolares: { saldos: { id: string; nombre: string; saldo: number }[]; totalSaldos: number; compromisos: Compromiso[]; apartadoMetas: number; disponible: number };
}

/** Lo que queda de verdad: saldos líquidos menos todo lo que vence hasta el horizonte y lo apartado para metas. */
export function disponibleReal(db: BaseDatos, hoy: FechaISO, horizonte: FechaISO): DisponibleReal {
  const saldos = saldosPorCuenta(db, hoy)
    .filter((c) => c.tipo === 'activo' && c.moneda === 'ARS' && ['banco', 'billetera', 'efectivo'].includes(c.subtipo ?? ''))
    .map(({ id, nombre, saldo }) => ({ id, nombre, saldo }));
  const pendientes = compromisosPendientes(db, horizonte);
  const compromisos = pendientes.filter((c) => c.moneda === 'ARS');
  const tarjetas = db.todas<{ id: string }>("SELECT id FROM cuentas WHERE subtipo = 'tarjeta' AND archivada = 0 AND moneda = 'ARS'")
    .map((t) => aPagarHasta(db, t.id, hoy, horizonte))
    .filter((r): r is ResumenAPagar => r !== null);
  const totalSaldos = saldos.reduce((s, c) => s + c.saldo, 0);
  const totalAPagar = compromisos.reduce((s, c) => s + c.importe, 0) + tarjetas.reduce((s, t) => s + t.importe, 0);
  const saldosUSD = saldosPorCuenta(db, hoy)
    .filter((c) => c.tipo === 'activo' && c.moneda === 'USD' && ['banco', 'billetera', 'efectivo'].includes(c.subtipo ?? ''))
    .map(({ id, nombre, saldo }) => ({ id, nombre, saldo }));
  const compromisosUSD = pendientes.filter((c) => c.moneda === 'USD');
  const totalUSD = saldosUSD.reduce((s, c) => s + c.saldo, 0);
  const apartado = apartadoEnMetas(db);
  return {
    hoy, horizonte, saldos, totalSaldos, compromisos, tarjetas, totalAPagar, apartadoMetas: apartado.ARS,
    disponible: totalSaldos - totalAPagar - apartado.ARS,
    dolares: {
      saldos: saldosUSD, totalSaldos: totalUSD, compromisos: compromisosUSD, apartadoMetas: apartado.USD,
      disponible: totalUSD - compromisosUSD.reduce((s, c) => s + c.importe, 0) - apartado.USD,
    },
  };
}

export interface GastoCategoria { id: string; nombre: string; icono: string | null; total: number; movimientos: number }

export function gastosPorCategoria(db: BaseDatos, desde: FechaISO, hasta: FechaISO): GastoCategoria[] {
  return db.todas<GastoCategoria>(
    `SELECT c.id, c.nombre, c.icono, SUM(${EN_PESOS}) AS total, COUNT(*) AS movimientos
       FROM asientos a JOIN operaciones o ON o.id = a.operacion_id JOIN cuentas c ON c.id = a.cuenta_id
      WHERE c.tipo = 'gasto' AND o.fecha BETWEEN ? AND ?
      GROUP BY c.id ORDER BY total DESC`, [desde, hasta]);
}

export interface Movimiento {
  id: string; fecha: FechaISO; descripcion: string; tipo: string;
  importe: number; categoria: string | null; categoriaIcono: string | null; cuenta: string | null; cuotas: string | null;
  /** Moneda del importe mostrado (el original, sin convertir). */
  moneda: 'ARS' | 'USD';
  /** Cotización guardada en la operación (centavos de peso por USD), si tiene. */
  cotizacion: number | null;
  /** Origen de lo importado o escaneado (archivo#fila o CUIT-tipo-pv-número). */
  referencia: string | null;
  /** En cuántas categorías está repartido (1 si no está dividido; 0 si es entre cuentas). */
  partes: number;
}

/** Lista de movimientos para la pantalla, con el importe visto desde el bolsillo del usuario. */
export function movimientos(db: BaseDatos, limite = 50): Movimiento[] {
  return db.todas<Movimiento>(
    `SELECT o.id, o.fecha, o.descripcion, o.tipo,
            CASE
              WHEN o.tipo = 'cambio' THEN (SELECT a.importe FROM asientos a JOIN cuentas c ON c.id = a.cuenta_id WHERE a.operacion_id = o.id AND c.tipo = 'activo' AND a.moneda = 'USD')
              WHEN o.tipo IN ('transferencia','pago_tarjeta') THEN -(SELECT MAX(importe) FROM asientos WHERE operacion_id = o.id)
              WHEN o.tipo = 'ajuste' THEN (SELECT SUM(a.importe) FROM asientos a JOIN cuentas c ON c.id = a.cuenta_id WHERE a.operacion_id = o.id AND c.tipo IN ('activo','pasivo'))
              WHEN o.tipo = 'ingreso' THEN (SELECT SUM(a.importe) FROM asientos a JOIN cuentas c ON c.id = a.cuenta_id WHERE a.operacion_id = o.id AND c.tipo = 'activo')
              ELSE -(SELECT SUM(a.importe) FROM asientos a JOIN cuentas c ON c.id = a.cuenta_id WHERE a.operacion_id = o.id AND c.tipo = 'gasto')
            END AS importe,
            CASE
              WHEN o.tipo IN ('cambio') THEN 'USD'
              WHEN o.tipo IN ('gasto','compra_cuotas') THEN (SELECT a.moneda FROM asientos a JOIN cuentas c ON c.id = a.cuenta_id WHERE a.operacion_id = o.id AND c.tipo = 'gasto' LIMIT 1)
              ELSE (SELECT a.moneda FROM asientos a JOIN cuentas c ON c.id = a.cuenta_id WHERE a.operacion_id = o.id AND c.tipo IN ('activo','pasivo') LIMIT 1)
            END AS moneda,
            o.cotizacion AS cotizacion,
            o.ref_valor AS referencia,
            (SELECT group_concat(x.nombre, ' + ') FROM (SELECT c.nombre FROM asientos a JOIN cuentas c ON c.id = a.cuenta_id
                WHERE a.operacion_id = o.id AND c.tipo IN ('gasto','ingreso') ORDER BY ABS(a.importe) DESC, c.nombre) x) AS categoria,
            (SELECT c.icono FROM asientos a JOIN cuentas c ON c.id = a.cuenta_id WHERE a.operacion_id = o.id AND c.tipo IN ('gasto','ingreso') ORDER BY ABS(a.importe) DESC, c.nombre LIMIT 1) AS categoriaIcono,
            (SELECT COUNT(*) FROM asientos a JOIN cuentas c ON c.id = a.cuenta_id WHERE a.operacion_id = o.id AND c.tipo IN ('gasto','ingreso')) AS partes,
            (SELECT group_concat(c.nombre, ' → ') FROM (SELECT c.nombre FROM asientos a JOIN cuentas c ON c.id = a.cuenta_id
                WHERE a.operacion_id = o.id AND c.tipo IN ('activo','pasivo') ORDER BY a.importe) c) AS cuenta,
            (SELECT cuotas || ' cuotas' FROM planes_cuotas WHERE operacion_id = o.id) AS cuotas
       FROM operaciones o ORDER BY o.fecha DESC, o.creada_en DESC LIMIT ?`, [limite]);
}

export interface Proyeccion {
  finDeMes: FechaISO;
  /** Disponible real tomando todo lo que vence hasta fin de mes. */
  disponibleFinDeMes: number;
  /** Gasto de todos los días pagado con cuentas (sin tarjeta ni vencimientos), promedio de los últimos 30 días. */
  gastoDiario: number;
  diasRestantes: number;
  /** Cobros esperados hasta fin de mes que entran en la estimación. */
  cobros: number;
  /** Saldo a fin de mes si seguís gastando al mismo ritmo (la proyección diaria en su último día). Estimación. */
  estimado: number;
}

/**
 * Proyección de cierre de mes: es la proyección diaria (A1) hasta el último día del mes. Solo cuenta el gasto
 * "del día a día" pagado con plata de tus cuentas: lo pagado con tarjeta sale en el resumen y los vencimientos ya están incluidos.
 */
export function proyeccionCierre(db: BaseDatos, hoy: FechaISO): Proyeccion {
  const { anio, mes, dia } = partes(hoy);
  const finDeMes = armar(anio, mes, 31);
  const d = disponibleReal(db, hoy, finDeMes);
  const gastoDiario = estimarGastoDiario(db, hoy);
  const diasRestantes = partes(finDeMes).dia - dia;
  if (diasRestantes === 0) return { finDeMes, disponibleFinDeMes: d.disponible, gastoDiario, diasRestantes, cobros: 0, estimado: d.disponible };
  const p = proyeccionDiaria(db, hoy, diasRestantes, { gastoDiario });
  const cobros = p.puntos.flatMap((x) => x.movimientos).filter((m) => m.tipo === 'cobro').reduce((s, m) => s + m.importe, 0);
  return { finDeMes, disponibleFinDeMes: d.disponible, gastoDiario, diasRestantes, cobros, estimado: p.final };
}

export interface ResumenMes {
  desde: FechaISO;
  hasta: FechaISO;
  ingresos: { id: string; nombre: string; icono: string | null; total: number }[];
  gastos: GastoCategoria[];
  totalIngresos: number;
  totalGastos: number;
  saldos: SaldoCuenta[];
  deudaTarjetas: number;
}

/** Datos del resumen mensual para imprimir o guardar como PDF. */
export function resumenMes(db: BaseDatos, desde: FechaISO, hasta: FechaISO): ResumenMes {
  const ingresos = db.todas<{ id: string; nombre: string; icono: string | null; total: number }>(
    `SELECT c.id, c.nombre, c.icono, -SUM(${EN_PESOS}) AS total
       FROM asientos a JOIN operaciones o ON o.id = a.operacion_id JOIN cuentas c ON c.id = a.cuenta_id
      WHERE c.tipo = 'ingreso' AND o.fecha BETWEEN ? AND ? GROUP BY c.id ORDER BY total DESC`, [desde, hasta]);
  const gastos = gastosPorCategoria(db, desde, hasta);
  return {
    desde, hasta, ingresos, gastos,
    totalIngresos: ingresos.reduce((s, i) => s + i.total, 0),
    totalGastos: gastos.reduce((s, g) => s + g.total, 0),
    saldos: saldosPorCuenta(db, hasta),
    deudaTarjetas: db.todas<{ id: string }>("SELECT id FROM cuentas WHERE subtipo = 'tarjeta' AND archivada = 0").reduce((s, t) => s + deudaTotal(db, t.id), 0),
  };
}

export interface ResumenTarjetas { deuda: number; cuotasFuturas: ReturnType<typeof cuotasFuturas> }

export function resumenTarjetas(db: BaseDatos, hoy: FechaISO): ResumenTarjetas {
  const ids = db.todas<{ id: string }>("SELECT id FROM cuentas WHERE subtipo = 'tarjeta' AND archivada = 0");
  return { deuda: ids.reduce((s, t) => s + deudaTotal(db, t.id), 0), cuotasFuturas: cuotasFuturas(db, hoy) };
}
