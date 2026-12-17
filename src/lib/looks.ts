// Ambiances de rendu « cinéma » par plan. Valeurs numériques reprises de STT (shared/photo.js, table LOOKS) ; chaîne réécrite
// pour SceneFlow. Aucune dépendance au DOM ni à three.js (utilisable par le compilateur et testable).
// Non repris de STT : profondeur de champ, flares anamorphiques (streak/ghost sont conservés comme données mais non rendus),
// gouttes sur l'objectif, adaptation d'exposition (iris), pipeline natif de calques derrière le texte.

export type Vec3 = [number, number, number];
export interface Grade { sat: number; contrast: number; gamma: number; lift: Vec3; gain: Vec3; shadows: Vec3; highlights: Vec3; split: number; }
/** Définition d'une ambiance telle que dans STT (champs optionnels = désactivés). */
export interface LookDef {
  label: string; w: number; letter: number;
  bloom: number; halation: number; streak: number; streakTint: Vec3; ghost: number; grain: number; vignette: number; aberr: number;
  grainSize?: number; mono?: number; tone?: Vec3; toneHi?: Vec3; dye?: number; expo?: number; weave?: number; flicker?: number;
  gate?: number; dust?: number; scratch?: number; crt?: number; vhs?: number; tube?: number; iris?: number;
  grade: Grade;
}

export const LOOKS: Record<string, LookDef> = {
  denis: { label: 'Villeneuve', w: .32, letter: 2.39, bloom: .55, halation: .22, streak: .8, streakTint: [.42, .6, 1.0], ghost: .45, grain: .045, vignette: .38, aberr: .0024,
    grade: { sat: .8, contrast: 1.16, gamma: 1.02, lift: [-.01, -.003, .012], gain: [1.05, 1.0, .94], shadows: [.05, .12, .16], highlights: [1.0, .74, .48], split: .24 } },
  imax: { label: 'Nolan IMAX', w: .26, letter: 1.90, bloom: .45, halation: .14, streak: .45, streakTint: [.55, .7, 1.0], ghost: .35, grain: .028, vignette: .28, aberr: .0016,
    grade: { sat: .96, contrast: 1.08, gamma: 1.0, lift: [0, 0, .004], gain: [1.04, 1.0, .96], shadows: [.08, .1, .12], highlights: [1.0, .86, .7], split: .12 } },
  kodak: { label: 'Kodak 2383', w: .24, letter: 2.39, bloom: .5, halation: .42, streak: .55, streakTint: [1.0, .7, .4], ghost: .4, grain: .062, vignette: .42, aberr: .0018,
    grade: { sat: 1.04, contrast: 1.2, gamma: 1.04, lift: [.006, 0, -.01], gain: [1.08, 1.0, .9], shadows: [.12, .1, .08], highlights: [1.0, .78, .52], split: .18 } },
  kubrick: { label: 'Kubrick 2001', w: .18, letter: 2.20, bloom: .32, halation: .06, streak: 0, streakTint: [.6, .75, 1.0], ghost: .45, grain: .018, vignette: .2, aberr: .001,
    grade: { sat: .9, contrast: 1.05, gamma: 1.0, lift: [0, .002, .01], gain: [.98, 1.0, 1.04], shadows: [.08, .1, .14], highlights: [.95, .97, 1.0], split: .08 } },
  nolan35: { label: 'Nolan 35 mm', w: 0, letter: 2.39, bloom: .5, halation: .26, streak: .95, streakTint: [.45, .62, 1.0], ghost: .4, grain: .05, grainSize: 1.3, vignette: .4, aberr: .0022,
    grade: { sat: .9, contrast: 1.14, gamma: 1.0, lift: [.004, .002, .008], gain: [1.06, 1.0, .92], shadows: [.04, .1, .13], highlights: [1.0, .8, .58], split: .2 } },
  nb: { label: 'Noir & blanc', w: 0, letter: 1.90, bloom: .42, halation: .1, streak: .5, streakTint: [1, 1, 1], ghost: .3, grain: .06, grainSize: 1.25, vignette: .38, aberr: .0012,
    mono: 1, tone: [1, 1, 1], toneHi: [1, 1, 1],
    grade: { sat: 1, contrast: 1.32, gamma: .96, lift: [0, 0, 0], gain: [1.04, 1.04, 1.04], shadows: [0, 0, 0], highlights: [1, 1, 1], split: 0 } },
  sepia: { label: 'Sépia', w: 0, letter: 1.85, bloom: .38, halation: .18, streak: .25, streakTint: [1, .85, .6], ghost: .2, grain: .07, grainSize: 1.6, vignette: .62, aberr: .0012,
    mono: 1, tone: [1.04, .76, .5], toneHi: [1.05, .97, .84], flicker: .035, weave: .0007, dust: .6, scratch: .7,
    grade: { sat: 1, contrast: 1.12, gamma: 1.05, lift: [.05, .05, .05], gain: [1, 1, 1], shadows: [0, 0, 0], highlights: [1, 1, 1], split: 0 } },
  technicolor: { label: 'Technicolor', w: 0, letter: 1.85, bloom: .48, halation: .22, streak: .45, streakTint: [1.0, .8, .55], ghost: .35, grain: .035, vignette: .3, aberr: .0014, dye: .4,
    grade: { sat: 1.3, contrast: 1.16, gamma: 1.02, lift: [0, .004, .016], gain: [1.08, 1.0, .95], shadows: [.02, .05, .14], highlights: [1.0, .9, .74], split: .12 } },
  super8: { label: 'Super 8', w: 0, letter: 0, bloom: .55, halation: .4, streak: .2, streakTint: [1, .8, .55], ghost: .25, grain: .11, grainSize: 2.2, vignette: .7, aberr: .0032,
    weave: .002, flicker: .05, gate: 1, dust: 1,
    grade: { sat: .82, contrast: .96, gamma: 1.06, lift: [.06, .04, .02], gain: [1.1, 1.0, .82], shadows: [.1, .06, .02], highlights: [1.0, .85, .6], split: .25 } },
  crt: { label: 'CRT', w: 0, letter: 0, crt: .85, bloom: .7, halation: .05, streak: 0, streakTint: [.6, .8, 1], ghost: 0, grain: .02, vignette: .3, aberr: .0016,
    grade: { sat: 1.1, contrast: 1.12, gamma: 1.0, lift: [0, .006, .004], gain: [.96, 1.04, 1.0], shadows: [0, .05, .04], highlights: [.95, 1.0, .98], split: .1 } },
  vhs: { label: 'VHS', w: 0, letter: 0, vhs: 1, bloom: .5, halation: .12, streak: .2, streakTint: [1, .9, .8], ghost: .1, grain: .05, grainSize: 1.5, vignette: .25, aberr: .0045,
    grade: { sat: .85, contrast: .92, gamma: 1.08, lift: [.03, .02, .04], gain: [1.04, 1.0, 1.02], shadows: [.03, 0, .06], highlights: [1.0, .95, .92], split: .15 } },
  nuit: { label: 'Vision nocturne', w: 0, letter: 0, expo: 1.8, mono: 1, tone: [.16, .95, .3], toneHi: [.55, 1.12, .5], tube: .92, bloom: .9, halation: 0, streak: 0,
    streakTint: [1, 1, 1], ghost: 0, grain: .17, grainSize: 1.2, vignette: .2, aberr: 0,
    grade: { sat: 1, contrast: 1.18, gamma: .82, lift: [.02, .02, .02], gain: [1, 1, 1], shadows: [0, 0, 0], highlights: [1, 1, 1], split: 0 } },
  neutre: { label: 'Standard', w: 0, letter: 0, iris: 0, bloom: 0, halation: 0, streak: 0, streakTint: [1, 1, 1], ghost: 0, grain: 0, vignette: 0, aberr: 0,
    grade: { sat: 1, contrast: 1, gamma: 1, lift: [0, 0, 0], gain: [1, 1, 1], shadows: [0, 0, 0], highlights: [1, 1, 1], split: 0 } }
};
/** Standard d'abord, puis les ambiances dans l'ordre de STT. */
export const LOOK_IDS = ['neutre', ...Object.keys(LOOKS).filter((k) => k !== 'neutre')];
export const DEFAULT_LOOK = 'neutre';
/** Libellés français affichés dans l'inspecteur (ordre de la liste). */
export const LOOK_LABELS: Record<string, string> = Object.fromEntries(LOOK_IDS.map((k) => [k, LOOKS[k].label]));
export const isLook = (id: unknown): id is string => typeof id === 'string' && id in LOOKS;
export const lookOf = (id: unknown): LookDef => (isLook(id) ? LOOKS[id] : LOOKS[DEFAULT_LOOK]);

/** Paramètres à plat prêts pour le rendu (toutes les valeurs numériques interpolables). */
export interface LookParams {
  bars: number;           // part de la hauteur masquée par les bandes (0 = plein cadre)
  bloom: number; halation: number; vignette: number; grain: number; grainSize: number; aberr: number;
  mono: number; tone: Vec3; toneHi: Vec3; dye: number; expo: number; weave: number; flicker: number; dust: number; scratch: number;
  crt: number; vhs: number; tube: number; gate: boolean;
  sat: number; contrast: number; gamma: number; lift: Vec3; gain: Vec3; shadows: Vec3; highlights: Vec3; split: number;
}

/** Part de la hauteur recouverte par les bandes pour un cadre de ratio `letter` dans un viewport de ratio `aspect`. */
export const barFraction = (letter: number, aspect: number) => (letter > 0 && aspect > 0 && aspect < letter ? 1 - aspect / letter : 0);

export function paramsOf(d: LookDef, aspect: number): LookParams {
  return {
    bars: barFraction(d.letter, aspect), bloom: d.bloom, halation: d.halation, vignette: d.vignette, grain: d.grain, grainSize: d.grainSize ?? 1, aberr: d.aberr,
    mono: d.mono ?? 0, tone: d.tone ?? [1, 1, 1], toneHi: d.toneHi ?? [1, 1, 1], dye: d.dye ?? 0, expo: d.expo ?? 1, weave: d.weave ?? 0, flicker: d.flicker ?? 0,
    dust: d.dust ?? 0, scratch: d.scratch ?? 0, crt: d.crt ?? 0, vhs: d.vhs ?? 0, tube: d.tube ?? 0, gate: !!d.gate,
    sat: d.grade.sat, contrast: d.grade.contrast, gamma: d.grade.gamma, lift: d.grade.lift, gain: d.grade.gain, shadows: d.grade.shadows, highlights: d.grade.highlights, split: d.grade.split
  };
}

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const lerp3 = (a: Vec3, b: Vec3, k: number): Vec3 => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const NUM_KEYS = ['bars', 'bloom', 'halation', 'vignette', 'grain', 'grainSize', 'aberr', 'mono', 'dye', 'expo', 'weave', 'flicker', 'dust', 'scratch', 'crt', 'vhs', 'tube', 'sat', 'contrast', 'gamma', 'split'] as const;
const VEC_KEYS = ['tone', 'toneHi', 'lift', 'gain', 'shadows', 'highlights'] as const;

/** Fondu entre deux ambiances : paramètres numériques interpolés, booléens basculés à mi-fondu (k ≥ 0,5). */
export function blendParams(a: LookParams, b: LookParams, k: number): LookParams {
  const u = clamp01(k);
  const out = { ...a, gate: u >= 0.5 ? b.gate : a.gate } as LookParams;
  for (const key of NUM_KEYS) out[key] = lerp(a[key], b[key], u);
  for (const key of VEC_KEYS) out[key] = lerp3(a[key], b[key], u);
  return out;
}
export const blendLooks = (from: unknown, to: unknown, k: number, aspect: number) => blendParams(paramsOf(lookOf(from), aspect), paramsOf(lookOf(to), aspect), k);

// ─── Version logicielle (miniature de l'inspecteur, tests) : même étalonnage que le shader, sur un pixel RVB d'affichage ───
const luma = (c: Vec3) => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
const sstep = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
/** Étalonnage d'un pixel (entrée et sortie 0..1, espace d'affichage). `r` = distance normalisée au centre (0..~1,4) pour le vignettage. */
export function gradePixel(c: Vec3, p: LookParams, r = 0): Vec3 {
  let v: Vec3 = [c[0] * p.expo, c[1] * p.expo, c[2] * p.expo];
  v = v.map((x, i) => (x + p.lift[i]) * p.gain[i]) as Vec3;
  v = v.map((x) => Math.pow(Math.max(0, x), 1 / p.gamma)) as Vec3;
  v = v.map((x) => (x - 0.5) * p.contrast + 0.5) as Vec3;
  let l = luma(v);
  v = v.map((x) => l + (x - l) * p.sat) as Vec3;
  l = luma(v);
  const sh = 1 - sstep(0, 0.5, l), hi = sstep(0.5, 1, l);
  v = v.map((x, i) => x + p.shadows[i] * sh * p.split) as Vec3;
  v = v.map((x, i) => x * (1 + (p.highlights[i] - 1) * hi * p.split)) as Vec3;
  if (p.dye > 0) v = v.map((x) => x + (sstep(0, 1, x) - x) * p.dye) as Vec3;
  if (p.mono > 0) {
    const g = clamp01(luma(v));
    const t = sstep(0, 1, g);
    const tinted = [0, 1, 2].map((i) => (p.tone[i] + (p.toneHi[i] - p.tone[i]) * t) * g) as Vec3;
    v = v.map((x, i) => x + (tinted[i] - x) * p.mono) as Vec3;
  }
  const vig = 1 - p.vignette * sstep(0.35, 1.2, r);
  return v.map((x) => clamp01(x * vig)) as Vec3;
}

/** Mots-clés (texte sans accents, minuscules) → ambiance. Le premier motif qui correspond gagne ; « imax » avant « nolan ». */
const LOOK_WORDS: [RegExp, string][] = [
  [/villeneuve|denis\b/, 'denis'], [/imax/, 'imax'], [/nolan/, 'nolan35'], [/kubrick|2001/, 'kubrick'],
  [/noir et blanc|noir & blanc|noir&blanc|monochrome|\bnb\b/, 'nb'], [/sepia/, 'sepia'], [/technicolor/, 'technicolor'],
  [/super ?8|super-8/, 'super8'], [/\bcrt\b|ecran cathodique|tube cathodique/, 'crt'], [/\bvhs\b|camescope/, 'vhs'],
  [/vision nocturne|vision de nuit|vision nocturne|infrarouge|jumelles de nuit/, 'nuit'], [/kodak|pellicule/, 'kodak']
];
export function lookFromText(strippedLowerText: string): string | undefined {
  for (const [re, id] of LOOK_WORDS) if (re.test(strippedLowerText)) return id;
  return undefined;
}
