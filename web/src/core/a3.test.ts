import { beforeEach, describe, expect, it } from 'vitest';
import type { BaseDatos } from './db';
import { baseDePrueba } from './prueba-db';
import { altaCuenta } from './alta';
import { anularOperacion, dividirMovimiento, registrarCompraEnCuotas, registrarGasto, restaurarOperacion } from './libro';
import { avisos, descartarAviso, type Aviso } from './avisos';
import { posiblesDuplicados } from './importar';

const $ = (p: number) => Math.round(p * 100);
const HOY = '2026-12-01';
let db: BaseDatos;
let banco: string;
let mp: string;
let visa: string;
beforeEach(async () => {
  db = await baseDePrueba();
  banco = altaCuenta(db, { subtipo: 'banco', nombre: 'Banco', saldo: $(1000000) }, '2026-01-01');
  mp = altaCuenta(db, { subtipo: 'billetera', nombre: 'Mercado Pago', saldo: $(500000) }, '2026-01-01');
  visa = altaCuenta(db, { subtipo: 'tarjeta', nombre: 'Visa', cierreDia: 26, vencimientoDia: 9 }, '2026-01-01');
});

const gasto = (fecha: string, importe: number, descripcion: string, categoriaId = 'cat-servicios', cuentaId = banco) =>
  registrarGasto(db, { fecha, importe: $(importe), categoriaId, cuentaId, descripcion });
const deTipo = <T extends Aviso['tipo']>(t: T) => avisos(db, HOY).filter((a): a is Extract<Aviso, { tipo: T }> => a.tipo === t);
const ops = () => db.una<{ n: number }>('SELECT COUNT(*) n FROM operaciones')!.n;

describe('A3 · aumentos de servicios', () => {
  it('avisa cuando un pago mensual sube más del 10 % respecto de los anteriores', () => {
    gasto('2026-08-15', 10000, 'NETFLIX.COM 0815');
    gasto('2026-09-15', 10000, 'NETFLIX.COM 0915');
    gasto('2026-10-15', 10200, 'NETFLIX.COM 1015');
    const ultimo = gasto('2026-11-15', 12000, 'NETFLIX.COM 1115');
    const [a, ...resto] = deTipo('aumento');
    expect(resto).toHaveLength(0);
    expect(a).toMatchObject({ nombre: 'Netflix', antes: $(10000), ahora: $(12000), porcentaje: 20, pagosAnteriores: 3, cuenta: 'Banco' });
    expect(a.movimiento.id).toBe(ultimo);
  });

  it('no avisa subas chicas, pagos sin regularidad ni pagos viejos', () => {
    gasto('2026-08-15', 10000, 'Edenor');
    gasto('2026-09-15', 10000, 'Edenor');
    gasto('2026-10-15', 10900, 'Edenor'); // +9 %
    gasto('2026-06-02', 5000, 'Gimnasio');
    gasto('2026-06-05', 5000, 'Gimnasio');
    gasto('2026-08-30', 9000, 'Gimnasio'); // sin regularidad
    gasto('2026-05-10', 3000, 'Diario');
    gasto('2026-06-10', 3000, 'Diario');
    gasto('2026-07-10', 3000, 'Diario');
    gasto('2026-08-10', 4500, 'Diario'); // hace más de 35 días
    expect(deTipo('aumento')).toEqual([]);
  });

  it('también detecta aumentos anuales y no confunde el mismo comercio en otra cuenta', () => {
    gasto('2024-11-20', 50000, 'Seguro hogar');
    gasto('2025-11-20', 50000, 'Seguro hogar');
    gasto('2026-11-20', 80000, 'Seguro hogar');
    gasto('2026-09-15', 10000, 'Spotify', 'cat-ocio', mp);
    gasto('2026-10-15', 10000, 'Spotify', 'cat-ocio', mp);
    gasto('2026-11-15', 13000, 'Spotify', 'cat-ocio', banco); // otra cuenta: no hay historia ahí
    const a = deTipo('aumento');
    expect(a.map((x) => x.nombre)).toEqual(['Seguro hogar']);
    expect(a[0].porcentaje).toBe(60);
  });
});

describe('A3 · cargos inusuales', () => {
  it('avisa un gasto que duplica el promedio de su categoría en los 3 meses anteriores', () => {
    gasto('2026-09-05', 20000, 'Coto', 'cat-super');
    gasto('2026-09-25', 22000, 'Dia', 'cat-super');
    gasto('2026-10-15', 18000, 'Coto', 'cat-super');
    gasto('2026-11-02', 20000, 'Carrefour', 'cat-super');
    const caro = gasto('2026-11-25', 60000, 'Jumbo', 'cat-super');
    const [a, ...resto] = deTipo('inusual');
    expect(resto).toHaveLength(0);
    expect(a).toMatchObject({ categoria: expect.any(String), importe: $(60000), promedio: $(20000), veces: 3 });
    expect(a.movimiento.id).toBe(caro);
  });

  it('sin historia suficiente o por debajo del doble no avisa', () => {
    gasto('2026-10-05', 20000, 'Farmacity', 'cat-salud');
    gasto('2026-11-20', 90000, 'Farmacity', 'cat-salud'); // solo 1 anterior
    gasto('2026-09-05', 20000, 'Coto', 'cat-super');
    gasto('2026-10-05', 20000, 'Coto', 'cat-super');
    gasto('2026-11-05', 20000, 'Coto', 'cat-super');
    gasto('2026-11-25', 39000, 'Jumbo', 'cat-super'); // 1,95 veces
    expect(deTipo('inusual')).toEqual([]);
  });

  it('un movimiento dividido se compara por la parte de cada categoría', () => {
    for (const f of ['2026-09-05', '2026-10-05', '2026-11-05']) gasto(f, 20000, 'Coto', 'cat-super');
    const op = gasto('2026-11-25', 50000, 'Coto grande', 'cat-super');
    expect(deTipo('inusual')).toHaveLength(1);
    // Si en realidad eran 30.000 de súper y 20.000 de hogar, el súper ya no es el doble del promedio.
    dividirMovimiento(db, op, [{ categoriaId: 'cat-super', importe: $(30000) }, { categoriaId: 'cat-hogar', importe: $(20000) }]);
    expect(deTipo('inusual')).toEqual([]);
  });
});

describe('A3 · posibles duplicados', () => {
  it('avisa dos cargos iguales del mismo comercio y cuenta con 0 a 3 días de diferencia', () => {
    const a = gasto('2026-11-20', 8500, 'FARMACITY SUC 12', 'cat-salud');
    const b = gasto('2026-11-22', 8500, 'Farmacity suc 40', 'cat-salud');
    const [d, ...resto] = deTipo('duplicado');
    expect(resto).toHaveLength(0);
    expect(d).toMatchObject({ importe: $(8500), cuenta: 'Banco', primero: { id: a }, segundo: { id: b } });
  });

  it('no avisa con otra cuenta, otro importe, otro comercio o más de 3 días', () => {
    gasto('2026-11-20', 8500, 'Farmacity', 'cat-salud');
    gasto('2026-11-21', 8500, 'Farmacity', 'cat-salud', mp);
    gasto('2026-11-21', 8600, 'Farmacity', 'cat-salud');
    gasto('2026-11-21', 8500, 'Kiosco', 'cat-otros-gastos');
    gasto('2026-11-24', 8500, 'Farmacity', 'cat-salud');
    expect(deTipo('duplicado')).toEqual([]);
  });

  it('también detecta compras en cuotas repetidas en la tarjeta', () => {
    registrarCompraEnCuotas(db, { fecha: '2026-11-10', importeCuota: $(10000), cuotas: 3, categoriaId: 'cat-hogar', tarjetaId: visa, descripcion: 'Garbarino' });
    registrarCompraEnCuotas(db, { fecha: '2026-11-10', importeCuota: $(10000), cuotas: 3, categoriaId: 'cat-hogar', tarjetaId: visa, descripcion: 'Garbarino' });
    expect(deTipo('duplicado')).toHaveLength(1);
  });

  it('anular el repetido lo saca del aviso; restaurarlo lo vuelve a mostrar', () => {
    gasto('2026-11-20', 8500, 'Farmacity', 'cat-salud');
    const b = gasto('2026-11-20', 8500, 'Farmacity', 'cat-salud');
    expect(deTipo('duplicado')).toHaveLength(1);
    anularOperacion(db, b, 'Duplicado (aviso)');
    expect(deTipo('duplicado')).toEqual([]);
    restaurarOperacion(db, b);
    expect(deTipo('duplicado')).toHaveLength(1);
  });

  it('el aviso de duplicado al cargar a mano encuentra el gasto igual (H-05)', () => {
    gasto('2026-11-20', 8500, 'Farmacity', 'cat-salud');
    expect(posiblesDuplicados(db, $(8500), '2026-11-22')).toHaveLength(1);
    expect(posiblesDuplicados(db, $(8500), '2026-11-25')).toEqual([]);
  });
});

describe('A3 · descartar y no modificar nada', () => {
  it('lo descartado no se vuelve a avisar; lo pospuesto vuelve cuando pasa la fecha', () => {
    gasto('2026-11-20', 8500, 'Farmacity', 'cat-salud');
    gasto('2026-11-20', 8500, 'Farmacity', 'cat-salud');
    const [d] = deTipo('duplicado');
    descartarAviso(db, d.clave, '2026-11-30');
    expect(deTipo('duplicado')).toHaveLength(1); // la fecha ya pasó
    descartarAviso(db, d.clave);
    expect(deTipo('duplicado')).toEqual([]);
    expect(db.una<{ n: number }>("SELECT COUNT(*) n FROM auditoria WHERE accion = 'descartar_aviso'")!.n).toBe(2);
    expect(() => descartarAviso(db, 'cualquier cosa')).toThrow('Aviso desconocido');
  });

  it('calcular los avisos no crea ni cambia movimientos', () => {
    gasto('2026-08-15', 10000, 'Netflix');
    gasto('2026-09-15', 10000, 'Netflix');
    gasto('2026-10-15', 10000, 'Netflix');
    gasto('2026-11-15', 15000, 'Netflix');
    gasto('2026-11-20', 8500, 'Farmacity', 'cat-salud');
    gasto('2026-11-20', 8500, 'Farmacity', 'cat-salud');
    const antes = { ops: ops(), asientos: db.una<{ s: number }>('SELECT SUM(ABS(importe)) s FROM asientos')!.s };
    expect(avisos(db, HOY).map((a) => a.tipo)).toEqual(['duplicado', 'aumento']);
    expect({ ops: ops(), asientos: db.una<{ s: number }>('SELECT SUM(ABS(importe)) s FROM asientos')!.s }).toEqual(antes);
  });
});
