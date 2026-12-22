// Logique pure de manipulation 3D : sélection, gestes (déplacer/tourner) et écriture dans les paramètres des nœuds.
// Aucune dépendance au DOM ; utilise seulement les maths de three.js.
import * as THREE from 'three';
import type { Graph, NodeDef, ParamValue, Scalar, Timeline } from './types';
import { evalTrack, isVec } from './tracks';
import { isExpr, exprBody } from './expr';
import { fovToLens } from './catalog';
import { IDENT, apply, eulerOf, groupStates, mulS, quatInv, quatMul, quatOf, rotate } from './groups';
import type { GroupState } from './groups';

export type Vec3 = [number, number, number];
/** État monde d'une entité (groupes appliqués). Pour un groupe : position monde de son pivot et rotation monde. */
export interface EntState { id: string; kind: 'object' | 'light' | 'group'; pos: Vec3; rot: Vec3; aim?: Vec3; fixedPos?: boolean; }
export type Gesture =
  | { kind: 'move'; delta: Vec3 }
  | { kind: 'rotate'; axis: Vec3; angle: number; pivot: Vec3; orbit: boolean };

const r3 = (x: number) => Math.round(x * 1000) / 1000;

// ─── Sélection ─────────────────────────────────────────────────
export function nextSelection(cur: string[], hit: string | null, shift: boolean): string[] {
  if (!hit) return shift ? cur : [];
  if (shift) return cur.includes(hit) ? cur.filter((x) => x !== hit) : [...cur, hit];
  return [hit];
}
export function mergeSelection(cur: string[], ids: string[], shift: boolean): string[] {
  return shift ? [...new Set([...cur, ...ids])] : ids;
}
export function entitiesOfNode(tl: Timeline | null, nodeId: string): string[] {
  return Object.values(tl?.entities ?? {}).filter((e) => e.nodeId === nodeId && (e.kind === 'object' || e.kind === 'light')).map((e) => e.id);
}
export function nodeCounts(tl: Timeline | null, ids: string[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const id of ids) { const n = tl?.entities[id]?.nodeId; if (n) out[n] = (out[n] ?? 0) + 1; }
  return out;
}

// ─── Décalage d'une valeur ou d'une expression ─────────────────
/** Ajoute d à un scalaire. « = expr » reste une expression : « = -6 + i*2.4 » + 0.5 → « = -6 + i*2.4 + 0.5 ». */
export function offsetScalar(v: Scalar | undefined, d: number): Scalar {
  if (Math.abs(d) < 1e-9) return v ?? 0;
  if (typeof v === 'number') return r3(v + d);
  if (v === undefined || v === null || v === '') return r3(d);
  if (typeof v === 'string' && isExpr(v)) {
    const body = exprBody(v).trim();
    const m = /^(.+?)\s*([+-])\s*(\d+(?:\.\d+)?)$/.exec(body);
    let base = body, total = d;
    if (m && !/[*/(]\s*$/.test(m[1])) { base = m[1]; total = (m[2] === '+' ? 1 : -1) * parseFloat(m[3]) + d; }
    total = r3(total);
    return Math.abs(total) < 1e-9 ? `= ${base}` : `= ${base} ${total < 0 ? '-' : '+'} ${Math.abs(total)}`;
  }
  const n = parseFloat(String(v));
  return Number.isFinite(n) ? r3(n + d) : v;
}
/** Décale un vecteur de paramètre ; renvoie null si le paramètre n'est pas un tableau (expression globale). */
export function offsetVec(v: ParamValue | undefined, d: number[]): Scalar[] | null {
  if (v === undefined || v === null || v === '') return d.map(r3);
  if (!Array.isArray(v)) return null;
  return [0, 1, 2].map((i) => offsetScalar(v[i], d[i] ?? 0));
}

// ─── Maths de gestes ───────────────────────────────────────────
const D = Math.PI / 180;
export const eulerToQuat = (rot: number[]) => new THREE.Quaternion().setFromEuler(new THREE.Euler(rot[0] * D, rot[1] * D, rot[2] * D, 'YXZ'));
export const quatToEuler = (q: THREE.Quaternion): Vec3 => { const e = new THREE.Euler().setFromQuaternion(q, 'YXZ'); return [e.x / D, e.y / D, e.z / D]; };
const wrap180 = (a: number) => { let x = ((a + 180) % 360 + 360) % 360 - 180; if (x === -180) x = 180; return x; };

/** États après geste (pur). Le pivot d'une rotation de groupe est donné par le geste. */
export function transformStates(states: EntState[], g: Gesture): EntState[] {
  if (g.kind === 'move') return states.map((s) => ({ ...s, pos: s.pos.map((x, i) => x + g.delta[i]) as Vec3, aim: s.aim?.map((x, i) => x + g.delta[i]) as Vec3 | undefined }));
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(...g.axis).normalize(), g.angle);
  const pivot = new THREE.Vector3(...g.pivot);
  return states.map((s) => {
    const p = new THREE.Vector3(...s.pos);
    const np = g.orbit && !s.fixedPos ? pivot.clone().add(p.clone().sub(pivot).applyQuaternion(q)) : p;
    const out: EntState = { ...s, pos: [np.x, np.y, np.z] };
    if (s.kind !== 'light') out.rot = quatToEuler(q.clone().multiply(eulerToQuat(s.rot)));
    if (s.aim) { const a = np.clone().add(new THREE.Vector3(...s.aim).sub(p).applyQuaternion(q)); out.aim = [a.x, a.y, a.z]; }
    return out;
  });
}

/** L'entité est-elle dans un groupe de la liste (le groupe bouge déjà pour elle) ? */
export function coveredBy(tl: Timeline, id: string, ids: string[]): boolean {
  for (let k = tl.entities[id]?.group, n = 0; k && n < 64; k = tl.entities[k]?.group, n++) if (ids.includes(k)) return true;
  return false;
}
/** États courants (à l'instant t) des entités sélectionnées, dans le repère du monde. Le contenu d'un groupe sélectionné est omis : il suit son groupe. */
export function entityStates(tl: Timeline, t: number, ids: string[], graph?: Graph): EntState[] {
  const out: EntState[] = [], gs = groupStates(tl, t);
  for (const id of ids) {
    const e = tl.entities[id];
    if (!e || coveredBy(tl, id, ids)) continue;
    if (e.kind === 'group') { const g = gs.get(id); if (g) out.push({ id, kind: 'group', pos: g.pivot, rot: eulerOf(g.sim.q) }); continue; }
    if (e.kind !== 'object' && e.kind !== 'light') continue;
    const pos = evalTrack(tl.tracks[id + '.pos'], t);
    if (!isVec(pos)) continue;
    const rot = evalTrack(tl.tracks[id + '.rot'], t);
    const aim = e.kind === 'light' ? evalTrack(tl.tracks[id + '.aim'], t) : undefined;
    const up = e.group ? gs.get(e.group)?.sim : undefined, rl: Vec3 = isVec(rot) ? [rot[0], rot[1], rot[2]] : [0, 0, 0];
    const s: EntState = { id, kind: e.kind, pos: up ? apply(up, pos) : [pos[0], pos[1], pos[2]], rot: up ? eulerOf(quatMul(up.q, quatOf(rl))) : rl };
    if (isVec(aim) && e.kind === 'light') s.aim = up ? apply(up, aim) : [aim[0], aim[1], aim[2]];
    out.push(s);
  }
  // les instances de boucle ne tournent pas autour du pivot : elles suivent par décalage de groupe
  const looped = (n: string) => !!n && Object.values(tl.entities).filter((e) => e.nodeId === n).length > 1;
  for (const s of out) s.fixedPos = looped(tl.entities[s.id].nodeId);
  void graph;
  return out;
}

// ─── Entités pilotées par Animer / Script ──────────────────────
export function drivenBy(tl: Timeline, graph: Graph, entityId: string, t: number): string[] {
  const out = new Set<string>();
  for (const ex of tl.execs) {
    if (ex.t0 > t + 1e-9) continue;
    const n = graph.nodes.find((x) => x.id === ex.nodeId);
    if (!n || (n.type !== 'animate' && n.type !== 'script')) continue;
    const tg = String(n.params.target ?? '').trim();
    if (!tg) continue;
    if (n.type === 'animate' && !(n.params.move || n.params.rotate)) continue;
    if (tg === entityId || entityId.startsWith(tg + '#') || tg === (tl.entities[entityId]?.nodeId || entityId)) out.add(n.id);
  }
  return [...out];
}

// ─── Écriture dans le graphe ───────────────────────────────────
export interface WriteResult { nodes: string[]; groups: string[]; warnings: string[]; }

/** Applique un geste (exprimé dans le monde) aux paramètres des nœuds créateurs et des groupes, dans leur propre repère. Un nœud n'est modifié qu'une fois (toutes ses instances suivent). */
export function writeGesture(graph: Graph, tl: Timeline, t: number, ids: string[], g: Gesture): WriteResult {
  const res: WriteResult = { nodes: [], groups: [], warnings: [] };
  const locked = ids.filter((id) => isLocked(tl, id));
  if (locked.length) res.warnings.push(`${locked.map((x) => `« ${x} »`).join(', ')} : verrouillé, non modifié. Déverrouille-le dans l'arbre de scène.`);
  const before = entityStates(tl, t, ids.filter((id) => !locked.includes(id)));
  const after = transformStates(before, g);
  const done = new Set<string>(), gs = groupStates(tl, t);
  before.forEach((b, i) => {
    const a = after[i], ent = tl.entities[b.id], up: GroupState['sim'] = (ent.group ? gs.get(ent.group)?.sim : undefined) ?? IDENT, inv = quatInv(up.q);
    /** Vecteur monde → repère du groupe parent. */
    const local = (d: number[]) => mulS(rotate(inv, d), 1 / up.s);
    const turn = (r: Vec3) => eulerOf(quatMul(inv, quatOf(r)));
    const driven = (what: string) => { const l = drivenBy(tl, graph, b.id, t); if (l.length) res.warnings.push(`« ${b.id} » est piloté à cet instant par ${l.join(', ')} (Animer/Script) : seul le point de départ du ${what} est modifié. Reviens avant ce nœud dans la timeline, ou modifie-le.`); };
    if (b.kind === 'group') {
      const d = graph.groups?.[b.id]; if (!d) return;
      const dp = local(a.pos.map((x, k) => x - b.pos[k])), r0 = turn(b.rot), r1 = turn(a.rot), dr = r1.map((x, k) => wrap180(x - r0[k]));
      let touched = false;
      if (dp.some((x) => Math.abs(x) > 1e-9)) { d.pos = (d.pos ?? [0, 0, 0]).map((x, k) => r3(x + dp[k])) as Vec3; touched = true; }
      if (dr.some((x) => Math.abs(x) > 1e-6)) { d.rot = (d.rot ?? [0, 0, 0]).map((x, k) => r3(wrap180(x + dr[k]))) as Vec3; touched = true; }
      if (touched) res.groups.push(b.id);
      driven(`groupe ${d.name ?? d.id}`);
      return;
    }
    const nodeId = ent.nodeId;
    if (done.has(nodeId)) return;
    const node = graph.nodes.find((n) => n.id === nodeId);
    if (!node) return;
    done.add(nodeId);
    const dpos = b.fixedPos && g.kind === 'rotate' ? [0, 0, 0] : local(a.pos.map((x, k) => x - b.pos[k]));
    const r0 = turn(b.rot), r1 = turn(a.rot), drot = r1.map((x, k) => wrap180(x - r0[k]));
    let touched = false;
    if (dpos.some((x) => Math.abs(x) > 1e-9)) touched = setOffset(node, 'pos', dpos, res) || touched;
    if (node.type === 'object' && g.kind === 'rotate' && drot.some((x) => Math.abs(x) > 1e-6)) touched = setOffset(node, 'rot', drot, res) || touched;
    if (node.type === 'light' && b.aim && a.aim && node.params.kind !== 'point') {
      const da = local(a.aim.map((x, k) => x - b.aim![k]));
      if (da.some((x) => Math.abs(x) > 1e-9)) touched = setOffset(node, 'aim', da, res) || touched;
    }
    if (touched) res.nodes.push(node.id);
    driven(`nœud ${node.id}`);
  });
  return res;
}
/** Verrouillé : l'entité ou le groupe, directement ou par un groupe parent (calculé à la compilation). */
export const isLocked = (tl: Timeline, id: string): boolean => tl.entities[id]?.fixed.locked === true;

function setOffset(node: NodeDef, key: string, d: number[], res: WriteResult): boolean {
  const next = offsetVec(node.params[key], d);
  if (!next) { res.warnings.push(`${node.id}.${key} est entièrement une expression : non modifié (utilise « = x, y, z » par composante).`); return false; }
  node.params[key] = next;
  return true;
}

// ─── Caméra du plan ────────────────────────────────────────────
/** Nœuds caméra exécutés jusqu'à t, le plus récent d'abord (le premier est le nœud « actif »). */
export function activeCameraNodes(graph: Graph, tl: Timeline, t: number): string[] {
  const last = new Map<string, number>();
  for (const ex of tl.execs) { const n = graph.nodes.find((x) => x.id === ex.nodeId); if (n?.type === 'camera' && ex.t0 <= t + 1e-9) last.set(n.id, Math.max(last.get(n.id) ?? -1, ex.t0)); }
  const started = [...last.entries()].sort((a, b) => b[1] - a[1]).map((x) => x[0]);
  const rest = graph.nodes.filter((n) => n.type === 'camera' && !started.includes(n.id)).map((n) => n.id);
  return [...started, ...rest];
}
/** Écrit pos / regard / focale d'un nœud caméra (le regard devient des coordonnées). */
export function writeCamera(node: NodeDef, pos: number[], look: number[], fovDeg: number) {
  node.params.pos = pos.map(r3);
  node.params.look = look.map(r3).join(',');
  node.params.lens = Math.round(fovToLens(fovDeg) * 10) / 10;
}
