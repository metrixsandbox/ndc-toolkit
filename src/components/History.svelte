<script>
  import { downloadCsv } from '../lib/history.js';

  let { history, onclear, onopen } = $props();
  let showAll = $state(false);
  const shown = $derived(showAll ? history : history.slice(0, 10));
</script>

{#if history.length}
  <section class="card">
    <div class="head">
      <h2>Scans <span class="muted">({history.length})</span></h2>
      <div class="tools">
        <button type="button" class="secondary" onclick={() => downloadCsv(history)}>Export CSV</button>
        <button type="button" class="secondary" onclick={onclear}>Clear</button>
      </div>
    </div>
    <div class="scroll">
      <table>
        <thead><tr><th>Time</th><th>NDC</th><th>Drug</th><th>Lot</th><th>Expiry</th><th>Flags</th></tr></thead>
        <tbody>
          {#each shown as h}
            <tr>
              <td class="muted nowrap">{h.at.slice(5)}</td>
              <td class="nowrap"><button type="button" class="link mono" onclick={() => onopen(h)}>{h.ndc10}</button></td>
              <td>{h.name}</td>
              <td class="mono">{h.lot}</td>
              <td class="mono nowrap">{h.expiry}</td>
              <td class="flags">{(h.flags || []).join('; ')}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
    {#if history.length > 10}
      <button type="button" class="secondary more" onclick={() => (showAll = !showAll)}>{showAll ? 'Show fewer' : `Show all ${history.length}`}</button>
    {/if}
  </section>
{/if}

<style>
  .head { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; }
  h2 { font-size: 17px; margin: 0; }
  .tools { display: flex; gap: 6px; }
  .tools button { padding: 6px 12px; font-size: 14px; }
  .scroll { overflow-x: auto; margin-top: 10px; }
  table { border-collapse: collapse; width: 100%; font-size: 14px; }
  th { text-align: left; color: var(--muted); font-weight: 600; font-size: 13px; padding: 6px 8px; border-bottom: 1px solid var(--line); }
  td { padding: 7px 8px; border-bottom: 1px solid var(--line); vertical-align: top; }
  .nowrap { white-space: nowrap; }
  .flags { color: var(--warn); font-size: 13px; }
  .link { background: none; color: var(--accent); padding: 0; font-weight: 500; text-decoration: underline; }
  .more { margin-top: 10px; width: 100%; }
</style>
