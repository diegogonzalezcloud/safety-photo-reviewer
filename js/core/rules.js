// Asigna cada detección de EPI a una persona y calcula, por persona y por EPI, uno de tres estados:
// ok (cumple), ko (no cumple), nv (no verificable).
import { CHECKS, THRESHOLDS, INFER_MISSING } from './config.js';
import { iou } from './detect.js';

const cx = d => (d.x1 + d.x2) / 2;
const cy = d => (d.y1 + d.y2) / 2;
const h = d => d.y2 - d.y1;
const w = d => d.x2 - d.x1;

// ¿Cae el centro de la detección dentro de la zona del cuerpo de esa persona? Devuelve una puntuación o 0.
function zoneScore(person, det, zone) {
  // Una detección hecha en el recorte de otra persona no cuenta para esta.
  if (det.owner != null && det.owner !== person.key) return 0;
  const ph = h(person), pw = w(person);
  const xMin = person.x1 - 0.10 * pw, xMax = person.x2 + 0.10 * pw;
  const yMin = person.y1 + zone[0] * ph, yMax = person.y1 + zone[1] * ph;
  const x = cx(det), y = cy(det);
  if (x < xMin || x > xMax || y < yMin || y > yMax) return 0;
  const dx = Math.abs(x - cx(person)) / (pw / 2 + 1e-6); // 0 en el eje de la persona
  // Las detecciones del recorte propio pesan más que las de la foto completa.
  return det.score * (1.2 - Math.min(1, dx) * 0.5) * (det.owner != null ? 1.3 : 1);
}

// Si "presente" y "falta" del mismo EPI se solapan (misma cabeza o mismo torso), gana la más segura.
function resolveConflicts(detections) {
  const drop = new Set();
  for (const c of CHECKS) {
    const ds = detections.filter(d => d.cls === c.ok || d.cls === c.ko);
    for (const a of ds) for (const b of ds) {
      if (a === b || a.cls === b.cls || a.owner !== b.owner || drop.has(a) || drop.has(b)) continue;
      if (iou(a, b) > THRESHOLDS.conflictIou) drop.add(a.score >= b.score ? b : a);
    }
  }
  return detections.filter(d => !drop.has(d));
}

// ¿Se ve la zona del cuerpo donde iría el EPI? Cabeza no cortada por el borde superior;
// torso visible si la persona no está cortada por abajo o se ve al menos hasta la cintura.
function zoneVisible(p, key, width, height) {
  const edge = 0.01 * height;
  if (key === 'casco') return p.y1 > edge;
  // Cortada por un lateral: puede verse solo un brazo.
  if (key === 'chaleco' && (p.x1 < edge || p.x2 > width - edge)) return false;
  if (key === 'chaleco') return p.y2 < height - edge || h(p) >= 1.2 * w(p);
  return true;
}

// hiVis(rect) -> fracción [0..1] de píxeles de color alta visibilidad en ese rectángulo (opcional).
export function evaluate(allDetections, width, height, { hiVis = null } = {}) {
  const detections = resolveConflicts(allDetections);
  const people = detections.filter(d => d.cls === 'person')
    .map(d => ({ ...d, inferred: false }));
  const detected = [...people];

  // Personas inferidas: un casco o "sin casco" que no cae dentro de ninguna persona detectada
  // suele ser un trabajador lejano o tapado. Se estima su silueta a partir de la cabeza.
  const heads = detections.filter(d => d.owner == null && (d.cls === 'Hardhat' || d.cls === 'NO-Hardhat'));
  const inferredHeads = [];
  for (const hd of heads) {
    const inside = detected.some(p => cx(hd) >= p.x1 && cx(hd) <= p.x2 && cy(hd) >= p.y1 - 0.15 * h(p) && cy(hd) <= p.y1 + 0.5 * h(p));
    if (inside || inferredHeads.some(o => iou(o, hd) > 0.3)) continue;
    inferredHeads.push(hd);
    const hh = h(hd), hw = w(hd);
    people.push({
      cls: 'Person', score: hd.score, inferred: true,
      x1: Math.max(0, cx(hd) - hw * 1.6), x2: Math.min(width, cx(hd) + hw * 1.6),
      y1: Math.max(0, hd.y1 - hh * 0.1), y2: Math.min(height, hd.y1 + hh * 6.5),
    });
  }

  // Orden de lectura estable: de izquierda a derecha, de arriba abajo.
  people.sort((a, b) => (a.x1 + a.x2) - (b.x1 + b.x2) || a.y1 - b.y1);
  people.forEach((p, i) => { p.id = 'P' + (i + 1); p.checks = {}; p.evidence = {}; p.deduced = {}; });

  const minH = THRESHOLDS.minPersonHeightRel * Math.max(width, height);
  const hardhats = detections.filter(d => d.cls === 'Hardhat');

  for (const check of CHECKS) {
    const cands = detections.filter(d => d.cls === check.ok || d.cls === check.ko);
    // Asignación voraz: cada detección de EPI va a la persona con mejor puntuación.
    const pairs = [];
    for (const d of cands) people.forEach(p => {
      const s = zoneScore(p, d, check.zone);
      if (s > 0) pairs.push({ d, p, s });
    });
    pairs.sort((a, b) => b.s - a.s);
    const usedD = new Set(), done = new Set();
    for (const { d, p } of pairs) {
      if (usedD.has(d) || done.has(p)) continue;
      usedD.add(d); done.add(p);
      p.checks[check.key] = d.cls === check.ok ? 'ok' : 'ko';
      p.evidence[check.key] = d;
    }
    for (const p of people) {
      if (p.checks[check.key]) continue;
      const big = h(p) >= THRESHOLDS.deduceMinHeightRel[check.key] * Math.max(width, height);
      const visible = !p.inferred && h(p) >= minH && big && zoneVisible(p, check.key, width, height);
      // Chaleco: si el modelo no lo ve, se mira el color del torso.
      if (check.key === 'chaleco' && hiVis && !p.inferred && h(p) >= minH) {
        const pw = w(p), ph = h(p);
        // Torso ancho (incluye hombros y mangas); se excluyen los cascos, que también son amarillos/naranjas.
        const f = hiVis({ x: p.x1 + 0.15 * pw, y: p.y1 + 0.18 * ph, w: 0.7 * pw, h: 0.42 * ph }, hardhats);
        p.hiVis = +f.toFixed(3);
        if (f >= THRESHOLDS.hiVisOk) { p.checks[check.key] = 'ok'; p.evidence[check.key] = { inferred: true }; p.deduced[check.key] = true; continue; }
        if (f > THRESHOLDS.hiVisNone) { p.checks[check.key] = 'nv'; continue; }
      }
      p.checks[check.key] = INFER_MISSING[check.key] && visible ? 'ko' : 'nv';
      // "No cumple" deducido por ausencia: se marca aparte para que el técnico lo revise.
      if (p.checks[check.key] === 'ko') { p.evidence[check.key] = { inferred: true }; p.deduced[check.key] = true; }
    }
  }

  for (const p of people) {
    const states = Object.values(p.checks);
    p.state = states.includes('ko') ? 'ko' : states.includes('nv') ? 'nv' : 'ok';
  }

  const summary = { workers: people.length, inferredWorkers: people.filter(p => p.inferred).length, checks: {} };
  for (const c of CHECKS) {
    summary.checks[c.key] = { ok: 0, ko: 0, nv: 0, koDeduced: 0 };
    for (const p of people) { summary.checks[c.key][p.checks[c.key]]++; if (p.deduced[c.key] && p.checks[c.key] === 'ko') summary.checks[c.key].koDeduced++; }
  }
  summary.compliant = people.filter(p => p.state === 'ok').length;
  summary.nonCompliant = people.filter(p => p.state === 'ko').length;
  summary.unverifiable = people.filter(p => p.state === 'nv').length;
  summary.result = summary.nonCompliant > 0 ? 'ko' : summary.unverifiable > 0 ? 'nv' : (people.length ? 'ok' : 'nv');
  return { people, summary };
}
