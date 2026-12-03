import { beforeEach, describe, expect, it } from 'vitest';
import type { BaseDatos } from './db';
import { baseDePrueba } from './prueba-db';
import { altaCuenta } from './alta';
import { registrarCompraEnCuotas, registrarGasto } from './libro';
import { CLAVE_INFLACION, guardarSupuesto, simularCuotas, supuestoVigente } from './conviene';
import { resumen } from './tarjetas';
import { responder } from './asistente';

const $ = (p: number) => Math.round(p * 100);
const HOY = '2026-12-01';
let db: BaseDatos;
let visa: string;
beforeEach(async () => {
  db = await baseDePrueba();
  altaCuenta(db, { subtipo: 'banco', nombre: 'Banco', saldo: $(500000) }, '2026-10-01');
  visa = altaCuenta(db, { subtipo: 'tarjeta', nombre: 'Visa', cierreDia: 26, vencimientoDia: 9 }, '2026-10-01');
});

const simular = (contado: number, cuotas: number, cuota: number, inflacion: number | null) =>
  simularCuotas(db, { contado: $(contado), cuotas, importeCuota: $(cuota), tarjetaId: visa, fecha: HOY, inflacion }, HOY);

describe('A7 · ¿me conviene en cuotas?', () => {
  it('con inflación 0 y sin interés, contado y cuotas valen lo mismo', () => {
    const s = simular(120000, 12, 10000, 0);
    expect(s).toMatchObject({ totalCuotas: $(120000), recargo: 0, costoImplicitoMensual: null, valorHoyCuotas: $(120000), ahorroEnCuotas: 0, resultado: 'igual' });
  });

  it('con inflación mayor a 0, las cuotas sin interés valen menos hoy', () => {
    const s = simular(120000, 12, 10000, 300); // 3 % mensual
    expect(s.valorHoyCuotas!).toBeLessThan($(120000));
    expect(s.resultado).toBe('cuotas');
    // La primera cuota vence el 9/1 (cierre 26/12): 39 días, 1,28 meses.
    const m = 39 / 30.4375;
    expect(s.plan[0]).toMatchObject({ cierre: '2026-12-26', vence: '2027-01-09', valorHoy: Math.round($(10000) / Math.pow(1.03, m)) });
    expect(s.ahorroEnCuotas).toBe($(120000) - s.valorHoyCuotas!);
  });

  it('con recargo, el costo implícito es el punto de equilibrio contra la inflación', () => {
    const base = simular(100000, 6, 20000, null);
    expect(base).toMatchObject({ recargo: $(20000), recargoPorcentaje: 20, resultado: 'depende' });
    const costo = base.costoImplicitoMensual!;
    expect(costo).toBeGreaterThan(0);
    // A esa tasa, el valor de hoy de las cuotas es (casi) el contado.
    expect(simular(100000, 6, 20000, Math.round(costo * 100)).resultado).toBe('igual');
    expect(simular(100000, 6, 20000, Math.round(costo * 100) + 300).resultado).toBe('cuotas');
    expect(simular(100000, 6, 20000, 0).resultado).toBe('contado');
  });

  it('sin inflación cargada: con descuento en cuotas avisa que conviene; nunca inventa una inflación', () => {
    expect(simular(130000, 12, 10000, null)).toMatchObject({ recargo: -$(10000), resultado: 'cuotas', valorHoyCuotas: null, inflacion: null });
    expect(simular(120000, 12, 10000, null).resultado).toBe('igual');
    expect(supuestoVigente(db, CLAVE_INFLACION, HOY)).toBeNull();
  });

  it('el impacto en cada resumen coincide con los resúmenes reales después de comprar', () => {
    registrarGasto(db, { fecha: '2026-12-10', importe: $(45000), categoriaId: 'cat-super', cuentaId: visa });
    registrarCompraEnCuotas(db, { fecha: '2026-11-10', importeCuota: $(5000), cuotas: 3, categoriaId: 'cat-hogar', tarjetaId: visa });
    const s = simular(60000, 3, 20000, 250);
    expect(s.plan.map((c) => [c.cierre, c.resumenAntes, c.resumenDespues])).toEqual([
      ['2026-12-26', $(45000 + 5000), $(70000)],
      ['2027-01-26', $(5000), $(25000)],
      ['2027-02-26', 0, $(20000)],
    ]);
    registrarCompraEnCuotas(db, { fecha: HOY, importeCuota: $(20000), cuotas: 3, categoriaId: 'cat-hogar', tarjetaId: visa });
    const delResumen = (cierre: string, anterior: string) => resumen(db, visa, cierre, HOY).importe - resumen(db, visa, anterior, HOY).importe;
    expect([delResumen('2026-12-26', '2026-11-26'), delResumen('2027-01-26', '2026-12-26'), delResumen('2027-02-26', '2027-01-26')])
      .toEqual(s.plan.map((c) => c.resumenDespues));
  });

  it('simular no graba nada', () => {
    const contar = () => db.una<{ n: number }>('SELECT (SELECT COUNT(*) FROM operaciones) + (SELECT COUNT(*) FROM planes_cuotas) AS n')!.n;
    const antes = contar();
    simular(120000, 12, 10000, 300);
    expect(contar()).toBe(antes);
  });

  it('muestra si cada opción te deja por debajo del mínimo en la proyección', () => {
    const s = simular(600000, 6, 100000, 0);
    // De contado salen 600.000 hoy de 500.000: negativo desde hoy. En cuotas, recién con la sexta (9/6/2027).
    expect(s.proyeccion.contado.primerDiaBajo).toEqual({ fecha: HOY, saldo: -$(100000) });
    expect(s.proyeccion.cuotas.primerDiaBajo).toEqual({ fecha: '2027-06-09', saldo: -$(100000) });
    expect(simular(400000, 4, 100000, 0).proyeccion.cuotas.primerDiaBajo).toBeNull();
  });

  it('la inflación estimada se guarda con vigencia y se valida', () => {
    guardarSupuesto(db, CLAVE_INFLACION, 250, '2026-11-01');
    guardarSupuesto(db, CLAVE_INFLACION, 220, '2026-12-01');
    expect(supuestoVigente(db, CLAVE_INFLACION, '2026-11-15')).toBe(250);
    expect(supuestoVigente(db, CLAVE_INFLACION, HOY)).toBe(220);
    expect(() => guardarSupuesto(db, CLAVE_INFLACION, -1, HOY)).toThrow();
    expect(() => guardarSupuesto(db, 'otra', 1, HOY)).toThrow('Supuesto desconocido');
  });

  it('valida los datos', () => {
    expect(() => simular(100000, 1, 100000, 0)).toThrow('Las cuotas van de 2 a 72');
    const banco = db.una<{ id: string }>("SELECT id FROM cuentas WHERE subtipo = 'banco'")!.id;
    expect(() => simularCuotas(db, { contado: $(1), cuotas: 3, importeCuota: $(1), tarjetaId: banco, fecha: HOY, inflacion: 0 }, HOY)).toThrow('tarjeta de crédito');
  });
});

describe('A7 · en el asistente', () => {
  it('entiende la pregunta con números y usa la inflación guardada', () => {
    // Los montos usan un espacio que no se corta (U+00A0) entre el "$" y el número.
    expect(responder(db, '¿Me conviene 12 cuotas de 10.000 o 120.000 de contado?', HOY).respuesta)
      .toContain('12 cuotas de $ 10.000 suman $ 120.000 contra $ 120.000 de contado, sin interés');
    guardarSupuesto(db, CLAVE_INFLACION, 300, HOY);
    const r = responder(db, 'me conviene 12 cuotas de 10.000 o contado 120.000', HOY);
    expect(r.respuesta).toMatch(/Con 3 % de inflación mensual, las cuotas valen hoy \$ [\d.]+: \$ [\d.]+ menos que el contado/);
    expect(r.respuesta).toContain('no un consejo financiero');
    expect(r.citas[0]).toMatchObject({ fecha: '2027-01-09', importe: $(10000) });
  });

  it('sin números explica cómo preguntar; no lo confunde con un pedido de inversión', () => {
    const r = responder(db, '¿me conviene pagar en cuotas?', HOY);
    expect(r.respuesta).toContain('decime el precio de contado y las cuotas');
    expect(responder(db, '¿me conviene comprar dólares?', HOY).respuesta).toContain('No doy recomendaciones de inversión');
  });
});
