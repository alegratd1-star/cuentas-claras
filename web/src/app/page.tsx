'use client';
import { useCallback, useEffect, useState } from 'react';
import { EVENTO_BASE_LISTA, pedir } from '@/lib/base';
import { hoyAR } from '@/lib/formato';
import { BOTON, BOTON_2, Tarjeta, fechaLarga } from '@/ui/comunes';
import { Inicio } from '@/pantallas/Inicio';
import { Movimientos } from '@/pantallas/Movimientos';
import { Vencimientos } from '@/pantallas/Vencimientos';
import { Cuentas } from '@/pantallas/Cuentas';
import { HojaRegistrar } from '@/pantallas/HojaRegistrar';
import { HojaCuenta } from '@/pantallas/HojaCuenta';
import { Monotributo } from '@/pantallas/Monotributo';
import { Asistente } from '@/pantallas/Asistente';
import { Resumen } from '@/pantallas/Resumen';
import { Importar } from '@/pantallas/Importar';
import { Reglas } from '@/pantallas/Reglas';
import { Presupuesto } from '@/pantallas/Presupuesto';
import { Metas } from '@/pantallas/Metas';
import { Calendario } from '@/pantallas/Calendario';
import { Proyeccion } from '@/pantallas/Proyeccion';
import { Deudas } from '@/pantallas/Deudas';
import { Patrimonio } from '@/pantallas/Patrimonio';
import { IconoCuentas, IconoInicio, IconoMas, IconoMovimientos, IconoVencimientos } from '@/ui/iconos';

type Pantalla = 'inicio' | 'movimientos' | 'vencimientos' | 'cuentas' | 'monotributo' | 'asistente' | 'resumen' | 'importar' | 'reglas' | 'presupuesto' | 'metas' | 'calendario' | 'proyeccion' | 'deudas' | 'patrimonio';
const TITULOS: Record<Pantalla, string> = { inicio: 'Tu mes', movimientos: 'Movimientos', vencimientos: 'Vencimientos', cuentas: 'Cuentas', monotributo: 'Monotributo', asistente: 'Preguntar', resumen: 'Resumen del mes', importar: 'Importar movimientos', reglas: 'Reglas de categorías', presupuesto: 'Presupuesto', metas: 'Metas de ahorro', calendario: 'Calendario', proyeccion: 'Proyección del saldo', deudas: 'Plan para salir de deudas', patrimonio: 'Patrimonio' };
const NAV: { p: Pantalla; Icono: () => React.JSX.Element; texto: string }[] = [
  { p: 'inicio', Icono: IconoInicio, texto: 'Inicio' },
  { p: 'movimientos', Icono: IconoMovimientos, texto: 'Movimientos' },
  { p: 'vencimientos', Icono: IconoVencimientos, texto: 'Vencimientos' },
  { p: 'cuentas', Icono: IconoCuentas, texto: 'Cuentas' },
];

export default function App() {
  const [hoy] = useState(hoyAR);
  const [estado, setEstado] = useState<'cargando' | 'vacia' | 'lista' | 'error'>('cargando');
  const [error, setError] = useState('');
  const [pantalla, setPantalla] = useState<Pantalla>('inicio');
  const [version, setVersion] = useState(0);
  const [hoja, setHoja] = useState<'registrar' | 'cuenta'>();
  const [aviso, setAviso] = useState('');
  const [respaldo, setRespaldo] = useState<{ fecha: string; cuentas: number; operaciones: number } | null>(null);

  // Pide al navegador que no borre los datos de la app por falta de espacio (en la app instalada suele concederlo).
  useEffect(() => { navigator.storage?.persist?.().catch(() => {}); }, []);

  const refrescar = useCallback(async () => {
    try {
      const { vacia, respaldo } = await pedir('estado');
      setRespaldo(respaldo);
      setEstado(vacia ? 'vacia' : 'lista');
      setVersion((v) => v + 1);
    } catch (e) {
      const m = (e as Error).message;
      setError(m === 'OTRA_PESTANA' ? 'Cuentas Claras ya está abierta en otra pestaña. Cuando la cierres, esta se activa sola.' : m);
      setEstado('error');
    }
  }, []);

  useEffect(() => {
    refrescar();
    // Si estaba abierta en otra pestaña, esta se activa sola cuando la otra se cierra.
    window.addEventListener(EVENTO_BASE_LISTA, refrescar);
    return () => window.removeEventListener(EVENTO_BASE_LISTA, refrescar);
  }, [refrescar]);

  // La pantalla queda en la dirección (#movimientos) para que recargar o "atrás" no te saque de donde estabas.
  useEffect(() => {
    const leer = () => {
      const h = location.hash.slice(1) as Pantalla;
      setPantalla(h in TITULOS ? h : 'inicio');
    };
    leer();
    window.addEventListener('hashchange', leer);
    return () => window.removeEventListener('hashchange', leer);
  }, []);
  const irA = (p: Pantalla) => { location.hash = p === 'inicio' ? '' : p; setPantalla(p); window.scrollTo(0, 0); };

  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(''), 3500);
    return () => clearTimeout(t);
  }, [aviso]);

  const cambio = (texto: string) => { setHoja(undefined); setAviso(texto); refrescar(); };

  async function empezarDeCero() {
    if (!window.confirm('Se borran TODAS tus cuentas, movimientos y vencimientos de este dispositivo. No se puede deshacer. ¿Seguro?')) return;
    await pedir('reiniciar');
    irA('inicio');
    cambio('Listo: empezás de cero');
  }

  return (
    <div className="mx-auto min-h-screen max-w-[420px] pb-32 print:max-w-none print:pb-0">
      <header className="px-5 pb-1 pt-5 print:hidden">
        <p className="text-[13px] text-tenue">{fechaLarga(hoy)}</p>
        <h1 className="font-serif text-2xl font-semibold text-tinta">{estado === 'lista' ? TITULOS[pantalla] : 'Cuentas Claras'}</h1>
      </header>

      <main className="px-4">
        {estado === 'cargando' && <Tarjeta><p className="animate-pulse text-tenue">Abriendo tus datos…</p></Tarjeta>}
        {estado === 'error' && <Tarjeta><p className="text-alerta">{error}</p></Tarjeta>}
        {estado === 'vacia' && respaldo && (
          <Tarjeta>
            <div className="py-2 text-center">
              <div className="text-3xl">🛟</div>
              <h2 className="mt-1 font-serif text-xl font-semibold text-tinta">Encontramos una copia de tus datos</h2>
              <p className="mt-1 text-sm text-tenue">
                Tus datos no aparecen, pero hay una copia automática del {new Intl.DateTimeFormat('es-AR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(respaldo.fecha))}
                {' '}con {respaldo.cuentas} {respaldo.cuentas === 1 ? 'cuenta' : 'cuentas'} y {respaldo.operaciones} {respaldo.operaciones === 1 ? 'movimiento' : 'movimientos'}.
              </p>
              <button type="button" className={`${BOTON} mt-3 w-full`}
                onClick={async () => {
                  try { await pedir('recuperarRespaldo'); cambio('Recuperamos tus datos'); } catch (e) { setError((e as Error).message); setEstado('error'); }
                }}>
                Recuperar mis datos
              </button>
            </div>
          </Tarjeta>
        )}
        {estado === 'vacia' && (
          <Tarjeta>
            <div className="py-4 text-center">
              <div className="text-4xl">👋</div>
              <h2 className="mt-2 font-serif text-xl font-semibold text-tinta">Empecemos</h2>
              <p className="mt-1 text-sm text-tenue">Cargá tus cuentas, billeteras y tarjetas con lo que tenés hoy. Tus datos se guardan solo en este dispositivo y nunca te vamos a pedir tu clave fiscal ni la de tu banco.</p>
              <button type="button" className={`${BOTON} mt-4 w-full`} onClick={() => setHoja('cuenta')}>Cargar mi primera cuenta</button>
              <button type="button" className={`${BOTON_2} mt-2 w-full`}
                onClick={async () => { await pedir('cargarEjemplo'); cambio('Cargamos datos de ejemplo (ficticios). Podés borrarlos desde Cuentas.'); }}>
                Ver con datos de ejemplo
              </button>
            </div>
          </Tarjeta>
        )}
        {estado === 'lista' && (
          <>
            {pantalla === 'inicio' && <Inicio hoy={hoy} version={version} irA={irA} alCambiar={cambio} />}
            {pantalla === 'movimientos' && <Movimientos version={version} alCambiar={cambio} />}
            {pantalla === 'vencimientos' && <Vencimientos hoy={hoy} version={version} alCambiar={cambio} />}
            {pantalla === 'cuentas' && <Cuentas hoy={hoy} version={version} alAgregar={() => setHoja('cuenta')} alReiniciar={empezarDeCero} alCambiar={cambio} />}
            {pantalla === 'monotributo' && <Monotributo hoy={hoy} version={version} alCambiar={cambio} />}
            {pantalla === 'asistente' && <Asistente hoy={hoy} version={version} />}
            {pantalla === 'resumen' && <Resumen hoy={hoy} />}
            {pantalla === 'importar' && <Importar alCambiar={cambio} />}
            {pantalla === 'reglas' && <Reglas version={version} alCambiar={cambio} />}
            {pantalla === 'presupuesto' && <Presupuesto hoy={hoy} version={version} alCambiar={cambio} />}
            {pantalla === 'metas' && <Metas hoy={hoy} version={version} alCambiar={cambio} />}
            {pantalla === 'calendario' && <Calendario hoy={hoy} version={version} irA={irA} />}
            {pantalla === 'proyeccion' && <Proyeccion hoy={hoy} version={version} alCambiar={cambio} />}
            {pantalla === 'deudas' && <Deudas hoy={hoy} version={version} alCambiar={cambio} />}
            {pantalla === 'patrimonio' && <Patrimonio hoy={hoy} version={version} alCambiar={cambio} />}
          </>
        )}
        <p className="mt-6 px-2 text-center text-[11px] text-tenue print:hidden">Cuentas Claras te ayuda a ordenar tus números. No es asesoramiento contable ni reemplaza a un contador matriculado.</p>
      </main>

      {estado === 'lista' && (
        <nav aria-label="Secciones" className="print:hidden fixed inset-x-0 bottom-0 z-20 mx-auto grid max-w-[420px] grid-cols-5 items-end border-t border-linea bg-superficie px-1 pb-[calc(8px+env(safe-area-inset-bottom))] pt-1.5">
          {NAV.slice(0, 2).map((n) => <BotonNav key={n.p} {...n} activo={pantalla === n.p} alTocar={() => irA(n.p)} />)}
          <div className="flex justify-center">
            {/* Un poco elevado y con un anillo del color de la barra: destaca sin pesar más que el resto. */}
            <button type="button" aria-label="Registrar un movimiento" onClick={() => setHoja('registrar')}
              className="-mt-4 grid size-12 place-items-center rounded-2xl bg-tinta text-papel shadow-md ring-4 ring-superficie"><IconoMas /></button>
          </div>
          {NAV.slice(2).map((n) => <BotonNav key={n.p} {...n} activo={pantalla === n.p} alTocar={() => irA(n.p)} />)}
        </nav>
      )}

      {hoja === 'registrar' && <HojaRegistrar hoy={hoy} alCerrar={() => setHoja(undefined)} alGuardar={cambio} />}
      {hoja === 'cuenta' && <HojaCuenta hoy={hoy} alCerrar={() => setHoja(undefined)} alGuardar={cambio} />}

      <div role="status" className={`fixed inset-x-4 bottom-24 z-40 mx-auto max-w-[388px] rounded-xl bg-tinta px-4 py-3 text-sm text-papel transition ${aviso ? 'opacity-100' : 'pointer-events-none opacity-0'}`}>
        {aviso}
      </div>
    </div>
  );
}

function BotonNav({ Icono, texto, activo, alTocar }: { Icono: () => React.JSX.Element; texto: string; activo: boolean; alTocar: () => void }) {
  return (
    <button type="button" onClick={alTocar} aria-current={activo ? 'page' : undefined}
      className={`flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-semibold ${activo ? 'text-tinta' : 'text-tenue'}`}>
      {/* La sección activa lleva una píldora suave detrás del ícono: se distingue por algo más que el color. */}
      <span className={`grid h-7 w-12 place-items-center rounded-full transition-colors duration-200 motion-reduce:transition-none ${activo ? 'bg-suave' : 'bg-transparent'}`}><Icono /></span>
      {texto}
    </button>
  );
}
