// DSL : YAML lisible ↔ Graph, JSON de référence, JSON Schemas (Gemini Nano).
import YAML from 'yaml';
import type { Graph, LinkDef, NodeDef, NodeKind, ParamValue } from './types';
import { sanitizeMaterial, FAMILIES, BUMP_KINDS } from './materials';
import { KINDS, SHAPES, MATERIALS, PRESETS, TIMES, WEATHERS, WINDS, SEASONS, EASES } from './catalog';
import { LOOK_IDS } from './looks';
import { groupToObject, sanitizeGroup } from './groups';

const RESERVED = new Set(['type', 'name', 'duration', 'ease', 'code', 'group', 'hidden', 'locked']);
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

// ─── Objet DSL (format de référence) ───────────────────────────
export function graphToObject(g: Graph): Record<string, unknown> {
  const nodes: Record<string, unknown> = {};
  for (const n of g.nodes) {
    const o: Record<string, unknown> = { type: n.type };
    if (n.name) o.name = n.name;
    if (n.group) o.group = n.group;
    if (n.hidden) o.hidden = true;
    if (n.locked) o.locked = true;
    for (const [k, v] of Object.entries(n.params ?? {})) if (v !== null && v !== undefined && v !== '') o[k] = v;
    if (n.duration !== undefined) o.duration = n.duration;
    if (n.ease) o.ease = n.ease;
    if (n.code) o.code = n.code;
    nodes[n.id] = o;
  }
  const links = g.links.map((l) => {
    const o: Record<string, unknown> = { from: l.from, to: l.to };
    if (l.id) o.id = l.id;
    if (l.name) o.name = l.name;
    if (l.if) o.if = l.if;
    if (l.weight !== undefined && l.weight !== 1) o.weight = l.weight;
    return o;
  });
  const out: Record<string, unknown> = { scenario: g.scenario, seed: g.seed, nodes, links };
  if (g.groups && Object.keys(g.groups).length) out.groups = Object.fromEntries(Object.entries(g.groups).map(([id, d]) => [id, groupToObject(d)]));
  if (g.materials && Object.keys(g.materials).length) out.materials = Object.fromEntries(Object.entries(g.materials).map(([id, m]) => { const { id: _i, ...rest } = m; void _i; return [id, rest]; }));
  if (g.layout && Object.keys(g.layout).length) out.layout = Object.fromEntries(Object.entries(g.layout).map(([k, v]) => [k, [Math.round(v[0]), Math.round(v[1])]]));
  return out;
}

export function graphToJson(g: Graph): string { return JSON.stringify(graphToObject(g), null, 2); }

export function graphToYaml(g: Graph): string {
  const doc = new YAML.Document(graphToObject(g));
  YAML.visit(doc, {
    Seq(_k, node, path) {
      const inLinks = path.some((p) => YAML.isPair(p) && YAML.isScalar(p.key) && p.key.value === 'links');
      if (!inLinks && node.items.every((i) => YAML.isScalar(i))) node.flow = true;
    },
    Map(_k, node, path) {
      const parent = path[path.length - 1];
      if (YAML.isSeq(parent)) node.flow = true;                            // un lien par ligne
      else if (path.some((p) => YAML.isPair(p) && YAML.isScalar(p.key) && p.key.value === 'layout')) node.flow = true;
    },
    Scalar(_k, sc) { if (typeof sc.value === 'string' && sc.value.trim().startsWith('=') && !sc.value.includes('\n')) sc.type = 'QUOTE_DOUBLE'; },
    Pair(_k, pair) {
      if (YAML.isScalar(pair.key) && pair.key.value === 'code' && YAML.isScalar(pair.value) && typeof pair.value.value === 'string' && pair.value.value.includes('\n'))
        pair.value.type = 'BLOCK_LITERAL';
    }
  });
  return doc.toString({ lineWidth: 110, flowCollectionPadding: false });
}

// ─── Lecture ───────────────────────────────────────────────────
export interface ParseResult { graph?: Graph; errors: string[]; }

function toParam(v: unknown): ParamValue {
  if (v === undefined) return null;
  if (Array.isArray(v)) return v.map((x) => (x === undefined ? null : (x as string | number | boolean | null)));
  if (isObj(v)) return JSON.stringify(v);
  return v as ParamValue;
}

export function normalizeGraph(raw: unknown): ParseResult {
  const errors: string[] = [];
  if (!isObj(raw)) return { errors: ['Le document doit être un objet (scenario, seed, nodes, links).'] };
  const nodes: NodeDef[] = [];
  const addNode = (id: string, o: unknown) => {
    if (!isObj(o)) { errors.push(`Nœud « ${id} » : définition invalide.`); return; }
    const type = String(o.type ?? '') as NodeKind;
    if (!KINDS[type]) { errors.push(`Nœud « ${id} » : type « ${type} » inconnu (${Object.keys(KINDS).join(', ')}).`); return; }
    if (/[#\s]/.test(id)) { errors.push(`Nœud « ${id} » : l'identifiant ne doit contenir ni # ni espace.`); return; }
    const params: Record<string, ParamValue> = { ...KINDS[type].defaults };
    for (const [k, v] of Object.entries(o)) if (!RESERVED.has(k) && k !== 'id') params[k] = toParam(v);
    const n: NodeDef = { id, type, params };
    if (o.name !== undefined) n.name = String(o.name);
    if (o.duration !== undefined) n.duration = typeof o.duration === 'number' || typeof o.duration === 'string' ? o.duration : Number(o.duration);
    if (o.ease !== undefined) { if (EASES.includes(String(o.ease))) n.ease = o.ease as NodeDef['ease']; else errors.push(`Nœud « ${id} » : ease « ${o.ease} » inconnu.`); }
    if (o.code !== undefined) n.code = String(o.code);
    if (typeof o.group === 'string' && o.group) n.group = o.group;
    if (o.hidden === true) n.hidden = true;
    if (o.locked === true) n.locked = true;
    nodes.push(n);
  };
  if (Array.isArray(raw.nodes)) raw.nodes.forEach((o, i) => addNode(isObj(o) ? String(o.id ?? `n${i}`) : `n${i}`, o));
  else if (isObj(raw.nodes)) for (const [id, o] of Object.entries(raw.nodes)) addNode(id, o);
  else errors.push('« nodes » manquant.');

  const links: LinkDef[] = [];
  const rawLinks = Array.isArray(raw.links) ? raw.links : raw.links === undefined ? [] : (errors.push('« links » doit être une liste.'), []);
  for (const l of rawLinks) {
    if (typeof l === 'string') {
      const m = /^\s*(\S+)\s*(?:->|→)\s*(\S+)\s*$/.exec(l);
      if (m) links.push({ from: m[1], to: m[2] }); else errors.push(`Lien « ${l} » illisible (attendu « a -> b »).`);
    } else if (isObj(l) && l.from !== undefined && l.to !== undefined) {
      const o: LinkDef = { from: String(l.from), to: String(l.to) };
      if (l.id !== undefined) o.id = String(l.id);
      if (l.name !== undefined) o.name = String(l.name);
      if (l.if !== undefined && l.if !== null && l.if !== '') o.if = String(l.if);
      if (l.weight !== undefined) { const w = Number(l.weight); if (Number.isFinite(w)) o.weight = w; else errors.push(`Lien ${o.from} → ${o.to} : poids invalide.`); }
      links.push(o);
    } else errors.push('Lien invalide (from et to requis).');
  }
  const layout: Record<string, [number, number]> = {};
  if (isObj(raw.layout)) for (const [k, v] of Object.entries(raw.layout)) if (Array.isArray(v) && v.length >= 2 && Number.isFinite(+v[0]) && Number.isFinite(+v[1])) layout[k] = [+v[0], +v[1]];
  const materials: Record<string, import('./materials').MaterialDef> = {};
  if (isObj(raw.materials)) for (const [id, m] of Object.entries(raw.materials)) { const d = sanitizeMaterial(m, id); if (d) materials[id] = d; else errors.push(`Matériau « ${id} » invalide.`); }
  const groups: NonNullable<Graph['groups']> = {};
  if (isObj(raw.groups)) for (const [id, d] of Object.entries(raw.groups)) { const x = sanitizeGroup(d, id, errors); if (x) groups[id] = x; }
  else if (raw.groups !== undefined && raw.groups !== null) errors.push('« groups » doit être un objet (identifiant → groupe).');
  const seed = Number(raw.seed);
  const graph: Graph = {
    scenario: raw.scenario === undefined ? 'Sans titre' : String(raw.scenario),
    seed: Number.isFinite(seed) ? Math.floor(seed) : 1, nodes, links, layout
  };
  if (Object.keys(materials).length) graph.materials = materials;
  if (Object.keys(groups).length) graph.groups = groups;
  return { graph: errors.some((e) => /^Nœud/.test(e)) && !nodes.length ? undefined : graph, errors };
}

/** Lit du YAML ou du JSON (détection automatique). */
export function parseDsl(text: string): ParseResult {
  const src = text.trim();
  if (!src) return { errors: ['Document vide.'] };
  let raw: unknown;
  try { raw = src.startsWith('{') ? JSON.parse(src) : YAML.parse(src, { prettyErrors: true }); }
  catch (e) { return { errors: [`Syntaxe : ${(e as Error).message.split('\n')[0]}`] }; }
  const r = normalizeGraph(raw);
  if (r.graph) autoLayout(r.graph);
  return r;
}

// ─── Disposition automatique ───────────────────────────────────
export function autoLayout(g: Graph, force = false) {
  g.layout ??= {};
  if (force) g.layout = {};
  if (g.nodes.every((n) => g.layout![n.id])) return;
  const adj = new Map<string, string[]>();
  g.nodes.forEach((n) => adj.set(n.id, []));
  g.links.forEach((l) => adj.get(l.from)?.push(l.to));
  // arêtes retour (DFS depuis Start)
  const state = new Map<string, number>();
  const back = new Set<string>();
  const dfs = (v: string) => {
    state.set(v, 1);
    for (const w of adj.get(v) ?? []) {
      if (!adj.has(w)) continue;
      if (state.get(w) === 1) back.add(v + '>' + w);
      else if (!state.has(w)) dfs(w);
    }
    state.set(v, 2);
  };
  const start = g.nodes.find((n) => n.type === 'start');
  if (start) dfs(start.id);
  for (const n of g.nodes) if (!state.has(n.id)) dfs(n.id);
  const depth = new Map<string, number>();
  const d = (v: string, seen = new Set<string>()): number => {
    if (depth.has(v)) return depth.get(v)!;
    if (seen.has(v)) return 0;
    seen.add(v);
    let m = 0;
    for (const l of g.links) if (l.to === v && !back.has(l.from + '>' + l.to) && adj.has(l.from)) m = Math.max(m, d(l.from, seen) + 1);
    depth.set(v, m);
    return m;
  };
  const rows = new Map<number, number>();
  for (const n of g.nodes) {
    if (g.layout[n.id]) continue;
    const x = d(n.id);
    const r = rows.get(x) ?? 0;
    rows.set(x, r + 1);
    g.layout[n.id] = [x * 240, r * 130 + (n.type === 'start' || n.type === 'end' ? 0 : 0)];
  }
}

// ─── JSON Schemas ──────────────────────────────────────────────
const vec3 = { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3 };
const color = { type: 'string', description: 'couleur hexadécimale #rrggbb' };

/** Schéma du DSL complet (documentation / validation externe). */
export const DSL_SCHEMA: Record<string, unknown> = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  title: 'SceneFlow',
  type: 'object',
  required: ['nodes', 'links'],
  properties: {
    scenario: { type: 'string' },
    seed: { type: 'integer' },
    nodes: {
      type: 'object',
      additionalProperties: {
        type: 'object',
        required: ['type'],
        properties: {
          type: { enum: Object.keys(KINDS) }, name: { type: 'string' },
          duration: { type: ['number', 'string'] }, ease: { enum: EASES },
          code: { type: 'string', description: 'script JS (écrit par l\'humain uniquement)' },
          group: { type: 'string', description: 'groupe de la scène (nœuds object et light ; un seul par nœud)' },
          hidden: { type: 'boolean', description: 'ni rendu, ni éclairage' }, locked: { type: 'boolean', description: 'ni clic ni gizmo dans la vue 3D' }
        },
        additionalProperties: true
      }
    },
    links: {
      type: 'array',
      items: {
        type: 'object', required: ['from', 'to'],
        properties: { from: { type: 'string' }, to: { type: 'string' }, name: { type: 'string' }, if: { type: 'string' }, weight: { type: 'number', minimum: 0 } }
      }
    },
    groups: {
      type: 'object', description: 'groupes de la scène (id → définition) : transformation autour d\'un pivot et propriétés communes ; un groupe est aussi une cible des nœuds animate et script',
      additionalProperties: {
        type: 'object', additionalProperties: false,
        properties: {
          name: { type: 'string' }, parent: { type: 'string', description: 'groupe parent' },
          pos: vec3, rot: vec3, scale: { type: 'number', exclusiveMinimum: 0 }, pivot: vec3,
          hidden: { type: 'boolean' }, locked: { type: 'boolean' },
          material: { type: 'string', description: 'matériau commun aux objets' }, color, emissive: { type: 'number', minimum: 0, description: 'éclat commun' },
          shadows: { type: 'boolean', description: 'false : aucune ombre projetée' }, intensity: { type: 'number', minimum: 0, description: 'multiplicateur des lampes' }
        }
      }
    },
    layout: { type: 'object', additionalProperties: { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2 } },
    materials: {
      type: 'object', description: 'matériaux personnalisés (id → définition)',
      additionalProperties: { type: 'object', properties: { label: { type: 'string' }, family: { enum: FAMILIES.map((f) => f.id) }, color: color, roughness: { type: 'number' }, metalness: { type: 'number' }, emissive: { type: 'number' }, opacity: { type: 'number' }, bump: { enum: BUMP_KINDS }, bumpScale: { type: 'number' }, scale: { type: 'number' } } }
    }
  }
};

/** Schéma de l'intention (1er prompt) — passé tel quel en objet à responseConstraint. */
export const INTENT_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    titre: { type: 'string' },
    decor: { type: 'string', enum: PRESETS },
    heure: { type: 'string', enum: TIMES },
    meteo: { type: 'string', enum: WEATHERS },
    vent: { type: 'string', enum: WINDS, description: 'vent : auto = celui de la météo' },
    saison: { type: 'string', enum: SEASONS },
    objets: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          nom: { type: 'string' },
          forme: { type: 'string', enum: SHAPES },
          materiau: { type: 'string', enum: MATERIALS },
          couleur: color,
          position: vec3,
          quantite: { type: 'integer', minimum: 1, maximum: 12 }
        },
        required: ['nom', 'forme']
      }
    },
    camera: {
      type: 'string', enum: ['fixe', 'travelling', 'plongee', 'contre-plongee', 'orbite']
    },
    ambiance: { type: 'string', enum: LOOK_IDS, description: 'ambiance de rendu cinéma des plans' }
  },
  required: ['decor', 'heure', 'meteo', 'objets']
};

/** Schéma des opérations de retouche. Aucune opération ne transporte de JS. */
export const OPS_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    operations: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          op: { type: 'string', enum: ['ajouter_noeud', 'relier', 'delier', 'regler', 'supprimer'] },
          type: { type: 'string', enum: Object.keys(KINDS).filter((k) => k !== 'start' && k !== 'end' && k !== 'script') },
          noeud: { type: 'string' },
          cible: { type: 'string' },
          cle: { type: 'string' },
          valeur: { type: ['string', 'number', 'boolean'] },
          nom: { type: 'string' },
          condition: { type: 'string' },
          poids: { type: 'number' }
        },
        required: ['op']
      }
    }
  },
  required: ['operations']
};
