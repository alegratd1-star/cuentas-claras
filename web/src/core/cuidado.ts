import type { BaseDatos } from './db';
import { sumarDias, type FechaISO } from './fechas';

/*
 * Lanzamiento · etapa 2: cuidar los datos de cada usuario.
 * Todo vive en el teléfono; la copia automática también, así que si se borran los datos del navegador
 * se pierde junto con todo. Lo único que sobrevive es una copia descargada. Por eso, cada tanto,
 * Inicio recuerda descargarla. Solo lee y escribe la tabla meta: no toca movimientos.
 */

/** Sin ninguna copia descargada, se recuerda cuando el primer movimiento cargado tiene esta antigüedad. */
export const DIAS_GRACIA_PRIMERA_COPIA = 7;
/** Con una copia, se recuerda cuando pasaron estos días y se cargó algo después. */
export const DIAS_ENTRE_COPIAS = 30;
/** "Más tarde" lo pospone estos días. */
export const DIAS_POSPONER = 7;

const CLAVE_ULTIMA = 'copia_descargada_el';
const CLAVE_POSPUESTA = 'copia_recordar_desde';

const leer = (db: BaseDatos, clave: string) => db.una<{ valor: string }>('SELECT valor FROM meta WHERE clave = ?', [clave])?.valor ?? null;
const guardar = (db: BaseDatos, clave: string, valor: string) => db.ejecutar('INSERT OR REPLACE INTO meta(clave, valor) VALUES (?, ?)', [clave, valor]);
const dias = (a: FechaISO, b: FechaISO) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

export interface RecordatorioCopia {
  /** Fecha de la última copia descargada, o null si nunca se descargó una. */
  ultima: FechaISO | null;
  /** Movimientos cargados desde la última copia (todos, si nunca hubo una). */
  movimientos: number;
}

/** Se llama después de que la persona descarga la copia: el recordatorio se reinicia. */
export function registrarCopiaDescargada(db: BaseDatos, hoy: FechaISO): void {
  guardar(db, CLAVE_ULTIMA, hoy);
  db.ejecutar('DELETE FROM meta WHERE clave = ?', [CLAVE_POSPUESTA]);
}

export function posponerRecordatorioCopia(db: BaseDatos, hoy: FechaISO): void {
  guardar(db, CLAVE_POSPUESTA, sumarDias(hoy, DIAS_POSPONER));
}

/** ¿Hay que recordar la copia hoy? Devuelve null si no hace falta. */
export function recordatorioCopia(db: BaseDatos, hoy: FechaISO): RecordatorioCopia | null {
  const pospuesta = leer(db, CLAVE_POSPUESTA);
  if (pospuesta && hoy < pospuesta) return null;
  const ultima = leer(db, CLAVE_ULTIMA) as FechaISO | null;
  // Se cuenta por fecha de carga (no por fecha del movimiento): lo que se cargó después de la copia no está en ella.
  const r = db.una<{ n: number; primera: string | null }>(
    'SELECT COUNT(*) AS n, MIN(substr(creada_en, 1, 10)) AS primera FROM operaciones WHERE substr(creada_en, 1, 10) >= ?',
    [ultima ?? '0000-00-00'])!;
  if (r.n === 0 || !r.primera) return null;
  if (ultima === null) return dias(r.primera as FechaISO, hoy) >= DIAS_GRACIA_PRIMERA_COPIA ? { ultima, movimientos: r.n } : null;
  return dias(ultima, hoy) >= DIAS_ENTRE_COPIAS ? { ultima, movimientos: r.n } : null;
}
