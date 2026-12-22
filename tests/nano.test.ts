import { test } from 'node:test';
import assert from 'node:assert/strict';
import { demoIntent, intentFromText, intentToGraph, retouch, sanitizeIntent } from '../src/lib/nano';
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
  const r = await retouch('ajoute une caisse rouge et mets du brouillard', g, { minMs: 0 });
  assert.equal(r.mode, 'demo');
  assert.equal(r.graph.nodes.find((n) => n.id === 'env')!.params.weather, 'fog');
  const crate = r.graph.nodes.find((n) => n.params.shape === 'crate');
  assert.ok(crate && crate.params.color !== undefined);
  assert.equal(compile(r.graph).problems.filter((p) => p.level === 'error').length, 0);
  const r2 = await retouch('supprime la caisse', r.graph, { minMs: 0 });
  assert.ok(!r2.graph.nodes.some((n) => n.params.shape === 'crate'));
});

test('mode démo : saisons, neige, orage, nouveaux décors', async () => {
  const it = demoIntent('Forêt en automne sous un orage, un personnage');
  assert.equal(it.decor, 'forest'); assert.equal(it.saison, 'autumn'); assert.equal(it.meteo, 'storm');
  const it2 = demoIntent('Montagne en hiver, il neige');
  assert.equal(it2.decor, 'mountain'); assert.equal(it2.saison, 'winter'); assert.equal(it2.meteo, 'snow');
  const g = intentToGraph(it2);
  assert.equal(g.nodes.find((n) => n.type === 'environment')!.params.season, 'winter');
  assert.equal(compile(g).problems.filter((p) => p.level === 'error').length, 0);
  const r = await retouch('passe en hiver avec de la neige', exampleGraph(), { minMs: 0 });
  const env = r.graph.nodes.find((n) => n.id === 'env')!;
  assert.equal(env.params.season, 'winter'); assert.equal(env.params.weather, 'snow');
});

test('schéma d\'intention : saison, décors et météos du catalogue', async () => {
  const { INTENT_SCHEMA } = await import('../src/lib/dsl');
  const p = INTENT_SCHEMA.properties as any;
  assert.deepEqual(p.saison.enum, ['spring', 'summer', 'autumn', 'winter']);
  assert.ok(p.decor.enum.length >= 8 && p.decor.enum.includes('forest'));
  assert.ok(p.meteo.enum.includes('storm') && p.meteo.enum.includes('snow'));
});

test('génération : durée minimale simulée en mode démo, annulation par AbortSignal', async () => {
  const t0 = Date.now();
  const r = await intentFromText('une ruelle de nuit', undefined, { minMs: 300 });
  assert.equal(r.mode, 'demo');
  assert.ok(Date.now() - t0 >= 280, 'durée minimale respectée');
  // annulation en cours de route : rejet AbortError, pas de repli silencieux
  const ac = new AbortController();
  const p = intentFromText('une ruelle de nuit', undefined, { signal: ac.signal, minMs: 2000 });
  setTimeout(() => ac.abort(), 50);
  await assert.rejects(p, (e: Error) => e.name === 'AbortError');
  // signal déjà levé
  const ac2 = new AbortController(); ac2.abort();
  await assert.rejects(retouch('ajoute une caisse', exampleGraph(), { signal: ac2.signal }), (e: Error) => e.name === 'AbortError');
  // la retouche suit la même durée minimale
  const t1 = Date.now(); await retouch('ajoute une caisse rouge', exampleGraph(), { minMs: 250 });
  assert.ok(Date.now() - t1 >= 230);
});
