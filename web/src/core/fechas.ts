// Fechas como texto ISO "YYYY-MM-DD", calculadas en UTC para que no dependan de la zona horaria.

export type FechaISO = string;

const RE = /^\d{4}-\d{2}-\d{2}$/;

export function esFechaISO(s: string): boolean {
  if (!RE.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const f = new Date(Date.UTC(y, m - 1, d));
  return f.getUTCFullYear() === y && f.getUTCMonth() === m - 1 && f.getUTCDate() === d;
}

export function diasDelMes(anio: number, mes1a12: number): number {
  return new Date(Date.UTC(anio, mes1a12, 0)).getUTCDate();
}

export function armar(anio: number, mes1a12: number, dia: number): FechaISO {
  // Normaliza meses fuera de rango (13 → enero del año siguiente).
  const base = new Date(Date.UTC(anio, mes1a12 - 1, 1));
  const y = base.getUTCFullYear();
  const m = base.getUTCMonth() + 1;
  const d = Math.min(dia, diasDelMes(y, m));
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function partes(f: FechaISO): { anio: number; mes: number; dia: number } {
  const [anio, mes, dia] = f.split('-').map(Number);
  return { anio, mes, dia };
}

export function sumarDias(f: FechaISO, n: number): FechaISO {
  const { anio, mes, dia } = partes(f);
  return new Date(Date.UTC(anio, mes - 1, dia + n)).toISOString().slice(0, 10);
}

export function sumarMeses(anio: number, mes: number, n: number): { anio: number; mes: number } {
  const base = new Date(Date.UTC(anio, mes - 1 + n, 1));
  return { anio: base.getUTCFullYear(), mes: base.getUTCMonth() + 1 };
}

export function finDeMes(f: FechaISO): FechaISO {
  const { anio, mes } = partes(f);
  return armar(anio, mes, 31);
}
