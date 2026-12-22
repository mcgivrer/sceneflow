<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { SvelteFlow, Background, Controls, MiniMap, MarkerType, useSvelteFlow } from '@xyflow/svelte';
  import type { Node, Edge } from '@xyflow/svelte';
  import { app } from '../lib/app.svelte';
  import { KINDS } from '../lib/catalog';
  import { linkId } from '../lib/validate';
  import { menuItems } from '../lib/nodemenu';
  import type { MenuCtx, MenuItem } from '../lib/nodemenu';
  import ContextMenu from './ContextMenu.svelte';
  import { autoLayout } from '../lib/dsl';
  import type { NodeKind } from '../lib/types';
  import SfNode from './SfNode.svelte';
  import IconButton from './IconButton.svelte';
  /** Libellés français des commandes intégrées de Svelte Flow (zoom, ajustement, mini-carte). */
  const ARIA_FR = { 'controls.ariaLabel': 'Commandes du graphe', 'controls.zoomIn.ariaLabel': 'Zoom avant', 'controls.zoomOut.ariaLabel': 'Zoom arrière', 'controls.fitView.ariaLabel': 'Ajuster à la vue', 'minimap.ariaLabel': 'Mini-carte du graphe' };
  import SfEdge from './SfEdge.svelte';

  const nodeTypes = { sf: SfNode };
  const edgeTypes = { sf: SfEdge };
  let nodes = $state.raw<Node[]>([]);
  let edges = $state.raw<Edge[]>([]);
  const flow = useSvelteFlow();

  function rebuild() {
    const g = app.graph;
    autoLayout(g);
    nodes = g.nodes.map((n) => ({
      id: n.id, type: 'sf', position: { x: g.layout![n.id][0], y: g.layout![n.id][1] }, data: {},
      deletable: n.type !== 'start' && n.type !== 'end', selected: app.selNodes.includes(n.id)
    }));
    edges = g.links.map((l, i) => {
      const id = linkId(l, i);
      return { id, source: l.from, target: l.to, type: 'sf', data: {}, selected: id === app.selLink, markerEnd: { type: MarkerType.ArrowClosed, color: '#5d7f93', width: 14, height: 14 } };
    }).filter((e) => nodes.some((n) => n.id === e.source) && nodes.some((n) => n.id === e.target));
  }
  $effect(() => { void app.rev; untrack(rebuild); });
  $effect(() => {
    const sn = app.selNodes, sl = app.selLink;
    untrack(() => {
      if (nodes.some((n) => !!n.selected !== sn.includes(n.id))) nodes = nodes.map((n) => ({ ...n, selected: sn.includes(n.id) }));
      if (edges.some((e) => !!e.selected !== (e.id === sl))) edges = edges.map((e) => ({ ...e, selected: e.id === sl }));
    });
  });
  $effect(() => { void app.fit; setTimeout(() => flow.fitView({ padding: 0.15, duration: 250 }), 60); });

  function drop(e: DragEvent) {
    e.preventDefault();
    const k = e.dataTransfer?.getData('application/sceneflow') as NodeKind | undefined;
    if (!k || !KINDS[k]) return;
    const p = flow.screenToFlowPosition({ x: e.clientX, y: e.clientY });
    app.addNode(k, { x: p.x - 100, y: p.y - 30 });
  }

  /** Sélection multiple faite à la souris (Ctrl/Maj + clic, rectangle) : relue depuis le graphe visuel, jamais en réaction à nos propres mises à jour. */
  function syncFromFlow() { app.setNodeSelection(nodes.filter((n) => n.selected).map((n) => n.id)); }

  // ─── Menu contextuel (clic droit, appui long tactile, touche Menu / Maj+F10) ───
  let wrap: HTMLDivElement;
  let menu = $state<{ x: number; y: number; ctx: MenuCtx; at: { x: number; y: number }; items: MenuItem[] } | null>(null);
  const closeMenu = () => { menu = null; };
  /** Ce que désigne un point de l'écran : un nœud, un lien ou le fond ; null hors du canevas (commandes, mini-carte). */
  function targetAt(el: Element | null): { kind: 'node' | 'edge' | 'pane'; id?: string } | null {
    if (!el || !wrap.contains(el)) return null;
    if (el.closest('.svelte-flow__controls, .svelte-flow__minimap, .tools, #ctxmenu')) return null;
    const n = el.closest('.svelte-flow__node'); if (n) return { kind: 'node', id: n.getAttribute('data-id') ?? undefined };
    const e = el.closest('.svelte-flow__edge'); if (e) return { kind: 'edge', id: e.getAttribute('data-id') ?? undefined };
    return el.closest('.svelte-flow__pane, .svelte-flow__viewport, .svelte-flow') ? { kind: 'pane' } : null;
  }
  function openMenu(x: number, y: number, el: Element | null): boolean {
    const t = targetAt(el); if (!t) return false;
    let ctx: MenuCtx = { kind: 'pane' };
    if (t.kind === 'node' && t.id && app.node(t.id)) {
      if (!app.selNodes.includes(t.id)) app.select(t.id);       // le nœud visé devient la sélection, sauf s'il en fait déjà partie
      ctx = { kind: 'node', ids: [...app.selNodes] };
    } else if (t.kind === 'edge' && t.id) { app.select(null, t.id); ctx = { kind: 'edge', id: t.id }; }
    const at = flow.screenToFlowPosition({ x, y });
    menu = { x, y, ctx, at, items: menuItems(app.graph, ctx, !!app.clip) };
    return true;
  }
  function onCtx(e: MouseEvent) {
    const inside = wrap.contains(e.target as Element) && !(e.target as Element).closest('#ctxmenu');
    if (!inside) return;
    e.preventDefault();                                          // jamais le menu natif (ni callout tactile) sur le graphe
    if (longFired || touches.size > 0 || Date.now() - touchAt < 800) return;   // tactile : seul notre appui long ouvre le menu (annulable), pas le contextmenu natif
    openMenu(e.clientX, e.clientY, e.target as Element);
  }
  function run(id: string) {
    const m = menu; closeMenu(); if (!m) return;
    const ids = m.ctx.kind === 'node' ? m.ctx.ids : [];
    if (id.startsWith('create:')) app.addNode(id.slice(7) as NodeKind, { x: m.at.x - 100, y: m.at.y - 30 });
    else if (id === 'paste') app.pasteNodes(m.ctx.kind === 'pane' ? m.at : undefined);
    else if (id === 'selectAll') app.selectAll();
    else if (id === 'copy') app.copyNodes(ids);
    else if (id === 'cut') app.cutNodes(ids);
    else if (id === 'duplicate') app.duplicateNodes(ids);
    else if (id === 'delete') app.removeNodes(ids);
    else if (id === 'deleteLink' && m.ctx.kind === 'edge') app.removeLinks([m.ctx.id]);
  }

  // Appui long : 500 ms sans bouger de plus de 8 px, un seul doigt (pointer events, sans conflit avec pan, pinch, glisser de nœud).
  const LONG_MS = 500, LONG_PX = 8;
  let lp: { id: number; x: number; y: number; el: Element; timer: ReturnType<typeof setTimeout> } | null = null;
  const touches = new Set<number>();
  let longFired = false, longAt = 0, touchAt = 0;
  function lpCancel() { if (lp) { clearTimeout(lp.timer); lp = null; } }
  function pdown(e: PointerEvent) {
    if (e.pointerType !== 'touch') return;
    touches.add(e.pointerId); touchAt = Date.now();
    if (touches.size > 1) { lpCancel(); return; }                // multi-touch (pinch) : pas d'appui long
    if (!targetAt(e.target as Element)) return;
    longFired = false;
    const x = e.clientX, y = e.clientY, el = e.target as Element;
    lp = { id: e.pointerId, x, y, el, timer: setTimeout(() => {
      lp = null; longAt = Date.now();
      if (openMenu(x, y, document.elementFromPoint(x, y) ?? el)) { longFired = true; try { navigator.vibrate?.(15); } catch { /* sans vibration */ } }
    }, LONG_MS) };
  }
  function pmove(e: PointerEvent) { if (lp && e.pointerId === lp.id && Math.hypot(e.clientX - lp.x, e.clientY - lp.y) > LONG_PX) lpCancel(); }
  function pend(e: PointerEvent) { if (e.pointerType !== 'touch') return; touches.delete(e.pointerId); touchAt = Date.now(); if (lp && e.pointerId === lp.id) lpCancel(); }
  /** Le relâchement qui suit un appui long ne doit ni cliquer le fond ni désélectionner. */
  function swallow(e: MouseEvent) { if (longFired && Date.now() - longAt < 1500) { e.stopPropagation(); e.preventDefault(); longFired = false; } }

  const isTyping = (t: HTMLElement) => /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable;
  function keys(e: KeyboardEvent) {
    const t = e.target as HTMLElement;
    if (isTyping(t) || t.closest('#ctxmenu')) return;
    const inGraph = t === document.body || wrap.contains(t);
    if (!inGraph) return;
    const mod = (e.ctrlKey || e.metaKey) && !e.altKey, k = e.key.toLowerCase();
    if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
      e.preventDefault();
      const nodeEl = t.closest('.svelte-flow__node') ?? (app.selNode ? wrap.querySelector(`.svelte-flow__node[data-id="${CSS.escape(app.selNode)}"]`) : null);
      const r = (nodeEl ?? wrap).getBoundingClientRect();
      const x = nodeEl ? r.left + Math.min(40, r.width / 2) : r.left + r.width / 2, y = nodeEl ? r.top + r.height / 2 : r.top + r.height / 2;
      openMenu(x, y, nodeEl ?? wrap.querySelector('.svelte-flow__pane'));
      return;
    }
    if (!mod || window.getSelection()?.toString()) return;          // une sélection de texte garde son Ctrl+C
    if (k === 'c' && app.nodeSel.length) { e.preventDefault(); app.copyNodes(app.nodeSel); }
    else if (k === 'x' && app.nodeSel.length) { e.preventDefault(); app.cutNodes(app.nodeSel); }
    else if (k === 'v') { e.preventDefault(); app.pasteNodes(); }
    else if (k === 'd' && app.nodeSel.length) { e.preventDefault(); app.duplicateNodes(app.nodeSel); }
    else if (k === 'a' && wrap.contains(t)) { e.preventDefault(); app.selectAll(); }
  }
  // relâchement / annulation : écoutés en phase de capture sur la fenêtre (le glisser de nœud arrête la propagation)
  onMount(() => {
    window.addEventListener('pointerup', pend, true); window.addEventListener('pointercancel', pend, true);
    return () => { window.removeEventListener('pointerup', pend, true); window.removeEventListener('pointercancel', pend, true); lpCancel(); };
  });
  function relayout() { app.mutate(() => { autoLayout(app.graph, true); }, { structural: true }); app.fit++; }
</script>

<svelte:window onkeydown={keys} />
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="wrap" bind:this={wrap} ondragover={(e) => e.preventDefault()} ondrop={drop} oncontextmenu={onCtx} onpointerdowncapture={pdown} onpointermovecapture={pmove} onclickcapture={swallow}>
  <SvelteFlow bind:nodes bind:edges {nodeTypes} {edgeTypes} fitView colorMode="dark" minZoom={0.2} maxZoom={1.6}
    deleteKey={['Delete', 'Backspace']} ariaLabelConfig={ARIA_FR} proOptions={{ hideAttribution: true }}
    onnodeclick={({ node, event }) => { if (event.ctrlKey || event.metaKey || event.shiftKey) setTimeout(syncFromFlow, 0); else app.select(node.id); }}
    onedgeclick={({ edge }) => app.select(null, edge.id)}
    onpaneclick={() => { closeMenu(); app.select(null); }}
    onselectionend={() => setTimeout(syncFromFlow, 0)}
    onmovestart={closeMenu}
    onnodedragstop={({ targetNode }) => { if (targetNode) app.moveNode(targetNode.id, targetNode.position.x, targetNode.position.y); }}
    onconnect={(c) => app.addLink(c.source, c.target)}
    ondelete={({ nodes: dn, edges: de }) => { app.removeLinks(de.map((x) => x.id)); app.removeNodes(dn.map((x) => x.id)); }}>
    <Background gap={26} bgColor="#070c12" patternColor="#16293a" />
    <Controls showLock={false} />
    <MiniMap pannable zoomable nodeColor={(n) => { const t = app.node(n.id)?.type; return t ? KINDS[t].color : '#555'; }} maskColor="rgba(5,8,12,.7)" />
  </SvelteFlow>
  <div class="tools">
    <IconButton icon="fit" onclick={() => (app.fit++)} />
    <IconButton icon="arrange" onclick={relayout} />
  </div>
  {#if menu}<ContextMenu items={menu.items} x={menu.x} y={menu.y} onpick={run} onclose={closeMenu} label={menu.ctx.kind === 'pane' ? 'Menu du graphe' : menu.ctx.kind === 'node' ? 'Menu du nœud' : 'Menu du lien'} />{/if}
</div>

<style>
  .wrap { position: absolute; inset: 0; -webkit-touch-callout: none; user-select: none; -webkit-user-select: none; }
  .tools { position: absolute; top: 8px; right: 8px; display: flex; gap: 6px; z-index: 5; }
  :global(.svelte-flow) { --xy-edge-stroke-default: #4a6477; --xy-background-color: transparent; }
  :global(.svelte-flow__controls) { box-shadow: none; }
  :global(.svelte-flow__controls-button) { background: #0d151d; border-color: var(--line2); fill: var(--text); width: 30px; height: 30px; }
  :global(.svelte-flow__minimap) { background: #0a1219; border: 1px solid var(--line2); }
  :global(.svelte-flow__edge.selected .svelte-flow__edge-path) { stroke: var(--accent); }
</style>
