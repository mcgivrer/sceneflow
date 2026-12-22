// Menu contextuel de l'éditeur de nœuds : logique pure (sans DOM) — presse-papiers de nœuds, copie, collage, actions disponibles.
import type { Graph, LinkDef, NodeDef, NodeKind } from './types';
import { KINDS, PALETTE } from './catalog';
import { uniqueId } from './nano';

/** Start et End : un seul de chaque, jamais créés, copiés, coupés, dupliqués ni supprimés par le menu. */
export const isFixed = (n: Pick<NodeDef, 'type'> | undefined) => !!n && (n.type === 'start' || n.type === 'end');

/** Contenu du presse-papiers interne : nœuds, liens internes à la sélection et positions. */
export interface NodeClip { nodes: NodeDef[]; links: LinkDef[]; pos: Record<string, [number, number]>; }

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** Copie les nœuds (hors Start/End). Garde les liens dont les deux extrémités sont dans la copie ; les liens vers l'extérieur sont abandonnés. */
export function copyNodes(g: Graph, ids: string[]): NodeClip | null {
  const set = new Set(ids);
  const nodes = g.nodes.filter((n) => set.has(n.id) && !isFixed(n));
  if (!nodes.length) return null;
  const keep = new Set(nodes.map((n) => n.id));
  const links = g.links.filter((l) => keep.has(l.from) && keep.has(l.to)).map((l) => { const c = clone(l); delete c.id; return c; });
  const pos: Record<string, [number, number]> = {};
  nodes.forEach((n, i) => { const p = g.layout?.[n.id]; pos[n.id] = p ? [p[0], p[1]] : [40 + 30 * i, 40 + 30 * i]; });
  return { nodes: clone(nodes), links, pos };
}

/** Identifiant de base d'une copie : « lamps_2 » → « lamps » (uniqueId ajoute ensuite le premier suffixe libre). */
const baseOf = (id: string) => id.replace(/_\d+$/, '') || id;
/** Nom d'une copie : « X » → « X (copie) », « X (copie) » reste tel quel ; sans nom, pas de nom. */
export const copyName = (name: string | undefined) => (name ? (/\(copie\d*\)$/.test(name) ? name : `${name} (copie)`) : undefined);

/** Colle le contenu dans le graphe (modifie `g`) et renvoie les nouveaux identifiants.
 *  `at` : coin haut-gauche de la copie ; sinon positions d'origine décalées de `shift` pixels (toujours ≥ 1 pour ne jamais se superposer exactement). */
export function pasteNodes(g: Graph, clip: NodeClip, o: { at?: { x: number; y: number }; shift?: number } = {}): string[] {
  const shift = Math.max(0, o.shift ?? 30);
  const xs = clip.nodes.map((n) => clip.pos[n.id][0]), ys = clip.nodes.map((n) => clip.pos[n.id][1]);
  const dx = o.at ? Math.round(o.at.x) - Math.min(...xs) + shift : shift, dy = o.at ? Math.round(o.at.y) - Math.min(...ys) + shift : shift;
  const map = new Map<string, string>();
  const lay = g.layout ??= {};
  for (const src of clip.nodes) {
    const n = clone(src);
    n.id = uniqueId(g, baseOf(src.id));
    const nm = copyName(src.name); if (nm) n.name = nm; else delete n.name;
    g.nodes.push(n); map.set(src.id, n.id);
    lay[n.id] = [clip.pos[src.id][0] + dx, clip.pos[src.id][1] + dy];
  }
  for (const l of clip.links) {
    const c = clone(l); c.from = map.get(l.from)!; c.to = map.get(l.to)!;
    g.links.push(c);
  }
  return clip.nodes.map((n) => map.get(n.id)!);
}

// ─── Actions disponibles selon le contexte ──────────────────────
export type MenuCtx = { kind: 'pane' } | { kind: 'node'; ids: string[] } | { kind: 'edge'; id: string };
export interface MenuItem { id: string; label: string; shortcut?: string; enabled: boolean; reason?: string; children?: MenuItem[]; sep?: boolean; }

const R_FIXED = 'Start et End : un seul de chaque, ni copiable, ni supprimable.';
const R_CLIP = 'Presse-papiers vide : copie ou coupe d\'abord des nœuds.';

/** Entrées du menu pour un contexte. `hasClip` : le presse-papiers interne contient des nœuds. */
export function menuItems(g: Graph, ctx: MenuCtx, hasClip: boolean): MenuItem[] {
  if (ctx.kind === 'edge') return [{ id: 'deleteLink', label: 'Supprimer le lien', shortcut: 'Suppr', enabled: true }];
  const paste: MenuItem = { id: 'paste', label: ctx.kind === 'pane' ? 'Coller ici' : 'Coller', shortcut: 'Ctrl+V', enabled: hasClip, reason: hasClip ? undefined : R_CLIP };
  if (ctx.kind === 'pane') {
    const has = (k: NodeKind) => g.nodes.some((n) => n.type === k);
    const fam = PALETTE.map((p): MenuItem => ({ id: 'fam:' + p.cat, label: p.title, enabled: true, children: p.kinds.map((k) => ({ id: 'create:' + k, label: KINDS[k].label, enabled: true })) }));
    const fixed: MenuItem = { id: 'fam:fixes', label: 'Fixes', enabled: true, children: (['start', 'end'] as const).map((k) => ({ id: 'create:' + k, label: KINDS[k].label, enabled: !has(k), reason: has(k) ? `Un seul ${KINDS[k].label} par scénario (déjà présent).` : undefined })) };
    return [{ id: 'create', label: 'Créer', enabled: true, children: [...fam, fixed] }, paste, { id: 'sep1', label: '', enabled: false, sep: true }, { id: 'selectAll', label: 'Tout sélectionner', shortcut: 'Ctrl+A', enabled: g.nodes.length > 0 }];
  }
  const nodes = ctx.ids.map((i) => g.nodes.find((n) => n.id === i)).filter((n): n is NodeDef => !!n);
  const ok = nodes.some((n) => !isFixed(n)), why = ok ? undefined : R_FIXED;
  const it = (id: string, label: string, shortcut?: string): MenuItem => ({ id, label, shortcut, enabled: ok, reason: why });
  return [it('copy', 'Copier', 'Ctrl+C'), it('cut', 'Couper', 'Ctrl+X'), paste, it('duplicate', 'Dupliquer', 'Ctrl+D'), { id: 'sep1', label: '', enabled: false, sep: true }, it('delete', 'Supprimer', 'Suppr')];
}
