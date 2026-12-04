import { z } from 'zod';
import type { BaseDatos } from './db';
import { armar, esFechaISO, partes, sumarDias, type FechaISO } from './fechas';

const sumarMesesFecha = (f: FechaISO, n: number) => { const p = partes(f); return armar(p.anio, p.mes + n, p.dia); };
import { ErrorContable, type Moneda } from './libro';
import { detectarRecurrentes } from './recurrentes';
import { claveComercio } from './reglas';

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
  /**
   * A6 · "normal"; "anual" (un gasto que llega una vez por año: seguro, patente, matrícula), que necesita fecha
   * y puede renovarse sola; o "emergencia" (fondo de N meses de gastos fijos).
   */
  tipo: z.enum(['normal', 'anual', 'emergencia']).default('normal'),
  renovar: z.boolean().default(false),
}).refine((m) => m.tipo !== 'anual' || m.fechaObjetivo, { message: 'Un gasto anual necesita la fecha en que lo pagás', path: ['fechaObjetivo'] });

export type TipoMeta = 'normal' | 'anual' | 'emergencia';

const ahora = () => new Date().toISOString();
const auditar = (db: BaseDatos, accion: string, detalle: unknown) =>
  db.ejecutar('INSERT INTO auditoria(cuando, accion, detalle) VALUES (?,?,?)', [ahora(), accion, JSON.stringify(detalle)]);

export function crearMeta(db: BaseDatos, datos: z.input<typeof esquemaMeta>): string {
  const m = esquemaMeta.parse(datos);
  const id = crypto.randomUUID();
  db.transaccion(() => {
    db.ejecutar('INSERT INTO metas(id, nombre, moneda, objetivo, fecha_objetivo, icono, creada_en, tipo, renovar) VALUES (?,?,?,?,?,?,?,?,?)',
      [id, m.nombre, m.moneda, m.objetivo, m.fechaObjetivo, m.icono, ahora(), m.tipo, m.tipo === 'anual' && m.renovar ? 1 : 0]);
    auditar(db, 'crear_meta', { id, ...m });
  });
  return id;
}

export function editarMeta(db: BaseDatos, id: string, cambios: { nombre?: string; objetivo?: number; fechaObjetivo?: FechaISO | null; icono?: string | null; renovar?: boolean }): void {
  const m = db.una<{ nombre: string; objetivo: number; fecha_objetivo: string | null; icono: string | null; tipo: TipoMeta; renovar: number }>('SELECT * FROM metas WHERE id = ?', [id]);
  if (!m) throw new ErrorContable('La meta no existe');
  const nombre = cambios.nombre?.trim() ?? m.nombre;
  const objetivo = cambios.objetivo ?? m.objetivo;
  if (!nombre) throw new ErrorContable('Falta el nombre');
  if (!Number.isInteger(objetivo) || objetivo <= 0) throw new ErrorContable('El objetivo debe ser mayor a 0');
  const fecha = cambios.fechaObjetivo === undefined ? m.fecha_objetivo : cambios.fechaObjetivo;
  if (fecha && !esFechaISO(fecha)) throw new ErrorContable('Fecha inválida');
  if (m.tipo === 'anual' && !fecha) throw new ErrorContable('Un gasto anual necesita la fecha en que lo pagás');
  const renovar = m.tipo === 'anual' && (cambios.renovar ?? !!m.renovar) ? 1 : 0;
  db.transaccion(() => {
    db.ejecutar('UPDATE metas SET nombre = ?, objetivo = ?, fecha_objetivo = ?, icono = ?, renovar = ? WHERE id = ?', [nombre, objetivo, fecha, cambios.icono === undefined ? m.icono : cambios.icono, renovar, id]);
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
  tipo: TipoMeta;
  /** Gasto anual que, pasada la fecha, se renueva para el año siguiente. */
  renovar: boolean;
  /** Hay aportes (en el año en curso, si es anual) pero ninguno en los últimos 3 meses. */
  sinAportesRecientes: boolean;
  /** Fondo de emergencia: cuántos meses de gastos fijos cubre lo juntado (null si no hay gastos fijos cargados). */
  cobertura: { fijoMensual: number; meses: number } | null;
}

const mesesEntre = (desde: FechaISO, hasta: FechaISO) => (Date.parse(hasta) - Date.parse(desde)) / (86_400_000 * 30.4375);

export function estadoMetas(db: BaseDatos, hoy: FechaISO, incluirArchivadas = false): EstadoMeta[] {
  const metas = db.todas<{ id: string; nombre: string; moneda: Moneda; objetivo: number; fecha_objetivo: string | null; icono: string | null; completada_en: string | null; archivada: number; tipo: TipoMeta; renovar: number }>(
    `SELECT * FROM metas ${incluirArchivadas ? '' : 'WHERE archivada = 0'} ORDER BY archivada, completada_en IS NOT NULL, fecha_objetivo IS NULL, fecha_objetivo, creada_en`);
  const hace90 = sumarDias(hoy, -90);
  const fijos = gastosFijosMensuales(db);
  return metas.map((m) => {
    const aportes = db.todas<{ id: number; fecha: string; importe: number; nota: string }>('SELECT id, fecha, importe, nota FROM meta_aportes WHERE meta_id = ? ORDER BY fecha DESC, id DESC', [m.id]);
    const total = aportes.reduce((s, a) => s + a.importe, 0);
    const falta = Math.max(0, m.objetivo - total);
    // Un gasto anual que se renueva mide el ritmo solo en el año en curso (lo usado en el pago anterior no cuenta).
    const inicioCiclo = m.tipo === 'anual' && m.renovar && m.fecha_objetivo ? unAnioAntes(m.fecha_objetivo) : '';
    const delCiclo = aportes.filter((a) => a.fecha > inicioCiclo);
    const ritmoMensual = Math.round(delCiclo.filter((a) => a.fecha > hace90 && a.fecha <= hoy).reduce((s, a) => s + a.importe, 0) / 3);
    const meses = m.fecha_objetivo ? Math.max(0, Math.ceil(mesesEntre(hoy, m.fecha_objetivo))) : null;
    const aporteMensualNecesario = meses === null || falta === 0 ? (falta === 0 ? 0 : null) : meses === 0 ? falta : Math.ceil(falta / meses);
    // Con el ritmo actual: meses enteros que faltan, contados como meses de calendario.
    const fechaEstimada = falta === 0 ? hoy : ritmoMensual > 0 ? sumarMesesFecha(hoy, Math.ceil(falta / ritmoMensual)) : null;
    return {
      id: m.id, nombre: m.nombre, moneda: m.moneda, objetivo: m.objetivo, fechaObjetivo: m.fecha_objetivo, icono: m.icono,
      acumulado: total, falta, porcentaje: Math.min(100, Math.floor((total / m.objetivo) * 100)), completada: falta === 0, archivada: !!m.archivada,
      mesesRestantes: meses, aporteMensualNecesario, ritmoMensual, fechaEstimada, aportes,
      tipo: m.tipo, renovar: !!m.renovar, sinAportesRecientes: delCiclo.length > 0 && ritmoMensual <= 0,
      cobertura: m.tipo === 'emergencia' && m.moneda === 'ARS' && fijos.total > 0 ? { fijoMensual: fijos.total, meses: Math.floor((total / fijos.total) * 10) / 10 } : null,
    };
  });
}

/* ---------- A6 · Gastos anuales y fondo de emergencia ---------- */

/**
 * Gastos fijos de un mes: los vencimientos mensuales en pesos que están pendientes (uno por cada uno, aunque
 * haya atrasados). Es la base del fondo de emergencia. Los resúmenes de tarjeta no entran: varían mes a mes.
 */
export function gastosFijosMensuales(db: BaseDatos): { total: number; detalle: { nombre: string; importe: number }[] } {
  const detalle = db.todas<{ nombre: string; importe: number }>(
    `SELECT nombre, importe FROM compromisos
      WHERE estado = 'pendiente' AND tipo = 'pago' AND recurrencia = 'mensual' AND moneda = 'ARS'
        AND rowid IN (SELECT MIN(rowid) FROM compromisos WHERE estado = 'pendiente' AND tipo = 'pago' AND recurrencia = 'mensual' AND moneda = 'ARS' GROUP BY nombre)
      ORDER BY importe DESC`);
  return { total: detalle.reduce((s, d) => s + d.importe, 0), detalle };
}

/** Fondo de emergencia sugerido: N meses de gastos fijos. */
export function sugerenciaFondoEmergencia(db: BaseDatos, meses: number): { meses: number; fijoMensual: number; objetivo: number; detalle: { nombre: string; importe: number }[] } {
  if (!Number.isInteger(meses) || meses < 1 || meses > 24) throw new ErrorContable('Elegí entre 1 y 24 meses');
  const f = gastosFijosMensuales(db);
  return { meses, fijoMensual: f.total, objetivo: f.total * meses, detalle: f.detalle };
}

const unAnioDespues = (f: FechaISO) => { const p = partes(f); return armar(p.anio + 1, p.mes, p.dia); };
const unAnioAntes = (f: FechaISO) => { const p = partes(f); return armar(p.anio - 1, p.mes, p.dia); };

/**
 * Renueva los gastos anuales cuya fecha ya pasó: lo juntado se da por usado en el pago (deja de estar apartado,
 * porque el gasto ya salió de tu cuenta) y la meta pasa al año siguiente, desde cero. Devuelve cuántas renovó.
 * El día del pago la plata sigue apartada; se renueva al día siguiente.
 */
export function renovarMetas(db: BaseDatos, hoy: FechaISO): number {
  const vencidas = db.todas<{ id: string; nombre: string; fecha_objetivo: string }>(
    "SELECT id, nombre, fecha_objetivo FROM metas WHERE tipo = 'anual' AND renovar = 1 AND archivada = 0 AND fecha_objetivo < ?", [hoy]);
  for (const m of vencidas) {
    db.transaccion(() => {
      const juntado = acumulado(db, m.id);
      if (juntado > 0) {
        db.ejecutar('INSERT INTO meta_aportes(meta_id, fecha, importe, nota) VALUES (?,?,?,?)', [m.id, m.fecha_objetivo, -juntado, `Usado en el pago del ${m.fecha_objetivo.slice(8)}/${m.fecha_objetivo.slice(5, 7)}/${m.fecha_objetivo.slice(0, 4)}`]);
      }
      let siguiente = unAnioDespues(m.fecha_objetivo);
      while (siguiente < hoy) siguiente = unAnioDespues(siguiente);
      db.ejecutar('UPDATE metas SET fecha_objetivo = ?, completada_en = NULL WHERE id = ?', [siguiente, m.id]);
      auditar(db, 'renovar_meta', { id: m.id, nombre: m.nombre, usado: juntado, anterior: m.fecha_objetivo, siguiente });
    });
  }
  return vencidas.length;
}

/** Total apartado en metas activas, por moneda. Se descuenta del disponible real. */
export function apartadoEnMetas(db: BaseDatos): Record<Moneda, number> {
  const filas = db.todas<{ moneda: Moneda; s: number }>(
    'SELECT m.moneda, SUM(a.importe) AS s FROM meta_aportes a JOIN metas m ON m.id = a.meta_id WHERE m.archivada = 0 GROUP BY m.moneda');
  return { ARS: filas.find((f) => f.moneda === 'ARS')?.s ?? 0, USD: filas.find((f) => f.moneda === 'USD')?.s ?? 0 };
}

/**
 * Pagos que se repiten una vez por año (detectados con la misma lógica que los recurrentes) y que todavía
 * no tienen una meta anual: se proponen para ir juntando la plata de a poco.
 */
export function gastosAnualesDetectados(db: BaseDatos, hoy: FechaISO): { clave: string; nombre: string; importe: number; moneda: Moneda; proximaFecha: FechaISO; cuenta: string }[] {
  const conMeta = new Set(db.todas<{ nombre: string }>("SELECT nombre FROM metas WHERE tipo = 'anual' AND archivada = 0").map((m) => claveComercio(m.nombre)));
  return detectarRecurrentes(db, hoy)
    .filter((s) => s.frecuencia === 'anual' && s.proximaFecha && !conMeta.has(s.clave))
    .map((s) => ({ clave: s.clave, nombre: s.nombre, importe: s.importe, moneda: s.moneda, proximaFecha: s.proximaFecha!, cuenta: s.cuenta }));
}
