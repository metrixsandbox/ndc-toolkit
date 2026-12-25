<script>
  import Scanner from './components/Scanner.svelte';
  import Result from './components/Result.svelte';
  import History from './components/History.svelte';
  import { parseBarcode, GS } from './lib/gs1.js';
  import { candidates10, parseTypedNdc } from './lib/ndc.js';
  import { resolveCandidates, lookupAll } from './lib/lookup.js';
  import { drugName, flags, historyEntry } from './lib/summary.js';
  import { loadHistory, saveHistory } from './lib/history.js';

  let text = $state('');
  let scanning = $state(false);
  let working = $state(false);
  let error = $state('');
  let view = $state(null); // {barcode, chosen, others, result, name, flags, unconfirmed}
  let history = $state(loadHistory());
  let input = $state();

  async function handle(raw) {
    error = '';
    view = null;
    const s = String(raw ?? '').trim();
    if (!s) return;
    const barcode = parseBarcode(s);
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
        error = 'Not an NDC or a drug barcode. Try 0409-4902-34, 00409490234, or scan the package.';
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
      view = { barcode, chosen, others, result: r, name, flags: fl, unconfirmed, input: s };
      const entry = historyEntry({ barcode, chosen, result: r, name });
      entry.flags = fl.filter((f) => f.level !== 'info').map((f) => f.text);
      history = [entry, ...history];
      saveHistory(history);
    } catch (e) {
      error = `Lookup failed: ${e.message}. Check the connection and try again.`;
    } finally {
      working = false;
      queueMicrotask(() => input?.focus()); // ready for the next scan from a USB scanner
    }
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
        <label for="code" class="muted">NDC or barcode (type, paste or use a USB scanner)</label>
        <div class="row">
          <input id="code" type="text" bind:this={input} bind:value={text} onkeydown={keydown}
            autocomplete="off" autocapitalize="off" spellcheck="false" inputmode="text"
            placeholder="0409-4902-34 or scan" />
          <button type="submit" disabled={working || !text.trim()}>Look up</button>
        </div>
      </form>
      <button type="button" class="camera" onclick={() => (scanning = true)} disabled={working}>Scan with camera</button>
    {/if}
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
  .status { margin: 0; }
  .error { color: var(--bad); margin: 0; border-color: var(--bad-soft); }
  footer { font-size: 13px; padding-bottom: 32px; }
</style>
