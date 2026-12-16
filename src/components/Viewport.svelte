<script lang="ts">
  import { onMount } from 'svelte';
  import { app } from '../lib/app.svelte';
  import { Stage, MODES } from '../lib/stage';

  let host: HTMLDivElement;
  let stage: Stage | null = null;
  let failed = $state('');
  let showOpts = $state(false);
  let big = $state(false);
  let { onbig }: { onbig?: (v: boolean) => void } = $props();

  onMount(() => {
    try { stage = new Stage(host); if (import.meta.env.DEV || new URLSearchParams(location.search).has('debug')) (window as unknown as { __stage: Stage }).__stage = stage; }
    catch (e) { failed = (e as Error).message || 'WebGL indisponible'; }
    return () => stage?.dispose();
  });
  $effect(() => { const tl = app.tl; if (stage && tl) stage.setTimeline(tl); });
  $effect(() => { stage?.setTime(app.t); });
  $effect(() => { stage?.setMode(app.mode); });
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
  <div class="bar">
    <div class="seg" role="group" aria-label="Mode d'affichage">
      {#each MODES as m}
        <button class:on={app.mode === m.id} onclick={() => (app.mode = m.id)} title={m.hint}>{m.label}</button>
      {/each}
    </div>
    <div class="r">
      <button class:on={showOpts} onclick={() => (showOpts = !showOpts)} title="Options d'ombres et d'éclairage">Options</button>
      <button onclick={() => { big = !big; onbig?.(big); }} title="Agrandir / réduire le viewport">{big ? '⤡' : '⤢'}</button>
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
      <p class="dim">Coût : chaque lampe à ombre = 6 rendus de scène par image (cube shadow map) ; commencer à 2 lampes / 512 px.</p>
      <p class="dim">Trait/Face ignorent ces options ; Ombre force les ombres ; Matériau et Rendu les respectent (bloom : Rendu seulement).</p>
    </div>
  {/if}
  <div class="tc">t = {app.t.toFixed(2)} s · seed {app.graph.seed}</div>
</section>

<style>
  .vp { min-height: 0; position: relative; overflow: hidden; }
  .cv { position: absolute; inset: 0; background: #05080c; }
  .bar { position: absolute; top: 8px; left: 8px; right: 8px; display: flex; justify-content: space-between; gap: 8px; pointer-events: none; flex-wrap: wrap; }
  .bar > * { pointer-events: auto; }
  .seg { display: flex; } .seg button { border-radius: 0; background: rgba(8, 13, 19, .8); } .seg button + button { margin-left: -1px; }
  .r { display: flex; gap: 6px; } .r button { background: rgba(8, 13, 19, .8); }
  .opts { position: absolute; top: 50px; right: 8px; padding: 10px 12px; display: grid; gap: 8px; width: 270px; z-index: 3; }
  .opts label { display: flex; gap: 8px; align-items: center; min-height: 28px; flex-wrap: wrap; }
  .opts select { width: auto; flex: 1; }
  .opts p { margin: 0; font-size: 11px; }
  .tc { position: absolute; left: 10px; bottom: 8px; font-size: 11px; color: var(--accent); background: rgba(5, 8, 12, .6); padding: 1px 6px; }
  .fail { position: absolute; inset: 0; display: grid; place-items: center; color: var(--err); padding: 20px; text-align: center; }
</style>
