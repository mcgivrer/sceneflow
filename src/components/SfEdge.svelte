<script lang="ts">
  import { BaseEdge, EdgeLabel, getBezierPath } from '@xyflow/svelte';
  import { app } from '../lib/app.svelte';

  let { id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, markerEnd, selected }:
    { id: string; sourceX: number; sourceY: number; targetX: number; targetY: number; sourcePosition: any; targetPosition: any; markerEnd?: string; selected?: boolean } = $props();

  const l = $derived(app.link(id));
  const back = $derived(app.backLinks.has(id));
  const geo = $derived.by(() => {
    if (!back) { const [p, lx, ly] = getBezierPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition }); return { p, lx, ly }; }
    const dy = Math.max(sourceY, targetY) + 70;
    return { p: `M${sourceX},${sourceY} C${sourceX + 100},${dy} ${targetX - 100},${dy} ${targetX},${targetY}`, lx: (sourceX + targetX) / 2, ly: (sourceY + targetY + 6 * dy) / 8 };
  });
  const slot = $derived(app.labelSlots.get(id) ?? { dx: 0, dy: 0 });
  const times = $derived(app.tl?.linkTimes[id] ?? []);
  const hits = $derived(app.tl?.linkHits[id] ?? 0);
  const fired = $derived(app.runView && times.some((x) => x <= app.t + 1e-9));
  const pulse = $derived(app.runView && times.some((x) => x <= app.t + 1e-9 && app.t - x < 0.7));
  const never = $derived(app.runView && !!app.tl && hits === 0);
  const stroke = $derived(pulse ? '#ffffff' : fired ? '#5ee6d0' : back ? '#3a8d99' : '#4a6477');
</script>

<BaseEdge {id} path={geo.p} {markerEnd} interactionWidth={22}
  style="stroke:{stroke};stroke-width:{selected ? 3.2 : pulse ? 3 : 1.8};{never || back ? 'stroke-dasharray:6 5;' : ''}{never ? 'opacity:.45;' : ''}{pulse ? 'filter:drop-shadow(0 0 4px #5ee6d0);' : ''}" />
{#if l && (l.name || l.if || (l.weight !== undefined && l.weight !== 1) || (app.runView && hits > 1))}
  <EdgeLabel x={geo.lx + slot.dx} y={geo.ly + slot.dy} selectEdgeOnClick>
    <div class="el" class:sel={selected} class:fired>
      {#if l.name}<b>{l.name}</b>{/if}
      {#if l.if}<span class="if">si {l.if}</span>{/if}
      {#if l.weight !== undefined && l.weight !== 1}<span class="w">w {l.weight}</span>{/if}
      {#if app.runView && hits > 1}<span class="n">×{hits}</span>{/if}
    </div>
  </EdgeLabel>
{/if}

<style>
  .el { display: flex; gap: 5px; align-items: center; background: rgba(8, 13, 19, .92); border: 1px solid var(--line2); border-radius: 3px; padding: 1px 6px; font: 11px var(--mono); color: var(--muted); white-space: nowrap; }
  .el.fired { border-color: color-mix(in srgb, var(--accent) 55%, transparent); }
  .el.sel { border-color: var(--accent); }
  b { color: var(--text); font-weight: 600; }
  .if { color: var(--warn); } .w { color: var(--accent2); } .n { color: var(--ok); }
  :global(.svelte-flow__edge-path) { transition: stroke .12s; }
</style>
