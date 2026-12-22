// État global de l'application (runes Svelte 5).
import type { Graph, LinkDef, NodeDef, NodeKind, Problem, Timeline } from './types';
import { KINDS } from './catalog';
import { exampleGraph } from './example';
import { compileAsync } from './compileClient';
import type { CompileMode } from './compileClient';
import { graphToObject, normalizeGraph, autoLayout } from './dsl';
import { linkId, sccs } from './validate';
import { newNode } from './nano';
import { DEFAULT_OPTIONS } from './stage';
import { materialDef, setCustomMaterials } from './materials';
import type { DisplayMode, StageOptions, EditCamState, ViewMode } from './stage';
import type { GizmoMode, GizmoSpace } from './gizmo';
import { activeCameraNodes, entitiesOfNode, nodeCounts, writeCamera, writeGesture } from './edit';
import type { Gesture } from './edit';
import { applyMaterial, materialTargets } from './accordion';
import { layout } from './layout.svelte';
import { copyNodes, pasteNodes } from './nodemenu';
import type { NodeClip } from './nodemenu';
import { copyText } from './clipboard';

const KEY = 'sceneflow.v1';
/** Vue d'édition : clé séparée, jamais dans le scénario (DSL). */
const VIEW_KEY = 'sceneflow.view.v1';
export type NodeState = 'wait' | 'run' | 'done';

function sccSize(comp: Map<string, number>, id: string) {
  let n = 0; const c = comp.get(id);
  for (const v of comp.values()) if (v === c) n++;
  return n;
}

class App {
  graph = $state<Graph>(exampleGraph());
  ver = $state(0);          // toute modification
  rev = $state(0);          // modification structurelle (nœuds/liens) → resynchronise le graphe visuel
  tl = $state.raw<Timeline | null>(null);
  compiling = $state(false);
  compileInfo = $state({ ms: 0, mode: 'direct' as CompileMode });
  t = $state(0);
  playing = $state(false);
  speed = $state(1);
  selNode = $state<string | null>('lamps');
  selNodes = $state<string[]>(['lamps']);          // sélection multiple du graphe (selNode = le nœud unique, sinon null)
  /** Presse-papiers interne de nœuds (jamais lu depuis le presse-papiers système). */
  clip = $state.raw<NodeClip | null>(null);
  private pasteN = 0;
  selLink = $state<string | null>(null);
  runView = $state(true);
  mode = $state<DisplayMode>('render');
  opts = $state<StageOptions>({ ...DEFAULT_OPTIONS });
  toast = $state('');
  saveState = $state('');
  canUndo = $state(false);
  canRedo = $state(false);
  fit = $state(0);          // demande de recadrage du graphe

  // ─── Manipulation 3D ─────────────────────────────────────────
  selEnts = $state<string[]>([]);               // entités sélectionnées dans la vue 3D (id ou id#i)
  gizmoMode = $state<GizmoMode>('move');
  gizmoSpace = $state<GizmoSpace>('world');
  snapOn = $state(false);                        // aimantation grille + angle
  snapGrid = $state(0.25);
  snapAngle = $state(15);
  viewMode = $state<ViewMode>('plan');           // caméra rendue : plan (scénario) ou édition (libre)
  viewNotice = $state<string[]>([]);             // avertissements à afficher dans la vue
  lookPreview = $state(true);                    // aperçu de l'ambiance dans la vue d'édition
  focusReq = $state(0);                          // demande de recentrage (touche F)
  camNode = $state<string>('');                  // nœud caméra visé par « Caler le plan »

  private undoStack: string[] = [];
  private redoStack: string[] = [];
  private lastKey = ''; private lastAt = 0;
  private ct: ReturnType<typeof setTimeout> | undefined;
  private st: ReturnType<typeof setTimeout> | undefined;
  private token = 0;

  problems = $derived<Problem[]>(this.tl?.problems ?? []);
  errorCount = $derived(this.problems.filter((p) => p.level === 'error').length);
  warnCount = $derived(this.problems.filter((p) => p.level === 'warn').length);
  duration = $derived(this.tl?.duration ?? 0);
  /** Nombre d'entités sélectionnées par nœud créateur (surbrillance pointillée dans le graphe). */
  entCounts = $derived<Record<string, number>>(nodeCounts(this.tl, this.selEnts));
  cameraNodes = $derived(this.tl ? activeCameraNodes(this.graph, this.tl, this.t) : []);

  /** État d'exécution de chaque nœud à l'instant t (vue « exécution »). */
  status = $derived.by<Record<string, { state: NodeState; n: number; loopI?: number }>>(() => {
    const out: Record<string, { state: NodeState; n: number; loopI?: number }> = {};
    const t = this.t;
    for (const n of this.graph.nodes) out[n.id] = { state: 'wait', n: 0 };
    for (const e of this.tl?.execs ?? []) {
      const s = out[e.nodeId];
      if (!s || t < e.t0 - 1e-9) continue;
      s.n++;
      if (e.loopI !== undefined) s.loopI = e.loopI;
      if (t < e.t1 - 1e-9) s.state = 'run'; else if (s.state !== 'run') s.state = 'done';
    }
    return out;
  });

  linkIndex = $derived.by(() => {
    const m = new Map<string, number>();
    this.graph.links.forEach((l, i) => m.set(linkId(l, i), i));
    return m;
  });

  /** Liens de retour de boucle (dans un cycle, vers un nœud Boucle) : tracés sous le graphe. */
  backLinks = $derived.by(() => {
    const comp = new Map<string, number>();
    sccs(this.graph).forEach((c, i) => c.forEach((id) => comp.set(id, i)));
    const out = new Set<string>();
    this.graph.links.forEach((l, i) => {
      const to = this.graph.nodes.find((n) => n.id === l.to);
      if (to?.type === 'loop' && comp.get(l.from) === comp.get(l.to) && (l.from !== l.to ? sccSize(comp, l.from) > 1 : true)) out.add(linkId(l, i));
    });
    return out;
  });

  /** Décalage des étiquettes pour les liens qui partagent une source ou une cible (évite les chevauchements). */
  labelSlots = $derived.by(() => {
    const bySrc = new Map<string, string[]>(), byDst = new Map<string, string[]>();
    const out = new Map<string, { dy: number; dx: number }>();
    this.graph.links.forEach((l, i) => {
      const id = linkId(l, i);
      (bySrc.get(l.from) ?? bySrc.set(l.from, []).get(l.from)!).push(id);
      (byDst.get(l.to) ?? byDst.set(l.to, []).get(l.to)!).push(id);
    });
    for (const ids of bySrc.values()) ids.forEach((id, k) => out.set(id, { dy: (k - (ids.length - 1) / 2) * 26, dx: 0 }));
    for (const ids of byDst.values()) if (ids.length > 1) ids.forEach((id, k) => { const o = out.get(id)!; o.dx = -50 + (k % 2) * 100 * 0.6; o.dy += (k - (ids.length - 1) / 2) * 6; });
    return out;
  });

  constructor() {
    this.load();
    setCustomMaterials(this.graph.materials);
    this.scheduleCompile(0);
  }

  // ─── Persistance ─────────────────────────────────────────────
  private load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return;
      const r = normalizeGraph(JSON.parse(raw));
      if (r.graph && r.graph.nodes.length) { autoLayout(r.graph); this.graph = r.graph; this.selNode = null; this.selNodes = []; }
    } catch { /* stockage indisponible : on garde l'exemple */ }
  }
  private scheduleSave() {
    clearTimeout(this.st);
    this.st = setTimeout(() => {
      try { localStorage.setItem(KEY, JSON.stringify(graphToObject(this.graph))); this.saveState = 'enregistré'; }
      catch { this.saveState = 'stockage indisponible'; }
    }, 400);
  }

  // ─── Compilation ─────────────────────────────────────────────
  scheduleCompile(delay = 220) {
    clearTimeout(this.ct);
    this.ct = setTimeout(() => this.runCompile(), delay);
  }
  async runCompile() {
    const my = ++this.token;
    this.compiling = true;
    const r = await compileAsync(this.graph, this.graph.seed);
    if (my !== this.token) return;
    this.tl = r.timeline;
    this.compileInfo = { ms: r.timeline.ms, mode: r.mode };
    this.compiling = false;
    if (this.t > r.timeline.duration) this.t = r.timeline.duration;
    if (this.selEnts.some((id) => !r.timeline.entities[id])) this.selEnts = this.selEnts.filter((id) => r.timeline.entities[id]);
  }

  // ─── Mutations ───────────────────────────────────────────────
  private snap() { return JSON.stringify(graphToObject(this.graph)); }
  private restore(s: string) {
    const r = normalizeGraph(JSON.parse(s));
    if (r.graph) {
      autoLayout(r.graph); this.graph = r.graph;
      if (this.selNode && !r.graph.nodes.some((n) => n.id === this.selNode)) this.selNode = null;
      this.selNodes = this.selNodes.filter((i) => r.graph!.nodes.some((n) => n.id === i));
      this.selLink = null;
    }
  }
  /** Modifie le graphe avec historique (les saisies répétées d'une même clé sont regroupées). */
  mutate(fn: () => void, o: { structural?: boolean; key?: string; compile?: boolean } = {}) {
    const now = Date.now();
    if (!(o.key && o.key === this.lastKey && now - this.lastAt < 900)) {
      this.undoStack.push(this.snap());
      if (this.undoStack.length > 120) this.undoStack.shift();
      this.redoStack = [];
    }
    this.lastKey = o.key ?? ''; this.lastAt = now;
    fn();
    this.after(o.structural ?? false, o.compile ?? true);
  }
  private after(structural: boolean, compile: boolean) {
    setCustomMaterials(this.graph.materials);
    this.ver++;
    if (structural) this.rev++;
    if (compile) this.scheduleCompile();
    this.scheduleSave();
    this.canUndo = this.undoStack.length > 0;
    this.canRedo = this.redoStack.length > 0;
  }
  undo() {
    const s = this.undoStack.pop();
    if (!s) return;
    this.redoStack.push(this.snap());
    this.restore(s); this.lastKey = '';
    this.after(true, true);
  }
  redo() {
    const s = this.redoStack.pop();
    if (!s) return;
    this.undoStack.push(this.snap());
    this.restore(s); this.lastKey = '';
    this.after(true, true);
  }

  replaceGraph(g: Graph) {
    this.mutate(() => { autoLayout(g); this.graph = g; this.selNode = null; this.selNodes = []; this.selLink = null; this.t = 0; this.fit++; }, { structural: true });
  }
  /** Remplace le contenu du graphe (édition DSL, retouches) en gardant la sélection si possible. */
  setGraph(g: Graph, key?: string) {
    this.mutate(() => {
      autoLayout(g);
      this.graph = g;
      if (this.selNode && !g.nodes.some((n) => n.id === this.selNode)) this.selNode = null;
      this.selLink = null;
    }, { structural: true, key });
  }
  resetExample() { this.replaceGraph(exampleGraph()); this.say('Exemple rechargé (annulable).'); }

  node(id: string | null | undefined): NodeDef | undefined { return id ? this.graph.nodes.find((n) => n.id === id) : undefined; }
  link(id: string | null | undefined): LinkDef | undefined { const i = id ? this.linkIndex.get(id) : undefined; return i === undefined ? undefined : this.graph.links[i]; }

  addNode(kind: NodeKind, pos?: { x: number; y: number }, from?: string | null): string {
    const spec = KINDS[kind];
    let id = '';
    this.mutate(() => {
      const n = newNode(this.graph, kind, {}, undefined, kind);
      id = n.id;
      this.graph.nodes.push(n);
      const anchor = from ? this.graph.nodes.find((x) => x.id === from) : undefined;
      const lay = this.graph.layout ??= {};
      lay[id] = pos ? [Math.round(pos.x), Math.round(pos.y)] : anchor && lay[anchor.id] ? [lay[anchor.id][0] + 240, lay[anchor.id][1] + 90] : [40, 40];
      if (anchor && KINDS[anchor.type].out && spec.in && !this.graph.links.some((l) => l.from === anchor.id)) this.graph.links.push({ from: anchor.id, to: id });
      this.selNode = id; this.selNodes = [id]; this.selLink = null;
    }, { structural: true });
    return id;
  }
  removeNodes(ids: string[]) {
    const del = ids.filter((id) => { const n = this.node(id); return n && n.type !== 'start' && n.type !== 'end'; });
    if (!del.length) return;
    this.mutate(() => {
      this.graph.nodes = this.graph.nodes.filter((n) => !del.includes(n.id));
      this.graph.links = this.graph.links.filter((l) => !del.includes(l.from) && !del.includes(l.to));
      for (const id of del) delete this.graph.layout?.[id];
      if (this.selNode && del.includes(this.selNode)) this.selNode = null;
      this.selNodes = this.selNodes.filter((i) => !del.includes(i));
      this.selLink = null;
    }, { structural: true });
  }
  addLink(from: string, to: string) {
    if (this.graph.links.some((l) => l.from === from && l.to === to && !l.if)) { this.say('Ce lien existe déjà.'); return; }
    this.mutate(() => { this.graph.links.push({ from, to }); }, { structural: true });
  }
  removeLinks(ids: string[]) {
    const idx = new Set(ids.map((i) => this.linkIndex.get(i)).filter((x): x is number => x !== undefined));
    if (!idx.size) return;
    this.mutate(() => { this.graph.links = this.graph.links.filter((_, i) => !idx.has(i)); this.selLink = null; }, { structural: true });
  }
  moveNode(id: string, x: number, y: number) {
    this.mutate(() => { (this.graph.layout ??= {})[id] = [Math.round(x), Math.round(y)]; }, { key: 'move:' + id, compile: false });
  }
  /** Sélection depuis le graphe : un nœud Objet/Lampe sélectionne aussi ses entités dans la vue 3D. */
  select(node: string | null, link: string | null = null) {
    this.selNode = node; this.selNodes = node ? [node] : []; this.selLink = link;
    if (node || link) layout.reveal('inspect');
    const n = this.node(node);
    this.selEnts = n && (n.type === 'object' || n.type === 'light') ? entitiesOfNode(this.tl, n.id) : [];
  }
  /** Sélection (multiple) depuis le graphe : un seul nœud = sélection ordinaire, plusieurs = pas de nœud courant. */
  setNodeSelection(ids: string[]) {
    if (ids.length === 1) { if (this.selNodes.length !== 1 || this.selNodes[0] !== ids[0]) this.select(ids[0]); return; }
    if (ids.length === this.selNodes.length && ids.every((i) => this.selNodes.includes(i))) return;   // rien de changé (évite les boucles avec le graphe visuel)
    if (!ids.length) { this.selNodes = []; this.selNode = null; return; }
    this.selNodes = ids; this.selNode = null; this.selLink = null; this.selEnts = [];
  }
  selectAll() { this.setNodeSelection(this.graph.nodes.map((n) => n.id)); }

  // ─── Presse-papiers de nœuds (menu contextuel et raccourcis) ──
  /** Copie (hors Start/End) dans le presse-papiers interne ; le système n'est écrit qu'en essayant, sans jamais bloquer ni lever. */
  copyNodes(ids: string[]): boolean {
    const c = copyNodes(this.graph, ids);
    if (!c) { this.say('Start et End ne se copient pas (un seul de chaque).'); return false; }
    this.clip = c; this.pasteN = 0;
    try { void copyText(JSON.stringify({ sceneflow: 'nodes', nodes: c.nodes, links: c.links })).catch(() => {}); } catch { /* presse-papiers système refusé : sans importance */ }
    this.say(`${c.nodes.length} nœud${c.nodes.length > 1 ? 's' : ''} copié${c.nodes.length > 1 ? 's' : ''}.`);
    return true;
  }
  /** Coupe : copie puis supprime, en un seul pas d'historique. */
  cutNodes(ids: string[]): boolean {
    if (!this.copyNodes(ids)) return false;
    this.removeNodes(ids);
    this.say(`${this.clip!.nodes.length} nœud${this.clip!.nodes.length > 1 ? 's' : ''} coupé${this.clip!.nodes.length > 1 ? 's' : ''} (annulable : Ctrl+Z).`);
    return true;
  }
  /** Colle le presse-papiers (au point `at`, sinon décalé de 30 px par collage successif) : un seul pas d'historique. */
  pasteNodes(at?: { x: number; y: number }): string[] {
    const c = this.clip;
    if (!c) { this.say('Presse-papiers vide : copie ou coupe d\'abord des nœuds.'); return []; }
    this.pasteN++;
    let added: string[] = [];
    this.mutate(() => {
      added = pasteNodes(this.graph, c, { at, shift: at ? 0 : 30 * this.pasteN });
      this.selNodes = added; this.selNode = added.length === 1 ? added[0] : null; this.selLink = null;
    }, { structural: true });
    this.say(`${added.length} nœud${added.length > 1 ? 's' : ''} collé${added.length > 1 ? 's' : ''} (annulable : Ctrl+Z).`);
    return added;
  }
  /** Duplique : copie interne puis collage décalé, sans toucher au presse-papiers. */
  duplicateNodes(ids: string[]): string[] {
    const c = copyNodes(this.graph, ids);
    if (!c) { this.say('Start et End ne se dupliquent pas (un seul de chaque).'); return []; }
    let added: string[] = [];
    this.mutate(() => { added = pasteNodes(this.graph, c, { shift: 40 }); this.selNodes = added; this.selNode = added.length === 1 ? added[0] : null; this.selLink = null; }, { structural: true });
    this.say(`${added.length} nœud${added.length > 1 ? 's' : ''} dupliqué${added.length > 1 ? 's' : ''} (annulable : Ctrl+Z).`);
    return added;
  }
  /** Sélection de nœuds du graphe : la multi-sélection, sinon le nœud courant. */
  get nodeSel(): string[] { return this.selNodes.length ? this.selNodes : this.selNode ? [this.selNode] : []; }

  /** Sélection depuis la vue 3D : le nœud créateur unique devient le nœud courant (sans changer d'onglet). */
  setEntSelection(ids: string[]) {
    this.selEnts = ids;
    const nodes = Object.keys(nodeCounts(this.tl, ids));
    if (nodes.length === 1) { this.selNode = nodes[0]; this.selLink = null; } else if (!nodes.length && !ids.length) { /* garde le nœud courant */ }
    else if (nodes.length > 1) { this.selNode = null; this.selLink = null; }
  }
  clearEntSelection() { this.selEnts = []; }

  // ─── Gestes 3D → graphe ──────────────────────────────────────
  /** Écrit un geste dans les nœuds créateurs : une entrée d'historique par geste. Renvoie false si rien n'a été écrit. */
  applyGesture(g: Gesture): boolean {
    const tl = this.tl; if (!tl || !this.selEnts.length) return false;
    const dry = structuredClone($state.snapshot(this.graph)) as Graph;
    const probe = writeGesture(dry, tl, this.t, this.selEnts, g);
    this.viewNotice = probe.warnings;
    if (probe.warnings.length) setTimeout(() => { if (this.viewNotice === probe.warnings) this.viewNotice = []; }, 14000);
    if (!probe.nodes.length) return false;
    this.mutate(() => { writeGesture(this.graph, tl, this.t, this.selEnts, g); });
    this.say(`${probe.nodes.length > 1 ? probe.nodes.length + ' nœuds modifiés' : 'Nœud « ' + probe.nodes[0] + ' » modifié'} (annulable : Ctrl+Z).`);
    return true;
  }
  // ─── Matériaux ↔ sélection ───────────────────────────────────
  /** Nœuds Objet visés par la sélection courante (entités 3D, sinon nœud Objet du graphe). */
  get materialTargets(): string[] { return materialTargets(this.graph, this.tl, this.selEnts, this.selNode); }
  /** Applique un matériau à la sélection : un seul pas d'historique, annulable. */
  setMaterial(id: string): boolean {
    const ids = this.materialTargets;
    if (!ids.length) { this.say('Sélectionne un objet (vue 3D ou graphe) pour lui appliquer un matériau.'); return false; }
    if (!ids.some((i) => this.node(i)?.params.material !== id)) { this.say('Ce matériau est déjà appliqué à la sélection.'); return false; }
    this.mutate(() => { applyMaterial(this.graph, ids, id); });
    this.say(`Matériau « ${materialDef(id).label} » appliqué à ${ids.length > 1 ? ids.length + ' nœuds' : 'la sélection'} (annulable : Ctrl+Z).`);
    return true;
  }
  /** Caméra du plan : écrit pos / regard / focale du nœud caméra choisi d'après la vue d'édition. */
  snapPlan(nodeId: string, pose: { pos: number[]; look: number[]; fov: number }) {
    const n = this.node(nodeId);
    if (!n || n.type !== 'camera') { this.say('Aucun nœud caméra à caler.'); return false; }
    this.mutate(() => { writeCamera(this.graph.nodes.find((x) => x.id === nodeId)!, pose.pos, pose.look, pose.fov); });
    this.say(`Plan « ${n.name ?? n.id} » calé sur la vue d'édition (annulable).`);
    return true;
  }
  loadEditView(): EditCamState | null {
    try { const r = localStorage.getItem(VIEW_KEY); return r ? (JSON.parse(r) as EditCamState) : null; } catch { return null; }
  }
  private vt: ReturnType<typeof setTimeout> | undefined;
  saveEditView(st: EditCamState) {
    clearTimeout(this.vt);
    this.vt = setTimeout(() => { try { localStorage.setItem(VIEW_KEY, JSON.stringify(st)); } catch { /* stockage indisponible */ } }, 400);
  }

  say(msg: string) { this.toast = msg; setTimeout(() => { if (this.toast === msg) this.toast = ''; }, 3200); }

  // ─── Lecture ─────────────────────────────────────────────────
  seek(t: number) { this.t = Math.max(0, Math.min(this.duration, t)); }
  togglePlay() {
    if (!this.playing && this.t >= this.duration - 1e-3) this.t = 0;
    this.playing = !this.playing;
  }
  tick(dt: number) {
    if (!this.playing) return;
    const n = this.t + dt * this.speed;
    if (n >= this.duration) { this.t = this.duration; this.playing = false; } else this.t = n;
  }
}

export const app = new App();
