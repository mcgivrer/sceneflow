// Gizmo sur mesure (couleurs HUD STT) : flèches de translation, plans, anneaux de rotation.
// Rendu dans une scène de recouvrement ; les maths de glisser sont pures (rayon -> geste).
import * as THREE from 'three';
import type { Gesture, Vec3 } from './edit';

export type GizmoMode = 'select' | 'move' | 'rotate';
export type GizmoSpace = 'world' | 'local';
export type HandleId = 'tx' | 'ty' | 'tz' | 'pxy' | 'pyz' | 'pxz' | 'rx' | 'ry' | 'rz';
export interface Snap { grid: number; angle: number; } // 0 = pas d'aimantation (mètres / degrés)

export const AXIS_COLORS = { x: 0xff6b7a, y: 0x5ee6a8, z: 0x4fd1ff } as const;
const HOVER = 0xffe27a;
const AX: Record<'x' | 'y' | 'z', THREE.Vector3> = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) };

const basic = (c: number, o = 1) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthTest: false, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });

interface Drag {
  handle: HandleId; origin: THREE.Vector3; basis: THREE.Quaternion;
  a0: number; p0: THREE.Vector3; v0: THREE.Vector3; fn: Vec3 | null; cnt: number;
}

export class Gizmo {
  readonly group = new THREE.Group();
  private handles = new Map<HandleId, { root: THREE.Group; mats: THREE.MeshBasicMaterial[]; base: number[] }>();
  private proxies: THREE.Mesh[] = [];
  private mode: GizmoMode = 'select';
  private space: GizmoSpace = 'world';
  private origin = new THREE.Vector3();
  private basis = new THREE.Quaternion();
  private hover: HandleId | null = null;
  private drag: Drag | null = null;
  private off = new THREE.Vector3();
  private ray = new THREE.Raycaster();
  snap: Snap = { grid: 0, angle: 0 };

  constructor() {
    this.group.visible = false;
    this.group.renderOrder = 999;
    const mk = (id: HandleId, color: number, parts: THREE.Mesh[], proxy: THREE.Mesh) => {
      const root = new THREE.Group();
      const mats: THREE.MeshBasicMaterial[] = [];
      for (const p of parts) { p.renderOrder = 999; root.add(p); mats.push(p.material as THREE.MeshBasicMaterial); }
      proxy.userData.handle = id; (proxy.material as THREE.Material).visible = false; proxy.renderOrder = 999;
      root.add(proxy); this.proxies.push(proxy);
      this.handles.set(id, { root, mats, base: mats.map((m) => m.opacity) });
      this.group.add(root);
      void color;
    };
    // flèches
    for (const k of ['x', 'y', 'z'] as const) {
      const c = AXIS_COLORS[k];
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.8, 8), basic(c)); shaft.position.y = 0.4;
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.24, 14), basic(c)); tip.position.y = 0.92;
      const proxy = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 1.1, 8), basic(c)); proxy.position.y = 0.55;
      mk(('t' + k) as HandleId, c, [shaft, tip], proxy);
      const r = this.handles.get(('t' + k) as HandleId)!.root;
      if (k === 'x') r.rotation.z = -Math.PI / 2; else if (k === 'z') r.rotation.x = Math.PI / 2;
    }
    // plans (petits carrés à l'angle des axes)
    const plane = (id: HandleId, c: number, a: 'x' | 'y' | 'z', b: 'x' | 'y' | 'z') => {
      const geo = new THREE.PlaneGeometry(0.22, 0.22);
      const quad = new THREE.Mesh(geo, basic(c, 0.35));
      const edge = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: c, depthTest: false, toneMapped: false })) as unknown as THREE.Mesh;
      const proxy = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.3), basic(c));
      mk(id, c, [quad], proxy);
      const r = this.handles.get(id)!.root; r.add(edge); edge.renderOrder = 999;
      const m = new THREE.Matrix4().makeBasis(AX[a], AX[b], AX[a].clone().cross(AX[b]));
      r.quaternion.setFromRotationMatrix(m);
      r.position.copy(AX[a]).multiplyScalar(0.34).addScaledVector(AX[b], 0.34);
    };
    plane('pxy', AXIS_COLORS.z, 'x', 'y'); plane('pyz', AXIS_COLORS.x, 'y', 'z'); plane('pxz', AXIS_COLORS.y, 'x', 'z');
    // anneaux
    for (const k of ['x', 'y', 'z'] as const) {
      const c = AXIS_COLORS[k];
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.016, 8, 72), basic(c, 0.9));
      const proxy = new THREE.Mesh(new THREE.TorusGeometry(1, 0.075, 6, 48), basic(c));
      mk(('r' + k) as HandleId, c, [ring], proxy);
      const r = this.handles.get(('r' + k) as HandleId)!.root;
      if (k === 'x') r.rotation.y = Math.PI / 2; else if (k === 'y') r.rotation.x = Math.PI / 2;
    }
  }

  get dragging() { return this.drag !== null; }
  get active() { return this.group.visible; }

  /** Place le gizmo. origin = pivot (centre de la sélection), basis = repère local (identité en repère monde). */
  place(mode: GizmoMode, space: GizmoSpace, origin: Vec3 | null, localRot: THREE.Quaternion | null) {
    this.mode = mode; this.space = space;
    this.group.visible = mode !== 'select' && !!origin;
    if (!origin) return;
    if (!this.drag) { this.origin.set(...origin); this.basis.copy(space === 'local' && localRot ? localRot : new THREE.Quaternion()); }
    for (const [id, h] of this.handles) h.root.visible = mode === 'move' ? id[0] === 't' || id[0] === 'p' : id[0] === 'r';
  }
  /** Taille constante à l'écran. */
  update(camera: THREE.PerspectiveCamera, viewH: number) {
    if (!this.group.visible) return;
    const o = this.drag ? this.drag.origin : this.origin;
    const d = camera.position.distanceTo(o);
    const s = d * 2 * Math.tan((camera.fov * Math.PI) / 360) * (130 / Math.max(300, viewH));
    this.group.position.copy(o).add(this.drag ? this.off : new THREE.Vector3()); this.group.quaternion.copy(this.drag ? this.drag.basis : this.basis); this.group.scale.setScalar(s);
    this.group.updateMatrixWorld(true);
    for (const [id, h] of this.handles) {
      const on = id === this.hover || id === this.drag?.handle;
      h.mats.forEach((m, i) => { m.color.setHex(on ? HOVER : this.baseColor(id)); m.opacity = on ? Math.min(1, h.base[i] + 0.4) : h.base[i]; });
    }
  }
  private baseColor(id: HandleId): number {
    const k = id[1] === 'x' ? 'x' : id[1] === 'y' ? 'y' : id[1] === 'z' ? 'z' : null;
    if (id[0] !== 'p' && k) return AXIS_COLORS[k];
    return id === 'pxy' ? AXIS_COLORS.z : id === 'pyz' ? AXIS_COLORS.x : AXIS_COLORS.y;
  }

  setHover(ndc: THREE.Vector2 | null, camera: THREE.Camera) { this.hover = ndc ? this.pick(ndc, camera) : null; }
  pick(ndc: THREE.Vector2, camera: THREE.Camera): HandleId | null {
    if (!this.group.visible) return null;
    this.ray.setFromCamera(ndc, camera);
    const vis = this.proxies.filter((p) => p.parent!.visible);
    const hits = this.ray.intersectObjects(vis, false);
    // priorité aux flèches et anneaux sur les plans
    hits.sort((a, b) => (a.object.userData.handle[0] === 'p' ? 1 : 0) - (b.object.userData.handle[0] === 'p' ? 1 : 0) || a.distance - b.distance);
    return hits.length ? (hits[0].object.userData.handle as HandleId) : null;
  }

  private axisOf(h: HandleId, q: THREE.Quaternion): THREE.Vector3 {
    const k = h[1] as 'x' | 'y' | 'z';
    return AX[k].clone().applyQuaternion(q);
  }
  private planeNormal(h: HandleId, q: THREE.Quaternion): THREE.Vector3 {
    return (h === 'pxy' ? AX.z : h === 'pyz' ? AX.x : AX.y).clone().applyQuaternion(q);
  }
  private static axisParam(ray: THREE.Ray, p: THREE.Vector3, a: THREE.Vector3): number {
    // paramètre s tel que p + s*a est le point de l'axe le plus proche du rayon
    const w = ray.origin.clone().sub(p), d = ray.direction;
    const b = a.dot(d), dd = a.dot(w), e = d.dot(w), den = 1 - b * b;
    return Math.abs(den) < 1e-6 ? 0 : (dd - b * e) / den;
  }

  begin(h: HandleId, ndc: THREE.Vector2, camera: THREE.Camera, count: number): boolean {
    this.ray.setFromCamera(ndc, camera);
    const q = this.basis.clone(), o = this.origin.clone();
    const d: Drag = { handle: h, origin: o, basis: q, a0: 0, p0: new THREE.Vector3(), v0: new THREE.Vector3(), fn: null, cnt: count };
    if (h[0] === 't') d.a0 = Gizmo.axisParam(this.ray.ray, o, this.axisOf(h, q));
    else if (h[0] === 'p') { const pt = this.planeHit(this.ray.ray, o, this.planeNormal(h, q)); if (!pt) return false; d.p0 = pt; }
    else { const n = this.axisOf(h, q); const pt = this.planeHit(this.ray.ray, o, n); if (!pt) return false; d.v0 = pt.sub(o); if (d.v0.lengthSq() < 1e-8) return false; }
    this.drag = d;
    return true;
  }
  private planeHit(ray: THREE.Ray, o: THREE.Vector3, n: THREE.Vector3): THREE.Vector3 | null {
    const pl = new THREE.Plane().setFromNormalAndCoplanarPoint(n, o);
    return ray.intersectPlane(pl, new THREE.Vector3());
  }
  private snapV(x: number, step: number) { return step > 0 ? Math.round(x / step) * step : x; }

  /** Geste courant pour la position du pointeur (null si le rayon est parallèle au plan). */
  move(ndc: THREE.Vector2, camera: THREE.Camera): Gesture | null {
    const d = this.drag; if (!d) return null;
    this.ray.setFromCamera(ndc, camera);
    const q = d.basis;
    if (d.handle[0] === 't') {
      const a = this.axisOf(d.handle, q);
      const s = this.snapV(Gizmo.axisParam(this.ray.ray, d.origin, a) - d.a0, this.snap.grid);
      return { kind: 'move', delta: [a.x * s, a.y * s, a.z * s] };
    }
    if (d.handle[0] === 'p') {
      const n = this.planeNormal(d.handle, q);
      const pt = this.planeHit(this.ray.ray, d.origin, n); if (!pt) return null;
      const dv = pt.sub(d.p0);
      if (this.snap.grid > 0) {
        // aimantation dans les deux axes du plan (repère du gizmo)
        const inv = q.clone().invert(); const l = dv.clone().applyQuaternion(inv);
        l.set(this.snapV(l.x, this.snap.grid), this.snapV(l.y, this.snap.grid), this.snapV(l.z, this.snap.grid));
        dv.copy(l.applyQuaternion(q));
      }
      return { kind: 'move', delta: [dv.x, dv.y, dv.z] };
    }
    const n = this.axisOf(d.handle, q);
    const pt = this.planeHit(this.ray.ray, d.origin, n); if (!pt) return null;
    const v = pt.sub(d.origin); if (v.lengthSq() < 1e-10) return null;
    let ang = Math.atan2(n.dot(d.v0.clone().cross(v)), d.v0.dot(v));
    if (this.snap.angle > 0) { const st = (this.snap.angle * Math.PI) / 180; ang = Math.round(ang / st) * st; }
    return { kind: 'rotate', axis: [n.x, n.y, n.z], angle: ang, pivot: [d.origin.x, d.origin.y, d.origin.z], orbit: d.cnt > 1 };
  }
  /** Position écran d'une poignée (ou du pivot si inconnue), pour les tests scriptés. */
  screenOf(handle: string, camera: THREE.Camera, w: number, h: number): { x: number; y: number } | null {
    const hd = this.handles.get(handle as HandleId);
    if (!hd) return null;
    this.group.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(this.proxies.find((p) => p.userData.handle === handle)!);
    const v = (handle[0] === 'r' ? new THREE.Vector3().copy(this.axisPoint(handle as HandleId)) : box.getCenter(new THREE.Vector3())).project(camera as THREE.PerspectiveCamera);
    return { x: ((v.x + 1) / 2) * w, y: ((1 - v.y) / 2) * h };
  }
  /** Un point de l'anneau (à 45° du premier axe du plan) en coordonnées monde. */
  private axisPoint(h: HandleId): THREE.Vector3 {
    const k = h[1] as 'x' | 'y' | 'z';
    const u = k === 'x' ? AX.y : AX.x, w = k === 'z' ? AX.y : AX.z;
    const local = u.clone().multiplyScalar(Math.SQRT1_2).addScaledVector(k === 'y' ? AX.z : w, Math.SQRT1_2);
    return this.group.localToWorld(local);
  }
  end() { this.drag = null; this.off.set(0, 0, 0); }
  cancel() { this.end(); }
  /** Pendant un déplacement, le gizmo suit l'objet. */
  follow(delta: Vec3) { this.off.set(...delta); }
  dispose() { this.group.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); const mt = m.material as THREE.Material | undefined; mt?.dispose?.(); }); }
}
