// Scan history, kept in this browser only (localStorage). Nothing is sent anywhere.

const KEY = 'ndc-toolkit-history-v1';
const MAX = 1000;

export function loadHistory() {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '[]');
  } catch {
    return [];
  }
}

export function saveHistory(list) {
  localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX)));
}

const COLS = [
  ['at', 'Scanned'],
  ['ndc10', 'NDC'],
  ['ndc11', 'NDC 11'],
  ['name', 'Drug'],
  ['labeler', 'Labeler'],
  ['lot', 'Lot'],
  ['expiry', 'Expiry'],
  ['serial', 'Serial'],
  ['flags', 'Flags'],
];

function cell(v) {
  const s = v == null ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(list) {
  const rows = [COLS.map((c) => c[1]).join(',')];
  for (const e of list) rows.push(COLS.map(([k]) => cell(k === 'flags' ? (e.flags || []).join('; ') : e[k])).join(','));
  return rows.join('\r\n') + '\r\n';
}

export function downloadCsv(list) {
  const blob = new Blob([toCsv(list)], { type: 'text/csv' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `ndc scans ${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
