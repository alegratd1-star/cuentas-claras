import { partes, sumarDias, armar, type FechaISO } from './fechas';

/*
 * Intérprete de frases cortas en español rioplatense ("gasté 18.900 de nafta con Mercado Pago ayer").
 * Funciona sin internet y sin inteligencia artificial: reglas y palabras clave. Siempre propone,
 * nunca graba: la persona revisa el formulario antes de guardar.
 */

export interface ItemCatalogo { id: string; nombre: string; subtipo?: string | null }
export interface Contexto { categoriasGasto: ItemCatalogo[]; categoriasIngreso: ItemCatalogo[]; cuentas: ItemCatalogo[] }

export interface Interpretacion {
  tipo: 'gasto' | 'ingreso' | 'transferencia' | 'cuotas';
  /** Centavos. En cuotas: el total de la compra. */
  importe: number | null;
  cuotas: number | null;
  categoriaId: string | null;
  cuentaId: string | null;
  destinoId: string | null;
  fecha: FechaISO;
  descripcion: string;
  /** Lo que no se pudo entender, para pedírselo a la persona. */
  faltan: string[];
}

export const normalizar = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();

const PALABRAS_GASTO: [string, string[]][] = [
  ['cat-super', ['super', 'supermercado', 'chino', 'coto', 'carrefour', 'jumbo', 'disco', 'dia', 'almacen', 'verduleria', 'carniceria', 'panaderia', 'comida', 'mercaderia para casa']],
  ['cat-transporte', ['nafta', 'combustible', 'ypf', 'shell', 'axion', 'sube', 'uber', 'cabify', 'didi', 'taxi', 'remis', 'peaje', 'estacionamiento', 'colectivo', 'tren', 'subte', 'service', 'gomeria', 'mecanico']],
  ['cat-servicios', ['luz', 'edenor', 'edesur', 'gas', 'metrogas', 'naturgy', 'agua', 'aysa', 'internet', 'wifi', 'celular', 'telefono', 'personal', 'claro', 'movistar', 'fibertel', 'telecentro', 'netflix', 'spotify', 'disney', 'cable']],
  ['cat-vivienda', ['alquiler', 'expensas', 'hipoteca']],
  ['cat-salud', ['farmacia', 'farmacity', 'medico', 'medica', 'prepaga', 'osde', 'swiss medical', 'galeno', 'dentista', 'odontologo', 'remedios', 'medicamentos', 'analisis', 'psicologo']],
  ['cat-educacion', ['curso', 'colegio', 'escuela', 'jardin', 'facultad', 'universidad', 'libros', 'libreria', 'utiles', 'clases']],
  ['cat-ocio', ['cine', 'teatro', 'restaurante', 'resto', 'bar', 'salida', 'delivery', 'pedidosya', 'pedidos ya', 'rappi', 'birra', 'cerveza', 'helado', 'cafe', 'pizza', 'vacaciones', 'recital']],
  ['cat-hogar', ['ferreteria', 'mueble', 'muebles', 'fravega', 'garbarino', 'musimundo', 'electrodomestico', 'heladera', 'lavarropas', 'ropa', 'zapatillas', 'limpieza', 'bazar']],
  ['cat-impuestos', ['monotributo', 'arca', 'afip', 'abl', 'patente', 'iibb', 'ingresos brutos', 'impuesto', 'impuestos', 'autonomos']],
  ['cat-negocio', ['proveedor', 'proveedores', 'insumos', 'mercaderia', 'stock', 'materia prima', 'hosting', 'dominio', 'publicidad', 'contador', 'comision']],
];
const PALABRAS_INGRESO: [string, string[]][] = [
  ['cat-sueldo', ['sueldo', 'aguinaldo', 'salario', 'haberes']],
  ['cat-ventas', ['venta', 'ventas', 'vendi', 'cliente', 'factura', 'facture', 'honorarios', 'trabajo', 'cobro', 'cobre']],
];
const VERBOS_INGRESO = ['cobre', 'me pagaron', 'me pago', 'me depositaron', 'me transfirieron', 'ingreso', 'ingresaron', 'vendi', 'facture', 'entro', 'entraron', 'gane'];
const VERBOS_TRANSFERENCIA = ['pase', 'transferi', 'movi', 'deposite', 'saque', 'extraje'];

/** Busca una palabra (o frase) completa, sin acentos. */
function tiene(texto: string, palabra: string): boolean {
  return new RegExp(`(^|[^a-z0-9])${palabra.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^a-z0-9])`).test(texto);
}

/** "18.900" "18900,50" "18 mil" "1,5 millones" "15k" → centavos. */
export function leerImportes(t: string): number[] {
  const out: number[] = [];
  const re = /\$?\s?(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d+)?)\s*(mil(?:lones|lon)?|k|palos?|lucas?)?/g;
  for (const m of t.matchAll(re)) {
    let numero = m[1];
    const sufijo = m[2];
    // "18.900" → miles; "1,5" o "1.5" con sufijo → decimal.
    if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(numero)) numero = numero.replace(/\./g, '').replace(',', '.');
    else numero = numero.replace(',', '.');
    let valor = Number(numero);
    if (!Number.isFinite(valor)) continue;
    if (sufijo === 'mil' || sufijo === 'k' || sufijo?.startsWith('luca')) valor *= 1_000;
    else if (sufijo?.startsWith('millon') || sufijo?.startsWith('palo')) valor *= 1_000_000;
    out.push(Math.round(valor * 100));
  }
  return out;
}

function leerFecha(t: string, hoy: FechaISO): FechaISO {
  if (tiene(t, 'anteayer') || tiene(t, 'antes de ayer')) return sumarDias(hoy, -2);
  if (tiene(t, 'ayer')) return sumarDias(hoy, -1);
  const { anio, mes, dia } = partes(hoy);
  const dm = t.match(/(?:^|\s)(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?(?=\s|$)/);
  if (dm) {
    const d = Number(dm[1]); const m = Number(dm[2]);
    let a = dm[3] ? Number(dm[3].length === 2 ? `20${dm[3]}` : dm[3]) : anio;
    if (!dm[3] && (m > mes || (m === mes && d > dia))) a -= 1;
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) return armar(a, m, d);
  }
  const elDia = t.match(/\bel (\d{1,2})\b(?! cuotas)/);
  if (elDia) {
    const d = Number(elDia[1]);
    if (d >= 1 && d <= 31) return d <= dia ? armar(anio, mes, d) : armar(anio, mes - 1, d);
  }
  return hoy;
}

function buscarCategoria(t: string, tabla: [string, string[]][], disponibles: ItemCatalogo[]): { id: string | null; palabra: string | null } {
  for (const [id, palabras] of tabla) {
    if (!disponibles.some((c) => c.id === id)) continue;
    const palabra = palabras.find((p) => tiene(t, p));
    if (palabra) return { id, palabra };
  }
  // También por el nombre de una categoría ("en salud", "de vivienda").
  for (const c of disponibles) {
    const primera = normalizar(c.nombre).split(' ')[0];
    if (primera.length > 3 && tiene(t, primera)) return { id: c.id, palabra: null };
  }
  return { id: null, palabra: null };
}

/** Categoría de gasto mencionada en una frase ("cuánto gasté en nafta" → Transporte). */
export function categoriaDeGastoMencionada(texto: string, categorias: ItemCatalogo[]): string | null {
  return buscarCategoria(normalizar(texto), PALABRAS_GASTO, categorias).id;
}

/** Cuentas mencionadas en el texto, en el orden en que aparecen. */
function buscarCuentas(t: string, cuentas: ItemCatalogo[]): ItemCatalogo[] {
  const halladas: { c: ItemCatalogo; pos: number }[] = [];
  for (const c of cuentas) {
    const nombre = normalizar(c.nombre);
    const alias = [nombre, ...nombre.split(' ').filter((w) => w.length > 3 && !['caja', 'ahorro', 'cuenta', 'banco', 'tarjeta', 'corriente'].includes(w))];
    if (c.subtipo === 'billetera' && nombre.includes('mercado')) alias.push('mp', 'mercadopago');
    if (c.subtipo === 'efectivo') alias.push('efectivo', 'cash', 'en mano', 'billete', 'billetes');
    if (c.subtipo === 'tarjeta') alias.push(...['visa', 'master', 'mastercard', 'amex', 'naranja', 'cabal'].filter((m) => nombre.includes(m)));
    let pos = -1;
    for (const a of alias) {
      const m = new RegExp(`(^|[^a-z0-9])${a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^a-z0-9])`).exec(t);
      if (m && (pos === -1 || m.index < pos)) pos = m.index;
    }
    if (pos >= 0) halladas.push({ c, pos });
  }
  if (halladas.length === 0) {
    // Genéricos: "con tarjeta" / "con débito".
    const tarjetas = cuentas.filter((c) => c.subtipo === 'tarjeta');
    if ((tiene(t, 'tarjeta') || tiene(t, 'credito')) && tarjetas.length === 1) return tarjetas;
    const bancos = cuentas.filter((c) => c.subtipo === 'banco');
    if ((tiene(t, 'debito') || tiene(t, 'transferencia')) && bancos.length === 1) return bancos;
  }
  return halladas.sort((a, b) => a.pos - b.pos).map((h) => h.c);
}

function capitalizar(s: string) { return s.charAt(0).toUpperCase() + s.slice(1); }

export function interpretar(texto: string, ctx: Contexto, hoy: FechaISO): Interpretacion {
  const t = normalizar(texto);
  const faltan: string[] = [];

  // Cuotas: "en 6 cuotas" / "6 cuotas de 15.000" / "12 cuotas sin interes".
  const mc = t.match(/(\d{1,2})\s*cuotas?(?:\s+(?:sin interes\s+)?de\s+\$?\s?([\d.,]+\s*(?:mil|k)?))?/);
  const cuotas = mc ? Number(mc[1]) : null;
  const sinCuotas = mc ? t.replace(mc[0], ' ') : t;
  const importes = leerImportes(sinCuotas.replace(/\b\d{1,2}\/\d{1,2}(\/\d{2,4})?\b/g, ' ').replace(/\bel \d{1,2}\b/g, ' '));
  let importe = importes.length ? Math.max(...importes) : null;
  if (mc?.[2] && cuotas) {
    const cuota = leerImportes(mc[2])[0];
    if (cuota) importe = cuota * cuotas;
  }

  const cuentasMencionadas = buscarCuentas(t, ctx.cuentas);
  const esIngreso = VERBOS_INGRESO.some((v) => tiene(t, v));
  const pagoTarjeta = /\bpag(ue|o|ar)\b.*\b(tarjeta|resumen|visa|master|amex)\b/.test(t) && !cuotas
    && cuentasMencionadas.some((c) => c.subtipo === 'tarjeta') && !buscarCategoria(t, PALABRAS_GASTO, ctx.categoriasGasto).palabra;
  const esTransferencia = pagoTarjeta || (VERBOS_TRANSFERENCIA.some((v) => tiene(t, v)) && cuentasMencionadas.length >= 2);

  const tipo: Interpretacion['tipo'] = cuotas && cuotas >= 2 ? 'cuotas' : esTransferencia ? 'transferencia' : esIngreso ? 'ingreso' : 'gasto';

  let categoriaId: string | null = null;
  let palabra: string | null = null;
  if (tipo === 'ingreso') {
    ({ id: categoriaId, palabra } = buscarCategoria(t, PALABRAS_INGRESO, ctx.categoriasIngreso));
    categoriaId ??= ctx.categoriasIngreso.find((c) => c.id === 'cat-otros-ingresos')?.id ?? null;
  } else if (tipo !== 'transferencia') {
    ({ id: categoriaId, palabra } = buscarCategoria(t, PALABRAS_GASTO, ctx.categoriasGasto));
    if (!categoriaId) faltan.push('categoría');
  }

  let cuentaId: string | null = null;
  let destinoId: string | null = null;
  if (tipo === 'transferencia') {
    const tarjeta = cuentasMencionadas.find((c) => c.subtipo === 'tarjeta');
    if (pagoTarjeta && tarjeta) {
      destinoId = tarjeta.id;
      cuentaId = cuentasMencionadas.find((c) => c.subtipo !== 'tarjeta')?.id ?? null;
    } else {
      cuentaId = cuentasMencionadas[0]?.id ?? null;
      destinoId = cuentasMencionadas[1]?.id ?? null;
    }
    if (!cuentaId) faltan.push('cuenta de origen');
    if (!destinoId) faltan.push('cuenta de destino');
  } else {
    const validas = tipo === 'cuotas' ? cuentasMencionadas.filter((c) => c.subtipo === 'tarjeta')
      : tipo === 'ingreso' ? cuentasMencionadas.filter((c) => c.subtipo !== 'tarjeta') : cuentasMencionadas;
    cuentaId = validas[0]?.id ?? null;
    if (!cuentaId) faltan.push(tipo === 'cuotas' ? 'tarjeta' : tipo === 'ingreso' ? 'a qué cuenta entró' : 'con qué pagaste');
  }
  if (!importe) faltan.push('importe');

  // Detalle: la palabra clave encontrada (ej. "Nafta") o, si no hay, la frase sin números.
  const resto = texto
    .replace(/\$?\s?\d[\d.,]*\s*(mil|millones?|k|lucas?|palos?)?/gi, ' ')
    .replace(/^\s*(gast[eé]|pagu[eé]|compr[eé]|cobr[eé]|me pagaron|vend[ií])(?=\s|$)/i, ' ')
    .replace(/^\s*(en|de|por)\s+(el|la|los|las|un|una)?\s*/i, ' ')
    .replace(/\s+/g, ' ').trim();
  const descripcion = palabra ? capitalizar(palabra) : capitalizar(resto).slice(0, 60);

  return { tipo, importe, cuotas: tipo === 'cuotas' ? cuotas : null, categoriaId, cuentaId, destinoId, fecha: leerFecha(t, hoy), descripcion, faltan };
}
