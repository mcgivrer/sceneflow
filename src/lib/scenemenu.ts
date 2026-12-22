// Menu contextuel de l'arbre de scène : logique pure (sans DOM). Équivalent clavier et tactile du glisser-déposer.
import type { Graph } from './types';
import type { MenuItem } from './nodemenu';
import { isFixed } from './nodemenu';
import { canGroup, canPlace, chain, childGroups, effective, groupOf, parentOf } from './groups';

/** Chemin lisible d'un groupe : « Rue › Lampadaires ». */
export const groupPath = (g: Graph, id: string): string => chain(g, id).reverse().map((k) => g.groups![k].name || k).join(' › ');
/** Groupes dans l'ordre de l'arbre (parents avant leurs sous-groupes). */
export function groupsInOrder(g: Graph, id?: string): string[] { return childGroups(g, id).flatMap((d) => [d.id, ...groupsInOrder(g, d.id)]); }

/** `into:` + identifiant de groupe, ou `into:` seul pour la racine. */
export function placeItems(g: Graph, nodes: string[], groups: string[]): MenuItem[] {
  const ns = g.nodes.filter((n) => nodes.includes(n.id) && canGroup(n));
  const at = new Set<string | undefined>([...ns.map((n) => groupOf(g, n)), ...groups.map((i) => parentOf(g, i))]);
  const item = (id: string | undefined, label: string): MenuItem => {
    const here = at.size === 1 && at.has(id), ok = canPlace(g, groups, id);
    return { id: 'into:' + (id ?? ''), label, icon: id ? 'group' : 'view-scene', enabled: ok && !here, reason: here ? 'La sélection y est déjà.' : ok ? undefined : 'Un groupe ne se range pas dans lui-même.' };
  };
  return [item(undefined, 'Racine de la scène'), ...groupsInOrder(g).map((i) => item(i, groupPath(g, i)))];
}
export function sceneMenu(g: Graph, nodes: string[], groups: string[]): MenuItem[] {
  if (!nodes.length && !groups.length) return [
    { id: 'new', label: 'Nouveau groupe', icon: 'group-new', enabled: true }, { id: 's1', label: '', enabled: false, sep: true },
    { id: 'expandAll', label: 'Tout déplier', icon: 'collapse', enabled: !!childGroups(g).length }, { id: 'collapseAll', label: 'Tout replier', icon: 'expand', enabled: !!childGroups(g).length }
  ];
  const ns = g.nodes.filter((n) => nodes.includes(n.id)), some = ns.some(canGroup) || groups.length > 0, one = ns.length + groups.length === 1, grp = groups.length === 1 && !ns.length ? groups[0] : null;
  const why = some ? undefined : 'Seuls les objets et les lampes se rangent dans un groupe.';
  const flags = [...ns.filter(canGroup).map((n) => { const e = effective(g, n); return { h: e.hidden, l: e.locked }; }), ...groups.map((i) => ({ h: chain(g, i).some((k) => g.groups![k].hidden), l: chain(g, i).some((k) => g.groups![k].locked) }))];
  const hid = flags.length > 0 && flags.every((f) => f.h), loc = flags.length > 0 && flags.every((f) => f.l);
  const out: MenuItem[] = [
    { id: 'rename', label: 'Renommer', icon: 'edit', shortcut: 'F2', enabled: one },
    { id: 'group', label: 'Grouper', icon: 'group', shortcut: 'Ctrl+G', enabled: some, reason: why },
    { id: 'ungroup', label: 'Dissocier (garde le contenu)', icon: 'ungroup', shortcut: 'Ctrl+Maj+G', enabled: groups.length > 0, reason: groups.length ? undefined : 'Sélectionne un groupe.' },
    { id: 'place', label: 'Ranger dans', icon: 'view-scene', enabled: some, reason: why, ...(some ? { children: placeItems(g, nodes, groups) } : {}) },
    { id: 's1', label: '', enabled: false, sep: true },
    { id: 'hide', label: hid ? 'Afficher' : 'Masquer', icon: hid ? 'hidden' : 'visible', shortcut: 'H', enabled: some, reason: why },
    { id: 'lock', label: loc ? 'Déverrouiller' : 'Verrouiller', icon: loc ? 'locked' : 'unlocked', shortcut: 'L', enabled: some, reason: why },
    { id: 'focus', label: 'Cadrer dans la vue 3D', icon: 'fit', shortcut: 'F', enabled: some, reason: why }
  ];
  if (grp) {
    const sib = childGroups(g, parentOf(g, grp)).map((d) => d.id), i = sib.indexOf(grp);
    out.push({ id: 'content', label: 'Sélectionner le contenu', icon: 'select-all', enabled: true }, { id: 'up', label: 'Monter dans l\'arbre', icon: 'up', shortcut: 'Alt+↑', enabled: i > 0 }, { id: 'down', label: 'Descendre dans l\'arbre', icon: 'down', shortcut: 'Alt+↓', enabled: i >= 0 && i < sib.length - 1 });
  }
  const del = ns.some((n) => !isFixed(n)) || groups.length > 0;
  out.push({ id: 's2', label: '', enabled: false, sep: true }, { id: 'delete', label: groups.length ? 'Supprimer avec son contenu' : 'Supprimer', icon: 'delete', shortcut: 'Suppr', enabled: del });
  return out;
}
