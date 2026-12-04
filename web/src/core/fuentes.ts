import type { FechaISO } from './fechas';

/*
 * Fuentes de movimientos: el formato común para todo lo que entra a una cuenta desde afuera de la app.
 *
 * Hoy la única fuente es el archivo CSV del banco (ver importar.ts): cada fila se convierte en un
 * MovimientoExterno, se compara contra lo ya cargado para no duplicar y la persona confirma antes de grabar.
 *
 * Una conexión futura con un banco, una billetera o un proveedor de Open Finance tendría que entregar
 * exactamente lo mismo y pasar por el mismo camino (comparar, revisar, confirmar). Reglas fijas:
 * - Se conecta solo por el mecanismo oficial de autorización del banco o proveedor. La app nunca pide
 *   ni guarda usuarios, contraseñas, claves fiscales ni números de tarjeta.
 * - Lo que llega nunca pisa ni borra lo cargado a mano: se suma como propuesta, igual que el CSV.
 * - No se agregan tablas ni campos para conexiones hasta que exista una real (ver ARQUITECTURA.md).
 */

export interface MovimientoExterno {
  fecha: FechaISO;
  descripcion: string;
  /** En centavos y con el signo del libro para esa cuenta: en cuentas, + entra y − sale; en tarjetas, − es consumo. */
  importe: number;
  /** Identificador que da la fuente (si da uno), para reconocer el mismo movimiento si llega dos veces. */
  referencia?: string;
}

export interface FuenteDeMovimientos {
  /** Por ejemplo "Archivo CSV". */
  nombre: string;
  tipo: 'archivo' | 'conexion';
  /** Movimientos de una cuenta propia entre dos fechas. */
  movimientos(cuentaId: string, desde: FechaISO, hasta: FechaISO): Promise<MovimientoExterno[]>;
}
