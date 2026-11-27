import { defineConfig } from 'vite';

// Cabeceras de aislamiento: no las necesita el VFS "opfs-sahpool",
// pero se dejan para poder comparar con el VFS "opfs" si hiciera falta.
export default defineConfig({
  server: {
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
    },
  },
  optimizeDeps: { exclude: ['@sqlite.org/sqlite-wasm'] },
  worker: { format: 'es' },
});
