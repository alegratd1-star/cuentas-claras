import { beforeEach, describe, expect, it } from 'vitest';
import type { BaseDatos } from './db';
import { altaCuenta } from './alta';
import { registrarCompraEnCuotas, registrarGasto } from './libro';
import { baseDePrueba } from './prueba-db';
import { estadoPresupuesto, guardarPresupuesto, historialPresupuesto, quitarPresupuesto, sumarMes } from './presupuesto';

const $ = (pesos: number) => Math.round(pesos * 100);
let db: BaseDatos;
let banco: string;
let dolares: string;
let visa: string;
const gasto = (fecha: string, pesos: number, categoriaId = 'cat-super') => registrarGasto(db, { fecha, importe: $(pesos), categoriaId, cuentaId: banco });
const linea = (mes: string, cat = 'cat-super') => estadoPresupuesto(db, mes).lineas.find((l) => l.categoriaId === cat);

beforeEach(async () => {
  db = await baseDePrueba();
  banco = altaCuenta(db, { subtipo: 'banco', nombre: 'Banco', saldo: $(3000000) }, '2026-01-01');
  dolares = altaCuenta(db, { subtipo: 'efectivo', nombre: 'USD', saldo: $(1000), moneda: 'USD' }, '2026-01-01');
  visa = altaCuenta(db, { subtipo: 'tarjeta', nombre: 'Visa', cierreDia: 26, vencimientoDia: 9 }, '2026-01-01');
});

describe('presupuesto del mes', () => {
  it('suma lo gastado en la categoría, incluidos dólares con su cotización y cuotas por el total', () => {
    guardarPresupuesto(db, { categoriaId: 'cat-super', mes: '2026-11', monto: $(200000) });
    gasto('2026-11-03', 50000);
    registrarGasto(db, { fecha: '2026-11-10', importe: $(10), categoriaId: 'cat-super', cuentaId: dolares, cotizacion: $(1200), tipoCotizacion: 'blue' });
    registrarCompraEnCuotas(db, { fecha: '2026-11-15', importeCuota: $(20000), cuotas: 3, categoriaId: 'cat-super', tarjetaId: visa });
    gasto('2026-10-28', 99999); // otro mes: no cuenta
    expect(linea('2026-11')).toMatchObject({ asignado: $(200000), arrastre: 0, gastado: $(50000 + 12000 + 60000), disponible: $(200000 - 122000), porcentaje: 61 });
  });

  it('un mes sin fila hereda el presupuesto anterior; editar un mes no cambia los anteriores', () => {
    guardarPresupuesto(db, { categoriaId: 'cat-super', mes: '2026-09', monto: $(100000) });
    expect(linea('2026-11')?.asignado).toBe($(100000));
    guardarPresupuesto(db, { categoriaId: 'cat-super', mes: '2026-11', monto: $(150000) });
    expect(linea('2026-10')?.asignado).toBe($(100000));
    expect(linea('2026-11')?.asignado).toBe($(150000));
    expect(linea('2026-12')?.asignado).toBe($(150000));
  });

  it('sin acumulación, cada mes arranca de cero', () => {
    guardarPresupuesto(db, { categoriaId: 'cat-super', mes: '2026-09', monto: $(100000) });
    gasto('2026-09-10', 60000);
    expect(linea('2026-10')).toMatchObject({ arrastre: 0, disponible: $(100000) });
  });

  it('con acumulación, lo que sobra pasa al mes siguiente (y lo que falta no, salvo que se elija)', () => {
    guardarPresupuesto(db, { categoriaId: 'cat-super', mes: '2026-09', monto: $(100000), acumula: true });
    gasto('2026-09-10', 60000);   // sobran 40.000
    gasto('2026-10-10', 170000);  // 100.000 + 40.000 − 170.000 = −30.000
    expect(linea('2026-10')).toMatchObject({ arrastre: $(40000), disponible: -$(30000) });
    expect(linea('2026-11')).toMatchObject({ arrastre: 0, disponible: $(100000) }); // el negativo no se arrastra
    guardarPresupuesto(db, { categoriaId: 'cat-super', mes: '2026-09', monto: $(100000), acumula: true, acumulaNegativo: true });
    expect(linea('2026-11')).toMatchObject({ arrastre: -$(30000), disponible: $(70000) });
  });

  it('quitar el presupuesto desde un mes conserva el historial anterior', () => {
    guardarPresupuesto(db, { categoriaId: 'cat-super', mes: '2026-09', monto: $(100000) });
    quitarPresupuesto(db, 'cat-super', '2026-11');
    expect(linea('2026-10')?.asignado).toBe($(100000));
    expect(linea('2026-11')).toBeUndefined();
  });

  it('muestra aparte los gastos de categorías sin presupuesto y los totales', () => {
    guardarPresupuesto(db, { categoriaId: 'cat-super', mes: '2026-11', monto: $(100000) });
    guardarPresupuesto(db, { categoriaId: 'cat-ocio', mes: '2026-11', monto: $(50000) });
    gasto('2026-11-02', 30000);
    gasto('2026-11-03', 8000, 'cat-transporte');
    const e = estadoPresupuesto(db, '2026-11');
    expect(e.totales).toEqual({ asignado: $(150000), arrastre: 0, gastado: $(30000), disponible: $(120000) });
    expect(e.sinPresupuesto.map((s) => [s.categoriaId, s.gastado])).toEqual([['cat-transporte', $(8000)]]);
  });

  it('historial de varios meses y aritmética de meses', () => {
    expect(sumarMes('2026-11', 2)).toBe('2027-01');
    expect(sumarMes('2026-01', -1)).toBe('2025-12');
    guardarPresupuesto(db, { categoriaId: 'cat-super', mes: '2026-10', monto: $(100000) });
    gasto('2026-10-05', 40000);
    gasto('2026-11-05', 90000);
    const h = historialPresupuesto(db, '2026-11', 3);
    expect(h.map((x) => [x.mes, x.asignado, x.gastado])).toEqual([['2026-09', 0, 0], ['2026-10', $(100000), $(40000)], ['2026-11', $(100000), $(90000)]]);
  });

  it('rechaza montos negativos, meses inválidos y categorías que no son de gasto', () => {
    expect(() => guardarPresupuesto(db, { categoriaId: 'cat-super', mes: '2026-11', monto: -1 })).toThrow();
    expect(() => guardarPresupuesto(db, { categoriaId: 'cat-super', mes: '2026-13', monto: 1 })).toThrow();
    expect(() => guardarPresupuesto(db, { categoriaId: 'cat-ventas', mes: '2026-11', monto: 1 })).toThrow(/gastos/);
  });
});
