// Generador determinístico de datos ficticios (misma semilla = mismos datos).
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const CUENTAS = [
  { id: 1, nombre: 'Caja de ahorro Galicia', tipo: 'activo' },
  { id: 2, nombre: 'Mercado Pago', tipo: 'activo' },
  { id: 3, nombre: 'Efectivo', tipo: 'activo' },
  { id: 4, nombre: 'Visa Galicia', tipo: 'pasivo' },
  { id: 5, nombre: 'Mastercard BBVA', tipo: 'pasivo' },
  { id: 10, nombre: 'Súper', tipo: 'gasto' },
  { id: 11, nombre: 'Vivienda', tipo: 'gasto' },
  { id: 12, nombre: 'Transporte', tipo: 'gasto' },
  { id: 13, nombre: 'Salud', tipo: 'gasto' },
  { id: 14, nombre: 'Ocio', tipo: 'gasto' },
  { id: 20, nombre: 'Ventas (monotributo)', tipo: 'ingreso' },
];
const MEDIOS = [1, 2, 3, 4, 5];
const CATS = [10, 11, 12, 13, 14];
const COMERCIOS = ['Coto', 'Disco', 'YPF', 'Farmacity', 'Frávega', 'Carrefour', 'Shell', 'Cine'];

// Fechas entre 2024-01-01 y 2026-11-27.
const INICIO = Date.UTC(2024, 0, 1);
const DIAS = Math.floor((Date.UTC(2026, 10, 27) - INICIO) / 86400000);
export const fechaISO = (ms) => new Date(ms).toISOString().slice(0, 10);

export function generar(n, semilla = 42) {
  const r = mulberry32(semilla);
  const operaciones = [];
  const asientos = [];
  let asientoId = 1;
  for (let i = 1; i <= n; i++) {
    const fecha = fechaISO(INICIO + Math.floor(r() * DIAS) * 86400000);
    const esIngreso = r() < 0.08;
    const importe = esIngreso
      ? 5000000 + Math.floor(r() * 50000000)   // $50.000 a $550.000 en centavos
      : 50000 + Math.floor(r() * 9000000);     // $500 a $90.500
    const medio = MEDIOS[Math.floor(r() * MEDIOS.length)];
    const contra = esIngreso ? 20 : CATS[Math.floor(r() * CATS.length)];
    operaciones.push({
      id: i, fecha, importe, categoria: contra,
      descripcion: esIngreso ? 'Cobro de factura' : COMERCIOS[Math.floor(r() * COMERCIOS.length)],
    });
    // Partida doble: la suma de los asientos de cada operación es 0.
    if (esIngreso) {
      asientos.push({ id: asientoId++, operacionId: i, cuentaId: 1, importe });
      asientos.push({ id: asientoId++, operacionId: i, cuentaId: 20, importe: -importe });
    } else {
      asientos.push({ id: asientoId++, operacionId: i, cuentaId: contra, importe });
      asientos.push({ id: asientoId++, operacionId: i, cuentaId: medio, importe: -importe });
    }
  }
  // 200 búsquedas de conciliación: importe ± $50 y fecha ± 3 días.
  const busquedas = [];
  for (let k = 0; k < 200; k++) {
    const op = operaciones[Math.floor(r() * operaciones.length)];
    const f = Date.parse(op.fecha + 'T00:00:00Z');
    busquedas.push({ min: op.importe - 5000, max: op.importe + 5000, desde: fechaISO(f - 3 * 86400000), hasta: fechaISO(f + 3 * 86400000) });
  }
  return { cuentas: CUENTAS, operaciones, asientos, busquedas };
}

// Operación desbalanceada para probar que la base rechaza y deshace.
export const OP_MALA = {
  operacion: { id: 99999999, fecha: '2026-11-27', importe: 1890000, categoria: 12, descripcion: 'Desbalanceada' },
  asientos: [
    { operacionId: 99999999, cuentaId: 12, importe: 1890000 },
    { operacionId: 99999999, cuentaId: 1, importe: -1800000 },
  ],
};
