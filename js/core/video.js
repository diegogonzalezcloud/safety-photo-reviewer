// Análisis de vídeo. Igual que pipeline.js, no depende del navegador: quien llama aporta
// getFrame(t) → imagen o canvas del instante t (segundos), ya girada y a tamaño width × height.
import { MODELS, MODEL_LABEL, CHECKS, THRESHOLDS, VIDEO } from './config.js';
import { iou, letterbox } from './detect.js';
import { runModel, cropRect, headRect, ppeIn, hiVisSampler } from './pipeline.js';
import { evaluate } from './rules.js';
import { annotate } from './annotate.js';
import { Tracker, makeCameraMotion, boxAt } from './track.js';

export const fmtTime = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;

// Mosaicos solapados a resolución completa: imprescindibles para ver a gente lejana.
function tiles(width, height, size) {
  if (Math.max(width, height) <= size * 1.25) return [];
  const starts = len => {
    if (len <= size) return [0];
    const n = Math.ceil((len - VIDEO.tileOverlap) / (size - VIDEO.tileOverlap));
    return Array.from({ length: n }, (_, i) => Math.round(i * (len - size) / (n - 1)));
  };
  const out = [];
  for (const y of starts(height)) for (const x of starts(width)) out.push({ x, y, w: Math.min(size, width), h: Math.min(size, height) });
  return out;
}

async function detectPeople(ctx, image) {
  const { ort, sessions, createCanvas, width, height } = ctx;
  const size = MODELS.persons.size, model = { ...MODELS.persons, thresholds: { person: VIDEO.lowScore } };
  const run = rect => runModel(ort, sessions.persons, letterbox(createCanvas, image, width, height, size, rect), model, width, height);
  const all = await run(null);
  for (const r of ctx.tiles) for (const d of await run(r)) {
    // Una persona cortada por el borde interior de un mosaico sale entera en el vecino.
    const cut = (r.x > 0 && d.x1 < r.x + 4) || (r.y > 0 && d.y1 < r.y + 4) ||
      (r.x + r.w < width && d.x2 > r.x + r.w - 4) || (r.y + r.h < height && d.y2 > r.y + r.h - 4);
    if (!cut) all.push(d);
  }
  // Quita repetidos y trozos de una persona ya detectada entera.
  const area = d => (d.x2 - d.x1) * (d.y2 - d.y1);
  const inside = (a, b) => Math.max(0, Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1)) * Math.max(0, Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1)) / Math.min(area(a), area(b));
  const kept = [];
  for (const d of all.sort((a, b) => b.score - a.score)) if (!kept.some(k => iou(k, d) > 0.45 || inside(k, d) > 0.75)) kept.push(d);
  return kept;
}

// Casco y chaleco de una persona en un instante, con las mismas reglas que en las fotos.
// general: EPI detectados en el fotograma entero, que completan los del recorte.
async function checkPerson(ctx, image, det, hiVis, general) {
  const { width, height } = ctx;
  const person = { ...det, cls: 'person', key: 0 }, own = ds => ds.map(d => ({ ...d, owner: 0 }));
  const helmet = d => d.cls === 'Hardhat' || d.cls === 'NO-Hardhat';
  const judge = ds => evaluate([person, ...ds], width, height, { hiVis }).people.find(q => q.key === 0);
  const p = judge([...own(await ppeIn(ctx, image, cropRect(det, width, height))), ...general.filter(d => !helmet(d))]);
  const q = judge(own(await ppeIn(ctx, image, headRect(det, width, height))).filter(helmet));
  // Casco: opinión de cada recorte. Si se contradicen, no se concluye nada en este instante.
  const body = p.checks.casco, head = q.checks.casco;
  if (body === 'nv' || (head !== 'nv' && head !== body)) {
    p.checks.casco = body === 'nv' ? head : 'nv';
    p.evidence.casco = body === 'nv' ? q.evidence.casco : undefined;
  }
  const visible = det.y1 > 0.01 * height;
  return { checks: p.checks, deduced: p.deduced, evidence: p.evidence, helmet: { body, head, visible } };
}

// Veredicto de un EPI a partir de todas las observaciones de una persona.
export function decide(votes, key) {
  const raw = votes.map(v => v.checks[key]);
  // Mayoría de 3 observaciones seguidas: elimina fallos de un solo fotograma.
  const s = raw.map((v, i) => { const a = raw[i - 1], b = raw[i + 1]; return a && a === b ? a : v; });
  let run = null, best = null;
  s.forEach((v, i) => {
    if (v === 'ko') { run = run || { from: votes[i].t, n: 0 }; run.to = votes[i].t; run.n++; if (!best || run.to - run.from > best.to - best.from) best = { ...run }; }
    else if (v === 'ok') run = null; // "no verificable" no interrumpe la racha
  });
  const ok = s.filter(v => v === 'ok').length, ko = s.filter(v => v === 'ko').length;
  if (best && best.n >= 3 && best.to - best.from >= VIDEO.persistS) return { state: 'ko', from: best.from, to: best.to };
  // Un "cumple" deducido solo por el color (una sudadera amarilla también lo es) no vale si el modelo
  // ha visto la falta en parte del vídeo.
  const seen = st => votes.filter(v => v.checks[key] === st && !v.deduced[key]).length;
  if (seen('ko') >= 2 && seen('ko') > seen('ok')) return { state: 'nv' };
  if (key === 'casco') {
    const vis = votes.filter(v => v.helmet.visible), part = k => vis.filter(v => v.helmet[k] === 'ok').length / (vis.length || 1);
    const b = part('body'), h = part('head');
    if (vis.length < VIDEO.helmetMinVisible * votes.length || Math.min(b, h) < VIDEO.helmetOkEach || (b + h) / 2 < VIDEO.helmetOkMean) return { state: 'nv' };
  }
  if (ok >= 2 && ok > 2 * ko) return { state: 'ok' };
  return { state: 'nv' };
}

// Resultado de un instante con el formato que espera annotate().
function frameResult(people, t) {
  const here = people.map(p => ({ p, b: boxAt(p.history, t) })).filter(o => o.b);
  const list = here.map(({ p, b }) => {
    const v = p.votes.reduce((m, q) => (!m || Math.abs(q.t - t) < Math.abs(m.t - t) ? q : m), null);
    const near = v && Math.abs(v.t - t) < 0.05 ? v : null, evidence = {}, deduced = {};
    for (const c of CHECKS) {
      // Solo se dibuja la evidencia si respalda el veredicto final.
      if (near && near.checks[c.key] === p.checks[c.key]) { evidence[c.key] = near.evidence[c.key]; }
      deduced[c.key] = p.deduced[c.key];
    }
    return { ...b, id: p.id, inferred: false, checks: p.checks, state: p.state, evidence, deduced };
  });
  return { people: list, summary: summarize(list) };
}

function summarize(people) {
  const s = { workers: people.length, inferredWorkers: 0, checks: {} };
  for (const c of CHECKS) {
    s.checks[c.key] = { ok: 0, ko: 0, nv: 0, koDeduced: 0 };
    for (const p of people) { s.checks[c.key][p.checks[c.key]]++; if (p.deduced[c.key] && p.checks[c.key] === 'ko') s.checks[c.key].koDeduced++; }
  }
  const n = st => people.filter(p => p.state === st).length;
  s.compliant = n('ok'); s.nonCompliant = n('ko'); s.unverifiable = n('nv');
  s.result = s.nonCompliant ? 'ko' : s.unverifiable || !people.length ? 'nv' : 'ok';
  return s;
}

export async function analyzeVideo({ ort, sessions, createCanvas, getFrame, duration, width, height, meta = {}, onProgress = () => {} }) {
  const t0 = Date.now();
  const ctx = { ort, sessions, createCanvas, width, height, tiles: tiles(width, height, MODELS.persons.size) };
  const tracker = new Tracker(), motion = makeCameraMotion(createCanvas, width, height);
  // Vídeos largos: menos muestras por segundo, con el límite que aún permite seguir a la gente.
  const fps = Math.max(VIDEO.minFps, Math.min(VIDEO.fps, VIDEO.maxSamples / duration));
  const total = Math.max(1, Math.floor(duration * fps));

  for (let i = 0; i < total; i++) {
    const t = i / fps, image = await getFrame(t);
    const pairs = tracker.update(await detectPeople(ctx, image), t, motion(image));
    let hiVis = null, general = null;
    for (const { track, det } of pairs) {
      const last = track.votes.at(-1);
      if (last && t - last.t < VIDEO.ppeEveryS - 1e-3) continue;
      // Persona demasiado pequeña: no se opina sobre sus EPI.
      if (det.y2 - det.y1 < VIDEO.minPpePx) continue;
      if (!hiVis) {
        hiVis = hiVisSampler(createCanvas, image, width, height);
        general = await runModel(ort, sessions.ppe, letterbox(createCanvas, image, width, height, MODELS.ppe.size), MODELS.ppe, width, height);
      }
      track.votes.push({ t, ...await checkPerson(ctx, image, det, hiVis, general) });
    }
    onProgress((i + 1) / total, t);
  }

  const people = tracker.confirmed().sort((a, b) => a.history[0].t - b.history[0].t || a.history[0].x1 - b.history[0].x1);
  const incidents = [];
  people.forEach((p, i) => {
    p.id = 'P' + (i + 1); p.checks = {}; p.deduced = {};
    for (const c of CHECKS) {
      const d = decide(p.votes, c.key);
      p.checks[c.key] = d.state;
      const same = p.votes.filter(v => v.checks[c.key] === d.state);
      // Deducido si la mayoría de las observaciones que lo respaldan lo son.
      p.deduced[c.key] = d.state !== 'nv' && same.filter(v => v.deduced[c.key]).length > same.length / 2;
      if (d.state !== 'ko') continue;
      // Captura: el momento en que mejor se ve a la persona, con preferencia por una falta detectada.
      const quality = v => { const b = boxAt(p.history, v.t); return b.score * (b.y2 - b.y1) * (v.deduced[c.key] ? 0.6 : 1); };
      const shot = same.filter(v => v.t >= d.from && v.t <= d.to).sort((a, b) => quality(b) - quality(a))[0];
      incidents.push({ person: p.id, check: c.key, label: c.label, from: d.from, to: d.to, deduced: p.deduced[c.key], t: shot.t });
    }
    const st = Object.values(p.checks);
    p.state = st.includes('ko') ? 'ko' : st.includes('nv') ? 'nv' : 'ok';
    p.maxHeight = Math.max(...p.history.map(b => b.y2 - b.y1));
  });

  // Máximo de personas a la vez y momento en que ocurre.
  let peak = { n: 0, t: 0 };
  for (let i = 0; i < total; i++) { const t = i / fps, n = people.filter(p => boxAt(p.history, t)).length; if (n > peak.n) peak = { n, t }; }
  const summary = { ...summarize(people), maxSimultaneous: peak.n, tooSmall: people.filter(p => p.maxHeight < VIDEO.minPpePx).length };

  // Una captura por incidencia (sin repetir instante); si no hay, la del momento con más gente.
  const times = [...new Set(incidents.map(i => i.t))];
  if (!times.length) times.push(peak.t);
  // EPI no verificables: una persona puede confirmarlos a mano, así que necesitan una captura donde se la vea bien.
  const size = b => b ? b.score * (b.y2 - b.y1) : 0;
  const unverified = [];
  for (const p of people) {
    const checks = CHECKS.filter(c => p.checks[c.key] === 'nv');
    if (!checks.length) continue;
    const best = p.history.reduce((a, b) => size(b) > size(a) ? b : a);
    const near = times.slice(0, VIDEO.maxSnapshots).sort((a, b) => size(boxAt(p.history, b)) - size(boxAt(p.history, a)))[0];
    let t = size(boxAt(p.history, near)) >= 0.7 * size(best) ? near : best.t;
    if (t !== near) {
      if (times.length < VIDEO.maxSnapshots) times.push(t);
      else t = boxAt(p.history, near) ? near : null; // sin hueco para más capturas
    }
    for (const c of checks) unverified.push({ person: p.id, check: c.key, label: c.label, from: p.history[0].t, to: p.history.at(-1).t, t: t ?? best.t, shot: t });
  }
  const snapshots = [];
  for (const t of times.slice(0, VIDEO.maxSnapshots)) {
    const canvas = annotate(createCanvas, await getFrame(t), width, height, frameResult(people, t), { ...meta, source: `${meta.source || ''} · ${fmtTime(t)}` });
    snapshots.push({ t, canvas, incidents: incidents.filter(i => i.t === t), peak: t === peak.t });
  }
  return { people, incidents, unverified, summary, snapshots, peak, fps, duration, samples: total, timings: { totalMs: Date.now() - t0 } };
}

export function videoToJSON(r, meta = {}) {
  const n = v => +v.toFixed(2);
  return {
    meta: { ...meta, models: MODEL_LABEL, duration: n(r.duration), samplesPerSecond: n(r.fps), persistSeconds: VIDEO.persistS },
    summary: r.summary,
    incidents: r.incidents.map(i => ({ ...i, from: n(i.from), to: n(i.to), t: n(i.t) })),
    people: r.people.map(p => ({
      id: p.id, from: n(p.history[0].t), to: n(p.history.at(-1).t), state: p.state, checks: p.checks, deduced: p.deduced,
      maxHeightPx: Math.round(p.maxHeight), votes: p.votes.map(v => ({ t: n(v.t), ...v.checks })),
      boxes: p.history.map(b => ({ t: n(b.t), x1: Math.round(b.x1), y1: Math.round(b.y1), x2: Math.round(b.x2), y2: Math.round(b.y2), score: n(b.score) })),
    })),
    timings: r.timings,
  };
}
