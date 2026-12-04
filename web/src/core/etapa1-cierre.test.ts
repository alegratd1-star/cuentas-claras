import { beforeEach, describe, expect, it } from 'vitest';
import type { BaseDatos } from './db';
import { altaCuenta } from './alta';
import { cambiarCategoria, marcarRevisada, paraRevisar, registrarGasto, registrarIngreso, registrarTransferencia } from './libro';
import { disponibleReal, gastosPorCategoria, proyeccionCierre, resumenMes, saldosPorCuenta } from './panel';
import { migrar, VERSION_ESQUEMA } from './esquema';
import { baseDePrueba } from './prueba-db';
import { cargarEjemplo } from './ejemplo';

const $ = (pesos: number) => Math.round(pesos * 100);
const HOY = '2026-11-30';
let db: BaseDatos;
beforeEach(async () => { db = await baseDePrueba(); });

describe('esquema', () => {
  it('queda en la última versión y migrar de nuevo no rompe nada', () => {
    expect(db.una<{ valor: string }>("SELECT valor FROM meta WHERE clave = 'version_esquema'")!.valor).toBe(String(VERSION_ESQUEMA));
    migrar(db);
    expect(db.todas<{ name: string }>("SELECT name FROM pragma_table_info('operaciones')").map((c) => c.name)).toContain('revisada');
  });
});

describe('bandeja de revisión', () => {
  let banco: string;
  beforeEach(() => { banco = altaCuenta(db, { subtipo: 'banco', nombre: 'Banco', saldo: $(100000) }, HOY); });

  it('lo cargado por texto/voz o en "Otros" queda para revisar; lo manual no', () => {
    registrarGasto(db, { fecha: HOY, importe: $(1000), categoriaId: 'cat-super', cuentaId: banco, descripcion: 'manual' });
    registrarGasto(db, { fecha: HOY, importe: $(2000), categoriaId: 'cat-super', cuentaId: banco, descripcion: 'dictado', origen: 'voz' });
    registrarGasto(db, { fecha: HOY, importe: $(3000), categoriaId: 'cat-otros-gastos', cuentaId: banco, descripcion: 'raro' });
    expect(paraRevisar(db).map((r) => r.descripcion).sort()).toEqual(['dictado', 'raro']);
  });

  it('cambiar la categoría mueve el gasto de categoría sin tocar saldos', () => {
    const id = registrarGasto(db, { fecha: HOY, importe: $(3000), categoriaId: 'cat-otros-gastos', cuentaId: banco, descripcion: 'YPF' });
    const antes = saldosPorCuenta(db);
    cambiarCategoria(db, id, 'cat-transporte');
    expect(gastosPorCategoria(db, HOY, HOY).map((g) => [g.id, g.total])).toEqual([['cat-transporte', $(3000)]]);
    expect(saldosPorCuenta(db)).toEqual(antes);
    expect(paraRevisar(db)).toEqual([]);
    expect(db.una<{ s: number }>('SELECT SUM(importe) AS s FROM asientos')!.s).toBe(0);
  });

  it('no deja pasar un gasto a una categoría de ingresos ni recategorizar una transferencia', () => {
    const g = registrarGasto(db, { fecha: HOY, importe: $(10), categoriaId: 'cat-otros-gastos', cuentaId: banco });
    expect(() => cambiarCategoria(db, g, 'cat-ventas')).toThrow(/ingresos/);
    const mp = altaCuenta(db, { subtipo: 'billetera', nombre: 'MP', saldo: 0 }, HOY);
    const t = registrarTransferencia(db, { fecha: HOY, importe: $(10), desdeId: banco, haciaId: mp });
    expect(() => cambiarCategoria(db, t, 'cat-super')).toThrow(/entre cuentas/);
  });

  it('marcar como revisada lo saca de la bandeja', () => {
    const id = registrarIngreso(db, { fecha: HOY, importe: $(5), categoriaId: 'cat-ventas', cuentaId: banco, origen: 'texto' });
    marcarRevisada(db, id);
    expect(paraRevisar(db)).toEqual([]);
  });
});

describe('préstamos', () => {
  it('un préstamo es deuda: no suma al disponible y se paga como movimiento entre cuentas', () => {
    const banco = altaCuenta(db, { subtipo: 'banco', nombre: 'Banco', saldo: $(500000) }, HOY);
    const prestamo = altaCuenta(db, { subtipo: 'prestamo', nombre: 'Préstamo personal', saldo: $(1200000) }, HOY);
    expect(disponibleReal(db, HOY, '2026-12-14').disponible).toBe($(500000));
    registrarTransferencia(db, { fecha: HOY, importe: $(100000), desdeId: banco, haciaId: prestamo });
    expect(saldosPorCuenta(db).find((c) => c.id === prestamo)?.saldo).toBe($(1100000));
    expect(gastosPorCategoria(db, '2026-01-01', HOY)).toEqual([]);
  });
});

describe('proyección y resumen del mes', () => {
  it('proyecta el cierre con el gasto diario pagado con cuentas', () => {
    const banco = altaCuenta(db, { subtipo: 'banco', nombre: 'Banco', saldo: $(300000) }, '2026-11-01');
    const visa = altaCuenta(db, { subtipo: 'tarjeta', nombre: 'Visa', cierreDia: 26, vencimientoDia: 9 }, '2026-11-01');
    registrarGasto(db, { fecha: '2026-11-05', importe: $(15000), categoriaId: 'cat-super', cuentaId: banco });
    registrarGasto(db, { fecha: '2026-11-06', importe: $(99000), categoriaId: 'cat-ocio', cuentaId: visa }); // con tarjeta: no cuenta
    const p = proyeccionCierre(db, '2026-11-15');
    expect(p.finDeMes).toBe('2026-11-30');
    expect(p.gastoDiario).toBe($(1000));
    expect(p.diasRestantes).toBe(15);
    expect(p.estimado).toBe(p.disponibleFinDeMes - $(15000));
  });

  it('el resumen del mes suma ingresos y gastos por categoría', () => {
    cargarEjemplo(db);
    registrarIngreso(db, { fecha: '2026-11-10', importe: $(400000), categoriaId: 'cat-ventas', cuentaId: 'galicia' });
    const r = resumenMes(db, '2026-11-01', HOY);
    expect(r.totalIngresos).toBe($(400000));
    expect(r.totalGastos).toBe($(30130 + 48320 + 130000));
    expect(r.deudaTarjetas).toBe($(536450));
  });
});

describe('detalle del registro por texto', () => {
  it('saca el número y el verbo, sin pegar palabras', async () => {
    const { interpretar } = await import('./texto');
    const ctx = { categoriasGasto: [{ id: 'cat-super', nombre: 'Súper' }], categoriasIngreso: [], cuentas: [{ id: 'ef', nombre: 'Efectivo', subtipo: 'efectivo' }] };
    expect(interpretar('gasté 4.500 en el kiosco con efectivo', ctx, HOY).descripcion).toBe('Kiosco con efectivo');
  });
});
