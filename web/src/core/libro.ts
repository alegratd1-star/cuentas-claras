import { z } from 'zod';
import type { BaseDatos } from './db';
import { armar, esFechaISO, partes, type FechaISO } from './fechas';
import { calendarioTarjeta, desdeParaCambio } from './tarjetas';

export class ErrorContable extends Error {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = 'ErrorContable';
  }
}

export type TipoCuenta = 'activo' | 'pasivo' | 'gasto' | 'ingreso' | 'patrimonio';
export type Subtipo = 'banco' | 'billetera' | 'efectivo' | 'inversion' | 'tarjeta' | 'prestamo' | 'deuda';

export interface Cuenta {
  id: string;
  nombre: string;
  tipo: TipoCuenta;
  subtipo: Subtipo | null;
  moneda: 'ARS' | 'USD';
  cierre_dia: number | null;
  vencimiento_dia: number | null;
  icono: string | null;
  archivada: number;
}

const fecha = z.string().refine(esFechaISO, 'Fecha inválida (usar AAAA-MM-DD)');
const centavos = z.number().int('El importe debe estar en centavos enteros').positive('El importe debe ser mayor a 0');
const id = z.string().min(1);

const nuevoId = () => crypto.randomUUID();
const ahora = () => new Date().toISOString();

/** Registro de auditoría: toda acción que cambia datos deja una fila con fecha, acción y detalle. */
export function auditar(db: BaseDatos, accion: string, detalle: unknown) {
  db.ejecutar('INSERT INTO auditoria(cuando, accion, detalle) VALUES (?,?,?)', [ahora(), accion, JSON.stringify(detalle)]);
}

export function obtenerCuenta(db: BaseDatos, cuentaId: string): Cuenta {
  const c = db.una<Cuenta>('SELECT * FROM cuentas WHERE id = ?', [cuentaId]);
  if (!c) throw new ErrorContable(`La cuenta "${cuentaId}" no existe`);
  return c;
}

/* ---------- Cuentas ---------- */

const esquemaCuenta = z.object({
  id: id.optional(),
  nombre: z.string().trim().min(1, 'Falta el nombre'),
  tipo: z.enum(['activo', 'pasivo', 'gasto', 'ingreso', 'patrimonio']),
  subtipo: z.enum(['banco', 'billetera', 'efectivo', 'inversion', 'tarjeta', 'prestamo', 'deuda']).nullable().default(null),
  moneda: z.enum(['ARS', 'USD']).default('ARS'),
  cierre_dia: z.number().int().min(1).max(31).nullable().default(null),
  vencimiento_dia: z.number().int().min(1).max(31).nullable().default(null),
  icono: z.string().nullable().default(null),
}).refine((c) => c.subtipo !== 'tarjeta' || (c.tipo === 'pasivo' && c.cierre_dia && c.vencimiento_dia), {
  message: 'Una tarjeta es un pasivo y necesita día de cierre y de vencimiento',
});

export function crearCuenta(db: BaseDatos, datos: z.input<typeof esquemaCuenta>): string {
  const c = esquemaCuenta.parse(datos);
  const cuentaId = c.id ?? nuevoId();
  db.transaccion(() => {
    db.ejecutar(
      'INSERT INTO cuentas(id,nombre,tipo,subtipo,moneda,cierre_dia,vencimiento_dia,icono) VALUES (?,?,?,?,?,?,?,?)',
      [cuentaId, c.nombre, c.tipo, c.subtipo, c.moneda, c.cierre_dia, c.vencimiento_dia, c.icono],
    );
    // Una tarjeta arranca con un ciclo "desde siempre"; los cambios posteriores agregan ciclos con vigencia.
    if (c.subtipo === 'tarjeta') {
      db.ejecutar('INSERT INTO tarjeta_ciclos(tarjeta_id, desde, cierre_dia, vencimiento_dia) VALUES (?,?,?,?)',
        [cuentaId, '0000-01-01', c.cierre_dia, c.vencimiento_dia]);
    }
    auditar(db, 'crear_cuenta', { id: cuentaId, ...c });
  });
  return cuentaId;
}

const esquemaEdicion = z.object({
  nombre: z.string().trim().min(1, 'Falta el nombre'),
  cierre_dia: z.number().int().min(1, 'Día de cierre entre 1 y 31').max(31, 'Día de cierre entre 1 y 31').nullable().default(null),
  vencimiento_dia: z.number().int().min(1, 'Día de vencimiento entre 1 y 31').max(31, 'Día de vencimiento entre 1 y 31').nullable().default(null),
});

/**
 * Cambia el nombre de una cuenta propia o, en una tarjeta, sus días de cierre y vencimiento.
 * Los días nuevos rigen desde el primer cierre que todavía no ocurrió: los resúmenes ya cerrados no cambian.
 */
export function editarCuenta(db: BaseDatos, cuentaId: string, datos: z.input<typeof esquemaEdicion>, hoy: FechaISO = hoyISO()): void {
  const c = obtenerCuenta(db, cuentaId);
  if (c.tipo !== 'activo' && c.tipo !== 'pasivo') throw new ErrorContable('Solo se editan cuentas, billeteras o tarjetas');
  const e = esquemaEdicion.parse(datos);
  const esTarjeta = c.subtipo === 'tarjeta';
  if (esTarjeta && (!e.cierre_dia || !e.vencimiento_dia)) throw new ErrorContable('Una tarjeta necesita día de cierre y de vencimiento');
  const cambianDias = esTarjeta && (e.cierre_dia !== c.cierre_dia || e.vencimiento_dia !== c.vencimiento_dia);
  db.transaccion(() => {
    if (cambianDias) {
      const desde = desdeParaCambio(db, cuentaId, hoy);
      db.ejecutar('INSERT OR REPLACE INTO tarjeta_ciclos(tarjeta_id, desde, cierre_dia, vencimiento_dia) VALUES (?,?,?,?)',
        [cuentaId, desde, e.cierre_dia, e.vencimiento_dia]);
    }
    db.ejecutar('UPDATE cuentas SET nombre = ?, cierre_dia = ?, vencimiento_dia = ? WHERE id = ?',
      [e.nombre, esTarjeta ? e.cierre_dia : null, esTarjeta ? e.vencimiento_dia : null, cuentaId]);
    auditar(db, 'editar_cuenta', { id: cuentaId, antes: c, despues: e });
  });
}

/** Fecha de hoy (UTC) cuando la pantalla no la pasa; las pantallas pasan la fecha de Argentina. */
function hoyISO(): FechaISO { return new Date().toISOString().slice(0, 10); }

/** Vencimientos pendientes que se pagan desde esa cuenta. */
export function vencimientosQueUsan(db: BaseDatos, cuentaId: string): { id: string; nombre: string; vence: string }[] {
  return db.todas("SELECT id, nombre, vence FROM compromisos WHERE estado = 'pendiente' AND cuenta_pago_id = ? ORDER BY vence", [cuentaId]);
}

/**
 * Oculta una cuenta que ya no se usa. Solo si quedó en 0: si no, el disponible dejaría de cuadrar.
 * Si hay vencimientos pendientes que se pagan desde ella, hay que indicar otra cuenta de pago (`reasignarA`).
 */
export function archivarCuenta(db: BaseDatos, cuentaId: string, archivar = true, reasignarA?: string): void {
  const c = obtenerCuenta(db, cuentaId);
  const pendientes = archivar ? vencimientosQueUsan(db, cuentaId) : [];
  if (archivar) {
    const saldo = db.una<{ s: number | null }>('SELECT SUM(importe) AS s FROM asientos WHERE cuenta_id = ?', [cuentaId])?.s ?? 0;
    if (saldo !== 0) throw new ErrorContable(`"${c.nombre}" todavía tiene saldo. Pasalo a otra cuenta (o pagá la deuda) antes de archivarla.`);
    if (pendientes.length && !reasignarA) {
      throw new ErrorContable(`"${c.nombre}" es la cuenta de pago de ${pendientes.length} ${pendientes.length === 1 ? 'vencimiento pendiente' : 'vencimientos pendientes'}: elegí otra cuenta para pagarlos.`);
    }
    if (reasignarA) {
      const otra = obtenerCuenta(db, reasignarA);
      if (otra.id === c.id || otra.archivada || (otra.tipo !== 'activo' && otra.tipo !== 'pasivo') || otra.moneda !== c.moneda) {
        throw new ErrorContable('La nueva cuenta de pago tiene que ser otra cuenta activa de la misma moneda');
      }
    }
  }
  db.transaccion(() => {
    if (reasignarA && pendientes.length) {
      db.ejecutar("UPDATE compromisos SET cuenta_pago_id = ? WHERE estado = 'pendiente' AND cuenta_pago_id = ?", [reasignarA, cuentaId]);
    }
    db.ejecutar('UPDATE cuentas SET archivada = ? WHERE id = ?', [archivar ? 1 : 0, cuentaId]);
    auditar(db, archivar ? 'archivar_cuenta' : 'desarchivar_cuenta', { id: cuentaId });
  });
}

/* ---------- Operación genérica (todas las demás pasan por acá) ---------- */

export type Moneda = 'ARS' | 'USD';
export type TipoCotizacion = 'oficial' | 'mep' | 'blue' | 'manual';
/** `moneda` es obligatoria solo en categorías o patrimonio cuando la operación mezcla monedas. */
export interface Asiento { cuentaId: string; importe: number; moneda?: Moneda }
type TipoOperacion = 'gasto' | 'ingreso' | 'transferencia' | 'pago_tarjeta' | 'compra_cuotas' | 'ajuste' | 'cambio';
type Origen = 'manual' | 'texto' | 'voz' | 'importacion' | 'compromiso' | 'qr';

export interface NuevaOperacion {
  fecha: FechaISO;
  descripcion: string;
  tipo: TipoOperacion;
  origen?: Origen;
  asientos: Asiento[];
  /** Centavos de peso por 1 USD. Se guarda tal cual: nunca se recalcula después. */
  cotizacion?: number | null;
  /** Origen de lo importado (archivo#fila) o escaneado (CUIT-tipo-pv-número). */
  ref?: { tipo: 'csv' | 'qr'; valor: string } | null;
  tipoCotizacion?: TipoCotizacion | null;
}

/**
 * Valida la partida doble y graba. Si algo falla, no queda nada grabado.
 * Reglas: cada operación suma 0 **en cada moneda**; las cuentas, billeteras y tarjetas solo reciben
 * asientos de su propia moneda; categorías y patrimonio aceptan cualquiera. Si en la operación hay dólares
 * que tocan una categoría (gasto o ingreso en USD) o hay cambio de moneda, se exige la cotización.
 */
export function registrarOperacion(db: BaseDatos, op: NuevaOperacion, extra?: (operacionId: string) => void): string {
  if (!esFechaISO(op.fecha)) throw new ErrorContable('Fecha inválida');
  if (op.asientos.length < 2) throw new ErrorContable('Una operación necesita al menos dos asientos');
  const cuentas = op.asientos.map((a) => obtenerCuenta(db, a.cuentaId));
  const propias = new Set(cuentas.filter((c) => c.tipo === 'activo' || c.tipo === 'pasivo').map((c) => c.moneda));
  // Moneda de cada asiento: la de la cuenta si es propia; si no, la indicada o la única moneda de las cuentas propias.
  const conMoneda = op.asientos.map((a, i) => {
    const c = cuentas[i];
    if (!Number.isInteger(a.importe) || a.importe === 0) throw new ErrorContable('Cada asiento debe tener un importe entero distinto de 0');
    if (c.tipo === 'activo' || c.tipo === 'pasivo') {
      if (a.moneda && a.moneda !== c.moneda) throw new ErrorContable(`"${c.nombre}" es una cuenta en ${c.moneda}: no puede recibir importes en ${a.moneda}`);
      return { ...a, moneda: c.moneda };
    }
    const moneda = a.moneda ?? (propias.size === 1 ? [...propias][0] : null);
    if (!moneda) throw new ErrorContable('Falta indicar la moneda del asiento de categoría');
    return { ...a, moneda };
  });
  const sumas = new Map<Moneda, number>();
  for (const a of conMoneda) sumas.set(a.moneda, (sumas.get(a.moneda) ?? 0) + a.importe);
  for (const [moneda, s] of sumas) if (s !== 0) throw new ErrorContable(`Asientos desbalanceados en ${moneda}: la suma da ${s}`);

  const tocaCategoriaEnUSD = conMoneda.some((a, i) => a.moneda === 'USD' && (cuentas[i].tipo === 'gasto' || cuentas[i].tipo === 'ingreso'));
  const necesitaCotizacion = tocaCategoriaEnUSD || sumas.size > 1;
  if (op.cotizacion != null && (!Number.isInteger(op.cotizacion) || op.cotizacion <= 0)) throw new ErrorContable('La cotización debe ser mayor a 0');
  if (necesitaCotizacion && !op.cotizacion) throw new ErrorContable('Falta la cotización del dólar para esta operación');
  const cotizacion = op.cotizacion ?? null;
  const tipoCotizacion = cotizacion ? op.tipoCotizacion ?? 'manual' : null;

  const operacionId = nuevoId();
  db.transaccion(() => {
    // Queda para revisar lo que la app interpretó (texto, voz, QR, importación) o lo que cayó en "Otros".
    const revisar = op.origen === 'texto' || op.origen === 'voz' || op.origen === 'importacion' || op.origen === 'qr' || op.asientos.some((a) => CATEGORIAS_OTROS.includes(a.cuentaId));
    db.ejecutar('INSERT INTO operaciones(id,fecha,descripcion,tipo,origen,creada_en,revisada,cotizacion,tipo_cotizacion,ref_tipo,ref_valor) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
      [operacionId, op.fecha, op.descripcion, op.tipo, op.origen ?? 'manual', ahora(), revisar ? 0 : 1, cotizacion, tipoCotizacion, op.ref?.tipo ?? null, op.ref?.valor ?? null]);
    for (const a of conMoneda) {
      db.ejecutar('INSERT INTO asientos(operacion_id,cuenta_id,importe,moneda) VALUES (?,?,?,?)', [operacionId, a.cuentaId, a.importe, a.moneda]);
    }
    const control = db.todas<{ moneda: string; s: number }>('SELECT moneda, SUM(importe) AS s FROM asientos WHERE operacion_id = ? GROUP BY moneda', [operacionId]);
    if (control.some((c) => c.s !== 0)) throw new ErrorContable('Control de partida doble fallido');
    extra?.(operacionId);
    auditar(db, 'registrar_operacion', { id: operacionId, ...op });
  });
  return operacionId;
}

/* ---------- Bandeja de revisión ---------- */

const CATEGORIAS_OTROS = ['cat-otros-gastos', 'cat-otros-ingresos'];

export interface ParaRevisar {
  id: string; fecha: FechaISO; descripcion: string; tipo: string; origen: string;
  importe: number; categoriaId: string; categoria: string; tipoCategoria: 'gasto' | 'ingreso'; cuenta: string | null; moneda: Moneda;
}

/** Movimientos que conviene mirar: cargados por texto/voz o en "Otros". */
export function paraRevisar(db: BaseDatos): ParaRevisar[] {
  return db.todas<ParaRevisar>(
    `SELECT o.id, o.fecha, o.descripcion, o.tipo, o.origen, ABS(a.importe) AS importe, a.moneda AS moneda,
            c.id AS categoriaId, c.nombre AS categoria, c.tipo AS tipoCategoria,
            (SELECT group_concat(x.nombre, ' → ') FROM asientos b JOIN cuentas x ON x.id = b.cuenta_id
              WHERE b.operacion_id = o.id AND x.tipo IN ('activo','pasivo')) AS cuenta
       FROM operaciones o JOIN asientos a ON a.operacion_id = o.id JOIN cuentas c ON c.id = a.cuenta_id
      WHERE o.revisada = 0 AND c.tipo IN ('gasto','ingreso')
      ORDER BY o.fecha DESC, o.creada_en DESC`);
}

export function marcarRevisada(db: BaseDatos, operacionId: string): void {
  db.ejecutar('UPDATE operaciones SET revisada = 1 WHERE id = ?', [operacionId]);
  auditar(db, 'marcar_revisada', { id: operacionId });
}

/**
 * Cambia la categoría de un gasto o ingreso. Solo cambia la cuenta de la categoría en el asiento:
 * importes, fechas y saldos quedan iguales, y la partida doble sigue cuadrando.
 */
export function cambiarCategoria(db: BaseDatos, operacionId: string, categoriaId: string): void {
  const nueva = obtenerCuenta(db, categoriaId);
  db.transaccion(() => {
    const partes = repartoActual(db, operacionId);
    if (partes.length > 1) throw new ErrorContable('Ese movimiento está dividido en varias categorías: editá el reparto');
    const actual = db.una<{ id: number; cuenta_id: string; tipo: string }>(
      `SELECT a.id, a.cuenta_id, c.tipo FROM asientos a JOIN cuentas c ON c.id = a.cuenta_id
        WHERE a.operacion_id = ? AND c.tipo IN ('gasto','ingreso')`, [operacionId]);
    if (!actual) throw new ErrorContable('Ese movimiento no tiene categoría (es un movimiento entre cuentas)');
    if (actual.tipo !== nueva.tipo) throw new ErrorContable(nueva.tipo === 'gasto' ? 'Un ingreso no puede pasar a una categoría de gastos' : 'Un gasto no puede pasar a una categoría de ingresos');
    db.ejecutar('UPDATE asientos SET cuenta_id = ? WHERE id = ?', [categoriaId, actual.id]);
    db.ejecutar('UPDATE operaciones SET revisada = 1 WHERE id = ?', [operacionId]);
    auditar(db, 'cambiar_categoria', { operacion: operacionId, antes: actual.cuenta_id, despues: categoriaId });
  });
}

/* ---------- Dividir un movimiento en varias categorías ---------- */

export interface ParteReparto { categoriaId: string; categoria: string; icono: string | null; importe: number }

/** Cómo está repartido hoy un gasto o ingreso entre categorías (importes positivos, el mayor primero). */
export function repartoActual(db: BaseDatos, operacionId: string): ParteReparto[] {
  return db.todas<ParteReparto>(
    `SELECT c.id AS categoriaId, c.nombre AS categoria, c.icono, ABS(a.importe) AS importe
       FROM asientos a JOIN cuentas c ON c.id = a.cuenta_id
      WHERE a.operacion_id = ? AND c.tipo IN ('gasto','ingreso') ORDER BY ABS(a.importe) DESC, c.nombre`, [operacionId]);
}

/**
 * Reparte un gasto o ingreso entre varias categorías (por ejemplo, una compra del súper con farmacia).
 * Es UNA sola operación: cambian solo los asientos de categoría, que tienen que sumar exactamente el total.
 * La cuenta de pago, la fecha, la cotización y las cuotas quedan iguales. Con una sola parte, vuelve a una categoría.
 */
export function dividirMovimiento(db: BaseDatos, operacionId: string, partes: { categoriaId: string; importe: number }[]): void {
  if (!partes.length) throw new ErrorContable('Indicá al menos una categoría');
  db.transaccion(() => {
    const actuales = db.todas<{ id: number; cuenta_id: string; importe: number; moneda: Moneda; tipo: string }>(
      `SELECT a.id, a.cuenta_id, a.importe, a.moneda, c.tipo FROM asientos a JOIN cuentas c ON c.id = a.cuenta_id
        WHERE a.operacion_id = ? AND c.tipo IN ('gasto','ingreso')`, [operacionId]);
    if (!actuales.length) throw new ErrorContable('Ese movimiento no tiene categoría (es un movimiento entre cuentas)');
    const tipo = actuales[0].tipo;
    const moneda = actuales[0].moneda;
    if (actuales.some((a) => a.tipo !== tipo || a.moneda !== moneda)) throw new ErrorContable('Ese movimiento no se puede dividir');
    const total = actuales.reduce((s, a) => s + a.importe, 0);
    const signo = Math.sign(total);

    // Partes de la misma categoría se juntan; cada importe es positivo y en centavos.
    const porCategoria = new Map<string, number>();
    for (const p of partes) {
      if (!Number.isInteger(p.importe) || p.importe <= 0) throw new ErrorContable('Cada parte tiene que ser un importe mayor a 0');
      const cat = obtenerCuenta(db, p.categoriaId);
      if (cat.tipo !== tipo) throw new ErrorContable(tipo === 'gasto' ? 'Todas las partes tienen que ser categorías de gastos' : 'Todas las partes tienen que ser categorías de ingresos');
      porCategoria.set(p.categoriaId, (porCategoria.get(p.categoriaId) ?? 0) + p.importe);
    }
    const suma = [...porCategoria.values()].reduce((s, v) => s + v, 0);
    if (suma !== Math.abs(total)) throw new ErrorContable(`Las partes suman ${suma / 100} y el movimiento es de ${Math.abs(total) / 100}: tienen que dar lo mismo`);

    db.ejecutar(`DELETE FROM asientos WHERE id IN (${actuales.map(() => '?').join(',')})`, actuales.map((a) => a.id));
    for (const [categoriaId, importe] of porCategoria) {
      db.ejecutar('INSERT INTO asientos(operacion_id, cuenta_id, importe, moneda) VALUES (?,?,?,?)', [operacionId, categoriaId, signo * importe, moneda]);
    }
    const control = db.todas<{ s: number }>('SELECT SUM(importe) AS s FROM asientos WHERE operacion_id = ? GROUP BY moneda', [operacionId]);
    if (control.some((c) => c.s !== 0)) throw new ErrorContable('Control de partida doble fallido');
    db.ejecutar('UPDATE operaciones SET revisada = 1 WHERE id = ?', [operacionId]);
    auditar(db, 'dividir_movimiento', {
      operacion: operacionId,
      antes: actuales.map((a) => ({ categoriaId: a.cuenta_id, importe: Math.abs(a.importe) })),
      despues: [...porCategoria].map(([categoriaId, importe]) => ({ categoriaId, importe })),
    });
  });
}

/* ---------- Atajos de uso diario ---------- */

const esquemaGasto = z.object({
  fecha, importe: centavos, categoriaId: id, cuentaId: id,
  descripcion: z.string().trim().default(''),
  origen: z.enum(['manual', 'texto', 'voz', 'importacion', 'compromiso', 'qr']).default('manual'),
  cotizacion: z.number().int().positive().nullable().optional(),
  tipoCotizacion: z.enum(['oficial', 'mep', 'blue', 'manual']).nullable().optional(),
  ref: z.object({ tipo: z.enum(['csv', 'qr']), valor: z.string().min(1) }).nullable().optional(),
});

export function registrarGasto(db: BaseDatos, datos: z.input<typeof esquemaGasto>): string {
  const g = esquemaGasto.parse(datos);
  if (obtenerCuenta(db, g.categoriaId).tipo !== 'gasto') throw new ErrorContable('La categoría elegida no es de gastos');
  const medio = obtenerCuenta(db, g.cuentaId);
  if (medio.tipo !== 'activo' && medio.tipo !== 'pasivo') throw new ErrorContable('El medio de pago debe ser una cuenta, billetera o tarjeta');
  return registrarOperacion(db, {
    fecha: g.fecha, descripcion: g.descripcion, tipo: 'gasto', origen: g.origen,
    // En dólares la cotización solo se guarda (para reportes en pesos); en pesos no se usa.
    cotizacion: medio.moneda === 'USD' ? g.cotizacion : null, tipoCotizacion: medio.moneda === 'USD' ? g.tipoCotizacion : null, ref: g.ref,
    asientos: [{ cuentaId: g.categoriaId, importe: g.importe }, { cuentaId: g.cuentaId, importe: -g.importe }],
  });
}

const esquemaIngreso = z.object({
  fecha, importe: centavos, categoriaId: id, cuentaId: id,
  descripcion: z.string().trim().default(''),
  origen: z.enum(['manual', 'texto', 'voz', 'importacion', 'compromiso', 'qr']).default('manual'),
  cotizacion: z.number().int().positive().nullable().optional(),
  tipoCotizacion: z.enum(['oficial', 'mep', 'blue', 'manual']).nullable().optional(),
  ref: z.object({ tipo: z.enum(['csv', 'qr']), valor: z.string().min(1) }).nullable().optional(),
});

export function registrarIngreso(db: BaseDatos, datos: z.input<typeof esquemaIngreso>): string {
  const g = esquemaIngreso.parse(datos);
  if (obtenerCuenta(db, g.categoriaId).tipo !== 'ingreso') throw new ErrorContable('La categoría elegida no es de ingresos');
  const destino = obtenerCuenta(db, g.cuentaId);
  if (destino.tipo !== 'activo') throw new ErrorContable('El ingreso tiene que entrar a una cuenta o billetera');
  return registrarOperacion(db, {
    fecha: g.fecha, descripcion: g.descripcion, tipo: 'ingreso', origen: g.origen,
    cotizacion: destino.moneda === 'USD' ? g.cotizacion : null, tipoCotizacion: destino.moneda === 'USD' ? g.tipoCotizacion : null, ref: g.ref,
    asientos: [{ cuentaId: g.cuentaId, importe: g.importe }, { cuentaId: g.categoriaId, importe: -g.importe }],
  });
}

const esquemaTransferencia = z.object({
  fecha, importe: centavos, desdeId: id, haciaId: id, descripcion: z.string().trim().default(''),
  /** Solo en cambio de moneda: lo que entra en la cuenta destino (en su moneda). */
  importeDestino: centavos.optional(),
  cotizacion: z.number().int().positive().nullable().optional(),
  tipoCotizacion: z.enum(['oficial', 'mep', 'blue', 'manual']).nullable().optional(),
}).refine((t) => t.desdeId !== t.haciaId, 'Origen y destino no pueden ser la misma cuenta');

/** Movimiento entre cuentas propias: no es gasto. Si el destino es una tarjeta, es un pago de tarjeta. */
export function registrarTransferencia(db: BaseDatos, datos: z.input<typeof esquemaTransferencia>): string {
  const t = esquemaTransferencia.parse(datos);
  const desde = obtenerCuenta(db, t.desdeId);
  const hacia = obtenerCuenta(db, t.haciaId);
  for (const c of [desde, hacia]) {
    if (c.tipo !== 'activo' && c.tipo !== 'pasivo') throw new ErrorContable('Las transferencias son entre tus cuentas, billeteras o tarjetas');
  }
  if (desde.moneda !== hacia.moneda) return registrarCambio(db, t, desde, hacia);
  return registrarOperacion(db, {
    fecha: t.fecha, descripcion: t.descripcion || `${desde.nombre} → ${hacia.nombre}`,
    tipo: hacia.subtipo === 'tarjeta' ? 'pago_tarjeta' : 'transferencia',
    asientos: [{ cuentaId: t.haciaId, importe: t.importe }, { cuentaId: t.desdeId, importe: -t.importe }],
  });
}

/**
 * Compra o venta de dólares entre una cuenta en pesos y otra en dólares. Se graba con la cuenta
 * "Cambio de moneda" para que cuadre en cada moneda, y con la cotización efectiva (pesos por dólar).
 * Se puede indicar el importe de destino o la cotización: el otro dato se calcula.
 */
function registrarCambio(db: BaseDatos, t: z.output<typeof esquemaTransferencia>, desde: Cuenta, hacia: Cuenta): string {
  if (desde.subtipo === 'tarjeta' || hacia.subtipo === 'tarjeta') throw new ErrorContable('El cambio de moneda es entre cuentas o billeteras (no tarjetas)');
  const pesosPorDolar = (pesos: number, dolares: number) => Math.round((pesos * 100) / dolares);
  let destino = t.importeDestino;
  if (!destino) {
    if (!t.cotizacion) throw new ErrorContable('Para cambiar moneda indicá la cotización o el importe que recibís');
    destino = desde.moneda === 'ARS' ? Math.round((t.importe * 100) / t.cotizacion) : Math.round((t.importe * t.cotizacion) / 100);
    if (destino <= 0) throw new ErrorContable('El importe es demasiado chico para esa cotización');
  }
  const pesos = desde.moneda === 'ARS' ? t.importe : destino;
  const dolares = desde.moneda === 'USD' ? t.importe : destino;
  const verbo = desde.moneda === 'ARS' ? 'Compra' : 'Venta';
  return registrarOperacion(db, {
    fecha: t.fecha, descripcion: t.descripcion || `${verbo} de dólares · ${desde.nombre} → ${hacia.nombre}`, tipo: 'cambio',
    cotizacion: pesosPorDolar(pesos, dolares), tipoCotizacion: t.tipoCotizacion ?? 'manual',
    asientos: [
      { cuentaId: desde.id, importe: -t.importe },
      { cuentaId: 'pat-cambio', importe: t.importe, moneda: desde.moneda },
      { cuentaId: 'pat-cambio', importe: -destino, moneda: hacia.moneda },
      { cuentaId: hacia.id, importe: destino },
    ],
  });
}

const esquemaCuotas = z.object({
  fecha, importeCuota: centavos, cuotas: z.number().int().min(2).max(72),
  categoriaId: id, tarjetaId: id, descripcion: z.string().trim().default(''),
});

/**
 * Compra en cuotas: el gasto se registra UNA vez por el total (cuota × N) y la tarjeta
 * queda debiendo ese total. El plan indica en qué resumen cae cada cuota.
 */
export function registrarCompraEnCuotas(db: BaseDatos, datos: z.input<typeof esquemaCuotas>): string {
  const c = esquemaCuotas.parse(datos);
  const tarjeta = obtenerCuenta(db, c.tarjetaId);
  if (tarjeta.subtipo !== 'tarjeta' || !tarjeta.cierre_dia || !tarjeta.vencimiento_dia) throw new ErrorContable('Las cuotas se cargan sobre una tarjeta de crédito');
  if (obtenerCuenta(db, c.categoriaId).tipo !== 'gasto') throw new ErrorContable('La categoría elegida no es de gastos');
  const total = c.importeCuota * c.cuotas;
  const primerCierre = calendarioTarjeta(db, c.tarjetaId).cierreParaFecha(c.fecha);
  return registrarOperacion(db, {
    fecha: c.fecha, descripcion: c.descripcion, tipo: 'compra_cuotas',
    asientos: [{ cuentaId: c.categoriaId, importe: total }, { cuentaId: c.tarjetaId, importe: -total }],
  }, (operacionId) => {
    db.ejecutar('INSERT INTO planes_cuotas(operacion_id,tarjeta_id,cuotas,importe_cuota,primer_cierre) VALUES (?,?,?,?,?)',
      [operacionId, c.tarjetaId, c.cuotas, c.importeCuota, primerCierre]);
  });
}

/**
 * Saldo con el que el usuario arranca: lo que hay hoy en una cuenta o lo que se debe en una tarjeta.
 * Contrapartida: la cuenta de patrimonio "Saldos iniciales". No es ingreso ni gasto.
 */
export function registrarSaldoInicial(db: BaseDatos, datos: { cuentaId: string; importe: number; fecha: FechaISO }): string {
  const cuenta = obtenerCuenta(db, datos.cuentaId);
  centavos.parse(datos.importe);
  if (cuenta.tipo !== 'activo' && cuenta.tipo !== 'pasivo') throw new ErrorContable('El saldo inicial es para cuentas, billeteras o tarjetas');
  const signo = cuenta.tipo === 'activo' ? 1 : -1;
  return registrarOperacion(db, {
    fecha: datos.fecha, descripcion: `Saldo inicial · ${cuenta.nombre}`, tipo: 'ajuste',
    asientos: [{ cuentaId: cuenta.id, importe: signo * datos.importe }, { cuentaId: 'pat-saldo-inicial', importe: -signo * datos.importe }],
  });
}

/**
 * Anular NO borra: la operación, sus asientos y su plan de cuotas pasan a la papelera (tablas *_anuladas),
 * dejan de contar en saldos y reportes, y se pueden restaurar tal cual con `restaurarOperacion`.
 */
export function anularOperacion(db: BaseDatos, operacionId: string, motivo = ''): void {
  db.transaccion(() => {
    const op = db.una('SELECT * FROM operaciones WHERE id = ?', [operacionId]);
    if (!op) throw new ErrorContable('La operación no existe');
    const asientos = db.todas('SELECT cuenta_id, importe FROM asientos WHERE operacion_id = ?', [operacionId]);
    const compromisoId = db.una<{ id: string }>('SELECT id FROM compromisos WHERE operacion_id = ?', [operacionId])?.id ?? null;
    // Copia a la papelera antes de sacarla del libro.
    db.ejecutar(`INSERT INTO operaciones_anuladas(id, fecha, descripcion, tipo, origen, creada_en, revisada, cotizacion, tipo_cotizacion, ref_tipo, ref_valor, anulada_en, motivo, compromiso_id)
      SELECT id, fecha, descripcion, tipo, origen, creada_en, revisada, cotizacion, tipo_cotizacion, ref_tipo, ref_valor, ?, ?, ? FROM operaciones WHERE id = ?`,
      [ahora(), motivo.trim(), compromisoId, operacionId]);
    db.ejecutar('INSERT INTO asientos_anulados(operacion_id, cuenta_id, importe, moneda) SELECT operacion_id, cuenta_id, importe, moneda FROM asientos WHERE operacion_id = ?', [operacionId]);
    db.ejecutar('INSERT INTO planes_cuotas_anulados SELECT operacion_id, tarjeta_id, cuotas, importe_cuota, primer_cierre FROM planes_cuotas WHERE operacion_id = ?', [operacionId]);
    // Si pagaba un vencimiento: vuelve a quedar pendiente y se quita el del mes siguiente que había generado el pago.
    const pagado = db.una<{ id: string; nombre: string; vence: string; recurrencia: string | null }>(
      'SELECT id, nombre, vence, recurrencia FROM compromisos WHERE operacion_id = ?', [operacionId]);
    if (pagado) {
      db.ejecutar("UPDATE compromisos SET estado = 'pendiente', operacion_id = NULL WHERE id = ?", [pagado.id]);
      if (pagado.recurrencia === 'mensual') {
        db.ejecutar(`DELETE FROM compromisos WHERE rowid = (SELECT rowid FROM compromisos
          WHERE estado = 'pendiente' AND recurrencia = 'mensual' AND nombre = ? AND vence = ? AND id <> ? LIMIT 1)`,
          [pagado.nombre, siguienteVencimiento(pagado.vence), pagado.id]);
      }
    }
    db.ejecutar('DELETE FROM operaciones WHERE id = ?', [operacionId]);
    auditar(db, 'anular_operacion', { operacion: op, asientos, motivo });
  });
}

/** Devuelve una operación de la papelera al libro, con el mismo identificador, asientos y plan de cuotas. */
export function restaurarOperacion(db: BaseDatos, operacionId: string): void {
  db.transaccion(() => {
    const op = db.una<{ compromiso_id: string | null }>('SELECT * FROM operaciones_anuladas WHERE id = ?', [operacionId]);
    if (!op) throw new ErrorContable('La operación no está en la papelera');
    db.ejecutar(`INSERT INTO operaciones(id, fecha, descripcion, tipo, origen, creada_en, revisada, cotizacion, tipo_cotizacion, ref_tipo, ref_valor)
      SELECT id, fecha, descripcion, tipo, origen, creada_en, revisada, cotizacion, tipo_cotizacion, ref_tipo, ref_valor FROM operaciones_anuladas WHERE id = ?`, [operacionId]);
    db.ejecutar('INSERT INTO asientos(operacion_id, cuenta_id, importe, moneda) SELECT operacion_id, cuenta_id, importe, moneda FROM asientos_anulados WHERE operacion_id = ?', [operacionId]);
    db.ejecutar('INSERT INTO planes_cuotas SELECT operacion_id, tarjeta_id, cuotas, importe_cuota, primer_cierre FROM planes_cuotas_anulados WHERE operacion_id = ?', [operacionId]);
    const control = db.todas<{ s: number }>('SELECT SUM(importe) AS s FROM asientos WHERE operacion_id = ? GROUP BY moneda', [operacionId]);
    if (control.some((c) => c.s !== 0)) throw new ErrorContable('La operación de la papelera no cuadra; no se restauró');
    // Si pagaba un vencimiento que sigue pendiente, vuelve a quedar pagado (y se agenda el siguiente si es mensual).
    if (op.compromiso_id) {
      const c = db.una<{ id: string; nombre: string; importe: number; vence: string; categoria_id: string | null; cuenta_pago_id: string | null; recurrencia: string | null; estado: string; icono: string | null; moneda: Moneda; tipo: 'pago' | 'cobro' }>(
        'SELECT * FROM compromisos WHERE id = ?', [op.compromiso_id]);
      if (c && c.estado === 'pendiente') {
        db.ejecutar("UPDATE compromisos SET estado = 'pagado', operacion_id = ? WHERE id = ?", [operacionId, c.id]);
        const siguiente = siguienteVencimiento(c.vence);
        const yaEsta = db.una("SELECT 1 FROM compromisos WHERE estado = 'pendiente' AND nombre = ? AND vence = ?", [c.nombre, siguiente]);
        if (c.recurrencia === 'mensual' && !yaEsta) {
          crearCompromiso(db, { nombre: c.nombre, importe: c.importe, vence: siguiente, categoriaId: c.categoria_id, cuentaPagoId: c.cuenta_pago_id, recurrencia: 'mensual', icono: c.icono, moneda: c.moneda, tipo: c.tipo });
        }
      }
    }
    db.ejecutar('DELETE FROM operaciones_anuladas WHERE id = ?', [operacionId]);
    auditar(db, 'restaurar_operacion', { id: operacionId });
  });
}

export interface Anulada { id: string; fecha: FechaISO; descripcion: string; tipo: string; anulada_en: string; motivo: string; importe: number; moneda: Moneda }

/** Lo que está en la papelera, lo más reciente primero. */
export function papelera(db: BaseDatos): Anulada[] {
  return db.todas<Anulada>(
    `SELECT o.id, o.fecha, o.descripcion, o.tipo, o.anulada_en, o.motivo,
            (SELECT MAX(ABS(importe)) FROM asientos_anulados WHERE operacion_id = o.id) AS importe,
            (SELECT moneda FROM asientos_anulados WHERE operacion_id = o.id ORDER BY ABS(importe) DESC LIMIT 1) AS moneda
       FROM operaciones_anuladas o ORDER BY o.anulada_en DESC`);
}

/* ---------- Compromisos (vencimientos) ---------- */

/** Mismo día del mes siguiente (o el último día, si ese mes es más corto). */
function siguienteVencimiento(vence: FechaISO): FechaISO {
  const { anio, mes, dia } = partes(vence);
  return armar(anio, mes + 1, dia);
}

const esquemaCompromiso = z.object({
  nombre: z.string().trim().min(1), importe: centavos, vence: fecha,
  categoriaId: id.nullable().default(null), cuentaPagoId: id.nullable().default(null),
  recurrencia: z.enum(['mensual']).nullable().default(null), icono: z.string().nullable().default(null),
  moneda: z.enum(['ARS', 'USD']).default('ARS'),
  /** "pago" (vencimiento) o "cobro" (ingreso esperado: un cliente, el sueldo, un alquiler que cobrás). */
  tipo: z.enum(['pago', 'cobro']).default('pago'),
});

export function crearCompromiso(db: BaseDatos, datos: z.input<typeof esquemaCompromiso>): string {
  const c = esquemaCompromiso.parse(datos);
  if (c.tipo === 'cobro' && c.categoriaId && obtenerCuenta(db, c.categoriaId).tipo !== 'ingreso') throw new ErrorContable('Un cobro esperado va con una categoría de ingresos');
  const compromisoId = nuevoId();
  db.transaccion(() => {
    db.ejecutar('INSERT INTO compromisos(id,nombre,importe,vence,categoria_id,cuenta_pago_id,recurrencia,icono,moneda,tipo) VALUES (?,?,?,?,?,?,?,?,?,?)',
      [compromisoId, c.nombre, c.importe, c.vence, c.categoriaId, c.cuentaPagoId, c.recurrencia, c.icono, c.moneda, c.tipo]);
    auditar(db, 'crear_compromiso', { id: compromisoId, ...c });
  });
  return compromisoId;
}

/** Quita un vencimiento pendiente (por ejemplo, uno que se cargó por error). Los pagados no se tocan. */
export function borrarCompromiso(db: BaseDatos, compromisoId: string): void {
  db.transaccion(() => {
    const c = db.una<{ estado: string }>('SELECT * FROM compromisos WHERE id = ?', [compromisoId]);
    if (!c) throw new ErrorContable('El vencimiento no existe');
    if (c.estado !== 'pendiente') throw new ErrorContable('Un vencimiento pagado no se borra: anulá el pago desde Movimientos');
    db.ejecutar('DELETE FROM compromisos WHERE id = ?', [compromisoId]);
    auditar(db, 'borrar_compromiso', c);
  });
}

/**
 * Marca un vencimiento como pagado (registra el gasto) o un cobro esperado como cobrado (registra el ingreso).
 * Si es mensual, crea el del mes siguiente.
 */
export function pagarCompromiso(db: BaseDatos, compromisoId: string, pago: { fecha: FechaISO; cuentaId?: string; importe?: number; cotizacion?: number | null; tipoCotizacion?: TipoCotizacion | null }): string {
  const c = db.una<{ id: string; nombre: string; importe: number; vence: string; categoria_id: string | null; cuenta_pago_id: string | null; recurrencia: string | null; estado: string; icono: string | null; moneda: Moneda; tipo: 'pago' | 'cobro' }>(
    'SELECT * FROM compromisos WHERE id = ?', [compromisoId]);
  if (!c) throw new ErrorContable('El vencimiento no existe');
  const cobro = c.tipo === 'cobro';
  if (c.estado === 'pagado') throw new ErrorContable(cobro ? 'Ese cobro ya está registrado' : 'Ese vencimiento ya está pagado');
  const cuentaId = pago.cuentaId ?? c.cuenta_pago_id;
  if (!cuentaId || !c.categoria_id) throw new ErrorContable(cobro ? 'Falta la cuenta donde cobrás o la categoría del cobro' : 'Falta la cuenta de pago o la categoría del vencimiento');
  const cuentaPago = obtenerCuenta(db, cuentaId);
  if (cuentaPago.moneda !== c.moneda) throw new ErrorContable(cobro ? `Ese cobro es en ${c.moneda}: registralo en una cuenta en ${c.moneda}` : `Ese vencimiento es en ${c.moneda}: pagalo desde una cuenta en ${c.moneda}`);
  let operacionId = '';
  db.transaccion(() => {
    const datos = {
      fecha: pago.fecha, importe: pago.importe ?? c.importe, categoriaId: c.categoria_id!, cuentaId, descripcion: c.nombre, origen: 'compromiso' as const,
      cotizacion: pago.cotizacion, tipoCotizacion: pago.tipoCotizacion,
    };
    operacionId = cobro ? registrarIngreso(db, datos) : registrarGasto(db, datos);
    db.ejecutar("UPDATE compromisos SET estado = 'pagado', operacion_id = ? WHERE id = ?", [operacionId, compromisoId]);
    if (c.recurrencia === 'mensual') {
      crearCompromiso(db, { nombre: c.nombre, importe: c.importe, vence: siguienteVencimiento(c.vence), categoriaId: c.categoria_id, cuentaPagoId: c.cuenta_pago_id, recurrencia: 'mensual', icono: c.icono, moneda: c.moneda, tipo: c.tipo });
    }
  });
  return operacionId;
}

/** Una factura escaneada (por su referencia CUIT-tipo-pv-número) ya cargada y vigente, si existe. */
export function comprobanteYaCargado(db: BaseDatos, refValor: string): { id: string; fecha: FechaISO; descripcion: string } | null {
  return db.una<{ id: string; fecha: string; descripcion: string }>(
    "SELECT id, fecha, descripcion FROM operaciones WHERE ref_tipo = 'qr' AND ref_valor = ? LIMIT 1", [refValor]) ?? null;
}
