// Descarga de los modelos (unos 80 MB) con avance, reintentos y copia guardada en el navegador.
// Cada modelo se comprueba con la suma SHA-256 de js/core/config.js: ni a medias, ni de otra versión, ni alterado.
import { T } from './i18n.js';

const CACHE = 'spr-models-1';
const STALL_MS = 60000, TRIES = 3;

async function download(url, onBytes) {
  const ctl = new AbortController();
  let timer;
  const alive = () => { clearTimeout(timer); timer = setTimeout(() => ctl.abort(), STALL_MS); }; // solo corta si no llega nada
  alive();
  try {
    const r = await fetch(url, { signal: ctl.signal, cache: 'no-cache' });
    if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status} en ${url}`), { fatal: r.status < 500 });
    // Con compresión, Content-Length no es el tamaño real.
    const total = r.headers.get('content-encoding') ? 0 : +r.headers.get('content-length') || 0;
    const parts = [], reader = r.body.getReader();
    let got = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      alive(); parts.push(value); got += value.length; onBytes(got, total);
    }
    return new Blob(parts);
  } finally { clearTimeout(timer); }
}

async function valid(buffer, sha256) {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', buffer));
  return [...h].map(b => b.toString(16).padStart(2, '0')).join('') === sha256;
}

async function getModel({ file: url, sha256 }, onBytes) {
  const cache = await globalThis.caches?.open(CACHE).catch(() => null);
  const hit = await cache?.match(url).catch(() => null);
  if (hit) {
    const data = await hit.arrayBuffer();
    if (await valid(data, sha256)) return new Uint8Array(data);
    await cache.delete(url);
  }
  for (let i = 1; ; i++) {
    try {
      const blob = await download(url, onBytes), data = await blob.arrayBuffer();
      if (!await valid(data, sha256)) throw Object.assign(new Error(T`${url} no es el archivo previsto`), { fatal: i > 1 });
      await cache?.put(url, new Response(blob)).catch(() => {}); // sin espacio: se usa igual, sin guardar
      return new Uint8Array(data);
    } catch (e) {
      if (e.fatal || i >= TRIES) throw new Error(T`no se pudieron descargar los modelos (${e.name === 'AbortError' ? T`la conexión se ha parado` : e.message}). Recarga la página para reintentarlo`);
      await new Promise(r => setTimeout(r, 2000 * i));
    }
  }
}

// files: { clave: { file, sha256 } } → { clave: Uint8Array }. onProgress(texto).
export async function fetchModels(files, onProgress) {
  const seen = {};
  const mb = n => Math.round(n / 1048576);
  const entries = await Promise.all(Object.entries(files).map(async ([k, model]) => [k, await getModel(model, (got, total) => {
    seen[k] = { got, total };
    const all = Object.values(seen), sum = f => all.reduce((s, x) => s + x[f], 0);
    onProgress(T`Descargando modelos: ${mb(sum('got'))}${all.every(x => x.total) ? T` de ${mb(sum('total'))}` : ''} MB`);
  })]));
  return Object.fromEntries(entries);
}
