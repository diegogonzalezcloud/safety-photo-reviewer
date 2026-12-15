// Cuentas del informe. Sin interfaz.
// file: { name, people: [{ id, checks }], confirmed: [{ person, check }], issues: [número] }
// Solo cuenta lo confirmado: una falta propuesta que nadie ha confirmado deja a la persona en «no verificable».
export function fileRow(file) {
  const bad = new Set(file.confirmed.map(c => c.person));
  let ok = 0, ko = 0, nv = 0;
  for (const p of file.people) {
    if (bad.has(p.id)) ko++;
    else if (Object.values(p.checks).every(s => s === 'ok')) ok++;
    else nv++;
  }
  const count = check => file.confirmed.filter(c => c.check === check).length;
  return { file: file.name, ok, ko, nv, people: ok + ko + nv, casco: count('casco'), chaleco: count('chaleco'), issues: file.issues };
}

export function buildReport(files) {
  const rows = files.map(fileRow), sum = k => rows.reduce((s, r) => s + r[k], 0);
  const total = Object.fromEntries(['ok', 'ko', 'nv', 'people', 'casco', 'chaleco'].map(k => [k, sum(k)]));
  const faults = total.casco + total.chaleco;
  // «Cumple» exige que todas las personas cumplan; con alguna sin verificar no se afirma nada.
  return {
    rows, total, faults, files: rows.length, issues: files.reduce((s, f) => s + f.issues.length, 0),
    result: faults ? 'ko' : total.people && total.ok === total.people ? 'ok' : 'nv',
  };
}
