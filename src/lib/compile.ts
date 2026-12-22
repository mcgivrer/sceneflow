// Compilateur : simulation à événements du graphe → Timeline (pistes de clés).
import type { Ease, EntityDef, Exec, Graph, Key, KeyValue, NodeDef, ParamValue, Problem, Timeline } from './types';
import { KINDS, lensToFov } from './catalog';
import { validate, linkId } from './validate';
import { DEFAULT_LOOK, isLook } from './looks';
import { evalExpr, isExpr, exprBody, makeMath } from './expr';
import type { Scope } from './expr';
import { chain, effective, groupList, groupOf, parentOf } from './groups';
import { timeLook, WIND_MS, WIND_LEVELS, WEATHER_WIND } from './skysim';
import {
  CAM_DEFAULT, ENV_DEFAULT, SEASON_PRESETS, TIME_PRESETS, WEATHER_PRESETS, pickWeather, addV, ease as easeFn, evalTrack,
  hashStr, hexToRgb, isNum, isVec, mulberry32, scaleV, subV
} from './tracks';

export interface CompileOptions { maxSteps?: number; maxMs?: number; maxTime?: number; }
const SAMPLE_RATE = 30;

// ─── Piste additive : base + somme de segments ─────────────────
interface Seg { t0: number; t1: number; f: (t: number) => KeyValue; dense: boolean; }

class Track {
  base?: { t: number; v: KeyValue };
  segs: Seg[] = [];
  disc: { t: number; v: KeyValue }[] = [];
  discrete = false;

  at(t: number): KeyValue | undefined {
    if (this.discrete) {
      let r: KeyValue | undefined;
      for (const d of this.disc) if (d.t <= t + 1e-9) r = d.v;
      return r;
    }
    if (!this.base || t < this.base.t - 1e-9) return undefined;
    let v = this.base.v;
    for (const s of this.segs) if (t >= s.t0 - 1e-9) v = addV(v, s.f(Math.min(t, s.t1)));
    return v;
  }
  set(t: number, v: KeyValue) {
    if (typeof v === 'string' || typeof v === 'boolean') {
      this.discrete = true;
      this.disc.push({ t, v });
      return;
    }
    if (!this.base) { this.base = { t, v }; return; }
    const cur = this.at(t) ?? this.base.v;
    const d = subV(v, cur);
    this.segs.push({ t0: t, t1: t, f: () => d, dense: false });
  }
  move(t0: number, t1: number, to: KeyValue, dose: number, e: Ease | undefined) {
    if (typeof to === 'string' || typeof to === 'boolean') { this.set(t1, to); return; }
    if (!this.base) { this.base = { t: t0, v: to }; return; }
    const from = this.at(t0) ?? this.base.v;
    const delta = scaleV(subV(to, from), dose);
    const span = t1 - t0;
    this.segs.push({
      t0, t1, dense: e !== undefined && e !== 'linear' && span > 1e-9,
      f: (t) => scaleV(delta, span <= 1e-9 ? 1 : easeFn(e, Math.min(1, Math.max(0, (t - t0) / span))))
    });
  }
  curve(t0: number, t1: number, samples: KeyValue[], dose: number) {
    if (!samples.length) return;
    if (!this.base) this.base = { t: t0, v: samples[0] };
    const from = this.at(t0) ?? this.base.v;
    const deltas = samples.map((s) => scaleV(subV(s, from), dose));
    this.segs.push({
      t0, t1, dense: true,
      f: (t) => {
        const x = Math.max(0, Math.min(deltas.length - 1, (t - t0) * SAMPLE_RATE));
        const k = Math.floor(x), u = x - k;
        const a = deltas[k], b = deltas[Math.min(deltas.length - 1, k + 1)];
        return isNum(a) && isNum(b) ? a + (b - a) * u
          : isVec(a) && isVec(b) ? a.map((q, j) => q + ((b[j] ?? q) - q) * u) : a;
      }
    });
  }
  bake(): Key[] {
    if (this.discrete) return this.disc.map((d) => ({ t: d.t, v: d.v, step: true }));
    if (!this.base) return [];
    const T = new Set<number>([this.base.t]);
    const steps = new Set<number>();
    for (const s of this.segs) {
      T.add(s.t0); T.add(s.t1);
      if (s.t1 - s.t0 <= 1e-9) { steps.add(s.t0); if (s.t0 - 1e-4 > this.base.t) T.add(s.t0 - 1e-4); }
      else if (s.dense) for (let t = s.t0 + 1 / SAMPLE_RATE; t < s.t1 - 1e-9; t += 1 / SAMPLE_RATE) T.add(+t.toFixed(5));
    }
    const out: Key[] = [];
    for (const t of [...T].sort((a, b) => a - b)) {
      const k: Key = { t: +t.toFixed(5), v: round(this.at(t) ?? this.base.v) };
      if (steps.has(t)) k.step = true;
      out.push(k);
    }
    // supprime les clés intermédiaires redondantes (valeur constante)
    return out.filter((k, i) => {
      if (i === 0 || i === out.length - 1 || k.step) return true;
      return JSON.stringify(k.v) !== JSON.stringify(out[i - 1].v) || JSON.stringify(k.v) !== JSON.stringify(out[i + 1].v);
    });
  }
}
function round(v: KeyValue): KeyValue {
  const r = (x: number) => Math.round(x * 1e5) / 1e5;
  return isNum(v) ? r(v) : isVec(v) ? v.map(r) : v;
}

// ─── Jeton d'exécution ─────────────────────────────────────────
interface Frame { id: string; i: number; count: number; }
interface Token { stack: Frame[]; }
interface Ev { t: number; seq: number; node: string; link?: string; weight: number; tok: Token; }

export function compile(g: Graph, seed: number = g.seed, opt: CompileOptions = {}): Timeline {
  const t00 = Date.now();
  const maxSteps = opt.maxSteps ?? 20000, maxMs = opt.maxMs ?? 4000, maxTime = opt.maxTime ?? 900;
  const problems: Problem[] = validate(g);
  const tl: Timeline = {
    duration: 0, seed, entities: {}, tracks: {}, execs: [], linkHits: {}, linkTimes: {},
    endReached: false, problems, ms: 0
  };
  if (problems.some((p) => p.fatal)) { tl.ms = Date.now() - t00; return tl; }

  const nodes = new Map<string, NodeDef>(g.nodes.map((n) => [n.id, n]));
  const outs = new Map<string, { l: (typeof g.links)[number]; id: string }[]>();
  g.links.forEach((l, i) => {
    if (!outs.has(l.from)) outs.set(l.from, []);
    outs.get(l.from)!.push({ l, id: linkId(l, i) });
  });
  const T = new Map<string, Track>();
  const trk = (k: string) => { let t = T.get(k); if (!t) { t = new Track(); T.set(k, t); } return t; };
  const warned = new Set<string>();
  const warn = (level: 'error' | 'warn', msg: string, nodeId?: string, linkId?: string) => {
    if (warned.has(msg)) return; warned.add(msg);
    problems.push({ level, msg, nodeId, linkId });
  };

  const addEntity = (e: Omit<EntityDef, never>) => { if (!tl.entities[e.id]) tl.entities[e.id] = e; };
  // entités permanentes : environnement et caméra
  addEntity({ id: 'env', kind: 'env', nodeId: '', createdAt: 0, fixed: {} });
  addEntity({ id: 'cam', kind: 'camera', nodeId: '', createdAt: 0, fixed: {} });
  for (const [k, v] of Object.entries(ENV_DEFAULT)) trk('env.' + k).set(0, v);
  for (const [k, v] of Object.entries(CAM_DEFAULT)) trk('cam.' + k).set(0, v);
  trk('cam.target').set(0, '');
  // groupes : des entités comme les autres (cibles d'Animer et de Script), présentes dès t = 0
  for (const d of groupList(g)) {
    const e: EntityDef = { id: d.id, kind: 'group', nodeId: '', createdAt: 0, fixed: {} }; const up = parentOf(g, d.id); if (up) e.group = up;
    if (chain(g, d.id).some((k) => g.groups![k].locked)) e.fixed.locked = true;
    addEntity(e);
    trk(d.id + '.pos').set(0, d.pos ?? [0, 0, 0]); trk(d.id + '.rot').set(0, d.rot ?? [0, 0, 0]); trk(d.id + '.scale').set(0, d.scale ?? 1);
    trk(d.id + '.pivot').set(0, d.pivot ?? [0, 0, 0]); trk(d.id + '.intensity').set(0, d.intensity ?? 1);
  }
  /** Objets (déjà créés) du groupe et de ses sous-groupes. */
  const objectsIn = (gid: string) => Object.values(tl.entities).filter((e) => { if (e.kind !== 'object') return false; for (let k = e.group, n = 0; k && n < 64; k = tl.entities[k]?.group, n++) if (k === gid) return true; return false; }).map((e) => e.id);

  const valueAt = (key: string, t: number) => T.get(key)?.at(t);
  const counters = new Map<string, number>();
  const nExec = new Map<string, number>();
  const queue: Ev[] = [];
  let seq = 0, endT = 0;
  const push = (e: Omit<Ev, 'seq'>) => {
    const ev = { ...e, seq: seq++ };
    let lo = 0, hi = queue.length;
    while (lo < hi) { const m = (lo + hi) >> 1; const q = queue[m]; if (q.t < ev.t || (q.t === ev.t && q.seq < ev.seq)) lo = m + 1; else hi = m; }
    queue.splice(lo, 0, ev);
  };

  const start = g.nodes.find((n) => n.type === 'start')!;
  push({ t: 0, node: start.id, weight: 1, tok: { stack: [] } });

  // résolution des cibles (id d'entité, « lamp » → lamp#…)
  const resolveTargets = (target: string, tok: Token): string[] => {
    const name = target.trim();
    if (!name) return [];
    const ids = Object.keys(tl.entities);
    if (name === 'cam' || name === 'camera') return ['cam'];
    if (name === 'env') return ['env'];
    if (!name.includes('#') && tok.stack.length) {
      const own = `${name}#${tok.stack.map((f) => f.i).join('.')}`;
      if (tl.entities[own]) return [own];
    }
    return ids.filter((id) => id === name || id.startsWith(name + '#'));
  };

  let steps = 0;
  while (queue.length) {
    if (++steps > maxSteps) { warn('error', `Limite de ${maxSteps} pas atteinte : boucle infinie probable.`); break; }
    if ((steps & 255) === 0 && Date.now() - t00 > maxMs) { warn('error', 'Temps de compilation dépassé : boucle infinie probable.'); break; }
    const ev = queue.shift()!;
    if (ev.t > maxTime) { warn('error', `Le scénario dépasse ${maxTime} s : abandon.`); break; }
    const node = nodes.get(ev.node);
    if (!node) continue;
    const spec = KINDS[node.type];
    const iter = nExec.get(node.id) ?? 0;
    nExec.set(node.id, iter + 1);
    const t0 = ev.t;
    const dose = ev.weight;
    if (ev.link) {
      tl.linkHits[ev.link] = (tl.linkHits[ev.link] ?? 0) + 1;
      (tl.linkTimes[ev.link] ??= []).push(t0);
    }

    // pile de boucles
    let stack = ev.tok.stack;
    const suffix = stack.length ? '#' + stack.map((f) => f.i).join('.') : '';
    const instId = node.id + suffix;
    const rand = mulberry32(hashStr(`${seed}|${instId}|${iter}`));
    const top = () => stack[stack.length - 1];
    const loopsRec = () => Object.fromEntries(stack.map((f) => [f.id, f.i]));
    const scope = (extra: Partial<Scope> = {}): Scope => ({
      i: top()?.i ?? 0, done: false, count: top()?.count ?? 0, n: iter, t: t0, seed, rand, loops: loopsRec(), ...extra
    });
    const evalE = (src: string, sc: Scope): unknown => {
      try { return evalExpr(src, sc); } catch (e) { warn('warn', `${node.id} : expression « ${src} » : ${(e as Error).message}`, node.id); return undefined; }
    };
    const num = (v: ParamValue | undefined, def: number): number => {
      let x: unknown = v;
      if (isExpr(v)) x = evalE(exprBody(v), scope());
      const n = typeof x === 'string' ? parseFloat(x) : x;
      return isNum(n) ? n : def;
    };
    const vec = (v: ParamValue | undefined, def: number[] | null): number[] | null => {
      if (v === null || v === undefined || v === '') return def;
      let x: unknown = v;
      if (isExpr(v)) x = evalE(exprBody(v), scope());
      if (!Array.isArray(x)) return def;
      const out = x.map((c, k) => {
        let y: unknown = c;
        if (isExpr(c)) y = evalE(exprBody(c), scope());
        return isNum(y) ? y : (typeof y === 'string' && isFinite(parseFloat(y)) ? parseFloat(y) : (def?.[k] ?? 0));
      });
      return out;
    };
    const str = (v: ParamValue | undefined, def = ''): string => {
      if (v === null || v === undefined) return def;
      if (isExpr(v)) { const r = evalE(exprBody(v), scope()); return r === undefined ? def : String(r); }
      return String(v);
    };
    const color = (v: ParamValue | undefined, def: string): number[] => hexToRgb(str(v, def));
    const P = node.params ?? {};
    /** Appartenance et drapeaux d'une entité créée par ce nœud (propres ou hérités d'un groupe). */
    const placed = (e: EntityDef, eff: ReturnType<typeof effective>): EntityDef => {
      const gid = groupOf(g, node); if (gid) e.group = gid;
      if (eff.hidden) e.fixed.hidden = true; if (eff.locked) e.fixed.locked = true; if (!eff.shadows) e.fixed.noShadow = true;
      return e;
    };
    let dur = node.duration === undefined ? (spec.duration ?? 0) : num(node.duration, spec.duration ?? 0);
    dur = Math.max(0, dur);
    const e = node.ease;
    let t1 = t0 + dur;
    let emitScope: Scope | null = null;

    const doneExec = (loopI?: number) => {
      const ex: Exec = { nodeId: node.id, t0, t1, dose, iter };
      if (loopI !== undefined) ex.loopI = loopI;
      tl.execs.push(ex);
    };

    switch (node.type) {
      case 'start': t1 = t0; doneExec(); break;
      case 'end': t1 = t0; doneExec(); tl.endReached = true; endT = Math.max(endT, t0); break;
      case 'loop': {
        t1 = t0;
        const count = Math.max(0, Math.floor(num(P.count, 1)));
        const k = stack.findIndex((f) => f.id === node.id);
        const outer = k >= 0 ? stack.slice(0, k) : stack;
        const key = node.id + '@' + outer.map((f) => f.i).join('.');
        const c = counters.get(key) ?? 0;
        const done = c >= count;
        if (done) counters.delete(key); else counters.set(key, c + 1);
        stack = done ? outer : [...outer, { id: node.id, i: c, count }];
        doneExec(c);
        emitScope = scope({ i: c, done, count, loops: { ...Object.fromEntries(outer.map((f) => [f.id, f.i])), [node.id]: c } });
        break;
      }
      case 'wait': t1 = t0 + dur * dose; doneExec(); break;
      case 'environment': {
        const eid = 'env';
        const pre = str(P.preset, '');
        if (pre) trk('env.preset').set(t0, pre);
        const apply = (tab: Record<string, number | number[]> | undefined) => {
          if (!tab) return;
          for (const [k, v] of Object.entries(tab)) trk('env.' + k).move(t0, t1, v, dose, e);
        };
        const season = str(P.season, 'summer');
        let wx = str(P.weather, '');
        if (wx === 'auto') wx = pickWeather(season, rand);          // tirage déterministe (graine)
        const given = (v: ParamValue | undefined) => v !== null && v !== undefined && v !== '';
        // heure précise : le soleil suit l'astronomie (skysim) ; sinon préréglage d'heure
        const hour = given(P.hour) ? num(P.hour, NaN) : NaN;
        apply(Number.isFinite(hour) ? timeLook(Math.min(24, Math.max(0, hour)), season) : TIME_PRESETS[str(P.time, '')]);
        const wtab = WEATHER_PRESETS[wx] ? { ...WEATHER_PRESETS[wx] } : undefined;
        if (wtab) {
          if (given(P.cloud)) wtab.cloud = Math.min(1, Math.max(0, num(P.cloud, wtab.cloud)));
          if (given(P.intensity)) { const k = Math.min(1.6, Math.max(0, num(P.intensity, 1))); wtab.rain *= k; wtab.snow *= k; }
        }
        apply(wtab);
        // vent : celui qu'on demande, sinon le vent habituel de la météo (m/s ; pousse nuages et précipitations)
        const wn = str(P.wind, 'auto');
        apply({ wind: WIND_MS[WIND_LEVELS.includes(wn as never) ? wn : (WEATHER_WIND[wx] ?? 'calm')] });
        apply(SEASON_PRESETS[season]);
        void eid;
        doneExec();
        break;
      }
      case 'object': {
        const id = instId;
        const eff = effective(g, node), fx: EntityDef['fixed'] = { shape: str(P.shape, 'box'), material: eff.material ?? str(P.material, 'matte') };
        if (eff.emissive !== undefined) fx.emissive = eff.emissive;
        addEntity(placed({ id, kind: 'object', nodeId: node.id, createdAt: t0, fixed: fx }, eff));
        const sc = num(P.scale, 1) * dose;
        trk(id + '.pos').set(t0, vec(P.pos, [0, 0, 0])!);
        trk(id + '.rot').set(t0, vec(P.rot, [0, 0, 0])!);
        trk(id + '.color').set(t0, color(eff.color ?? P.color, '#8a95a5'));
        const ts = trk(id + '.scale');
        if (dur > 0 && !ts.base) { ts.set(t0, 0); ts.move(t0, t1, sc, 1, e); } else ts.set(t0, sc);
        doneExec();
        break;
      }
      case 'light': {
        const id = instId;
        addEntity(placed({ id, kind: 'light', nodeId: node.id, createdAt: t0, fixed: { kind: str(P.kind, 'point') } }, effective(g, node)));
        trk(id + '.pos').set(t0, vec(P.pos, [0, 3, 0])!);
        trk(id + '.aim').set(t0, vec(P.aim, [0, 0, 0])!);
        trk(id + '.color').set(t0, color(P.color, '#ffc27a'));
        const it = num(P.intensity, 6) * dose;
        const ti = trk(id + '.intensity');
        if (dur > 0 && !ti.base) { ti.set(t0, 0); ti.move(t0, t1, it, 1, e); } else ti.set(t0, it);
        doneExec();
        break;
      }
      case 'camera': {
        const pos = vec(P.pos, [0, 1.7, 9])!;
        const lookRaw = P.look;
        let look: number[] | null = null;
        let lookTarget = '';
        if (Array.isArray(lookRaw)) look = vec(lookRaw, null);
        else {
          const s = str(lookRaw, '').trim();
          const parts = s.split(/[,\s]+/).map(Number);
          if (parts.length === 3 && parts.every(isFinite)) look = parts;
          else if (s) {
            const tg = resolveTargets(s, ev.tok)[0];
            if (tg && tg !== 'cam' && tg !== 'env') lookTarget = tg;     // piste de cible : suit l'entité (voir camera.ts)
            else warn('warn', `${node.id} : cible de visée « ${s} » introuvable.`, node.id);
          }
        }
        trk('cam.target').set(t0, lookTarget);
        trk('cam.pos').move(t0, t1, pos, dose, e);
        if (look) trk('cam.look').move(t0, t1, look, dose, e);
        trk('cam.fov').move(t0, t1, lensToFov(num(P.lens, 35)), dose, e);
        // ambiance de rendu : piste discrète (cible + origine) et progression du fondu 0 → 1 sur la durée du nœud
        {
          const amb = isLook(P.ambiance) ? P.ambiance : DEFAULT_LOOK;
          // plans simultanés (branches parallèles) : une ambiance non Standard n'est pas écrasée par un plan Standard de même instant
          const same = (T.get('cam.ambiance')?.disc ?? []).some((d) => Math.abs(d.t - t0) < 1e-9 && d.v !== DEFAULT_LOOK);
          if ((amb !== DEFAULT_LOOK || T.has('cam.ambiance')) && !(amb === DEFAULT_LOOK && same)) {
            const prev = String(trk('cam.ambiance').at(t0) ?? DEFAULT_LOOK);
            trk('cam.ambianceFrom').set(t0, prev);
            trk('cam.ambiance').set(t0, amb);
            const mix = trk('cam.ambianceMix');
            if (t1 > t0 + 1e-9) { mix.set(t0, 0); mix.move(t0, t1, 1, 1, e); } else mix.set(t0, 1);
          }
        }
        doneExec();
        break;
      }
      case 'animate': {
        const targets = resolveTargets(str(P.target), ev.tok);
        if (!targets.length) warn('warn', `${node.id} : cible « ${str(P.target)} » introuvable à t=${t0.toFixed(1)} s.`, node.id);
        const rel = P.relative === true || P.relative === 'true';
        for (const id of targets) {
          const mv = vec(P.move, null);
          const isGroup = tl.entities[id]?.kind === 'group';
          const prop = (name: string, to: KeyValue, relative = false, eid = id) => {
            const tr = trk(`${eid}.${name}`);
            if (relative) { const cur = tr.at(t0); if (cur !== undefined) to = addV(cur, to); }
            tr.move(t0, t1, to, dose, e);
          };
          if (mv) prop('pos', mv, rel);
          const ro = vec(P.rotate, null);
          if (ro) prop('rot', ro, rel);
          if (P.scale !== null && P.scale !== undefined && P.scale !== '') prop('scale', num(P.scale, 1));
          if (P.color !== null && P.color !== undefined && P.color !== '') for (const eid of isGroup ? objectsIn(id) : [id]) prop('color', color(P.color, '#ffffff'), false, eid);   // groupe : la couleur de chacun de ses objets
          if (P.intensity !== null && P.intensity !== undefined && P.intensity !== '') prop('intensity', num(P.intensity, 1));
        }
        doneExec();
        break;
      }
      case 'script': {
        const targets = resolveTargets(str(P.target), ev.tok);
        if (!targets.length) warn('warn', `${node.id} : cible « ${str(P.target)} » introuvable à t=${t0.toFixed(1)} s.`, node.id);
        let fn: Function | null = null;
        try { fn = new Function('t', 'd', 'i', 'rand', 'ctx', 'Math', `"use strict";\n${node.code ?? ''}`); }
        catch (er) { warn('error', `Script ${node.id} : ${(er as Error).message}`, node.id); }
        if (fn) {
          const nS = dur > 0 ? Math.ceil(dur * SAMPLE_RATE) + 1 : 1;
          for (const id of targets) {
            const r2 = mulberry32(hashStr(`${seed}|${instId}|${iter}|${id}`));
            const M = makeMath(r2);
            const per: Record<string, KeyValue[]> = {};
            try {
              for (let k = 0; k < nS; k++) {
                const lt = Math.min(dur, k / SAMPLE_RATE);
                const res = fn(lt, dur, top()?.i ?? 0, r2, { seed, target: id, id: instId, iter }, M);
                if (res && typeof res === 'object') for (const [pk, pv] of Object.entries(res as Record<string, unknown>)) {
                  let v: unknown = pv;
                  if (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)) v = hexToRgb(v);
                  if (isNum(v) || isVec(v)) (per[pk] ??= []).push(v as KeyValue);
                }
              }
            } catch (er) { warn('error', `Script ${node.id} : ${(er as Error).message}`, node.id); }
            for (const [pk, samples] of Object.entries(per)) {
              const key = pk.includes('.') ? pk : `${id}.${pk}`;
              if (samples.length < nS) continue;
              if (nS === 1) trk(key).move(t0, t0, samples[0], dose, undefined);
              else trk(key).curve(t0, t1, samples, dose);
            }
          }
        }
        doneExec();
        break;
      }
    }

    // sorties
    const sc = emitScope ?? scope({ t: t1 });
    sc.t = t1;
    const tok: Token = { stack };
    for (const { l, id } of outs.get(node.id) ?? []) {
      let ok = true;
      if (l.if !== undefined && String(l.if).trim() !== '') {
        try { ok = !!evalExpr(String(l.if).replace(/^\s*=/, ''), sc); }
        catch (er) { warn('warn', `Lien ${l.from} → ${l.to} : condition « ${l.if} » : ${(er as Error).message}`, undefined, id); ok = false; }
      }
      if (!ok) continue;
      push({ t: t1, node: l.to, link: id, weight: l.weight ?? 1, tok });
    }
  }

  for (const [k, tr] of T) tl.tracks[k] = tr.bake();
  // ambiance d'ouverture : si le premier plan est une coupe franche, son ambiance vaut dès t = 0 (sinon elle resterait invisible jusqu'à la coupe)
  const cams = new Map(g.nodes.filter((n) => n.type === 'camera').map((n) => [n.id, n.params.ambiance]));
  const cam0 = tl.execs.filter((x) => cams.has(x.nodeId)).sort((x, y) => x.t0 - y.t0 || x.t1 - y.t1)[0];
  const open0 = cam0 && cams.get(cam0.nodeId);
  if (cam0 && cam0.t0 > 1e-9 && cam0.t1 - cam0.t0 < 1e-9 && isLook(open0) && open0 !== DEFAULT_LOOK && tl.tracks['cam.ambiance']) {
    tl.tracks['cam.ambiance'].unshift({ t: 0, v: open0, step: true });
    tl.tracks['cam.ambianceFrom'].unshift({ t: 0, v: open0, step: true });
    tl.tracks['cam.ambianceMix'].unshift({ t: 0, v: 1, step: true });
  }
  tl.duration = Math.max(endT, ...tl.execs.map((x) => x.t1), 0);
  if (!tl.endReached) warn('warn', 'Aucune branche n\'atteint End.');
  tl.ms = Date.now() - t00;
  return tl;
}

export { evalTrack };
