import type { BaseDatos } from './db';
import { armar, partes, sumarDias, sumarMeses, type FechaISO } from './fechas';
import { auditar, ErrorContable } from './libro';
import { apartadoEnMetas } from './metas';
import { saldosPorCuenta } from './panel';
import { calendarioTarjeta, resumen } from './tarjetas';

/*
 * A1 · Proyección diaria del saldo (en pesos). Solo calcula, no graba nada.
 *
 *   saldo del día N = plata libre hoy (cuentas líquidas en pesos − apartado para metas)
 *                     − vencimientos y resúmenes de tarjeta hasta N (los atrasados cuentan hoy)
 *                     + cobros esperados hasta N (los atrasados NO se cuentan: puede que no lleguen)
 *                     − gasto diario estimado × N
 *
 * Sin cobros ni gasto diario, el saldo del día N es exactamente el disponible real con horizonte N.
 * Los vencimientos y cobros mensuales se repiten en los meses siguientes, igual que los generaría la app al pagarlos.
 * Los resúmenes de tarjeta futuros usan lo ya cargado (compras y cuotas); compras con tarjeta que todavía
 * no hiciste no están, por eso es una estimación.
 */

/** Cuántos días hacia atrás se miran para estimar el gasto de cada día. */
export const DIAS_GASTO_DIARIO = 30;
const CLAVE_UMBRAL = 'umbral_saldo_bajo';

export interface MovimientoProyectado { titulo: string; importe: number; tipo: 'pago' | 'cobro' | 'resumen' }
export interface PuntoProyeccion { fecha: FechaISO; saldo: number; movimientos: MovimientoProyectado[] }

export interface ProyeccionDiaria {
  hoy: FechaISO;
  hasta: FechaISO;
  /** Saldos líquidos en pesos hoy. */
  saldos: number;
  apartadoMetas: number;
  gastoDiario: number;
  umbral: number;
  puntos: PuntoProyeccion[];
  /** Primer día en que el saldo queda por debajo del umbral, si pasa. */
  primerDiaBajo: { fecha: FechaISO; saldo: number } | null;
  minimo: { fecha: FechaISO; saldo: number };
  final: number;
}

/**
 * Gasto de todos los días: lo pagado con tus cuentas en pesos en los últimos 30 días (sin vencimientos, que ya se
 * proyectan aparte, ni tarjeta, que se paga con el resumen), dividido por los días. Si la app tiene menos historia,
 * se divide por los días que hay.
 */
export function estimarGastoDiario(db: BaseDatos, hoy: FechaISO): number {
  const primera = db.una<{ f: string | null }>('SELECT MIN(fecha) AS f FROM operaciones WHERE fecha <= ?', [hoy])?.f;
  if (!primera) return 0;
  const desde = sumarDias(hoy, -(DIAS_GASTO_DIARIO - 1));
  const inicio = primera > desde ? primera : desde;
  const dias = Math.round((Date.parse(hoy) - Date.parse(inicio)) / 86_400_000) + 1;
  const gastado = db.una<{ s: number | null }>(
    `SELECT SUM(-a.importe) AS s FROM operaciones o JOIN asientos a ON a.operacion_id = o.id JOIN cuentas c ON c.id = a.cuenta_id
      WHERE o.tipo = 'gasto' AND o.origen <> 'compromiso' AND c.tipo = 'activo' AND a.moneda = 'ARS' AND o.fecha BETWEEN ? AND ?`,
    [inicio, hoy])?.s ?? 0;
  return Math.max(0, Math.round(gastado / dias));
}

/** Saldo por debajo del cual la app avisa (centavos). Por defecto, 0: avisa si te quedarías en negativo. */
export function umbralSaldoBajo(db: BaseDatos): number {
  const v = Number(db.una<{ valor: string }>('SELECT valor FROM meta WHERE clave = ?', [CLAVE_UMBRAL])?.valor ?? 0);
  return Number.isFinite(v) ? v : 0;
}

export function guardarUmbralSaldoBajo(db: BaseDatos, centavos: number): void {
  if (!Number.isInteger(centavos) || centavos < 0) throw new ErrorContable('El mínimo tiene que ser un importe de 0 o más');
  db.ejecutar('INSERT OR REPLACE INTO meta(clave, valor) VALUES (?, ?)', [CLAVE_UMBRAL, String(centavos)]);
  auditar(db, 'guardar_umbral_saldo_bajo', { centavos });
}

/** Mismo día del mes siguiente, como lo agenda la app al pagar un vencimiento mensual. */
const siguiente = (f: FechaISO) => { const p = partes(f); return armar(p.anio, p.mes + 1, p.dia); };

export function proyeccionDiaria(db: BaseDatos, hoy: FechaISO, dias: number, opciones: { gastoDiario?: number; extras?: { fecha: FechaISO; importe: number; titulo: string; tipo: MovimientoProyectado['tipo'] }[] } = {}): ProyeccionDiaria {
  if (!Number.isInteger(dias) || dias < 1 || dias > 400) throw new ErrorContable('La proyección va de 1 a 400 días');
  const hasta = sumarDias(hoy, dias);
  const porDia = new Map<FechaISO, MovimientoProyectado[]>();
  const agregar = (fecha: FechaISO, m: MovimientoProyectado) => {
    const f = fecha < hoy ? hoy : fecha;
    porDia.set(f, [...(porDia.get(f) ?? []), m]);
  };
  // Movimientos hipotéticos (por ejemplo, simular una compra sin grabarla).
  for (const e of opciones.extras ?? []) if (e.fecha <= hasta) agregar(e.fecha, { titulo: e.titulo, importe: e.importe, tipo: e.tipo });

  // Vencimientos y cobros esperados en pesos, con sus repeticiones mensuales.
  const compromisos = db.todas<{ nombre: string; importe: number; vence: string; recurrencia: string | null; tipo: 'pago' | 'cobro' }>(
    "SELECT nombre, importe, vence, recurrencia, tipo FROM compromisos WHERE estado = 'pendiente' AND moneda = 'ARS' AND vence <= ? ORDER BY vence", [hasta]);
  for (const c of compromisos) {
    for (let f = c.vence; f <= hasta; f = siguiente(f)) {
      if (c.tipo === 'cobro') { if (f >= hoy) agregar(f, { titulo: c.nombre, importe: c.importe, tipo: 'cobro' }); }
      else agregar(f, { titulo: c.nombre, importe: -c.importe, tipo: 'pago' });
      if (c.recurrencia !== 'mensual') break;
    }
  }

  // Resúmenes de tarjeta en pesos: cada uno paga lo que suma respecto del anterior (el cálculo es acumulado).
  const tarjetas = db.todas<{ id: string; nombre: string }>("SELECT id, nombre FROM cuentas WHERE subtipo = 'tarjeta' AND archivada = 0 AND moneda = 'ARS' ORDER BY nombre");
  const { anio, mes } = partes(hoy);
  for (const t of tarjetas) {
    const cal = calendarioTarjeta(db, t.id);
    let acumulado = 0;
    for (let k = -2; k <= Math.ceil(dias / 28) + 2; k++) {
      const m = sumarMeses(anio, mes, k);
      const cierre = cal.cierreDelMes(m.anio, m.mes);
      const vence = cal.vencimiento(cierre);
      if (vence > hasta) break;
      const r = resumen(db, t.id, cierre, hoy).importe;
      const parte = Math.max(0, r - acumulado);
      acumulado = Math.max(acumulado, r);
      if (parte > 0) agregar(vence, { titulo: `Resumen ${t.nombre}`, importe: -parte, tipo: 'resumen' });
    }
  }

  const saldos = saldosPorCuenta(db, hoy)
    .filter((c) => c.tipo === 'activo' && c.moneda === 'ARS' && ['banco', 'billetera', 'efectivo'].includes(c.subtipo ?? ''))
    .reduce((s, c) => s + c.saldo, 0);
  const apartado = apartadoEnMetas(db).ARS;
  const gastoDiario = opciones.gastoDiario ?? estimarGastoDiario(db, hoy);
  const umbral = umbralSaldoBajo(db);

  const puntos: PuntoProyeccion[] = [];
  let saldo = saldos - apartado;
  for (let i = 0; i <= dias; i++) {
    const fecha = sumarDias(hoy, i);
    const movimientos = porDia.get(fecha) ?? [];
    saldo += movimientos.reduce((s, m) => s + m.importe, 0) - (i > 0 ? gastoDiario : 0);
    puntos.push({ fecha, saldo, movimientos });
  }
  const bajo = puntos.find((p) => p.saldo < umbral);
  const minimo = puntos.reduce((a, p) => (p.saldo < a.saldo ? p : a), puntos[0]);
  return {
    hoy, hasta, saldos, apartadoMetas: apartado, gastoDiario, umbral, puntos,
    primerDiaBajo: bajo ? { fecha: bajo.fecha, saldo: bajo.saldo } : null,
    minimo: { fecha: minimo.fecha, saldo: minimo.saldo }, final: saldo,
  };
}
