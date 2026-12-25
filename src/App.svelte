<script>
  import Scanner from './components/Scanner.svelte';
  import Result from './components/Result.svelte';
  import History from './components/History.svelte';
  import SearchResults from './components/SearchResults.svelte';
  import { parseBarcode, GS } from './lib/gs1.js';
  import { candidates10, parseTypedNdc } from './lib/ndc.js';
  import { resolveCandidates, lookupAll, searchByName, spellingSuggestions } from './lib/lookup.js';
  import { loadWatch, saveWatch, parseWatchFile, addFile, buildIndex, matchNdc, matchName, verdictText } from './lib/watch.js';
  import { drugName, flags, historyEntry } from './lib/summary.js';
  import { loadHistory, saveHistory } from './lib/history.js';

  let text = $state('');
  let scanning = $state(false);
  let working = $state(false);
  let error = $state('');
  let view = $state(null); // {barcode, chosen, others, result, name, flags, unconfirmed}
  let history = $state(loadHistory());
  let search = $state(null); // name search results
  let watch = $state(loadWatch());
  const index = $derived(buildIndex(watch));
  let watchMsg = $state('');
  let fileInput = $state();
  let input = $state();

  async function handle(raw) {
    error = '';
    view = null;
    search = null;
    const s = String(raw ?? '').trim();
    if (!s) return;
    // A typed NDC wins over a barcode reading: "0143-9311-10" also starts with the GS1 code for a GTIN (01).
    const typedFirst = parseTypedNdc(s);
    const barcode = typedFirst ? null : parseBarcode(s);
    if (!barcode && !typedFirst && /[a-z]{3,}/i.test(s)) return nameSearch(s);
    let candidates, kind = 'package';
    if (barcode) {
      if (!barcode.ndc10digits) {
        error = barcode.warnings[0] || 'This barcode does not carry an NDC.';
        return;
      }
      candidates = candidates10(barcode.ndc10digits);
    } else {
      const typed = parseTypedNdc(s);
      if (!typed) {
        error = 'Not an NDC, drug name or drug barcode. Try 0409-4902-34, 00409490234, etomidate, or scan the package.';
        return;
      }
      ({ candidates, kind } = typed);
    }
    working = true;
    try {
      let chosen, others = [], unconfirmed = false;
      if (kind === 'product') {
        chosen = candidates[0];
      } else {
        const hits = await resolveCandidates(candidates);
        if (hits.length) [chosen, ...others] = hits;
        else {
          // Not in RxNorm or the FDA directory: still check shortages and recalls with the likeliest reading.
          chosen = candidates[0];
          others = candidates.slice(1);
          unconfirmed = true;
        }
      }
      const r = await lookupAll({ ndc11: chosen.ndc11, ndc10: chosen.ndc10, product: chosen.product, lot: barcode?.lot });
      const name = drugName(r.fda.v, r.status.v) || '(name not found)';
      const fl = flags({ barcode, status: r.status.v, props: r.props.v, fda: r.fda.v, shortages: r.shortages.v, recalls: r.recalls.v });
      const match = chosen.ndc11 ? matchNdc(index, chosen.ndc11) : null;
      if (match?.row?.verdict === 'cannot') fl.unshift({ level: 'bad', text: `Cardinal: cannot order (watch list ${watch.drugs?.asOf || ''})`.replace(' ()', '') });
      const wName = match?.row?.drug || match?.ndcRow?.drug;
      view = { barcode, chosen, others, result: r, name: name === '(name not found)' && wName ? wName : name, flags: fl, unconfirmed, input: s,
               watch: match ? { match, asOf: watch.drugs?.asOf || watch.ndcs?.asOf || '' } : null };
      const entry = historyEntry({ barcode, chosen, result: r, name: view.name });
      entry.flags = fl.filter((f) => f.level !== 'info').map((f) => f.text);
      const v = verdictText(match?.row, match?.ndcRow);
      if (v && !entry.flags.some((f) => f.startsWith('Cardinal:'))) entry.flags.unshift(v);
      history = [entry, ...history];
      saveHistory(history);
    } catch (e) {
      error = `Lookup failed: ${e.message}. Check the connection and try again.`;
    } finally {
      working = false;
      queueMicrotask(() => input?.focus()); // ready for the next scan from a USB scanner
    }
  }

  async function nameSearch(q) {
    working = true;
    try {
      const res = await searchByName(q);
      const suggestions = res.products.length ? [] : await spellingSuggestions(q).catch(() => []);
      search = { q, ...res, suggestions, watch: matchName(watch, q) };
    } catch (e) {
      error = `Search failed: ${e.message}. Check the connection and try again.`;
    } finally {
      working = false;
      queueMicrotask(() => input?.focus());
    }
  }

  async function importFiles(e) {
    watchMsg = '';
    const el = e.currentTarget; // gone from the event after the first await
    const files = [...(el.files ?? [])];
    let w = watch;
    const done = [];
    for (const f of files) {
      try {
        const parsed = parseWatchFile(await f.text(), f.name);
        w = addFile(w, parsed, f.name);
        done.push(`${f.name}: ${parsed.rows.length} ${parsed.kind === 'drugs' ? 'drugs' : 'NDCs'}`);
      } catch (err) {
        watchMsg = err.message;
      }
    }
    el.value = ''; // lets the same file be picked again
    if (done.length) {
      watch = w;
      saveWatch(watch);
      watchMsg = `Loaded ${done.join(', ')}.`;
    }
  }

  function removeWatch() {
    watch = {};
    saveWatch(watch);
    watchMsg = 'Watch list removed from this browser.';
  }

  function submit(e) {
    e.preventDefault();
    handle(text);
    text = '';
  }

  // USB/Bluetooth scanners type into the box. Many send the GS1 separator as Ctrl+] (it has no key of its own);
  // put the real character in so lot and serial stay apart.
  function keydown(e) {
    if (e.ctrlKey && (e.key === ']' || e.code === 'BracketRight')) {
      e.preventDefault();
      const el = e.currentTarget;
      const [a, b] = [el.selectionStart, el.selectionEnd];
      text = text.slice(0, a) + GS + text.slice(b);
      queueMicrotask(() => el.setSelectionRange(a + 1, a + 1));
    }
  }

  function scanned(t) {
    scanning = false;
    handle(t);
  }

  function clearHistory() {
    if (!confirm('Delete every scan saved in this browser?')) return;
    history = [];
    saveHistory(history);
  }
</script>

<header>
  <div class="brand">
    <img src="./icon.svg" alt="" width="32" height="32" />
    <div>
      <h1>NDC Toolkit</h1>
      <p class="muted">Scan a package: NDC, lot, expiry, shortage and recall status.</p>
    </div>
  </div>
</header>

<main>
  <section class="card entry">
    {#if scanning}
      <Scanner onresult={scanned} onclose={() => (scanning = false)} />
    {:else}
      <form onsubmit={submit}>
        <label for="code" class="muted">NDC, drug name or barcode (type, paste or use a USB scanner)</label>
        <div class="row">
          <input id="code" type="text" bind:this={input} bind:value={text} onkeydown={keydown}
            autocomplete="off" autocapitalize="off" spellcheck="false" inputmode="text"
            placeholder="NDC, drug name, or scan" />
          <button type="submit" disabled={working || !text.trim()}>Look up</button>
        </div>
      </form>
      <button type="button" class="camera" onclick={() => (scanning = true)} disabled={working}>Scan with camera</button>
    {/if}
    <div class="watchbar">
      {#if index.loaded}
        <span class="muted">Watch list: {watch.drugs ? `${watch.drugs.rows.length} drugs` : ''}{watch.drugs && watch.ndcs ? ', ' : ''}{watch.ndcs ? `${watch.ndcs.rows.length} NDCs` : ''}
          {watch.drugs?.asOf || watch.ndcs?.asOf ? `as of ${watch.drugs?.asOf || watch.ndcs?.asOf}` : ''}</span>
        <button type="button" class="link" onclick={() => fileInput.click()}>Replace</button>
        <button type="button" class="link" onclick={removeWatch}>Remove</button>
      {:else}
        <button type="button" class="link" onclick={() => fileInput.click()}>Import watch list (drugs.json, ndcs.json)</button>
        <span class="muted">stays on this device</span>
      {/if}
      <input type="file" accept=".json,application/json" multiple hidden bind:this={fileInput} onchange={importFiles} />
    </div>
    {#if watchMsg}<p class="small watchmsg" role="status">{watchMsg}</p>{/if}
  </section>

  {#if working}
    <p class="muted status" aria-live="polite">Looking it up in RxNorm and openFDA…</p>
  {/if}
  {#if error}
    <p class="card error" role="alert">{error}</p>
  {/if}
  {#if view}
    <Result {view} onpick={(c) => handle(c.ndc10)} />
  {/if}
  {#if search}
    <SearchResults {search} onpick={(t) => handle(t)} />
  {/if}

  <History {history} onclear={clearHistory} onopen={(h) => handle(h.ndc10)} />
</main>

<footer class="muted">
  <p>
    Data: <a href="https://lhncbc.nlm.nih.gov/RxNav/" rel="noreferrer">RxNav (NLM)</a> and
    <a href="https://open.fda.gov/" rel="noreferrer">openFDA</a>. Only the NDC is sent to them; scans stay in this browser.
    Reference only: confirm against the package and your wholesaler before acting.
  </p>
</footer>

<style>
  header, main, footer { max-width: 760px; margin: 0 auto; padding: 0 16px; }
  header { padding-top: 20px; padding-bottom: 8px; }
  .brand { display: flex; gap: 12px; align-items: center; }
  .brand img { border-radius: 8px; }
  h1 { font-size: 22px; margin: 0; }
  .brand p { margin: 0; font-size: 14px; }
  main { display: grid; grid-template-columns: minmax(0, 1fr); gap: 14px; padding-top: 8px; padding-bottom: 24px; }
  .entry form { display: grid; gap: 6px; }
  .entry label { font-size: 14px; }
  .row { display: flex; gap: 8px; }
  .row button { white-space: nowrap; }
  .camera { width: 100%; margin-top: 10px; }
  .watchbar { display: flex; flex-wrap: wrap; gap: 4px 12px; align-items: baseline; margin-top: 10px; font-size: 14px; }
  .link { background: none; color: var(--accent); padding: 0; font-weight: 500; text-decoration: underline; }
  .small { font-size: 13px; }
  .watchmsg { margin: 6px 0 0; }
  .status { margin: 0; }
  .error { color: var(--bad); margin: 0; border-color: var(--bad-soft); }
  footer { font-size: 13px; padding-bottom: 32px; }
</style>
