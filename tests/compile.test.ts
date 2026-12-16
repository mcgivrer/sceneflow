import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile } from '../src/lib/compile';
import { exampleGraph } from '../src/lib/example';
import { evalTrack } from '../src/lib/tracks';
import type { Graph, NodeDef, LinkDef } from '../src/lib/types';

const N = (id: string, type: NodeDef['type'], params: NodeDef['params'] = {}, extra: Partial<NodeDef> = {}): NodeDef => ({ id, type, params, ...extra });
const G = (nodes: NodeDef[], links: LinkDef[], seed = 1): Graph => ({ scenario: 't', seed, nodes, links });
const strip = (t: any) => JSON.stringify({ ...t, ms: 0 });

test('boucle ×6 produit 6 instances', () => {
  const g = G([N('start', 'start'), N('l', 'loop', { count: 6 }), N('o', 'object', { shape: 'box', pos: ['= i*2', 0, 0], scale: 1, color: '#ffffff', material: 'matte' }), N('end', 'end')],
    [{ from: 'start', to: 'l' }, { from: 'l', to: 'o', if: '!done' }, { from: 'o', to: 'l' }, { from: 'l', to: 'end', if: 'done' }]);
  const tl = compile(g);
  const inst = Object.keys(tl.entities).filter((k) => k.startsWith('o#'));
  assert.deepEqual(inst, ['o#0', 'o#1', 'o#2', 'o#3', 'o#4', 'o#5']);
  assert.deepEqual(evalTrack(tl.tracks['o#3.pos'], 0), [6, 0, 0]);
  assert.ok(tl.endReached);
  assert.equal(tl.problems.filter((p) => p.level === 'error').length, 0);
});

test('if oriente le flux selon la graine', () => {
  const mk = (seed: number) => compile(G([N('start', 'start'), N('a', 'wait', {}, { duration: 1 }), N('b', 'wait', {}, { duration: 2 }), N('end', 'end')],
    [{ from: 'start', to: 'a', if: 'seed % 2 === 0' }, { from: 'start', to: 'b', if: 'seed % 2 !== 0' }, { from: 'a', to: 'end' }, { from: 'b', to: 'end' }], seed));
  const pair = mk(2), impair = mk(3);
  assert.ok(pair.execs.some((e) => e.nodeId === 'a') && !pair.execs.some((e) => e.nodeId === 'b'));
  assert.ok(impair.execs.some((e) => e.nodeId === 'b') && !impair.execs.some((e) => e.nodeId === 'a'));
  assert.equal(pair.duration, 1); assert.equal(impair.duration, 2);
});

test('liens parallèles : tous les liens vrais partent', () => {
  const tl = compile(G([N('start', 'start'), N('a', 'wait', {}, { duration: 1 }), N('b', 'wait', {}, { duration: 3 }), N('end', 'end')],
    [{ from: 'start', to: 'a' }, { from: 'start', to: 'b' }, { from: 'a', to: 'end' }, { from: 'b', to: 'end' }]));
  assert.equal(tl.duration, 3);
  assert.equal(tl.execs.filter((e) => e.nodeId === 'end').length, 2);
});

test('dose et mélange de deux caméras', () => {
  const cam = (id: string, x: number) => N(id, 'camera', { pos: [x, 0, 0], look: '0,0,0', lens: 35 }, { duration: 2 });
  const g = G([N('start', 'start'), cam('c1', 10), cam('c2', 20), N('end', 'end')],
    [{ from: 'start', to: 'c1', weight: 0.6 }, { from: 'start', to: 'c2', weight: 0.4 }, { from: 'c1', to: 'end' }, { from: 'c2', to: 'end' }]);
  const tl = compile(g);
  const p0 = evalTrack(tl.tracks['cam.pos'], 0) as number[];
  const p1 = evalTrack(tl.tracks['cam.pos'], 2) as number[];
  const pm = evalTrack(tl.tracks['cam.pos'], 1) as number[];
  assert.ok(Math.abs(p0[0] - 0) < 1e-6);
  // 0 + 0.6*(10-0) + 0.4*(20-0) = 14
  assert.ok(Math.abs(p1[0] - 14) < 1e-6, String(p1[0]));
  assert.ok(Math.abs(pm[0] - 7) < 1e-6);
  // dose sur un objet = échelle
  const g2 = G([N('start', 'start'), N('o', 'object', { shape: 'box', pos: [0, 0, 0], scale: 2, color: '#fff', material: 'matte' }), N('end', 'end')],
    [{ from: 'start', to: 'o', weight: 0.5 }, { from: 'o', to: 'end' }]);
  assert.equal(evalTrack(compile(g2).tracks['o.scale'], 0), 1);
});

test('boucle sans sortie rejetée', () => {
  const g = G([N('start', 'start'), N('l', 'loop', { count: 3 }), N('o', 'object'), N('end', 'end')],
    [{ from: 'start', to: 'l' }, { from: 'l', to: 'o' }, { from: 'o', to: 'l' }]);
  const tl = compile(g);
  assert.ok(tl.problems.some((p) => p.level === 'error' && /Boucle l/.test(p.msg)));
  assert.equal(tl.execs.length, 0);
});

test('cycle sans nœud Boucle rejeté', () => {
  const g = G([N('start', 'start'), N('a', 'wait'), N('b', 'wait'), N('end', 'end')],
    [{ from: 'start', to: 'a' }, { from: 'a', to: 'b' }, { from: 'b', to: 'a' }, { from: 'b', to: 'end' }]);
  assert.ok(compile(g).problems.some((p) => /Cycle sans nœud Boucle/.test(p.msg)));
});

test('garde-fou : boucle à très grand compte', () => {
  const g = G([N('start', 'start'), N('l', 'loop', { count: 100000 }), N('w', 'wait', {}, { duration: 0 }), N('end', 'end')],
    [{ from: 'start', to: 'l' }, { from: 'l', to: 'w', if: '!done' }, { from: 'w', to: 'l' }, { from: 'l', to: 'end', if: 'done' }]);
  const tl = compile(g, 1, { maxSteps: 500 });
  assert.ok(tl.problems.some((p) => p.level === 'error' && /Limite/.test(p.msg)));
});

test('déterminisme à graine égale, variation sinon', () => {
  const g = exampleGraph();
  assert.equal(strip(compile(g, 7)), strip(compile(g, 7)));
  assert.notEqual(strip(compile(g, 7)), strip(compile(g, 8)));
});

test('scénario d\'exemple', () => {
  const tl = compile(exampleGraph());
  assert.equal(tl.problems.filter((p) => p.level === 'error').length, 0, JSON.stringify(tl.problems));
  assert.equal(Object.keys(tl.entities).filter((k) => k.startsWith('lamp#')).length, 6);
  assert.ok(tl.endReached);
  assert.ok(tl.duration > 4 && tl.duration < 20);
  const lampKeys = tl.tracks['lamp#2.intensity'];
  assert.ok(lampKeys.length > 60, 'courbe de scintillement cuite');
  // seed 7 : impair → le héros se retourne ; pas de marche
  assert.ok(tl.execs.some((e) => e.nodeId === 'turn') && !tl.execs.some((e) => e.nodeId === 'walk'));
  assert.ok(compile(exampleGraph(), 8).execs.some((e) => e.nodeId === 'walk'));
});

test('la caméra suit une entité mobile (piste de cible)', async () => {
  const { cameraLook } = await import('../src/lib/camera');
  const g = G([N('start', 'start'), N('h', 'object', { shape: 'character', pos: [0, 0, 0], scale: 1, color: '#fff', material: 'matte' }),
    N('c', 'camera', { pos: [0, 2, 10], look: 'h', lens: 35 }, { duration: 0 }),
    N('a', 'animate', { target: 'h', move: [10, 0, 0], rotate: null, scale: null, color: null, intensity: null, relative: false }, { duration: 4 }), N('end', 'end')],
    [{ from: 'start', to: 'h' }, { from: 'h', to: 'c' }, { from: 'c', to: 'a' }, { from: 'a', to: 'end' }]);
  const tl = compile(g);
  assert.equal(tl.problems.filter((p) => p.level === 'error').length, 0);
  assert.ok(Math.abs(cameraLook(tl, 0)[0] - 0) < 1e-6);
  assert.ok(Math.abs(cameraLook(tl, 2)[0] - 5) < 1e-6);
  assert.ok(Math.abs(cameraLook(tl, 4)[0] - 10) < 1e-6);
});

const envGraph = (params: Record<string, any>, dur = 0, seed = 1) => G([N('start', 'start'), N('e', 'environment', params, { duration: dur }), N('end', 'end')],
  [{ from: 'start', to: 'e' }, { from: 'e', to: 'end' }], seed);

test('saison : fondu du feuillage sur la durée du nœud, hiver = pas de feuilles', () => {
  const g = G([N('start', 'start'), N('a', 'environment', { preset: 'forest', time: 'day', weather: 'clear', season: 'summer' }), N('b', 'environment', { preset: 'forest', time: 'day', weather: 'clear', season: 'winter' }, { duration: 4 }), N('end', 'end')],
    [{ from: 'start', to: 'a' }, { from: 'a', to: 'b' }, { from: 'b', to: 'end' }]);
  const tl = compile(g);
  assert.equal(evalTrack(tl.tracks['env.leaf'], 0), 1);
  const mid = evalTrack(tl.tracks['env.leaf'], 2) as number;
  assert.ok(mid > 0.2 && mid < 0.8, String(mid));
  assert.equal(evalTrack(tl.tracks['env.leaf'], 4), 0);
  assert.ok((evalTrack(tl.tracks['env.snowBase'], 4) as number) > 0.4);
  assert.equal(evalTrack(tl.tracks['env.preset'], 1), 'forest');
});

test('météo : orage et neige pilotent leurs pistes', () => {
  const st = compile(envGraph({ preset: 'sf-street', time: 'night', weather: 'storm', season: 'summer' }));
  assert.equal(evalTrack(st.tracks['env.storm'], 0), 1);
  assert.ok((evalTrack(st.tracks['env.rain'], 0) as number) > 1);
  const sn = compile(envGraph({ preset: 'mountain', time: 'day', weather: 'snow', season: 'winter' }));
  assert.equal(evalTrack(sn.tracks['env.snow'], 0), 1);
});

test('météo « auto » : déterministe selon la graine, pondérée par la saison', async () => {
  const { lightning } = await import('../src/lib/tracks');
  const wx = (season: string, seed: number) => {
    const tl = compile(envGraph({ preset: 'forest', time: 'day', weather: 'auto', season }, 0, seed));
    return (evalTrack(tl.tracks['env.snow'], 0) as number) > 0.5 ? 'snow' : (evalTrack(tl.tracks['env.rain'], 0) as number) > 0.5 ? 'rain' : 'other';
  };
  assert.equal(wx('winter', 42), wx('winter', 42));
  let w = 0, s = 0;
  for (let i = 1; i <= 200; i++) { if (wx('winter', i) === 'snow') w++; if (wx('summer', i) === 'snow') s++; }
  assert.ok(w > 50 && w < 110, 'neige en hiver ' + w);
  assert.equal(s, 0);
  assert.equal(lightning(7, 3.3).f, lightning(7, 3.3).f);
  let any = 0; for (let t = 0; t < 30; t += 0.1) if (lightning(7, t).f > 0.5) any++;
  assert.ok(any > 3);
});
