import { beforeEach, describe, expect, it } from 'vitest';
import type { BaseDatos } from './db';
import { altaCuenta } from './alta';
import { disponibleReal } from './panel';
import { baseDePrueba } from './prueba-db';
import { aportar, apartadoEnMetas, archivarMeta, crearMeta, editarMeta, estadoMetas } from './metas';
import { responder } from './asistente';

const $ = (pesos: number) => Math.round(pesos * 100);
const HOY = '2026-11-30';
let db: BaseDatos;
const meta = (id: string) => estadoMetas(db, HOY, true).find((m) => m.id === id)!;

beforeEach(async () => {
  db = await baseDePrueba();
  altaCuenta(db, { subtipo: 'banco', nombre: 'Banco', saldo: $(500000) }, '2026-01-01');
  altaCuenta(db, { subtipo: 'efectivo', nombre: 'USD', saldo: $(2000), moneda: 'USD' }, '2026-01-01');
});

describe('metas de ahorro', () => {
  it('avance y porcentaje con aportes y retiros; se marca completada al llegar', () => {
    const id = crearMeta(db, { nombre: 'Vacaciones', objetivo: $(600000), fechaObjetivo: '2027-05-31' });
    aportar(db, id, { fecha: '2026-10-01', importe: $(100000) });
    aportar(db, id, { fecha: '2026-11-01', importe: $(150000) });
    aportar(db, id, { fecha: '2026-11-15', importe: -$(50000), nota: 'Arreglo del auto' });
    expect(meta(id)).toMatchObject({ acumulado: $(200000), falta: $(400000), porcentaje: 33, completada: false });
    aportar(db, id, { fecha: HOY, importe: $(400000) });
    expect(meta(id)).toMatchObject({ porcentaje: 100, completada: true, falta: 0 });
    expect(db.una<{ c: string | null }>('SELECT completada_en AS c FROM metas WHERE id = ?', [id])!.c).not.toBeNull();
  });

  it('calcula el aporte mensual necesario según la fecha y la fecha probable según el ritmo', () => {
    const id = crearMeta(db, { nombre: 'Notebook', objetivo: $(1200000), fechaObjetivo: '2027-05-30' });
    aportar(db, id, { fecha: '2026-09-15', importe: $(150000) });
    aportar(db, id, { fecha: '2026-10-15', importe: $(150000) });
    aportar(db, id, { fecha: '2026-11-15', importe: $(150000) });
    const m = meta(id);
    expect(m.mesesRestantes).toBe(6);
    expect(m.aporteMensualNecesario).toBe($(125000)); // falta 750.000 en 6 meses
    expect(m.ritmoMensual).toBe($(150000));
    expect(m.fechaEstimada).toBe('2027-04-30'); // 750.000 / 150.000 = 5 meses
  });

  it('sin fecha deseada no hay aporte necesario, y sin aportes recientes no hay fecha estimada', () => {
    const id = crearMeta(db, { nombre: 'Fondo de emergencia', objetivo: $(1000000) });
    expect(meta(id)).toMatchObject({ mesesRestantes: null, aporteMensualNecesario: null, ritmoMensual: 0, fechaEstimada: null });
  });

  it('lo apartado en pesos se descuenta del disponible real como línea propia; en dólares, de los dólares', () => {
    const antes = disponibleReal(db, HOY, '2026-12-14');
    const pesos = crearMeta(db, { nombre: 'Vacaciones', objetivo: $(600000) });
    const usd = crearMeta(db, { nombre: 'Viaje', moneda: 'USD', objetivo: $(3000) });
    aportar(db, pesos, { fecha: HOY, importe: $(80000) });
    aportar(db, usd, { fecha: HOY, importe: $(500) });
    const d = disponibleReal(db, HOY, '2026-12-14');
    expect(d.apartadoMetas).toBe($(80000));
    expect(d.disponible).toBe(antes.disponible - $(80000));
    expect(d.dolares.apartadoMetas).toBe($(500));
    expect(d.dolares.disponible).toBe($(1500));
    expect(apartadoEnMetas(db)).toEqual({ ARS: $(80000), USD: $(500) });
  });

  it('archivar una meta libera lo apartado y conserva el historial', () => {
    const id = crearMeta(db, { nombre: 'Bici', objetivo: $(300000) });
    aportar(db, id, { fecha: HOY, importe: $(50000) });
    archivarMeta(db, id);
    expect(apartadoEnMetas(db).ARS).toBe(0);
    expect(estadoMetas(db, HOY)).toEqual([]);
    expect(meta(id)).toMatchObject({ archivada: true, acumulado: $(50000) });
    expect(() => aportar(db, id, { fecha: HOY, importe: $(1) })).toThrow(/archivada/);
  });

  it('no permite retirar más de lo juntado ni datos inválidos', () => {
    const id = crearMeta(db, { nombre: 'Bici', objetivo: $(300000) });
    aportar(db, id, { fecha: HOY, importe: $(10000) });
    expect(() => aportar(db, id, { fecha: HOY, importe: -$(10001) })).toThrow(/retirar/);
    expect(() => aportar(db, id, { fecha: HOY, importe: 0 })).toThrow();
    expect(() => crearMeta(db, { nombre: '', objetivo: 1 })).toThrow();
    expect(() => crearMeta(db, { nombre: 'X', objetivo: 0 })).toThrow();
    expect(() => editarMeta(db, id, { objetivo: -5 })).toThrow();
  });

  it('bajar el objetivo puede completar la meta y subirlo la vuelve a abrir', () => {
    const id = crearMeta(db, { nombre: 'Bici', objetivo: $(300000) });
    aportar(db, id, { fecha: HOY, importe: $(200000) });
    editarMeta(db, id, { objetivo: $(200000) });
    expect(meta(id).completada).toBe(true);
    editarMeta(db, id, { objetivo: $(250000) });
    expect(meta(id).completada).toBe(false);
    expect(db.una<{ c: string | null }>('SELECT completada_en AS c FROM metas WHERE id = ?', [id])!.c).toBeNull();
  });

  it('el asistente responde cuánto falta para las metas, con citas', () => {
    const id = crearMeta(db, { nombre: 'Vacaciones', objetivo: $(600000), fechaObjetivo: '2027-05-31' });
    aportar(db, id, { fecha: HOY, importe: $(150000) });
    const r = responder(db, '¿Cuánto me falta para mis metas?', HOY);
    expect(r.respuesta).toContain('450.000');
    expect(r.citas[0].texto).toContain('Vacaciones');
  });
});
