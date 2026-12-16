import type { Ease, Key, KeyValue } from './types';

export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

export function ease(e: Ease | undefined, u: number): number {
  switch (e) {
    case 'in': return u * u * u;
    case 'out': return 1 - (1 - u) ** 3;
    case 'inOut': return u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2;
    default: return u;
  }
}

export const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
export const isVec = (v: unknown): v is number[] => Array.isArray(v) && v.every((x) => typeof x === 'number');

export function lerpV(a: KeyValue, b: KeyValue, u: number): KeyValue {
  if (isNum(a) && isNum(b)) return a + (b - a) * u;
  if (isVec(a) && isVec(b) && a.length === b.length) return a.map((x, i) => x + (b[i] - x) * u);
  return u < 1 ? a : b;
}
export function addV(a: KeyValue, d: KeyValue): KeyValue {
  if (isNum(a) && isNum(d)) return a + d;
  if (isVec(a) && isVec(d)) return a.map((x, i) => x + (d[i] ?? 0));
  return d;
}
export function subV(a: KeyValue, b: KeyValue): KeyValue {
  if (isNum(a) && isNum(b)) return a - b;
  if (isVec(a) && isVec(b)) return a.map((x, i) => x - (b[i] ?? 0));
  return a;
}
export function scaleV(a: KeyValue, s: number): KeyValue {
  if (isNum(a)) return a * s;
  if (isVec(a)) return a.map((x) => x * s);
  return a;
}
export const numeric = (v: unknown) => isNum(v) || isVec(v);

/** Valeur d'une piste à l'instant t (undefined avant la première clé). */
export function evalTrack(keys: Key[] | undefined, t: number): KeyValue | undefined {
  if (!keys || !keys.length || t < keys[0].t - 1e-9) return undefined;
  let lo = 0, hi = keys.length - 1;
  while (lo < hi) {               // dernière clé avec k.t <= t
    const mid = (lo + hi + 1) >> 1;
    if (keys[mid].t <= t + 1e-9) lo = mid; else hi = mid - 1;
  }
  const a = keys[lo];
  const b = keys[lo + 1];
  if (!b) return a.v;
  if (b.step || !numeric(a.v) || !numeric(b.v)) return a.v;
  const span = b.t - a.t;
  const u = span <= 1e-9 ? 1 : (t - a.t) / span;
  return lerpV(a.v, b.v, ease(b.ease, Math.min(1, Math.max(0, u))));
}

/** Insère une clé triée, en remplaçant une clé au même instant. */
export function insertKey(keys: Key[], k: Key) {
  let i = keys.length;
  while (i > 0 && keys[i - 1].t > k.t + 1e-9) i--;
  if (i > 0 && Math.abs(keys[i - 1].t - k.t) <= 1e-9) keys[i - 1] = k;
  else keys.splice(i, 0, k);
}

/** Supprime les clés strictement après t ; renvoie l'ease du segment coupé. */
export function truncateAfter(keys: Key[], t: number): Ease | undefined {
  let cut: Ease | undefined;
  for (let i = keys.length - 1; i >= 0; i--) {
    if (keys[i].t > t + 1e-9) { cut = keys[i].ease ?? cut; keys.splice(i, 1); } else break;
  }
  return cut;
}

// ─── Préréglages d'environnement ───────────────────────────────
export const TIME_PRESETS: Record<string, Record<string, number | number[]>> = {
  dawn:  { sun: 7,  sunAz: 95,  sunColor: [1, 0.66, 0.46], sunInt: 2.2, skyTop: [0.28, 0.36, 0.6],  skyBottom: [1, 0.7, 0.52],   ambient: 0.45, exposure: 1.0 },
  day:   { sun: 52, sunAz: 140, sunColor: [1, 0.96, 0.9],  sunInt: 3.4, skyTop: [0.2, 0.44, 0.86], skyBottom: [0.74, 0.85, 0.96], ambient: 0.7,  exposure: 0.85 },
  dusk:  { sun: 5,  sunAz: 255, sunColor: [1, 0.48, 0.26], sunInt: 2.0, skyTop: [0.18, 0.13, 0.36], skyBottom: [0.98, 0.46, 0.32], ambient: 0.38, exposure: 1.05 },
  night: { sun: 38, sunAz: 210, sunColor: [0.55, 0.66, 1],  sunInt: 0.35, skyTop: [0.01, 0.015, 0.045], skyBottom: [0.05, 0.07, 0.14], ambient: 0.14, exposure: 1.25 }
};
export const WEATHER_PRESETS: Record<string, Record<string, number>> = {
  clear: { fog: 0.004, rain: 0, wet: 0 },
  fog:   { fog: 0.07,  rain: 0, wet: 0.35 },
  rain:  { fog: 0.022, rain: 1, wet: 1 }
};
export const ENV_DEFAULT: Record<string, KeyValue> = {
  preset: 'studio', ...TIME_PRESETS.day, ...WEATHER_PRESETS.clear
};
export const CAM_DEFAULT: Record<string, KeyValue> = { pos: [0, 1.7, 9], look: [0, 1.2, 0], fov: 37.8 };

export function hexToRgb(h: string): number[] {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(h).trim());
  if (!m) return [0.6, 0.6, 0.6];
  const n = parseInt(m[1], 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
export function rgbToHex(c: number[]): string {
  return '#' + c.slice(0, 3).map((x) => Math.round(Math.min(1, Math.max(0, x)) * 255).toString(16).padStart(2, '0')).join('');
}
