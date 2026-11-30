/*
 * Service worker de Cuentas Claras: permite abrir la app sin conexión.
 * Solo guarda en caché los archivos de la aplicación (código, estilos, SQLite, íconos).
 * Tus datos NO pasan por acá: viven en la base local del navegador (OPFS) y nunca se envían a ningún servidor.
 */
const VERSION = 'cc-v1';
const ESENCIALES = ['/', '/manifest.webmanifest', '/sqlite-wasm/index.mjs', '/sqlite-wasm/sqlite3.wasm', '/iconos/icono-192.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(ESENCIALES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((claves) => Promise.all(claves.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Páginas: primero la red (para tener la última versión); si no hay conexión, la copia guardada.
  if (request.mode === 'navigate') {
    e.respondWith(
      fetch(request)
        .then((r) => { const copia = r.clone(); caches.open(VERSION).then((c) => c.put('/', copia)); return r; })
        .catch(() => caches.match('/').then((r) => r ?? Response.error())),
    );
    return;
  }

  // Archivos de la app (llevan versión en el nombre o no cambian): primero la caché.
  if (url.pathname.startsWith('/_next/static/') || url.pathname.startsWith('/sqlite-wasm/') || url.pathname.startsWith('/iconos/')) {
    e.respondWith(
      caches.match(request).then((guardada) => guardada ?? fetch(request).then((r) => {
        if (r.ok) { const copia = r.clone(); caches.open(VERSION).then((c) => c.put(request, copia)); }
        return r;
      })),
    );
  }
});
