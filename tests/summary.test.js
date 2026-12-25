import { describe, it, expect } from 'vitest';
import { flags, drugName } from '../src/lib/summary.js';
import { lotNamed } from '../src/lib/lookup.js';
import { toCsv } from '../src/lib/history.js';

const today = new Date(Date.UTC(2026, 11, 25, 12));

describe('flags', () => {
  it('puts a lot-matched open recall first and flags expiry, shortages and discontinuation', () => {
    const f = flags({
      barcode: { lot: 'AB12', expiry: { iso: '2027-01-10' } },
      props: { marketingEnd: '20260129' },
      shortages: { exact: [], related: [{ status: 'Current' }, { status: 'Resolved' }] },
      recalls: [{ number: 'D-1-2026', status: 'Ongoing', classification: 'Class II', lotMatch: true }],
    }, today);
    expect(f.map((x) => x.level)).toEqual(['bad', 'warn', 'warn', 'warn']);
    expect(f[0].text).toMatch(/D-1-2026.*names this lot/);
    expect(f.map((x) => x.text).join(' | ')).toMatch(/Expires in 16 days.*Same drug on the FDA shortage list \(1 other presentation\).*Marketing ended 2026-01-29/);
  });
  it('flags an expired package and an exact current shortage', () => {
    const f = flags({ barcode: { expiry: { iso: '2026-12-01' } }, shortages: { exact: [{ status: 'Current' }], related: [{ status: 'Current' }] } }, today);
    expect(f.map((x) => x.text)).toEqual(['Expired 2026-12-01', 'This NDC is on the FDA shortage list']);
  });
  it('says nothing for a clean product', () => {
    expect(flags({ barcode: { expiry: { iso: '2028-01-01' } }, shortages: { exact: [], related: [] }, recalls: [] }, today)).toEqual([]);
  });
});

describe('helpers', () => {
  it('matches lots ignoring case, spaces and hyphens', () => {
    expect(lotNamed('Lot #: 15-058-DK*, Exp 1MAR2014', '15058dk')).toBe(true);
    expect(lotNamed('Lot #: 15-058-DK', 'AB1')).toBe(false);
    expect(lotNamed('Lot 12', '12')).toBe(false); // too short to trust
  });
  it('builds a drug name from the FDA record', () => {
    expect(drugName({ brand_name: 'Dextrose', generic_name: 'DEXTROSE MONOHYDRATE', dosage_form: 'INJECTION, SOLUTION', active_ingredients: [{ strength: '25 g/50mL' }] }))
      .toBe('Dextrose (Dextrose Monohydrate), 25 g/50mL, injection, solution');
    expect(drugName(null, { conceptName: '50 ML glucose 500 MG/ML Prefilled Syringe' })).toBe('50 ML glucose 500 MG/ML Prefilled Syringe');
  });
  it('writes CSV with quoting', () => {
    expect(toCsv([{ at: '2026-12-25 10:00', ndc10: '0409-4902-34', name: 'Dextrose, 50%', flags: ['a', 'b'] }]).split('\r\n')[1])
      .toBe('2026-12-25 10:00,0409-4902-34,,"Dextrose, 50%",,,,,a; b');
  });
});
