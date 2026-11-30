'use client';
import { useCallback, useEffect, useState } from 'react';
import { pedir } from '@/lib/base';
import { aCentavos, diaMes, dinero, diasHasta, hoyAR } from '@/lib/formato';
import type { Acciones } from '@/worker/base.worker';

type Panel = ReturnType<Acciones['panel']>;
type Catalogo = ReturnType<Acciones['catalogo']>;
const DIAS_HORIZONTE = 14;

export default function Inicio() {
  const [hoy] = useState(hoyAR);
  const [estado, setEstado] = useState<'cargando' | 'vacia' | 'lista' | 'error'>('cargando');
  const [error, setError] = useState('');
  const [panel, setPanel] = useState<Panel>();
  const [registrar, setRegistrar] = useState(false);
  const [aviso, setAviso] = useState('');

  const refrescar = useCallback(async () => {
    try {
      const { vacia } = await pedir('estado');
      if (vacia) { setEstado('vacia'); return; }
      setPanel(await pedir('panel', { hoy, dias: DIAS_HORIZONTE }));
      setEstado('lista');
    } catch (e) {
      const m = (e as Error).message;
      setError(m === 'OTRA_PESTANA' ? 'Cuentas Claras ya está abierta en otra pestaña. Cerrala y recargá esta.' : m);
      setEstado('error');
    }
  }, [hoy]);

  useEffect(() => { refrescar(); }, [refrescar]);

  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(''), 3500);
    return () => clearTimeout(t);
  }, [aviso]);

  return (
    <div className="mx-auto min-h-screen max-w-[420px] pb-28">
      <header className="px-5 pb-1 pt-5">
        <p className="text-[13px] text-tenue">{fechaLarga(hoy)}</p>
        <h1 className="font-serif text-2xl font-semibold text-tinta">Tu mes</h1>
      </header>

      <main className="px-4">
        {estado === 'cargando' && <Tarjeta><p className="animate-pulse text-tenue">Abriendo tus datos…</p></Tarjeta>}
        {estado === 'error' && <Tarjeta><p className="text-alerta">{error}</p></Tarjeta>}
        {estado === 'vacia' && (
          <Tarjeta>
            <div className="py-4 text-center">
              <div className="text-4xl">👋</div>
              <h2 className="mt-2 font-serif text-xl font-semibold text-tinta">Empecemos</h2>
              <p className="mt-1 text-sm text-tenue">Tus datos se guardan solo en este dispositivo. Nunca te vamos a pedir tu clave fiscal ni la de tu banco.</p>
              <button className="mt-4 min-h-11 rounded-xl bg-tinta px-4 font-semibold text-papel"
                onClick={async () => { await pedir('cargarEjemplo'); setAviso('Cargamos datos de ejemplo (ficticios)'); refrescar(); }}>
                Ver con datos de ejemplo
              </button>
              <p className="mt-3 text-xs text-tenue">La carga de tus propias cuentas llega en el próximo paso.</p>
            </div>
          </Tarjeta>
        )}
        {estado === 'lista' && panel && <Contenido panel={panel} hoy={hoy} />}
      </main>

      {estado === 'lista' && (
        <nav className="fixed inset-x-0 bottom-0 z-20 mx-auto flex max-w-[420px] justify-center border-t border-linea bg-superficie pb-[calc(10px+env(safe-area-inset-bottom))] pt-2.5">
          <button aria-label="Registrar un gasto" onClick={() => setRegistrar(true)}
            className="flex min-h-12 items-center gap-2 rounded-2xl bg-tinta px-6 font-semibold text-papel shadow-lg">
            <span className="text-xl leading-none">＋</span> Registrar gasto
          </button>
        </nav>
      )}

      {registrar && (
        <HojaRegistrar hoy={hoy} alCerrar={() => setRegistrar(false)}
          alGuardar={(texto) => { setRegistrar(false); setAviso(texto); refrescar(); }} />
      )}

      <div role="status" className={`fixed inset-x-4 bottom-24 z-40 mx-auto max-w-[388px] rounded-xl bg-tinta px-4 py-3 text-sm text-papel transition ${aviso ? 'opacity-100' : 'pointer-events-none opacity-0'}`}>
        {aviso}
      </div>
    </div>
  );
}

function Contenido({ panel, hoy }: { panel: Panel; hoy: string }) {
  const d = panel.disponible;
  const maxCat = Math.max(1, ...panel.gastosMes.map((c) => c.total));
  const vencimientos = [
    ...d.compromisos.map((c) => ({ clave: c.id, icono: c.icono ?? '📅', nombre: c.nombre, detalle: c.recurrencia ? 'Todos los meses' : 'Única vez', vence: c.vence, importe: c.importe })),
    ...panel.proximos.filter((c) => !d.compromisos.some((x) => x.id === c.id))
      .map((c) => ({ clave: c.id, icono: c.icono ?? '📅', nombre: c.nombre, detalle: c.recurrencia ? 'Todos los meses' : 'Única vez', vence: c.vence, importe: c.importe })),
    ...d.tarjetas.map((t) => ({ clave: t.tarjetaId, icono: '💳', nombre: `Resumen ${t.nombre}`, detalle: `Cerró el ${diaMes(t.cierre)}`, vence: t.vence, importe: t.importe })),
  ].sort((a, b) => a.vence.localeCompare(b.vence)).slice(0, 5);

  return (
    <>
      <Tarjeta>
        <p className="text-sm text-tenue">Disponible real</p>
        <p className={`num my-1 font-serif text-[40px] font-semibold leading-tight ${d.disponible < 0 ? 'text-alerta' : 'text-tinta'}`}>{dinero(d.disponible)}</p>
        <p className="text-[13px] text-tenue">después de pagar lo que vence hasta el {diaMes(d.horizonte)}</p>
        <dl className="num mt-3 grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 border-t border-dashed border-linea pt-3 text-sm">
          <dt>Saldos en tus cuentas</dt><dd className="text-right">{dinero(d.totalSaldos)}</dd>
          {d.compromisos.map((c) => (<Fila key={c.id} izq={`− ${c.nombre} (${diaMes(c.vence)})`} der={dinero(-c.importe)} />))}
          {d.tarjetas.map((t) => (<Fila key={t.tarjetaId} izq={`− Resumen ${t.nombre} (${diaMes(t.vence)})`} der={dinero(-t.importe)} />))}
          <dt className="font-bold text-tinta">Disponible real</dt><dd className="text-right font-bold text-tinta">{dinero(d.disponible)}</dd>
        </dl>
      </Tarjeta>

      <Tarjeta titulo="Próximos vencimientos">
        {vencimientos.length === 0 && <p className="text-sm text-tenue">No tenés vencimientos cargados.</p>}
        {vencimientos.map((v) => {
          const dias = diasHasta(hoy, v.vence);
          const tono = dias < 0 ? 'bg-alerta-suave text-alerta' : dias <= 5 ? 'bg-atencion-suave text-atencion' : 'bg-suave text-tinta';
          return (
            <div key={v.clave + v.vence} className="flex items-center gap-3 border-b border-linea py-2.5 last:border-0">
              <Icono>{v.icono}</Icono>
              <div className="min-w-0 flex-1"><p className="truncate font-semibold">{v.nombre}</p><p className="text-[12.5px] text-tenue">{v.detalle}</p></div>
              <div className="text-right">
                <p className="num font-semibold">{dinero(v.importe)}</p>
                <span className={`inline-block rounded-full px-2 py-0.5 text-[11.5px] font-semibold ${tono}`}>
                  {dias < 0 ? `⚠ Venció hace ${-dias} ${-dias === 1 ? 'día' : 'días'}` : dias === 0 ? '⏰ Vence hoy' : dias === 1 ? '⏰ Vence mañana' : `${dias <= 5 ? '⏰ ' : ''}Vence en ${dias} días`}
                </span>
              </div>
            </div>
          );
        })}
      </Tarjeta>

      <Tarjeta titulo="Tarjetas">
        <div className="flex items-center gap-3">
          <Icono>💳</Icono>
          <div className="flex-1"><p className="font-semibold">Deuda total en tarjetas</p><p className="text-[12.5px] text-tenue">incluye {panel.tarjetas.cuotasFuturas.length} cuotas que todavía no entraron en un resumen</p></div>
          <p className="num font-semibold">{dinero(panel.tarjetas.deuda)}</p>
        </div>
      </Tarjeta>

      <Tarjeta titulo={`Gastos de ${new Intl.DateTimeFormat('es-AR', { month: 'long', timeZone: 'UTC' }).format(new Date(hoy + 'T00:00:00Z'))}`}>
        {panel.gastosMes.length === 0 && <p className="text-sm text-tenue">Todavía no registraste gastos este mes.</p>}
        {panel.gastosMes.map((c) => (
          <div key={c.id} className="grid grid-cols-[130px_1fr_auto] items-center gap-2.5 py-1.5 text-sm">
            <span className="truncate">{c.icono} {c.nombre}</span>
            <div className="h-2 overflow-hidden rounded-full bg-linea"><i className="block h-full rounded-full bg-tinta" style={{ width: `${(c.total / maxCat) * 100}%` }} /></div>
            <span className="num">{dinero(c.total)}</span>
          </div>
        ))}
      </Tarjeta>
    </>
  );
}

function HojaRegistrar({ hoy, alCerrar, alGuardar }: { hoy: string; alCerrar: () => void; alGuardar: (texto: string) => void }) {
  const [catalogo, setCatalogo] = useState<Catalogo>();
  const [importe, setImporte] = useState('');
  const [categoriaId, setCategoriaId] = useState('');
  const [cuentaId, setCuentaId] = useState('');
  const [fecha, setFecha] = useState(hoy);
  const [descripcion, setDescripcion] = useState('');
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    pedir('catalogo').then((c) => {
      setCatalogo(c);
      setCategoriaId(String(c.categoriasGasto[0]?.id ?? ''));
      setCuentaId(String(c.medios[0]?.id ?? ''));
    });
  }, []);

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    const centavos = aCentavos(importe);
    if (!centavos) { setError('Escribí un importe válido, por ejemplo 18.900'); return; }
    setGuardando(true);
    try {
      await pedir('registrarGasto', { fecha, importe: centavos, categoriaId, cuentaId, descripcion });
      alGuardar(`Gasto guardado: ${dinero(centavos)}`);
    } catch (err) {
      setError((err as Error).message);
      setGuardando(false);
    }
  }

  const campo = 'w-full rounded-xl border border-linea bg-superficie px-3 py-3 text-base';
  return (
    <>
      <div className="fixed inset-0 z-30 bg-black/45" onClick={alCerrar} />
      <form role="dialog" aria-label="Registrar gasto" onSubmit={guardar}
        className="fixed inset-x-0 bottom-0 z-31 mx-auto max-h-[88vh] max-w-[420px] overflow-auto rounded-t-3xl bg-papel px-5 pb-8 pt-3">
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-linea" />
        <h2 className="mb-3 font-serif text-[22px] font-semibold text-tinta">Registrar gasto</h2>
        <label className="mb-3 block text-sm">Importe
          <input className={`${campo} num mt-1 text-2xl`} inputMode="decimal" placeholder="$ 0" autoFocus value={importe} onChange={(e) => setImporte(e.target.value)} />
        </label>
        <label className="mb-3 block text-sm">Categoría
          <select className={`${campo} mt-1`} value={categoriaId} onChange={(e) => setCategoriaId(e.target.value)}>
            {catalogo?.categoriasGasto.map((c) => <option key={String(c.id)} value={String(c.id)}>{String(c.icono ?? '')} {String(c.nombre)}</option>)}
          </select>
        </label>
        <label className="mb-3 block text-sm">Con qué pagaste
          <select className={`${campo} mt-1`} value={cuentaId} onChange={(e) => setCuentaId(e.target.value)}>
            {catalogo?.medios.map((c) => <option key={String(c.id)} value={String(c.id)}>{String(c.nombre)}</option>)}
          </select>
        </label>
        <div className="mb-3 grid grid-cols-2 gap-3">
          <label className="block text-sm">Fecha<input type="date" className={`${campo} mt-1`} value={fecha} max={hoy} onChange={(e) => setFecha(e.target.value)} /></label>
          <label className="block text-sm">Detalle<input className={`${campo} mt-1`} placeholder="Ej.: YPF" value={descripcion} onChange={(e) => setDescripcion(e.target.value)} /></label>
        </div>
        {error && <p className="mb-3 rounded-xl bg-alerta-suave px-3 py-2 text-sm text-alerta">{error}</p>}
        <div className="flex gap-2">
          <button disabled={guardando} className="min-h-11 flex-1 rounded-xl bg-tinta font-semibold text-papel disabled:opacity-60">{guardando ? 'Guardando…' : 'Guardar'}</button>
          <button type="button" onClick={alCerrar} className="min-h-11 rounded-xl border border-linea bg-superficie px-4 font-semibold">Cancelar</button>
        </div>
      </form>
    </>
  );
}

function Tarjeta({ titulo, children }: { titulo?: string; children: React.ReactNode }) {
  return (
    <section className="my-3 rounded-[18px] border border-linea bg-superficie p-4 shadow-[0_1px_2px_rgba(20,52,43,.06),0_4px_14px_rgba(20,52,43,.06)]">
      {titulo && <h2 className="mb-2.5 text-[13px] font-semibold uppercase tracking-wide text-tenue first-letter:uppercase">{titulo}</h2>}
      {children}
    </section>
  );
}

function Fila({ izq, der }: { izq: string; der: string }) {
  return (<><dt className="text-tenue">{izq}</dt><dd className="text-right text-tenue">{der}</dd></>);
}

function Icono({ children }: { children: React.ReactNode }) {
  return <div className="grid size-[38px] flex-none place-items-center rounded-xl bg-suave text-lg">{children}</div>;
}

function fechaLarga(f: string) {
  return new Intl.DateTimeFormat('es-AR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(f + 'T00:00:00Z'));
}
