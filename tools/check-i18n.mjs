// Comprueba que todos los textos de la app tienen traducción y que no sobra ninguna. Uso: node tools/check-i18n.mjs
import fs from 'node:fs';
import en from '../js/i18n/en.js';
import it from '../js/i18n/it.js';

const root = new URL('../', import.meta.url), keys = new Map();
const add = (k, f) => keys.set(k, f);

// Lee una plantilla desde su acento grave inicial. Devuelve [clave, posición final].
function template(s, i) {
  let key = '', n = 0;
  for (i++; s[i] !== '`';) {
    if (s[i] === '\\') { key += s[i + 1] === 'n' ? '\n' : s[i + 1]; i += 2; }
    else if (s.startsWith('${', i)) {
      for (let d = (i += 2, 1); d;) {
        if (s[i] === '`') { i = template(s, i)[1]; continue; }
        if (s[i] === "'") { i = s.indexOf("'", i + 1) + 1; continue; }
        if (s[i] === '{') d++; else if (s[i] === '}') d--;
        i++;
      }
      key += `{${n++}}`;
    } else key += s[i++];
  }
  return [key, i + 1];
}
for (const dir of ['js/', 'js/core/']) for (const f of fs.readdirSync(new URL(dir, root)).filter(f => f.endsWith('.js') && f !== 'i18n.js')) {
  const s = fs.readFileSync(new URL(dir + f, root), 'utf8');
  for (const m of s.matchAll(/(?<![\w$])T`/g)) add(template(s, m.index + 1)[0], dir + f);
}
const html = fs.readFileSync(new URL('index.html', root), 'utf8').replace(/<script[\s\S]*?<\/script>/g, '');
for (const m of html.matchAll(/>([^<>]+)</g)) { const k = m[1].trim().replace(/\s+/g, ' '); if (/\p{L}{2}/u.test(k)) add(k, 'index.html'); }
for (const m of html.matchAll(/(?:placeholder|alt|aria-label|title)="([^"]+)"/g)) add(m[1], 'index.html');

const SAME = new Set(['Safety Photo Reviewer', 'WebGPU (GPU)', 'WASM (CPU)', 'Conf.']); // iguales en todos los idiomas
const holes = k => (k.match(/\{\d+\}/g) || []).sort().join();
let bad = 0;
for (const [name, d] of Object.entries({ en, it })) {
  for (const [k, f] of keys) if (!(k in d) && !SAME.has(k)) { bad++; console.log(`${name} falta (${f}): ${JSON.stringify(k)}`); }
  for (const [k, v] of Object.entries(d)) {
    if (!keys.has(k)) { bad++; console.log(`${name} sobra: ${JSON.stringify(k)}`); }
    else if (holes(k) !== holes(v)) { bad++; console.log(`${name} huecos distintos: ${JSON.stringify(k)}`); }
  }
}
console.log(bad ? `${bad} problemas` : `${keys.size} textos, completos en los 3 idiomas`);
process.exitCode = bad ? 1 : 0;
