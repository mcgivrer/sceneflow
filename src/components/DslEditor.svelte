<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { app } from '../lib/app.svelte';
  import { graphToYaml, graphToJson, parseDsl, DSL_SCHEMA, INTENT_SCHEMA, OPS_SCHEMA } from '../lib/dsl';
  import { copyText } from '../lib/clipboard';
  import IconButton from './IconButton.svelte';
  import Icon from './Icon.svelte';
  import { tip } from '../lib/tooltip';

  let fmt = $state<'yaml' | 'json' | 'schema'>('yaml');
  let schemaSel = $state<'intent' | 'ops' | 'dsl'>('intent');
  let text = $state('');
  let errors = $state<string[]>([]);
  let focused = $state(false);
  let dirty = $state(false);
  let timer: ReturnType<typeof setTimeout> | undefined;

  const gen = () => (fmt === 'json' ? graphToJson(app.graph) : graphToYaml(app.graph));
  const schemaText = $derived(JSON.stringify(schemaSel === 'intent' ? INTENT_SCHEMA : schemaSel === 'ops' ? OPS_SCHEMA : DSL_SCHEMA, null, 2));

  $effect(() => {
    void app.ver; void fmt;
    untrack(() => { if (fmt !== 'schema' && !(focused && dirty)) { text = gen(); errors = []; dirty = false; } });
  });

  // La vue reste montée quand sa section est repliée ou déplacée : le texte est relu dès qu'elle redevient visible.
  let root = $state<HTMLDivElement>();
  onMount(() => {
    let shown = false;
    const ro = new ResizeObserver(() => {
      const now = !!root && root.offsetParent !== null;
      if (now && !shown && fmt !== 'schema' && !(focused && dirty)) { text = gen(); errors = []; dirty = false; }
      shown = now;
    });
    if (root) ro.observe(root);
    return () => ro.disconnect();
  });

  function apply(commit: boolean) {
    const r = parseDsl(text);
    errors = r.errors;
    if (r.graph && !r.errors.length) {
      app.setGraph(r.graph, 'dsl');
      if (commit) { dirty = false; text = gen(); }
    }
  }
  function input() { dirty = true; clearTimeout(timer); timer = setTimeout(() => apply(false), 700); }
  function blur() { focused = false; if (dirty) { clearTimeout(timer); apply(true); } }
  async function copy(t: string) { app.say((await copyText(t)) ? 'Copié dans le presse-papiers.' : 'Copie impossible : sélectionne le texte à la main.'); }
  function openFile(e: Event) {
    const f = (e.currentTarget as HTMLInputElement).files?.[0];
    if (!f) return;
    const fr = new FileReader();
    fr.onload = () => { text = String(fr.result ?? ''); dirty = true; apply(true); };
    fr.readAsText(f);
    (e.currentTarget as HTMLInputElement).value = '';
  }
</script>

<div class="dsl" bind:this={root}>
  <div class="row">
    <div class="seg">
      <button class:on={fmt === 'yaml'} aria-pressed={fmt === 'yaml'} onclick={() => (fmt = 'yaml')}>YAML</button>
      <button class:on={fmt === 'json'} aria-pressed={fmt === 'json'} onclick={() => (fmt = 'json')}>JSON</button>
      <button class:on={fmt === 'schema'} aria-pressed={fmt === 'schema'} onclick={() => (fmt = 'schema')}>Schémas</button>
    </div>
    <div class="grow"></div>
    {#if fmt === 'schema'}
      <IconButton icon="copy" label="Copier le schéma" tip="Copier le schéma sélectionné" onclick={() => copy(schemaText)} />
    {:else}
      <label class="file" use:tip={{ text: 'Ouvrir un fichier de scène (YAML ou JSON)' }}><input type="file" accept=".yaml,.yml,.json,.txt" onchange={openFile} aria-label="Ouvrir un fichier de scène" /><Icon name="open" size={18} /></label>
      <IconButton icon="copy" primary label={fmt === 'json' ? 'Copier le JSON' : 'Copier le YAML'} tip={fmt === 'json' ? 'Copier le JSON dans le presse-papiers' : 'Copier le YAML dans le presse-papiers'} onclick={() => copy(text)} />
    {/if}
  </div>
  {#if fmt === 'schema'}
    <div class="seg">
      <button class:on={schemaSel === 'intent'} aria-pressed={schemaSel === 'intent'} onclick={() => (schemaSel = 'intent')}>Intention (Nano)</button>
      <button class:on={schemaSel === 'ops'} aria-pressed={schemaSel === 'ops'} onclick={() => (schemaSel = 'ops')}>Retouches (Nano)</button>
      <button class:on={schemaSel === 'dsl'} aria-pressed={schemaSel === 'dsl'} onclick={() => (schemaSel = 'dsl')}>DSL complet</button>
    </div>
    <textarea readonly value={schemaText} spellcheck="false"></textarea>
    <p class="dim hint">Passé tel quel (objet) à session.prompt(texte, {'{'}responseConstraint{'}'}). Aucun champ ne porte de code JS.</p>
  {:else}
    <textarea bind:value={text} oninput={input} onfocus={() => (focused = true)} onblur={blur} spellcheck="false" aria-label="Éditeur du DSL"></textarea>
    {#if errors.length}
      <ul class="errs">{#each errors as e}<li>{e}</li>{/each}</ul>
    {:else}
      <p class="dim hint">{dirty ? 'Modifications en cours — appliquées automatiquement si valides.' : 'Édition ↔ graphe synchronisée. Le JSON est le format de référence ; le YAML en est la vue lisible.'}</p>
    {/if}
  {/if}
</div>

<style>
  .dsl { display: flex; flex-direction: column; gap: 8px; padding: 10px 12px; height: 100%; min-height: 0; }
  .row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; } .grow { flex: 1; }
  .seg { display: flex; } .seg button { border-radius: 0; } .seg button + button { margin-left: -1px; }
  textarea { flex: 1; min-height: 140px; font-size: 12px; overflow: auto; }
  .hint { font-size: 11px; margin: 0; }
  .errs { margin: 0; padding: 6px 6px 6px 22px; background: rgba(255, 107, 122, .1); border: 1px solid var(--err); color: var(--err); font-size: 12px; max-height: 90px; overflow: auto; }
  .file { position: relative; display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 32px; padding: 0; border: 1px solid var(--line2); border-radius: 3px; cursor: pointer; background: #090e14; }
  .file:hover, .file:focus-within { border-color: var(--accent); color: #fff; }
  @media (pointer: coarse) { .file { width: 44px; height: 44px; } }
  .file input { position: absolute; inset: 0; opacity: 0; cursor: pointer; width: 100%; }
</style>
