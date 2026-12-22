<script lang="ts">
  import { onMount } from 'svelte';
  import { app } from './lib/app.svelte';
  import { nanoStatus } from './lib/nano';
  import type { NanoState } from './lib/nano';
  import IntentBar from './components/IntentBar.svelte';
  import IconButton from './components/IconButton.svelte';
  import DockArea from './components/DockArea.svelte';
  import { layout } from './lib/layout.svelte';
  import { createHosts, mountHosts } from './lib/hosts';
  import { SECTION_VIEWS, VIEW_ICONS } from './lib/dock';
  import type { ViewId } from './lib/dock';
  import { NARROW_PX } from './lib/accordion';

  createHosts();
  let showLayout = $state(false);
  const folds: [string, string, ViewId[]][] = [['scene', 'Scène', ['scene']], ['pal', 'Palette', ['pal']], ['graph', 'Graphe', ['graph']], ['vp', '3D', ['vp']], ['panel', 'Panneaux', SECTION_VIEWS], ['tl', 'Timeline', ['tl']]];
  const isOn = (vs: ViewId[]) => vs.some((v) => !layout.d.hidden[v]);
  const setOn = (vs: ViewId[], on: boolean) => { for (const v of vs) layout.setHidden(v, !on); };
  let nano = $state<NanoState>('absent');

  function onResize() { layout.narrow = window.innerWidth < NARROW_PX; layout.keepOnScreen(); }
  layout.narrow = typeof window !== 'undefined' && window.innerWidth < NARROW_PX;

  // Option : ouvrir « Problèmes » quand une erreur de validation apparaît (désactivée par défaut).
  let prevErr = app.errorCount;
  $effect(() => { const n = app.errorCount; if (n > prevErr && layout.d.autoProblems) layout.reveal('problems'); prevErr = n; });

  onMount(() => {
    mountHosts();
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
    else if (mod && e.key.toLowerCase() === 'g' && !typing) { e.preventDefault(); e.shiftKey ? app.ungroupSelection() : app.groupSelection(); }
    else if (!typing && !mod && !e.altKey && e.key.toLowerCase() === 'h') { app.toggleFlag('hidden'); }
    else if (!typing && !mod && !e.altKey && e.key.toLowerCase() === 'l') { app.toggleFlag('locked'); }
    else if (!typing && e.key === 'Escape') { app.selEnts = []; app.selGroup = null; app.viewNotice = []; }
    else if (e.key === ' ' && !typing && tg.tagName !== 'BUTTON') { e.preventDefault(); app.togglePlay(); }
  }
</script>

<svelte:window onkeydown={keys} />

<div class="app">
  <header class="hud top">
    <div class="logo">SCENE<b>FLOW</b></div>
    <input class="title" value={app.graph.scenario} aria-label="Titre du scénario"
      oninput={(e) => app.mutate(() => { app.graph.scenario = e.currentTarget.value; }, { key: 'title', compile: false })} />
    <IntentBar />
    <span class="dim sv">{app.saveState}</span>
    <span class="chip" title="Gemini Nano (Prompt API)">{nano === 'absent' || nano === 'unavailable' ? 'Nano : mode démo' : 'Nano : ' + nano}</span>
    <IconButton icon="undo" disabled={!app.canUndo} onclick={() => app.undo()} />
    <IconButton icon="redo" disabled={!app.canRedo} onclick={() => app.redo()} />
    <IconButton icon="run-view" pressed={app.runView} onclick={() => (app.runView = !app.runView)} />
    <div class="lay">
      <IconButton icon="layout" active={showLayout} aria-expanded={showLayout} onclick={() => (showLayout = !showLayout)} />
      {#if showLayout}
        <div class="laypop hud" role="group" aria-label="Disposition des vues">
          {#each folds as [k, label, vs]}<label><input type="checkbox" checked={isOn(vs)} onchange={(e) => setOn(vs, e.currentTarget.checked)} /> {label}</label>{/each}
          <label><input type="checkbox" checked={layout.d.autoProblems} onchange={(e) => { layout.d.autoProblems = e.currentTarget.checked; layout.save(); }} /> Ouvrir Problèmes si une erreur apparaît</label>
          <div class="rl"><IconButton icon="reset-layout" label="Réinitialiser la disposition" onclick={() => { layout.reset(); }} /></div>
          <p class="dim">Séparateurs : glisser, flèches, double-clic = taille par défaut. Poignée ⠿ d'une vue : glisser pour l'ancrer, ou menu « Déplacer vers ».</p>
        </div>
      {/if}
    </div>
    <IconButton icon="example" onclick={() => app.resetExample()} />
  </header>

  <div class="folds" role="group" aria-label="Afficher / replier les panneaux">
    {#each folds as [k, label, vs]}<IconButton icon={VIEW_ICONS[vs[0]]} text={label} label={label} tip={k === 'panel' ? 'Panneaux : Inspecteur, Matériaux, DSL, Problèmes' : undefined} pressed={isOn(vs)} onclick={() => setOn(vs, !isOn(vs))} />{/each}
  </div>

  <DockArea />
  {#if app.toast}<div class="toast hud" role="status">{app.toast}</div>{/if}
</div>

<style>
  .app { height: 100%; display: grid; gap: 0; padding: 8px; grid-template-columns: minmax(0, 1fr); grid-template-rows: 62px minmax(0, 1fr); grid-template-areas: 'top' 'dock'; }
  .lay { position: relative; } .laypop { position: absolute; right: 0; top: 52px; z-index: 40; padding: 10px 12px; display: grid; gap: 6px; width: 280px; }
  .rl { display: flex; justify-content: flex-end; }
  .laypop label { display: flex; gap: 8px; align-items: center; min-height: 32px; } .laypop p { margin: 0; font-size: 11px; }
  .top { grid-area: top; z-index: 30; height: 54px; align-self: start; display: flex; align-items: center; gap: 10px; padding: 0 12px; }
  .logo { letter-spacing: .24em; font-weight: 700; color: var(--text); } .logo b { color: var(--accent); }
  .title { width: 170px; flex: none; background: transparent; border-color: transparent; font-weight: 600; } .title:hover { border-color: var(--line2); }
  .sv { font-size: 11px; }
  .folds { display: none; }
  .toast { position: fixed; bottom: 230px; left: 50%; transform: translateX(-50%); padding: 8px 16px; z-index: 50; color: var(--accent); }
  @media (max-width: 1000px) {
    :global(body) { overflow: auto; }
    .app { height: auto; min-height: 100%; gap: 8px; grid-template-rows: none; grid-template-areas: 'top' 'folds' 'dock'; }
    .lay { display: none !important; }
    .folds { grid-area: folds; display: flex; gap: 6px; flex-wrap: wrap; }
    .top { flex-wrap: wrap; padding: 6px 10px; height: auto; }
  }
</style>
