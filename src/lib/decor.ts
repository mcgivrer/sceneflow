// Décors procéduraux supplémentaires (forêt, plage, montagne, ville médiévale, intérieur).
// Construits avec des primitives three.js seulement ; déterministes (graine fixe par décor).
import * as THREE from 'three';
import { mulberry32 } from './tracks';
import { makeMaterial } from './matfactory';

export interface DecorKit {
  root: THREE.Group;
  mesh: (geo: THREE.BufferGeometry, mat: THREE.Material, opt?: { cast?: boolean; recv?: boolean; edges?: boolean }) => THREE.Mesh;
  ground: (color: number, size?: number, seasonal?: number) => THREE.Mesh;
  box: (w: number, h: number, d: number, x: number, y: number, z: number, color: number, rough?: number) => THREE.Mesh;
  leafMat: THREE.MeshStandardMaterial;                 // feuillage caduc : couleur et densité pilotées par la saison
  canopies: THREE.Mesh[];                              // houppiers dont l'échelle suit la densité de feuilles
  terrain: { mesh: THREE.Mesh; base: Float32Array } | null;   // terrain à couleurs de sommets (neige)
  setTerrain: (t: { mesh: THREE.Mesh; base: Float32Array }) => void;
}

const std = (color: number, rough = 0.9, metal = 0) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });

function tree(k: DecorKit, x: number, z: number, r: () => number, conifer: boolean) {
  const s = 0.8 + r() * 0.9;
  const trunk = k.mesh(new THREE.CylinderGeometry(0.18 * s, 0.28 * s, 3 * s, 8), makeMaterial('bark'), { edges: false });
  trunk.position.set(x, 1.5 * s, z); k.root.add(trunk);
  if (conifer) {
    const m = std(0x1f4a2c, 1);
    for (let i = 0; i < 3; i++) { const c = k.mesh(new THREE.ConeGeometry((1.9 - i * 0.5) * s, 2.4 * s, 9), m, { edges: false }); c.position.set(x, (3 + i * 1.5) * s, z); k.root.add(c); }
  } else {
    for (let i = 0; i < 3; i++) {
      const c = k.mesh(new THREE.IcosahedronGeometry((1.5 - i * 0.2) * s, 1), k.leafMat, { edges: false });
      c.position.set(x + (r() - 0.5) * 1.2 * s, (3.6 + i * 0.7) * s, z + (r() - 0.5) * 1.2 * s);
      c.userData.s0 = c.scale.clone(); k.canopies.push(c); k.root.add(c);
    }
  }
}

export function buildExtraDecor(preset: string, k: DecorKit): boolean {
  const r = mulberry32(preset.length * 131 + preset.charCodeAt(0));
  const add = (m: THREE.Object3D) => { k.root.add(m); return m; };
  if (preset === 'forest') {
    k.ground(0x3f6b2c, 200, 1);
    k.box(3, 0.04, 60, 0, 0.02, -18, 0x6b5238, 1);                               // sentier
    for (let i = 0; i < 90; i++) {
      const x = (r() - 0.5) * 100, z = -6 - r() * 60;
      if (Math.abs(x) < 3.2 && z > -45) continue;
      tree(k, x, z, r, r() < 0.3);
    }
    for (let i = 0; i < 18; i++) tree(k, (r() < 0.5 ? -1 : 1) * (7 + r() * 25), 4 + r() * 8, r, r() < 0.3);
    for (let i = 0; i < 24; i++) { const b = k.mesh(new THREE.IcosahedronGeometry(0.5 + r() * 0.5, 1), k.leafMat, { edges: false }); b.position.set((r() - 0.5) * 40, 0.4, -4 - r() * 20); b.userData.s0 = b.scale.clone(); k.canopies.push(b); add(b); }
    for (let i = 0; i < 10; i++) { const rk = k.mesh(new THREE.DodecahedronGeometry(0.4 + r() * 0.6, 0), makeMaterial('moss'), { edges: false }); rk.position.set((r() - 0.5) * 30, 0.2, -3 - r() * 25); rk.scale.y = 0.6; add(rk); }
    return true;
  }
  if (preset === 'beach') {
    k.ground(0xd9c08a, 200, 0);
    const sea = k.mesh(new THREE.PlaneGeometry(400, 160), makeMaterial('water'), { cast: false, edges: false });
    sea.rotation.x = -Math.PI / 2; sea.position.set(0, 0.06, -100); add(sea);
    const wet = k.mesh(new THREE.PlaneGeometry(400, 6), std(0x8f7f5c, 0.3), { cast: false, edges: false });
    wet.rotation.x = -Math.PI / 2; wet.position.set(0, 0.03, -21); add(wet);
    for (let i = 0; i < 5; i++) {
      const x = -22 + i * 11 + r() * 4, z = -8 - r() * 6, lean = (r() - 0.5) * 0.4;
      const t = k.mesh(new THREE.CylinderGeometry(0.15, 0.25, 6, 8), makeMaterial('bark'), { edges: false });
      t.position.set(x, 3, z); t.rotation.z = lean; add(t);
      for (let j = 0; j < 7; j++) { const l = k.mesh(new THREE.BoxGeometry(3.4, 0.05, 0.7), k.leafMat, { edges: false }); const a = (j / 7) * Math.PI * 2; l.position.set(x + Math.cos(a) * 1.4 + lean * 3, 6.1, z + Math.sin(a) * 1.4); l.rotation.y = -a; l.rotation.z = -0.35; l.userData.s0 = l.scale.clone(); k.canopies.push(l); add(l); }
    }
    for (let i = 0; i < 12; i++) { const rk = k.mesh(new THREE.DodecahedronGeometry(0.4 + r() * 0.9, 0), makeMaterial('granite'), { edges: false }); rk.position.set((r() - 0.5) * 60, 0.25, -12 - r() * 7); rk.scale.y = 0.6; add(rk); }
    return true;
  }
  if (preset === 'mountain') {
    const geo = new THREE.PlaneGeometry(500, 500, 180, 180);
    const p = geo.attributes.position as THREE.BufferAttribute;
    const base = new Float32Array(p.count * 3);
    const col = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i);                       // y du plan = -z du monde après rotation
      const d = Math.hypot(x, y + 40);
      const ridge = Math.abs(Math.sin(x * 0.021 + 1.3) * Math.cos(y * 0.017) + Math.sin(x * 0.043 - y * 0.031) * 0.5);
      const h = Math.max(0, d - 35) ** 1.12 * 0.16 * (0.5 + ridge) + Math.sin(x * 0.2) * Math.cos(y * 0.18) * 0.25;
      const hh = y < -20 ? h * 1.6 : h * 0.5;
      p.setZ(i, hh);
      const t = Math.min(1, hh / 60);
      col.setRGB(0.25, 0.36, 0.18).lerp(new THREE.Color(0.38, 0.35, 0.32), Math.min(1, t * 2.4)).lerp(new THREE.Color(0.95, 0.97, 1), Math.max(0, (t - 0.55) * 4));
      base.set([col.r, col.g, col.b], i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(base.slice(), 3));
    geo.computeVertexNormals();
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
    const t = k.mesh(geo, m, { cast: false, edges: false }); t.rotation.x = -Math.PI / 2; add(t);
    k.setTerrain({ mesh: t, base });
    for (let i = 0; i < 50; i++) { const x = (r() - 0.5) * 60, z = 6 - r() * 40; if (Math.abs(x) < 4 && z > -10) continue; tree(k, x, z, r, true); }
    return true;
  }
  if (preset === 'medieval') {
    k.ground(0x6e6a62, 200, 0);
    k.box(40, 0.1, 9, 0, 0.05, 0, 0x57534c, 1);
    const wallC = [0xe2d6bd, 0xd8c8a4, 0xcdbb97], roofC = [0x8a3b2a, 0x6b3a2a, 0x59402e];
    for (const side of [-1, 1]) for (let i = 0; i < 6; i++) {
      const w = 5 + r() * 2.5, h = 4 + r() * 2.5, d = 5.5, x = -18 + i * 7.5 + r(), z = side * 8.5 - (side > 0 ? -2 : 4);
      const body = k.box(w, h, d, x, h / 2, z, wallC[(r() * 3) | 0]);
      for (const bx of [-0.45, 0, 0.45]) k.box(0.16, h, d + 0.1, x + bx * w, h / 2, z, 0x3a2a1c);
      k.box(w + 0.1, 0.16, d + 0.1, x, h * 0.55, z, 0x3a2a1c);
      const roof = k.mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.78, 2.6, 4), std(roofC[(r() * 3) | 0], 0.85), { edges: false });
      roof.position.set(x, h + 1.3, z); roof.rotation.y = Math.PI / 4; roof.scale.set(w / Math.max(w, d), 1, d / Math.max(w, d)); add(roof);
      const wf = k.mesh(new THREE.BoxGeometry(0.9, 0.9, 0.06), new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffb866, emissiveIntensity: 1.6 }), { cast: false, edges: false });
      wf.position.set(x + 1, h * 0.65, z + (side > 0 ? -d / 2 - 0.04 : d / 2 + 0.04)); add(wf);
      void body;
    }
    k.box(7, 20, 7, 24, 10, -14, 0x9a948a);
    const spire = k.mesh(new THREE.ConeGeometry(5.4, 8, 4), std(0x4a4e57, 0.8), { edges: false }); spire.position.set(24, 24, -14); spire.rotation.y = Math.PI / 4; add(spire);
    const well = k.mesh(new THREE.CylinderGeometry(1.2, 1.3, 1.1, 18), makeMaterial('cobble'), { edges: false }); well.position.set(-3, 0.55, -4); add(well);
    for (const sx of [-1, 1]) k.box(0.15, 2.4, 0.15, -3 + sx * 1.1, 1.8, -4, 0x4a3524);
    k.box(2.6, 0.12, 0.9, -3, 3, -4, 0x6b3a2a);
    for (let i = 0; i < 4; i++) tree(k, -28 + i * 5, -22 - r() * 4, r, false);
    return true;
  }
  if (preset === 'interior') {
    const floor = k.mesh(new THREE.PlaneGeometry(18, 26), makeMaterial('oak'), { cast: false, edges: false }); floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, -1); add(floor);
    const wallMat = makeMaterial('plaster', '#d9d2c3'); wallMat.side = THREE.DoubleSide;
    const wall = (w: number, h: number, x: number, y: number, z: number, ry: number) => { const m = k.mesh(new THREE.PlaneGeometry(w, h), wallMat, { cast: false, edges: false }); m.position.set(x, y, z); m.rotation.y = ry; add(m); return m; };
    wall(26, 5, -9, 2.5, -1, Math.PI / 2); wall(26, 5, 9, 2.5, -1, -Math.PI / 2); wall(18, 5, 0, 2.5, -14, 0); wall(18, 5, 0, 2.5, 12, Math.PI);
    const ceil = k.mesh(new THREE.PlaneGeometry(18, 26), std(0xeeeae0, 1), { cast: false, edges: false }); ceil.rotation.x = Math.PI / 2; ceil.position.set(0, 5, -1); add(ceil);
    const win = k.mesh(new THREE.PlaneGeometry(6, 3), new THREE.MeshBasicMaterial({ color: 0xcfe6ff, toneMapped: false }), { cast: false, edges: false }); win.position.set(0, 2.6, -13.9); win.name = 'window'; add(win);
    k.box(6.4, 0.15, 0.2, 0, 4.15, -13.85, 0x3a2a1c); k.box(6.4, 0.15, 0.2, 0, 1.05, -13.85, 0x3a2a1c); k.box(0.15, 3.2, 0.2, 0, 2.6, -13.85, 0x3a2a1c);
    k.box(4, 0.12, 2, 0, 0.8, -4, 0x7a5232, 0.4);
    for (const [x, z] of [[-1.8, -4.8], [1.8, -4.8], [-1.8, -3.2], [1.8, -3.2]]) k.box(0.12, 0.8, 0.12, x, 0.4, z, 0x5a3a24);
    k.box(4.5, 0.05, 3.2, 0, 0.03, -1, 0x7a2f3a, 1);                              // tapis
    k.box(3.2, 0.5, 1.1, -5, 0.25, 4, 0x4a5a78); k.box(3.2, 0.9, 0.3, -5, 0.8, 4.5, 0x4a5a78);   // canapé
    k.box(0.5, 4, 3, 8.5, 2, -6, 0x4a3524); for (let i = 0; i < 4; i++) k.box(0.45, 0.06, 2.8, 8.4, 0.9 + i * 0.9, -6, 0x2a1d12);
    return true;
  }
  return false;
}
