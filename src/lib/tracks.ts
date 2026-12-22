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
  dawn:  { sun: 7,  sunAz: 60,  sunColor: [1, 0.66, 0.46], sunInt: 2.2, skyTop: [0.28, 0.36, 0.6],  skyBottom: [1, 0.7, 0.52],   ambient: 0.45, exposure: 1.0, night: 0 },
  day:   { sun: 52, sunAz: 20, sunColor: [1, 0.96, 0.9],  sunInt: 3.4, skyTop: [0.2, 0.44, 0.86], skyBottom: [0.74, 0.85, 0.96], ambient: 0.7,  exposure: 0.85, night: 0 },
  dusk:  { sun: 5,  sunAz: 305, sunColor: [1, 0.48, 0.26], sunInt: 2.0, skyTop: [0.18, 0.13, 0.36], skyBottom: [0.98, 0.46, 0.32], ambient: 0.38, exposure: 1.05, night: 0 },
  night: { sun: 38, sunAz: 30, sunColor: [0.55, 0.66, 1],  sunInt: 0.55, skyTop: [0.01, 0.015, 0.045], skyBottom: [0.05, 0.07, 0.14], ambient: 0.3, exposure: 1.25, night: 1 }
};
export const WEATHER_PRESETS: Record<string, Record<string, number>> = {
  clear:  { fog: 0.004, rain: 0,   wet: 0,    cloud: 0.1,  snow: 0, storm: 0 },
  cloudy: { fog: 0.01,  rain: 0,   wet: 0.1,  cloud: 0.85, snow: 0, storm: 0 },
  fog:    { fog: 0.07,  rain: 0,   wet: 0.35, cloud: 0.5,  snow: 0, storm: 0 },
  rain:   { fog: 0.022, rain: 1,   wet: 1,    cloud: 0.9,  snow: 0, storm: 0 },
  storm:  { fog: 0.03,  rain: 1.4, wet: 1,    cloud: 1,    snow: 0, storm: 1 },
  snow:   { fog: 0.03,  rain: 0,   wet: 0.15, cloud: 0.8,  snow: 1, storm: 0 },
  // tempête de neige (WX.blizzard de STT : neige 1, brume forte, couverture totale)
  blizzard: { fog: 0.06, rain: 0, wet: 0.15, cloud: 1, snow: 1.6, storm: 0 }
};
/** Saison : feuillage (couleur, densité), teinte du sol herbeux, couverture de neige de base, éclairage solaire. */
export const SEASON_PRESETS: Record<string, Record<string, number | number[]>> = {
  spring: { doy: 0.3, foliage: [0.42, 0.72, 0.28], leaf: 0.8, groundTint: [0.34, 0.56, 0.24], snowBase: 0, sunMul: 1.0 },
  summer: { doy: 0.55, foliage: [0.2, 0.5, 0.17], leaf: 1, groundTint: [0.3, 0.46, 0.18], snowBase: 0, sunMul: 1.12 },
  autumn: { doy: 0.8, foliage: [0.78, 0.38, 0.1], leaf: 0.55, groundTint: [0.5, 0.38, 0.2], snowBase: 0, sunMul: 0.9 },
  winter: { doy: 1.02, foliage: [0.3, 0.34, 0.28], leaf: 0, groundTint: [0.62, 0.64, 0.66], snowBase: 0.55, sunMul: 0.72 }
};
/** Probabilités de météo par saison (météo « auto » : tirage déterministe selon la graine). */
export const SEASON_WEATHER: Record<string, [string, number][]> = {
  spring: [['clear', 0.4], ['cloudy', 0.25], ['rain', 0.25], ['fog', 0.07], ['storm', 0.03]],
  summer: [['clear', 0.6], ['cloudy', 0.15], ['storm', 0.12], ['rain', 0.08], ['fog', 0.05]],
  autumn: [['cloudy', 0.3], ['rain', 0.3], ['fog', 0.2], ['clear', 0.15], ['storm', 0.05]],
  winter: [['snow', 0.4], ['cloudy', 0.25], ['fog', 0.15], ['clear', 0.15], ['rain', 0.05]]
};
export function pickWeather(season: string, rand: () => number): string {
  const tab = SEASON_WEATHER[season] ?? SEASON_WEATHER.summer;
  let u = rand();
  for (const [w, p] of tab) { if (u < p) return w; u -= p; }
  return tab[0][0];
}
/** Instant (s) du début de l'éclair d'indice k (cycle de 5,5 s) : le même tirage que `lightning`. */
export function strikeAt(seed: number, k: number): number { return k * 5.5 + mulberry32(hashStr(`${seed}|L|${k}`))() * 3.2; }
/** Éclairs déterministes : intensité 0..1 à l'instant t pour une graine donnée (cycle ≈ 5,5 s). */
export function lightning(seed: number, t: number): { f: number; k: number } {
  let f = 0, kk = -1;
  const k0 = Math.floor(t / 5.5);
  for (let k = k0 - 1; k <= k0; k++) {
    if (k < 0) continue;
    const r = mulberry32(hashStr(`${seed}|L|${k}`));
    const s = k * 5.5 + r() * 3.2;
    const d = t - s;
    if (d < 0 || d > 1.2) continue;
    const v = Math.exp(-d * 9) + (d > 0.2 ? 0.7 * Math.exp(-(d - 0.2) * 11) : 0);
    if (v > f) { f = v; kk = k; }
  }
  return { f: Math.min(1, f), k: kk };
}
export const ENV_DEFAULT: Record<string, KeyValue> = {
  preset: 'studio', ...TIME_PRESETS.day, ...WEATHER_PRESETS.clear, ...SEASON_PRESETS.summer, wind: 1.5
};
export const CAM_DEFAULT: Record<string, KeyValue> = { pos: [0, 2, 10], look: [0, 1.4, 0], fov: 37.8 };

export function hexToRgb(h: string): number[] {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(h).trim());
  if (!m) return [0.6, 0.6, 0.6];
  const n = parseInt(m[1], 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
export function rgbToHex(c: number[]): string {
  return '#' + c.slice(0, 3).map((x) => Math.round(Math.min(1, Math.max(0, x)) * 255).toString(16).padStart(2, '0')).join('');
}
