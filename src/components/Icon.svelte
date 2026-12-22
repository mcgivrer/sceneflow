<script lang="ts">
  import { ICONS } from '../lib/icons';
  import type { IconId } from '../lib/icons';
  /** Icône SVG inline du jeu d'icônes (src/lib/icons.ts, généré) ; décorative : le nom accessible est porté par le bouton. Contenu : données du dépôt, jamais de saisie. */
  let { name, size = 18 }: { name: IconId; size?: number } = $props();
</script>

<svg class="ico" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true" focusable="false">{@html ICONS[name].svg}</svg>

<style>.ico { display: block; flex: none; pointer-events: none; }</style>
