import { z } from 'zod';
import type { BaseDatos } from './db';
import { cambiarCategoria, ErrorContable, obtenerCuenta, repartoActual } from './libro';
import { categoriaDeGastoMencionada, normalizar } from './texto';

/*
 * Reglas de categorización. Se aprenden SOLO cuando la persona confirma una corrección
 * ("¿Usar siempre Transporte para ypf?"), se pueden editar, desactivar o borrar, y nunca
 * reescriben movimientos anteriores salvo que se pida explícitamente (y queda auditado).
 *
 * Todo pasa por `categorizar()`: importación, registro por texto y QR usan el mismo camino.
 */

/* ---------- Clave de comercio (compartida con la detección de recurrentes) ---------- */

// Palabras que no identifican al comercio: prefijos de medios de pago, sucursales, conectores.
const RUIDO = new Set([
  'compra', 'compras', 'pago', 'pagos', 'debito', 'debitos', 'automatico', 'aut', 'credito', 'consumo', 'cuota', 'cuotas',
  'suc', 'sucursal', 'nro', 'n', 'no', 'num', 'local', 'av', 'avenida', 'calle', 'de', 'del', 'la', 'el', 'los', 'las', 'en',
  'y', 'sa', 'srl', 'sas', 'arg', 'ar', 'argentina', 'www', 'com', 'online', 'transferencia', 'trf', 'mp', 'merpago', 'mercadopago',
  'pos', 'qr', 'visa', 'master', 'mastercard', 'amex', 'tarjeta', 'tj', 'usd', 'ars', 'pesos', 'dolares',
]);

/**
 * Clave estable del comercio a partir de la descripción: minúsculas, sin acentos, sin números,
 * fechas, sucursales, "cuota 3/12" ni prefijos del medio de pago. Hasta 3 palabras.
 *   "COTO SUC 45" → "coto"; "MERPAGO*SPOTIFY" → "spotify"; "YPF Av. Libertador 1200" → "ypf libertador".
 */
export function claveComercio(descripcion: string): string {
  const t = normalizar(descripcion)
    .replace(/cuota\s*\d+\s*(\/|de)\s*\d+/g, ' ')
    .replace(/\d{1,2}[/.-]\d{1,2}([/.-]\d{2,4})?/g, ' ')
    .replace(/[*#._,;:()/\\\-+]/g, ' ')
    .replace(/\d+/g, ' ');
  const palabras = t.split(/\s+/).filter((w) => w.length >= 2 && !RUIDO.has(w));
  return palabras.slice(0, 3).join(' ');
}

/** Palabra principal del comercio (la primera de la clave). Es lo que se propone aprender. */
export const comercioPrincipal = (descripcion: string) => claveComercio(descripcion).split(' ')[0] ?? '';

/* ---------- Reglas ---------- */

export interface Regla {
  id: string; clave: string; alcance: 'exacta' | 'contiene'; cuenta_id: string | null; cuit: string | null;
  categoria_id: string; origen: 'aprendida' | 'manual'; activa: number; creada_en: string; actualizada_en: string;
}

const esquemaRegla = z.object({
  clave: z.string().trim().default(''),
  alcance: z.enum(['exacta', 'contiene']).default('contiene'),
  categoriaId: z.string().min(1),
  cuentaId: z.string().min(1).nullable().default(null),
  cuit: z.string().regex(/^\d{11}$/, 'CUIT de 11 dígitos').nullable().default(null),
  origen: z.enum(['aprendida', 'manual']).default('manual'),
}).refine((r) => r.cuit || r.clave.length >= 2, { message: 'La palabra clave necesita al menos 2 letras' });

const ahora = () => new Date().toISOString();
const auditar = (db: BaseDatos, accion: string, detalle: unknown) =>
  db.ejecutar('INSERT INTO auditoria(cuando, accion, detalle) VALUES (?,?,?)', [ahora(), accion, JSON.stringify(detalle)]);

/** Crea una regla; si ya existe una igual (misma clave, alcance, cuenta y CUIT), le actualiza la categoría. */
export function guardarRegla(db: BaseDatos, datos: z.input<typeof esquemaRegla>): string {
  const r = esquemaRegla.parse(datos);
  const clave = r.cuit ? r.cuit : normalizar(r.clave);
  const cat = obtenerCuenta(db, r.categoriaId);
  if (cat.tipo !== 'gasto' && cat.tipo !== 'ingreso') throw new ErrorContable('Una regla asigna una categoría de gastos o de ingresos');
  const existente = db.una<{ id: string }>(
    'SELECT id FROM reglas_categoria WHERE clave = ? AND alcance = ? AND cuenta_id IS ? AND cuit IS ?', [clave, r.alcance, r.cuentaId, r.cuit]);
  const id = existente?.id ?? crypto.randomUUID();
  db.transaccion(() => {
    if (existente) {
      db.ejecutar('UPDATE reglas_categoria SET categoria_id = ?, activa = 1, actualizada_en = ? WHERE id = ?', [r.categoriaId, ahora(), id]);
    } else {
      db.ejecutar(`INSERT INTO reglas_categoria(id, clave, alcance, cuenta_id, cuit, categoria_id, origen, activa, creada_en, actualizada_en)
        VALUES (?,?,?,?,?,?,?,1,?,?)`, [id, clave, r.alcance, r.cuentaId, r.cuit, r.categoriaId, r.origen, ahora(), ahora()]);
    }
    auditar(db, existente ? 'actualizar_regla' : 'crear_regla', { id, ...r, clave });
  });
  return id;
}

export function editarRegla(db: BaseDatos, id: string, cambios: { clave?: string; alcance?: 'exacta' | 'contiene'; categoriaId?: string; activa?: boolean }): void {
  const r = db.una<Regla>('SELECT * FROM reglas_categoria WHERE id = ?', [id]);
  if (!r) throw new ErrorContable('La regla no existe');
  const clave = cambios.clave !== undefined ? normalizar(cambios.clave) : r.clave;
  if (!r.cuit && clave.length < 2) throw new ErrorContable('La palabra clave necesita al menos 2 letras');
  if (cambios.categoriaId) {
    const cat = obtenerCuenta(db, cambios.categoriaId);
    if (cat.tipo !== 'gasto' && cat.tipo !== 'ingreso') throw new ErrorContable('Una regla asigna una categoría de gastos o de ingresos');
  }
  db.transaccion(() => {
    db.ejecutar('UPDATE reglas_categoria SET clave = ?, alcance = ?, categoria_id = ?, activa = ?, actualizada_en = ? WHERE id = ?',
      [clave, cambios.alcance ?? r.alcance, cambios.categoriaId ?? r.categoria_id, cambios.activa === undefined ? r.activa : cambios.activa ? 1 : 0, ahora(), id]);
    auditar(db, 'editar_regla', { id, antes: r, cambios });
  });
}

export function borrarRegla(db: BaseDatos, id: string): void {
  db.transaccion(() => {
    const r = db.una<Regla>('SELECT * FROM reglas_categoria WHERE id = ?', [id]);
    if (!r) throw new ErrorContable('La regla no existe');
    db.ejecutar('DELETE FROM reglas_categoria WHERE id = ?', [id]);
    auditar(db, 'borrar_regla', r);
  });
}

/* ---------- Coincidencia y prioridad ---------- */

/** ¿La palabra (o frase) aparece completa dentro del texto? */
function contienePalabras(texto: string, clave: string): boolean {
  return new RegExp(`(^|\\s)${clave.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\s|$)`).test(texto);
}

function coincide(r: Regla, descripcion: string, cuentaId: string | null, cuit: string | null): boolean {
  if (r.cuit) return !!cuit && r.cuit === cuit;
  if (r.cuenta_id && r.cuenta_id !== cuentaId) return false;
  if (r.alcance === 'exacta') return claveComercio(descripcion) === r.clave;
  // "contiene": sobre el texto normalizado completo (permite reconocer el comercio en frases o descripciones largas).
  return contienePalabras(normalizar(descripcion).replace(/[*#._,;:()/\\\-+]/g, ' '), r.clave);
}

/** Puntaje de especificidad: mayor = más específica. CUIT > exacta+cuenta > exacta > contiene+cuenta > contiene (más larga primero). */
function especificidad(r: Regla): number {
  if (r.cuit) return 1_000_000;
  return (r.alcance === 'exacta' ? 100_000 : 0) + (r.cuenta_id ? 10_000 : 0) + r.clave.length;
}

export interface Categorizacion {
  categoriaId: string | null;
  fuente: 'regla' | 'palabras' | null;
  regla: { id: string; clave: string } | null;
}

/**
 * Único punto de categorización automática. Orden: reglas propias (de la más específica a la menos),
 * después la tabla de palabras clave de la app y, si nada coincide, ninguna (la pantalla propone "Otros").
 */
export function categorizar(db: BaseDatos, p: { descripcion: string; tipo: 'gasto' | 'ingreso'; cuentaId?: string | null; cuit?: string | null }): Categorizacion {
  const reglas = db.todas<Regla & { tipo_cat: string }>(
    `SELECT r.*, c.tipo AS tipo_cat FROM reglas_categoria r JOIN cuentas c ON c.id = r.categoria_id
      WHERE r.activa = 1 AND c.tipo = ? AND c.archivada = 0`, [p.tipo]);
  const candidata = reglas
    .filter((r) => coincide(r, p.descripcion, p.cuentaId ?? null, p.cuit ?? null))
    .sort((a, b) => especificidad(b) - especificidad(a))[0];
  if (candidata) return { categoriaId: candidata.categoria_id, fuente: 'regla', regla: { id: candidata.id, clave: candidata.clave } };
  if (p.tipo === 'gasto') {
    const categorias = db.todas<{ id: string; nombre: string }>("SELECT id, nombre FROM cuentas WHERE tipo = 'gasto' AND archivada = 0");
    const id = categoriaDeGastoMencionada(p.descripcion, categorias);
    if (id) return { categoriaId: id, fuente: 'palabras', regla: null };
  }
  return { categoriaId: null, fuente: null, regla: null };
}

/* ---------- Aprender de una corrección ---------- */

export interface PropuestaRegla { clave: string; categoriaId: string; categoria: string; cuentaId: string | null; cuenta: string | null; yaExiste: boolean }

/**
 * Después de que la persona corrige la categoría de un movimiento, propone la regla a confirmar.
 * No crea nada: devuelve la propuesta (o null si no hay comercio reconocible).
 */
export function proponerRegla(db: BaseDatos, operacionId: string): PropuestaRegla | null {
  const op = db.una<{ descripcion: string; categoriaId: string; categoria: string; tipo: string; cuentaId: string | null; cuenta: string | null }>(
    `SELECT o.descripcion,
            (SELECT c.id FROM asientos a JOIN cuentas c ON c.id = a.cuenta_id WHERE a.operacion_id = o.id AND c.tipo IN ('gasto','ingreso') LIMIT 1) AS categoriaId,
            (SELECT c.nombre FROM asientos a JOIN cuentas c ON c.id = a.cuenta_id WHERE a.operacion_id = o.id AND c.tipo IN ('gasto','ingreso') LIMIT 1) AS categoria,
            (SELECT c.tipo FROM asientos a JOIN cuentas c ON c.id = a.cuenta_id WHERE a.operacion_id = o.id AND c.tipo IN ('gasto','ingreso') LIMIT 1) AS tipo,
            (SELECT c.id FROM asientos a JOIN cuentas c ON c.id = a.cuenta_id WHERE a.operacion_id = o.id AND c.tipo IN ('activo','pasivo') LIMIT 1) AS cuentaId,
            (SELECT c.nombre FROM asientos a JOIN cuentas c ON c.id = a.cuenta_id WHERE a.operacion_id = o.id AND c.tipo IN ('activo','pasivo') LIMIT 1) AS cuenta
       FROM operaciones o WHERE o.id = ?`, [operacionId]);
  if (!op?.categoriaId || (op.tipo !== 'gasto' && op.tipo !== 'ingreso')) return null;
  if (repartoActual(db, operacionId).length > 1) return null; // un movimiento dividido no enseña una regla
  const clave = comercioPrincipal(op.descripcion);
  if (clave.length < 2) return null;
  const yaExiste = !!db.una('SELECT 1 FROM reglas_categoria WHERE clave = ? AND categoria_id = ? AND activa = 1', [clave, op.categoriaId]);
  return { clave, categoriaId: op.categoriaId, categoria: op.categoria, cuentaId: op.cuentaId, cuenta: op.cuenta, yaExiste };
}

/** Movimientos anteriores que coinciden con la regla pero tienen otra categoría (para ofrecer corregirlos). */
export function anterioresQueCoinciden(db: BaseDatos, reglaId: string): { id: string; fecha: string; descripcion: string; categoria: string }[] {
  const r = db.una<Regla & { tipo_cat: string }>('SELECT r.*, c.tipo AS tipo_cat FROM reglas_categoria r JOIN cuentas c ON c.id = r.categoria_id WHERE r.id = ?', [reglaId]);
  if (!r) throw new ErrorContable('La regla no existe');
  const ops = db.todas<{ id: string; fecha: string; descripcion: string; categoria: string; categoriaId: string; cuentaId: string | null }>(
    `SELECT o.id, o.fecha, o.descripcion, c.nombre AS categoria, c.id AS categoriaId,
            (SELECT x.id FROM asientos b JOIN cuentas x ON x.id = b.cuenta_id WHERE b.operacion_id = o.id AND x.tipo IN ('activo','pasivo') LIMIT 1) AS cuentaId
       FROM operaciones o JOIN asientos a ON a.operacion_id = o.id JOIN cuentas c ON c.id = a.cuenta_id
      WHERE c.tipo = ?
        -- los movimientos divididos se respetan: la regla no pisa un reparto hecho a mano
        AND (SELECT COUNT(*) FROM asientos b JOIN cuentas x ON x.id = b.cuenta_id WHERE b.operacion_id = o.id AND x.tipo IN ('gasto','ingreso')) = 1
      ORDER BY o.fecha DESC`, [r.tipo_cat]);
  return ops.filter((o) => o.categoriaId !== r.categoria_id && coincide(r, o.descripcion, o.cuentaId, null))
    .map(({ id, fecha, descripcion, categoria }) => ({ id, fecha, descripcion, categoria }));
}

/**
 * Meses con presupuesto que cambiarían si se aplica la regla a esos movimientos (porque el gasto pasa
 * de una categoría presupuestada a otra, o hacia una). Se muestra antes de confirmar.
 */
export function mesesDePresupuestoAfectados(db: BaseDatos, reglaId: string, operacionIds: string[]): string[] {
  const r = db.una<Regla>('SELECT * FROM reglas_categoria WHERE id = ?', [reglaId]);
  if (!r || !operacionIds.length) return [];
  const marcas = operacionIds.map(() => '?').join(',');
  const ops = db.todas<{ mes: string; categoria: string }>(
    `SELECT substr(o.fecha, 1, 7) AS mes, a.cuenta_id AS categoria FROM operaciones o JOIN asientos a ON a.operacion_id = o.id
       JOIN cuentas c ON c.id = a.cuenta_id WHERE o.id IN (${marcas}) AND c.tipo IN ('gasto','ingreso')`, operacionIds);
  const conPresupuesto = (cat: string, mes: string) =>
    !!db.una('SELECT 1 FROM presupuestos WHERE categoria_id = ? AND mes <= ? AND monto > 0 ORDER BY mes DESC LIMIT 1', [cat, mes]);
  return [...new Set(ops.filter((o) => conPresupuesto(o.categoria, o.mes) || conPresupuesto(r.categoria_id, o.mes)).map((o) => o.mes))].sort();
}

/** Aplica la regla SOLO a los movimientos que la persona eligió. Cada cambio queda auditado. */
export function aplicarReglaAAnteriores(db: BaseDatos, reglaId: string, operacionIds: string[]): number {
  const r = db.una<Regla>('SELECT * FROM reglas_categoria WHERE id = ?', [reglaId]);
  if (!r) throw new ErrorContable('La regla no existe');
  const permitidos = new Set(anterioresQueCoinciden(db, reglaId).map((o) => o.id));
  let n = 0;
  db.transaccion(() => {
    for (const id of operacionIds) {
      if (!permitidos.has(id)) continue; // solo los que de verdad coinciden con la regla
      cambiarCategoria(db, id, r.categoria_id);
      n++;
    }
    db.ejecutar('UPDATE reglas_categoria SET veces_aplicada = veces_aplicada + ? WHERE id = ?', [n, reglaId]);
    auditar(db, 'aplicar_regla_a_anteriores', { regla: reglaId, operaciones: operacionIds, aplicadas: n });
  });
  return n;
}

export function listarReglas(db: BaseDatos) {
  return db.todas<Regla & { categoria: string; tipo_cat: string; cuenta: string | null; veces_aplicada: number }>(
    `SELECT r.*, c.nombre AS categoria, c.tipo AS tipo_cat, x.nombre AS cuenta
       FROM reglas_categoria r JOIN cuentas c ON c.id = r.categoria_id LEFT JOIN cuentas x ON x.id = r.cuenta_id
      ORDER BY r.activa DESC, r.clave`);
}
