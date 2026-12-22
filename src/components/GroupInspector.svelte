<script lang="ts">
  import { app } from '../lib/app.svelte';
  import { MATERIALS, LABELS } from '../lib/catalog';
  import { canPlace, membersOf, parentOf } from '../lib/groups';
  import type { V3 } from '../lib/groups';
  import { groupPath, groupsInOrder } from '../lib/scenemenu';
  import { materialDef } from '../lib/materials';
  import { layout } from '../lib/layout.svelte';
  import Icon from './Icon.svelte';
  import IconButton from './IconButton.svelte';

  /** Propriétés d'un groupe : place dans l'arbre, transformation autour du pivot, propriétés communes à ses membres. */
  let { id }: { id: string } = $props();
  const g = $derived(app.group(id));
  const mem = $derived(membersOf(app.graph, id));
  const nObj = $derived(mem.filter((n) => n.type === 'object').length), nLight = $derived(mem.length - nObj);
  const parents = $derived(groupsInOrder(app.graph).filter((x) => canPlace(app.graph, [id], x)));
  const drivers = $derived(app.graph.nodes.filter((n) => (n.type === 'animate' || n.type === 'script') && String(n.params.target ?? '').trim() === id));
  const f = (x: number | undefined, d = 0) => String(+(x ?? d).toFixed(3));
  const num = (s: string, old: number) => { const n = parseFloat(s.trim().replace(',', '.')); return Number.isFinite(n) ? n : old; };
  function vec(k: 'pos' | 'rot' | 'pivot', i: number, s: string) {
    const cur = [...(g?.[k] ?? [0, 0, 0])] as V3; cur[i] = num(s, cur[i]);
    if (k === 'pivot') app.setGroupPivot(id, cur); else app.setGroup(id, k, cur.every((x) => x === 0) ? undefined : cur);
  }
  const VECS = [['pos', 'Position (m)'], ['rot', 'Rotation (°)'], ['pivot', 'Pivot (m)']] as const;
</script>

{#if g}
  <div class="row between">
    <div class="ttl tt"><Icon name="group" size={16} /> Groupe</div>
    <span class="row acts">
      <IconButton icon={g.hidden ? 'hidden' : 'visible'} active={!!g.hidden} onclick={() => app.toggleFlag('hidden', { nodes: [], groups: [id] })} />
      <IconButton icon={g.locked ? 'locked' : 'unlocked'} active={!!g.locked} onclick={() => app.toggleFlag('locked', { nodes: [], groups: [id] })} />
      <IconButton icon="select-all" label="Sélectionner le contenu" tip="Sélectionner le contenu du groupe" onclick={() => app.selectContent(id)} />
      <IconButton icon="ungroup" onclick={() => app.ungroupSelection([id])} />
      <IconButton icon="delete" label="Supprimer le groupe et son contenu" tip="Supprimer le groupe et son contenu" onclick={() => app.removeItems([], [id])} />
    </span>
  </div>
  <p class="dim help">{nObj} objet{nObj > 1 ? 's' : ''} et {nLight} lampe{nLight > 1 ? 's' : ''}, sous-groupes compris. Déplace ou tourne le tout avec le gizmo, placé au pivot. Un nœud Animer ou Script peut viser « {id} ».</p>
  <label class="fld"><span>Identifiant</span><input value={id} readonly /></label>
  <label class="fld"><span>Nom affiché</span><input value={g.name ?? ''} placeholder={id} oninput={(e) => app.setGroup(id, 'name', e.currentTarget.value)} /></label>
  <label class="fld"><span>Rangé dans</span>
    <select value={parentOf(app.graph, id) ?? ''} onchange={(e) => app.placeItems([], [id], e.currentTarget.value || undefined)}>
      <option value="">Racine de la scène</option>{#each parents as p}<option value={p}>{groupPath(app.graph, p)}</option>{/each}
    </select></label>
  {#each VECS as [k, label]}
    <div class="fld2"><div class="row between"><span class="lab">{label}</span>{#if k === 'pivot'}<IconButton icon="pivot-center" compact size={14} onclick={() => app.centerPivot(id)} />{/if}</div>
      <div class="g3">{#each [0, 1, 2] as i}<input value={f(g[k]?.[i])} aria-label="{label} {'xyz'[i]}" inputmode="decimal" onchange={(e) => vec(k, i, e.currentTarget.value)} />{/each}</div></div>
  {/each}
  <label class="fld"><span>Échelle</span><input value={f(g.scale, 1)} inputmode="decimal" onchange={(e) => { const n = num(e.currentTarget.value, g!.scale ?? 1); app.setGroup(id, 'scale', n > 0 && n !== 1 ? n : undefined); e.currentTarget.value = f(app.group(id)?.scale, 1); }} /></label>

  <div class="sect">Propriétés communes</div>
  <div class="fld2"><div class="row between"><span class="lab">Matériau des objets</span>
      <span class="row"><IconButton icon="view-materials" compact size={14} label="Choisir dans Matériaux" tip="Choisir dans Matériaux : un clic y donne le matériau à tout le groupe" onclick={() => layout.reveal('mat')} />
      {#if g.material}<IconButton icon="unset" compact size={14} label="Rendre son matériau à chaque objet" tip="Rendre son matériau à chaque objet" onclick={() => app.setGroup(id, 'material', undefined)} />{/if}</span></div>
    <select value={g.material ?? ''} aria-label="Matériau des objets du groupe" onchange={(e) => app.setGroup(id, 'material', e.currentTarget.value || undefined)}>
      <option value="">Chacun le sien</option>
      {#each Object.keys(app.graph.materials ?? {}) as m}<option value={m}>{materialDef(m).label} (personnalisé)</option>{/each}
      {#each MATERIALS as m}<option value={m}>{LABELS[m] ?? m}</option>{/each}
    </select></div>
  <div class="fld2"><div class="row between"><span class="lab">Couleur des objets</span>{#if g.color}<IconButton icon="unset" compact size={14} label="Rendre sa couleur à chaque objet" tip="Rendre sa couleur à chaque objet" onclick={() => app.setGroup(id, 'color', undefined)} />{/if}</div>
    {#if g.color}<input type="color" value={g.color} aria-label="Couleur des objets du groupe" oninput={(e) => app.setGroup(id, 'color', e.currentTarget.value)} />
    {:else}<IconButton icon="edit" text="chacun la sienne" class="unset" label="Définir une couleur commune" onclick={() => app.setGroup(id, 'color', '#5ee6d0')} />{/if}</div>
  <div class="fld2"><div class="row between"><span class="lab">Éclat des objets</span>{#if g.emissive !== undefined}<IconButton icon="unset" compact size={14} label="Rendre son éclat à chaque objet" tip="Rendre son éclat à chaque objet" onclick={() => app.setGroup(id, 'emissive', undefined)} />{/if}</div>
    {#if g.emissive !== undefined}<div class="row"><input type="range" min="0" max="5" step="0.1" value={g.emissive} aria-label="Éclat des objets du groupe" oninput={(e) => app.setGroup(id, 'emissive', +e.currentTarget.value)} /><span class="val">{f(g.emissive)}</span></div>
    {:else}<IconButton icon="edit" text="selon le matériau" class="unset" label="Définir un éclat commun" onclick={() => app.setGroup(id, 'emissive', 1)} />{/if}</div>
  {#if nLight || g.intensity !== undefined}
    <div class="fld2"><span class="lab">Intensité des lampes (×)</span>
      <div class="row"><input type="range" min="0" max="3" step="0.05" value={g.intensity ?? 1} aria-label="Intensité des lampes du groupe" oninput={(e) => { const n = +e.currentTarget.value; app.setGroup(id, 'intensity', n === 1 ? undefined : n); }} /><span class="val">{f(g.intensity, 1)}</span></div></div>
  {/if}
  <label class="row chk"><input type="checkbox" checked={g.shadows !== false} onchange={(e) => app.setGroup(id, 'shadows', e.currentTarget.checked ? undefined : false)} /> Projette des ombres</label>
  {#if drivers.length}<p class="dim help">Animé par {#each drivers as d, i}{i ? ', ' : ''}<button class="lnk" onclick={() => app.select(d.id)}>{d.name ?? d.id}</button>{/each}.</p>{/if}
{/if}

<style>
  .row { display: flex; gap: 8px; align-items: center; } .between { justify-content: space-between; } .acts { gap: 4px; flex-wrap: wrap; justify-content: flex-end; }
  .tt { display: inline-flex; align-items: center; gap: 6px; color: var(--warn); }
  .help { margin: 0; font-size: 12px; } .g3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
  .fld2 { display: grid; gap: 4px; } .lab { font-size: 11px; color: var(--muted); text-transform: uppercase; letter-spacing: .08em; }
  .sect { font-size: 11px; letter-spacing: .14em; text-transform: uppercase; color: var(--warn); border-bottom: 1px solid var(--line2); padding: 6px 0 2px; }
  .val { min-width: 40px; text-align: right; } .chk { min-height: 32px; }
  .lnk { background: none; border: 0; padding: 0; min-height: 0; color: var(--accent); text-decoration: underline; }
</style>
