// Moteur 3D autonome (three.js) piloté par evalTrack(t) sur la Timeline.
import * as THREE from 'three';
import type { KeyValue, Timeline } from './types';
import { evalTrack, hashStr, isNum, mulberry32, isVec, lightning, strikeAt, TIME_PRESETS, WEATHER_PRESETS } from './tracks';
import { ATMO_K, BOLT_V, GroundSim, PathSim, WIND_GUST, boltStrike, dirOf, fogColor, moonPhase, skyColors, skyElevation, windSpeed, windTheta, debrisAmount, lensAmount, sheetSlant } from './skysim';
import { makeBolt, makePrecip, makeSkyMaterial, makeSkyUniforms, updatePrecip } from './skyshader';
import type { Precip, SkyUniforms } from './skyshader';
import { materialDef } from './materials';
import { makeMaterial } from './matfactory';
import { cameraLook } from './camera';
import { buildExtraDecor } from './decor';
import type { DecorKit } from './decor';
import { Gizmo } from './gizmo';
import { LookPass } from './lookpass';
import { PostChain } from './post';
import { GroundMirror, WXU, patchWeather } from './wxsurface';
import { blendLooks } from './looks';
import type { GizmoMode, GizmoSpace, Snap } from './gizmo';
import { coveredBy, entityStates, transformStates } from './edit';
import { groupStates } from './groups';
import type { GroupState } from './groups';
import type { EntState, Gesture } from './edit';

export type ViewMode = 'plan' | 'edit';
/** État de la caméra d'édition (orbite). Conservé hors du scénario. */
export interface EditCamState { target: [number, number, number]; dist: number; yaw: number; pitch: number; fov: number; }
export interface Preview { pos?: number[]; rot?: number[]; aim?: number[]; }
export interface RectPx { x0: number; y0: number; x1: number; y1: number; }

export type DisplayMode = 'wire' | 'face' | 'shadow' | 'material' | 'render';
/** pointShadows : nombre max de lampes ponctuelles qui projettent des ombres (cube shadow map = 6 rendus de scène par lampe et par image).
 *  shadowRes : résolution (px) d'une face de cube. Coût approximatif : pointShadows × 6 passes de scène à shadowRes². */
/** skyQuality : coût du ciel et de la météo. high = 100 % des gouttes et flocons, nuages à 4 octaves ; medium = 50 % ; low = 25 % et nuages à 2 octaves. */
export type SkyQuality = 'low' | 'medium' | 'high';
export interface StageOptions { shadows: boolean; softShadows: boolean; envLighting: boolean; bloom: boolean; pointShadows: number; shadowRes: number; skyQuality: SkyQuality; wetReflections: boolean; lensDrops: boolean; }
export const DEFAULT_OPTIONS: StageOptions = { shadows: true, softShadows: true, envLighting: true, bloom: true, pointShadows: 2, shadowRes: 512, skyQuality: 'high', wetReflections: true, lensDrops: true };
const PRECIP_SCALE: Record<SkyQuality, number> = { low: 0.25, medium: 0.5, high: 1 };
export const MODES: { id: DisplayMode; label: string; hint: string }[] = [
  { id: 'wire', label: 'Trait', hint: 'Fil de fer' },
  { id: 'face', label: 'Face', hint: 'Faces unies et arêtes' },
  { id: 'shadow', label: 'Ombre', hint: 'Argile éclairée avec ombres' },
  { id: 'material', label: 'Matériau', hint: 'Matériaux et lumières' },
  { id: 'render', label: 'Rendu', hint: 'Ciel, brouillard, pluie, bloom' }
];

const LIGHT_SCALE = 3.2, SPOT_SCALE = 8;
type MatVariants = { render: THREE.Material; wire?: THREE.Material; face?: THREE.Material; clay?: THREE.Material };

const col = (a: KeyValue | undefined, d: number[]) => (isVec(a) ? a : d);
const num = (a: KeyValue | undefined, d: number) => (isNum(a) ? a : d);
const srgb = (c: THREE.Color, v: number[]) => c.setRGB(v[0], v[1], v[2], THREE.SRGBColorSpace);

interface Ent {
  id: string; kind: string; group: THREE.Group; light?: THREE.Light; bulb?: THREE.Mesh; target?: THREE.Object3D;
  tintMeshes: THREE.Mesh[]; fixedTint: boolean; createdAt: number; live: boolean;
  gid?: string; hidden: boolean; locked: boolean; noShadow: boolean;   // groupe et drapeaux (propres ou hérités)
}

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(38, 1, 0.1, 1200);
  readonly editCam = new THREE.PerspectiveCamera(45, 1, 0.1, 1200);
  viewMode: ViewMode = 'plan';
  private orbit: EditCamState = { target: [0, 1, 0], dist: 14, yaw: 0.6, pitch: 0.4, fov: 45 };
  private editReady = false;
  private look = new LookPass();
  /** Aperçu de l'ambiance dans la vue d'édition (toujours active dans la vue du plan). */
  lookInEdit = true;
  private overlay = new THREE.Scene();
  private gizmo = new Gizmo();
  private selGroup = new THREE.Group();
  private selIds: string[] = [];
  private gMode: GizmoMode = 'select'; private gSpace: GizmoSpace = 'world';
  private preview = new Map<string, Preview>();
  private gBase: EntState[] | null = null; private gLast: Gesture | null = null;
  private press: { x: number; y: number; shift: boolean; rect: boolean } | null = null;
  private camDrag: { x: number; y: number; pan: boolean } | null = null;
  private ray = new THREE.Raycaster();
  onPick?: (id: string | null, shift: boolean) => void;
  /** Double-clic sur une entité (sélectionne son groupe). */
  onDouble?: (id: string | null) => void;
  onRect?: (r: RectPx | null, ids: string[] | null, shift: boolean) => void;
  /** Renvoie false si le geste n'a rien écrit (l'aperçu est alors annulé). */
  onGesture?: (g: Gesture) => boolean;
  onEditCam?: (s: EditCamState) => void;
  onNeedEdit?: () => void;
  private post!: PostChain;
  private raf = 0;
  private ro: ResizeObserver;
  private disposed = false;
  private w = 1; private h = 1;
  /** Caméra effectivement rendue. */
  get cam(): THREE.PerspectiveCamera { return this.viewMode === 'edit' ? this.editCam : this.camera; }

  private sky: THREE.Mesh;
  private skyMat: THREE.ShaderMaterial;
  private skyU: SkyUniforms = makeSkyUniforms();
  private sun = new THREE.DirectionalLight(0xffffff, 1);
  private hemi = new THREE.HemisphereLight(0xffffff, 0x222222, 0.5);
  private grid = new THREE.GridHelper(60, 60, 0x2fe6c8, 0x1c3a40);
  private decor = new THREE.Group();
  private decorKey = '';
  private leafMat = new THREE.MeshStandardMaterial({ color: 0x3f7a2c, roughness: 0.85 });
  private canopies: THREE.Mesh[] = [];
  private terrain: { mesh: THREE.Mesh; base: Float32Array } | null = null;
  private leafSig = ''; private groundSig = '';
  private groundMats: THREE.MeshStandardMaterial[] = [];
  private rainFx: Precip;
  private debrisFx!: Precip;
  private mirror = new GroundMirror();
  private wxHide: THREE.Object3D[] = [];
  private wxFlat = false;
  private snowFx: Precip;
  private bolt: ReturnType<typeof makeBolt>;
  private boltK = -2; private boltShown = false;
  private fogCol = new THREE.Color();
  private flashU = { value: 0 };
  private ground: GroundSim | null = null;
  private wind: PathSim | null = null;
  private windPhase = 0; private windTheta0 = 0;
  private skyLow = false;
  private ents = new Map<string, Ent>();
  private root = new THREE.Group();
  /** Transformation monde des groupes à l'instant affiché (recalculée à chaque image). */
  private gs = new Map<string, GroupState>();
  private pmrem: THREE.PMREMGenerator;
  private envRT: THREE.WebGLRenderTarget | null = null;
  private envSig = ''; private envAt = 0;
  private skyScene = new THREE.Scene();
  private skyMat2: THREE.ShaderMaterial;

  private tl: Timeline | null = null;
  private t = 0;
  mode: DisplayMode = 'render';
  opts: StageOptions = { ...DEFAULT_OPTIONS };
  private shadowType: number = THREE.PCFShadowMap;
  onFrame?: (ms: number) => void;
  fps = 0;

  constructor(private host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    host.appendChild(this.renderer.domElement);
    this.renderer.domElement.style.cssText = 'display:block;width:100%;height:100%';

    this.skyMat = makeSkyMaterial(this.skyU);
    this.skyMat2 = makeSkyMaterial(this.skyU);
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(500, 32, 16), this.skyMat);
    this.sky.frustumCulled = false; this.sky.renderOrder = -10;
    this.scene.add(this.sky);
    this.skyScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), this.skyMat2));
    this.pmrem = new THREE.PMREMGenerator(this.renderer);

    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -24; sc.right = 24; sc.top = 24; sc.bottom = -24; sc.near = 1; sc.far = 120;
    this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.sun, this.sun.target, this.hemi, this.decor, this.root, this.grid);
    this.grid.visible = false;

    // précipitations (gouttes, flocons et débris instanciés, repris de STT ; volumes et tailles divisés par deux : nos scènes sont plus petites que la ville) et éclairs : un seul jeu de particules par type, graine fixe
    const lin = (hex: string, k: number) => new THREE.Color(hex).multiplyScalar(k);
    const sh = { fog: this.fogCol, flash: this.flashU, cyan: new THREE.Color().setRGB(0.05, 0.6, 0.9), amber: new THREE.Color().setRGB(1, 0.5, 0.14) };
    this.rainFx = makePrecip(16000, { mode: 0, box: [56, 40, 56], shutter: 1 / 38, size: 0.016, near: 5, col: lin('#a9bedf', 1.1), seed: 5 }, sh);
    this.snowFx = makePrecip(22000, { mode: 1, box: [44, 32, 44], shutter: 1 / 260, size: 0.055, near: 1.2, bokeh: 1, col: lin('#d4dcec', 0.45), seed: 11 }, sh);
    this.debrisFx = makePrecip(700, { mode: 2, box: [44, 26, 44], shutter: 1 / 50, size: 0.09, near: 1.2, col: lin('#6b5232', 0.5), seed: 23 }, sh);
    this.scene.add(this.rainFx.mesh, this.snowFx.mesh, this.debrisFx.mesh);
    this.bolt = makeBolt(BOLT_V);
    this.scene.add(this.bolt.mesh);

    this.post = new PostChain(this.renderer);
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(host);
    this.resize();
    this.bindInput();
    const loop = () => {
      if (this.disposed) return;
      this.raf = requestAnimationFrame(loop);
      this.frame();
    };
    loop();
  }

  /** Simulations rejouables de la météo (sol mouillé, neige, chemin du vent) pour la timeline courante. */
  private setupWeather(tl: Timeline) {
    const at = (k: string, t: number, d: number) => { const v = evalTrack(tl.tracks['env.' + k], t); return typeof v === 'number' ? v : d; };
    this.windTheta0 = (hashStr(`${tl.seed}|wind`) % 628) / 100; this.windPhase = (hashStr(`${tl.seed}|gust`) % 628) / 100;
    this.ground = new GroundSim((t) => at('rain', t, 0), (t) => at('snow', t, 0), at('wet', 0, 0), at('snowBase', 0, 0));
    const th0 = this.windTheta0, ph = this.windPhase;
    this.wind = new PathSim((t) => { const b = at('wind', t, 1.5), s = windSpeed(b, 0.2 + 0.3 * Math.min(1, Math.max(0, (b - 1.5) / 16.5)), t, ph), a = windTheta(th0, t); return [Math.cos(a) * s, Math.sin(a) * s]; });
  }

  resize() {
    const w = Math.max(2, this.host.clientWidth), h = Math.max(2, this.host.clientHeight);
    this.w = w; this.h = h;
    // pixel ratio relu à chaque redimensionnement (changement d'écran, zoom du navigateur)
    const pr = Math.min(window.devicePixelRatio || 1, 1.5);
    if (this.renderer.getPixelRatio() !== pr) this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.post?.setSize(w * pr, h * pr);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.editCam.aspect = w / h; this.editCam.updateProjectionMatrix();
    this.look.setSize(w, h, this.renderer.getPixelRatio());
  }

  setMode(m: DisplayMode) { this.mode = m; this.applyMode(); }
  setOptions(o: Partial<StageOptions>) {
    const prevSoft = this.opts.softShadows;
    this.opts = { ...this.opts, ...o };
    const low = this.opts.skyQuality === 'low';
    if (low !== this.skyLow) { this.skyLow = low; for (const m of [this.skyMat, this.skyMat2]) { if (low) m.defines.CLOUD_LOW = ''; else delete m.defines.CLOUD_LOW; m.needsUpdate = true; } }
    if (prevSoft !== this.opts.softShadows) {
      this.renderer.shadowMap.type = this.opts.softShadows ? THREE.PCFShadowMap : THREE.BasicShadowMap;
      this.scene.traverse((ob) => { const m = (ob as THREE.Mesh).material as THREE.Material | undefined; if (m) m.needsUpdate = true; });
    }
    this.applyMode();
  }
  setTime(t: number) { this.t = t; }

  // ─── Modes d'affichage ───────────────────────────────────────
  private get shadowsOn() { return this.mode === 'shadow' || ((this.mode === 'material' || this.mode === 'render') && this.opts.shadows); }
  private get envOn() { return (this.mode === 'material' || this.mode === 'render') && this.opts.envLighting; }
  private get bloomOn() { return this.mode === 'render' && this.opts.bloom; }

  private variant(m: THREE.Mesh): THREE.Material {
    const v = m.userData.mats as MatVariants | undefined;
    if (!v) return m.material as THREE.Material;
    const base = v.render as THREE.MeshStandardMaterial;
    const c = (base.color ?? new THREE.Color(0x888888)).clone();
    switch (this.mode) {
      case 'wire': return (v.wire ??= new THREE.MeshBasicMaterial({ color: c.clone().lerp(new THREE.Color(0xffffff), 0.25), wireframe: true }));
      case 'face': return (v.face ??= new THREE.MeshBasicMaterial({ color: c }));
      case 'shadow': return (v.clay ??= new THREE.MeshStandardMaterial({ color: 0xcdd1d8, roughness: 0.95, metalness: 0 }));
      default: return v.render;
    }
  }

  private applyMode() {
    const m = this.mode;
    this.sky.visible = m === 'material' || m === 'render';
    this.grid.visible = m === 'wire' || m === 'face';
    this.scene.background = m === 'wire' ? new THREE.Color(0x05090d) : m === 'face' ? new THREE.Color(0x0f141b) : m === 'shadow' ? new THREE.Color(0x1b1f26) : null;
    this.renderer.shadowMap.enabled = this.shadowsOn;
    this.sun.castShadow = this.shadowsOn;
    this.refreshPointShadows();
    this.scene.traverse((ob) => {
      const me = ob as THREE.Mesh;
      if (me.isMesh && me.userData.mats) {
        const nm = this.variant(me);
        if (me.material !== nm) me.material = nm;
        const edges = me.userData.edges as THREE.LineSegments | undefined;
        if (edges) edges.visible = m === 'face';
      }
    });
    if (!this.envOn) this.scene.environment = null;
    this.envSig = '';
  }

  // ─── Timeline ────────────────────────────────────────────────
  setTimeline(tl: Timeline) {
    this.tl = tl;
    this.setupWeather(tl);
    this.preview.clear();
    for (const e of this.ents.values()) { this.root.remove(e.group); this.disposeGroup(e.group); if (e.light) this.root.remove(e.light); if (e.target) this.root.remove(e.target); }
    this.ents.clear();
    this.gs = groupStates(tl, this.t);
    for (const def of Object.values(tl.entities)) {
      const flags = { gid: def.group, hidden: def.fixed.hidden === true, locked: def.fixed.locked === true, noShadow: def.fixed.noShadow === true };
      if (def.kind === 'object') {
        const { group, tintMeshes, fixedTint } = this.buildShape(String(def.fixed.shape), String(def.fixed.material), isNum(def.fixed.emissive) ? def.fixed.emissive : undefined);
        if (flags.noShadow) group.traverse((o) => { o.castShadow = false; });
        group.userData.entId = def.id;
        this.root.add(group);
        this.ents.set(def.id, { id: def.id, kind: 'object', group, tintMeshes, fixedTint, createdAt: def.createdAt, live: false, ...flags });
      } else if (def.kind === 'light') {
        const group = new THREE.Group();
        const kind = String(def.fixed.kind);
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }));
        bulb.castShadow = false; bulb.receiveShadow = false;
        group.add(bulb);
        let light: THREE.Light; let target: THREE.Object3D | undefined;
        if (kind === 'spot') { const s = new THREE.SpotLight(0xffffff, 1, 0, 0.6, 0.5, 2); s.castShadow = false; target = s.target; light = s; }
        else if (kind === 'directional') { const d = new THREE.DirectionalLight(0xffffff, 1); target = d.target; light = d; }
        else light = new THREE.PointLight(0xffffff, 1, 0, 2);
        this.root.add(group, light);
        if (target) this.root.add(target);
        this.ents.set(def.id, { id: def.id, kind: 'light', group, light, bulb, target, tintMeshes: [], fixedTint: false, createdAt: def.createdAt, live: false, ...flags });
      }
    }
    this.rankShadowLights();
    this.applyMode();
    this.selIds = this.selWanted.filter((id) => this.known(id));     // un groupe tout juste créé n'existe qu'une fois recompilé
  }

  private shadowRank: string[] = [];
  /** Les N lampes ponctuelles les plus fortes de la timeline (choix figé : pas de recompilation de shaders en lecture). */
  private rankShadowLights() {
    const peaks: [string, number][] = [];
    for (const e of this.ents.values()) {
      if (!(e.light instanceof THREE.PointLight) || e.hidden || e.noShadow) continue;
      let m = 0;
      for (const k of this.tl?.tracks[`${e.id}.intensity`] ?? []) if (isNum(k.v)) m = Math.max(m, k.v);
      peaks.push([e.id, m]);
    }
    this.shadowRank = peaks.sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).map((x) => x[0]);
  }
  private refreshPointShadows() {
    const budget = this.shadowsOn ? this.opts.pointShadows : 0;
    for (const e of this.ents.values()) {
      if (!(e.light instanceof THREE.PointLight)) continue;
      const on = this.shadowRank.indexOf(e.id) >= 0 && this.shadowRank.indexOf(e.id) < budget;
      const sh = e.light.shadow;
      if (sh.mapSize.x !== this.opts.shadowRes) { sh.mapSize.set(this.opts.shadowRes, this.opts.shadowRes); sh.map?.dispose(); sh.map = null; }
      sh.bias = -0.002; sh.normalBias = 0.04; sh.camera.near = 0.2; sh.camera.far = 40;
      e.light.castShadow = on;
    }
  }

  private disposeGroup(g: THREE.Object3D) {
    g.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      const v = m.userData?.mats as MatVariants | undefined;
      if (v) Object.values(v).forEach((x) => (x as THREE.Material | undefined)?.dispose());
      else if (m.material) (m.material as THREE.Material).dispose();
    });
  }

  // ─── Fabrication des formes ──────────────────────────────────
  private bankMat(id: string, hex: string | number[], emissiveOverride?: number): THREE.MeshPhysicalMaterial {
    return makeMaterial(id, hex, emissiveOverride);
  }

  private mesh(geo: THREE.BufferGeometry, mat: THREE.Material, opt: { cast?: boolean; recv?: boolean; edges?: boolean } = {}): THREE.Mesh {
    const me = new THREE.Mesh(geo, mat);
    me.userData.mats = { render: mat } as MatVariants;
    me.castShadow = opt.cast ?? true; me.receiveShadow = opt.recv ?? true;
    if (opt.edges !== false) {
      const e = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 30), new THREE.LineBasicMaterial({ color: 0x0a0d12 }));
      e.visible = false; me.add(e); me.userData.edges = e;
    }
    return me;
  }

  private buildShape(shape: string, matId: string, glow?: number) {
    const g = new THREE.Group();
    const tint: THREE.Mesh[] = [];
    const def = materialDef(matId);
    const body = (geo: THREE.BufferGeometry, y = 0, x = 0, z = 0) => {
      const m = this.mesh(geo, this.bankMat(matId, '#8a95a5', glow));
      m.position.set(x, y, z); g.add(m); tint.push(m); return m;
    };
    const part = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, edges = false) => {
      const m = this.mesh(geo, mat, { edges }); m.position.set(x, y, z); g.add(m); return m;
    };
    const steel = () => this.bankMat('metal', '#59616e');
    switch (shape) {
      case 'sphere': body(new THREE.SphereGeometry(0.5, 32, 20), 0.5); break;
      case 'cylinder': body(new THREE.CylinderGeometry(0.5, 0.5, 1, 32), 0.5); break;
      case 'cone': body(new THREE.ConeGeometry(0.5, 1, 32), 0.5); break;
      case 'torus': { const m = body(new THREE.TorusGeometry(0.4, 0.14, 16, 40), 0.56); m.rotation.y = Math.PI / 5; break; }
      case 'crate': {
        body(new THREE.BoxGeometry(1, 1, 1), 0.5);
        for (const [x, z] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) part(new THREE.BoxGeometry(0.1, 1.04, 0.1), steel(), x, 0.5, z);
        part(new THREE.BoxGeometry(1.04, 0.1, 1.04), steel(), 0, 0.5, 0);
        break;
      }
      case 'character': {
        body(new THREE.CylinderGeometry(0.2, 0.34, 1.15, 20), 0.78);
        part(new THREE.SphereGeometry(0.2, 20, 14), this.bankMat('matte', '#e0b89a'), 0, 1.62, 0);
        part(new THREE.SphereGeometry(0.2, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), this.bankMat('matte', '#1b1b20'), 0, 1.66, 0);
        part(new THREE.BoxGeometry(0.16, 0.2, 0.16), this.bankMat('rubber', '#111'), -0.12, 0.1, 0);
        part(new THREE.BoxGeometry(0.16, 0.2, 0.16), this.bankMat('rubber', '#111'), 0.12, 0.1, 0);
        break;
      }
      case 'building': {
        body(new THREE.BoxGeometry(2.6, 7, 2.6), 3.5);
        part(new THREE.BoxGeometry(2.8, 0.2, 2.8), steel(), 0, 7.1, 0);
        const win = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.34, 0.44), new THREE.MeshBasicMaterial({ color: 0xffffff }), 5 * 11);
        const rr = mulberry32(7); let k = 0; const c = new THREE.Color(); const mt = new THREE.Matrix4();
        for (let r = 0; r < 11; r++) for (let q = 0; q < 5; q++) {
          mt.setPosition(-1.04 + q * 0.52, 0.8 + r * 0.55, 1.31); win.setMatrixAt(k, mt);
          win.setColorAt(k, c.setRGB(rr() < 0.45 ? 1.1 : 0.05, rr() < 0.45 ? 0.9 : 0.06, 0.5 + rr() * 0.3)); k++;
        }
        win.userData.mats = { render: win.material } as MatVariants; g.add(win);
        break;
      }
      case 'lamppost': {
        const pole = this.mesh(new THREE.CylinderGeometry(0.05, 0.08, 3.3, 12), this.bankMat(matId === 'matte' ? 'metal' : matId, '#3b4250', glow));
        pole.position.y = 1.65; g.add(pole); tint.push(pole);
        part(new THREE.BoxGeometry(0.07, 0.07, 0.34), steel(), 0, 3.3, 0.15);
        const b = this.mesh(new THREE.SphereGeometry(0.11, 14, 10), new THREE.MeshStandardMaterial({ color: 0xffe2b0, emissive: 0xffc27a, emissiveIntensity: 3.2 }), { cast: false, recv: false, edges: false });
        b.position.set(0, 3.26, 0.3); g.add(b);
        break;
      }
      case 'sign': {
        part(new THREE.CylinderGeometry(0.04, 0.05, 2.4, 10), steel(), 0, 1.2, 0);
        const p = this.mesh(new THREE.BoxGeometry(1.6, 0.8, 0.08), this.bankMat(matId, '#ff3fa4', glow ?? def.emissive ?? 1.4));
        p.position.set(0, 2.5, 0); g.add(p); tint.push(p);
        break;
      }
      case 'ship': {
        const b = body(new THREE.SphereGeometry(0.5, 24, 14), 0.9); b.scale.set(1.7, 0.36, 0.62);
        for (const s of [-1, 1]) { const w = part(new THREE.BoxGeometry(0.9, 0.04, 0.5), steel(), -0.2, 0.85, s * 0.5); w.rotation.y = -s * 0.4; }
        part(new THREE.SphereGeometry(0.2, 16, 10), this.bankMat('glass', '#7fd8ff'), 0.45, 1.05, 0);
        const e = this.mesh(new THREE.CylinderGeometry(0.1, 0.13, 0.2, 12), new THREE.MeshBasicMaterial({ color: 0x66ccff, toneMapped: false }), { cast: false, edges: false });
        e.rotation.z = Math.PI / 2; e.position.set(-0.88, 0.9, 0); g.add(e);
        break;
      }
      default: body(new THREE.BoxGeometry(1, 1, 1), 0.5);
    }
    g.visible = false;
    return { group: g, tintMeshes: tint, fixedTint: !!def.fixed };
  }

  // ─── Décors ──────────────────────────────────────────────────
  private buildDecor(preset: string) {
    this.decor.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); });
    this.decor.clear();
    this.groundMats = []; this.canopies = []; this.terrain = null;
    this.leafMat.color.set(0x3f7a2c);
    const rr = mulberry32(31);
    const ground = (color: number, size = 160, seasonal = 0) => {
      const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.9, metalness: 0.0 });
      mat.userData.base = mat.color.clone(); mat.userData.seasonal = seasonal;
      this.groundMats.push(mat); patchWeather(mat, ['sf-street', 'plaza', 'studio'].includes(preset) ? 'flat' : 'soil');
      const m = this.mesh(new THREE.PlaneGeometry(size, size), mat, { cast: false, edges: false });
      m.rotation.x = -Math.PI / 2; this.decor.add(m); return m;
    };
    const box = (w: number, h: number, d: number, x: number, y: number, z: number, color: number, rough = 0.9) => {
      const m = this.mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0.1 }), { edges: false });
      if (h <= 0.5 && y < 1 && w * d > 20) patchWeather(m.material as THREE.Material, 'flat');      // trottoirs et estrades basses : du sol
      m.position.set(x, y, z); this.decor.add(m); return m;
    };
    const windows = (w: number, h: number, x: number, y0: number, z: number, density: number) => {
      const cols = Math.floor(w / 0.9), rows = Math.floor(h / 1.1);
      const inst = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.5, 0.65), new THREE.MeshBasicMaterial({ color: 0xffffff }), cols * rows);
      const mt = new THREE.Matrix4(), c = new THREE.Color(); let k = 0;
      for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) {
        mt.setPosition(x - w / 2 + 0.6 + q * 0.9, y0 + 1 + r * 1.1, z); inst.setMatrixAt(k, mt);
        const lit = rr() < density; const warm = rr() < 0.6;
        inst.setColorAt(k, lit ? (warm ? c.setRGB(1.3, 0.85, 0.4) : c.setRGB(0.35, 0.8, 1.2)) : c.setRGB(0.03, 0.04, 0.06)); k++;
      }
      inst.userData.mats = { render: inst.material } as MatVariants; this.decor.add(inst);
    };
    if (preset === 'sf-street') {
      ground(0x1b1e24);
      box(120, 0.12, 9.8, 0, 0.06, -7.1, 0x2a2e36, 0.8);          // trottoir
      let x = -46;
      while (x < 46) {
        const w = 5 + rr() * 4, h = 10 + rr() * 16;
        box(w, h, 7, x + w / 2, h / 2, -15.5, 0x1d2230 + ((rr() * 6) | 0) * 0x010101);
        windows(w, h - 2, x + w / 2, 0.5, -11.98, 0.45);
        if (rr() < 0.4) { const neon = this.mesh(new THREE.BoxGeometry(0.15, 2 + rr() * 3, 0.15), new THREE.MeshStandardMaterial({ color: 0x000000, emissive: rr() < 0.5 ? 0xff3fa4 : 0x35e0ff, emissiveIntensity: 3 }), { cast: false, edges: false }); neon.position.set(x + w - 0.3, 5 + rr() * 6, -11.8); this.decor.add(neon); }
        x += w + 0.6;
      }
      for (const s of [-1, 1]) for (let z = -2; z < 14; z += 8) {
        const h = 14 + rr() * 8; box(6, h, 7, s * 22, h / 2, z, 0x1b2029);
        windows(7, h - 2, s * 22 - s * 3.02, 0.5, z + 3.6, 0.4);
      }
    } else if (preset === 'plaza') {
      ground(0x6b6f76);
      for (let i = -12; i <= 12; i += 2) { box(0.04, 0.02, 60, i * 2, 0.01, 0, 0x4d5057); box(60, 0.02, 0.04, 0, 0.012, i * 2, 0x4d5057); }
      for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; const c = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.5, 6, 20), new THREE.MeshStandardMaterial({ color: 0xb8bcc4, roughness: 0.7 })); c.position.set(Math.cos(a) * 11, 3, Math.sin(a) * 11 - 3); c.castShadow = c.receiveShadow = true; c.userData.mats = { render: c.material } as MatVariants; this.decor.add(c); }
      box(40, 0.4, 14, 0, 0.2, -14, 0x8a8e96); box(34, 0.4, 10, 0, 0.6, -14, 0x9a9ea6);
    } else if (preset === 'desert') {
      const mat = new THREE.MeshStandardMaterial({ color: 0xc9a46a, roughness: 1 });
      mat.userData.base = mat.color.clone(); mat.userData.seasonal = 0;
      this.groundMats.push(mat); patchWeather(mat, 'ground');
      const geo = new THREE.PlaneGeometry(220, 220, 120, 120);
      const p = geo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); const d = Math.hypot(x, y); p.setZ(i, (Math.sin(x * 0.07) * Math.cos(y * 0.05) * 2.2 + Math.sin(x * 0.19 + y * 0.11) * 0.35) * Math.min(1, d / 18)); }
      geo.computeVertexNormals();
      const g = this.mesh(geo, mat, { cast: false, edges: false }); g.rotation.x = -Math.PI / 2; this.decor.add(g);
      for (let i = 0; i < 14; i++) { const r = this.mesh(new THREE.DodecahedronGeometry(0.6 + rr() * 1.2, 0), new THREE.MeshStandardMaterial({ color: 0x7a5f44, roughness: 1 }), { edges: false }); r.position.set((rr() - 0.5) * 70, 0.4, -8 - rr() * 40); r.scale.y = 0.7; this.decor.add(r); }
    } else if (preset === 'studio') {
      ground(0x808791, 100);
      const wall = this.mesh(new THREE.PlaneGeometry(100, 40), new THREE.MeshStandardMaterial({ color: 0x9aa1ab, roughness: 1 }), { cast: false, edges: false });
      wall.position.set(0, 20, -16); this.decor.add(wall);
    } else {
      const kit: DecorKit = { root: this.decor, mesh: (g, m, o) => this.mesh(g, m, o), ground, box, leafMat: this.leafMat, canopies: this.canopies, terrain: null, setTerrain: (t) => { this.terrain = t; patchWeather(t.mesh.material as THREE.Material, 'ground'); } };
      if (!buildExtraDecor(preset, kit)) ground(0x808791, 100);
    }
    this.leafSig = ''; this.groundSig = '';
    this.applyMode();
  }

  // ─── Rendu ───────────────────────────────────────────────────
  private frame() {
    const t0 = performance.now();
    this.apply();
    const cam = this.cam;
    this.renderMirror(cam);
    this.post.render(this.scene, cam, this.look.pass);
    this.drawOverlay(cam);
    const dt = performance.now() - t0;
    this.fps = this.fps * 0.9 + (1000 / Math.max(1, dt)) * 0.1;
    this.onFrame?.(dt);
  }

  /** Matériaux nouveaux : météo greffée une seule fois. Recense aussi les sols (à cacher dans le miroir). */
  private weatherMaterials() {
    this.wxHide = [this.rainFx.mesh, this.snowFx.mesh, this.debrisFx.mesh, this.bolt.mesh, this.grid]; this.wxFlat = false;
    this.scene.traverse((o) => {
      const me = o as THREE.Mesh; if (!me.isMesh) return;
      const m = ((me.userData.mats as MatVariants | undefined)?.render ?? me.material) as THREE.Material;
      if (Array.isArray(m)) return;
      patchWeather(m, 'object');
      if (m.userData.wx === 'flat' || m.userData.wx === 'soil') { this.wxHide.push(me); this.wxFlat = true; } else if (m.userData.wx === 'ground') this.wxHide.push(me);
    });
  }
  /** Reflets du sol mouillé : seulement s'il y a de l'eau, un sol plan, et si l'option et la qualité le permettent. */
  private renderMirror(cam: THREE.PerspectiveCamera) {
    this.weatherMaterials();
    const on = this.opts.wetReflections && this.opts.skyQuality !== 'low' && (this.mode === 'render' || this.mode === 'material') && WXU.uWxWet.value > 0.02 && this.wxFlat && cam.position.y > 0.05;
    WXU.uWxReflOn.value = on ? 1 : 0;
    if (on) { const pr = this.renderer.getPixelRatio(); this.mirror.render(this.renderer, this.scene, cam, this.w * pr, this.h * pr, this.wxHide); }
  }

  private apply() {
    const tl = this.tl, t = this.t;
    const ev = (k: string) => evalTrack(tl?.tracks['env.' + k], t);
    const preset = String(ev('preset') ?? 'studio');
    if (preset !== this.decorKey) { this.decorKey = preset; this.buildDecor(preset); }
    const dflt = TIME_PRESETS.day, wd = WEATHER_PRESETS.clear;
    const top = col(ev('skyTop'), dflt.skyTop as number[]), bot = col(ev('skyBottom'), dflt.skyBottom as number[]);
    const sunCol = col(ev('sunColor'), dflt.sunColor as number[]);
    const elev = num(ev('sun'), 50) * Math.PI / 180, az = num(ev('sunAz'), 140) * Math.PI / 180;
    const dir = new THREE.Vector3(Math.cos(elev) * Math.sin(az), Math.sin(elev), Math.cos(elev) * Math.cos(az)).normalize();
    let sunInt = num(ev('sunInt'), 3), amb = num(ev('ambient'), 0.6);
    const fog = num(ev('fog'), wd.fog), rain = num(ev('rain'), 0), wetT = num(ev('wet'), 0);
    const cloud = num(ev('cloud'), 0.1), snow = num(ev('snow'), 0), storm = num(ev('storm'), 0), snowBase = num(ev('snowBase'), 0);
    const leaf = num(ev('leaf'), 1), foliage = col(ev('foliage'), [0.2, 0.5, 0.17]), gTint = col(ev('groundTint'), [0.3, 0.46, 0.18]);
    const gs = this.ground?.at(t) ?? { wet: 0, cover: 0 };
    const wet = Math.max(gs.wet, wetT);
    const cover = Math.max(Math.min(1, snowBase + snow * 0.6), gs.cover);
    const L = storm > 0.05 && tl ? lightning(tl.seed, t) : { f: 0, k: -1 };
    const flash = L.f * Math.min(1, storm);
    const indoor = preset === 'interior';
    sunInt *= num(ev('sunMul'), 1) * (1 - 0.6 * cloud);
    // ciel : grisaille selon la couverture nuageuse, assombri par l'orage, éclairé par les éclairs
    const grey = (c: number[]) => { const l = (c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11) * 0.85; const k = cloud * 0.7, d = 1 - 0.35 * storm; return c.map((x) => Math.min(1.5, (x + (l - x) * k) * d + flash * 0.55)); };
    const topG = grey(top), botG = grey(bot);
    const exposure = num(ev('exposure'), 1);
    let sunC = sunCol;
    if (this.mode === 'shadow') { sunInt = Math.max(sunInt, 3.2); amb = 0.18; sunC = [1, 1, 1]; }
    if (this.mode === 'wire' || this.mode === 'face') { amb = 1; }

    // ciel (Rayleigh + Mie, soleil, lune, étoiles, plafond nuageux) : uniformes partagés par le ciel visible et celui du PMREM
    const night = num(ev('night'), 0), sAz = num(ev('sunAz'), 140);
    const sElev = skyElevation(num(ev('sun'), 50), night);
    const sdir = dirOf(sElev, sAz), sk = skyColors(sElev, cloud);
    const lin = (c: number[]) => { const q = new THREE.Color(); q.setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace); return [q.r, q.g, q.b] as [number, number, number]; };
    const hz = fogColor(lin(botG), sdir, sElev, cloud, storm, rain, snow, flash);
    const U = this.skyU;
    srgb(U.uTop.value, topG); srgb(U.uBottom.value, botG);
    U.uSunDir.value.set(sdir[0], sdir[1], sdir[2]); U.uSunCol.value.setRGB(sk.sun[0], sk.sun[1], sk.sun[2]); U.uSkyAmb.value.setRGB(sk.amb[0], sk.amb[1], sk.amb[2]);
    U.uHorizon.value.setRGB(hz[0], hz[1], hz[2]);
    U.uDay.value = sk.day; U.uDusk.value = sk.dusk; U.uCloud.value = cloud; U.uAtmoK.value = ATMO_K * (1 - 0.2 * cloud);
    U.uFlash.value = flash; U.uTime.value = t; U.uStars.value = (1 - sk.day) * (1 - Math.min(1, fog * 8));
    if (night > 0.5) U.uMoonDir.value.copy(dir); else { const md = dirOf(30, sAz + 170); U.uMoonDir.value.set(md[0], md[1], md[2]); }
    U.uMoonI.value = (0.3 + 0.7 * night) * (1 - 0.7 * sk.day); U.uMoonPh.value = moonPhase(num(ev('doy'), 0.55));
    const wp = this.wind?.at(t) ?? [0, 0];
    U.uCloudOff.value.set(wp[0] * 0.0016 + 0.0012 * t, wp[1] * 0.0016 + 0.0005 * t);
    // le ciel suit la caméra rendue (plan ou édition)
    this.sky.position.copy(this.cam.position);

    srgb(this.sun.color, sunC); this.sun.intensity = sunInt;
    this.sun.position.copy(dir).multiplyScalar(60); this.sun.target.position.set(0, 0, 0);
    srgb(this.hemi.color, top); srgb(this.hemi.groundColor, [bot[0] * 0.3, bot[1] * 0.3, bot[2] * 0.3]);
    this.hemi.intensity = amb * (this.envOn ? 0.55 : 1.15) + flash * 5;
    this.renderer.toneMappingExposure = (this.mode === 'wire' || this.mode === 'face') ? 1 : exposure;

    const fogOn = this.mode === 'render' || this.mode === 'material';
    if (fogOn && fog > 0.0005) {
      if (!(this.scene.fog instanceof THREE.FogExp2)) this.scene.fog = new THREE.FogExp2(0x000000, 0.01);
      this.scene.fog.color.setRGB(hz[0], hz[1], hz[2]); (this.scene.fog as THREE.FogExp2).density = fog;
    } else this.scene.fog = null;
    // précipitations : chaque goutte reste fixe dans le monde, le volume suit la caméra ; le décalage vient du chemin du vent (fonction de t)
    const wxOn = this.mode === 'render' && !indoor;
    const wBase = num(ev('wind'), 1.5), wspd = windSpeed(wBase, 0.2 + 0.3 * Math.min(1, Math.max(0, (wBase - 1.5) / 16.5)), t, this.windPhase);
    const th = windTheta(this.windTheta0, t), wvx = Math.cos(th) * wspd, wvz = Math.sin(th) * wspd;
    const fwd = this.cam.getWorldDirection(new THREE.Vector3());
    const camVel = new THREE.Vector3();
    if (this.viewMode === 'plan' && tl) { const p0 = col(evalTrack(tl.tracks['cam.pos'], Math.max(0, t - 0.05)), [0, 1.7, 9]), p1 = col(evalTrack(tl.tracks['cam.pos'], t), [0, 1.7, 9]); camVel.set((p1[0] - p0[0]) / 0.05, (p1[1] - p0[1]) / 0.05, (p1[2] - p0[2]) / 0.05); if (t < 0.05) camVel.set(0, 0, 0); }
    const proj = (this.h * this.renderer.getPixelRatio()) / (2 * Math.tan(this.cam.fov * Math.PI / 360));
    const qs = PRECIP_SCALE[this.opts.skyQuality];
    const mk = (fx: Precip, ky: number, kw: number, turb: number, amt: number) => {
      const c = this.cam.position.clone().addScaledVector(fwd, fx.box.z * 0.3);
      const offs = [0, 1, 2, 3].map((k) => { const sp = 0.82 + 0.12 * k; return new THREE.Vector3(wp[0] * kw * sp, ky * sp * t, wp[1] * kw * sp); });
      updatePrecip(fx, amt, qs, new THREE.Vector3(wvx * kw, ky, wvz * kw), turb, c, offs, camVel, t, proj, fog);
      if (!wxOn) fx.mesh.visible = false;
    };
    this.flashU.value = flash;
    mk(this.rainFx, -17, 0.9, 0, rain * 0.72);
    this.snowFx.uni.uColA.value.set('#d4dcec').multiplyScalar(0.45 * (1 + 1.4 * sk.day));
    mk(this.snowFx, -1.6, 0.85, 0.7 + wspd * 0.06, snow * 0.62);
    const debris = debrisAmount(wspd, rain, snow);
    mk(this.debrisFx, -0.4, 1, 1.6, debris);
    // surfaces : mouillées ou enneigées (jamais à l'intérieur)
    const R = Math.min(1, rain * 0.72);
    WXU.uWxWet.value = indoor ? 0 : wet * (1 - cover); WXU.uWxSnow.value = indoor ? 0 : cover * cover * (3 - 2 * cover);
    WXU.uWxRain.value = wxOn ? R : 0; WXU.uWxTime.value = t; WXU.uWxFog.value.setRGB(hz[0], hz[1], hz[2]);
    // écran : gouttes sur l'objectif (vue du plan seulement), nappes de pluie, éclair
    const side = new THREE.Vector3(1, 0, 0).applyQuaternion(this.cam.quaternion), across = wvx * side.x + wvz * side.z;
    this.post.weather = wxOn && (rain > 0.05 || flash > 0.01) ? {
      lens: this.opts.lensDrops && this.viewMode === 'plan' ? lensAmount(R) : 0, sheet: R, slant: sheetSlant(across, camVel.dot(side)), flash,
      dropT: 0.1 * t + Math.hypot(wp[0], wp[1]) * 0.01, dropSlant: Math.max(-0.8, Math.min(0.8, across * 0.03)), time: t, light: 0.55 + 0.45 * sk.day
    } : null;
    // éclair : tracé déterministe (graine, indice), reconstruit seulement quand l'indice change
    if (L.k !== this.boltK && L.k >= 0 && tl) {
      this.boltK = L.k;
      const ts = strikeAt(tl.seed, L.k), cs = col(evalTrack(tl.tracks['cam.pos'], ts), [0, 1.7, 9]), ls = cameraLook(tl, ts);
      const b = boltStrike(tl.seed, L.k, [cs[0], cs[1], cs[2]], [ls[0] - cs[0], ls[2] - cs[2]]);
      for (const [name, arr] of [['position', b.pos], ['aDir', b.dir], ['aQ', b.q]] as const) { const at = this.bolt.g.attributes[name] as THREE.BufferAttribute; (at.array as Float32Array).set(arr); at.needsUpdate = true; }
      this.bolt.g.setDrawRange(0, b.verts); this.boltShown = b.shown;
    }
    this.bolt.mat.uniforms.uI.value = flash; this.bolt.mat.uniforms.uFogDensity.value = fog;
    this.bolt.mesh.visible = wxOn && this.boltShown && flash > 0.05 && L.k >= 0;
    // saison : feuillage et sol
    const lsig = [leaf, ...foliage].map((x) => Math.round(x * 100)).join(',');
    if (lsig !== this.leafSig) {
      this.leafSig = lsig; srgb(this.leafMat.color, foliage);
      for (const c of this.canopies) { const s0 = c.userData.s0 as THREE.Vector3; c.visible = leaf > 0.04; c.scale.copy(s0).multiplyScalar(0.15 + 0.85 * leaf); }
    }
    const gsig = [...gTint].map((x) => Math.round(x * 100)).join(',');
    if (gsig !== this.groundSig) {
      this.groundSig = gsig;
      for (const m of this.groundMats) {
        const base = m.userData.base as THREE.Color; const sea = (m.userData.seasonal as number) ?? 0;
        const tint = new THREE.Color().setRGB(gTint[0], gTint[1], gTint[2], THREE.SRGBColorSpace);
        m.color.copy(base).lerp(tint, sea);
      }
    }

    // éclairage d'environnement (PMREM) depuis le ciel, mis à jour avec parcimonie
    if (this.envOn) {
      const sig = [...top, ...bot, dir.x, dir.y, dir.z, sunInt, wet, cloud, night].map((x) => Math.round(x * 12)).join(',');
      const now = performance.now();
      if (sig !== this.envSig && now - this.envAt > 220) {
        this.envSig = sig; this.envAt = now;
        const rt = this.pmrem.fromScene(this.skyScene, 0, 0.1, 200);
        this.envRT?.dispose(); this.envRT = rt; this.scene.environment = rt.texture;
        this.scene.environmentIntensity = 0.9;
      }
    }

    // caméra
    const cp = col(evalTrack(tl?.tracks['cam.pos'], t), [0, 1.7, 9]);
    const cl = cameraLook(tl, t);
    this.camera.position.set(cp[0], cp[1], cp[2]);
    this.camera.lookAt(cl[0], cl[1], cl[2]);
    const fov = num(evalTrack(tl?.tracks['cam.fov'], t), 38);
    if (Math.abs(this.camera.fov - fov) > 1e-3) { this.camera.fov = fov; this.camera.updateProjectionMatrix(); }

    this.updateEditCam();
    // ambiance de rendu : fondu entre deux looks (pistes compilées), appliquée dans le cadre du viewport
    const lf = String(evalTrack(tl?.tracks['cam.ambianceFrom'], t) ?? 'neutre'), lt = String(evalTrack(tl?.tracks['cam.ambiance'], t) ?? 'neutre');
    const lm = num(evalTrack(tl?.tracks['cam.ambianceMix'], t), 1);
    const lookOn = (this.viewMode === 'plan' || this.lookInEdit) && (this.mode === 'render' || this.mode === 'material') && (lf !== 'neutre' || lt !== 'neutre');
    this.look.pass.enabled = lookOn;
    let lookBloom = 0;
    if (lookOn) { const lp = blendLooks(lf, lt, lm, this.w / this.h); this.look.set(lp, t); lookBloom = lp.bloom; }
    this.post.bloom = this.bloomOn;
    this.post.strength = (0.28 + wet * 0.12) * (1 + lookBloom * 0.8);

    // groupes : une transformation monde par groupe et par image ; un groupe en cours de glisser impose son pivot et sa rotation
    this.gs = tl ? groupStates(tl, t, this.preview) : new Map();
    // entités
    for (const e of this.ents.values()) {
      const tr = (p: string) => evalTrack(tl?.tracks[`${e.id}.${p}`], t);
      const pv = this.preview.get(e.id), up = e.gid ? this.gs.get(e.gid) : undefined;     // l'aperçu d'un geste est déjà en coordonnées monde
      if (e.kind === 'object') {
        const s = tr('scale');
        const p = pv?.pos ?? tr('pos'), r = pv?.rot ?? tr('rot'), c = tr('color');
        e.group.visible = !e.hidden && isNum(s) && isVec(p) && s > 0.001;
        e.live = e.group.visible;
        if (!e.group.visible) continue;
        e.group.position.set(...(p as [number, number, number]));
        if (isVec(r)) e.group.rotation.set(r[0] * Math.PI / 180, r[1] * Math.PI / 180, r[2] * Math.PI / 180, 'YXZ');
        e.group.scale.setScalar((s as number) * (up?.sim.s ?? 1));
        if (up && !pv) { this.toWorld(e.group.position, up); e.group.quaternion.premultiply(this.gq.set(...up.sim.q)); }
        if (isVec(c) && !e.fixedTint) for (const m of e.tintMeshes) this.tint(m, c);
      } else {
        const inten = num(tr('intensity'), 0) * (up?.dim ?? 1), p = pv?.pos ?? tr('pos'), c = col(tr('color'), [1, 0.8, 0.5]), a = pv?.aim ?? tr('aim');
        const l = e.light!;
        const live = !e.hidden && isVec(p) && t >= e.createdAt - 1e-6;
        l.visible = live; e.live = live;
        if (!live) { e.group.visible = false; continue; }
        const pp = p as number[];
        l.position.set(pp[0], pp[1], pp[2]); if (up && !pv) this.toWorld(l.position, up); e.group.position.copy(l.position);
        srgb(l.color, this.mode === 'shadow' ? [1, 1, 1] : c);
        const k = l instanceof THREE.SpotLight ? SPOT_SCALE : l instanceof THREE.DirectionalLight ? 1 : LIGHT_SCALE;
        l.intensity = inten * k;
        if (e.target && isVec(a)) { e.target.position.set(a[0], a[1], a[2]); if (up && !pv) this.toWorld(e.target.position, up); }
        e.group.visible = this.mode !== 'wire' && inten > 0.05;
        const bm = e.bulb!.material as THREE.MeshBasicMaterial;
        srgb(bm.color, c); bm.color.multiplyScalar(Math.min(3, 0.5 + inten * 0.25));
        e.bulb!.scale.setScalar(0.5 + Math.min(1, inten / 8) * 0.4);
      }
    }
  }
  private gq = new THREE.Quaternion();
  /** Point du repère d'un groupe → monde (sur place). */
  private toWorld(v: THREE.Vector3, g: GroupState) { v.applyQuaternion(this.gq.set(...g.sim.q)).multiplyScalar(g.sim.s); v.x += g.sim.p[0]; v.y += g.sim.p[1]; v.z += g.sim.p[2]; }

  private tint(m: THREE.Mesh, c: number[]) {
    const v = m.userData.mats as MatVariants;
    for (const key of ['render', 'wire', 'face'] as const) {
      const mat = v[key] as THREE.MeshStandardMaterial | THREE.MeshBasicMaterial | undefined;
      if (!mat) continue;
      srgb(mat.color, c);
      const k = (v.render.userData as { emitK?: number }).emitK;
      if (key === 'render' && k) { (mat as THREE.MeshStandardMaterial).emissive.copy(mat.color); (mat as THREE.MeshStandardMaterial).emissiveIntensity = k; }
    }
  }

  // ─── Caméra d'édition ────────────────────────────────────────
  private updateEditCam() {
    const o = this.orbit, c = Math.cos(o.pitch);
    this.editCam.position.set(o.target[0] + o.dist * Math.sin(o.yaw) * c, o.target[1] + o.dist * Math.sin(o.pitch), o.target[2] + o.dist * Math.cos(o.yaw) * c);
    this.editCam.lookAt(o.target[0], o.target[1], o.target[2]);
    this.editCam.updateMatrixWorld();
    if (Math.abs(this.editCam.fov - o.fov) > 1e-3) { this.editCam.fov = o.fov; this.editCam.updateProjectionMatrix(); }
  }
  /** Reprend la pose de la caméra du plan comme point de départ de l'orbite. */
  editFromPlan() {
    const cp = this.camera.position;
    const look = cameraLook(this.tl, this.t);
    const t = new THREE.Vector3(look[0], look[1], look[2]);
    const off = cp.clone().sub(t); let d = off.length();
    if (d < 1) { t.copy(cp).addScaledVector(this.camera.getWorldDirection(new THREE.Vector3()), 8); off.copy(cp).sub(t); d = off.length(); }
    this.orbit = { target: [t.x, t.y, t.z], dist: d, yaw: Math.atan2(off.x, off.z), pitch: Math.asin(Math.max(-1, Math.min(1, off.y / d))), fov: this.camera.fov };
    this.editReady = true; this.onEditCam?.(this.getEditState());
  }
  setEditState(st: EditCamState | null) { if (st) { this.orbit = { ...st, target: [...st.target] as [number, number, number] }; this.editReady = true; } }
  getEditState(): EditCamState { return { ...this.orbit, target: [...this.orbit.target] as [number, number, number] }; }
  setLookInEdit(on: boolean) { this.lookInEdit = on; }
  setViewMode(m: ViewMode) {
    if (m === 'edit' && !this.editReady) this.editFromPlan();
    this.viewMode = m;
    this.host.dataset.view = m;
  }
  /** Pose de la caméra d'édition (pour caler la caméra du plan). */
  editPose() { this.updateEditCam(); const o = this.orbit; return { pos: this.editCam.position.toArray() as [number, number, number], look: [...o.target] as [number, number, number], fov: o.fov }; }
  /** Recentre la vue d'édition sur des entités (touche F). */
  focus(ids: string[]) {
    const b = new THREE.Box3();
    for (const id of ids) b.union(this.boxOfId(id));
    if (b.isEmpty()) return false;
    const c = b.getCenter(new THREE.Vector3()), r = b.getSize(new THREE.Vector3()).length() / 2;
    this.orbit.target = [c.x, c.y, c.z];
    this.orbit.dist = Math.max(3, ((r + 0.5) / Math.sin((this.orbit.fov * Math.PI) / 360)) * 0.9);
    this.onEditCam?.(this.getEditState());
    return true;
  }

  // ─── Sélection et gizmo ──────────────────────────────────────
  /** Entité affichable ou groupe de la timeline courante. */
  private known(id: string) { return this.ents.has(id) || this.tl?.entities[id]?.kind === 'group'; }
  setSelection(ids: string[]) { this.selWanted = [...ids]; this.selIds = ids.filter((i) => this.known(i)); }
  private selWanted: string[] = [];
  /** Boîte englobante d'une entité visible, ou de tout le contenu visible d'un groupe (vide sinon). */
  private boxOfId(id: string): THREE.Box3 {
    const e = this.ents.get(id); if (e) return e.live ? this.boxOf(e) : new THREE.Box3();
    const b = new THREE.Box3(); if (this.tl) for (const x of this.ents.values()) if (x.live && coveredBy(this.tl, x.id, [id])) b.union(this.boxOf(x));
    return b;
  }
  setGizmo(mode: GizmoMode, space: GizmoSpace, snap: Snap) { this.gMode = mode; this.gSpace = space; this.gizmo.snap = snap; }
  private boxOf(e: Ent): THREE.Box3 {
    if (e.kind === 'light') return new THREE.Box3().setFromCenterAndSize(e.group.position, new THREE.Vector3(0.5, 0.5, 0.5));
    return new THREE.Box3().setFromObject(e.group);
  }
  private outlines: THREE.LineSegments[] = [];
  private outlineAt(i: number) {
    if (!this.outlines[i]) {
      const l = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicMaterial({ color: 0x7dfcff, depthTest: false, transparent: true, opacity: 0.95, toneMapped: false }));
      l.renderOrder = 998; this.outlines[i] = l; this.selGroup.add(l);
    }
    return this.outlines[i];
  }
  private drawOverlay(cam: THREE.PerspectiveCamera) {
    if (!this.overlay.children.length) this.overlay.add(this.selGroup, this.gizmo.group);
    // le contenu d'un groupe sélectionné n'est pas entouré une seconde fois : le cadre du groupe suffit
    const live = this.selIds.filter((id) => !this.tl || !coveredBy(this.tl, id, this.selIds)).map((id) => ({ id, box: this.boxOfId(id) })).filter((x) => !x.box.isEmpty());
    this.outlines.forEach((l) => (l.visible = false));
    live.forEach((x, i) => {
      const l = this.outlineAt(i), grp = !this.ents.has(x.id); const sz = x.box.getSize(new THREE.Vector3()).addScalar(grp ? 0.24 : 0.08);
      (l.material as THREE.LineBasicMaterial).color.setHex(grp ? 0xffd166 : 0x7dfcff);
      l.visible = true; x.box.getCenter(l.position); l.scale.copy(sz);
    });
    // gizmo : pivot au centre de la sélection (pivot du groupe pour un groupe), repère local = premier élément ; rien si tout est verrouillé
    const free = this.selIds.filter((id) => this.known(id) && !this.lockedId(id) && !(this.tl && coveredBy(this.tl, id, this.selIds)) && (this.ents.get(id)?.live ?? true));
    if (free.length && this.gMode !== 'select') {
      const at = (id: string) => { const e = this.ents.get(id); return e ? e.group.position : new THREE.Vector3(...(this.gs.get(id)?.pivot ?? [0, 0, 0])); };
      const c = new THREE.Vector3(); free.forEach((id) => c.add(at(id))); c.multiplyScalar(1 / free.length);
      const first = this.ents.get(free[0]), gq = this.gs.get(free[0])?.sim.q;
      this.gizmo.place(this.gMode, this.gSpace, [c.x, c.y, c.z], first ? (first.kind === 'object' ? first.group.quaternion : null) : gq ? new THREE.Quaternion(...gq) : null);
    } else if (!this.gizmo.dragging) this.gizmo.place('select', 'world', null, null);
    this.gizmo.update(cam, this.h);
    const ac = this.renderer.autoClear;
    this.renderer.autoClear = false; this.renderer.clearDepth();
    this.renderer.render(this.overlay, cam);
    this.renderer.autoClear = ac;
  }
  /** Verrouillé (l'entité ou le groupe, directement ou par un groupe parent) : ni clic, ni gizmo. */
  private lockedId(id: string): boolean { return this.tl?.entities[id]?.fixed.locked === true; }
  /** Position écran (px CSS dans le canvas) du centre d'une entité ou d'un groupe, ou null si hors champ. */
  screenOf(id: string): { x: number; y: number } | null {
    const box = this.boxOfId(id); if (box.isEmpty()) return null;
    this.cam.updateMatrixWorld();
    const v = box.getCenter(new THREE.Vector3()).project(this.cam);
    if (v.z > 1 || v.z < -1) return null;
    return { x: ((v.x + 1) / 2) * this.w, y: ((1 - v.y) / 2) * this.h };
  }
  /** Position écran du pivot du gizmo et de ses poignées (diagnostic / tests scriptés). */
  gizmoScreen(handle: string): { x: number; y: number } | null { return this.gizmo.screenOf(handle, this.cam, this.w, this.h); }
  private ndc(ev: { clientX: number; clientY: number }) {
    const r = this.renderer.domElement.getBoundingClientRect();
    return new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
  }
  private visibleChain(o: THREE.Object3D) { for (let p: THREE.Object3D | null = o; p; p = p.parent) if (!p.visible) return false; return true; }
  /** Entité sous le pointeur : maillages des objets, proximité du rayon pour les lampes. */
  pickAt(ndc: THREE.Vector2): string | null {
    const cam = this.cam; cam.updateMatrixWorld(); this.ray.setFromCamera(ndc, cam);
    let best: string | null = null, bd = Infinity;
    const objs = [...this.ents.values()].filter((e) => e.kind === 'object' && e.live && !e.locked).map((e) => e.group);
    for (const h of this.ray.intersectObjects(objs, true)) {
      if (!this.visibleChain(h.object) || (h.object as THREE.Line).isLine) continue;
      let o: THREE.Object3D | null = h.object; while (o && !o.userData.entId) o = o.parent;
      if (o) { bd = h.distance; best = o.userData.entId as string; }
      break;
    }
    for (const e of this.ents.values()) {
      if (e.kind !== 'light' || !e.live || e.locked) continue;
      const p = e.group.position, d = p.distanceTo(cam.position);
      if (this.ray.ray.distanceToPoint(p) < Math.max(0.35, d * 0.025) && d - 0.5 < bd) { bd = d - 0.5; best = e.id; }
    }
    return best;
  }
  private rectIds(r: RectPx): string[] {
    const out: string[] = [];
    for (const e of this.ents.values()) { const s = e.locked ? null : this.screenOf(e.id); if (s && s.x >= Math.min(r.x0, r.x1) && s.x <= Math.max(r.x0, r.x1) && s.y >= Math.min(r.y0, r.y1) && s.y <= Math.max(r.y0, r.y1)) out.push(e.id); }
    return out;
  }
  private bindInput() {
    const el = this.renderer.domElement;
    el.style.touchAction = 'none';
    const local = (ev: PointerEvent) => { const r = el.getBoundingClientRect(); return { x: ev.clientX - r.left, y: ev.clientY - r.top }; };
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('pointerdown', (ev) => {
      el.setPointerCapture(ev.pointerId);
      const p = local(ev);
      this.cam.updateMatrixWorld();
      if (ev.button === 0) {
        const hd = this.selIds.length && this.tl ? this.gizmo.pick(this.ndc(ev), this.cam) : null;
        if (hd && this.tl) {
          const base = entityStates(this.tl, this.t, this.selIds.filter((id) => !this.lockedId(id)));
          if (base.length && this.gizmo.begin(hd, this.ndc(ev), this.cam, base.length)) { this.gBase = base; this.gLast = null; return; }
        }
        this.press = { x: p.x, y: p.y, shift: ev.shiftKey, rect: false };
      } else if (ev.button === 2 || ev.button === 1) {
        ev.preventDefault();
        if (this.viewMode !== 'edit') { this.onNeedEdit?.(); this.setViewMode('edit'); }
        this.camDrag = { x: p.x, y: p.y, pan: ev.button === 1 || ev.shiftKey };
      }
    });
    el.addEventListener('pointermove', (ev) => {
      const p = local(ev);
      if (this.gBase) {
        const g = this.gizmo.move(this.ndc(ev), this.cam);
        if (g) {
          this.gLast = g;
          this.preview.clear();
          for (const s of transformStates(this.gBase, g)) this.preview.set(s.id, { pos: s.pos, rot: s.rot, aim: s.aim });
          this.gizmo.follow(g.kind === 'move' ? g.delta : [0, 0, 0]);
        }
        return;
      }
      if (this.press) {
        if (!this.press.rect && Math.hypot(p.x - this.press.x, p.y - this.press.y) > 5) this.press.rect = true;
        if (this.press.rect) this.onRect?.({ x0: this.press.x, y0: this.press.y, x1: p.x, y1: p.y }, null, this.press.shift);
        return;
      }
      if (this.camDrag) {
        const dx = p.x - this.camDrag.x, dy = p.y - this.camDrag.y; this.camDrag.x = p.x; this.camDrag.y = p.y;
        const o = this.orbit;
        if (this.camDrag.pan) {
          const k = (2 * o.dist * Math.tan((o.fov * Math.PI) / 360)) / this.h;
          const right = new THREE.Vector3().setFromMatrixColumn(this.editCam.matrixWorld, 0), up = new THREE.Vector3().setFromMatrixColumn(this.editCam.matrixWorld, 1);
          const d = right.multiplyScalar(-dx * k).addScaledVector(up, dy * k);
          o.target = [o.target[0] + d.x, o.target[1] + d.y, o.target[2] + d.z];
        } else { o.yaw -= dx * 0.006; o.pitch = Math.max(-1.5, Math.min(1.5, o.pitch + dy * 0.006)); }
        this.onEditCam?.(this.getEditState());
        return;
      }
      const n = this.ndc(ev);
      this.gizmo.setHover(this.selIds.length ? n : null, this.cam);
      el.style.cursor = this.selIds.length && this.gizmo.pick(n, this.cam) ? 'grab' : '';
    });
    el.addEventListener('pointerup', (ev) => {
      if (el.hasPointerCapture(ev.pointerId)) el.releasePointerCapture(ev.pointerId);
      if (this.gBase) {
        const g = this.gLast; this.gizmo.end(); this.gBase = null; this.gLast = null;
        if (g && this.onGesture) { if (!this.onGesture(g)) this.preview.clear(); } else this.preview.clear();
        return;
      }
      if (this.press) {
        const pr = this.press; this.press = null; const p = local(ev);
        if (pr.rect) this.onRect?.(null, this.rectIds({ x0: pr.x, y0: pr.y, x1: p.x, y1: p.y }), pr.shift);
        else this.onPick?.(this.pickAt(this.ndc(ev)), pr.shift);
      }
      this.camDrag = null;
    });
    el.addEventListener('dblclick', (ev) => { if (ev.button === 0) this.onDouble?.(this.pickAt(this.ndc(ev))); });
    el.addEventListener('pointercancel', () => { this.gizmo.cancel(); this.gBase = null; this.preview.clear(); this.press = null; this.camDrag = null; this.onRect?.(null, null, false); });
    el.addEventListener('wheel', (ev) => {
      ev.preventDefault();
      if (this.viewMode !== 'edit') { this.onNeedEdit?.(); this.setViewMode('edit'); }
      this.orbit.dist = Math.max(0.8, Math.min(300, this.orbit.dist * Math.exp(ev.deltaY * 0.0012)));
      this.onEditCam?.(this.getEditState());
    }, { passive: false });
  }

  /** Image PNG du rendu courant (diagnostic). */
  snapshot(): string { this.frame(); return this.renderer.domElement.toDataURL('image/png'); }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.envRT?.dispose(); this.pmrem.dispose(); this.post.dispose(); this.gizmo.dispose();
    this.mirror.dispose();
    for (const o of [this.rainFx, this.snowFx, this.debrisFx]) { o.g.dispose(); (o.mesh.material as THREE.Material).dispose(); }
    this.bolt.g.dispose(); this.bolt.mat.dispose(); this.skyMat.dispose(); this.skyMat2.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
