import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_ACC, SEC_IDS, normalizeAcc, effectiveOpen, toggleSec, revealSec, moveSec, focusIndex, sizesOf, dragSplit, materialTargets, applyMaterial, HEAD_H } from '../src/lib/accordion';
import { DEFAULT_LAYOUT, normalizeLayout } from '../src/lib/layout';
import { exampleGraph } from '../src/lib/example';
import type { Timeline } from '../src/lib/types';

test('accordéons : valeurs invalides ou ordre incomplet → réparés', () => {
  assert.deepEqual(normalizeAcc(null), DEFAULT_ACC);
  assert.deepEqual(normalizeAcc('x'), DEFAULT_ACC);
  const a = normalizeAcc({ order: ['dsl', 'dsl', 'zzz', 'inspect'], open: { dsl: true, inspect: 'oui', mat: 1 }, h: { dsl: -5, inspect: 'x', mat: 9999 }, last: 'zzz', autoProblems: 'oui' });
  assert.deepEqual(a.order, ['dsl', 'inspect', 'mat', 'problems']);
  assert.equal(a.open.dsl, true); assert.equal(a.open.inspect, DEFAULT_ACC.open.inspect); assert.equal(a.open.mat, DEFAULT_ACC.open.mat);
  assert.equal(a.h.dsl, 80); assert.equal(a.h.inspect, DEFAULT_ACC.h.inspect); assert.equal(a.h.mat, 2000);
  assert.ok(SEC_IDS.includes(a.last)); assert.equal(a.autoProblems, false);
  assert.ok(SEC_IDS.every((id) => a.order.includes(id)));
});

test('accordéons : plusieurs sections ouvertes ; une seule en vue étroite', () => {
  let a = normalizeAcc({ open: { inspect: true, mat: false, dsl: false, problems: false } });
  a = toggleSec(a, 'dsl', false); a = toggleSec(a, 'mat', false);
  assert.deepEqual(effectiveOpen(a, false), ['inspect', 'mat', 'dsl']);
  assert.deepEqual(effectiveOpen(a, true), ['mat'], 'en vue étroite : la dernière ouverte seulement');
  a = toggleSec(a, 'problems', true);
  assert.deepEqual(effectiveOpen(a, true), ['problems']);
  assert.equal(a.open.inspect, false, 'ouvrir en mode étroit referme les autres');
  a = toggleSec(a, 'problems', true);
  assert.deepEqual(effectiveOpen(a, true), [], 'on peut tout refermer');
});

test('accordéons : révéler une section l\'ouvre sans fermer les autres (large)', () => {
  const a = revealSec(normalizeAcc({ open: { inspect: true } }), 'mat', false);
  assert.equal(a.open.inspect && a.open.mat, true); assert.equal(a.last, 'mat');
  const n = revealSec(a, 'dsl', true);
  assert.deepEqual(effectiveOpen(n, true), ['dsl']);
});

test('accordéons : réordonner (monter, descendre, bords)', () => {
  const a = DEFAULT_ACC;
  assert.deepEqual(moveSec(a, 'dsl', -1).order, ['inspect', 'dsl', 'mat', 'problems']);
  assert.deepEqual(moveSec(a, 'inspect', -1).order, a.order, 'déjà en haut');
  assert.deepEqual(moveSec(a, 'problems', 1).order, a.order, 'déjà en bas');
  assert.deepEqual(moveSec(a, 'inspect', 1).order, ['mat', 'inspect', 'dsl', 'problems']);
});

test('accordéons : navigation clavier entre en-têtes', () => {
  assert.equal(focusIndex('ArrowDown', 0, 4), 1); assert.equal(focusIndex('ArrowDown', 3, 4), 0);
  assert.equal(focusIndex('ArrowUp', 0, 4), 3); assert.equal(focusIndex('Home', 2, 4), 0);
  assert.equal(focusIndex('End', 1, 4), 3); assert.equal(focusIndex('x', 1, 4), null);
});

test('accordéons : tailles — la dernière ouverte prend le reste, minimum respecté', () => {
  const ids = ['inspect', 'mat', 'dsl'] as const;
  const s = sizesOf([...ids], { inspect: 300, mat: 200, dsl: 999, problems: 100 }, 900, 80);
  const used = SEC_IDS.length * HEAD_H; // les quatre en-têtes restent affichés, sections fermées comprises
  assert.equal(s.inspect, 300); assert.equal(s.mat, 200);
  assert.equal(s.dsl, 900 - used - 300 - 200 - 2 * 8);
  const tight = sizesOf([...ids], { inspect: 300, mat: 300, dsl: 300, problems: 100 }, 500, 80);
  assert.ok(Object.values(tight).every((v) => v >= 80));
  assert.ok(Math.abs(Object.values(tight).reduce((a, b) => a + b, 0) - (500 - used - 2 * 8)) <= 1, 'tout tient : les premières sections rétrécissent');
  const tiny = sizesOf([...ids], { inspect: 300, mat: 300, dsl: 300, problems: 100 }, 300, 80);
  assert.ok(Object.values(tiny).every((v) => v === 80), 'trop petit : minimum partout, la colonne défile');
  assert.deepEqual(sizesOf([], { inspect: 1, mat: 1, dsl: 1, problems: 1 }, 500, 80), {});
  const one = sizesOf(['mat'], { inspect: 1, mat: 120, dsl: 1, problems: 1 }, 500, 80);
  assert.equal(one.mat, 500 - 4 * HEAD_H);
});

test('accordéons : déplacer un séparateur transfère la place à la section voisine', () => {
  const s = { inspect: 200, mat: 200, dsl: 200 };
  const r = dragSplit(s, 'inspect', 'mat', 50, 80);
  assert.deepEqual(r, { inspect: 250, mat: 150, dsl: 200 });
  assert.equal(dragSplit(s, 'inspect', 'mat', 500, 80).mat, 80);
  assert.equal(dragSplit(s, 'inspect', 'mat', -500, 80).inspect, 80);
  assert.equal(Object.values(dragSplit(s, 'inspect', 'mat', 37, 80)).reduce((a, b) => a + b, 0), 600, 'la somme est conservée');
});

test('disposition : migration v1 → v2 conserve tailles et ajoute les accordéons ; JSON invalide → défaut', () => {
  const l = normalizeLayout({ v: 1, palW: 240, rightW: 500, tlH: 260, vpH: 400, open: { panel: false } }, 1600, 900);
  assert.equal(l.v, 2); assert.equal(l.palW, 240); assert.equal(l.open.panel, false);
  assert.deepEqual(l.acc, DEFAULT_LAYOUT.acc);
  const l2 = normalizeLayout({ v: 2, acc: { order: ['problems', 'dsl', 'mat', 'inspect'], open: { problems: true, inspect: false }, autoProblems: true } });
  assert.deepEqual(l2.acc.order, ['problems', 'dsl', 'mat', 'inspect']); assert.equal(l2.acc.open.problems, true); assert.equal(l2.acc.autoProblems, true);
  assert.deepEqual(normalizeLayout({ v: 2, acc: 12 }).acc, DEFAULT_ACC);
  assert.deepEqual(normalizeLayout({ v: 3 }), DEFAULT_LAYOUT);
});

test('matériaux : cible = nœuds Objet des entités sélectionnées, sinon nœud Objet courant', () => {
  const g = exampleGraph();
  const objs = g.nodes.filter((n) => n.type === 'object');
  assert.ok(objs.length >= 2);
  const tl = { entities: { a: { id: 'a', kind: 'object', nodeId: objs[0].id }, 'a#1': { id: 'a#1', kind: 'object', nodeId: objs[0].id }, b: { id: 'b', kind: 'object', nodeId: objs[1].id }, l: { id: 'l', kind: 'light', nodeId: 'lamps' } } } as unknown as Timeline;
  assert.deepEqual(materialTargets(g, tl, ['a', 'a#1'], null), [objs[0].id]);
  assert.deepEqual(materialTargets(g, tl, ['a', 'b'], null).sort(), [objs[0].id, objs[1].id].sort());
  assert.deepEqual(materialTargets(g, tl, ['l'], null), [], 'une lampe n\'a pas de matériau');
  assert.deepEqual(materialTargets(g, tl, [], objs[1].id), [objs[1].id]);
  assert.deepEqual(materialTargets(g, tl, [], 'start'), []);
  assert.deepEqual(materialTargets(g, null, [], null), []);
});

test('matériaux : appliquer écrit params.material et signale les nœuds changés', () => {
  const g = exampleGraph();
  const o = g.nodes.filter((n) => n.type === 'object').map((n) => n.id);
  const ch = applyMaterial(g, o, 'steel');
  assert.deepEqual(ch.sort(), [...o].sort());
  assert.ok(g.nodes.filter((n) => o.includes(n.id)).every((n) => n.params.material === 'steel'));
  assert.deepEqual(applyMaterial(g, o, 'steel'), [], 'rien à changer la deuxième fois');
  assert.deepEqual(applyMaterial(g, ['nope', 'start'], 'steel'), []);
});
