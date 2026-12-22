<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { app } from '../lib/app.svelte';
  import { KINDS, nodeIcon } from '../lib/catalog';
  import { canGroup, canPlace, groupList, treeRows } from '../lib/groups';
  import type { TreeRow } from '../lib/groups';
  import { sceneMenu } from '../lib/scenemenu';
  import type { MenuItem } from '../lib/nodemenu';
  import Icon from './Icon.svelte';
  import IconButton from './IconButton.svelte';
  import ContextMenu from './ContextMenu.svelte';

  /** Arbre de scène : dérivé du graphe (environnement, caméras, groupes, objets, lampes). Le graphe reste la seule source : l'arbre ne fait que ranger. */
  let filter = $state('');
  let root: HTMLDivElement;
  let focusKey = $state<string | null>(null);        // ligne focalisable (une seule entrée de tabulation)
  let anchor: string | null = null;                  // départ d'une sélection par plage (Maj)
  let editing = $state<string | null>(null);
  let menu = $state<{ x: number; y: number; items: MenuItem[]; nodes: string[]; groups: string[] } | null>(null);

  const rows = $derived(treeRows(app.graph, app.tl, app.treeClosed, filter));
  const roving = $derived(rows.some((r) => r.key === focusKey) ? focusKey : (rows.find((r) => isSel(r)) ?? rows[0])?.key ?? null);
  const isSel = (r: TreeRow) => (r.kind === 'group' ? app.selGroup === r.id || app.selEnts.includes(r.id) : app.selNodes.includes(r.id) || app.selNode === r.id || (app.entCounts[r.id] ?? 0) > 0);
  const color = (r: TreeRow) => (r.kind === 'group' ? 'var(--warn)' : KINDS[r.type!].color);
  const later = (r: TreeRow) => r.kind === 'node' && (r.at === null || r.at > app.t + 1e-6);
  const fr = (x: number) => x.toFixed(1).replace('.', ',');
  const hint = (r: TreeRow) => (r.kind === 'group' ? `Groupe · ${r.kids} élément${r.kids > 1 ? 's' : ''}` : r.at === null ? `${KINDS[r.type!].label} jamais atteint par le scénario` : r.at > app.t + 1e-6 ? `${KINDS[r.type!].label} · apparaît à ${fr(r.at)} s` : KINDS[r.type!].label);
  const groupName = (id?: string) => app.group(id)?.name ?? id ?? '';

  const el = (key: string) => root?.querySelector<HTMLElement>(`[data-row="${CSS.escape(key)}"]`);
  /** Amène une ligne à l'écran en ne faisant défiler que l'arbre, jamais la page (vue étroite). */
  function show(key: string) {
    const r = el(key)?.getBoundingClientRect(), b = root?.getBoundingClientRect(); if (!r || !b?.height) return;
    if (r.top < b.top) root.scrollTop -= b.top - r.top + 4; else if (r.bottom > b.bottom) root.scrollTop += r.bottom - b.bottom + 4;
  }
  async function focusRow(key: string) { focusKey = key; await tick(); el(key)?.focus({ preventScroll: true }); show(key); }

  // ─── Sélection ───────────────────────────────────────────────
  const split = (l: TreeRow[]) => ({ nodes: l.filter((r) => r.kind === 'node').map((r) => r.id), groups: l.filter((r) => r.kind === 'group').map((r) => r.id) });
  function choose(l: TreeRow[]) { const s = split(l); app.setTreeSelection(s.nodes, s.groups); }
  function pick(r: TreeRow, e: { shiftKey?: boolean; ctrlKey?: boolean; metaKey?: boolean }) {
    focusKey = r.key;
    if (e.shiftKey && anchor) { const a = rows.findIndex((x) => x.key === anchor), b = rows.indexOf(r); if (a >= 0) { choose(rows.slice(Math.min(a, b), Math.max(a, b) + 1)); return; } }
    anchor = r.key;
    if (e.ctrlKey || e.metaKey) { choose(isSel(r) ? rows.filter((x) => isSel(x) && x !== r) : [...rows.filter(isSel), r]); return; }
    choose([r]);
  }
  /** Éléments visés par une action lancée sur une ligne : la sélection si la ligne en fait partie, sinon la ligne seule. */
  const target = (r: TreeRow) => (isSel(r) ? split(rows.filter(isSel)) : split([r]));

  // La sélection faite ailleurs (vue 3D, graphe) déplie ses groupes et vient à l'écran.
  $effect(() => {
    const k = app.selGroup ? 'g:' + app.selGroup : app.selNode ? 'n:' + app.selNode : null; if (!k) return;
    app.openTo(k[0] === 'g' ? 'group' : 'node', k.slice(2));
    void tick().then(() => { if (root && !root.contains(document.activeElement)) show(k); });
  });

  // ─── Clavier (motif « arbre » : une entrée de tabulation, flèches) ───
  function keys(e: KeyboardEvent) {
    if (editing || (e.target as HTMLElement).tagName === 'INPUT') return;
    const i = rows.findIndex((r) => r.key === roving), r = rows[i]; if (!r) return;
    const go = (x: TreeRow | undefined) => { if (x) { if (e.shiftKey) pick(x, { shiftKey: true }); void focusRow(x.key); } };
    const stop = () => { e.preventDefault(); e.stopPropagation(); };
    if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown') && r.kind === 'group') { stop(); app.shiftGroup(r.id, e.key === 'ArrowUp' ? -1 : 1); void focusRow(r.key); }
    else if (e.key === 'ArrowDown') { stop(); go(rows[i + 1]); }
    else if (e.key === 'ArrowUp') { stop(); go(rows[i - 1]); }
    else if (e.key === 'Home') { stop(); go(rows[0]); }
    else if (e.key === 'End') { stop(); go(rows[rows.length - 1]); }
    else if (e.key === 'ArrowRight') { stop(); if (r.kind === 'group' && r.kids && !r.open) app.setTreeClosed([r.id], false); else if (r.open) go(rows[i + 1]); }
    else if (e.key === 'ArrowLeft') { stop(); if (r.kind === 'group' && r.open) app.setTreeClosed([r.id], true); else go(rows.find((x) => x.key === 'g:' + r.parent)); }
    else if (e.key === 'Enter' || e.key === ' ') { stop(); pick(r, e); }
    else if (e.key === 'F2') { stop(); rename(r); }
    else if (e.key === 'Delete' || e.key === 'Backspace') { stop(); const t = target(r); app.removeItems(t.nodes, t.groups); }
    else if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) { stop(); const b = el(r.key)!.getBoundingClientRect(); openMenu(b.left + 40, b.bottom, r); }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') { stop(); choose(rows); }
    else if (['h', 'l', 'f', 'g'].includes(e.key.toLowerCase()) && !isSel(r)) pick(r, {});      // la commande globale agit sur la ligne focalisée
  }

  // ─── Renommer ────────────────────────────────────────────────
  function rename(r: TreeRow) { editing = r.key; }
  function commit(r: TreeRow, v: string | null) { if (editing !== r.key) return; editing = null; if (v !== null && v.trim() !== r.label) app.renameItem(r.kind, r.id, v); void focusRow(r.key); }
  const autofocus = (n: HTMLInputElement) => { n.focus(); n.select(); };

  // ─── Menu contextuel (clic droit, appui long, Maj+F10) ───────
  function openMenu(x: number, y: number, r: TreeRow | null) {
    if (r && !isSel(r)) pick(r, {});
    const t = r ? target(r) : { nodes: [], groups: [] };
    menu = { x, y, items: sceneMenu(app.graph, t.nodes, t.groups), ...t };
  }
  function run(id: string) {
    const m = menu; menu = null; if (!m) return;
    if (id.startsWith('into:')) app.placeItems(m.nodes, m.groups, id.slice(5) || undefined);
    else if (id === 'new') app.newGroup();
    else if (id === 'expandAll' || id === 'collapseAll') app.setTreeClosed(groupList(app.graph).map((g) => g.id), id === 'collapseAll');
    else if (id === 'rename') { const r = rows.find((x) => x.key === (m.groups[0] ? 'g:' + m.groups[0] : 'n:' + m.nodes[0])); if (r) setTimeout(() => rename(r), 0); }
    else if (id === 'group') app.groupSelection({ nodes: m.nodes, groups: m.groups });
    else if (id === 'ungroup') app.ungroupSelection(m.groups);
    else if (id === 'hide') app.toggleFlag('hidden', m);
    else if (id === 'lock') app.toggleFlag('locked', m);
    else if (id === 'focus') app.focusReq++;
    else if (id === 'content') app.selectContent(m.groups[0]);
    else if (id === 'up') app.shiftGroup(m.groups[0], -1);
    else if (id === 'down') app.shiftGroup(m.groups[0], 1);
    else if (id === 'delete') app.removeItems(m.nodes, m.groups);
  }
  const rowAt = (t: EventTarget | null): TreeRow | null => { const k = (t as HTMLElement | null)?.closest?.('[data-row]')?.getAttribute('data-row'); return rows.find((r) => r.key === k) ?? null; };
  let touchAt = 0;
  function ctx(e: MouseEvent) { if ((e.target as HTMLElement).tagName === 'INPUT') return; e.preventDefault(); if (Date.now() - touchAt < 800) return; openMenu(e.clientX, e.clientY, rowAt(e.target)); }

  // ─── Glisser-déposer (souris, stylet) ; appui long au doigt = menu ───
  let drag = $state<{ x: number; y: number; n: number; label: string; into: string | undefined | null } | null>(null);   // into : null = dépôt impossible, undefined = racine
  let swallow = false;
  function down(e: PointerEvent) {
    const t = e.target as HTMLElement; if (t.closest('button, input') || editing) return;
    const r = rowAt(t), x0 = e.clientX, y0 = e.clientY, id = e.pointerId; swallow = false;
    if (e.pointerType === 'touch') {
      touchAt = Date.now();
      const timer = setTimeout(() => { swallow = true; touchAt = Date.now(); end(); openMenu(x0, y0, r); }, 500);
      const mv = (ev: PointerEvent) => { if (ev.pointerId === id && Math.hypot(ev.clientX - x0, ev.clientY - y0) > 8) end(); };
      const end = () => { clearTimeout(timer); touchAt = Date.now(); window.removeEventListener('pointermove', mv, true); window.removeEventListener('pointerup', end, true); window.removeEventListener('pointercancel', end, true); };
      window.addEventListener('pointermove', mv, true); window.addEventListener('pointerup', end, true); window.addEventListener('pointercancel', end, true);
      return;
    }
    if (e.button !== 0 || !r || (r.kind === 'node' && !canGroup(app.node(r.id)))) return;
    let items: { nodes: string[]; groups: string[] } | null = null;
    let px = x0, py = y0, timer: ReturnType<typeof setInterval> | undefined;
    /** Cible sous le pointeur ; recalculée aussi pendant le défilement automatique. */
    const aim = () => {
      const over = document.elementFromPoint(px, py), inside = !!over && root.contains(over), o = inside ? rowAt(over) : null;
      const into = !inside ? null : o?.kind === 'group' ? o.id : o && canGroup(app.node(o.id)) ? o.parent : undefined;
      const n = items!.nodes.length + items!.groups.length;
      drag = { x: px, y: py, n, label: n > 1 ? `${n} éléments` : r.label, into: into !== null && canPlace(app.graph, items!.groups, into) ? into : null };
    };
    /** Près d'un bord (ou juste au-delà), l'arbre défile tant que le pointeur y reste. */
    const scroll = () => { const b = root.getBoundingClientRect(); if (px < b.left || px > b.right || py < b.top - 60 || py > b.bottom + 60) return; const v = py < b.top + 24 ? -7 : py > b.bottom - 24 ? 7 : 0; if (v) { root.scrollTop += v; aim(); } };
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      px = ev.clientX; py = ev.clientY;
      if (!items) { if (Math.hypot(px - x0, py - y0) < 5) return; items = target(r); items.nodes = items.nodes.filter((n) => canGroup(app.node(n))); document.body.classList.add('dock-dragging'); timer = setInterval(scroll, 30); }
      ev.preventDefault(); aim();
    };
    const stop = () => { clearInterval(timer); window.removeEventListener('pointermove', move, true); window.removeEventListener('pointerup', up, true); window.removeEventListener('pointercancel', stop, true); window.removeEventListener('keydown', esc, true); document.body.classList.remove('dock-dragging'); drag = null; };
    const up = (ev: PointerEvent) => { if (ev.pointerId !== id) return; const d = drag, it = items; stop(); if (d && it) { swallow = true; setTimeout(() => (swallow = false), 0); if (d.into !== null) app.placeItems(it.nodes, it.groups, d.into); } };
    const esc = (ev: KeyboardEvent) => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); stop(); } };
    window.addEventListener('pointermove', move, true); window.addEventListener('pointerup', up, true); window.addEventListener('pointercancel', stop, true); window.addEventListener('keydown', esc, true);
  }
  function click(e: MouseEvent) {
    if (swallow) { swallow = false; return; }
    if ((e.target as HTMLElement).closest('button, input')) return;
    const r = rowAt(e.target); if (r) { pick(r, e); void focusRow(r.key); } else if (!e.ctrlKey && !e.shiftKey) app.setTreeSelection([], []);
  }
  onMount(() => () => document.body.classList.remove('dock-dragging'));
</script>

<section class="scene" aria-label="Scène">
  <div class="bar">
    <input class="flt" type="search" placeholder="Filtrer…" aria-label="Filtrer l'arbre de scène" bind:value={filter} onkeydown={(e) => { if (e.key === 'Escape' && filter) { e.stopPropagation(); filter = ''; } else if (e.key === 'ArrowDown' && rows[0]) { e.preventDefault(); void focusRow(rows[0].key); } }} />
    <IconButton icon="group" onclick={() => app.groupSelection()} />
    <IconButton icon="ungroup" disabled={!app.sceneSel.groups.length} onclick={() => app.ungroupSelection()} />
    <IconButton icon="group-new" onclick={() => app.newGroup()} />
  </div>
  <!-- svelte-ignore a11y_interactive_supports_focus -->
  <div class="tree" class:droot={drag?.into === undefined && drag !== null} role="tree" aria-label="Arbre de scène" aria-multiselectable="true" bind:this={root} onkeydown={keys} onpointerdown={down} onclick={click} oncontextmenu={ctx}>
    {#each rows as r (r.key)}
      {@const sel = isSel(r)}
      <div class="row" class:sel class:grp={r.kind === 'group'} class:later={later(r)} class:off={r.hidden} class:drop={drag !== null && r.kind === 'group' && drag.into === r.id} role="treeitem" data-row={r.key}
        aria-level={r.depth + 1} aria-posinset={r.pos} aria-setsize={r.size} aria-selected={sel} aria-expanded={r.kind === 'group' && r.kids ? r.open : undefined}
        aria-label="{r.label}, {hint(r)}{r.hidden ? ', masqué' : ''}{r.locked ? ', verrouillé' : ''}" tabindex={r.key === roving ? 0 : -1} style="--d:{r.depth};--c:{color(r)}" title="{hint(r)} · {r.id}"
        onfocus={() => (focusKey = r.key)} ondblclick={(e) => { if (!(e.target as HTMLElement).closest('button')) rename(r); }}>
        {#if r.kind === 'group' && r.kids}
          <button class="tw" tabindex="-1" data-icon={r.open ? 'collapse' : 'expand'} aria-label="{r.open ? 'Replier' : 'Déplier'} : {r.label}" onclick={() => app.setTreeClosed([r.id], r.open)}><Icon name={r.open ? 'collapse' : 'expand'} size={12} /></button>
        {:else}<span class="tw"></span>{/if}
        <span class="ic"><Icon name={r.kind === 'group' ? 'group' : nodeIcon(r.type!)} size={15} /></span>
        {#if editing === r.key}
          <input class="ren" value={r.label} aria-label="Nouveau nom de {r.label}" use:autofocus onblur={(e) => commit(r, e.currentTarget.value)}
            onkeydown={(e) => { e.stopPropagation(); if (e.key === 'Enter') commit(r, e.currentTarget.value); else if (e.key === 'Escape') commit(r, null); }} />
        {:else}
          <span class="lb">{r.label}</span>
          {#if r.count > 1}<span class="n" title="{r.count} instances (boucle)">×{r.count}</span>{/if}
          {#if r.kind === 'group' && !r.kids}<span class="n">vide</span>{/if}
        {/if}
        {#if r.kind === 'group' || r.type === 'object' || r.type === 'light'}
          <span class="fl" class:set={r.hidden}><IconButton icon={r.hidden ? 'hidden' : 'visible'} variant="ghost" compact size={14} tabindex={-1} disabled={!!r.hiddenBy} label="{r.hidden ? 'Afficher' : 'Masquer'} : {r.label}"
            tip={r.hiddenBy ? `Masqué par le groupe « ${groupName(r.hiddenBy)} »` : undefined} onclick={() => app.toggleFlag('hidden', split([r]))} /></span>
          <span class="fl" class:set={r.locked}><IconButton icon={r.locked ? 'locked' : 'unlocked'} variant="ghost" compact size={14} tabindex={-1} disabled={!!r.lockedBy} label="{r.locked ? 'Déverrouiller' : 'Verrouiller'} : {r.label}"
            tip={r.lockedBy ? `Verrouillé par le groupe « ${groupName(r.lockedBy)} »` : undefined} onclick={() => app.toggleFlag('locked', split([r]))} /></span>
        {/if}
      </div>
    {:else}
      <p class="dim none">{filter ? `Rien ne correspond à « ${filter} ».` : 'Scène vide : ajoute un objet ou une lampe depuis la palette.'}</p>
    {/each}
  </div>
  {#if menu}<ContextMenu items={menu.items} x={menu.x} y={menu.y} onpick={run} onclose={() => (menu = null)} label="Menu de l'arbre de scène" />{/if}
</section>
{#if drag}<div class="gh" class:no={drag.into === null} style="left:{drag.x + 14}px;top:{drag.y + 12}px" role="status">{drag.label} → {drag.into === null ? 'dépôt impossible ici' : drag.into === undefined ? 'racine de la scène' : groupName(drag.into)}</div>{/if}

<style>
  .scene { display: flex; flex-direction: column; min-height: 0; height: 100%; }
  .bar { display: flex; gap: 4px; padding: 6px; align-items: center; border-bottom: 1px solid var(--line2); }
  .flt { flex: 1; min-width: 40px; min-height: 32px; padding: 4px 8px; }
  .tree { flex: 1; min-height: 0; overflow: auto; padding: 4px 0 14px; outline: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; touch-action: pan-y; }
  .tree.droot { box-shadow: inset 0 0 0 2px var(--accent); }
  .row { display: flex; align-items: center; gap: 4px; height: 28px; padding: 0 4px 0 calc(2px + var(--d) * 14px); cursor: default; border-left: 3px solid transparent; position: relative; }
  .row:hover { background: rgba(94, 230, 208, .06); }
  .row.sel { background: rgba(94, 230, 208, .15); border-left-color: var(--accent); }
  .row:focus-visible { outline: 1px solid var(--accent); outline-offset: -1px; }
  .row.drop { background: rgba(255, 209, 102, .2); outline: 1px dashed var(--warn); outline-offset: -1px; }
  .tw { width: 16px; height: 24px; min-height: 0; flex: none; padding: 0; border: 0; background: transparent; display: inline-flex; align-items: center; justify-content: center; color: var(--muted); }
  .ic { color: var(--c); display: inline-flex; flex: none; }
  .lb { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding-left: 3px; } .grp .lb { font-weight: 600; }
  .n { font-size: 10px; color: var(--muted); border: 1px solid var(--line2); border-radius: 8px; padding: 0 5px; flex: none; }
  .later .lb, .later .ic { opacity: .5; } .later .lb { font-style: italic; }
  .off .lb { opacity: .45; text-decoration: line-through; text-decoration-thickness: 1px; } .off .ic { opacity: .4; }
  /* œil et cadenas : discrets tant qu'ils sont à l'état normal, toujours nets quand ils ne le sont pas */
  .fl { flex: none; opacity: .28; display: inline-flex; } .row:hover .fl, .row:focus-within .fl, .row.sel .fl { opacity: .8; } .fl.set { opacity: 1; color: var(--warn); } .fl :global(.icb) { color: inherit; }
  .ren { flex: 1; min-width: 0; min-height: 22px; height: 24px; padding: 0 4px; user-select: text; -webkit-user-select: text; }
  .none { padding: 8px 12px; margin: 0; font-size: 12px; }
  .gh { position: fixed; z-index: 95; pointer-events: none; padding: 4px 10px; background: rgba(5, 8, 12, .94); border: 1px solid var(--accent); color: var(--accent); font-size: 12px; white-space: nowrap; } .gh.no { border-color: var(--err); color: var(--err); }
  @media (pointer: coarse) { .row { height: 44px; } .tw { width: 44px; height: 44px; } }
</style>
