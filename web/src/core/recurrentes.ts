import type { BaseDatos } from './db';
import { armar, partes, sumarDias, type FechaISO } from './fechas';
import { auditar, crearCompromiso, ErrorContable, type Moneda } from './libro';
import { claveComercio } from './reglas';

/*
 * Detección de pagos recurrentes a partir de los gastos ya cargados. Todo es local: se agrupan los gastos
 * por comercio (la misma clave que usan las reglas) y cuenta, y se analizan intervalos, día del mes e importes.
 * Nunca crea nada sola: muestra sugerencias y genera un vencimiento solo si la persona lo confirma.
 *
 * - Pagado con cuenta o efectivo → se propone como vencimiento.
 * - Pagado con tarjeta → es una suscripción informativa: NO se crea vencimiento (ya está en el resumen;
 *   crearlo lo contaría dos veces).
 * - Descripción con "cuota 3/12" → se sugiere cargarla como cuotas en curso, no como recurrente.
 */

export type Frecuencia = 'semanal' | 'mensual' | 'anual';
export type TipoSugerencia = 'vencimiento' | 'suscripcion_tarjeta' | 'cuotas';

export interface Sugerencia {
  clave: string;
  tipo: TipoSugerencia;
  nombre: string;
  cuentaId: string;
  cuenta: string;
  categoriaId: string;
  categoria: string;
  moneda: Moneda;
  frecuencia: Frecuencia | null;
  /** Mediana de los importes (centavos, en la moneda de la cuenta). */
  importe: number;
  ultimaFecha: FechaISO;
  /** Próxima fecha estimada (en cuotas: null). */
  proximaFecha: FechaISO | null;
  apariciones: { fecha: FechaISO; importe: number }[];
  /** Solo en cuotas: "cuota 3 de 12". */
  cuota: { numero: number; de: number } | null;
}

const TOLERANCIA: Record<Frecuencia, { centro: number; desvio: number }> = {
  semanal: { centro: 7, desvio: 1 },
  mensual: { centro: 30, desvio: 5 },
  anual: { centro: 365, desvio: 15 },
};
/** Variación máxima de importe para considerarlo el mismo pago (los servicios cambian un poco). */
export const VARIACION_MAXIMA = 0.15;
export const MINIMO_APARICIONES = 3;
const CUOTA = /cuota\s*(\d+)\s*(?:\/|de)\s*(\d+)/i;

const dias = (a: FechaISO, b: FechaISO) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);
export const mediana = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2); };
const capitalizar = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Próximo vencimiento: mismo día del mes siguiente (mensual), +1 año (anual) o +7 días (semanal). */
function proxima(ultima: FechaISO, f: Frecuencia, hoy: FechaISO): FechaISO {
  let d = ultima;
  const { dia } = partes(ultima);
  do {
    const p = partes(d);
    d = f === 'semanal' ? sumarDias(d, 7) : f === 'anual' ? armar(p.anio + 1, p.mes, dia) : armar(p.anio, p.mes + 1, dia);
  } while (d < hoy);
  return d;
}

export function frecuenciaDe(intervalos: number[]): Frecuencia | null {
  const m = mediana(intervalos);
  for (const f of ['semanal', 'mensual', 'anual'] as Frecuencia[]) {
    const t = TOLERANCIA[f];
    if (Math.abs(m - t.centro) <= t.desvio && intervalos.every((i) => Math.abs(i - t.centro) <= t.desvio * 1.5)) return f;
  }
  return null;
}

interface Gasto { id: string; fecha: string; descripcion: string; importe: number; moneda: Moneda; categoriaId: string; categoria: string; cuentaId: string; cuenta: string; subtipo: string | null; origen: string; tipo: string }

export function detectarRecurrentes(db: BaseDatos, hoy: FechaISO): Sugerencia[] {
  // Dos años: alcanza para ver pagos anuales.
  const desde = sumarDias(hoy, -760);
  const gastos = db.todas<Gasto>(
    `SELECT o.id, o.fecha, o.descripcion, o.origen, o.tipo, a.importe, a.moneda, c.id AS categoriaId, c.nombre AS categoria,
            x.id AS cuentaId, x.nombre AS cuenta, x.subtipo
       FROM operaciones o
       JOIN asientos a ON a.operacion_id = o.id JOIN cuentas c ON c.id = a.cuenta_id AND c.tipo = 'gasto'
       JOIN asientos b ON b.operacion_id = o.id JOIN cuentas x ON x.id = b.cuenta_id AND x.tipo IN ('activo','pasivo')
      WHERE o.tipo IN ('gasto','compra_cuotas') AND o.fecha BETWEEN ? AND ?
      ORDER BY o.fecha`, [desde, hoy]);
  const descartados = new Set(db.todas<{ clave: string; cuenta_id: string }>('SELECT clave, cuenta_id FROM recurrentes_descartados').map((d) => `${d.clave}|${d.cuenta_id}`));
  // Lo que ya es un vencimiento (pendiente o pagado) no se vuelve a sugerir.
  const yaVencimientos = new Set(db.todas<{ nombre: string }>('SELECT nombre FROM compromisos').map((c) => claveComercio(c.nombre)).filter(Boolean));

  const grupos = new Map<string, Gasto[]>();
  for (const g of gastos) {
    if (g.tipo === 'compra_cuotas') continue; // las compras en cuotas ya registradas tienen su plan
    const clave = claveComercio(g.descripcion);
    if (!clave) continue;
    const k = `${clave}|${g.cuentaId}`;
    grupos.set(k, [...(grupos.get(k) ?? []), g]);
  }

  const out: Sugerencia[] = [];
  for (const [k, lista] of grupos) {
    const [clave, cuentaId] = k.split('|');
    if (descartados.has(k) || yaVencimientos.has(clave) || lista.some((g) => g.origen === 'compromiso')) continue;
    const ultimo = lista[lista.length - 1];
    const base = {
      clave, cuentaId, cuenta: ultimo.cuenta, categoriaId: ultimo.categoriaId, categoria: ultimo.categoria, moneda: ultimo.moneda,
      nombre: capitalizar(clave), ultimaFecha: ultimo.fecha, apariciones: lista.map((g) => ({ fecha: g.fecha, importe: g.importe })),
    };

    // Cuotas: con una sola aparición alcanza, si quedan cuotas por venir y es reciente.
    const mc = ultimo.descripcion.match(CUOTA);
    if (mc) {
      const numero = Number(mc[1]), de = Number(mc[2]);
      if (numero < de && dias(ultimo.fecha, hoy) <= 45) {
        out.push({ ...base, tipo: 'cuotas', frecuencia: 'mensual', importe: ultimo.importe, proximaFecha: null, cuota: { numero, de } });
      }
      continue;
    }

    if (lista.length < 2) continue;
    const intervalos = lista.slice(1).map((g, i) => dias(lista[i].fecha, g.fecha));
    const frecuencia = frecuenciaDe(intervalos);
    // Mensual y semanal: al menos 3 veces. Anual: con 2 alcanza (si no, harían falta 3 años de datos).
    if (!frecuencia || lista.length < (frecuencia === 'anual' ? 2 : MINIMO_APARICIONES)) continue;
    const importes = lista.map((g) => g.importe);
    const med = mediana(importes);
    if ((Math.max(...importes) - Math.min(...importes)) / med > VARIACION_MAXIMA) continue;
    // Sigue vigente: el último pago no es demasiado viejo para su frecuencia.
    if (dias(ultimo.fecha, hoy) > TOLERANCIA[frecuencia].centro * 1.6) continue;
    out.push({
      ...base,
      tipo: ultimo.subtipo === 'tarjeta' ? 'suscripcion_tarjeta' : 'vencimiento',
      frecuencia, importe: med, proximaFecha: proxima(ultimo.fecha, frecuencia, hoy), cuota: null,
    });
  }
  return out.sort((a, b) => (a.proximaFecha ?? '9').localeCompare(b.proximaFecha ?? '9'));
}

/** La persona confirma: se crea un vencimiento común (mensual si corresponde). Solo para pagos con cuenta o efectivo. */
export function confirmarRecurrente(db: BaseDatos, hoy: FechaISO, clave: string, cuentaId: string, ajustes?: { nombre?: string; importe?: number; vence?: FechaISO }): string {
  const s = detectarRecurrentes(db, hoy).find((x) => x.clave === clave && x.cuentaId === cuentaId);
  if (!s) throw new ErrorContable('Esa sugerencia ya no está disponible');
  if (s.tipo !== 'vencimiento') throw new ErrorContable('Los cargos con tarjeta ya se pagan con el resumen: no se agregan como vencimiento');
  let id = '';
  db.transaccion(() => {
  id = crearCompromiso(db, {
    nombre: ajustes?.nombre?.trim() || s.nombre,
    importe: ajustes?.importe ?? s.importe,
    vence: ajustes?.vence ?? s.proximaFecha!,
    categoriaId: s.categoriaId,
    cuentaPagoId: s.cuentaId,
    recurrencia: s.frecuencia === 'mensual' ? 'mensual' : null,
    moneda: s.moneda,
    icono: db.una<{ icono: string | null }>('SELECT icono FROM cuentas WHERE id = ?', [s.categoriaId])?.icono ?? null,
  });
  // Aunque se le cambie el nombre al vencimiento, ese comercio y cuenta no se vuelven a sugerir.
  descartarRecurrente(db, s.clave, s.cuentaId);
  });
  return id;
}

/** "No es recurrente" (o "entendido" en suscripciones): no se vuelve a sugerir para ese comercio y cuenta. */
export function descartarRecurrente(db: BaseDatos, clave: string, cuentaId: string): void {
  db.ejecutar('INSERT OR REPLACE INTO recurrentes_descartados(clave, cuenta_id, descartado_en) VALUES (?,?,?)', [clave, cuentaId, new Date().toISOString()]);
  auditar(db, 'descartar_recurrente', { clave, cuentaId });
}
