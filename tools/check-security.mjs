// Ataques de prueba contra el servidor local y comprobaciones fijas de seguridad. Uso: node tools/check-security.mjs
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), port = 18805;
let bad = 0;
const check = (name, ok, got = '') => { if (!ok) bad++; console.log(`${ok ? 'bien ' : 'FALLO'}  ${name}${ok ? '' : '  → ' + got}`); };

// Petición en bruto: fetch() normaliza las rutas y no deja cambiar Host.
const get = (target, headers = {}, method = 'GET') => new Promise(res => {
  const r = http.request({ host: '127.0.0.1', port, path: target, method, headers: { Host: `localhost:${port}`, ...headers } }, m => {
    const parts = []; m.on('data', d => parts.push(d)); m.on('end', () => res({ status: m.statusCode, headers: m.headers, body: Buffer.concat(parts).toString('latin1') }));
  });
  r.on('error', e => res({ status: 0, headers: {}, body: e.message })); r.end();
});

const server = spawn(process.execPath, [path.join(root, 'tools/serve.mjs'), String(port)], { stdio: 'ignore' });
try {
  for (let i = 0; i < 50 && !(await get('/')).status; i++) await new Promise(r => setTimeout(r, 100));
  let r = await get('/');
  check('la app se sirve', r.status === 200 && /Safety Photo Reviewer/.test(r.body), r.status);
  check('cabeceras: no se puede incrustar y sin adivinar tipos', /frame-ancestors 'none'/.test(r.headers['content-security-policy'] || '') && r.headers['x-content-type-options'] === 'nosniff', JSON.stringify(r.headers));
  for (const p of ['/js/app.js', '/css/app.css', '/models/best_640.onnx', '/photos/manifest.json']) { r = await get(p, {}, 'HEAD'); check(`se sirve ${p}`, r.status === 200, r.status); }
  for (const p of ['/package.json', '/README.md', '/tools/serve.mjs', '/.gitignore', '/models/MODEL_CARD.md', '/js/../package.json',
    '/js/..%2fpackage.json', '/js/..%5cpackage.json', '/..%2f..%2f..%2f..%2fWindows/win.ini', `/..%2f${path.basename(root)}Otra/x.js`, '/js/app.js%00.html', '/js/app.js::$DATA']) {
    r = await get(p); check(`no se sirve ${p}`, r.status >= 400, r.status);
  }
  for (const p of ['/%', '//', '/%E0%A4%A']) { await get(p); r = await get('/'); check(`sigue en pie tras ${p}`, r.status === 200, r.body); if (r.status !== 200) throw new Error('el servidor se ha caído'); }
  r = await get('/js/app.js', { Host: `atacante.example:${port}` }); check('rechaza otro nombre de servidor (DNS rebinding)', r.status === 403, r.status);
  r = await get('/', {}, 'POST'); check('rechaza POST', r.status === 405, r.status);
} catch (e) { check(e.message, false); } finally { server.kill(); }

// Reglas fijas
const read = f => fs.readFileSync(path.join(root, f), 'utf8'), sha = f => createHash('sha256').update(fs.readFileSync(path.join(root, f))).digest('hex');
const html = read('index.html'), csp = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(html)?.[1] || '';
check('index.html lleva CSP sin código ajeno', /script-src 'self' 'wasm-unsafe-eval'(;|$)/.test(csp) && /default-src 'none'/.test(csp), csp);
check('la CSP no deja enviar nada a otra web', /connect-src 'self' data: blob:(;|$)/.test(csp) && /img-src 'self' data: blob:(;|$)/.test(csp) && !/https?:/.test(csp), csp);
check('index.html no tiene código incrustado', !/<script(?![^>]*\bsrc=)/.test(html) && !/\son\w+=/.test(html));
const { MODELS } = await import('../js/core/config.js');
for (const m of Object.values(MODELS)) check(`${m.file} es el modelo previsto`, sha(m.file) === m.sha256, sha(m.file));
for (const d of ['vendor/ort/', 'vendor/jspdf/']) for (const l of read(d + 'SHA256SUMS').trim().split('\n')) { const [h, f] = l.split(/\s+/); check(`${d}${f} sin cambios`, sha(d + f) === h); }
console.log(bad ? `\n${bad} fallos` : '\nTodo bien');
process.exitCode = bad ? 1 : 0;
