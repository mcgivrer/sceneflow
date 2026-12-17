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
  import IntentPanel from './components/IntentPanel.svelte';
  import ProblemsPanel from './components/ProblemsPanel.svelte';

  let big = $state(false);
  let open = $state({ pal: false, graph: true, vp: true, panel: true, tl: false });
  const folds = [['pal', 'Palette'], ['graph', 'Graphe'], ['vp', '3D'], ['panel', 'Panneaux'], ['tl', 'Timeline']] as const;
  let nano = $state<NanoState>('absent');

  onMount(() => {
    nanoStatus().then((s) => (nano = s));
    let last = performance.now(), raf = 0;
    const loop = (now: number) => { app.tick(Math.min(0.1, (now - last) / 1000)); last = now; raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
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
  const tabs = [['inspect', 'Inspecteur'], ['dsl', 'DSL'], ['intent', 'Intention'], ['problems', 'Problèmes']] as const;
</script>

<svelte:window onkeydown={keys} />

<div class="app" class:big>
  <header class="hud top">
    <div class="logo">SCENE<b>FLOW</b></div>
    <input class="title" value={app.graph.scenario} aria-label="Titre du scénario"
      oninput={(e) => app.mutate(() => { app.graph.scenario = e.currentTarget.value; }, { key: 'title', compile: false })} />
    <div class="grow"></div>
    <span class="dim sv">{app.saveState}</span>
    <span class="chip" title="Gemini Nano (Prompt API)">{nano === 'absent' || nano === 'unavailable' ? 'Nano : mode démo' : 'Nano : ' + nano}</span>
    <button class="big" disabled={!app.canUndo} onclick={() => app.undo()} title="Annuler (Ctrl+Z)">↶</button>
    <button class="big" disabled={!app.canRedo} onclick={() => app.redo()} title="Rétablir (Ctrl+Y)">↷</button>
    <button class="big" class:on={app.runView} onclick={() => (app.runView = !app.runView)} title="Vue exécution : état des nœuds selon la tête de lecture">Exécution</button>
    <button class="big" onclick={() => app.resetExample()} title="Recharger le scénario d'exemple">Exemple</button>
  </header>

  <div class="folds" role="group" aria-label="Afficher / replier les panneaux">
    {#each folds as [k, label]}<button class:on={open[k]} onclick={() => (open[k] = !open[k])} aria-pressed={open[k]}>{open[k] ? '▾' : '▸'} {label}</button>{/each}
  </div>

  <div class="palw" class:closed={!open.pal}><Palette /></div>

  <main class="hud graph" class:closed={!open.graph}><GraphView /></main>

  <div class="right" class:c-vp={!open.vp} class:c-panel={!open.panel}>
    <div class="vpw" class:closed={!open.vp}><Viewport onbig={(v) => (big = v)} /></div>
    <section class="hud panel" class:closed={!open.panel}>
      <nav>
        {#each tabs as [k, label]}
          <button class:on={app.tab === k} onclick={() => (app.tab = k)}>
            {label}{#if k === 'problems' && (app.errorCount || app.warnCount)} <span class={app.errorCount ? 'err' : 'warnc'}>({app.errorCount || app.warnCount})</span>{/if}
          </button>
        {/each}
      </nav>
      <div class="body">
        {#if app.tab === 'inspect'}<Inspector />{:else if app.tab === 'dsl'}<DslEditor />{:else if app.tab === 'intent'}<IntentPanel />{:else}<ProblemsPanel />{/if}
      </div>
    </section>
  </div>

  <div class="tl" class:closed={!open.tl}><TimelineBar /></div>
  {#if app.toast}<div class="toast hud" role="status">{app.toast}</div>{/if}
</div>

<style>
  .app { height: 100%; display: grid; gap: 8px; padding: 8px; grid-template-columns: 180px minmax(0, 1fr) 430px; grid-template-rows: 54px minmax(0, 1fr) 210px;
    grid-template-areas: 'top top top' 'pal graph right' 'tl tl tl'; }
  .app.big { grid-template-columns: 180px minmax(0, 1fr) 62vw; }
  .top { grid-area: top; display: flex; align-items: center; gap: 10px; padding: 0 12px; }
  .logo { letter-spacing: .24em; font-weight: 700; color: var(--text); } .logo b { color: var(--accent); }
  .title { max-width: 360px; background: transparent; border-color: transparent; font-weight: 600; } .title:hover { border-color: var(--line2); }
  .grow { flex: 1; } .sv { font-size: 11px; }
  .palw { grid-area: pal; min-height: 0; display: grid; } .palw > :global(aside) { min-height: 0; }
  .vpw { min-height: 0; display: grid; } .vpw > :global(section) { min-height: 0; }
  .folds { display: none; }
  .graph { grid-area: graph; min-height: 0; overflow: hidden; }
  .right { grid-area: right; min-height: 0; display: grid; grid-template-rows: minmax(0, 1.05fr) minmax(0, 1fr); gap: 8px; }
  .panel { display: flex; flex-direction: column; min-height: 0; }
  .panel nav { display: flex; border-bottom: 1px solid var(--line2); } .panel nav button { flex: 1; border: 0; border-radius: 0; background: transparent; min-height: 44px; border-bottom: 2px solid transparent; }
  .panel nav button.on { border-bottom-color: var(--accent); }
  .body { overflow: auto; flex: 1; min-height: 0; }
  .tl { grid-area: tl; min-height: 0; display: grid; } .tl > :global(section) { min-height: 0; }
  .toast { position: fixed; bottom: 230px; left: 50%; transform: translateX(-50%); padding: 8px 16px; z-index: 50; color: var(--accent); }
  @media (max-width: 1000px) {
    :global(body) { overflow: auto; }
    .app { height: auto; min-height: 100%; grid-template-columns: 1fr; grid-template-rows: none; grid-template-areas: 'top' 'folds' 'right' 'graph' 'pal' 'tl'; }
    .folds { grid-area: folds; display: flex; gap: 6px; overflow-x: auto; } .folds button { min-height: 44px; white-space: nowrap; }
    .graph { height: 70vh; } .vpw { height: 60vh; } .panel { height: 70vh; } .tl { height: 260px; } .palw { height: auto; }
    .right { display: flex; flex-direction: column; gap: 8px; }
    .closed { display: none !important; }
    .palw :global(.pal) { max-height: 46vh; }
    .top { flex-wrap: wrap; padding: 6px 10px; height: auto; }
  }
</style>
