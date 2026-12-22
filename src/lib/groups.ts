// Groupes de la scène : arbre dérivé du graphe, transformations emboîtées, propriétés communes, rangement sans saut visuel.
// Logique pure (testée), sans DOM ni three.js : le compilateur, la vue 3D et l'interface s'en servent.
import type { Graph, GroupDef, NodeDef, NodeKind, ParamValue, Scalar, Timeline } from './types';
import { evalTrack, isNum, isVec } from './tracks';
import { exprBody, isExpr } from './expr';

export type V3 = [number, number, number];
export type Quat = [number, number, number, number];
/** Similitude : v → p + s · q·v (échelle uniforme : la composition reste une similitude, sans cisaillement). */
export interface Sim { p: V3; q: Quat; s: number; }
export const IDENT: Sim = { p: [0, 0, 0], q: [0, 0, 0, 1], s: 1 };

const D = Math.PI / 180;
const r3 = (x: number) => Math.round(x * 1000) / 1000 + 0;
const r5 = (x: number) => Math.round(x * 1e5) / 1e5 + 0;

// ─── Maths (ordre d'Euler YXZ, en degrés, comme les objets) ────
export function quatOf(rot: readonly number[]): Quat {
  const a = (rot[0] ?? 0) * D / 2, b = (rot[1] ?? 0) * D / 2, c = (rot[2] ?? 0) * D / 2;
  const c1 = Math.cos(a), s1 = Math.sin(a), c2 = Math.cos(b), s2 = Math.sin(b), c3 = Math.cos(c), s3 = Math.sin(c);
  return [s1 * c2 * c3 + c1 * s2 * s3, c1 * s2 * c3 - s1 * c2 * s3, c1 * c2 * s3 - s1 * s2 * c3, c1 * c2 * c3 + s1 * s2 * s3];
}
export function eulerOf([x, y, z, w]: Quat): V3 {
  const m23 = 2 * (y * z - w * x), ex = Math.asin(-Math.max(-1, Math.min(1, m23)));
  if (Math.abs(m23) < 0.9999999) return [ex / D, Math.atan2(2 * (x * z + w * y), 1 - 2 * (x * x + y * y)) / D, Math.atan2(2 * (x * y + w * z), 1 - 2 * (x * x + z * z)) / D];
  return [ex / D, Math.atan2(-2 * (x * z - w * y), 1 - 2 * (y * y + z * z)) / D, 0];
}
export const quatMul = (a: Quat, b: Quat): Quat => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]
];
export const quatInv = (q: Quat): Quat => [-q[0], -q[1], -q[2], q[3]];
export function rotate(q: Quat, v: readonly number[]): V3 {
  const [x, y, z, w] = q, tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx];
}
export const add = (a: readonly number[], b: readonly number[]): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: readonly number[], b: readonly number[]): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mulS = (a: readonly number[], k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const apply = (t: Sim, v: readonly number[]): V3 => add(t.p, mulS(rotate(t.q, v), t.s));
export const compose = (a: Sim, b: Sim): Sim => ({ p: apply(a, b.p), q: quatMul(a.q, b.q), s: a.s * b.s });
export function invert(t: Sim): Sim { const q = quatInv(t.q), s = 1 / t.s; return { p: mulS(rotate(q, t.p), -s), q, s }; }
/** Transformation locale d'un groupe : rotation et échelle autour du pivot, puis déplacement. */
export function localSim(pos: readonly number[] = [0, 0, 0], rot: readonly number[] = [0, 0, 0], scale = 1, pivot: readonly number[] = [0, 0, 0]): Sim {
  const q = quatOf(rot); return { p: sub(add(pos, pivot), mulS(rotate(q, pivot), scale)), q, s: scale };
}
const near = (a: number, b = 0) => Math.abs(a - b) < 1e-7;
const noTurn = (q: Quat) => near(q[0]) && near(q[1]) && near(q[2]);
const yawOnly = (q: Quat) => near(q[0]) && near(q[2]);
export const isIdent = (t: Sim) => t.p.every((x) => Math.abs(x) < 1e-6) && noTurn(t.q) && near(t.s, 1);

// ─── Structure ─────────────────────────────────────────────────
/** Seuls les objets et les lampes se rangent dans un groupe ; l'environnement et les caméras restent à la racine. */
export const canGroup = (n: Pick<NodeDef, 'type'> | undefined): boolean => n?.type === 'object' || n?.type === 'light';
export const SCENE_KINDS: NodeKind[] = ['environment', 'camera', 'object', 'light'];
export const groupList = (g: Graph): GroupDef[] => Object.values(g.groups ?? {});
/** Identifiants interdits à un groupe : ce sont des cibles réservées des nœuds Animer et Script. */
export const RESERVED_IDS = ['cam', 'camera', 'env'];

/** Du groupe donné jusqu'à la racine. S'arrête sur un parent inconnu ou un cycle (jamais de boucle infinie). */
export function chain(g: Graph, id: string | undefined): string[] {
  const out: string[] = [];
  while (id && g.groups?.[id] && !out.includes(id)) { out.push(id); id = g.groups[id].parent; }
  return out;
}
/** Le groupe fait-il partie d'un cycle de parents ? */
export function inCycle(g: Graph, id: string): boolean {
  const seen = new Set<string>(); let p = g.groups?.[id]?.parent;
  while (p && g.groups?.[p] && !seen.has(p)) { if (p === id) return true; seen.add(p); p = g.groups[p].parent; }
  return false;
}
/** Parent utilisable : existant, et hors d'un cycle (un groupe pris dans un cycle est traité comme une racine). */
export const parentOf = (g: Graph, id: string): string | undefined => { const p = g.groups?.[id]?.parent; return p && g.groups?.[p] && !inCycle(g, id) ? p : undefined; };
export const groupOf = (g: Graph, n: NodeDef): string | undefined => (canGroup(n) && n.group && g.groups?.[n.group] ? n.group : undefined);
export const childGroups = (g: Graph, id?: string): GroupDef[] => groupList(g).filter((x) => parentOf(g, x.id) === id);
export const childNodes = (g: Graph, id?: string): NodeDef[] => g.nodes.filter((n) => canGroup(n) && groupOf(g, n) === id);
/** Sous-groupes compris (le groupe lui-même en tête). */
export function subtree(g: Graph, id: string): string[] { const out = [id]; for (let i = 0; i < out.length; i++) for (const c of childGroups(g, out[i])) if (!out.includes(c.id)) out.push(c.id); return out; }
/** Tous les nœuds du groupe et de ses sous-groupes. */
export const membersOf = (g: Graph, id: string): NodeDef[] => { const s = new Set(subtree(g, id)); return g.nodes.filter((n) => { const x = groupOf(g, n); return !!x && s.has(x); }); };

/** Propriétés effectives d'un nœud : la sienne ou celle d'un groupe qui le contient. Pour une propriété commune, le groupe le plus proche l'emporte. */
export interface Effective { hidden: boolean; locked: boolean; shadows: boolean; material?: string; color?: string; emissive?: number; from: Partial<Record<'material' | 'color' | 'emissive' | 'hidden' | 'locked' | 'shadows', string>>; }
export function effective(g: Graph, n: NodeDef): Effective {
  const out: Effective = { hidden: n.hidden === true, locked: n.locked === true, shadows: true, from: {} };
  for (const id of chain(g, groupOf(g, n))) {
    const d = g.groups![id];
    if (d.hidden && !out.hidden) { out.hidden = true; out.from.hidden = id; }
    if (d.locked && !out.locked) { out.locked = true; out.from.locked = id; }
    if (d.shadows === false && out.shadows) { out.shadows = false; out.from.shadows = id; }
    if (d.material && out.material === undefined) { out.material = d.material; out.from.material = id; }
    if (d.color && out.color === undefined) { out.color = d.color; out.from.color = id; }
    if (typeof d.emissive === 'number' && out.emissive === undefined) { out.emissive = d.emissive; out.from.emissive = id; }
  }
  return out;
}

// ─── Transformations au repos (paramètres du graphe) ───────────
export const restLocal = (d: GroupDef): Sim => localSim(d.pos, d.rot, d.scale ?? 1, d.pivot);
export function restWorld(g: Graph, id: string | undefined): Sim {
  let t = IDENT; if (id && inCycle(g, id)) return restLocal(g.groups![id]);
  for (const k of chain(g, id)) t = compose(restLocal(g.groups![k]), t);
  return t;
}

// ─── Transformations à l'instant t (pistes de la timeline) ─────
const idsCache = new WeakMap<Timeline, string[]>();
export function groupIds(tl: Timeline): string[] {
  let l = idsCache.get(tl);
  if (!l) { l = Object.values(tl.entities).filter((e) => e.kind === 'group').map((e) => e.id); idsCache.set(tl, l); }
  return l;
}
const v3 = (v: unknown, d: V3): V3 => (isVec(v) ? [v[0], v[1], v[2]] : d);
export interface GroupState { sim: Sim; dim: number; pivot: V3; }
/** Transformation monde, atténuation des lampes et pivot monde de chaque groupe. `over` : aperçu d'un geste (pivot et rotation monde imposés). */
export function groupStates(tl: Timeline, t: number, over?: Map<string, { pos?: number[]; rot?: number[] }>): Map<string, GroupState> {
  const out = new Map<string, GroupState>(), busy = new Set<string>();
  const get = (id: string | undefined): GroupState => {
    if (!id || tl.entities[id]?.kind !== 'group' || busy.has(id)) return { sim: IDENT, dim: 1, pivot: [0, 0, 0] };
    const known = out.get(id); if (known) return known;
    busy.add(id);
    const up = get(tl.entities[id].group), ev = (p: string) => evalTrack(tl.tracks[`${id}.${p}`], t);
    const pivot = v3(ev('pivot'), [0, 0, 0]), pos = v3(ev('pos'), [0, 0, 0]), sc = ev('scale'), it = ev('intensity');
    const s = isNum(sc) ? Math.max(1e-4, sc) : 1;
    let sim = compose(up.sim, localSim(pos, v3(ev('rot'), [0, 0, 0]), s, pivot)), pw = apply(up.sim, add(pos, pivot));
    const o = over?.get(id);
    if (o) { const q = o.rot ? quatOf(o.rot) : sim.q; pw = v3(o.pos, pw); sim = { q, s: sim.s, p: sub(pw, mulS(rotate(q, pivot), sim.s)) }; }
    const st = { sim, dim: up.dim * (isNum(it) ? Math.max(0, it) : 1), pivot: pw };
    busy.delete(id); out.set(id, st); return st;
  };
  for (const id of groupIds(tl)) get(id);
  return out;
}
/** Position monde d'une entité à l'instant t (groupe : son pivot). `up` : décalage local ajouté (hauteur des yeux…). */
export function worldPos(tl: Timeline, id: string, t: number, up = 0): V3 | null {
  const e = tl.entities[id]; if (!e) return null;
  if (e.kind === 'group') return groupStates(tl, t).get(id)?.pivot ?? null;
  const p = evalTrack(tl.tracks[id + '.pos'], t); if (!isVec(p)) return null;
  const v: V3 = [p[0], p[1] + up, p[2]];
  return e.group ? apply(groupStates(tl, t).get(e.group)?.sim ?? IDENT, v) : v;
}

// ─── Changement de repère d'un paramètre (rien ne bouge à l'écran) ───
/** Applique une similitude à un point de paramètre. Les expressions sont conservées (« = -6 + i*2.4 » → « = (-6 + i*2.4)*0.5 + 3 »).
 *  `off` : décalage du point (pivot d'un groupe) ; `linear` : vecteur sans origine (déplacement relatif). Null : paramètre entièrement en expression. */
export function mapPoint(v: ParamValue | undefined, T: Sim, off: V3 = [0, 0, 0], linear = false): Scalar[] | null {
  const src: Scalar[] = v === undefined || v === null || v === '' ? [0, 0, 0] : (Array.isArray(v) ? v : []) as Scalar[];
  if (src.length < 3) return null;
  const parts = src.slice(0, 3).map((x) => (typeof x === 'string' && isExpr(x) ? { e: exprBody(x).trim(), n: 0 } : { e: '', n: Number(x) || 0 }));
  const cols = [rotate(T.q, [1, 0, 0]), rotate(T.q, [0, 1, 0]), rotate(T.q, [0, 0, 1])];
  return [0, 1, 2].map((r) => {
    let k = linear ? 0 : T.p[r] - off[r]; const terms: string[] = [];
    for (let c = 0; c < 3; c++) {
      const m = r5(cols[c][r] * T.s);
      k += cols[c][r] * T.s * (parts[c].n + (linear ? 0 : off[c]));
      if (!parts[c].e || near(m)) continue;
      terms.push(near(m, 1) ? parts[c].e : near(m, -1) ? `-(${parts[c].e})` : `(${parts[c].e})*${m}`);
    }
    if (!terms.length) return r3(k);
    const c = r3(k);
    return '= ' + terms.join(' + ') + (c ? ` ${c < 0 ? '-' : '+'} ${Math.abs(c)}` : '');
  });
}
/** Même chose pour une rotation. Une rotation d'axe vertical s'ajoute à la composante Y, expression comprise. */
export function mapRot(v: ParamValue | undefined, q: Quat): Scalar[] | null {
  const src: Scalar[] = v === undefined || v === null || v === '' ? [0, 0, 0] : (Array.isArray(v) ? v : []) as Scalar[];
  if (src.length < 3) return null;
  if (src.every((x) => typeof x === 'number')) return eulerOf(quatMul(q, quatOf(src as number[]))).map(r3);
  if (!yawOnly(q)) return null;
  const a = r3(eulerOf(q)[1]), y = src[1];
  const ny: Scalar = typeof y === 'string' && isExpr(y) ? `= ${exprBody(y).trim()} ${a < 0 ? '-' : '+'} ${Math.abs(a)}` : r3((Number(y) || 0) + a);
  return [src[0], ny, src[2]];
}
const mapScale = (v: ParamValue | undefined, k: number): ParamValue => (typeof v === 'string' && isExpr(v) ? `= (${exprBody(v).trim()})*${r5(k)}` : r3((typeof v === 'number' ? v : 1) * k));
const filled = (v: ParamValue | undefined) => v !== null && v !== undefined && v !== '';

/** Convertit les nœuds Animer (et signale les scripts) qui visent `id` : leurs valeurs sont exprimées dans le repère du groupe. */
function mapDrivers(g: Graph, id: string, T: Sim, off: V3, warn: string[]) {
  for (const n of g.nodes) {
    const tg = String(n.params.target ?? '').trim(); if (tg !== id && !tg.startsWith(id + '#')) continue;
    if (n.type === 'script') { warn.push(`Le script « ${n.name ?? n.id} » pilote ${id} : vérifie ses positions, elles sont maintenant lues dans un autre repère.`); continue; }
    if (n.type !== 'animate') continue;
    const rel = n.params.relative === true || n.params.relative === 'true';
    if (filled(n.params.move)) { const m = mapPoint(n.params.move, T, off, rel); if (m) n.params.move = m; else warn.push(`${n.id}.move est entièrement une expression : non converti.`); }
    if (filled(n.params.rotate) && !rel && !noTurn(T.q)) { const m = mapRot(n.params.rotate, T.q); if (m) n.params.rotate = m; else warn.push(`${n.id}.rotate contient une expression : non converti.`); }
    if (filled(n.params.scale) && !near(T.s, 1)) n.params.scale = mapScale(n.params.scale, T.s);
  }
}
/** Réécrit un nœud Objet ou Lumière pour qu'il garde sa place après un changement de repère (ancien → nouveau). */
function mapNode(g: Graph, n: NodeDef, T: Sim, warn: string[]) {
  const pt = (k: string) => { const m = mapPoint(n.params[k], T); if (m) n.params[k] = m; else warn.push(`${n.id}.${k} est entièrement une expression : sa position suit maintenant le nouveau groupe.`); };
  pt('pos'); if (n.type === 'light') pt('aim');
  if (n.type === 'object') {
    if (!noTurn(T.q)) { const m = mapRot(n.params.rot, T.q); if (m) n.params.rot = m; else warn.push(`${n.id}.rot contient une expression : rotation non convertie.`); }
    if (!near(T.s, 1)) n.params.scale = mapScale(n.params.scale, T.s);
  }
  mapDrivers(g, n.id, T, [0, 0, 0], warn);
}
function mapGroup(g: Graph, d: GroupDef, T: Sim, warn: string[]) {
  const pv = d.pivot ?? [0, 0, 0];
  d.pos = mapPoint(d.pos ?? [0, 0, 0], T, pv) as V3;
  if (!noTurn(T.q)) d.rot = mapRot(d.rot ?? [0, 0, 0], T.q) as V3;
  if (!near(T.s, 1)) d.scale = r5((d.scale ?? 1) * T.s);
  mapDrivers(g, d.id, T, pv, warn);
}

// ─── Opérations ────────────────────────────────────────────────
const slug = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'groupe';
/** Identifiant libre : ni un nœud, ni un groupe, ni une cible réservée. */
export function freeGroupId(g: Graph, base: string): string {
  const b = slug(base), used = (x: string) => RESERVED_IDS.includes(x) || !!g.groups?.[x] || g.nodes.some((n) => n.id === x);
  if (!used(b)) return b; let i = 2; while (used(`${b}_${i}`)) i++; return `${b}_${i}`;
}
/** Retire de la liste les nœuds et groupes déjà contenus dans un groupe de la liste. */
export function topItems(g: Graph, nodeIds: string[], gids: string[]): { nodes: NodeDef[]; groups: string[] } {
  const set = new Set(gids.filter((i) => g.groups?.[i]));
  const groups = [...set].filter((i) => !chain(g, parentOf(g, i)).some((a) => set.has(a)));
  const nodes = g.nodes.filter((n) => nodeIds.includes(n.id) && canGroup(n) && !chain(g, groupOf(g, n)).some((a) => set.has(a)));
  return { nodes, groups };
}
/** Un groupe ne peut pas aller dans lui-même ni dans un de ses sous-groupes. */
export const canPlace = (g: Graph, gids: string[], into: string | undefined): boolean => !into || (!!g.groups?.[into] && !gids.some((i) => subtree(g, i).includes(into)));
/** Range des nœuds et des groupes dans `into` (racine si undefined) sans rien déplacer à l'écran. Renvoie les avertissements. */
export function placeIn(g: Graph, nodeIds: string[], gids: string[], into: string | undefined): string[] {
  const warn: string[] = []; const it = topItems(g, nodeIds, gids);
  if (!canPlace(g, it.groups, into)) return ['Un groupe ne peut pas être rangé dans lui-même.'];
  const inv = invert(restWorld(g, into));
  for (const n of it.nodes) {
    const from = groupOf(g, n); if (from === into) continue;
    const T = compose(inv, restWorld(g, from));
    if (into) n.group = into; else delete n.group;
    if (!isIdent(T)) mapNode(g, n, T, warn);
  }
  for (const id of it.groups) {
    const d = g.groups![id], from = parentOf(g, id); if (from === into) continue;
    const T = compose(inv, restWorld(g, from));
    if (into) d.parent = into; else delete d.parent;
    if (!isIdent(T)) mapGroup(g, d, T, warn);
  }
  return warn;
}
/** Crée un groupe et y range la sélection, dans le plus proche groupe commun. `pivot` : dans le repère de ce groupe commun. */
export function createGroup(g: Graph, nodeIds: string[], gids: string[], o: { name?: string; parent?: string; pivot?: V3 } = {}): { id: string; warnings: string[] } {
  const it = topItems(g, nodeIds, gids);
  const parent = it.nodes.length || it.groups.length ? commonParent(g, it.nodes, it.groups) : (o.parent && g.groups?.[o.parent] ? o.parent : undefined);
  const name = o.name ?? `Groupe ${groupList(g).length + 1}`, id = freeGroupId(g, name);
  const d: GroupDef = { id, name }; if (parent) d.parent = parent;
  if (o.pivot && o.pivot.some((x) => Math.abs(x) > 1e-6)) d.pivot = o.pivot.map(r3) as V3;
  (g.groups ??= {})[id] = d;
  return { id, warnings: placeIn(g, it.nodes.map((n) => n.id), it.groups, id) };
}
export function commonParent(g: Graph, nodes: NodeDef[], groups: string[]): string | undefined {
  const chains = [...nodes.map((n) => chain(g, groupOf(g, n))), ...groups.map((i) => chain(g, parentOf(g, i)))];
  return chains[0]?.find((c) => chains.every((l) => l.includes(c)));
}
/** Dissocie : le contenu remonte d'un niveau, à la même place, et le groupe disparaît. */
export function ungroup(g: Graph, id: string): string[] {
  const d = g.groups?.[id]; if (!d) return [];
  const warn = placeIn(g, childNodes(g, id).map((n) => n.id), childGroups(g, id).map((x) => x.id), parentOf(g, id));
  delete g.groups![id];
  if (!Object.keys(g.groups!).length) delete g.groups;
  for (const n of g.nodes) if ((n.type === 'animate' || n.type === 'script') && String(n.params.target ?? '').trim() === id) warn.push(`« ${n.name ?? n.id} » visait ce groupe : choisis-lui une autre cible.`);
  return warn;
}
/** Supprime le groupe et ses sous-groupes ; renvoie les identifiants des nœuds qu'ils contenaient (à supprimer par l'appelant). */
export function dropGroup(g: Graph, id: string): string[] {
  if (!g.groups?.[id]) return [];
  const nodes = membersOf(g, id).map((n) => n.id);
  for (const k of subtree(g, id)) delete g.groups[k];
  if (!Object.keys(g.groups).length) delete g.groups;
  return nodes;
}
/** Déplace un groupe avant ou après un de ses frères dans l'arbre (ordre d'affichage). */
export function moveGroup(g: Graph, id: string, dir: -1 | 1): boolean {
  const sib = childGroups(g, parentOf(g, id)).map((x) => x.id), i = sib.indexOf(id), j = i + dir; if (i < 0 || j < 0 || j >= sib.length) return false;
  const keys = Object.keys(g.groups!), a = keys.indexOf(id), b = keys.indexOf(sib[j]); [keys[a], keys[b]] = [keys[b], keys[a]];
  g.groups = Object.fromEntries(keys.map((k) => [k, g.groups![k]])); return true;
}
/** Déplace le pivot (repère du contenu) sans bouger le contenu à l'écran ; les destinations absolues des nœuds Animer qui visent le groupe suivent. */
export function setPivot(g: Graph, id: string, pivot: V3) {
  const d = g.groups?.[id]; if (!d) return;
  const s = restLocal(d), old = d.pos ?? [0, 0, 0]; d.pivot = pivot.map(r3) as V3;
  d.pos = sub(add(s.p, mulS(rotate(s.q, d.pivot), s.s)), d.pivot).map(r3) as V3;
  const dp = sub(d.pos, old); if (dp.every((x) => near(x))) return;
  for (const n of g.nodes) if (n.type === 'animate' && String(n.params.target ?? '').trim() === id && filled(n.params.move) && n.params.relative !== true && n.params.relative !== 'true') { const m = mapPoint(n.params.move, { p: dp, q: [0, 0, 0, 1], s: 1 }); if (m) n.params.move = m; }
}
/** Point conseillé pour un pivot : milieu des positions, au niveau du point le plus bas (l'échelle garde les pieds au sol). */
export function centerOf(points: V3[]): V3 | null {
  if (!points.length) return null;
  const mid = (k: number) => (Math.min(...points.map((p) => p[k])) + Math.max(...points.map((p) => p[k]))) / 2;
  return [mid(0), Math.min(...points.map((p) => p[1])), mid(2)];
}

// ─── Arbre de scène (dérivé du graphe) ─────────────────────────
export interface TreeRow {
  key: string; kind: 'group' | 'node'; id: string; type?: NodeKind; label: string; depth: number; parent?: string;
  kids: number; open: boolean; pos: number; size: number;   // place parmi ses frères (aria-posinset / aria-setsize)
  count: number;                                            // instances d'une boucle
  at: number | null;                                        // instant de création ; null : jamais atteint
  hidden: boolean; hiddenBy?: string; locked: boolean; lockedBy?: string;
}
const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
/** Lignes visibles de l'arbre : environnement, caméras, groupes, puis objets et lampes. Un filtre déplie et garde les groupes parents. */
export function treeRows(g: Graph, tl: Timeline | null, closed: Record<string, boolean> = {}, filter = ''): TreeRow[] {
  const q = fold(filter.trim()), hit = (label: string, id: string) => !q || fold(label).includes(q) || fold(id).includes(q);
  const count = new Map<string, number>(), at = new Map<string, number>();
  for (const e of Object.values(tl?.entities ?? {})) if (e.nodeId) { count.set(e.nodeId, (count.get(e.nodeId) ?? 0) + 1); at.set(e.nodeId, Math.min(at.get(e.nodeId) ?? Infinity, e.createdAt)); }
  for (const x of tl?.execs ?? []) if (!at.has(x.nodeId)) at.set(x.nodeId, x.t0);
  const nodeRow = (n: NodeDef, depth: number, parent?: string): TreeRow => {
    const e = effective(g, n);
    return { key: 'n:' + n.id, kind: 'node', id: n.id, type: n.type, label: n.name || n.id, depth, parent, kids: 0, open: false, pos: 0, size: 0, count: count.get(n.id) ?? 0, at: tl ? at.get(n.id) ?? null : 0,
      hidden: e.hidden, hiddenBy: e.from.hidden, locked: e.locked, lockedBy: e.from.locked };
  };
  const level = (parent: string | undefined, depth: number, forced: boolean): TreeRow[] => {
    const blocks: TreeRow[][] = [];
    for (const d of childGroups(g, parent)) {
      const label = d.name || d.id, self = hit(label, d.id), nk = childGroups(g, d.id).length + childNodes(g, d.id).length;
      const sub = level(d.id, depth + 1, forced || self), up = chain(g, parent);
      if (q && !forced && !self && !sub.length) continue;
      const open = q ? sub.length > 0 : !closed[d.id], hb = up.find((i) => g.groups![i].hidden), lb = up.find((i) => g.groups![i].locked);
      const row: TreeRow = { key: 'g:' + d.id, kind: 'group', id: d.id, label, depth, parent, kids: nk, open: open && nk > 0, pos: 0, size: 0, count: 0, at: 0, hidden: !!d.hidden || !!hb, hiddenBy: d.hidden ? undefined : hb, locked: !!d.locked || !!lb, lockedBy: d.locked ? undefined : lb };
      blocks.push([row, ...(row.open ? sub : [])]);
    }
    for (const n of childNodes(g, parent)) if (forced || hit(n.name || n.id, n.id)) blocks.push([nodeRow(n, depth, parent)]);
    return number(blocks);
  };
  const number = (blocks: TreeRow[][]) => { blocks.forEach((b, i) => { b[0].pos = i + 1; b[0].size = blocks.length; }); return blocks.flat(); };
  const head = (['environment', 'camera'] as NodeKind[]).flatMap((k) => g.nodes.filter((n) => n.type === k && hit(n.name || n.id, n.id)).map((n) => nodeRow(n, 0)));
  const body = level(undefined, 0, false);
  const roots = [...head, ...body.filter((r) => r.depth === 0)]; roots.forEach((r, i) => { r.pos = i + 1; r.size = roots.length; });
  return [...head, ...body];
}

// ─── Lecture depuis le DSL ─────────────────────────────────────
/** Relit un groupe : champs inconnus ignorés, valeurs illisibles signalées. */
export function sanitizeGroup(raw: unknown, id: string, errors: string[]): GroupDef | null {
  if (raw === null || raw === undefined) return { id };
  if (typeof raw !== 'object' || Array.isArray(raw)) { errors.push(`Groupe « ${id} » : définition invalide.`); return null; }
  if (/[#\s]/.test(id)) { errors.push(`Groupe « ${id} » : l'identifiant ne doit contenir ni # ni espace.`); return null; }
  const o = raw as Record<string, unknown>, d: GroupDef = { id };
  if (o.name !== undefined && o.name !== null) d.name = String(o.name);
  if (typeof o.parent === 'string' && o.parent) d.parent = o.parent;
  for (const k of ['pos', 'rot', 'pivot'] as const) {
    const v = o[k]; if (v === undefined || v === null) continue;
    if (Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === 'number' && Number.isFinite(x))) d[k] = [v[0], v[1], v[2]];
    else errors.push(`Groupe « ${id} » : ${k} attend trois nombres (pas d'expression).`);
  }
  if (o.scale !== undefined && o.scale !== null) { if (typeof o.scale === 'number' && o.scale > 0) d.scale = o.scale; else errors.push(`Groupe « ${id} » : scale attend un nombre positif.`); }
  for (const k of ['emissive', 'intensity'] as const) { const v = o[k]; if (v === undefined || v === null) continue; if (typeof v === 'number' && v >= 0) d[k] = v; else errors.push(`Groupe « ${id} » : ${k} attend un nombre positif ou nul.`); }
  if (typeof o.material === 'string' && o.material) d.material = o.material;
  if (o.color !== undefined && o.color !== null) { if (typeof o.color === 'string' && /^#[0-9a-f]{6}$/i.test(o.color)) d.color = o.color; else errors.push(`Groupe « ${id} » : color attend #rrggbb.`); }
  if (o.hidden === true) d.hidden = true;
  if (o.locked === true) d.locked = true;
  if (o.shadows === false) d.shadows = false;
  return d;
}
/** Écrit un groupe sans ses valeurs par défaut (DSL lisible). */
export function groupToObject(d: GroupDef): Record<string, unknown> {
  const o: Record<string, unknown> = {}, zero = (v?: V3) => !v || v.every((x) => x === 0);
  if (d.name) o.name = d.name;
  if (d.parent) o.parent = d.parent;
  if (!zero(d.pos)) o.pos = d.pos;
  if (!zero(d.rot)) o.rot = d.rot;
  if (d.scale !== undefined && d.scale !== 1) o.scale = d.scale;
  if (!zero(d.pivot)) o.pivot = d.pivot;
  if (d.hidden) o.hidden = true;
  if (d.locked) o.locked = true;
  if (d.material) o.material = d.material;
  if (d.color) o.color = d.color;
  if (d.emissive !== undefined) o.emissive = d.emissive;
  if (d.shadows === false) o.shadows = false;
  if (d.intensity !== undefined && d.intensity !== 1) o.intensity = d.intensity;
  return o;
}
