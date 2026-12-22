<script lang="ts">
  import { layout } from '../lib/layout.svelte';
  import { MIN_ZONE, nodeShown } from '../lib/dock';
  import type { DockNode } from '../lib/dock';
  import DockZone from './DockZone.svelte';
  import Self from './DockNode.svelte';
  import Splitter from './Splitter.svelte';

  /** Nœud de l'arbre de découpes : une zone, ou une découpe horizontale (côte à côte) / verticale (empilée) de nœuds. */
  let { node }: { node: DockNode } = $props();
  let W = $state(0), Hh = $state(0);
  const shown = $derived(node.t === 'split' ? node.kids.map((k, i) => ({ k, i })).filter((x) => nodeShown(layout.d, x.k)) : []);
  const horiz = $derived(node.t === 'split' && node.dir === 'h');
  const extent = $derived(horiz ? W : Hh);
  const avail = $derived(Math.max(1, extent - 8 * Math.max(0, shown.length - 1)));
  const total = $derived(node.t === 'split' ? shown.reduce((s, x) => s + node.sizes[x.i], 0) || 1 : 1);
  const px = (i: number) => (node.t === 'split' ? (node.sizes[i] / total) * avail : 0);

  function setPx(a: number, b: number, v: number) {
    if (node.t !== 'split') return;
    const both = node.sizes[a] + node.sizes[b], min = Math.min((MIN_ZONE / avail) * total, both / 2);
    const na = Math.max(min, Math.min(both - min, (v / avail) * total));
    node.sizes[a] = na; node.sizes[b] = both - na; layout.save();
  }
  const kidKey = (k: DockNode, i: number) => (k.t === 'zone' ? k.id : 's' + i);
</script>

{#if node.t === 'zone'}
  <DockZone zone={node} />
{:else}
  <div class="split {node.dir}" bind:clientWidth={W} bind:clientHeight={Hh}>
    {#each shown as x, j (kidKey(x.k, x.i))}
      {#if j > 0}
        {@const a = shown[j - 1].i}
        <div class="sp"><Splitter vertical={horiz} min={MIN_ZONE} max={px(a) + px(x.i) - MIN_ZONE} def={(px(a) + px(x.i)) / 2}
          label={horiz ? 'Largeur de la zone' : 'Hauteur de la zone'} bind:value={() => px(a), (v) => setPx(a, x.i, v)} /></div>
      {/if}
      <div class="cell" style="flex:{node.sizes[x.i]} 1 0;{horiz ? 'min-width' : 'min-height'}:{MIN_ZONE}px"><Self node={x.k} /></div>
    {/each}
  </div>
{/if}

<style>
  .split { display: flex; width: 100%; height: 100%; min-width: 0; min-height: 0; } .split.v { flex-direction: column; }
  .cell { min-width: 0; min-height: 0; display: flex; } .cell > :global(*) { flex: 1; }
  .sp { flex: none; } .h > .sp { width: 8px; } .v > .sp { height: 8px; }
</style>
