// Datos ficticios de ejemplo para mostrar la app y para las pruebas automáticas.
import type { BaseDatos } from './db';
import { crearCompromiso, crearCuenta, registrarCompraEnCuotas, registrarGasto, registrarSaldoInicial, registrarTransferencia } from './libro';

const $ = (pesos: number) => Math.round(pesos * 100);

/**
 * El mismo escenario ficticio del prototipo aprobado (27/11/2026):
 * saldos $837.400; vencen alquiler $230.000 (1/12), internet $18.900 (3/12) y resumen Visa $268.450 (9/12).
 * Disponible real hasta el 10/12 = $320.050.
 */
export function cargarEjemplo(db: BaseDatos) {
  crearCuenta(db, { id: 'galicia', nombre: 'Caja de ahorro Galicia', tipo: 'activo', subtipo: 'banco' });
  crearCuenta(db, { id: 'mp', nombre: 'Mercado Pago', tipo: 'activo', subtipo: 'billetera' });
  crearCuenta(db, { id: 'efectivo', nombre: 'Efectivo', tipo: 'activo', subtipo: 'efectivo' });
  crearCuenta(db, { id: 'visa', nombre: 'Visa Galicia', tipo: 'pasivo', subtipo: 'tarjeta', cierre_dia: 26, vencimiento_dia: 9 });
  crearCuenta(db, { id: 'master', nombre: 'Mastercard BBVA', tipo: 'pasivo', subtipo: 'tarjeta', cierre_dia: 30, vencimiento_dia: 12 });

  registrarSaldoInicial(db, { cuentaId: 'galicia', importe: $(770000), fecha: '2026-06-30' });
  registrarSaldoInicial(db, { cuentaId: 'mp', importe: $(241400), fecha: '2026-06-30' });
  registrarSaldoInicial(db, { cuentaId: 'efectivo', importe: $(32000), fecha: '2026-06-30' });

  // Visa: dos planes en cuotas y consumos del período 27/10–26/11.
  registrarCompraEnCuotas(db, { fecha: '2026-07-10', importeCuota: $(15000), cuotas: 12, categoriaId: 'cat-educacion', tarjetaId: 'visa', descripcion: 'Curso de inglés' });
  registrarCompraEnCuotas(db, { fecha: '2026-09-15', importeCuota: $(45000), cuotas: 6, categoriaId: 'cat-hogar', tarjetaId: 'visa', descripcion: 'Heladera · Frávega' });
  registrarTransferencia(db, { fecha: '2026-11-05', importe: $(150000), desdeId: 'galicia', haciaId: 'visa' }); // paga todo lo cerrado al 26/10
  registrarGasto(db, { fecha: '2026-11-03', importe: $(30130), categoriaId: 'cat-salud', cuentaId: 'visa', descripcion: 'Farmacity' });
  registrarGasto(db, { fecha: '2026-11-12', importe: $(48320), categoriaId: 'cat-super', cuentaId: 'visa', descripcion: 'Coto' });
  registrarGasto(db, { fecha: '2026-11-20', importe: $(130000), categoriaId: 'cat-transporte', cuentaId: 'visa', descripcion: 'Service del auto' });

  // Mastercard: zapatillas en 3 cuotas, dos resúmenes ya pagados desde Mercado Pago.
  registrarCompraEnCuotas(db, { fecha: '2026-09-20', importeCuota: $(28000), cuotas: 3, categoriaId: 'cat-otros-gastos', tarjetaId: 'master', descripcion: 'Zapatillas' });
  registrarTransferencia(db, { fecha: '2026-10-10', importe: $(28000), desdeId: 'mp', haciaId: 'master' });
  registrarTransferencia(db, { fecha: '2026-11-10', importe: $(28000), desdeId: 'mp', haciaId: 'master' });

  crearCompromiso(db, { nombre: 'Alquiler', importe: $(230000), vence: '2026-12-01', categoriaId: 'cat-vivienda', cuentaPagoId: 'galicia', recurrencia: 'mensual', icono: '🏠' });
  crearCompromiso(db, { nombre: 'Internet', importe: $(18900), vence: '2026-12-03', categoriaId: 'cat-servicios', cuentaPagoId: 'galicia', recurrencia: 'mensual', icono: '🌐' });
  crearCompromiso(db, { nombre: 'Monotributo', importe: $(42300), vence: '2026-12-22', categoriaId: 'cat-impuestos', cuentaPagoId: 'galicia', recurrencia: 'mensual', icono: '🧾' });
}
