// Servidor local: solo los archivos de la app, solo en 127.0.0.1. Uso: node tools/serve.mjs [puerto]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = +process.argv[2] || 8805;
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.wasm': 'application/wasm', '.onnx': 'application/octet-stream', '.jpg': 'image/jpeg', '.png': 'image/png',
};
// Lista cerrada: en la carpeta hay también herramientas y documentos que no deben salir de ella.
const PUBLIC = /^(index\.html|(css|js|photos|vendor)(\/[\w-][\w.-]*)+|models\/[\w-]+\.onnx)$/;
// Otro nombre de servidor en la petición significa que una web ajena apunta su dominio a este equipo (DNS rebinding).
const HOSTS = new Set(['localhost', '127.0.0.1'].map(h => `${h}:${port}`));
const csp = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(fs.readFileSync(path.join(root, 'index.html'), 'utf8'))[1];
const HEADERS = {
  'Content-Security-Policy': `${csp}; frame-ancestors 'none'`, 'X-Frame-Options': 'DENY', 'X-Content-Type-Options': 'nosniff',
  'Cross-Origin-Resource-Policy': 'same-origin', 'Cross-Origin-Opener-Policy': 'same-origin', 'Referrer-Policy': 'same-origin', 'Cache-Control': 'no-store',
};

function fail(res, status) { if (res.headersSent) return res.destroy(); res.writeHead(status, HEADERS); res.end(); }

async function handle(req, res) {
  if (!HOSTS.has(req.headers.host)) return fail(res, 403);
  if (req.method !== 'GET' && req.method !== 'HEAD') return fail(res, 405);
  let name;
  try { name = decodeURIComponent(new URL('http://x' + req.url).pathname).slice(1) || 'index.html'; } catch { return fail(res, 400); }
  const type = MIME[path.extname(name).toLowerCase()];
  if (!PUBLIC.test(name) || !type) return fail(res, 404);
  const file = path.join(root, name), stat = await fs.promises.stat(file).catch(() => null);
  if (!stat?.isFile()) return fail(res, 404);
  res.writeHead(200, { ...HEADERS, 'Content-Type': type, 'Content-Length': stat.size });
  if (req.method === 'HEAD') return res.end();
  await pipeline(fs.createReadStream(file), res);
}

http.createServer((req, res) => { handle(req, res).catch(() => fail(res, 502)); }).on('error', e => {
  // Si ya hay un Safety Photo Reviewer abierto en ese puerto, no pasa nada: el navegador usará ese.
  if (e.code === 'EADDRINUSE') console.log(`El puerto ${port} ya está en uso (¿Safety Photo Reviewer ya abierto?). Usa http://localhost:${port}`);
  else console.error(e);
  process.exit(e.code === 'EADDRINUSE' ? 0 : 1);
}).listen(port, '127.0.0.1', () => console.log(`Safety Photo Reviewer en http://localhost:${port} · cierra esta ventana para pararlo`));
