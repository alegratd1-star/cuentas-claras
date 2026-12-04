'use client';
import { useCallback, useEffect, useState } from 'react';
import { pedir } from '@/lib/base';
import type { Acciones } from '@/worker/base.worker';
import { BOTON, CAMPO, Cargando, Hoja, MensajeError, Selector, Tarjeta, useCatalogo } from '@/ui/comunes';

type Regla = ReturnType<Acciones['listarReglas']>[number];

/** Reglas de categorización: ver, editar, desactivar, borrar y agregar a mano. */
export function Reglas({ version, alCambiar }: { version: number; alCambiar: (t: string) => void }) {
  const [lista, setLista] = useState<Regla[]>();
  const [nueva, setNueva] = useState(false);
  const catalogo = useCatalogo();
  const cargar = useCallback(() => pedir('listarReglas').then(setLista), []);
  useEffect(() => { cargar(); }, [cargar, version]);
  if (!lista || !catalogo) return <Cargando />;

  const opciones = (r: Regla) => (r.tipo_cat === 'ingreso' ? catalogo.categoriasIngreso : catalogo.categoriasGasto);

  return (
    <>
      <p className="mt-2 px-1 text-sm text-tenue">La app aprende estas reglas cuando corregís una categoría y le decís “Sí, siempre”. Se usan al escribir, dictar, escanear facturas e importar. Cambiar una regla no modifica movimientos ya cargados.</p>
      <Tarjeta titulo={`Reglas · ${lista.length}`} accion={<button type="button" onClick={() => setNueva(true)} className="text-sm font-semibold text-positivo">＋ Agregar</button>}>
        {lista.length === 0 && <p className="text-sm text-tenue">Todavía no hay reglas. Corregí la categoría de un movimiento y la app te va a ofrecer recordarla.</p>}
        {lista.map((r) => (
          <div key={r.id} className={`border-b border-linea py-2.5 last:border-0 ${r.activa ? '' : 'opacity-50'}`}>
            <div className="flex items-baseline justify-between gap-2">
              <p className="min-w-0 truncate font-semibold">{r.cuit ? `CUIT ${r.cuit}` : `“${r.clave}”`}</p>
              <span className="text-[11px] text-tenue">{r.alcance === 'exacta' ? 'exacta' : 'contiene'}{r.cuenta ? ` · solo ${r.cuenta}` : ''}{r.origen === 'aprendida' ? ' · aprendida' : ''}</span>
            </div>
            <div className="mt-1.5 flex items-center gap-2">
              <select aria-label={`Categoría de la regla ${r.clave}`} className={`${CAMPO} flex-1 py-1.5 text-sm`} value={r.categoria_id}
                onChange={async (e) => { await pedir('editarRegla', { id: r.id, categoriaId: e.target.value }); alCambiar('Regla actualizada'); }}>
                {opciones(r).map((c) => <option key={c.id} value={c.id}>{c.icono ? `${c.icono} ` : ''}{c.nombre}</option>)}
              </select>
              <button type="button" className="min-h-9 rounded-lg border border-linea px-2 text-xs font-semibold"
                onClick={async () => { await pedir('editarRegla', { id: r.id, activa: !r.activa }); alCambiar(r.activa ? 'Regla pausada' : 'Regla activada'); }}>
                {r.activa ? 'Pausar' : 'Activar'}
              </button>
              <button type="button" aria-label={`Borrar regla ${r.clave}`} className="min-h-9 rounded-lg border border-linea px-2 text-xs font-semibold text-alerta"
                onClick={async () => { if (!window.confirm(`¿Borrar la regla “${r.clave}”? Los movimientos ya cargados no cambian.`)) return; await pedir('borrarRegla', { id: r.id }); alCambiar('Regla borrada'); }}>
                Borrar
              </button>
            </div>
          </div>
        ))}
      </Tarjeta>
      {nueva && <HojaNuevaRegla alCerrar={() => setNueva(false)} alGuardar={(t) => { setNueva(false); alCambiar(t); }} />}
    </>
  );
}

function HojaNuevaRegla({ alCerrar, alGuardar }: { alCerrar: () => void; alGuardar: (t: string) => void }) {
  const catalogo = useCatalogo();
  const [clave, setClave] = useState('');
  const [tipo, setTipo] = useState<'gasto' | 'ingreso'>('gasto');
  const [categoriaId, setCategoriaId] = useState('');
  const [alcance, setAlcance] = useState<'contiene' | 'exacta'>('contiene');
  const [error, setError] = useState('');
  const categorias = (tipo === 'ingreso' ? catalogo?.categoriasIngreso : catalogo?.categoriasGasto) ?? [];
  const cat = categorias.some((c) => c.id === categoriaId) ? categoriaId : categorias[0]?.id ?? '';

  async function guardar() {
    setError('');
    try {
      await pedir('guardarRegla', { clave, alcance, categoriaId: cat, origen: 'manual' });
      alGuardar(`Regla “${clave.trim()}” guardada`);
    } catch (e) { setError((e as Error).message); }
  }

  return (
    <Hoja titulo="Nueva regla" alCerrar={alCerrar} alEnviar={guardar}>
      <label className="mb-3 block text-sm">Cuando el movimiento diga
        <input className={`${CAMPO} mt-1`} placeholder="Ej.: netflix" autoFocus value={clave} onChange={(e) => setClave(e.target.value)} />
      </label>
      <div className="mb-3 grid grid-cols-2 gap-1 rounded-xl bg-suave p-1 text-[13px]">
        {([['contiene', 'Que contenga'], ['exacta', 'Exactamente']] as const).map(([v, t]) => (
          <button key={v} type="button" aria-pressed={alcance === v} onClick={() => setAlcance(v)}
            className={`min-h-9 rounded-lg font-semibold ${alcance === v ? 'bg-superficie text-tinta shadow-sm' : 'text-tenue'}`}>{t}</button>
        ))}
      </div>
      <div className="mb-3 grid grid-cols-2 gap-1 rounded-xl bg-suave p-1 text-[13px]">
        {([['gasto', 'Gasto'], ['ingreso', 'Ingreso']] as const).map(([v, t]) => (
          <button key={v} type="button" aria-pressed={tipo === v} onClick={() => setTipo(v)}
            className={`min-h-9 rounded-lg font-semibold ${tipo === v ? 'bg-superficie text-tinta shadow-sm' : 'text-tenue'}`}>{t}</button>
        ))}
      </div>
      <Selector etiqueta="Ponerlo en" valor={cat} opciones={categorias} alCambiar={setCategoriaId} />
      <MensajeError texto={error} />
      <button className={`${BOTON} w-full`}>Guardar regla</button>
    </Hoja>
  );
}
