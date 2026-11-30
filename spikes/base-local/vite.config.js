import { defineConfig } from 'vite';
import basicSsl from '@vitejs/plugin-basic-ssl';

// Modo "celular" (npm run celular): HTTPS con certificado de prueba y acceso desde la red local.
// El almacenamiento OPFS solo funciona en páginas seguras (HTTPS o localhost).
export default defineConfig(({ mode }) => {
  const celular = mode === 'celular';
  return {
    plugins: celular ? [basicSsl()] : [],
    server: {
      host: celular ? '0.0.0.0' : '127.0.0.1',
      // nip.io traduce "192-168-100-104.nip.io" a esa IP: da un enlace tocable en WhatsApp.
      allowedHosts: celular ? ['.nip.io'] : [],
      // No las necesita el VFS "opfs-sahpool"; se dejan para comparar con el VFS "opfs".
      headers: {
        'Cross-Origin-Opener-Policy': 'same-origin',
        'Cross-Origin-Embedder-Policy': 'require-corp',
      },
    },
    optimizeDeps: { exclude: ['@sqlite.org/sqlite-wasm'] },
    worker: { format: 'es' },
  };
});
