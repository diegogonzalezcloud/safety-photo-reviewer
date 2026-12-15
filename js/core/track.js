// Seguimiento de personas entre fotogramas (idea de ByteTrack): primero se emparejan las detecciones
// seguras y después las dudosas, que solo sirven para continuar a alguien ya conocido.
import { VIDEO } from './config.js';

const center = b => [(b.x1 + b.x2) / 2, (b.y1 + b.y2) / 2];
const height = b => b.y2 - b.y1;

// Desplazamiento global de la cámara respecto a la muestra anterior (px de la imagen original).
// Compara versiones en gris muy reducidas, con precisión subpíxel, contra un fotograma de referencia
// que solo se renueva cuando la cámara se ha alejado: así el error no se acumula en cada muestra.
export function makeCameraMotion(createCanvas, width, height) {
  const k = 240 / Math.max(width, height), w = Math.round(width * k), h = Math.round(height * k), R = 14;
  const canvas = createCanvas(w, h), ctx = canvas.getContext('2d', { willReadFrequently: true });
  let ref = null, last = { x: 0, y: 0 }; // last: posición de la muestra anterior respecto a ref
  return image => {
    ctx.drawImage(image, 0, 0, width, height, 0, 0, w, h);
    const px = ctx.getImageData(0, 0, w, h).data, gray = new Float32Array(w * h);
    for (let i = 0; i < gray.length; i++) gray[i] = 0.3 * px[i * 4] + 0.59 * px[i * 4 + 1] + 0.11 * px[i * 4 + 2];
    if (!ref) { ref = gray; return { dx: 0, dy: 0 }; }
    const size = 2 * R + 1, cost = new Float32Array(size * size);
    let best = 0;
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      let sum = 0, n = 0;
      for (let y = R; y < h - R; y += 3) for (let x = R; x < w - R; x += 3) {
        sum += Math.min(40, Math.abs(gray[(y + dy) * w + x + dx] - ref[y * w + x])); n++;
      }
      const i = (dy + R) * size + dx + R;
      cost[i] = sum / n;
      if (cost[i] < cost[best]) best = i;
    }
    const bx = best % size, by = (best - bx) / size;
    const sub = (l, c, r) => { const d = l + r - 2 * c; return d > 0 ? Math.max(-0.5, Math.min(0.5, (l - r) / (2 * d))) : 0; };
    const x = bx - R + (bx > 0 && bx < size - 1 ? sub(cost[best - 1], cost[best], cost[best + 1]) : 0);
    const y = by - R + (by > 0 && by < size - 1 ? sub(cost[best - size], cost[best], cost[best + size]) : 0);
    const shift = { dx: (x - last.x) / k, dy: (y - last.y) / k };
    if (Math.max(Math.abs(x), Math.abs(y)) > 5) { ref = gray; last = { x: 0, y: 0 }; } else last = { x, y };
    return shift;
  };
}

export class Tracker {
  constructor() { this.tracks = []; this.camera = { x: 0, y: 0 }; }

  // Devuelve las parejas { track, det } de este instante.
  update(dets, t, shift = { dx: 0, dy: 0 }) {
    this.camera.x += shift.dx; this.camera.y += shift.dy;
    const cam = { ...this.camera };
    const alive = this.tracks.filter(k => t - k.lastT <= VIDEO.maxLostS);
    const free = new Set(alive), out = [];

    const match = (pool, baseGate) => {
      const pairs = [];
      for (const d of pool) for (const k of free) {
        const dt = t - k.lastT, [x, y] = center(d), hh = (height(d) + k.h) / 2;
        // Posición prevista en coordenadas de la escena (sin el movimiento de la cámara).
        const dist = Math.hypot(x - cam.x - (k.x + k.vx * dt), y - cam.y - (k.y + k.vy * dt)) / hh;
        const size = Math.abs(Math.log(height(d) / k.h));
        if (dist > baseGate + 0.5 * dt || size > 0.6) continue;
        pairs.push({ d, k, cost: dist + 0.5 * size });
      }
      pairs.sort((a, b) => a.cost - b.cost);
      const used = new Set();
      for (const { d, k } of pairs) {
        if (used.has(d) || !free.has(k)) continue;
        used.add(d); free.delete(k);
        this.#advance(k, d, t, cam);
        out.push({ track: k, det: d });
      }
      return pool.filter(d => !used.has(d));
    };

    const high = dets.filter(d => d.score >= VIDEO.highScore);
    const rest = match(high, 0.6);
    match(dets.filter(d => d.score < VIDEO.highScore), 0.35);
    for (const d of rest) if (d.score >= VIDEO.newTrackScore) {
      const [x, y] = center(d);
      const k = { x: x - cam.x, y: y - cam.y, x0: x - cam.x, y0: y - cam.y, cam0: cam, cam1: cam, vx: 0, vy: 0, h: height(d), lastT: t, history: [], votes: [] };
      k.history.push({ t, x1: d.x1, y1: d.y1, x2: d.x2, y2: d.y2, score: d.score });
      this.tracks.push(k); out.push({ track: k, det: d });
    }
    return out;
  }

  #advance(k, d, t, cam) {
    const dt = Math.max(1e-3, t - k.lastT), [cx, cy] = center(d), x = cx - cam.x, y = cy - cam.y;
    k.vx = 0.6 * k.vx + 0.4 * (x - k.x) / dt; k.vy = 0.6 * k.vy + 0.4 * (y - k.y) / dt;
    k.x = x; k.y = y; k.h = 0.7 * k.h + 0.3 * height(d); k.lastT = t; k.cam1 = cam;
    k.history.push({ t, x1: d.x1, y1: d.y1, x2: d.x2, y2: d.y2, score: d.score });
  }

  // Cuentan las personas vistas con claridad durante un tiempo mínimo. Si se ven mal (medio tapadas),
  // solo si además se han desplazado por la escena: un bolardo o una planta no lo hacen.
  confirmed() {
    return this.tracks.filter(k => {
      const h = k.history, span = h.at(-1).t - h[0].t;
      const mean = h.reduce((s, b) => s + b.score, 0) / h.length;
      if (h.length < 3 || span < VIDEO.minTrackS) return false;
      if (mean >= VIDEO.minMeanScore) return true;
      // El desplazamiento propio tiene que superar el error de estimar la cámara, que crece cuanto más
      // se mueve (los objetos a distinta distancia no se desplazan igual en la imagen).
      const moved = Math.hypot(k.x - k.x0, k.y - k.y0);
      const camera = Math.hypot(k.cam1.x - k.cam0.x, k.cam1.y - k.cam0.y);
      return mean >= VIDEO.minMeanScoreMoving && moved >= Math.max(0.75 * k.h, 0.5 * camera);
    });
  }
}

// Caja de una persona en el instante t, interpolada entre muestras. null si no está en plano.
export function boxAt(history, t) {
  if (t < history[0].t - 0.15 || t > history.at(-1).t + 0.15) return null;
  let i = history.findIndex(b => b.t >= t);
  if (i < 0) return history.at(-1);
  if (i === 0) return history[0];
  const a = history[i - 1], b = history[i], f = (t - a.t) / (b.t - a.t || 1);
  const m = key => a[key] + (b[key] - a[key]) * f;
  return { t, x1: m('x1'), y1: m('y1'), x2: m('x2'), y2: m('y2'), score: m('score') };
}
