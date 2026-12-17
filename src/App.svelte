<script lang="ts">
  import { onMount } from 'svelte';
  import { app } from './lib/app.svelte';
  import { nanoStatus } from './lib/nano';
  import type { NanoState } from './lib/nano';
  import Palette from './components/Palette.svelte';
  import GraphView from './components/GraphView.svelte';
  import Viewport from './components/Viewport.svelte';
  import Inspector from './components/Inspector.svelte';
  import TimelineBar from './components/TimelineBar.svelte';
  import DslEditor from './components/DslEditor.svelte';
  import IntentBar from './components/IntentBar.svelte';
  import ProblemsPanel from './components/ProblemsPanel.svelte';
  import Splitter from './components/Splitter.svelte';
  import { layout } from './lib/layout.svelte';
  import { limits, moveRect, resizeRect } from './lib/layout';

  let big = $state(false);
  const L = layout.l;
  const open = L.open;
  let vw = $state(typeof window === 'undefined' ? 1600 : window.innerWidth), vh = $state(typeof window === 'undefined' ? 900 : window.innerHeight);
  let showLayout = $state(false);
  const folds = [['pal', 'Palette'], ['graph', 'Graphe'], ['vp', '3D'], ['panel', 'Panneaux'], ['tl', 'Timeline']] as const;
  let nano = $state<NanoState>('absent');

  // ─── Disposition ─────────────────────────────────────────────
  const lim = $derived(limits(vw, vh, L));
  const floatOn = $derived(L.float.on);
  const vpOn = $derived(open.vp && !floatOn);
  const rightOn = $derived(vpOn || open.panel);
  const graphOn = $derived(open.graph || !rightOn);
  const lay = $derived.by(() => {
    const rrows = vpOn && open.panel ? `minmax(100px,${L.vpH}px) 8px minmax(100px,1fr)` : vpOn ? 'minmax(0,1fr) 0 0' : '0 0 minmax(0,1fr)';
    const rW = !rightOn ? '0px' : !graphOn ? 'minmax(0,1fr)' : big ? '62vw' : L.rightW + 'px';
    return `--palW:${open.pal ? L.palW : 0}px;--sp1:${open.pal && (graphOn || rightOn) ? 8 : 0}px;--gW:${graphOn ? 'minmax(0,1fr)' : '0px'};--sp2:${graphOn && rightOn ? 8 : 0}px;--rW:${rW};--tlH:${open.tl ? L.tlH : 0}px;--sp3:${open.tl ? 8 : 0}px;--rrows:${rrows}`;
  });
  const save = () => layout.save();
  const fr = $derived(L.float.full ? { x: 0, y: 0, w: vw, h: vh } : L.float.rect);
  let fdrag: { mode: string; x: number; y: number; r: typeof L.float.rect } | null = null;
  function fdown(e: PointerEvent, mode: string) {
    if (L.float.full) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    fdrag = { mode, x: e.clientX, y: e.clientY, r: { ...L.float.rect } }; e.preventDefault();
  }
  function fmove(e: PointerEvent) {
    if (!fdrag) return;
    const dx = e.clientX - fdrag.x, dy = e.clientY - fdrag.y;
    L.float.rect = fdrag.mode === 'move' ? moveRect(fdrag.r, dx, dy, vw, vh) : resizeRect(fdrag.r, fdrag.mode, dx, dy, vw, vh);
  }
  function fup() { if (fdrag) { fdrag = null; save(); } }
  function fkey(e: KeyboardEvent) {
    const st = e.shiftKey ? 64 : 16; const d: Record<string, [number, number]> = { ArrowLeft: [-st, 0], ArrowRight: [st, 0], ArrowUp: [0, -st], ArrowDown: [0, st] };
    const v = d[e.key]; if (!v || L.float.full) return;
    e.preventDefault();
    L.float.rect = e.altKey ? resizeRect(L.float.rect, 'se', v[0], v[1], vw, vh) : moveRect(L.float.rect, v[0], v[1], vw, vh); save();
  }
  const edges = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'];
  function onResize() { vw = window.innerWidth; vh = window.innerHeight; layout.keepOnScreen(); }

  onMount(() => {
    window.addEventListener('resize', onResize);
    nanoStatus().then((s) => (nano = s));
    let last = performance.now(), raf = 0;
    const loop = (now: number) => { app.tick(Math.min(0.1, (now - last) / 1000)); last = now; raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', onResize); };
  });

  function keys(e: KeyboardEvent) {
    const tg = e.target as HTMLElement;
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(tg.tagName) || tg.isContentEditable;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'z' && !typing) { e.preventDefault(); e.shiftKey ? app.redo() : app.undo(); }
    else if (mod && e.key.toLowerCase() === 'y' && !typing) { e.preventDefault(); app.redo(); }
    else if (!typing && !mod && !e.altKey && ['w', 'e', 'q'].includes(e.key.toLowerCase())) { app.gizmoMode = ({ w: 'move', e: 'rotate', q: 'select' } as const)[e.key.toLowerCase() as 'w' | 'e' | 'q']; }
    else if (!typing && !mod && e.key.toLowerCase() === 'f') { app.focusReq++; }
    else if (!typing && e.key === 'Escape') { app.selEnts = []; app.viewNotice = []; }
    else if (e.key === ' ' && !typing && tg.tagName !== 'BUTTON') { e.preventDefault(); app.togglePlay(); }
  }
  const tabs = [['inspect', 'Inspecteur'], ['dsl', 'DSL'], ['problems', 'Problèmes']] as const;
</script>

<svelte:window onkeydown={keys} />

<div class="app" class:big style={lay}>
  <header class="hud top">
    <div class="logo">SCENE<b>FLOW</b></div>
    <input class="title" value={app.graph.scenario} aria-label="Titre du scénario"
      oninput={(e) => app.mutate(() => { app.graph.scenario = e.currentTarget.value; }, { key: 'title', compile: false })} />
    <IntentBar />
    <span class="dim sv">{app.saveState}</span>
    <span class="chip" title="Gemini Nano (Prompt API)">{nano === 'absent' || nano === 'unavailable' ? 'Nano : mode démo' : 'Nano : ' + nano}</span>
    <button class="big" disabled={!app.canUndo} onclick={() => app.undo()} title="Annuler (Ctrl+Z)">↶</button>
    <button class="big" disabled={!app.canRedo} onclick={() => app.redo()} title="Rétablir (Ctrl+Y)">↷</button>
    <button class="big" class:on={app.runView} onclick={() => (app.runView = !app.runView)} title="Vue exécution : état des nœuds selon la tête de lecture">Exécution</button>
    <div class="lay">
      <button class="big" class:on={showLayout} onclick={() => (showLayout = !showLayout)} aria-expanded={showLayout} title="Afficher, replier ou réinitialiser les vues">Disposition</button>
      {#if showLayout}
        <div class="laypop hud" role="group" aria-label="Disposition des vues">
          {#each folds as [k, label]}<label><input type="checkbox" bind:checked={open[k]} onchange={save} /> {label}</label>{/each}
          <button onclick={() => { layout.reset(); }}>Réinitialiser la disposition</button>
          <p class="dim">Séparateurs : glisser, flèches, double-clic = taille par défaut.</p>
        </div>
      {/if}
    </div>
    <button class="big" onclick={() => app.resetExample()} title="Recharger le scénario d'exemple">Exemple</button>
  </header>

  <div class="folds" role="group" aria-label="Afficher / replier les panneaux">
    {#each folds as [k, label]}<button class:on={open[k]} onclick={() => { open[k] = !open[k]; save(); }} aria-pressed={open[k]}>{open[k] ? '▾' : '▸'} {label}</button>{/each}
  </div>

  <div class="palw" class:closed={!open.pal}><Palette /></div>
  <div class="sp sp1" class:closed={!(open.pal && (graphOn || rightOn))}><Splitter vertical bind:value={L.palW} min={lim.palW[0]} max={lim.palW[1]} def={180} label="Largeur de la palette" onchange={save} /></div>

  <main class="hud graph" class:closed={!graphOn}><GraphView /></main>
  <div class="sp sp2" class:closed={!(graphOn && rightOn)}><Splitter vertical dir={-1} bind:value={L.rightW} min={lim.rightW[0]} max={lim.rightW[1]} def={430} label="Largeur de la colonne de droite" onchange={save} /></div>

  <div class="right" class:closed={!rightOn}>
    <div class="vpw" class:closed={!open.vp && !floatOn} class:float={floatOn} class:full={floatOn && L.float.full}
      style={floatOn ? `left:${fr.x}px;top:${fr.y}px;width:${fr.w}px;height:${fr.h}px` : ''} role={floatOn ? 'dialog' : undefined} aria-label={floatOn ? 'Vue 3D flottante' : undefined}>
      {#if floatOn}
        <div class="fbar" role="toolbar" tabindex="0" aria-label="Déplacer la vue 3D (flèches ; Alt+flèches pour redimensionner)" title="Glisser pour déplacer ; double-clic : plein écran ; flèches : déplacer, Alt+flèches : redimensionner"
          onpointerdown={(e) => fdown(e, 'move')} onpointermove={fmove} onpointerup={fup} onpointercancel={fup} onkeydown={fkey}
          ondblclick={() => { L.float.full = !L.float.full; save(); }}>
          <span>⠿ VUE 3D · flottante</span>
          <span class="dim">{Math.round(fr.w)} × {Math.round(fr.h)}</span>
        </div>
        {#if !L.float.full}{#each edges as ed}<div class="edge e-{ed}" role="presentation" onpointerdown={(e) => fdown(e, ed)} onpointermove={fmove} onpointerup={fup} onpointercancel={fup}></div>{/each}{/if}
      {/if}
      <Viewport onbig={(v) => (big = v)} />
    </div>
    <div class="sp sp4" class:closed={!(vpOn && open.panel)}><Splitter vertical={false} bind:value={L.vpH} min={lim.vpH[0]} max={lim.vpH[1]} def={330} label="Hauteur de la vue 3D" onchange={save} /></div>
    <section class="hud panel" class:closed={!open.panel}>
      <nav>
        {#each tabs as [k, label]}
          <button class:on={app.tab === k} onclick={() => (app.tab = k)}>
            {label}{#if k === 'problems' && (app.errorCount || app.warnCount)} <span class={app.errorCount ? 'err' : 'warnc'}>({app.errorCount || app.warnCount})</span>{/if}
          </button>
        {/each}
      </nav>
      <div class="body">
        {#if app.tab === 'inspect'}<Inspector />{:else if app.tab === 'dsl'}<DslEditor />{:else}<ProblemsPanel />{/if}
      </div>
    </section>
  </div>

  <div class="sp sp3" class:closed={!open.tl}><Splitter vertical={false} dir={-1} bind:value={L.tlH} min={lim.tlH[0]} max={lim.tlH[1]} def={210} label="Hauteur de la timeline" onchange={save} /></div>
  <div class="tl" class:closed={!open.tl}><TimelineBar /></div>
  {#if app.toast}<div class="toast hud" role="status">{app.toast}</div>{/if}
</div>

<style>
  .app { height: 100%; display: grid; gap: 0; padding: 8px;
    grid-template-columns: var(--palW) var(--sp1) var(--gW) var(--sp2) var(--rW); grid-template-rows: 62px minmax(0, 1fr) var(--sp3) var(--tlH);
    grid-template-areas: 'top top top top top' 'pal sp1 graph sp2 right' 'sp3 sp3 sp3 sp3 sp3' 'tl tl tl tl tl'; }
  .sp { min-height: 0; min-width: 0; } .sp1 { grid-area: sp1; } .sp2 { grid-area: sp2; } .sp3 { grid-area: sp3; }
  .closed { display: none !important; }
  .lay { position: relative; } .laypop { position: absolute; right: 0; top: 52px; z-index: 40; padding: 10px 12px; display: grid; gap: 6px; width: 260px; }
  .laypop label { display: flex; gap: 8px; align-items: center; min-height: 32px; } .laypop p { margin: 0; font-size: 11px; }
  .vpw.float { position: fixed; z-index: 45; display: grid; grid-template-rows: 32px minmax(0, 1fr); background: var(--bg); border: 1px solid var(--accent); box-shadow: 0 12px 40px rgba(0, 0, 0, .6), 0 0 18px rgba(94, 230, 208, .25); min-width: 0; }
  .vpw.float.full { z-index: 70; }
  .fbar { display: flex; justify-content: space-between; align-items: center; padding: 0 10px; cursor: move; background: rgba(94, 230, 208, .12); color: var(--accent); letter-spacing: .12em; font-size: 11px; touch-action: none; user-select: none; }
  .fbar:focus-visible { outline: 1px solid var(--accent); outline-offset: -2px; }
  .edge { position: absolute; z-index: 6; touch-action: none; }
  .e-n, .e-s { left: 10px; right: 10px; height: 10px; cursor: ns-resize; } .e-n { top: -5px; } .e-s { bottom: -5px; }
  .e-e, .e-w { top: 10px; bottom: 10px; width: 10px; cursor: ew-resize; } .e-e { right: -5px; } .e-w { left: -5px; }
  .e-ne, .e-nw, .e-se, .e-sw { width: 18px; height: 18px; } .e-ne { top: -6px; right: -6px; cursor: nesw-resize; } .e-sw { bottom: -6px; left: -6px; cursor: nesw-resize; }
  .e-nw { top: -6px; left: -6px; cursor: nwse-resize; } .e-se { bottom: -6px; right: -6px; cursor: nwse-resize; }
  .top { grid-area: top; z-index: 30; height: 54px; align-self: start; display: flex; align-items: center; gap: 10px; padding: 0 12px; }
  .logo { letter-spacing: .24em; font-weight: 700; color: var(--text); } .logo b { color: var(--accent); }
  .title { width: 170px; flex: none; background: transparent; border-color: transparent; font-weight: 600; } .title:hover { border-color: var(--line2); }
  .grow { flex: 1; } .sv { font-size: 11px; }
  .palw { grid-area: pal; min-height: 0; min-width: 0; overflow: hidden; display: grid; } .palw > :global(aside) { min-height: 0; }
  .vpw { min-height: 0; display: grid; } .vpw > :global(section) { min-height: 0; }
  .folds { display: none; }
  .graph { grid-area: graph; min-height: 0; min-width: 0; overflow: hidden; }
  .right { grid-area: right; min-height: 0; min-width: 0; display: grid; grid-template-rows: var(--rrows); overflow: hidden; }
  .sp4 { min-height: 0; grid-row: 2; } .vpw { grid-row: 1; } .panel { grid-row: 3; }
  .panel { display: flex; flex-direction: column; min-height: 0; }
  .panel nav { display: flex; border-bottom: 1px solid var(--line2); } .panel nav button { flex: 1; border: 0; border-radius: 0; background: transparent; min-height: 44px; border-bottom: 2px solid transparent; }
  .panel nav button.on { border-bottom-color: var(--accent); }
  .body { overflow: auto; flex: 1; min-height: 0; }
  .tl { grid-area: tl; min-height: 0; display: grid; } .tl > :global(section) { min-height: 0; }
  .toast { position: fixed; bottom: 230px; left: 50%; transform: translateX(-50%); padding: 8px 16px; z-index: 50; color: var(--accent); }
  @media (max-width: 1000px) {
    :global(body) { overflow: auto; }
    .app { height: auto; min-height: 100%; gap: 8px; grid-template-columns: 1fr; grid-template-rows: none; grid-template-areas: 'top' 'folds' 'right' 'graph' 'pal' 'tl'; }
    .sp, .lay { display: none !important; }
    .folds { grid-area: folds; display: flex; gap: 6px; overflow-x: auto; } .folds button { min-height: 44px; white-space: nowrap; }
    .graph { height: 70vh; } .vpw { height: 60vh; } .panel { height: 70vh; } .tl { height: 260px; } .palw { height: auto; }
    .right { display: flex; flex-direction: column; gap: 8px; overflow: visible; }
    .palw :global(.pal) { max-height: 46vh; }
    .top { flex-wrap: wrap; padding: 6px 10px; height: auto; }
  }
</style>
