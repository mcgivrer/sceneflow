// Logique pure de manipulation 3D : sélection, gestes (déplacer/tourner) et écriture dans les paramètres des nœuds.
// Aucune dépendance au DOM ; utilise seulement les maths de three.js.
import * as THREE from 'three';
import type { Graph, NodeDef, ParamValue, Scalar, Timeline } from './types';
import { evalTrack, isVec } from './tracks';
import { isExpr, exprBody } from './expr';
import { fovToLens } from './catalog';

export type Vec3 = [number, number, number];
export interface EntState { id: string; kind: 'object' | 'light'; pos: Vec3; rot: Vec3; aim?: Vec3; fixedPos?: boolean; }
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
    if (s.kind === 'object') out.rot = quatToEuler(q.clone().multiply(eulerToQuat(s.rot)));
    if (s.aim) { const a = np.clone().add(new THREE.Vector3(...s.aim).sub(p).applyQuaternion(q)); out.aim = [a.x, a.y, a.z]; }
    return out;
  });
}

/** États courants (à l'instant t) des entités sélectionnées. */
export function entityStates(tl: Timeline, t: number, ids: string[], graph?: Graph): EntState[] {
  const out: EntState[] = [];
  for (const id of ids) {
    const e = tl.entities[id];
    if (!e || (e.kind !== 'object' && e.kind !== 'light')) continue;
    const pos = evalTrack(tl.tracks[id + '.pos'], t);
    if (!isVec(pos)) continue;
    const rot = evalTrack(tl.tracks[id + '.rot'], t);
    const aim = e.kind === 'light' ? evalTrack(tl.tracks[id + '.aim'], t) : undefined;
    const s: EntState = { id, kind: e.kind, pos: [pos[0], pos[1], pos[2]], rot: isVec(rot) ? [rot[0], rot[1], rot[2]] : [0, 0, 0] };
    if (isVec(aim) && e.kind === 'light') s.aim = [aim[0], aim[1], aim[2]];
    out.push(s);
  }
  // les instances de boucle ne tournent pas autour du pivot : elles suivent par décalage de groupe
  const per: Record<string, number> = {};
  for (const s of out) { const n = tl.entities[s.id].nodeId; per[n] = (per[n] ?? 0) + 1; }
  const looped = (n: string) => Object.values(tl.entities).filter((e) => e.nodeId === n).length > 1;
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
    if (tg === entityId || entityId.startsWith(tg + '#') || tg === (tl.entities[entityId]?.nodeId ?? '')) out.add(n.id);
  }
  return [...out];
}

// ─── Écriture dans le graphe ───────────────────────────────────
export interface WriteResult { nodes: string[]; warnings: string[]; }

/** Applique un geste aux paramètres des nœuds créateurs. Un nœud n'est modifié qu'une fois (toutes ses instances suivent). */
export function writeGesture(graph: Graph, tl: Timeline, t: number, ids: string[], g: Gesture): WriteResult {
  const before = entityStates(tl, t, ids);
  const after = transformStates(before, g);
  const res: WriteResult = { nodes: [], warnings: [] };
  const done = new Set<string>();
  before.forEach((b, i) => {
    const a = after[i];
    const nodeId = tl.entities[b.id].nodeId;
    if (done.has(nodeId)) return;
    const node = graph.nodes.find((n) => n.id === nodeId);
    if (!node) return;
    done.add(nodeId);
    const dpos = b.fixedPos && g.kind === 'rotate' ? [0, 0, 0] : a.pos.map((x, k) => x - b.pos[k]);
    const drot = a.rot.map((x, k) => wrap180(x - b.rot[k]));
    let touched = false;
    if (dpos.some((x) => Math.abs(x) > 1e-9)) touched = setOffset(node, 'pos', dpos, res) || touched;
    if (node.type === 'object' && drot.some((x) => Math.abs(x) > 1e-9)) touched = setOffset(node, 'rot', drot, res) || touched;
    if (node.type === 'light' && b.aim && a.aim && node.params.kind !== 'point') {
      const da = a.aim.map((x, k) => x - b.aim![k]);
      if (da.some((x) => Math.abs(x) > 1e-9)) touched = setOffset(node, 'aim', da, res) || touched;
    }
    if (touched) res.nodes.push(node.id);
    const drivers = drivenBy(tl, graph, b.id, t);
    if (drivers.length) res.warnings.push(`« ${b.id} » est piloté à cet instant par ${drivers.join(', ')} (Animer/Script) : seul le point de départ du nœud ${node.id} est modifié. Reviens avant ce nœud dans la timeline, ou modifie-le.`);
  });
  return res;
}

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
