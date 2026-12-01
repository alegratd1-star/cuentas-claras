import { z } from 'zod';
import type { BaseDatos } from './db';
import { esFechaISO, type FechaISO } from './fechas';
import { auditar } from './libro';

/*
 * Cotizaciones del dólar cargadas a mano (oficial, MEP y blue). Sirven para sugerir la cotización
 * al registrar algo en dólares y para mostrar equivalentes. Una cotización nueva NUNCA cambia
 * movimientos ya registrados: cada operación guarda la suya.
 */

export type TipoDolar = 'oficial' | 'mep' | 'blue';
export const TIPOS_DOLAR: TipoDolar[] = ['oficial', 'mep', 'blue'];
export const NOMBRE_DOLAR: Record<TipoDolar, string> = { oficial: 'Oficial', mep: 'MEP', blue: 'Blue' };

export interface Cotizacion { fecha: FechaISO; tipo: TipoDolar; valor: number; nota: string }

const esquema = z.object({
  fecha: z.string().refine(esFechaISO, 'Fecha inválida'),
  tipo: z.enum(['oficial', 'mep', 'blue']),
  /** Centavos de peso por 1 USD. */
  valor: z.number().int('Cotización inválida').positive('La cotización debe ser mayor a 0'),
  nota: z.string().trim().default(''),
});

/** Guarda (o reemplaza) la cotización de un tipo para una fecha. */
export function guardarCotizacion(db: BaseDatos, datos: z.input<typeof esquema>): void {
  const c = esquema.parse(datos);
  db.ejecutar('INSERT OR REPLACE INTO cotizaciones(fecha, tipo, valor, nota, creada_en) VALUES (?,?,?,?,?)',
    [c.fecha, c.tipo, c.valor, c.nota, new Date().toISOString()]);
  auditar(db, 'guardar_cotizacion', c);
}

export function borrarCotizacion(db: BaseDatos, fecha: FechaISO, tipo: TipoDolar): void {
  db.ejecutar('DELETE FROM cotizaciones WHERE fecha = ? AND tipo = ?', [fecha, tipo]);
  auditar(db, 'borrar_cotizacion', { fecha, tipo });
}

export function listarCotizaciones(db: BaseDatos, limite = 60): Cotizacion[] {
  return db.todas<Cotizacion>('SELECT fecha, tipo, valor, nota FROM cotizaciones ORDER BY fecha DESC, tipo LIMIT ?', [limite]);
}

/** La cotización de ese tipo para la fecha, o la última anterior. */
export function cotizacionVigente(db: BaseDatos, tipo: TipoDolar, fecha: FechaISO): Cotizacion | null {
  return db.una<Cotizacion>('SELECT fecha, tipo, valor, nota FROM cotizaciones WHERE tipo = ? AND fecha <= ? ORDER BY fecha DESC LIMIT 1', [tipo, fecha]) ?? null;
}

/** Tipo de dólar que la persona eligió para sugerencias y equivalentes (por defecto, oficial). */
export function tipoPreferido(db: BaseDatos): TipoDolar {
  const v = db.una<{ valor: string }>("SELECT valor FROM meta WHERE clave = 'dolar_preferido'")?.valor;
  return (TIPOS_DOLAR as string[]).includes(v ?? '') ? (v as TipoDolar) : 'oficial';
}

export function guardarTipoPreferido(db: BaseDatos, tipo: TipoDolar): void {
  if (!TIPOS_DOLAR.includes(tipo)) throw new Error('Tipo de dólar inválido');
  db.ejecutar("INSERT OR REPLACE INTO meta(clave, valor) VALUES ('dolar_preferido', ?)", [tipo]);
  auditar(db, 'guardar_dolar_preferido', { tipo });
}

/** Pesos equivalentes (centavos) de un importe en dólares (centavos) a una cotización (centavos por USD). */
export const aPesos = (dolares: number, cotizacion: number) => Math.round((dolares * cotizacion) / 100);
