const pesos = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', minimumFractionDigits: 0, maximumFractionDigits: 0 });

// Dólares con centavos y prefijo "US$" para no confundirlos con pesos.
const dolares = new Intl.NumberFormat('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Centavos → "$ 12.500" (o "US$ 12,50" en dólares). Con signo: "− $ 12.500" / "+ $ 12.500". */
export function dinero(centavos: number, conSigno = false, moneda: 'ARS' | 'USD' = 'ARS'): string {
  const s = moneda === 'USD'
    ? `US$ ${dolares.format(Math.abs(centavos) / 100)}`
    : pesos.format(Math.abs(centavos) / 100).replace(/ /g, ' ');
  if (!conSigno) return centavos < 0 ? `− ${s}` : s;
  return `${centavos < 0 ? '−' : '+'} ${s}`;
}

const pesosExactos = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Como `dinero`, pero muestra los centavos de los pesos cuando los hay (para conciliar y repartir al centavo). */
export function dineroExacto(centavos: number, conSigno = false, moneda: 'ARS' | 'USD' = 'ARS'): string {
  if (moneda === 'USD' || centavos % 100 === 0) return dinero(centavos, conSigno, moneda);
  const s = pesosExactos.format(Math.abs(centavos) / 100).replace(/ /g, ' ');
  if (!conSigno) return centavos < 0 ? `− ${s}` : s;
  return `${centavos < 0 ? '−' : '+'} ${s}`;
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
