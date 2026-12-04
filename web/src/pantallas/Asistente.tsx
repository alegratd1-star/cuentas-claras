'use client';
import { useEffect, useRef, useState } from 'react';
import { pedir } from '@/lib/base';
import { diaMes, dinero } from '@/lib/formato';
import type { Respuesta } from '@/core/asistente';
import { PREGUNTAS_SUGERIDAS } from '@/core/asistente';
import { BOTON, CAMPO, Tarjeta } from '@/ui/comunes';

interface Turno { pregunta: string; r: Respuesta }

/** Preguntas sobre tus números. Cada respuesta muestra de dónde sale. */
export function Asistente({ hoy, version }: { hoy: string; version: number }) {
  const [turnos, setTurnos] = useState<Turno[]>([]);
  const [texto, setTexto] = useState('');
  const fin = useRef<HTMLDivElement>(null);
  useEffect(() => { fin.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [turnos]);

  // Si cambian los datos, las respuestas viejas pueden quedar desactualizadas.
  useEffect(() => { setTurnos([]); }, [version]);

  async function preguntar(pregunta: string) {
    const p = pregunta.trim();
    if (!p) return;
    setTexto('');
    const r = await pedir('preguntar', { pregunta: p, hoy });
    setTurnos((t) => [...t, { pregunta: p, r }]);
  }

  return (
    <>
      <p className="mt-2 px-1 text-sm text-tenue">Preguntá sobre tu plata. Las respuestas salen solo de lo que cargaste en este dispositivo y te muestran de dónde sale cada número. No es asesoramiento financiero ni contable.</p>

      {turnos.map((t, i) => (
        <div key={i}>
          <p className="ml-auto mt-3 w-fit max-w-[85%] rounded-2xl rounded-br-md bg-tinta px-3.5 py-2 text-sm text-papel">{t.pregunta}</p>
          <Tarjeta>
            <p className="text-[15px]">{t.r.respuesta}</p>
            {t.r.citas.length > 0 && (
              <details className="mt-2" open={t.r.citas.length <= 4}>
                <summary className="cursor-pointer text-xs font-semibold uppercase tracking-wide text-tenue">De dónde sale ({t.r.citas.length})</summary>
                <ul className="mt-1.5 text-sm">
                  {t.r.citas.map((c, j) => (
                    <li key={j} className="num flex justify-between gap-3 border-b border-linea py-1.5 last:border-0">
                      <span className="min-w-0 truncate text-tenue">
                        {c.fecha ? `${diaMes(c.fecha)} · ` : ''}
                        {c.enlace ? <a href={c.enlace} target="_blank" rel="noreferrer" className="font-semibold text-positivo underline">{c.texto}</a> : c.texto}
                      </span>
                      {c.importe !== undefined && <span>{dinero(c.importe)}</span>}
                    </li>
                  ))}
                </ul>
              </details>
            )}
            {!t.r.entendida && <Sugerencias alElegir={preguntar} />}
          </Tarjeta>
        </div>
      ))}

      {turnos.length === 0 && <Tarjeta titulo="Podés preguntar"><Sugerencias alElegir={preguntar} /></Tarjeta>}

      <form onSubmit={(e) => { e.preventDefault(); preguntar(texto); }} className="sticky bottom-24 mt-3 flex gap-2 rounded-2xl bg-papel py-2">
        <input aria-label="Tu pregunta" className={`${CAMPO} flex-1`} placeholder="Ej.: ¿cuánto gasté en nafta en octubre?" value={texto} onChange={(e) => setTexto(e.target.value)} />
        <button className={BOTON} disabled={!texto.trim()}>Preguntar</button>
      </form>
      <div ref={fin} />
    </>
  );
}

function Sugerencias({ alElegir }: { alElegir: (p: string) => void }) {
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      {PREGUNTAS_SUGERIDAS.map((p) => (
        <button key={p} type="button" onClick={() => alElegir(p)} className="rounded-full border border-linea bg-suave px-3 py-1.5 text-sm">{p}</button>
      ))}
    </div>
  );
}
