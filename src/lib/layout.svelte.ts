// Disposition libre des vues (arbre de découpes + panneaux flottants), mémorisée dans localStorage (v3, migration depuis v1/v2).
import { attach, defaultDock, detach, dockTo, floatOf, keepFloatsOnScreen, moveInZone, normalizeDock, raise, revealView, serializeDock, setFloatFull, setFloatRect, setHidden, setMax, toggleView } from './dock';
import type { Dock, Target, ViewId } from './dock';

const KEY = 'sceneflow.layout.v3';
const OLD_KEY = 'sceneflow.layout.v1';   // contient le format v1 ou v2 : migré à la lecture
const size = () => ({ vw: typeof window === 'undefined' ? 1600 : window.innerWidth, vh: typeof window === 'undefined' ? 900 : window.innerHeight });

class LayoutState {
  d = $state<Dock>(defaultDock());
  /** Vue étroite (< 1000 px) : pile plate, une seule section ouverte, glisser désactivé. Renseigné par App.svelte. */
  narrow = $state(false);
  private t: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    const { vw, vh } = size();
    try {
      const raw = localStorage.getItem(KEY), old = localStorage.getItem(OLD_KEY);
      if (raw) this.d = normalizeDock(JSON.parse(raw), vw, vh);
      else if (old) this.d = normalizeDock(JSON.parse(old), vw, vh);
      else this.d = defaultDock(vw, vh);
    } catch { this.d = defaultDock(vw, vh); /* stockage indisponible ou JSON invalide */ }
  }
  save() {
    clearTimeout(this.t);
    this.t = setTimeout(() => { try { localStorage.setItem(KEY, serializeDock($state.snapshot(this.d) as Dock)); } catch { /* ignoré */ } }, 300);
  }
  private apply(fn: (d: Dock, vw: number, vh: number) => Dock) {
    const s = $state.snapshot(this.d) as Dock, { vw, vh } = size(), n = fn(s, vw, vh);
    if (n !== s) { this.d = n; this.save(); }
  }
  reset() { const { vw, vh } = size(); this.d = defaultDock(vw, vh); this.save(); }
  floatOf = (v: ViewId) => floatOf(this.d, v);
  dockTo(v: ViewId, t: Target) { this.apply((d) => dockTo(d, v, t)); }
  detach(v: ViewId, rect?: { x: number; y: number; w: number; h: number }) { this.apply((d, vw, vh) => detach(d, v, rect, vw, vh)); }
  attach(v: ViewId) { this.apply((d) => attach(d, v)); }
  raise(v: ViewId) { this.apply((d) => raise(d, v)); }
  setFloat(v: ViewId, r: { x: number; y: number; w: number; h: number }) { this.apply((d, vw, vh) => setFloatRect(d, v, r, vw, vh)); }
  setFull(v: ViewId, full: boolean) { this.apply((d) => setFloatFull(d, v, full)); }
  toggleView(v: ViewId) { this.apply((d) => toggleView(d, v, this.narrow)); }
  /** Ouvre une vue (la sort du masquage si besoin) sans refermer les autres, sauf en vue étroite. */
  reveal(v: ViewId) { this.apply((d) => revealView(d.hidden[v] ? setHidden(d, v, false) : d, v, this.narrow)); }
  moveInZone(v: ViewId, dir: -1 | 1) { this.apply((d) => moveInZone(d, v, dir)); }
  setHidden(v: ViewId, h: boolean) { this.apply((d) => setHidden(d, v, h)); }
  toggleMax(v: ViewId) { this.apply((d) => setMax(d, d.max === v ? null : v)); }
  /** Après un redimensionnement de la fenêtre : les panneaux flottants restent à l'écran. */
  keepOnScreen() { this.apply((d, vw, vh) => (d.floats.length ? keepFloatsOnScreen(d, vw, vh) : d)); }
}
export const layout = new LayoutState();
