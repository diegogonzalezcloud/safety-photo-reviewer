// Cabecera: idioma, guía de uso y «Acerca de».
import { T, lang, LANGS, saveLang } from './i18n.js';
import { CONTENT } from './help/content.js';
import { VERSION } from './version.js';

let dialog;
function show(title, html) {
  if (!dialog) {
    dialog = document.createElement('dialog');
    dialog.className = 'help';
    dialog.innerHTML = '<div class="help-head"><h2></h2><button class="btn small" autofocus></button></div><div class="help-body"></div>';
    dialog.querySelector('button').textContent = T`Cerrar`;
    dialog.querySelector('button').addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); }); // clic fuera
    document.body.append(dialog);
  }
  dialog.querySelector('h2').textContent = title;
  dialog.setAttribute('aria-label', title);
  const body = dialog.querySelector('.help-body');
  body.innerHTML = html; // textos propios, sin datos de fuera
  if (!dialog.open) dialog.showModal();
  body.scrollTop = 0;
}

export function mountHelp() {
  const select = document.querySelector('#lang');
  for (const [k, name] of Object.entries(LANGS)) select.append(Object.assign(document.createElement('option'), { value: k, textContent: name }));
  select.value = lang;
  select.addEventListener('change', () => {
    // Cambiar de idioma recarga la página: los resultados no se conservan.
    if (document.querySelector('#results').childElementCount && !confirm(T`Al cambiar de idioma la página se recarga y se pierden los resultados en pantalla. ¿Continuar?`)) { select.value = lang; return; }
    saveLang(select.value); location.reload();
  });
  document.querySelector('#guide').addEventListener('click', () => show(T`Guía de uso`, CONTENT[lang].guide));
  document.querySelector('#about').addEventListener('click', () => show(T`Acerca de`, CONTENT[lang].about(VERSION)));
}
