import { esFechaISO, type FechaISO } from './fechas';

/*
 * QR de comprobantes electrónicos de ARCA (ex AFIP). El QR es un enlace del tipo
 *   https://www.afip.gob.ar/fe/qr/?p=<JSON en base64>
 * con fecha, CUIT del emisor, punto de venta, tipo y número de comprobante, importe y moneda.
 * Se lee en el dispositivo: no se consulta a ARCA ni a ningún servidor.
 */

export interface ComprobanteQR {
  fecha: FechaISO;
  cuit: string;
  puntoVenta: number;
  tipo: number;
  tipoNombre: string;
  numero: number;
  /** Centavos, en la moneda del comprobante. */
  importe: number;
  moneda: string;
  /** Cotización informada (1 para pesos). */
  cotizacion: number;
  codigoAutorizacion: string;
}

// Códigos de tipo de comprobante más comunes (tabla de comprobantes de ARCA).
const TIPOS: Record<number, string> = {
  1: 'Factura A', 2: 'Nota de débito A', 3: 'Nota de crédito A',
  6: 'Factura B', 7: 'Nota de débito B', 8: 'Nota de crédito B',
  11: 'Factura C', 12: 'Nota de débito C', 13: 'Nota de crédito C',
  51: 'Factura M', 52: 'Nota de débito M', 53: 'Nota de crédito M',
  19: 'Factura E', 20: 'Nota de débito E', 21: 'Nota de crédito E',
};

export const esNotaDeCredito = (tipo: number) => [3, 8, 13, 53, 21].includes(tipo);

function base64(texto: string): string {
  const limpio = decodeURIComponent(texto).replace(/-/g, '+').replace(/_/g, '/').replace(/\s/g, '');
  const relleno = limpio + '='.repeat((4 - (limpio.length % 4)) % 4);
  const binario = atob(relleno);
  return new TextDecoder().decode(Uint8Array.from(binario, (c) => c.charCodeAt(0)));
}

export const formatearCuit = (c: string) => (c.length === 11 ? `${c.slice(0, 2)}-${c.slice(2, 10)}-${c.slice(10)}` : c);

/** Interpreta el contenido del QR. Devuelve null si no es un QR de comprobante de ARCA. */
export function leerQRArca(contenido: string): ComprobanteQR | null {
  let url: URL;
  try { url = new URL(contenido.trim()); } catch { return null; }
  if (!/(^|\.)(afip|arca)\.gob\.ar$/.test(url.hostname) || !url.pathname.includes('/fe/qr')) return null;
  const p = url.searchParams.get('p') ?? new URLSearchParams(url.search.replace(/^\?/, '').replace(/\+/g, '%2B')).get('p');
  if (!p) return null;
  let d: Record<string, unknown>;
  try { d = JSON.parse(base64(p)); } catch { return null; }
  const fecha = String(d.fecha ?? '');
  const importe = Number(d.importe);
  const tipo = Number(d.tipoCmp);
  if (!esFechaISO(fecha) || !Number.isFinite(importe) || importe <= 0 || !Number.isInteger(tipo)) return null;
  return {
    fecha,
    cuit: String(d.cuit ?? ''),
    puntoVenta: Number(d.ptoVta ?? 0),
    tipo,
    tipoNombre: TIPOS[tipo] ?? `Comprobante tipo ${tipo}`,
    numero: Number(d.nroCmp ?? 0),
    importe: Math.round(importe * 100),
    moneda: String(d.moneda ?? 'PES'),
    cotizacion: Number(d.ctz ?? 1) || 1,
    codigoAutorizacion: String(d.codAut ?? ''),
  };
}

/** Referencia única del comprobante: CUIT-tipo-puntoDeVenta-número. Sirve para detectar si ya se cargó. */
export const referenciaComprobante = (c: ComprobanteQR) => `${c.cuit}-${c.tipo}-${c.puntoVenta}-${c.numero}`;

/** "Factura C 00003-00001234 · CUIT 20-12345678-9" */
export function describirComprobante(c: ComprobanteQR): string {
  return `${c.tipoNombre} ${String(c.puntoVenta).padStart(5, '0')}-${String(c.numero).padStart(8, '0')} · CUIT ${formatearCuit(c.cuit)}`;
}
