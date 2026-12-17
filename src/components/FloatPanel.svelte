<script lang="ts">
  import { layout } from '../lib/layout.svelte';
  import { dockHost } from '../lib/hosts';
  import { beginDrag } from '../lib/dockdrag.svelte';
  import { FLOAT_MIN2, VIEW_LABELS } from '../lib/dock';
  import type { Floating } from '../lib/dock';
  import { moveRect, resizeRect } from '../lib/layout';
  import ViewGrip from './ViewGrip.svelte';

  /** Panneau flottant dans la page : déplaçable par l'en-tête, redimensionnable aux bords, ancrable, plein écran. */
  let { f }: { f: Floating } = $props();
  let vw = $state(window.innerWidth), vh = $state(window.innerHeight);
  let live = $state<{ x: number; y: number; w: number; h: number } | null>(null);
  let st: { mode: string; x: number; y: number; r: { x: number; y: number; w: number; h: number } } | null = null;
  const base = $derived({ x: f.x, y: f.y, w: f.w, h: f.h });
  const r = $derived(f.full ? { x: 0, y: 0, w: vw, h: vh } : (live ?? base));
  const label = $derived(VIEW_LABELS[f.view]);

  function down(e: PointerEvent, mode: string) {
    layout.raise(f.view);
    if (f.full || (e.target as HTMLElement).closest('button')) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    st = { mode, x: e.clientX, y: e.clientY, r: { ...base } }; vw = window.innerWidth; vh = window.innerHeight; e.preventDefault();
  }
  function mv(e: PointerEvent) {
    if (!st) return;
    const dx = e.clientX - st.x, dy = e.clientY - st.y;
    live = st.mode === 'move' ? moveRect(st.r, dx, dy, vw, vh, FLOAT_MIN2) : resizeRect(st.r, st.mode, dx, dy, vw, vh, FLOAT_MIN2);
  }
  function up() { if (st && live) layout.setFloat(f.view, live); st = null; live = null; }
  function key(e: KeyboardEvent) {
    const s = e.shiftKey ? 64 : 16; const d: Record<string, [number, number]> = { ArrowLeft: [-s, 0], ArrowRight: [s, 0], ArrowUp: [0, -s], ArrowDown: [0, s] };
    const v = d[e.key]; if (!v || f.full || e.target !== e.currentTarget) return;
    e.preventDefault();
    layout.setFloat(f.view, e.altKey ? resizeRect(base, 'se', v[0], v[1], vw, vh, FLOAT_MIN2) : moveRect(base, v[0], v[1], vw, vh, FLOAT_MIN2));
  }
  const edges = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'];
  const onwin = () => { vw = window.innerWidth; vh = window.innerHeight; };
</script>

<svelte:window onresize={onwin} />

<div class="fp hud" class:full={f.full} data-float={f.view} role="dialog" aria-label="{label} (panneau flottant)"
  style="left:{r.x}px;top:{r.y}px;width:{r.w}px;height:{r.h}px;z-index:{(f.full ? 70 : 45) + f.z}" onpointerdowncapture={() => layout.raise(f.view)}>
  <div class="fbar" role="toolbar" tabindex="0" aria-label="Déplacer le panneau {label} (flèches ; Alt+flèches pour redimensionner)"
    title="Glisser pour déplacer ; double-clic : plein écran ; flèches : déplacer, Alt+flèches : redimensionner"
    onpointerdown={(e) => down(e, 'move')} onpointermove={mv} onpointerup={up} onpointercancel={up} onkeydown={key} ondblclick={(e) => { if (!(e.target as HTMLElement).closest('button')) layout.setFull(f.view, !f.full); }}>
    <span class="tt">{label} · flottant</span>
    <span class="dim sz">{Math.round(r.w)} × {Math.round(r.h)}</span>
    <span class="act">
      <ViewGrip view={f.view} />
      <button class="mini" aria-pressed={f.full} onclick={() => layout.setFull(f.view, !f.full)} title="Plein écran (double-clic sur l'en-tête aussi)">Plein écran</button>
      <button class="mini" onclick={() => layout.attach(f.view)} title="Rattacher à la disposition">Rattacher</button>
    </span>
  </div>
  <div class="fbody"><div class="slot" data-slot={f.view} use:dockHost={f.view}></div></div>
  {#if !f.full}{#each edges as ed}<div class="edge e-{ed}" role="presentation" onpointerdown={(e) => down(e, ed)} onpointermove={mv} onpointerup={up} onpointercancel={up}></div>{/each}{/if}
</div>

<style>
  .fp { position: fixed; display: grid; grid-template-rows: 32px minmax(0, 1fr); background: var(--bg); border-color: var(--accent); box-shadow: 0 12px 40px rgba(0, 0, 0, .6), 0 0 18px rgba(94, 230, 208, .25); min-width: 0; }
  .fbar { display: flex; align-items: center; gap: 8px; padding: 0 4px 0 10px; cursor: move; background: rgba(94, 230, 208, .12); color: var(--accent); letter-spacing: .1em; font-size: 11px; touch-action: none; user-select: none; }
  .fbar:focus-visible { outline: 1px solid var(--accent); outline-offset: -2px; }
  .tt { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .sz { margin-left: auto; white-space: nowrap; }
  .act { display: flex; align-items: center; gap: 2px; } .act .mini { min-height: 24px; padding: 0 6px; font-size: 11px; }
  .fbody { min-height: 0; display: grid; } .slot { min-height: 0; min-width: 0; display: grid; overflow: hidden; }
  .edge { position: absolute; z-index: 6; touch-action: none; }
  .e-n, .e-s { left: 10px; right: 10px; height: 10px; cursor: ns-resize; } .e-n { top: -5px; } .e-s { bottom: -5px; }
  .e-e, .e-w { top: 10px; bottom: 10px; width: 10px; cursor: ew-resize; } .e-e { right: -5px; } .e-w { left: -5px; }
  .e-ne, .e-nw, .e-se, .e-sw { width: 18px; height: 18px; } .e-ne { top: -6px; right: -6px; cursor: nesw-resize; } .e-sw { bottom: -6px; left: -6px; cursor: nesw-resize; }
  .e-nw { top: -6px; left: -6px; cursor: nwse-resize; } .e-se { bottom: -6px; right: -6px; cursor: nwse-resize; }
  @media (pointer: coarse) { .edge.e-n, .edge.e-s { height: 22px; } .edge.e-e, .edge.e-w { width: 22px; } .act .mini { min-height: 44px; } }
</style>
