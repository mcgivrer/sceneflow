import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MATERIAL_BANK, FAMILIES, BUMP_KINDS, materialDef, sanitizeMaterial } from '../src/lib/materials';
import { MATERIALS } from '../src/lib/catalog';
import { INTENT_SCHEMA, DSL_SCHEMA, OPS_SCHEMA, graphToYaml, parseDsl } from '../src/lib/dsl';
import { exampleGraph } from '../src/lib/example';
import { validate } from '../src/lib/validate';

test('banque : ~50 matériaux, ids uniques, familles valides, plages valides', () => {
  assert.ok(MATERIAL_BANK.length >= 50, String(MATERIAL_BANK.length));
  const ids = MATERIAL_BANK.map((m) => m.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const m of MATERIAL_BANK) {
    assert.ok(FAMILIES.some((f) => f.id === m.family), m.id + ' famille');
    assert.match(m.color, /^#[0-9a-f]{6}$/i, m.id);
    assert.ok(m.roughness >= 0 && m.roughness <= 1 && m.metalness >= 0 && m.metalness <= 1, m.id);
    assert.ok(!m.bump || BUMP_KINDS.includes(m.bump), m.id);
    assert.ok(m.label.length > 0);
  }
  for (const f of FAMILIES) assert.ok(MATERIAL_BANK.some((m) => m.family === f.id), f.id + ' vide');
  assert.deepEqual(MATERIALS, ids);
});

test('schémas Nano : ids de matériaux dans l\'enum, pas de maxLength, objets', () => {
  const props = (INTENT_SCHEMA.properties as any).objets.items.properties;
  assert.deepEqual(props.materiau.enum, MATERIAL_BANK.map((m) => m.id));
  const walk = (o: unknown) => { if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) { assert.notEqual(k, 'maxLength'); walk(v); } };
  [INTENT_SCHEMA, OPS_SCHEMA, DSL_SCHEMA].forEach(walk);
  assert.equal(INTENT_SCHEMA.type, 'object');
});

test('matériau personnalisé : aller-retour DSL et validation', () => {
  const g = exampleGraph();
  g.materials = { perso_rouille: { id: 'perso_rouille', label: 'Ma rouille', family: 'metal', color: '#884422', roughness: 0.9, metalness: 0.2, bump: 'bumps', bumpScale: 1, scale: 4 } };
  g.nodes.find((n) => n.id === 'hero')!.params.material = 'perso_rouille';
  const r = parseDsl(graphToYaml(g));
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.graph!.materials!.perso_rouille, g.materials.perso_rouille);
  assert.equal(validate(r.graph!).filter((p) => /catalogue/.test(p.msg)).length, 0);
  delete r.graph!.materials;
  assert.ok(validate(r.graph!).some((p) => /perso_rouille/.test(p.msg)));
});

test('sanitizeMaterial borne les valeurs et materialDef retombe sur « matte »', () => {
  const d = sanitizeMaterial({ roughness: 7, metalness: -2, color: 'rouge', bump: 'zzz', scale: 99 }, 'x')!;
  assert.equal(d.roughness, 1); assert.equal(d.metalness, 0); assert.equal(d.color, '#8a95a5'); assert.equal(d.bump, undefined); assert.equal(d.scale, 12);
  assert.equal(materialDef('inconnu').id, 'matte');
});
