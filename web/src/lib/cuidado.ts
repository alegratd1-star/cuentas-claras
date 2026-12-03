'use client';
import { pedir } from './base';

/*
 * Lanzamiento · etapa 2, del lado del navegador: copia descargada, almacenamiento persistente e instalación.
 * Nada de esto sale del teléfono.
 */

export function descargar(blob: Blob, nombre: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = nombre;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Descarga la copia completa y lo anota, así el recordatorio de Inicio se reinicia. */
export async function descargarCopia(hoy: string) {
  const bytes = await pedir('exportarBase');
  descargar(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/x-sqlite3' }), `cuentas-claras-copia-${hoy}.sqlite3`);
  await pedir('copiaDescargada', { hoy });
}

/**
 * ¿El navegador marcó los datos como protegidos? El pedido se hace al abrir la app (ver app/page.tsx).
 * Chrome lo concede según el uso (por ejemplo, si está instalada) y Safari 17 o posterior, sobre todo desde la pantalla de inicio.
 * Devuelve null si el navegador no lo informa.
 */
export async function almacenamientoPersistente(): Promise<boolean | null> {
  const s = typeof navigator !== 'undefined' ? navigator.storage : undefined;
  if (!s?.persisted) return null;
  try { return await s.persisted(); } catch { return null; }
}

/** ¿Se abrió como app instalada (desde la pantalla de inicio)? */
export function estaInstalada(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

export type Plataforma = 'iphone' | 'android' | 'otro';
export function plataforma(): Plataforma {
  if (typeof navigator === 'undefined') return 'otro';
  const ua = navigator.userAgent;
  // El iPad nuevo se presenta como Mac: se distingue porque tiene pantalla táctil.
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'iphone';
  if (/Android/.test(ua)) return 'android';
  return 'otro';
}

/** Evento de Chrome que permite ofrecer "Instalar" con un botón propio. Se guarda apenas llega. */
export interface EventoInstalar extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }
let eventoInstalar: EventoInstalar | null = null;
const oyentes = new Set<() => void>();
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); eventoInstalar = e as EventoInstalar; oyentes.forEach((f) => f()); });
  window.addEventListener('appinstalled', () => { eventoInstalar = null; oyentes.forEach((f) => f()); });
}
export const puedeInstalarConBoton = () => eventoInstalar !== null;
export function alCambiarInstalable(f: () => void) { oyentes.add(f); return () => { oyentes.delete(f); }; }
export async function instalar(): Promise<boolean> {
  if (!eventoInstalar) return false;
  const e = eventoInstalar;
  await e.prompt();
  const { outcome } = await e.userChoice;
  if (outcome === 'accepted') eventoInstalar = null;
  return outcome === 'accepted';
}

/** Recordar más tarde la invitación a instalar (se guarda en el navegador, no en la base). */
const CLAVE_INSTALAR = 'cc-instalar-recordar-desde';
export const DIAS_POSPONER_INSTALAR = 14;
export function invitarAInstalar(): boolean {
  if (typeof window === 'undefined' || estaInstalada()) return false;
  const desde = localStorage.getItem(CLAVE_INSTALAR);
  return !desde || Date.now() >= Number(desde);
}
export function posponerInvitacionInstalar() {
  localStorage.setItem(CLAVE_INSTALAR, String(Date.now() + DIAS_POSPONER_INSTALAR * 86_400_000));
}
