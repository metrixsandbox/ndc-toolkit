// Your own watch list, imported from the NDC availability runner's files:
//   drugs.json  one row per watched drug: can or cannot order, on hand, days on hand, Cardinal alert, Vizient
//               essential status; its `codes` field lists "CIN / NDC" lines (11-digit NDCs, 5-4-2 with hyphens)
//   ndcs.json   one row per NDC with stock: quantity available to order, CIN, pack
// The files are read in the browser and kept in its local storage. They are never uploaded.

const KEY = 'ndc-toolkit-watch-v1';
const digits = (s) => String(s ?? '').replace(/\D/g, '');

/** "...export of 2026-12-24. ... at about 4:15 PM ..." -> "2026-12-24 4:15 PM" (or the date alone). */
function asOfFromMeta(meta) {
  const text = (Array.isArray(meta) ? meta : []).map((m) => m?.value ?? '').join(' ');
  const date = text.match(/\b(\d{4}-\d\d-\d\d)\b/)?.[1] ?? '';
  const time = text.match(/\bat about (\d{1,2}:\d\d\s?[AP]M)\b/i)?.[1] ?? '';
  return [date, time].filter(Boolean).join(' ');
}

/** NDCs (11 digits) in a drugs.json `codes` field. */
export function codesNdcs(codes) {
  return String(codes ?? '')
    .split('\n')
    .map((line) => line.split('/').pop())
    .map((n) => digits(n))
    .filter((n) => n.length === 11);
}

/**
 * Reads one imported file. Returns {kind: 'drugs'|'ndcs', rows, asOf} or throws with a message a person can act on.
 */
export function parseWatchFile(text, fileName = '') {
  let j;
  try {
    j = JSON.parse(text);
  } catch {
    throw new Error(`${fileName || 'The file'} is not JSON. Import drugs.json or ndcs.json from the runner.`);
  }
  const rows = Array.isArray(j) ? j : j?.rows;
  if (!Array.isArray(rows) || !rows.length) throw new Error(`${fileName || 'The file'} has no rows.`);
  const asOf = asOfFromMeta(j?.meta);
  if ('codes' in rows[0] && 'verdict' in rows[0]) return { kind: 'drugs', rows, asOf };
  if ('ndc' in rows[0] && 'qty' in rows[0]) return { kind: 'ndcs', rows, asOf };
  throw new Error(`${fileName || 'The file'} is not a drugs.json or ndcs.json from the NDC availability runner.`);
}

export function loadWatch() {
  try {
    return JSON.parse(localStorage.getItem(KEY) || 'null') || {};
  } catch {
    return {};
  }
}

export function saveWatch(w) {
  if (!w || (!w.drugs && !w.ndcs)) localStorage.removeItem(KEY);
  else localStorage.setItem(KEY, JSON.stringify(w));
}

/** Adds a parsed file to the stored watch list, replacing the same kind. */
export function addFile(watch, parsed, fileName) {
  return { ...watch, [parsed.kind]: { rows: parsed.rows, asOf: parsed.asOf, fileName, loadedAt: new Date().toISOString() } };
}

/** Lookup tables, built once per watch list. */
export function buildIndex(watch) {
  const byNdc = new Map(); // 11 digits -> drug row
  const byProduct = new Map(); // first 9 of 11 digits (labeler + product) -> [drug rows]
  for (const row of watch?.drugs?.rows ?? []) {
    for (const n of codesNdcs(row.codes)) {
      byNdc.set(n, row);
      const p = n.slice(0, 9);
      if (!byProduct.has(p)) byProduct.set(p, []);
      if (!byProduct.get(p).includes(row)) byProduct.get(p).push(row);
    }
  }
  const qtyByNdc = new Map();
  for (const r of watch?.ndcs?.rows ?? []) qtyByNdc.set(digits(r.ndc), r);
  return { byNdc, byProduct, qtyByNdc, loaded: !!(watch?.drugs || watch?.ndcs) };
}

/**
 * What the watch list says about one scanned NDC (11 digits).
 * Returns {row, ndcRow, sameProduct: [rows]} - row is the watched drug this NDC belongs to; sameProduct lists
 * watched drugs with the same labeler and product code but another package size.
 */
export function matchNdc(index, ndc11) {
  const n = digits(ndc11);
  if (!index?.loaded || n.length !== 11) return null;
  const row = index.byNdc.get(n) ?? null;
  const ndcRow = index.qtyByNdc.get(n) ?? null;
  const sameProduct = row ? [] : index.byProduct.get(n.slice(0, 9)) ?? [];
  return { row, ndcRow, sameProduct };
}

/** Watched drugs whose name contains every word typed. */
export function matchName(watch, text) {
  const words = String(text).toLowerCase().match(/[a-z0-9.]+/g) ?? [];
  if (!words.length) return [];
  return (watch?.drugs?.rows ?? []).filter((r) => {
    const name = `${r.drug} ${r.id}`.toLowerCase();
    return words.every((w) => name.includes(w));
  });
}

/** A short line for the history table and flags. */
export function verdictText(row, ndcRow) {
  if (!row && !ndcRow) return '';
  if (ndcRow && !row) return `Cardinal: ${ndcRow.qty_text ?? ndcRow.qty} available`;
  if (row.verdict === 'cannot') return 'Cardinal: cannot order';
  return `Cardinal: can order${row.qty_text ? ` (${row.qty_text})` : ''}`;
}
