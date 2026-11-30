import { z } from 'zod';
import type { BaseDatos } from './db';
import { esFechaISO, partes, sumarMeses, type FechaISO } from './fechas';
import { crearCuenta, registrarOperacion, registrarSaldoInicial } from './libro';
import { cierreDelMes } from './tarjetas';

/*
 * Alta de las cuentas propias del usuario, con el saldo con el que arranca.
 * Nunca se piden claves, usuarios de home banking ni números de tarjeta: solo un nombre y montos.
 */

const ICONOS: Record<string, string> = { banco: '🏦', billetera: '📱', efectivo: '💵', tarjeta: '💳' };
const centavosOpc = z.number().int().min(0, 'El importe no puede ser negativo').default(0);

const esquemaAlta = z.discriminatedUnion('subtipo', [
  z.object({
    subtipo: z.enum(['banco', 'billetera', 'efectivo']),
    nombre: z.string().trim().min(1, 'Poné un nombre, por ejemplo "Banco Nación"'),
    saldo: centavosOpc,
  }),
  z.object({
    subtipo: z.literal('tarjeta'),
    nombre: z.string().trim().min(1, 'Poné un nombre, por ejemplo "Visa Galicia"'),
    cierreDia: z.number({ message: 'Falta el día de cierre' }).int().min(1, 'Día de cierre entre 1 y 31').max(31, 'Día de cierre entre 1 y 31'),
    vencimientoDia: z.number({ message: 'Falta el día de vencimiento' }).int().min(1, 'Día de vencimiento entre 1 y 31').max(31, 'Día de vencimiento entre 1 y 31'),
    /** Lo que falta pagar del último resumen que ya cerró. */
    saldoResumen: centavosOpc,
    /** Compras hechas después de ese cierre (entran en el próximo resumen). */
    consumosDesdeCierre: centavosOpc,
  }),
]);

export type DatosAlta = z.input<typeof esquemaAlta>;

/** El último cierre de la tarjeta que ya ocurrió (hoy incluido). */
export function ultimoCierre(hoy: FechaISO, cierreDia: number): FechaISO {
  const { anio, mes } = partes(hoy);
  const esteMes = cierreDelMes(anio, mes, cierreDia);
  if (esteMes <= hoy) return esteMes;
  const a = sumarMeses(anio, mes, -1);
  return cierreDelMes(a.anio, a.mes, cierreDia);
}

export function altaCuenta(db: BaseDatos, datos: DatosAlta, hoy: FechaISO): string {
  if (!esFechaISO(hoy)) throw new Error('Fecha inválida');
  const d = esquemaAlta.parse(datos);
  let id = '';
  db.transaccion(() => {
    if (d.subtipo === 'tarjeta') {
      id = crearCuenta(db, { nombre: d.nombre, tipo: 'pasivo', subtipo: 'tarjeta', cierre_dia: d.cierreDia, vencimiento_dia: d.vencimientoDia, icono: ICONOS.tarjeta });
      // El saldo del resumen cerrado se fecha en ese cierre: así entra en ese resumen y en su vencimiento.
      if (d.saldoResumen > 0) {
        registrarOperacion(db, {
          fecha: ultimoCierre(hoy, d.cierreDia), descripcion: `Saldo del último resumen · ${d.nombre}`, tipo: 'ajuste',
          asientos: [{ cuentaId: id, importe: -d.saldoResumen }, { cuentaId: 'pat-saldo-inicial', importe: d.saldoResumen }],
        });
      }
      if (d.consumosDesdeCierre > 0) {
        registrarOperacion(db, {
          fecha: hoy, descripcion: `Consumos desde el último cierre · ${d.nombre}`, tipo: 'ajuste',
          asientos: [{ cuentaId: id, importe: -d.consumosDesdeCierre }, { cuentaId: 'pat-saldo-inicial', importe: d.consumosDesdeCierre }],
        });
      }
    } else {
      id = crearCuenta(db, { nombre: d.nombre, tipo: 'activo', subtipo: d.subtipo, icono: ICONOS[d.subtipo] });
      if (d.saldo > 0) registrarSaldoInicial(db, { cuentaId: id, importe: d.saldo, fecha: hoy });
    }
  });
  return id;
}

/** Borra todos los datos propios del dispositivo (cuentas, movimientos, vencimientos). Las categorías quedan. */
export function reiniciar(db: BaseDatos): void {
  db.transaccion(() => {
    db.ejecutar('DELETE FROM compromisos');
    db.ejecutar('DELETE FROM planes_cuotas');
    db.ejecutar('DELETE FROM asientos');
    db.ejecutar('DELETE FROM operaciones');
    db.ejecutar("DELETE FROM cuentas WHERE tipo IN ('activo','pasivo')");
    db.ejecutar('INSERT INTO auditoria(cuando, accion, detalle) VALUES (?,?,?)', [new Date().toISOString(), 'reiniciar', '{}']);
  });
}
