'use client';
import { useCallback, useEffect, useState } from 'react';
import { pedir } from '@/lib/base';
import { aCentavos, diaMes, dinero } from '@/lib/formato';
import type { Acciones } from '@/worker/base.worker';
import { BOTON, BOTON_2, Botones, CAMPO, Hoja, Icono, MensajeError, Tarjeta } from '@/ui/comunes';

type Sugerencia = ReturnType<Acciones['recurrentes']>[number];
const CADA: Record<string, string> = { semanal: 'cada semana', mensual: 'cada mes', anual: 'cada año' };

/** Pagos que se repiten en tus movimientos. Nada se agrega sin tu confirmación. */
export function SugerenciasRecurrentes({ hoy, version, alCambiar }: { hoy: string; version: number; alCambiar: (t: string) => void }) {
  const [lista, setLista] = useState<Sugerencia[]>();
  const [confirmando, setConfirmando] = useState<Sugerencia>();
  const cargar = useCallback(() => pedir('recurrentes', { hoy }).then(setLista), [hoy]);
  useEffect(() => { cargar(); }, [cargar, version]);
  if (!lista?.length) return null;

  const descartar = async (s: Sugerencia, texto: string) => { await pedir('descartarRecurrente', { clave: s.clave, cuentaId: s.cuentaId }); alCambiar(texto); };

  return (
    <Tarjeta titulo="Posibles pagos recurrentes">
      <p className="-mt-1 mb-2 text-xs text-tenue">Los encontramos en tus movimientos. Agregalos como vencimiento para que se descuenten de tu disponible antes de que lleguen.</p>
      {lista.map((s) => (
        <div key={s.clave + s.cuentaId} className="border-b border-linea py-2.5 last:border-0">
          <div className="flex items-center gap-3">
            <Icono>{s.tipo === 'cuotas' ? '🧾' : s.tipo === 'suscripcion_tarjeta' ? '💳' : '🔁'}</Icono>
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{s.nombre}</p>
              <p className="text-[12.5px] text-tenue">
                {s.tipo === 'cuotas'
                  ? `Cuota ${s.cuota!.numero} de ${s.cuota!.de} · ${s.cuenta}`
                  : `${s.apariciones.length} veces · ${CADA[s.frecuencia!] ?? ''} · ${s.cuenta}${s.proximaFecha ? ` · próximo ${diaMes(s.proximaFecha)}` : ''}`}
              </p>
            </div>
            <p className="num font-semibold">{s.tipo === 'cuotas' ? '' : '≈ '}{dinero(s.importe, false, s.moneda)}</p>
          </div>
          {s.tipo === 'vencimiento' && (
            <div className="mt-2 flex justify-end gap-2">
              <button type="button" className={`${BOTON_2} min-h-9 text-sm text-tenue`} onClick={() => descartar(s, 'Listo, no lo vamos a sugerir de nuevo')}>No es recurrente</button>
              <button type="button" className={`${BOTON} min-h-9 text-sm`} onClick={() => setConfirmando(s)}>Agregar</button>
            </div>
          )}
          {s.tipo === 'suscripcion_tarjeta' && (
            <div className="mt-2 flex items-center justify-between gap-2">
              <p className="text-xs text-tenue">Se cobra con {s.cuenta}: ya está incluido en el resumen, así que no hace falta agregarlo.</p>
              <button type="button" className={`${BOTON_2} min-h-9 shrink-0 text-sm`} onClick={() => descartar(s, 'Entendido')}>Entendido</button>
            </div>
          )}
          {s.tipo === 'cuotas' && (
            <div className="mt-2 flex items-center justify-between gap-2">
              <p className="text-xs text-tenue">Parece una compra en cuotas. Cargala en Cuentas → “Cargar cuotas que ya venías pagando” para ver las que faltan.</p>
              <div className="flex shrink-0 gap-2">
                <button type="button" className={`${BOTON_2} min-h-9 text-sm`} onClick={() => descartar(s, 'Listo')}>Ocultar</button>
                <button type="button" className={`${BOTON} min-h-9 text-sm`} onClick={() => { location.hash = 'cuentas'; }}>Ir</button>
              </div>
            </div>
          )}
        </div>
      ))}
      {confirmando && (
        <HojaConfirmar hoy={hoy} s={confirmando} alCerrar={() => setConfirmando(undefined)}
          alGuardar={(t) => { setConfirmando(undefined); alCambiar(t); }} />
      )}
    </Tarjeta>
  );
}

function HojaConfirmar({ hoy, s, alCerrar, alGuardar }: { hoy: string; s: Sugerencia; alCerrar: () => void; alGuardar: (t: string) => void }) {
  const [nombre, setNombre] = useState(s.nombre);
  const [importe, setImporte] = useState(new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 }).format(s.importe / 100));
  const [vence, setVence] = useState(s.proximaFecha ?? hoy);
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);

  async function guardar() {
    setError('');
    const c = aCentavos(importe);
    if (!c) { setError('Escribí un importe válido'); return; }
    setGuardando(true);
    try {
      await pedir('confirmarRecurrente', { hoy, clave: s.clave, cuentaId: s.cuentaId, nombre, importe: c, vence });
      alGuardar(`${nombre.trim()} agregado a tus vencimientos`);
    } catch (e) { setError((e as Error).message); setGuardando(false); }
  }

  return (
    <Hoja titulo="Agregar vencimiento" alCerrar={alCerrar} alEnviar={guardar}>
      <p className="mb-3 text-sm text-tenue">Lo pagaste {s.apariciones.length} veces ({s.apariciones.map((a) => diaMes(a.fecha)).join(', ')}). Revisá los datos:</p>
      <label className="mb-3 block text-sm">Nombre
        <input className={`${CAMPO} mt-1`} value={nombre} onChange={(e) => setNombre(e.target.value)} />
      </label>
      <div className="mb-3 grid grid-cols-2 gap-3">
        <label className="block text-sm">Importe {s.moneda === 'USD' ? '(US$)' : ''}
          <input className={`${CAMPO} num mt-1`} inputMode="decimal" value={importe} onChange={(e) => setImporte(e.target.value)} />
        </label>
        <label className="block text-sm">Próximo vencimiento
          <input type="date" className={`${CAMPO} mt-1`} value={vence} onChange={(e) => setVence(e.target.value)} />
        </label>
      </div>
      <p className="mb-3 text-xs text-tenue">{s.frecuencia === 'mensual' ? 'Se repite todos los meses: al pagarlo se agenda el siguiente.' : 'Se agrega una vez; después podés agendar el siguiente.'} Se paga desde {s.cuenta}.</p>
      <MensajeError texto={error} />
      <Botones guardando={guardando} texto="Agregar" alCancelar={alCerrar} />
    </Hoja>
  );
}
