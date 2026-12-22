// Disposition libre des vues : arbre de découpes (zones, découpes horizontales/verticales), panneaux flottants, hit-test des cibles de dépôt.
// Logique pure (testée), sans DOM : toutes les opérations renvoient une nouvelle disposition, jamais de mutation de l'entrée.
import { clamp, clampRect, defaultFloat, normalizeLayout, resizeRect } from './layout';
import type { FloatRect, Layout } from './layout';
import { DEFAULT_ACC, MIN_BODY, SEC_IDS } from './accordion';
import type { IconId } from './icons';

export type ViewId = 'pal' | 'scene' | 'graph' | 'vp' | 'tl' | 'inspect' | 'mat' | 'dsl' | 'problems';
export const VIEW_IDS: ViewId[] = ['pal', 'scene', 'graph', 'vp', 'inspect', 'mat', 'dsl', 'problems', 'tl'];
export const VIEW_LABELS: Record<ViewId, string> = { pal: 'Palette', scene: 'Scène', graph: 'Graphe', vp: 'Vue 3D', tl: 'Timeline', inspect: 'Inspecteur', mat: 'Matériaux', dsl: 'DSL', problems: 'Problèmes' };
/** Icône de chaque vue (jeu d'icônes : en-têtes de section, bascules de la vue étroite). */
export const VIEW_ICONS: Record<ViewId, IconId> = { pal: 'view-palette', scene: 'view-scene', graph: 'view-graph', vp: 'view-3d', tl: 'view-timeline', inspect: 'view-inspector', mat: 'view-materials', dsl: 'view-dsl', problems: 'view-problems' };
export const SECTION_VIEWS: ViewId[] = ['inspect', 'mat', 'dsl', 'problems'];
/** Sections de la vue étroite (une seule ouverte à la fois) : l'arbre de scène, puis les panneaux. */
export const NARROW_VIEWS: ViewId[] = ['scene', ...SECTION_VIEWS];
export const isView = (x: unknown): x is ViewId => VIEW_IDS.includes(x as ViewId);
export type Side = 'left' | 'right' | 'top' | 'bottom';
export const SIDES: Side[] = ['left', 'right', 'top', 'bottom'];
export const SIDE_LABELS: Record<Side, string> = { left: 'Gauche', right: 'Droite', top: 'Haut', bottom: 'Bas' };

export const DOCK_VERSION = 3;
export const MIN_ZONE = 120;                               // taille minimale d'une zone (px)
export const FLOAT_MIN2 = { w: 200, h: 120 };              // taille minimale d'un panneau flottant
export const SCENE_H = 290;                                 // hauteur préférée de l'arbre de scène au-dessus de la palette
export const DEFAULT_BODY_H = 260;                          // hauteur préférée du corps d'une vue empilée

/** Zone : une ou plusieurs vues empilées en accordéon (une vue seule occupe toute la zone). */
export interface Zone { t: 'zone'; id: string; views: ViewId[]; open: Partial<Record<ViewId, boolean>>; h: Partial<Record<ViewId, number>>; band?: boolean; }
/** Découpe : enfants côte à côte (`h`) ou les uns sur les autres (`v`), tailles relatives (somme 1). */
export interface Split { t: 'split'; dir: 'h' | 'v'; sizes: number[]; kids: DockNode[]; }
export type DockNode = Zone | Split;
export interface Floating { view: ViewId; x: number; y: number; w: number; h: number; z: number; full: boolean; last?: string; back?: { root: DockNode; sig: string }; }
export interface Dock {
  root: DockNode | null;
  floats: Floating[];
  hidden: Partial<Record<ViewId, boolean>>;   // vues repliées par le menu Disposition
  max: ViewId | null;                         // vue agrandie sur toute la zone de travail
  zn: number;                                 // compteur d'identifiants de zones
  last: ViewId;                               // section ouverte en vue étroite
  autoProblems: boolean;
}

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
const zone = (id: string, views: ViewId[], open: Partial<Record<ViewId, boolean>> = {}, h: Partial<Record<ViewId, number>> = {}): Zone => ({ t: 'zone', id, views, open, h });
/** Zone de bande (haut ou bas de la fenêtre) : les dépôts successifs sur le même bord s'y ajoutent côte à côte. */
const band = (z: Zone): Zone => { z.band = true; return z; };

// ─── Disposition par défaut (équivalente à l'ancienne grille) ───────────
export interface PxLayout { palW: number; rightW: number; tlH: number; vpH: number; }
/** Construit la disposition à partir des anciennes tailles en pixels, converties en parts selon la taille de fenêtre. */
export function dockFromPx(px: PxLayout, vw = 1600, vh = 900): Dock {
  const W = Math.max(400, vw - 16 - 16), Ht = Math.max(300, vh - 16 - 62 - 8);        // largeur utile (2 séparateurs), hauteur utile (1 séparateur)
  const pal = clamp(px.palW / W, 0.05, 0.5), right = clamp(px.rightW / W, 0.1, 0.7), graph = Math.max(0.1, 1 - pal - right);
  const tl = clamp(px.tlH / Ht, 0.06, 0.6), top = 1 - tl;
  const rh = Math.max(100, Ht - px.tlH - 8 - 8), vp = clamp(px.vpH / rh, 0.1, 0.9);
  const panel = zone('panel', [...SECTION_VIEWS], { ...DEFAULT_ACC.open }, { ...DEFAULT_ACC.h });
  const root: Split = {
    t: 'split', dir: 'v', sizes: [top, tl], kids: [
      { t: 'split', dir: 'h', sizes: [pal, graph, right], kids: [zone('pal', ['scene', 'pal'], { scene: true, pal: true }, { scene: SCENE_H }), zone('graph', ['graph']), { t: 'split', dir: 'v', sizes: [vp, 1 - vp], kids: [zone('vp', ['vp']), panel] }] },
      band(zone('tl', ['tl']))
    ]
  };
  return norm({ root, floats: [], hidden: {}, max: null, zn: 5, last: 'inspect', autoProblems: false });
}
export const defaultDock = (vw = 1600, vh = 900): Dock => dockFromPx({ palW: 240, rightW: 430, tlH: 210, vpH: 330 }, vw, vh);
function norm(d: Dock): Dock { d.root = d.root ? fix(d.root) : null; return d; }

// ─── Parcours ─────────────────────────────────────────────────
export function zones(n: DockNode | null, out: Zone[] = []): Zone[] {
  if (!n) return out;
  if (n.t === 'zone') out.push(n); else n.kids.forEach((k) => zones(k, out));
  return out;
}
export const findZone = (d: Dock, id: string) => zones(d.root).find((z) => z.id === id);
export const zoneOf = (d: Dock, v: ViewId) => zones(d.root).find((z) => z.views.includes(v));
export const floatOf = (d: Dock, v: ViewId) => d.floats.find((f) => f.view === v);
/** Une vue est visible si elle n'est pas masquée (une vue détachée est visible aussi). */
export const isShown = (d: Dock, v: ViewId) => !d.hidden[v];
export const zoneViews = (d: Dock, z: Zone) => z.views.filter((v) => isShown(d, v));
export const nodeShown = (d: Dock, n: DockNode): boolean => (n.t === 'zone' ? zoneViews(d, n).length > 0 : n.kids.some((k) => nodeShown(d, k)));
export function allViews(d: Dock): ViewId[] { return [...zones(d.root).flatMap((z) => z.views), ...d.floats.map((f) => f.view)]; }

// ─── Nettoyage de l'arbre ────────────────────────────────────
/** Supprime les zones vides, remonte les découpes à un seul enfant, fusionne les découpes imbriquées de même sens, renormalise les tailles. */
function fix(n: DockNode): DockNode | null {
  if (n.t === 'zone') return n.views.length ? n : null;
  const kids: DockNode[] = [], sizes: number[] = [];
  n.kids.forEach((k, i) => {
    const r = fix(k); if (!r) return;
    const s = Number.isFinite(n.sizes[i]) && n.sizes[i] > 0 ? n.sizes[i] : 1 / Math.max(1, n.kids.length);
    if (r.t === 'split' && r.dir === n.dir) { const t = sum(r.sizes) || 1; r.kids.forEach((kk, j) => { kids.push(kk); sizes.push(s * r.sizes[j] / t); }); }
    else { kids.push(r); sizes.push(s); }
  });
  if (!kids.length) return null;
  if (kids.length === 1) return kids[0];
  const t = sum(sizes) || 1;
  return { t: 'split', dir: n.dir, sizes: sizes.map((x) => x / t), kids };
}
function strip(n: DockNode | null, v: ViewId): DockNode | null {
  if (!n) return null;
  if (n.t === 'zone') { n.views = n.views.filter((x) => x !== v); delete n.open[v]; delete n.h[v]; return n; }
  n.kids = n.kids.map((k) => strip(k, v)).filter((k): k is DockNode => !!k);
  return n;
}
function newZoneId(d: Dock): string { d.zn += 1; return 'z' + d.zn; }
/** Retire la vue de l'arbre et des panneaux flottants (état interne : renvoie l'ancienne zone et le rectangle flottant éventuels). */
function take(d: Dock, v: ViewId): { zone?: string; float?: Floating } {
  const z = zoneOf(d, v); const f = floatOf(d, v);
  d.root = d.root ? fix(strip(d.root, v)!) : null;
  d.floats = d.floats.filter((x) => x.view !== v);
  if (d.max === v) d.max = null;
  return { zone: z?.id, float: f };
}

// ─── Dépôt ─────────────────────────────────────────────────
export type Target = { kind: 'window'; side: Side } | { kind: 'zone'; zone: string; side: Side } | { kind: 'stack'; zone: string };
const dirOf = (s: Side): 'h' | 'v' => (s === 'left' || s === 'right' ? 'h' : 'v');
const before = (s: Side) => s === 'left' || s === 'top';
/** Part d'espace donnée à une zone ajoutée au bord de la fenêtre. */
export const WINDOW_SHARE = 0.25;

function insertAtZone(n: DockNode, id: string, side: Side, nz: Zone): DockNode {
  const dir = dirOf(side);
  if (n.t === 'zone') return n.id === id ? { t: 'split', dir, sizes: [0.5, 0.5], kids: before(side) ? [nz, n] : [n, nz] } : n;
  const i = n.kids.findIndex((k) => k.t === 'zone' && k.id === id);
  if (i >= 0 && n.dir === dir) {
    const s = n.sizes[i] / 2;
    n.sizes.splice(i, 1, s, s); n.kids.splice(before(side) ? i : i + 1, 0, nz);
    return n;
  }
  n.kids = n.kids.map((k) => insertAtZone(k, id, side, nz));
  return n;
}
function insertAtWindow(root: DockNode | null, side: Side, nz: Zone): DockNode {
  if (!root) return nz;
  const dir = dirOf(side);
  // Haut et bas : si une bande de zones existe déjà au bord visé (feuille ou rangée de feuilles), la nouvelle zone s'y ajoute côte à côte.
  if (dir === 'v' && root.t === 'split' && root.dir === 'v') {
    const idx = before(side) ? 0 : root.kids.length - 1, k = root.kids[idx];
    if (nz.band && k.t === 'zone' && k.band) { root.kids[idx] = { t: 'split', dir: 'h', sizes: [0.5, 0.5], kids: [k, nz] }; return root; }
    if (nz.band && k.t === 'split' && k.dir === 'h' && k.kids.every((c) => c.t === 'zone' && c.band)) { k.kids.push(nz); k.sizes = k.kids.map(() => 1 / k.kids.length); return root; }
  }
  if (root.t === 'split' && root.dir === dir) {
    root.sizes = root.sizes.map((s) => s * (1 - WINDOW_SHARE));
    if (before(side)) { root.sizes.unshift(WINDOW_SHARE); root.kids.unshift(nz); } else { root.sizes.push(WINDOW_SHARE); root.kids.push(nz); }
    return root;
  }
  return { t: 'split', dir, sizes: before(side) ? [WINDOW_SHARE, 1 - WINDOW_SHARE] : [1 - WINDOW_SHARE, WINDOW_SHARE], kids: before(side) ? [nz, root] : [root, nz] };
}
/** Ancre une vue (depuis une zone, un panneau flottant ou nulle part) sur une cible. Sans effet si la cible est la zone de la vue seule. */
export function dockTo(dock: Dock, view: ViewId, t: Target): Dock {
  if (t.kind !== 'window') {
    const tz = findZone(dock, t.zone);
    if (!tz) return dock;
    if (t.kind === 'zone' && tz.views.length === 1 && tz.views[0] === view) return dock;      // déposer une vue sur son propre bord : rien à faire
    if (t.kind === 'stack' && tz.views.includes(view)) return dock;
  }
  const d = clone(dock);
  take(d, view);
  if (t.kind === 'stack') {
    const z = findZone(d, t.zone)!; z.views.push(view); z.open[view] = true; z.h[view] = DEFAULT_BODY_H;
  } else {
    const nz = zone(newZoneId(d), [view], { [view]: true });
    if (t.kind === 'window' && (t.side === 'top' || t.side === 'bottom')) band(nz);
    d.root = t.kind === 'window' ? insertAtWindow(d.root, t.side, nz) : insertAtZone(d.root!, t.zone, t.side, nz);
  }
  delete d.hidden[view];
  return norm(d);
}

// ─── Panneaux flottants ────────────────────────────────────
export function raise(dock: Dock, view: ViewId): Dock {
  const f = floatOf(dock, view); if (!f || f.z === Math.max(...dock.floats.map((x) => x.z))) return dock;
  const d = clone(dock); d.floats.find((x) => x.view === view)!.z = Math.max(...d.floats.map((x) => x.z)) + 1; return d;
}
/** Détache une vue en panneau flottant (rectangle borné à l'écran, au premier plan). Une vue déjà flottante est seulement déplacée au premier plan. */
/** Signature d'un arbre (zones, vues, tailles arrondies) : sert à savoir si la disposition n'a pas bougé depuis un détachement. */
const sigOf = (n: DockNode | null): string => JSON.stringify(n, (k, v) => (k === 'sizes' ? (v as number[]).map((x) => Math.round(x * 1000)) : v));
export function detach(dock: Dock, view: ViewId, rect: FloatRect | undefined, vw: number, vh: number): Dock {
  if (floatOf(dock, view)) return raise(dock, view);
  const d = clone(dock);
  const before = d.root ? clone(d.root) : null;
  const { zone: last } = take(d, view);
  const r = clampRect(rect ?? defaultFloat(vw, vh), vw, vh, FLOAT_MIN2);
  d.floats.push({ view, ...r, z: Math.max(0, ...d.floats.map((x) => x.z)) + 1, full: false, last, ...(before ? { back: { root: before, sig: sigOf(d.root) } } : {}) });
  delete d.hidden[view];
  return norm(d);
}
/** Zone d'accueil par défaut quand la dernière zone connue n'existe plus : palette à gauche, timeline en bas, le reste à droite. */
export const DEFAULT_SIDE: Record<ViewId, Side> = { pal: 'left', scene: 'left', tl: 'bottom', graph: 'right', vp: 'right', inspect: 'right', mat: 'right', dsl: 'right', problems: 'right' };
/** Rattache un panneau flottant : à sa dernière zone si elle existe (empilé), sinon sur le bord par défaut. Ne perd jamais la vue. */
export function attach(dock: Dock, view: ViewId): Dock {
  const f = floatOf(dock, view); if (!f) return dock;
  // Disposition inchangée depuis le détachement : retour exact à la place et à la taille d'origine.
  if (f.back && sigOf(dock.root) === f.back.sig) {
    const d = clone(dock); d.root = clone(f.back.root); d.floats = d.floats.filter((x) => x.view !== view); delete d.hidden[view];
    const all = allViews(d);
    if (all.length === new Set(all).size && all.includes(view) && VIEW_IDS.every((v) => all.includes(v))) return norm(d);
  }
  const lastZone = f.last && findZone(dock, f.last);
  if (lastZone) return dockTo(dock, view, { kind: 'stack', zone: lastZone.id });
  return dockTo(dock, view, { kind: 'window', side: DEFAULT_SIDE[view] });
}
export function setFloatRect(dock: Dock, view: ViewId, rect: FloatRect, vw: number, vh: number): Dock {
  const d = clone(dock); const f = d.floats.find((x) => x.view === view); if (!f) return dock;
  Object.assign(f, clampRect(rect, vw, vh, FLOAT_MIN2)); return d;
}
export function resizeFloat(dock: Dock, view: ViewId, edge: string, dx: number, dy: number, vw: number, vh: number): Dock {
  const f = floatOf(dock, view); if (!f) return dock;
  return setFloatRect(dock, view, resizeRect({ x: f.x, y: f.y, w: f.w, h: f.h }, edge, dx, dy, vw, vh, FLOAT_MIN2), vw, vh);
}
export function setFloatFull(dock: Dock, view: ViewId, full: boolean): Dock {
  const d = clone(dock); const f = d.floats.find((x) => x.view === view); if (!f) return dock; f.full = full; return d;
}
/** Après un redimensionnement de la fenêtre : les panneaux flottants restent à l'écran. */
export function keepFloatsOnScreen(dock: Dock, vw: number, vh: number): Dock {
  const d = clone(dock); for (const f of d.floats) Object.assign(f, clampRect(f, vw, vh, FLOAT_MIN2)); return d;
}

// ─── Réglages d'affichage ───────────────────────────────────
export function setHidden(dock: Dock, view: ViewId, hidden: boolean): Dock { const d = clone(dock); d.hidden[view] = hidden; return d; }
export function setMax(dock: Dock, view: ViewId | null): Dock { const d = clone(dock); d.max = view; return d; }
/** Règle la part de l'enfant i d'une découpe (le voisin i+1 compense), sans descendre sous `minFrac`. `path` : indices depuis la racine. */
export function setSplitSize(dock: Dock, path: number[], i: number, frac: number, minFrac = 0.02): Dock {
  const d = clone(dock); let n: DockNode | null = d.root;
  for (const p of path) { if (!n || n.t !== 'split') return dock; n = n.kids[p]; }
  if (!n || n.t !== 'split' || i < 0 || i + 1 >= n.sizes.length) return dock;
  const total = n.sizes[i] + n.sizes[i + 1], a = clamp(frac, Math.min(minFrac, total / 2), total - Math.min(minFrac, total / 2));
  n.sizes[i] = a; n.sizes[i + 1] = total - a; return d;
}
/** Section d'accordéon : ouvre ou ferme dans sa zone. En vue étroite, une seule section est ouverte (`last`). */
export function toggleView(dock: Dock, view: ViewId, narrow = false): Dock {
  const d = clone(dock);
  if (narrow) { d.last = d.last === view ? ('' as ViewId) : view; return d; }
  const z = zoneOf(d, view); if (!z) return dock;
  z.open[view] = !isOpenIn(z, view); return d;
}
export const isOpenIn = (z: Zone, v: ViewId) => z.views.length === 1 || z.open[v] === true;
/** Ouvre la vue (sélection d'un nœud, « Ouvrir dans Matériaux »…) sans refermer les autres, sauf en vue étroite. */
export function revealView(dock: Dock, view: ViewId, narrow = false): Dock {
  const d = clone(dock);
  if (narrow) { d.last = view; return d; }
  const z = zoneOf(d, view); if (!z) return raise(dock, view);
  if (z.open[view] === true) return dock;
  z.open[view] = true; d.last = view; return d;
}
export function moveInZone(dock: Dock, view: ViewId, dir: -1 | 1): Dock {
  const d = clone(dock); const z = zoneOf(d, view); if (!z) return dock;
  const i = z.views.indexOf(view), j = i + dir; if (j < 0 || j >= z.views.length) return dock;
  [z.views[i], z.views[j]] = [z.views[j], z.views[i]]; return d;
}

// ─── Hauteurs des vues empilées dans une zone ───────────────────
/** Hauteurs (px) des corps ouverts d'une zone de hauteur H : la dernière ouverte prend le reste, les autres rétrécissent si la place manque. */
export function zoneBodySizes(open: ViewId[], h: Partial<Record<ViewId, number>>, H: number, nHeads: number, headH = 36, splitH = 8, min = MIN_BODY): Record<string, number> {
  const out: Record<string, number> = {}; const n = open.length; if (!n) return out;
  const avail = H - nHeads * headH - (n - 1) * splitH;
  const want = open.slice(0, -1).map((id) => Math.max(min, Math.round(h[id] ?? DEFAULT_BODY_H)));
  const deficit = min - (avail - sum(want));
  if (deficit > 0) { const ex = want.map((w) => w - min), tot = sum(ex); if (tot > 0) { const take = Math.min(deficit, tot); for (let i = 0; i < want.length; i++) want[i] -= Math.round((ex[i] / tot) * take); } }
  open.slice(0, -1).forEach((id, i) => { out[id] = want[i]; });
  out[open[n - 1]] = Math.max(min, Math.round(avail - sum(want)));
  return out;
}

// ─── Hit-test des cibles de dépôt ─────────────────────────────
export interface Rect { x: number; y: number; w: number; h: number; }
export interface ZoneRect { id: string; rect: Rect; head?: Rect | null; }
export interface HitOpts { edge: number; band: number; bandMax: number; }
export const HIT_DEFAULT: HitOpts = { edge: 24, band: 0.28, bandMax: 96 };
const inside = (r: Rect, p: { x: number; y: number }) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
/** Cible de dépôt sous le curseur : bord de fenêtre (priorité), bande d'en-tête d'une zone (empiler), bord de zone ; rien au centre. */
export function hitTest(zs: ZoneRect[], win: Rect, p: { x: number; y: number }, o: HitOpts = HIT_DEFAULT): Target | null {
  if (!inside(win, p)) return null;
  const dw: [Side, number][] = [['left', p.x - win.x], ['right', win.x + win.w - p.x], ['top', p.y - win.y], ['bottom', win.y + win.h - p.y]];
  const near = dw.filter(([, d]) => d <= o.edge).sort((a, b) => a[1] - b[1])[0];
  if (near) return { kind: 'window', side: near[0] };
  const z = zs.find((q) => inside(q.rect, p)); if (!z) return null;
  if (z.head && inside(z.head, p)) return { kind: 'stack', zone: z.id };
  const r = z.rect, bx = Math.min(o.bandMax, r.w * o.band), by = Math.min(o.bandMax, r.h * o.band);
  const dz: [Side, number][] = [['left', (p.x - r.x) / bx], ['right', (r.x + r.w - p.x) / bx], ['top', (p.y - r.y) / by], ['bottom', (r.y + r.h - p.y) / by]];
  const hit = dz.filter(([, d]) => d <= 1).sort((a, b) => a[1] - b[1])[0];
  return hit ? { kind: 'zone', zone: z.id, side: hit[0] } : null;
}
/** Rectangle (écran) de la zone qui serait créée : moitié de la zone côté visé, zone entière pour un empilement, quart de la fenêtre pour un bord de fenêtre. */
export function previewRect(t: Target, zs: ZoneRect[], win: Rect): Rect | null {
  if (t.kind === 'window') {
    const k = WINDOW_SHARE;
    return t.side === 'left' ? { x: win.x, y: win.y, w: win.w * k, h: win.h } : t.side === 'right' ? { x: win.x + win.w * (1 - k), y: win.y, w: win.w * k, h: win.h }
      : t.side === 'top' ? { x: win.x, y: win.y, w: win.w, h: win.h * k } : { x: win.x, y: win.y + win.h * (1 - k), w: win.w, h: win.h * k };
  }
  const z = zs.find((q) => q.id === t.zone); if (!z) return null;
  const r = z.rect; if (t.kind === 'stack') return z.head ? { x: r.x, y: r.y, w: r.w, h: Math.min(r.h, z.head.h + 40) } : r;
  return t.side === 'left' ? { x: r.x, y: r.y, w: r.w / 2, h: r.h } : t.side === 'right' ? { x: r.x + r.w / 2, y: r.y, w: r.w / 2, h: r.h }
    : t.side === 'top' ? { x: r.x, y: r.y, w: r.w, h: r.h / 2 } : { x: r.x, y: r.y + r.h / 2, w: r.w, h: r.h / 2 };
}

// ─── Validation, migration ────────────────────────────────────
function validNode(n: unknown, seen: Set<string>, ids: Set<string>, depth = 0): DockNode | null {
  if (!n || typeof n !== 'object' || depth > 12) return null;
  const r = n as Record<string, any>;
  if (r.t === 'zone') {
    if (typeof r.id !== 'string' || !r.id || ids.has(r.id) || !Array.isArray(r.views) || !r.views.length) return null;
    ids.add(r.id);
    for (const v of r.views) { if (!isView(v) || seen.has(v)) return null; seen.add(v); }
    const open: Zone['open'] = {}, h: Zone['h'] = {};
    for (const v of r.views as ViewId[]) {
      if (typeof r.open?.[v] === 'boolean') open[v] = r.open[v];
      if (typeof r.h?.[v] === 'number' && Number.isFinite(r.h[v])) h[v] = Math.round(clamp(r.h[v], MIN_BODY, 2000));
    }
    const z = zone(r.id, [...r.views], open, h); if (r.band === true) z.band = true; return z;
  }
  if (r.t === 'split') {
    if ((r.dir !== 'h' && r.dir !== 'v') || !Array.isArray(r.kids) || r.kids.length < 2 || !Array.isArray(r.sizes) || r.sizes.length !== r.kids.length) return null;
    if (!r.sizes.every((s: unknown) => typeof s === 'number' && Number.isFinite(s) && s > 0)) return null;
    const kids: DockNode[] = [];
    for (const k of r.kids) { const c = validNode(k, seen, ids, depth + 1); if (!c) return null; kids.push(c); }
    return { t: 'split', dir: r.dir, sizes: [...r.sizes], kids };
  }
  return null;
}
/** Relit une disposition v3 : tout ce qui est incohérent (JSON invalide, vue inconnue ou en double, arbre faux) donne null ; une vue manquante est ajoutée à son bord par défaut. */
export function validateDock(raw: unknown, vw = 1600, vh = 900): Dock | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, any>;
  const seen = new Set<string>(), ids = new Set<string>();
  let root: DockNode | null = null;
  if (r.root !== null && r.root !== undefined) { root = validNode(r.root, seen, ids); if (!root) return null; }
  const floats: Floating[] = [];
  if (r.floats !== undefined && !Array.isArray(r.floats)) return null;
  for (const f of (r.floats ?? []) as any[]) {
    if (!f || !isView(f.view) || seen.has(f.view)) return null;
    seen.add(f.view);
    const rect = clampRect({ x: Number(f.x) || 0, y: Number(f.y) || 0, w: Number(f.w) || 400, h: Number(f.h) || 300 }, vw, vh, FLOAT_MIN2);
    floats.push({ view: f.view, ...rect, z: Number.isFinite(f.z) ? f.z : floats.length + 1, full: f.full === true, last: typeof f.last === 'string' ? f.last : undefined, ...(f.back && typeof f.back.sig === 'string' && f.back.root && typeof f.back.root === 'object' ? { back: { root: f.back.root, sig: f.back.sig } } : {}) });
  }
  const hidden: Dock['hidden'] = {}; for (const v of VIEW_IDS) if (r.hidden?.[v] === true) hidden[v] = true;
  let d: Dock = {
    root, floats, hidden, max: isView(r.max) ? r.max : null, zn: Number.isFinite(r.zn) ? Math.max(5, Math.floor(r.zn)) : 5,
    last: isView(r.last) && NARROW_VIEWS.includes(r.last) ? r.last : 'inspect', autoProblems: r.autoProblems === true
  };
  d.zn = Math.max(d.zn, ...zones(root).map((z) => Number(/^z(\d+)$/.exec(z.id)?.[1] ?? 0)));
  d = norm(d);
  // disposition enregistrée avant l'arbre de scène : il s'empile au-dessus de la palette, sans toucher au reste
  const pz = zoneOf(d, 'pal');
  if (pz && !allViews(d).includes('scene')) { if (pz.views.length === 1) pz.open.pal = true; pz.views.unshift('scene'); pz.open.scene = true; pz.h.scene = SCENE_H; }
  for (const v of VIEW_IDS) if (!allViews(d).includes(v)) d = dockTo(d, v, { kind: 'window', side: DEFAULT_SIDE[v] });   // vue manquante : jamais perdue
  if (d.max && !allViews(d).includes(d.max)) d.max = null;
  return d;
}
/** Convertit une disposition v1/v2 (largeurs et hauteurs en pixels, panneau flottant, accordéons) en disposition v3. */
export function migrateLayout(l: Layout, vw = 1600, vh = 900): Dock {
  const d = dockFromPx(l, vw, vh);
  const panel = findZone(d, 'panel')!;
  panel.views = [...l.acc.order] as ViewId[]; panel.open = { ...l.acc.open }; panel.h = { ...l.acc.h };
  d.last = l.acc.last; d.autoProblems = l.acc.autoProblems;
  d.hidden = { pal: !l.open.pal, graph: !l.open.graph, vp: !l.open.vp, tl: !l.open.tl };
  for (const v of SECTION_VIEWS) d.hidden[v] = !l.open.panel;
  if (l.float.on) { const r = clampRect(l.float.rect, vw, vh, FLOAT_MIN2); const out = detach(d, 'vp', r, vw, vh); out.floats[0].full = l.float.full; return out; }
  return d;
}
/** Point d'entrée de la lecture : v3 relue, v1/v2 migrées, le reste → défaut. */
export function normalizeDock(raw: unknown, vw = 1600, vh = 900): Dock {
  try {
    const r = raw as Record<string, any> | null;
    if (r && typeof r === 'object') {
      if (r.v === DOCK_VERSION) return validateDock(r.dock, vw, vh) ?? defaultDock(vw, vh);
      if (r.v === 1 || r.v === 2) return migrateLayout(normalizeLayout(r, vw, vh), vw, vh);
    }
  } catch { /* disposition illisible : défaut */ }
  return defaultDock(vw, vh);
}
export const serializeDock = (d: Dock) => JSON.stringify({ v: DOCK_VERSION, dock: d });
export { SEC_IDS };
