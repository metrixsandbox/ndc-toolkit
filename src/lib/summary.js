// Turns a parsed barcode and the lookup results into what the page shows: a name, key facts and flags.

import { daysUntil } from './gs1.js';

const ymd = (s) => (/^\d{8}$/.test(s || '') ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}` : '');

function title(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/\b([a-z])/g, (m) => m.toUpperCase());
}

/** "Dextrose 50% (Dextrose) 25 g/50mL, injection, solution" style name from the FDA record, else RxNorm's. */
export function drugName(fda, status) {
  if (fda) {
    const strength = (fda.active_ingredients ?? []).map((a) => a.strength).join(' / ');
    const generic = title(fda.generic_name);
    const brand = title(fda.brand_name);
    const lead = brand && brand.toLowerCase() !== generic.toLowerCase() ? `${brand} (${generic})` : generic || brand;
    return [lead, strength, (fda.dosage_form || '').toLowerCase()].filter(Boolean).join(', ');
  }
  return status?.conceptName || '';
}

/**
 * Flags, most serious first: {level: 'bad'|'warn'|'info', text}.
 * `today` is a Date (for tests).
 */
export function flags({ barcode, status, props, fda, shortages, recalls }, today = new Date()) {
  const out = [];
  const todayYmd = today.toISOString().slice(0, 10).replace(/-/g, '');

  const lotRecalls = (recalls ?? []).filter((r) => r.lotMatch);
  for (const r of lotRecalls) {
    out.push({ level: r.status === 'Ongoing' ? 'bad' : 'warn', text: `Recall ${r.number} (${r.classification}, ${r.status.toLowerCase()}) names this lot` });
  }
  if (!lotRecalls.length && (recalls ?? []).some((r) => r.status === 'Ongoing')) {
    out.push({ level: 'warn', text: barcode?.lot ? 'Open recall for this product; its lot list does not name this lot' : 'Open recall for this product: check the lot' });
  }

  if (barcode?.expiry) {
    const d = daysUntil(barcode.expiry.iso, today);
    if (d < 0) out.push({ level: 'bad', text: `Expired ${barcode.expiry.iso}` });
    else if (d <= 30) out.push({ level: 'warn', text: `Expires in ${d} day${d === 1 ? '' : 's'} (${barcode.expiry.iso})` });
    else if (d <= 90) out.push({ level: 'info', text: `Expires in ${d} days (${barcode.expiry.iso})` });
  }

  const ex = shortages?.exact ?? [];
  const rel = shortages?.related ?? [];
  if (ex.some((s) => s.status === 'Current')) out.push({ level: 'bad', text: 'This NDC is on the FDA shortage list' });
  if (ex.some((s) => s.status === 'To Be Discontinued')) out.push({ level: 'bad', text: 'FDA lists this NDC as to be discontinued' });
  const relCurrent = rel.filter((s) => s.status === 'Current');
  if (relCurrent.length && !ex.some((s) => s.status === 'Current')) {
    out.push({ level: 'warn', text: `Same drug on the FDA shortage list (${relCurrent.length} other presentation${relCurrent.length === 1 ? '' : 's'})` });
  }

  const end = props?.marketingEnd || fda?.marketing_end_date || '';
  if (end && end <= todayYmd) out.push({ level: 'warn', text: `Marketing ended ${ymd(end)}: likely discontinued` });
  else if (end) out.push({ level: 'info', text: `Marketing end date set: ${ymd(end)}` });

  if (status?.status === 'OBSOLETE') out.push({ level: 'warn', text: 'RxNorm lists this NDC as obsolete' });
  if (fda?.dea_schedule) out.push({ level: 'info', text: `DEA schedule ${fda.dea_schedule.replace(/^C/, '')}` });

  const rank = { bad: 0, warn: 1, info: 2 };
  return out.sort((a, b) => rank[a.level] - rank[b.level]);
}

const pad = (n) => String(n).padStart(2, '0');
/** "2026-12-25 18:12" in local time. */
export function localStamp(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** One history row. */
export function historyEntry({ barcode, chosen, result, name }) {
  return {
    at: localStamp(new Date()),
    ndc10: chosen?.ndc10 || chosen?.product || '',
    ndc11: chosen?.ndc11 || '',
    name,
    labeler: result?.props?.v?.labeler || result?.fda?.v?.labeler_name || '',
    lot: barcode?.lot || '',
    expiry: barcode?.expiry?.iso || '',
    serial: barcode?.serial || '',
    flags: [],
  };
}

export { ymd };
