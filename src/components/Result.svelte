<script>
  import { hyphen11 } from '../lib/ndc.js';
  import { ymd } from '../lib/summary.js';

  let { view, onpick } = $props();

  const r = $derived(view.result);
  const status = $derived(r.status.v);
  const props = $derived(r.props.v);
  const fda = $derived(r.fda.v);
  const sh = $derived(r.shortages.v);
  const rec = $derived(r.recalls.v ?? []);
  const b = $derived(view.barcode);
  const pkgDesc = $derived(
    fda?.packaging?.find((p) => p.package_ndc === view.chosen.ndc10)?.description || props?.packaging?.[0] || ''
  );
  const splSet = $derived(props?.splSetId || fda?.spl_set_id || fda?.openfda?.spl_set_id?.[0] || '');
  const failed = $derived(['status', 'props', 'fda', 'shortages', 'recalls'].filter((k) => !r[k].ok).map((k) => r[k].e));
  let copied = $state('');

  async function copy(v) {
    try {
      await navigator.clipboard.writeText(v);
      copied = v;
      setTimeout(() => (copied = ''), 1500);
    } catch {}
  }
</script>

<article class="card result">
  <h2>{view.name}</h2>
  <p class="muted sub">{props?.labeler || fda?.labeler_name || ''}{pkgDesc ? ` · ${pkgDesc}` : ''}</p>

  <div class="ndcs">
    {#if view.chosen.ndc10}
      <button type="button" class="ndc" onclick={() => copy(view.chosen.ndc10)} title="Copy">
        <span class="muted">NDC</span> <span class="mono">{view.chosen.ndc10}</span>{copied === view.chosen.ndc10 ? ' ✓' : ''}
      </button>
      <button type="button" class="ndc" onclick={() => copy(hyphen11(view.chosen.ndc11))} title="Copy">
        <span class="muted">11-digit</span> <span class="mono">{hyphen11(view.chosen.ndc11)}</span>{copied === hyphen11(view.chosen.ndc11) ? ' ✓' : ''}
      </button>
    {:else}
      <span class="ndc"><span class="muted">Product NDC</span> <span class="mono">{view.chosen.product}</span></span>
    {/if}
  </div>

  {#if view.unconfirmed}
    <p class="chip warn">Not found in RxNorm or the FDA NDC directory: the layout ({view.chosen.layout}) is a guess.</p>
  {/if}
  {#if view.others.length}
    <p class="muted small">
      {view.unconfirmed ? 'Other readings:' : 'Also matches:'}
      {#each view.others as o, i}
        <button type="button" class="link" onclick={() => onpick(o)}>{o.ndc10}</button>{i < view.others.length - 1 ? ', ' : ''}
      {/each}
    </p>
  {/if}

  {#if view.flags.length}
    <ul class="flags">
      {#each view.flags as f}<li class="chip {f.level}">{f.text}</li>{/each}
    </ul>
  {:else if !failed.length}
    <p class="chip ok">No shortage, recall, discontinuation or expiry flags found</p>
  {/if}

  {#if b && (b.lot || b.expiry || b.serial)}
    <dl class="facts">
      {#if b.expiry}<div><dt>Expiry</dt><dd class="mono">{b.expiry.iso}{b.expiry.dayGiven ? '' : ' (end of month)'}</dd></div>{/if}
      {#if b.lot}<div><dt>Lot</dt><dd class="mono">{b.lot}</dd></div>{/if}
      {#if b.serial}<div><dt>Serial</dt><dd class="mono">{b.serial}</dd></div>{/if}
      {#if b.gtin}<div><dt>GTIN</dt><dd class="mono">{b.gtin}</dd></div>{/if}
    </dl>
  {/if}
  {#if b?.warnings?.length}
    <ul class="warnings">{#each b.warnings as w}<li class="chip warn">{w}</li>{/each}</ul>
  {/if}

  <section>
    <h3>FDA shortages</h3>
    {#if !r.shortages.ok}
      <p class="muted">Could not check: {r.shortages.e}</p>
    {:else if !sh.exact.length && !sh.related.length}
      <p class="muted">None listed for this NDC or the same drug.</p>
    {:else}
      {#each [['This NDC', sh.exact], ['Same drug, other NDCs', sh.related]] as [label, list]}
        {#if list.length}
          <h4>{label}</h4>
          <ul class="list">
            {#each list as s}
              <li>
                <span class="chip {s.status === 'Current' || s.status === 'To Be Discontinued' ? 'bad' : 'ok'}">{s.status}</span>
                {s.presentation || s.generic}
                <div class="muted small">{s.company}{s.availability ? ` · ${s.availability}` : ''}{s.reason ? ` · ${s.reason}` : ''}{s.updated ? ` · updated ${s.updated}` : ''}</div>
              </li>
            {/each}
          </ul>
        {/if}
      {/each}
    {/if}
    <p class="small"><a href="https://dps.fda.gov/drugshortages" target="_blank" rel="noreferrer">FDA shortage database</a> ·
      <a href="https://www.ashp.org/drug-shortages/current-shortages" target="_blank" rel="noreferrer">ASHP shortages</a></p>
  </section>

  <section>
    <h3>Recalls</h3>
    {#if !r.recalls.ok}
      <p class="muted">Could not check: {r.recalls.e}</p>
    {:else if !rec.length}
      <p class="muted">No FDA enforcement reports name this product NDC.</p>
    {:else}
      <ul class="list">
        {#each rec as x}
          <li class={{ hit: x.lotMatch }}>
            <span class="chip {x.status === 'Ongoing' ? 'bad' : 'info'}">{x.classification} · {x.status}</span>
            {#if x.lotMatch}<span class="chip bad">names this lot</span>{/if}
            {x.reason}
            <div class="muted small">{x.number} · {ymd(x.date) || x.date} · {x.firm}</div>
            <details><summary class="small">Product and lots</summary><p class="small">{x.product}</p><p class="small mono">{x.codeInfo}</p></details>
          </li>
        {/each}
      </ul>
    {/if}
  </section>

  <details class="more">
    <summary>Product details</summary>
    <dl class="facts">
      {#if status}<div><dt>RxNorm</dt><dd>{status.status}{status.rxcui ? ` · RxCUI ${status.rxcui}` : ''}</dd></div>{/if}
      {#if status?.conceptName}<div><dt>RxNorm name</dt><dd>{status.conceptName}</dd></div>{/if}
      {#if fda?.route?.length}<div><dt>Route</dt><dd>{fda.route.join(', ').toLowerCase()}</dd></div>{/if}
      {#if props?.marketingCategory || fda?.marketing_category}<div><dt>Marketing</dt><dd>{props?.marketingCategory || fda.marketing_category}</dd></div>{/if}
      {#if props?.marketingStart || fda?.marketing_start_date}<div><dt>Marketed from</dt><dd>{ymd(props?.marketingStart || fda.marketing_start_date)}</dd></div>{/if}
      {#if fda?.pharm_class?.length}<div><dt>Class</dt><dd>{fda.pharm_class.join('; ')}</dd></div>{/if}
      {#if fda?.application_number}<div><dt>Application</dt><dd>{fda.application_number}</dd></div>{/if}
      {#if props?.packaging?.length}<div><dt>Packaging</dt><dd>{props.packaging.join(' · ')}</dd></div>{/if}
    </dl>
    <p class="small">
      {#if splSet}<a href="https://dailymed.nlm.nih.gov/dailymed/lookup.cfm?setid={splSet}" target="_blank" rel="noreferrer">Label on DailyMed</a> · {/if}
      {#if status?.rxcui}<a href="https://mor.nlm.nih.gov/RxNav/search?searchBy=RXCUI&searchTerm={status.rxcui}" target="_blank" rel="noreferrer">RxNav</a>{/if}
    </p>
    {#if b?.elements?.length}
      <p class="small muted">Barcode fields: {#each b.elements as e}<code>({e.ai}) {e.value}</code> {/each}</p>
    {/if}
  </details>

  {#if failed.length}
    <p class="small muted">Some sources did not answer: {failed.join('; ')}</p>
  {/if}
</article>

<style>
  .result { display: grid; gap: 12px; }
  h2 { font-size: 19px; margin: 0; }
  h3 { font-size: 16px; margin: 6px 0 6px; }
  h4 { font-size: 14px; margin: 8px 0 4px; color: var(--muted); font-weight: 600; }
  .sub { margin: -6px 0 0; font-size: 14px; }
  .ndcs { display: flex; flex-wrap: wrap; gap: 8px; }
  .ndc { background: var(--raised); color: var(--ink); font-weight: 500; padding: 6px 12px; border-radius: 8px; }
  .flags, .warnings, .list { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 6px; }
  .list { display: grid; gap: 10px; }
  .list li { border-top: 1px solid var(--line); padding-top: 8px; }
  .list li.hit { border-left: 3px solid var(--bad); padding-left: 8px; }
  .facts { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 8px 16px; margin: 0; }
  .facts div { min-width: 0; }
  dt { font-size: 13px; color: var(--muted); }
  dd { margin: 0; overflow-wrap: anywhere; }
  .small { font-size: 13px; margin: 4px 0 0; }
  .link { background: none; color: var(--accent); padding: 0; font-weight: 500; text-decoration: underline; }
  .more summary { cursor: pointer; font-weight: 600; }
  .more[open] summary { margin-bottom: 8px; }
  p.chip { margin: 0; justify-self: start; }
  code { margin-right: 6px; }
</style>
