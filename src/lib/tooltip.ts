// Tooltips : survol souris et focus clavier après ~400 ms, appui long (500 ms) au doigt sans déclencher l'action.
// Un seul élément, monté dans document.body (jamais rogné par une zone), fermé par Échap, perte de focus ou clic.
import { placeTip, tipText } from './toolbar';

let el: HTMLDivElement | null = null;
let owner: HTMLElement | null = null;
let hideTimer: ReturnType<typeof setTimeout> | undefined;

function ensure(): HTMLDivElement {
  if (!el) {
    el = document.createElement('div'); el.id = 'sf-tip'; el.setAttribute('role', 'tooltip'); el.hidden = true; document.body.appendChild(el);
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape') hide(); }, true);
    window.addEventListener('pointerdown', (e) => { if (owner && !owner.contains(e.target as Node)) hide(); }, true);
    window.addEventListener('scroll', () => hide(), true); window.addEventListener('resize', () => hide());
  }
  return el;
}
export function hide() { clearTimeout(hideTimer); if (el) el.hidden = true; owner = null; }
function show(anchor: HTMLElement, text: string) {
  const t = ensure(); t.textContent = text; t.hidden = false; t.style.left = '0px'; t.style.top = '0px';
  const r = anchor.getBoundingClientRect(), s = t.getBoundingClientRect();
  const p = placeTip({ x: r.left, y: r.top, w: r.width, h: r.height }, { w: s.width, h: s.height }, { w: window.innerWidth, h: window.innerHeight });
  t.style.left = p.x + 'px'; t.style.top = p.y + 'px'; owner = anchor;
}

export interface TipParam { text: string; shortcut?: string; /** pas d'infobulle à l'appui long (poignées de glisser, dont l'appui long est déjà un geste) */ noPress?: boolean; }
/** Action Svelte : `use:tip={{ text: 'Déplacer', shortcut: 'W' }}`. */
export function tip(node: HTMLElement, param: TipParam) {
  let p = param, timer: ReturnType<typeof setTimeout> | undefined, press: ReturnType<typeof setTimeout> | undefined, held = false, sx = 0, sy = 0;
  const label = () => tipText(p.text, p.shortcut);
  const later = (ms: number) => { clearTimeout(timer); timer = setTimeout(() => show(node, label()), ms); };
  const enter = (e: PointerEvent) => { if (e.pointerType === 'mouse') later(400); };
  // Au doigt, la fin de l'appui déclenche aussi `pointerleave` : l'infobulle reste lisible jusqu'à sa fermeture (3 s, Échap, autre appui).
  const leave = (e?: Event) => { if ((e as PointerEvent | undefined)?.pointerType === 'touch') return; clearTimeout(timer); hide(); };
  const focus = () => { if (node.matches(':focus-visible')) later(400); };
  const down = (e: PointerEvent) => {
    clearTimeout(timer);
    if (e.pointerType === 'mouse') { hide(); return; }
    if (p.noPress) { hide(); return; }
    hide(); held = false; sx = e.clientX; sy = e.clientY; clearTimeout(press);
    press = setTimeout(() => { held = true; show(node, label()); clearTimeout(hideTimer); hideTimer = setTimeout(hide, 3000); }, 500);
  };
  const move = (e: PointerEvent) => { if (press && Math.hypot(e.clientX - sx, e.clientY - sy) > 10) clearTimeout(press); };
  const up = () => clearTimeout(press);
  const click = (e: Event) => { if (held) { held = false; e.stopPropagation(); e.preventDefault(); } };
  const ctx = (e: Event) => { if (held) e.preventDefault(); };
  node.addEventListener('pointerenter', enter); node.addEventListener('pointerleave', leave); node.addEventListener('focus', focus); node.addEventListener('blur', leave);
  node.addEventListener('pointerdown', down); node.addEventListener('pointermove', move); node.addEventListener('pointerup', up); node.addEventListener('pointercancel', up);
  node.addEventListener('click', click, true); node.addEventListener('contextmenu', ctx);
  return {
    update(n: TipParam) { p = n; if (owner === node && el && !el.hidden) el.textContent = label(); },
    destroy() { clearTimeout(timer); clearTimeout(press); if (owner === node) hide();
      node.removeEventListener('pointerenter', enter); node.removeEventListener('pointerleave', leave); node.removeEventListener('focus', focus); node.removeEventListener('blur', leave);
      node.removeEventListener('pointerdown', down); node.removeEventListener('pointermove', move); node.removeEventListener('pointerup', up); node.removeEventListener('pointercancel', up);
      node.removeEventListener('click', click, true); node.removeEventListener('contextmenu', ctx); }
  };
}
