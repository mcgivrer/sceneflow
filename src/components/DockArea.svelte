<script lang="ts">
  import { layout } from '../lib/layout.svelte';
  import { dockHost } from '../lib/hosts';
  import { drag, describe } from '../lib/dockdrag.svelte';
  import { SECTION_VIEWS, VIEW_IDS, VIEW_LABELS, nodeShown } from '../lib/dock';
  import type { Zone, ViewId } from '../lib/dock';
  import DockNode from './DockNode.svelte';
  import DockZone from './DockZone.svelte';
  import FloatPanel from './FloatPanel.svelte';
  import ViewGrip from './ViewGrip.svelte';

  const d = $derived(layout.d);
  const rootShown = $derived(d.root !== null && nodeShown(d, d.root));
  const maxed = $derived(d.max && !d.hidden[d.max] && !layout.floatOf(d.max) ? d.max : null);
  // Vue étroite : pile plate (3D, sections, graphe, palette, timeline) avec les mêmes hôtes ; la disposition enregistrée n'est pas touchée.
  const nz = $state<Zone>({ t: 'zone', id: 'narrow', views: [], open: {}, h: {} });
  const nsec = $derived(SECTION_VIEWS.filter((v) => !d.hidden[v]));
  const nzone = $derived({ ...nz, views: nsec });
  const nshow = (v: ViewId) => !d.hidden[v];
</script>

<div class="dockarea" role="presentation">
  {#if layout.narrow}
    <div class="nstack">
      {#if nshow('vp')}<div class="nv" data-nview="vp"><div class="slot" use:dockHost={'vp'}></div></div>{/if}
      {#if nsec.length}<div class="nv nsecs" data-nview="panel"><DockZone zone={nzone} /></div>{/if}
      {#each ['graph', 'pal', 'tl'] as v (v)}{#if nshow(v as ViewId)}<div class="nv" data-nview={v}><div class="slot hud" class:own={v === 'graph'} use:dockHost={v as ViewId}></div></div>{/if}{/each}
    </div>
  {:else if maxed}
    <div class="maxed hud" data-zone="max">
      <div class="slot" use:dockHost={maxed}></div>
      <div class="pill" data-pill><ViewGrip view={maxed} /></div>
    </div>
  {:else if d.root && rootShown}
    <DockNode node={d.root} />
  {:else}
    <div class="empty hud" role="status">Toutes les vues sont masquées ou flottantes. Déposer une vue sur un bord de la fenêtre pour l'ancrer, ou « Disposition › Réinitialiser ».</div>
  {/if}
</div>

{#if !layout.narrow}{#each d.floats as f (f.view)}<FloatPanel {f} />{/each}{/if}

{#if drag.on}
  {#if drag.prev}<div class="dprev" style="left:{drag.prev.x}px;top:{drag.prev.y}px;width:{drag.prev.w}px;height:{drag.prev.h}px"></div>{/if}
  <div class="dghost" style="left:{drag.x + 14}px;top:{drag.y + 14}px" role="status">{drag.view ? VIEW_LABELS[drag.view] : ''} · {describe(drag.target)}</div>
{/if}

<style>
  .dockarea { grid-area: dock; min-width: 0; min-height: 0; display: flex; position: relative; }
  .empty { margin: auto; padding: 20px; max-width: 420px; text-align: center; color: var(--dim); }
  .maxed { position: relative; width: 100%; height: 100%; display: grid; min-height: 0; } .maxed .slot { min-height: 0; display: grid; }
  .pill { position: absolute; top: 2px; left: 50%; transform: translateX(-50%); z-index: 8; display: flex; background: rgba(8, 13, 19, .72); border: 1px solid var(--line2); }
  .dprev { position: fixed; z-index: 90; pointer-events: none; background: rgba(94, 230, 208, .22); border: 2px solid var(--accent); box-shadow: 0 0 18px rgba(94, 230, 208, .5); }
  .dghost { position: fixed; z-index: 95; pointer-events: none; padding: 4px 10px; background: rgba(5, 8, 12, .92); border: 1px solid var(--accent); color: var(--accent); font-size: 12px; white-space: nowrap; }
  .nstack { width: 100%; display: flex; flex-direction: column; gap: 8px; }
  .nv { display: grid; min-height: 0; } .nv[data-nview='vp'] { height: 60vh; } .nv[data-nview='panel'] { height: 70vh; } .nv[data-nview='graph'] { height: 70vh; } .nv[data-nview='tl'] { height: 260px; }
  .nv .slot { min-height: 0; display: grid; } .nv[data-nview='pal'] :global(.pal) { max-height: 46vh; }
  :global(body.dock-dragging) { user-select: none; cursor: grabbing; }
</style>
