// Menu « Déplacer vers ▸ … » d'une vue : équivalent clavier du glisser-déposer (pur, testé).
import { SIDES, SIDE_LABELS, VIEW_LABELS, floatOf, zoneOf } from './dock';
import type { Dock, Side, ViewId } from './dock';
import type { MenuItem } from './nodemenu';

export function viewMenu(d: Dock, view: ViewId): MenuItem[] {
  const f = floatOf(d, view), z = zoneOf(d, view), items: MenuItem[] = [];
  items.push({ id: 'move', label: 'Déplacer vers', icon: 'grip', enabled: true, children: SIDES.map((s: Side) => ({ id: 'to:' + s, label: SIDE_LABELS[s] + ' de la fenêtre', enabled: true })) });
  if (f) {
    items.push({ id: 'attach', label: 'Rattacher à la disposition', icon: 'attach', enabled: true });
    items.push({ id: 'full', label: f.full ? 'Quitter le plein écran' : 'Plein écran', icon: 'fullscreen', enabled: true });
  } else items.push({ id: 'float', label: 'Détacher en panneau flottant', icon: 'detach', enabled: true });
  if (z && z.views.length > 1) {
    const i = z.views.indexOf(view);
    items.push({ id: 'up', label: 'Monter dans la zone', icon: 'up', shortcut: 'Alt+↑', enabled: i > 0 });
    items.push({ id: 'down', label: 'Descendre dans la zone', icon: 'down', shortcut: 'Alt+↓', enabled: i < z.views.length - 1 });
  }
  items.push({ id: 'max', label: d.max === view ? 'Restaurer la disposition' : 'Agrandir (seule vue affichée)', icon: d.max === view ? 'restore' : 'maximize', enabled: !f });
  return items;
}
export const menuTitle = (v: ViewId) => 'Vue : ' + VIEW_LABELS[v];
