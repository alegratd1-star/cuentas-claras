/*
 * Íconos de línea de la barra inferior: mismo trazo (1.8), mismo tamaño y el color del texto (currentColor),
 * así se ven parejos en modo claro y oscuro y no dependen de cómo dibuja los emojis cada teléfono.
 */
const base = { width: 24, height: 24, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true } as const;

export function IconoInicio() {
  return <svg {...base}><path d="M3.5 10.5 12 4l8.5 6.5" /><path d="M5.5 9v10.5h13V9" /><path d="M10 19.5v-5h4v5" /></svg>;
}

export function IconoMovimientos() {
  return <svg {...base}><rect x="5" y="3.5" width="14" height="17" rx="2.5" /><path d="M8.5 8.5h7M8.5 12h7M8.5 15.5h4" /></svg>;
}

export function IconoVencimientos() {
  return <svg {...base}><rect x="3.5" y="5" width="17" height="15.5" rx="2.5" /><path d="M3.5 9.5h17M8 3v4M16 3v4" /><path d="M8 13.5h2M14 13.5h2M8 17h2" /></svg>;
}

export function IconoCuentas() {
  return <svg {...base}><path d="M3.5 9 12 4.5 20.5 9" /><path d="M5.5 9.5v8M9.8 9.5v8M14.2 9.5v8M18.5 9.5v8" /><path d="M3.5 20h17" /></svg>;
}

export function IconoMas() {
  return <svg width={26} height={26} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" aria-hidden><path d="M12 5v14M5 12h14" /></svg>;
}
