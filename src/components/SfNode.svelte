<script lang="ts">
  import { Handle, Position } from '@xyflow/svelte';
  import { app } from '../lib/app.svelte';
  import { KINDS, summary, nodeIcon } from '../lib/catalog';
  import Icon from './Icon.svelte';
  import { effective, groupOf } from '../lib/groups';

  let { id, selected }: { id: string; selected?: boolean } = $props();
  const hl = $derived(app.entCounts[id] ?? 0);
  const n = $derived(app.node(id));
  const spec = $derived(n ? KINDS[n.type] : undefined);
  const st = $derived(app.status[id] ?? { state: 'wait', n: 0 });
  const prob = $derived(app.problems.find((p) => p.nodeId === id && p.level === 'error') ? 'error' : app.problems.find((p) => p.nodeId === id) ? 'warn' : '');
  const dur = $derived(n && spec && spec.duration !== null ? (n.duration ?? spec.duration) : null);
  const gid = $derived(n ? groupOf(app.graph, n) : undefined);
  const eff = $derived(n && (n.type === 'object' || n.type === 'light') ? effective(app.graph, n) : null);
  const badge = $derived(
    st.state === 'run' ? '◉ en cours' : st.state === 'done' ? (st.n > 1 ? `✓ ×${st.n}` : '✓') : '○ attente'
  );
</script>

{#if n && spec}
  <div class="sfn" class:sel={selected} class:ents={hl > 0} class:rv={app.runView} class:p-err={prob === 'error'} data-state={st.state} style="--c:{spec.color}">
    {#if spec.in}<Handle type="target" position={Position.Left} />{/if}
    <div class="hd">
      <span class="gl"><Icon name={nodeIcon(n.type)} size={14} /></span>
      <span class="tt">{n.name ?? spec.label}</span>
      {#if hl > 1}<span class="inst" title="{hl} instances sélectionnées dans la vue 3D">{hl} instances</span>{/if}
      {#if prob}<span class="pb" title="Problème de validation">{prob === 'error' ? '⛔' : '⚠'}</span>{/if}
    </div>
    <div class="id">{id} · {spec.label}{#if dur !== null && dur !== 0} · {dur} s{/if}</div>
    {#if gid || eff?.hidden || eff?.locked}<div class="gr" title={gid ? 'Groupe de la scène' : undefined}>{#if gid}<Icon name="group" size={11} /><span class="gn">{app.group(gid)?.name ?? gid}</span>{/if}{#if eff?.hidden}<Icon name="hidden" size={12} />{/if}{#if eff?.locked}<Icon name="locked" size={11} />{/if}</div>{/if}
    {#if summary(n.type, n.params)}<div class="sm">{summary(n.type, n.params)}</div>{/if}
    {#if app.runView}
      <div class="bd">
        <span class="badge {st.state}">{badge}</span>
        {#if n.type === 'loop' && st.n > 0}<span class="chip">i = {st.loopI ?? 0}/{n.params.count}</span>{/if}
      </div>
    {/if}
    {#if spec.out}<Handle type="source" position={Position.Right} />{/if}
  </div>
{/if}

<style>
  .sfn { width: 190px; background: rgba(10, 16, 23, .94); border: 1px solid color-mix(in srgb, var(--c) 55%, #000); border-left: 4px solid var(--c); border-radius: 4px; padding: 7px 10px 8px; font-family: var(--mono); color: var(--text); box-shadow: 0 0 0 0 transparent; transition: opacity .15s, box-shadow .15s; }
  .sfn.sel { box-shadow: 0 0 0 2px var(--c), 0 0 18px color-mix(in srgb, var(--c) 55%, transparent); }
  /* surbrillance « entités sélectionnées en 3D » : bordure pointillée animée (distincte de la sélection du nœud) */
  .sfn.ents { position: relative; }
  .sfn.ents::after { content: ''; position: absolute; inset: -6px; pointer-events: none; border-radius: 6px;
    --d: #7dfcff;
    background:
      repeating-linear-gradient(90deg, var(--d) 0 8px, transparent 8px 14px) top left / 100% 2px no-repeat,
      repeating-linear-gradient(90deg, var(--d) 0 8px, transparent 8px 14px) bottom left / 100% 2px no-repeat,
      repeating-linear-gradient(0deg, var(--d) 0 8px, transparent 8px 14px) top left / 2px 100% no-repeat,
      repeating-linear-gradient(0deg, var(--d) 0 8px, transparent 8px 14px) top right / 2px 100% no-repeat;
    animation: ants .9s linear infinite; filter: drop-shadow(0 0 4px rgba(125, 252, 255, .7)); }
  @keyframes ants { to { background-position: 14px 0, -14px 100%, 0 -14px, 100% 14px; } }
  @media (prefers-reduced-motion: reduce) { .sfn.ents::after { animation: none; } }
  .inst { font-size: 10px; padding: 0 6px; border: 1px solid #7dfcff; color: #7dfcff; border-radius: 9px; white-space: nowrap; }
  .sfn.rv[data-state='wait'] { opacity: .6; }
  .sfn.rv[data-state='run'] { box-shadow: 0 0 14px color-mix(in srgb, var(--c) 70%, transparent); border-color: var(--c); }
  .sfn.p-err { border-color: var(--err); }
  .hd { display: flex; align-items: center; gap: 6px; font-weight: 700; font-size: 13px; }
  .gl { color: var(--c); width: 16px; display: inline-flex; justify-content: center; }
  .tt { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1; }
  .id { font-size: 10px; color: var(--dim); margin-top: 1px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .gr { display: flex; align-items: center; gap: 5px; font-size: 10px; color: var(--warn); margin-top: 3px; } .gn { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .sm { font-size: 11px; color: var(--muted); margin-top: 4px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .bd { margin-top: 6px; display: flex; gap: 6px; align-items: center; }
  .badge { font-size: 10px; padding: 1px 7px; border-radius: 9px; border: 1px solid var(--line2); color: var(--dim); }
  .badge.run { color: #061014; background: var(--c); border-color: var(--c); animation: pulse 1s ease-in-out infinite; }
  .badge.done { color: var(--ok); border-color: color-mix(in srgb, var(--ok) 50%, transparent); }
  @keyframes pulse { 50% { opacity: .55; } }
  :global(.svelte-flow__handle) { width: 10px; height: 10px; background: #0b1219; border: 2px solid var(--accent); }
  :global(.svelte-flow__handle.connectingto), :global(.svelte-flow__handle:hover) { background: var(--accent); }
</style>
