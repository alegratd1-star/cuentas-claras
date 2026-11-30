'use client';
import { useState } from 'react';
import { pedir } from '@/lib/base';
import { aCentavos, dinero } from '@/lib/formato';
import { Botones, CAMPO, Hoja, MensajeError, Selector, useCatalogo } from '@/ui/comunes';

type Tipo = 'gasto' | 'ingreso' | 'transferencia' | 'cuotas';
const PESTANAS: { tipo: Tipo; texto: string }[] = [
  { tipo: 'gasto', texto: 'Gasto' },
  { tipo: 'ingreso', texto: 'Ingreso' },
  { tipo: 'transferencia', texto: 'Entre cuentas' },
  { tipo: 'cuotas', texto: 'En cuotas' },
];

/** Registrar un movimiento. Cada pestaña usa la operación contable que corresponde. */
export function HojaRegistrar({ hoy, alCerrar, alGuardar }: { hoy: string; alCerrar: () => void; alGuardar: (texto: string) => void }) {
  const catalogo = useCatalogo();
  const [tipo, setTipo] = useState<Tipo>('gasto');
  const [importe, setImporte] = useState('');
  const [cuotas, setCuotas] = useState('3');
  const [categoriaId, setCategoriaId] = useState('');
  const [cuentaId, setCuentaId] = useState('');
  const [destinoId, setDestinoId] = useState('');
  const [fecha, setFecha] = useState(hoy);
  const [descripcion, setDescripcion] = useState('');
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);

  if (!catalogo) return <Hoja titulo="Registrar" alCerrar={alCerrar}><p className="animate-pulse text-tenue">Cargando…</p></Hoja>;

  const categorias = tipo === 'ingreso' ? catalogo.categoriasIngreso : catalogo.categoriasGasto;
  const origenes = tipo === 'ingreso' ? catalogo.liquidas : tipo === 'cuotas' ? catalogo.tarjetas : tipo === 'transferencia' ? catalogo.liquidas : catalogo.medios;
  // Si lo elegido no está en la lista de esta pestaña, se toma el primero.
  const cat = categorias.some((c) => c.id === categoriaId) ? categoriaId : categorias[0]?.id ?? '';
  const cta = origenes.some((c) => c.id === cuentaId) ? cuentaId : origenes[0]?.id ?? '';
  const destinos = catalogo.medios.filter((c) => c.id !== cta);
  const dst = destinos.some((c) => c.id === destinoId) ? destinoId : destinos[0]?.id ?? '';
  const n = Number(cuotas);
  const centavos = aCentavos(importe);

  async function guardar() {
    setError('');
    if (!centavos) { setError('Escribí un importe válido, por ejemplo 18.900'); return; }
    if (!cta) { setError(tipo === 'cuotas' ? 'Primero cargá una tarjeta de crédito en Cuentas' : 'Primero cargá una cuenta en Cuentas'); return; }
    setGuardando(true);
    try {
      if (tipo === 'gasto') {
        await pedir('registrarGasto', { fecha, importe: centavos, categoriaId: cat, cuentaId: cta, descripcion });
        alGuardar(`Gasto guardado: ${dinero(centavos)}`);
      } else if (tipo === 'ingreso') {
        await pedir('registrarIngreso', { fecha, importe: centavos, categoriaId: cat, cuentaId: cta, descripcion });
        alGuardar(`Ingreso guardado: ${dinero(centavos)}`);
      } else if (tipo === 'transferencia') {
        if (!dst) throw new Error('Necesitás al menos dos cuentas');
        await pedir('registrarTransferencia', { fecha, importe: centavos, desdeId: cta, haciaId: dst, descripcion });
        const destino = catalogo!.medios.find((c) => c.id === dst);
        alGuardar(destino?.subtipo === 'tarjeta' ? `Pago de tarjeta guardado: ${dinero(centavos)}` : `Movimiento guardado: ${dinero(centavos)}`);
      } else {
        // El usuario escribe el total de la compra; el núcleo guarda el valor de cada cuota.
        if (!Number.isInteger(n) || n < 2 || n > 72) throw new Error('Las cuotas van de 2 a 72');
        if (centavos % n !== 0) throw new Error(`El total no se divide exacto en ${n} cuotas. Revisá el importe o escribí el total que figura en el ticket.`);
        await pedir('registrarCompraEnCuotas', { fecha, importeCuota: centavos / n, cuotas: n, categoriaId: cat, tarjetaId: cta, descripcion });
        alGuardar(`Compra en ${n} cuotas de ${dinero(centavos / n)} guardada`);
      }
    } catch (err) {
      setError((err as Error).message);
      setGuardando(false);
    }
  }

  return (
    <Hoja titulo="Registrar" alCerrar={alCerrar} alEnviar={guardar}>
      <div role="tablist" className="mb-4 grid grid-cols-4 gap-1 rounded-xl bg-suave p-1 text-[13px]">
        {PESTANAS.map((p) => (
          <button key={p.tipo} type="button" role="tab" aria-selected={tipo === p.tipo} onClick={() => { setTipo(p.tipo); setError(''); }}
            className={`min-h-10 rounded-lg font-semibold ${tipo === p.tipo ? 'bg-superficie text-tinta shadow-sm' : 'text-tenue'}`}>
            {p.texto}
          </button>
        ))}
      </div>

      <label className="mb-3 block text-sm">{tipo === 'cuotas' ? 'Total de la compra' : 'Importe'}
        <input className={`${CAMPO} num mt-1 text-2xl`} inputMode="decimal" placeholder="$ 0" autoFocus value={importe} onChange={(e) => setImporte(e.target.value)} />
      </label>

      {tipo === 'cuotas' && (
        <label className="mb-3 block text-sm">Cantidad de cuotas
          <select className={`${CAMPO} mt-1`} value={cuotas} onChange={(e) => setCuotas(e.target.value)}>
            {[2, 3, 6, 9, 12, 18, 24].map((c) => <option key={c} value={c}>{c} cuotas{centavos && centavos % c === 0 ? ` de ${dinero(centavos / c)}` : ''}</option>)}
          </select>
        </label>
      )}

      {tipo !== 'transferencia' && (
        <Selector etiqueta="Categoría" valor={cat} opciones={categorias} alCambiar={setCategoriaId} />
      )}

      <Selector
        etiqueta={tipo === 'ingreso' ? 'A qué cuenta entró' : tipo === 'cuotas' ? 'Tarjeta' : tipo === 'transferencia' ? 'Desde' : 'Con qué pagaste'}
        valor={cta} opciones={origenes} alCambiar={setCuentaId} />

      {tipo === 'transferencia' && (
        <>
          <Selector etiqueta="Hacia" valor={dst} opciones={destinos} alCambiar={setDestinoId} />
          <p className="-mt-1 mb-3 text-xs text-tenue">Pasar plata entre tus cuentas o pagar una tarjeta no es un gasto: no cambia lo que tenés, solo dónde está.</p>
        </>
      )}

      <div className="mb-3 grid grid-cols-2 gap-3">
        <label className="block text-sm">Fecha<input type="date" className={`${CAMPO} mt-1`} value={fecha} max={hoy} onChange={(e) => setFecha(e.target.value)} /></label>
        <label className="block text-sm">Detalle<input className={`${CAMPO} mt-1`} placeholder={tipo === 'ingreso' ? 'Ej.: Factura 12' : 'Ej.: YPF'} value={descripcion} onChange={(e) => setDescripcion(e.target.value)} /></label>
      </div>

      <MensajeError texto={error} />
      <Botones guardando={guardando} alCancelar={alCerrar} />
    </Hoja>
  );
}
