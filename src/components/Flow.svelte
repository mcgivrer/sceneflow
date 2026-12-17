<script lang="ts">
  import { untrack } from 'svelte';
  import { SvelteFlow, Background, Controls, MiniMap, MarkerType, useSvelteFlow } from '@xyflow/svelte';
  import type { Node, Edge } from '@xyflow/svelte';
  import { app } from '../lib/app.svelte';
  import { KINDS } from '../lib/catalog';
  import { linkId } from '../lib/validate';
  import { autoLayout } from '../lib/dsl';
  import type { NodeKind } from '../lib/types';
  import SfNode from './SfNode.svelte';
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
      deletable: n.type !== 'start' && n.type !== 'end', selected: n.id === app.selNode
    }));
    edges = g.links.map((l, i) => {
      const id = linkId(l, i);
      return { id, source: l.from, target: l.to, type: 'sf', data: {}, selected: id === app.selLink, markerEnd: { type: MarkerType.ArrowClosed, color: '#5d7f93', width: 14, height: 14 } };
    }).filter((e) => nodes.some((n) => n.id === e.source) && nodes.some((n) => n.id === e.target));
  }
  $effect(() => { void app.rev; untrack(rebuild); });
  $effect(() => {
    const sn = app.selNode, sl = app.selLink;
    untrack(() => {
      if (nodes.some((n) => !!n.selected !== (n.id === sn))) nodes = nodes.map((n) => ({ ...n, selected: n.id === sn }));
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
  function relayout() { app.mutate(() => { autoLayout(app.graph, true); }, { structural: true }); app.fit++; }
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="wrap" ondragover={(e) => e.preventDefault()} ondrop={drop}>
  <SvelteFlow bind:nodes bind:edges {nodeTypes} {edgeTypes} fitView colorMode="dark" minZoom={0.2} maxZoom={1.6}
    deleteKey={['Delete', 'Backspace']} proOptions={{ hideAttribution: true }}
    onnodeclick={({ node }) => app.select(node.id)}
    onedgeclick={({ edge }) => app.select(null, edge.id)}
    onpaneclick={() => app.select(null)}
    onnodedragstop={({ targetNode }) => { if (targetNode) app.moveNode(targetNode.id, targetNode.position.x, targetNode.position.y); }}
    onconnect={(c) => app.addLink(c.source, c.target)}
    ondelete={({ nodes: dn, edges: de }) => { app.removeLinks(de.map((x) => x.id)); app.removeNodes(dn.map((x) => x.id)); }}>
    <Background gap={26} bgColor="#070c12" patternColor="#16293a" />
    <Controls showLock={false} />
    <MiniMap pannable zoomable nodeColor={(n) => { const t = app.node(n.id)?.type; return t ? KINDS[t].color : '#555'; }} maskColor="rgba(5,8,12,.7)" />
  </SvelteFlow>
  <div class="tools">
    <button onclick={() => (app.fit++)} title="Recadrer le graphe">Recadrer</button>
    <button onclick={relayout} title="Réorganiser automatiquement">Réorganiser</button>
  </div>
</div>

<style>
  .wrap { position: absolute; inset: 0; }
  .tools { position: absolute; top: 8px; right: 8px; display: flex; gap: 6px; z-index: 5; }
  :global(.svelte-flow) { --xy-edge-stroke-default: #4a6477; --xy-background-color: transparent; }
  :global(.svelte-flow__controls) { box-shadow: none; }
  :global(.svelte-flow__controls-button) { background: #0d151d; border-color: var(--line2); fill: var(--text); width: 30px; height: 30px; }
  :global(.svelte-flow__minimap) { background: #0a1219; border: 1px solid var(--line2); }
  :global(.svelte-flow__edge.selected .svelte-flow__edge-path) { stroke: var(--accent); }
</style>
