<script lang="ts">
  import { app } from '../lib/app.svelte';
</script>

<div class="pb">
  {#if !app.problems.length}
    <p class="okc">✓ Aucun problème : le scénario compile et atteint End.</p>
  {:else}
    <ul>
      {#each app.problems as p}
        <li class={p.level}>
          <button onclick={() => (p.nodeId ? app.select(p.nodeId) : p.linkId ? app.select(null, p.linkId) : null)} disabled={!p.nodeId && !p.linkId}>
            <span class="lv">{p.level === 'error' ? '⛔' : '⚠'}</span><span>{p.msg}</span>
          </button>
        </li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  .pb { padding: 10px 12px; } ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
  li button { width: 100%; text-align: left; display: flex; gap: 8px; align-items: flex-start; min-height: 40px; }
  li.error button { border-color: color-mix(in srgb, var(--err) 55%, transparent); } li.warn button { border-color: color-mix(in srgb, var(--warn) 45%, transparent); }
  li.error .lv { color: var(--err); }
</style>
