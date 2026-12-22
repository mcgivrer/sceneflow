// Colonne de droite en accordéons (Inspecteur, Matériaux, DSL, Problèmes) : logique pure, sans DOM (testée).
import type { Graph, Timeline } from './types';

export type SecId = 'inspect' | 'mat' | 'dsl' | 'problems';
export const SEC_IDS: SecId[] = ['inspect', 'mat', 'dsl', 'problems'];
export const SEC_LABELS: Record<SecId, string> = { inspect: 'Inspecteur', mat: 'Matériaux', dsl: 'DSL', problems: 'Problèmes' };
export const HEAD_H = 36;      // hauteur d'un en-tête de section (px)
export const SPLIT_H = 8;      // hauteur d'un séparateur entre deux sections ouvertes (px)
export const MIN_BODY = 80;    // hauteur minimale d'un corps de section (px)
export const NARROW_PX = 1000; // en dessous : une seule section ouverte à la fois

export interface Acc {
  order: SecId[];
  open: Record<SecId, boolean>;
  h: Record<SecId, number>;     // hauteur préférée du corps (la dernière section ouverte prend le reste)
  last: SecId;                  // dernière section ouverte (la seule visible en vue étroite)
  autoProblems: boolean;        // ouvrir Problèmes quand une erreur de validation apparaît
}
export const DEFAULT_ACC: Acc = {
  order: [...SEC_IDS],
  open: { inspect: true, mat: false, dsl: false, problems: false },
  h: { inspect: 300, mat: 260, dsl: 260, problems: 160 },
  last: 'inspect', autoProblems: false
};
const cloneAcc = (a: Acc): Acc => ({ ...a, order: [...a.order], open: { ...a.open }, h: { ...a.h } });
const isSec = (x: unknown): x is SecId => SEC_IDS.includes(x as SecId);

/** Relit un état enregistré : tout ce qui est invalide retombe sur la valeur par défaut, l'ordre est toujours une permutation. */
export function normalizeAcc(raw: unknown): Acc {
  const d = cloneAcc(DEFAULT_ACC);
  if (!raw || typeof raw !== 'object') return d;
  const r = raw as Record<string, any>;
  const order: SecId[] = [];
  if (Array.isArray(r.order)) for (const x of r.order) if (isSec(x) && !order.includes(x)) order.push(x);
  for (const id of SEC_IDS) if (!order.includes(id)) order.push(id);
  const o = (r.open && typeof r.open === 'object' ? r.open : {}) as Record<string, unknown>;
  const h = (r.h && typeof r.h === 'object' ? r.h : {}) as Record<string, unknown>;
  const out: Acc = { order, open: { ...d.open }, h: { ...d.h }, last: d.last, autoProblems: r.autoProblems === true };
  for (const id of SEC_IDS) {
    if (typeof o[id] === 'boolean') out.open[id] = o[id] as boolean;
    const n = h[id];
    if (typeof n === 'number' && Number.isFinite(n)) out.h[id] = Math.round(Math.min(2000, Math.max(MIN_BODY, n)));
  }
  out.last = isSec(r.last) ? r.last : (order.find((id) => out.open[id]) ?? d.last);
  return out;
}

/** Sections réellement affichées ouvertes, dans l'ordre. En vue étroite : une seule (la dernière ouverte). */
export function effectiveOpen(a: Acc, narrow: boolean): SecId[] {
  const all = a.order.filter((id) => a.open[id]);
  if (!narrow || all.length <= 1) return all;
  return [a.open[a.last] ? a.last : all[0]];
}

export function toggleSec(a: Acc, id: SecId, narrow: boolean): Acc {
  const n = cloneAcc(a);
  const isOpen = effectiveOpen(a, narrow).includes(id);
  if (isOpen) { if (narrow) for (const k of SEC_IDS) n.open[k] = false; else n.open[id] = false; return n; }
  if (narrow) for (const k of SEC_IDS) n.open[k] = false;
  n.open[id] = true; n.last = id;
  return n;
}
/** Ouvre une section (sélection d'un nœud, « Ouvrir dans Matériaux », erreur…) sans refermer les autres, sauf en vue étroite. */
export function revealSec(a: Acc, id: SecId, narrow: boolean): Acc {
  const n = cloneAcc(a);
  if (narrow) for (const k of SEC_IDS) n.open[k] = false;
  n.open[id] = true; n.last = id;
  return n;
}
export function moveSec(a: Acc, id: SecId, dir: -1 | 1): Acc {
  const n = cloneAcc(a); const i = n.order.indexOf(id), j = i + dir;
  if (i < 0 || j < 0 || j >= n.order.length) return n;
  [n.order[i], n.order[j]] = [n.order[j], n.order[i]];
  return n;
}
/** Index de l'en-tête à focaliser après une touche (haut/bas circulaires, Début, Fin) ; null si la touche n'est pas gérée. */
export function focusIndex(key: string, idx: number, n: number): number | null {
  if (key === 'ArrowDown') return (idx + 1) % n;
  if (key === 'ArrowUp') return (idx - 1 + n) % n;
  if (key === 'Home') return 0;
  if (key === 'End') return n - 1;
  return null;
}

/** Hauteurs (px) des corps des sections ouvertes dans un conteneur de hauteur H : la dernière prend le reste.
 *  Si les hauteurs préférées dépassent la place disponible, les autres sections rétrécissent (au prorata de ce qu'elles ont au-dessus du minimum). */
export function sizesOf(openIds: SecId[], h: Record<SecId, number>, H: number, min = MIN_BODY): Record<string, number> {
  const out: Record<string, number> = {};
  const n = openIds.length;
  if (!n) return out;
  const avail = H - SEC_IDS.length * HEAD_H - (n - 1) * SPLIT_H;
  const want = openIds.slice(0, -1).map((id) => Math.max(min, Math.round(h[id])));
  const deficit = min - (avail - want.reduce((a, b) => a + b, 0));
  if (deficit > 0) {
    const excess = want.map((w) => w - min), total = excess.reduce((a, b) => a + b, 0);
    if (total > 0) { const take = Math.min(deficit, total); for (let i = 0; i < want.length; i++) want[i] -= Math.round((excess[i] / total) * take); }
  }
  openIds.slice(0, -1).forEach((id, i) => { out[id] = want[i]; });
  out[openIds[n - 1]] = Math.max(min, Math.round(avail - want.reduce((a, b) => a + b, 0)));
  return out;
}
/** Déplace le séparateur entre deux sections voisines : ce que l'une gagne, l'autre le perd (minimum respecté). */
export function dragSplit<T extends Record<string, number>>(sizes: T, a: keyof T, b: keyof T, dy: number, min = MIN_BODY): T {
  const total = sizes[a] + sizes[b];
  const na = Math.round(Math.min(Math.max(min, total - min), Math.max(min, sizes[a] + dy)));
  return { ...sizes, [a]: na, [b]: total - na };
}

// ─── Matériaux ↔ sélection ───────────────────────────────────
/** Nœuds Objet visés par la sélection : ceux des entités sélectionnées dans la vue 3D, sinon le nœud Objet courant du graphe. */
export function materialTargets(g: Graph, tl: Timeline | null, selEnts: string[], selNode: string | null): string[] {
  const out: string[] = [];
  for (const id of selEnts) {
    const e = tl?.entities[id]; const n = e && g.nodes.find((x) => x.id === e.nodeId);
    if (e && e.kind === 'object' && n && n.type === 'object' && !out.includes(n.id)) out.push(n.id);
  }
  if (!selEnts.length && selNode) { const n = g.nodes.find((x) => x.id === selNode); if (n?.type === 'object') out.push(n.id); }
  return out;
}
/** Écrit le matériau dans les nœuds Objet donnés ; renvoie les identifiants réellement modifiés. */
export function applyMaterial(g: Graph, ids: string[], material: string): string[] {
  const done: string[] = [];
  for (const id of ids) {
    const n = g.nodes.find((x) => x.id === id);
    if (n && n.type === 'object' && n.params.material !== material) { n.params.material = material; done.push(id); }
  }
  return done;
}
