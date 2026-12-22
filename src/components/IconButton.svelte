<script lang="ts">
  import Icon from './Icon.svelte';
  import { tip as tipAction } from '../lib/tooltip';
  import { ICONS } from '../lib/icons';
  import type { IconId } from '../lib/icons';
  import type { HTMLButtonAttributes } from 'svelte/elements';

  /** Bouton-icône : nom accessible = libellé de l'icône, bulle = « tip (raccourci) » (+ précision `extra`), état actif visible (couleur, fond et filet).
   *  `pressed` : bouton à bascule (aria-pressed) ; `active` : état visible sans aria-pressed (le nom change déjà avec l'état).
   *  `label` remplace le nom accessible (unicité dans une liste), `tip` remplace le texte de la bulle, `text` garde un mot visible à côté de l'icône (état, ex. « inchangé »).
   *  `variant="ghost"` : sans fond ni bordure tant qu'il n'est pas survolé (poignées, en-têtes de section) ; `compact` : 24 px à la souris (44 px au doigt).
   *  Les autres attributs (data-*, aria-*, gestionnaires) sont transmis au <button>. */
  let { icon, pressed, active, primary = false, disabled = false, extra, tip, onclick, id, size = 18, label, busy, text, variant = 'solid', compact = false, noPress = false, el = $bindable(), class: klass = '', ...rest }:
    { icon: IconId; pressed?: boolean; active?: boolean; primary?: boolean; disabled?: boolean; extra?: string; tip?: string; onclick?: (e: MouseEvent) => void; id?: string; size?: number; label?: string; busy?: boolean;
      text?: string; variant?: 'solid' | 'ghost'; compact?: boolean; noPress?: boolean; el?: HTMLButtonElement; class?: string } & Omit<HTMLButtonAttributes, 'class' | 'onclick' | 'disabled' | 'id'> = $props();
  const d = $derived(ICONS[icon]);
  const base = $derived(tip ?? d.tip);
  const bubble = $derived(extra ? base + ' : ' + extra : base);
</script>

<button type="button" bind:this={el} class="icb {klass}" class:on={pressed === true || active === true} class:primary class:busy class:ghost={variant === 'ghost'} class:compact class:wide={!!text} {id} {disabled}
  aria-label={label ?? d.label} aria-pressed={pressed} aria-busy={busy} data-icon={icon} {onclick} use:tipAction={{ text: bubble, shortcut: d.key, noPress }} {...rest}>
  <Icon name={icon} {size} />{#if text}<span class="tx">{text}</span>{/if}
</button>

<style>
  .icb { display: inline-flex; align-items: center; justify-content: center; gap: 6px; width: 32px; height: 32px; min-height: 32px; min-width: 32px; padding: 0; background: #090e14; position: relative; touch-action: manipulation; white-space: nowrap; }
  .icb.primary { min-height: 32px; padding: 0; }
  .icb.wide { width: auto; padding: 0 10px; }
  .icb.compact { width: 24px; height: 24px; min-width: 24px; min-height: 24px; }
  .icb.ghost { background: transparent; border-color: transparent; }
  .icb.ghost:hover:not(:disabled), .icb.ghost:focus-visible { border-color: var(--line2); }
  .tx { font-size: 12px; }
  /* état actif : couleur d'accent, fond et filet inférieur (pas seulement la couleur) */
  .icb.on { background: #0b2a2c; border-color: var(--accent); color: var(--accent); box-shadow: inset 0 -3px 0 var(--accent); }
  .icb.ghost.on { background: rgba(94, 230, 208, .12); }
  /* occupé (génération en cours) : balayage lumineux sur le bouton, l'icône pulse ; statique avec prefers-reduced-motion */
  .icb.busy { overflow: hidden; border-color: var(--accent); color: #fff; opacity: 1; }
  .icb.busy::after { content: ''; position: absolute; inset: 0; pointer-events: none;
    background: linear-gradient(100deg, transparent 30%, rgba(94, 230, 208, .55) 50%, transparent 70%); transform: translateX(-100%); animation: sweep 1.1s linear infinite; }
  .icb.busy :global(.ico) { animation: pulse 1.1s ease-in-out infinite; }
  @keyframes sweep { to { transform: translateX(100%); } }
  @keyframes pulse { 50% { opacity: .45; } }
  @media (prefers-reduced-motion: reduce) {
    .icb.busy::after { animation: none; transform: none; background: rgba(94, 230, 208, .18); }
    .icb.busy :global(.ico) { animation: none; }
  }
  @media (pointer: coarse) { .icb, .icb.primary, .icb.compact { width: 44px; height: 44px; min-width: 44px; min-height: 44px; } .icb.wide { width: auto; } }
</style>
