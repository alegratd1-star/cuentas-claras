import { beforeEach, describe, expect, it } from 'vitest';
import sqlite3InitModule from '@sqlite.org/sqlite-wasm';
import { adaptarOo1, type BaseDatos } from './db';
import { __MIGRACIONES_PARA_PRUEBAS, migrar, VERSION_ESQUEMA } from './esquema';
import { sembrarCategorias } from './plan-de-cuentas';
import { altaCuenta } from './alta';
import { crearCompromiso, pagarCompromiso, registrarGasto, registrarIngreso, registrarOperacion, registrarTransferencia } from './libro';
import { disponibleReal, gastosPorCategoria, movimientos, saldosPorCuenta } from './panel';
import { cotizacionVigente, guardarCotizacion, guardarTipoPreferido, tipoPreferido } from './cotizaciones';
import { guardarCategoria, semaforo } from './monotributo';
import { importarFilas } from './importar';
import { baseDePrueba } from './prueba-db';

const $ = (pesos: number) => Math.round(pesos * 100);
const HOY = '2026-11-30';
const sumaPorMoneda = (db: BaseDatos) => db.todas<{ moneda: string; s: number }>('SELECT moneda, SUM(importe) AS s FROM asientos GROUP BY moneda');

describe('migración a v3 (crítica: no perder datos)', () => {
  async function baseV2(): Promise<BaseDatos> {
    const modulo = await sqlite3InitModule();
    const db = adaptarOo1(new modulo.oo1.DB(':memory:', 'c') as never);
    db.ejecutar('PRAGMA foreign_keys = ON');
    for (const [version, sql] of __MIGRACIONES_PARA_PRUEBAS.filter(([v]) => v <= 2)) {
      db.ejecutar(sql);
      db.ejecutar("INSERT OR REPLACE INTO meta(clave, valor) VALUES ('version_esquema', ?)", [String(version)]);
    }
    // Datos como los que tiene hoy un usuario con la versión 2.
    const ahora = '2026-11-01T00:00:00Z';
    db.ejecutar(`INSERT INTO cuentas(id,nombre,tipo,subtipo) VALUES ('banco','Banco','activo','banco'),('pat-saldo-inicial','Saldos iniciales','patrimonio',NULL),('cat-super','Súper','gasto',NULL),('cat-hogar','Hogar','gasto',NULL)`);
    db.ejecutar(`INSERT INTO cuentas(id,nombre,tipo,subtipo,cierre_dia,vencimiento_dia) VALUES ('visa','Visa','pasivo','tarjeta',26,9)`);
    db.ejecutar(`INSERT INTO operaciones(id,fecha,descripcion,tipo,origen,creada_en,revisada) VALUES
      ('op1','2026-11-01','Saldo inicial','ajuste','manual','${ahora}',1),
      ('op2','2026-11-05','Coto','gasto','compromiso','${ahora}',1),
      ('op3','2026-11-10','Heladera','compra_cuotas','manual','${ahora}',0)`);
    db.ejecutar(`INSERT INTO asientos(operacion_id,cuenta_id,importe) VALUES
      ('op1','banco',10000000),('op1','pat-saldo-inicial',-10000000),
      ('op2','cat-super',500000),('op2','banco',-500000),
      ('op3','cat-hogar',6000000),('op3','visa',-6000000)`);
    db.ejecutar(`INSERT INTO planes_cuotas(operacion_id,tarjeta_id,cuotas,importe_cuota,primer_cierre) VALUES ('op3','visa',6,1000000,'2026-11-26')`);
    db.ejecutar(`INSERT INTO compromisos(id,nombre,importe,vence,categoria_id,estado,operacion_id) VALUES ('c1','Súper',500000,'2026-11-05','cat-super','pagado','op2')`);
    return db;
  }

  it('migra una base v2 sin perder asientos, cuotas ni vencimientos', async () => {
    const db = await baseV2();
    migrar(db);
    expect(db.una<{ valor: string }>("SELECT valor FROM meta WHERE clave='version_esquema'")!.valor).toBe(String(VERSION_ESQUEMA));
    expect(db.una<{ n: number }>('SELECT COUNT(*) AS n FROM operaciones')!.n).toBe(3);
    expect(db.una<{ n: number }>('SELECT COUNT(*) AS n FROM asientos')!.n).toBe(6);
    expect(sumaPorMoneda(db)).toEqual([{ moneda: 'ARS', s: 0 }]);
    expect(db.una<{ n: number }>('SELECT COUNT(*) AS n FROM planes_cuotas')!.n).toBe(1);
    expect(db.una<{ operacion_id: string }>("SELECT operacion_id FROM compromisos WHERE id='c1'")!.operacion_id).toBe('op2');
    expect(db.una<{ revisada: number }>("SELECT revisada FROM operaciones WHERE id='op3'")!.revisada).toBe(0);
    expect(db.todas('PRAGMA foreign_key_check')).toEqual([]);
    expect(db.una<{ foreign_keys: number }>('PRAGMA foreign_keys')!.foreign_keys).toBe(1);
    // Las claves foráneas siguen funcionando: borrar una operación borra sus asientos.
    db.ejecutar("DELETE FROM operaciones WHERE id='op2'");
    expect(db.una<{ n: number }>("SELECT COUNT(*) AS n FROM asientos WHERE operacion_id='op2'")!.n).toBe(0);
  });

  it('migrar dos veces no cambia nada y la base sigue operativa', async () => {
    const db = await baseV2();
    migrar(db); migrar(db);
    sembrarCategorias(db);
    expect(db.una<{ n: number }>("SELECT COUNT(*) AS n FROM cuentas WHERE id='pat-cambio'")!.n).toBe(1);
    registrarGasto(db, { fecha: HOY, importe: $(100), categoriaId: 'cat-super', cuentaId: 'banco' });
    expect(saldosPorCuenta(db).find((c) => c.id === 'banco')!.saldo).toBe($(100000 - 5000 - 100));
  });
});

describe('dólares', () => {
  let db: BaseDatos;
  let banco: string;
  let caja: string;
  beforeEach(async () => {
    db = await baseDePrueba();
    banco = altaCuenta(db, { subtipo: 'banco', nombre: 'Banco', saldo: $(500000) }, '2026-11-01');
    caja = altaCuenta(db, { subtipo: 'efectivo', nombre: 'Dólares en casa', saldo: $(500), moneda: 'USD' }, '2026-11-01');
  });

  it('una cuenta en dólares tiene su saldo en USD y no entra en el disponible en pesos', () => {
    const d = disponibleReal(db, HOY, '2026-12-14');
    expect(d.disponible).toBe($(500000));
    expect(d.dolares.totalSaldos).toBe($(500));
    expect(saldosPorCuenta(db).find((c) => c.id === caja)).toMatchObject({ moneda: 'USD', saldo: $(500) });
    expect(sumaPorMoneda(db)).toEqual([{ moneda: 'ARS', s: 0 }, { moneda: 'USD', s: 0 }]);
  });

  it('un gasto en dólares guarda la cotización y se ve en pesos con esa cotización', () => {
    registrarGasto(db, { fecha: '2026-11-20', importe: $(20), categoriaId: 'cat-super', cuentaId: caja, cotizacion: $(1200), tipoCotizacion: 'blue' });
    expect(disponibleReal(db, HOY, '2026-12-14').disponible).toBe($(500000));
    expect(disponibleReal(db, HOY, '2026-12-14').dolares.totalSaldos).toBe($(480));
    expect(gastosPorCategoria(db, '2026-11-01', HOY)).toMatchObject([{ id: 'cat-super', total: $(24000) }]);
    const m = movimientos(db, 10).find((x) => x.tipo === 'gasto')!;
    expect(m).toMatchObject({ importe: -$(20), moneda: 'USD', cotizacion: $(1200) });
  });

  it('una cotización cargada después NO cambia lo ya registrado', () => {
    registrarGasto(db, { fecha: '2026-11-20', importe: $(20), categoriaId: 'cat-super', cuentaId: caja, cotizacion: $(1200), tipoCotizacion: 'blue' });
    guardarCotizacion(db, { fecha: '2026-11-25', tipo: 'blue', valor: $(1500) });
    expect(gastosPorCategoria(db, '2026-11-01', HOY)[0].total).toBe($(24000));
  });

  it('un gasto o ingreso en dólares sin cotización se rechaza sin grabar', () => {
    expect(() => registrarGasto(db, { fecha: HOY, importe: $(20), categoriaId: 'cat-super', cuentaId: caja })).toThrow(/cotización/);
    expect(() => registrarIngreso(db, { fecha: HOY, importe: $(20), categoriaId: 'cat-ventas', cuentaId: caja })).toThrow(/cotización/);
    expect(db.una<{ n: number }>("SELECT COUNT(*) AS n FROM operaciones WHERE tipo IN ('gasto','ingreso')")!.n).toBe(0);
  });

  it('comprar dólares: baja el banco, sube la caja en USD y cuadra en cada moneda', () => {
    registrarTransferencia(db, { fecha: HOY, importe: $(120000), desdeId: banco, haciaId: caja, cotizacion: $(1200), tipoCotizacion: 'mep' });
    const saldos = saldosPorCuenta(db);
    expect(saldos.find((c) => c.id === banco)!.saldo).toBe($(380000));
    expect(saldos.find((c) => c.id === caja)!.saldo).toBe($(600));
    expect(sumaPorMoneda(db)).toEqual([{ moneda: 'ARS', s: 0 }, { moneda: 'USD', s: 0 }]);
    const op = db.una<{ tipo: string; cotizacion: number; tipo_cotizacion: string }>("SELECT tipo, cotizacion, tipo_cotizacion FROM operaciones WHERE tipo = 'cambio'")!;
    expect(op).toEqual({ tipo: 'cambio', cotizacion: $(1200), tipo_cotizacion: 'mep' });
    expect(gastosPorCategoria(db, '2026-01-01', HOY)).toEqual([]); // comprar dólares no es un gasto
    expect(movimientos(db, 10).find((m) => m.tipo === 'cambio')).toMatchObject({ importe: $(100), moneda: 'USD' });
  });

  it('vender dólares indicando cuánto se recibe calcula la cotización efectiva', () => {
    registrarTransferencia(db, { fecha: HOY, importe: $(50), importeDestino: $(60000), desdeId: caja, haciaId: banco });
    expect(db.una<{ cotizacion: number }>("SELECT cotizacion FROM operaciones WHERE tipo = 'cambio'")!.cotizacion).toBe($(1200));
    expect(saldosPorCuenta(db).find((c) => c.id === banco)!.saldo).toBe($(560000));
  });

  it('rechaza asientos en otra moneda y operaciones que no cuadran en cada moneda', () => {
    expect(() => registrarOperacion(db, { fecha: HOY, descripcion: 'x', tipo: 'ajuste', asientos: [
      { cuentaId: banco, importe: 100, moneda: 'USD' }, { cuentaId: 'pat-saldo-inicial', importe: -100, moneda: 'USD' },
    ] })).toThrow(/cuenta en ARS/);
    expect(() => registrarOperacion(db, { fecha: HOY, descripcion: 'x', tipo: 'ajuste', cotizacion: $(1000), asientos: [
      { cuentaId: caja, importe: 100 }, { cuentaId: banco, importe: -100 },
    ] })).toThrow(/desbalanceados/);
    expect(() => registrarTransferencia(db, { fecha: HOY, importe: $(100), desdeId: banco, haciaId: caja })).toThrow(/cotización/);
  });

  it('un vencimiento en dólares se paga desde una cuenta en dólares', () => {
    const id = crearCompromiso(db, { nombre: 'Hosting', importe: $(10), vence: '2026-12-10', categoriaId: 'cat-negocio', moneda: 'USD' });
    expect(() => pagarCompromiso(db, id, { fecha: HOY, cuentaId: banco })).toThrow(/USD/);
    pagarCompromiso(db, id, { fecha: HOY, cuentaId: caja, cotizacion: $(1200), tipoCotizacion: 'oficial' });
    expect(disponibleReal(db, HOY, '2026-12-14').dolares.totalSaldos).toBe($(490));
  });

  it('el Monotributo convierte cobros en dólares con la cotización guardada', () => {
    registrarIngreso(db, { fecha: '2026-11-10', importe: $(1000), categoriaId: 'cat-ventas', cuentaId: caja, cotizacion: $(1000), tipoCotizacion: 'oficial' });
    guardarCategoria(db, 'A');
    expect(semaforo(db, HOY).ingresos).toBe($(1000000));
  });

  it('importar en una cuenta en dólares exige la cotización', () => {
    const filas = [{ fecha: '2026-11-15', descripcion: 'AWS', importe: -$(15), categoriaId: null }];
    expect(() => importarFilas(db, caja, filas)).toThrow(/cotización/);
    importarFilas(db, caja, filas, { valor: $(1100), tipo: 'oficial' });
    expect(gastosPorCategoria(db, '2026-11-01', HOY)[0].total).toBe($(16500));
  });
});

describe('cotizaciones manuales', () => {
  let db: BaseDatos;
  beforeEach(async () => { db = await baseDePrueba(); });

  it('devuelve la de la fecha o la última anterior, por tipo', () => {
    guardarCotizacion(db, { fecha: '2026-11-01', tipo: 'oficial', valor: $(1000) });
    guardarCotizacion(db, { fecha: '2026-11-20', tipo: 'oficial', valor: $(1050) });
    guardarCotizacion(db, { fecha: '2026-11-20', tipo: 'blue', valor: $(1300) });
    expect(cotizacionVigente(db, 'oficial', '2026-11-25')?.valor).toBe($(1050));
    expect(cotizacionVigente(db, 'oficial', '2026-11-10')?.valor).toBe($(1000));
    expect(cotizacionVigente(db, 'blue', '2026-11-10')).toBeNull();
    expect(cotizacionVigente(db, 'mep', HOY)).toBeNull();
  });

  it('reemplaza la del mismo día y tipo, y rechaza valores inválidos', () => {
    guardarCotizacion(db, { fecha: HOY, tipo: 'mep', valor: $(1200) });
    guardarCotizacion(db, { fecha: HOY, tipo: 'mep', valor: $(1210) });
    expect(cotizacionVigente(db, 'mep', HOY)?.valor).toBe($(1210));
    expect(() => guardarCotizacion(db, { fecha: HOY, tipo: 'mep', valor: 0 })).toThrow();
    expect(() => guardarCotizacion(db, { fecha: '2026-02-30', tipo: 'mep', valor: 1 })).toThrow();
  });

  it('el tipo preferido arranca en oficial y se puede cambiar', () => {
    expect(tipoPreferido(db)).toBe('oficial');
    guardarTipoPreferido(db, 'blue');
    expect(tipoPreferido(db)).toBe('blue');
  });
});
