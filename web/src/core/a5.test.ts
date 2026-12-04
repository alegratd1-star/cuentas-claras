import { beforeEach, describe, expect, it } from 'vitest';
import type { BaseDatos } from './db';
import { baseDePrueba } from './prueba-db';
import { altaCuenta } from './alta';
import { registrarCompraEnCuotas, registrarGasto } from './libro';
import { condicionesVigentes, deudasActuales, guardarCondiciones, planDeudas } from './deudas';

const $ = (p: number) => Math.round(p * 100);
const HOY = '2026-12-01';
let db: BaseDatos;
let banco: string;
beforeEach(async () => {
  db = await baseDePrueba();
  banco = altaCuenta(db, { subtipo: 'banco', nombre: 'Banco', saldo: $(500000) }, '2026-10-01');
});

const prestamo = (nombre: string, saldo: number) => altaCuenta(db, { subtipo: 'prestamo', nombre, saldo: $(saldo) }, '2026-10-01');
const condiciones = (cuentaId: string, tnaPct: number, extra: { pagoMinimoPct?: number | null; pagoFijo?: number | null } = {}) =>
  guardarCondiciones(db, { cuentaId, desde: '2026-01-01', tasaNominalAnual: tnaPct * 100, pagoMinimoPct: extra.pagoMinimoPct ?? null, pagoFijo: extra.pagoFijo ?? null });

describe('A5 · plan para salir de deudas', () => {
  it('la fecha libre de deudas y el interés coinciden con un cálculo de control', () => {
    const p = prestamo('Préstamo', 100000);
    condiciones(p, 120); // 10 % por mes
    const r = planDeudas(db, HOY, { presupuesto: $(30000), estrategia: 'avalancha' }).plan!;
    // Mes 0: 100.000 − 30.000 = 70.000 · mes 1: +7.000 → 47.000 · mes 2: +4.700 → 21.700 · mes 3: +2.170 = 23.870, se cancela.
    expect(r).toMatchObject({ meses: 4, fechaLibre: '2027-03-01', interes: $(7000 + 4700 + 2170), faltaParaMinimos: 0 });
    expect(r.orden).toEqual([{ id: p, nombre: 'Préstamo', mes: 3, fecha: '2027-03-01' }]);
  });

  it('avalancha paga primero la más cara; bola de nieve, la más chica', () => {
    const cara = prestamo('Cara', 300000);
    const chica = prestamo('Chica', 50000);
    condiciones(cara, 100);
    condiciones(chica, 40);
    const av = planDeudas(db, HOY, { presupuesto: $(60000), estrategia: 'avalancha' });
    const bo = planDeudas(db, HOY, { presupuesto: $(60000), estrategia: 'bola' });
    expect(av.plan!.orden.map((o) => o.nombre)).toEqual(['Cara', 'Chica']);
    expect(bo.plan!.orden.map((o) => o.nombre)).toEqual(['Chica', 'Cara']);
    expect(av.plan!.interes).toBeLessThan(bo.plan!.interes);
    // Cada plan trae el otro para comparar.
    expect(av.otra).toEqual(bo.plan);
  });

  it('sin tasa cargada no inventa ninguna: deja la deuda afuera y la pide', () => {
    const sin = prestamo('Préstamo familiar', 80000);
    let r = planDeudas(db, HOY, { presupuesto: $(20000), estrategia: 'avalancha' });
    expect(r).toMatchObject({ faltan: [{ id: sin, nombre: 'Préstamo familiar' }], plan: null, soloMinimos: null });
    const con = prestamo('Banco', 50000);
    condiciones(con, 0);
    r = planDeudas(db, HOY, { presupuesto: $(20000), estrategia: 'avalancha' });
    expect(r.faltan.map((f) => f.nombre)).toEqual(['Préstamo familiar']);
    expect(r.plan!.orden.map((o) => o.nombre)).toEqual(['Banco']);
    expect(r.plan!.meses).toBe(3);
  });

  it('avisa si el presupuesto no alcanza para los mínimos', () => {
    const p = prestamo('Préstamo', 200000);
    condiciones(p, 60, { pagoFijo: $(25000) });
    const r = planDeudas(db, HOY, { presupuesto: $(10000), estrategia: 'avalancha' });
    expect(r.minimoHoy).toBe($(25000));
    expect(r.plan!.faltaParaMinimos).toBe($(15000));
  });

  it('pagando solo el mínimo en % del saldo con una tasa alta, la deuda no se termina', () => {
    const t = altaCuenta(db, { subtipo: 'tarjeta', nombre: 'Visa', cierreDia: 26, vencimientoDia: 9 }, '2026-10-01');
    registrarGasto(db, { fecha: '2026-11-20', importe: $(100000), categoriaId: 'cat-super', cuentaId: t });
    condiciones(t, 80, { pagoMinimoPct: 500 }); // 80 % anual, mínimo 5 %
    const r = planDeudas(db, HOY, { presupuesto: $(20000), estrategia: 'avalancha' });
    expect(r.soloMinimos).toMatchObject({ meses: null, fechaLibre: null });
    expect(r.plan!.meses).not.toBeNull();
    expect(r.minimoHoy).toBe($(5000));
    expect(r.interesMensualHoy).toBe(Math.round($(100000) * 0.8 / 12)); // $ 6.667 por mes
  });

  it('en tarjetas, las cuotas futuras no generan interés y entran el mes en que vencen', () => {
    const t = altaCuenta(db, { subtipo: 'tarjeta', nombre: 'Visa', cierreDia: 26, vencimientoDia: 9 }, '2026-10-01');
    registrarGasto(db, { fecha: '2026-11-20', importe: $(20000), categoriaId: 'cat-super', cuentaId: t });
    registrarCompraEnCuotas(db, { fecha: '2026-11-15', importeCuota: $(10000), cuotas: 3, categoriaId: 'cat-hogar', tarjetaId: t });
    const [d] = deudasActuales(db, HOY);
    // La cuota 1 ya cerró (26/11): está en el saldo. Las cuotas 2 y 3 vencen en enero y febrero.
    expect(d).toMatchObject({ total: $(50000), saldo: $(30000), cuotas: { 1: $(10000), 2: $(10000) } });
    condiciones(t, 0);
    const r = planDeudas(db, HOY, { presupuesto: $(100000), estrategia: 'avalancha' }).plan!;
    expect(r).toMatchObject({ meses: 3, fechaLibre: '2027-02-01', interes: 0 });
  });

  it('las condiciones tienen vigencia, se validan y quedan auditadas', () => {
    const p = prestamo('Préstamo', 100000);
    guardarCondiciones(db, { cuentaId: p, desde: '2026-01-01', tasaNominalAnual: 9000, pagoFijo: $(10000) });
    guardarCondiciones(db, { cuentaId: p, desde: '2026-12-01', tasaNominalAnual: 7000, pagoFijo: $(10000) });
    expect(condicionesVigentes(db, p, '2026-11-30')!.tasaNominalAnual).toBe(9000);
    expect(condicionesVigentes(db, p, HOY)!.tasaNominalAnual).toBe(7000);
    expect(() => guardarCondiciones(db, { cuentaId: banco, desde: HOY, tasaNominalAnual: 1 })).toThrow('tarjetas, préstamos o deudas');
    expect(() => guardarCondiciones(db, { cuentaId: p, desde: HOY, tasaNominalAnual: -1 })).toThrow();
    expect(db.una<{ n: number }>("SELECT COUNT(*) n FROM auditoria WHERE accion = 'guardar_condiciones_deuda'")!.n).toBe(2);
  });

  it('calcular el plan no graba nada', () => {
    const p = prestamo('Préstamo', 100000);
    condiciones(p, 50);
    const antes = db.una<{ n: number }>('SELECT COUNT(*) n FROM operaciones')!.n;
    planDeudas(db, HOY, { presupuesto: $(30000), estrategia: 'bola' });
    expect(db.una<{ n: number }>('SELECT COUNT(*) n FROM operaciones')!.n).toBe(antes);
  });
});
