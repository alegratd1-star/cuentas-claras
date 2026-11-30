// Copia SQLite-WASM a /public para servirlo tal cual: el empaquetador de Next (Turbopack)
// no puede procesar sus workers internos. Se ejecuta antes de "dev" y "build".
import { cpSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const origen = join(raiz, 'node_modules', '@sqlite.org', 'sqlite-wasm', 'dist');
const destino = join(raiz, 'public', 'sqlite-wasm');
const version = JSON.parse(readFileSync(join(origen, '..', 'package.json'), 'utf8')).version;

mkdirSync(destino, { recursive: true });
for (const f of ['index.mjs', 'sqlite3.wasm', 'sqlite3-opfs-async-proxy.js', 'sqlite3-worker1.mjs']) {
  cpSync(join(origen, f), join(destino, f));
}
console.log(`SQLite-WASM ${version} copiado a public/sqlite-wasm`);
