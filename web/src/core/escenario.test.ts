/*
 * Escenario combinado (nació en la auditoría integral): arma una base con todos los módulos juntos y
 * comprueba invariantes de datos y casos borde. Los hallazgos ya corregidos quedaron como comprobaciones,
 * para que no vuelvan a aparecer.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import type { BaseDatos } from './db';
import { baseDePrueba } from './prueba-db';
import { cargarEjemplo } from './ejemplo';
import { altaCuenta, cargarCuotasEnCurso } from './alta';
import {
  anularOperacion, archivarCuenta, crearCompromiso, editarCuenta, pagarCompromiso, papelera,
  registrarGasto, registrarIngreso, registrarTransferencia,
} from './libro';
import { disponibleReal, gastosPorCategoria, movimientos, proyeccionCierre, resumenMes, saldosPorCuenta } from './panel';
import { guardarCotizacion } from './cotizaciones';
import { anterioresQueCoinciden, categorizar, guardarRegla, mesesDePresupuestoAfectados } from './reglas';
import { detectarRecurrentes } from './recurrentes';
import { estadoPresupuesto, guardarPresupuesto } from './presupuesto';
import { aportar, crearMeta, estadoMetas } from './metas';
import { guardarCategoria, semaforo } from './monotributo';
import { detectarColumnas, leerCSV, proponerImportacion } from './importar';
import { movimientosCSV } from './exportar';
import { responder } from './asistente';
import { deudaTotal, resumen } from './tarjetas';

const $ = (p: number) => Math.round(p * 100);
const HOY = '2026-12-01';

let db: BaseDatos;
let caja: string;

beforeAll(async () => {
  db = await baseDePrueba();
  cargarEjemplo(db);
  caja = altaCuenta(db, { subtipo: 'efectivo', nombre: 'Dólares', saldo: $(1000), moneda: 'USD' }, '2026-06-30');
  guardarCotizacion(db, { fecha: '2026-11-01', tipo: 'blue', valor: $(1250) });
  registrarTransferencia(db, { fecha: '2026-11-02', importe: $(125000), desdeId: 'galicia', haciaId: caja, cotizacion: $(1250), tipoCotizacion: 'blue' });
  registrarGasto(db, { fecha: '2026-11-04', importe: $(15), categoriaId: 'cat-ocio', cuentaId: caja, cotizacion: $(1250), tipoCotizacion: 'blue', descripcion: 'Spotify' });
  registrarIngreso(db, { fecha: '2026-11-10', importe: $(800000), categoriaId: 'cat-ventas', cuentaId: 'galicia', descripcion: 'Factura 12 ACME' });
  guardarPresupuesto(db, { categoriaId: 'cat-super', mes: '2026-11', monto: $(60000), acumula: true });
  const meta = crearMeta(db, { nombre: 'Vacaciones', objetivo: $(600000), fechaObjetivo: '2027-06-01' });
  aportar(db, meta, { fecha: '2026-11-20', importe: $(100000) });
  guardarRegla(db, { clave: 'coto', categoriaId: 'cat-super' });
  for (const f of ['2026-09-07', '2026-10-07', '2026-11-07']) registrarGasto(db, { fecha: f, importe: $(15000), categoriaId: 'cat-servicios', cuentaId: 'mp', descripcion: 'METROGAS' });
});

describe('invariantes de datos', () => {
  it('cada operación suma 0 en cada moneda y la base entera también', () => {
    expect(db.todas('SELECT operacion_id, moneda, SUM(importe) s FROM asientos GROUP BY operacion_id, moneda HAVING s <> 0')).toEqual([]);
    expect(db.todas<{ s: number }>('SELECT moneda, SUM(importe) s FROM asientos GROUP BY moneda').every((g) => g.s === 0)).toBe(true);
  });

  it('sin asientos huérfanos ni referencias rotas; cuentas propias solo con su moneda', () => {
    expect(db.todas('PRAGMA foreign_key_check')).toEqual([]);
    expect(db.todas('SELECT a.id FROM asientos a LEFT JOIN operaciones o ON o.id = a.operacion_id WHERE o.id IS NULL')).toEqual([]);
    expect(db.todas("SELECT a.id FROM asientos a JOIN cuentas c ON c.id = a.cuenta_id WHERE c.tipo IN ('activo','pasivo') AND a.moneda <> c.moneda")).toEqual([]);
    expect(db.todas('SELECT o.id FROM operaciones o WHERE NOT EXISTS (SELECT 1 FROM asientos a WHERE a.operacion_id = o.id)')).toEqual([]);
  });

  it('todo gasto o ingreso en USD tiene cotización guardada', () => {
    expect(db.todas(`SELECT DISTINCT o.id FROM operaciones o JOIN asientos a ON a.operacion_id = o.id JOIN cuentas c ON c.id = a.cuenta_id
      WHERE a.moneda = 'USD' AND c.tipo IN ('gasto','ingreso') AND o.cotizacion IS NULL`)).toEqual([]);
  });

  it('los saldos salen de una sola fuente (asientos)', () => {
    const galicia = saldosPorCuenta(db).find((c) => c.id === 'galicia')!.saldo;
    expect(galicia).toBe(db.una<{ s: number }>("SELECT SUM(importe) s FROM asientos WHERE cuenta_id = 'galicia'")!.s);
  });

  it('determinismo: las mismas consultas dos veces dan exactamente lo mismo', () => {
    const correr = () => JSON.stringify([disponibleReal(db, HOY, '2026-12-15'), gastosPorCategoria(db, '2026-11-01', '2026-11-30'), estadoPresupuesto(db, '2026-11'),
      estadoMetas(db, HOY), detectarRecurrentes(db, HOY), semaforo(db, HOY), proyeccionCierre(db, HOY)]);
    expect(correr()).toBe(correr());
  });

  it('cada operación tiene origen y queda en la auditoría', () => {
    expect(db.todas('SELECT id FROM operaciones WHERE origen IS NULL')).toEqual([]);
    const ops = db.una<{ n: number }>('SELECT COUNT(*) n FROM operaciones')!.n;
    expect(db.una<{ n: number }>("SELECT COUNT(*) n FROM auditoria WHERE accion = 'registrar_operacion'")!.n).toBeGreaterThanOrEqual(ops);
  });
});

describe('historial y trazabilidad (H-01 a H-04, corregidos)', () => {
  it('anular deja la operación en la papelera', async () => {
    const d2 = await baseDePrueba();
    const b = altaCuenta(d2, { subtipo: 'banco', nombre: 'B', saldo: $(1000) }, HOY);
    const id = registrarGasto(d2, { fecha: HOY, importe: $(10), categoriaId: 'cat-super', cuentaId: b });
    anularOperacion(d2, id);
    expect(papelera(d2).map((a) => a.id)).toEqual([id]);
  });

  it('cambiar los días de cierre no recalcula resúmenes ya cerrados', () => {
    const antes = resumen(db, 'visa', '2026-11-26', HOY);
    editarCuenta(db, 'visa', { nombre: 'Visa Galicia', cierre_dia: 20, vencimiento_dia: 5 }, HOY);
    expect(resumen(db, 'visa', '2026-11-26', HOY)).toEqual(antes);
  });

  it('las operaciones tienen columnas de referencia de origen', () => {
    const cols = db.todas<{ name: string }>("SELECT name FROM pragma_table_info('operaciones')").map((c) => c.name);
    expect(cols).toEqual(expect.arrayContaining(['ref_tipo', 'ref_valor']));
  });

  it('elegir categoría de Monotributo queda auditado', () => {
    guardarCategoria(db, 'B');
    expect(db.una<{ n: number }>("SELECT COUNT(*) n FROM auditoria WHERE accion = 'guardar_categoria_monotributo'")!.n).toBe(1);
  });
});

describe('casos borde', () => {
  it('no se puede archivar una cuenta que paga vencimientos sin elegir otra (H-06)', async () => {
    const d2 = await baseDePrueba();
    const b = altaCuenta(d2, { subtipo: 'banco', nombre: 'B', saldo: 0 }, HOY);
    crearCompromiso(d2, { nombre: 'Luz', importe: $(10), vence: '2026-12-10', categoriaId: 'cat-servicios', cuentaPagoId: b });
    expect(() => archivarCuenta(d2, b)).toThrow();
  });

  it('pagar la tarjeta y anular el pago: el resumen vuelve a quedar pendiente', () => {
    const r1 = resumen(db, 'visa', '2026-11-26', HOY).importe;
    const pago = registrarTransferencia(db, { fecha: HOY, importe: r1, desdeId: 'galicia', haciaId: 'visa' });
    expect(resumen(db, 'visa', '2026-11-26', HOY).importe).toBe(0);
    anularOperacion(db, pago);
    expect(resumen(db, 'visa', '2026-11-26', HOY).importe).toBe(r1);
  });

  it('cuotas en curso + resumen: la deuda total es la suma correcta', () => {
    const v = altaCuenta(db, { subtipo: 'tarjeta', nombre: 'Naranja', cierreDia: 15, vencimientoDia: 5, saldoResumen: $(50000) }, HOY);
    cargarCuotasEnCurso(db, { tarjetaId: v, descripcion: 'TV', importeCuota: $(10000), cuotas: 6, yaFacturadas: 2 }, HOY);
    expect(deudaTotal(db, v)).toBe($(90000));
  });

  it('una regla nueva no altera meses cerrados por sí sola', () => {
    const antes = estadoPresupuesto(db, '2026-11').totales.gastado;
    guardarRegla(db, { clave: 'farmacity', categoriaId: 'cat-super' });
    expect(estadoPresupuesto(db, '2026-11').totales.gastado).toBe(antes);
  });

  it('aplicar una regla a anteriores informa los meses de presupuesto que cambian (H-09)', () => {
    const reglaId = guardarRegla(db, { clave: 'metrogas', categoriaId: 'cat-super' });
    const ant = anterioresQueCoinciden(db, reglaId);
    expect(ant.length).toBe(3);
    expect(mesesDePresupuestoAfectados(db, reglaId, ant.map((a) => a.id))).toEqual(['2026-11']);
  });

  it('metas: lo apartado se descuenta del disponible', () => {
    expect(disponibleReal(db, HOY, '2026-12-15').apartadoMetas).toBe($(100000));
  });

  it('recurrentes: detecta el servicio pagado con billetera', () => {
    expect(detectarRecurrentes(db, HOY).some((s) => s.clave === 'metrogas')).toBe(true);
  });

  it('exportar CSV incluye todas las operaciones del período', () => {
    const csv = movimientosCSV(db, '2026-11-01', '2026-11-30').trim().split('\r\n');
    const n = movimientos(db, 100000).filter((m) => m.fecha >= '2026-11-01' && m.fecha <= '2026-11-30').length;
    expect(csv.length - 1).toBe(n);
  });

  it('asistente: responde las preguntas sugeridas, incluidos los dólares (H-07)', () => {
    for (const q of ['¿Cuánto puedo gastar?', '¿Cuánto gasté este mes?', '¿En qué gasto más?', '¿Qué vence esta semana?', '¿Cuánto debo de tarjeta?',
      '¿Cómo voy con el monotributo?', '¿Cómo voy con el presupuesto?', '¿Cuánto me falta para mis metas?', '¿Cuánto tengo en dólares?']) {
      expect(responder(db, q, HOY).entendida, q).toBe(true);
    }
    expect(responder(db, '¿cuánto tengo en dólares?', HOY).respuesta).toContain('US$');
  });

  it('el resumen mensual suma los ingresos', () => {
    expect(resumenMes(db, '2026-11-01', '2026-11-30').totalIngresos).toBeGreaterThanOrEqual($(800000));
  });

  it('con regla, categorizar usa la regla', () => {
    expect(categorizar(db, { descripcion: 'COTO SUC 5', tipo: 'gasto' })).toMatchObject({ fuente: 'regla', categoriaId: 'cat-super' });
  });

  it('importar concilia contra lo ya cargado', () => {
    const filas = leerCSV('Fecha;Descripción;Importe\n12/11/2026;COTO;-48.320,00\n');
    const { encabezado, columnas } = detectarColumnas(filas);
    expect(proponerImportacion(db, filas, encabezado, columnas!, 'visa', [])[0].estado).toBe('duplicada');
  });

  it('pagar un vencimiento registra el gasto y lo vincula', () => {
    const c = crearCompromiso(db, { nombre: 'Seguro', importe: $(20000), vence: '2026-12-05', categoriaId: 'cat-servicios', cuentaPagoId: 'galicia' });
    const op = pagarCompromiso(db, c, { fecha: HOY });
    expect(db.una<{ operacion_id: string }>('SELECT operacion_id FROM compromisos WHERE id = ?', [c])!.operacion_id).toBe(op);
  });
});
