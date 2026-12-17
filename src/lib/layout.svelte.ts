// Disposition mémorisée (localStorage, try/catch, version du format).
import { DEFAULT_LAYOUT, clampRect, clone, defaultFloat, normalizeLayout } from './layout';
import type { Layout } from './layout';
import { DEFAULT_ACC, moveSec, revealSec, toggleSec } from './accordion';
import type { SecId } from './accordion';

const KEY = 'sceneflow.layout.v1';
const size = () => ({ vw: typeof window === 'undefined' ? 1600 : window.innerWidth, vh: typeof window === 'undefined' ? 900 : window.innerHeight });

class LayoutState {
  l = $state<Layout>(clone(DEFAULT_LAYOUT));
  /** Vue étroite (< 1000 px) : une seule section d'accordéon ouverte à la fois. Renseigné par App.svelte. */
  narrow = $state(false);
  private t: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    try { const raw = localStorage.getItem(KEY); if (raw) { const { vw, vh } = size(); this.l = normalizeLayout(JSON.parse(raw), vw, vh); } } catch { /* stockage indisponible ou JSON invalide : disposition par défaut */ }
  }
  save() {
    clearTimeout(this.t);
    this.t = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify($state.snapshot(this.l))); } catch { /* ignoré */ } }, 300);
  }
  /** Réinitialise en place (les composants gardent des références vers `l`, `l.open` et `l.float`). */
  reset() {
    const d = clone(DEFAULT_LAYOUT); const { vw, vh } = size();
    this.l.palW = d.palW; this.l.rightW = d.rightW; this.l.tlH = d.tlH; this.l.vpH = d.vpH;
    Object.assign(this.l.open, d.open);
    this.l.acc = clone(DEFAULT_ACC);
    this.l.float.on = false; this.l.float.full = false; Object.assign(this.l.float.rect, defaultFloat(vw, vh));
    this.save();
  }
  // ─── Accordéons de la colonne de droite ───
  toggleSection(id: SecId) { this.l.acc = toggleSec($state.snapshot(this.l.acc), id, this.narrow); this.save(); }
  /** Ouvre une section sans refermer les autres (sauf en vue étroite) ; ne fait rien si elle est déjà dans cet état. */
  reveal(id: SecId) {
    const cur = $state.snapshot(this.l.acc), n = revealSec(cur, id, this.narrow);
    if (JSON.stringify(cur) === JSON.stringify(n)) return;
    this.l.acc = n; this.save();
  }
  moveSection(id: SecId, dir: -1 | 1) { this.l.acc = moveSec($state.snapshot(this.l.acc), id, dir); this.save(); }
  detach() { const { vw, vh } = size(); this.l.float.rect = this.l.float.on ? this.l.float.rect : defaultFloat(vw, vh); this.l.float.on = true; this.l.float.full = false; this.save(); }
  attach() { this.l.float.on = false; this.l.float.full = false; this.save(); }
  /** Après un redimensionnement de la fenêtre : le panneau flottant reste à l'écran. */
  keepOnScreen() { const { vw, vh } = size(); this.l.float.rect = clampRect(this.l.float.rect, vw, vh); }
}
export const layout = new LayoutState();
