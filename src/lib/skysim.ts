// Ciel et météo : modèle astronomique et météorologique PUR (aucune dépendance à three.js ni au DOM).
// Repris et adapté de STT (dépôt mcgivrer/stt, propriété de l'utilisateur), fichier shared/inc-core.js :
//   - skyAstro / updateSky  : position du soleil (déclinaison, angle horaire), durée du jour, jour/crépuscule, lumière du soleil ;
//   - atmoJS / skyFog       : diffusion de Rayleigh et de Mie (jumeau JS du shader), couleur de la brume ;
//   - WX / WINDS / updateWeather : états météo, vent, sol qui se mouille et neige qui s'accumule.
// Adaptations pour SceneFlow : tout est fonction de l'heure de la timeline (déterministe, rejouable en arrière) ;
// aucun Math.random ni horloge ; la lune et ses phases sont un ajout propre à SceneFlow (STT n'a pas de lune).
import { TIME_PRESETS, mulberry32, hashStr } from './tracks';

export const SEASON_DOY: Record<string, number> = { spring: 0.3, summer: 0.55, autumn: 0.8, winter: 0.02 };
export const LATITUDE = 48.86, TILT = 23.44;

const D2R = Math.PI / 180;
export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const smoothstep = (x: number, a: number, b: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const wrap = (a: number, n: number) => ((a % n) + n) % n;

// ─── Astronomie (skyAstro) ───────────────────────────────────
export interface SunPos { elev: number; az: number; decl: number; daylight: number; dir: [number, number, number]; }
/** Soleil à l'heure locale `hour` (0 à 24), jour de l'année doy (0 à 1, 0,218 = équinoxe de printemps), latitude lat (°). elev et az en degrés ;
 *  az = 0 au sud, 90 à l'est (même convention que les pistes env.sunAz). */
export function sunPosition(hour: number, doy: number, lat = LATITUDE, tilt = TILT, dayH = 24): SunPos {
  const eps = tilt * D2R, phi = lat * D2R, lam = (doy - 0.218) * Math.PI * 2;
  const dec = Math.asin(Math.sin(eps) * Math.sin(lam)), H = (wrap(hour, 24) / 24 - 0.5) * Math.PI * 2;
  const east = -Math.cos(dec) * Math.sin(H), north = Math.sin(dec) * Math.cos(phi) - Math.cos(dec) * Math.cos(H) * Math.sin(phi);
  const up = Math.sin(dec) * Math.sin(phi) + Math.cos(dec) * Math.cos(H) * Math.cos(phi);
  const n = Math.hypot(east, up, north) || 1;
  const dir: [number, number, number] = [east / n, up / n, -north / n];
  const c = -Math.tan(phi) * Math.tan(dec);
  const daylight = c <= -1 ? dayH : c >= 1 ? 0 : (2 * Math.acos(c)) / (Math.PI * 2) * dayH;
  return { elev: Math.asin(clamp(dir[1], -1, 1)) / D2R, az: wrap(Math.atan2(dir[0], dir[2]) / D2R, 360), decl: dec / D2R, daylight, dir };
}

export interface DayFactors { day: number; dusk: number; low: number; }
/** Jour (0 la nuit, 1 en plein jour), embrasement du crépuscule, rougissement près de l'horizon (updateSky). */
export function dayFactors(elevDeg: number, cloud = 0): DayFactors {
  const s = Math.sin(elevDeg * D2R);
  return { day: smoothstep(s, -0.1, 0.14), dusk: Math.max(0, 1 - Math.abs(s - 0.02) / 0.2) * (1 - 0.4 * cloud), low: smoothstep(s, 0, 0.35) };
}
/** Couleur (linéaire) et part d'intensité de la lumière directe : rougie près de l'horizon, voilée par les nuages. */
export function sunLight(elevDeg: number, cloud = 0): { color: [number, number, number]; k: number } {
  const s = Math.sin(elevDeg * D2R), low = smoothstep(s, 0, 0.35);
  return { color: [1, 0.42 + 0.54 * low, 0.14 + 0.74 * low], k: smoothstep(s, -0.03, 0.08) * (1 - 0.85 * cloud) };
}

/** Heure (0 à 24) des préréglages d'heure du catalogue, pour la saison par défaut. */
export const PRESET_HOUR: Record<string, number> = { dawn: 6.5, day: 13, dusk: 20, night: 23.5 };

// ─── Lune (ajout SceneFlow) ──────────────────────────────────
/** Phase (0 nouvelle lune, 0,5 pleine) : cycle de 29,53 jours, fonction du jour de l'année seulement. */
export function moonPhase(doy: number): number { return wrap((doy * 365.25 + 3.4) / 29.530588, 1); }

// ─── Heure → valeurs d'environnement ─────────────────────────
type Look = Record<string, number | number[]>;
const lerpV = (a: number | number[], b: number | number[], k: number): number | number[] =>
  Array.isArray(a) && Array.isArray(b) ? a.map((x, i) => mix(x, b[i], k)) : mix(a as number, b as number, k);
const lerpLook = (a: Look, b: Look, k: number): Look => { const o: Look = {}; for (const key of Object.keys(a)) o[key] = lerpV(a[key], b[key] ?? a[key], k); return o; };
/** Préréglage d'heure (aube, jour, crépuscule, nuit) avec l'indicateur `night` : la « lumière du soleil » de la nuit est la lumière de la lune. */
export const timeLookOf = (id: string): Look => ({ ...TIME_PRESETS[id], night: id === 'night' ? 1 : 0 });

/** Valeurs d'environnement pour une heure précise : les préréglages sont fondus selon la hauteur du soleil, et le soleil du jour suit l'astronomie. */
export function timeLook(hour: number, season: string): Look {
  const sp = sunPosition(hour, SEASON_DOY[season] ?? SEASON_DOY.summer);
  const morning = wrap(hour, 24) < 12;
  const twilight = timeLookOf(morning ? 'dawn' : 'dusk'), day = timeLookOf('day'), night = timeLookOf('night');
  const e = sp.elev;
  let out: Look;
  if (e >= 40) out = day;
  else if (e >= 5) out = lerpLook(twilight, day, (e - 5) / 35);
  else if (e >= -8) out = lerpLook(night, twilight, (e + 8) / 13);
  else out = night;
  out = { ...out };
  if (e >= 5) { out.sun = e; out.sunAz = sp.az; }                 // au-dessus de 5° : le soleil suit l'astronomie
  else if (e > -8) { out.sunAz = mix(night.sunAz as number, sp.az, smoothstep(e, -8, 5)); }
  out.night = 1 - smoothstep(e, -8, -1);
  return out;
}

// ─── Météo (WX, WINDS) ───────────────────────────────────────
export const WIND_LEVELS = ['calm', 'breeze', 'gale'] as const;
export const WIND_MS: Record<string, number> = { calm: 1.5, breeze: 7, gale: 18 };
/** Vent habituel de chaque météo (WX[...].wind de STT : 0 calme, 1 brise, 2 tempête). */
export const WEATHER_WIND: Record<string, string> = { clear: 'calm', cloudy: 'calm', fog: 'calm', rain: 'breeze', storm: 'gale', snow: 'calm', blizzard: 'gale' };
export const WIND_GUST: Record<string, number> = { calm: 0.2, breeze: 0.35, gale: 0.5 };
/** Vitesse du vent (m/s) à l'instant t : rafales déterministes (STT updateWind), avec une phase propre à la graine. */
export function windSpeed(base: number, gustK: number, t: number, phase = 0): number {
  return base * (1 + gustK * (0.55 * Math.sin(t * 0.37 + phase) + 0.3 * Math.sin(t * 1.13 + 1.7 + phase) + 0.15 * Math.sin(t * 2.9 + 0.4 + phase)));
}
/** Direction du vent (rad) : tourne lentement (STT : theta += dt·0,025·sin(t·0,031 + 1,3)), intégrée en forme close. */
export function windTheta(theta0: number, t: number): number {
  return theta0 + 0.025 * (Math.cos(1.3) - Math.cos(t * 0.031 + 1.3)) / 0.031;
}

// ─── Météo à l'écran et débris (updateWeather) ───────────────
/** Débris emportés (feuilles, papiers) : à partir de 9 m/s de vent, moins sous la pluie, aucun sous la neige. */
export const debrisAmount = (wind: number, rain: number, snow: number) => clamp((wind - 9) / 12, 0, 1) * (1 - Math.min(1, snow)) * (1 - 0.5 * Math.min(1, rain));
/** Gouttes sur l'objectif : apparaissent quand il pleut vraiment (STT : (pluie − 0,1) × 1,4). */
export const lensAmount = (rain: number) => clamp((rain - 0.1) * 1.4, 0, 1);
/** Inclinaison (rad) des nappes de pluie : vent de travers, moins la vitesse latérale de la caméra, sur 17 m/s de chute. */
export const sheetSlant = (side: number, camSide: number) => -clamp(Math.atan2(side - camSide * 0.3, 17), -0.9, 0.9);

// ─── Brume (atmoJS, skyFog) ──────────────────────────────────
const ATMO = { tR: [0.042, 0.098, 0.232], tM: 0.021, g: 0.8, K: 12 };
export const ATMO_K = ATMO.K;
const airm = (c: number) => { c = clamp(c, -1, 1); return 1 / (Math.max(c, 0) + 0.50572 * Math.pow(Math.max(96.07995 - Math.acos(c) * 57.29578, 0.5), -1.6364)); };
/** Diffusion simple de Rayleigh et de Mie (jumeau du shader) : couleur linéaire du ciel dans la direction d pour un soleil s. */
export function atmoJS(d: [number, number, number], s: [number, number, number]): [number, number, number] {
  const { tR, tM, g } = ATMO, mu = d[0] * s[0] + d[1] * s[1] + d[2] * s[2];
  const pR = 0.0596831 * (1 + mu * mu), pM = 0.0795775 * (1 - g * g) / Math.pow(1 + g * g - 2 * g * mu, 1.5), mv = airm(d[1]), ms = airm(s[1]);
  return tR.map((r) => { const t = r + tM; return (r * pR + tM * pM) / t * (1 - Math.exp(-t * mv)) * Math.exp(-t * ms * 0.45) + r * 0.06 * Math.exp(-t * ms * 0.25); }) as [number, number, number];
}
/** Couleur (linéaire) de la brume : celle de la météo la nuit, un voile lumineux le jour (orangé au coucher, gris sous les nuages). */
export function fogColor(night: [number, number, number], sunDir: [number, number, number], elevDeg: number, cloud: number, storm: number, rain: number, snow: number, flash = 0): [number, number, number] {
  const s = Math.sin(elevDeg * D2R), { day } = dayFactors(elevDeg), low = smoothstep(s, 0, 0.3);
  let c: number[] = [0.5, 0.6, 0.74].map((x, i) => mix(x, [0.62, 0.42, 0.36][i], 1 - low));
  const hl = Math.hypot(sunDir[0], sunDir[2]) || 1;
  const a = atmoJS([-sunDir[2] / hl, 0.03, sunDir[0] / hl], sunDir).map((x) => x * ATMO.K * 0.95);
  c = c.map((x, i) => mix(x, a[i], smoothstep(s, -0.02, 0.08)));
  c = c.map((x, i) => mix(x, [0.5, 0.52, 0.55][i], cloud * 0.85) * 0.82 * (1 - 0.3 * storm - 0.12 * rain) * (1 + 0.15 * snow));
  return [mix(night[0] + flash * 0.03, c[0], day), mix(night[1] + flash * 0.034, c[1], day), mix(night[2] + flash * 0.055, c[2], day)];
}

// ─── Sol : mouillé, neige (updateWeather) ────────────────────
/** Sol mouillé et couverture de neige, intégrés pas à pas depuis t = 0 : le sol se mouille vite et sèche lentement ; la neige tient peu à peu et fond plus vite sous la pluie.
 *  C'est une fonction pure de la timeline : demander t = 5 après t = 10 redonne la même valeur (les pas sont mis en cache). */
export class GroundSim {
  private wet: number[]; private cover: number[];
  constructor(private rain: (t: number) => number, private snow: (t: number) => number, wet0: number, cover0: number, private step = 0.5) { this.wet = [clamp(wet0, 0, 1)]; this.cover = [clamp(cover0, 0, 1)]; }
  private grow(n: number) {
    while (this.wet.length <= n) {
      const t = (this.wet.length - 1) * this.step, r = this.rain(t), s = this.snow(t), i = this.wet.length - 1, dt = this.step;
      this.wet.push(clamp(this.wet[i] + (r > 0.08 ? dt / 9 * (0.5 + r) : -dt / 45), 0, 1));
      this.cover.push(clamp(this.cover[i] + (s > 0.08 ? dt / 28 * (0.4 + s) : -dt / (r > 0.08 ? 14 : 55)), 0, 1));
    }
  }
  at(t: number): { wet: number; cover: number } {
    const x = Math.max(0, t) / this.step, i = Math.floor(x), f = x - i;
    this.grow(i + 1);
    return { wet: mix(this.wet[i], this.wet[i + 1], f), cover: mix(this.cover[i], this.cover[i + 1], f) };
  }
}
/** Chemin parcouru par le vent (intégrale de sa vitesse et de sa direction) : décale les nuages et les précipitations de façon rejouable. */
export class PathSim {
  private x = [0]; private z = [0];
  constructor(private vel: (t: number) => [number, number], private step = 0.5) {}
  at(t: number): [number, number] {
    const q = Math.max(0, t) / this.step, i = Math.floor(q), f = q - i;
    while (this.x.length <= i + 1) { const k = this.x.length - 1, v = this.vel(k * this.step); this.x.push(this.x[k] + v[0] * this.step); this.z.push(this.z[k] + v[1] * this.step); }
    return [mix(this.x[i], this.x[i + 1], f), mix(this.z[i], this.z[i + 1], f)];
  }
}

// ─── Couleurs du ciel (updateSky) ────────────────────────────
export interface SkyColors { amb: [number, number, number]; zen: [number, number, number]; sun: [number, number, number]; day: number; dusk: number; }
const mix3 = (a: number[], b: number[], k: number) => a.map((x, i) => mix(x, b[i], k));
/** Lumière du ciel (ambiante), zénith du jour et lumière directe (couleur × 1,9 × part d'intensité), en linéaire : bleue le jour, mauve au crépuscule, grise sous les nuages. */
export function skyColors(elevDeg: number, cloud: number): SkyColors {
  const { day, dusk, low } = dayFactors(elevDeg, cloud), sl = sunLight(elevDeg, cloud);
  const amb = mix3(mix3([0.36, 0.44, 0.6], [0.42, 0.3, 0.34], 1 - low), [0.42, 0.44, 0.47], cloud * 0.7).map((x) => x * 0.75 * day * (1 - 0.25 * cloud));
  const zen = mix3(mix3([0.1, 0.24, 0.58], [0.12, 0.12, 0.3], 1 - low), [0.34, 0.36, 0.4], cloud * 0.8);
  return { amb: amb as [number, number, number], zen: zen as [number, number, number], sun: sl.color.map((x) => x * 1.9 * sl.k) as [number, number, number], day, dusk };
}
/** Hauteur du soleil pour le ciel : la nuit (`night` = 1), la « lumière du soleil » du préréglage est celle de la lune ; le vrai soleil est sous l'horizon. */
export const skyElevation = (sunElev: number, night: number) => mix(sunElev, -25, clamp(night, 0, 1));
/** Direction (x, y, z) d'après la hauteur et l'azimut en degrés (convention des pistes env.sun et env.sunAz). */
export function dirOf(elevDeg: number, azDeg: number): [number, number, number] {
  const e = elevDeg * D2R, a = azDeg * D2R;
  return [Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a)];
}

// ─── Éclairs (strike, boltPath de STT) ───────────────────────
export const BOLT_V = 1800;
type V3 = [number, number, number];
function boltPath(a: V3, b: V3, levels: number, rough: number, r: () => number): V3[] {
  let pts: V3[] = [a, b], amp = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) * rough;
  for (let l = 0; l < levels; l++) {
    const out: V3[] = [pts[0]];
    for (let i = 0; i < pts.length - 1; i++) {
      const k = 0.4 + r() * 0.2, A = pts[i], B = pts[i + 1];
      const m: V3 = [mix(A[0], B[0], k) + (r() - 0.5) * amp, mix(A[1], B[1], k) + (r() - 0.5) * amp * 0.3, mix(A[2], B[2], k) + (r() - 0.5) * amp];
      out.push(m, B);
    }
    pts = out; amp *= 0.5;
  }
  return pts;
}
export interface Bolt { pos: Float32Array; dir: Float32Array; q: Float32Array; verts: number; shown: boolean; }
/** Éclair d'indice k de la graine : tracé en zigzag par déplacement du point milieu, avec ses ramifications. Fonction pure de (graine, k, pose de la caméra à l'instant de l'éclair).
 *  Les sommets portent le point, la direction du segment et (côté, intensité, largeur) : le vertex shader oriente le ruban vers la caméra. */
export function boltStrike(seed: number, k: number, cam: V3, fwd: [number, number]): Bolt {
  const r = mulberry32(hashStr(`${seed}|B|${k}`));
  const shown = r() < 0.72;                                       // sinon l'éclair reste caché dans les nuages : seul le ciel s'illumine
  const pos = new Float32Array(BOLT_V * 3), dir = new Float32Array(BOLT_V * 3), q = new Float32Array(BOLT_V * 3);
  const ang = (r() - 0.5) * 1.4, ca = Math.cos(ang), sa = Math.sin(ang), dist = 160 + r() * 220;
  const fl = Math.hypot(fwd[0], fwd[1]) || 1, fx = fwd[0] / fl, fz = fwd[1] / fl;
  const bx = cam[0] + (fx * ca - fz * sa) * dist, bz = cam[2] + (fx * sa + fz * ca) * dist;
  const top: V3 = [bx + (r() - 0.5) * 90, 260 + r() * 120, bz + (r() - 0.5) * 90], hit: V3 = [bx, 0, bz];
  let n = 0;
  const put = (P: V3, D: V3, s: number, w: number, inten: number) => {
    pos.set(P, n * 3); dir.set(D, n * 3); q[n * 3] = s; q[n * 3 + 1] = inten; q[n * 3 + 2] = w; n++;
  };
  const ribbon = (pts: V3[], w0: number, w1: number, i0: number, i1: number) => {
    const m = pts.length - 1;
    for (let i = 0; i < m && n + 6 <= BOLT_V; i++) {
      const A = pts[i], B = pts[i + 1], D: V3 = [B[0] - A[0], B[1] - A[1], B[2] - A[2]];
      const wa = mix(w0, w1, i / m), wb = mix(w0, w1, (i + 1) / m), ia = mix(i0, i1, i / m), ib = mix(i0, i1, (i + 1) / m);
      put(A, D, -1, wa, ia); put(A, D, 1, wa, ia); put(B, D, 1, wb, ib);
      put(A, D, -1, wa, ia); put(B, D, 1, wb, ib); put(B, D, -1, wb, ib);
    }
  };
  const main = boltPath(top, hit, 7, 0.3, r);
  ribbon(main, 1.5, 1.0, 1, 0.9);
  const nb = 2 + Math.floor(r() * 4);
  for (let b = 0; b < nb; b++) {
    const j = Math.floor(main.length * (0.08 + r() * 0.55)), A = main[j], len = 25 + r() * 70, az = r() * Math.PI * 2;
    const B: V3 = [A[0] + Math.cos(az) * len * 0.8, Math.max(8, A[1] - len * (0.5 + r() * 0.6)), A[2] + Math.sin(az) * len * 0.8];
    ribbon(boltPath(A, B, 4, 0.32, r), 0.7, 0.2, 0.6, 0);
  }
  return { pos, dir, q, verts: n, shown };
}
