import { beforeEach, describe, expect, it } from 'vitest';
import type { BaseDatos } from './db';
import { altaCuenta, reiniciar, ultimoCierre } from './alta';
import { disponibleReal, saldosPorCuenta } from './panel';
import { baseDePrueba } from './prueba-db';
import { cargarEjemplo } from './ejemplo';
import { deudaTotal } from './tarjetas';

const $ = (pesos: number) => Math.round(pesos * 100);
let db: BaseDatos;
beforeEach(async () => { db = await baseDePrueba(); });

describe('alta de cuentas propias', () => {
  it('el último cierre es el de este mes si ya pasó, si no el del mes anterior', () => {
    expect(ultimoCierre('2026-11-30', 26)).toBe('2026-11-26');
    expect(ultimoCierre('2026-11-20', 26)).toBe('2026-10-26');
    expect(ultimoCierre('2026-03-15', 31)).toBe('2026-02-28');
  });

  it('una cuenta con saldo suma al disponible y la base sigue balanceada', () => {
    altaCuenta(db, { subtipo: 'banco', nombre: 'Banco Nación', saldo: $(150000) }, '2026-11-30');
    altaCuenta(db, { subtipo: 'efectivo', nombre: 'Efectivo', saldo: 0 }, '2026-11-30');
    expect(saldosPorCuenta(db).map((c) => [c.nombre, c.saldo])).toEqual([['Banco Nación', $(150000)], ['Efectivo', 0]]);
    expect(disponibleReal(db, '2026-11-30', '2026-12-14').disponible).toBe($(150000));
    expect(db.una<{ s: number }>('SELECT SUM(importe) AS s FROM asientos')!.s).toBe(0);
  });

  it('una tarjeta: el resumen cerrado vence y resta del disponible; los consumos nuevos quedan para el próximo', () => {
    altaCuenta(db, { subtipo: 'banco', nombre: 'Banco', saldo: $(500000) }, '2026-11-30');
    const visa = altaCuenta(db, { subtipo: 'tarjeta', nombre: 'Visa', cierreDia: 26, vencimientoDia: 9, saldoResumen: $(120000), consumosDesdeCierre: $(30000) }, '2026-11-30');
    expect(deudaTotal(db, visa)).toBe($(150000));
    const d = disponibleReal(db, '2026-11-30', '2026-12-14');
    expect(d.tarjetas.map((t) => [t.vence, t.importe])).toEqual([['2026-12-09', $(120000)]]);
    expect(d.disponible).toBe($(380000));
  });

  it('rechaza datos incompletos sin grabar nada', () => {
    expect(() => altaCuenta(db, { subtipo: 'tarjeta', nombre: 'Visa', cierreDia: 40, vencimientoDia: 9 }, '2026-11-30')).toThrow();
    expect(() => altaCuenta(db, { subtipo: 'banco', nombre: ' ', saldo: 0 }, '2026-11-30')).toThrow();
    expect(saldosPorCuenta(db)).toHaveLength(0);
  });

  it('empezar de cero borra los datos propios y conserva las categorías', () => {
    cargarEjemplo(db);
    reiniciar(db);
    expect(db.una<{ n: number }>('SELECT COUNT(*) AS n FROM operaciones')!.n).toBe(0);
    expect(saldosPorCuenta(db)).toHaveLength(0);
    expect(db.una<{ n: number }>("SELECT COUNT(*) AS n FROM cuentas WHERE tipo = 'gasto'")!.n).toBeGreaterThan(5);
  });
});
