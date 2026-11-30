import type { MetadataRoute } from 'next';

// Manifiesto de la app instalable (PWA): ícono en la pantalla de inicio y pantalla completa, sin tiendas.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Cuentas Claras',
    short_name: 'Cuentas Claras',
    description: 'Tu contador personal: cuentas, tarjetas, cuotas y vencimientos. Los datos quedan en tu teléfono.',
    lang: 'es-AR',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#F7F4EE',
    theme_color: '#14342B',
    categories: ['finance', 'productivity'],
    icons: [
      { src: '/iconos/icono-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/iconos/icono-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/iconos/icono-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
