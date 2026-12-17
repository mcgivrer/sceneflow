import { test } from 'node:test';
import assert from 'node:assert/strict';
import { copyNodes, pasteNodes, menuItems, isFixed, copyName } from '../src/lib/nodemenu';
import { exampleGraph } from '../src/lib/example';
import { validate } from '../src/lib/validate';
import { compile } from '../src/lib/compile';
import type { Graph } from '../src/lib/types';

const g0 = () => exampleGraph();
const flat = (a: ReturnType<typeof menuItems>): ReturnType<typeof menuItems> => a.flatMap((x) => [x, ...(x.children ? flat(x.children) : [])]);

test('copie : Start/End exclus, liens internes gardés, liens externes abandonnés', () => {
  const g = g0(); const ids = g.nodes.map((n) => n.id);
  assert.equal(copyNodes(g, ['start']), null);
  assert.equal(copyNodes(g, ['start', 'end']), null);
  const all = copyNodes(g, ids)!;
  assert.ok(all.nodes.every((n) => !isFixed(n)));
  assert.ok(all.links.every((l) => all.nodes.some((n) => n.id === l.from) && all.nodes.some((n) => n.id === l.to)));
  const one = copyNodes(g, [ids.find((i) => !isFixed(g.nodes.find((n) => n.id === i)))!])!;
  assert.equal(one.nodes.length, 1); assert.equal(one.links.length, 0);
  assert.ok(all.links.length < g.links.length, 'les liens de Start/End sont abandonnés');
});

test('copie : indépendante du graphe (clone profond)', () => {
  const g = g0(); const id = g.nodes.find((n) => n.type === 'object')!.id;
  const c = copyNodes(g, [id])!; c.nodes[0].params.shape = 'zzz';
  assert.notEqual(g.nodes.find((n) => n.id === id)!.params.shape, 'zzz');
});

test('collage : identifiants neufs, noms « (copie) », positions décalées, graphe toujours valide', () => {
  const g = g0(); const n0 = g.nodes.length, l0 = g.links.length;
  const ids = g.nodes.filter((n) => !isFixed(n)).map((n) => n.id);
  const c = copyNodes(g, ids)!;
  const added = pasteNodes(g, c);
  assert.equal(added.length, ids.length); assert.equal(g.nodes.length, n0 + ids.length);
  assert.equal(new Set(g.nodes.map((n) => n.id)).size, g.nodes.length, 'identifiants uniques');
  assert.ok(added.every((a) => !ids.includes(a)));
  assert.equal(g.links.length, l0 + c.links.length);
  added.forEach((a, i) => { const o = g.layout![ids[i]], p = g.layout![a]; assert.deepEqual([p[0] - o[0], p[1] - o[1]], [30, 30]); });
  assert.equal(g.nodes.filter((n) => n.type === 'start').length, 1); assert.equal(g.nodes.filter((n) => n.type === 'end').length, 1);
  const errs = validate(g).filter((p) => p.level === 'error' && p.fatal);
  assert.deepEqual(errs, [], 'aucune erreur fatale de structure');
  assert.doesNotThrow(() => compile(g, g.seed));
});

test('collage : liens internes recopiés vers les nouveaux nœuds, aucun vers les anciens', () => {
  const g = g0(); const ids = g.nodes.filter((n) => !isFixed(n)).map((n) => n.id);
  const c = copyNodes(g, ids)!; const before = g.links.length;
  const added = new Set(pasteNodes(g, c));
  const fresh = g.links.slice(before);
  assert.equal(fresh.length, c.links.length);
  assert.ok(fresh.every((l) => added.has(l.from) && added.has(l.to)));
  assert.ok(fresh.every((l) => l.id === undefined));
});

test('collage à une position : coin haut-gauche de la copie sur le point', () => {
  const g = g0(); const ids = g.nodes.filter((n) => !isFixed(n)).map((n) => n.id).slice(0, 3);
  const c = copyNodes(g, ids)!;
  const added = pasteNodes(g, c, { at: { x: 500, y: 300 }, shift: 0 });
  const p = added.map((a) => g.layout![a]);
  assert.equal(Math.min(...p.map((q) => q[0])), 500); assert.equal(Math.min(...p.map((q) => q[1])), 300);
});

test('collages répétés : identifiants distincts, noms stables', () => {
  const g = g0(); const id = g.nodes.find((n) => n.type === 'light')!.id;
  const c = copyNodes(g, [id])!;
  const a = pasteNodes(g, c), b = pasteNodes(g, c, { shift: 60 });
  assert.notEqual(a[0], b[0]);
  assert.match(a[0], /^[a-z0-9_-]+$/);
  assert.equal(copyName('Lampe'), 'Lampe (copie)'); assert.equal(copyName('Lampe (copie)'), 'Lampe (copie)'); assert.equal(copyName(undefined), undefined);
});

test('menu fond : Créer par familles, Coller ici, Tout sélectionner ; Start/End grisés avec raison', () => {
  const g = g0();
  const m = menuItems(g, { kind: 'pane' }, false);
  assert.deepEqual(m.filter((x) => !x.sep).map((x) => x.id), ['create', 'paste', 'selectAll']);
  const fams = m[0].children!.map((f) => f.label); assert.deepEqual(fams, ['Flux', 'Scène', 'Action', 'Fixes']);
  const all = flat(m);
  for (const k of ['start', 'end']) { const e = all.find((x) => x.id === 'create:' + k)!; assert.equal(e.enabled, false); assert.ok(e.reason); }
  assert.equal(all.find((x) => x.id === 'create:object')!.enabled, true);
  const paste = all.find((x) => x.id === 'paste')!; assert.equal(paste.enabled, false); assert.ok(paste.reason);
  assert.equal(menuItems(g, { kind: 'pane' }, true).find((x) => x.id === 'paste')!.enabled, true);
});

test('menu fond : Créer Start possible seulement s\'il n\'y en a pas', () => {
  const g: Graph = { ...g0() }; g.nodes = g.nodes.filter((n) => n.type !== 'start'); g.links = g.links.filter((l) => l.from !== 'start');
  assert.equal(flat(menuItems(g, { kind: 'pane' }, false)).find((x) => x.id === 'create:start')!.enabled, true);
});

test('menu nœud : copier/couper/dupliquer/supprimer ; grisés sur Start/End seuls', () => {
  const g = g0(); const obj = g.nodes.find((n) => n.type === 'object')!.id;
  const m = menuItems(g, { kind: 'node', ids: [obj] }, false);
  assert.deepEqual(m.filter((x) => !x.sep).map((x) => x.id), ['copy', 'cut', 'paste', 'duplicate', 'delete']);
  assert.ok(m.filter((x) => x.id !== 'paste' && !x.sep).every((x) => x.enabled));
  for (const fixed of ['start', 'end']) {
    const mf = menuItems(g, { kind: 'node', ids: [fixed] }, true);
    for (const id of ['copy', 'cut', 'duplicate', 'delete']) { const e = mf.find((x) => x.id === id)!; assert.equal(e.enabled, false, id); assert.ok(e.reason, id); }
    assert.equal(mf.find((x) => x.id === 'paste')!.enabled, true);
  }
  const mix = menuItems(g, { kind: 'node', ids: ['start', obj] }, false);
  assert.ok(mix.filter((x) => ['copy', 'cut', 'duplicate', 'delete'].includes(x.id)).every((x) => x.enabled));
});

test('menu lien : uniquement « Supprimer le lien »', () => {
  const m = menuItems(g0(), { kind: 'edge', id: 'x' }, true);
  assert.deepEqual(m.map((x) => x.id), ['deleteLink']);
});
