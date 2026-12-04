import type { BaseDatos } from './db';
import { sumarDias, type FechaISO } from './fechas';
import { auditar, ErrorContable, type Moneda } from './libro';
import { frecuenciaDe, mediana, VARIACION_MAXIMA } from './recurrentes';
import { claveComercio } from './reglas';
import { normalizar } from './texto';
import { transferenciasPartidas, type TransferenciaPartida } from './transferencias';

/*
 * A3 · Avisos: aumentos de servicios, cargos inusuales y posibles duplicados.
 * Solo leen el libro (nunca crean ni cambian movimientos). Un duplicado se resuelve anulándolo
 * (va a la papelera y se puede restaurar) o descartando el aviso. Lo anulado ya no está en el libro,
 * así que deja de avisarse solo. Todo se calcula localmente, con las mismas claves de comercio
 * que usan las reglas y la detección de recurrentes.
 */

/** Un pago que se repite sube más de este porcentaje respecto de sus pagos anteriores. */
export const UMBRAL_AUMENTO = 0.1;
/** Un cargo es inusual si es al menos este múltiplo del promedio de su categoría en los 3 meses anteriores. */
export const FACTOR_INUSUAL = 2;
/** Mínimo de cargos anteriores en la categoría para poder comparar (con menos, no hay promedio confiable). */
export const MINIMO_PREVIOS_INUSUAL = 3;
/** Dos cargos iguales a esta distancia en días (o menos) pueden ser el mismo cargado dos veces. */
export const DIAS_DUPLICADO = 3;
/** Solo se avisa de lo reciente. */
export const DIAS_RECIENTES = 35;
const DIAS_PROMEDIO = 90;
const MAXIMO_INUSUALES = 3;

interface Mov { id: string; fecha: FechaISO; descripcion: string; tipo: string; importe: number; moneda: Moneda; cuentaId: string; cuenta: string }

export interface Referencia { id: string; fecha: FechaISO; descripcion: string }

export type Aviso =
  | { tipo: 'duplicado'; clave: string; cuenta: string; moneda: Moneda; importe: number; primero: Referencia; segundo: Referencia }
  | { tipo: 'aumento'; clave: string; nombre: string; cuenta: string; moneda: Moneda; antes: number; ahora: number; porcentaje: number; movimiento: Referencia; pagosAnteriores: number }
  | ({ tipo: 'transferencia' } & TransferenciaPartida)
  | { tipo: 'inusual'; clave: string; categoria: string; icono: string | null; moneda: Moneda; importe: number; promedio: number; veces: number; movimiento: Referencia };

const dias = (a: FechaISO, b: FechaISO) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);
const ref = (m: { id: string; fecha: FechaISO; descripcion: string }): Referencia => ({ id: m.id, fecha: m.fecha, descripcion: m.descripcion });

/** Gastos a nivel operación (un movimiento dividido cuenta una vez, por su total), con la cuenta con que se pagó. */
function gastos(db: BaseDatos, desde: FechaISO, hasta: FechaISO): Mov[] {
  return db.todas<Mov>(
    `SELECT o.id, o.fecha, o.descripcion, o.tipo, SUM(a.importe) AS importe, MIN(a.moneda) AS moneda, x.id AS cuentaId, x.nombre AS cuenta
       FROM operaciones o
       JOIN asientos a ON a.operacion_id = o.id JOIN cuentas c ON c.id = a.cuenta_id AND c.tipo = 'gasto'
       JOIN cuentas x ON x.id = (SELECT b.cuenta_id FROM asientos b JOIN cuentas y ON y.id = b.cuenta_id
                                  WHERE b.operacion_id = o.id AND y.tipo IN ('activo','pasivo') LIMIT 1)
      WHERE o.tipo IN ('gasto','compra_cuotas') AND o.fecha BETWEEN ? AND ?
      GROUP BY o.id
     HAVING SUM(a.importe) > 0
      ORDER BY o.fecha, o.creada_en`, [desde, hasta]);
}

/** Pares de cargos iguales (misma cuenta, importe y comercio) con 0 a 3 días de diferencia. */
function duplicados(lista: Mov[], hoy: FechaISO): Extract<Aviso, { tipo: 'duplicado' }>[] {
  const out: Extract<Aviso, { tipo: 'duplicado' }>[] = [];
  const usados = new Set<string>();
  const comercio = (m: Mov) => claveComercio(m.descripcion) || `~${normalizar(m.descripcion)}`;
  for (let i = 0; i < lista.length; i++) {
    const a = lista[i];
    if (usados.has(a.id)) continue;
    for (let j = i + 1; j < lista.length; j++) {
      const b = lista[j];
      if (dias(a.fecha, b.fecha) > DIAS_DUPLICADO) break;
      if (usados.has(b.id) || b.cuentaId !== a.cuentaId || b.importe !== a.importe || b.moneda !== a.moneda) continue;
      if (comercio(a) !== comercio(b)) continue;
      if (dias(b.fecha, hoy) > DIAS_RECIENTES) continue;
      usados.add(a.id); usados.add(b.id);
      out.push({ tipo: 'duplicado', clave: `duplicado|${a.id}|${b.id}`, cuenta: a.cuenta, moneda: a.moneda, importe: a.importe, primero: ref(a), segundo: ref(b) });
      break;
    }
  }
  return out;
}

/** Pagos que se repiten (mismo comercio y cuenta, todos los meses o todos los años) cuyo último cargo subió más del umbral. */
function aumentos(lista: Mov[], hoy: FechaISO): Extract<Aviso, { tipo: 'aumento' }>[] {
  const grupos = new Map<string, Mov[]>();
  for (const m of lista) {
    if (m.tipo !== 'gasto') continue; // las compras en cuotas tienen su plan
    const clave = claveComercio(m.descripcion);
    if (!clave) continue;
    const k = `${clave}|${m.cuentaId}|${m.moneda}`;
    grupos.set(k, [...(grupos.get(k) ?? []), m]);
  }
  const out: Extract<Aviso, { tipo: 'aumento' }>[] = [];
  for (const [k, todos] of grupos) {
    const ultimo = todos[todos.length - 1];
    if (dias(ultimo.fecha, hoy) > DIAS_RECIENTES) continue;
    const previos = todos.slice(0, -1).slice(-6);
    if (previos.length < 2) continue;
    // Tiene que ser un pago periódico: intervalos regulares incluyendo el último.
    const serie = [...previos, ultimo];
    if (!frecuenciaDe(serie.slice(1).map((m, i) => dias(serie[i].fecha, m.fecha)))) continue;
    const importes = previos.map((m) => m.importe);
    const antes = mediana(importes);
    // Los pagos anteriores tienen que ser parecidos entre sí; si no, no hay un precio "de siempre" contra qué comparar.
    if ((Math.max(...importes) - Math.min(...importes)) / antes > VARIACION_MAXIMA) continue;
    if (ultimo.importe <= antes * (1 + UMBRAL_AUMENTO)) continue;
    const nombre = k.split('|')[0];
    out.push({
      tipo: 'aumento', clave: `aumento|${ultimo.id}`, nombre: nombre.charAt(0).toUpperCase() + nombre.slice(1), cuenta: ultimo.cuenta,
      moneda: ultimo.moneda, antes, ahora: ultimo.importe, porcentaje: Math.round(((ultimo.importe - antes) / antes) * 100),
      movimiento: ref(ultimo), pagosAnteriores: previos.length,
    });
  }
  return out;
}

/** Cargos recientes que duplican (o más) el promedio de su categoría en los 3 meses anteriores. */
function inusuales(db: BaseDatos, hoy: FechaISO, excluir: Set<string>): Extract<Aviso, { tipo: 'inusual' }>[] {
  const filas = db.todas<{ id: string; fecha: FechaISO; descripcion: string; categoriaId: string; categoria: string; icono: string | null; importe: number; moneda: Moneda }>(
    `SELECT o.id, o.fecha, o.descripcion, c.id AS categoriaId, c.nombre AS categoria, c.icono, a.importe, a.moneda
       FROM operaciones o JOIN asientos a ON a.operacion_id = o.id JOIN cuentas c ON c.id = a.cuenta_id AND c.tipo = 'gasto'
      WHERE o.tipo IN ('gasto','compra_cuotas') AND a.importe > 0 AND o.fecha BETWEEN ? AND ?
      ORDER BY o.fecha`, [sumarDias(hoy, -(DIAS_RECIENTES + DIAS_PROMEDIO)), hoy]);
  const candidatos: (Extract<Aviso, { tipo: 'inusual' }> & { razon: number })[] = [];
  for (const f of filas) {
    if (dias(f.fecha, hoy) > DIAS_RECIENTES || excluir.has(f.id)) continue;
    const desde = sumarDias(f.fecha, -DIAS_PROMEDIO);
    const previos = filas.filter((p) => p.categoriaId === f.categoriaId && p.moneda === f.moneda && p.fecha >= desde && p.fecha < f.fecha);
    if (previos.length < MINIMO_PREVIOS_INUSUAL) continue;
    const promedio = Math.round(previos.reduce((s, p) => s + p.importe, 0) / previos.length);
    if (promedio <= 0 || f.importe < promedio * FACTOR_INUSUAL) continue;
    candidatos.push({
      tipo: 'inusual', clave: `inusual|${f.id}|${f.categoriaId}`, categoria: f.categoria, icono: f.icono, moneda: f.moneda,
      importe: f.importe, promedio, veces: Math.round((f.importe / promedio) * 10) / 10, movimiento: ref(f), razon: f.importe / promedio,
    });
  }
  return candidatos.sort((a, b) => b.razon - a.razon).slice(0, MAXIMO_INUSUALES).map(({ razon: _, ...a }) => a);
}

/** Avisos vigentes: sin los descartados (para siempre o hasta una fecha que todavía no pasó). */
export function avisos(db: BaseDatos, hoy: FechaISO): Aviso[] {
  const descartados = new Set(db.todas<{ clave: string }>('SELECT clave FROM avisos_descartados WHERE hasta IS NULL OR hasta >= ?', [hoy]).map((d) => d.clave));
  // Un año de historia alcanza para los pagos mensuales; los anuales necesitan dos.
  const lista = gastos(db, sumarDias(hoy, -760), hoy);
  // Un gasto y un ingreso que forman una transferencia entre cuentas propias se avisan primero, una sola vez.
  const tra = transferenciasPartidas(db, hoy).filter((a) => !descartados.has(a.clave)).map((t) => ({ tipo: 'transferencia' as const, ...t }));
  const enTransferencia = new Set(tra.flatMap((t) => [t.salida.id, t.entrada.id]));
  const dup = duplicados(lista, hoy).filter((a) => !descartados.has(a.clave) && !enTransferencia.has(a.primero.id) && !enTransferencia.has(a.segundo.id));
  const aum = aumentos(lista, hoy).filter((a) => !descartados.has(a.clave));
  // Un cargo ya avisado como duplicado o aumento no se repite como inusual.
  const yaAvisados = new Set([...enTransferencia,...dup.flatMap((a) => [a.primero.id, a.segundo.id]), ...aum.map((a) => a.movimiento.id)]);
  const inu = inusuales(db, hoy, yaAvisados).filter((a) => !descartados.has(a.clave));
  const porFecha = (a: Aviso) => (a.tipo === 'duplicado' ? a.segundo.fecha : a.tipo === 'transferencia' ? a.salida.fecha : a.movimiento.fecha);
  const desc = (x: Aviso, y: Aviso) => porFecha(y).localeCompare(porFecha(x));
  return [...tra.sort(desc), ...dup.sort(desc), ...aum.sort(desc), ...inu.sort(desc)];
}

/** "Entendido" / "No es un duplicado": el aviso no vuelve a mostrarse (o no hasta la fecha indicada). */
export function descartarAviso(db: BaseDatos, clave: string, hasta: FechaISO | null = null): void {
  if (!/^(duplicado|aumento|inusual|transferencia)\|/.test(clave)) throw new ErrorContable('Aviso desconocido');
  db.ejecutar('INSERT OR REPLACE INTO avisos_descartados(clave, hasta, descartado_en) VALUES (?,?,?)', [clave, hasta, new Date().toISOString()]);
  auditar(db, 'descartar_aviso', { clave, hasta });
}
