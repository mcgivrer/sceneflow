// Glisser-déposer d'une vue (souris, tactile, stylet : pointer events) vers un bord de fenêtre, un bord de zone ou une bande d'en-tête.
import { hitTest, previewRect, VIEW_LABELS } from './dock';
import type { Rect, Target, ViewId, ZoneRect } from './dock';
import { layout } from './layout.svelte';

export const drag = $state({ on: false, view: null as ViewId | null, x: 0, y: 0, target: null as Target | null, prev: null as Rect | null, label: '' });

const SIDE_FR = { left: 'à gauche', right: 'à droite', top: 'en haut', bottom: 'en bas' } as const;
export function describe(t: Target | null): string {
  if (!t) return 'Relâcher ici : panneau flottant';
  if (t.kind === 'stack') return 'Empiler dans cette zone';
  return (t.kind === 'window' ? 'Bord de la fenêtre ' : 'Diviser la zone ') + SIDE_FR[t.side];
}

const rectOf = (el: Element): Rect => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; };
const inRect = (r: Rect, x: number, y: number) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;

/** Zones et bandes d'en-tête mesurées au moment voulu (la mise en page ne bouge pas pendant un glissement). */
function measure(x: number, y: number): { win: Rect; zs: ZoneRect[] } | null {
  const area = document.querySelector('.dockarea'); if (!area) return null;
  const zs: ZoneRect[] = [];
  document.querySelectorAll<HTMLElement>('.dockarea [data-zone]').forEach((z) => {
    const heads = Array.from(z.querySelectorAll<HTMLElement>(':scope > .acc > .sec > .hd')), pill = z.querySelector<HTMLElement>(':scope > .pill');
    let head: Rect | null = null;
    if (heads.length) { const rs = heads.map(rectOf); head = rs.find((r) => inRect(r, x, y)) ?? rs[0]; }
    else if (pill) { const r = rectOf(pill); head = { x: r.x - 20, y: r.y - 6, w: r.w + 40, h: r.h + 12 }; }
    zs.push({ id: z.dataset.zone!, rect: rectOf(z), head });
  });
  return { win: rectOf(area), zs };
}

let cleanup: (() => void) | null = null;
export function cancelDrag() { cleanup?.(); }

/** Démarre un glissement depuis une poignée. `onclick` : appelé si le pointeur n'a presque pas bougé (menu). */
export function beginDrag(e: PointerEvent, view: ViewId, onclick?: () => void) {
  if (layout.narrow || (e.pointerType === 'mouse' && e.button !== 0)) return;
  e.preventDefault();
  const x0 = e.clientX, y0 = e.clientY, thr = e.pointerType === 'mouse' ? 6 : 10, id = e.pointerId;
  let started = false;
  const move = (ev: PointerEvent) => {
    if (ev.pointerId !== id) return;
    if (!started && Math.hypot(ev.clientX - x0, ev.clientY - y0) < thr) return;
    if (!started) { started = true; drag.on = true; drag.view = view; drag.label = VIEW_LABELS[view]; document.body.classList.add('dock-dragging'); }
    ev.preventDefault();
    drag.x = ev.clientX; drag.y = ev.clientY;
    const m = measure(ev.clientX, ev.clientY);
    drag.target = m ? hitTest(m.zs, m.win, { x: ev.clientX, y: ev.clientY }) : null;
    drag.prev = m && drag.target ? previewRect(drag.target, m.zs, m.win) : null;
  };
  const end = () => { window.removeEventListener('pointermove', move, true); window.removeEventListener('pointerup', up, true); window.removeEventListener('pointercancel', cancel, true); window.removeEventListener('keydown', key, true); document.body.classList.remove('dock-dragging'); drag.on = false; drag.view = null; drag.target = null; drag.prev = null; cleanup = null; };
  const up = (ev: PointerEvent) => {
    if (ev.pointerId !== id) return;
    const t = drag.target, was = started, v = view;
    const inside = ev.clientX >= 0 && ev.clientY >= 0 && ev.clientX <= window.innerWidth && ev.clientY <= window.innerHeight;
    end();
    if (!was) { onclick?.(); return; }
    if (t) layout.dockTo(v, t);
    else if (inside && !layout.floatOf(v)) layout.detach(v, { x: ev.clientX - 160, y: ev.clientY - 16, w: 460, h: 340 });
  };
  const cancel = () => end();
  const key = (ev: KeyboardEvent) => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); end(); } };
  window.addEventListener('pointermove', move, true); window.addEventListener('pointerup', up, true); window.addEventListener('pointercancel', cancel, true); window.addEventListener('keydown', key, true);
  cleanup = end;
}
