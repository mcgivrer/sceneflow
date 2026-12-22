<script lang="ts">
  import { app } from '../lib/app.svelte';
  import { KINDS, PALETTE, nodeIcon } from '../lib/catalog';
  import Icon from './Icon.svelte';
  import type { NodeKind } from '../lib/types';

  function dragStart(e: DragEvent, k: NodeKind) {
    e.dataTransfer?.setData('application/sceneflow', k);
    if (e.dataTransfer) e.dataTransfer.effectAllowed = 'copy';
  }
</script>

<aside class="hud pal">
  <div class="ttl">Palette</div>
  <p class="dim hint">Cliquer ajoute le nœud après la sélection ; glisser le dépose dans le graphe.</p>
  {#each PALETTE as g}
    <div class="grp">{g.title}</div>
    {#each g.kinds as k}
      {@const s = KINDS[k]}
      <button class="it" draggable="true" ondragstart={(e) => dragStart(e, k)} onclick={() => app.addNode(k, undefined, app.selNode)} style="--c:{s.color}" title="{s.help} Cliquer ajoute le nœud après la sélection ; glisser le dépose dans le graphe.">
        <span class="gl"><Icon name={nodeIcon(k)} size={18} /></span><span>{s.label}</span>
      </button>
    {/each}
  {/each}
  <div class="grp">Fixes</div>
  <div class="fixed dim"><Icon name="node-start" size={12} /> Start et <Icon name="node-end" size={12} /> End : un seul de chaque, déjà présents.</div>
</aside>

<style>
  .pal { padding: 10px; overflow: auto; display: flex; flex-direction: column; gap: 6px; }
  /* empilée dans une zone : l'en-tête de section porte déjà le titre et le cadre */
  :global(.acc) .pal { border: 0; background: transparent; backdrop-filter: none; } :global(.acc) .pal::before, :global(.acc) .pal::after { display: none; } :global(.acc) .pal .ttl { display: none; }
  @media (pointer: fine) { :global(.acc) .pal { gap: 4px; padding: 6px 10px; } :global(.acc) .pal .it { min-height: 32px; padding: 3px 10px; } :global(.acc) .pal .hint { display: none; } :global(.acc) .pal .grp { margin-top: 4px; } }
  .hint { font-size: 11px; margin: 0 0 4px; }
  .grp { font-size: 10px; letter-spacing: .14em; text-transform: uppercase; color: var(--muted); margin-top: 8px; border-bottom: 1px solid var(--line2); padding-bottom: 2px; }
  .it { display: flex; align-items: center; gap: 10px; text-align: left; min-height: 44px; border-left: 4px solid var(--c); cursor: grab; }
  .gl { color: var(--c); width: 18px; display: inline-flex; justify-content: center; }
  .fixed { font-size: 11px; } .fixed :global(.ico) { display: inline-block; vertical-align: -2px; }
</style>
