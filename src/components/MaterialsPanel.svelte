<script lang="ts">
  import { app } from '../lib/app.svelte';
  import { materialDef } from '../lib/materials';
  import MaterialEditor from './MaterialEditor.svelte';

  // Section « Matériaux » : banque de matériaux synchronisée avec la sélection (vue 3D ou graphe).
  const ids = $derived(app.materialTargets);
  const nodes = $derived(ids.map((i) => app.node(i)).filter((n) => !!n));
  const mats = $derived([...new Set(nodes.map((n) => String(n!.params.material ?? 'matte')))]);
  const grp = $derived(app.group(app.selGroup));
  const value = $derived(grp ? (grp.material ?? '') : (mats[0] ?? 'matte'));
  const col = $derived(typeof nodes[0]?.params.color === 'string' && !String(nodes[0]!.params.color).startsWith('=') ? String(nodes[0]!.params.color) : undefined);
</script>

<div class="mp">
  {#if grp}
    <p class="note" data-testid="mat-target">Cible : <b>groupe « {grp.name ?? grp.id} »</b><span class="dim"> · {grp.material ? 'matériau commun : ' + materialDef(grp.material).label : 'chaque objet garde le sien tant que rien n\'est choisi'}</span></p>
  {:else if !ids.length}
    <p class="dim note">Aucun objet sélectionné : sélectionne un objet dans la vue 3D ou un nœud Objet dans le graphe, puis clique un matériau pour le lui appliquer. Tu peux déjà parcourir la banque.</p>
  {:else}
    <p class="note" data-testid="mat-target">
      Cible : <b>{ids.length > 1 ? `${ids.length} nœuds Objet` : (nodes[0]?.name ?? ids[0])}</b>
      {#if mats.length > 1}<span class="dim"> · matériaux différents ({mats.map((m) => materialDef(m).label).join(', ')})</span>{:else}<span class="dim"> · {materialDef(value).label}</span>{/if}
    </p>
  {/if}
  <MaterialEditor value={grp || ids.length ? value : ''} color={col} onpick={(id) => app.setMaterial(id)} />
</div>

<style>
  .mp { padding: 10px 12px 14px; display: grid; gap: 8px; } .note { margin: 0; font-size: 12px; }
</style>
