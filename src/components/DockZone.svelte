<script lang="ts">
  import { tick } from 'svelte';
  import { layout } from '../lib/layout.svelte';
  import { dockHost } from '../lib/hosts';
  import { VIEW_ICONS, VIEW_LABELS, isOpenIn, zoneBodySizes, zoneViews } from '../lib/dock';
  import type { Zone, ViewId } from '../lib/dock';
  import { MIN_BODY, dragSplit, focusIndex } from '../lib/accordion';
  import Splitter from './Splitter.svelte';
  import ViewGrip from './ViewGrip.svelte';
  import HeadCount from './HeadCount.svelte';
  import Icon from './Icon.svelte';
  import IconButton from './IconButton.svelte';
  import { tip } from '../lib/tooltip';

  /** Une zone : une vue seule (poignée en pastille) ou plusieurs vues empilées en accordéon. */
  let { zone }: { zone: Zone } = $props();
  let H = $state(0);
  // au doigt, les boutons de l'en-tête mesurent 44 px : l'en-tête aussi
  const headH = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches ? 44 : 36;
  const vs = $derived(zone.id === 'narrow' ? zone.views : zoneViews(layout.d, zone));
  const openOf = (v: ViewId) => (layout.narrow ? layout.d.last === v : isOpenIn(zone, v));
  const opened = $derived(vs.filter(openOf));
  const sizes = $derived(zoneBodySizes(opened, zone.h, H, vs.length, headH));
  const ownHud = $derived(!(vs.length === 1 && ['pal', 'vp', 'tl'].includes(vs[0])));
  const nextOpen = (v: ViewId) => opened[opened.indexOf(v) + 1] as ViewId | undefined;

  function setSize(v: ViewId, next: ViewId, val: number) {
    const r = dragSplit(sizes as Record<any, number>, v as any, next as any, val - sizes[v]);
    zone.h[v] = r[v as any]; zone.h[next] = r[next as any]; layout.save();
  }
  async function hkey(e: KeyboardEvent, v: ViewId) {
    const i = vs.indexOf(v);
    if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault(); layout.moveInZone(v, e.key === 'ArrowUp' ? -1 : 1); await tick(); document.getElementById('acch-' + v)?.focus(); return;
    }
    const j = focusIndex(e.key, i, vs.length);
    if (j !== null) { e.preventDefault(); document.getElementById('acch-' + vs[j])?.focus(); }
  }
  async function move(v: ViewId, dir: -1 | 1) { layout.moveInZone(v, dir); await tick(); document.getElementById('accm-' + v + (dir < 0 ? 'u' : 'd'))?.focus(); }
</script>

<div class="zone" class:hud={ownHud} data-zone={zone.id} role="group" aria-label="Zone : {vs.map((v) => VIEW_LABELS[v]).join(', ')}">
  {#if vs.length === 1}
    {#each vs as v (v)}<div class="slot" data-slot={v} use:dockHost={v}></div>{/each}
    {#if !layout.narrow}<div class="pill" class:side={vs[0] === 'pal'} data-pill><ViewGrip view={vs[0]} /></div>{/if}
  {:else}
    <div class="acc" bind:clientHeight={H} role="presentation">
      {#each vs as v, i (v)}
        {@const isOpen = openOf(v)}
        {@const nx = isOpen ? nextOpen(v) : undefined}
        <section class="sec" class:open={isOpen} data-sec={v} data-view={v}>
          <h3 class="hd" style:height="{headH}px">
            <button id="acch-{v}" class="tg" aria-expanded={isOpen} aria-controls="accp-{v}" onclick={() => layout.toggleView(v)} onkeydown={(e) => hkey(e, v)}
              use:tip={{ text: (isOpen ? 'Replier' : 'Déplier') + ' la section ' + VIEW_LABELS[v] }}>
              <span class="chev"><Icon name={isOpen ? 'collapse' : 'expand'} size={14} /></span>
              <Icon name={VIEW_ICONS[v]} size={16} />
              <span class="lbl">{VIEW_LABELS[v]}</span>
              <HeadCount view={v} />
            </button>
            <span class="mv">
              <IconButton id="accm-{v}u" icon="up" variant="ghost" compact size={14} disabled={i === 0} label="Monter la section {VIEW_LABELS[v]}" onclick={() => move(v, -1)} />
              <IconButton id="accm-{v}d" icon="down" variant="ghost" compact size={14} disabled={i === vs.length - 1} label="Descendre la section {VIEW_LABELS[v]}" onclick={() => move(v, 1)} />
              <ViewGrip view={v} />
            </span>
          </h3>
          <div id="accp-{v}" class="bd" role="region" aria-labelledby="acch-{v}" hidden={!isOpen} style:height={isOpen ? sizes[v] + 'px' : undefined}>
            <div class="slot" data-slot={v} use:dockHost={v}></div>
          </div>
          {#if nx}
            <div class="sp"><Splitter vertical={false} min={MIN_BODY} max={sizes[v] + sizes[nx] - MIN_BODY} def={zone.h[v] ?? 260} label="Hauteur de la section {VIEW_LABELS[v]}"
              bind:value={() => sizes[v], (val) => setSize(v, nx, val)} /></div>
          {/if}
        </section>
      {/each}
    </div>
  {/if}
</div>

<style>
  .zone { position: relative; width: 100%; height: 100%; min-height: 0; min-width: 0; overflow: hidden; display: grid; }
  .slot { min-height: 0; min-width: 0; display: grid; overflow: hidden; }
  .pill { position: absolute; top: 2px; left: 50%; transform: translateX(-50%); z-index: 8; display: flex; background: rgba(8, 13, 19, .72); border: 1px solid var(--line2); opacity: .55; transition: opacity .12s; }
  .pill.side { left: auto; right: 6px; transform: none; }   /* Palette : à droite, pour ne pas couvrir son titre */
  .pill:hover, .pill:focus-within { opacity: 1; }
  .acc { height: 100%; min-height: 0; overflow: auto; display: flex; flex-direction: column; }
  .sec { flex: none; }
  .hd { margin: 0; box-sizing: border-box; border-bottom: 1px solid var(--line2); display: flex; align-items: stretch; font: inherit; }
  .tg { flex: 1; min-width: 0; display: flex; align-items: center; gap: 8px; border: 0; border-radius: 0; background: transparent; text-align: left; padding: 0 10px; min-height: 36px; height: 100%; }
  .sec.open > .hd .tg { border-bottom: 2px solid var(--accent); color: var(--text); }
  .tg:focus-visible { outline: 1px solid var(--accent); outline-offset: -2px; }
  .chev { color: var(--accent); display: inline-flex; } .tg > :global(.ico) { color: var(--accent); } .lbl { font-weight: 600; }
  .mv { display: flex; align-items: center; gap: 2px; padding-right: 4px; }
  .bd { overflow: auto; min-height: 0; display: grid; } .bd[hidden] { display: none; }
  .sp { height: 8px; position: relative; }
</style>
