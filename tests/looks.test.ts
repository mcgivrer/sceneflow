import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LOOKS, LOOK_IDS, barFraction, blendLooks, blendParams, gradePixel, isLook, lookOf, paramsOf } from '../src/lib/looks';

test('13 ambiances STT, avec valeurs de référence', () => {
  assert.equal(LOOK_IDS.length, 13);
  assert.deepEqual([...LOOK_IDS].sort(), ['crt', 'denis', 'imax', 'kodak', 'kubrick', 'nb', 'neutre', 'nolan35', 'nuit', 'sepia', 'super8', 'technicolor', 'vhs']);
  assert.equal(LOOKS.imax.letter, 1.9); assert.equal(LOOKS.denis.letter, 2.39); assert.equal(LOOKS.kubrick.letter, 2.2);
  assert.equal(LOOKS.kodak.halation, 0.42); assert.equal(LOOKS.super8.grain, 0.11); assert.equal(LOOKS.nuit.expo, 1.8);
  assert.deepEqual(LOOKS.sepia.tone, [1.04, 0.76, 0.5]); assert.equal(LOOKS.vhs.vhs, 1); assert.equal(LOOKS.crt.crt, 0.85);
  assert.equal(LOOKS.technicolor.grade.sat, 1.3); assert.deepEqual(LOOKS.denis.grade.lift, [-0.01, -0.003, 0.012]);
  for (const id of LOOK_IDS) { const l = LOOKS[id]; assert.ok(l.label && l.grade && l.grade.contrast > 0 && l.grade.gamma > 0, id); assert.equal(l.grade.lift.length, 3); }
});

test('Standard (neutre) laisse l\'image inchangée', () => {
  const p = paramsOf(lookOf('neutre'), 1.3);
  for (const c of [[0.1, 0.5, 0.9], [0, 0, 0], [1, 1, 1], [0.3, 0.3, 0.3]] as [number, number, number][]) {
    const o = gradePixel(c, p, 0.9); c.forEach((x, i) => assert.ok(Math.abs(o[i] - x) < 1e-9));
  }
  assert.equal(p.bars, 0); assert.equal(lookOf('inconnu'), LOOKS.neutre); assert.ok(isLook('nb') && !isLook('x'));
});

test('bandes : seulement si le viewport est plus carré que le ratio du look', () => {
  assert.equal(barFraction(2.39, 2.39), 0); assert.equal(barFraction(2.39, 3), 0); assert.equal(barFraction(0, 1), 0);
  assert.ok(Math.abs(barFraction(2, 1) - 0.5) < 1e-12);
});

test('fondu : interpolation numérique, booléen basculé à mi-fondu, bandes qui glissent', () => {
  const a = paramsOf(lookOf('neutre'), 1.5), b = paramsOf(lookOf('super8'), 1.5);
  assert.deepEqual(blendParams(a, b, 0), a);
  assert.deepEqual(blendParams(a, b, 1), b);
  const m = blendParams(a, b, 0.25);
  assert.ok(Math.abs(m.grain - 0.11 * 0.25) < 1e-12); assert.equal(m.gate, false);
  assert.equal(blendParams(a, b, 0.5).gate, true);
  const k = blendLooks('neutre', 'denis', 0.5, 1.5); assert.ok(Math.abs(k.bars - barFraction(2.39, 1.5) / 2) < 1e-12);
  assert.deepEqual(blendLooks('nb', 'nb', 0.3, 1), blendLooks('nb', 'nb', 0.9, 1));
  assert.equal(blendParams(a, b, 7).grain, b.grain); assert.equal(blendParams(a, b, -3).grain, a.grain);
});

test('étalonnage : noir et blanc sans teinte, sépia chaud, nuit vert, vignettage', () => {
  const nb = gradePixel([0.8, 0.3, 0.2], paramsOf(lookOf('nb'), 1));
  assert.ok(Math.abs(nb[0] - nb[1]) < 1e-9 && Math.abs(nb[1] - nb[2]) < 1e-9);
  const se = gradePixel([0.6, 0.6, 0.6], paramsOf(lookOf('sepia'), 1));
  assert.ok(se[0] > se[1] && se[1] > se[2]);
  const nu = gradePixel([0.4, 0.4, 0.4], paramsOf(lookOf('nuit'), 1));
  assert.ok(nu[1] > nu[0] && nu[1] > nu[2]);
  const dark = gradePixel([0.5, 0.5, 0.5], paramsOf(lookOf('super8'), 1), 1.2), mid = gradePixel([0.5, 0.5, 0.5], paramsOf(lookOf('super8'), 1), 0);
  assert.ok(dark[1] < mid[1]);
});

import { compile } from '../src/lib/compile';
import { exampleGraph } from '../src/lib/example';
import { evalTrack } from '../src/lib/tracks';
import type { Graph } from '../src/lib/types';
import { graphToJson, graphToObject, graphToYaml, normalizeGraph, parseDsl } from '../src/lib/dsl';

/** start → camA (3 s, sépia) → camB (2 s, Super 8) → end : plans successifs. */
const withAmb = (): Graph => ({
  scenario: 't', seed: 1,
  nodes: [
    { id: 'start', type: 'start', params: {} },
    { id: 'camA', type: 'camera', params: { pos: [0, 2, 10], look: '0,1,0', lens: 35, ambiance: 'sepia' }, duration: 3 },
    { id: 'camB', type: 'camera', params: { pos: [4, 2, 8], look: '0,1,0', lens: 35, ambiance: 'super8' }, duration: 2 },
    { id: 'end', type: 'end', params: {} }
  ],
  links: [{ from: 'start', to: 'camA' }, { from: 'camA', to: 'camB' }, { from: 'camB', to: 'end' }]
});

test('compilateur : piste d\'ambiance, fondu sur la durée du nœud, coupe franche si durée 0', () => {
  const tl = compile(withAmb());
  const ex = tl.execs.filter((e) => e.nodeId === 'camA')[0];
  assert.equal(evalTrack(tl.tracks['cam.ambiance'], ex.t0 + 0.01), 'sepia');
  assert.equal(evalTrack(tl.tracks['cam.ambianceFrom'], ex.t0 + 0.01), 'neutre');
  assert.equal(evalTrack(tl.tracks['cam.ambianceMix'], ex.t0), 0);
  const mid = evalTrack(tl.tracks['cam.ambianceMix'], (ex.t0 + ex.t1) / 2) as number;
  assert.ok(mid > 0.2 && mid < 0.8, String(mid));
  assert.ok((evalTrack(tl.tracks['cam.ambianceMix'], ex.t1 - 0.001) as number) > 0.99);
  const exB = tl.execs.filter((e) => e.nodeId === 'camB')[0];
  assert.equal(evalTrack(tl.tracks['cam.ambianceFrom'], exB.t0 + 0.01), 'sepia');
  assert.equal(evalTrack(tl.tracks['cam.ambiance'], exB.t0 + 0.01), 'super8');
  // coupe franche : durée 0
  const g = withAmb(); g.nodes.find((n) => n.id === 'camB')!.duration = 0;
  const t2 = compile(g); const eb = t2.execs.filter((e) => e.nodeId === 'camB')[0];
  assert.equal(evalTrack(t2.tracks['cam.ambianceMix'], eb.t0 + 0.001), 1);
});

test('ambiance d\'ouverture : le premier plan en coupe franche s\'applique dès t = 0', () => {
  const g = exampleGraph(); g.nodes.find((n) => n.id === 'cam1')!.params.ambiance = 'nolan35';
  const tl = compile(g), ex = tl.execs.filter((e) => e.nodeId === 'cam1')[0];
  assert.ok(ex.t0 > 1, 'le premier plan démarre après le début du scénario');
  for (const t of [0, ex.t0 / 2, ex.t0 + 0.01]) {
    assert.equal(evalTrack(tl.tracks['cam.ambiance'], t), 'nolan35', `t=${t}`);
    assert.equal(evalTrack(tl.tracks['cam.ambianceMix'], t), 1, `t=${t}`);
  }
  // un plan suivant ne remonte pas avant sa propre coupe
  const h = exampleGraph(); h.nodes.find((n) => n.id === 'camA')!.params.ambiance = 'sepia';
  assert.notEqual(evalTrack(compile(h).tracks['cam.ambiance'], 0), 'sepia');
});

test('compatibilité : sans ambiance, aucune piste ajoutée ; valeur inconnue signalée', () => {
  const tl = compile(exampleGraph());
  assert.equal(tl.tracks['cam.ambiance'], undefined);
  const g = exampleGraph(); g.nodes.find((n) => n.id === 'camA')!.params.ambiance = 'hollywood';
  const t2 = compile(g);
  assert.ok(t2.problems.some((p) => p.nodeId === 'camA' && /catalogue/.test(p.msg)));
  assert.equal(t2.tracks['cam.ambiance'], undefined);
});

test('déterminisme et aller-retour DSL (YAML et JSON)', () => {
  const g = withAmb();
  assert.deepEqual(compile(g).tracks['cam.ambianceMix'], compile(g).tracks['cam.ambianceMix']);
  for (const txt of [graphToYaml(g), graphToJson(g)]) {
    const r = parseDsl(txt); assert.ok(r.graph, JSON.stringify(r.problems ?? r));
    assert.equal(r.graph!.nodes.find((n) => n.id === 'camA')!.params.ambiance, 'sepia');
    assert.deepEqual(compile(r.graph!).tracks['cam.ambiance'], compile(g).tracks['cam.ambiance']);
  }
  void normalizeGraph;
});

import { demoIntent, intentToGraph, retouch, sanitizeIntent } from '../src/lib/nano';
import { INTENT_SCHEMA, OPS_SCHEMA } from '../src/lib/dsl';
import { lookFromText } from '../src/lib/looks';

test('mode démo : mots-clés d\'ambiance', () => {
  const cases: [string, string][] = [['une rue, style nolan', 'nolan35'], ['en imax', 'imax'], ['ambiance kubrick', 'kubrick'], ['en noir et blanc', 'nb'], ['sépia', 'sepia'],
    ['rendu VHS', 'vhs'], ['effet CRT', 'crt'], ['en super 8', 'super8'], ['technicolor', 'technicolor'], ['vision nocturne', 'nuit'], ['pellicule kodak', 'kodak'], ['look villeneuve', 'denis']];
  for (const [t, id] of cases) assert.equal(demoIntent(t).ambiance, id, t);
  assert.equal(demoIntent('une rue de nuit').ambiance, 'neutre');
  assert.equal(lookFromText('imax nolan'), 'imax');
  const g = intentToGraph(demoIntent('un personnage en noir et blanc, travelling'));
  assert.ok(g.nodes.filter((n) => n.type === 'camera').every((n) => n.params.ambiance === 'nb'));
  assert.ok(compile(g).tracks['cam.ambiance']);
});

test('Nano : l\'ambiance est contrainte par le schéma et assainie', () => {
  const props = (INTENT_SCHEMA as any).properties;
  assert.ok(props.ambiance.enum.includes('kubrick') && props.ambiance.enum.length === 13);
  assert.equal(JSON.stringify(INTENT_SCHEMA).includes('maxLength'), false);
  assert.equal(sanitizeIntent({ ambiance: 'hollywood' }).ambiance, 'neutre');
  assert.equal(sanitizeIntent({ ambiance: 'vhs' }).ambiance, 'vhs');
  assert.ok(OPS_SCHEMA);
});

test('retouche en mode démo : passe tous les plans dans une ambiance', async () => {
  const g = exampleGraph();
  const r = await retouch('passe en sépia', g, { minMs: 0 });
  const cams = r.graph.nodes.filter((n) => n.type === 'camera');
  assert.ok(cams.length >= 3 && cams.every((n) => n.params.ambiance === 'sepia'), r.log.join('|'));
});

test('plans simultanés : le plan Standard n\'écrase pas l\'ambiance d\'un plan parallèle', () => {
  const g = exampleGraph();
  g.nodes.find((n) => n.id === 'cam1')!.params.ambiance = 'sepia';
  const tl = compile(g);
  const t0 = tl.execs.find((e) => e.nodeId === 'cam1')!.t0;
  assert.equal(evalTrack(tl.tracks['cam.ambiance'], t0 + 0.05), 'sepia');
});
