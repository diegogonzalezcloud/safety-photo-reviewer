// Interfaz web de la prueba. Toda la lógica de análisis está en js/core (compartida con Node).
import { T, locale, translatePage } from './i18n.js';
import * as ort from '../vendor/ort/ort.all.min.mjs';
import { MODELS, STYLE, CHECKS } from './core/config.js';
import { analyze, toJSON } from './core/pipeline.js';
import { fetchModels } from './models.js';
import { mountReview, changed } from './review-ui.js';
import { mountHelp } from './help.js';
import './report-ui.js';
import { isVideoFile, newVideoCard, analyzeVideoCard } from './video-ui.js';

// Dentro de otra web no se arranca: podría taparse la interfaz para robar clics.
if (window.top !== window) { document.body.textContent = 'Safety Photo Reviewer'; throw new Error('Safety Photo Reviewer no funciona incrustada en otra web'); }

ort.env.wasm.wasmPaths = new URL('../vendor/ort/', import.meta.url).href;

const $ = s => document.querySelector(s);
const statusEl = $('#status');
const createCanvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
let sessions = null;
let queue = Promise.resolve();

function setStatus(text, cls = '') { statusEl.textContent = text; statusEl.className = 'status ' + cls; }

let loadMsg = '', loadError = '', loadId = 0, downloading = null;
const downloadListeners = new Set();

async function loadModels(backend) {
  const id = ++loadId; // si se cambia de motor a medias, solo cuenta la última carga
  const current = () => id === loadId;
  const progress = text => {
    if (!current()) return;
    loadMsg = text;
    setStatus(text);
  };
  sessions = null; loadError = '';
  $('#samples').disabled = true;
  setStatus(''); progress(T`Cargando modelos…`);
  let timer;
  try {
    if (backend === 'webgpu' && !navigator.gpu) throw Object.assign(new Error(T`Este navegador no ofrece WebGPU`), { engine: true });
    // Una sola descarga aunque se cambie de motor mientras tanto.
    downloading ||= fetchModels({ persons: MODELS.persons, ppe: MODELS.ppe }, t => { for (const f of downloadListeners) f(t); })
      .finally(() => { downloading = null; });
    downloadListeners.add(progress);
    const data = await downloading.finally(() => downloadListeners.delete(progress));
    if (!current()) return;
    const t0 = Date.now();
    const tick = () => {
      const s = Math.round((Date.now() - t0) / 1000);
      progress(T`Preparando el motor ${backend.toUpperCase()}… ${s} s` + (s >= 90 && backend === 'webgpu' ? T` · si no avanza, elige WASM en «Motor»` : ''));
    };
    tick(); timer = setInterval(tick, 1000);
    const opts = { executionProviders: backend === 'webgpu' ? ['webgpu', 'wasm'] : ['wasm'], graphOptimizationLevel: 'all' };
    const ready = {};
    try {
      for (const k of ['persons', 'ppe']) { ready[k] = await ort.InferenceSession.create(data[k], opts); if (!current()) return; }
    } catch (e) { throw Object.assign(e, { engine: true }); }
    sessions = ready;
    setStatus(T`Modelos listos · ${backend.toUpperCase()}`, 'ready');
    $('#samples').disabled = false;
  } catch (e) {
    if (!current()) return;
    if (e.engine && backend === 'webgpu') { $('#backend').value = 'wasm'; return loadModels('wasm'); }
    loadError = e.message;
    setStatus(T`Error al cargar los modelos: ` + e.message, 'error');
  } finally { clearInterval(timer); }
}

const STATE_LABEL = Object.fromEntries(Object.entries(STYLE.states).map(([k, s]) => [k, s.label]));
const badge = (state, deduced) => `<span class="st ${state}">${STATE_LABEL[state]}${deduced ? ' *' : ''}</span>`;

function loadImage(src) {
  return new Promise((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = () => rej(new Error(T`el navegador no puede abrir esta imagen (¿formato HEIC o archivo dañado?)`));
    i.src = src;
  });
}

// src: URL de la imagen, o función async que la devuelve.
function newCard(name) {
  const card = $('#card').content.firstElementChild.cloneNode(true);
  card.classList.add('loading');
  card.querySelector('.name').textContent = name;
  card.querySelector('.verdict').textContent = T`En cola…`;
  $('#results').prepend(card);
  return card;
}

function cardError(card, msg) {
  card.classList.remove('loading');
  card.classList.add('failed');
  const v = card.querySelector('.verdict');
  v.className = 'verdict ko';
  v.textContent = T`No se pudo analizar: ` + msg;
  changed();
}

// Espera a que los modelos estén cargados (las fotos soltadas antes no se pierden).
async function waitModels(card) {
  while (!sessions) {
    if (loadError) throw new Error(loadError);
    card.querySelector('.verdict').textContent = T`En espera · ${loadMsg}`;
    await new Promise(r => setTimeout(r, 300));
  }
}

async function analyzeOne(card, name, src, extra = {}) {
  await waitModels(card);
  card.querySelector('.verdict').textContent = T`Analizando…`;
  if (typeof src === 'function') src = await src();
  const image = await loadImage(src);
  const meta = { ...extra, source: name, date: new Date().toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' }) };
  const r = await analyze({ ort, sessions, createCanvas, image, width: image.naturalWidth, height: image.naturalHeight, meta });
  const s = r.summary;

  const blob = await new Promise(res => r.canvas.toBlob(res, 'image/jpeg', 0.9));
  const imgUrl = URL.createObjectURL(blob);
  card.querySelector('.card-img img').src = imgUrl;
  const base = name.replace(/\.\w+$/, '');
  Object.assign(card.querySelector('.dl-img'), { href: imgUrl, download: base + '.marked.jpg' });
  const json = toJSON(r, meta);
  const jsonUrl = URL.createObjectURL(new Blob([JSON.stringify(json, null, 2)], { type: 'application/json' }));
  Object.assign(card.querySelector('.dl-json'), { href: jsonUrl, download: base + '.json' });

  const v = card.querySelector('.verdict');
  v.className = 'verdict ' + s.result;
  v.innerHTML = T`<b>${s.workers} trabajadores</b><br>${s.compliant} cumplen · ${s.nonCompliant} no cumplen · ${s.unverifiable} no verificables` +
    T`<br>Casco: ${s.checks.casco.ok} sí · ${s.checks.casco.ko} no · ${s.checks.casco.nv} ?` +
    T`<br>Chaleco: ${s.checks.chaleco.ok} sí · ${s.checks.chaleco.ko} no · ${s.checks.chaleco.nv} ?`;
  card.querySelector('tbody').innerHTML = r.people.map(p =>
    `<tr><td>${p.id}${p.inferred ? T` (inferida)` : ''}</td><td>${badge(p.checks.casco, p.deduced.casco)}</td>` +
    `<td>${badge(p.checks.chaleco, p.deduced.chaleco)}</td><td>${p.score.toFixed(2)}</td></tr>`).join('');
  const capture = { blob, url: imgUrl, name: base + '.marked.jpg' };
  mountReview(card, {
    name, people: r.people.map(p => ({ id: p.id, checks: p.checks })), date: meta.date,
    faults: ['ko', 'nv'].flatMap(state => r.people.flatMap(p => CHECKS.filter(c => p.checks[c.key] === state)
      .map(c => ({ person: p.id, check: c.key, deduced: !!p.deduced[c.key], manual: state === 'nv', capture })))),
  });
  card.querySelector('.timing').textContent =
    T`Inferencia ${r.timings.inferenceMs} ms · total ${r.timings.totalMs} ms · ${r.detections.length} detecciones · * = deducido`;
  card.querySelector('.raw').textContent = r.detections
    .map(d => `${d.cls.padEnd(15)} ${d.score.toFixed(2)}  ${d.owner != null ? T`recorte` : T`foto completa`}`).join('\n');
  card.classList.remove('loading');
  changed();
}

// Las fotos se analizan de una en una, en orden.
// La tarjeta aparece en el acto; el análisis espera su turno (y a que los modelos estén listos).
function enqueue(name, src, extra) {
  const card = newCard(name);
  queue = queue.then(() => analyzeOne(card, name, src, extra)).catch(e => cardError(card, e.message));
}

function enqueueVideo(name, src, extra) {
  const card = newVideoCard(name);
  queue = queue.then(async () => {
    await waitModels(card);
    if (typeof src === 'function') { src = await src(); }
    await analyzeVideoCard(card, name, src, { ort, sessions, createCanvas, extra });
  }).catch(e => { card.querySelector('progress').hidden = true; cardError(card, e.message); });
}

const IMAGE_EXT = /\.(jpe?g|png|webp|gif|bmp|avif|heic|heif)$/i;

function addFiles(files) {
  let n = 0;
  for (const f of files) {
    if (isVideoFile(f)) { enqueueVideo(f.name, URL.createObjectURL(f)); n++; continue; }
    // Algunos orígenes entregan el archivo sin tipo: se acepta también por extensión.
    if (!f.type.startsWith('image/') && !IMAGE_EXT.test(f.name)) continue;
    enqueue(f.name, URL.createObjectURL(f)); n++;
  }
  return n;
}

// Imagen arrastrada desde otra web: solo vale si viene incrustada (data:). La app no se conecta a ninguna otra web.
async function urlToObjectUrl(url) {
  if (!/^data:/i.test(url)) throw new Error(T`la app no se conecta a otras webs. Guarda la imagen en el equipo y suelta el archivo.`);
  return URL.createObjectURL(await (await fetch(url)).blob());
}

function handleDrop(dt) {
  if (dt.files?.length) {
    const n = addFiles(dt.files);
    if (!n) setStatus(T`Ninguno de los archivos soltados es una foto o un vídeo`, 'error');
    return;
  }
  const html = dt.getData('text/html');
  const src = html && new DOMParser().parseFromString(html, 'text/html').querySelector('img')?.getAttribute('src'); // documento inerte: no carga ni ejecuta nada
  const url = [src, ...(dt.getData('text/uri-list') || '').split(/\r?\n/)].find(l => /^(https?:|data:image\/)/i.test(l || ''));
  if (url) enqueue(/^https:/i.test(url) && url.split(/[?#]/)[0].split('/').pop().slice(0, 100) || 'web.jpg', () => urlToObjectUrl(url));
  else setStatus(T`No se ha recibido ninguna imagen al soltar`, 'error');
}

$('#results').addEventListener('click', e => { if (e.target.closest('.remove')) e.target.closest('.card').remove(); });
$('#files').addEventListener('change', e => { addFiles(e.target.files); e.target.value = ''; });
$('#backend').addEventListener('change', e => loadModels(e.target.value));
$('#samples').addEventListener('click', async () => {
  const list = await (await fetch('photos/manifest.json')).json();
  for (const f of list) enqueue(f, 'photos/' + encodeURIComponent(f));
});
const drop = $('#drop');
for (const ev of ['dragenter', 'dragover']) document.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); });
for (const ev of ['dragleave', 'drop']) document.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); });
document.addEventListener('drop', e => handleDrop(e.dataTransfer));

document.documentElement.style.setProperty('--ok', STYLE.states.ok.color);
document.documentElement.style.setProperty('--ko', STYLE.states.ko.color);
document.documentElement.style.setProperty('--nv', STYLE.states.nv.color);
loadModels(navigator.gpu ? 'webgpu' : 'wasm');
translatePage();
mountHelp();
