const pesos = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', minimumFractionDigits: 0, maximumFractionDigits: 0 });

// Dólares con centavos y prefijo "US$" para no confundirlos con pesos.
const dolares = new Intl.NumberFormat('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * Espacio que no se corta (U+00A0): un importe nunca queda partido en dos renglones
 * ("$" arriba y "12.500" abajo, o el "−" solo al final de una línea).
 */
export const ESPACIO_FIJO = ' ';
const S = ESPACIO_FIJO;
const fijo = (t: string) => t.replace(/\s/g, S);
const conSignoDe = (centavos: number, s: string, conSigno: boolean) =>
  !conSigno ? (centavos < 0 ? `−${S}${s}` : s) : `${centavos < 0 ? '−' : '+'}${S}${s}`;

/** Centavos → "$ 12.500" (o "US$ 12,50" en dólares). Con signo: "− $ 12.500" / "+ $ 12.500". Los espacios no se cortan. */
export function dinero(centavos: number, conSigno = false, moneda: 'ARS' | 'USD' = 'ARS'): string {
  const s = moneda === 'USD' ? `US$${S}${fijo(dolares.format(Math.abs(centavos) / 100))}` : fijo(pesos.format(Math.abs(centavos) / 100));
  return conSignoDe(centavos, s, conSigno);
}

const pesosExactos = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Como `dinero`, pero muestra los centavos de los pesos cuando los hay (para conciliar y repartir al centavo). */
export function dineroExacto(centavos: number, conSigno = false, moneda: 'ARS' | 'USD' = 'ARS'): string {
  if (moneda === 'USD' || centavos % 100 === 0) return dinero(centavos, conSigno, moneda);
  return conSignoDe(centavos, fijo(pesosExactos.format(Math.abs(centavos) / 100)), conSigno);
}

/** "2026-12-09" → "9/12". */
export function diaMes(f: string): string {
  const [, m, d] = f.split('-');
  return `${Number(d)}/${Number(m)}`;
}

export function diasHasta(hoy: string, f: string): number {
  return Math.round((Date.parse(f + 'T00:00:00Z') - Date.parse(hoy + 'T00:00:00Z')) / 86400000);
}

/** Fecha de hoy en Argentina, como AAAA-MM-DD. */
export function hoyAR(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date());
}

/** "18.900" o "18900,50" → centavos. Devuelve null si no es un número válido. */
export function aCentavos(texto: string): number | null {
  const limpio = texto.replace(/\s|\$/g, '').replace(/\./g, '').replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(limpio)) return null;
  return Math.round(Number(limpio) * 100);
}
