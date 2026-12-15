// Tarjeta de vídeo: análisis con progreso, reproductor con cajas encima, línea de tiempo e incidencias.
import { T, locale } from './i18n.js';
import { CHECKS, STYLE, VIDEO, missingText } from './core/config.js';
import { analyzeVideo, videoToJSON, fmtTime } from './core/video.js';
import { mountReview, changed } from './review-ui.js';
import { boxAt } from './core/track.js';

export const isVideoFile = f => f.type.startsWith('video/') || /\.(mp4|mov|m4v|webm)$/i.test(f.name);
const LABEL = Object.fromEntries(Object.entries(STYLE.states).map(([k, s]) => [k, s.label]));
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

function once(target, event, ms, message) {
  return new Promise((res, rej) => {
    const done = fn => v => { clearTimeout(timer); target.removeEventListener(event, ok); target.removeEventListener('error', bad); fn(v); };
    const ok = done(res), bad = done(() => rej(new Error(message)));
    const timer = setTimeout(bad, ms);
    target.addEventListener(event, ok); target.addEventListener('error', bad);
  });
}

async function openVideo(src) {
  const bad = T`el navegador no puede abrir este vídeo. Prueba con MP4 en H.264 (los .mov de iPhone suelen ser HEVC).`;
  const v = document.createElement('video');
  v.muted = true; v.playsInline = true; v.preload = 'auto';
  const ready = once(v, 'loadeddata', 30000, bad);
  v.src = src;
  await ready;
  if (!v.videoWidth || !Number.isFinite(v.duration)) throw new Error(bad);
  return v;
}

export function newVideoCard(name) {
  const card = document.querySelector('#video-card').content.firstElementChild.cloneNode(true);
  card.classList.add('loading');
  card.querySelector('.name').textContent = name;
  card.querySelector('.verdict').textContent = T`En cola…`;
  document.querySelector('#results').prepend(card);
  return card;
}

export async function analyzeVideoCard(card, name, src, { ort, sessions, createCanvas, extra = {} }) {
  const verdict = card.querySelector('.verdict'), bar = card.querySelector('progress');
  verdict.textContent = T`Abriendo el vídeo…`;
  const reader = await openVideo(src);
  const k = Math.min(1, VIDEO.maxSide / Math.max(reader.videoWidth, reader.videoHeight));
  const width = Math.round(reader.videoWidth * k), height = Math.round(reader.videoHeight * k);
  const frame = createCanvas(width, height), fctx = frame.getContext('2d');
  const getFrame = async t => {
    const at = Math.min(t, Math.max(0, reader.duration - 0.05));
    if (Math.abs(reader.currentTime - at) > 1e-3) {
      const seeked = once(reader, 'seeked', 15000, T`no se pudo leer el vídeo en ` + fmtTime(at));
      reader.currentTime = at;
      await seeked;
    }
    fctx.drawImage(reader, 0, 0, width, height);
    return frame;
  };

  const meta = { ...extra, source: name, date: new Date().toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' }) };
  const start = Date.now();
  bar.hidden = false;
  const r = await analyzeVideo({
    ort, sessions, createCanvas, getFrame, duration: reader.duration, width, height, meta,
    onProgress: (f, t) => {
      bar.value = f;
      const left = (Date.now() - start) / f * (1 - f) / 1000;
      verdict.textContent = T`Analizando ${fmtTime(t)} de ${fmtTime(reader.duration)} · quedan unos ${Math.ceil(left)} s`;
    },
  });
  bar.hidden = true;
  reader.removeAttribute('src'); reader.load();

  // Resumen
  const s = r.summary;
  verdict.className = 'verdict ' + s.result;
  verdict.replaceChildren(
    el('b', '', T`${s.workers} ${s.workers === 1 ? T`persona` : T`personas`} · máximo a la vez: ${s.maxSimultaneous}`),
    el('div', '', T`${s.compliant} cumplen · ${s.nonCompliant} no cumplen · ${s.unverifiable} no verificables`));
  if (s.tooSmall) verdict.append(el('div', 'note', T`${s.tooSmall} ${s.tooSmall === 1 ? T`se ve` : T`se ven`} demasiado lejos para comprobar sus EPI (menos de ${VIDEO.minPpePx} px de alto).`));

  // Reproductor con cajas
  const player = card.querySelector('video'), overlay = card.querySelector('canvas');
  player.src = src;
  drawOverlay(player, overlay, r.people, width, height);
  const goto = t => { player.pause(); player.currentTime = t; };

  // Línea de tiempo: una fila por persona
  const line = card.querySelector('.timeline');
  for (const p of r.people) {
    const row = el('div', 'tl-row'), track = el('div', 'tl-track'), seg = el('button', 'tl-seg');
    const from = p.history[0].t, to = p.history.at(-1).t;
    seg.style.left = from / r.duration * 100 + '%';
    seg.style.width = Math.max(1, (to - from) / r.duration * 100) + '%';
    seg.style.background = STYLE.states[p.state].color;
    seg.title = `${p.id}: ${fmtTime(from)}–${fmtTime(to)}`;
    seg.setAttribute('aria-label', T`Ir a ` + seg.title);
    seg.addEventListener('click', () => goto(from));
    track.append(seg); row.append(el('span', 'tl-id', p.id), track); line.append(row);
  }

  // Tabla de personas
  const body = card.querySelector('tbody');
  for (const p of r.people) {
    const tr = el('tr');
    tr.append(el('td', '', p.id), el('td', '', `${fmtTime(p.history[0].t)}–${fmtTime(p.history.at(-1).t)}`));
    for (const c of CHECKS) { const td = el('td'); td.append(el('span', 'st ' + p.checks[c.key], LABEL[p.checks[c.key]] + (p.deduced[c.key] ? ' *' : ''))); tr.append(td); }
    body.append(tr);
  }

  // Incidencias
  const list = card.querySelector('.incidents');
  if (!r.incidents.length) list.append(el('li', 'none', T`Ninguna falta mantenida al menos ${VIDEO.persistS} s.`));
  for (const i of r.incidents) {
    const li = el('li'), b = el('button', 'link', `${i.person} ${missingText(i.check)}${i.deduced ? ' *' : ''} · ${fmtTime(i.from)}–${fmtTime(i.to)}`);
    b.addEventListener('click', () => goto(i.t));
    li.append(b); list.append(li);
  }

  // Capturas marcadas y JSON
  const base = name.replace(/\.\w+$/, ''), shots = card.querySelector('.shots');
  for (const [i, snap] of r.snapshots.entries()) {
    const blob = await new Promise(res => snap.canvas.toBlob(res, 'image/jpeg', 0.9)), url = URL.createObjectURL(blob);
    const a = el('a', 'shot'), img = el('img');
    const label = snap.incidents.length ? snap.incidents.map(x => `${x.person} ${missingText(x.check)}`).join(', ') : snap.peak ? T`Momento con más gente`
      : [...new Set(r.unverified.filter(u => u.shot === snap.t).map(u => u.person))].join(', ') + T` sin verificar`;
    a.href = url; a.download = `${base}.capture${i + 1}.jpg`; img.src = url; img.alt = label;
    snap.capture = { blob, url, name: a.download };
    a.append(img, el('span', '', `${fmtTime(snap.t)} · ${label}`)); shots.append(a);
  }
  mountReview(card, {
    name, people: r.people.map(p => ({ id: p.id, checks: p.checks })), date: meta.date, onSeek: f => goto(f.t),
    faults: [...r.incidents, ...r.unverified].map(i => ({
      person: i.person, check: i.check, deduced: i.deduced, t: i.t, when: `${fmtTime(i.from)}–${fmtTime(i.to)}`,
      manual: 'shot' in i, // la app no pudo verificarlo: lo decide quien revisa
      capture: r.snapshots.find(s => 'shot' in i ? s.t === i.shot : s.incidents.includes(i))?.capture,
    })),
  });
  const json = new Blob([JSON.stringify(videoToJSON(r, meta), null, 2)], { type: 'application/json' });
  Object.assign(card.querySelector('.dl-json'), { href: URL.createObjectURL(json), download: base + '.json' });
  card.querySelector('.timing').textContent = T`${r.samples} fotogramas analizados en ${(r.timings.totalMs / 1000).toFixed(1)} s · * = deducido`;
  card.classList.remove('loading');
  changed();
}

// Dibuja las cajas sobre el vídeo, siguiendo la reproducción.
function drawOverlay(player, overlay, people, width, height) {
  overlay.width = width; overlay.height = height;
  const ctx = overlay.getContext('2d'), u = Math.max(width, height) / 900;
  const draw = () => {
    ctx.clearRect(0, 0, width, height);
    for (const p of people) {
      const b = boxAt(p.history, player.currentTime);
      if (!b) continue;
      ctx.strokeStyle = STYLE.states[p.state].color; ctx.lineWidth = 2.5 * u;
      ctx.strokeRect(b.x1, b.y1, b.x2 - b.x1, b.y2 - b.y1);
      ctx.font = `700 ${14 * u}px ${STYLE.font}`; ctx.textBaseline = 'middle';
      const parts = [[p.id, '#222222'], ...CHECKS.map(c => [c.tag, STYLE.states[p.checks[c.key]].color])];
      let x = b.x1; const h = 19 * u, y = b.y1 - h - 2 * u < 0 ? b.y1 + 2 * u : b.y1 - h - 2 * u;
      for (const [text, color] of parts) {
        const w = ctx.measureText(text).width + 9 * u;
        ctx.fillStyle = color; ctx.fillRect(x, y, w, h);
        ctx.fillStyle = '#FFFFFF'; ctx.fillText(text, x + 4.5 * u, y + h / 2);
        x += w + 2 * u;
      }
    }
  };
  const loop = () => { draw(); if (!player.paused && !player.ended) requestAnimationFrame(loop); };
  player.addEventListener('play', loop);
  for (const ev of ['seeked', 'loadeddata', 'pause']) player.addEventListener(ev, draw);
}
