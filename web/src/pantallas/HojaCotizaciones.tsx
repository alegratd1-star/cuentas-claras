'use client';
import { useCallback, useEffect, useState } from 'react';
import { pedir } from '@/lib/base';
import { aCentavos, diaMes, dinero } from '@/lib/formato';
import type { Acciones } from '@/worker/base.worker';
import { BOTON, CAMPO, Hoja, MensajeError } from '@/ui/comunes';

type Datos = ReturnType<Acciones['cotizaciones']>;
type Tipo = 'oficial' | 'mep' | 'blue';
const NOMBRE: Record<Tipo, string> = { oficial: 'Oficial', mep: 'MEP', blue: 'Blue' };

/** Cotizaciones cargadas a mano. Sugieren el valor al registrar en dólares; nunca cambian lo ya registrado. */
export function HojaCotizaciones({ hoy, alCerrar, alCambiar }: { hoy: string; alCerrar: () => void; alCambiar: (t: string) => void }) {
  const [d, setD] = useState<Datos>();
  const [fecha, setFecha] = useState(hoy);
  const [tipo, setTipo] = useState<Tipo>('oficial');
  const [valor, setValor] = useState('');
  const [error, setError] = useState('');
  const cargar = useCallback(() => pedir('cotizaciones', { hoy }).then(setD), [hoy]);
  useEffect(() => { cargar(); }, [cargar]);

  async function guardar() {
    setError('');
    const v = aCentavos(valor);
    if (!v) { setError('Escribí la cotización en pesos, por ejemplo 1.200'); return; }
    try {
      await pedir('guardarCotizacion', { fecha, tipo, valor: v });
      setValor('');
      await cargar();
      alCambiar(`Cotización ${NOMBRE[tipo]} guardada`);
    } catch (e) { setError((e as Error).message); }
  }

  return (
    <Hoja titulo="Dólar y cotizaciones" alCerrar={alCerrar} alEnviar={guardar}>
      <p className="mb-3 text-sm text-tenue">Cargá vos las cotizaciones (la app no se conecta a internet para buscarlas). Cada movimiento en dólares guarda la cotización que usaste: cargar una nueva no cambia los anteriores.</p>

      {d && (
        <>
          <div className="mb-3 grid grid-cols-3 gap-2">
            {(['oficial', 'mep', 'blue'] as Tipo[]).map((t, i) => {
              const c = d.vigentes[i];
              return (
                <button key={t} type="button" onClick={async () => { await pedir('guardarTipoPreferido', { tipo: t }); await cargar(); alCambiar(`Usando dólar ${NOMBRE[t]} para sugerencias`); }}
                  aria-pressed={d.preferido === t}
                  className={`rounded-xl border p-2 text-left ${d.preferido === t ? 'border-tinta bg-suave' : 'border-linea bg-superficie'}`}>
                  <span className="block text-xs font-semibold text-tenue">{NOMBRE[t]}{d.preferido === t ? ' · en uso' : ''}</span>
                  <span className="num block font-semibold">{c ? dinero(c.valor) : '—'}</span>
                  <span className="block text-[11px] text-tenue">{c ? `del ${diaMes(c.fecha)}` : 'sin cargar'}</span>
                </button>
              );
            })}
          </div>
          <p className="-mt-1 mb-4 text-xs text-tenue">Tocá un tipo para usarlo como sugerencia al registrar en dólares y para mostrar el equivalente en pesos.</p>
        </>
      )}

      <h3 className="mb-2 text-sm font-semibold">Cargar cotización</h3>
      <div className="mb-3 grid grid-cols-3 gap-2">
        <label className="block text-xs text-tenue">Tipo
          <select className={`${CAMPO} mt-1 py-2 text-sm`} value={tipo} onChange={(e) => setTipo(e.target.value as Tipo)}>
            {(Object.keys(NOMBRE) as Tipo[]).map((t) => <option key={t} value={t}>{NOMBRE[t]}</option>)}
          </select>
        </label>
        <label className="block text-xs text-tenue">Pesos por dólar
          <input className={`${CAMPO} num mt-1 py-2 text-sm`} inputMode="decimal" placeholder="1.200" value={valor} onChange={(e) => setValor(e.target.value)} />
        </label>
        <label className="block text-xs text-tenue">Fecha
          <input type="date" className={`${CAMPO} mt-1 py-2 text-sm`} value={fecha} max={hoy} onChange={(e) => setFecha(e.target.value)} />
        </label>
      </div>
      <MensajeError texto={error} />
      <button className={`${BOTON} mb-4 w-full`}>Guardar cotización</button>

      {d && d.lista.length > 0 && (
        <>
          <h3 className="mb-1 text-sm font-semibold">Historial</h3>
          <ul className="max-h-48 overflow-auto text-sm">
            {d.lista.map((c) => (
              <li key={c.fecha + c.tipo} className="num flex items-center justify-between border-b border-linea py-1.5 last:border-0">
                <span>{diaMes(c.fecha)}/{c.fecha.slice(2, 4)} · {NOMBRE[c.tipo]}</span>
                <span className="flex items-center gap-3">{dinero(c.valor)}
                  <button type="button" aria-label={`Borrar cotización ${NOMBRE[c.tipo]} del ${diaMes(c.fecha)}`} className="text-tenue"
                    onClick={async () => { await pedir('borrarCotizacion', { fecha: c.fecha, tipo: c.tipo }); await cargar(); }}>✕</button>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </Hoja>
  );
}
