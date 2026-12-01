import { beforeEach, describe, expect, it } from 'vitest';
import type { BaseDatos } from './db';
import { baseDePrueba } from './prueba-db';
import { altaCuenta } from './alta';
import { anularOperacion, registrarGasto, registrarTransferencia } from './libro';
import { guardarCotizacion, guardarTipoPreferido } from './cotizaciones';
import { disponibleReal } from './panel';
import { crearActivo, darDeBajaActivo, evolucionPatrimonio, listarActivos, patrimonioAl, valuarActivo } from './patrimonio';

const $ = (p: number) => Math.round(p * 100);
const HOY = '2026-12-01';
let db: BaseDatos;
let banco: string;
let visa: string;
beforeEach(async () => {
  db = await baseDePrueba();
  banco = altaCuenta(db, { subtipo: 'banco', nombre: 'Banco', saldo: $(500000) }, '2026-09-01');
  visa = altaCuenta(db, { subtipo: 'tarjeta', nombre: 'Visa', cierreDia: 26, vencimientoDia: 9 }, '2026-09-01');
  altaCuenta(db, { subtipo: 'prestamo', nombre: 'Préstamo', saldo: $(200000) }, '2026-09-01');
  altaCuenta(db, { subtipo: 'efectivo', nombre: 'Dólares', saldo: $(1000), moneda: 'USD' }, '2026-09-01');
  registrarGasto(db, { fecha: '2026-11-10', importe: $(100000), categoriaId: 'cat-super', cuentaId: visa });
});

describe('A4 · patrimonio', () => {
  it('es lo que tenés menos lo que debés, en pesos y en dólares por separado', () => {
    crearActivo(db, { nombre: 'Departamento', tipo: 'inmueble', moneda: 'USD', fecha: '2026-09-01', valor: $(80000) });
    crearActivo(db, { nombre: 'Auto', tipo: 'vehiculo', fecha: '2026-09-01', valor: $(10000000) });
    const p = patrimonioAl(db, HOY, 'mep');
    expect(p.pesos).toEqual({ activos: $(500000 + 10000000), pasivos: $(100000 + 200000), neto: $(10200000) });
    expect(p.dolares).toEqual({ activos: $(81000), pasivos: 0, neto: $(81000) });
    // Sin cotización cargada no se mezclan monedas.
    expect(p).toMatchObject({ cotizacion: null, totalEnPesos: null, totalEnDolares: null });
    expect(p.debes.map((r) => r.nombre).sort()).toEqual(['Préstamo', 'Visa']);
  });

  it('el total combinado usa la cotización vigente del tipo elegido', () => {
    guardarCotizacion(db, { fecha: '2026-11-28', tipo: 'mep', valor: $(1200) });
    guardarCotizacion(db, { fecha: '2026-11-28', tipo: 'oficial', valor: $(1000) });
    guardarTipoPreferido(db, 'mep');
    const p = patrimonioAl(db, HOY);
    expect(p.tipoDolar).toBe('mep');
    // Pesos: 500.000 − 300.000 = 200.000; dólares: 1.000 × 1.200 = 1.200.000.
    expect(p.totalEnPesos).toBe($(200000 + 1200000));
    expect(p.totalEnDolares).toBe($(1000) + Math.round(($(200000) * 100) / $(1200)));
    expect(patrimonioAl(db, HOY, 'oficial').totalEnPesos).toBe($(200000 + 1000000));
  });

  it('la evolución mensual usa las valuaciones y cotizaciones de cada fecha', () => {
    const auto = crearActivo(db, { nombre: 'Auto', tipo: 'vehiculo', fecha: '2026-09-15', valor: $(10000000) });
    valuarActivo(db, auto, '2026-11-05', $(9000000));
    guardarCotizacion(db, { fecha: '2026-09-01', tipo: 'oficial', valor: $(1000) });
    guardarCotizacion(db, { fecha: '2026-11-01', tipo: 'oficial', valor: $(1100) });
    const e = evolucionPatrimonio(db, HOY, 4);
    expect(e.map((x) => x.fecha)).toEqual(['2026-09-30', '2026-10-31', '2026-11-30', HOY]);
    // Septiembre y octubre: 500.000 + auto 10M − préstamo 200.000 (la compra con tarjeta es de noviembre).
    expect(e[0]).toMatchObject({ pesos: $(10300000), dolares: $(1000), totalEnPesos: $(10300000 + 1000000) });
    expect(e[2]).toMatchObject({ pesos: $(500000 + 9000000 - 300000), totalEnPesos: $(9200000 + 1100000) });
  });

  it('las operaciones anuladas no cuentan', () => {
    const op = registrarGasto(db, { fecha: '2026-11-20', importe: $(50000), categoriaId: 'cat-super', cuentaId: banco });
    expect(patrimonioAl(db, HOY).pesos.neto).toBe($(150000));
    anularOperacion(db, op, 'prueba');
    expect(patrimonioAl(db, HOY).pesos.neto).toBe($(200000));
  });

  it('dar de baja un bien lo deja en 0 desde esa fecha, pero conserva su historia', () => {
    const auto = crearActivo(db, { nombre: 'Auto', tipo: 'vehiculo', fecha: '2026-09-01', valor: $(9000000) });
    darDeBajaActivo(db, auto, '2026-11-15');
    expect(patrimonioAl(db, '2026-11-14').tienes.some((r) => r.nombre === 'Auto')).toBe(true);
    expect(patrimonioAl(db, HOY).tienes.some((r) => r.nombre === 'Auto')).toBe(false);
    expect(listarActivos(db, HOY)).toEqual([]);
    expect(() => valuarActivo(db, auto, HOY, $(1))).toThrow('ya no está entre los tuyos');
  });

  it('los bienes no tocan el disponible real y sus valores se validan', () => {
    const antes = disponibleReal(db, HOY, '2026-12-15').disponible;
    const id = crearActivo(db, { nombre: 'Plazo fijo', tipo: 'inversion', fecha: HOY, valor: $(300000) });
    expect(disponibleReal(db, HOY, '2026-12-15').disponible).toBe(antes);
    expect(listarActivos(db, HOY)[0]).toMatchObject({ id, valor: $(300000), valuadoEl: HOY });
    expect(() => valuarActivo(db, id, HOY, -1)).toThrow();
    expect(() => crearActivo(db, { nombre: '', tipo: 'otro', fecha: HOY, valor: 1 })).toThrow();
    expect(db.una<{ n: number }>("SELECT COUNT(*) n FROM auditoria WHERE accion = 'crear_activo'")!.n).toBe(1);
  });

  it('un saldo a favor en la tarjeta es plata tuya, no deuda', () => {
    // Pagar 150.000 cuando se deben 100.000 deja 50.000 a favor en la tarjeta.
    registrarTransferencia(db, { fecha: '2026-11-25', importe: $(150000), desdeId: banco, haciaId: visa });
    const p = patrimonioAl(db, HOY);
    expect(p.debes.map((r) => r.nombre)).toEqual(['Préstamo']);
    expect(p.tienes.find((r) => r.nombre === 'Visa')).toMatchObject({ valor: $(50000) });
    expect(p.pesos.neto).toBe($(200000)); // el pago no cambia el patrimonio
  });
});
