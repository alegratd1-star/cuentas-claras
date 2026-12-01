import { beforeEach, describe, expect, it } from 'vitest';
import type { BaseDatos } from './db';
import { altaCuenta } from './alta';
import { crearCompromiso, registrarCompraEnCuotas, registrarGasto } from './libro';
import { compromisosPendientes } from './panel';
import { baseDePrueba } from './prueba-db';
import { confirmarRecurrente, descartarRecurrente, detectarRecurrentes } from './recurrentes';

const $ = (pesos: number) => Math.round(pesos * 100);
const HOY = '2026-11-30';
let db: BaseDatos;
let banco: string;
let visa: string;
const gasto = (fecha: string, importe: number, descripcion: string, cuentaId = banco, categoriaId = 'cat-servicios') =>
  registrarGasto(db, { fecha, importe: $(importe), categoriaId, cuentaId, descripcion });

beforeEach(async () => {
  db = await baseDePrueba();
  banco = altaCuenta(db, { subtipo: 'banco', nombre: 'Banco', saldo: $(2000000) }, '2025-01-01');
  visa = altaCuenta(db, { subtipo: 'tarjeta', nombre: 'Visa', cierreDia: 26, vencimientoDia: 9 }, '2025-01-01');
});

describe('detección', () => {
  it('detecta un servicio mensual con importes que varían poco y estima el próximo', () => {
    gasto('2026-08-10', 21000, 'EDENOR 08/2026');
    gasto('2026-09-09', 22500, 'Edenor');
    gasto('2026-10-11', 21800, 'EDENOR');
    gasto('2026-11-10', 23000, 'Débito automático EDENOR');
    const [s] = detectarRecurrentes(db, HOY);
    expect(s).toMatchObject({ clave: 'edenor', tipo: 'vencimiento', frecuencia: 'mensual', cuentaId: banco, categoriaId: 'cat-servicios', proximaFecha: '2026-12-10' });
    expect(s.importe).toBe($(22150));
    expect(s.apariciones).toHaveLength(4);
  });

  it('detecta un pago anual con dos apariciones', () => {
    gasto('2024-12-02', 52000, 'DOMINIO WEB');
    gasto('2025-12-01', 53000, 'Dominio web');
    const [s] = detectarRecurrentes(db, HOY);
    expect(s).toMatchObject({ clave: 'dominio web', frecuencia: 'anual', proximaFecha: '2026-12-01' });
  });

  it('un gasto mensual con solo dos apariciones todavía no alcanza', () => {
    gasto('2026-10-05', 9000, 'Gimnasio');
    gasto('2026-11-05', 9000, 'Gimnasio');
    expect(detectarRecurrentes(db, HOY)).toEqual([]);
  });

  it('no sugiere: menos de 3 veces, intervalos irregulares ni importes muy distintos', () => {
    gasto('2026-08-01', 5000, 'Ferretería');
    gasto('2026-08-20', 5000, 'Ferretería');
    gasto('2026-11-02', 5000, 'Ferretería');
    gasto('2026-09-10', 10000, 'Farmacia');
    gasto('2026-10-10', 30000, 'Farmacia');
    gasto('2026-11-10', 12000, 'Farmacia');
    expect(detectarRecurrentes(db, HOY)).toEqual([]);
  });

  it('no sugiere lo que ya es un vencimiento ni lo descartado', () => {
    for (const f of ['2026-09-03', '2026-10-03', '2026-11-03']) gasto(f, 18900, 'Fibertel');
    crearCompromiso(db, { nombre: 'Fibertel', importe: $(18900), vence: '2026-12-03', categoriaId: 'cat-servicios' });
    for (const f of ['2026-09-15', '2026-10-15', '2026-11-15']) gasto(f, 4000, 'Club barrial');
    expect(detectarRecurrentes(db, HOY).map((s) => s.clave)).toEqual(['club barrial']);
    descartarRecurrente(db, 'club barrial', banco);
    expect(detectarRecurrentes(db, HOY)).toEqual([]);
  });

  it('con tarjeta es una suscripción informativa y no se puede agregar como vencimiento', () => {
    for (const f of ['2026-09-12', '2026-10-12', '2026-11-12']) gasto(f, 6500, 'NETFLIX.COM', visa, 'cat-ocio');
    const [s] = detectarRecurrentes(db, HOY);
    expect(s).toMatchObject({ clave: 'netflix', tipo: 'suscripcion_tarjeta' });
    expect(() => confirmarRecurrente(db, HOY, 'netflix', visa)).toThrow(/resumen/);
    expect(compromisosPendientes(db)).toEqual([]);
  });

  it('una descripción con "cuota 3/12" sugiere cargar cuotas en curso', () => {
    gasto('2026-11-20', 45000, 'FRAVEGA CUOTA 03/12', visa, 'cat-hogar');
    const [s] = detectarRecurrentes(db, HOY);
    expect(s).toMatchObject({ tipo: 'cuotas', clave: 'fravega', cuota: { numero: 3, de: 12 } });
  });

  it('no confunde compras en cuotas ya registradas con recurrentes', () => {
    registrarCompraEnCuotas(db, { fecha: '2026-09-01', importeCuota: $(10000), cuotas: 6, categoriaId: 'cat-hogar', tarjetaId: visa, descripcion: 'Heladera' });
    expect(detectarRecurrentes(db, HOY)).toEqual([]);
  });

  it('un pago que dejó de ocurrir no se sugiere', () => {
    for (const f of ['2026-03-05', '2026-04-05', '2026-05-05']) gasto(f, 7000, 'Seguro viejo');
    expect(detectarRecurrentes(db, HOY)).toEqual([]);
  });
});

describe('confirmar', () => {
  it('crea un vencimiento mensual común recién cuando la persona confirma', () => {
    for (const f of ['2026-09-01', '2026-10-01', '2026-11-01']) gasto(f, 230000, 'Alquiler depto', banco, 'cat-vivienda');
    expect(compromisosPendientes(db)).toEqual([]);
    confirmarRecurrente(db, HOY, 'alquiler depto', banco, { nombre: 'Alquiler' });
    const [c] = compromisosPendientes(db);
    expect(c).toMatchObject({ nombre: 'Alquiler', importe: $(230000), vence: '2026-12-01', recurrencia: 'mensual', moneda: 'ARS' });
    expect(detectarRecurrentes(db, HOY)).toEqual([]); // ya es un vencimiento
  });
});
