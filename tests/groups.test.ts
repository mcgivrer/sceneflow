import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  IDENT, apply, canPlace, centerOf, chain, childGroups, compose, createGroup, dropGroup, effective, eulerOf, freeGroupId, groupStates, invert, localSim, mapPoint, membersOf,
  moveGroup, parentOf, placeIn, quatOf, restWorld, setPivot, treeRows, ungroup, worldPos
} from '../src/lib/groups';
import type { V3 } from '../src/lib/groups';
import { compile } from '../src/lib/compile';
import { exampleGraph } from '../src/lib/example';
import { DSL_SCHEMA, INTENT_SCHEMA, OPS_SCHEMA, graphToJson, graphToYaml, parseDsl } from '../src/lib/dsl';
import { evalTrack, mulberry32 } from '../src/lib/tracks';
import { cameraLook } from '../src/lib/camera';
import { entityStates, writeGesture } from '../src/lib/edit';
import { groupPath, groupsInOrder, placeItems, sceneMenu } from '../src/lib/scenemenu';
import { ICON_IDS } from '../src/lib/icons';
import { copyNodes, pasteNodes } from '../src/lib/nodemenu';
import type { Graph, Timeline } from '../src/lib/types';

const close = (a: readonly number[] | null, b: readonly number[], eps = 2e-3, m = '') => { assert.ok(a, m + ' : valeur absente'); a!.forEach((x, i) => assert.ok(Math.abs(x - b[i]) < eps, `${m} [${a}] ≠ [${b}]`)); };
/** Scène d'essai : une boucle de 3 poteaux (position en expression), un héros, une lampe, une animation. */
function scene(): Graph {
  return {
    scenario: 't', seed: 3, layout: {},
    nodes: [
      { id: 'start', type: 'start', params: {} },
      { id: 'decor', type: 'environment', params: { preset: 'studio', time: 'day', weather: 'clear', season: 'summer' } },
      { id: 'hero', type: 'object', name: 'Héros', params: { shape: 'character', pos: [1, 0, 2], rot: [0, 30, 0], scale: 1, color: '#ff0000', material: 'matte' } },
      { id: 'lamp', type: 'light', name: 'Lampe', params: { kind: 'spot', pos: [2, 3, 0], aim: [1, 0, 2], color: '#ffffff', intensity: 4 } },
      { id: 'loop', type: 'loop', params: { count: 3 } },
      { id: 'pole', type: 'object', params: { shape: 'lamppost', pos: ['= -2 + i*2', 0, -1], rot: [0, '= i*10', 0], scale: 1, color: '#00ff00', material: 'metal' } },
      { id: 'cam', type: 'camera', params: { pos: [0, 2, 10], look: 'hero', lens: 35 } },
      { id: 'walk', type: 'animate', params: { target: 'hero', move: [1, 0, -3], rotate: null, scale: null, color: null, intensity: null, relative: false }, duration: 2 },
      { id: 'end', type: 'end', params: {} }
    ],
    links: [
      { from: 'start', to: 'decor' }, { from: 'decor', to: 'hero' }, { from: 'hero', to: 'lamp' }, { from: 'lamp', to: 'loop' }, { from: 'loop', to: 'pole', if: '!done' }, { from: 'pole', to: 'loop' },
      { from: 'loop', to: 'cam', if: 'done' }, { from: 'cam', to: 'walk' }, { from: 'walk', to: 'end' }
    ]
  };
}
const node = (g: Graph, id: string) => g.nodes.find((n) => n.id === id)!;
const errs = (tl: Timeline) => tl.problems.filter((p) => p.level === 'error').map((p) => p.msg);
/** Positions monde de toutes les entités à plusieurs instants : l'empreinte « rien n'a bougé à l'écran ». */
function stamp(g: Graph, times = [0, 1, 2]) { const tl = compile(g); assert.deepEqual(errs(tl), []); return Object.fromEntries(times.flatMap((t) => Object.values(tl.entities).filter((e) => e.kind === 'object' || e.kind === 'light').map((e) => [`${e.id}@${t}`, worldPos(tl, e.id, t)]))) as Record<string, V3 | null>; }
function same(a: Record<string, V3 | null>, b: Record<string, V3 | null>, m: string) { assert.deepEqual(Object.keys(a).sort(), Object.keys(b).sort()); for (const k of Object.keys(a)) if (a[k]) close(b[k], a[k]!, 4e-3, `${m} ${k}`); }

test('maths : mêmes rotations que three.js (ordre YXZ), composition et inverse', () => {
  const r = mulberry32(5), R = () => (r() - 0.5) * 360;
  for (let k = 0; k < 200; k++) {
    const e = [R() / 2.1, R(), R()], q = new THREE.Quaternion().setFromEuler(new THREE.Euler(e[0] * Math.PI / 180, e[1] * Math.PI / 180, e[2] * Math.PI / 180, 'YXZ'));
    const m = quatOf(e), dot = Math.abs(m[0] * q.x + m[1] * q.y + m[2] * q.z + m[3] * q.w); assert.ok(dot > 1 - 1e-9, 'quaternion ' + e);
    const back = quatOf(eulerOf(m)), d2 = Math.abs(back.reduce((s, x, i) => s + x * m[i], 0)); assert.ok(d2 > 1 - 1e-9, 'euler ' + e);
    const A = localSim([R(), R(), R()], [R(), R(), R()], 0.3 + r() * 3, [r(), r(), r()]), B = localSim([r(), r(), r()], e, 0.5 + r()), v = [r() * 5, r() * 5, r() * 5];
    close(apply(compose(A, B), v), apply(A, apply(B, v)), 1e-6); close(apply(invert(A), apply(A, v)), v, 1e-6);
  }
  close(apply(localSim([0, 0, 0], [0, 90, 0], 2, [1, 0, 0]), [1, 0, 0]), [1, 0, 0], 1e-9, 'le pivot ne bouge pas');
});

test('DSL : les groupes font l\'aller-retour YAML et JSON, sans valeurs par défaut', () => {
  const g = scene(); g.groups = { rue: { id: 'rue', name: 'Rue', pos: [1, 0, 0], rot: [0, 0, 0], scale: 1, locked: true, shadows: false }, lampes: { id: 'lampes', parent: 'rue', material: 'gold', color: '#ffcc00', emissive: 1.5, intensity: 0.5, hidden: true, scale: 2, pivot: [0, 1, 0], rot: [0, 45, 0] } };
  node(g, 'pole').group = 'lampes'; node(g, 'hero').group = 'rue'; node(g, 'hero').hidden = true; node(g, 'lamp').locked = true;
  for (const txt of [graphToYaml(g), graphToJson(g)]) {
    const r = parseDsl(txt); assert.deepEqual(r.errors, []);
    assert.deepEqual(r.graph!.groups, { rue: { id: 'rue', name: 'Rue', pos: [1, 0, 0], locked: true, shadows: false }, lampes: g.groups.lampes });
    assert.equal(node(r.graph!, 'pole').group, 'lampes'); assert.equal(node(r.graph!, 'hero').hidden, true); assert.equal(node(r.graph!, 'lamp').locked, true);
    assert.equal(node(r.graph!, 'pole').params.group, undefined, 'group n\'est pas un paramètre');
  }
  assert.ok(!graphToYaml(scene()).includes('groups:'), 'sans groupe, rien n\'est ajouté');
  const bad = parseDsl('nodes: { start: { type: start }, end: { type: end } }\nlinks: [{ from: start, to: end }]\ngroups: { a: { pos: ["= i", 0, 0], scale: -1, color: rouge }, b: 3, c: }');
  assert.equal(bad.errors.length, 4); assert.deepEqual(Object.keys(bad.graph!.groups!), ['a', 'c']);
});

test('schémas : groupes décrits dans le DSL, absents de ce que Nano peut produire', () => {
  assert.ok((DSL_SCHEMA as any).properties.groups); assert.ok((DSL_SCHEMA as any).properties.nodes.additionalProperties.properties.group);
  const s = JSON.stringify([DSL_SCHEMA, INTENT_SCHEMA, OPS_SCHEMA]); assert.ok(!s.includes('maxLength'));
  assert.ok(!JSON.stringify([INTENT_SCHEMA, OPS_SCHEMA]).includes('groups'));
});

test('validation : groupe inconnu, cycle, identifiant en double ou réservé, type non rangeable', () => {
  const msgs = (f: (g: Graph) => void) => { const g = scene(); f(g); return compile(g).problems; };
  assert.ok(msgs((g) => { node(g, 'hero').group = 'nulle'; }).some((p) => p.level === 'warn' && /nulle/.test(p.msg) && p.nodeId === 'hero'));
  const cyc = msgs((g) => { g.groups = { a: { id: 'a', parent: 'b' }, b: { id: 'b', parent: 'a' } }; node(g, 'hero').group = 'a'; });
  assert.ok(cyc.some((p) => p.level === 'error' && /contenu dans lui-même|cycle/i.test(p.msg) && !p.fatal));
  assert.ok(msgs((g) => { g.groups = { hero: { id: 'hero' } }; }).some((p) => p.fatal));
  assert.ok(msgs((g) => { g.groups = { env: { id: 'env' } }; }).some((p) => p.fatal));
  assert.ok(msgs((g) => { g.groups = { a: { id: 'a' } }; node(g, 'cam').group = 'a'; }).some((p) => p.level === 'warn' && p.nodeId === 'cam'));
  assert.ok(msgs((g) => { g.groups = { a: { id: 'a', parent: 'zz' } }; }).some((p) => p.groupId === 'a' && /zz/.test(p.msg)));
});

test('un cycle de parents ne bloque ni la compilation ni l\'arbre', () => {
  const g = scene(); g.groups = { a: { id: 'a', parent: 'b', pos: [1, 0, 0] }, b: { id: 'b', parent: 'a' } }; node(g, 'hero').group = 'a';
  const tl = compile(g); close(worldPos(tl, 'hero', 0), [2, 0, 2]);
  assert.deepEqual(treeRows(g, tl).filter((r) => r.kind === 'group').map((r) => [r.id, r.depth]), [['a', 0], ['b', 0]]);
});

test('compilation : une scène sans groupe est inchangée ; un groupe neutre ne change aucune piste existante', () => {
  const a = compile(scene()), g = scene(); g.groups = { x: { id: 'x' } }; node(g, 'hero').group = 'x'; const b = compile(g);
  for (const k of Object.keys(a.tracks)) assert.deepEqual(b.tracks[k], a.tracks[k], k);
  assert.ok(!Object.values(a.entities).some((e) => e.kind === 'group')); assert.equal(b.entities.x.kind, 'group'); assert.equal(b.entities.hero.group, 'x');
});

test('transformation : le groupe déplace, tourne autour du pivot, s\'emboîte, et ses instances de boucle suivent', () => {
  const g = scene(); g.groups = { ext: { id: 'ext', pos: [10, 0, 0] }, int: { id: 'int', parent: 'ext', rot: [0, 90, 0], pivot: [0, 0, -1], scale: 2 } }; node(g, 'pole').group = 'int';
  const tl = compile(g);
  close(worldPos(tl, 'pole#1', 2), [10, 0, -1], 1e-3, 'au pivot');           // le poteau central est sur le pivot
  close(worldPos(tl, 'pole#2', 2), [10, 0, -5], 1e-3, 'instance suivante');   // +2 en x, tourné de 90° et doublé → −4 en z
  close(worldPos(tl, 'int', 2), [10, 0, -1], 1e-3, 'pivot du groupe');
  close(groupStates(tl, 2).get('int')!.sim.p, restWorld(g, 'int').p, 1e-6);
});

test('Animer un groupe : tout le contenu suit ; la caméra vise la position finale, pas la position locale', () => {
  const g = scene(); g.groups = { v: { id: 'v' } }; node(g, 'hero').group = 'v'; node(g, 'lamp').group = 'v';
  node(g, 'walk').params = { ...node(g, 'walk').params, target: 'v', move: [0, 0, 6], intensity: 0 };
  const tl = compile(g); assert.deepEqual(errs(tl), []); assert.ok(!tl.problems.some((p) => /introuvable/.test(p.msg)));
  close(worldPos(tl, 'hero', 0), [1, 0, 2]); close(worldPos(tl, 'hero', 1), [1, 0, 5]); close(worldPos(tl, 'hero', 2), [1, 0, 8]);
  assert.ok(Math.abs(groupStates(tl, 1).get('v')!.dim - 0.5) < 1e-3, 'intensité : multiplicateur des lampes'); assert.equal(evalTrack(tl.tracks['lamp.intensity'], 2), 4);
  close(cameraLook(tl, 2), [1, 1.3, 8], 1e-3, 'visée');
  node(g, 'cam').params.look = 'v'; close(cameraLook(compile(g), 2), [0, 0, 6], 1e-3, 'visée du groupe');
});

test('Animer la couleur d\'un groupe agit sur ses objets, pas sur ses lampes', () => {
  const g = scene(); g.groups = { v: { id: 'v' }, w: { id: 'w', parent: 'v' } }; node(g, 'hero').group = 'w'; node(g, 'lamp').group = 'v';
  node(g, 'walk').params = { ...node(g, 'walk').params, target: 'v', move: null, color: '#0000ff' };
  const tl = compile(g); close(evalTrack(tl.tracks['hero.color'], 2) as number[], [0, 0, 1]); close(evalTrack(tl.tracks['lamp.color'], 2) as number[], [1, 1, 1]);
});

test('propriétés communes : le groupe le plus proche l\'emporte ; masqué et verrouillé s\'héritent', () => {
  const g = scene(); g.groups = { a: { id: 'a', material: 'gold', color: '#0000ff', emissive: 2, hidden: true, shadows: false }, b: { id: 'b', parent: 'a', material: 'metal', locked: true } }; node(g, 'hero').group = 'b';
  const e = effective(g, node(g, 'hero')); assert.deepEqual([e.material, e.color, e.emissive, e.hidden, e.locked, e.shadows], ['metal', '#0000ff', 2, true, true, false]);
  assert.deepEqual([e.from.material, e.from.color, e.from.hidden, e.from.locked], ['b', 'a', 'a', 'b']);
  const tl = compile(g), f = tl.entities.hero.fixed; assert.deepEqual([f.material, f.emissive, f.hidden, f.locked, f.noShadow], ['metal', 2, true, true, true]);
  close(evalTrack(tl.tracks['hero.color'], 0) as number[], [0, 0, 1]); assert.equal(tl.entities.lamp.fixed.hidden, undefined);
  assert.equal(node(g, 'hero').params.material, 'matte', 'le nœud garde son propre matériau');
});

test('grouper : dans le plus proche groupe commun, sans rien déplacer', () => {
  const g = scene(), before = stamp(g);
  const { id, warnings } = createGroup(g, ['hero', 'pole', 'cam'], [], { name: 'Rue & néons', pivot: [1, 0, 0] });
  assert.equal(id, 'rue_neons'); assert.deepEqual(warnings, []); assert.deepEqual(membersOf(g, id).map((n) => n.id), ['hero', 'pole'], 'une caméra ne se range pas'); assert.equal(node(g, 'cam').group, undefined);
  same(before, stamp(g), 'grouper');
  const sub = createGroup(g, ['hero'], [], { name: 'Sous' }); assert.equal(g.groups![sub.id].parent, id, 'créé à l\'intérieur'); same(before, stamp(g), 'sous-groupe');
  const mix = createGroup(g, ['lamp'], [sub.id], { name: 'Mixte' }); assert.equal(g.groups![mix.id].parent, undefined, 'racine : seul ancêtre commun'); assert.equal(parentOf(g, sub.id), mix.id);
  same(before, stamp(g), 'mixte');
});

test('changer de groupe ou dissocier garde la place de tout, animations et expressions comprises', () => {
  const g = scene(); g.groups = { a: { id: 'a', pos: [3, 1, -2], rot: [0, 40, 0], scale: 1.5, pivot: [1, 0, 0] }, b: { id: 'b', parent: 'a', pos: [0, 0, 4], rot: [0, -90, 0] }, c: { id: 'c', rot: [0, 15, 0], scale: 0.5 } };
  for (const i of ['hero', 'pole', 'lamp']) node(g, i).group = 'b';
  const ref = stamp(g);
  const w1 = placeIn(g, ['hero', 'pole'], [], 'c'); assert.deepEqual(w1, []); same(ref, stamp(g), 'vers c');
  assert.match(String((node(g, 'pole').params.pos as any[])[0]), /^= \(-2 \+ i\*2\)\*/, 'expression conservée'); assert.match(String((node(g, 'pole').params.rot as any[])[1]), /^= i\*10 [+-] /);
  placeIn(g, [], ['b'], 'c'); same(ref, stamp(g), 'groupe b vers c');
  ungroup(g, 'c'); assert.equal(g.groups!.c, undefined); same(ref, stamp(g), 'dissocier c'); assert.equal(parentOf(g, 'b'), undefined);
  ungroup(g, 'b'); ungroup(g, 'a'); assert.equal(g.groups, undefined, 'plus aucun groupe : rien dans le DSL'); same(ref, stamp(g), 'tout dissocié');
  assert.ok(g.nodes.every((n) => n.group === undefined));
});

test('changement de repère : rotation quelconque, scripts et cibles perdues sont signalés', () => {
  const g = scene(); g.groups = { a: { id: 'a', rot: [30, 0, 0] } }; node(g, 'pole').group = 'a'; node(g, 'hero').group = 'a';
  node(g, 'walk').type = 'script'; node(g, 'walk').code = 'return { pos: [0,0,0] };';
  const w = placeIn(g, ['pole', 'hero'], [], undefined); assert.ok(w.some((x) => /pole\.rot/.test(x))); assert.ok(w.some((x) => /script/i.test(x)));
  const h = scene(); h.groups = { a: { id: 'a' } }; node(h, 'walk').params.target = 'a'; assert.ok(ungroup(h, 'a').some((x) => /cible/.test(x)));
  assert.deepEqual(mapPoint(['= i', 0, 2], localSim([1, 0, 0])), ['= i + 1', 0, 2]); assert.equal(mapPoint('= [i,0,0]', IDENT), null);
});

test('un groupe ne se range pas dans lui-même ; supprimer, ordonner, identifiants libres', () => {
  const g = scene(); g.groups = { a: { id: 'a' }, b: { id: 'b', parent: 'a' }, c: { id: 'c' } }; node(g, 'hero').group = 'b';
  assert.equal(canPlace(g, ['a'], 'b'), false); assert.equal(canPlace(g, ['a'], 'a'), false); assert.equal(placeIn(g, [], ['a'], 'b').length, 1); assert.deepEqual(chain(g, 'b'), ['b', 'a']);
  assert.equal(moveGroup(g, 'c', -1), true); assert.deepEqual(childGroups(g).map((x) => x.id), ['c', 'a']); assert.equal(moveGroup(g, 'c', -1), false);
  assert.equal(freeGroupId(g, 'Hero'), 'hero_2'); assert.equal(freeGroupId(g, 'env'), 'env_2'); assert.equal(freeGroupId(g, '¿?'), 'groupe');
  assert.deepEqual(dropGroup(g, 'a'), ['hero']); assert.deepEqual(Object.keys(g.groups!), ['c']);
});

test('déplacer le pivot ne bouge pas le contenu ; centre conseillé au sol', () => {
  const g = scene(); g.groups = { a: { id: 'a', pos: [3, 0, 1], rot: [10, 40, 5], scale: 1.5 } }; node(g, 'hero').group = 'a';
  node(g, 'walk').params = { ...node(g, 'walk').params, target: 'a', move: [3, 0, 7] }; const ref2 = stamp(g);
  setPivot(g, 'a', [1, 0, 2]); same(ref2, stamp(g), 'pivot, animation comprise'); assert.deepEqual(centerOf([[0, 0, 0], [4, 3, 2]]), [2, 0, 1]); assert.equal(centerOf([]), null);
});

test('arbre : ordre, profondeur, repli, filtre, instances et instant de création', () => {
  const g = scene(); g.groups = { rue: { id: 'rue', name: 'Éclairage', hidden: true }, p: { id: 'p', parent: 'rue', name: 'Poteaux' }, vide: { id: 'vide' } }; node(g, 'pole').group = 'p'; node(g, 'lamp').group = 'rue';
  g.nodes.push({ id: 'seul', type: 'object', params: {} });
  const tl = compile(g), rows = treeRows(g, tl);
  assert.deepEqual(rows.map((r) => [r.key, r.depth]), [['n:decor', 0], ['n:cam', 0], ['g:rue', 0], ['g:p', 1], ['n:pole', 2], ['n:lamp', 1], ['g:vide', 0], ['n:hero', 0], ['n:seul', 0]]);
  const at = (k: string) => rows.find((r) => r.key === k)!;
  assert.equal(at('n:pole').count, 3); assert.equal(at('n:seul').at, null, 'jamais atteint'); assert.equal(at('n:cam').at, 0); assert.deepEqual([at('n:pole').hidden, at('n:pole').hiddenBy], [true, 'rue']); assert.equal(at('g:rue').hiddenBy, undefined);
  assert.deepEqual([at('n:lamp').pos, at('n:lamp').size], [2, 2]); assert.deepEqual([at('n:hero').pos, at('n:hero').size], [5, 6]);
  assert.deepEqual(treeRows(g, tl, { rue: true }).map((r) => r.key).filter((k) => /pole|lamp|g:p/.test(k)), []);
  assert.deepEqual(treeRows(g, tl, { rue: true }, 'pole').map((r) => r.key), ['g:rue', 'g:p', 'n:pole'], 'le filtre déplie les parents');
  assert.deepEqual(treeRows(g, tl, {}, 'eclair').map((r) => r.key), ['g:rue', 'g:p', 'n:pole', 'n:lamp'], 'sans accent, avec tout le contenu');
});

test('copier-coller : la copie reste dans son groupe, sauf s\'il a disparu', () => {
  const g = scene(); g.groups = { a: { id: 'a' } }; node(g, 'hero').group = 'a'; const c = copyNodes(g, ['hero'])!;
  assert.equal(node(g, pasteNodes(g, c)[0]).group, 'a'); delete g.groups; assert.equal(node(g, pasteNodes(g, c)[0]).group, undefined);
});

test('exemple : ses groupes sont valides et ne déplacent rien', () => {
  const g = exampleGraph(), tl = compile(g); assert.deepEqual(tl.problems, []); assert.ok(Object.keys(g.groups ?? {}).length >= 2);
  for (const e of Object.values(tl.entities)) if (e.kind === 'object') close(worldPos(tl, e.id, 11), evalTrack(tl.tracks[e.id + '.pos'], 11) as number[], 1e-6, e.id);
});

// ─── Gestes de la vue 3D ───────────────────────────────────────
test('déplacer un objet d\'un groupe tourné et agrandi : le geste (monde) est converti dans le repère du groupe', () => {
  const g = scene(); g.groups = { a: { id: 'a', pos: [3, 0, 1], rot: [0, 90, 0], scale: 2 } }; for (const i of ['hero', 'pole', 'lamp']) node(g, i).group = 'a';
  let tl = compile(g); const p0 = worldPos(tl, 'hero', 0)!, l0 = worldPos(tl, 'lamp', 0)!, k0 = worldPos(tl, 'pole#1', 0)!;
  const r = writeGesture(g, tl, 0, ['hero', 'lamp', 'pole#1'], { kind: 'move', delta: [1, 0.5, -2] }); assert.deepEqual(r.nodes.sort(), ['hero', 'lamp', 'pole']); assert.ok(r.warnings.every((w) => /walk/.test(w)), 'seul « walk », actif à t = 0, est signalé');
  tl = compile(g); close(worldPos(tl, 'hero', 0), [p0[0] + 1, p0[1] + 0.5, p0[2] - 2]); close(worldPos(tl, 'lamp', 0), [l0[0] + 1, l0[1] + 0.5, l0[2] - 2]); close(worldPos(tl, 'pole#1', 0), [k0[0] + 1, k0[1] + 0.5, k0[2] - 2]);
  assert.match(String((node(g, 'pole').params.pos as any[])[0]), /^= -2 \+ i\*2 /, 'expression conservée');
});

test('tourner un objet d\'un groupe tourné : la rotation finale est celle du geste', () => {
  const g = scene(); g.groups = { a: { id: 'a', rot: [0, 90, 0] } }; node(g, 'hero').group = 'a';
  const tl = compile(g); assert.ok(Math.abs(entityStates(tl, 0, ['hero'])[0].rot[1] - 120) < 1e-6, 'état monde : 90 + 30');
  writeGesture(g, tl, 0, ['hero'], { kind: 'rotate', axis: [0, 1, 0], angle: Math.PI / 4, pivot: [0, 0, 0], orbit: false });
  assert.ok(Math.abs(entityStates(compile(g), 0, ['hero'])[0].rot[1] - 165) < 1e-3); assert.ok(Math.abs((node(g, 'hero').params.rot as number[])[1] - 75) < 1e-3);
});

test('gizmo sur un groupe : placé au pivot, écrit dans le groupe seulement, même emboîté', () => {
  const g = scene(); g.groups = { ext: { id: 'ext', rot: [0, 90, 0], pos: [5, 0, 0] }, int: { id: 'int', parent: 'ext', pivot: [1, 0, 2] } }; node(g, 'hero').group = 'int'; node(g, 'lamp').group = 'int';
  let tl = compile(g); const s = entityStates(tl, 0, ['int'])[0]; assert.equal(s.kind, 'group'); close(s.pos, worldPos(tl, 'int', 0)!, 1e-6); assert.ok(Math.abs(s.rot[1] - 90) < 1e-6);
  const params = JSON.stringify(g.nodes), a = worldPos(tl, 'hero', 0)!, b = worldPos(tl, 'lamp', 0)!;
  const r = writeGesture(g, tl, 0, ['int'], { kind: 'move', delta: [0, 1, -3] }); assert.deepEqual(r.groups, ['int']); assert.deepEqual(r.nodes, []); assert.equal(JSON.stringify(g.nodes), params);
  tl = compile(g); close(worldPos(tl, 'hero', 0), [a[0], a[1] + 1, a[2] - 3]); close(worldPos(tl, 'lamp', 0), [b[0], b[1] + 1, b[2] - 3]);
  const pv = worldPos(tl, 'int', 0)!; writeGesture(g, tl, 0, ['int'], { kind: 'rotate', axis: [0, 1, 0], angle: Math.PI / 2, pivot: pv, orbit: false });
  tl = compile(g); close(worldPos(tl, 'int', 0), pv, 2e-3, 'pivot fixe'); assert.ok(Math.abs(g.groups.int.rot![1] - 90) < 1e-3); assert.equal(JSON.stringify(g.nodes), params);
});

test('sélection d\'un groupe et de son contenu : le déplacement n\'est pas compté deux fois ; verrouillé : refusé', () => {
  const g = scene(); g.groups = { a: { id: 'a' } }; node(g, 'hero').group = 'a'; let tl = compile(g); const p = worldPos(tl, 'hero', 0)!;
  const r = writeGesture(g, tl, 0, ['a', 'hero'], { kind: 'move', delta: [1, 0, 0] }); assert.deepEqual([r.groups, r.nodes], [['a'], []]); close(worldPos(compile(g), 'hero', 0), [p[0] + 1, p[1], p[2]]);
  g.groups.a.locked = true; tl = compile(g); const l = writeGesture(g, tl, 0, ['a'], { kind: 'move', delta: [1, 0, 0] }); assert.deepEqual([l.groups, l.nodes], [[], []]); assert.ok(l.warnings.some((w) => /verrouill/.test(w)));
  assert.deepEqual(writeGesture(g, tl, 0, ['hero'], { kind: 'move', delta: [1, 0, 0] }).nodes, [], 'verrou hérité');
});

test('un groupe animé se déplace depuis l\'instant courant, avec un avertissement', () => {
  const g = scene(); g.groups = { v: { id: 'v' } }; node(g, 'hero').group = 'v'; node(g, 'walk').params = { ...node(g, 'walk').params, target: 'v', move: [0, 0, 6] };
  const tl = compile(g), r = writeGesture(g, tl, 1.5, ['v'], { kind: 'move', delta: [2, 0, 0] }); assert.deepEqual(r.groups, ['v']); assert.ok(r.warnings.some((w) => /walk/.test(w))); assert.deepEqual(g.groups.v.pos, [2, 0, 0]);
});

// ─── Menu de l'arbre ───────────────────────────────────────────
test('menu de l\'arbre : entrées selon la sélection, rangement possible ou non', () => {
  const g = scene(); g.groups = { rue: { id: 'rue', name: 'Rue' }, l: { id: 'l', name: 'Lampes', parent: 'rue', locked: true }, z: { id: 'z' } }; node(g, 'lamp').group = 'l';
  const by = (n: string[], k: string[]) => Object.fromEntries(sceneMenu(g, n, k).map((i) => [i.id, i])), into = (n: string[], k: string[]) => placeItems(g, n, k).filter((i) => i.enabled).map((i) => i.id);
  assert.deepEqual(sceneMenu(g, [], []).filter((i) => !i.sep).map((i) => i.id), ['new', 'expandAll', 'collapseAll']);
  assert.equal(groupPath(g, 'l'), 'Rue › Lampes'); assert.deepEqual(groupsInOrder(g), ['rue', 'l', 'z']);
  assert.deepEqual(into(['hero'], []), ['into:rue', 'into:l', 'into:z']); assert.deepEqual(into(['lamp'], []), ['into:', 'into:rue', 'into:z']); assert.deepEqual(into([], ['rue']), ['into:z'], 'ni racine (déjà), ni lui-même, ni son sous-groupe');
  const cam = by(['cam'], []); assert.ok(!cam.group.enabled && !cam.hide.enabled && cam.rename.enabled && cam.delete.enabled); assert.ok(cam.group.reason);
  const lamp = by(['lamp'], []); assert.equal(lamp.lock.label, 'Déverrouiller', 'verrou hérité'); assert.equal(lamp.hide.label, 'Masquer'); assert.ok(!lamp.ungroup.enabled);
  const grp = by([], ['z']); assert.ok(grp.ungroup.enabled && grp.up.enabled && !grp.down.enabled); assert.match(grp.delete.label, /contenu/); assert.ok(!by(['hero', 'lamp'], []).rename.enabled);
  for (const i of [...sceneMenu(g, ['hero'], []), ...sceneMenu(g, [], ['rue']), ...sceneMenu(g, [], [])].flatMap((x) => [x, ...(x.children ?? [])])) if (i.icon) assert.ok(ICON_IDS.includes(i.icon), i.icon);
});
