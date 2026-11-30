import type { Metadata, Viewport } from 'next';
import Script from 'next/script';
import './globals.css';

export const metadata: Metadata = {
  title: 'Cuentas Claras',
  description: 'Tu contador personal: cuentas, tarjetas, cuotas y vencimientos en un solo lugar.',
  applicationName: 'Cuentas Claras',
  icons: {
    icon: [{ url: '/iconos/favicon-32.png', sizes: '32x32', type: 'image/png' }, { url: '/iconos/icono-192.png', sizes: '192x192', type: 'image/png' }],
    apple: '/iconos/apple-touch-icon.png',
  },
  appleWebApp: { capable: true, title: 'Cuentas Claras', statusBarStyle: 'default' },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#14342B' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es-AR">
      <body className="font-sans antialiased">
        {children}
        {/* Uso sin conexión: solo en la versión publicada (en desarrollo interferiría con la recarga en caliente). */}
        {process.env.NODE_ENV === 'production' && (
          <Script id="registrar-sw" strategy="afterInteractive">
            {`if ('serviceWorker' in navigator) { const r = () => navigator.serviceWorker.register('/sw.js').catch(() => {}); document.readyState === 'complete' ? r() : window.addEventListener('load', r); }`}
          </Script>
        )}
      </body>
    </html>
  );
}
