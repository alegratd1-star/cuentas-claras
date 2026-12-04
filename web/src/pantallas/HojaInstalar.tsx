'use client';
import { useEffect, useState } from 'react';
import { BOTON, BOTON_2, Hoja } from '@/ui/comunes';
import { alCambiarInstalable, estaInstalada, instalar, plataforma, puedeInstalarConBoton, type Plataforma } from '@/lib/cuidado';

const PASOS: Record<Exclude<Plataforma, 'otro'>, { titulo: string; pasos: string[] }> = {
  iphone: {
    titulo: 'En iPhone o iPad',
    pasos: [
      'Abrí esta página en Safari (desde otro navegador puede no aparecer la opción).',
      'Tocá el botón Compartir (el cuadrado con una flecha hacia arriba).',
      'Elegí "Agregar a inicio" y después "Agregar".',
      'Abrí Cuentas Claras desde el ícono nuevo de tu pantalla de inicio.',
    ],
  },
  android: {
    titulo: 'En Android',
    pasos: [
      'Abrí esta página en Chrome.',
      'Tocá los tres puntitos de arriba a la derecha.',
      'Elegí "Agregar a pantalla principal" o "Instalar app".',
      'Abrí Cuentas Claras desde el ícono nuevo.',
    ],
  },
};

/** Cómo instalar la app y por qué conviene: con la app instalada, el teléfono cuida mejor los datos. */
export function HojaInstalar({ alCerrar }: { alCerrar: () => void }) {
  const [p, setP] = useState<Plataforma>('otro');
  const [conBoton, setConBoton] = useState(false);
  const [instalada, setInstalada] = useState(false);
  useEffect(() => {
    setP(plataforma()); setConBoton(puedeInstalarConBoton()); setInstalada(estaInstalada());
    return alCambiarInstalable(() => setConBoton(puedeInstalarConBoton()));
  }, []);
  const mostrar = p === 'otro' ? (['android', 'iphone'] as const) : [p];

  return (
    <Hoja titulo="Instalala en tu teléfono" alCerrar={alCerrar}>
      {instalada ? (
        <p className="mb-4 text-sm">✓ Ya la estás usando instalada. Así el teléfono cuida mejor tus datos.</p>
      ) : (
        <>
          <p className="mb-3 text-sm text-tenue">
            Instalada se abre como una app, desde su ícono, y el teléfono cuida mejor tus datos: es menos probable que el navegador los borre solo.
            Igual conviene descargar una copia de seguridad cada tanto (en Cuentas → Tus datos).
          </p>
          {conBoton && (
            <button type="button" className={`${BOTON} mb-4 w-full`}
              onClick={async () => { if (await instalar()) alCerrar(); }}>📲 Instalar ahora</button>
          )}
          {mostrar.map((k) => (
            <section key={k} className="mb-4">
              <h3 className="mb-1 text-sm font-semibold text-tinta">{PASOS[k].titulo}</h3>
              <ol className="list-decimal space-y-1 pl-5 text-sm">
                {PASOS[k].pasos.map((t) => <li key={t}>{t}</li>)}
              </ol>
            </section>
          ))}
        </>
      )}
      <button type="button" onClick={alCerrar} className={`${BOTON_2} w-full`}>Cerrar</button>
    </Hoja>
  );
}
