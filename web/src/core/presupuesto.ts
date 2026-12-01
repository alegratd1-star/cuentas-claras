import { z } from 'zod';
import type { BaseDatos } from './db';
import { armar, sumarMeses } from './fechas';
import { ErrorContable, obtenerCuenta } from './libro';
import { EN_PESOS } from './panel';

/*
 * Presupuesto flexible por categoría, en pesos.
 * - Cada fila vale para su mes y para los siguientes que no tengan fila propia (no hay que cargarlo todos los meses).
 * - Editar un mes no cambia los anteriores: el historial queda estable.
 * - Saldo acumulable (opcional por categoría): lo que sobra pasa al mes siguiente; si se elige, también lo que falta.
 * - Gastado = gastos del mes en esa categoría (los en dólares, con la cotización guardada en cada uno;
 *   las compras en cuotas, por el total en el mes de la compra, igual que en el resto de la app).
 * No crea movimientos.
 */

export type Mes = string; // 'AAAA-MM'
const esMes = (m: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(m);

export function mesDe(fecha: string): Mes { return fecha.slice(0, 7); }

export function sumarMes(m: Mes, n: number): Mes {
  const s = sumarMeses(Number(m.slice(0, 4)), Number(m.slice(5, 7)), n);
  return `${s.anio}-${String(s.mes).padStart(2, '0')}`;
}

const esquema = z.object({
  categoriaId: z.string().min(1),
  mes: z.string().refine(esMes, 'Mes inválido (AAAA-MM)'),
  monto: z.number().int('Importe inválido').min(0, 'El presupuesto no puede ser negativo'),
  acumula: z.boolean().default(false),
  acumulaNegativo: z.boolean().default(false),
});

/** Define (o cambia) el presupuesto de una categoría desde un mes en adelante. */
export function guardarPresupuesto(db: BaseDatos, datos: z.input<typeof esquema>): void {
  const p = esquema.parse(datos);
  if (obtenerCuenta(db, p.categoriaId).tipo !== 'gasto') throw new ErrorContable('El presupuesto es para categorías de gastos');
  db.transaccion(() => {
    db.ejecutar(`INSERT OR REPLACE INTO presupuestos(categoria_id, mes, monto, acumula, acumula_negativo) VALUES (?,?,?,?,?)`,
      [p.categoriaId, p.mes, p.monto, p.acumula ? 1 : 0, p.acumula && p.acumulaNegativo ? 1 : 0]);
    db.ejecutar('INSERT INTO auditoria(cuando, accion, detalle) VALUES (?,?,?)', [new Date().toISOString(), 'guardar_presupuesto', JSON.stringify(p)]);
  });
}

/** Deja de presupuestar la categoría desde ese mes (los meses anteriores quedan como estaban). */
export function quitarPresupuesto(db: BaseDatos, categoriaId: string, mes: Mes): void {
  guardarPresupuesto(db, { categoriaId, mes, monto: 0, acumula: false });
}

interface Fila { categoria_id: string; mes: string; monto: number; acumula: number; acumula_negativo: number }

function gastadoPorCategoria(db: BaseDatos, desde: Mes, hasta: Mes): Map<string, number> {
  const filas = db.todas<{ categoria: string; mes: string; total: number }>(
    `SELECT a.cuenta_id AS categoria, substr(o.fecha, 1, 7) AS mes, SUM(${EN_PESOS}) AS total
       FROM asientos a JOIN operaciones o ON o.id = a.operacion_id JOIN cuentas c ON c.id = a.cuenta_id
      WHERE c.tipo = 'gasto' AND o.fecha BETWEEN ? AND ?
      GROUP BY a.cuenta_id, substr(o.fecha, 1, 7)`, [`${desde}-01`, armar(Number(hasta.slice(0, 4)), Number(hasta.slice(5, 7)), 31)]);
  return new Map(filas.map((f) => [`${f.categoria}|${f.mes}`, f.total]));
}

export interface LineaPresupuesto {
  categoriaId: string; nombre: string; icono: string | null;
  asignado: number;
  /** Saldo que viene del mes anterior (positivo = sobró; negativo = se pasó y se arrastra la deuda). */
  arrastre: number;
  gastado: number;
  /** asignado + arrastre − gastado */
  disponible: number;
  acumula: boolean; acumulaNegativo: boolean;
  /** Porcentaje usado de (asignado + arrastre positivo). */
  porcentaje: number;
}

export interface EstadoPresupuesto {
  mes: Mes;
  lineas: LineaPresupuesto[];
  totales: { asignado: number; arrastre: number; gastado: number; disponible: number };
  /** Gastos del mes en categorías sin presupuesto. */
  sinPresupuesto: { categoriaId: string; nombre: string; icono: string | null; gastado: number }[];
}

/** Estado del presupuesto de un mes, recorriendo los meses anteriores para calcular el arrastre. */
export function estadoPresupuesto(db: BaseDatos, mes: Mes): EstadoPresupuesto {
  if (!esMes(mes)) throw new ErrorContable('Mes inválido');
  const filas = db.todas<Fila>('SELECT * FROM presupuestos WHERE mes <= ? ORDER BY mes', [mes]);
  const categorias = new Map(db.todas<{ id: string; nombre: string; icono: string | null }>("SELECT id, nombre, icono FROM cuentas WHERE tipo = 'gasto'").map((c) => [c.id, c]));
  const primerMes = filas[0]?.mes ?? mes;
  const gastado = gastadoPorCategoria(db, primerMes, mes);
  const porCategoria = new Map<string, Fila[]>();
  for (const f of filas) porCategoria.set(f.categoria_id, [...(porCategoria.get(f.categoria_id) ?? []), f]);

  const lineas: LineaPresupuesto[] = [];
  for (const [categoriaId, propias] of porCategoria) {
    let arrastre = 0;
    let linea: LineaPresupuesto | null = null;
    for (let m = propias[0].mes; m <= mes; m = sumarMes(m, 1)) {
      const conf = [...propias].reverse().find((f) => f.mes <= m)!;
      const g = gastado.get(`${categoriaId}|${m}`) ?? 0;
      const disponible = conf.monto + arrastre - g;
      if (m === mes) {
        const base = conf.monto + Math.max(0, arrastre);
        linea = {
          categoriaId, nombre: categorias.get(categoriaId)?.nombre ?? categoriaId, icono: categorias.get(categoriaId)?.icono ?? null,
          asignado: conf.monto, arrastre, gastado: g, disponible, acumula: !!conf.acumula, acumulaNegativo: !!conf.acumula_negativo,
          porcentaje: base > 0 ? Math.round((g / base) * 100) : g > 0 ? 100 : 0,
        };
      }
      // Lo que pasa al mes siguiente, según la configuración de este mes.
      arrastre = conf.acumula ? (conf.acumula_negativo ? disponible : Math.max(0, disponible)) : 0;
    }
    // Una categoría "quitada" (monto 0, sin arrastre ni gastos) no se muestra.
    if (linea && (linea.asignado > 0 || linea.arrastre !== 0)) lineas.push(linea);
  }
  lineas.sort((a, b) => b.porcentaje - a.porcentaje);
  const conPresupuesto = new Set(lineas.map((l) => l.categoriaId));
  const sinPresupuesto = [...categorias.values()]
    .map((c) => ({ categoriaId: c.id, nombre: c.nombre, icono: c.icono, gastado: gastado.get(`${c.id}|${mes}`) ?? 0 }))
    .filter((c) => !conPresupuesto.has(c.categoriaId) && c.gastado > 0)
    .sort((a, b) => b.gastado - a.gastado);
  const suma = (k: 'asignado' | 'arrastre' | 'gastado' | 'disponible') => lineas.reduce((s, l) => s + l[k], 0);
  return { mes, lineas, sinPresupuesto, totales: { asignado: suma('asignado'), arrastre: suma('arrastre'), gastado: suma('gastado'), disponible: suma('disponible') } };
}

/** Resumen de los últimos meses (historial). */
export function historialPresupuesto(db: BaseDatos, hasta: Mes, meses = 6) {
  return Array.from({ length: meses }, (_, i) => sumarMes(hasta, -(meses - 1 - i))).map((m) => {
    const e = estadoPresupuesto(db, m);
    return { mes: m, ...e.totales };
  });
}
