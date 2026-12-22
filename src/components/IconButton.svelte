<script lang="ts">
  import Icon from './Icon.svelte';
  import { tip } from '../lib/tooltip';
  import { ICONS } from '../lib/icons';
  import type { IconId } from '../lib/icons';

  /** Bouton-icône : nom accessible = libellé de l'icône, bulle = « tip (raccourci) » (+ précision `extra`), état actif visible (couleur, fond et filet).
   *  `pressed` : bouton à bascule (aria-pressed) ; `active` : état visible sans aria-pressed (le nom change déjà avec l'état). */
  let { icon, pressed, active, primary = false, disabled = false, extra, tip: tipText, onclick, id, size = 18, label, busy }:
    { icon: IconId; pressed?: boolean; active?: boolean; primary?: boolean; disabled?: boolean; extra?: string; tip?: string; onclick?: (e: MouseEvent) => void; id?: string; size?: number; label?: string; busy?: boolean } = $props();
  const d = $derived(ICONS[icon]);
  const text = $derived(extra ? (tipText ?? d.tip) + ' : ' + extra : (tipText ?? d.tip));
</script>

<button type="button" class="ib" class:on={pressed === true || active === true} class:primary class:busy {id} {disabled} aria-label={label ?? d.label} aria-pressed={pressed} aria-busy={busy} data-icon={icon} {onclick} use:tip={{ text, shortcut: d.key }}>
  <Icon name={icon} {size} />
</button>

<style>
  .ib { display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 32px; min-height: 32px; min-width: 32px; padding: 0; background: #090e14; position: relative; touch-action: manipulation; }
  .ib.primary { min-height: 32px; padding: 0; }
  /* état actif : couleur d'accent, fond et filet inférieur (pas seulement la couleur) */
  .ib.on { background: #0b2a2c; border-color: var(--accent); color: var(--accent); box-shadow: inset 0 -3px 0 var(--accent); }
  @media (pointer: coarse) { .ib, .ib.primary { width: 44px; height: 44px; min-width: 44px; min-height: 44px; } }
</style>
