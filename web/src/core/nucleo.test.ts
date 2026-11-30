import { beforeEach, describe, expect, it } from 'vitest';
import type { BaseDatos } from './db';
import {
  anularOperacion, crearCompromiso, crearCuenta, ErrorContable, pagarCompromiso, registrarCompraEnCuotas,
  registrarGasto, registrarOperacion, registrarSaldoInicial, registrarTransferencia,
} from './libro';
import { compromisosPendientes, disponibleReal, gastosPorCategoria, movimientos, resumenTarjetas, saldosPorCuenta } from './panel';
import { baseDePrueba } from './prueba-db';
import { cargarEjemplo } from './ejemplo';
import { aPagarHasta, cierreParaFecha, resumen, vencimientoDeCierre } from './tarjetas';

const $ = (pesos: number) => Math.round(pesos * 100); // pesos → centavos
const sumaGlobal = (db: BaseDatos) => db.una<{ s: number | null }>('SELECT SUM(importe) AS s FROM asientos')?.s ?? 0;
const cuantasOps = (db: BaseDatos) => db.una<{ n: number }>('SELECT COUNT(*) AS n FROM operaciones')!.n;

let db: BaseDatos;
beforeEach(async () => { db = await baseDePrueba(); });

describe('reglas de fechas de tarjeta', () => {
  it('una compra el mismo día del cierre entra en ese resumen', () => {
    expect(cierreParaFecha('2026-11-26', 26)).toBe('2026-11-26');
    expect(cierreParaFecha('2026-11-27', 26)).toBe('2026-12-26');
  });
  it('un cierre el día 31 en febrero cae el último día del mes', () => {
    expect(cierreParaFecha('2027-02-10', 31)).toBe('2027-02-28');
  });
  it('el vencimiento es el mes siguiente si su día es menor que el de cierre', () => {
    expect(vencimientoDeCierre('2026-11-26', 26, 9)).toBe('2026-12-09');
    expect(vencimientoDeCierre('2026-12-26', 26, 9)).toBe('2027-01-09');
    expect(vencimientoDeCierre('2026-11-05', 5, 20)).toBe('2026-11-20');
  });
});

describe('partida doble', () => {
  beforeEach(() => cargarEjemplo(db));

  it('toda la base suma 0', () => {
    expect(sumaGlobal(db)).toBe(0);
  });

  it('rechaza una operación desbalanceada y no deja nada grabado', () => {
    const antes = cuantasOps(db);
    expect(() => registrarOperacion(db, {
      fecha: '2026-11-27', descripcion: 'mal', tipo: 'gasto',
      asientos: [{ cuentaId: 'cat-transporte', importe: $(18900) }, { cuentaId: 'galicia', importe: -$(18000) }],
    })).toThrow(ErrorContable);
    expect(cuantasOps(db)).toBe(antes);
    expect(sumaGlobal(db)).toBe(0);
  });

  it('rechaza importes con decimales de centavo y cuentas que no existen', () => {
    expect(() => registrarGasto(db, { fecha: '2026-11-27', importe: 1890.5, categoriaId: 'cat-transporte', cuentaId: 'galicia' })).toThrow();
    expect(() => registrarGasto(db, { fecha: '2026-11-27', importe: 100, categoriaId: 'cat-transporte', cuentaId: 'no-existe' })).toThrow(ErrorContable);
    expect(() => registrarGasto(db, { fecha: '2026-11-31', importe: 100, categoriaId: 'cat-transporte', cuentaId: 'galicia' })).toThrow();
  });

  it('un pago de tarjeta es movimiento entre cuentas propias, no gasto', () => {
    const noviembre = gastosPorCategoria(db, '2026-11-01', '2026-11-30');
    const total = noviembre.reduce((s, c) => s + c.total, 0);
    expect(total).toBe($(30130 + 48320 + 130000));
  });

  it('una compra en cuotas es un solo gasto por el total', () => {
    const septiembre = gastosPorCategoria(db, '2026-09-01', '2026-09-30');
    expect(septiembre.find((c) => c.id === 'cat-hogar')?.total).toBe($(270000));
    expect(septiembre.find((c) => c.id === 'cat-hogar')?.movimientos).toBe(1);
  });
});

describe('tarjetas y cuotas', () => {
  beforeEach(() => cargarEjemplo(db));

  it('el resumen Visa que cerró el 26/11 vence el 9/12 y suma consumos + cuotas del mes', () => {
    const r = resumen(db, 'visa', '2026-11-26', '2026-11-27');
    expect(r.vence).toBe('2026-12-09');
    expect(r.importe).toBe($(268450)); // 208.450 de consumos + 45.000 (heladera 3/6) + 15.000 (curso 5/12)
  });

  it('un pago parcial después del cierre reduce lo pendiente', () => {
    registrarTransferencia(db, { fecha: '2026-12-01', importe: $(100000), desdeId: 'galicia', haciaId: 'visa' });
    expect(resumen(db, 'visa', '2026-11-26', '2026-12-02').importe).toBe($(168450));
  });

  it('una tarjeta con los resúmenes pagados no suma nada a pagar', () => {
    expect(aPagarHasta(db, 'master', '2026-11-27', '2026-12-10')).toBeNull();
  });

  it('deuda total incluye las cuotas que todavía no entraron en ningún resumen', () => {
    const t = resumenTarjetas(db, '2026-11-27');
    expect(t.deuda).toBe($(508450 + 28000));
    expect(t.cuotasFuturas).toHaveLength(3 + 7 + 1); // heladera 4–6, curso 6–12, zapatillas 3
    expect(t.cuotasFuturas[0]).toMatchObject({ descripcion: 'Zapatillas', numero: 3, de: 3, vence: '2026-12-12' });
  });
});

describe('disponible real', () => {
  beforeEach(() => cargarEjemplo(db));

  it('coincide al centavo con el prototipo aprobado', () => {
    const d = disponibleReal(db, '2026-11-27', '2026-12-10');
    expect(d.totalSaldos).toBe($(837400));
    expect(d.compromisos.map((c) => c.nombre)).toEqual(['Alquiler', 'Internet']);
    expect(d.tarjetas.map((t) => [t.nombre, t.importe])).toEqual([['Visa Galicia', $(268450)]]);
    expect(d.disponible).toBe($(320050));
  });

  it('pagar el alquiler no cambia el disponible y crea el vencimiento del mes siguiente', () => {
    const c = compromisosPendientes(db).find((x) => x.nombre === 'Alquiler')!;
    const opId = pagarCompromiso(db, c.id, { fecha: '2026-11-28' });
    expect(disponibleReal(db, '2026-11-28', '2026-12-10').disponible).toBe($(320050));
    expect(compromisosPendientes(db).filter((x) => x.nombre === 'Alquiler').map((x) => x.vence)).toEqual(['2027-01-01']);
    expect(saldosPorCuenta(db).find((s) => s.id === 'galicia')?.saldo).toBe($(620000 - 230000));

    // Anular el pago deja el vencimiento pendiente otra vez y quita el del mes siguiente que había generado.
    anularOperacion(db, opId);
    expect(compromisosPendientes(db).filter((x) => x.nombre === 'Alquiler').map((x) => x.vence)).toEqual(['2026-12-01']);
    expect(sumaGlobal(db)).toBe(0);
  });
});

describe('movimientos', () => {
  it('muestra cada operación una vez, con el importe desde el bolsillo del usuario', () => {
    cargarEjemplo(db);
    const m = movimientos(db, 100);
    const coto = m.find((x) => x.descripcion === 'Coto')!;
    expect(coto.importe).toBe(-$(48320));
    expect(coto.categoria).toBe('Súper y almacén');
    const pago = m.find((x) => x.tipo === 'pago_tarjeta' && x.fecha === '2026-11-05')!;
    expect(pago.cuenta).toBe('Caja de ahorro Galicia → Visa Galicia');
    expect(m.find((x) => x.descripcion === 'Heladera · Frávega')?.cuotas).toBe('6 cuotas');
  });
});
