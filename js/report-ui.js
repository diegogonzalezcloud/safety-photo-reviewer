// Barra del informe: datos generales, aceptar propuestas y crear el PDF.
import { T, locale } from './i18n.js';
import { el, field, reviews } from './review-ui.js';
import { buildReport } from './report.js';

const $ = s => document.querySelector(s);
const bar = $('#report'), form = el('div', 'bulk-row'), info = el('p', 'bulk-note'), actions = el('div', 'bulk-row'), log = el('p', 'bulk-log');
const text = () => Object.assign(el('input'), { type: 'text', maxLength: 80 });
const project = text(), author = text(), responsible = text(), due = Object.assign(el('input'), { type: 'date' });
const create = el('button', 'btn primary small'), accept = el('button', 'btn small');
log.setAttribute('role', 'status');
form.append(field(T`Obra o proyecto`, project), field(T`Realizado por`, author), field(T`Responsable`, responsible), field(T`Fecha límite`, due));
actions.append(create, accept);
bar.append(el('h2', '', T`Informe en PDF`), form, info, actions, log);

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
// En el orden en que se añadieron: la tarjeta más reciente va la primera en la página.
const active = () => [...reviews].filter(r => r.card.isConnected)
  .sort((a, b) => a.card.compareDocumentPosition(b.card) & Node.DOCUMENT_POSITION_FOLLOWING ? 1 : -1);
let busy = false;

function refresh() {
  const list = active(), running = document.querySelectorAll('#results .loading').length, failed = document.querySelectorAll('#results .failed').length;
  bar.hidden = !list.length && !running;
  const sum = k => list.reduce((s, r) => s + r.count()[k], 0), left = sum('left');
  info.textContent = [plural(list.length, T`archivo`, T`archivos`), plural(sum('picked'), T`falta confirmada`, T`faltas confirmadas`), plural(sum('issues'), T`issue`, T`issues`),
    left && T`${plural(left, T`falta propuesta`, T`faltas propuestas`)} sin confirmar: esas personas irán como «no verificables»`,
    running && T`${plural(running, T`archivo`, T`archivos`)} aún por analizar`,
    failed && T`${plural(failed, T`archivo`, T`archivos`)} con error, fuera del informe`].filter(Boolean).join(' · ');
  create.textContent = busy ? T`Creando el PDF…` : T`Crear PDF`;
  create.disabled = busy || !list.length || !!running;
  accept.textContent = T`Aceptar todas las propuestas (${left})`;
  accept.disabled = busy || !left;
}

accept.addEventListener('click', () => {
  if (confirm(T`Se van a confirmar todas las faltas propuestas, sin revisarlas una a una. El análisis se equivoca a veces.\n\n¿Aceptarlas?`)) for (const r of active()) r.acceptAll();
});

create.addEventListener('click', async () => {
  busy = true; log.textContent = ''; log.className = 'bulk-log'; refresh();
  try {
    const { createPdf } = await import('./pdf.js'), now = new Date(), issues = [];
    const files = active().map(r => {
      const own = r.issues().map(i => ({ ...i, responsible: i.responsible || responsible.value.trim(), due: i.due || due.value }));
      for (const i of own) { i.number = issues.length + 1; issues.push(i); }
      return { name: r.name, people: r.people, confirmed: r.confirmed(), issues: own.map(i => i.number) };
    });
    const blob = await createPdf({
      project: project.value.trim(), author: author.value.trim(), issues, report: buildReport(files),
      date: now.toLocaleDateString(locale, { day: '2-digit', month: '2-digit', year: 'numeric' }),
    });
    const day = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(n => String(n).padStart(2, '0')).join('-');
    const name = `${T`informe-seguridad`}-${day}.pdf`;
    const a = Object.assign(el('a', 'link', name), { href: URL.createObjectURL(blob), download: name });
    log.className = 'bulk-log ok'; log.append(T`PDF creado:`, ' ', a);
    a.click();
  } catch (e) {
    log.className = 'bulk-log warn'; log.textContent = T`No se pudo crear el PDF: ${e.message}`;
  } finally { busy = false; refresh(); }
});

document.addEventListener('spr-reviews', refresh);
new MutationObserver(refresh).observe($('#results'), { childList: true });
