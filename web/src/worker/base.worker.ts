/// <reference lib="webworker" />
// Toda la base vive acá, fuera del hilo de la interfaz. Los datos quedan en el dispositivo (OPFS).
import type sqlite3InitModuleTipo from '@sqlite.org/sqlite-wasm';
import { adaptarOo1, type BaseDatos } from '@/core/db';
import { migrar } from '@/core/esquema';
import { sembrarCategorias } from '@/core/plan-de-cuentas';
import { cargarEjemplo } from '@/core/ejemplo';
import {
  anularOperacion, archivarCuenta, borrarCompromiso, cambiarCategoria, comprobanteYaCargado, crearCompromiso, editarCuenta, ErrorContable, marcarRevisada, pagarCompromiso, papelera, paraRevisar,
  restaurarOperacion, vencimientosQueUsan, registrarCompraEnCuotas, dividirMovimiento, repartoActual, registrarGasto, registrarIngreso, registrarTransferencia,
} from '@/core/libro';
import { altaCuenta, cargarCuotasEnCurso, guardarTipoCuenta, reiniciar, type DatosAlta } from '@/core/alta';
import { compromisosPendientes, disponibleReal, gastosPorCategoria, movimientos, proyeccionCierre, resumenMes, resumenTarjetas, saldosPorCuenta } from '@/core/panel';
import { conciliaciones, conciliarSaldo, saldoAl } from '@/core/conciliacion';
import { avisos, descartarAviso } from '@/core/avisos';
import { historialCuenta, vistaCuentas } from '@/core/cuentas-vista';
import { posibleTransferencia, transferenciaConContraparte, unirComoTransferencia } from '@/core/transferencias';
import { posponerRecordatorioCopia, recordatorioCopia, registrarCopiaDescargada } from '@/core/cuidado';
import { calendarioDelMes } from '@/core/calendario';
import { guardarUmbralSaldoBajo, proyeccionDiaria } from '@/core/proyeccion';
import { CLAVE_INFLACION, guardarSupuesto, simularCuotas, supuestoVigente } from '@/core/conviene';
import { guardarCondiciones, planDeudas } from '@/core/deudas';
import { crearActivo, darDeBajaActivo, evolucionPatrimonio, listarActivos, patrimonioAl, valuarActivo } from '@/core/patrimonio';
import { movimientosCSV } from '@/core/exportar';
import { guardarCategoria, LETRAS, semaforo, type Letra } from '@/core/monotributo';
import { responder } from '@/core/asistente';
import { aportar, archivarMeta, crearMeta, editarMeta, estadoMetas, gastosAnualesDetectados, renovarMetas, sugerenciaFondoEmergencia } from '@/core/metas';
import { estadoPresupuesto, guardarPresupuesto, historialPresupuesto, mesDe, quitarPresupuesto } from '@/core/presupuesto';
import { confirmarRecurrente, descartarRecurrente, detectarRecurrentes } from '@/core/recurrentes';
import { anterioresQueCoinciden, aplicarReglaAAnteriores, borrarRegla, categorizar, editarRegla, guardarRegla, listarReglas, mesesDePresupuestoAfectados, proponerRegla } from '@/core/reglas';
import { aPesos, borrarCotizacion, cotizacionVigente, guardarCotizacion, guardarTipoPreferido, listarCotizaciones, NOMBRE_DOLAR, TIPOS_DOLAR, tipoPreferido, type TipoDolar } from '@/core/cotizaciones';
import type { TipoCotizacion } from '@/core/libro';
import { detectarColumnas, importarFilas, leerCSV, posiblesDuplicados, proponerImportacion, type Columnas, type FilaAImportar } from '@/core/importar';
import { sumarDias, type FechaISO } from '@/core/fechas';

const ARCHIVO = '/cuentas-claras.sqlite3';
/** Días que mira la alerta de saldo bajo de Inicio. */
const DIAS_ALERTA = 30;

type Sqlite3 = Awaited<ReturnType<typeof sqlite3InitModuleTipo>>;
type Pool = Awaited<ReturnType<Sqlite3['installOpfsSAHPoolVfs']>>;
type DbCruda = InstanceType<Pool['OpfsSAHPoolDb']>;

let db: BaseDatos | undefined;
let cruda: DbCruda | undefined;
let pool: Pool | undefined;
let abriendo: Promise<BaseDatos> | undefined;

// Varios pedidos pueden llegar juntos al arrancar: todos esperan la MISMA apertura.
function abrir(): Promise<BaseDatos> {
  abriendo ??= abrirUnaVez().catch((e) => { abriendo = undefined; throw e; });
  return abriendo;
}

async function abrirUnaVez(): Promise<BaseDatos> {
  if (db) return db;
  // SQLite se sirve desde /public (ver scripts/copiar-sqlite.mjs) y se carga sin pasar por el empaquetador.
  const url = '/sqlite-wasm/index.mjs';
  const mod = (await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ url)) as { default: typeof sqlite3InitModuleTipo };
  const sqlite3 = await mod.default();
  // OPFS permite una sola conexión. Al recargar, la página anterior tarda un instante en soltarla:
  // se reintenta unos segundos antes de concluir que hay otra pestaña abierta.
  for (let intento = 0; ; intento++) {
    try {
      pool = await sqlite3.installOpfsSAHPoolVfs({ name: 'cuentas-claras' });
      break;
    } catch (e) {
      if (intento >= 12) {
        console.warn('No se pudo abrir la base local', e);
        throw new Error('OTRA_PESTANA');
      }
      await new Promise((r) => setTimeout(r, 250 * Math.min(intento + 1, 4)));
    }
  }
  const b = conectar();
  programarRespaldo(); // copia al abrir, por si todavía no había ninguna
  return b;
}

function conectar(): BaseDatos {
  cruda = new pool!.OpfsSAHPoolDb(ARCHIVO);
  db = adaptarOo1(cruda as never);
  migrar(db);
  sembrarCategorias(db);
  return db;
}

/** Reemplaza la base por una copia de seguridad. Si la copia no sirve, vuelve a la que había. */
async function restaurar(bytes: Uint8Array): Promise<boolean> {
  const cabecera = new TextDecoder().decode(bytes.slice(0, 15));
  if (cabecera !== 'SQLite format 3') throw new Error('Ese archivo no es una copia de seguridad de Cuentas Claras');
  const anterior = pool!.exportFile(ARCHIVO);
  const probar = async (datos: Uint8Array) => {
    cruda?.close();
    await pool!.importDb(ARCHIVO, datos);
    const b = conectar();
    const ok = b.una<{ n: number }>("SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name IN ('operaciones','asientos','cuentas')")!.n === 3;
    if (!ok) throw new Error('Ese archivo no es una copia de seguridad de Cuentas Claras');
    const suma = b.una<{ s: number | null }>('SELECT SUM(importe) AS s FROM asientos')?.s ?? 0;
    if (suma !== 0) throw new Error('La copia está dañada: los asientos no cuadran');
  };
  try {
    await probar(bytes);
    return true;
  } catch (e) {
    await probar(anterior);
    throw e;
  }
}

type Item = { id: string; nombre: string; icono: string | null; subtipo: string | null; moneda?: 'ARS' | 'USD' };
export type CompromisoPendiente = {
  id: string; nombre: string; importe: number; vence: string; icono: string | null;
  recurrencia: string | null; categoria_id: string | null; cuenta_pago_id: string | null; moneda: 'ARS' | 'USD'; tipo: 'pago' | 'cobro';
};

/*
 * Copia automática: después de cada cambio se guarda una copia completa de la base en otro archivo
 * del almacenamiento del navegador, fuera del pool de SQLite. Si alguna vez la base aparece vacía
 * y la copia tiene datos, la app ofrece recuperarlos. Nunca se pisa una copia con datos por una base vacía.
 */
const RESPALDO = 'respaldo-automatico.sqlite3';
const RESPALDO_META = 'respaldo-automatico.json';
interface MetaRespaldo { fecha: string; cuentas: number; operaciones: number }
let temporizador: ReturnType<typeof setTimeout> | undefined;

async function escribirArchivo(nombre: string, datos: Uint8Array) {
  const raiz = await navigator.storage.getDirectory();
  const h = await (await raiz.getFileHandle(nombre, { create: true })).createSyncAccessHandle();
  try { h.truncate(0); h.write(datos, { at: 0 }); h.flush(); } finally { h.close(); }
}

async function leerArchivo(nombre: string): Promise<Uint8Array | null> {
  try {
    const raiz = await navigator.storage.getDirectory();
    return new Uint8Array(await (await (await raiz.getFileHandle(nombre)).getFile()).arrayBuffer());
  } catch { return null; }
}

async function borrarRespaldo() {
  const raiz = await navigator.storage.getDirectory();
  for (const n of [RESPALDO, RESPALDO_META]) await raiz.removeEntry(n).catch(() => {});
}

/** A6: los gastos anuales cuya fecha pasó se renuevan al abrir Inicio o Metas; si cambió algo, se guarda la copia. */
function renovarAnuales(b: BaseDatos, hoy: FechaISO) {
  if (renovarMetas(b, hoy) > 0) programarRespaldo();
}

function programarRespaldo() {
  clearTimeout(temporizador);
  temporizador = setTimeout(async () => {
    try {
      const b = db!;
      const cuentas = b.una<{ n: number }>("SELECT COUNT(*) AS n FROM cuentas WHERE tipo IN ('activo','pasivo')")!.n;
      const operaciones = b.una<{ n: number }>('SELECT COUNT(*) AS n FROM operaciones')!.n;
      if (cuentas === 0) return; // una base vacía nunca reemplaza una copia con datos
      await escribirArchivo(RESPALDO, pool!.exportFile(ARCHIVO));
      const meta: MetaRespaldo = { fecha: new Date().toISOString(), cuentas, operaciones };
      await escribirArchivo(RESPALDO_META, new TextEncoder().encode(JSON.stringify(meta)));
    } catch (e) { console.warn('No se pudo guardar la copia automática', e); }
  }, 1500);
}

/** Acciones que cambian datos: después de cada una se programa la copia automática. */
const MUTANTES = new Set([
  'cargarEjemplo', 'altaCuenta', 'editarCuenta', 'archivarCuenta', 'cargarCuotasEnCurso', 'registrarGasto', 'registrarIngreso',
  'registrarTransferencia', 'registrarCompraEnCuotas', 'anularOperacion', 'crearCompromiso', 'pagarCompromiso', 'borrarCompromiso',
  'guardarCategoriaMonotributo', 'marcarRevisada', 'cambiarCategoria', 'importarBase', 'recuperarRespaldo', 'importarFilas',
  'guardarCotizacion', 'borrarCotizacion', 'guardarTipoPreferido',
  'guardarRegla', 'editarRegla', 'borrarRegla', 'aplicarReglaAAnteriores', 'confirmarRecurrente', 'descartarRecurrente', 'guardarPresupuesto', 'quitarPresupuesto', 'crearMeta', 'editarMeta', 'archivarMeta', 'aportar',
  'restaurarOperacion', 'dividirMovimiento', 'conciliarSaldo', 'descartarAviso', 'guardarUmbralSaldoBajo', 'guardarInflacion', 'guardarCondiciones', 'crearActivo', 'valuarActivo', 'darDeBajaActivo',
  'guardarTipoCuenta', 'transferenciaConContraparte', 'unirTransferencia',
]);

/** Equivalente informativo de los dólares, con la cotización preferida vigente hoy (nunca entra al disponible). */
function dolarHoy(b: BaseDatos, hoy: FechaISO) {
  const tipo = tipoPreferido(b);
  const c = cotizacionVigente(b, tipo, hoy);
  const total = disponibleReal(b, hoy, hoy).dolares.totalSaldos;
  return { tipo, nombre: NOMBRE_DOLAR[tipo], cotizacion: c, equivalente: c ? aPesos(total, c.valor) : null };
}

const acciones = {
  cargarEjemplo(b: BaseDatos) {
    b.transaccion(() => cargarEjemplo(b));
    return true;
  },
  panel(b: BaseDatos, p: { hoy: FechaISO; dias: number }) {
    const horizonte = sumarDias(p.hoy, p.dias);
    const mesDesde = p.hoy.slice(0, 8) + '01';
    renovarAnuales(b, p.hoy);
    return {
      disponible: disponibleReal(b, p.hoy, horizonte),
      tarjetas: resumenTarjetas(b, p.hoy),
      gastosMes: gastosPorCategoria(b, mesDesde, p.hoy),
      proximos: compromisosPendientes(b).slice(0, 5),
      saldos: saldosPorCuenta(b, p.hoy),
      monotributo: semaforo(b, p.hoy),
      proyeccion: proyeccionCierre(b, p.hoy),
      porRevisar: paraRevisar(b).length,
      dolar: dolarHoy(b, p.hoy),
      presupuesto: estadoPresupuesto(b, mesDe(p.hoy)),
      metas: estadoMetas(b, p.hoy),
      avisos: avisos(b, p.hoy),
      copia: recordatorioCopia(b, p.hoy),
      saldoBajo: (({ primerDiaBajo, umbral, gastoDiario }) => ({ primerDiaBajo, umbral, gastoDiario }))(proyeccionDiaria(b, p.hoy, DIAS_ALERTA)),
    };
  },
  catalogo(b: BaseDatos) {
    // Cuentas en pesos primero; las de dólares llevan su moneda para que la pantalla pida la cotización.
    const cuentas = b.todas<Item>("SELECT id, nombre, icono, subtipo, moneda FROM cuentas WHERE tipo IN ('activo','pasivo') AND archivada = 0 ORDER BY tipo, moneda, nombre");
    return {
      categoriasGasto: b.todas<Item>("SELECT id, nombre, icono, subtipo FROM cuentas WHERE tipo = 'gasto' AND archivada = 0 ORDER BY nombre"),
      categoriasIngreso: b.todas<Item>("SELECT id, nombre, icono, subtipo FROM cuentas WHERE tipo = 'ingreso' AND archivada = 0 ORDER BY nombre"),
      medios: cuentas,
      liquidas: cuentas.filter((c) => c.subtipo !== 'tarjeta'),
      tarjetas: cuentas.filter((c) => c.subtipo === 'tarjeta' && c.moneda === 'ARS'),
    };
  },
  /** Saldos de cada cuenta; en tarjetas, la deuda total (con cuotas futuras). Incluye las archivadas. */
  /** Cuentas como tarjetas, con el panel consolidado (pesos y dólares por separado). */
  vistaCuentas(b: BaseDatos, p: { hoy: FechaISO }) {
    const archivadas = b.todas<{ id: string; nombre: string; subtipo: string | null; icono: string | null }>(
      "SELECT id, nombre, subtipo, icono FROM cuentas WHERE tipo IN ('activo','pasivo') AND archivada = 1 ORDER BY nombre");
    return { ...vistaCuentas(b, p.hoy), archivadas };
  },
  historialCuenta(b: BaseDatos, p: { cuentaId: string; hoy: FechaISO }) {
    return historialCuenta(b, p.cuentaId, p.hoy);
  },
  guardarTipoCuenta(b: BaseDatos, p: { id: string; tipo: 'caja_ahorro' | 'cuenta_corriente' | null }) {
    guardarTipoCuenta(b, p.id, p.tipo);
    return true;
  },
  posibleTransferencia(b: BaseDatos, p: { tipo: 'gasto' | 'ingreso'; cuentaId: string; importe: number; fecha: FechaISO }) {
    return posibleTransferencia(b, p);
  },
  transferenciaConContraparte(b: BaseDatos, p: { contraparteId: string; tipo: 'gasto' | 'ingreso'; cuentaId: string; importe: number; fecha: FechaISO; descripcion?: string }) {
    return transferenciaConContraparte(b, p.contraparteId, p);
  },
  unirTransferencia(b: BaseDatos, p: { gastoId: string; ingresoId: string }) {
    return unirComoTransferencia(b, p.gastoId, p.ingresoId);
  },
  movimientos(b: BaseDatos, p: { limite?: number }) {
    return movimientos(b, p?.limite ?? 200);
  },
  compromisos(b: BaseDatos) {
    return b.todas<CompromisoPendiente>(
      "SELECT id, nombre, importe, vence, icono, recurrencia, categoria_id, cuenta_pago_id, moneda, tipo FROM compromisos WHERE estado = 'pendiente' ORDER BY vence");
  },
  altaCuenta(b: BaseDatos, p: { datos: DatosAlta; hoy: FechaISO }) {
    return altaCuenta(b, p.datos, p.hoy);
  },
  editarCuenta(b: BaseDatos, p: { id: string; nombre: string; cierre_dia: number | null; vencimiento_dia: number | null; hoy?: FechaISO }) {
    editarCuenta(b, p.id, p, p.hoy);
    return true;
  },
  archivarCuenta(b: BaseDatos, p: { id: string; archivar: boolean; reasignarA?: string }) {
    archivarCuenta(b, p.id, p.archivar, p.reasignarA);
    return true;
  },
  vencimientosQueUsan(b: BaseDatos, p: { id: string }) {
    return vencimientosQueUsan(b, p.id);
  },
  cargarCuotasEnCurso(b: BaseDatos, p: { datos: Parameters<typeof cargarCuotasEnCurso>[1]; hoy: FechaISO }) {
    return cargarCuotasEnCurso(b, p.datos, p.hoy);
  },
  registrarGasto(b: BaseDatos, p: Parameters<typeof registrarGasto>[1]) {
    return registrarGasto(b, p);
  },
  registrarIngreso(b: BaseDatos, p: Parameters<typeof registrarIngreso>[1]) {
    return registrarIngreso(b, p);
  },
  registrarTransferencia(b: BaseDatos, p: Parameters<typeof registrarTransferencia>[1]) {
    return registrarTransferencia(b, p);
  },
  registrarCompraEnCuotas(b: BaseDatos, p: Parameters<typeof registrarCompraEnCuotas>[1]) {
    return registrarCompraEnCuotas(b, p);
  },
  anularOperacion(b: BaseDatos, p: { id: string; motivo?: string }) {
    anularOperacion(b, p.id, p.motivo ?? '');
    return true;
  },
  patrimonio(b: BaseDatos, p: { hoy: FechaISO }) {
    return { actual: patrimonioAl(b, p.hoy), evolucion: evolucionPatrimonio(b, p.hoy, 12), activos: listarActivos(b, p.hoy) };
  },
  crearActivo(b: BaseDatos, p: Parameters<typeof crearActivo>[1]) {
    return crearActivo(b, p);
  },
  valuarActivo(b: BaseDatos, p: { id: string; fecha: FechaISO; valor: number }) {
    valuarActivo(b, p.id, p.fecha, p.valor);
    return true;
  },
  darDeBajaActivo(b: BaseDatos, p: { id: string; fecha: FechaISO }) {
    darDeBajaActivo(b, p.id, p.fecha);
    return true;
  },
  planDeudas(b: BaseDatos, p: { hoy: FechaISO; presupuesto: number; estrategia: 'avalancha' | 'bola' }) {
    return planDeudas(b, p.hoy, p);
  },
  guardarCondiciones(b: BaseDatos, p: Parameters<typeof guardarCondiciones>[1]) {
    guardarCondiciones(b, p);
    return true;
  },
  simularCuotas(b: BaseDatos, p: { datos: Parameters<typeof simularCuotas>[1]; hoy: FechaISO }) {
    return simularCuotas(b, p.datos, p.hoy);
  },
  inflacionEstimada(b: BaseDatos, p: { hoy: FechaISO }) {
    return supuestoVigente(b, CLAVE_INFLACION, p.hoy);
  },
  guardarInflacion(b: BaseDatos, p: { valor: number; hoy: FechaISO }) {
    guardarSupuesto(b, CLAVE_INFLACION, p.valor, p.hoy);
    return true;
  },
  proyeccion(b: BaseDatos, p: { hoy: FechaISO; dias: number }) {
    return proyeccionDiaria(b, p.hoy, p.dias);
  },
  guardarUmbralSaldoBajo(b: BaseDatos, p: { centavos: number }) {
    guardarUmbralSaldoBajo(b, p.centavos);
    return true;
  },
  calendario(b: BaseDatos, p: { anio: number; mes: number; hoy: FechaISO }) {
    return calendarioDelMes(b, p.anio, p.mes, p.hoy);
  },
  descartarAviso(b: BaseDatos, p: { clave: string; hasta?: FechaISO | null }) {
    descartarAviso(b, p.clave, p.hasta ?? null);
    return true;
  },
  restaurarOperacion(b: BaseDatos, p: { id: string }) {
    restaurarOperacion(b, p.id);
    return true;
  },
  papelera(b: BaseDatos) {
    return papelera(b);
  },
  comprobanteYaCargado(b: BaseDatos, p: { ref: string }) {
    return comprobanteYaCargado(b, p.ref);
  },
  crearCompromiso(b: BaseDatos, p: Parameters<typeof crearCompromiso>[1]) {
    return crearCompromiso(b, p);
  },
  pagarCompromiso(b: BaseDatos, p: { id: string; fecha: FechaISO; cuentaId: string; importe?: number; cotizacion?: number | null; tipoCotizacion?: TipoCotizacion | null }) {
    return pagarCompromiso(b, p.id, { fecha: p.fecha, cuentaId: p.cuentaId, importe: p.importe, cotizacion: p.cotizacion, tipoCotizacion: p.tipoCotizacion });
  },
  borrarCompromiso(b: BaseDatos, p: { id: string }) {
    borrarCompromiso(b, p.id);
    return true;
  },
  /** Lee un CSV, detecta columnas (o usa las elegidas) y concilia cada fila con lo ya cargado. */
  proponerImportacion(b: BaseDatos, p: { texto: string; cuentaId: string; columnas?: Columnas; encabezado?: number }) {
    const filas = leerCSV(p.texto);
    const detectado = detectarColumnas(filas);
    const encabezado = p.encabezado ?? detectado.encabezado;
    const columnas = p.columnas ?? detectado.columnas;
    const categorias = b.todas<{ id: string; nombre: string }>("SELECT id, nombre FROM cuentas WHERE tipo = 'gasto'");
    return {
      encabezados: filas[encabezado] ?? [],
      encabezado,
      columnas,
      totalFilas: Math.max(0, filas.length - encabezado - 1),
      propuesta: columnas ? proponerImportacion(b, filas, encabezado, columnas, p.cuentaId, categorias) : [],
    };
  },
  importarFilas(b: BaseDatos, p: { cuentaId: string; filas: FilaAImportar[]; cotizacion?: { valor: number; tipo: TipoCotizacion } }) {
    return importarFilas(b, p.cuentaId, p.filas, p.cotizacion);
  },
  posiblesDuplicados(b: BaseDatos, p: { importe: number; fecha: FechaISO }) {
    return posiblesDuplicados(b, p.importe, p.fecha);
  },
  cotizaciones(b: BaseDatos, p: { hoy: FechaISO }) {
    return { lista: listarCotizaciones(b), preferido: tipoPreferido(b), vigentes: TIPOS_DOLAR.map((t) => cotizacionVigente(b, t, p.hoy)) };
  },
  /** Cotización sugerida para registrar algo en dólares en esa fecha (la del tipo preferido). */
  cotizacionSugerida(b: BaseDatos, p: { fecha: FechaISO }) {
    const tipo = tipoPreferido(b);
    return { tipo, cotizacion: cotizacionVigente(b, tipo, p.fecha) };
  },
  guardarCotizacion(b: BaseDatos, p: Parameters<typeof guardarCotizacion>[1]) {
    guardarCotizacion(b, p);
    return true;
  },
  borrarCotizacion(b: BaseDatos, p: { fecha: FechaISO; tipo: TipoDolar }) {
    borrarCotizacion(b, p.fecha, p.tipo);
    return true;
  },
  guardarTipoPreferido(b: BaseDatos, p: { tipo: TipoDolar }) {
    guardarTipoPreferido(b, p.tipo);
    return true;
  },
  categorizar(b: BaseDatos, p: Parameters<typeof categorizar>[1]) {
    return categorizar(b, p);
  },
  proponerRegla(b: BaseDatos, p: { operacionId: string }) {
    return proponerRegla(b, p.operacionId);
  },
  guardarRegla(b: BaseDatos, p: Parameters<typeof guardarRegla>[1]) {
    return guardarRegla(b, p);
  },
  editarRegla(b: BaseDatos, p: { id: string; clave?: string; alcance?: 'exacta' | 'contiene'; categoriaId?: string; activa?: boolean }) {
    editarRegla(b, p.id, p);
    return true;
  },
  borrarRegla(b: BaseDatos, p: { id: string }) {
    borrarRegla(b, p.id);
    return true;
  },
  listarReglas(b: BaseDatos) {
    return listarReglas(b);
  },
  anterioresQueCoinciden(b: BaseDatos, p: { reglaId: string }) {
    return anterioresQueCoinciden(b, p.reglaId);
  },
  mesesDePresupuestoAfectados(b: BaseDatos, p: { reglaId: string; operacionIds: string[] }) {
    return mesesDePresupuestoAfectados(b, p.reglaId, p.operacionIds);
  },
  aplicarReglaAAnteriores(b: BaseDatos, p: { reglaId: string; operacionIds: string[] }) {
    return aplicarReglaAAnteriores(b, p.reglaId, p.operacionIds);
  },
  recurrentes(b: BaseDatos, p: { hoy: FechaISO }) {
    return detectarRecurrentes(b, p.hoy);
  },
  confirmarRecurrente(b: BaseDatos, p: { hoy: FechaISO; clave: string; cuentaId: string; nombre?: string; importe?: number; vence?: FechaISO }) {
    return confirmarRecurrente(b, p.hoy, p.clave, p.cuentaId, { nombre: p.nombre, importe: p.importe, vence: p.vence });
  },
  descartarRecurrente(b: BaseDatos, p: { clave: string; cuentaId: string }) {
    descartarRecurrente(b, p.clave, p.cuentaId);
    return true;
  },
  presupuesto(b: BaseDatos, p: { mes: string }) {
    return { ...estadoPresupuesto(b, p.mes), historial: historialPresupuesto(b, p.mes, 6) };
  },
  guardarPresupuesto(b: BaseDatos, p: Parameters<typeof guardarPresupuesto>[1]) {
    guardarPresupuesto(b, p);
    return true;
  },
  quitarPresupuesto(b: BaseDatos, p: { categoriaId: string; mes: string }) {
    quitarPresupuesto(b, p.categoriaId, p.mes);
    return true;
  },
  metas(b: BaseDatos, p: { hoy: FechaISO; archivadas?: boolean }) {
    renovarAnuales(b, p.hoy);
    return estadoMetas(b, p.hoy, p.archivadas);
  },
  crearMeta(b: BaseDatos, p: Parameters<typeof crearMeta>[1]) {
    return crearMeta(b, p);
  },
  sugerenciaFondoEmergencia(b: BaseDatos, p: { meses: number }) {
    return sugerenciaFondoEmergencia(b, p.meses);
  },
  gastosAnualesDetectados(b: BaseDatos, p: { hoy: FechaISO }) {
    return gastosAnualesDetectados(b, p.hoy);
  },
  editarMeta(b: BaseDatos, p: { id: string; nombre?: string; objetivo?: number; fechaObjetivo?: FechaISO | null; renovar?: boolean }) {
    editarMeta(b, p.id, p);
    return true;
  },
  archivarMeta(b: BaseDatos, p: { id: string; archivar: boolean }) {
    archivarMeta(b, p.id, p.archivar);
    return true;
  },
  aportar(b: BaseDatos, p: { metaId: string; fecha: FechaISO; importe: number; nota?: string }) {
    aportar(b, p.metaId, p);
    return true;
  },
  paraRevisar(b: BaseDatos) {
    return paraRevisar(b);
  },
  marcarRevisada(b: BaseDatos, p: { id: string }) {
    marcarRevisada(b, p.id);
    return true;
  },
  cambiarCategoria(b: BaseDatos, p: { id: string; categoriaId: string }) {
    cambiarCategoria(b, p.id, p.categoriaId);
    return true;
  },
  repartoActual(b: BaseDatos, p: { id: string }) {
    return repartoActual(b, p.id);
  },
  dividirMovimiento(b: BaseDatos, p: { id: string; partes: { categoriaId: string; importe: number }[] }) {
    dividirMovimiento(b, p.id, p.partes);
    return true;
  },
  saldoAl(b: BaseDatos, p: { cuentaId: string; fecha: FechaISO }) {
    return saldoAl(b, p.cuentaId, p.fecha);
  },
  conciliarSaldo(b: BaseDatos, p: { cuentaId: string; fecha: FechaISO; saldoDeclarado: number }) {
    return conciliarSaldo(b, p);
  },
  conciliaciones(b: BaseDatos, p: { cuentaId: string }) {
    return conciliaciones(b, p.cuentaId);
  },
  resumenMes(b: BaseDatos, p: { desde: FechaISO; hasta: FechaISO }) {
    return { ...resumenMes(b, p.desde, p.hasta), monotributo: semaforo(b, p.hasta), proximos: compromisosPendientes(b).slice(0, 8) };
  },
  monotributo(b: BaseDatos, p: { hoy: FechaISO }) {
    return { ...semaforo(b, p.hoy), letras: LETRAS };
  },
  guardarCategoriaMonotributo(b: BaseDatos, p: { letra: Letra | null }) {
    guardarCategoria(b, p.letra);
    return true;
  },
  preguntar(b: BaseDatos, p: { pregunta: string; hoy: FechaISO }) {
    return responder(b, p.pregunta, p.hoy);
  },
  exportarCSV(b: BaseDatos, p: { desde: FechaISO; hasta: FechaISO }) {
    return movimientosCSV(b, p.desde, p.hasta);
  },
  exportarBase() {
    return pool!.exportFile(ARCHIVO);
  },
  /** La pantalla avisa que la copia se descargó: el recordatorio de Inicio se reinicia. */
  copiaDescargada(b: BaseDatos, p: { hoy: FechaISO }) {
    registrarCopiaDescargada(b, p.hoy);
    return true;
  },
  posponerCopia(b: BaseDatos, p: { hoy: FechaISO }) {
    posponerRecordatorioCopia(b, p.hoy);
    return true;
  },
};

/** Acciones asíncronas: reemplazan la base entera. */
const accionesAsync = {
  /** ¿Hay datos? Si la base está vacía, avisa si existe una copia automática con datos para recuperar. */
  async estado(b: BaseDatos) {
    const n = b.una<{ n: number }>("SELECT COUNT(*) AS n FROM cuentas WHERE tipo IN ('activo','pasivo')")!.n;
    if (n > 0) return { vacia: false, respaldo: null };
    const meta = await leerArchivo(RESPALDO_META);
    const respaldo = meta ? (JSON.parse(new TextDecoder().decode(meta)) as MetaRespaldo) : null;
    return { vacia: true, respaldo: respaldo && respaldo.cuentas > 0 ? respaldo : null };
  },
  async recuperarRespaldo() {
    const bytes = await leerArchivo(RESPALDO);
    if (!bytes) throw new Error('No hay copia automática para recuperar');
    return restaurar(bytes);
  },
  importarBase(_b: BaseDatos, p: { bytes: Uint8Array }) {
    return restaurar(p.bytes);
  },
  /** Empezar de cero es deliberado: también se borra la copia automática para no ofrecer recuperarla. */
  async reiniciar(b: BaseDatos) {
    clearTimeout(temporizador);
    reiniciar(b);
    await borrarRespaldo();
    return true;
  },
};

export type Acciones = typeof acciones & typeof accionesAsync;

self.onmessage = async (e: MessageEvent<{ id: number; accion: keyof Acciones; params?: unknown }>) => {
  const { id, accion, params } = e.data;
  try {
    await abrir();
    const b = db!; // siempre la conexión actual (restaurar una copia la reemplaza)
    const fn = ({ ...acciones, ...accionesAsync })[accion] as (b: BaseDatos, p?: unknown) => unknown;
    const res = await fn(b, params);
    if (MUTANTES.has(accion)) programarRespaldo();
    self.postMessage({ id, ok: true, res });
  } catch (err) {
    const mensaje = err instanceof Error ? err.message : String(err);
    const zod = err && typeof err === 'object' && 'issues' in err ? (err as { issues: { message: string }[] }).issues[0]?.message : undefined;
    self.postMessage({ id, ok: false, error: zod ?? mensaje, contable: err instanceof ErrorContable });
  }
};
