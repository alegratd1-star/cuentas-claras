import { beforeEach, describe, expect, it } from 'vitest';
import type { BaseDatos } from './db';
import { baseDePrueba } from './prueba-db';
import { altaCuenta } from './alta';
import { crearCompromiso, registrarGasto } from './libro';
import {
  aportar, apartadoEnMetas, crearMeta, editarMeta, estadoMetas, gastosAnualesDetectados, gastosFijosMensuales, renovarMetas, sugerenciaFondoEmergencia,
} from './metas';
import { disponibleReal } from './panel';

const $ = (p: number) => Math.round(p * 100);
const HOY = '2026-12-01';
let db: BaseDatos;
let banco: string;
beforeEach(async () => {
  db = await baseDePrueba();
  banco = altaCuenta(db, { subtipo: 'banco', nombre: 'Banco', saldo: $(500000) }, '2024-10-01');
});

const anual = (fecha: string, renovar = true, objetivo = 120000) =>
  crearMeta(db, { nombre: 'Seguro del auto', objetivo: $(objetivo), fechaObjetivo: fecha, tipo: 'anual', renovar });
const meta = (id: string, hoy = HOY) => estadoMetas(db, hoy).find((m) => m.id === id)!;

describe('A6 · gastos anuales', () => {
  it('calcula el aporte mensual hasta la fecha del pago y necesita fecha', () => {
    const id = anual('2027-12-01');
    expect(meta(id)).toMatchObject({ tipo: 'anual', renovar: true, mesesRestantes: 12, aporteMensualNecesario: $(10000) });
    expect(() => crearMeta(db, { nombre: 'Patente', objetivo: $(1), tipo: 'anual' })).toThrow('necesita la fecha');
    expect(() => editarMeta(db, id, { fechaObjetivo: null })).toThrow('necesita la fecha');
  });

  it('lo apartado se descuenta del disponible como cualquier meta', () => {
    const id = anual('2027-06-01');
    const antes = disponibleReal(db, HOY, '2026-12-15').disponible;
    aportar(db, id, { fecha: HOY, importe: $(30000) });
    expect(disponibleReal(db, HOY, '2026-12-15').disponible).toBe(antes - $(30000));
  });

  it('pasada la fecha se renueva: lo juntado se da por usado y arranca el año siguiente', () => {
    const id = anual('2026-11-20');
    aportar(db, id, { fecha: '2026-06-01', importe: $(100000) });
    expect(renovarMetas(db, '2026-11-20')).toBe(0); // el día del pago todavía está apartado
    expect(renovarMetas(db, HOY)).toBe(1);
    const m = meta(id);
    expect(m).toMatchObject({ fechaObjetivo: '2027-11-20', acumulado: 0, completada: false, ritmoMensual: 0, sinAportesRecientes: false });
    expect(m.aportes[0]).toMatchObject({ fecha: '2026-11-20', importe: -$(100000), nota: 'Usado en el pago del 20/11/2026' });
    expect(apartadoEnMetas(db).ARS).toBe(0);
    expect(renovarMetas(db, HOY)).toBe(0); // no se renueva dos veces
    expect(db.una<{ n: number }>("SELECT COUNT(*) n FROM auditoria WHERE accion = 'renovar_meta'")!.n).toBe(1);
  });

  it('si pasaron varios años salta al próximo; sin "renovar" o archivada no se toca', () => {
    const vieja = anual('2024-03-10');
    const fija = anual('2026-10-01', false);
    expect(renovarMetas(db, HOY)).toBe(1);
    expect(meta(vieja).fechaObjetivo).toBe('2027-03-10');
    expect(meta(fija).fechaObjetivo).toBe('2026-10-01');
    editarMeta(db, fija, { renovar: true });
    expect(renovarMetas(db, HOY)).toBe(1);
    expect(meta(fija).fechaObjetivo).toBe('2027-10-01');
  });

  it('propone como meta los pagos que se repiten una vez por año', () => {
    registrarGasto(db, { fecha: '2024-11-20', importe: $(50000), categoriaId: 'cat-servicios', cuentaId: banco, descripcion: 'Seguro hogar' });
    registrarGasto(db, { fecha: '2025-11-20', importe: $(52000), categoriaId: 'cat-servicios', cuentaId: banco, descripcion: 'Seguro hogar' });
    expect(gastosAnualesDetectados(db, HOY)).toMatchObject([{ nombre: 'Seguro hogar', importe: $(51000), proximaFecha: '2027-11-20' }]); // el de 2026 ya pasó
    crearMeta(db, { nombre: 'Seguro hogar', objetivo: $(52000), fechaObjetivo: '2027-11-20', tipo: 'anual', renovar: true });
    expect(gastosAnualesDetectados(db, HOY)).toEqual([]);
  });
});

describe('A6 · fondo de emergencia', () => {
  const venc = (nombre: string, importe: number, extra: Partial<Parameters<typeof crearCompromiso>[1]> = {}) =>
    crearCompromiso(db, { nombre, importe: $(importe), vence: '2026-12-10', categoriaId: 'cat-vivienda', cuentaPagoId: banco, recurrencia: 'mensual', ...extra });

  it('el objetivo sugerido es N meses de vencimientos fijos', () => {
    venc('Alquiler', 300000);
    venc('Internet', 20000);
    venc('Alquiler', 300000, { vence: '2027-01-10' }); // el mismo vencimiento repetido cuenta una vez
    venc('Matrícula', 90000, { recurrencia: null }); // única vez: no es fijo
    venc('Cliente', 500000, { tipo: 'cobro', categoriaId: 'cat-ventas' }); // un cobro no es gasto
    venc('Hosting', 10000, { moneda: 'USD' }); // en dólares, aparte
    expect(gastosFijosMensuales(db).total).toBe($(320000));
    expect(sugerenciaFondoEmergencia(db, 3)).toMatchObject({ meses: 3, fijoMensual: $(320000), objetivo: $(960000) });
    expect(() => sugerenciaFondoEmergencia(db, 0)).toThrow();
  });

  it('muestra cuántos meses de gastos fijos cubre lo juntado', () => {
    venc('Alquiler', 200000);
    const id = crearMeta(db, { nombre: 'Fondo de emergencia', objetivo: $(600000), tipo: 'emergencia', icono: '🛟' });
    aportar(db, id, { fecha: HOY, importe: $(300000) });
    expect(meta(id)).toMatchObject({ tipo: 'emergencia', cobertura: { fijoMensual: $(200000), meses: 1.5 }, renovar: false });
    expect(renovarMetas(db, '2030-01-01')).toBe(0);
  });

  it('las metas comunes siguen igual', () => {
    const id = crearMeta(db, { nombre: 'Viaje', objetivo: $(100000) });
    expect(meta(id)).toMatchObject({ tipo: 'normal', renovar: false, cobertura: null });
  });
});
