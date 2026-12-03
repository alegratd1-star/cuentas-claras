import { z } from 'zod';
import type { BaseDatos } from './db';
import { esFechaISO, partes, sumarMeses, type FechaISO } from './fechas';
import { crearCuenta, registrarOperacion, registrarSaldoInicial } from './libro';
import { cierreDelMes } from './tarjetas';

/*
 * Alta de las cuentas propias del usuario, con el saldo con el que arranca.
 * Nunca se piden claves, usuarios de home banking ni números de tarjeta: solo un nombre y montos.
 */

const ICONOS: Record<string, string> = { banco: '🏦', billetera: '📱', efectivo: '💵', inversion: '📈', tarjeta: '💳', prestamo: '🤝' };

/** En una cuenta de banco: caja de ahorro o cuenta corriente. Solo informativo (no cambia ningún cálculo). */
export type TipoCuentaBanco = 'caja_ahorro' | 'cuenta_corriente';
export const NOMBRE_TIPO_CUENTA: Record<TipoCuentaBanco, string> = { caja_ahorro: 'Caja de ahorro', cuenta_corriente: 'Cuenta corriente' };
const centavosOpc = z.number().int().min(0, 'El importe no puede ser negativo').default(0);

const esquemaAlta = z.discriminatedUnion('subtipo', [
  z.object({
    /** inversion: plazo fijo, fondo común o cuenta comitente. Suma al patrimonio, pero no al disponible. */
    subtipo: z.enum(['banco', 'billetera', 'efectivo', 'inversion']),
    nombre: z.string().trim().min(1, 'Poné un nombre, por ejemplo "Banco Nación"'),
    saldo: centavosOpc,
    /** Cuentas y billeteras pueden ser en pesos o en dólares; el saldo va en esa moneda. */
    moneda: z.enum(['ARS', 'USD']).default('ARS'),
    tipoCuenta: z.enum(['caja_ahorro', 'cuenta_corriente']).nullable().default(null),
  }),
  z.object({
    subtipo: z.literal('prestamo'),
    nombre: z.string().trim().min(1, 'Poné un nombre, por ejemplo "Préstamo personal Galicia"'),
    /** Lo que se debe hoy (capital pendiente). */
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
    } else if (d.subtipo === 'prestamo') {
      // Un préstamo es una deuda (pasivo): se paga con "Entre cuentas" y no cuenta como plata disponible.
      id = crearCuenta(db, { nombre: d.nombre, tipo: 'pasivo', subtipo: 'prestamo', icono: ICONOS.prestamo });
      if (d.saldo > 0) registrarSaldoInicial(db, { cuentaId: id, importe: d.saldo, fecha: hoy });
    } else {
      id = crearCuenta(db, { nombre: d.nombre, tipo: 'activo', subtipo: d.subtipo, moneda: d.moneda, icono: d.moneda === 'USD' ? '💵' : ICONOS[d.subtipo] });
      if (d.subtipo === 'banco' && d.tipoCuenta) db.ejecutar('UPDATE cuentas SET tipo_cuenta = ? WHERE id = ?', [d.tipoCuenta, id]);
      if (d.saldo > 0) registrarSaldoInicial(db, { cuentaId: id, importe: d.saldo, fecha: hoy });
    }
  });
  return id;
}

/** Cambia (o quita) si una cuenta de banco es caja de ahorro o cuenta corriente. */
export function guardarTipoCuenta(db: BaseDatos, cuentaId: string, tipo: TipoCuentaBanco | null): void {
  const c = db.una<{ subtipo: string | null }>("SELECT subtipo FROM cuentas WHERE id = ?", [cuentaId]);
  if (!c) throw new Error('No existe esa cuenta');
  if (c.subtipo !== 'banco') throw new Error('Solo las cuentas de banco tienen caja de ahorro o cuenta corriente');
  db.ejecutar('UPDATE cuentas SET tipo_cuenta = ? WHERE id = ?', [tipo, cuentaId]);
}

const esquemaCuotasEnCurso = z.object({
  tarjetaId: z.string().min(1),
  descripcion: z.string().trim().min(1, 'Poné qué compraste, por ejemplo "Heladera"'),
  importeCuota: z.number().int().positive('El valor de la cuota debe ser mayor a 0'),
  cuotas: z.number().int().min(2, 'Las cuotas van de 2 a 72').max(72, 'Las cuotas van de 2 a 72'),
  /** Cuotas que ya aparecieron en resúmenes cerrados (incluida la del último). */
  yaFacturadas: z.number().int().min(0),
}).refine((c) => c.yaFacturadas < c.cuotas, { message: 'Si ya se facturaron todas las cuotas, no queda nada por cargar' });

/**
 * Compra en cuotas hecha ANTES de usar la app. Solo se cargan las cuotas que faltan facturar:
 * las ya facturadas están dentro del saldo del último resumen (o ya se pagaron).
 * No es un gasto nuevo (ya se gastó antes): la contrapartida es "Saldos iniciales".
 */
export function cargarCuotasEnCurso(db: BaseDatos, datos: z.input<typeof esquemaCuotasEnCurso>, hoy: FechaISO): string {
  const c = esquemaCuotasEnCurso.parse(datos);
  const t = db.una<{ nombre: string; cierre_dia: number | null }>("SELECT nombre, cierre_dia FROM cuentas WHERE id = ? AND subtipo = 'tarjeta'", [c.tarjetaId]);
  if (!t?.cierre_dia) throw new Error('Elegí una tarjeta de crédito');
  const restantes = c.cuotas - c.yaFacturadas;
  const total = restantes * c.importeCuota;
  const desde = c.yaFacturadas + 1;
  const descripcion = `${c.descripcion} · cuotas ${desde} a ${c.cuotas} de ${c.cuotas}`;
  const asientos = [{ cuentaId: c.tarjetaId, importe: -total }, { cuentaId: 'pat-saldo-inicial', importe: total }];
  // Lo que falta entra a partir del próximo cierre. Con una sola cuota pendiente alcanza con fecharla hoy.
  if (restantes === 1) return registrarOperacion(db, { fecha: hoy, descripcion, tipo: 'ajuste', asientos });
  const { anio, mes } = partes(ultimoCierre(hoy, t.cierre_dia));
  const s = sumarMeses(anio, mes, 1);
  const primerCierre = cierreDelMes(s.anio, s.mes, t.cierre_dia);
  return registrarOperacion(db, { fecha: hoy, descripcion, tipo: 'ajuste', asientos }, (operacionId) => {
    db.ejecutar('INSERT INTO planes_cuotas(operacion_id,tarjeta_id,cuotas,importe_cuota,primer_cierre) VALUES (?,?,?,?,?)',
      [operacionId, c.tarjetaId, restantes, c.importeCuota, primerCierre]);
  });
}

/**
 * Borra todos los datos propios del dispositivo: cuentas, movimientos, papelera, vencimientos, cotizaciones,
 * presupuestos, reglas, metas, valuaciones y preferencias. Quedan las categorías y el registro de auditoría.
 */
export function reiniciar(db: BaseDatos): void {
  db.transaccion(() => {
    // Primero lo que referencia a cuentas u operaciones, después las tablas referenciadas.
    for (const tabla of [
      'compromisos', 'planes_cuotas', 'asientos', 'operaciones',
      'planes_cuotas_anulados', 'asientos_anulados', 'operaciones_anuladas',
      'tarjeta_ciclos', 'conciliaciones', 'deuda_condiciones', 'avisos_descartados', 'recurrentes_descartados',
      'presupuestos', 'reglas_categoria', 'meta_aportes', 'metas', 'cotizaciones',
      'valuaciones', 'activos_valuados', 'supuestos',
    ]) db.ejecutar(`DELETE FROM ${tabla}`);
    db.ejecutar("DELETE FROM meta WHERE clave IN ('monotributo_categoria', 'dolar_preferido')");
    db.ejecutar("DELETE FROM cuentas WHERE tipo IN ('activo','pasivo')");
    db.ejecutar('INSERT INTO auditoria(cuando, accion, detalle) VALUES (?,?,?)', [new Date().toISOString(), 'reiniciar', '{}']);
  });
}
