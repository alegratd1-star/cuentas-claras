import { beforeEach, describe, expect, it } from 'vitest';
import type { BaseDatos } from './db';
import { altaCuenta } from './alta';
import { paraRevisar, registrarGasto } from './libro';
import { saldosPorCuenta } from './panel';
import { baseDePrueba } from './prueba-db';
import { detectarColumnas, detectarSeparador, importarFilas, leerCSV, leerFecha, leerImporte, posiblesDuplicados, proponerImportacion } from './importar';
import { describirComprobante, leerQRArca } from './qr-arca';

const $ = (pesos: number) => Math.round(pesos * 100);
const HOY = '2026-11-30';
let db: BaseDatos;
beforeEach(async () => { db = await baseDePrueba(); });

const CATS = [
  { id: 'cat-super', nombre: 'Súper' }, { id: 'cat-transporte', nombre: 'Transporte' },
  { id: 'cat-servicios', nombre: 'Servicios' }, { id: 'cat-otros-gastos', nombre: 'Otros gastos' },
];

describe('lectura de CSV', () => {
  it('detecta el separador y respeta comillas', () => {
    const t = '﻿Fecha;Descripción;Importe\r\n01/11/2026;"Coto; sucursal 5";-48.320,00\r\n02/11/2026;"Dijo ""hola""";1.000,50\r\n';
    expect(detectarSeparador(t)).toBe(';');
    expect(leerCSV(t)).toEqual([['Fecha', 'Descripción', 'Importe'], ['01/11/2026', 'Coto; sucursal 5', '-48.320,00'], ['02/11/2026', 'Dijo "hola"', '1.000,50']]);
  });

  it('interpreta fechas e importes en formatos comunes', () => {
    expect(leerFecha('31/10/2026')).toBe('2026-10-31');
    expect(leerFecha('31-10-26')).toBe('2026-10-31');
    expect(leerFecha('2026-10-31 14:05:00')).toBe('2026-10-31');
    expect(leerFecha('31/02/2026')).toBeNull();
    expect(leerImporte('-48.320,00')).toBe(-$(48320));
    expect(leerImporte('1,234.56')).toBe($(1234.56));
    expect(leerImporte('$ 18.900')).toBe($(18900));
    expect(leerImporte('(1.500,00)')).toBe(-$(1500));
    expect(leerImporte('250,5')).toBe($(250.5));
    expect(leerImporte('abc')).toBeNull();
  });

  it('encuentra el encabezado aunque haya filas de título antes, con débito y crédito separados', () => {
    const csv = 'Banco Ejemplo\nCuenta 123\nFecha,Concepto,Débito,Crédito,Saldo\n05/11/2026,Pago luz,"12.000,00",,"88.000,00"\n06/11/2026,Transferencia recibida,,"50.000,00","138.000,00"\n';
    const filas = leerCSV(csv, ',');
    const { encabezado, columnas } = detectarColumnas(filas);
    expect(encabezado).toBe(2);
    expect(columnas).toEqual({ fecha: 0, descripcion: 1, importe: null, debito: 2, credito: 3 });
  });
});

describe('importación con conciliación', () => {
  let banco: string;
  beforeEach(() => { banco = altaCuenta(db, { subtipo: 'banco', nombre: 'Banco', saldo: $(500000) }, '2026-10-31'); });

  const CSV = [
    'Fecha;Descripción;Importe',
    '03/11/2026;COTO SUC 45;-48.320,00',
    '05/11/2026;YPF Av. Libertador;-25.000,00',
    '05/11/2026;YPF Av. Libertador;-25.000,00',
    '06/11/2026;Transferencia de cliente;150.000,00',
    'xx;sin fecha;10',
  ].join('\n');

  it('marca lo ya cargado (fecha cercana, mismo importe), lo repetido en el archivo y lo inválido', () => {
    registrarGasto(db, { fecha: '2026-11-02', importe: $(48320), categoriaId: 'cat-super', cuentaId: banco, descripcion: 'Coto' });
    const filas = leerCSV(CSV);
    const { encabezado, columnas } = detectarColumnas(filas);
    const p = proponerImportacion(db, filas, encabezado, columnas!, banco, CATS);
    expect(p.map((f) => f.estado)).toEqual(['duplicada', 'nueva', 'repetida_en_archivo', 'nueva', 'invalida']);
    expect(p[0].coincideCon?.descripcion).toBe('Coto');
    expect(p[1].categoriaId).toBe('cat-transporte');
  });

  it('importa solo lo nuevo, sin duplicar, y todo queda para revisar', () => {
    registrarGasto(db, { fecha: '2026-11-02', importe: $(48320), categoriaId: 'cat-super', cuentaId: banco, descripcion: 'Coto' });
    const filas = leerCSV(CSV);
    const { encabezado, columnas } = detectarColumnas(filas);
    const nuevas = proponerImportacion(db, filas, encabezado, columnas!, banco, CATS).filter((f) => f.estado === 'nueva');
    importarFilas(db, banco, nuevas.map((f) => ({ fecha: f.fecha!, descripcion: f.descripcion, importe: f.importe!, categoriaId: f.categoriaId })));
    expect(saldosPorCuenta(db).find((c) => c.id === banco)?.saldo).toBe($(500000 - 48320 - 25000 + 150000));
    expect(paraRevisar(db).map((r) => r.descripcion).sort()).toEqual(['Transferencia de cliente', 'YPF Av. Libertador']);
    // Importar el mismo archivo otra vez no agrega nada.
    expect(proponerImportacion(db, filas, encabezado, columnas!, banco, CATS).filter((f) => f.estado === 'nueva')).toEqual([]);
  });

  it('en una tarjeta, los pagos del resumen no se importan (se cargan desde la cuenta que paga)', () => {
    const visa = altaCuenta(db, { subtipo: 'tarjeta', nombre: 'Visa', cierreDia: 26, vencimientoDia: 9 }, '2026-10-31');
    const filas = leerCSV('Fecha;Detalle;Monto\n10/11/2026;NETFLIX;-6.500,00\n12/11/2026;SU PAGO EN PESOS;120.000,00\n');
    const { encabezado, columnas } = detectarColumnas(filas);
    expect(proponerImportacion(db, filas, encabezado, columnas!, visa, CATS).map((f) => f.estado)).toEqual(['nueva', 'pago_tarjeta']);
  });

  it('si una fila falla, no se graba ninguna', () => {
    expect(() => importarFilas(db, banco, [
      { fecha: '2026-11-03', descripcion: 'ok', importe: -$(100), categoriaId: null },
      { fecha: 'mal', descripcion: 'rota', importe: -$(100), categoriaId: null },
    ])).toThrow();
    expect(db.una<{ n: number }>("SELECT COUNT(*) AS n FROM operaciones WHERE origen = 'importacion'")!.n).toBe(0);
  });
});

describe('QR de factura de ARCA', () => {
  const datos = { ver: 1, fecha: '2026-11-20', cuit: 30712345678, ptoVta: 3, tipoCmp: 11, nroCmp: 1234, importe: 18900.5, moneda: 'PES', ctz: 1, tipoDocRec: 80, nroDocRec: 20111111112, tipoCodAut: 'E', codAut: 76123456789012 };
  const url = 'https://www.afip.gob.ar/fe/qr/?p=' + btoa(JSON.stringify(datos));

  it('lee los datos del comprobante', () => {
    const c = leerQRArca(url)!;
    expect(c).toMatchObject({ fecha: '2026-11-20', cuit: '30712345678', puntoVenta: 3, tipo: 11, tipoNombre: 'Factura C', numero: 1234, importe: $(18900.5), moneda: 'PES' });
    expect(describirComprobante(c)).toBe('Factura C 00003-00001234 · CUIT 30-71234567-8');
  });

  it('rechaza QR que no son de ARCA o vienen rotos', () => {
    expect(leerQRArca('https://ejemplo.com/fe/qr/?p=' + btoa(JSON.stringify(datos)))).toBeNull();
    expect(leerQRArca('https://www.afip.gob.ar/fe/qr/?p=no-es-base64')).toBeNull();
    expect(leerQRArca('hola')).toBeNull();
  });

  it('avisa si ya hay un gasto con el mismo importe en fechas cercanas', () => {
    const banco = altaCuenta(db, { subtipo: 'banco', nombre: 'Banco', saldo: $(100000) }, HOY);
    registrarGasto(db, { fecha: '2026-11-21', importe: $(18900.5), categoriaId: 'cat-servicios', cuentaId: banco, descripcion: 'Internet' });
    expect(posiblesDuplicados(db, $(18900.5), '2026-11-20').map((d) => d.descripcion)).toEqual(['Internet']);
    expect(posiblesDuplicados(db, $(18900.5), '2026-11-10')).toEqual([]);
  });
});
