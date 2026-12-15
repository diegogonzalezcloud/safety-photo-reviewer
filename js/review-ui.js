// Revisión de las faltas de cada archivo. Ninguna viene marcada: solo pasa al informe lo que confirma una persona.
import { T } from './i18n.js';
import { missingText } from './core/config.js';

export const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
export const STATUS = { open: T`Abierto`, progress: T`En curso`, closed: T`Cerrado` };
export const reviews = new Set(); // un controlador por tarjeta
export const changed = () => document.dispatchEvent(new Event('spr-reviews'));
export const field = (text, node) => { const l = el('label', 'review-field', text); l.append(node); return l; };

// faults: [{ person, check, deduced, manual, when, capture: { blob, url } }] · manual: la app no pudo verificarlo.
export function mountReview(card, { name, date, people, faults, onSeek }) {
  const box = card.querySelector('.review');
  box.hidden = !faults.length; // sin nada que revisar, el archivo cuenta igualmente para el informe
  const items = faults.map(f => ({ ...f, bulk: false }));
  const open = el('button', 'btn small'), panel = el('div', 'review-panel');
  panel.hidden = true;
  box.replaceChildren(open, panel);

  const rows = el('ul', 'review-list'), form = el('div', 'review-form'), state = el('p', 'review-state');
  const group = el('select'), status = el('select'), due = Object.assign(el('input'), { type: 'date' });
  const who = Object.assign(el('input'), { type: 'text', maxLength: 80, placeholder: T`El del informe` });
  const notes = Object.assign(el('textarea'), { rows: 3, maxLength: 600 });
  group.append(new Option(T`Un issue por archivo`, 'file'), new Option(T`Un issue por persona`, 'person'));
  status.append(...Object.entries(STATUS).map(([k, v]) => new Option(v, k)));
  form.append(field(T`Estado`, status), field(T`Responsable`, who), field(T`Fecha límite`, due), field(T`Agrupar`, group), field(T`Notas`, notes), state);
  state.setAttribute('role', 'status');
  panel.append(el('p', 'review-info', T`Comprueba cada captura y marca solo las faltas que sean ciertas. El análisis se equivoca a veces.`), rows, form);

  let manualTitle = false;
  for (const it of items) {
    if (it.manual && !manualTitle) {
      manualTitle = true;
      rows.append(el('li', 'review-sub', T`La app no ha podido verificar estas personas. Míralas bien y marca solo lo que veas que falta:`));
    }
    const li = el('li'), label = el('label'), text = el('span');
    it.box = Object.assign(el('input'), { type: 'checkbox' });
    it.box.addEventListener('change', () => { it.bulk = false; refresh(); });
    text.append(el('b', '', it.manual ? T`¿${it.person} ${missingText(it.check)}?` : `${it.person} ${missingText(it.check)}`),
      `${it.when ? ' · ' + it.when : ''}${it.deduced ? T` · deducido, revísalo bien` : ''}`);
    label.append(it.box);
    if (it.capture) label.append(Object.assign(el('img'), { src: it.capture.url, alt: T`Captura de ${it.person}` }));
    label.append(text); li.append(label);
    if (onSeek) { const b = el('button', 'btn small', T`Ver`); b.addEventListener('click', () => onSeek(it)); li.append(b); }
    rows.append(li);
  }

  const picked = () => items.filter(i => i.box.checked);
  // Un grupo es un issue.
  function groups() {
    const m = new Map();
    for (const i of picked()) { const k = group.value === 'file' ? '*' : i.person; m.set(k, [...(m.get(k) || []), i]); }
    return [...m.values()];
  }
  const proposed = items.filter(i => !i.manual).length;
  function refresh() {
    const n = picked().length, g = groups().length;
    open.textContent = (proposed ? T`Revisar faltas (${proposed})` : T`Revisar a mano`) + (n ? T` · ${n} en el informe` : '');
    state.textContent = g ? T`Pasan al informe: ${g} ${g === 1 ? T`issue` : T`issues`}.` : T`Marca las faltas confirmadas para llevarlas al informe.`;
    changed();
  }
  open.setAttribute('aria-expanded', 'false');
  open.addEventListener('click', () => { panel.hidden = !panel.hidden; open.setAttribute('aria-expanded', String(!panel.hidden)); });
  group.addEventListener('change', refresh);

  reviews.add({
    card, name, people,
    count: () => ({ left: items.filter(i => !i.manual && !i.box.checked).length, picked: picked().length, issues: groups().length }),
    // Acepta de una vez lo que propone la app, sin revisarlo. Lo no verificable se queda fuera.
    acceptAll() { for (const i of items) if (!i.manual && !i.box.checked) { i.box.checked = true; i.bulk = true; } refresh(); },
    confirmed: () => picked().map(({ person, check }) => ({ person, check })),
    issues: () => groups().map(g => ({
      file: name, date, status: status.value, responsible: who.value.trim(), due: due.value, notes: notes.value.trim(),
      faults: g.map(({ person, check, when, manual, bulk }) => ({ person, check, when, how: manual ? 'manual' : bulk ? 'bulk' : 'checked' }))
        .sort((a, b) => a.person.localeCompare(b.person, undefined, { numeric: true })),
      captures: [...new Set(g.map(i => i.capture).filter(Boolean))],
    })),
  });
  refresh();
}
