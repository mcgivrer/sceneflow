<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { intent } from '../lib/intent.svelte';
  import IconButton from './IconButton.svelte';

  let { onclose }: { onclose: () => void } = $props();
  let box: HTMLDivElement;
  let opener: HTMLElement | null = null;
  /** Place la popup sous <body> : l'en-tête (backdrop-filter) crée un contexte qui limiterait position:fixed. */
  function portal(node: HTMLElement) { document.body.appendChild(node); return { destroy() { node.remove(); } }; }

  const examples = [
    'Une ruelle de nuit sous la pluie, 3 caisses rouges et un personnage, travelling',
    'Esplanade au crépuscule, brouillard, 5 sphères bleues, vaisseau, plongée',
    'Désert en plein jour avec un personnage et 4 cylindres, orbite',
    'Studio, un cube métal et une enseigne néon, contre-plongée'
  ];
  const refines = ['ajoute une caisse rouge et mets du brouillard', 'passe en plein jour', 'mets de la pluie', 'relie hero à end', 'durée de camA à 6 s'];
  const pick = (t: string) => { intent.prompt = t; onclose(); };

  onMount(() => {
    opener = document.activeElement as HTMLElement;
    tick().then(() => box.querySelector<HTMLElement>('button')?.focus());
    return () => opener?.focus();
  });
  /** Focus piégé dans la popup ; Échap ferme. */
  function key(e: KeyboardEvent) {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onclose(); return; }
    if (e.key !== 'Tab') return;
    const f = [...box.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')].filter((x) => !x.hasAttribute('disabled'));
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
</script>

<div class="scrim" use:portal role="presentation" onpointerdown={(e) => { if (e.target === e.currentTarget) onclose(); }}>
  <div class="dlg hud" role="dialog" aria-modal="true" aria-labelledby="hlp-t" tabindex="-1" bind:this={box} onkeydown={key}>
    <div class="hd"><h2 id="hlp-t" class="ttl">Aide · décrire une scène</h2><IconButton icon="close" label="Fermer l'aide" onclick={onclose} /></div>
    <p>Écris une phrase dans la zone du haut puis <b>Entrée</b> (ou <b>Générer</b>) : l'assistant produit une intention structurée (décor, heure, météo, objets du catalogue, mouvement de caméra) compilée en graphe. <b>Échap</b> annule une génération en cours.</p>
    <p>« <b>Retoucher</b> » applique la phrase comme petite opération sur le graphe actuel (ajouter un nœud, relier, régler). L'assistant n'écrit jamais de JavaScript. Sans Gemini Nano, le mode démo comprend des mots-clés.</p>
    <h3>Exemples de scènes</h3>
    <ul>{#each examples as e}<li><button class="mini" onclick={() => pick(e)}>{e}</button></li>{/each}</ul>
    <h3>Exemples de retouches</h3>
    <ul>{#each refines as e}<li><button class="mini" onclick={() => pick(e)}>{e}</button></li>{/each}</ul>
    {#if intent.intentJson}<details><summary class="dim">Dernière intention structurée (JSON)</summary><pre>{intent.intentJson}</pre></details>{/if}
  </div>
</div>

<style>
  .scrim { position: fixed; inset: 0; background: rgba(2, 5, 8, .6); z-index: 90; display: grid; place-items: center; padding: 16px; }
  .dlg { width: min(640px, 100%); max-height: 86vh; overflow: auto; padding: 14px 18px 18px; display: grid; gap: 8px; background: var(--panel); }
  .hd { display: flex; justify-content: space-between; align-items: center; } h2 { margin: 0; } h3 { margin: 6px 0 0; font-size: 12px; color: var(--accent); letter-spacing: .1em; text-transform: uppercase; }
  p { margin: 0; } ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
  .mini { text-align: left; width: 100%; min-height: 34px; font-size: 12px; color: var(--muted); }
  pre { font-size: 11px; overflow: auto; background: #04080c; padding: 8px; margin: 4px 0 0; }
</style>
