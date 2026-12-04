import { beforeEach, describe, expect, it } from 'vitest';
import sqlite3InitModule from '@sqlite.org/sqlite-wasm';
import { adaptarOo1, type BaseDatos } from './db';
import { __MIGRACIONES_PARA_PRUEBAS, migrar, VERSION_ESQUEMA } from './esquema';
import { altaCuenta } from './alta';
import {
  anularOperacion, archivarCuenta, comprobanteYaCargado, crearCompromiso, editarCuenta, marcarRevisada, pagarCompromiso, papelera,
  registrarCompraEnCuotas, registrarGasto, restaurarOperacion, vencimientosQueUsan,
} from './libro';
import { compromisosPendientes, gastosPorCategoria, saldosPorCuenta } from './panel';
import { baseDePrueba } from './prueba-db';
import { cuotasFuturas, deudaTotal, resumen } from './tarjetas';
import { importarFilas } from './importar';
import { movimientosCSV } from './exportar';
import { guardarCotizacion, guardarTipoPreferido } from './cotizaciones';
import { descartarRecurrente } from './recurrentes';
import { guardarCategoria } from './monotributo';
import { guardarPresupuesto } from './presupuesto';
import { guardarRegla, mesesDePresupuestoAfectados } from './reglas';
import { responder } from './asistente';
import { referenciaComprobante, leerQRArca } from './qr-arca';

const $ = (p: number) => Math.round(p * 100);
const HOY = '2026-12-01';
let db: BaseDatos;
let banco: string;
let visa: string;
beforeEach(async () => {
  db = await baseDePrueba();
  banco = altaCuenta(db, { subtipo: 'banco', nombre: 'Banco', saldo: $(500000) }, '2026-09-01');
  visa = altaCuenta(db, { subtipo: 'tarjeta', nombre: 'Visa', cierreDia: 26, vencimientoDia: 9 }, '2026-09-01');
});

describe('migración v3 → v4', () => {
  it('conserva los datos y crea los ciclos de las tarjetas existentes', async () => {
    const modulo = await sqlite3InitModule();
    const v3 = adaptarOo1(new modulo.oo1.DB(':memory:', 'c') as never);
    for (const [version, sql] of __MIGRACIONES_PARA_PRUEBAS.filter(([v]) => v <= 3)) {
      v3.ejecutar(sql);
      v3.ejecutar("INSERT OR REPLACE INTO meta(clave, valor) VALUES ('version_esquema', ?)", [String(version)]);
    }
    v3.ejecutar(`INSERT INTO cuentas(id,nombre,tipo,subtipo,cierre_dia,vencimiento_dia) VALUES ('v','Visa','pasivo','tarjeta',26,9)`);
    v3.ejecutar(`INSERT INTO cuentas(id,nombre,tipo,subtipo) VALUES ('b','Banco','activo','banco'),('g','Súper','gasto',NULL)`);
    v3.ejecutar(`INSERT INTO operaciones(id,fecha,descripcion,tipo,origen,creada_en) VALUES ('o1','2026-11-10','Coto','gasto','manual','x')`);
    v3.ejecutar(`INSERT INTO asientos(operacion_id,cuenta_id,importe,moneda) VALUES ('o1','g',1000,'ARS'),('o1','v',-1000,'ARS')`);
    v3.ejecutar(`INSERT INTO metas(id,nombre,objetivo,creada_en) VALUES ('m','Viaje',5000,'x')`);
    migrar(v3);
    expect(v3.una<{ valor: string }>("SELECT valor FROM meta WHERE clave='version_esquema'")!.valor).toBe(String(VERSION_ESQUEMA));
    expect(v3.todas('SELECT tarjeta_id, desde, cierre_dia, vencimiento_dia FROM tarjeta_ciclos')).toEqual([{ tarjeta_id: 'v', desde: '0000-01-01', cierre_dia: 26, vencimiento_dia: 9 }]);
    expect(v3.una<{ n: number }>('SELECT COUNT(*) n FROM asientos')!.n).toBe(2);
    expect(v3.una<{ tipo: string }>("SELECT tipo FROM metas WHERE id='m'")!.tipo).toBe('normal');
    expect(v3.todas('PRAGMA foreign_key_check')).toEqual([]);
  });
});

describe('0.1 · ciclos de tarjeta con vigencia (H-02)', () => {
  it('cambiar el día de cierre no cambia un resumen ya cerrado; los nuevos usan los días nuevos', () => {
    registrarGasto(db, { fecha: '2026-11-20', importe: $(30000), categoriaId: 'cat-super', cuentaId: visa });
    registrarGasto(db, { fecha: '2026-11-27', importe: $(10000), categoriaId: 'cat-super', cuentaId: visa });
    const antes = resumen(db, visa, '2026-11-26', HOY);
    editarCuenta(db, visa, { nombre: 'Visa', cierre_dia: 20, vencimiento_dia: 5 }, HOY);
    const despues = resumen(db, visa, '2026-11-26', HOY);
    expect(despues).toEqual(antes); // mismo importe y mismo vencimiento 9/12
    expect(despues.vence).toBe('2026-12-09');
    // El próximo cierre ya es el 20/12 y vence el 5/1.
    expect(resumen(db, visa, '2026-12-20', HOY)).toMatchObject({ vence: '2027-01-05', importe: $(40000) });
  });

  it('las cuotas siguen cayendo en el resumen correcto después del cambio', () => {
    registrarCompraEnCuotas(db, { fecha: '2026-10-05', importeCuota: $(10000), cuotas: 4, categoriaId: 'cat-hogar', tarjetaId: visa });
    editarCuenta(db, visa, { nombre: 'Visa', cierre_dia: 15, vencimiento_dia: 1 }, HOY);
    expect(resumen(db, visa, '2026-11-26', HOY).importe).toBe($(20000)); // cuotas de octubre y noviembre
    expect(cuotasFuturas(db, HOY).map((c) => c.cierre)).toEqual(['2026-12-15', '2027-01-15']);
  });

  it('editar solo el nombre no crea ciclos nuevos', () => {
    editarCuenta(db, visa, { nombre: 'Visa Gold', cierre_dia: 26, vencimiento_dia: 9 }, HOY);
    expect(db.una<{ n: number }>('SELECT COUNT(*) n FROM tarjeta_ciclos WHERE tarjeta_id = ?', [visa])!.n).toBe(1);
  });
});

describe('0.2 · anular sin borrar (H-01)', () => {
  it('anular saca la operación de saldos y reportes; restaurar la devuelve idéntica', () => {
    const id = registrarGasto(db, { fecha: '2026-11-10', importe: $(5000), categoriaId: 'cat-super', cuentaId: banco, descripcion: 'Coto' });
    const asientosAntes = db.todas('SELECT cuenta_id, importe, moneda FROM asientos WHERE operacion_id = ? ORDER BY cuenta_id', [id]);
    anularOperacion(db, id, 'cargado dos veces');
    expect(saldosPorCuenta(db).find((c) => c.id === banco)!.saldo).toBe($(500000));
    expect(gastosPorCategoria(db, '2026-11-01', HOY)).toEqual([]);
    expect(movimientosCSV(db, '2026-11-01', HOY)).not.toContain('Coto');
    expect(papelera(db)).toMatchObject([{ id, descripcion: 'Coto', motivo: 'cargado dos veces', importe: $(5000) }]);
    restaurarOperacion(db, id);
    expect(db.todas('SELECT cuenta_id, importe, moneda FROM asientos WHERE operacion_id = ? ORDER BY cuenta_id', [id])).toEqual(asientosAntes);
    expect(saldosPorCuenta(db).find((c) => c.id === banco)!.saldo).toBe($(495000));
    expect(papelera(db)).toEqual([]);
    expect(db.una<{ n: number }>("SELECT COUNT(*) n FROM auditoria WHERE accion IN ('anular_operacion','restaurar_operacion')")!.n).toBe(2);
  });

  it('anular y restaurar una compra en cuotas conserva el plan', () => {
    const id = registrarCompraEnCuotas(db, { fecha: '2026-11-05', importeCuota: $(10000), cuotas: 3, categoriaId: 'cat-hogar', tarjetaId: visa });
    anularOperacion(db, id);
    expect(deudaTotal(db, visa)).toBe(0);
    expect(cuotasFuturas(db, HOY)).toEqual([]);
    restaurarOperacion(db, id);
    expect(deudaTotal(db, visa)).toBe($(30000));
    expect(cuotasFuturas(db, HOY)).toHaveLength(2);
  });

  it('anular el pago de un vencimiento lo reabre; restaurarlo lo vuelve a dar por pagado', () => {
    const c = crearCompromiso(db, { nombre: 'Alquiler', importe: $(200000), vence: '2026-12-01', categoriaId: 'cat-vivienda', cuentaPagoId: banco, recurrencia: 'mensual' });
    const op = pagarCompromiso(db, c, { fecha: HOY });
    expect(compromisosPendientes(db).map((x) => x.vence)).toEqual(['2027-01-01']);
    anularOperacion(db, op);
    expect(compromisosPendientes(db).map((x) => x.vence)).toEqual(['2026-12-01']);
    restaurarOperacion(db, op);
    expect(compromisosPendientes(db).map((x) => x.vence)).toEqual(['2027-01-01']);
  });

  it('no se puede restaurar lo que no está en la papelera ni anular dos veces', () => {
    const id = registrarGasto(db, { fecha: HOY, importe: $(1), categoriaId: 'cat-super', cuentaId: banco });
    anularOperacion(db, id);
    expect(() => anularOperacion(db, id)).toThrow();
    restaurarOperacion(db, id);
    expect(() => restaurarOperacion(db, id)).toThrow();
  });
});

describe('0.3 · referencia de origen (H-03)', () => {
  it('lo importado guarda archivo y fila; se exporta', () => {
    importarFilas(db, banco, [{ fecha: '2026-11-15', descripcion: 'AWS', importe: -$(1500), categoriaId: null, ref: 'galicia-nov.csv#7' }]);
    expect(db.una<{ ref_tipo: string; ref_valor: string }>("SELECT ref_tipo, ref_valor FROM operaciones WHERE descripcion = 'AWS'")).toEqual({ ref_tipo: 'csv', ref_valor: 'galicia-nov.csv#7' });
    expect(movimientosCSV(db, '2026-11-01', HOY)).toContain('galicia-nov.csv#7');
  });

  it('la misma factura escaneada dos veces se detecta como ya cargada', () => {
    const datos = { ver: 1, fecha: '2026-11-20', cuit: 30712345678, ptoVta: 3, tipoCmp: 11, nroCmp: 1234, importe: 18900, moneda: 'PES', ctz: 1 };
    const c = leerQRArca('https://www.afip.gob.ar/fe/qr/?p=' + btoa(JSON.stringify(datos)))!;
    const ref = referenciaComprobante(c);
    expect(ref).toBe('30712345678-11-3-1234');
    expect(comprobanteYaCargado(db, ref)).toBeNull();
    registrarGasto(db, { fecha: c.fecha, importe: c.importe, categoriaId: 'cat-servicios', cuentaId: banco, origen: 'qr', ref: { tipo: 'qr', valor: ref } });
    expect(comprobanteYaCargado(db, ref)?.fecha).toBe('2026-11-20');
  });
});

describe('0.4 · acciones auditadas (H-04)', () => {
  it('cotizaciones, recurrentes descartados, revisado y Monotributo dejan rastro', () => {
    const id = registrarGasto(db, { fecha: HOY, importe: $(1), categoriaId: 'cat-otros-gastos', cuentaId: banco });
    guardarCotizacion(db, { fecha: HOY, tipo: 'blue', valor: $(1200) });
    guardarTipoPreferido(db, 'blue');
    descartarRecurrente(db, 'netflix', visa);
    marcarRevisada(db, id);
    guardarCategoria(db, 'A');
    const acciones = new Set(db.todas<{ accion: string }>('SELECT accion FROM auditoria').map((a) => a.accion));
    for (const a of ['guardar_cotizacion', 'guardar_dolar_preferido', 'descartar_recurrente', 'marcar_revisada', 'guardar_categoria_monotributo']) expect(acciones.has(a), a).toBe(true);
  });
});

describe('0.5 · archivar una cuenta que paga vencimientos (H-06)', () => {
  it('pide otra cuenta de pago y la reasigna', () => {
    const vieja = altaCuenta(db, { subtipo: 'billetera', nombre: 'Vieja', saldo: 0 }, HOY);
    const usd = altaCuenta(db, { subtipo: 'efectivo', nombre: 'USD', saldo: 0, moneda: 'USD' }, HOY);
    crearCompromiso(db, { nombre: 'Luz', importe: $(10000), vence: '2026-12-10', categoriaId: 'cat-servicios', cuentaPagoId: vieja });
    expect(vencimientosQueUsan(db, vieja)).toHaveLength(1);
    expect(() => archivarCuenta(db, vieja)).toThrow(/elegí otra cuenta/);
    expect(() => archivarCuenta(db, vieja, true, usd)).toThrow(/misma moneda/);
    archivarCuenta(db, vieja, true, banco);
    expect(vencimientosQueUsan(db, banco)).toHaveLength(1);
  });
});

describe('0.6 · asistente en dólares (H-07)', () => {
  it('responde cuántos dólares hay y su equivalente informativo', () => {
    altaCuenta(db, { subtipo: 'efectivo', nombre: 'Dólares', saldo: $(300), moneda: 'USD' }, HOY);
    guardarCotizacion(db, { fecha: HOY, tipo: 'oficial', valor: $(1000) });
    const r = responder(db, '¿Cuánto tengo en dólares?', HOY);
    expect(r.respuesta).toContain('US$ 300,00'); // espacio que no se corta
    expect(r.respuesta).toContain('300.000');
    expect(responder(db, '¿me conviene comprar dólares?', HOY).respuesta).toContain('No doy recomendaciones');
  });
});

describe('0.7 · meses de presupuesto afectados por una regla (H-09)', () => {
  it('lista los meses con presupuesto que cambiarían', () => {
    guardarPresupuesto(db, { categoriaId: 'cat-super', mes: '2026-10', monto: $(50000) });
    const a = registrarGasto(db, { fecha: '2026-09-10', importe: $(100), categoriaId: 'cat-otros-gastos', cuentaId: banco, descripcion: 'Coto' });
    const b = registrarGasto(db, { fecha: '2026-11-10', importe: $(100), categoriaId: 'cat-otros-gastos', cuentaId: banco, descripcion: 'Coto' });
    const regla = guardarRegla(db, { clave: 'coto', categoriaId: 'cat-super' });
    expect(mesesDePresupuestoAfectados(db, regla, [a, b])).toEqual(['2026-11']);
  });
});
