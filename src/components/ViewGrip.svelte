<script lang="ts">
  import { layout } from '../lib/layout.svelte';
  import { beginDrag } from '../lib/dockdrag.svelte';
  import { viewMenu, menuTitle } from '../lib/dockmenu';
  import { VIEW_LABELS } from '../lib/dock';
  import type { ViewId } from '../lib/dock';
  import ContextMenu from './ContextMenu.svelte';
  import IconButton from './IconButton.svelte';

  /** Poignée (glisser pour ancrer ou détacher) et menu « Déplacer vers ▸ » d'une vue : équivalent clavier du glisser-déposer. */
  let { view, withMenu = true }: { view: ViewId; withMenu?: boolean } = $props();
  let g = $state<HTMLButtonElement>(), m = $state<HTMLButtonElement>();
  let menu = $state<{ x: number; y: number } | null>(null);
  const open = (el: HTMLElement) => { const r = el.getBoundingClientRect(); menu = { x: r.left, y: r.bottom + 2 }; };
  function pick(id: string) {
    menu = null;
    if (id.startsWith('to:')) layout.dockTo(view, { kind: 'window', side: id.slice(3) as 'left' | 'right' | 'top' | 'bottom' });
    else if (id === 'float') layout.detach(view);
    else if (id === 'attach') layout.attach(view);
    else if (id === 'full') layout.setFull(view, !layout.floatOf(view)?.full);
    else if (id === 'up') layout.moveInZone(view, -1);
    else if (id === 'down') layout.moveInZone(view, 1);
    else if (id === 'max') layout.toggleMax(view);
  }
  const hot = (e: KeyboardEvent, el: HTMLElement) => { if (e.key === 'Enter' || e.key === ' ' || e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) { e.preventDefault(); open(el); } };
</script>

{#if !layout.narrow}
  <span class="vg">
    <IconButton bind:el={g} icon="grip" variant="ghost" compact noPress class="grip" data-grip={view} aria-haspopup="menu" aria-expanded={menu !== null}
      label="Déplacer la vue {VIEW_LABELS[view]} : glisser pour l'ancrer ou la détacher, Entrée pour le menu de déplacement"
      tip="Déplacer « {VIEW_LABELS[view]} » : glisser vers un bord de fenêtre, un bord de zone ou en flottant ; clic ou Entrée : menu"
      onpointerdown={(e) => beginDrag(e, view, () => open(g!))} onkeydown={(e) => hot(e, g!)} />
    {#if withMenu}
      <IconButton bind:el={m} icon="more" variant="ghost" compact class="grip more" data-more={view} aria-haspopup="menu" label="Menu de la vue {VIEW_LABELS[view]}" tip="Menu de la vue {VIEW_LABELS[view]}" onclick={() => open(m!)} />
    {/if}
  </span>
  {#if menu}<ContextMenu items={viewMenu(layout.d, view)} x={menu.x} y={menu.y} label={menuTitle(view)} onpick={pick} onclose={() => (menu = null)} />{/if}
{/if}

<style>
  .vg { display: inline-flex; align-items: center; gap: 0; }
  .vg :global(.icb.grip) { color: var(--accent); cursor: grab; touch-action: none; min-width: 22px; width: 22px; }
  .vg :global(.icb.grip.more) { cursor: pointer; touch-action: manipulation; }
  /* zone de saisie de 44 px de haut pour une poignée de 24 px (souris) ; au doigt, la poignée elle-même mesure 44 × 44 px */
  .vg :global(.icb.grip)::before { content: ''; position: absolute; inset: -11px 0; }
  .vg :global(.icb.grip:hover), .vg :global(.icb.grip:focus-visible) { background: rgba(94, 230, 208, .12); }
  @media (pointer: coarse) { .vg :global(.icb.grip) { width: 44px; height: 44px; min-width: 44px; min-height: 44px; } .vg :global(.icb.grip)::before { inset: 0; } }
</style>
