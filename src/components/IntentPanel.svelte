<script lang="ts">
  import { onMount } from 'svelte';
  import { app } from '../lib/app.svelte';
  import { nanoStatus, intentFromText, retouch } from '../lib/nano';
  import type { NanoState } from '../lib/nano';

  let status = $state<NanoState>('absent');
  let prompt = $state('Une ruelle de nuit sous la pluie, 3 caisses rouges et un personnage, travelling');
  let busy = $state(false);
  let progress = $state(0);
  let log = $state<string[]>([]);
  let note = $state('');
  let lastMode = $state<'nano' | 'demo' | ''>('');
  let intentJson = $state('');

  onMount(async () => { status = await nanoStatus(); });

  const label: Record<NanoState, string> = {
    available: 'Gemini Nano disponible', downloadable: 'Gemini Nano téléchargeable', downloading: 'Gemini Nano en téléchargement',
    unavailable: 'Gemini Nano indisponible', absent: 'API LanguageModel absente'
  };
  const examples = [
    'Esplanade au crépuscule, brouillard, 5 sphères bleues, vaisseau, plongée',
    'Désert en plein jour avec un personnage et 4 cylindres, orbite',
    'Studio, un cube métal et une enseigne néon, contre-plongée'
  ];

  async function generate() {
    busy = true; log = []; progress = 0;
    try {
      const r = await intentFromText(prompt, (p) => (progress = p));
      app.replaceGraph(r.graph);
      lastMode = r.mode; note = r.note;
      intentJson = JSON.stringify(r.intent, null, 2);
      log = [`Graphe généré : ${r.graph.nodes.length} nœuds, ${r.graph.links.length} liens.`];
    } finally { busy = false; }
  }
  async function refine() {
    busy = true; log = []; progress = 0;
    try {
      const r = await retouch(prompt, app.graph);
      lastMode = r.mode; note = r.note; log = r.log;
      if (r.graph !== app.graph && r.log.some((l) => /^[+~−]/.test(l))) app.setGraph(r.graph);
    } finally { busy = false; }
  }
</script>

<div class="int">
  <div class="row">
    <span class="chip" class:okc={status === 'available'}>{label[status]}</span>
    {#if lastMode}<span class="chip" class:warnc={lastMode === 'demo'}>{lastMode === 'demo' ? 'MODE DÉMO (mots-clés)' : 'Gemini Nano'}</span>{/if}
  </div>
  <p class="dim hint">« Intention puis retouches » : le premier prompt produit un JSON contraint (décor, heure, météo, objets du catalogue) compilé en graphe ; ensuite, de petites opérations (ajouter un nœud, relier, régler). L'assistant n'écrit jamais de JS.</p>
  <label class="fld"><span>Ta demande</span>
    <textarea bind:value={prompt} rows="3" spellcheck="false" style="white-space:pre-wrap"></textarea>
  </label>
  <div class="row">
    <button class="primary" disabled={busy || !prompt.trim()} onclick={generate}>Générer la scène</button>
    <button class="big" disabled={busy || !prompt.trim()} onclick={refine} title="Applique la demande comme retouche du graphe actuel">Retoucher le graphe</button>
  </div>
  {#if busy && progress > 0 && progress < 1}<div class="dim">Téléchargement du modèle : {Math.round(progress * 100)} %</div>{/if}
  <div class="ex">
    {#each examples as e}<button class="mini" onclick={() => (prompt = e)}>{e}</button>{/each}
    <button class="mini" onclick={() => (prompt = 'ajoute une caisse rouge et mets du brouillard')}>Retouche : ajoute une caisse rouge et mets du brouillard</button>
  </div>
  {#if note}<p class="muted hint">{note}</p>{/if}
  {#if log.length}<ul class="log">{#each log as l}<li class:err={l.startsWith('✗')}>{l}</li>{/each}</ul>{/if}
  {#if intentJson}<details><summary class="dim">Intention structurée (JSON)</summary><pre>{intentJson}</pre></details>{/if}
</div>

<style>
  .int { display: flex; flex-direction: column; gap: 9px; padding: 10px 12px 16px; }
  .row { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
  .hint { font-size: 11px; margin: 0; }
  .ex { display: flex; flex-direction: column; gap: 4px; }
  .mini { text-align: left; min-height: 30px; font-size: 11px; color: var(--muted); }
  .log { margin: 0; padding-left: 18px; font-size: 12px; } pre { font-size: 11px; overflow: auto; background: #04080c; padding: 8px; margin: 4px 0 0; }
</style>
