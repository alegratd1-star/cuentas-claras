import type { BaseDatos } from './db';

// Importes SIEMPRE en centavos enteros. Convención de signos de la partida doble:
// débito = positivo, crédito = negativo. La suma de los asientos de cada operación es 0.
export const VERSION_ESQUEMA = 3;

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

/*
 * v3: dólares (moneda por asiento, cotización guardada en cada operación, cotizaciones manuales,
 * operación "cambio"), presupuesto, reglas de categorización, recurrentes descartados y metas.
 *
 * Para sumar "cambio" al CHECK de operaciones.tipo hay que reconstruir la tabla (SQLite no permite
 * modificar un CHECK). Se hace con el procedimiento documentado por SQLite: tabla nueva → copiar →
 * borrar la vieja → renombrar. Debe correr con foreign_keys desactivado (ver migrar), porque si no,
 * borrar la tabla vieja eliminaría en cascada los asientos.
 */
const SQL_V3 = `
CREATE TABLE operaciones_v3 (
  id TEXT PRIMARY KEY,
  fecha TEXT NOT NULL,
  descripcion TEXT NOT NULL DEFAULT '',
  tipo TEXT NOT NULL CHECK (tipo IN ('gasto','ingreso','transferencia','pago_tarjeta','compra_cuotas','ajuste','cambio')),
  origen TEXT NOT NULL DEFAULT 'manual' CHECK (origen IN ('manual','texto','voz','importacion','compromiso','qr')),
  creada_en TEXT NOT NULL,
  revisada INTEGER NOT NULL DEFAULT 1,
  -- Centavos de peso por 1 USD, fijada al registrar. Nunca se recalcula con cotizaciones posteriores.
  cotizacion INTEGER CHECK (cotizacion IS NULL OR cotizacion > 0),
  tipo_cotizacion TEXT CHECK (tipo_cotizacion IS NULL OR tipo_cotizacion IN ('oficial','mep','blue','manual'))
);
INSERT INTO operaciones_v3 (id, fecha, descripcion, tipo, origen, creada_en, revisada)
  SELECT id, fecha, descripcion, tipo, origen, creada_en, revisada FROM operaciones;
DROP TABLE operaciones;
ALTER TABLE operaciones_v3 RENAME TO operaciones;
CREATE INDEX IF NOT EXISTS op_fecha ON operaciones(fecha);
CREATE INDEX IF NOT EXISTS op_revisada ON operaciones(revisada);

ALTER TABLE asientos ADD COLUMN moneda TEXT NOT NULL DEFAULT 'ARS' CHECK (moneda IN ('ARS','USD'));
UPDATE asientos SET moneda = (SELECT c.moneda FROM cuentas c WHERE c.id = asientos.cuenta_id);

ALTER TABLE compromisos ADD COLUMN moneda TEXT NOT NULL DEFAULT 'ARS' CHECK (moneda IN ('ARS','USD'));

CREATE TABLE IF NOT EXISTS cotizaciones (
  fecha TEXT NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('oficial','mep','blue')),
  valor INTEGER NOT NULL CHECK (valor > 0),
  nota TEXT NOT NULL DEFAULT '',
  creada_en TEXT NOT NULL,
  PRIMARY KEY (fecha, tipo)
);

CREATE TABLE IF NOT EXISTS presupuestos (
  categoria_id TEXT NOT NULL REFERENCES cuentas(id),
  mes TEXT NOT NULL,
  monto INTEGER NOT NULL CHECK (monto >= 0),
  acumula INTEGER NOT NULL DEFAULT 0 CHECK (acumula IN (0,1)),
  acumula_negativo INTEGER NOT NULL DEFAULT 0 CHECK (acumula_negativo IN (0,1)),
  PRIMARY KEY (categoria_id, mes)
);

CREATE TABLE IF NOT EXISTS reglas_categoria (
  id TEXT PRIMARY KEY,
  clave TEXT NOT NULL,
  alcance TEXT NOT NULL DEFAULT 'exacta' CHECK (alcance IN ('exacta','contiene')),
  cuenta_id TEXT REFERENCES cuentas(id),
  cuit TEXT,
  categoria_id TEXT NOT NULL REFERENCES cuentas(id),
  origen TEXT NOT NULL DEFAULT 'aprendida' CHECK (origen IN ('aprendida','manual')),
  activa INTEGER NOT NULL DEFAULT 1 CHECK (activa IN (0,1)),
  veces_aplicada INTEGER NOT NULL DEFAULT 0,
  creada_en TEXT NOT NULL,
  actualizada_en TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS reglas_clave ON reglas_categoria(clave);

CREATE TABLE IF NOT EXISTS recurrentes_descartados (
  clave TEXT NOT NULL,
  cuenta_id TEXT NOT NULL,
  descartado_en TEXT NOT NULL,
  PRIMARY KEY (clave, cuenta_id)
);

CREATE TABLE IF NOT EXISTS metas (
  id TEXT PRIMARY KEY,
  nombre TEXT NOT NULL,
  moneda TEXT NOT NULL DEFAULT 'ARS' CHECK (moneda IN ('ARS','USD')),
  objetivo INTEGER NOT NULL CHECK (objetivo > 0),
  fecha_objetivo TEXT,
  icono TEXT,
  creada_en TEXT NOT NULL,
  completada_en TEXT,
  archivada INTEGER NOT NULL DEFAULT 0 CHECK (archivada IN (0,1))
);

CREATE TABLE IF NOT EXISTS meta_aportes (
  id INTEGER PRIMARY KEY,
  meta_id TEXT NOT NULL REFERENCES metas(id) ON DELETE CASCADE,
  fecha TEXT NOT NULL,
  importe INTEGER NOT NULL CHECK (importe <> 0),
  nota TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS aportes_meta ON meta_aportes(meta_id);
`;

/** Cada migración se aplica una sola vez y en orden; nunca se borran datos. */
const MIGRACIONES: [number, string][] = [[1, SQL_V1], [2, SQL_V2], [3, SQL_V3]];

/** Solo para las pruebas: armar una base en una versión vieja y comprobar que migra bien. */
export const __MIGRACIONES_PARA_PRUEBAS = MIGRACIONES;

function versionActual(db: BaseDatos): number {
  const tieneMeta = db.una<{ n: number }>("SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table' AND name='meta'");
  return tieneMeta && tieneMeta.n > 0
    ? Number(db.una<{ valor: string }>("SELECT valor FROM meta WHERE clave='version_esquema'")?.valor ?? 0)
    : 0;
}

export function migrar(db: BaseDatos): void {
  const actual = versionActual(db);
  if (actual >= VERSION_ESQUEMA) { db.ejecutar('PRAGMA foreign_keys = ON'); return; }
  // Las claves foráneas se apagan solo mientras se migra (no se puede cambiar dentro de una transacción).
  db.ejecutar('PRAGMA foreign_keys = OFF');
  try {
    db.transaccion(() => {
      for (const [version, sql] of MIGRACIONES) {
        if (version <= actual) continue;
        db.ejecutar(sql);
        db.ejecutar("INSERT OR REPLACE INTO meta(clave, valor) VALUES ('version_esquema', ?)", [String(version)]);
      }
      // Antes de confirmar: ninguna referencia rota. Si hay, se deshace toda la migración.
      const rotas = db.todas('PRAGMA foreign_key_check');
      if (rotas.length) throw new Error(`La migración dejó ${rotas.length} referencias rotas; no se aplicó`);
    });
  } finally {
    db.ejecutar('PRAGMA foreign_keys = ON');
  }
}
