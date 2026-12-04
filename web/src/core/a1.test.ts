import { beforeEach, describe, expect, it } from 'vitest';
import type { BaseDatos } from './db';
import { baseDePrueba } from './prueba-db';
import { altaCuenta } from './alta';
import { crearCompromiso, pagarCompromiso, registrarCompraEnCuotas, registrarGasto } from './libro';
import { aportar, crearMeta } from './metas';
import { disponibleReal, proyeccionCierre } from './panel';
import { estimarGastoDiario, guardarUmbralSaldoBajo, proyeccionDiaria, umbralSaldoBajo } from './proyeccion';
import { sumarDias } from './fechas';

const $ = (p: number) => Math.round(p * 100);
const HOY = '2026-12-01';
let db: BaseDatos;
let banco: string;
let visa: string;
beforeEach(async () => {
  db = await baseDePrueba();
  banco = altaCuenta(db, { subtipo: 'banco', nombre: 'Banco', saldo: $(500000) }, '2026-10-01');
  visa = altaCuenta(db, { subtipo: 'tarjeta', nombre: 'Visa', cierreDia: 26, vencimientoDia: 9 }, '2026-10-01');
});

const pago = (nombre: string, importe: number, vence: string, recurrencia: 'mensual' | null = null) =>
  crearCompromiso(db, { nombre, importe: $(importe), vence, categoriaId: 'cat-servicios', cuentaPagoId: banco, recurrencia });
const cobro = (nombre: string, importe: number, vence: string, recurrencia: 'mensual' | null = null) =>
  crearCompromiso(db, { nombre, importe: $(importe), vence, categoriaId: 'cat-ventas', cuentaPagoId: banco, recurrencia, tipo: 'cobro' });
const saldoEl = (p: ReturnType<typeof proyeccionDiaria>, fecha: string) => p.puntos.find((x) => x.fecha === fecha)!.saldo;

describe('A1 · proyección diaria', () => {
  it('sin cobros ni gasto diario, cada día coincide con el disponible real a ese horizonte', () => {
    pago('Luz', 30000, '2026-11-25'); // atrasado: cuenta desde hoy
    pago('Alquiler', 200000, '2026-12-05');
    registrarGasto(db, { fecha: '2026-11-20', importe: $(50000), categoriaId: 'cat-super', cuentaId: visa });
    registrarCompraEnCuotas(db, { fecha: '2026-11-15', importeCuota: $(10000), cuotas: 3, categoriaId: 'cat-hogar', tarjetaId: visa });
    const meta = crearMeta(db, { nombre: 'Viaje', objetivo: $(100000) });
    aportar(db, meta, { fecha: HOY, importe: $(20000) });
    const p = proyeccionDiaria(db, HOY, 60, { gastoDiario: 0 });
    for (const n of [0, 3, 4, 8, 20, 39, 40, 60]) {
      const f = sumarDias(HOY, n);
      expect([n, saldoEl(p, f)]).toEqual([n, disponibleReal(db, HOY, f).disponible]);
    }
    // Resumen del 9/12 (50.000 + cuota 1) y del 9/1 (cuota 2): cada uno paga solo lo que suma.
    expect(p.puntos.find((x) => x.fecha === '2026-12-09')!.movimientos).toEqual([{ titulo: 'Resumen Visa', importe: -$(60000), tipo: 'resumen' }]);
    expect(p.puntos.find((x) => x.fecha === '2027-01-09')!.movimientos).toEqual([{ titulo: 'Resumen Visa', importe: -$(10000), tipo: 'resumen' }]);
  });

  it('el saldo del día N es el de hoy más los eventos hasta N menos el gasto diario por N', () => {
    pago('Alquiler', 200000, '2026-12-05');
    cobro('Cliente', 150000, '2026-12-10');
    const p = proyeccionDiaria(db, HOY, 30, { gastoDiario: $(1000) });
    expect(p.puntos).toHaveLength(31);
    expect(saldoEl(p, HOY)).toBe($(500000));
    expect(saldoEl(p, '2026-12-04')).toBe($(500000 - 3000));
    expect(saldoEl(p, '2026-12-05')).toBe($(500000 - 200000 - 4000));
    expect(saldoEl(p, '2026-12-10')).toBe($(500000 - 200000 + 150000 - 9000));
    expect(p.final).toBe($(500000 - 200000 + 150000 - 30000));
  });

  it('los mensuales se repiten; el cobro atrasado no se cuenta y el pago atrasado sí', () => {
    pago('Internet', 20000, '2026-12-15', 'mensual');
    cobro('Sueldo', 400000, '2026-12-28', 'mensual');
    cobro('Cliente moroso', 90000, '2026-11-20');
    pago('Gas atrasado', 10000, '2026-11-28');
    const p = proyeccionDiaria(db, HOY, 90, { gastoDiario: 0 });
    const todos = p.puntos.flatMap((x) => x.movimientos.map((m) => `${x.fecha} ${m.titulo}`));
    expect(todos).toEqual([
      '2026-12-01 Gas atrasado',
      '2026-12-15 Internet', '2026-12-28 Sueldo',
      '2027-01-15 Internet', '2027-01-28 Sueldo',
      '2027-02-15 Internet', '2027-02-28 Sueldo',
    ]);
  });

  it('detecta el primer día bajo el mínimo (por defecto, quedar en negativo)', () => {
    pago('Alquiler', 300000, '2026-12-05');
    pago('Expensas', 150000, '2026-12-10');
    const p = proyeccionDiaria(db, HOY, 30, { gastoDiario: $(10000) });
    // El 5/12: 500.000 − 300.000 − 4 × 10.000 = 160.000. El 6/12: 150.000. El 10/12: 160.000 − 150.000 − 5 × 10.000 = −40.000.
    expect(umbralSaldoBajo(db)).toBe(0);
    expect(p.primerDiaBajo).toEqual({ fecha: '2026-12-10', saldo: -$(40000) });
    guardarUmbralSaldoBajo(db, $(160000));
    expect(proyeccionDiaria(db, HOY, 30, { gastoDiario: $(10000) }).primerDiaBajo).toEqual({ fecha: '2026-12-06', saldo: $(150000) });
    expect(p.minimo.saldo).toBe(p.final);
  });

  it('sin nada que lo baje, no avisa', () => {
    const p = proyeccionDiaria(db, HOY, 365, { gastoDiario: 0 });
    expect(p.primerDiaBajo).toBeNull();
    expect(p.puntos).toHaveLength(366);
    expect(p.final).toBe($(500000));
  });

  it('pagar un vencimiento lo saca de la proyección y deja el del mes siguiente', () => {
    const id = pago('Internet', 20000, '2026-12-03', 'mensual');
    pagarCompromiso(db, id, { fecha: HOY });
    const p = proyeccionDiaria(db, HOY, 40, { gastoDiario: 0 });
    expect(p.puntos.flatMap((x) => x.movimientos.map((m) => x.fecha))).toEqual(['2027-01-03']);
    expect(p.final).toBe($(500000 - 20000 - 20000));
  });
});

describe('A1 · gasto diario, mínimo y fin de mes', () => {
  it('el gasto diario es lo pagado con cuentas en los últimos 30 días (sin tarjeta ni vencimientos)', () => {
    registrarGasto(db, { fecha: '2026-11-25', importe: $(30000), categoriaId: 'cat-super', cuentaId: banco });
    registrarGasto(db, { fecha: '2026-10-15', importe: $(99000), categoriaId: 'cat-super', cuentaId: banco }); // fuera de los 30 días
    registrarGasto(db, { fecha: '2026-11-26', importe: $(80000), categoriaId: 'cat-ocio', cuentaId: visa }); // tarjeta
    const id = pago('Luz', 45000, '2026-11-28');
    pagarCompromiso(db, id, { fecha: '2026-11-28' }); // vencimiento
    expect(estimarGastoDiario(db, HOY)).toBe($(1000));
  });

  it('con poca historia divide por los días que hay', async () => {
    db = await baseDePrueba();
    const b = altaCuenta(db, { subtipo: 'banco', nombre: 'B', saldo: $(1000) }, '2026-11-22');
    registrarGasto(db, { fecha: '2026-11-25', importe: $(5000), categoriaId: 'cat-super', cuentaId: b });
    expect(estimarGastoDiario(db, HOY)).toBe($(500)); // 10 días, del 22/11 al 1/12
  });

  it('el mínimo se valida y queda en la auditoría', () => {
    expect(() => guardarUmbralSaldoBajo(db, -1)).toThrow();
    guardarUmbralSaldoBajo(db, $(50000));
    expect(umbralSaldoBajo(db)).toBe($(50000));
    expect(db.una<{ n: number }>("SELECT COUNT(*) n FROM auditoria WHERE accion = 'guardar_umbral_saldo_bajo'")!.n).toBe(1);
  });

  it('la proyección de fin de mes es la diaria en su último día, con los cobros esperados', () => {
    registrarGasto(db, { fecha: '2026-11-25', importe: $(30000), categoriaId: 'cat-super', cuentaId: banco });
    pago('Alquiler', 200000, '2026-12-05');
    cobro('Cliente', 100000, '2026-12-20');
    const c = proyeccionCierre(db, HOY);
    const d = proyeccionDiaria(db, HOY, 30);
    expect(c).toMatchObject({ finDeMes: '2026-12-31', diasRestantes: 30, gastoDiario: $(1000), cobros: $(100000), estimado: d.final });
    expect(c.estimado).toBe(c.disponibleFinDeMes + $(100000) - $(30000));
  });
});
