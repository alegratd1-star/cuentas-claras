import { z } from 'zod';
import type { BaseDatos } from './db';
import { esFechaISO, type FechaISO } from './fechas';
import { auditar, ErrorContable, obtenerCuenta } from './libro';
import { proyeccionDiaria } from './proyeccion';
import { calendarioTarjeta, resumen } from './tarjetas';

/*
 * A7 · ¿Me conviene en cuotas? Simula sin grabar nada: compara pagar de contado hoy con pagar en cuotas
 * con la tarjeta, usando la inflación mensual que estima la persona (nunca se inventa una).
 *
 * - Valor de hoy de las cuotas: cada cuota se descuenta por la inflación desde hoy hasta el día en que vence su resumen.
 * - Costo implícito: la tasa mensual que iguala las cuotas con el contado. Es el punto de equilibrio:
 *   si la inflación esperada es mayor, las cuotas valen menos hoy que el contado.
 * - Impacto en cada resumen y en la proyección del saldo (A1).
 * Es una cuenta con los números de la persona, no un consejo financiero.
 */

export const CLAVE_INFLACION = 'inflacion_mensual';
const DIAS_POR_MES = 30.4375;

/* ---------- Supuestos que carga la persona (con vigencia) ---------- */

/** Valor vigente a una fecha. La inflación se guarda en centésimas de punto: 250 = 2,50 % mensual. */
export function supuestoVigente(db: BaseDatos, clave: string, fecha: FechaISO): number | null {
  return db.una<{ valor: number }>('SELECT valor FROM supuestos WHERE clave = ? AND desde <= ? ORDER BY desde DESC LIMIT 1', [clave, fecha])?.valor ?? null;
}

export function guardarSupuesto(db: BaseDatos, clave: string, valor: number, desde: FechaISO): void {
  if (clave !== CLAVE_INFLACION) throw new ErrorContable('Supuesto desconocido');
  if (!Number.isInteger(valor) || valor < 0 || valor > 10000) throw new ErrorContable('La inflación mensual va de 0 % a 100 %');
  if (!esFechaISO(desde)) throw new ErrorContable('Fecha inválida');
  db.ejecutar('INSERT OR REPLACE INTO supuestos(clave, desde, valor) VALUES (?,?,?)', [clave, desde, valor]);
  auditar(db, 'guardar_supuesto', { clave, valor, desde });
}

/* ---------- Simulación ---------- */

const esquema = z.object({
  contado: z.number().int().positive('Escribí el precio de contado'),
  cuotas: z.number().int().min(2, 'Las cuotas van de 2 a 72').max(72, 'Las cuotas van de 2 a 72'),
  importeCuota: z.number().int().positive('Escribí el valor de cada cuota'),
  tarjetaId: z.string().min(1, 'Elegí una tarjeta'),
  fecha: z.string().refine(esFechaISO, 'Fecha inválida'),
  /** Inflación mensual esperada en centésimas de punto (250 = 2,50 %); null si la persona no cargó ninguna. */
  inflacion: z.number().int().min(0).max(10000).nullable(),
});

export interface CuotaSimulada {
  numero: number; cierre: FechaISO; vence: FechaISO; importe: number;
  /** Lo que ya trae ese resumen sin esta compra, y con ella. */
  resumenAntes: number; resumenDespues: number;
  /** Valor de hoy de la cuota con la inflación estimada (null sin inflación). */
  valorHoy: number | null;
}

export type Resultado = 'cuotas' | 'contado' | 'igual' | 'depende';

export interface Simulacion {
  totalCuotas: number;
  /** Total en cuotas − contado (positivo = recargo; negativo = descuento por pagar en cuotas). */
  recargo: number;
  recargoPorcentaje: number;
  /** Tasa mensual implícita en % con 2 decimales; null si las cuotas no tienen recargo. */
  costoImplicitoMensual: number | null;
  inflacion: number | null;
  valorHoyCuotas: number | null;
  /** Contado − valor de hoy de las cuotas (positivo = en cuotas pagás menos en valor de hoy). */
  ahorroEnCuotas: number | null;
  resultado: Resultado;
  plan: CuotaSimulada[];
  proyeccion: {
    dias: number;
    contado: { primerDiaBajo: { fecha: FechaISO; saldo: number } | null; minimo: number };
    cuotas: { primerDiaBajo: { fecha: FechaISO; saldo: number } | null; minimo: number };
    umbral: number;
  };
}

const meses = (desde: FechaISO, hasta: FechaISO) => Math.max(0, (Date.parse(hasta) - Date.parse(desde)) / 86_400_000) / DIAS_POR_MES;
const valorHoy = (importe: number, tasa: number, m: number) => importe / Math.pow(1 + tasa, m);

/** Tasa mensual r tal que el valor de hoy de las cuotas a esa tasa es igual al contado (bisección). */
function tasaImplicita(contado: number, flujos: { importe: number; m: number }[]): number {
  const vp = (r: number) => flujos.reduce((s, f) => s + valorHoy(f.importe, r, f.m), 0);
  let lo = 0, hi = 1;
  while (vp(hi) > contado && hi < 64) hi *= 2;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if (vp(mid) > contado) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

export function simularCuotas(db: BaseDatos, datos: z.input<typeof esquema>, hoy: FechaISO): Simulacion {
  const p = esquema.parse(datos);
  const tarjeta = obtenerCuenta(db, p.tarjetaId);
  if (tarjeta.subtipo !== 'tarjeta') throw new ErrorContable('Las cuotas se simulan sobre una tarjeta de crédito');
  const cal = calendarioTarjeta(db, p.tarjetaId);
  const primerCierre = cal.cierreParaFecha(p.fecha);
  const tasa = p.inflacion === null ? null : p.inflacion / 10000;

  // Lo que ya trae cada resumen: lo acumulado a su cierre menos lo acumulado al cierre anterior.
  const acumulado = (cierre: FechaISO) => resumen(db, p.tarjetaId, cierre, hoy).importe;
  const plan: CuotaSimulada[] = [];
  for (let k = 0; k < p.cuotas; k++) {
    const cierre = cal.cierreN(primerCierre, k);
    const vence = cal.vencimiento(cierre);
    const antes = Math.max(0, acumulado(cierre) - acumulado(cal.cierreN(primerCierre, k - 1)));
    plan.push({
      numero: k + 1, cierre, vence, importe: p.importeCuota, resumenAntes: antes, resumenDespues: antes + p.importeCuota,
      valorHoy: tasa === null ? null : Math.round(valorHoy(p.importeCuota, tasa, meses(hoy, vence))),
    });
  }

  const totalCuotas = p.importeCuota * p.cuotas;
  const recargo = totalCuotas - p.contado;
  const flujos = plan.map((c) => ({ importe: c.importe, m: meses(hoy, c.vence) }));
  const costo = recargo > 0 ? Math.round(tasaImplicita(p.contado, flujos) * 10000) / 100 : null;
  const valorHoyCuotas = tasa === null ? null : Math.round(flujos.reduce((s, f) => s + valorHoy(f.importe, tasa, f.m), 0));
  const ahorro = valorHoyCuotas === null ? null : p.contado - valorHoyCuotas;

  let resultado: Resultado;
  if (ahorro !== null) {
    // Diferencias menores al 0,5 % del precio se consideran iguales (los redondeos de fechas no deberían decidir).
    resultado = Math.abs(ahorro) <= p.contado * 0.005 ? 'igual' : ahorro > 0 ? 'cuotas' : 'contado';
  } else {
    resultado = recargo < 0 ? 'cuotas' : recargo === 0 ? 'igual' : 'depende';
  }

  // Proyección del saldo (A1) con cada opción: contado sale hoy de tus cuentas; las cuotas, en cada resumen.
  const ultimo = plan[plan.length - 1].vence;
  const dias = Math.min(400, Math.max(30, Math.round((Date.parse(ultimo) - Date.parse(hoy)) / 86_400_000)));
  const conContado = proyeccionDiaria(db, hoy, dias, { extras: [{ fecha: hoy, importe: -p.contado, titulo: 'Compra de contado', tipo: 'pago' }] });
  const conCuotas = proyeccionDiaria(db, hoy, dias, { extras: plan.map((c) => ({ fecha: c.vence, importe: -c.importe, titulo: `Cuota ${c.numero}/${p.cuotas}`, tipo: 'resumen' as const })) });

  return {
    totalCuotas, recargo, recargoPorcentaje: Math.round((recargo / p.contado) * 1000) / 10, costoImplicitoMensual: costo,
    inflacion: p.inflacion, valorHoyCuotas, ahorroEnCuotas: ahorro, resultado, plan,
    proyeccion: {
      dias, umbral: conContado.umbral,
      contado: { primerDiaBajo: conContado.primerDiaBajo, minimo: conContado.minimo.saldo },
      cuotas: { primerDiaBajo: conCuotas.primerDiaBajo, minimo: conCuotas.minimo.saldo },
    },
  };
}

