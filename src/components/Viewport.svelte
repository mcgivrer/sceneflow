<script lang="ts">
  import { onMount } from 'svelte';
  import { app } from '../lib/app.svelte';
  import { Stage, MODES } from '../lib/stage';
  import { layout } from '../lib/layout.svelte';
  import { mergeSelection, nextSelection } from '../lib/edit';
  import { splitBar } from '../lib/toolbar';
  import type { IconId } from '../lib/icons';
  import { ICONS } from '../lib/icons';
  import IconButton from './IconButton.svelte';
  import ContextMenu from './ContextMenu.svelte';
  import type { MenuItem } from '../lib/nodemenu';

  let host: HTMLDivElement;
  let stage: Stage | null = null;
  let failed = $state('');
  let showOpts = $state(false);
  let rect = $state<{ x: number; y: number; w: number; h: number } | null>(null);
  const fl = $derived(layout.floatOf('vp'));
  const big = $derived(layout.d.max === 'vp');

  onMount(() => {
    try { stage = new Stage(host);
      stage.setEditState(app.loadEditView());
      stage.onPick = (id, shift) => app.setEntSelection(nextSelection(app.selEnts, id, shift));
      stage.onRect = (r, ids, shift) => {
        rect = r ? { x: Math.min(r.x0, r.x1), y: Math.min(r.y0, r.y1), w: Math.abs(r.x1 - r.x0), h: Math.abs(r.y1 - r.y0) } : null;
        if (ids) app.setEntSelection(mergeSelection(app.selEnts, ids, shift));
      };
      stage.onDouble = (id) => app.selectGroupOf(id);
      stage.onGesture = (g) => app.applyGesture(g);
      stage.onNeedEdit = () => { app.viewMode = 'edit'; };
      stage.onEditCam = (st) => app.saveEditView(st); if (import.meta.env.DEV || new URLSearchParams(location.search).has('debug')) (window as unknown as { __stage: Stage }).__stage = stage; }
    catch (e) { failed = (e as Error).message || 'WebGL indisponible'; }
    return () => stage?.dispose();
  });
  $effect(() => { const tl = app.tl; if (stage && tl) stage.setTimeline(tl); });
  $effect(() => { stage?.setTime(app.t); });
  $effect(() => { stage?.setMode(app.mode); });
  $effect(() => { stage?.setSelection($state.snapshot(app.selEnts)); });
  $effect(() => { stage?.setGizmo(app.gizmoMode, app.gizmoSpace, { grid: app.snapOn ? app.snapGrid : 0, angle: app.snapOn ? app.snapAngle : 0 }); });
  $effect(() => { stage?.setViewMode(app.viewMode); });
  $effect(() => { stage?.setLookInEdit(app.lookPreview); });
  $effect(() => { if (app.focusReq && stage) { app.viewMode = 'edit'; stage.setViewMode('edit'); if (!stage.focus($state.snapshot(app.selEnts))) app.say('Rien à cadrer : sélectionne un objet ou une lampe.'); } });
  // caméra du plan visée par « Caler » : par défaut le nœud caméra actif à l'instant t
  $effect(() => { const l = app.cameraNodes; if (!l.includes(app.camNode)) app.camNode = l[0] ?? ''; });

  function snapPlan() {
    if (!stage) return;
    app.snapPlan(app.camNode, stage.editPose());
    app.viewMode = 'plan';
  }
  $effect(() => { const o = $state.snapshot(app.opts); stage?.setOptions(o); });
  $effect(() => { void big; void fl; setTimeout(() => stage?.resize(), 30); });

  // ─── Barre d'icônes : une ligne, les boutons les moins critiques se replient dans « … » ───
  interface Btn { id: string; group: 'mode' | 'tool' | 'view' | 'win'; icon: IconId; extra?: string; pressed?: boolean; on?: boolean; prio: number; run: () => void; }
  const btns = $derived.by((): Btn[] => {
    const l: Btn[] = MODES.map((m) => ({ id: 'mode-' + m.id, group: 'mode' as const, icon: ('mode-' + m.id) as IconId, pressed: app.mode === m.id, prio: app.mode === m.id ? 0 : 4, run: () => (app.mode = m.id) }));
    l.push({ id: 'select', group: 'tool', icon: 'select', pressed: app.gizmoMode === 'select', prio: 1, run: () => (app.gizmoMode = 'select') });
    l.push({ id: 'move', group: 'tool', icon: 'move', pressed: app.gizmoMode === 'move', prio: 1, run: () => (app.gizmoMode = 'move') });
    l.push({ id: 'rotate', group: 'tool', icon: 'rotate', pressed: app.gizmoMode === 'rotate', prio: 1, run: () => (app.gizmoMode = 'rotate') });
    // repère et aimant : l'icône, le nom et la bulle suivent l'état courant (l'état est dans le nom) ; un clic bascule
    l.push({ id: 'space', group: 'view', icon: app.gizmoSpace === 'world' ? 'space-world' : 'space-local', extra: 'cliquer pour basculer', on: app.gizmoSpace === 'local', prio: 3, run: () => (app.gizmoSpace = app.gizmoSpace === 'world' ? 'local' : 'world') });
    l.push({ id: 'snap', group: 'view', icon: app.snapOn ? 'snap-on' : 'snap-off', extra: `grille ${app.snapGrid} m, angle ${app.snapAngle}° ; cliquer pour basculer`, on: app.snapOn, prio: 3, run: () => (app.snapOn = !app.snapOn) });
    l.push({ id: 'options', group: 'win', icon: 'options', pressed: showOpts, prio: 5, run: () => (showOpts = !showOpts) });
    if (!fl) {
      l.push({ id: 'detach', group: 'win', icon: 'detach', prio: 6, run: () => layout.detach('vp') });
      l.push({ id: 'max', group: 'win', icon: big ? 'restore' : 'maximize', on: big, prio: 7, run: () => layout.toggleMax('vp') });
    }
    return l;
  });
  let barW = $state(0), coarse = $state(false);
  onMount(() => { const mq = matchMedia('(pointer: coarse)'); coarse = mq.matches; const f = () => (coarse = mq.matches); mq.addEventListener('change', f); return () => mq.removeEventListener('change', f); });
  const itemW = $derived((coarse ? 44 : 32) + 4);
  const split = $derived(splitBar(btns.map((b) => ({ id: b.id, prio: b.prio })), barW - 24, itemW, itemW));
  const shown = $derived(new Set(split.shown));
  const folded = $derived(btns.filter((b) => !shown.has(b.id)));
  let more = $state<{ x: number; y: number } | null>(null);
  let moreBtn = $state<HTMLElement>();
  const moreItems = $derived<MenuItem[]>(folded.map((b) => ({ id: b.id, label: (b.pressed || b.on ? '✓ ' : '') + ICONS[b.icon].label, icon: b.icon, shortcut: ICONS[b.icon].key, enabled: true })));
  const showMore = () => { const r = moreBtn!.getBoundingClientRect(); more = { x: r.left, y: r.bottom + 2 }; };

  const optList = [
    ['shadows', 'Ombres temps réel'], ['softShadows', 'Ombres douces (PCF)'],
    ['envLighting', 'Éclairage du ciel (PMREM)'], ['bloom', 'Bloom'],
    ['wetReflections', 'Reflets du sol mouillé'], ['lensDrops', 'Gouttes sur l’objectif']
  ] as const;
</script>

<section class="hud vp">
  <div class="cv" bind:this={host}></div>
  {#if failed}<div class="fail">Rendu 3D indisponible : {failed}</div>{/if}
  <div class="hdr" class:fl={!!fl}>
    <div class="bar" role="toolbar" aria-label="Barre d'outils de la vue 3D" bind:clientWidth={barW}>
      {#each ['mode', 'tool', 'view', 'win'] as g}
        {@const items = btns.filter((b) => b.group === g && shown.has(b.id))}
        {#if items.length}
          <div class="grp" class:rt={g === 'win'} role="group" aria-label={g === 'mode' ? "Mode d'affichage" : g === 'tool' ? 'Outil de manipulation' : g === 'view' ? 'Repère et aimantation' : 'Fenêtre'}>
            {#each items as b (b.id)}<IconButton icon={b.icon} extra={b.extra} pressed={b.pressed} active={b.on} onclick={b.run} />{/each}
          </div>
        {/if}
      {/each}
      {#if folded.length}
        <div class="grp"><span bind:this={moreBtn} class="mw"><IconButton icon="more" pressed={more !== null} onclick={showMore} /></span></div>
      {/if}
    </div>
  </div>
  {#if showOpts}
    <div class="opts hud">
      {#each optList as [k, label]}
        <label><input type="checkbox" bind:checked={app.opts[k]} /> {label}</label>
      {/each}
      <label>Ombres des lampes ponctuelles
        <select bind:value={app.opts.pointShadows}>{#each [0, 1, 2, 4] as n}<option value={n}>{n === 0 ? 'aucune' : n + ' lampe' + (n > 1 ? 's' : '')}</option>{/each}</select></label>
      <label>Résolution des ombres
        <select bind:value={app.opts.shadowRes}>{#each [256, 512, 1024] as n}<option value={n}>{n} px</option>{/each}</select></label>
      <label>Qualité du ciel et de la météo
        <select bind:value={app.opts.skyQuality}><option value="high">haute</option><option value="medium">moyenne</option><option value="low">basse</option></select></label>
      <p class="dim">Coût : chaque lampe à ombre = 6 rendus de scène par image (cube shadow map) ; commencer à 2 lampes / 512 px.</p>
      <p class="dim">Trait/Face ignorent ces options ; Ombre force les ombres ; Matériau et Rendu les respectent (bloom : Rendu seulement).</p>
    </div>
  {/if}
  {#if rect}<div class="rect" style="left:{rect.x}px;top:{rect.y}px;width:{rect.w}px;height:{rect.h}px"></div>{/if}
  <div class="vbar" role="group" aria-label="Caméra">
    <span class="view" class:edit={app.viewMode === 'edit'} data-view={app.viewMode} title="Vue affichée : la caméra du scénario (plan) ou la caméra libre d'édition">
      {app.viewMode === 'edit' ? 'VUE D\'ÉDITION · libre, hors scénario' : 'VUE DU PLAN · caméra du scénario'}
    </span>
    <div class="vb">
    {#if app.viewMode === 'edit'}
      <IconButton icon="look-preview" pressed={app.lookPreview} onclick={() => (app.lookPreview = !app.lookPreview)} />
      {#if app.cameraNodes.length > 1}
        <select class="camsel" bind:value={app.camNode} aria-label="Nœud caméra à caler" title="Nœud caméra à caler">
          {#each app.cameraNodes as id}<option value={id}>{app.node(id)?.name ?? id}</option>{/each}
        </select>
      {/if}
      <IconButton icon="plan-from-view" extra={`nœud caméra « ${app.node(app.camNode)?.name ?? app.camNode} »`} primary disabled={!app.camNode} onclick={snapPlan} />
      <IconButton icon="view-plan" onclick={() => (app.viewMode = 'plan')} />
    {:else}
      <IconButton icon="view-edit" onclick={() => (app.viewMode = 'edit')} />
    {/if}
    </div>
  </div>
  {#if more}<ContextMenu items={moreItems} x={more.x} y={more.y} label="Autres boutons de la vue 3D" onpick={(id) => { more = null; btns.find((b) => b.id === id)?.run(); }} onclose={() => (more = null)} />{/if}
  {#if app.viewNotice.length}
    <div class="notice" role="status">
      <b>⚠ Position pilotée par la timeline</b>
      {#each app.viewNotice as w}<p>{w}</p>{/each}
      <IconButton icon="ok" onclick={() => (app.viewNotice = [])} />
    </div>
  {/if}
  <div class="tc">t = {app.t.toFixed(2)} s · seed {app.graph.seed}{#if app.selEnts.length} <span class="chip sel" title="Entités sélectionnées (Échap pour désélectionner)">{app.selEnts.length} sél.</span>{/if}</div>
</section>

<style>
  .vp { min-height: 0; position: relative; overflow: hidden; }
  .cv { position: absolute; inset: 0; background: #05080c; }
  .hdr { position: absolute; top: 30px; left: 8px; right: 8px; pointer-events: none; z-index: 2; }
  .bar { display: flex; align-items: center; gap: 8px; pointer-events: none; flex-wrap: nowrap; overflow: visible; min-width: 0; }
  .bar > * { pointer-events: auto; }
  .hdr.fl { top: 8px; }
  .grp { display: flex; gap: 4px; flex: none; } .grp.rt { margin-left: auto; }
  .mw { display: inline-flex; }
  .opts { position: absolute; top: 70px; right: 8px; max-width: calc(100% - 16px); box-sizing: border-box; padding: 10px 12px; display: grid; gap: 8px; width: 270px; z-index: 3; }
  .opts label { display: flex; gap: 8px; align-items: center; min-height: 28px; flex-wrap: wrap; }
  .opts select { width: auto; flex: 1; }
  .opts p { margin: 0; font-size: 11px; }
  .tc { position: absolute; left: 10px; bottom: 8px; max-width: calc(100% - 20px); display: flex; gap: 8px; align-items: center; flex-wrap: wrap; font-size: 11px; color: var(--accent); background: rgba(5, 8, 12, .6); padding: 1px 6px; }
  .fail { position: absolute; inset: 0; display: grid; place-items: center; color: var(--err); padding: 20px; text-align: center; }
  .chip.sel { color: #7dfcff; border-color: #7dfcff; padding: 4px 9px; }
  .vbar { position: absolute; left: 8px; right: 8px; bottom: 34px; display: flex; gap: 8px; align-items: center; justify-content: flex-end; flex-wrap: wrap; pointer-events: none; } .vbar > * { pointer-events: auto; }
  .vb { display: flex; gap: 4px; align-items: center; flex: none; }
  .view { min-width: 0; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 11px; letter-spacing: .08em; padding: 5px 10px; border: 1px solid var(--accent); color: var(--accent); background: rgba(5, 8, 12, .8); }
  .view.edit { border-color: var(--warn); color: var(--warn); }
  .camsel { width: auto; min-width: 140px; background: rgba(8, 13, 19, .9); }
  .rect { position: absolute; border: 1px dashed #7dfcff; background: rgba(125, 252, 255, .08); pointer-events: none; z-index: 2; }
  .notice { position: absolute; left: 50%; top: 120px; transform: translateX(-50%); width: min(520px, 90%); background: rgba(24, 18, 6, .94); border: 1px solid var(--warn); padding: 10px 14px; z-index: 4; display: grid; gap: 4px; }
  .notice p { margin: 0; color: var(--text); } .notice b { color: var(--warn); } .notice :global(.icb) { justify-self: end; }
  :global(.cv[data-view='edit']) { outline: 2px solid color-mix(in srgb, var(--warn) 70%, transparent); outline-offset: -2px; }
</style>
