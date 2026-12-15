// Preproceso (letterbox) y postproceso (decodificar + NMS) de un YOLOv8 exportado a ONNX sin NMS.
// No depende del DOM: recibe una fábrica de canvas para funcionar igual en navegador y en Node.
import { THRESHOLDS } from './config.js';

// Dibuja la imagen (o un recorte `rect` de ella) en un lienzo cuadrado con bandas grises (114)
// y devuelve el tensor CHW normalizado y los datos para deshacer la transformación.
export function letterbox(createCanvas, image, width, height, size = 640, rect = null) {
  const ox = rect ? rect.x : 0, oy = rect ? rect.y : 0;
  if (rect) { width = rect.w; height = rect.h; }
  const r = Math.min(size / width, size / height);
  const nw = Math.round(width * r), nh = Math.round(height * r);
  const padX = (size - nw) / 2, padY = (size - nh) / 2;
  const canvas = createCanvas(size, size);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = 'rgb(114,114,114)';
  ctx.fillRect(0, 0, size, size);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, ox, oy, width, height, padX, padY, nw, nh);
  const rgba = ctx.getImageData(0, 0, size, size).data;
  const plane = size * size, data = new Float32Array(3 * plane);
  for (let i = 0; i < plane; i++) {
    data[i] = rgba[i * 4] / 255;
    data[plane + i] = rgba[i * 4 + 1] / 255;
    data[2 * plane + i] = rgba[i * 4 + 2] / 255;
  }
  return { data, dims: [1, 3, size, size], r, padX, padY, ox, oy };
}

const iou = (a, b) => {
  const x1 = Math.max(a.x1, b.x1), y1 = Math.max(a.y1, b.y1);
  const x2 = Math.min(a.x2, b.x2), y2 = Math.min(a.y2, b.y2);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  const ua = (a.x2 - a.x1) * (a.y2 - a.y1) + (b.x2 - b.x1) * (b.y2 - b.y1) - inter;
  return ua > 0 ? inter / ua : 0;
};

// output: Float32Array [1, 4 + nc, N]. Devuelve cajas en píxeles de la imagen original completa
// (width/height son los de la imagen completa, también cuando se analizó un recorte).
// model: entrada de MODELS (classes, use, thresholds). Solo se devuelven las clases de `use`.
export function decode(output, dims, lb, width, height, model) {
  const [, ch, n] = dims, nc = ch - 4;
  const raw = [];
  for (let i = 0; i < n; i++) {
    let best = 0, cls = -1;
    for (let c = 0; c < nc; c++) {
      const s = output[(4 + c) * n + i];
      if (s > best) { best = s; cls = c; }
    }
    const name = model.classes[cls];
    if (cls < 0 || !name || !model.use.includes(name) || best < (model.thresholds[name] ?? 0.35)) continue;
    const cx = output[i], cy = output[n + i], w = output[2 * n + i], h = output[3 * n + i];
    const clamp = (v, max) => Math.max(0, Math.min(max, v));
    raw.push({
      cls: name, score: best,
      x1: clamp(lb.ox + (cx - w / 2 - lb.padX) / lb.r, width), y1: clamp(lb.oy + (cy - h / 2 - lb.padY) / lb.r, height),
      x2: clamp(lb.ox + (cx + w / 2 - lb.padX) / lb.r, width), y2: clamp(lb.oy + (cy + h / 2 - lb.padY) / lb.r, height),
    });
  }
  // NMS por clase
  raw.sort((a, b) => b.score - a.score);
  const kept = [];
  for (const d of raw) if (!kept.some(k => k.cls === d.cls && iou(k, d) > THRESHOLDS.nmsIou)) kept.push(d);
  return kept;
}

export { iou };
