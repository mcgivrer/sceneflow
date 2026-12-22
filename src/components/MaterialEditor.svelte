<script lang="ts">
  import { app } from '../lib/app.svelte';
  import { MATERIAL_BANK, FAMILIES, BUMP_KINDS, BUMP_LABELS, materialDef } from '../lib/materials';
  import type { MaterialDef, BumpKind } from '../lib/materials';
  import { previewUrl } from '../lib/matpreview';
  import IconButton from './IconButton.svelte';

  let { value, color, onpick }: { value: string; color?: string; onpick: (id: string) => void } = $props();
  const custom = $derived(Object.values(app.graph.materials ?? {}));
  const cur = $derived(materialDef(value));
  const isCustom = $derived(!!app.graph.materials?.[value]);
  let fam = $state('');
  const activeFam = $derived(fam || (isCustom ? 'perso' : cur.family));
  const list = $derived(activeFam === 'perso' ? custom : MATERIAL_BANK.filter((m) => m.family === activeFam));
  const thumb = (m: MaterialDef) => previewUrl(m, m.fixed ? undefined : color);

  function personalize() {
    let id = `perso_${cur.id}`, k = 2;
    while (app.graph.materials?.[id] || MATERIAL_BANK.some((m) => m.id === id)) id = `perso_${cur.id}_${k++}`;
    app.mutate(() => {
      (app.graph.materials ??= {})[id] = { ...cur, id, label: `${cur.label} (perso)`, fixed: false };
    }, { structural: true });
    fam = 'perso'; onpick(id);
  }
  function edit<K extends keyof MaterialDef>(k: K, v: MaterialDef[K]) {
    const m = app.graph.materials?.[value];
    if (m) app.mutate(() => { (m as MaterialDef)[k] = v; }, { key: `mat.${value}.${k}` });
  }
  function remove() {
    const id = value;
    app.mutate(() => {
      delete app.graph.materials?.[id];
      if (app.graph.materials && !Object.keys(app.graph.materials).length) delete app.graph.materials;
      for (const n of app.graph.nodes) if (n.params.material === id) n.params.material = 'matte';
    }, { structural: true });
    fam = ''; onpick('matte');
  }
  const num = (e: Event) => parseFloat((e.currentTarget as HTMLInputElement).value);
</script>

<div class="me">
  <div class="fams">
    {#each FAMILIES as f}<button class="mini" class:on={activeFam === f.id} onclick={() => (fam = f.id)}>{f.label}</button>{/each}
    {#if custom.length}<button class="mini" class:on={activeFam === 'perso'} onclick={() => (fam = 'perso')}>Perso ({custom.length})</button>{/if}
  </div>
  <div class="grid">
    {#each list as m (m.id)}
      <button class="th" class:on={m.id === value} onclick={() => onpick(m.id)} title={m.label} aria-label={m.label} aria-pressed={m.id === value}>
        {#if thumb(m)}<img src={thumb(m)} alt="" width="48" height="48" />{:else}<span class="ph" style="background:{m.color}"></span>{/if}
        <span>{m.label}</span>
      </button>
    {/each}
  </div>
  <div class="cur"><b>{cur.label}</b> <span class="dim">· {value}{cur.fixed ? ' · couleur propre' : ''}</span></div>
  {#if isCustom}
    <div class="ed">
      <label class="fld"><span>Nom</span><input value={cur.label} oninput={(e) => edit('label', e.currentTarget.value)} /></label>
      <label class="fld"><span>Couleur du matériau</span><span class="row"><input type="color" value={cur.color} oninput={(e) => edit('color', e.currentTarget.value)} />
        <label class="chk"><input type="checkbox" checked={!!cur.fixed} onchange={(e) => edit('fixed', e.currentTarget.checked)} /> imposer (ignore la couleur de l'objet)</label></span></label>
      {#each [['roughness', 'Rugosité', 0, 1, 0.01], ['metalness', 'Métal', 0, 1, 0.01], ['clearcoat', 'Vernis', 0, 1, 0.01], ['emissive', 'Émission', 0, 3, 0.05], ['opacity', 'Opacité', 0.05, 1, 0.01], ['bumpScale', 'Relief', 0, 3, 0.05], ['scale', 'Échelle du relief', 1, 12, 1]] as [k, lab, lo, hi, st]}
        <label class="fld"><span>{lab} · {(cur[k as keyof MaterialDef] ?? (k === 'opacity' ? 1 : 0))}</span>
          <input type="range" min={lo} max={hi} step={st} value={cur[k as keyof MaterialDef] ?? (k === 'opacity' ? 1 : 0)} oninput={(e) => edit(k as keyof MaterialDef, num(e) as never)} /></label>
      {/each}
      <label class="fld"><span>Relief procédural</span>
        <select value={cur.bump ?? 'none'} onchange={(e) => edit('bump', (e.currentTarget.value === 'none' ? undefined : e.currentTarget.value) as BumpKind | undefined)}>
          {#each BUMP_KINDS as b}<option value={b}>{BUMP_LABELS[b]}</option>{/each}</select></label>
      <div class="act"><IconButton icon="delete" label="Supprimer ce matériau perso" tip="Supprimer ce matériau perso" onclick={remove} /></div>
    </div>
  {:else}
    <div class="act"><IconButton icon="customize" onclick={personalize} /></div>
  {/if}
</div>

<style>
  .act { display: flex; justify-content: flex-end; }
  .me { display: grid; gap: 8px; }
  .fams { display: flex; flex-wrap: wrap; gap: 4px; } .mini { min-height: 30px; padding: 2px 8px; font-size: 11px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(70px, 1fr)); gap: 6px; max-height: 190px; overflow: auto; }
  .th { display: grid; justify-items: center; gap: 2px; padding: 4px 2px; min-height: 70px; font-size: 10px; line-height: 1.1; text-align: center; }
  .th img, .ph { width: 48px; height: 48px; border-radius: 50%; display: block; }
  .ed { display: grid; gap: 7px; } .row { display: flex; gap: 8px; align-items: center; } .chk { display: flex; gap: 6px; align-items: center; font-size: 11px; text-transform: none; letter-spacing: 0; }
</style>
