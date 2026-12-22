import type { NodeKind, ParamValue } from './types';
import { MATERIAL_BANK } from './materials';
import { DEFAULT_LOOK, LOOK_IDS, LOOK_LABELS } from './looks';
import type { IconId } from './icons';

export type ParamKind = 'number' | 'vec3' | 'color' | 'select' | 'text' | 'bool' | 'target';
export interface ParamSpec {
  key: string;
  label: string;
  kind: ParamKind;
  options?: string[];
  min?: number; max?: number; step?: number;
  optional?: boolean;   // null = « inchangé »
  hint?: string;
}
export type Category = 'flux' | 'scene' | 'action';
export interface KindSpec {
  kind: NodeKind;
  label: string;
  cat: Category;
  color: string;
  in: boolean;
  out: boolean;
  duration: number | null;   // null = pas de durée
  ease?: boolean;
  doseOn: string;            // ce que le poids d'un lien entrant dose
  params: ParamSpec[];
  defaults: Record<string, ParamValue>;
  help: string;
}

export const SHAPES = ['box', 'sphere', 'cylinder', 'cone', 'torus', 'crate', 'character', 'building', 'lamppost', 'sign', 'ship'];
export const MATERIALS = MATERIAL_BANK.map((m) => m.id);
export const PRESETS = ['sf-street', 'plaza', 'desert', 'forest', 'beach', 'mountain', 'medieval', 'studio', 'interior'];
export const SEASONS = ['spring', 'summer', 'autumn', 'winter'];
export const TIMES = ['dawn', 'day', 'dusk', 'night'];
export const WEATHERS = ['clear', 'cloudy', 'fog', 'rain', 'storm', 'snow', 'blizzard', 'auto'];
export const WINDS = ['auto', 'calm', 'breeze', 'gale'];
export const LIGHT_KINDS = ['point', 'spot', 'directional'];
export const EASES = ['linear', 'in', 'out', 'inOut'];

export const LABELS: Record<string, string> = {
  ...LOOK_LABELS,
  studio: 'Studio', 'sf-street': 'Ruelle SF', plaza: 'Esplanade', desert: 'Désert',
  dawn: 'Aube', day: 'Jour', dusk: 'Crépuscule', night: 'Nuit',
  clear: 'Dégagé', cloudy: 'Nuageux', fog: 'Brouillard', rain: 'Pluie', storm: 'Orage', snow: 'Neige', blizzard: 'Tempête de neige', auto: 'Selon la saison',
  calm: 'Calme', breeze: 'Brise', gale: 'Tempête',
  forest: 'Forêt', beach: 'Plage', mountain: 'Montagne', medieval: 'Ville médiévale', interior: 'Intérieur',
  spring: 'Printemps', summer: 'Été', autumn: 'Automne', winter: 'Hiver',
  point: 'Ponctuelle', spot: 'Projecteur', directional: 'Directionnelle',
  matte: 'Mat', metal: 'Métal', glossy: 'Brillant', neon: 'Néon',
  box: 'Cube', sphere: 'Sphère', cylinder: 'Cylindre', cone: 'Cône', torus: 'Tore', crate: 'Caisse',
  character: 'Personnage', building: 'Immeuble', lamppost: 'Lampadaire', sign: 'Enseigne', ship: 'Vaisseau',
  ...Object.fromEntries(MATERIAL_BANK.map((m) => [m.id, m.label])),
  linear: 'Linéaire', in: 'Accélère', out: 'Ralentit', inOut: 'Doux'
};

export const DEFAULT_SCRIPT = `// Fonction pure, cuite à la compilation (30 échantillons/s)
// t : temps local (s) · d : durée · i : itération de boucle
// rand() : aléatoire seedé · ctx.seed, ctx.target
// Retourne { propriété: valeur } pour la cible,
// ou { "entité.propriété": valeur } pour une autre entité.
return { intensity: 2.5 + Math.sin(t * 28) * 1.5 * rand() };`;

const vec = (key: string, label: string, optional = false, hint?: string): ParamSpec =>
  ({ key, label, kind: 'vec3', step: 0.1, optional, hint });

/** Icône d'un type de nœud (jeu d'icônes : `node-<type>`), à la place des anciens glyphes Unicode. */
export const nodeIcon = (k: NodeKind): IconId => ('node-' + k) as IconId;

export const KINDS: Record<NodeKind, KindSpec> = {
  start: {
    kind: 'start', label: 'Start', cat: 'flux', color: '#5ee6a8', in: false, out: true,
    duration: null, doseOn: '—', params: [], defaults: {},
    help: 'Point d\'entrée unique du scénario (t = 0).'
  },
  end: {
    kind: 'end', label: 'End', cat: 'flux', color: '#ff6b7a', in: true, out: false,
    duration: null, doseOn: '—', params: [], defaults: {},
    help: 'Fin unique. Chaque branche qui l\'atteint s\'arrête ; le scénario dure jusqu\'à la dernière.'
  },
  loop: {
    kind: 'loop', label: 'Boucle', cat: 'flux', color: '#5ee6d0', in: true, out: true,
    duration: null, doseOn: '—',
    params: [{ key: 'count', label: 'Itérations', kind: 'number', min: 0, max: 200, step: 1, hint: 'Expose i (0…) et done aux conditions et expressions.' }],
    defaults: { count: 3 },
    help: 'Compte ses passages : i = 0, 1, 2… Ses liens sortants utilisent les conditions !done (corps) et done (sortie).'
  },
  wait: {
    kind: 'wait', label: 'Attente', cat: 'flux', color: '#8fb3c9', in: true, out: true,
    duration: 1, doseOn: 'durée', params: [], defaults: {},
    help: 'Laisse passer le temps. Le poids entrant multiplie la durée.'
  },
  environment: {
    kind: 'environment', label: 'Environnement', cat: 'scene', color: '#7aa8ff', in: true, out: true,
    duration: 0, ease: true, doseOn: 'part de la transition',
    params: [
      { key: 'preset', label: 'Décor', kind: 'select', options: PRESETS },
      { key: 'time', label: 'Heure', kind: 'select', options: TIMES },
      { key: 'hour', label: 'Heure précise (0 à 24)', kind: 'number', min: 0, max: 24, step: 0.25, optional: true, hint: 'Remplace l\'heure ci-dessus : le soleil suit l\'astronomie (latitude de Paris, jour de la saison). Accepte « = expression ».' },
      { key: 'weather', label: 'Météo', kind: 'select', options: WEATHERS, hint: '« Selon la saison » : tirage déterministe (graine) pondéré par la saison.' },
      { key: 'cloud', label: 'Couverture nuageuse (0 à 1)', kind: 'number', min: 0, max: 1, step: 0.05, optional: true, hint: 'Remplace la couverture de la météo choisie.' },
      { key: 'wind', label: 'Vent', kind: 'select', options: WINDS, hint: '« Auto » : le vent habituel de la météo. Il pousse les nuages et incline les précipitations.' },
      { key: 'intensity', label: 'Intensité des précipitations', kind: 'number', min: 0, max: 1.6, step: 0.05, optional: true, hint: 'Multiplie la pluie ou la neige (1 = normal).' },
      { key: 'season', label: 'Saison', kind: 'select', options: SEASONS, hint: 'Feuillage, sol, lumière et neige ; fondu sur la durée du nœud.' }
    ],
    defaults: { preset: 'sf-street', time: 'night', hour: null, weather: 'rain', cloud: null, wind: 'auto', intensity: null, season: 'summer' },
    help: 'Décor, heure, météo et saison. Avec une durée, la lumière du ciel, la météo et la saison font un fondu.'
  },
  object: {
    kind: 'object', label: 'Objet', cat: 'scene', color: '#b18cff', in: true, out: true,
    duration: 0, ease: true, doseOn: 'échelle',
    params: [
      { key: 'shape', label: 'Forme', kind: 'select', options: SHAPES },
      vec('pos', 'Position', false, 'Chaque composante accepte une expression : "= -6 + i*2.4"'),
      vec('rot', 'Rotation (°)'),
      { key: 'scale', label: 'Échelle', kind: 'number', min: 0, max: 20, step: 0.1 },
      { key: 'color', label: 'Couleur', kind: 'color' },
      { key: 'material', label: 'Matériau', kind: 'select', options: MATERIALS }
    ],
    defaults: { shape: 'box', pos: [0, 0, 0], rot: [0, 0, 0], scale: 1, color: '#8a95a5', material: 'matte' },
    help: 'Crée un objet. Dans une boucle, chaque passage crée une instance id#0, id#1… Une durée fait apparaître l\'objet en grandissant.'
  },
  light: {
    kind: 'light', label: 'Lumière', cat: 'scene', color: '#ffd166', in: true, out: true,
    duration: 0, ease: true, doseOn: 'intensité',
    params: [
      { key: 'kind', label: 'Type', kind: 'select', options: LIGHT_KINDS },
      vec('pos', 'Position'),
      vec('aim', 'Vise', false, 'Pour projecteur et directionnelle'),
      { key: 'color', label: 'Couleur', kind: 'color' },
      { key: 'intensity', label: 'Intensité', kind: 'number', min: 0, max: 200, step: 0.1 }
    ],
    defaults: { kind: 'point', pos: [0, 3, 0], aim: [0, 0, 0], color: '#ffc27a', intensity: 6 },
    help: 'Crée une lumière. Une durée la fait monter progressivement.'
  },
  camera: {
    kind: 'camera', label: 'Caméra', cat: 'scene', color: '#4fd1ff', in: true, out: true,
    duration: 0, ease: true, doseOn: 'part du mouvement (mélange)',
    params: [
      vec('pos', 'Position'),
      { key: 'look', label: 'Regarde', kind: 'target', hint: 'Identifiant d\'entité (hero) ou coordonnées "0,1,0"' },
      { key: 'lens', label: 'Focale (mm)', kind: 'number', min: 10, max: 200, step: 1 },
      { key: 'ambiance', label: 'Ambiance de rendu', kind: 'select', options: LOOK_IDS, hint: 'Look cinéma du plan (valeurs de STT). Fondu depuis l\'ambiance précédente sur la durée du nœud ; coupe franche si la durée est 0.' }
    ],
    defaults: { pos: [0, 1.7, 9], look: '0,1.2,0', lens: 35, ambiance: DEFAULT_LOOK },
    help: 'Un plan. Durée 0 = coupe franche, sinon mouvement de caméra. Deux branches qui démarrent ensemble mélangent leurs mouvements selon leurs poids.'
  },
  animate: {
    kind: 'animate', label: 'Animer', cat: 'action', color: '#ff9f5a', in: true, out: true,
    duration: 2, ease: true, doseOn: 'part de l\'animation',
    params: [
      { key: 'target', label: 'Cible', kind: 'target', hint: 'Id d\'entité ou de groupe. « lamp » vise toutes les instances lamp#… ; dans une boucle, l\'instance de l\'itération courante (lamp#i) si elle existe déjà.' },
      vec('move', 'Position', true),
      vec('rotate', 'Rotation (°)', true),
      { key: 'scale', label: 'Échelle', kind: 'number', min: 0, max: 20, step: 0.1, optional: true },
      { key: 'color', label: 'Couleur', kind: 'color', optional: true },
      { key: 'intensity', label: 'Intensité', kind: 'number', min: 0, max: 200, step: 0.1, optional: true },
      { key: 'relative', label: 'Position relative', kind: 'bool' }
    ],
    defaults: { target: '', move: null, rotate: null, scale: null, color: null, intensity: null, relative: false },
    help: 'Anime une entité existante vers de nouvelles valeurs. Les champs vides restent inchangés. Sur un groupe : déplace, tourne, met à l\'échelle l\'ensemble ; l\'intensité multiplie ses lampes (0 = éteintes).'
  },
  script: {
    kind: 'script', label: 'Script JS', cat: 'action', color: '#c6f26e', in: true, out: true,
    duration: 2, doseOn: 'mélange avec la valeur courante',
    params: [{ key: 'target', label: 'Cible', kind: 'target' }],
    defaults: { target: '' },
    help: 'Fonction JS pure (t, d, i, rand, ctx) exécutée dans un Web Worker à la compilation ; le résultat devient des courbes.'
  }
};

export const PALETTE: { cat: Category; title: string; kinds: NodeKind[] }[] = [
  { cat: 'flux', title: 'Flux', kinds: ['loop', 'wait'] },
  { cat: 'scene', title: 'Scène', kinds: ['environment', 'object', 'light', 'camera'] },
  { cat: 'action', title: 'Action', kinds: ['animate', 'script'] }
];

export const fovToLens = (fov: number) => 12 / Math.tan((fov * Math.PI) / 360);
export const lensToFov = (mm: number) => (2 * Math.atan(12 / Math.max(1, mm)) * 180) / Math.PI;

const fmtV = (v: unknown): string => {
  if (v === null || v === undefined || v === '') return '—';
  if (Array.isArray(v)) return v.map(fmtV).join(' ');
  if (typeof v === 'number') return String(+v.toFixed(2));
  return String(v);
};

/** Ligne de résumé affichée sur la carte du nœud. */
export function summary(kind: NodeKind, p: Record<string, ParamValue>): string {
  const L = (x: unknown) => LABELS[String(x)] ?? fmtV(x);
  switch (kind) {
    case 'environment': return `${L(p.preset)} · ${L(p.time)} · ${L(p.weather)} · ${L(p.season)}`;
    case 'object': return `${L(p.shape)} · ${fmtV(p.pos)}`;
    case 'light': return `${L(p.kind)} · ${fmtV(p.intensity)}`;
    case 'camera': return `${fmtV(p.lens)} mm → ${fmtV(p.look)}`;
    case 'animate': {
      const parts = ['move', 'rotate', 'scale', 'color', 'intensity'].filter((k) => p[k] !== null && p[k] !== undefined && p[k] !== '');
      return `${fmtV(p.target) || '?'} : ${parts.join(', ') || 'rien'}`;
    }
    case 'script': return `cible ${fmtV(p.target)}`;
    case 'loop': return `× ${fmtV(p.count)}`;
    default: return '';
  }
}
