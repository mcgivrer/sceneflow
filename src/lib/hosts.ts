// Hôtes persistants des vues : UN élément DOM par vue, créé une fois et déplacé d'une zone à l'autre.
// Le canvas WebGL de la vue 3D et l'état de Svelte Flow ne sont donc jamais recréés par un déplacement.
import { mount } from 'svelte';
import { VIEW_IDS } from './dock';
import type { ViewId } from './dock';
import Palette from '../components/Palette.svelte';
import SceneTree from '../components/SceneTree.svelte';
import GraphView from '../components/GraphView.svelte';
import Viewport from '../components/Viewport.svelte';
import TimelineBar from '../components/TimelineBar.svelte';
import Inspector from '../components/Inspector.svelte';
import MaterialsPanel from '../components/MaterialsPanel.svelte';
import DslEditor from '../components/DslEditor.svelte';
import ProblemsPanel from '../components/ProblemsPanel.svelte';

const COMP: Record<ViewId, any> = { pal: Palette, scene: SceneTree, graph: GraphView, vp: Viewport, tl: TimelineBar, inspect: Inspector, mat: MaterialsPanel, dsl: DslEditor, problems: ProblemsPanel };
export const hosts = {} as Record<ViewId, HTMLElement>;
let stash: HTMLElement | null = null;
let mounted = false;

/** Crée la réserve cachée et un hôte vide par vue (idempotent). */
export function createHosts() {
  if (stash || typeof document === 'undefined') return;
  stash = document.createElement('div'); stash.id = 'dock-stash'; stash.style.display = 'none'; document.body.appendChild(stash);
  for (const v of VIEW_IDS) { const h = document.createElement('div'); h.className = 'vhost'; h.dataset.view = v; stash.appendChild(h); hosts[v] = h; }
}
/** Monte chaque composant une seule fois dans son hôte. */
export function mountHosts() {
  if (mounted) return; mounted = true;
  for (const v of VIEW_IDS) mount(COMP[v], { target: hosts[v] });
}
/** Action Svelte : loge l'hôte de la vue dans le nœud ; à la destruction, le renvoie à la réserve s'il y est encore. */
export function dockHost(node: HTMLElement, view: ViewId) {
  createHosts();
  const h = hosts[view]; node.appendChild(h);
  return { destroy() { if (h.parentElement === node) stash?.appendChild(h); } };
}
