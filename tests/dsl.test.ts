import { test } from 'node:test';
import assert from 'node:assert/strict';
import { graphToYaml, graphToJson, parseDsl } from '../src/lib/dsl';
import { exampleGraph } from '../src/lib/example';
import { compile } from '../src/lib/compile';

test('YAML aller-retour sur l\'exemple', () => {
  const g = exampleGraph();
  const y = graphToYaml(g);
  const r = parseDsl(y);
  assert.deepEqual(r.errors, []);
  assert.equal(r.graph!.nodes.length, g.nodes.length);
  assert.equal(r.graph!.links.length, g.links.length);
  assert.equal(r.graph!.nodes.find((n) => n.id === 'lamp')!.params.pos instanceof Array, true);
  assert.equal(r.graph!.nodes.find((n) => n.id === 'flicker')!.code, g.nodes.find((n) => n.id === 'flicker')!.code);
  assert.equal(JSON.stringify({ ...compile(r.graph!), ms: 0 }), JSON.stringify({ ...compile(g), ms: 0 }));
});

test('JSON de référence équivalent au YAML', () => {
  const g = exampleGraph();
  const a = parseDsl(graphToJson(g)).graph!, b = parseDsl(graphToYaml(g)).graph!;
  assert.deepEqual(a, b);
});

test('erreurs lisibles', () => {
  assert.ok(parseDsl('nodes: [').errors.length > 0);
  assert.ok(parseDsl('nodes: {a: {type: zzz}}\nlinks: []').errors.some((e) => /inconnu/.test(e)));
});
