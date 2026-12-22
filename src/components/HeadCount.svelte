<script lang="ts">
  import { app } from '../lib/app.svelte';
  import { MATERIAL_BANK, materialDef } from '../lib/materials';
  import type { ViewId } from '../lib/dock';

  /** Compteur affiché dans l'en-tête d'une vue empilée. */
  let { view }: { view: ViewId } = $props();
  const selCount = $derived(app.selEnts.length);
  const insCount = $derived(app.selGroup ? (app.group(app.selGroup)?.name ?? app.selGroup) : app.selLink ? 'lien' : app.selNode ? (selCount > 1 ? `${selCount} objets` : (app.node(app.selNode)?.name ?? app.selNode)) : 'scénario');
  const matCount = $derived.by(() => { const t = app.materialTargets; return t.length ? materialDef(String(app.node(t[0])?.params.material ?? 'matte')).label : `${MATERIAL_BANK.length + Object.keys(app.graph.materials ?? {}).length}`; });
  const sceneCount = $derived(String(app.graph.nodes.filter((x) => x.type === 'object' || x.type === 'light').length));   // objets et lampes (colonne étroite : juste le nombre)
  const dslCount = $derived(`${app.graph.nodes.length} nœuds · ${app.graph.links.length} liens`);
</script>

{#if view === 'problems'}
  <span class="cnt" data-count="problems">
    {#if app.errorCount}<span class="err">{app.errorCount} erreur{app.errorCount > 1 ? 's' : ''}</span>{/if}
    {#if app.warnCount}<span class="warnc">{app.warnCount} avert.</span>{/if}
    {#if !app.errorCount && !app.warnCount}<span class="okc">0</span>{/if}
  </span>
{:else if view === 'scene' || view === 'inspect' || view === 'mat' || view === 'dsl'}
  <span class="cnt" data-count={view}>{view === 'scene' ? sceneCount : view === 'inspect' ? insCount : view === 'mat' ? matCount : dslCount}</span>
{/if}

<style>
  .cnt { margin-left: auto; font-size: 11px; color: var(--dim); max-width: 60%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; display: inline-flex; gap: 8px; }
  .err { color: var(--err); } .warnc { color: var(--warn); } .okc { color: var(--ok, var(--accent)); }
</style>
