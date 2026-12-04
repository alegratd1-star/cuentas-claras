'use client';
import { useState } from 'react';
import { pedir } from '@/lib/base';
import { aCentavos } from '@/lib/formato';
import { Botones, CAMPO, Hoja, MensajeError } from '@/ui/comunes';

type Subtipo = 'banco' | 'billetera' | 'efectivo' | 'inversion' | 'tarjeta' | 'prestamo';
const TIPOS: { subtipo: Subtipo; icono: string; texto: string; ejemplo: string }[] = [
  { subtipo: 'banco', icono: '🏦', texto: 'Banco', ejemplo: 'Ej.: Banco Nación' },
  { subtipo: 'billetera', icono: '📱', texto: 'Billetera', ejemplo: 'Ej.: Mercado Pago' },
  { subtipo: 'efectivo', icono: '💵', texto: 'Efectivo', ejemplo: 'Ej.: Efectivo' },
  { subtipo: 'inversion', icono: '📈', texto: 'Inversión', ejemplo: 'Ej.: Plazo fijo Galicia' },
  { subtipo: 'tarjeta', icono: '💳', texto: 'Tarjeta', ejemplo: 'Ej.: Visa Galicia' },
  { subtipo: 'prestamo', icono: '🤝', texto: 'Préstamo', ejemplo: 'Ej.: Préstamo personal' },
];

/** Alta de una cuenta propia. Solo nombre y montos: nunca claves ni números de tarjeta. */
export function HojaCuenta({ hoy, alCerrar, alGuardar }: { hoy: string; alCerrar: () => void; alGuardar: (texto: string) => void }) {
  const [subtipo, setSubtipo] = useState<Subtipo>('banco');
  const [nombre, setNombre] = useState('');
  const [saldo, setSaldo] = useState('');
  const [moneda, setMoneda] = useState<'ARS' | 'USD'>('ARS');
  const [tipoCuenta, setTipoCuenta] = useState<'caja_ahorro' | 'cuenta_corriente' | null>(null);
  const [cierre, setCierre] = useState('');
  const [vence, setVence] = useState('');
  const [resumen, setResumen] = useState('');
  const [consumos, setConsumos] = useState('');
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);
  const tipo = TIPOS.find((t) => t.subtipo === subtipo)!;

  // Vacío = 0. Texto inválido = null (error).
  const monto = (t: string) => (t.trim() === '' ? 0 : aCentavos(t));

  async function guardar() {
    setError('');
    const montos = subtipo === 'tarjeta' ? [monto(resumen), monto(consumos)] : [monto(saldo)];
    if (montos.some((m) => m === null)) { setError('Revisá los importes: usá solo números, por ejemplo 150.000'); return; }
    setGuardando(true);
    try {
      const datos = subtipo === 'tarjeta'
        ? { subtipo, nombre, cierreDia: Number(cierre) || 0, vencimientoDia: Number(vence) || 0, saldoResumen: montos[0]!, consumosDesdeCierre: montos[1]! }
        : subtipo === 'prestamo' ? { subtipo, nombre, saldo: montos[0]! } : { subtipo, nombre, saldo: montos[0]!, moneda, tipoCuenta: subtipo === 'banco' ? tipoCuenta : null };
      await pedir('altaCuenta', { datos, hoy });
      alGuardar(`${tipo.icono} ${nombre.trim()} agregada`);
    } catch (err) {
      setError((err as Error).message);
      setGuardando(false);
    }
  }

  return (
    <Hoja titulo="Agregar cuenta" alCerrar={alCerrar} alEnviar={guardar}>
      <div className="mb-4 grid grid-cols-3 gap-1.5">
        {TIPOS.map((t) => (
          <button key={t.subtipo} type="button" aria-pressed={subtipo === t.subtipo} onClick={() => { setSubtipo(t.subtipo); setError(''); }}
            className={`flex min-h-16 flex-col items-center justify-center rounded-xl border text-[11.5px] font-semibold ${subtipo === t.subtipo ? 'border-tinta bg-suave text-tinta' : 'border-linea bg-superficie text-tenue'}`}>
            <span className="text-xl">{t.icono}</span>{t.texto}
          </button>
        ))}
      </div>

      <label className="mb-3 block text-sm">Nombre
        <input className={`${CAMPO} mt-1`} placeholder={tipo.ejemplo} autoFocus value={nombre} onChange={(e) => setNombre(e.target.value)} />
      </label>

      {subtipo !== 'tarjeta' && subtipo !== 'prestamo' && (
        <div role="radiogroup" aria-label="Moneda" className="mb-3 grid grid-cols-2 gap-1 rounded-xl bg-suave p-1 text-sm">
          {([['ARS', '$ Pesos'], ['USD', 'US$ Dólares']] as const).map(([m, t]) => (
            <button key={m} type="button" role="radio" aria-checked={moneda === m} onClick={() => setMoneda(m)}
              className={`min-h-10 rounded-lg font-semibold ${moneda === m ? 'bg-superficie text-tinta shadow-sm' : 'text-tenue'}`}>{t}</button>
          ))}
        </div>
      )}

      {subtipo === 'banco' && (
        <div role="radiogroup" aria-label="Tipo de cuenta" className="mb-3 grid grid-cols-3 gap-1 rounded-xl bg-suave p-1 text-[13px]">
          {([[null, 'No sé / otra'], ['caja_ahorro', 'Caja de ahorro'], ['cuenta_corriente', 'Cuenta corriente']] as const).map(([t, texto]) => (
            <button key={texto} type="button" role="radio" aria-checked={tipoCuenta === t} onClick={() => setTipoCuenta(t)}
              className={`min-h-10 rounded-lg font-semibold ${tipoCuenta === t ? 'bg-superficie text-tinta shadow-sm' : 'text-tenue'}`}>{texto}</button>
          ))}
        </div>
      )}
      {subtipo === 'inversion' && (
        <p className="mb-3 text-xs text-tenue">Plazo fijo, fondo común o cuenta comitente. Suma a tus ahorros y a tu patrimonio, pero no a la plata disponible. Para poner o sacar plata usá Registrar → Entre cuentas; los intereses, como ingreso.</p>
      )}

      {subtipo !== 'tarjeta' ? (
        <label className="mb-3 block text-sm">{subtipo === 'prestamo' ? '¿Cuánto debés hoy?' : moneda === 'USD' ? '¿Cuántos dólares tenés hoy?' : '¿Cuánto tenés hoy?'}
          <input className={`${CAMPO} num mt-1 text-xl`} inputMode="decimal" placeholder={moneda === 'USD' && subtipo !== 'prestamo' ? 'US$ 0' : '$ 0'} value={saldo} onChange={(e) => setSaldo(e.target.value)} />
        </label>
      ) : (
        <>
          <div className="mb-1 grid grid-cols-2 gap-3">
            <label className="block text-sm">Día de cierre
              <input className={`${CAMPO} num mt-1`} inputMode="numeric" placeholder="Ej.: 26" value={cierre} onChange={(e) => setCierre(e.target.value.replace(/\D/g, ''))} />
            </label>
            <label className="block text-sm">Día de vencimiento
              <input className={`${CAMPO} num mt-1`} inputMode="numeric" placeholder="Ej.: 9" value={vence} onChange={(e) => setVence(e.target.value.replace(/\D/g, ''))} />
            </label>
          </div>
          <p className="mb-3 text-xs text-tenue">Están en tu último resumen. Si cambian algún mes, vas a poder ajustarlos.</p>
          <label className="mb-3 block text-sm">¿Cuánto te falta pagar del último resumen?
            <input className={`${CAMPO} num mt-1`} inputMode="decimal" placeholder="$ 0 si ya lo pagaste" value={resumen} onChange={(e) => setResumen(e.target.value)} />
          </label>
          <label className="mb-3 block text-sm">Compras hechas después del cierre <span className="text-tenue">(opcional)</span>
            <input className={`${CAMPO} num mt-1`} inputMode="decimal" placeholder="$ 0" value={consumos} onChange={(e) => setConsumos(e.target.value)} />
          </label>
          <p className="mb-3 text-xs text-tenue">Las cuotas que ya venías pagando de compras anteriores las cargás después, en Cuentas → Tarjetas. Las compras en cuotas nuevas, desde Registrar → En cuotas.</p>
        </>
      )}

      <p className="mb-3 rounded-xl bg-suave px-3 py-2 text-xs text-tenue">🔒 Solo te pedimos un nombre y montos. Nunca tu clave del banco, tu clave fiscal ni el número de tu tarjeta.</p>
      <MensajeError texto={error} />
      <Botones guardando={guardando} texto="Agregar" alCancelar={alCerrar} />
    </Hoja>
  );
}
