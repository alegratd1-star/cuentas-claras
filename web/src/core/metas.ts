import { z } from 'zod';
import type { BaseDatos } from './db';
import { armar, esFechaISO, partes, sumarDias, type FechaISO } from './fechas';

const sumarMesesFecha = (f: FechaISO, n: number) => { const p = partes(f); return armar(p.anio, p.mes + n, p.dia); };
import { ErrorContable, type Moneda } from './libro';

/*
 * Metas de ahorro. Un aporte APARTA plata (no la mueve entre cuentas): queda registrado en la meta y
 * se descuenta del disponible real como una línea propia ("Apartado para metas"), para no gastarla dos veces.
 * Las metas en dólares apartan dólares y no tocan el disponible en pesos.
 * Si se prefiere una cuenta de ahorro real, se usa una transferencia común además del aporte.
 */

const fechaOpc = z.string().refine(esFechaISO, 'Fecha inválida').nullable().default(null);

const esquemaMeta = z.object({
  nombre: z.string().trim().min(1, 'Poné un nombre, por ejemplo "Vacaciones"'),
  moneda: z.enum(['ARS', 'USD']).default('ARS'),
  objetivo: z.number().int('Importe inválido').positive('El objetivo debe ser mayor a 0'),
  fechaObjetivo: fechaOpc,
  icono: z.string().nullable().default(null),
});

const ahora = () => new Date().toISOString();
const auditar = (db: BaseDatos, accion: string, detalle: unknown) =>
  db.ejecutar('INSERT INTO auditoria(cuando, accion, detalle) VALUES (?,?,?)', [ahora(), accion, JSON.stringify(detalle)]);

export function crearMeta(db: BaseDatos, datos: z.input<typeof esquemaMeta>): string {
  const m = esquemaMeta.parse(datos);
  const id = crypto.randomUUID();
  db.transaccion(() => {
    db.ejecutar('INSERT INTO metas(id, nombre, moneda, objetivo, fecha_objetivo, icono, creada_en) VALUES (?,?,?,?,?,?,?)',
      [id, m.nombre, m.moneda, m.objetivo, m.fechaObjetivo, m.icono, ahora()]);
    auditar(db, 'crear_meta', { id, ...m });
  });
  return id;
}

export function editarMeta(db: BaseDatos, id: string, cambios: { nombre?: string; objetivo?: number; fechaObjetivo?: FechaISO | null; icono?: string | null }): void {
  const m = db.una<{ nombre: string; objetivo: number; fecha_objetivo: string | null; icono: string | null }>('SELECT * FROM metas WHERE id = ?', [id]);
  if (!m) throw new ErrorContable('La meta no existe');
  const nombre = cambios.nombre?.trim() ?? m.nombre;
  const objetivo = cambios.objetivo ?? m.objetivo;
  if (!nombre) throw new ErrorContable('Falta el nombre');
  if (!Number.isInteger(objetivo) || objetivo <= 0) throw new ErrorContable('El objetivo debe ser mayor a 0');
  const fecha = cambios.fechaObjetivo === undefined ? m.fecha_objetivo : cambios.fechaObjetivo;
  if (fecha && !esFechaISO(fecha)) throw new ErrorContable('Fecha inválida');
  db.transaccion(() => {
    db.ejecutar('UPDATE metas SET nombre = ?, objetivo = ?, fecha_objetivo = ?, icono = ? WHERE id = ?', [nombre, objetivo, fecha, cambios.icono === undefined ? m.icono : cambios.icono, id]);
    auditar(db, 'editar_meta', { id, antes: m, cambios });
  });
  actualizarCompletada(db, id);
}

/** Archivar libera lo apartado (deja de descontarse del disponible) pero conserva el historial. */
export function archivarMeta(db: BaseDatos, id: string, archivar = true): void {
  db.ejecutar('UPDATE metas SET archivada = ? WHERE id = ?', [archivar ? 1 : 0, id]);
  auditar(db, archivar ? 'archivar_meta' : 'desarchivar_meta', { id });
}

function acumulado(db: BaseDatos, id: string): number {
  return db.una<{ s: number | null }>('SELECT SUM(importe) AS s FROM meta_aportes WHERE meta_id = ?', [id])?.s ?? 0;
}

function actualizarCompletada(db: BaseDatos, id: string) {
  const m = db.una<{ objetivo: number; completada_en: string | null }>('SELECT objetivo, completada_en FROM metas WHERE id = ?', [id])!;
  const lleno = acumulado(db, id) >= m.objetivo;
  if (lleno && !m.completada_en) db.ejecutar('UPDATE metas SET completada_en = ? WHERE id = ?', [ahora(), id]);
  if (!lleno && m.completada_en) db.ejecutar('UPDATE metas SET completada_en = NULL WHERE id = ?', [id]);
}

/** Aporte (importe positivo) o retiro (negativo). No se puede retirar más de lo acumulado. */
export function aportar(db: BaseDatos, metaId: string, p: { fecha: FechaISO; importe: number; nota?: string }): void {
  const m = db.una<{ id: string; archivada: number }>('SELECT id, archivada FROM metas WHERE id = ?', [metaId]);
  if (!m) throw new ErrorContable('La meta no existe');
  if (m.archivada) throw new ErrorContable('La meta está archivada');
  if (!esFechaISO(p.fecha)) throw new ErrorContable('Fecha inválida');
  if (!Number.isInteger(p.importe) || p.importe === 0) throw new ErrorContable('El importe debe ser distinto de 0');
  if (p.importe < 0 && acumulado(db, metaId) + p.importe < 0) throw new ErrorContable('No podés retirar más de lo que juntaste');
  db.transaccion(() => {
    db.ejecutar('INSERT INTO meta_aportes(meta_id, fecha, importe, nota) VALUES (?,?,?,?)', [metaId, p.fecha, p.importe, p.nota?.trim() ?? '']);
    auditar(db, p.importe > 0 ? 'aporte_meta' : 'retiro_meta', { metaId, ...p });
    actualizarCompletada(db, metaId);
  });
}

export interface EstadoMeta {
  id: string; nombre: string; moneda: Moneda; objetivo: number; fechaObjetivo: FechaISO | null; icono: string | null;
  acumulado: number; falta: number; porcentaje: number; completada: boolean; archivada: boolean;
  /** Meses que quedan hasta la fecha deseada (redondeado hacia arriba; 0 si ya pasó). */
  mesesRestantes: number | null;
  /** Cuánto habría que aportar por mes para llegar a la fecha. */
  aporteMensualNecesario: number | null;
  /** Promedio mensual aportado en los últimos 3 meses. */
  ritmoMensual: number;
  /** Fecha probable de llegar al objetivo con ese ritmo. */
  fechaEstimada: FechaISO | null;
  aportes: { id: number; fecha: FechaISO; importe: number; nota: string }[];
}

const mesesEntre = (desde: FechaISO, hasta: FechaISO) => (Date.parse(hasta) - Date.parse(desde)) / (86_400_000 * 30.4375);

export function estadoMetas(db: BaseDatos, hoy: FechaISO, incluirArchivadas = false): EstadoMeta[] {
  const metas = db.todas<{ id: string; nombre: string; moneda: Moneda; objetivo: number; fecha_objetivo: string | null; icono: string | null; completada_en: string | null; archivada: number }>(
    `SELECT * FROM metas ${incluirArchivadas ? '' : 'WHERE archivada = 0'} ORDER BY archivada, completada_en IS NOT NULL, fecha_objetivo IS NULL, fecha_objetivo, creada_en`);
  const hace90 = sumarDias(hoy, -90);
  return metas.map((m) => {
    const aportes = db.todas<{ id: number; fecha: string; importe: number; nota: string }>('SELECT id, fecha, importe, nota FROM meta_aportes WHERE meta_id = ? ORDER BY fecha DESC, id DESC', [m.id]);
    const total = aportes.reduce((s, a) => s + a.importe, 0);
    const falta = Math.max(0, m.objetivo - total);
    const ritmoMensual = Math.round(aportes.filter((a) => a.fecha > hace90 && a.fecha <= hoy).reduce((s, a) => s + a.importe, 0) / 3);
    const meses = m.fecha_objetivo ? Math.max(0, Math.ceil(mesesEntre(hoy, m.fecha_objetivo))) : null;
    const aporteMensualNecesario = meses === null || falta === 0 ? (falta === 0 ? 0 : null) : meses === 0 ? falta : Math.ceil(falta / meses);
    // Con el ritmo actual: meses enteros que faltan, contados como meses de calendario.
    const fechaEstimada = falta === 0 ? hoy : ritmoMensual > 0 ? sumarMesesFecha(hoy, Math.ceil(falta / ritmoMensual)) : null;
    return {
      id: m.id, nombre: m.nombre, moneda: m.moneda, objetivo: m.objetivo, fechaObjetivo: m.fecha_objetivo, icono: m.icono,
      acumulado: total, falta, porcentaje: Math.min(100, Math.floor((total / m.objetivo) * 100)), completada: falta === 0, archivada: !!m.archivada,
      mesesRestantes: meses, aporteMensualNecesario, ritmoMensual, fechaEstimada, aportes,
    };
  });
}

/** Total apartado en metas activas, por moneda. Se descuenta del disponible real. */
export function apartadoEnMetas(db: BaseDatos): Record<Moneda, number> {
  const filas = db.todas<{ moneda: Moneda; s: number }>(
    'SELECT m.moneda, SUM(a.importe) AS s FROM meta_aportes a JOIN metas m ON m.id = a.meta_id WHERE m.archivada = 0 GROUP BY m.moneda');
  return { ARS: filas.find((f) => f.moneda === 'ARS')?.s ?? 0, USD: filas.find((f) => f.moneda === 'USD')?.s ?? 0 };
}
