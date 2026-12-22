<script lang="ts">
  import LookThumb from './LookThumb.svelte';
  import { evalTrack } from '../lib/tracks';
  import { app } from '../lib/app.svelte';
  import { KINDS, LABELS, EASES, DEFAULT_SCRIPT, nodeIcon } from '../lib/catalog';
  import Icon from './Icon.svelte';
  import IconButton from './IconButton.svelte';
  import type { ParamSpec } from '../lib/catalog';
  import type { ParamValue, Scalar } from '../lib/types';
  import { layout } from '../lib/layout.svelte';
  import { materialDef } from '../lib/materials';
  import GroupInspector from './GroupInspector.svelte';
  import { canGroup, effective, groupOf } from '../lib/groups';
  import { groupPath, groupsInOrder } from '../lib/scenemenu';

  const node = $derived(app.node(app.selNode));
  const spec = $derived(node ? KINDS[node.type] : undefined);
  const link = $derived(app.link(app.selLink));
  const linkNodes = $derived(link ? { a: app.node(link.from), b: app.node(link.to) } : null);
  const inGroup = $derived(node ? groupOf(app.graph, node) : undefined);
  const eff = $derived(node && canGroup(node) ? effective(app.graph, node) : null);
  const gname = (id?: string) => app.group(id)?.name ?? id ?? '';
  const targets = $derived([...new Set([...Object.keys(app.graph.groups ?? {}), ...Object.keys(app.tl?.entities ?? {}), ...app.graph.nodes.filter((n) => n.type === 'object' || n.type === 'light').map((n) => n.id)])]);
  const myExecs = $derived(node ? (app.tl?.execs.filter((e) => e.nodeId === node.id) ?? []) : []);

  const num = (s: string, old: number): number | string => {
    const t = s.trim();
    if (t.startsWith('=')) return t;
    const n = parseFloat(t.replace(',', '.'));
    return Number.isFinite(n) ? n : old;
  };
  const show = (v: Scalar | undefined) => (v === null || v === undefined ? '' : String(v));

  function setParam(key: string, v: ParamValue) {
    if (!node) return;
    app.mutate(() => { node.params[key] = v; }, { key: `${node.id}.${key}` });
  }
  function setVec(p: ParamSpec, idx: number, s: string) {
    if (!node) return;
    const cur = Array.isArray(node.params[p.key]) ? [...(node.params[p.key] as Scalar[])] : [0, 0, 0];
    cur[idx] = num(s, typeof cur[idx] === 'number' ? (cur[idx] as number) : 0);
    setParam(p.key, cur);
  }
  function enable(p: ParamSpec) {
    setParam(p.key, p.kind === 'vec3' ? [0, 0, 0] : p.kind === 'color' ? '#ffffff' : p.kind === 'number' ? 1 : '');
  }
  function setDur(s: string) {
    if (!node) return;
    app.mutate(() => { node.duration = num(s, 0); }, { key: node.id + '.dur' });
  }
  function setName(s: string) { if (node) app.mutate(() => { node.name = s || undefined; }, { key: node.id + '.name' }); }
  function setEase(v: string) { if (node) app.mutate(() => { node.ease = v as never; }); }
  function setCode(s: string) { if (node) app.mutate(() => { node.code = s; }, { key: node.id + '.code' }); }
  function setLink<K extends 'name' | 'if' | 'weight'>(k: K, s: string) {
    if (!link) return;
    app.mutate(() => {
      if (k === 'weight') { const n = parseFloat(s.replace(',', '.')); link.weight = Number.isFinite(n) && n >= 0 ? n : undefined; }
      else if (s.trim()) (link as unknown as Record<string, unknown>)[k] = s; else delete (link as unknown as Record<string, unknown>)[k];
    }, { key: `${app.selLink}.${k}`, structural: true });
  }
  function removeSel() {
    if (node) app.removeNodes([node.id]); else if (app.selLink) app.removeLinks([app.selLink]);
  }
  const optLabel = (o: string) => LABELS[o] ?? o;
</script>

<div class="insp">
  {#if app.selGroup && app.group(app.selGroup)}
    <GroupInspector id={app.selGroup} />
  {:else if node && spec}
    <div class="row between">
      <div class="ttl tt" style="color:{spec.color}"><Icon name={nodeIcon(node.type)} size={16} /> {spec.label}</div>
      {#if node.type !== 'start' && node.type !== 'end'}<IconButton icon="delete" tip="Supprimer le nœud" onclick={removeSel} />{/if}
    </div>
    <p class="dim help">{spec.help}</p>
    <label class="fld"><span>Identifiant</span><input value={node.id} readonly /></label>
    <label class="fld"><span>Nom affiché</span><input value={node.name ?? ''} oninput={(e) => setName(e.currentTarget.value)} placeholder={spec.label} /></label>
    {#if canGroup(node)}
      <div class="fld2"><span class="lab">Groupe</span>
        <div class="row"><select aria-label="Groupe" value={inGroup ?? ''} onchange={(e) => app.placeItems([node.id], [], e.currentTarget.value || undefined)}>
            <option value="">Aucun (racine)</option>{#each groupsInOrder(app.graph) as gid}<option value={gid}>{groupPath(app.graph, gid)}</option>{/each}
          </select>
          {#if inGroup}<IconButton icon="group" label="Sélectionner le groupe" tip="Sélectionner le groupe « {gname(inGroup)} »" onclick={() => app.selectGroup(inGroup)} />{/if}</div>
        {#if inGroup}<span class="dim hint">Position et rotation sont relatives au groupe.</span>{/if}
        {#if eff?.hidden || eff?.locked}<span class="warnc hint">{[eff.hidden ? 'Masqué' : '', eff.locked ? 'Verrouillé dans la vue 3D' : ''].filter(Boolean).join(' · ')}{eff.from.hidden || eff.from.locked ? ` (groupe « ${gname(eff.from.hidden ?? eff.from.locked)} »)` : ''}</span>{/if}
      </div>
    {/if}
    {#if spec.duration !== null}
      <div class="g2">
        <label class="fld"><span>Durée (s)</span><input value={show(node.duration ?? spec.duration)} onchange={(e) => setDur(e.currentTarget.value)} inputmode="decimal" /></label>
        {#if spec.ease}
          <label class="fld"><span>Courbe</span>
            <select value={node.ease ?? 'linear'} onchange={(e) => setEase(e.currentTarget.value)}>{#each EASES as o}<option value={o}>{optLabel(o)}</option>{/each}</select>
          </label>
        {/if}
      </div>
      <p class="dim hint">Dose d'un lien entrant : {spec.doseOn}.</p>
    {/if}
    {#each spec.params as p (p.key)}
      {@const v = node.params[p.key]}
      <div class="fld2">
        <div class="row between"><span class="lab">{p.label}</span>
          {#if p.optional && v !== null && v !== undefined && v !== ''}<IconButton icon="unset" compact size={14} label="Revenir à « inchangé » : {p.label}" onclick={() => setParam(p.key, null)} />{/if}
        </div>
        {#if p.optional && (v === null || v === undefined || v === '')}
          <IconButton icon="edit" text="inchangé" class="unset" label="Définir : {p.label}" onclick={() => enable(p)} />
        {:else if p.kind === 'vec3'}
          <div class="g3">
            {#each [0, 1, 2] as i}
              <input value={show(Array.isArray(v) ? v[i] : 0)} onchange={(e) => setVec(p, i, e.currentTarget.value)} aria-label="{p.label} {'xyz'[i]}" inputmode="decimal" />
            {/each}
          </div>
        {:else if p.kind === 'number'}
          <input value={show(v as Scalar)} onchange={(e) => setParam(p.key, num(e.currentTarget.value, Number(v) || 0))} inputmode="decimal" />
        {:else if p.kind === 'color'}
          <div class="row"><input type="color" value={typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : '#888888'} oninput={(e) => setParam(p.key, e.currentTarget.value)} />
            <input value={show(v as Scalar)} onchange={(e) => setParam(p.key, e.currentTarget.value)} /></div>
        {:else if p.kind === 'select' && p.key === 'material' && node.type === 'object'}
          <div class="row between matrow">
            <span><b>{materialDef(String(v)).label}</b> <span class="dim">· {String(v)}</span></span>
            <IconButton icon="view-materials" label="Ouvrir dans Matériaux" tip="Ouvrir dans Matériaux : choisir, appliquer ou personnaliser le matériau" onclick={() => layout.reveal('mat')} />
          </div>
        {:else if p.kind === 'select'}
          <select value={String(v)} onchange={(e) => setParam(p.key, e.currentTarget.value)}>
            {#each p.options ?? [] as o}<option value={o}>{optLabel(o)}</option>{/each}
            {#if typeof v === 'string' && !(p.options ?? []).includes(v)}<option value={v}>{v} (hors catalogue)</option>{/if}
          </select>
          {#if p.key === 'ambiance'}<LookThumb id={String(v)} />
            {#if myExecs[0] && String(evalTrack(app.tl?.tracks['cam.ambiance'], app.t) ?? 'neutre') !== String(v)}
              <div class="row between"><span class="dim hint">Visible à {myExecs[0].t0.toFixed(1).replace('.', ',')} s, quand ce plan démarre.</span>
                <IconButton icon="view-plan" label="Aller à ce plan" tip="Aller à ce plan : place la lecture là où son ambiance est pleinement visible" onclick={() => { app.playing = false; app.t = Math.min(app.tl?.duration ?? 0, (myExecs[0].t1 > myExecs[0].t0 ? myExecs[0].t1 - 0.01 : myExecs[0].t0 + 0.01)); }} /></div>
            {/if}
          {/if}
        {:else if p.kind === 'bool'}
          <label class="row"><input type="checkbox" checked={v === true} onchange={(e) => setParam(p.key, e.currentTarget.checked)} /> oui</label>
        {:else}
          <input value={show(v as Scalar)} list={p.kind === 'target' ? 'targets' : undefined} oninput={(e) => setParam(p.key, e.currentTarget.value)} />
        {/if}
        {#if p.hint}<span class="dim hint">{p.hint}</span>{/if}
        {#if node.type === 'object' && (p.key === 'material' || p.key === 'color') && eff?.from[p.key]}<span class="warnc hint">Remplacé par le groupe « {gname(eff.from[p.key])} » : {p.key === 'material' ? materialDef(eff.material!).label : eff.color}.</span>{/if}
      </div>
    {/each}
    <datalist id="targets">{#each targets as t}<option value={t}></option>{/each}</datalist>
    {#if node.type === 'script'}
      <div class="fld2">
        <div class="row between"><span class="lab">Code JS (pur)</span><IconButton icon="example" tip="Insérer le code d'exemple" label="Insérer le code d'exemple" compact size={14} onclick={() => setCode(DEFAULT_SCRIPT)} /></div>
        <textarea class="code" rows="9" spellcheck="false" value={node.code ?? ''} oninput={(e) => setCode(e.currentTarget.value)}></textarea>
        <span class="dim hint">Variables : t, d, i, rand(), ctx. Exécuté dans un Web Worker à la compilation, cuit à 30 éch./s. Écrit par l'humain uniquement : l'assistant n'écrit jamais de JS.</span>
      </div>
    {/if}
    <div class="exe">
      <span class="lab">Exécutions</span>
      {#if myExecs.length}
        <div class="dim">{myExecs.length} passage(s) · premier à {myExecs[0].t0.toFixed(2)} s{myExecs.length > 1 ? ` · dernier à ${myExecs[myExecs.length - 1].t0.toFixed(2)} s` : ''}</div>
      {:else}<div class="dim">jamais atteint dans cette exécution</div>{/if}
    </div>
  {:else if link && linkNodes}
    <div class="row between"><div class="ttl">⤳ Lien</div><IconButton icon="delete" tip="Supprimer le lien" onclick={removeSel} /></div>
    <p class="muted">{linkNodes.a?.name ?? link.from} → {linkNodes.b?.name ?? link.to}</p>
    <label class="fld"><span>Nom</span><input value={link.name ?? ''} oninput={(e) => setLink('name', e.currentTarget.value)} /></label>
    <label class="fld"><span>Condition (if)</span><input value={link.if ?? ''} oninput={(e) => setLink('if', e.currentTarget.value)} placeholder="ex. i < count, done, seed % 2 === 0" /></label>
    <p class="dim hint">Variables : i, count, done, n, t, seed, loops, rand(). Tous les liens sortants dont la condition est vraie partent en parallèle.</p>
    <label class="fld"><span>Poids</span><input value={link.weight ?? ''} placeholder="1" onchange={(e) => setLink('weight', e.currentTarget.value)} inputmode="decimal" /></label>
    {#if linkNodes.b}<p class="dim hint">Dose sur « {linkNodes.b.name ?? linkNodes.b.id} » ({KINDS[linkNodes.b.type].label}) : {KINDS[linkNodes.b.type].doseOn}. Deux branches simultanées vers deux caméras se mélangent selon leurs poids.</p>{/if}
    <div class="exe"><span class="lab">Passages</span><div class="dim">{app.tl?.linkHits[app.selLink ?? ''] ?? 0} dans cette exécution</div></div>
  {:else}
    <div class="ttl">Scénario</div>
    <label class="fld"><span>Titre</span><input value={app.graph.scenario} oninput={(e) => app.mutate(() => { app.graph.scenario = e.currentTarget.value; }, { key: 'title', compile: false })} /></label>
    <p class="dim help">Sélectionne un nœud ou un lien pour l'éditer. Le graphe est un scénario joué dans le temps, compilé en timeline avec une graine : la tête de lecture se déplace librement (retour arrière compris).</p>
    <ul class="dim help">
      <li>1 Start, 1 End ; une entrée et une sortie par nœud.</li>
      <li>Plusieurs liens peuvent partir d'une même sortie : ceux dont le « if » est vrai partent en parallèle.</li>
      <li>Une boucle expose i, done, count ; chaque cycle doit en contenir une, avec une sortie (done).</li>
      <li>Dans un paramètre, « = expression » est évalué à chaque passage (ex. = -6 + i*2.4).</li>
    </ul>
  {/if}
</div>

<style>
  .insp { display: flex; flex-direction: column; gap: 9px; padding: 10px 12px 16px; }
  .row { display: flex; gap: 8px; align-items: center; } .between { justify-content: space-between; }
  .g2 { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; } .g3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
  .help { margin: 0; font-size: 12px; } .hint { font-size: 11px; margin: 0; }
  ul.help { padding-left: 18px; display: grid; gap: 4px; }
  .fld2 { display: grid; gap: 4px; } .lab { font-size: 11px; color: var(--muted); text-transform: uppercase; letter-spacing: .08em; }
  .matrow { gap: 8px; flex-wrap: wrap; }
  .insp :global(.icb.unset) { justify-content: flex-start; color: var(--dim); border-style: dashed; min-height: 34px; width: 100%; } .tt { display: inline-flex; align-items: center; gap: 6px; }
  .code { font-size: 12px; min-height: 150px; overflow: auto; background: #04080c; }
  .exe { border-top: 1px solid var(--line2); padding-top: 8px; display: grid; gap: 2px; font-size: 12px; }
</style>
