import type { BaseDatos } from './db';

// Importes SIEMPRE en centavos enteros. Convención de signos de la partida doble:
// débito = positivo, crédito = negativo. La suma de los asientos de cada operación es 0.
export const VERSION_ESQUEMA = 2;

const SQL_V1 = `
CREATE TABLE IF NOT EXISTS meta (clave TEXT PRIMARY KEY, valor TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS cuentas (
  id TEXT PRIMARY KEY,
  nombre TEXT NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('activo','pasivo','gasto','ingreso','patrimonio')),
  subtipo TEXT CHECK (subtipo IN ('banco','billetera','efectivo','inversion','tarjeta','prestamo','deuda') OR subtipo IS NULL),
  moneda TEXT NOT NULL DEFAULT 'ARS' CHECK (moneda IN ('ARS','USD')),
  cierre_dia INTEGER CHECK (cierre_dia BETWEEN 1 AND 31),
  vencimiento_dia INTEGER CHECK (vencimiento_dia BETWEEN 1 AND 31),
  icono TEXT,
  archivada INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS operaciones (
  id TEXT PRIMARY KEY,
  fecha TEXT NOT NULL,
  descripcion TEXT NOT NULL DEFAULT '',
  tipo TEXT NOT NULL CHECK (tipo IN ('gasto','ingreso','transferencia','pago_tarjeta','compra_cuotas','ajuste')),
  origen TEXT NOT NULL DEFAULT 'manual' CHECK (origen IN ('manual','texto','voz','importacion','compromiso')),
  creada_en TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS op_fecha ON operaciones(fecha);

CREATE TABLE IF NOT EXISTS asientos (
  id INTEGER PRIMARY KEY,
  operacion_id TEXT NOT NULL REFERENCES operaciones(id) ON DELETE CASCADE,
  cuenta_id TEXT NOT NULL REFERENCES cuentas(id),
  importe INTEGER NOT NULL CHECK (importe <> 0)
);
CREATE INDEX IF NOT EXISTS as_operacion ON asientos(operacion_id);
CREATE INDEX IF NOT EXISTS as_cuenta ON asientos(cuenta_id);

CREATE TABLE IF NOT EXISTS planes_cuotas (
  operacion_id TEXT PRIMARY KEY REFERENCES operaciones(id) ON DELETE CASCADE,
  tarjeta_id TEXT NOT NULL REFERENCES cuentas(id),
  cuotas INTEGER NOT NULL CHECK (cuotas BETWEEN 2 AND 72),
  importe_cuota INTEGER NOT NULL CHECK (importe_cuota > 0),
  primer_cierre TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS compromisos (
  id TEXT PRIMARY KEY,
  nombre TEXT NOT NULL,
  importe INTEGER NOT NULL CHECK (importe > 0),
  vence TEXT NOT NULL,
  categoria_id TEXT REFERENCES cuentas(id),
  cuenta_pago_id TEXT REFERENCES cuentas(id),
  recurrencia TEXT CHECK (recurrencia IN ('mensual') OR recurrencia IS NULL),
  estado TEXT NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente','pagado')),
  operacion_id TEXT REFERENCES operaciones(id) ON DELETE SET NULL,
  icono TEXT
);
CREATE INDEX IF NOT EXISTS comp_vence ON compromisos(estado, vence);

CREATE TABLE IF NOT EXISTS auditoria (
  id INTEGER PRIMARY KEY,
  cuando TEXT NOT NULL,
  accion TEXT NOT NULL,
  detalle TEXT NOT NULL
);
`;

// v2: bandeja de revisión. Lo cargado por texto o voz, o en "Otros gastos", queda para revisar.
const SQL_V2 = `
ALTER TABLE operaciones ADD COLUMN revisada INTEGER NOT NULL DEFAULT 1;
CREATE INDEX IF NOT EXISTS op_revisada ON operaciones(revisada);
`;

/** Cada migración se aplica una sola vez y en orden; nunca se borran datos. */
const MIGRACIONES: [number, string][] = [[1, SQL_V1], [2, SQL_V2]];

export function migrar(db: BaseDatos): void {
  db.ejecutar('PRAGMA foreign_keys = ON');
  const tieneMeta = db.una<{ n: number }>("SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table' AND name='meta'");
  const actual = tieneMeta && tieneMeta.n > 0
    ? Number(db.una<{ valor: string }>("SELECT valor FROM meta WHERE clave='version_esquema'")?.valor ?? 0)
    : 0;
  if (actual >= VERSION_ESQUEMA) return;
  db.transaccion(() => {
    for (const [version, sql] of MIGRACIONES) {
      if (version <= actual) continue;
      db.ejecutar(sql);
      db.ejecutar("INSERT OR REPLACE INTO meta(clave, valor) VALUES ('version_esquema', ?)", [String(version)]);
    }
  });
}
