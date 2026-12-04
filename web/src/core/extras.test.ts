import { beforeEach, describe, expect, it } from 'vitest';
import type { BaseDatos } from './db';
import { altaCuenta, cargarCuotasEnCurso } from './alta';
import { archivarCuenta, editarCuenta, registrarGasto, registrarIngreso } from './libro';
import { disponibleReal, gastosPorCategoria, saldosPorCuenta } from './panel';
import { baseDePrueba } from './prueba-db';
import { cargarEjemplo } from './ejemplo';
import { cuotasFuturas, deudaTotal, resumen } from './tarjetas';
import { movimientosCSV } from './exportar';
import { interpretar, leerImportes, type Contexto } from './texto';
import { guardarCategoria, semaforo, tablaVigente } from './monotributo';
import { responder } from './asistente';

const $ = (pesos: number) => Math.round(pesos * 100);
const HOY = '2026-11-30';
let db: BaseDatos;
beforeEach(async () => { db = await baseDePrueba(); });

describe('cuotas de compras anteriores', () => {
  it('carga solo las cuotas que faltan, sin gasto nuevo ni doble conteo con el resumen', () => {
    const visa = altaCuenta(db, { subtipo: 'tarjeta', nombre: 'Visa', cierreDia: 26, vencimientoDia: 9, saldoResumen: $(100000) }, HOY);
    cargarCuotasEnCurso(db, { tarjetaId: visa, descripcion: 'Heladera', importeCuota: $(20000), cuotas: 6, yaFacturadas: 3 }, HOY);
    expect(deudaTotal(db, visa)).toBe($(160000));
    expect(resumen(db, visa, '2026-11-26', HOY).importe).toBe($(100000)); // el resumen cerrado no cambia
    expect(resumen(db, visa, '2026-12-26', HOY).importe).toBe($(120000)); // la cuota 4 entra en el próximo
    expect(cuotasFuturas(db, HOY).map((c) => `${c.numero}/${c.de}`)).toEqual(['1/3', '2/3', '3/3']);
    expect(gastosPorCategoria(db, '2026-01-01', HOY)).toEqual([]);
  });

  it('una sola cuota pendiente entra en el próximo resumen', () => {
    const visa = altaCuenta(db, { subtipo: 'tarjeta', nombre: 'Visa', cierreDia: 26, vencimientoDia: 9 }, HOY);
    cargarCuotasEnCurso(db, { tarjetaId: visa, descripcion: 'TV', importeCuota: $(30000), cuotas: 12, yaFacturadas: 11 }, HOY);
    expect(resumen(db, visa, '2026-12-26', HOY).importe).toBe($(30000));
  });

  it('rechaza si ya se facturaron todas', () => {
    const visa = altaCuenta(db, { subtipo: 'tarjeta', nombre: 'Visa', cierreDia: 26, vencimientoDia: 9 }, HOY);
    expect(() => cargarCuotasEnCurso(db, { tarjetaId: visa, descripcion: 'TV', importeCuota: $(1), cuotas: 3, yaFacturadas: 3 }, HOY)).toThrow();
  });
});

describe('editar y archivar cuentas', () => {
  it('cambia el nombre y los días de una tarjeta', () => {
    cargarEjemplo(db);
    editarCuenta(db, 'visa', { nombre: 'Visa Signature', cierre_dia: 28, vencimiento_dia: 10 });
    const v = db.una<{ nombre: string; cierre_dia: number }>("SELECT nombre, cierre_dia FROM cuentas WHERE id = 'visa'")!;
    expect(v).toEqual({ nombre: 'Visa Signature', cierre_dia: 28 });
  });

  it('no archiva una cuenta con saldo y sí una en cero', () => {
    const banco = altaCuenta(db, { subtipo: 'banco', nombre: 'Banco', saldo: $(10) }, HOY);
    const vieja = altaCuenta(db, { subtipo: 'billetera', nombre: 'Vieja', saldo: 0 }, HOY);
    expect(() => archivarCuenta(db, banco)).toThrow(/saldo/);
    archivarCuenta(db, vieja);
    expect(saldosPorCuenta(db).map((c) => c.nombre)).toEqual(['Banco']);
  });
});

describe('exportar', () => {
  it('genera un CSV para Excel con importes con coma y gastos en negativo', () => {
    cargarEjemplo(db);
    const csv = movimientosCSV(db, '2026-11-01', '2026-11-30');
    const lineas = csv.trim().split('\r\n');
    expect(lineas[0]).toBe('Fecha;Tipo;Detalle;Categoría;Cuenta;Importe;Cuotas;Moneda;Cotización;Referencia');
    expect(lineas).toContain('12/11/2026;Gasto;Coto;Súper y almacén;Visa Galicia;-48320,00;;ARS;;');
    expect(lineas.some((l) => l.startsWith('05/11/2026;Pago de tarjeta;') && l.includes(';150000,00;'))).toBe(true);
  });
});

describe('registro por texto', () => {
  const ctx: Contexto = {
    categoriasGasto: ['cat-super', 'cat-transporte', 'cat-servicios', 'cat-vivienda', 'cat-hogar', 'cat-salud', 'cat-otros-gastos'].map((id) => ({ id, nombre: id })),
    categoriasIngreso: [{ id: 'cat-ventas', nombre: 'Ventas y cobros' }, { id: 'cat-sueldo', nombre: 'Sueldo' }, { id: 'cat-otros-ingresos', nombre: 'Otros ingresos' }],
    cuentas: [
      { id: 'galicia', nombre: 'Caja de ahorro Galicia', subtipo: 'banco' },
      { id: 'mp', nombre: 'Mercado Pago', subtipo: 'billetera' },
      { id: 'ef', nombre: 'Efectivo', subtipo: 'efectivo' },
      { id: 'visa', nombre: 'Visa Galicia', subtipo: 'tarjeta' },
    ],
  };

  it('lee importes en distintos formatos', () => {
    expect(leerImportes('18.900')).toEqual([$(18900)]);
    expect(leerImportes('18900,50')).toEqual([$(18900.5)]);
    expect(leerImportes('18 mil')).toEqual([$(18000)]);
    expect(leerImportes('1,5 millones')).toEqual([$(1500000)]);
    expect(leerImportes('$ 2.300')).toEqual([$(2300)]);
  });

  it('un gasto con categoría, medio y fecha', () => {
    const r = interpretar('Gasté 18.900 de nafta con Mercado Pago ayer', ctx, HOY);
    expect(r).toMatchObject({ tipo: 'gasto', importe: $(18900), categoriaId: 'cat-transporte', cuentaId: 'mp', fecha: '2026-11-29', descripcion: 'Nafta', faltan: [] });
  });

  it('un ingreso', () => {
    const r = interpretar('cobré 250 mil de un cliente en galicia', ctx, HOY);
    expect(r).toMatchObject({ tipo: 'ingreso', importe: $(250000), categoriaId: 'cat-ventas', cuentaId: 'galicia' });
  });

  it('una compra en cuotas, con total o con valor de cuota', () => {
    expect(interpretar('heladera en 6 cuotas de 45.000 con la visa', ctx, HOY)).toMatchObject({ tipo: 'cuotas', cuotas: 6, importe: $(270000), cuentaId: 'visa', categoriaId: 'cat-hogar' });
    expect(interpretar('zapatillas 84.000 en 3 cuotas visa', ctx, HOY)).toMatchObject({ tipo: 'cuotas', cuotas: 3, importe: $(84000) });
  });

  it('pagar la tarjeta es un movimiento entre cuentas', () => {
    expect(interpretar('pagué la visa 120.000 desde galicia', ctx, HOY)).toMatchObject({ tipo: 'transferencia', cuentaId: 'galicia', destinoId: 'visa', importe: $(120000) });
  });

  it('una fecha con día y avisa lo que falta', () => {
    const r = interpretar('super 5.000 el 15', ctx, HOY);
    expect(r.fecha).toBe('2026-11-15');
    expect(r.faltan).toEqual(['con qué pagaste']);
    expect(interpretar('algo raro', ctx, HOY).faltan).toEqual(['categoría', 'con qué pagaste', 'importe']);
  });
});

describe('monotributo', () => {
  it('usa la tabla vigente según la fecha', () => {
    expect(tablaVigente('2026-11-30')?.vigenteDesde).toBe('2026-08-01');
    expect(tablaVigente('2026-07-31')).toBeNull();
    expect(tablaVigente('2026-11-30')?.topes.A).toBe(1200941045);
  });

  it('suma lo cobrado en 12 meses y calcula el semáforo', () => {
    const banco = altaCuenta(db, { subtipo: 'banco', nombre: 'Banco', saldo: 0 }, HOY);
    registrarIngreso(db, { fecha: '2026-03-10', importe: $(6000000), categoriaId: 'cat-ventas', cuentaId: banco });
    registrarIngreso(db, { fecha: '2026-10-10', importe: $(4000000), categoriaId: 'cat-ventas', cuentaId: banco });
    registrarIngreso(db, { fecha: '2025-11-30', importe: $(9999999), categoriaId: 'cat-ventas', cuentaId: banco }); // fuera de los 12 meses
    registrarIngreso(db, { fecha: '2026-10-10', importe: $(500000), categoriaId: 'cat-sueldo', cuentaId: banco }); // no es facturación
    let s = semaforo(db, HOY);
    expect(s.ingresos).toBe($(10000000));
    expect(s.categoriaSegunIngresos).toBe('A');
    expect(s.color).toBeNull();
    guardarCategoria(db, 'A');
    s = semaforo(db, HOY);
    expect(s.porcentaje).toBe(83.3);
    expect(s.color).toBe('amarillo');
    expect(s.margen).toBe(1200941045 - $(10000000));
  });
});

describe('asistente', () => {
  beforeEach(() => cargarEjemplo(db));

  it('responde el disponible con sus citas', () => {
    const r = responder(db, '¿Cuánto puedo gastar?', '2026-11-27');
    expect(r.entendida).toBe(true);
    expect(r.respuesta).toContain('320.050');
    expect(r.citas.some((c) => c.texto === 'Vence Alquiler')).toBe(true);
  });

  it('cuánto gasté en una categoría, citando los movimientos', () => {
    registrarGasto(db, { fecha: '2026-11-25', importe: $(10000), categoriaId: 'cat-super', cuentaId: 'efectivo', descripcion: 'Chino' });
    const r = responder(db, '¿cuánto gasté en el super este mes?', HOY);
    expect(r.respuesta).toContain('58.320');
    expect(r.citas.map((c) => c.texto)).toEqual(['Coto · Súper y almacén', 'Chino · Súper y almacén']);
  });

  it('deuda de tarjeta y vencimientos', () => {
    expect(responder(db, 'cuánto debo de tarjeta', HOY).respuesta).toContain('536.450');
    expect(responder(db, '¿qué vence esta semana?', HOY).citas.map((c) => c.texto)).toEqual(['Alquiler', 'Internet']); // los resúmenes vencen el 9 y el 12/12
  });

  it('no da consejos de inversión y avisa cuando no entiende', () => {
    expect(responder(db, '¿me conviene comprar dólares?', HOY).respuesta).toContain('No doy recomendaciones');
    expect(responder(db, 'contame un chiste', HOY).entendida).toBe(false);
  });

  it('el disponible del asistente coincide con el del panel', () => {
    const d = disponibleReal(db, HOY, '2026-12-14');
    expect(responder(db, 'cuánto me queda', HOY).respuesta).toContain(new Intl.NumberFormat('es-AR').format(d.disponible / 100));
  });
});
