import type { BaseDatos } from './db';

// Importes SIEMPRE en centavos enteros. Convención de signos de la partida doble:
// débito = positivo, crédito = negativo. La suma de los asientos de cada operación es 0.
export const VERSION_ESQUEMA = 6;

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

/*
 * v4: integridad de datos (auditoría) y tablas del grupo A.
 * - tarjeta_ciclos: días de cierre/vencimiento con vigencia, para que un resumen cerrado no cambie (H-02).
 * - Papelera: anular mueve la operación (y sus asientos y plan de cuotas) en vez de borrarla (H-01).
 * - Referencia de origen de lo importado o escaneado (H-03).
 * - Conciliaciones, avisos descartados, cobros esperados, tipos de meta, condiciones de deudas,
 *   activos valuados y supuestos (inflación) para el grupo A.
 * No reconstruye tablas: solo crea tablas y agrega columnas.
 */
const SQL_V4 = `
CREATE TABLE IF NOT EXISTS tarjeta_ciclos (
  tarjeta_id TEXT NOT NULL REFERENCES cuentas(id),
  desde TEXT NOT NULL,
  cierre_dia INTEGER NOT NULL CHECK (cierre_dia BETWEEN 1 AND 31),
  vencimiento_dia INTEGER NOT NULL CHECK (vencimiento_dia BETWEEN 1 AND 31),
  PRIMARY KEY (tarjeta_id, desde)
);
INSERT OR IGNORE INTO tarjeta_ciclos (tarjeta_id, desde, cierre_dia, vencimiento_dia)
  SELECT id, '0000-01-01', cierre_dia, vencimiento_dia FROM cuentas
   WHERE subtipo = 'tarjeta' AND cierre_dia IS NOT NULL AND vencimiento_dia IS NOT NULL;

CREATE TABLE IF NOT EXISTS operaciones_anuladas (
  id TEXT PRIMARY KEY,
  fecha TEXT NOT NULL,
  descripcion TEXT NOT NULL,
  tipo TEXT NOT NULL,
  origen TEXT NOT NULL,
  creada_en TEXT NOT NULL,
  revisada INTEGER NOT NULL,
  cotizacion INTEGER,
  tipo_cotizacion TEXT,
  ref_tipo TEXT,
  ref_valor TEXT,
  anulada_en TEXT NOT NULL,
  motivo TEXT NOT NULL DEFAULT '',
  compromiso_id TEXT
);
CREATE TABLE IF NOT EXISTS asientos_anulados (
  id INTEGER PRIMARY KEY,
  operacion_id TEXT NOT NULL REFERENCES operaciones_anuladas(id) ON DELETE CASCADE,
  cuenta_id TEXT NOT NULL,
  importe INTEGER NOT NULL,
  moneda TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS planes_cuotas_anulados (
  operacion_id TEXT PRIMARY KEY REFERENCES operaciones_anuladas(id) ON DELETE CASCADE,
  tarjeta_id TEXT NOT NULL,
  cuotas INTEGER NOT NULL,
  importe_cuota INTEGER NOT NULL,
  primer_cierre TEXT NOT NULL
);

ALTER TABLE operaciones ADD COLUMN ref_tipo TEXT CHECK (ref_tipo IS NULL OR ref_tipo IN ('csv','qr'));
ALTER TABLE operaciones ADD COLUMN ref_valor TEXT;
CREATE INDEX IF NOT EXISTS op_ref ON operaciones(ref_tipo, ref_valor);

CREATE TABLE IF NOT EXISTS conciliaciones (
  id TEXT PRIMARY KEY,
  cuenta_id TEXT NOT NULL REFERENCES cuentas(id),
  fecha TEXT NOT NULL,
  saldo_declarado INTEGER NOT NULL,
  saldo_app INTEGER NOT NULL,
  diferencia INTEGER NOT NULL,
  operacion_ajuste_id TEXT,
  creada_en TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS avisos_descartados (
  clave TEXT PRIMARY KEY,
  hasta TEXT,
  descartado_en TEXT NOT NULL
);

ALTER TABLE compromisos ADD COLUMN tipo TEXT NOT NULL DEFAULT 'pago' CHECK (tipo IN ('pago','cobro'));
ALTER TABLE metas ADD COLUMN tipo TEXT NOT NULL DEFAULT 'normal' CHECK (tipo IN ('normal','anual','emergencia'));
ALTER TABLE metas ADD COLUMN renovar INTEGER NOT NULL DEFAULT 0 CHECK (renovar IN (0,1));

CREATE TABLE IF NOT EXISTS deuda_condiciones (
  cuenta_id TEXT NOT NULL REFERENCES cuentas(id),
  desde TEXT NOT NULL,
  tasa_nominal_anual INTEGER NOT NULL CHECK (tasa_nominal_anual >= 0),
  pago_minimo_pct INTEGER CHECK (pago_minimo_pct IS NULL OR pago_minimo_pct BETWEEN 0 AND 10000),
  PRIMARY KEY (cuenta_id, desde)
);

CREATE TABLE IF NOT EXISTS activos_valuados (
  id TEXT PRIMARY KEY,
  nombre TEXT NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('inmueble','vehiculo','inversion','otro')),
  moneda TEXT NOT NULL DEFAULT 'ARS' CHECK (moneda IN ('ARS','USD')),
  archivado INTEGER NOT NULL DEFAULT 0 CHECK (archivado IN (0,1)),
  creado_en TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS valuaciones (
  activo_id TEXT NOT NULL REFERENCES activos_valuados(id) ON DELETE CASCADE,
  fecha TEXT NOT NULL,
  valor INTEGER NOT NULL CHECK (valor >= 0),
  PRIMARY KEY (activo_id, fecha)
);

CREATE TABLE IF NOT EXISTS supuestos (
  clave TEXT NOT NULL,
  desde TEXT NOT NULL,
  valor INTEGER NOT NULL,
  PRIMARY KEY (clave, desde)
);
`;

/** v5 (A5): cuota fija en pesos de un préstamo o deuda, además del pago mínimo como % del saldo (tarjetas). */
const SQL_V5 = `
ALTER TABLE deuda_condiciones ADD COLUMN pago_fijo INTEGER CHECK (pago_fijo IS NULL OR pago_fijo >= 0);
`;

/** v6 (Cuentas): en las cuentas de banco, si es caja de ahorro o cuenta corriente. Es solo informativo. */
const SQL_V6 = `
ALTER TABLE cuentas ADD COLUMN tipo_cuenta TEXT CHECK (tipo_cuenta IN ('caja_ahorro','cuenta_corriente') OR tipo_cuenta IS NULL);
`;

/** Cada migración se aplica una sola vez y en orden; nunca se borran datos. */
const MIGRACIONES: [number, string][] = [[1, SQL_V1], [2, SQL_V2], [3, SQL_V3], [4, SQL_V4], [5, SQL_V5], [6, SQL_V6]];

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
