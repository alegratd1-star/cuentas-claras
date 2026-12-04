// Sirve la versión de producción por HTTPS en la red local, para probar en el celular.
// No publica nada en internet: solo la ven los dispositivos conectados al mismo WiFi.
// Uso: npm run celular   (antes: npm run build)
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:https';
import { request as requestHttp } from 'node:http';
import { networkInterfaces } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const PUERTO_APP = 4331;     // next start, solo local
const PUERTO_HTTPS = 4333;   // lo que abre el celular

const app = spawn(process.execPath, [join(raiz, 'node_modules', 'next', 'dist', 'bin', 'next'), 'start', '--port', String(PUERTO_APP), '--hostname', '127.0.0.1'], { cwd: raiz, stdio: 'inherit' });
process.on('exit', () => app.kill());
process.on('SIGINT', () => process.exit());

const tls = { key: readFileSync(join(raiz, '.certs', 'clave.pem')), cert: readFileSync(join(raiz, '.certs', 'cert.pem')) };

createServer(tls, (req, res) => {
  const p = requestHttp({ host: '127.0.0.1', port: PUERTO_APP, path: req.url, method: req.method, headers: { ...req.headers, host: `127.0.0.1:${PUERTO_APP}` } }, (r) => {
    res.writeHead(r.statusCode ?? 502, r.headers);
    r.pipe(res);
  });
  p.on('error', () => { res.writeHead(502, { 'content-type': 'text/plain; charset=utf-8' }); res.end('La app todavía está arrancando. Recargá en unos segundos.'); });
  req.pipe(p);
}).listen(PUERTO_HTTPS, '0.0.0.0', () => {
  const ips = Object.values(networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => i.address);
  console.log('\nAbrí en el celular (mismo WiFi):');
  for (const ip of ips) console.log(`  https://${ip.replace(/\./g, '-')}.nip.io:${PUERTO_HTTPS}/`);
  console.log('\nEl aviso de "conexión no privada" es esperable (certificado propio): tocá Configuración avanzada → Continuar.\n');
});
