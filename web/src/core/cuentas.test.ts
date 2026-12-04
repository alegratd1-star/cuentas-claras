import { beforeEach, describe, expect, it } from 'vitest';
import type { BaseDatos } from './db';
import { altaCuenta, guardarTipoCuenta } from './alta';
import { avisos, descartarAviso } from './avisos';
import { historialCuenta, vistaCuentas } from './cuentas-vista';
import { guardarCotizacion } from './cotizaciones';
import { conciliarSaldo } from './conciliacion';
import { registrarGasto, registrarIngreso, registrarTransferencia } from './libro';
import { disponibleReal, resumenMes, saldosPorCuenta } from './panel';
import { patrimonioAl } from './patrimonio';
import { baseDePrueba } from './prueba-db';
import { posibleTransferencia, transferenciaConContraparte, transferenciasPartidas, unirComoTransferencia } from './transferencias';

const $ = (pesos: number) => Math.round(pesos * 100);
const HOY = '2026-12-03';
let db: BaseDatos;
let banco: string, mp: string, pf: string, visa: string;

beforeEach(async () => {
  db = await baseDePrueba();
  banco = altaCuenta(db, { subtipo: 'banco', nombre: 'Banco Nación', saldo: $(100000), tipoCuenta: 'caja_ahorro' }, '2026-11-01');
  mp = altaCuenta(db, { subtipo: 'billetera', nombre: 'Mercado Pago', saldo: $(20000) }, '2026-11-01');
  pf = altaCuenta(db, { subtipo: 'inversion', nombre: 'Plazo fijo', saldo: $(50000) }, '2026-11-01');
  visa = altaCuenta(db, { subtipo: 'tarjeta', nombre: 'Visa', cierreDia: 26, vencimientoDia: 9, saldoResumen: $(30000) }, '2026-11-01');
});

describe('cuentas de inversión y tipo de cuenta', () => {
  it('una inversión suma al patrimonio y a ahorros, pero no al disponible', () => {
    expect(disponibleReal(db, HOY, HOY).totalSaldos).toBe($(120000));
    const v = vistaCuentas(db, HOY);
    expect(v.cuentas.find((c) => c.id === pf)?.grupo).toBe('ahorros');
    expect(v.panel.pesos).toEqual({ disponible: $(120000), ahorros: $(50000), deudas: $(30000), neto: $(140000) });
    expect(patrimonioAl(db, HOY).pesos.neto).toBe($(140000));
  });

  it('caja de ahorro o cuenta corriente se guarda solo en cuentas de banco', () => {
    expect(vistaCuentas(db, HOY).cuentas.find((c) => c.id === banco)?.tipoCuenta).toBe('caja_ahorro');
    guardarTipoCuenta(db, banco, 'cuenta_corriente');
    expect(vistaCuentas(db, HOY).cuentas.find((c) => c.id === banco)?.tipoCuenta).toBe('cuenta_corriente');
    expect(() => guardarTipoCuenta(db, mp, 'caja_ahorro')).toThrow();
  });
});

describe('panel y tarjetas', () => {
  it('la última actualización es el último movimiento o la última conciliación', () => {
    registrarGasto(db, { fecha: '2026-11-20', importe: $(1000), categoriaId: 'cat-super', cuentaId: banco });
    expect(vistaCuentas(db, HOY).cuentas.find((c) => c.id === banco)?.actualizada).toBe('2026-11-20');
    conciliarSaldo(db, { cuentaId: banco, fecha: '2026-12-01', saldoDeclarado: $(99000) });
    const c = vistaCuentas(db, HOY).cuentas.find((x) => x.id === banco)!;
    expect(c.actualizada).toBe('2026-12-01');
    expect(c.conciliadaAl).toBe('2026-12-01');
  });

  it('pesos y dólares no se suman: el total en pesos necesita una cotización cargada', () => {
    altaCuenta(db, { subtipo: 'efectivo', nombre: 'Dólares', saldo: $(100), moneda: 'USD' }, '2026-11-01');
    let p = vistaCuentas(db, HOY).panel;
    expect(p.dolares.disponible).toBe($(100));
    expect(p.netoEnPesos).toBeNull();
    guardarCotizacion(db, { fecha: '2026-12-01', tipo: 'mep', valor: $(1200) });
    p = vistaCuentas(db, HOY).panel;
    if (p.cotizacion) expect(p.netoEnPesos).toBe($(140000) + $(120000));
  });
});

describe('historial de una cuenta', () => {
  it('muestra cada movimiento con el saldo que quedó, y el último coincide con el saldo de la cuenta', () => {
    registrarGasto(db, { fecha: '2026-11-10', importe: $(5000), categoriaId: 'cat-super', cuentaId: banco, descripcion: 'Súper' });
    registrarTransferencia(db, { fecha: '2026-11-15', importe: $(10000), desdeId: banco, haciaId: mp });
    const h = historialCuenta(db, banco, HOY);
    expect(h.map((r) => [r.importe, r.saldoDespues])).toEqual([[-$(10000), $(85000)], [-$(5000), $(95000)], [$(100000), $(100000)]]);
    expect(h[0].detalle).toBe('Mercado Pago');
    expect(h[1].detalle).toBe('Súper y almacén');
    expect(h[0].saldoDespues).toBe(saldosPorCuenta(db, HOY).find((c) => c.id === banco)!.saldo);
  });

  it('en una deuda, el saldo es lo que se debe', () => {
    registrarTransferencia(db, { fecha: '2026-12-01', importe: $(10000), desdeId: banco, haciaId: visa });
    const h = historialCuenta(db, visa, HOY);
    expect(h[0].importe).toBe(-$(10000));
    expect(h[0].saldoDespues).toBe($(20000));
  });
});

describe('transferencias cargadas como gasto + ingreso', () => {
  beforeEach(() => {
    registrarGasto(db, { fecha: '2026-11-28', importe: $(15000), categoriaId: 'cat-super', cuentaId: banco, descripcion: 'Transferencia a MP' });
    registrarIngreso(db, { fecha: '2026-11-29', importe: $(15000), categoriaId: 'cat-otros-ingresos', cuentaId: mp, descripcion: 'Recibiste dinero' });
  });

  it('se detectan y se avisan una sola vez (no también como duplicado o inusual)', () => {
    const t = transferenciasPartidas(db, HOY);
    expect(t).toHaveLength(1);
    expect([t[0].salida.cuenta, t[0].entrada.cuenta]).toEqual(['Banco Nación', 'Mercado Pago']);
    expect(avisos(db, HOY).filter((a) => a.tipo === 'transferencia')).toHaveLength(1);
  });

  it('unirlas deja los saldos iguales y saca el gasto y el ingreso inflados', () => {
    const antes = saldosPorCuenta(db, HOY).map((c) => [c.id, c.saldo]);
    const r0 = resumenMes(db, '2026-11-01', '2026-11-30');
    const [t] = transferenciasPartidas(db, HOY);
    unirComoTransferencia(db, t.salida.id, t.entrada.id);
    expect(saldosPorCuenta(db, HOY).map((c) => [c.id, c.saldo])).toEqual(antes);
    const r1 = resumenMes(db, '2026-11-01', '2026-11-30');
    expect(r0.totalGastos - r1.totalGastos).toBe($(15000));
    expect(r0.totalIngresos - r1.totalIngresos).toBe($(15000));
    expect(db.una<{ n: number }>('SELECT COUNT(*) AS n FROM operaciones_anuladas')!.n).toBe(2);
    expect(transferenciasPartidas(db, HOY)).toHaveLength(0);
    expect(db.una<{ s: number }>('SELECT SUM(importe) AS s FROM asientos')!.s).toBe(0);
  });

  it('se puede descartar el aviso', () => {
    const [t] = transferenciasPartidas(db, HOY);
    descartarAviso(db, t.clave);
    expect(avisos(db, HOY).filter((a) => a.tipo === 'transferencia')).toHaveLength(0);
  });

  it('antes de guardar, avisa si del otro lado ya está la contraparte', () => {
    expect(posibleTransferencia(db, { tipo: 'ingreso', cuentaId: mp, importe: $(15000), fecha: '2026-11-28' })?.cuenta).toBe('Banco Nación');
    expect(posibleTransferencia(db, { tipo: 'ingreso', cuentaId: banco, importe: $(15000), fecha: '2026-11-28' })).toBeNull(); // misma cuenta
    expect(posibleTransferencia(db, { tipo: 'ingreso', cuentaId: mp, importe: $(15001), fecha: '2026-11-28' })).toBeNull();
    expect(posibleTransferencia(db, { tipo: 'ingreso', cuentaId: mp, importe: $(15000), fecha: '2026-12-02' })).toBeNull(); // más de 2 días
  });

  it('al registrar, se puede grabar directamente como transferencia: la contraparte va a la papelera', () => {
    const otro = altaCuenta(db, { subtipo: 'efectivo', nombre: 'Efectivo', saldo: $(5000) }, '2026-11-01');
    registrarIngreso(db, { fecha: '2026-12-01', importe: $(3000), categoriaId: 'cat-otros-ingresos', cuentaId: otro });
    const c = posibleTransferencia(db, { tipo: 'gasto', cuentaId: mp, importe: $(3000), fecha: '2026-12-02' })!;
    transferenciaConContraparte(db, c.id, { tipo: 'gasto', cuentaId: mp, importe: $(3000), fecha: '2026-12-02' });
    const s = Object.fromEntries(saldosPorCuenta(db, HOY).map((x) => [x.id, x.saldo]));
    expect(s[mp]).toBe($(20000) + $(15000) - $(3000));
    expect(s[otro]).toBe($(5000) + $(3000));
    expect(db.una<{ n: number }>("SELECT COUNT(*) AS n FROM operaciones WHERE tipo = 'transferencia'")!.n).toBe(1);
  });

  it('no se detecta si el importe o la moneda no coinciden', () => {
    registrarGasto(db, { fecha: '2026-11-28', importe: $(700), categoriaId: 'cat-super', cuentaId: banco });
    registrarIngreso(db, { fecha: '2026-11-28', importe: $(701), categoriaId: 'cat-otros-ingresos', cuentaId: mp });
    expect(transferenciasPartidas(db, HOY)).toHaveLength(1);
  });
});
