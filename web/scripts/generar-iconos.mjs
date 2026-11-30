// Genera los íconos PNG de la app (sin dependencias): fondo verde tinta y un check claro.
// Uso: node scripts/generar-iconos.mjs  → escribe public/iconos/*.png
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'iconos');
mkdirSync(raiz, { recursive: true });

const TINTA = [0x14, 0x34, 0x2b];
const PAPEL = [0xf7, 0xf4, 0xee];
const POSITIVO = [0x2e, 0x8b, 0x6e];

const crcTabla = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTabla[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function bloque(tipo, datos) {
  const largo = Buffer.alloc(4); largo.writeUInt32BE(datos.length);
  const td = Buffer.concat([Buffer.from(tipo), datos]);
  const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
  return Buffer.concat([largo, td, c]);
}

/** Distancia de un punto a un segmento. */
function dist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/** `margen`: para íconos "maskable" el dibujo va más chico (zona segura del 80 %). */
function icono(tam, { redondeado, margen }) {
  const filas = [];
  const radio = redondeado ? tam * 0.22 : 0;
  const esc = margen ? 0.72 : 1;
  for (let y = 0; y < tam; y++) {
    const fila = Buffer.alloc(1 + tam * 4);
    for (let x = 0; x < tam; x++) {
      // Muestreo 3x3 para bordes suaves.
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < 3; sy++) for (let sx = 0; sx < 3; sx++) {
        const px = x + (sx + 0.5) / 3, py = y + (sy + 0.5) / 3;
        // Fondo (cuadrado con esquinas redondeadas si corresponde).
        const cx = Math.min(Math.max(px, radio), tam - radio), cy = Math.min(Math.max(py, radio), tam - radio);
        if (radio && Math.hypot(px - cx, py - cy) > radio) continue;
        // Coordenadas normalizadas centradas.
        const u = (px / tam - 0.5) / esc + 0.5, v = (py / tam - 0.5) / esc + 0.5;
        // Barra inferior (renglón de libro contable) y check.
        const enCheck = dist(u, v, 0.27, 0.50, 0.43, 0.65) < 0.065 || dist(u, v, 0.43, 0.65, 0.74, 0.33) < 0.065;
        const enRenglon = u > 0.24 && u < 0.76 && Math.abs(v - 0.80) < 0.022;
        const col = enCheck ? PAPEL : enRenglon ? POSITIVO : TINTA;
        r += col[0]; g += col[1]; b += col[2]; a += 255;
      }
      const n = 9;
      fila[1 + x * 4] = Math.round(r / Math.max(1, a / 255));
      fila[2 + x * 4] = Math.round(g / Math.max(1, a / 255));
      fila[3 + x * 4] = Math.round(b / Math.max(1, a / 255));
      fila[4 + x * 4] = Math.round(a / n);
    }
    filas.push(fila);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(tam, 0); ihdr.writeUInt32BE(tam, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    bloque('IHDR', ihdr), bloque('IDAT', deflateSync(Buffer.concat(filas), { level: 9 })), bloque('IEND', Buffer.alloc(0)),
  ]);
}

const salidas = [
  ['icono-192.png', 192, { redondeado: true, margen: false }],
  ['icono-512.png', 512, { redondeado: true, margen: false }],
  ['icono-maskable-512.png', 512, { redondeado: false, margen: true }],
  ['apple-touch-icon.png', 180, { redondeado: false, margen: false }],
  ['favicon-32.png', 32, { redondeado: true, margen: false }],
];
for (const [nombre, tam, op] of salidas) {
  writeFileSync(join(raiz, nombre), icono(tam, op));
  console.log('✓', nombre);
}
