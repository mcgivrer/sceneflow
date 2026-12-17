<script lang="ts">
  import { onMount } from 'svelte';
  import { app } from '../lib/app.svelte';
  import { Stage, MODES } from '../lib/stage';
  import { layout } from '../lib/layout.svelte';
  import { mergeSelection, nextSelection } from '../lib/edit';

  let host: HTMLDivElement;
  let stage: Stage | null = null;
  let failed = $state('');
  let showOpts = $state(false);
  let big = $state(false);
  let rect = $state<{ x: number; y: number; w: number; h: number } | null>(null);
  let { onbig }: { onbig?: (v: boolean) => void } = $props();

  onMount(() => {
    try { stage = new Stage(host);
      stage.setEditState(app.loadEditView());
      stage.onPick = (id, shift) => app.setEntSelection(nextSelection(app.selEnts, id, shift));
      stage.onRect = (r, ids, shift) => {
        rect = r ? { x: Math.min(r.x0, r.x1), y: Math.min(r.y0, r.y1), w: Math.abs(r.x1 - r.x0), h: Math.abs(r.y1 - r.y0) } : null;
        if (ids) app.setEntSelection(mergeSelection(app.selEnts, ids, shift));
      };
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
  $effect(() => { void big; setTimeout(() => stage?.resize(), 30); });

  const optList = [
    ['shadows', 'Ombres temps réel'], ['softShadows', 'Ombres douces (PCF)'],
    ['envLighting', 'Éclairage du ciel (PMREM)'], ['bloom', 'Bloom']
  ] as const;
</script>

<section class="hud vp">
  <div class="cv" bind:this={host}></div>
  {#if failed}<div class="fail">Rendu 3D indisponible : {failed}</div>{/if}
  <div class="hdr">
  <div class="bar">
    <div class="seg" role="group" aria-label="Mode d'affichage">
      {#each MODES as m}
        <button class:on={app.mode === m.id} onclick={() => (app.mode = m.id)} title={m.hint}>{m.label}</button>
      {/each}
    </div>
    <div class="r">
      <button class:on={showOpts} onclick={() => (showOpts = !showOpts)} title="Options d'ombres et d'éclairage">Options</button>
      {#if layout.l.float.on}
        <button class:on={layout.l.float.full} onclick={() => { layout.l.float.full = !layout.l.float.full; layout.save(); }} title="Plein écran de la fenêtre (double-clic sur l'entête aussi)" aria-pressed={layout.l.float.full}>Plein écran</button>
        <button class="big" onclick={() => layout.attach()} title="Remettre la vue 3D dans la disposition">Rattacher</button>
      {:else}
        <button class="big" onclick={() => layout.detach()} title="Détacher la vue 3D en panneau flottant déplaçable et redimensionnable">Détacher</button>
        <button onclick={() => { big = !big; onbig?.(big); }} title="Agrandir / réduire le viewport">{big ? '⤡' : '⤢'}</button>
      {/if}
    </div>
  </div>
  <div class="tools" role="toolbar" aria-label="Outils de manipulation 3D">
    <div class="seg" role="group" aria-label="Outil">
      <button class="big" class:on={app.gizmoMode === 'select'} onclick={() => (app.gizmoMode = 'select')} title="Sélection seule (Q)" aria-pressed={app.gizmoMode === 'select'}>Sélection</button>
      <button class="big" class:on={app.gizmoMode === 'move'} onclick={() => (app.gizmoMode = 'move')} title="Déplacer (W)" aria-pressed={app.gizmoMode === 'move'}>Déplacer</button>
      <button class="big" class:on={app.gizmoMode === 'rotate'} onclick={() => (app.gizmoMode = 'rotate')} title="Tourner (E)" aria-pressed={app.gizmoMode === 'rotate'}>Tourner</button>
    </div>
    <button class="big" onclick={() => (app.gizmoSpace = app.gizmoSpace === 'world' ? 'local' : 'world')} title="Repère du gizmo : monde ou local (premier objet sélectionné)">Repère : {app.gizmoSpace === 'world' ? 'monde' : 'local'}</button>
    <button class="big" class:on={app.snapOn} onclick={() => (app.snapOn = !app.snapOn)} aria-pressed={app.snapOn} title="Aimantation : grille {app.snapGrid} m, angle {app.snapAngle}°">Aimant. {app.snapOn ? 'on' : 'off'}</button>
    {#if app.selEnts.length}<span class="chip sel" title="Entités sélectionnées (Échap pour désélectionner)">{app.selEnts.length} sél.</span>{/if}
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
    {#if app.viewMode === 'edit'}
      <label class="lk" title="Afficher l'ambiance de rendu du plan dans la vue d'édition"><input type="checkbox" bind:checked={app.lookPreview} /> Aperçu ambiance</label>
      <button class="big" onclick={() => (app.viewMode = 'plan')} title="Revenir à la caméra du scénario">Revenir à la vue du plan</button>
      {#if app.cameraNodes.length > 1}
        <select class="camsel" bind:value={app.camNode} aria-label="Nœud caméra à caler" title="Nœud caméra à caler">
          {#each app.cameraNodes as id}<option value={id}>{app.node(id)?.name ?? id}</option>{/each}
        </select>
      {/if}
      <button class="big primary" disabled={!app.camNode} onclick={snapPlan} title="Écrit position, point visé et focale du nœud caméra « {app.node(app.camNode)?.name ?? app.camNode} » d'après cette vue">Caler le plan sur cette vue</button>
    {:else}
      <button class="big" onclick={() => (app.viewMode = 'edit')} title="Caméra libre : clic droit = orbite, molette = zoom, Maj+clic droit = panoramique">Vue d'édition</button>
    {/if}
  </div>
  {#if app.viewNotice.length}
    <div class="notice" role="status">
      <b>⚠ Position pilotée par la timeline</b>
      {#each app.viewNotice as w}<p>{w}</p>{/each}
      <button onclick={() => (app.viewNotice = [])}>OK</button>
    </div>
  {/if}
  <div class="tc">t = {app.t.toFixed(2)} s · seed {app.graph.seed}</div>
</section>

<style>
  .vp { min-height: 0; position: relative; overflow: hidden; }
  .cv { position: absolute; inset: 0; background: #05080c; }
  .hdr { position: absolute; top: 8px; left: 8px; right: 8px; display: flex; flex-direction: column; gap: 6px; pointer-events: none; z-index: 2; }
  .bar { display: flex; justify-content: space-between; gap: 8px; pointer-events: none; flex-wrap: wrap; }
  .bar > * { pointer-events: auto; }
  .seg { display: flex; } .seg button { border-radius: 0; background: rgba(8, 13, 19, .8); } .seg button + button { margin-left: -1px; }
  .r { display: flex; gap: 6px; } .r button { background: rgba(8, 13, 19, .8); }
  .opts { position: absolute; top: 56px; right: 8px; padding: 10px 12px; display: grid; gap: 8px; width: 270px; z-index: 3; }
  .opts label { display: flex; gap: 8px; align-items: center; min-height: 28px; flex-wrap: wrap; }
  .opts select { width: auto; flex: 1; }
  .opts p { margin: 0; font-size: 11px; }
  .tc { position: absolute; left: 10px; bottom: 8px; font-size: 11px; color: var(--accent); background: rgba(5, 8, 12, .6); padding: 1px 6px; }
  .fail { position: absolute; inset: 0; display: grid; place-items: center; color: var(--err); padding: 20px; text-align: center; }
.tools { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; pointer-events: none; }
  .tools > * { pointer-events: auto; background: rgba(8, 13, 19, .82); }
  .tools .seg { background: none; } .tools .seg button.on { background: rgba(94, 230, 208, .18); }
  .chip.sel { color: #7dfcff; border-color: #7dfcff; padding: 4px 9px; }
  .vbar { position: absolute; right: 8px; bottom: 8px; display: flex; gap: 6px; align-items: center; flex-wrap: wrap; justify-content: flex-end; max-width: calc(100% - 150px); }
  .vbar button { background: rgba(8, 13, 19, .85); } .vbar button.primary { background: rgba(94, 230, 208, .22); }
  .view { font-size: 11px; letter-spacing: .08em; padding: 5px 10px; border: 1px solid var(--accent); color: var(--accent); background: rgba(5, 8, 12, .8); }
  .view.edit { border-color: var(--warn); color: var(--warn); }
  .lk { display: flex; align-items: center; gap: 6px; min-height: 44px; padding: 0 8px; background: rgba(8, 13, 19, .85); border: 1px solid var(--line2); font-size: 12px; }
  .camsel { width: auto; min-width: 140px; background: rgba(8, 13, 19, .9); }
  .rect { position: absolute; border: 1px dashed #7dfcff; background: rgba(125, 252, 255, .08); pointer-events: none; z-index: 2; }
  .notice { position: absolute; left: 50%; top: 120px; transform: translateX(-50%); width: min(520px, 90%); background: rgba(24, 18, 6, .94); border: 1px solid var(--warn); padding: 10px 14px; z-index: 4; display: grid; gap: 4px; }
  .notice p { margin: 0; color: var(--text); } .notice b { color: var(--warn); } .notice button { justify-self: end; min-height: 36px; }
  :global(.cv[data-view='edit']) { outline: 2px solid color-mix(in srgb, var(--warn) 70%, transparent); outline-offset: -2px; }
</style>
