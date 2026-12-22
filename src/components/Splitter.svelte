<script lang="ts">
  import { keyStep } from '../lib/layout';

  /** Séparateur glissable (souris, tactile via pointer events) et au clavier ; double-clic = valeur par défaut.
   *  dir = +1 si tirer vers la droite/le bas agrandit la valeur, -1 sinon. */
  let { value = $bindable(), min, max, def, vertical = true, dir = 1, label, onchange }:
    { value: number; min: number; max: number; def: number; vertical?: boolean; dir?: 1 | -1; label: string; onchange?: () => void } = $props();

  let drag: { p: number; v: number } | null = null;
  let active = $state(false);
  const set = (v: number) => { const c = Math.round(Math.max(min, Math.min(Math.max(min, max), v))); if (c !== value) { value = c; onchange?.(); } };

  function down(e: PointerEvent) {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag = { p: vertical ? e.clientX : e.clientY, v: value }; active = true; e.preventDefault();
  }
  function move(e: PointerEvent) { if (drag) set(drag.v + ((vertical ? e.clientX : e.clientY) - drag.p) * dir); }
  function up() { drag = null; active = false; }
  function key(e: KeyboardEvent) {
    const v = keyStep(e.key, e.shiftKey, vertical, dir, value, min, max);
    if (v !== null) { e.preventDefault(); set(v); }
    else if (e.key === 'Enter') { e.preventDefault(); set(def); }
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<div class="spl" class:v={vertical} class:h={!vertical} class:on={active} role="separator" tabindex="0"
  aria-orientation={vertical ? 'vertical' : 'horizontal'} aria-label={label} aria-valuemin={min} aria-valuemax={max} aria-valuenow={value}
  title="{label} : glisser, flèches (Maj = pas large), double-clic ou Entrée = taille par défaut"
  onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up} onkeydown={key} ondblclick={() => set(def)}>
  <i></i>
</div>

<style>
  .spl { position: relative; touch-action: none; user-select: none; display: grid; place-items: center; z-index: 5; }
  .spl.v { cursor: col-resize; width: 100%; height: 100%; } .spl.h { cursor: row-resize; width: 100%; height: 100%; }
  /* zone de saisie élargie (tactile) au-delà du trait visible de 8 px */
  .spl::before { content: ''; position: absolute; inset: 0; }
  .spl.v::before { left: -8px; right: -8px; } .spl.h::before { top: -8px; bottom: -8px; }
  .spl i { display: block; background: var(--line2); border-radius: 2px; transition: background .12s; }
  .spl.v i { width: 2px; height: 36px; } .spl.h i { height: 2px; width: 36px; }
  .spl:hover i, .spl:focus-visible i, .spl.on i { background: var(--accent); box-shadow: 0 0 8px var(--accent); }
  .spl:focus-visible { outline: 1px solid var(--accent); }
</style>
