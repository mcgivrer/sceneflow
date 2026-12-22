<script lang="ts">
  import { app } from '../lib/app.svelte';
  import { KINDS, nodeIcon } from '../lib/catalog';
  import Icon from './Icon.svelte';
  import IconButton from './IconButton.svelte';

  let area: HTMLDivElement;
  const dur = $derived(Math.max(0.5, app.duration));
  const lanes = $derived.by(() => {
    const first = new Map<string, number>();
    for (const e of app.tl?.execs ?? []) if (!first.has(e.nodeId)) first.set(e.nodeId, e.t0);
    const order = new Map(app.graph.nodes.map((n, i) => [n.id, i]));
    return [...first.keys()].sort((a, b) => first.get(a)! - first.get(b)! || (order.get(a) ?? 0) - (order.get(b) ?? 0))
      .map((id) => ({ id, node: app.node(id), execs: app.tl!.execs.filter((e) => e.nodeId === id) }));
  });
  const ticks = $derived.by(() => {
    const step = dur > 40 ? 10 : dur > 16 ? 5 : dur > 8 ? 2 : 1;
    const out: number[] = [];
    for (let x = 0; x <= dur + 1e-6; x += step) out.push(x);
    return out;
  });
  const pct = (t: number) => `${(t / dur) * 100}%`;

  function seekFrom(e: PointerEvent) {
    const r = area.getBoundingClientRect();
    app.seek(((e.clientX - r.left) / r.width) * dur);
  }
  function down(e: PointerEvent) {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    app.playing = false;
    seekFrom(e);
  }
  function move(e: PointerEvent) { if ((e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId)) seekFrom(e); }
  function key(e: KeyboardEvent) {
    if (e.key === 'ArrowRight') app.seek(app.t + 0.1); else if (e.key === 'ArrowLeft') app.seek(app.t - 0.1);
  }
  function rollSeed() { app.mutate(() => { app.graph.seed = Math.floor(Math.random() * 9999) + 1; }, { structural: false }); }
  function setSeed(v: string) { const n = Math.floor(Number(v)); if (Number.isFinite(n)) app.mutate(() => { app.graph.seed = n; }, { key: 'seed' }); }
</script>

<section class="hud tlb">
  <div class="ctl">
    <IconButton icon="to-start" onclick={() => { app.playing = false; app.seek(0); }} />
    <IconButton icon={app.playing ? 'pause' : 'play'} primary active={app.playing} onclick={() => app.togglePlay()} />
    <select bind:value={app.speed} aria-label="Vitesse" style="width:78px">
      {#each [0.25, 0.5, 1, 2, 4] as s}<option value={s}>× {s}</option>{/each}
    </select>
    <span class="rd">{app.t.toFixed(2)} / {app.duration.toFixed(2)} s</span>
    <label class="seed">graine
      <input type="text" inputmode="numeric" value={app.graph.seed} onchange={(e) => setSeed(e.currentTarget.value)} style="width:74px" />
    </label>
    <IconButton icon="seed" onclick={rollSeed} />
    <span class="info dim">
      {#if app.compiling}compilation…{:else}compilé en {app.compileInfo.ms} ms ({app.compileInfo.mode === 'worker' ? 'Worker' : 'direct'}) · {app.tl?.execs.length ?? 0} exécutions{/if}
      {#if app.tl && !app.tl.endReached}<span class="warnc"> · End non atteint</span>{/if}
    </span>
  </div>
  <div class="lanes">
    <div class="lbl hd"></div>
    <div class="trk hd" bind:this={area} onpointerdown={down} onpointermove={move} onkeydown={key} role="slider" tabindex="0"
      aria-label="Tête de lecture" aria-valuemin="0" aria-valuemax={app.duration} aria-valuenow={app.t}>
      {#each ticks as x}<span class="tk" style="left:{pct(x)}">{x}s</span>{/each}
    </div>
    {#each lanes as l (l.id)}
      <div class="lbl" title={l.node?.name ?? l.id} style="--c:{l.node ? KINDS[l.node.type].color : '#888'}"
        class:sel={app.selNode === l.id}>
        <button class="ln" onclick={() => app.select(l.id)}>{#if l.node}<Icon name={nodeIcon(l.node.type)} size={12} />{/if} {l.id}</button>
      </div>
      <div class="trk" onpointerdown={down} onpointermove={move} role="presentation">
        {#each l.execs as e}
          {#if e.t1 - e.t0 < 1e-6}
            <i class="dia" style="left:{pct(e.t0)};--c:{l.node ? KINDS[l.node.type].color : '#888'}" class:past={app.t >= e.t0}></i>
          {:else}
            <i class="bar" style="left:{pct(e.t0)};width:{pct(e.t1 - e.t0)};--c:{l.node ? KINDS[l.node.type].color : '#888'};opacity:{0.45 + 0.55 * Math.min(1, e.dose)}" class:active={app.t >= e.t0 && app.t < e.t1}
              title="{e.nodeId} · {e.t0.toFixed(2)}→{e.t1.toFixed(2)} s · dose {e.dose}"></i>
          {/if}
        {/each}
      </div>
    {/each}
    <div class="head" style="left:calc(132px + (100% - 132px) * {app.t / dur})"></div>
  </div>
</section>

<style>
  .tlb { display: flex; flex-direction: column; min-height: 0; }
  .ctl { display: flex; align-items: center; gap: 8px; padding: 6px 10px; border-bottom: 1px solid var(--line2); flex-wrap: wrap; }
  .rd { color: var(--accent); min-width: 118px; font-variant-numeric: tabular-nums; }
  .seed { display: flex; gap: 6px; align-items: center; color: var(--muted); font-size: 11px; text-transform: uppercase; }
  .info { margin-left: auto; font-size: 11px; }
  .lanes { position: relative; display: grid; grid-template-columns: 132px 1fr; overflow: auto; flex: 1; min-height: 0; align-content: start; }
  .lbl { padding: 0 6px; border-right: 1px solid var(--line2); border-bottom: 1px solid rgba(143, 179, 201, .07); height: 20px; display: flex; align-items: center; position: sticky; left: 0; background: #0a1118; z-index: 2; }
  .lbl.sel { background: #12212c; }
  .ln { all: unset; cursor: pointer; font-size: 11px; color: var(--c); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; width: 100%; display: flex; align-items: center; gap: 5px; }
  .trk { position: relative; height: 20px; border-bottom: 1px solid rgba(143, 179, 201, .07); cursor: ew-resize; touch-action: none; }
  .trk.hd, .lbl.hd { height: 22px; position: sticky; top: 0; z-index: 3; background: #0c141c; }
  .tk { position: absolute; top: 4px; font-size: 10px; color: var(--dim); transform: translateX(-50%); }
  .bar { position: absolute; top: 4px; height: 12px; background: var(--c); border-radius: 2px; }
  .bar.active { box-shadow: 0 0 8px var(--c); }
  .dia { position: absolute; top: 5px; width: 9px; height: 9px; background: var(--c); transform: translateX(-50%) rotate(45deg); opacity: .45; }
  .dia.past { opacity: 1; }
  .head { position: absolute; top: 0; bottom: 0; width: 2px; background: #fff; box-shadow: 0 0 8px var(--accent); z-index: 4; pointer-events: none; }
</style>
