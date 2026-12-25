import { describe, it, expect } from 'vitest';
import { parseWatchFile, codesNdcs, buildIndex, matchNdc, matchName, verdictText, addFile } from '../src/lib/watch.js';

// Made-up rows in the runner's drugs.json and ndcs.json shapes (no real site data).
const drugs = {
  rows: [
    { id: 'ETOMIDATE|2MG/ML (10ML)|Injectable', drug: 'Etomidate 2 mg/mL (10 mL)', verdict: 'cannot', qty_text: '0', codes: '1111111 / 00409-6695-02\n2222222 / 65219-0445-22', on_hand: '40', doh: '12.5', essential: 'Adult' },
    { id: 'PROPOFOL|10MG/ML (20ML)|Injectable', drug: 'Propofol 10 mg/mL (20 mL)', verdict: 'can', qty_text: '12', codes: '3333333 / 63323-0269-29' },
  ],
  meta: [{ label: 'How these rows were made', value: 'Stock status came from the Order Express whole-catalogue export of 2026-12-24. ... read from the screen at about 4:15 PM on the account.' }],
};
const ndcs = { rows: [{ ndc: '63323-0269-29', cin: '3333333', drug: 'Propofol 10 mg/mL (20 mL)', pack: '25X20 ML', qty: 12, qty_text: '12' }], meta: [] };

describe('watch list import', () => {
  it('recognises drugs.json and ndcs.json and reads the as-of time', () => {
    const d = parseWatchFile(JSON.stringify(drugs), 'drugs.json');
    expect(d).toMatchObject({ kind: 'drugs', asOf: '2026-12-24 4:15 PM' });
    expect(parseWatchFile(JSON.stringify(ndcs)).kind).toBe('ndcs');
  });
  it('rejects other files with a clear message', () => {
    expect(() => parseWatchFile('not json', 'x.txt')).toThrow(/not JSON/);
    expect(() => parseWatchFile('{"rows":[{"a":1}]}', 'other.json')).toThrow(/not a drugs.json or ndcs.json/);
  });
  it('reads NDCs from the codes field', () => {
    expect(codesNdcs('1111111 / 00409-6695-02\n2222222 / 65219-0445-22')).toEqual(['00409669502', '65219044522']);
  });
  it('matches a scanned NDC, the same product in another size, and quantities', () => {
    let w = addFile({}, parseWatchFile(JSON.stringify(drugs)), 'drugs.json');
    w = addFile(w, parseWatchFile(JSON.stringify(ndcs)), 'ndcs.json');
    const ix = buildIndex(w);
    expect(matchNdc(ix, '00409669502').row.drug).toBe('Etomidate 2 mg/mL (10 mL)');
    expect(matchNdc(ix, '00409669501')).toMatchObject({ row: null, sameProduct: [{ drug: 'Etomidate 2 mg/mL (10 mL)' }] });
    const p = matchNdc(ix, '63323026929');
    expect(verdictText(p.row, p.ndcRow)).toBe('Cardinal: can order (12)');
    expect(matchNdc(ix, '12345678901')).toEqual({ row: null, ndcRow: null, sameProduct: [] });
    expect(matchNdc(buildIndex({}), '00409669502')).toBeNull();
  });
  it('finds watched drugs by name', () => {
    const w = addFile({}, parseWatchFile(JSON.stringify(drugs)), 'drugs.json');
    expect(matchName(w, 'etomid').map((r) => r.drug)).toEqual(['Etomidate 2 mg/mL (10 mL)']);
    expect(matchName(w, 'propofol 20')).toHaveLength(1);
    expect(matchName(w, 'heparin')).toEqual([]);
  });
  it('words the verdict', () => {
    expect(verdictText(drugs.rows[0])).toBe('Cardinal: cannot order');
    expect(verdictText(null, null)).toBe('');
  });
});
