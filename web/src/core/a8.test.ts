import { beforeEach, describe, expect, it } from 'vitest';
import type { BaseDatos } from './db';
import { baseDePrueba } from './prueba-db';
import { altaCuenta } from './alta';
import {
  anularOperacion, cambiarCategoria, dividirMovimiento, registrarCompraEnCuotas, registrarGasto, registrarIngreso, repartoActual, restaurarOperacion,
} from './libro';
import { conciliaciones, conciliarSaldo, saldoAl, ultimasConciliaciones } from './conciliacion';
import { gastosPorCategoria, movimientos, resumenMes, saldosPorCuenta } from './panel';
import { estadoPresupuesto, guardarPresupuesto } from './presupuesto';
import { anterioresQueCoinciden, guardarRegla, proponerRegla } from './reglas';
import { deudaTotal } from './tarjetas';
import { movimientosCSV } from './exportar';

const $ = (p: number) => Math.round(p * 100);
const HOY = '2026-12-01';
let db: BaseDatos;
let banco: string;
let visa: string;
beforeEach(async () => {
  db = await baseDePrueba();
  banco = altaCuenta(db, { subtipo: 'banco', nombre: 'Banco', saldo: $(100000) }, '2026-10-01');
  visa = altaCuenta(db, { subtipo: 'tarjeta', nombre: 'Visa', cierreDia: 26, vencimientoDia: 9 }, '2026-10-01');
});

const saldo = (id: string) => saldosPorCuenta(db).find((c) => c.id === id)!.saldo;
const ops = () => db.una<{ n: number }>('SELECT COUNT(*) n FROM operaciones')!.n;

describe('A8 · conciliar el saldo', () => {
  it('sin diferencia no crea ningún movimiento, solo deja constancia', () => {
    const antes = ops();
    const r = conciliarSaldo(db, { cuentaId: banco, fecha: HOY, saldoDeclarado: $(100000) });
    expect(r).toMatchObject({ saldoApp: $(100000), diferencia: 0, operacionAjusteId: null });
    expect(ops()).toBe(antes);
    expect(conciliaciones(db, banco)).toHaveLength(1);
    expect(ultimasConciliaciones(db)[banco]).toBe(HOY);
  });

  it('con diferencia crea el ajuste exacto, visible y fuera de gastos e ingresos', () => {
    registrarGasto(db, { fecha: '2026-11-15', importe: $(2000), categoriaId: 'cat-super', cuentaId: banco });
    const r = conciliarSaldo(db, { cuentaId: banco, fecha: HOY, saldoDeclarado: $(97500) }); // el banco dice 500 menos
    expect(r.diferencia).toBe(-$(500));
    expect(saldo(banco)).toBe($(97500));
    expect(db.todas('SELECT cuenta_id, importe FROM asientos WHERE operacion_id = ? ORDER BY importe', [r.operacionAjusteId]))
      .toEqual([{ cuenta_id: banco, importe: -$(500) }, { cuenta_id: 'pat-diferencias', importe: $(500) }]);
    expect(movimientos(db).find((m) => m.id === r.operacionAjusteId)).toMatchObject({ tipo: 'ajuste', importe: -$(500), descripcion: 'Ajuste por conciliación · Banco' });
    expect(gastosPorCategoria(db, '2026-11-01', HOY).reduce((s, g) => s + g.total, 0)).toBe($(2000));
    expect(resumenMes(db, '2026-12-01', '2026-12-31').totalGastos).toBe(0);
    expect(db.una<{ n: number }>("SELECT COUNT(*) n FROM auditoria WHERE accion = 'conciliar_saldo'")!.n).toBe(1);
  });

  it('a una fecha pasada compara con el saldo de ese día, no con el de hoy', () => {
    registrarGasto(db, { fecha: '2026-11-25', importe: $(1000), categoriaId: 'cat-super', cuentaId: banco });
    expect(saldoAl(db, banco, '2026-11-20')).toBe($(100000));
    const r = conciliarSaldo(db, { cuentaId: banco, fecha: '2026-11-20', saldoDeclarado: $(100300) });
    expect(r.diferencia).toBe($(300));
    expect(saldo(banco)).toBe($(99300));
  });

  it('en una tarjeta se concilia lo que se debe', () => {
    registrarGasto(db, { fecha: '2026-11-10', importe: $(5000), categoriaId: 'cat-super', cuentaId: visa });
    const r = conciliarSaldo(db, { cuentaId: visa, fecha: HOY, saldoDeclarado: $(5200) }); // el banco dice que debo 200 más
    expect(r.diferencia).toBe($(200));
    expect(deudaTotal(db, visa)).toBe($(5200));
  });

  it('una cuenta en dólares se ajusta en dólares, sin pedir cotización', () => {
    const usd = altaCuenta(db, { subtipo: 'efectivo', nombre: 'Dólares', saldo: $(300), moneda: 'USD' }, '2026-10-01');
    const r = conciliarSaldo(db, { cuentaId: usd, fecha: HOY, saldoDeclarado: $(280) });
    expect(db.todas('SELECT DISTINCT moneda FROM asientos WHERE operacion_id = ?', [r.operacionAjusteId])).toEqual([{ moneda: 'USD' }]);
    expect(saldo(usd)).toBe($(280));
  });

  it('si el ajuste se anula, el historial lo muestra como abierto', () => {
    const r = conciliarSaldo(db, { cuentaId: banco, fecha: HOY, saldoDeclarado: $(99000) });
    anularOperacion(db, r.operacionAjusteId!);
    expect(conciliaciones(db, banco)[0].ajusteAnulado).toBe(true);
    expect(saldo(banco)).toBe($(100000));
  });

  it('no concilia categorías', () => {
    expect(() => conciliarSaldo(db, { cuentaId: 'cat-super', fecha: HOY, saldoDeclarado: 0 })).toThrow();
  });
});

describe('A8 · dividir un movimiento', () => {
  it('reparte un gasto entre categorías sin tocar la cuenta ni el total', () => {
    const id = registrarGasto(db, { fecha: '2026-11-10', importe: $(30000), categoriaId: 'cat-super', cuentaId: banco, descripcion: 'Coto' });
    dividirMovimiento(db, id, [{ categoriaId: 'cat-super', importe: $(22000) }, { categoriaId: 'cat-salud', importe: $(8000) }]);
    expect(repartoActual(db, id).map((p) => [p.categoriaId, p.importe])).toEqual([['cat-super', $(22000)], ['cat-salud', $(8000)]]);
    expect(saldo(banco)).toBe($(70000));
    const g = Object.fromEntries(gastosPorCategoria(db, '2026-11-01', '2026-11-30').map((x) => [x.id, x.total]));
    expect(g).toEqual({ 'cat-super': $(22000), 'cat-salud': $(8000) });
    const m = movimientos(db).find((x) => x.id === id)!;
    expect(m).toMatchObject({ importe: -$(30000), categoria: 'Súper y almacén + Salud', partes: 2 });
    expect(movimientosCSV(db, '2026-11-01', '2026-11-30').match(/Coto/g)).toHaveLength(1); // una sola fila
  });

  it('el presupuesto reparte por categoría', () => {
    guardarPresupuesto(db, { categoriaId: 'cat-super', mes: '2026-11', monto: $(25000) });
    const id = registrarGasto(db, { fecha: '2026-11-10', importe: $(30000), categoriaId: 'cat-super', cuentaId: banco });
    expect(estadoPresupuesto(db, '2026-11').lineas.find((l) => l.categoriaId === 'cat-super')!.gastado).toBe($(30000));
    dividirMovimiento(db, id, [{ categoriaId: 'cat-super', importe: $(22000) }, { categoriaId: 'cat-salud', importe: $(8000) }]);
    expect(estadoPresupuesto(db, '2026-11').lineas.find((l) => l.categoriaId === 'cat-super')!.gastado).toBe($(22000));
  });

  it('no acepta un reparto que no suma, ni categorías del otro tipo, ni importes en cero', () => {
    const id = registrarGasto(db, { fecha: HOY, importe: $(1000), categoriaId: 'cat-super', cuentaId: banco });
    expect(() => dividirMovimiento(db, id, [{ categoriaId: 'cat-super', importe: $(600) }, { categoriaId: 'cat-salud', importe: $(300) }])).toThrow(/tienen que dar lo mismo/);
    expect(() => dividirMovimiento(db, id, [{ categoriaId: 'cat-super', importe: $(600) }, { categoriaId: 'cat-sueldo', importe: $(400) }])).toThrow(/categorías de gastos/);
    expect(() => dividirMovimiento(db, id, [{ categoriaId: 'cat-super', importe: $(1000) }, { categoriaId: 'cat-salud', importe: 0 }])).toThrow();
    expect(repartoActual(db, id)).toMatchObject([{ categoriaId: 'cat-super', importe: $(1000) }]); // nada cambió
  });

  it('un ingreso también se puede dividir', () => {
    const id = registrarIngreso(db, { fecha: HOY, importe: $(50000), categoriaId: 'cat-ventas', cuentaId: banco });
    dividirMovimiento(db, id, [{ categoriaId: 'cat-ventas', importe: $(40000) }, { categoriaId: 'cat-otros-ingresos', importe: $(10000) }]);
    expect(db.todas("SELECT operacion_id, SUM(importe) s FROM asientos GROUP BY operacion_id HAVING s <> 0")).toEqual([]);
    expect(saldo(banco)).toBe($(150000));
  });

  it('un gasto en dólares conserva la cotización y se reparte convertido', () => {
    const usd = altaCuenta(db, { subtipo: 'efectivo', nombre: 'Dólares', saldo: $(300), moneda: 'USD' }, '2026-10-01');
    const id = registrarGasto(db, { fecha: '2026-11-10', importe: $(100), categoriaId: 'cat-ocio', cuentaId: usd, cotizacion: $(1000) });
    dividirMovimiento(db, id, [{ categoriaId: 'cat-ocio', importe: $(60) }, { categoriaId: 'cat-super', importe: $(40) }]);
    const g = Object.fromEntries(gastosPorCategoria(db, '2026-11-01', '2026-11-30').map((x) => [x.id, x.total]));
    expect(g).toEqual({ 'cat-ocio': $(60000), 'cat-super': $(40000) });
  });

  it('una compra en cuotas conserva el plan', () => {
    const id = registrarCompraEnCuotas(db, { fecha: '2026-11-05', importeCuota: $(10000), cuotas: 3, categoriaId: 'cat-hogar', tarjetaId: visa });
    dividirMovimiento(db, id, [{ categoriaId: 'cat-hogar', importe: $(20000) }, { categoriaId: 'cat-ocio', importe: $(10000) }]);
    expect(db.una<{ cuotas: number }>('SELECT cuotas FROM planes_cuotas WHERE operacion_id = ?', [id])!.cuotas).toBe(3);
    expect(deudaTotal(db, visa)).toBe($(30000));
  });

  it('con una sola parte vuelve a una categoría; dividido, "cambiar categoría" pide editar el reparto', () => {
    const id = registrarGasto(db, { fecha: HOY, importe: $(1000), categoriaId: 'cat-super', cuentaId: banco });
    dividirMovimiento(db, id, [{ categoriaId: 'cat-super', importe: $(500) }, { categoriaId: 'cat-salud', importe: $(500) }]);
    expect(() => cambiarCategoria(db, id, 'cat-ocio')).toThrow(/editá el reparto/);
    dividirMovimiento(db, id, [{ categoriaId: 'cat-salud', importe: $(1000) }]);
    cambiarCategoria(db, id, 'cat-ocio');
    expect(repartoActual(db, id)).toMatchObject([{ categoriaId: 'cat-ocio', importe: $(1000) }]);
  });

  it('las reglas no pisan un reparto hecho a mano', () => {
    const id = registrarGasto(db, { fecha: HOY, importe: $(1000), categoriaId: 'cat-otros-gastos', cuentaId: banco, descripcion: 'Farmacity' });
    dividirMovimiento(db, id, [{ categoriaId: 'cat-salud', importe: $(700) }, { categoriaId: 'cat-super', importe: $(300) }]);
    expect(proponerRegla(db, id)).toBeNull();
    const regla = guardarRegla(db, { clave: 'farmacity', categoriaId: 'cat-salud' });
    expect(anterioresQueCoinciden(db, regla)).toEqual([]);
  });

  it('anular y restaurar conserva el reparto; queda auditado', () => {
    const id = registrarGasto(db, { fecha: HOY, importe: $(1000), categoriaId: 'cat-super', cuentaId: banco });
    dividirMovimiento(db, id, [{ categoriaId: 'cat-super', importe: $(400) }, { categoriaId: 'cat-salud', importe: $(600) }]);
    anularOperacion(db, id);
    restaurarOperacion(db, id);
    expect(repartoActual(db, id).map((p) => p.importe)).toEqual([$(600), $(400)]);
    expect(db.una<{ n: number }>("SELECT COUNT(*) n FROM auditoria WHERE accion = 'dividir_movimiento'")!.n).toBe(1);
  });

  it('no se puede dividir un movimiento entre cuentas', () => {
    const otra = altaCuenta(db, { subtipo: 'billetera', nombre: 'MP', saldo: 0 }, HOY);
    const t = db.una<{ id: string }>("SELECT id FROM operaciones WHERE tipo = 'ajuste' LIMIT 1")!.id;
    void otra;
    expect(() => dividirMovimiento(db, t, [{ categoriaId: 'cat-super', importe: 1 }])).toThrow(/no tiene categoría/);
  });
});
