import type { BaseDatos } from './db';
import { sumarDias, type FechaISO } from './fechas';
import { anularOperacion, auditar, ErrorContable, registrarTransferencia, type Moneda } from './libro';

/*
 * Transferencias mal cargadas. Una transferencia entre cuentas propias es UN movimiento (sale de una, entra en la
 * otra), así que la app nunca la duplica. El error posible es cargarla como un gasto en una cuenta y un ingreso
 * en otra: eso infla gastos e ingresos. Acá se detectan esos pares y se pueden unir en una transferencia.
 * Unir no borra nada: los dos movimientos van a la papelera (se pueden restaurar) y los saldos quedan iguales.
 */

/** Días de diferencia aceptados entre la salida y la entrada (una transferencia puede acreditarse al día siguiente). */
export const DIAS_TRANSFERENCIA = 2;
/** Solo se revisa lo reciente. */
export const DIAS_RECIENTES_TRANSFERENCIA = 35;

export interface LadoTransferencia { id: string; fecha: FechaISO; descripcion: string; cuentaId: string; cuenta: string; categoria: string }

export interface TransferenciaPartida {
  clave: string;
  importe: number;
  moneda: Moneda;
  salida: LadoTransferencia;
  entrada: LadoTransferencia;
}

interface Simple extends LadoTransferencia { tipo: 'gasto' | 'ingreso'; importe: number; moneda: Moneda }

/**
 * Gastos e ingresos "simples": un solo asiento en una cuenta propia de dinero y uno en una categoría
 * (sin dividir, sin cuotas y sin venir de un vencimiento pagado).
 */
function simples(db: BaseDatos, desde: FechaISO, hasta: FechaISO): Simple[] {
  return db.todas<Simple>(
    `SELECT o.id, o.fecha, o.descripcion, o.tipo, ABS(ac.importe) AS importe, ac.moneda,
            c.id AS cuentaId, c.nombre AS cuenta, k.nombre AS categoria
       FROM operaciones o
       JOIN asientos ac ON ac.operacion_id = o.id JOIN cuentas c ON c.id = ac.cuenta_id AND c.tipo = 'activo'
       JOIN asientos ak ON ak.operacion_id = o.id JOIN cuentas k ON k.id = ak.cuenta_id AND k.tipo IN ('gasto','ingreso')
      WHERE o.tipo IN ('gasto','ingreso') AND o.origen <> 'compromiso' AND o.fecha BETWEEN ? AND ?
        AND (SELECT COUNT(*) FROM asientos x WHERE x.operacion_id = o.id) = 2
        AND ((o.tipo = 'gasto' AND ac.importe < 0) OR (o.tipo = 'ingreso' AND ac.importe > 0))
      ORDER BY o.fecha, o.creada_en`, [desde, hasta]);
}

const lado = (m: Simple): LadoTransferencia => ({ id: m.id, fecha: m.fecha, descripcion: m.descripcion, cuentaId: m.cuentaId, cuenta: m.cuenta, categoria: m.categoria });
const dias = (a: FechaISO, b: FechaISO) => Math.abs(Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000));

/** Un gasto en una cuenta y un ingreso por el mismo importe en otra cuenta propia, con hasta 2 días de diferencia. */
export function transferenciasPartidas(db: BaseDatos, hoy: FechaISO): TransferenciaPartida[] {
  const lista = simples(db, sumarDias(hoy, -DIAS_RECIENTES_TRANSFERENCIA - DIAS_TRANSFERENCIA), hoy);
  const gastos = lista.filter((m) => m.tipo === 'gasto');
  const ingresos = lista.filter((m) => m.tipo === 'ingreso');
  const usados = new Set<string>();
  const out: TransferenciaPartida[] = [];
  for (const g of gastos) {
    if (dias(g.fecha, hoy) > DIAS_RECIENTES_TRANSFERENCIA) continue;
    const par = ingresos
      .filter((i) => !usados.has(i.id) && i.cuentaId !== g.cuentaId && i.moneda === g.moneda && i.importe === g.importe && dias(i.fecha, g.fecha) <= DIAS_TRANSFERENCIA)
      .sort((a, b) => dias(a.fecha, g.fecha) - dias(b.fecha, g.fecha))[0];
    if (!par) continue;
    usados.add(par.id);
    out.push({ clave: `transferencia|${g.id}|${par.id}`, importe: g.importe, moneda: g.moneda, salida: lado(g), entrada: lado(par) });
  }
  return out;
}

/**
 * Antes de grabar un gasto o un ingreso: ¿hay del otro lado un movimiento que lo completa como transferencia?
 * Devuelve el movimiento que coincide (o null). Lo usa la hoja de registrar para preguntar antes de guardar.
 */
export function posibleTransferencia(db: BaseDatos, p: { tipo: 'gasto' | 'ingreso'; cuentaId: string; importe: number; fecha: FechaISO }): LadoTransferencia | null {
  const otro = p.tipo === 'gasto' ? 'ingreso' : 'gasto';
  const moneda = db.una<{ moneda: Moneda }>('SELECT moneda FROM cuentas WHERE id = ?', [p.cuentaId])?.moneda;
  if (!moneda) return null;
  const m = simples(db, sumarDias(p.fecha, -DIAS_TRANSFERENCIA), sumarDias(p.fecha, DIAS_TRANSFERENCIA))
    .filter((x) => x.tipo === otro && x.cuentaId !== p.cuentaId && x.moneda === moneda && x.importe === p.importe)
    .sort((a, b) => dias(a.fecha, p.fecha) - dias(b.fecha, p.fecha))[0];
  return m ? lado(m) : null;
}

/**
 * Al registrar: en vez de grabar el gasto (o ingreso) nuevo, se graba la transferencia completa y la contraparte
 * que ya estaba cargada va a la papelera. Mismo resultado que guardar y después unir, sin el paso intermedio.
 */
export function transferenciaConContraparte(db: BaseDatos, contraparteId: string, p: { tipo: 'gasto' | 'ingreso'; cuentaId: string; importe: number; fecha: FechaISO; descripcion?: string }): string {
  let nueva = '';
  db.transaccion(() => {
    const otro = p.tipo === 'gasto' ? 'ingreso' : 'gasto';
    const c = simples(db, '0000-01-01', '9999-12-31').find((m) => m.id === contraparteId && m.tipo === otro);
    if (!c) throw new ErrorContable('El otro movimiento ya no está (¿se anuló o se dividió?)');
    if (c.cuentaId === p.cuentaId || c.importe !== p.importe) throw new ErrorContable('Solo se completa con un movimiento del mismo importe en otra cuenta');
    anularOperacion(db, c.id, 'Reemplazado por una transferencia entre cuentas');
    const [desdeId, haciaId] = p.tipo === 'gasto' ? [p.cuentaId, c.cuentaId] : [c.cuentaId, p.cuentaId];
    nueva = registrarTransferencia(db, { fecha: p.tipo === 'gasto' ? p.fecha : c.fecha, importe: p.importe, desdeId, haciaId, descripcion: p.descripcion || c.descripcion });
    auditar(db, 'transferencia_con_contraparte', { contraparteId, transferencia: nueva });
  });
  return nueva;
}

/**
 * Une un gasto y un ingreso en una sola transferencia de la cuenta del gasto a la del ingreso, con la fecha del gasto.
 * Los dos originales van a la papelera. Los saldos de las cuentas no cambian; gastos e ingresos dejan de estar inflados.
 */
export function unirComoTransferencia(db: BaseDatos, gastoId: string, ingresoId: string): string {
  let nueva = '';
  db.transaccion(() => {
    const par = simples(db, '0000-01-01', '9999-12-31');
    const g = par.find((m) => m.id === gastoId && m.tipo === 'gasto');
    const i = par.find((m) => m.id === ingresoId && m.tipo === 'ingreso');
    if (!g || !i) throw new ErrorContable('Esos movimientos ya no se pueden unir (¿se anularon o se dividieron?)');
    if (g.cuentaId === i.cuentaId || g.moneda !== i.moneda || g.importe !== i.importe) throw new ErrorContable('Solo se unen una salida y una entrada del mismo importe y moneda, en cuentas distintas');
    anularOperacion(db, g.id, 'Unido en una transferencia entre cuentas');
    anularOperacion(db, i.id, 'Unido en una transferencia entre cuentas');
    nueva = registrarTransferencia(db, { fecha: g.fecha, importe: g.importe, desdeId: g.cuentaId, haciaId: i.cuentaId, descripcion: g.descripcion || i.descripcion });
    auditar(db, 'unir_transferencia', { gastoId, ingresoId, transferencia: nueva });
  });
  return nueva;
}
