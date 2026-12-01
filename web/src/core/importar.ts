import type { BaseDatos } from './db';
import { armar, esFechaISO, sumarDias, type FechaISO } from './fechas';
import { obtenerCuenta, registrarOperacion, ErrorContable, type TipoCotizacion } from './libro';
import { normalizar, type ItemCatalogo } from './texto';
import { categorizar } from './reglas';

/*
 * Importación de movimientos desde un CSV (resumen del banco, de Mercado Pago, etc.).
 * No se asume el formato de ningún banco: se detectan las columnas por su encabezado y la persona
 * puede corregir cuál es cuál. Antes de grabar, cada fila se concilia contra lo ya cargado para no duplicar.
 */

/* ---------- Lectura del CSV ---------- */

export function detectarSeparador(texto: string): string {
  const primera = texto.split(/\r?\n/).find((l) => l.trim()) ?? '';
  const candidatos = [';', ',', '\t', '|'];
  return candidatos.map((s) => ({ s, n: primera.split(s).length })).sort((a, b) => b.n - a.n)[0].s;
}

/** CSV con comillas, comillas dobles escapadas y saltos de línea dentro de campos. */
export function leerCSV(texto: string, separador = detectarSeparador(texto)): string[][] {
  const t = texto.replace(/^﻿/, '');
  const filas: string[][] = [];
  let fila: string[] = [];
  let campo = '';
  let comillas = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (comillas) {
      if (c === '"' && t[i + 1] === '"') { campo += '"'; i++; }
      else if (c === '"') comillas = false;
      else campo += c;
    } else if (c === '"') comillas = true;
    else if (c === separador) { fila.push(campo); campo = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && t[i + 1] === '\n') i++;
      fila.push(campo); campo = '';
      if (fila.some((v) => v.trim() !== '')) filas.push(fila.map((v) => v.trim()));
      fila = [];
    } else campo += c;
  }
  fila.push(campo);
  if (fila.some((v) => v.trim() !== '')) filas.push(fila.map((v) => v.trim()));
  return filas;
}

/* ---------- Interpretación de valores ---------- */

/** "31/10/2026", "31-10-26", "2026-10-31", "31/10/2026 14:05" → "2026-10-31". */
export function leerFecha(v: string): FechaISO | null {
  const s = v.trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) { const f = armar(+m[1], +m[2], +m[3]); return esFechaISO(f) && +m[3] <= 31 ? f : null; }
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/);
  if (m) {
    const anio = m[3].length === 2 ? 2000 + +m[3] : +m[3];
    const d = +m[1], mes = +m[2];
    if (mes < 1 || mes > 12 || d < 1 || d > 31) return null;
    const f = armar(anio, mes, d);
    return f.endsWith(String(d).padStart(2, '0')) ? f : null;
  }
  return null;
}

/**
 * Importe a centavos con signo. Acepta "1.234,56", "-1.234,56", "1,234.56", "$ -1234", "(1.234,56)" (negativo).
 * Si hay coma y punto, el último de los dos es el decimal.
 */
export function leerImporte(v: string): number | null {
  let s = v.trim().replace(/\s|\$|ARS|AR\$/gi, '');
  if (!s) return null;
  let negativo = false;
  if (/^\(.*\)$/.test(s)) { negativo = true; s = s.slice(1, -1); }
  if (s.startsWith('-')) { negativo = true; s = s.slice(1); }
  if (s.endsWith('-')) { negativo = true; s = s.slice(0, -1); }
  const ultimaComa = s.lastIndexOf(','), ultimoPunto = s.lastIndexOf('.');
  if (ultimaComa > -1 && ultimoPunto > -1) {
    s = ultimaComa > ultimoPunto ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else if (ultimaComa > -1) {
    s = /,\d{1,2}$/.test(s) ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else if (ultimoPunto > -1 && !/\.\d{1,2}$/.test(s)) {
    s = s.replace(/\./g, ''); // "18.900" = miles
  }
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const c = Math.round(Number(s) * 100);
  return negativo ? -c : c;
}

/* ---------- Columnas ---------- */

export interface Columnas {
  fecha: number;
  descripcion: number;
  /** Una sola columna con signo (negativo = salida)… */
  importe: number | null;
  /** …o dos columnas: débito (salida) y crédito (entrada). */
  debito: number | null;
  credito: number | null;
}

const PISTAS = {
  fecha: ['fecha', 'date', 'fecha de operacion', 'fecha operacion', 'fecha de origen', 'fecha valor'],
  descripcion: ['descripcion', 'concepto', 'detalle', 'description', 'movimiento', 'referencia', 'comercio', 'transaccion'],
  importe: ['importe', 'monto', 'amount', 'valor', 'importe neto', 'net amount', 'monto neto'],
  debito: ['debito', 'debitos', 'egreso', 'egresos', 'salida', 'cargo', 'debe'],
  credito: ['credito', 'creditos', 'ingreso', 'ingresos', 'entrada', 'abono', 'haber'],
};

/** Busca la fila de encabezado (en las primeras 10) y adivina qué columna es cada dato. */
export function detectarColumnas(filas: string[][]): { encabezado: number; columnas: Columnas | null } {
  for (let f = 0; f < Math.min(10, filas.length); f++) {
    const h = filas[f].map((x) => normalizar(x));
    const buscar = (pistas: string[]) => {
      const exacta = h.findIndex((x) => pistas.includes(x));
      return exacta >= 0 ? exacta : h.findIndex((x) => pistas.some((p) => x.startsWith(p)));
    };
    const fecha = buscar(PISTAS.fecha);
    const descripcion = buscar(PISTAS.descripcion);
    const importe = buscar(PISTAS.importe);
    const debito = buscar(PISTAS.debito);
    const credito = buscar(PISTAS.credito);
    if (fecha >= 0 && descripcion >= 0 && (importe >= 0 || (debito >= 0 && credito >= 0))) {
      return {
        encabezado: f,
        columnas: { fecha, descripcion, importe: importe >= 0 ? importe : null, debito: importe >= 0 ? null : debito, credito: importe >= 0 ? null : credito },
      };
    }
  }
  return { encabezado: 0, columnas: null };
}

/* ---------- Propuesta de importación con conciliación ---------- */

export type EstadoFila = 'nueva' | 'duplicada' | 'repetida_en_archivo' | 'invalida' | 'pago_tarjeta';

export interface FilaPropuesta {
  indice: number;
  fecha: FechaISO | null;
  descripcion: string;
  /** Centavos con signo: negativo = salida de la cuenta, positivo = entrada. */
  importe: number | null;
  categoriaId: string | null;
  estado: EstadoFila;
  /** Si está duplicada: el movimiento ya cargado con el que coincide. */
  coincideCon: { id: string; fecha: FechaISO; descripcion: string } | null;
}

/** Días de tolerancia: el banco puede registrar un movimiento uno o dos días después que vos. */
export const TOLERANCIA_DIAS = 3;

/**
 * Arma la propuesta: interpreta cada fila y la concilia contra los movimientos ya cargados en esa cuenta
 * (mismo importe y fecha cercana). Cada movimiento existente se usa para una sola coincidencia.
 */
export function proponerImportacion(db: BaseDatos, filas: string[][], encabezado: number, col: Columnas, cuentaId: string, categorias: ItemCatalogo[]): FilaPropuesta[] {
  const cuenta = obtenerCuenta(db, cuentaId);
  if (cuenta.tipo !== 'activo' && cuenta.tipo !== 'pasivo') throw new ErrorContable('Elegí una cuenta, billetera o tarjeta');
  // Movimientos existentes de la cuenta, como los vería un extracto: importe con signo desde la cuenta.
  const existentes = db.todas<{ id: string; fecha: string; descripcion: string; importe: number }>(
    `SELECT o.id, o.fecha, o.descripcion, a.importe FROM asientos a JOIN operaciones o ON o.id = a.operacion_id WHERE a.cuenta_id = ?`, [cuentaId])
; // con el signo del libro: en cuentas, + entra y − sale; en tarjetas, − es consumo y + es pago
  const usados = new Set<string>();
  const vistos = new Map<string, number>();
  const out: FilaPropuesta[] = [];

  for (let i = encabezado + 1; i < filas.length; i++) {
    const r = filas[i];
    const fecha = leerFecha(r[col.fecha] ?? '');
    const descripcion = (r[col.descripcion] ?? '').replace(/\s+/g, ' ').trim();
    let importe: number | null;
    if (col.importe !== null) importe = leerImporte(r[col.importe] ?? '');
    else {
      const d = leerImporte(r[col.debito!] ?? '') ?? 0;
      const c = leerImporte(r[col.credito!] ?? '') ?? 0;
      importe = d || c ? Math.abs(c) - Math.abs(d) : null;
    }
    const base: FilaPropuesta = { indice: i, fecha, descripcion, importe, categoriaId: null, estado: 'nueva', coincideCon: null };
    if (!fecha || !importe) { out.push({ ...base, estado: 'invalida' }); continue; }

    // Signo del libro para esta cuenta: en un activo, salida = negativo (igual que el extracto).
    // En una tarjeta (pasivo) un consumo baja el saldo del libro: también negativo.
    const clave = `${fecha}|${importe}|${normalizar(descripcion)}`;
    if (vistos.has(clave)) { out.push({ ...base, estado: 'repetida_en_archivo' }); continue; }
    vistos.set(clave, i);

    const desde = sumarDias(fecha, -TOLERANCIA_DIAS), hasta = sumarDias(fecha, TOLERANCIA_DIAS);
    const coincide = existentes
      .filter((e) => !usados.has(e.id) && e.importe === importe && e.fecha >= desde && e.fecha <= hasta)
      .sort((a, b) => Math.abs(Date.parse(a.fecha) - Date.parse(fecha)) - Math.abs(Date.parse(b.fecha) - Date.parse(fecha)))[0];
    if (coincide) {
      usados.add(coincide.id);
      out.push({ ...base, estado: 'duplicada', coincideCon: { id: coincide.id, fecha: coincide.fecha, descripcion: coincide.descripcion } });
      continue;
    }
    // En una tarjeta, una entrada es un pago o una devolución: el pago se registra desde la cuenta que paga
    // (Entre cuentas), así que no se importa para no contarlo dos veces.
    if (cuenta.subtipo === 'tarjeta' && importe > 0) { out.push({ ...base, estado: 'pago_tarjeta' }); continue; }
    // Mismo camino que el resto de la app: reglas propias primero, después palabras clave.
    void categorias;
    out.push({ ...base, categoriaId: categorizar(db, { descripcion, tipo: importe < 0 ? 'gasto' : 'ingreso', cuentaId }).categoriaId });
  }
  return out;
}

export interface FilaAImportar { fecha: FechaISO; descripcion: string; importe: number; categoriaId: string | null; /** archivo#fila de origen */ ref?: string }

/**
 * Graba las filas elegidas. Salidas = gastos (categoría sugerida u "Otros gastos"); entradas = ingresos
 * ("Otros ingresos"). Todo queda con origen "importación" y pasa por la bandeja de revisión.
 * Si algo falla, no se graba ninguna fila.
 */
export function importarFilas(db: BaseDatos, cuentaId: string, filas: FilaAImportar[], cotizacion?: { valor: number; tipo: TipoCotizacion }): number {
  const cuenta = obtenerCuenta(db, cuentaId);
  // En una cuenta en dólares, gastos e ingresos guardan la cotización elegida (para verlos en pesos sin recalcular).
  if (cuenta.moneda === 'USD' && !cotizacion) throw new ErrorContable('Es una cuenta en dólares: elegí la cotización para importar');
  const cot = cuenta.moneda === 'USD' ? { cotizacion: cotizacion!.valor, tipoCotizacion: cotizacion!.tipo } : {};
  db.transaccion(() => {
    for (const f of filas) {
      if (!esFechaISO(f.fecha) || !Number.isInteger(f.importe) || f.importe === 0) throw new ErrorContable(`Fila inválida: ${f.descripcion}`);
      const monto = Math.abs(f.importe);
      if (f.importe < 0) {
        const cat = f.categoriaId && obtenerCuenta(db, f.categoriaId).tipo === 'gasto' ? f.categoriaId : 'cat-otros-gastos';
        registrarOperacion(db, { fecha: f.fecha, descripcion: f.descripcion, tipo: 'gasto', origen: 'importacion', ...cot, ref: f.ref ? { tipo: 'csv', valor: f.ref } : null,
          asientos: [{ cuentaId: cat, importe: monto }, { cuentaId: cuenta.id, importe: -monto }] });
      } else {
        if (cuenta.subtipo === 'tarjeta') throw new ErrorContable('Los pagos de tarjeta se cargan desde Registrar → Entre cuentas');
        const cat = f.categoriaId && obtenerCuenta(db, f.categoriaId).tipo === 'ingreso' ? f.categoriaId : 'cat-otros-ingresos';
        registrarOperacion(db, { fecha: f.fecha, descripcion: f.descripcion, tipo: 'ingreso', origen: 'importacion', ...cot, ref: f.ref ? { tipo: 'csv', valor: f.ref } : null,
          asientos: [{ cuentaId: cuenta.id, importe: monto }, { cuentaId: cat, importe: -monto }] });
      }
    }
  });
  return filas.length;
}

/**
 * Movimientos ya cargados que podrían ser el mismo gasto (mismo importe, fecha cercana), en cualquier cuenta.
 * Se usa antes de registrar un comprobante escaneado.
 */
export function posiblesDuplicados(db: BaseDatos, importe: number, fecha: FechaISO): { id: string; fecha: FechaISO; descripcion: string; cuenta: string }[] {
  return db.todas<{ id: string; fecha: string; descripcion: string; cuenta: string }>(
    `SELECT o.id, o.fecha, o.descripcion,
            (SELECT x.nombre FROM asientos b JOIN cuentas x ON x.id = b.cuenta_id WHERE b.operacion_id = o.id AND x.tipo IN ('activo','pasivo') LIMIT 1) AS cuenta
       FROM operaciones o JOIN asientos a ON a.operacion_id = o.id JOIN cuentas c ON c.id = a.cuenta_id
      WHERE c.tipo = 'gasto' AND a.importe = ? AND o.fecha BETWEEN ? AND ?
      ORDER BY o.fecha DESC`, [importe, sumarDias(fecha, -TOLERANCIA_DIAS), sumarDias(fecha, TOLERANCIA_DIAS)]);
}
