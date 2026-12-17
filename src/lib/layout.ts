// Disposition des vues : tailles, repli, panneau flottant, accordéons. Logique pure (testée), sans DOM.
import { DEFAULT_ACC, normalizeAcc } from './accordion';
import type { Acc } from './accordion';
/** v2 : ajoute `acc` (accordéons de la colonne de droite). Les v1 sont migrées à la lecture. */
export const LAYOUT_VERSION = 2;
export interface FloatRect { x: number; y: number; w: number; h: number; }
export interface OpenState { pal: boolean; graph: boolean; vp: boolean; panel: boolean; tl: boolean; }
export interface Layout {
  v: number;
  palW: number; rightW: number; tlH: number; vpH: number;
  open: OpenState;
  float: { on: boolean; full: boolean; rect: FloatRect };
  acc: Acc;
}
export const DEFAULT_LAYOUT: Layout = {
  v: LAYOUT_VERSION, palW: 180, rightW: 430, tlH: 210, vpH: 330,
  open: { pal: true, graph: true, vp: true, panel: true, tl: true },
  float: { on: false, full: false, rect: { x: 120, y: 90, w: 640, h: 460 } },
  acc: DEFAULT_ACC
};
export const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));
export const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(Math.max(min, max), v));

/** Bornes (px) des séparateurs selon la taille de la fenêtre : on garde toujours de la place pour le graphe et le panneau voisin. */
export function limits(vw: number, vh: number, l: Pick<Layout, 'palW' | 'rightW'>) {
  return {
    palW: [120, Math.max(120, Math.min(360, vw * 0.3))] as [number, number],
    rightW: [300, Math.max(300, vw - l.palW - 16 - 260)] as [number, number],
    tlH: [90, Math.max(90, vh * 0.6)] as [number, number],
    vpH: [140, Math.max(140, vh - 62 - 8 - 130 - 120)] as [number, number]
  };
}

export const FLOAT_MIN = { w: 320, h: 240 };
/** Garde le panneau flottant entièrement visible (au moins la barre de titre) et dans les tailles minimales. */
export function clampRect(r: FloatRect, vw: number, vh: number, min: { w: number; h: number } = FLOAT_MIN): FloatRect {
  const w = clamp(r.w, Math.min(min.w, vw), vw), h = clamp(r.h, Math.min(min.h, vh), vh);
  return { w, h, x: clamp(r.x, 0, vw - w), y: clamp(r.y, 0, vh - h) };
}
export function moveRect(r: FloatRect, dx: number, dy: number, vw: number, vh: number, min: { w: number; h: number } = FLOAT_MIN): FloatRect {
  return clampRect({ ...r, x: r.x + dx, y: r.y + dy }, vw, vh, min);
}
/** Redimensionne par une arête ou un coin (n, s, e, w, ne, nw, se, sw) ; le côté opposé reste fixe. */
export function resizeRect(r: FloatRect, edge: string, dx: number, dy: number, vw: number, vh: number, min: { w: number; h: number } = FLOAT_MIN): FloatRect {
  let { x, y, w, h } = r;
  const right = r.x + r.w, bottom = r.y + r.h;
  if (edge.includes('e')) w = r.w + dx;
  if (edge.includes('s')) h = r.h + dy;
  if (edge.includes('w')) { w = r.w - dx; }
  if (edge.includes('n')) { h = r.h - dy; }
  w = clamp(w, min.w, vw); h = clamp(h, min.h, vh);
  if (edge.includes('w')) x = right - w;
  if (edge.includes('n')) y = bottom - h;
  return clampRect({ x, y, w, h }, vw, vh, min);
}

const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
/** Relit une disposition enregistrée : version inconnue ou contenu invalide → disposition par défaut. */
export function normalizeLayout(raw: unknown, vw = 1600, vh = 900): Layout {
  const d = clone(DEFAULT_LAYOUT);
  if (!raw || typeof raw !== 'object') return d;
  const r = raw as Record<string, any>;
  if (r.v !== 1 && r.v !== LAYOUT_VERSION) return d;
  const lim = limits(vw, vh, { palW: num(r.palW, d.palW), rightW: num(r.rightW, d.rightW) });
  const o = (r.open ?? {}) as Record<string, unknown>;
  const f = (r.float ?? {}) as Record<string, any>;
  const rect = (f.rect ?? {}) as Record<string, unknown>;
  const out: Layout = {
    v: LAYOUT_VERSION,
    palW: clamp(num(r.palW, d.palW), ...lim.palW), rightW: clamp(num(r.rightW, d.rightW), ...lim.rightW),
    tlH: clamp(num(r.tlH, d.tlH), ...lim.tlH), vpH: clamp(num(r.vpH, d.vpH), ...lim.vpH),
    open: { pal: o.pal !== false, graph: o.graph !== false, vp: o.vp !== false, panel: o.panel !== false, tl: o.tl !== false },
    float: { on: f.on === true, full: f.full === true, rect: clampRect({ x: num(rect.x, d.float.rect.x), y: num(rect.y, d.float.rect.y), w: num(rect.w, d.float.rect.w), h: num(rect.h, d.float.rect.h) }, vw, vh) },
    acc: r.v === 1 ? clone(DEFAULT_ACC) : normalizeAcc(r.acc)
  };
  return out;
}

/** Rectangle par défaut du panneau flottant au moment du détachement. */
export function defaultFloat(vw: number, vh: number): FloatRect {
  const w = Math.min(680, Math.round(vw * 0.5)), h = Math.min(480, Math.round(vh * 0.6));
  return clampRect({ x: vw - w - 24, y: vh - h - 24, w, h }, vw, vh);
}

/** Pas de clavier d'un séparateur : flèche ±16 px, Maj ±64 px, Début/Fin = bornes. Renvoie la nouvelle valeur ou null si la touche n'est pas gérée. */
export function keyStep(key: string, shift: boolean, vertical: boolean, dir: 1 | -1, value: number, min: number, max: number): number | null {
  const step = shift ? 64 : 16;
  if (key === 'Home') return min;
  if (key === 'End') return max;
  const inc = vertical ? 'ArrowRight' : 'ArrowDown', dec = vertical ? 'ArrowLeft' : 'ArrowUp';
  if (key !== inc && key !== dec) return null;
  return clamp(value + (key === inc ? step : -step) * dir, min, max);
}
