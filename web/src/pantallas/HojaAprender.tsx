'use client';
import { useEffect, useState } from 'react';
import { pedir } from '@/lib/base';
import { diaMes } from '@/lib/formato';
import type { Acciones } from '@/worker/base.worker';
import { BOTON, BOTON_2, CAMPO, Hoja, MensajeError } from '@/ui/comunes';

type Propuesta = NonNullable<ReturnType<Acciones['proponerRegla']>>;
type Anterior = ReturnType<Acciones['anterioresQueCoinciden']>[number];

/**
 * Después de corregir la categoría de un movimiento: propone una regla para la próxima vez.
 * Nada se aprende ni se cambia sin que la persona lo confirme.
 */
export function HojaAprender({ operacionId, alCerrar, alCambiar }: { operacionId: string; alCerrar: () => void; alCambiar: (t: string) => void }) {
  const [p, setP] = useState<Propuesta | null>();
  const [clave, setClave] = useState('');
  const [alcance, setAlcance] = useState<'contiene' | 'exacta'>('contiene');
  const [soloCuenta, setSoloCuenta] = useState(false);
  const [reglaId, setReglaId] = useState<string>();
  const [anteriores, setAnteriores] = useState<Anterior[]>([]);
  const [elegidos, setElegidos] = useState<Set<string>>(new Set());
  const [error, setError] = useState('');
  // Meses con presupuesto cuyo avance cambiaría si se aplican los elegidos.
  const [meses, setMeses] = useState<string[]>([]);
  useEffect(() => {
    if (!reglaId || !elegidos.size) { setMeses([]); return; }
    pedir('mesesDePresupuestoAfectados', { reglaId, operacionIds: [...elegidos] }).then(setMeses);
  }, [reglaId, elegidos]);

  useEffect(() => {
    pedir('proponerRegla', { operacionId }).then((r) => {
      // Sin comercio reconocible o con la regla ya creada: no hay nada que preguntar.
      if (!r || r.yaExiste) { alCerrar(); return; }
      setP(r); setClave(r.clave);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- se consulta una sola vez por movimiento
  }, [operacionId]);

  if (!p) return null;

  async function aprender() {
    setError('');
    try {
      const id = await pedir('guardarRegla', { clave, alcance, categoriaId: p!.categoriaId, cuentaId: soloCuenta ? p!.cuentaId : null, origen: 'aprendida' });
      const ant = await pedir('anterioresQueCoinciden', { reglaId: id });
      if (!ant.length) { alCambiar(`Listo: la próxima vez “${clave}” va a ${p!.categoria}`); return; }
      setReglaId(id); setAnteriores(ant);
    } catch (e) { setError((e as Error).message); }
  }

  async function aplicar() {
    const n = await pedir('aplicarReglaAAnteriores', { reglaId: reglaId!, operacionIds: [...elegidos] });
    alCambiar(n ? `Regla creada y aplicada a ${n} ${n === 1 ? 'movimiento anterior' : 'movimientos anteriores'}` : `Listo: la próxima vez “${clave}” va a ${p!.categoria}`);
  }

  if (reglaId) {
    return (
      <Hoja titulo="¿Corregir los anteriores?" alCerrar={() => alCambiar(`Listo: la próxima vez “${clave}” va a ${p.categoria}`)} alEnviar={aplicar}>
        <p className="mb-3 text-sm text-tenue">Estos movimientos anteriores coinciden con “{clave}” pero tienen otra categoría. Elegí cuáles pasar a <b>{p.categoria}</b>; los demás quedan como están.</p>
        <button type="button" className="mb-2 text-sm font-semibold text-positivo" onClick={() => setElegidos(new Set(anteriores.map((a) => a.id)))}>Elegir todos</button>
        <ul className="mb-3 max-h-[40vh] overflow-auto">
          {anteriores.map((a) => (
            <li key={a.id} className="border-b border-linea py-2 last:border-0">
              <label className="flex items-start gap-3">
                <input type="checkbox" className="mt-1 size-5 accent-[var(--color-tinta)]" checked={elegidos.has(a.id)}
                  onChange={(e) => { const s = new Set(elegidos); if (e.target.checked) s.add(a.id); else s.delete(a.id); setElegidos(s); }} />
                <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{a.descripcion || 'Sin detalle'}</span><span className="text-xs text-tenue">{diaMes(a.fecha)} · hoy en {a.categoria}</span></span>
              </label>
            </li>
          ))}
        </ul>
        {meses.length > 0 && (
          <p className="mb-3 rounded-xl bg-suave px-3 py-2 text-xs">Ojo: esto cambia el avance del presupuesto de {meses.map(nombreMes).join(', ')}.</p>
        )}
        <div className="flex gap-2">
          <button className={`${BOTON} flex-1`} disabled={!elegidos.size}>Cambiar {elegidos.size || ''}</button>
          <button type="button" className={BOTON_2} onClick={() => alCambiar(`Listo: la próxima vez “${clave}” va a ${p.categoria}`)}>Dejarlos así</button>
        </div>
      </Hoja>
    );
  }

  return (
    <Hoja titulo="¿Lo recuerdo para la próxima?" alCerrar={alCerrar} alEnviar={aprender}>
      <p className="mb-3 text-sm">Cuando un movimiento diga…</p>
      <input aria-label="Palabra clave" className={`${CAMPO} mb-2`} value={clave} onChange={(e) => setClave(e.target.value)} />
      <div className="mb-3 grid grid-cols-2 gap-1 rounded-xl bg-suave p-1 text-[13px]">
        {([['contiene', 'Que contenga'], ['exacta', 'Exactamente']] as const).map(([v, t]) => (
          <button key={v} type="button" aria-pressed={alcance === v} onClick={() => setAlcance(v)}
            className={`min-h-9 rounded-lg font-semibold ${alcance === v ? 'bg-superficie text-tinta shadow-sm' : 'text-tenue'}`}>{t}</button>
        ))}
      </div>
      <p className="mb-3 text-sm">…ponerlo en <b>{p.categoria}</b>.</p>
      {p.cuenta && (
        <label className="mb-3 flex min-h-11 items-center gap-3 text-sm">
          <input type="checkbox" className="size-5 accent-[var(--color-tinta)]" checked={soloCuenta} onChange={(e) => setSoloCuenta(e.target.checked)} />
          Solo para {p.cuenta}
        </label>
      )}
      <p className="mb-3 text-xs text-tenue">No cambia ningún movimiento anterior sin preguntarte. Podés editar o borrar la regla en Cuentas → Reglas de categorías.</p>
      <MensajeError texto={error} />
      <div className="flex gap-2">
        <button className={`${BOTON} flex-1`}>Sí, siempre</button>
        <button type="button" className={BOTON_2} onClick={alCerrar}>No</button>
      </div>
    </Hoja>
  );
}

const nombreMes = (m: string) => new Intl.DateTimeFormat('es-AR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${m}-01T00:00:00Z`));
