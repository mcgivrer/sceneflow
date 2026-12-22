// Vignettes de matériaux : une sphère rendue par three.js (renderer partagé, résultat mis en cache).
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { MaterialDef } from './materials';
import { makeMaterialFromDef } from './matfactory';

let ctx: { r: THREE.WebGLRenderer; scene: THREE.Scene; cam: THREE.PerspectiveCamera; mesh: THREE.Mesh } | null = null;
let failed = false;
const cache = new Map<string, string>();
const S = 72;

function init() {
  if (ctx || failed) return ctx;
  try {
    const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    r.setSize(S, S, false); r.setPixelRatio(1);
    r.toneMapping = THREE.ACESFilmicToneMapping;
    const scene = new THREE.Scene();
    const pm = new THREE.PMREMGenerator(r);
    scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    const l = new THREE.DirectionalLight(0xffffff, 1.6); l.position.set(2, 3, 4); scene.add(l);
    const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 20); cam.position.set(0, 0, 3.1);
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 28), new THREE.MeshStandardMaterial());
    scene.add(mesh);
    ctx = { r, scene, cam, mesh };
  } catch { failed = true; ctx = null; }
  return ctx;
}

export function previewUrl(def: MaterialDef, color?: string): string {
  const key = JSON.stringify([def, color]);
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  const c = init();
  if (!c) return '';
  const old = c.mesh.material as THREE.Material;
  const m = makeMaterialFromDef(def, color);
  c.mesh.material = m;
  c.r.render(c.scene, c.cam);
  const url = c.r.domElement.toDataURL('image/png');
  c.mesh.material = old; m.dispose();
  cache.set(key, url);
  return url;
}
