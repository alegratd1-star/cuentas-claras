'use client';
import { useEffect, useState } from 'react';
import { pedir } from '@/lib/base';
import { aCentavos, diaMes } from '@/lib/formato';
import { CAMPO } from '@/ui/comunes';

export type TipoCot = 'oficial' | 'mep' | 'blue' | 'manual';
const NOMBRES: Record<TipoCot, string> = { oficial: 'Oficial', mep: 'MEP', blue: 'Blue', manual: 'Otra' };

/** Valor de la cotización ingresada (texto) y su tipo; `valor()` devuelve centavos por USD o null. */
export function useCotizacion(fecha: string, activo: boolean) {
  const [texto, setTexto] = useState('');
  const [tipo, setTipo] = useState<TipoCot>('oficial');
  const [origen, setOrigen] = useState('');
  // Sugiere la cotización cargada del tipo preferido para esa fecha; la persona puede cambiarla.
  useEffect(() => {
    if (!activo) return;
    pedir('cotizacionSugerida', { fecha }).then((s) => {
      setTipo(s.tipo);
      if (s.cotizacion) {
        setTexto((t) => t || new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 }).format(s.cotizacion!.valor / 100));
        setOrigen(`Sugerida: ${NOMBRES[s.tipo]} del ${diaMes(s.cotizacion.fecha)}`);
      } else setOrigen('No cargaste cotizaciones todavía: escribila (la podés guardar en Cuentas → Dólar y cotizaciones).');
    });
  }, [fecha, activo]);
  return { texto, setTexto, tipo, setTipo, origen, valor: () => aCentavos(texto) };
}

export function CampoCotizacion({ c, etiqueta = 'Cotización (pesos por dólar)' }: { c: ReturnType<typeof useCotizacion>; etiqueta?: string }) {
  return (
    <div className="mb-3">
      <div className="grid grid-cols-[1fr_auto] gap-2">
        <label className="block text-sm">{etiqueta}
          <input className={`${CAMPO} num mt-1`} inputMode="decimal" placeholder="Ej.: 1.200" value={c.texto} onChange={(e) => c.setTexto(e.target.value)} />
        </label>
        <label className="block text-sm">Tipo
          <select className={`${CAMPO} mt-1`} value={c.tipo} onChange={(e) => c.setTipo(e.target.value as TipoCot)}>
            {(Object.keys(NOMBRES) as TipoCot[]).map((t) => <option key={t} value={t}>{NOMBRES[t]}</option>)}
          </select>
        </label>
      </div>
      {c.origen && <p className="mt-1 text-xs text-tenue">{c.origen}. Queda guardada en este movimiento y no cambia aunque cargues otra después.</p>}
    </div>
  );
}
