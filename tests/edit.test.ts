import { test } from 'node:test';
import assert from 'node:assert/strict';
import { offsetScalar, offsetVec, nextSelection, mergeSelection, transformStates, writeGesture, activeCameraNodes, writeCamera, entitiesOfNode, nodeCounts } from '../src/lib/edit';
import { compile } from '../src/lib/compile';
import { exampleGraph } from '../src/lib/example';
import { evalTrack } from '../src/lib/tracks';
import { lensToFov } from '../src/lib/catalog';

test('offsetScalar : nombres et expressions (jamais d\'expression perdue)', () => {
  assert.equal(offsetScalar(1, 0.5), 1.5);
  assert.equal(offsetScalar('= -6 + i*2.4', 0.5), '= -6 + i*2.4 + 0.5');
  assert.equal(offsetScalar('= -6 + i*2.4 + 0.5', 0.5), '= -6 + i*2.4 + 1');
  assert.equal(offsetScalar('= -6 + i*2.4 + 0.5', -0.5), '= -6 + i*2.4');
  assert.equal(offsetScalar('= i*2', -1), '= i*2 - 1');
  assert.equal(offsetScalar('= -6', 1), '= -6 + 1');
  assert.ok(String(offsetScalar('= Math.sin(i)', 2)).startsWith('= Math.sin(i)'));
  assert.deepEqual(offsetVec([1, '= i', 3], [1, 1, 1]), [2, '= i + 1', 4]);
  assert.equal(offsetVec('= [i,0,0]', [1, 0, 0]), null);
});

test('sélection : clic, Maj+clic, fond, rectangle', () => {
  assert.deepEqual(nextSelection([], 'a', false), ['a']);
  assert.deepEqual(nextSelection(['a'], 'b', true), ['a', 'b']);
  assert.deepEqual(nextSelection(['a', 'b'], 'a', true), ['b']);
  assert.deepEqual(nextSelection(['a'], null, false), []);
  assert.deepEqual(nextSelection(['a'], null, true), ['a']);
  assert.deepEqual(mergeSelection(['a'], ['b', 'a'], true), ['a', 'b']);
  assert.deepEqual(mergeSelection(['a'], ['b'], false), ['b']);
});

test('déplacer une instance de boucle : le nœud garde son expression, toutes les instances suivent', () => {
  const g = exampleGraph();
  const tl = compile(g);
  const x0 = (evalTrack(tl.tracks['pole#0.pos'], 10) as number[])[0];
  const r = writeGesture(g, tl, 10, ['pole#2'], { kind: 'move', delta: [0.5, 0, 0] });
  assert.deepEqual(r.nodes, ['pole']);
  assert.equal((g.nodes.find((n) => n.id === 'pole')!.params.pos as any[])[0], '= -6 + i*2.4 + 0.5');
  const tl2 = compile(g);
  for (let i = 0; i < 6; i++) assert.ok(Math.abs((evalTrack(tl2.tracks[`pole#${i}.pos`], 10) as number[])[0] - (-6 + i * 2.4 + 0.5)) < 1e-6);
  assert.ok(Math.abs((evalTrack(tl2.tracks['pole#0.pos'], 10) as number[])[0] - x0 - 0.5) < 1e-6);
  assert.deepEqual(r.warnings, []);
});

test('rotation d\'un objet : écrit rot, position inchangée ; lumière : aim', () => {
  const g = exampleGraph();
  const tl = compile(g);
  const r = writeGesture(g, tl, 0.1, ['sign'], { kind: 'rotate', axis: [0, 1, 0], angle: Math.PI / 2, pivot: [0, 0, 0], orbit: false });
  assert.deepEqual(r.nodes, ['sign']);
  const rot = g.nodes.find((n) => n.id === 'sign')!.params.rot as number[];
  assert.ok(Math.abs(rot[1] - 70) < 1e-2, String(rot)); // -20 + 90
  assert.deepEqual(g.nodes.find((n) => n.id === 'sign')!.params.pos, [3.6, 0, -3]);
});

test('sélection multiple : déplacement commun, rotation de groupe autour du pivot', () => {
  const g = exampleGraph();
  const tl = compile(g);
  const mv = writeGesture(g, tl, 0.1, ['hero', 'sign'], { kind: 'move', delta: [1, 0, -1] });
  assert.deepEqual(mv.nodes.sort(), ['hero', 'sign']);
  assert.deepEqual(g.nodes.find((n) => n.id === 'hero')!.params.pos, [1, 0, 0]);
  const g2 = exampleGraph(); const tl2 = compile(g2);
  // pivot au milieu de hero (0,0,1) et sign (3.6,0,-3) ; rotation 180° autour de Y : les positions s'échangent par symétrie
  const pv: [number, number, number] = [1.8, 0, -1];
  const rr = writeGesture(g2, tl2, 0.1, ['hero', 'sign'], { kind: 'rotate', axis: [0, 1, 0], angle: Math.PI, pivot: pv, orbit: true });
  assert.equal(rr.nodes.length, 2);
  const hp = g2.nodes.find((n) => n.id === 'hero')!.params.pos as number[];
  assert.ok(Math.abs(hp[0] - 3.6) < 1e-2 && Math.abs(hp[2] - (-3)) < 1e-2, String(hp));
});

test('transformStates : rotation de 90° autour de Y d\'un point', () => {
  const [s] = transformStates([{ id: 'a', kind: 'object', pos: [1, 0, 0], rot: [0, 0, 0] }], { kind: 'rotate', axis: [0, 1, 0], angle: Math.PI / 2, pivot: [0, 0, 0], orbit: true });
  assert.ok(Math.abs(s.pos[2] + 1) < 1e-9 && Math.abs(s.pos[0]) < 1e-9);
  assert.ok(Math.abs(s.rot[1] - 90) < 1e-6);
});

test('avertissement si la position est pilotée par Animer à l\'instant t', () => {
  const g = exampleGraph(); g.seed = 8;
  const tl = compile(g);
  const early = writeGesture(exampleGraph(), compile(exampleGraph(), 8), 0.1, ['hero'], { kind: 'move', delta: [1, 0, 0] });
  assert.deepEqual(early.warnings, []);
  const late = writeGesture(g, tl, 10, ['hero'], { kind: 'move', delta: [1, 0, 0] });
  assert.equal(late.warnings.length, 1);
  assert.match(late.warnings[0], /walk/);
  assert.deepEqual(g.nodes.find((n) => n.id === 'hero')!.params.pos, [1, 0, 1]);   // point de départ seulement
});

test('caméra du plan : nœud actif et écriture pos/regard/focale', () => {
  const g = exampleGraph(); const tl = compile(g);
  assert.equal(activeCameraNodes(g, tl, 0)[0] !== undefined, true);
  assert.deepEqual(activeCameraNodes(g, tl, 0), ['cam1', 'camA', 'camB']);          // rien de démarré : ordre du graphe
  assert.deepEqual([...activeCameraNodes(g, tl, 7)].sort(), ['cam1', 'camA', 'camB']);   // tous démarrés à 6,4 s
  const n = g.nodes.find((x) => x.id === 'cam1')!;
  writeCamera(n, [1, 2, 3], [0, 1, 0], lensToFov(50));
  assert.deepEqual(n.params.pos, [1, 2, 3]); assert.equal(n.params.look, '0,1,0'); assert.ok(Math.abs((n.params.lens as number) - 50) < 0.1);
  assert.deepEqual(entitiesOfNode(tl, 'lamp').length, 6);
  assert.deepEqual(nodeCounts(tl, ['lamp#0', 'lamp#1', 'hero']), { lamp: 2, hero: 1 });
});
