import type { BaseDatos } from './db';
import { armar, partes, sumarDias, type FechaISO } from './fechas';
import { compromisosPendientes, disponibleReal, EN_PESOS, gastosPorCategoria, resumenTarjetas } from './panel';
import { semaforo } from './monotributo';
import { estadoPresupuesto } from './presupuesto';
import { estadoMetas } from './metas';
import { aPesos, cotizacionVigente, NOMBRE_DOLAR, TIPOS_DOLAR, tipoPreferido } from './cotizaciones';
import { aPagarHasta } from './tarjetas';
import { categoriaDeGastoMencionada, normalizar, type ItemCatalogo } from './texto';

/*
 * Asistente de consultas sobre TUS datos. Responde con reglas fijas (sin inteligencia artificial ni internet)
 * y cada respuesta trae las "citas": los movimientos, vencimientos o fuentes de donde sale cada número,
 * para que puedas comprobarla. No da consejos de inversión ni asesoramiento contable.
 */

export interface Cita { texto: string; fecha?: FechaISO; importe?: number; enlace?: string }
export interface Respuesta { respuesta: string; citas: Cita[]; entendida: boolean }

export const PREGUNTAS_SUGERIDAS = [
  '¿Cuánto puedo gastar?',
  '¿Cuánto gasté este mes?',
  '¿En qué gasto más?',
  '¿Cómo voy con el presupuesto?',
  '¿Cuánto me falta para mis metas?',
  '¿Cuánto tengo en dólares?',
  '¿Qué vence esta semana?',
  '¿Cuánto debo de tarjeta?',
  '¿Cómo voy con el monotributo?',
];

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const pesos = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 });
const $ = (centavos: number) => pesos.format(centavos / 100).replace(/\s/g, ' ');
const dm = (f: string) => { const [, m, d] = f.split('-'); return `${Number(d)}/${Number(m)}`; };

interface Periodo { desde: FechaISO; hasta: FechaISO; nombre: string }

export function leerPeriodo(t: string, hoy: FechaISO): Periodo {
  const { anio, mes } = partes(hoy);
  if (/\bhoy\b/.test(t)) return { desde: hoy, hasta: hoy, nombre: 'hoy' };
  if (/\bayer\b/.test(t)) { const a = sumarDias(hoy, -1); return { desde: a, hasta: a, nombre: 'ayer' }; }
  if (/\b(esta semana|ultima semana|7 dias)\b/.test(t)) return { desde: sumarDias(hoy, -6), hasta: hoy, nombre: 'en los últimos 7 días' };
  if (/\b(mes pasado|mes anterior)\b/.test(t)) {
    const desde = armar(anio, mes - 1, 1);
    return { desde, hasta: sumarDias(armar(anio, mes, 1), -1), nombre: `en ${MESES[partes(desde).mes - 1]}` };
  }
  if (/\b(este ano|en el ano|anual)\b/.test(t)) return { desde: `${anio}-01-01`, hasta: hoy, nombre: `en ${anio}` };
  const m = MESES.findIndex((n) => new RegExp(`\\b${n}\\b`).test(t));
  if (m >= 0) {
    const a = m + 1 > mes ? anio - 1 : anio;
    const desde = armar(a, m + 1, 1);
    const fin = sumarDias(armar(a, m + 2, 1), -1);
    return { desde, hasta: fin < hoy ? fin : hoy, nombre: `en ${MESES[m]}${a !== anio ? ` de ${a}` : ''}` };
  }
  return { desde: armar(anio, mes, 1), hasta: hoy, nombre: 'este mes' };
}

type Mov = { id: string; fecha: string; descripcion: string; importe: number; categoria: string };

function gastos(db: BaseDatos, p: Periodo, categoriaId?: string | null): Mov[] {
  return db.todas<Mov>(
    `SELECT o.id, o.fecha, o.descripcion, ${EN_PESOS} AS importe, c.nombre AS categoria
       FROM asientos a JOIN operaciones o ON o.id = a.operacion_id JOIN cuentas c ON c.id = a.cuenta_id
      WHERE c.tipo = 'gasto' AND o.fecha BETWEEN ? AND ? ${categoriaId ? 'AND c.id = ?' : ''}
      ORDER BY importe DESC`, categoriaId ? [p.desde, p.hasta, categoriaId] : [p.desde, p.hasta]);
}

function citasDe(movs: Mov[], max = 8): Cita[] {
  const citas: Cita[] = movs.slice(0, max).map((m) => ({ texto: `${m.descripcion || m.categoria} · ${m.categoria}`, fecha: m.fecha, importe: m.importe }));
  if (movs.length > max) citas.push({ texto: `y ${movs.length - max} movimientos más (los ves en Movimientos)` });
  return citas;
}

export function responder(db: BaseDatos, pregunta: string, hoy: FechaISO): Respuesta {
  const t = normalizar(pregunta).replace(/[¿?¡!.,]/g, ' ').replace(/\s+/g, ' ');
  const categorias = db.todas<ItemCatalogo>("SELECT id, nombre FROM cuentas WHERE tipo = 'gasto'");

  // Pedidos de consejo o inversión: se filtran ANTES que cualquier otra respuesta.
  if (/(invert|plazo fijo|acciones|cripto|bitcoin|que hago con|conviene (comprar|vender|invertir|pasar)|compro dolar|vendo dolar)/.test(t)) {
    return { entendida: true, citas: [], respuesta: 'No doy recomendaciones de inversión ni asesoramiento financiero o contable. Puedo contarte qué pasó con tu plata según lo que cargaste.' };
  }

  // Monotributo
  if (/monotributo|categoria|recategoriz|me paso del tope|tope/.test(t)) {
    const s = semaforo(db, hoy);
    const citas: Cita[] = s.operaciones.slice(0, 8).map((o) => ({ texto: o.descripcion || 'Cobro', fecha: o.fecha, importe: o.importe }));
    if (s.tabla) citas.push({ texto: `Tabla de ARCA vigente desde el ${dm(s.tabla.vigenteDesde)}/${s.tabla.vigenteDesde.slice(0, 4)}`, enlace: s.tabla.fuente });
    const base = `Entre el ${dm(s.desde)} y hoy cobraste ${$(s.ingresos)} en "Ventas y cobros".`;
    if (!s.categoria || s.tope === null) {
      return { entendida: true, citas, respuesta: `${base} Todavía no elegiste tu categoría: hacelo en la sección Monotributo para ver cuánto margen te queda.${s.categoriaSegunIngresos ? ` Con esos ingresos, la tabla vigente ubica el tope en la categoría ${s.categoriaSegunIngresos}.` : ''}` };
    }
    const estado = s.color === 'rojo' ? `Superaste el tope de la categoría ${s.categoria} (${$(s.tope)}).`
      : `Usaste el ${s.porcentaje!.toLocaleString('es-AR')} % del tope de la categoría ${s.categoria} (${$(s.tope)}); te quedan ${$(s.margen!)}.`;
    return { entendida: true, citas, respuesta: `${base} ${estado} Es una referencia: confirmalo con tu contador antes de recategorizarte.` };
  }

  // Metas de ahorro
  if (/\bmetas?\b|ahorr|juntar|objetivo/.test(t)) {
    const metas = estadoMetas(db, hoy);
    if (!metas.length) return { entendida: true, citas: [], respuesta: 'Todavía no tenés metas de ahorro. Creá una desde Inicio → Metas.' };
    const fmt = (c: number, m: string) => (m === 'USD' ? `US$ ${(c / 100).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : $(c));
    const citas: Cita[] = metas.map((m) => ({ texto: `${m.icono ?? '🎯'} ${m.nombre}: ${m.porcentaje} % · juntaste ${fmt(m.acumulado, m.moneda)} de ${fmt(m.objetivo, m.moneda)}`, fecha: m.fechaObjetivo ?? undefined }));
    const partes = metas.filter((m) => !m.completada).map((m) => `${m.nombre}: te faltan ${fmt(m.falta, m.moneda)}` + (m.aporteMensualNecesario ? ` (unos ${fmt(m.aporteMensualNecesario, m.moneda)} por mes para llegar a tiempo)` : ''));
    return { entendida: true, citas, respuesta: partes.length ? partes.join('. ') + '.' : '¡Completaste todas tus metas!' };
  }

  // Dólares y cotizaciones
  if (/\b(dolar|dolares|usd|u\$s|us\$|cotizacion|cotizaciones|mep|blue)\b/.test(t)) {
    const d = disponibleReal(db, hoy, sumarDias(hoy, 14));
    const usd = (c: number) => `US$ ${(c / 100).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    const tipo = tipoPreferido(db);
    const vigente = cotizacionVigente(db, tipo, hoy);
    const citas: Cita[] = [
      ...d.dolares.saldos.map((s) => ({ texto: `Saldo de ${s.nombre} (${usd(s.saldo)})` })),
      ...TIPOS_DOLAR.map((t2) => cotizacionVigente(db, t2, hoy)).filter((c) => c !== null)
        .map((c) => ({ texto: `Dólar ${NOMBRE_DOLAR[c!.tipo]} cargado`, fecha: c!.fecha, importe: c!.valor })),
    ];
    if (!d.dolares.saldos.length) {
      return { entendida: true, citas, respuesta: 'No tenés cuentas en dólares. Podés agregar una desde Cuentas → Agregar, eligiendo "US$ Dólares".' };
    }
    const equivalente = vigente ? ` Con el dólar ${NOMBRE_DOLAR[tipo]} del ${dm(vigente.fecha)} (${$(vigente.valor)}) equivalen a unos ${$(aPesos(d.dolares.totalSaldos, vigente.valor))}, como referencia: no se suman a tu disponible en pesos.` : ' Para ver el equivalente en pesos, cargá una cotización en Cuentas → Dólar y cotizaciones.';
    const apartado = d.dolares.apartadoMetas ? ` Tenés ${usd(d.dolares.apartadoMetas)} apartados para metas.` : '';
    return { entendida: true, citas, respuesta: `Tenés ${usd(d.dolares.totalSaldos)} en tus cuentas en dólares.${apartado}${equivalente}` };
  }

  // Disponible real
  if (/(puedo gastar|disponible|me queda|cuanto tengo|alcanza|plata libre)/.test(t)) {
    const horizonte = sumarDias(hoy, 14);
    const d = disponibleReal(db, hoy, horizonte);
    const citas: Cita[] = [
      ...d.saldos.map((s) => ({ texto: `Saldo de ${s.nombre}`, importe: s.saldo })),
      ...d.compromisos.map((c) => ({ texto: `Vence ${c.nombre}`, fecha: c.vence, importe: -c.importe })),
      ...d.tarjetas.map((r) => ({ texto: `Resumen ${r.nombre} (cerró el ${dm(r.cierre)})`, fecha: r.vence, importe: -r.importe })),
      ...(d.apartadoMetas ? [{ texto: 'Apartado para metas de ahorro', importe: -d.apartadoMetas }] : []),
    ];
    return { entendida: true, citas, respuesta: `Tenés ${$(d.disponible)} disponibles de verdad: ${$(d.totalSaldos)} en tus cuentas menos ${$(d.totalAPagar)} que vence hasta el ${dm(horizonte)}.` };
  }

  // Vencimientos
  if (/(vence|vencimiento|tengo que pagar|que pago|proximos pagos)/.test(t)) {
    const dias = /semana/.test(t) ? 7 : /mes/.test(t) ? 31 : 14;
    const hasta = sumarDias(hoy, dias);
    const comp = compromisosPendientes(db, hasta);
    const tarjetas = db.todas<{ id: string }>("SELECT id FROM cuentas WHERE subtipo = 'tarjeta' AND archivada = 0")
      .map((x) => aPagarHasta(db, x.id, hoy, hasta)).filter((r) => r !== null);
    const citas: Cita[] = [
      ...comp.map((c) => ({ texto: c.nombre, fecha: c.vence, importe: c.importe })),
      ...tarjetas.map((r) => ({ texto: `Resumen ${r!.nombre}`, fecha: r!.vence, importe: r!.importe })),
    ].sort((a, b) => a.fecha!.localeCompare(b.fecha!));
    const total = citas.reduce((s, c) => s + (c.importe ?? 0), 0);
    return {
      entendida: true, citas,
      respuesta: citas.length === 0 ? `No tenés nada cargado que venza hasta el ${dm(hasta)}.` : `Hasta el ${dm(hasta)} vencen ${citas.length} ${citas.length === 1 ? 'pago' : 'pagos'} por ${$(total)} en total.`,
    };
  }

  // Deuda de tarjeta
  if (/(debo|deuda|cuotas)/.test(t) || (/tarjeta/.test(t) && !/(gaste|gasto|compre|pague)/.test(t))) {
    const r = resumenTarjetas(db, hoy);
    const citas: Cita[] = r.cuotasFuturas.slice(0, 8).map((c) => ({ texto: `${c.descripcion} · cuota ${c.numero} de ${c.de}`, fecha: c.vence, importe: c.importe }));
    if (r.cuotasFuturas.length > 8) citas.push({ texto: `y ${r.cuotasFuturas.length - 8} cuotas más` });
    const futuras = r.cuotasFuturas.reduce((s, c) => s + c.importe, 0);
    return { entendida: true, citas, respuesta: `Debés ${$(r.deuda)} en tarjetas. De eso, ${$(futuras)} son ${r.cuotasFuturas.length} cuotas que todavía no entraron en ningún resumen.` };
  }

  // Presupuesto
  if (/presupuest/.test(t)) {
    const mes = hoy.slice(0, 7);
    const e = estadoPresupuesto(db, mes);
    if (!e.lineas.length) return { entendida: true, citas: [], respuesta: 'Todavía no armaste un presupuesto. Lo podés crear desde Inicio → Presupuesto del mes.' };
    const pasadas = e.lineas.filter((l) => l.disponible < 0);
    const citas: Cita[] = e.lineas.map((l) => ({ texto: `${l.icono ?? ''} ${l.nombre}: gastado ${$(l.gastado)} de ${$(l.asignado + Math.max(0, l.arrastre))}`.trim(), importe: l.disponible }));
    return {
      entendida: true, citas,
      respuesta: `Este mes presupuestaste ${$(e.totales.asignado + e.totales.arrastre)} y gastaste ${$(e.totales.gastado)}: te quedan ${$(e.totales.disponible)}.` +
        (pasadas.length ? ` Te pasaste en ${pasadas.map((l) => l.nombre).join(', ')}.` : ' No te pasaste en ninguna categoría.'),
    };
  }

  // En qué gasto más
  if (/(en que gasto|gasto mas|mayor gasto|categorias)/.test(t)) {
    const p = leerPeriodo(t, hoy);
    const cats = gastosPorCategoria(db, p.desde, p.hasta);
    if (cats.length === 0) return { entendida: true, citas: [], respuesta: `No registraste gastos ${p.nombre}.` };
    const total = cats.reduce((s, c) => s + c.total, 0);
    const top = cats[0];
    return {
      entendida: true,
      citas: cats.slice(0, 6).map((c) => ({ texto: `${c.icono ?? ''} ${c.nombre} · ${c.movimientos} ${c.movimientos === 1 ? 'movimiento' : 'movimientos'}`.trim(), importe: c.total })),
      respuesta: `${p.nombre.charAt(0).toUpperCase() + p.nombre.slice(1)} gastaste más en ${top.nombre}: ${$(top.total)}, el ${Math.round((top.total / total) * 100)} % de ${$(total)}.`,
    };
  }

  // Cuánto cobré
  if (/(cobre|ingres|gane|facture|vendi)/.test(t)) {
    const p = leerPeriodo(t, hoy);
    const movs = db.todas<Mov>(
      `SELECT o.id, o.fecha, o.descripcion, -${EN_PESOS} AS importe, c.nombre AS categoria
         FROM asientos a JOIN operaciones o ON o.id = a.operacion_id JOIN cuentas c ON c.id = a.cuenta_id
        WHERE c.tipo = 'ingreso' AND o.fecha BETWEEN ? AND ? ORDER BY o.fecha DESC`, [p.desde, p.hasta]);
    const total = movs.reduce((s, m) => s + m.importe, 0);
    return { entendida: true, citas: citasDe(movs), respuesta: movs.length ? `${p.nombre.charAt(0).toUpperCase() + p.nombre.slice(1)} cobraste ${$(total)} en ${movs.length} ${movs.length === 1 ? 'ingreso' : 'ingresos'}.` : `No registraste ingresos ${p.nombre}.` };
  }

  // Cuánto gasté (en algo)
  if (/(gaste|gasto|gastamos|gastos|pague|compre)/.test(t)) {
    const p = leerPeriodo(t, hoy);
    const categoriaId = categoriaDeGastoMencionada(t, categorias);
    const movs = gastos(db, p, categoriaId);
    const total = movs.reduce((s, m) => s + m.importe, 0);
    const nombre = categoriaId ? ` en ${categorias.find((c) => c.id === categoriaId)?.nombre}` : '';
    return {
      entendida: true, citas: citasDe(movs),
      respuesta: movs.length ? `${p.nombre.charAt(0).toUpperCase() + p.nombre.slice(1)} gastaste ${$(total)}${nombre} (${movs.length} ${movs.length === 1 ? 'movimiento' : 'movimientos'}). Las compras en cuotas cuentan una sola vez, por el total.` : `No registraste gastos${nombre} ${p.nombre}.`,
    };
  }


  return { entendida: false, citas: [], respuesta: 'Todavía no sé responder eso. Probá con alguna de estas preguntas:' };
}
