// Informe en PDF (A4): una página por issue y, al final, el resumen de todo el control.
import { T, lang, locale } from './i18n.js';
import { CHECKS, STYLE, missingText } from './core/config.js';
import { STATUS } from './review-ui.js';

const W = 210, H = 297, M = 15, CW = W - 2 * M, BOTTOM = H - 18; // mm
const INK = '#111111', MUTED = '#5f5f5f', LINE = '#d9d9d9', SOFT = '#f4f4f4';
const HOW = { checked: T`Propuesta por la app y confirmada`, bulk: T`Aceptada en bloque, sin revisar`, manual: T`Comprobada a mano` };
const COLOR = k => STYLE.states[k].color;

// Las fuentes incluidas en el PDF solo tienen el alfabeto latino occidental: «Ž» sale como «Z» y lo que no tiene equivalente, como «?».
const EXTRA = /[^\n\u0020-\u007e\u00a0-\u00ff\u2013\u2014\u2018-\u201a\u201c-\u201e\u2022\u2026\u20ac]/gu;
const clean = s => String(s ?? '').normalize('NFC').replace(EXTRA, c => c.normalize('NFD')[0].replace(EXTRA, '?'));
const day = s => s ? new Date(s + 'T12:00').toLocaleDateString(locale, { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—';

let library;
const loadLibrary = () => library ||= new Promise((res, rej) => {
  const s = Object.assign(document.createElement('script'), { src: 'vendor/jspdf/jspdf.umd.min.js' });
  s.onload = () => res(window.jspdf.jsPDF);
  s.onerror = () => { library = null; rej(new Error(T`no se pudo cargar el generador de PDF`)); };
  document.head.append(s);
});

// Reduce la captura: un PDF con las imágenes originales pesaría demasiado.
async function picture(capture) {
  const img = await createImageBitmap(capture.blob), k = Math.min(1, 1600 / Math.max(img.width, img.height));
  const c = Object.assign(document.createElement('canvas'), { width: Math.round(img.width * k), height: Math.round(img.height * k) });
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); img.close();
  return { data: c.toDataURL('image/jpeg', 0.82), ratio: c.width / c.height };
}

export async function createPdf({ project, author, date, issues, report }) {
  const JsPDF = await loadLibrary(), doc = new JsPDF({ unit: 'mm', format: 'a4', compress: true });
  let y = 0;
  const font = (size, style = 'normal', color = INK) => { doc.setFont('helvetica', style); doc.setFontSize(size); doc.setTextColor(color); };
  const lh = size => size * 0.43; // alto de línea en mm
  // Corta por espacios o, en los nombres de archivo largos, tras un guion o un punto.
  function wrap(s, w) {
    const lines = [];
    for (const part of (clean(s) || '—').split('\n')) {
      let line = '';
      for (const bit of part.split(/(?<=[\s\-_./])/)) {
        if (doc.getTextWidth((line + bit).trimEnd()) <= w) { line += bit; continue; }
        if (line.trim()) lines.push(line.trimEnd());
        const cut = doc.splitTextToSize(bit, w);
        line = cut.pop(); lines.push(...cut);
      }
      lines.push(line.trimEnd());
    }
    return lines;
  }
  const fit = (s, w) => { s = clean(s); if (doc.getTextWidth(s) <= w) return s; while (s && doc.getTextWidth(s + '…') > w) s = s.slice(0, -1); return s + '…'; };
  const write = (lines, x, size) => { for (const l of [].concat(lines)) { doc.text(l, x, y + lh(size) * 0.78); y += lh(size); } };
  const pill = (text, color) => {
    font(10, 'bold', color === COLOR('nv') ? INK : '#ffffff');
    const w = doc.getTextWidth(clean(text)) + 8, x = W - M - w, top = y - 1;
    doc.setFillColor(color); doc.roundedRect(x, top, w, 7.5, 1.5, 1.5, 'F'); doc.text(clean(text), x + 4, top + 5.1);
  };

  function page(first = false) {
    if (!first) doc.addPage();
    font(8.5, 'normal', MUTED);
    doc.text(fit([T`Control de seguridad`, project].filter(Boolean).join(' · '), CW - 30), M, 12);
    doc.text(date, W - M, 12, { align: 'right' });
    doc.setDrawColor(INK); doc.setLineWidth(0.5); doc.line(M, 14.5, W - M, 14.5);
    y = 21;
  }
  const room = h => { if (y + h > BOTTOM) page(); };
  const heading = s => { room(22); font(12, 'bold'); write(clean(s), M, 12); y += 1.5; };
  const rule = () => { doc.setDrawColor(LINE); doc.setLineWidth(0.2); doc.line(M, y, W - M, y); };

  // Datos en dos columnas: etiqueta pequeña y valor debajo.
  function facts(list) {
    const w = CW / 2;
    for (let i = 0; i < list.length; i += 2) {
      font(10);
      const cells = list.slice(i, i + 2).map(([k, v]) => [k, wrap(v, w - 6).slice(0, 2)]), h = 7.5 + Math.max(...cells.map(c => c[1].length)) * lh(10);
      rule(); const top = y;
      cells.forEach(([k, v], j) => { y = top + 1.8; font(8, 'normal', MUTED); write(clean(k), M + j * w, 8); y += 0.6; font(10); write(v, M + j * w, 10); });
      y = top + h;
    }
    rule(); y += 6;
  }

  // Tabla que sigue en la página siguiente repitiendo la cabecera. cols: [{ text, w, num }] · strong: fila en negrita
  function table(cols, rows, { strong = -1, link } = {}) {
    function row(cells, { head = false, bold = false, target } = {}) {
      const size = head ? 8 : 9, setFont = () => font(size, head || bold ? 'bold' : 'normal');
      setFont();
      const lines = cells.map((c, i) => wrap(c, cols[i].w - 3)), h = Math.max(...lines.map(l => l.length)) * lh(size) + 3;
      if (!head && y + h > BOTTOM) { page(); header(); setFont(); }
      if (head || bold) { doc.setFillColor(SOFT); doc.rect(M, y, CW, h, 'F'); }
      const top = y; let x = M;
      cells.forEach((_, i) => {
        y = top + 1.5;
        for (const l of lines[i]) { doc.text(l, cols[i].num ? x + cols[i].w - 1.5 : x + 1.5, y + lh(size) * 0.78, cols[i].num ? { align: 'right' } : {}); y += lh(size); }
        x += cols[i].w;
      });
      y = top + h;
      if (target) doc.link(M, top, CW, h, { pageNumber: target });
      rule();
    }
    const header = () => row(cols.map(c => c.text), { head: true });
    room(20); header();
    rows.forEach((r, i) => row(r, { bold: i === strong, target: link?.(i) }));
    y += 6;
  }

  // Reparte las capturas en el hueco que queda: prueba con 1 a 3 columnas y elige la que las deja más grandes.
  function pictures(pics) {
    const gap = 4, free = BOTTOM - y;
    const best = [1, 2, 3].map(cols => {
      const lines = Math.ceil(pics.length / cols), w = (CW - gap * (cols - 1)) / cols, h = (free - gap * (lines - 1)) / lines;
      return { cols, w, h, area: pics.reduce((s, p) => { const k = Math.min(w, h * p.ratio); return s + k * k / p.ratio; }, 0) };
    }).sort((a, b) => b.area - a.area)[0];
    for (let i = 0; i < pics.length; i += best.cols) {
      const line = pics.slice(i, i + best.cols).map(p => ({ ...p, w: Math.min(best.w, best.h * p.ratio) }));
      let x = M + (CW - line.reduce((s, p) => s + p.w, 0) - gap * (line.length - 1)) / 2;
      for (const p of line) { doc.addImage(p.data, 'JPEG', x, y, p.w, p.w / p.ratio); x += p.w + gap; }
      y += Math.max(...line.map(p => p.w / p.ratio)) + gap;
    }
  }

  // --- Una página por issue
  for (const [n, issue] of issues.entries()) {
    page(n === 0);
    const people = [...new Set(issue.faults.map(f => f.person))];
    issue.what = CHECKS.filter(c => issue.faults.some(f => f.check === c.key)).map(c => missingText(c.key)).join(T` y `);
    issue.people = people.length;
    pill(STATUS[issue.status], issue.status === 'closed' ? COLOR('ok') : INK);
    font(18, 'bold'); doc.text(T`Issue ${issue.number}`, M, y + 5); y += 10;
    font(12); write(wrap(`${issue.what[0].toUpperCase()}${issue.what.slice(1)} (${people.length > 3 ? T`${people.length} personas` : people.join(', ')})`, CW), M, 12); y += 3;
    facts([[T`Archivo`, issue.file], [T`Analizado`, issue.date], [T`Responsable`, issue.responsible], [T`Fecha límite`, day(issue.due)]]);

    heading(T`Faltas confirmadas`);
    const what = f => missingText(f.check) + (f.when ? ` (${f.when})` : '');
    if (people.length <= 8) {
      table([{ text: T`Persona`, w: 20 }, { text: T`Falta`, w: 92 }, { text: T`Comprobación`, w: 68 }], people.map(p => {
        const own = issue.faults.filter(f => f.person === p);
        return [p, own.map(what).join(', '), [...new Set(own.map(f => HOW[f.how]))].join(' / ')];
      }));
    } else {
      // Con mucha gente, en texto seguido: el issue no puede pasar de una página.
      const body = Object.entries(HOW).map(([how, label]) => {
        const own = people.map(p => [p, issue.faults.filter(f => f.person === p && f.how === how)]).filter(x => x[1].length);
        return own.length && `${label}: ${own.map(([p, l]) => `${p} ${l.map(what).join(', ')}`).join('; ')}.`;
      }).filter(Boolean).join('\n');
      let size = 9.5, lines;
      do { size -= 0.5; font(size); lines = wrap(body, CW); } while (lines.length * lh(size) > 90 && size > 5);
      write(lines, M, size); y += 5;
    }
    if (issue.notes) {
      heading(T`Notas`); font(9);
      const lines = wrap(issue.notes, CW), most = Math.max(3, Math.floor((BOTTOM - 75 - y) / lh(9)));
      write(lines.length > most ? [...lines.slice(0, most - 1), '…'] : lines, M, 9); y += 5;
    }
    const pics = []; for (const c of issue.captures) pics.push(await picture(c));
    if (pics.length) pictures(pics);
  }

  // --- Informe final
  page(!issues.length);
  pill(STYLE.states[report.result].label, COLOR(report.result));
  font(18, 'bold'); doc.text(T`Resumen del control`, M, y + 5); y += 13;
  facts([[T`Obra o proyecto`, project], [T`Realizado por`, author], [T`Fecha`, date], [T`Archivos analizados`, report.files],
    [T`Personas detectadas`, report.total.people], [T`Faltas confirmadas`, report.faults], [T`Issues`, report.issues], [T`Personas sin verificar`, report.total.nv]]);

  heading(T`Detalle por archivo`);
  const nums = ['ok', 'ko', 'nv', 'people', 'casco', 'chaleco'];
  table([{ text: T`Archivo`, w: 43 }, ...[T`Cumplen`, T`No cumplen`, T`No verificables`, T`Personas`, T`Sin casco`, T`Sin chaleco`].map(text => ({ text, w: 20, num: true })), { text: T`Issues`, w: 17, num: true }],
    [...report.rows.map(r => [r.file, ...nums.map(k => r[k]), r.issues.join(', ')]), [T`Total`, ...nums.map(k => report.total[k]), report.issues]], { strong: report.rows.length });

  if (issues.length) {
    heading(T`Lista de issues`);
    table([{ text: T`N.º`, w: 12, num: true }, { text: T`Archivo`, w: 46 }, { text: T`Falta`, w: 46 }, { text: T`Responsable`, w: 33 }, { text: T`Fecha límite`, w: 23 }, { text: T`Estado`, w: 20 }],
      issues.map(i => [i.number, i.file, `${i.what} (${i.people})`, i.responsible, day(i.due), STATUS[i.status]]), { link: i => i + 1 });
  }

  // Cierre: lo rellena una persona, a mano.
  room(53); heading(T`Cierre`);
  font(10); doc.text(T`¿Se han corregido las faltas?`, M, y + 4);
  let x = M + 85; doc.setDrawColor(INK); doc.setLineWidth(0.3);
  for (const o of [T`Sí`, 'No', 'NA']) { doc.rect(x, y + 0.6, 4, 4); doc.text(o, x + 6, y + 4); x += 22; }
  y += 12; doc.text(T`Observaciones`, M, y + 4); doc.setDrawColor('#9a9a9a');
  doc.line(M + 32, y + 5, W - M, y + 5); doc.line(M, y + 13, W - M, y + 13);
  y += 28;
  for (const [label, at, w] of [[T`Nombre`, M, 70], [T`Firma`, M + 75, 62], [T`Fecha`, M + 142, 38]]) { doc.line(at, y, at + w, y); font(8, 'normal', MUTED); doc.text(label, at, y + 4); }

  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i); font(7.5, 'normal', MUTED);
    doc.text(T`Generado a partir de un análisis automático. No sustituye la revisión de un técnico de seguridad.`, M, H - 9);
    doc.text(T`Página ${i} de ${pages}`, W - M, H - 9, { align: 'right' });
  }
  doc.setProperties({ title: clean([T`Control de seguridad`, project, date].filter(Boolean).join(' · ')), author: clean(author), creator: 'Safety Photo Reviewer' });
  doc.setLanguage({ es: 'es-ES', en: 'en-GB', it: 'it' }[lang]);
  return doc.output('blob');
}
