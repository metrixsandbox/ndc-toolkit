<script>
  // Drug name search results: products from the FDA NDC directory, each package NDC a button that looks it up.
  // Watched drugs that match the name come first when a watch list is loaded.
  import { codesNdcs, verdictText } from '../lib/watch.js';
  import { hyphen11 } from '../lib/ndc.js';

  let { search, onpick } = $props();
  const SHOW = 40;
  let showAll = $state(false);
  const shown = $derived(showAll ? search.products : search.products.slice(0, SHOW));
  const title = (s) => String(s || '').toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase());
</script>

<article class="card results">
  <h2>“{search.q}”</h2>

  {#if search.watch.length}
    <section>
      <h3>On your watch list</h3>
      <ul class="list">
        {#each search.watch as r}
          <li>
            <span class="chip {r.verdict === 'cannot' ? 'bad' : 'ok'}">{verdictText(r)}</span>
            <strong>{r.drug}</strong>
            {#if r.essential}<span class="chip info">Vizient essential</span>{/if}
            <div class="pkgs">
              {#each codesNdcs(r.codes) as n}
                <button type="button" class="pkg" onclick={() => onpick(hyphen11(n))}><span class="mono">{hyphen11(n)}</span></button>
              {/each}
            </div>
          </li>
        {/each}
      </ul>
    </section>
  {/if}

  <section>
    <h3>FDA NDC directory <span class="muted">({search.products.length}{search.total > search.products.length ? ` of ${search.total}` : ''})</span></h3>
    {#if !search.products.length}
      <p class="muted">No finished products found.
        {#if search.suggestions.length}
          Did you mean
          {#each search.suggestions.slice(0, 4) as s, i}
            <button type="button" class="link" onclick={() => onpick(s)}>{s}</button>{i < Math.min(search.suggestions.length, 4) - 1 ? ', ' : ''}
          {/each}?
        {/if}
      </p>
    {:else}
      <ul class="list">
        {#each shown as p}
          <li>
            <strong>{p.brand && p.brand.toLowerCase() !== p.generic.toLowerCase() ? `${title(p.brand)} (${title(p.generic)})` : title(p.generic || p.brand)}</strong>
            {p.strength ? `· ${p.strength}` : ''} {p.form ? `· ${p.form}` : ''}
            {#if !p.rx}<span class="chip info">OTC</span>{/if}
            <div class="muted small">{p.labeler}{p.route ? ` · ${p.route}` : ''}</div>
            <div class="pkgs">
              {#each p.packages as k}
                <button type="button" class="pkg" onclick={() => onpick(k.ndc)} title={k.description}>
                  <span class="mono">{k.ndc}</span> <span class="muted small">{k.description.split('(')[0].trim()}</span>
                </button>
              {/each}
            </div>
          </li>
        {/each}
      </ul>
      {#if search.products.length > SHOW}
        <button type="button" class="secondary more" onclick={() => (showAll = !showAll)}>
          {showAll ? 'Show fewer' : `Show all ${search.products.length}`}
        </button>
      {/if}
      {#if search.total > search.products.length}
        <p class="muted small">Showing the first {search.products.length}. Add a word (strength or form) to narrow it.</p>
      {/if}
    {/if}
  </section>
</article>

<style>
  .results { display: grid; gap: 10px; }
  h2 { font-size: 19px; margin: 0; }
  h3 { font-size: 16px; margin: 4px 0 6px; }
  .list { list-style: none; margin: 0; padding: 0; display: grid; gap: 10px; }
  .list li { border-top: 1px solid var(--line); padding-top: 8px; }
  .pkgs { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
  .pkg { background: var(--raised); color: var(--ink); font-weight: 500; padding: 5px 10px; border-radius: 8px; text-align: left; }
  .small { font-size: 13px; }
  .link { background: none; color: var(--accent); padding: 0; font-weight: 500; text-decoration: underline; }
  .more { width: 100%; margin-top: 8px; }
</style>
