// Intention → graphe (Gemini Nano via Prompt API, ou MODE DÉMO par mots-clés) + retouches.
// Règle : Nano n'écrit JAMAIS de JS. Les schémas n'ont aucun champ de code, et applyOps refuse « code ».
import type { Graph, LinkDef, NodeDef, NodeKind, ParamValue } from './types';
import { KINDS, SHAPES, MATERIALS, PRESETS, TIMES, WEATHERS, WINDS, SEASONS, LABELS } from './catalog';
import { INTENT_SCHEMA, OPS_SCHEMA, autoLayout } from './dsl';
import { DEFAULT_LOOK, LOOK_IDS, isLook, lookFromText } from './looks';

export type NanoState = 'available' | 'downloadable' | 'downloading' | 'unavailable' | 'absent';

/* eslint-disable @typescript-eslint/no-explicit-any */
const LM = (): any => (globalThis as any).LanguageModel;

export async function nanoStatus(): Promise<NanoState> {
  const lm = LM();
  if (!lm) return 'absent';
  try {
    const a = await lm.availability();
    return a === 'available' || a === 'downloadable' || a === 'downloading' ? a : 'unavailable';
  } catch { return 'unavailable'; }
}

// ─── Intention ─────────────────────────────────────────────────
export interface IntentObject { nom: string; forme: string; materiau?: string; couleur?: string; position?: number[]; quantite?: number; }
export interface Intent {
  titre?: string; decor: string; heure: string; meteo: string; saison?: string;
  vent?: string;                               // 'auto' | 'calm' | 'breeze' | 'gale'
  heureExacte?: number; intensite?: number;    // mode démo seulement (Nano ne produit que des valeurs de catalogue)
  objets: IntentObject[]; camera?: string; ambiance?: string;
}

const pick = (v: unknown, list: string[], def: string) => (typeof v === 'string' && list.includes(v) ? v : def);
const CAMS = ['fixe', 'travelling', 'plongee', 'contre-plongee', 'orbite'];

export function sanitizeIntent(raw: any): Intent {
  const objets: IntentObject[] = [];
  for (const o of Array.isArray(raw?.objets) ? raw.objets.slice(0, 12) : []) {
    if (!o || typeof o !== 'object') continue;
    const it: IntentObject = {
      nom: String(o.nom ?? o.forme ?? 'objet').slice(0, 40), forme: pick(o.forme, SHAPES, 'box'),
      quantite: Math.min(12, Math.max(1, Math.floor(Number(o.quantite) || 1)))
    };
    if (typeof o.materiau === 'string' && MATERIALS.includes(o.materiau)) it.materiau = o.materiau;
    if (typeof o.couleur === 'string' && /^#[0-9a-f]{6}$/i.test(o.couleur)) it.couleur = o.couleur;
    if (Array.isArray(o.position) && o.position.length === 3 && o.position.every((x: unknown) => Number.isFinite(Number(x))))
      it.position = o.position.map((x: unknown) => Math.max(-30, Math.min(30, Number(x))));
    objets.push(it);
  }
  return {
    titre: typeof raw?.titre === 'string' ? raw.titre.slice(0, 60) : undefined,
    decor: pick(raw?.decor, PRESETS, 'sf-street'), heure: pick(raw?.heure, TIMES, 'day'), meteo: pick(raw?.meteo, WEATHERS, 'clear'), saison: pick(raw?.saison, SEASONS, 'summer'), vent: pick(raw?.vent, WINDS, 'auto'),
    objets, camera: pick(raw?.camera, CAMS, 'fixe'), ambiance: pick(raw?.ambiance, LOOK_IDS, DEFAULT_LOOK)
  };
}

const slug = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'n';
const strip = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export function uniqueId(g: Graph, base: string): string {
  const b = slug(base);
  if (!g.nodes.some((n) => n.id === b)) return b;
  let k = 2;
  while (g.nodes.some((n) => n.id === `${b}_${k}`)) k++;
  return `${b}_${k}`;
}

export function newNode(g: Graph, type: NodeKind, params: Record<string, ParamValue> = {}, name?: string, idBase?: string): NodeDef {
  const spec = KINDS[type];
  const n: NodeDef = { id: uniqueId(g, idBase ?? name ?? type), type, params: { ...spec.defaults, ...params } };
  if (name) n.name = name;
  if (spec.duration !== null && spec.duration !== 0) n.duration = spec.duration;
  if (spec.ease) n.ease = 'inOut';
  return n;
}

export function intentToGraph(intent: Intent): Graph {
  const g: Graph = { scenario: intent.titre || 'Scène générée', seed: 1, nodes: [], links: [], layout: {} };
  const add = (n: NodeDef) => { g.nodes.push(n); return n; };
  let tail = add({ id: 'start', type: 'start', params: {} }).id;
  let tailLink: Partial<LinkDef> = {};
  const chain = (id: string) => { g.links.push({ from: tail, to: id, ...tailLink }); tailLink = {}; tail = id; };
  const envParams: Record<string, ParamValue> = { preset: intent.decor, time: intent.heure, weather: intent.meteo, season: intent.saison ?? 'summer', wind: intent.vent ?? 'auto' };
  if (typeof intent.heureExacte === 'number') envParams.hour = intent.heureExacte;
  if (typeof intent.intensite === 'number') envParams.intensity = intent.intensite;
  const env = add(newNode(g, 'environment', envParams, 'Environnement', 'env'));
  chain(env.id);
  const m = intent.objets.length;
  intent.objets.forEach((o, idx) => {
    const q = o.quantite ?? 1;
    const baseX = (idx - (m - 1) / 2) * 3;
    const params: Record<string, ParamValue> = { shape: o.forme, material: o.materiau ?? (o.forme === 'sign' ? 'neon' : 'matte') };
    if (o.couleur) params.color = o.couleur;
    if (q > 1) {
      const loop = add(newNode(g, 'loop', { count: q }, `${o.nom} ×${q}`, `boucle_${o.nom}`));
      chain(loop.id);
      const x = o.position?.[0] ?? 0;
      params.pos = [`= ${(x - ((q - 1) * 1.3)).toFixed(2)} + i*2.6`, o.position?.[1] ?? 0, o.position?.[2] ?? 0];
      const obj = add(newNode(g, 'object', params, o.nom));
      g.links.push({ from: loop.id, to: obj.id, name: 'corps', if: '!done' });
      g.links.push({ from: obj.id, to: loop.id, name: 'suivant' });
      tail = loop.id;
      tailLink = { name: 'sortie', if: 'done' };
    } else {
      params.pos = o.position ?? [Math.round(baseX * 10) / 10, 0, 0];
      const obj = add(newNode(g, 'object', params, o.nom));
      chain(obj.id);
    }
  });
  if (intent.heure === 'night' || intent.heure === 'dusk') {
    const l = add(newNode(g, 'light', { kind: 'point', pos: [2, 3.2, 2], color: '#ffb866', intensity: 7 }, 'Lampe', 'lampe'));
    chain(l.id);
  }
  const cams: Record<string, [number[], number[], number][]> = {
    fixe: [[[0, 1.7, 9], [0, 1.2, 0], 0]],
    travelling: [[[-5, 1.6, 8], [0, 1.2, 0], 0], [[5, 1.6, 6], [0, 1.2, 0], 5]],
    plongee: [[[0, 8, 9], [0, 0.8, 0], 0]],
    'contre-plongee': [[[0, 0.4, 7], [0, 1.8, 0], 0]],
    orbite: [[[8, 1.8, 0], [0, 1.2, 0], 0], [[0, 1.8, 8], [0, 1.2, 0], 3], [[-8, 1.8, 0], [0, 1.2, 0], 3]]
  };
  for (const [pos, look, d] of cams[intent.camera ?? 'fixe'] ?? cams.fixe) {
    const c = add(newNode(g, 'camera', { pos, look: look.join(','), lens: 35, ambiance: intent.ambiance && isLook(intent.ambiance) ? intent.ambiance : DEFAULT_LOOK }, d ? 'Mouvement' : 'Plan', 'cam'));
    c.duration = d;
    chain(c.id);
  }
  const end = add({ id: 'end', type: 'end', params: {} });
  chain(end.id);
  autoLayout(g, true);
  return g;
}

// ─── Mode démo : mots-clés ─────────────────────────────────────
const NUM_WORDS: Record<string, number> = { un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, onze: 11, douze: 12 };
const OBJ_WORDS: [RegExp, string, string][] = [
  [/\blampadaires?\b|\breverberes?\b/, 'lamppost', 'Lampadaire'],
  [/\bcaisses?\b|\bcageots?\b|\bcrates?\b/, 'crate', 'Caisse'],
  [/\bcubes?\b|\bboites?\b/, 'box', 'Cube'],
  [/\bspheres?\b|\bboules?\b|\bballes?\b/, 'sphere', 'Sphère'],
  [/\bcylindres?\b|\btonneaux?\b|\bbarils?\b/, 'cylinder', 'Cylindre'],
  [/\bcones?\b/, 'cone', 'Cône'],
  [/\btores?\b|\banneaux?\b/, 'torus', 'Tore'],
  [/\bpersonnages?\b|\bheros?\b|\bhommes?\b|\bfemmes?\b|\brobots?\b|\bsilhouettes?\b|\bpersonnes?\b/, 'character', 'Personnage'],
  [/\bimmeubles?\b|\bbatiments?\b|\btours?\b/, 'building', 'Immeuble'],
  [/\benseignes?\b|\bpanneaux?\b|\bneons?\b/, 'sign', 'Enseigne'],
  [/\bvaisseaux?\b|\bnavettes?\b|\bfusees?\b/, 'ship', 'Vaisseau']
];
const COLOR_WORDS: Record<string, string> = {
  rouge: '#d63a3a', bleu: '#3a6fd6', vert: '#3fae5a', jaune: '#e8c53a', orange: '#f08a2e', rose: '#ff5fa8',
  violet: '#8a5cd6', blanc: '#e8e8ea', noir: '#1c1d21', gris: '#8a8f98', cyan: '#35d0e0', magenta: '#ff2fb3'
};

// mots-clés du mode démo pour le vent, l'heure précise et l'intensité des précipitations (texte déjà sans accents ni majuscules)
const windFromText = (s: string): string | undefined =>
  /sans vent|vent calme|pas de vent|air calme|calme plat/.test(s) ? 'calm'
    : /vent (violent|fort|tres fort|de tempete)|rafales?|bourrasques?|ouragan|beaucoup de vent|tempete/.test(s) ? 'gale'
      : /brise|petit vent|vent leger|vent modere|un peu de vent|du vent|avec du vent/.test(s) ? 'breeze' : undefined;
const hourFromText = (s: string): number | undefined => {
  if (/\bminuit\b/.test(s)) return 0;
  if (/\bmidi\b/.test(s)) return 12;
  const m = /(?:^|[^0-9:])(\d{1,2})\s?(?:h|:)\s?(\d{2})?(?![a-z0-9])/.exec(s);
  if (!m) return undefined;
  const h = parseInt(m[1], 10), mn = m[2] ? parseInt(m[2], 10) : 0;
  return h <= 24 && mn < 60 ? Math.round((h + mn / 60) * 100) / 100 : undefined;
};
const intensityFromText = (s: string): number | undefined =>
  /battante|forte pluie|pluie forte|pluie violente|diluvienne|torrentielle|abondante|forte neige|neige epaisse/.test(s) ? 1.4
    : /\bfine\b|legere|faible|bruine|petite pluie|quelques flocons|quelques gouttes/.test(s) ? 0.4 : undefined;

export function demoIntent(text: string): Intent {
  const s = strip(text);
  const decor = /\bplace\b|esplanade|plaza|parvis/.test(s) ? 'plaza' : /desert|dune|sable/.test(s) ? 'desert' : /foret|sous-bois|arbres/.test(s) ? 'forest'
    : /plage|\bmer\b|ocean|littoral/.test(s) ? 'beach' : /montagne|alpes|sommet/.test(s) ? 'mountain' : /medieval|moyen-age|village|chateau/.test(s) ? 'medieval'
    : /interieur|salon|chambre|appartement/.test(s) ? 'interior' : /studio/.test(s) ? 'studio' : 'sf-street';
  const saison = /printemps|spring/.test(s) ? 'spring' : /\bete\b|summer/.test(s) ? 'summer' : /automne|autumn|feuilles mortes/.test(s) ? 'autumn' : /hiver|winter|enneig/.test(s) ? 'winter' : 'summer';
  const heure = /nuit|night|minuit|neon/.test(s) ? 'night' : /aube|lever du soleil|dawn/.test(s) ? 'dawn' : /crepuscule|coucher|dusk/.test(s) ? 'dusk' : /\bjour\b|midi|day|matin|soleil/.test(s) ? 'day' : decor === 'sf-street' ? 'night' : 'day';
  const meteo = /blizzard|tempete de neige|tempete neigeuse/.test(s) ? 'blizzard' : /orage|eclair|tonnerre|storm/.test(s) ? 'storm' : /neige|snow|enneig/.test(s) ? 'snow' : /pluie|pleut|pluvieux|rain|averse/.test(s) ? 'rain'
    : /brouillard|brume|fog/.test(s) ? 'fog' : /nuageux|nuages|couvert|cloudy/.test(s) ? 'cloudy' : /selon la saison|meteo aleatoire/.test(s) ? 'auto' : 'clear';
  const vent = windFromText(s) ?? 'auto';
  const heureExacte = hourFromText(s), intensite = intensityFromText(s);
  const objets: IntentObject[] = [];
  for (const [re, forme, nom] of OBJ_WORDS) {
    const m = re.exec(s);
    if (!m) continue;
    const before = s.slice(Math.max(0, m.index - 14), m.index).trim().split(/\s+/).pop() ?? '';
    const q = /^\d+$/.test(before) ? parseInt(before, 10) : NUM_WORDS[before] ?? (/s$/.test(m[0]) && m[0] !== 'tours' ? 3 : 1);
    const after = s.slice(m.index + m[0].length, m.index + m[0].length + 14).trim().split(/\s+/)[0] ?? '';
    const col = COLOR_WORDS[after] ?? COLOR_WORDS[before] ?? undefined;
    const o: IntentObject = { nom, forme, quantite: Math.min(12, Math.max(1, q)) };
    if (col) o.couleur = col;
    objets.push(o);
  }
  if (!objets.length) objets.push({ nom: 'Personnage', forme: 'character', quantite: 1 });
  const camera = /contre-?plong/.test(s) ? 'contre-plongee' : /plong/.test(s) ? 'plongee' : /orbite|tourne autour|360/.test(s) ? 'orbite' : /travelling|traveling|avance|suit/.test(s) ? 'travelling' : 'fixe';
  const out: Intent = { titre: text.trim().slice(0, 48) || 'Scène', decor, heure, meteo, saison, vent, objets, camera, ambiance: lookFromText(s) ?? DEFAULT_LOOK };
  if (heureExacte !== undefined) out.heureExacte = heureExacte;
  if (intensite !== undefined) out.intensite = intensite;
  return out;
}

const INTENT_SYSTEM = `Tu es l'assistant d'un éditeur de scènes 3D. Réponds uniquement par un objet JSON conforme au schéma.
Choisis le décor, l'heure, la météo et le vent parmi les valeurs autorisées, liste les objets (forme du catalogue, quantité), le mouvement de caméra et, si demandé, l'ambiance de rendu.
N'écris jamais de code.`;

/** Options d'un appel LLM : annulation et durée minimale (le mode démo simule ~800 ms pour que l'état « occupé » soit visible). */
export interface GenOpts { signal?: AbortSignal; minMs?: number; }
export const DEMO_MIN_MS = 800;
/** Durée minimale du mode démo ; `?demoms=N` dans l'URL la remplace (outil de test : captures de l'état occupé). */
const demoMs = () => { try { const v = Number(new URLSearchParams(location.search).get('demoms')); return Number.isFinite(v) && v > 0 ? v : DEMO_MIN_MS; } catch { return DEMO_MIN_MS; } };
export class AbortError extends Error { constructor() { super('Génération annulée.'); this.name = 'AbortError'; } }
const checkAbort = (signal?: AbortSignal) => { if (signal?.aborted) throw new AbortError(); };
/** Attend ms millisecondes ; rejette avec AbortError dès que le signal est levé. */
export function wait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((res, rej) => {
    if (signal?.aborted) return rej(new AbortError());
    const t = setTimeout(() => { signal?.removeEventListener('abort', on); res(); }, Math.max(0, ms));
    const on = () => { clearTimeout(t); rej(new AbortError()); };
    signal?.addEventListener('abort', on, { once: true });
  });
}
async function atLeast(t0: number, o: GenOpts) { await wait((o.minMs ?? demoMs()) - (Date.now() - t0), o.signal); }

export interface IntentResult { graph: Graph; intent: Intent; mode: 'nano' | 'demo'; note: string; }

export async function createSession(system: string, onProgress?: (p: number) => void, signal?: AbortSignal): Promise<any> {
  const lm = LM();
  const monitor = (m: any) => m.addEventListener('downloadprogress', (e: any) => onProgress?.(e.loaded));
  try { return await lm.create({ initialPrompts: [{ role: 'system', content: system }], monitor, signal }); }
  catch (e) { if (signal?.aborted) throw new AbortError(); void e; return await lm.create({ monitor, signal }); }
}

export async function intentFromText(text: string, onProgress?: (p: number) => void, o: GenOpts = {}): Promise<IntentResult> {
  const t0 = Date.now(); checkAbort(o.signal);
  const st = await nanoStatus();
  if (st === 'available' || st === 'downloadable' || st === 'downloading') {
    try {
      const session = await createSession(INTENT_SYSTEM, onProgress, o.signal);
      try {
        const out = await session.prompt(text, { responseConstraint: INTENT_SCHEMA, signal: o.signal });
        const intent = sanitizeIntent(JSON.parse(out));
        return { graph: intentToGraph(intent), intent, mode: 'nano', note: 'Intention interprétée par Gemini Nano (JSON contraint par schéma).' };
      } finally { session.destroy?.(); }
    } catch (e) {
      if (o.signal?.aborted) throw new AbortError();
      await atLeast(t0, o);
      const intent = demoIntent(text);
      return { graph: intentToGraph(intent), intent, mode: 'demo', note: `Nano a échoué (${(e as Error).message}) : mode démo par mots-clés.` };
    }
  }
  await atLeast(t0, o);
  const intent = demoIntent(text);
  return { graph: intentToGraph(intent), intent, mode: 'demo', note: 'Gemini Nano indisponible dans ce navigateur : mode démo par mots-clés.' };
}

// ─── Opérations de retouche ────────────────────────────────────
export interface Op { op: string; type?: string; noeud?: string; cible?: string; cle?: string; valeur?: string | number | boolean; nom?: string; condition?: string; poids?: number; }

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
const VEC_KEYS = new Set(['pos', 'rot', 'aim', 'move', 'rotate']);

function coerce(key: string, v: unknown, spec?: { kind: string; options?: string[] }): ParamValue | undefined {
  if (spec?.kind === 'vec3' || VEC_KEYS.has(key)) {
    const parts = Array.isArray(v) ? v : String(v).split(/[,\s;]+/).filter(Boolean);
    const nums = parts.map(Number);
    return nums.length === 3 && nums.every(Number.isFinite) ? nums : undefined;
  }
  if (spec?.kind === 'number') { const n = Number(v); return Number.isFinite(n) ? n : undefined; }
  if (spec?.kind === 'bool') return v === true || v === 'true' || v === 'oui';
  if (spec?.kind === 'select') return spec.options!.includes(String(v)) ? String(v) : undefined;
  if (spec?.kind === 'color') return /^#[0-9a-f]{6}$/i.test(String(v)) ? String(v) : COLOR_WORDS[strip(String(v))];
  return typeof v === 'object' ? undefined : (v as ParamValue);
}

export function applyOps(g0: Graph, ops: Op[]): { graph: Graph; log: string[] } {
  const g = clone(g0);
  const log: string[] = [];
  const find = (ref?: string) => {
    if (!ref) return undefined;
    const r = strip(ref).trim();
    return g.nodes.find((n) => n.id === ref) ?? g.nodes.find((n) => strip(n.id) === r || strip(n.name ?? '') === r);
  };
  for (const o of ops.slice(0, 20)) {
    switch (o.op) {
      case 'ajouter_noeud': {
        const type = o.type as NodeKind;
        if (!KINDS[type] || ['start', 'end', 'script'].includes(type)) { log.push(`✗ type « ${o.type} » non ajoutable`); break; }
        const n = newNode(g, type, {}, o.nom);
        if (o.cle && o.valeur !== undefined) {
          const sp = KINDS[type].params.find((p) => p.key === o.cle);
          const v = sp ? coerce(sp.key, o.valeur, sp) : undefined;
          if (sp && v !== undefined) n.params[sp.key] = v;
        }
        g.nodes.push(n);
        const anchor = find(o.noeud);
        const end = g.nodes.find((x) => x.type === 'end');
        const feed = anchor && anchor.type !== 'end' ? g.links.find((l) => l.from === anchor.id) : g.links.find((l) => l.to === end?.id);
        if (feed && !g.nodes.find((x) => x.id === feed.from && x.type === 'loop')) {
          const old = feed.to; feed.to = n.id;
          g.links.push({ from: n.id, to: old });
        } else if (anchor) g.links.push({ from: anchor.id, to: n.id });
        else if (end) g.links.push({ from: n.id, to: end.id });
        autoLayout(g, true);
        log.push(`+ nœud ${n.id} (${KINDS[type].label})`);
        break;
      }
      case 'relier': {
        const a = find(o.noeud), b = find(o.cible);
        if (!a || !b) { log.push(`✗ relier : nœud introuvable (${o.noeud} → ${o.cible})`); break; }
        if (g.links.some((l) => l.from === a.id && l.to === b.id && (l.if ?? '') === (o.condition ?? ''))) { log.push('= lien déjà présent'); break; }
        const l: LinkDef = { from: a.id, to: b.id };
        if (o.nom) l.name = o.nom;
        if (o.condition) l.if = o.condition;
        if (o.poids !== undefined && Number.isFinite(o.poids)) l.weight = Math.max(0, o.poids);
        g.links.push(l);
        log.push(`+ lien ${a.id} → ${b.id}`);
        break;
      }
      case 'delier': {
        const a = find(o.noeud), b = find(o.cible);
        const before = g.links.length;
        if (a && b) g.links = g.links.filter((l) => !(l.from === a.id && l.to === b.id));
        log.push(g.links.length < before ? `− lien ${a!.id} → ${b!.id}` : '✗ délier : aucun lien');
        break;
      }
      case 'regler': {
        const n = find(o.noeud);
        if (!n || !o.cle) { log.push(`✗ régler : nœud « ${o.noeud} » introuvable`); break; }
        const key = o.cle;
        if (key === 'code') { log.push('✗ le code JS ne peut pas être modifié par l\'assistant'); break; }
        if (key === 'poids') {
          const b = find(o.cible); const l = g.links.find((x) => x.from === n.id && (!b || x.to === b.id));
          if (l && Number.isFinite(Number(o.valeur))) { l.weight = Math.max(0, Number(o.valeur)); log.push(`~ poids ${l.from} → ${l.to} = ${l.weight}`); } else log.push('✗ poids : lien introuvable');
          break;
        }
        if (key === 'duration' || key === 'duree') { const d = Number(o.valeur); if (Number.isFinite(d) && d >= 0 && KINDS[n.type].duration !== null) { n.duration = d; log.push(`~ ${n.id}.durée = ${d}`); } else log.push('✗ durée invalide'); break; }
        if (key === 'name' || key === 'nom') { n.name = String(o.valeur ?? '').slice(0, 60); log.push(`~ ${n.id}.nom`); break; }
        const sp = KINDS[n.type].params.find((p) => p.key === key);
        if (!sp) { log.push(`✗ ${n.id} n'a pas de paramètre « ${key} »`); break; }
        const v = coerce(key, o.valeur, sp);
        if (v === undefined) { log.push(`✗ valeur « ${o.valeur} » invalide pour ${key}`); break; }
        n.params[key] = v;
        log.push(`~ ${n.id}.${key} = ${Array.isArray(v) ? v.join(',') : LABELS[String(v)] ?? v}`);
        break;
      }
      case 'supprimer': {
        const n = find(o.noeud);
        if (!n || n.type === 'start' || n.type === 'end') { log.push(`✗ supprimer : « ${o.noeud} » introuvable ou protégé`); break; }
        const ins = g.links.filter((l) => l.to === n.id), outs = g.links.filter((l) => l.from === n.id);
        g.links = g.links.filter((l) => l.to !== n.id && l.from !== n.id);
        if (n.type !== 'loop') for (const i of ins) for (const u of outs) g.links.push({ ...i, to: u.to });
        g.nodes = g.nodes.filter((x) => x.id !== n.id);
        delete g.layout?.[n.id];
        log.push(`− nœud ${n.id}`);
        break;
      }
      default: log.push(`✗ opération « ${o.op} » inconnue`);
    }
  }
  return { graph: g, log };
}

export function demoOps(text: string, g: Graph): Op[] {
  const s = strip(text);
  const ops: Op[] = [];
  const env = g.nodes.find((n) => n.type === 'environment');
  const setEnv = (cle: string, valeur: string | number) => { if (env) ops.push({ op: 'regler', noeud: env.id, cle, valeur }); };
  if (/blizzard|tempete de neige|tempete neigeuse/.test(s)) setEnv('weather', 'blizzard');
  else if (/orage|eclair|tonnerre/.test(s)) setEnv('weather', 'storm');
  else if (/neige/.test(s)) setEnv('weather', 'snow');
  else if (/pluie|pleut|rain/.test(s)) setEnv('weather', 'rain');
  else if (/brouillard|brume/.test(s)) setEnv('weather', 'fog');
  else if (/nuageux|nuages|couvert/.test(s)) setEnv('weather', 'cloudy');
  else if (/degage|beau temps|sans pluie|plus de pluie|arrete la pluie/.test(s)) setEnv('weather', 'clear');
  const wnd = windFromText(s); if (wnd) setEnv('wind', wnd);
  const hr = hourFromText(s); if (hr !== undefined) setEnv('hour', hr);
  const itn = intensityFromText(s); if (itn !== undefined) setEnv('intensity', itn);
  if (/printemps/.test(s)) setEnv('season', 'spring'); else if (/\bete\b/.test(s)) setEnv('season', 'summer');
  else if (/automne/.test(s)) setEnv('season', 'autumn'); else if (/hiver/.test(s)) setEnv('season', 'winter');
  if (/\bnuit\b/.test(s)) setEnv('time', 'night');
  else if (/aube/.test(s)) setEnv('time', 'dawn');
  else if (/crepuscule|coucher/.test(s)) setEnv('time', 'dusk');
  else if (/\bjour\b|plein soleil|midi/.test(s)) setEnv('time', 'day');
  for (const [re, p] of [[/ruelle|\brue\b/, 'sf-street'], [/esplanade|\bplace\b/, 'plaza'], [/desert/, 'desert'], [/foret/, 'forest'], [/plage/, 'beach'], [/montagne/, 'mountain'], [/medieval|moyen-age/, 'medieval'], [/interieur|salon/, 'interior'], [/studio/, 'studio']] as const)
    if (/decor|passe|cadre|lieu/.test(s) && re.test(s)) setEnv('preset', p);

  // ambiance de rendu : appliquée à tous les plans (nœuds Caméra)
  const lk = lookFromText(s);
  if (lk) for (const n of g.nodes) if (n.type === 'camera') ops.push({ op: 'regler', noeud: n.id, cle: 'ambiance', valeur: lk });
  const rm = /(?:supprime|enleve|retire|efface)\s+(?:le |la |l'|les |un |une )?([\w'-]+)/.exec(s);
  if (rm) ops.push({ op: 'supprimer', noeud: resolveRef(g, rm[1]) });
  const link = /relie\s+(?:le |la |l')?([\w-]+)\s+(?:a|à|et|avec|vers)\s+(?:le |la |l')?([\w-]+)/.exec(s);
  if (link) ops.push({ op: 'relier', noeud: resolveRef(g, link[1]), cible: resolveRef(g, link[2]) });
  const dur = /(?:duree|dure)\s+(?:de |du |d')?\s*(?:(?:le |la |l')?([\w-]+)\s+)?(?:a|=|de)?\s*(\d+(?:[.,]\d+)?)\s*s/.exec(s);
  if (dur) ops.push({ op: 'regler', noeud: resolveRef(g, dur[1] ?? ''), cle: 'duration', valeur: parseFloat(dur[2].replace(',', '.')) });
  const wait = /(?:attente|pause)\s+(?:de\s+)?(\d+(?:[.,]\d+)?)\s*s/.exec(s);
  if (wait) { ops.push({ op: 'ajouter_noeud', type: 'wait', nom: 'Attente' }); ops.push({ op: 'regler', noeud: '__last__', cle: 'duration', valeur: parseFloat(wait[1].replace(',', '.')) }); }
  if (/(ajoute|rajoute|mets|ajouter|cree)/.test(s) && !wait) {
    if (/lumiere|lampe|projecteur|spot/.test(s)) ops.push({ op: 'ajouter_noeud', type: 'light', nom: 'Lumière' });
    else if (/camera|plan\b/.test(s)) ops.push({ op: 'ajouter_noeud', type: 'camera', nom: 'Caméra' });
    else for (const [re, forme, nom] of OBJ_WORDS) if (re.test(s)) {
      ops.push({ op: 'ajouter_noeud', type: 'object', nom });
      ops.push({ op: 'regler', noeud: '__last__', cle: 'shape', valeur: forme });
      for (const [w, hex] of Object.entries(COLOR_WORDS)) if (new RegExp('\\b' + w + '\\b').test(s)) ops.push({ op: 'regler', noeud: '__last__', cle: 'color', valeur: hex });
      break;
    }
  }
  // « __last__ » est résolu par retouche() après l'ajout (voir ci-dessous)
  return ops;
}

function resolveRef(g: Graph, word: string): string {
  const w = strip(word);
  const direct = g.nodes.find((n) => strip(n.id) === w || strip(n.name ?? '').includes(w) && w.length > 2);
  if (direct) return direct.id;
  for (const [re, forme] of OBJ_WORDS) if (re.test(w)) { const n = g.nodes.find((x) => x.params.shape === forme); if (n) return n.id; }
  return word;
}

const OPS_SYSTEM = `Tu retouches un graphe de scène 3D. Réponds uniquement par un objet JSON conforme au schéma.
Opérations : ajouter_noeud (type, nom), relier (noeud, cible), delier, regler (noeud, cle, valeur), supprimer (noeud).
Utilise uniquement les identifiants de nœuds fournis. N'écris jamais de code.`;

export function summarizeGraph(g: Graph): string {
  return g.nodes.map((n) => `${n.id} (${n.type}${n.name ? ', ' + n.name : ''}) ${Object.entries(n.params).filter(([, v]) => v !== null && v !== '').slice(0, 5).map(([k, v]) => `${k}=${Array.isArray(v) ? v.join(',') : v}`).join(' ')}`).join('\n')
    + '\nLiens : ' + g.links.map((l) => `${l.from}->${l.to}`).join(', ');
}

export interface RetouchResult { graph: Graph; log: string[]; mode: 'nano' | 'demo'; note: string; }

/** Applique les opérations en résolvant « __last__ » vers le dernier nœud ajouté. */
export function applyOpsWithLast(g: Graph, ops: Op[]): { graph: Graph; log: string[] } {
  let cur = g; const log: string[] = []; let last = '';
  for (const o of ops) {
    const op = o.noeud === '__last__' ? { ...o, noeud: last } : o;
    const before = new Set(cur.nodes.map((n) => n.id));
    const r = applyOps(cur, [op]);
    cur = r.graph; log.push(...r.log);
    const added = cur.nodes.find((n) => !before.has(n.id));
    if (added) last = added.id;
  }
  return { graph: cur, log };
}

export async function retouch(text: string, g: Graph, o: GenOpts = {}): Promise<RetouchResult> {
  const t0 = Date.now(); checkAbort(o.signal);
  const st = await nanoStatus();
  if (st === 'available' || st === 'downloadable' || st === 'downloading') {
    try {
      const session = await createSession(OPS_SYSTEM, undefined, o.signal);
      try {
        const out = await session.prompt(`Graphe actuel :\n${summarizeGraph(g)}\n\nDemande : ${text}`, { responseConstraint: OPS_SCHEMA, signal: o.signal });
        const ops = (JSON.parse(out).operations ?? []) as Op[];
        const r = applyOpsWithLast(g, ops);
        return { ...r, mode: 'nano', note: 'Retouches proposées par Gemini Nano.' };
      } finally { session.destroy?.(); }
    } catch (e) {
      if (o.signal?.aborted) throw new AbortError();
      await atLeast(t0, o);
      const r = applyOpsWithLast(g, demoOps(text, g));
      return { ...r, mode: 'demo', note: `Nano a échoué (${(e as Error).message}) : mode démo.` };
    }
  }
  await atLeast(t0, o);
  const ops = demoOps(text, g);
  if (!ops.length) return { graph: g, log: ['Rien compris. Exemples : « ajoute une caisse rouge », « mets de la pluie », « passe en plein jour », « supprime la caisse », « relie hero à end », « durée de camA à 6 s »'], mode: 'demo', note: 'Mode démo par mots-clés.' };
  const r = applyOpsWithLast(g, ops);
  return { ...r, mode: 'demo', note: 'Gemini Nano indisponible : mode démo par mots-clés.' };
}
