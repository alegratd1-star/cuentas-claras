import type { BaseDatos } from './db';
import type { FechaISO } from './fechas';
import { movimientos } from './panel';

const TIPOS: Record<string, string> = {
  gasto: 'Gasto', ingreso: 'Ingreso', transferencia: 'Entre cuentas', pago_tarjeta: 'Pago de tarjeta',
  compra_cuotas: 'Compra en cuotas', ajuste: 'Saldo inicial', cambio: 'Cambio de moneda',
};

/** Campo CSV: entre comillas si tiene separador, comillas o saltos de línea. */
function campo(v: string): string {
  return /[;"\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

/** Importe con coma decimal (formato que Excel en español reconoce como número). */
function numero(centavos: number): string {
  const s = (Math.abs(centavos) / 100).toFixed(2).replace('.', ',');
  return centavos < 0 ? `-${s}` : s;
}

/**
 * Movimientos entre dos fechas como CSV separado por punto y coma (Excel en español lo abre directo).
 * Los gastos van en negativo, los ingresos en positivo y los movimientos entre cuentas sin signo.
 * El importe va en su moneda original; Moneda y Cotización van al final para no cambiar el orden anterior.
 */
export function movimientosCSV(db: BaseDatos, desde: FechaISO, hasta: FechaISO): string {
  const filas = movimientos(db, 1_000_000).filter((m) => m.fecha >= desde && m.fecha <= hasta).reverse();
  const neutro = new Set(['transferencia', 'pago_tarjeta', 'ajuste', 'cambio']);
  const lineas = [['Fecha', 'Tipo', 'Detalle', 'Categoría', 'Cuenta', 'Importe', 'Cuotas', 'Moneda', 'Cotización', 'Referencia'].join(';')];
  for (const m of filas) {
    const [a, mes, d] = m.fecha.split('-');
    lineas.push([
      `${d}/${mes}/${a}`, TIPOS[m.tipo] ?? m.tipo, m.descripcion, m.categoria ?? '', m.cuenta ?? '',
      numero(neutro.has(m.tipo) ? Math.abs(m.importe ?? 0) : m.importe ?? 0), m.cuotas ?? '',
      m.moneda ?? 'ARS', m.cotizacion ? numero(m.cotizacion) : '', m.referencia ?? '',
    ].map((v) => campo(String(v))).join(';'));
  }
  return lineas.join('\r\n') + '\r\n';
}
