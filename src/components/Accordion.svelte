<script lang="ts">
  import { tick } from 'svelte';
  import { app } from '../lib/app.svelte';
  import { layout } from '../lib/layout.svelte';
  import { MATERIAL_BANK, materialDef } from '../lib/materials';
  import { SEC_LABELS, MIN_BODY, dragSplit, effectiveOpen, focusIndex, sizesOf } from '../lib/accordion';
  import type { SecId } from '../lib/accordion';
  import Inspector from './Inspector.svelte';
  import MaterialsPanel from './MaterialsPanel.svelte';
  import DslEditor from './DslEditor.svelte';
  import ProblemsPanel from './ProblemsPanel.svelte';
  import Splitter from './Splitter.svelte';

  // Colonne de droite : sections empilables (plusieurs ouvertes à la fois), séparateurs glissables, ordre modifiable.
  const L = layout.l;
  let H = $state(0);
  const acc = $derived(L.acc);
  const opened = $derived(effectiveOpen(acc, layout.narrow));
  const sizes = $derived(sizesOf(opened, acc.h, H));

  // Compteurs utiles affichés dans l'en-tête de chaque section.
  const selCount = $derived(app.selEnts.length);
  const insCount = $derived(app.selLink ? 'lien' : app.selNode ? (selCount > 1 ? `${selCount} objets` : (app.node(app.selNode)?.name ?? app.selNode)) : 'scénario');
  const matCount = $derived(() => { const t = app.materialTargets; return t.length ? materialDef(String(app.node(t[0])?.params.material ?? 'matte')).label : `${MATERIAL_BANK.length + Object.keys(app.graph.materials ?? {}).length}`; });
  const dslCount = $derived(`${app.graph.nodes.length} nœuds · ${app.graph.links.length} liens`);

  function setSize(id: SecId, next: SecId, v: number) {
    const r = dragSplit(sizes as Record<SecId, number>, id, next, v - sizes[id]);
    L.acc.h[id] = r[id];
    L.acc.h[next] = r[next];
    layout.save();
  }
  const nextOpen = (id: SecId) => opened[opened.indexOf(id) + 1] as SecId | undefined;

  async function hkey(e: KeyboardEvent, id: SecId) {
    const i = acc.order.indexOf(id);
    if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault(); layout.moveSection(id, e.key === 'ArrowUp' ? -1 : 1);
      await tick(); document.getElementById('acch-' + id)?.focus(); return;
    }
    const j = focusIndex(e.key, i, acc.order.length);
    if (j !== null) { e.preventDefault(); document.getElementById('acch-' + acc.order[j])?.focus(); }
  }
  async function move(id: SecId, dir: -1 | 1) { layout.moveSection(id, dir); await tick(); document.getElementById('accm-' + id + (dir < 0 ? 'u' : 'd'))?.focus(); }
</script>

<div class="acc" bind:clientHeight={H} role="presentation">
  {#each acc.order as id, i (id)}
    {@const isOpen = opened.includes(id)}
    {@const nx = isOpen ? nextOpen(id) : undefined}
    <section class="sec" class:open={isOpen} data-sec={id}>
      <h3 class="hd">
        <button id="acch-{id}" class="tg" aria-expanded={isOpen} aria-controls="accp-{id}" onclick={() => layout.toggleSection(id)} onkeydown={(e) => hkey(e, id)}
          title="{SEC_LABELS[id]} : Entrée ou Espace pour ouvrir / fermer ; flèches haut/bas entre sections ; Alt+flèche pour déplacer">
          <span class="chev" aria-hidden="true">{isOpen ? '▾' : '▸'}</span>
          <span class="lbl">{SEC_LABELS[id]}</span>
          {#if id === 'problems'}
            <span class="cnt" data-count="problems">
              {#if app.errorCount}<span class="err">{app.errorCount} erreur{app.errorCount > 1 ? 's' : ''}</span>{/if}
              {#if app.warnCount}<span class="warnc">{app.warnCount} avert.</span>{/if}
              {#if !app.errorCount && !app.warnCount}<span class="okc">0</span>{/if}
            </span>
          {:else}
            <span class="cnt" data-count={id}>{id === 'inspect' ? insCount : id === 'mat' ? matCount() : dslCount}</span>
          {/if}
        </button>
        <span class="mv">
          <button id="accm-{id}u" class="mini" disabled={i === 0} aria-label="Monter la section {SEC_LABELS[id]}" title="Monter (Alt+↑)" onclick={() => move(id, -1)}>▲</button>
          <button id="accm-{id}d" class="mini" disabled={i === acc.order.length - 1} aria-label="Descendre la section {SEC_LABELS[id]}" title="Descendre (Alt+↓)" onclick={() => move(id, 1)}>▼</button>
        </span>
      </h3>
      <div id="accp-{id}" class="bd" role="region" aria-labelledby="acch-{id}" hidden={!isOpen} style:height={isOpen ? sizes[id] + 'px' : undefined}>
        {#if isOpen}
          {#if id === 'inspect'}<Inspector />{:else if id === 'mat'}<MaterialsPanel />{:else if id === 'dsl'}<DslEditor />{:else}<ProblemsPanel />{/if}
        {/if}
      </div>
      {#if nx}
        <div class="sp"><Splitter vertical={false} min={MIN_BODY} max={sizes[id] + sizes[nx] - MIN_BODY} def={acc.h[id]} label="Hauteur de la section {SEC_LABELS[id]}"
          bind:value={() => sizes[id], (v) => setSize(id, nx, v)} /></div>
      {/if}
    </section>
  {/each}
</div>

<style>
  .acc { height: 100%; min-height: 0; overflow: auto; display: flex; flex-direction: column; }
  .sec { flex: none; }
  .hd { margin: 0; height: 36px; box-sizing: border-box; border-bottom: 1px solid var(--line2); display: flex; align-items: stretch; font: inherit; }
  .tg { flex: 1; min-width: 0; display: flex; align-items: center; gap: 8px; border: 0; border-radius: 0; background: transparent; text-align: left; padding: 0 10px; min-height: 36px; }
  .sec.open > .hd .tg { border-bottom: 2px solid var(--accent); color: var(--text); }
  .tg:focus-visible { outline: 1px solid var(--accent); outline-offset: -2px; }
  .chev { color: var(--accent); width: 12px; } .lbl { font-weight: 600; }
  .cnt { margin-left: auto; font-size: 11px; color: var(--dim); max-width: 60%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; display: inline-flex; gap: 8px; }
  .mv { display: flex; align-items: center; gap: 2px; padding-right: 4px; } .mv .mini { min-height: 24px; min-width: 24px; padding: 0 4px; font-size: 9px; border-color: transparent; background: transparent; }
  .mv .mini:hover:not(:disabled), .mv .mini:focus-visible { border-color: var(--line2); }
  .bd { overflow: auto; min-height: 0; } .bd[hidden] { display: none; }
  .sp { height: 8px; position: relative; }
  .err { color: var(--err); } .warnc { color: var(--warn); } .okc { color: var(--ok, var(--accent)); }
</style>
