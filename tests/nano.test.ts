import { test } from 'node:test';
import assert from 'node:assert/strict';
import { demoIntent, intentToGraph, retouch, sanitizeIntent } from '../src/lib/nano';
import { compile } from '../src/lib/compile';
import { exampleGraph } from '../src/lib/example';

test('mode démo : intention → graphe compilable', () => {
  const it = demoIntent('Une ruelle de nuit sous la pluie avec 3 caisses rouges et un personnage, travelling');
  assert.equal(it.heure, 'night'); assert.equal(it.meteo, 'rain'); assert.equal(it.camera, 'travelling');
  assert.equal(it.objets.find((o) => o.forme === 'crate')!.quantite, 3);
  const g = intentToGraph(it);
  const tl = compile(g);
  assert.equal(tl.problems.filter((p) => p.level === 'error').length, 0, JSON.stringify(tl.problems));
  assert.equal(Object.keys(tl.entities).filter((k) => k.startsWith('caisse#')).length, 3);
  assert.ok(tl.endReached);
});

test('sanitizeIntent borne les valeurs', () => {
  const it = sanitizeIntent({ decor: 'mars', heure: 'night', meteo: 'rain', objets: [{ nom: 'x', forme: 'dragon', quantite: 99, couleur: 'red' }] });
  assert.equal(it.decor, 'sf-street'); assert.equal(it.objets[0].forme, 'box'); assert.equal(it.objets[0].quantite, 12); assert.equal(it.objets[0].couleur, undefined);
});

test('retouches démo (sans LanguageModel)', async () => {
  const g = exampleGraph();
  const r = await retouch('ajoute une caisse rouge et mets du brouillard', g);
  assert.equal(r.mode, 'demo');
  assert.equal(r.graph.nodes.find((n) => n.id === 'env')!.params.weather, 'fog');
  const crate = r.graph.nodes.find((n) => n.params.shape === 'crate');
  assert.ok(crate && crate.params.color !== undefined);
  assert.equal(compile(r.graph).problems.filter((p) => p.level === 'error').length, 0);
  const r2 = await retouch('supprime la caisse', r.graph);
  assert.ok(!r2.graph.nodes.some((n) => n.params.shape === 'crate'));
});
