import type { BaseDatos } from './db';
import { crearCuenta } from './libro';

// Categorías iniciales para monotributistas y dueños de negocio (base del producto Cuentas Claras).
// El usuario puede renombrarlas, archivarlas o sumar las suyas.
export const CATEGORIAS_BASE: { id: string; nombre: string; tipo: 'gasto' | 'ingreso' | 'patrimonio'; icono: string }[] = [
  { id: 'pat-saldo-inicial', nombre: 'Saldos iniciales', tipo: 'patrimonio', icono: '🏁' },
  { id: 'pat-cambio', nombre: 'Cambio de moneda', tipo: 'patrimonio', icono: '💱' },
  { id: 'pat-diferencias', nombre: 'Diferencias de conciliación', tipo: 'patrimonio', icono: '⚖️' },
  { id: 'cat-super', nombre: 'Súper y almacén', tipo: 'gasto', icono: '🛒' },
  { id: 'cat-vivienda', nombre: 'Vivienda', tipo: 'gasto', icono: '🏠' },
  { id: 'cat-servicios', nombre: 'Servicios', tipo: 'gasto', icono: '💡' },
  { id: 'cat-transporte', nombre: 'Transporte', tipo: 'gasto', icono: '⛽' },
  { id: 'cat-salud', nombre: 'Salud', tipo: 'gasto', icono: '💊' },
  { id: 'cat-educacion', nombre: 'Educación', tipo: 'gasto', icono: '📚' },
  { id: 'cat-ocio', nombre: 'Salidas y ocio', tipo: 'gasto', icono: '🎬' },
  { id: 'cat-hogar', nombre: 'Hogar y compras', tipo: 'gasto', icono: '🧊' },
  { id: 'cat-impuestos', nombre: 'Impuestos y monotributo', tipo: 'gasto', icono: '🧾' },
  { id: 'cat-negocio', nombre: 'Gastos del negocio', tipo: 'gasto', icono: '💼' },
  { id: 'cat-otros-gastos', nombre: 'Otros gastos', tipo: 'gasto', icono: '•' },
  { id: 'cat-ventas', nombre: 'Ventas y cobros', tipo: 'ingreso', icono: '💵' },
  { id: 'cat-sueldo', nombre: 'Sueldo', tipo: 'ingreso', icono: '💼' },
  { id: 'cat-otros-ingresos', nombre: 'Otros ingresos', tipo: 'ingreso', icono: '➕' },
];

export function sembrarCategorias(db: BaseDatos): void {
  const existentes = new Set(db.todas<{ id: string }>('SELECT id FROM cuentas').map((c) => c.id));
  db.transaccion(() => {
    for (const c of CATEGORIAS_BASE) {
      if (!existentes.has(c.id)) crearCuenta(db, { id: c.id, nombre: c.nombre, tipo: c.tipo, icono: c.icono });
    }
  });
}
