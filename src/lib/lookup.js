// Lookups against public drug databases. All of them allow calls straight from a browser.
//   RxNav (NLM):   NDC status and history, RxNorm concept, NDC properties (labeler, packaging, marketing end)
//   openFDA:       NDC directory, drug shortages, recalls (enforcement reports)
// Only NDCs and RxNorm IDs are sent: no patient or site information.

const RXNAV = 'https://rxnav.nlm.nih.gov/REST';
const OPENFDA = 'https://api.fda.gov/drug';

async function getJson(url, { notFoundOk = true } = {}) {
  const res = await fetch(url);
  if (res.status === 404 && notFoundOk) return null; // openFDA answers "no matches" with 404
  if (!res.ok) throw new Error(`${new URL(url).host} answered ${res.status}`);
  return res.json();
}

const q = (s) => `"${s}"`;
const or = (terms) => terms.map(encodeURIComponent).join('+');

export async function rxnavStatus(ndc11) {
  const j = await getJson(`${RXNAV}/ndcstatus.json?ndc=${ndc11}`);
  const s = j?.ndcStatus;
  if (!s || s.status === 'UNKNOWN') return null;
  const hist = s.ndcHistory ?? [];
  return {
    status: s.status, // ACTIVE, OBSOLETE, ALIEN (in RxNorm sources but not an RxNorm NDC)
    rxcui: s.rxcui || hist.at(-1)?.activeRxcui || hist.at(-1)?.originalRxcui || '',
    conceptName: s.conceptName,
    lastSeen: hist.at(-1)?.endDate ?? '', // YYYYMM of the latest RxNorm release that listed it
  };
}

export async function rxnavProperties(ndc11) {
  const j = await getJson(`${RXNAV}/ndcproperties.json?id=${ndc11}&ndcstatus=ALL`);
  const p = j?.ndcPropertyList?.ndcProperty?.[0];
  if (!p) return null;
  const prop = {};
  for (const c of p.propertyConceptList?.propertyConcept ?? []) (prop[c.propName] ??= []).push(c.propValue);
  return {
    ndc10: p.ndc10,
    product: p.ndc9,
    rxcui: p.rxcui,
    packaging: p.packagingList?.packaging ?? [],
    labeler: prop.LABELER?.[0] ?? '',
    labelType: prop.LABEL_TYPE?.[0] ?? '',
    marketingCategory: prop.MARKETING_CATEGORY?.[0] ?? '',
    marketingStatus: prop.MARKETING_STATUS?.[0] ?? '',
    marketingStart: prop.MARKETING_EFFECTIVE_TIME_LOW?.[0] ?? '',
    marketingEnd: prop.MARKETING_EFFECTIVE_TIME_HIGH?.[0] ?? '',
    dcsa: prop.DCSA?.[0] ?? '',
    splSetId: p.splSetIdItem || prop.SPL_SET_ID?.[0] || '',
  };
}

/** openFDA NDC directory entries for any of the given package NDCs (hyphenated 10-digit form). */
export async function fdaNdcByPackages(packages) {
  const j = await getJson(`${OPENFDA}/ndc.json?search=${or(packages.map((p) => `packaging.package_ndc:${q(p)}`))}&limit=10`);
  return j?.results ?? [];
}

export async function fdaNdcByProduct(product) {
  const j = await getJson(`${OPENFDA}/ndc.json?search=product_ndc:${encodeURIComponent(q(product))}&limit=1`);
  return j?.results?.[0] ?? null;
}

/**
 * Which of the candidate readings exist. Asks RxNav for each 11-digit form and the FDA directory for the
 * hyphenated forms in one query. Returns the candidates that matched, each with what was found.
 */
export async function resolveCandidates(candidates) {
  const [statuses, fda] = await Promise.all([
    Promise.all(candidates.map((c) => rxnavStatus(c.ndc11).catch(() => null))),
    fdaNdcByPackages(candidates.map((c) => c.ndc10)).catch(() => []),
  ]);
  const hits = candidates
    .map((c, i) => {
      const fdaHit = fda.find((r) => (r.packaging ?? []).some((p) => p.package_ndc === c.ndc10));
      return { ...c, rxnav: statuses[i], fda: fdaHit ?? null };
    })
    .filter((c) => c.rxnav || c.fda);
  // Readings of an 11-digit NDC share that number, so RxNav confirms them all (00409669502 is both 0409-6695-02
  // and 00409-6695-2). Keep the one the FDA directory lists, else the 10-digit form RxNav itself reports.
  const out = [];
  for (const ndc11 of [...new Set(hits.map((h) => h.ndc11))]) {
    const same = hits.filter((h) => h.ndc11 === ndc11);
    if (same.length === 1) {
      out.push(same[0]);
      continue;
    }
    const listed = same.filter((h) => h.fda);
    if (listed.length) {
      out.push(...listed);
      continue;
    }
    const props = await rxnavProperties(ndc11).catch(() => null);
    out.push(same.find((h) => h.ndc10 === props?.ndc10) ?? same[0]);
  }
  return out;
}

/**
 * Finished drug products whose generic or brand name starts with every word typed ("etomid", "amidate",
 * "sodium bicarb"). Returns {total, products: [{product_ndc, name, labeler, packages: [{ndc, description}]}]}.
 */
export async function searchByName(text) {
  const words = String(text).toLowerCase().match(/[a-z0-9.]+/g)?.filter((w) => w.length >= 2) ?? [];
  if (!words.length) return { total: 0, products: [] };
  const field = (f) => '(' + words.map((w) => `${f}:${w}*`).join('+AND+') + ')';
  const search = `${field('generic_name')}+${field('brand_name')}`;
  const j = await getJson(`${OPENFDA}/ndc.json?search=${search}&limit=500`);
  const products = (j?.results ?? [])
    .filter((r) => r.finished !== false && !/BULK/i.test(r.product_type ?? '') && (r.packaging ?? []).length)
    .map((r) => ({
      product_ndc: r.product_ndc,
      generic: r.generic_name ?? '',
      brand: r.brand_name ?? '',
      strength: (r.active_ingredients ?? []).map((a) => a.strength).join(' / '),
      form: (r.dosage_form ?? '').toLowerCase(),
      route: (r.route ?? []).join(', ').toLowerCase(),
      labeler: r.labeler_name ?? '',
      packages: (r.packaging ?? []).map((p) => ({ ndc: p.package_ndc, description: p.description ?? '' })),
      rx: /PRESCRIPTION/i.test(r.product_type ?? ''),
      ingredients: (r.active_ingredients ?? []).length || 1,
    }));
  // Prescription first, then names that start with what was typed, then single ingredients, then by name.
  const q = words.join(' ');
  const starts = (p) => p.generic.toLowerCase().startsWith(q) || p.brand.toLowerCase().startsWith(q);
  products.sort((a, b) => b.rx - a.rx || starts(b) - starts(a) || a.ingredients - b.ingredients ||
    a.generic.localeCompare(b.generic) || a.strength.localeCompare(b.strength) || a.labeler.localeCompare(b.labeler));
  return { total: j?.meta?.results?.total ?? products.length, products };
}

/** RxNorm spelling suggestions for a name that matched nothing. */
export async function spellingSuggestions(text) {
  const j = await getJson(`${RXNAV}/spellingsuggestions.json?name=${encodeURIComponent(text)}`);
  return j?.suggestionGroup?.suggestionList?.suggestion ?? [];
}

/** Shortages for this package or product, then for the same drug (any NDC) by RxNorm ID. */
export async function shortages({ ndc10, product, rxcuis }) {
  const exactTerms = [];
  if (ndc10) exactTerms.push(`package_ndc:${q(ndc10)}`, `openfda.package_ndc:${q(ndc10)}`);
  if (product) exactTerms.push(`openfda.product_ndc:${q(product)}`);
  const [exact, related] = await Promise.all([
    exactTerms.length ? getJson(`${OPENFDA}/shortages.json?search=${or(exactTerms)}&limit=20`) : null,
    rxcuis?.length ? getJson(`${OPENFDA}/shortages.json?search=${or(rxcuis.map((r) => `openfda.rxcui:${q(r)}`))}&limit=50`) : null,
  ]);
  const ex = exact?.results ?? [];
  const seen = new Set(ex.map(key));
  const rel = (related?.results ?? []).filter((r) => !seen.has(key(r)));
  return { exact: ex.map(shortageRow), related: rel.map(shortageRow) };
}

const key = (r) => `${r.package_ndc}|${r.presentation}|${r.status}`;

function shortageRow(r) {
  return {
    status: r.status, // Current, Resolved, To Be Discontinued
    availability: r.availability ?? '',
    reason: r.shortage_reason ?? '',
    presentation: r.presentation ?? '',
    company: r.company_name ?? '',
    generic: r.generic_name ?? '',
    packageNdc: r.package_ndc ?? '',
    posted: r.initial_posting_date ?? '',
    updated: r.update_date ?? '',
    relatedInfo: r.related_info ?? '',
  };
}

/** Recalls (FDA enforcement reports) naming this product NDC; flags the ones whose lot list names `lot`. */
export async function recalls({ product, lot }) {
  if (!product) return [];
  const terms = [`openfda.product_ndc:${q(product)}`, `product_description:${q(product)}`];
  const j = await getJson(`${OPENFDA}/enforcement.json?search=${or(terms)}&limit=25&sort=report_date:desc`);
  return (j?.results ?? []).map((r) => ({
    number: r.recall_number,
    status: r.status, // Ongoing, Completed, Terminated
    classification: r.classification,
    reason: r.reason_for_recall,
    product: r.product_description,
    codeInfo: r.code_info ?? '',
    date: r.recall_initiation_date || r.report_date,
    firm: r.recalling_firm,
    lotMatch: lot ? lotNamed(r.code_info ?? '', lot) : false,
  }));
}

/** True when a recall's code text names the lot (ignoring case, spaces and hyphens). */
export function lotNamed(codeInfo, lot) {
  const norm = (s) => s.toUpperCase().replace(/[\s-]/g, '');
  const l = norm(lot);
  if (l.length < 3) return false;
  return norm(codeInfo).includes(l);
}

/** Every lookup for one confirmed NDC, run in parallel; a failure in one leaves the others. */
export async function lookupAll({ ndc11, ndc10, product, lot }) {
  const settle = (p) => p.then((v) => ({ ok: true, v }), (e) => ({ ok: false, e: e.message }));
  const none = Promise.resolve(null); // a product NDC typed without a package has no 11-digit form
  const [status, props, fda] = await Promise.all([
    settle(ndc11 ? rxnavStatus(ndc11) : none),
    settle(ndc11 ? rxnavProperties(ndc11) : none),
    settle(fdaNdcByProduct(product)),
  ]);
  const rxcuis = [...new Set([status.v?.rxcui, props.v?.rxcui, ...(fda.v?.openfda?.rxcui ?? [])].filter(Boolean))];
  const [short, rec] = await Promise.all([
    settle(shortages({ ndc10, product, rxcuis })),
    settle(recalls({ product, lot })),
  ]);
  return { status, props, fda, shortages: short, recalls: rec, rxcuis };
}
