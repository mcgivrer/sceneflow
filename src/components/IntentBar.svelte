<script lang="ts">
  import { onMount } from 'svelte';
  import { intent } from '../lib/intent.svelte';
  import HelpDialog from './HelpDialog.svelte';
  import IconButton from './IconButton.svelte';

  let help = $state(false);
  let hist = $state(false);
  const label = { available: 'Gemini Nano', downloadable: 'Nano téléchargeable', downloading: 'Nano en téléchargement', unavailable: 'mode démo', absent: 'mode démo' } as const;
  onMount(() => { intent.init(); });

  function key(e: KeyboardEvent) {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); intent.generate(); }
    else if (e.key === 'Escape' && intent.busy) { e.preventDefault(); e.stopPropagation(); intent.cancel(); }
  }
  /** Échap annule même quand le focus n'est pas dans la zone de saisie. */
  function winKey(e: KeyboardEvent) { if (e.key === 'Escape' && intent.busy && !help) { e.preventDefault(); intent.cancel(); } }
</script>

<svelte:window onkeydown={winKey} />

<div class="ib" role="search" aria-label="Décrire une scène">
  <input class="q" type="text" bind:value={intent.prompt} onkeydown={key} placeholder="Décris une scène ou une retouche… (Entrée = générer)" spellcheck="false" autocomplete="off"
    aria-label="Décris une scène ou une retouche" disabled={intent.busy} />
  <IconButton icon="generate" primary class="gen" busy={intent.busy && intent.what === 'gen'} disabled={intent.busy || !intent.prompt.trim()} label={intent.busy && intent.what === 'gen' ? 'Génération…' : undefined} onclick={() => intent.generate()} />
  <IconButton icon="refine" class="gen" busy={intent.busy && intent.what === 'refine'} disabled={intent.busy || !intent.prompt.trim()} label={intent.busy && intent.what === 'refine' ? 'Retouche…' : undefined} onclick={() => intent.refine()} />
  {#if intent.busy}<IconButton icon="cancel" class="cancel" onclick={() => intent.cancel()} />{/if}
  <div class="hw">
    <IconButton icon="history" active={hist} aria-expanded={hist} onclick={() => (hist = !hist)} />
    {#if hist}
      <div class="hp hud" role="group" aria-label="Historique des demandes">
        <div class="row"><span class="chip">{label[intent.status]}</span>{#if intent.lastMode}<span class="chip" class:warnc={intent.lastMode === 'demo'}>{intent.lastMode === 'demo' ? 'MODE DÉMO' : 'Gemini Nano'}</span>{/if}</div>
        {#each intent.history as h}
          <button class="mini" onclick={() => { intent.prompt = h.text; hist = false; }} title={h.log.join('\n')}>{h.kind === 'gen' ? '◆ scène' : '✎ retouche'} · {h.text}</button>
        {:else}<p class="dim">Aucune demande pour l'instant.</p>{/each}
        {#if intent.log.length}<ul class="log">{#each intent.log as l}<li class:err={l.startsWith('✗')}>{l}</li>{/each}</ul>{/if}
      </div>
    {/if}
  </div>
  <IconButton icon="help" class="help" aria-haspopup="dialog" onclick={() => (help = true)} />
  {#if intent.busy && intent.progress > 0 && intent.progress < 1}<span class="dim pg">Modèle {Math.round(intent.progress * 100)} %</span>{/if}
  <span class="sr" role="status" aria-live="polite">{intent.busy ? 'Génération en cours' : intent.errMsg || intent.note}</span>
  {#if intent.errMsg}<span class="err em" role="alert">{intent.errMsg}</span>{/if}
</div>
{#if help}<HelpDialog onclose={() => (help = false)} />{/if}

<style>
  .ib { display: flex; align-items: center; gap: 6px; flex: 1; min-width: 0; position: relative; }
  .q { flex: 1; min-width: 120px; height: 44px; min-height: 44px; }
  .hw { position: relative; }
  .hp { position: absolute; right: 0; top: 52px; width: min(440px, 80vw); z-index: 40; padding: 10px 12px; display: grid; gap: 6px; max-height: 60vh; overflow: auto; }
  .hp .mini { text-align: left; font-size: 11px; color: var(--muted); min-height: 32px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .row { display: flex; gap: 6px; } .hp p { margin: 0; } .log { margin: 0; padding-left: 18px; font-size: 12px; }
  .pg { font-size: 11px; } .em { position: absolute; top: 48px; left: 0; font-size: 11px; background: rgba(5, 8, 12, .9); padding: 2px 8px; z-index: 30; }
  .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  .ib :global(.icb.cancel) { border-color: var(--warn); color: var(--warn); }
  @media (max-width: 1000px) { .ib { flex-basis: 100%; order: 5; flex-wrap: wrap; } }
</style>
