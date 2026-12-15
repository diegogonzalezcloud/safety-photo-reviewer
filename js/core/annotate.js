// Genera la copia marcada con formato fijo: franja superior (datos), foto con cajas y etiquetas,
// franja inferior (resumen + leyenda). Usa solo la API de Canvas 2D, válida en navegador y en Node.
import { T } from '../i18n.js';
import { CHECKS, STYLE, MODEL_LABEL } from './config.js';

const S = STYLE.states;

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

// Pastilla con texto blanco sobre color. Devuelve el ancho dibujado.
function pill(ctx, x, y, text, color, size) {
  ctx.font = `700 ${size}px ${STYLE.font}`;
  const tw = ctx.measureText(text).width, pw = tw + size * 0.8, ph = size * 1.45;
  ctx.fillStyle = color; roundRect(ctx, x, y, pw, ph, size * 0.3); ctx.fill();
  ctx.fillStyle = '#FFFFFF'; ctx.textBaseline = 'middle'; ctx.fillText(text, x + size * 0.4, y + ph / 2 + 1);
  return pw;
}

export function annotate(createCanvas, image, width, height, result, meta = {}) {
  const outW = STYLE.outputWidth, k = outW / width, photoH = Math.round(height * k);
  const u = outW / 1600;                       // unidad de escala para grosores y textos
  const headH = Math.round(70 * u), footH = Math.round(190 * u);
  const canvas = createCanvas(outW, headH + photoH + footH);
  const ctx = canvas.getContext('2d');

  // --- Foto
  ctx.drawImage(image, 0, 0, width, height, 0, headH, outW, photoH);
  const X = v => v * k, Y = v => headH + v * k;

  // --- Detecciones de EPI (finas): verde = EPI presente, rojo = falta detectada
  for (const p of result.people) for (const c of CHECKS) {
    const d = p.evidence[c.key];
    if (!d || d.inferred) continue;
    ctx.strokeStyle = p.checks[c.key] === 'ok' ? S.ok.color : S.ko.color;
    ctx.lineWidth = 2.5 * u; ctx.setLineDash([]);
    ctx.strokeRect(X(d.x1), Y(d.y1), X(d.x2) - X(d.x1), Y(d.y2) - Y(d.y1));
  }

  // --- Personas: caja gruesa del color de su estado global; discontinua si es inferida
  for (const p of result.people) {
    const col = S[p.state].color;
    ctx.strokeStyle = col; ctx.lineWidth = 5 * u;
    ctx.setLineDash(p.inferred ? [14 * u, 9 * u] : []);
    ctx.strokeRect(X(p.x1), Y(p.y1), X(p.x2) - X(p.x1), Y(p.y2) - Y(p.y1));
    ctx.setLineDash([]);
    // Etiqueta: [P1][C][CH], cada EPI coloreado por su estado
    const fs = 22 * u, ph = fs * 1.45;
    let x = X(p.x1), y = Y(p.y1) - ph - 3 * u;
    if (y < headH + 2) y = Y(p.y1) + 3 * u;
    const total = (() => { ctx.font = `700 ${fs}px ${STYLE.font}`; let t = 0;
      for (const s of [p.id, ...CHECKS.map(c => c.tag + '*')]) t += ctx.measureText(s).width + fs * 0.8 + 3 * u; return t; })();
    if (x + total > outW) x = outW - total;
    x += pill(ctx, x, y, p.id, '#222222', fs) + 3 * u;
    for (const c of CHECKS) x += pill(ctx, x, y, c.tag + (p.deduced[c.key] ? '*' : ''), S[p.checks[c.key]].color, fs) + 3 * u;
  }

  // --- Franja superior
  ctx.fillStyle = STYLE.band; ctx.fillRect(0, 0, outW, headH);
  ctx.fillStyle = STYLE.bandText; ctx.textBaseline = 'middle';
  ctx.font = `700 ${26 * u}px ${STYLE.font}`;
  ctx.fillText(T`Control EPI · análisis automático`, 20 * u, headH / 2);
  ctx.font = `400 ${19 * u}px ${STYLE.font}`;
  // Un nombre de archivo largo se acorta por el centro para no pisar el título.
  const header = name => [name, meta.date || '', MODEL_LABEL].filter(Boolean).join('   ·   ');
  let name = meta.source || '', right = header(name);
  const room = outW - 480 * u;
  for (let keep = name.length; keep > 8 && ctx.measureText(right).width > room; keep--) {
    right = header(name.slice(0, Math.floor(keep * 0.4)) + '…' + name.slice(-Math.ceil(keep * 0.6)));
  }
  ctx.textAlign = 'right'; ctx.fillText(right, outW - 20 * u, headH / 2); ctx.textAlign = 'left';

  // --- Franja inferior: resumen + leyenda
  const fy = headH + photoH, s = result.summary;
  ctx.fillStyle = '#F4F4F4'; ctx.fillRect(0, fy, outW, footH);
  ctx.fillStyle = S[s.result].color; ctx.fillRect(0, fy, 12 * u, footH);
  ctx.fillStyle = STYLE.ink; ctx.textBaseline = 'alphabetic';
  ctx.font = `700 ${30 * u}px ${STYLE.font}`;
  ctx.fillText(T`${s.workers} trabajadores  ·  ${s.compliant} cumplen  ·  ${s.nonCompliant} no cumplen  ·  ${s.unverifiable} no verificables`, 32 * u, fy + 46 * u);
  ctx.font = `400 ${22 * u}px ${STYLE.font}`;
  const line = CHECKS.map(c => { const q = s.checks[c.key]; return T`${c.label} (${c.tag}): ${q.ok} sí · ${q.ko} no${q.koDeduced ? ` (${q.koDeduced}*)` : ''} · ${q.nv} ?`; }).join('      ');
  ctx.fillText(line, 32 * u, fy + 84 * u);

  // Leyenda
  let lx = 32 * u; const ly = fy + 112 * u, fs = 19 * u;
  ctx.font = `400 ${fs}px ${STYLE.font}`; ctx.textBaseline = 'middle';
  for (const key of ['ok', 'ko', 'nv']) {
    ctx.fillStyle = S[key].color; ctx.fillRect(lx, ly, 26 * u, 26 * u);
    ctx.fillStyle = STYLE.ink; ctx.fillText(S[key].label, lx + 34 * u, ly + 13 * u);
    lx += 34 * u + ctx.measureText(S[key].label).width + 34 * u;
  }
  ctx.strokeStyle = '#555'; ctx.lineWidth = 4 * u; ctx.strokeRect(lx, ly + 2 * u, 40 * u, 22 * u);
  ctx.fillStyle = STYLE.ink; ctx.fillText(T`Persona detectada`, lx + 50 * u, ly + 13 * u);
  lx += 50 * u + ctx.measureText(T`Persona detectada`).width + 34 * u;
  ctx.setLineDash([9 * u, 6 * u]); ctx.strokeRect(lx, ly + 2 * u, 40 * u, 22 * u); ctx.setLineDash([]);
  ctx.fillText(T`Persona inferida (por casco)`, lx + 50 * u, ly + 13 * u);
  lx += 50 * u + ctx.measureText(T`Persona inferida (por casco)`).width + 34 * u;
  ctx.lineWidth = 2 * u; ctx.strokeRect(lx, ly + 5 * u, 30 * u, 16 * u);
  ctx.fillText(T`EPI detectado / falta detectada`, lx + 40 * u, ly + 13 * u);

  ctx.font = `italic 400 ${17 * u}px ${STYLE.font}`; ctx.fillStyle = '#555';
  ctx.fillText(T`P# = persona · ${CHECKS.map(c => `${c.tag} = ${c.label.toLowerCase()}`).join(' · ')} · * = deducido (por ausencia o por color alta visibilidad) · Resultado orientativo: requiere revisión de un técnico.`, 32 * u, fy + 166 * u);
  return canvas;
}
