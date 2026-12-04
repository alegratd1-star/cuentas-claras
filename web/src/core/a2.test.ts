import { beforeEach, describe, expect, it } from 'vitest';
import type { BaseDatos } from './db';
import { baseDePrueba } from './prueba-db';
import { altaCuenta } from './alta';
import { anularOperacion, crearCompromiso, editarCuenta, pagarCompromiso, registrarCompraEnCuotas, registrarGasto, restaurarOperacion } from './libro';
import { calendarioDelMes, type Evento } from './calendario';
import { compromisosPendientes, disponibleReal, saldosPorCuenta } from './panel';
import { aportar, crearMeta } from './metas';

const $ = (p: number) => Math.round(p * 100);
const HOY = '2026-12-01';
let db: BaseDatos;
let banco: string;
let visa: string;
beforeEach(async () => {
  db = await baseDePrueba();
  banco = altaCuenta(db, { subtipo: 'banco', nombre: 'Banco', saldo: $(500000) }, '2026-10-01');
  visa = altaCuenta(db, { subtipo: 'tarjeta', nombre: 'Visa', cierreDia: 26, vencimientoDia: 9 }, '2026-10-01');
});

const dic = () => calendarioDelMes(db, 2026, 12, HOY);
const claves = (ev: Evento[]) => ev.map((e) => e.clave);
const cobro = (vence = '2026-12-10', recurrencia: 'mensual' | null = 'mensual') =>
  crearCompromiso(db, { nombre: 'Cliente Acme', importe: $(300000), vence, categoriaId: 'cat-ventas', cuentaPagoId: banco, recurrencia, tipo: 'cobro' });

describe('A2 · cobros esperados', () => {
  it('cobrarlo registra un ingreso y agenda el del mes siguiente', () => {
    const id = cobro();
    const op = pagarCompromiso(db, id, { fecha: '2026-12-11' });
    expect(db.una('SELECT tipo FROM operaciones WHERE id = ?', [op])).toEqual({ tipo: 'ingreso' });
    expect(saldosPorCuenta(db).find((c) => c.id === banco)!.saldo).toBe($(800000));
    expect(compromisosPendientes(db, undefined, 'cobro')).toMatchObject([{ nombre: 'Cliente Acme', vence: '2027-01-10' }]);
    expect(() => pagarCompromiso(db, id, { fecha: '2026-12-11' })).toThrow('Ese cobro ya está registrado');
  });

  it('no suma al disponible real ni aparece entre los vencimientos a pagar', () => {
    const antes = disponibleReal(db, HOY, '2026-12-15').disponible;
    cobro('2026-12-05');
    expect(disponibleReal(db, HOY, '2026-12-15').disponible).toBe(antes);
    expect(compromisosPendientes(db)).toEqual([]);
  });

  it('exige categoría de ingresos; anular el cobro lo reabre y restaurarlo lo cierra otra vez', () => {
    expect(() => crearCompromiso(db, { nombre: 'X', importe: $(1), vence: HOY, categoriaId: 'cat-super', tipo: 'cobro' })).toThrow('categoría de ingresos');
    const id = cobro();
    const op = pagarCompromiso(db, id, { fecha: '2026-12-10' });
    anularOperacion(db, op);
    expect(compromisosPendientes(db, undefined, 'cobro').map((c) => c.vence)).toEqual(['2026-12-10']);
    restaurarOperacion(db, op);
    const pend = db.todas<{ vence: string; tipo: string }>("SELECT vence, tipo FROM compromisos WHERE estado = 'pendiente'");
    expect(pend).toEqual([{ vence: '2027-01-10', tipo: 'cobro' }]);
  });
});

describe('A2 · calendario del mes', () => {
  it('cada evento aparece una vez en su día', () => {
    crearCompromiso(db, { nombre: 'Alquiler', importe: $(200000), vence: '2026-12-05', categoriaId: 'cat-vivienda', cuentaPagoId: banco, recurrencia: 'mensual' });
    cobro('2026-12-10');
    registrarGasto(db, { fecha: '2026-11-20', importe: $(50000), categoriaId: 'cat-super', cuentaId: visa });
    registrarCompraEnCuotas(db, { fecha: '2026-11-15', importeCuota: $(10000), cuotas: 3, categoriaId: 'cat-hogar', tarjetaId: visa, descripcion: 'Heladera' });
    const metaId = crearMeta(db, { nombre: 'Vacaciones', objetivo: $(100000), fechaObjetivo: '2026-12-20' });
    aportar(db, metaId, { fecha: HOY, importe: $(40000) });

    const { eventos, totales } = dic();
    expect(new Set(claves(eventos)).size).toBe(eventos.length);
    expect(eventos.map((e) => [e.fecha, e.tipo, e.titulo])).toEqual([
      ['2026-12-05', 'pago', 'Alquiler'],
      // El resumen que cerró el 26/11 vence el 9/12: 50.000 + la cuota 1 de la heladera.
      ['2026-12-09', 'resumen', 'Resumen Visa'],
      ['2026-12-10', 'cobro', 'Cliente Acme'],
      ['2026-12-20', 'meta', 'Meta: Vacaciones'],
      ['2026-12-26', 'cierre', 'Cierra Visa'],
    ]);
    const resumen = eventos.find((e) => e.tipo === 'resumen')!;
    expect(resumen.importe).toBe($(60000));
    expect(resumen.cuotas).toEqual([{ descripcion: 'Heladera', numero: 1, de: 3, importe: $(10000) }]);
    // El cierre de diciembre informa el próximo resumen (cuota 2), pero no se suma.
    expect(eventos.find((e) => e.tipo === 'cierre')).toMatchObject({ estado: 'informativo', importe: $(70000) });
    expect(eventos.find((e) => e.tipo === 'meta')).toMatchObject({ importe: $(60000), estado: 'informativo' });
    expect(totales.ARS).toEqual({ pagar: $(260000), cobrar: $(300000) });
  });

  it('lo pagado queda como hecho con el importe real y el mes siguiente no se duplica', () => {
    const id = crearCompromiso(db, { nombre: 'Internet', importe: $(18900), vence: '2026-12-03', categoriaId: 'cat-servicios', cuentaPagoId: banco, recurrencia: 'mensual' });
    pagarCompromiso(db, id, { fecha: '2026-12-02', importe: $(19500) });
    const e = dic().eventos.filter((x) => x.titulo === 'Internet');
    expect(e).toMatchObject([{ fecha: '2026-12-03', estado: 'hecho', importe: $(19500), detalle: 'Pagado el 2/12' }]);
    expect(dic().totales.ARS.pagar).toBe(0);
    const ene = calendarioDelMes(db, 2027, 1, HOY).eventos.filter((x) => x.titulo === 'Internet');
    expect(ene).toMatchObject([{ fecha: '2027-01-03', estado: 'pendiente', importe: $(18900) }]);
  });

  it('el resumen pagado queda como hecho y las cuotas futuras van a su mes', () => {
    registrarCompraEnCuotas(db, { fecha: '2026-11-15', importeCuota: $(10000), cuotas: 3, categoriaId: 'cat-hogar', tarjetaId: visa, descripcion: 'Heladera' });
    // Febrero: vence el resumen que cierra el 26/1, con la cuota 3.
    const feb = calendarioDelMes(db, 2027, 2, HOY).eventos.find((e) => e.tipo === 'resumen')!;
    expect(feb.fecha).toBe('2027-02-09');
    expect(feb.cuotas).toEqual([{ descripcion: 'Heladera', numero: 3, de: 3, importe: $(10000) }]);
    // Un resumen ya cerrado y sin saldo queda como hecho.
    const nov = calendarioDelMes(db, 2026, 11, HOY).eventos.find((e) => e.tipo === 'resumen')!;
    expect(nov).toMatchObject({ fecha: '2026-11-09', estado: 'hecho', importe: 0 });
  });

  it('si cambian los días de la tarjeta, los meses siguientes usan los nuevos', () => {
    editarCuenta(db, visa, { nombre: 'Visa', cierre_dia: 20, vencimiento_dia: 2 }, HOY);
    const dicEv = dic().eventos.filter((e) => e.refId === visa);
    expect(dicEv.map((e) => [e.tipo, e.fecha])).toEqual([['resumen', '2026-12-09'], ['cierre', '2026-12-20']]);
    const ene = calendarioDelMes(db, 2027, 1, HOY).eventos.filter((e) => e.refId === visa);
    expect(ene.map((e) => [e.tipo, e.fecha])).toEqual([['resumen', '2027-01-02'], ['cierre', '2027-01-20']]);
  });

  it('un vencimiento atrasado sigue en su día, marcado como vencido', () => {
    crearCompromiso(db, { nombre: 'Luz', importe: $(30000), vence: '2026-11-25', categoriaId: 'cat-servicios', cuentaPagoId: banco });
    const luz = calendarioDelMes(db, 2026, 11, HOY).eventos.find((e) => e.titulo === 'Luz')!;
    expect(luz).toMatchObject({ estado: 'pendiente', detalle: 'Vencimiento · vencido' });
  });
});
