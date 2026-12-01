import { beforeEach, describe, expect, it } from 'vitest';
import type { BaseDatos } from './db';
import { altaCuenta } from './alta';
import { cambiarCategoria, registrarGasto, registrarIngreso } from './libro';
import { gastosPorCategoria } from './panel';
import { baseDePrueba } from './prueba-db';
import { detectarColumnas, leerCSV, proponerImportacion } from './importar';
import {
  anterioresQueCoinciden, aplicarReglaAAnteriores, borrarRegla, categorizar, claveComercio, editarRegla,
  guardarRegla, listarReglas, proponerRegla,
} from './reglas';

const $ = (pesos: number) => Math.round(pesos * 100);
const HOY = '2026-11-30';
let db: BaseDatos;
let banco: string;
let visa: string;
beforeEach(async () => {
  db = await baseDePrueba();
  banco = altaCuenta(db, { subtipo: 'banco', nombre: 'Banco', saldo: $(500000) }, '2026-11-01');
  visa = altaCuenta(db, { subtipo: 'tarjeta', nombre: 'Visa', cierreDia: 26, vencimientoDia: 9 }, '2026-11-01');
});

describe('clave de comercio', () => {
  it('ignora sucursales, números, fechas, cuotas y prefijos de pago', () => {
    expect(claveComercio('COTO SUC 45')).toBe('coto');
    expect(claveComercio('Coto suc. 12')).toBe('coto');
    expect(claveComercio('MERPAGO*SPOTIFY')).toBe('spotify');
    expect(claveComercio('YPF Av. Libertador 1200')).toBe('ypf libertador');
    expect(claveComercio('FRAVEGA CUOTA 03/12')).toBe('fravega');
    expect(claveComercio('Débito automático EDENOR 15/11/2026')).toBe('edenor');
  });
});

describe('categorizar con prioridades', () => {
  it('sin reglas usa la tabla de palabras; sin coincidencias, nada', () => {
    expect(categorizar(db, { descripcion: 'YPF Ruta 8', tipo: 'gasto' })).toMatchObject({ categoriaId: 'cat-transporte', fuente: 'palabras' });
    expect(categorizar(db, { descripcion: 'Kiosco Pepe', tipo: 'gasto' })).toMatchObject({ categoriaId: null, fuente: null });
  });

  it('una regla propia gana sobre las palabras clave', () => {
    guardarRegla(db, { clave: 'ypf', categoriaId: 'cat-negocio' });
    expect(categorizar(db, { descripcion: 'YPF Ruta 8', tipo: 'gasto' })).toMatchObject({ categoriaId: 'cat-negocio', fuente: 'regla' });
  });

  it('prioridad: CUIT > exacta por cuenta > exacta > contiene más larga', () => {
    guardarRegla(db, { clave: 'mercado', categoriaId: 'cat-otros-gastos' });
    guardarRegla(db, { clave: 'mercado libre', categoriaId: 'cat-hogar' });
    expect(categorizar(db, { descripcion: 'MERCADO LIBRE compra', tipo: 'gasto' }).categoriaId).toBe('cat-hogar');
    guardarRegla(db, { clave: 'mercado libre', alcance: 'exacta', categoriaId: 'cat-ocio' });
    expect(categorizar(db, { descripcion: 'Mercado Libre', tipo: 'gasto' }).categoriaId).toBe('cat-ocio');
    guardarRegla(db, { clave: 'mercado libre', alcance: 'exacta', cuentaId: visa, categoriaId: 'cat-negocio' });
    expect(categorizar(db, { descripcion: 'Mercado Libre', tipo: 'gasto', cuentaId: visa }).categoriaId).toBe('cat-negocio');
    expect(categorizar(db, { descripcion: 'Mercado Libre', tipo: 'gasto', cuentaId: banco }).categoriaId).toBe('cat-ocio');
    guardarRegla(db, { clave: 'x', cuit: '30712345678', categoriaId: 'cat-servicios' });
    expect(categorizar(db, { descripcion: 'Mercado Libre', tipo: 'gasto', cuentaId: visa, cuit: '30712345678' }).categoriaId).toBe('cat-servicios');
  });

  it('las reglas de ingresos no se aplican a gastos', () => {
    guardarRegla(db, { clave: 'acme', categoriaId: 'cat-ventas' });
    expect(categorizar(db, { descripcion: 'Transferencia ACME', tipo: 'ingreso' }).categoriaId).toBe('cat-ventas');
    expect(categorizar(db, { descripcion: 'ACME insumos', tipo: 'gasto' }).fuente).not.toBe('regla');
  });
});

describe('aprender de una corrección', () => {
  it('propone la regla después de corregir, sin crearla sola', () => {
    const id = registrarGasto(db, { fecha: HOY, importe: $(5000), categoriaId: 'cat-otros-gastos', cuentaId: visa, descripcion: 'SPOTIFY P1234' });
    cambiarCategoria(db, id, 'cat-ocio');
    expect(proponerRegla(db, id)).toMatchObject({ clave: 'spotify', categoriaId: 'cat-ocio', yaExiste: false });
    expect(listarReglas(db)).toEqual([]); // no se aprende sin confirmar
    guardarRegla(db, { clave: 'spotify', categoriaId: 'cat-ocio', origen: 'aprendida' });
    expect(proponerRegla(db, id)?.yaExiste).toBe(true);
    expect(categorizar(db, { descripcion: 'MERPAGO*SPOTIFY', tipo: 'gasto' }).categoriaId).toBe('cat-ocio');
  });

  it('crear una regla NO cambia movimientos anteriores; aplicarla cambia solo los elegidos y deja auditoría', () => {
    const a = registrarGasto(db, { fecha: '2026-10-05', importe: $(1000), categoriaId: 'cat-otros-gastos', cuentaId: banco, descripcion: 'Netflix' });
    const b = registrarGasto(db, { fecha: '2026-11-05', importe: $(1000), categoriaId: 'cat-otros-gastos', cuentaId: banco, descripcion: 'NETFLIX.COM' });
    const otro = registrarGasto(db, { fecha: '2026-11-06', importe: $(2000), categoriaId: 'cat-otros-gastos', cuentaId: banco, descripcion: 'Kiosco' });
    const regla = guardarRegla(db, { clave: 'netflix', categoriaId: 'cat-ocio', origen: 'aprendida' });
    expect(gastosPorCategoria(db, '2026-01-01', HOY).find((g) => g.id === 'cat-ocio')).toBeUndefined();
    expect(anterioresQueCoinciden(db, regla).map((o) => o.id).sort()).toEqual([a, b].sort());
    // Elige solo uno, e intenta colar uno que no coincide: se ignora.
    expect(aplicarReglaAAnteriores(db, regla, [b, otro])).toBe(1);
    const ocio = gastosPorCategoria(db, '2026-01-01', HOY).find((g) => g.id === 'cat-ocio');
    expect(ocio?.total).toBe($(1000));
    expect(db.una<{ n: number }>("SELECT COUNT(*) AS n FROM auditoria WHERE accion = 'aplicar_regla_a_anteriores'")!.n).toBe(1);
  });
});

describe('editar, desactivar y borrar reglas', () => {
  it('una regla desactivada o borrada deja de aplicarse', () => {
    const id = guardarRegla(db, { clave: 'uber', categoriaId: 'cat-ocio' });
    expect(categorizar(db, { descripcion: 'UBER TRIP', tipo: 'gasto' }).categoriaId).toBe('cat-ocio');
    editarRegla(db, id, { activa: false });
    expect(categorizar(db, { descripcion: 'UBER TRIP', tipo: 'gasto' })).toMatchObject({ categoriaId: 'cat-transporte', fuente: 'palabras' });
    editarRegla(db, id, { activa: true, categoriaId: 'cat-negocio' });
    expect(categorizar(db, { descripcion: 'UBER TRIP', tipo: 'gasto' }).categoriaId).toBe('cat-negocio');
    borrarRegla(db, id);
    expect(listarReglas(db)).toEqual([]);
  });

  it('guardar la misma regla dos veces actualiza en vez de duplicar', () => {
    guardarRegla(db, { clave: 'Coto', categoriaId: 'cat-super' });
    guardarRegla(db, { clave: 'coto', categoriaId: 'cat-hogar' });
    expect(listarReglas(db).map((r) => [r.clave, r.categoria_id])).toEqual([['coto', 'cat-hogar']]);
  });

  it('rechaza claves muy cortas y categorías que no son de gasto o ingreso', () => {
    expect(() => guardarRegla(db, { clave: 'a', categoriaId: 'cat-super' })).toThrow();
    expect(() => guardarRegla(db, { clave: 'coto', categoriaId: banco })).toThrow();
  });
});

describe('la importación usa las reglas', () => {
  it('propone la categoría de la regla para gastos e ingresos', () => {
    guardarRegla(db, { clave: 'netflix', categoriaId: 'cat-ocio' });
    guardarRegla(db, { clave: 'acme', categoriaId: 'cat-ventas' });
    registrarIngreso(db, { fecha: '2026-10-01', importe: $(1), categoriaId: 'cat-otros-ingresos', cuentaId: banco });
    const filas = leerCSV('Fecha;Descripción;Importe\n10/11/2026;NETFLIX.COM;-6.500,00\n12/11/2026;TRF ACME SA;150.000,00\n');
    const { encabezado, columnas } = detectarColumnas(filas);
    const p = proponerImportacion(db, filas, encabezado, columnas!, banco, []);
    expect(p.map((f) => f.categoriaId)).toEqual(['cat-ocio', 'cat-ventas']);
  });
});
