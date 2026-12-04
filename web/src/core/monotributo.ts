import type { BaseDatos } from './db';
import { armar, partes, sumarDias, type FechaISO } from './fechas';
import { EN_PESOS } from './panel';
import { auditar } from './libro';

/*
 * Semáforo de Monotributo: compara lo cobrado en los últimos 12 meses con el tope de tu categoría.
 * Es orientativo: no reemplaza la recategorización formal ni a un contador matriculado.
 *
 * Las tablas se guardan versionadas por fecha de vigencia. Agregar una tabla nueva = sumar un elemento
 * a TABLAS con su fecha y su fuente; nunca se pisan los valores anteriores.
 */

export type Letra = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | 'H' | 'I' | 'J' | 'K';
export const LETRAS: Letra[] = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K'];

export interface TablaMonotributo {
  vigenteDesde: FechaISO;
  fuente: string;
  consultada: FechaISO;
  /** Tope de ingresos brutos anuales por categoría, en centavos. */
  topes: Record<Letra, number>;
}

const c = (pesos: string) => Math.round(Number(pesos.replace(/\./g, '').replace(',', '.')) * 100);

export const TABLAS: TablaMonotributo[] = [
  {
    vigenteDesde: '2026-08-01',
    fuente: 'https://www.arca.gob.ar/monotributo/categorias.asp',
    consultada: '2026-11-30',
    topes: {
      A: c('12.009.410,45'), B: c('17.595.182,74'), C: c('24.670.494,31'), D: c('30.628.651,43'),
      E: c('36.028.231,33'), F: c('45.151.659,41'), G: c('53.995.798,87'), H: c('81.924.660,37'),
      I: c('91.699.761,90'), J: c('105.012.519,20'), K: c('126.610.838,75'),
    },
  },
];

/** La tabla vigente a una fecha (la de vigencia más reciente que no sea posterior). */
export function tablaVigente(fecha: FechaISO): TablaMonotributo | null {
  return [...TABLAS].sort((a, b) => b.vigenteDesde.localeCompare(a.vigenteDesde)).find((t) => t.vigenteDesde <= fecha) ?? null;
}

/** Categorías de ingreso que cuentan como facturación del Monotributo. */
const CATEGORIAS_FACTURACION = ['cat-ventas'];

export function obtenerCategoria(db: BaseDatos): Letra | null {
  const v = db.una<{ valor: string }>("SELECT valor FROM meta WHERE clave = 'monotributo_categoria'")?.valor;
  return v && (LETRAS as string[]).includes(v) ? (v as Letra) : null;
}

export function guardarCategoria(db: BaseDatos, letra: Letra | null): void {
  if (letra && !LETRAS.includes(letra)) throw new Error('Categoría inválida');
  if (letra) db.ejecutar("INSERT OR REPLACE INTO meta(clave, valor) VALUES ('monotributo_categoria', ?)", [letra]);
  else db.ejecutar("DELETE FROM meta WHERE clave = 'monotributo_categoria'");
  auditar(db, 'guardar_categoria_monotributo', { letra });
}

export type Color = 'verde' | 'amarillo' | 'rojo';

export interface Semaforo {
  desde: FechaISO;
  hasta: FechaISO;
  ingresos: number;
  /** Operaciones que suman a `ingresos`, para mostrar de dónde sale el número. */
  operaciones: { id: string; fecha: FechaISO; descripcion: string; importe: number }[];
  categoria: Letra | null;
  tope: number | null;
  porcentaje: number | null;
  /** Lo que todavía podés facturar en 12 meses sin pasarte de tu categoría. */
  margen: number | null;
  /** La categoría más baja cuyo tope cubre lo facturado (null si supera la K). */
  categoriaSegunIngresos: Letra | null;
  color: Color | null;
  tabla: TablaMonotributo | null;
}

export function semaforo(db: BaseDatos, hoy: FechaISO): Semaforo {
  const { anio, mes, dia } = partes(hoy);
  const desde = sumarDias(armar(anio - 1, mes, dia), 1);
  const marcas = CATEGORIAS_FACTURACION.map(() => '?').join(',');
  const operaciones = db.todas<{ id: string; fecha: string; descripcion: string; importe: number }>(
    `SELECT o.id, o.fecha, o.descripcion, -SUM(${EN_PESOS}) AS importe
       FROM operaciones o JOIN asientos a ON a.operacion_id = o.id
      WHERE a.cuenta_id IN (${marcas}) AND o.fecha BETWEEN ? AND ?
      GROUP BY o.id ORDER BY o.fecha DESC`, [...CATEGORIAS_FACTURACION, desde, hoy]);
  const ingresos = operaciones.reduce((s, o) => s + o.importe, 0);
  const tabla = tablaVigente(hoy);
  const categoria = obtenerCategoria(db);
  const tope = tabla && categoria ? tabla.topes[categoria] : null;
  const porcentaje = tope ? Math.round((ingresos / tope) * 1000) / 10 : null;
  const categoriaSegunIngresos = tabla ? LETRAS.find((l) => tabla.topes[l] >= ingresos) ?? null : null;
  const color: Color | null = porcentaje === null ? null : porcentaje > 100 ? 'rojo' : porcentaje >= 80 ? 'amarillo' : 'verde';
  return {
    desde, hasta: hoy, ingresos, operaciones, categoria, tope, porcentaje,
    margen: tope === null ? null : tope - ingresos, categoriaSegunIngresos, color, tabla,
  };
}
