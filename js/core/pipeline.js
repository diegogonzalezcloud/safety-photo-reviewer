// Orquesta un análisis completo. `ort`, las sesiones y `createCanvas` se inyectan para usar el mismo
// código en el navegador (onnxruntime-web + <canvas>) y en Node (onnxruntime-node + @napi-rs/canvas).
import { MODELS, MODEL_LABEL } from './config.js';
import { letterbox, decode } from './detect.js';
import { evaluate } from './rules.js';
import { annotate } from './annotate.js';

// Máximo de personas que se analizan de cerca (una inferencia de EPI por persona).
const MAX_CROPS = 30;

// Recorte alrededor de una persona, con margen para no cortar el casco.
export function cropRect(p, width, height) {
  const w = p.x2 - p.x1, h = p.y2 - p.y1;
  const x1 = Math.max(0, p.x1 - 0.15 * w), x2 = Math.min(width, p.x2 + 0.15 * w);
  const y1 = Math.max(0, p.y1 - 0.20 * h), y2 = Math.min(height, p.y2 + 0.05 * h);
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

// Recorte de la cabeza y los hombros: segunda opinión sobre el casco (solo en vídeo).
export function headRect(p, width, height) {
  const w = Math.min(p.x2 - p.x1, 0.6 * (p.y2 - p.y1)), c = (p.x1 + p.x2) / 2;
  const x1 = Math.max(0, c - 0.8 * w), x2 = Math.min(width, c + 0.8 * w);
  const y1 = Math.max(0, p.y1 - 0.3 * w), y2 = Math.min(height, p.y1 + 1.1 * w);
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

// EPI detectados en un recorte de la imagen.
export async function ppeIn({ ort, sessions, createCanvas, width, height }, image, rect) {
  return runModel(ort, sessions.ppe, letterbox(createCanvas, image, width, height, MODELS.ppe.size, rect), MODELS.ppe, width, height);
}

export async function runModel(ort, session, lb, model, width, height) {
  const input = new ort.Tensor('float32', lb.data, lb.dims);
  const out = await session.run({ [session.inputNames[0]]: input });
  const o = out[session.outputNames[0]];
  return decode(o.data, o.dims, lb, width, height, model);
}

// Devuelve una función que mide la fracción de píxeles amarillo/naranja flúor en un rectángulo.
export function hiVisSampler(createCanvas, image, width, height) {
  const k = Math.min(1, 800 / Math.max(width, height));
  const cw = Math.max(1, Math.round(width * k)), chh = Math.max(1, Math.round(height * k));
  const c = createCanvas(cw, chh), ctx = c.getContext('2d');
  ctx.drawImage(image, 0, 0, width, height, 0, 0, cw, chh);
  const px = ctx.getImageData(0, 0, cw, chh).data;
  return ({ x, y, w, h }, exclude = []) => {
    const ex = exclude.map(e => [e.x1 * k, e.y1 * k, e.x2 * k, e.y2 * k]);
    const x1 = Math.max(0, Math.floor(x * k)), y1 = Math.max(0, Math.floor(y * k));
    const x2 = Math.min(cw, Math.ceil((x + w) * k)), y2 = Math.min(chh, Math.ceil((y + h) * k));
    let n = 0, hit = 0;
    for (let yy = y1; yy < y2; yy++) for (let xx = x1; xx < x2; xx++) {
      if (ex.some(e => xx >= e[0] && xx <= e[2] && yy >= e[1] && yy <= e[3])) continue;
      const i = (yy * cw + xx) * 4, r = px[i] / 255, g = px[i + 1] / 255, b = px[i + 2] / 255;
      const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
      n++;
      if (max < 0.45 || d / max < 0.55) continue;             // brillo y saturación altos
      let hue = max === r ? 60 * (((g - b) / d) % 6) : max === g ? 60 * ((b - r) / d + 2) : 60 * ((r - g) / d + 4);
      if (hue < 0) hue += 360;
      if (hue >= 15 && hue <= 80) hit++;                     // naranja → amarillo limón
    }
    return n ? hit / n : 0;
  };
}

// sessions = { persons, ppe }
export async function analyze({ ort, sessions, createCanvas, image, width, height, meta }) {
  const t0 = Date.now();
  // Los dos modelos usan 640 px: se reutiliza el mismo tensor.
  const lb = letterbox(createCanvas, image, width, height, MODELS.ppe.size);
  // Paso 1: personas en la foto completa.
  const persons = await runModel(ort, sessions.persons, lb, MODELS.persons, width, height);
  persons.forEach((p, i) => { p.key = i; });
  // Paso 2a: EPI en la foto completa (sirve para trabajadores que el detector de personas no ve).
  const ppe = await runModel(ort, sessions.ppe, lb, MODELS.ppe, width, height);
  // Paso 2b: EPI en el recorte ampliado de cada persona, mucho más fiable en personas pequeñas.
  const byArea = [...persons].sort((a, b) => (b.x2 - b.x1) * (b.y2 - b.y1) - (a.x2 - a.x1) * (a.y2 - a.y1));
  for (const p of byArea.slice(0, MAX_CROPS)) {
    for (const d of await ppeIn({ ort, sessions, createCanvas, width, height }, image, cropRect(p, width, height))) ppe.push({ ...d, owner: p.key });
  }
  const t1 = Date.now();
  const detections = [...persons, ...ppe];
  const result = evaluate(detections, width, height, { hiVis: hiVisSampler(createCanvas, image, width, height) });
  const canvas = annotate(createCanvas, image, width, height, result, meta);
  return { detections, ...result, canvas, timings: { inferenceMs: t1 - t0, totalMs: Date.now() - t0 } };
}

// Versión serializable para guardar junto a la imagen.
export function toJSON(r, meta = {}) {
  const box = d => ({ x1: Math.round(d.x1), y1: Math.round(d.y1), x2: Math.round(d.x2), y2: Math.round(d.y2) });
  return {
    meta: { ...meta, models: MODEL_LABEL },
    summary: r.summary,
    people: r.people.map(p => ({ id: p.id, inferred: p.inferred, score: +p.score.toFixed(3), box: box(p), state: p.state, checks: p.checks, deduced: p.deduced, hiVis: p.hiVis })),
    detections: r.detections.map(d => ({ cls: d.cls, score: +d.score.toFixed(3), box: box(d), ...(d.owner != null ? { crop: d.owner } : {}) })),
    timings: r.timings,
  };
}
