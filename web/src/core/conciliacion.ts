import { z } from 'zod';
import type { BaseDatos } from './db';
import { esFechaISO, type FechaISO } from './fechas';
import { auditar, ErrorContable, obtenerCuenta, registrarOperacion, type Moneda } from './libro';

/*
 * Conciliar: la persona mira el saldo real (home banking, billetera, resumen) y lo compara con el de la app.
 * Si hay diferencia, se registra un AJUSTE visible contra "Diferencias de conciliación" (patrimonio: no es
 * gasto ni ingreso), con la fecha de la conciliación. Si no hay diferencia, solo queda constancia.
 */

export const CUENTA_DIFERENCIAS = 'pat-diferencias';

/** Saldo de la cuenta al cierre del día `fecha`, como lo muestra la app (en tarjetas y deudas: lo que se debe). */
export function saldoAl(db: BaseDatos, cuentaId: string, fecha: FechaISO): number {
  const c = obtenerCuenta(db, cuentaId);
  const suma = db.una<{ s: number | null }>(
    'SELECT SUM(a.importe) AS s FROM asientos a JOIN operaciones o ON o.id = a.operacion_id WHERE a.cuenta_id = ? AND o.fecha <= ?', [cuentaId, fecha])?.s ?? 0;
  return c.tipo === 'pasivo' ? 0 - suma : suma;
}

const esquema = z.object({
  cuentaId: z.string().min(1),
  fecha: z.string().refine(esFechaISO, 'Fecha inválida'),
  /** Centavos, en la moneda de la cuenta y con el mismo criterio que la app (en tarjetas, lo que se debe). Puede ser negativo (descubierto). */
  saldoDeclarado: z.number().int('El saldo debe estar en centavos enteros'),
});

export interface ResultadoConciliacion { id: string; saldoApp: number; diferencia: number; operacionAjusteId: string | null }

export function conciliarSaldo(db: BaseDatos, datos: z.input<typeof esquema>): ResultadoConciliacion {
  const d = esquema.parse(datos);
  const cuenta = obtenerCuenta(db, d.cuentaId);
  if (cuenta.tipo !== 'activo' && cuenta.tipo !== 'pasivo') throw new ErrorContable('Solo se concilian cuentas, billeteras y tarjetas');
  if (cuenta.archivada) throw new ErrorContable('La cuenta está archivada');
  const id = crypto.randomUUID();
  let resultado!: ResultadoConciliacion;
  db.transaccion(() => {
    const saldoApp = saldoAl(db, cuenta.id, d.fecha);
    const diferencia = d.saldoDeclarado - saldoApp;
    let operacionAjusteId: string | null = null;
    if (diferencia !== 0) {
      // En pasivos el saldo mostrado es el opuesto de la suma de asientos.
      const enCuenta = cuenta.tipo === 'pasivo' ? -diferencia : diferencia;
      operacionAjusteId = registrarOperacion(db, {
        fecha: d.fecha, descripcion: `Ajuste por conciliación · ${cuenta.nombre}`, tipo: 'ajuste',
        asientos: [{ cuentaId: cuenta.id, importe: enCuenta }, { cuentaId: CUENTA_DIFERENCIAS, importe: -enCuenta, moneda: cuenta.moneda }],
      });
    }
    db.ejecutar('INSERT INTO conciliaciones(id, cuenta_id, fecha, saldo_declarado, saldo_app, diferencia, operacion_ajuste_id, creada_en) VALUES (?,?,?,?,?,?,?,?)',
      [id, cuenta.id, d.fecha, d.saldoDeclarado, saldoApp, diferencia, operacionAjusteId, new Date().toISOString()]);
    auditar(db, 'conciliar_saldo', { id, cuenta: cuenta.id, fecha: d.fecha, saldoDeclarado: d.saldoDeclarado, saldoApp, diferencia, operacionAjusteId });
    resultado = { id, saldoApp, diferencia, operacionAjusteId };
  });
  return resultado;
}

export interface Conciliacion {
  id: string; fecha: FechaISO; saldoDeclarado: number; saldoApp: number; diferencia: number; moneda: Moneda;
  /** El ajuste se anuló después (está en la papelera): la diferencia volvió a quedar abierta. */
  ajusteAnulado: boolean;
}

/** Historial de conciliaciones de una cuenta, la más reciente primero. */
export function conciliaciones(db: BaseDatos, cuentaId: string): Conciliacion[] {
  return db.todas<Omit<Conciliacion, 'ajusteAnulado'> & { ajusteAnulado: number }>(
    `SELECT k.id, k.fecha, k.saldo_declarado AS saldoDeclarado, k.saldo_app AS saldoApp, k.diferencia, c.moneda,
            (k.operacion_ajuste_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM operaciones o WHERE o.id = k.operacion_ajuste_id)) AS ajusteAnulado
       FROM conciliaciones k JOIN cuentas c ON c.id = k.cuenta_id WHERE k.cuenta_id = ? ORDER BY k.fecha DESC, k.creada_en DESC`, [cuentaId])
    .map((k) => ({ ...k, ajusteAnulado: !!k.ajusteAnulado }));
}

/** Fecha de la última conciliación de cada cuenta (para mostrar "conciliada al …"). */
export function ultimasConciliaciones(db: BaseDatos): Record<string, FechaISO> {
  return Object.fromEntries(db.todas<{ cuenta_id: string; fecha: string }>('SELECT cuenta_id, MAX(fecha) AS fecha FROM conciliaciones GROUP BY cuenta_id').map((f) => [f.cuenta_id, f.fecha]));
}
