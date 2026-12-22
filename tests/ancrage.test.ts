import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  defaultDock, dockTo, detach, attach, raise, hitTest, previewRect, normalizeDock, validateDock, migrateLayout, serializeDock, zones, zoneOf, findZone, floatOf,
  allViews, isOpenIn, VIEW_IDS, setSplitSize, toggleView, revealView, moveInZone, zoneBodySizes, setHidden, nodeShown, resizeFloat, setFloatRect, keepFloatsOnScreen, FLOAT_MIN2, MIN_ZONE
} from '../src/lib/dock';
import type { Dock, DockNode, ZoneRect, Rect } from '../src/lib/dock';
import { DEFAULT_LAYOUT, normalizeLayout } from '../src/lib/layout';

const WIN: Rect = { x: 0, y: 0, w: 1600, h: 900 };
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
/** Invariants : chaque vue exactement une fois, pas de zone vide, pas de découpe à un enfant, pas de découpes imbriquées de même sens, tailles normalisées. */
function check(d: Dock) {
  const v = allViews(d); assert.deepEqual([...v].sort(), [...VIEW_IDS].sort(), 'chaque vue exactement une fois');
  const ids = zones(d.root).map((z) => z.id); assert.equal(new Set(ids).size, ids.length, 'identifiants de zones uniques');
  const walk = (n: DockNode, parentDir?: string) => {
    if (n.t === 'zone') { assert.ok(n.views.length > 0, 'zone non vide'); return; }
    assert.ok(n.kids.length >= 2, 'découpe à au moins deux enfants'); assert.notEqual(n.dir, parentDir, 'pas de découpes imbriquées de même sens');
    assert.equal(n.sizes.length, n.kids.length); assert.ok(Math.abs(sum(n.sizes) - 1) < 1e-9, 'tailles normalisées');
    n.kids.forEach((k) => walk(k, n.dir));
  };
  if (d.root) walk(d.root);
}
const zr = (id: string, x: number, y: number, w: number, h: number, head = true): ZoneRect => ({ id, rect: { x, y, w, h }, head: head ? { x, y, w, h: 36 } : null });

test('disposition par défaut : arbre équivalent à l\'ancienne grille', () => {
  const d = defaultDock(); check(d);
  assert.deepEqual(zones(d.root).map((z) => z.id), ['pal', 'graph', 'vp', 'panel', 'tl']);
  const root = d.root as Extract<DockNode, { t: 'split' }>; assert.equal(root.dir, 'v');
  const top = root.kids[0] as Extract<DockNode, { t: 'split' }>; assert.equal(top.dir, 'h'); assert.equal(top.kids.length, 3);
  assert.deepEqual(findZone(d, 'panel')!.views, ['inspect', 'mat', 'dsl', 'problems']);
  assert.equal(findZone(d, 'panel')!.open.inspect, true); assert.equal(findZone(d, 'panel')!.open.mat, false);
  assert.deepEqual(findZone(d, 'pal')!.views, ['scene', 'pal'], 'arbre de scène au-dessus de la palette'); assert.ok(findZone(d, 'pal')!.open.scene && findZone(d, 'pal')!.open.pal);
  // colonne de gauche ≈ 240 px, colonne de droite ≈ 430 px, timeline ≈ 210 px sur une fenêtre de 1600 × 900
  assert.ok(Math.abs(top.sizes[0] * 1568 - 240) < 2 && Math.abs(top.sizes[2] * 1568 - 430) < 2);
  assert.ok(Math.abs(root.sizes[1] * 814 - 210) < 2);
});

test('ancrer sur le bord d\'une zone occupée : division perpendiculaire 50/50', () => {
  const d = dockTo(defaultDock(), 'dsl', { kind: 'zone', zone: 'graph', side: 'bottom' }); check(d);
  const g = zoneOf(d, 'graph')!, n = zoneOf(d, 'dsl')!;
  assert.notEqual(g.id, n.id); assert.deepEqual(n.views, ['dsl']);
  assert.deepEqual(findZone(d, 'panel')!.views, ['inspect', 'mat', 'problems']);
  // graph et dsl sont désormais dans une découpe verticale 50/50 au même niveau
  const find = (nd: DockNode): DockNode | null => nd.t === 'split' ? (nd.kids.some((k) => k.t === 'zone' && k.id === g.id) ? nd : nd.kids.map(find).find(Boolean) ?? null) : null;
  const sp = find(d.root!) as Extract<DockNode, { t: 'split' }>; assert.equal(sp.dir, 'v');
  const i = sp.kids.findIndex((k) => k.t === 'zone' && k.id === g.id);
  assert.equal(sp.kids[i + 1].t === 'zone' && (sp.kids[i + 1] as any).id, n.id);
  assert.ok(Math.abs(sp.sizes[i] - sp.sizes[i + 1]) < 1e-9);
});

test('bord gauche/droit d\'une zone : deux zones côte à côte, la nouvelle du côté visé', () => {
  const d = dockTo(defaultDock(), 'tl', { kind: 'zone', zone: 'vp', side: 'left' }); check(d);
  const sp = (function f(n: DockNode): any { return n.t === 'split' ? (n.kids.some((k) => k.t === 'zone' && k.id === 'vp') ? n : n.kids.map(f).find(Boolean)) : null; })(d.root!);
  assert.equal(sp.dir, 'h'); const i = sp.kids.findIndex((k: any) => k.id === 'vp');
  assert.deepEqual(sp.kids[i - 1].views, ['tl']);
});

test('déposer une vue seule sur son propre bord ne change rien', () => {
  const d0 = defaultDock(); assert.equal(dockTo(d0, 'graph', { kind: 'zone', zone: 'graph', side: 'left' }), d0);
  assert.equal(dockTo(d0, 'inspect', { kind: 'stack', zone: 'panel' }), d0);
});

test('bords de fenêtre : gauche, droite, haut, bas ; haut et bas peuvent accueillir plusieurs zones', () => {
  let d = defaultDock();
  d = dockTo(d, 'problems', { kind: 'window', side: 'top' }); check(d);
  const root = d.root as Extract<DockNode, { t: 'split' }>; assert.equal(root.dir, 'v'); assert.deepEqual((root.kids[0] as any).views, ['problems']);
  d = dockTo(d, 'dsl', { kind: 'window', side: 'top' }); check(d);
  const band = (d.root as any).kids[0];                                           // la bande du haut : deux zones côte à côte
  assert.equal(band.dir, 'h'); assert.deepEqual(band.kids.map((k: any) => k.views), [['problems'], ['dsl']]);
  d = dockTo(d, 'mat', { kind: 'window', side: 'top' }); check(d);                 // un troisième dépôt sur le bord s'ajoute à la bande
  assert.deepEqual(((d.root as any).kids[0] as any).kids.map((k: any) => k.views), [['problems'], ['dsl'], ['mat']]);
  // le bas : la timeline est déjà une bande, la nouvelle zone se place à côté d'elle
  d = dockTo(d, 'pal', { kind: 'window', side: 'bottom' }); check(d);
  const bot = (d.root as any).kids[(d.root as any).kids.length - 1]; assert.equal(bot.dir, 'h'); assert.deepEqual(bot.kids.map((k: any) => k.views), [['tl'], ['pal']]);
  // pour empiler plutôt : bord haut d'une zone
  d = dockTo(d, 'inspect', { kind: 'window', side: 'left' }); check(d);
  d = dockTo(d, 'vp', { kind: 'window', side: 'right' }); check(d);
});
test('vider une zone la supprime et remonte les découpes', () => {
  let d = defaultDock();
  d = dockTo(d, 'pal', { kind: 'stack', zone: 'panel' }); check(d);                  // la palette quitte sa zone…
  assert.deepEqual(findZone(d, 'pal')!.views, ['scene']); d = dockTo(d, 'scene', { kind: 'stack', zone: 'panel' }); check(d);   // …puis l'arbre : la zone, vide, disparaît
  assert.equal(findZone(d, 'pal'), undefined); assert.ok(findZone(d, 'panel')!.views.includes('pal'));
  d = dockTo(d, 'tl', { kind: 'stack', zone: 'graph' }); check(d);
  assert.equal(findZone(d, 'tl'), undefined);
  // il ne reste que deux colonnes ; la racine n'est plus une découpe verticale à un enfant
  assert.equal((d.root as any).dir, 'h');
});

test('empiler : ajoute la vue en fin de zone, ouverte', () => {
  const d = dockTo(defaultDock(), 'tl', { kind: 'stack', zone: 'panel' }); check(d);
  const z = findZone(d, 'panel')!; assert.deepEqual(z.views.slice(-1), ['tl']); assert.equal(z.open.tl, true);
});

test('détacher / rattacher : jamais de vue perdue, retour à la dernière zone sinon bord par défaut', () => {
  const vw = 1600, vh = 900; let d = defaultDock();
  d = detach(d, 'dsl', { x: 300, y: 200, w: 500, h: 400 }, vw, vh); check(d);
  const f = floatOf(d, 'dsl')!; assert.equal(f.last, 'panel'); assert.deepEqual([f.w, f.h], [500, 400]);
  assert.ok(!findZone(d, 'panel')!.views.includes('dsl'));
  const back = attach(d, 'dsl'); check(back); assert.equal(zoneOf(back, 'dsl')!.id, 'panel'); assert.equal(floatOf(back, 'dsl'), undefined);
  // dernière zone disparue : bord par défaut
  let e = detach(defaultDock(), 'pal', undefined, vw, vh);
  e = dockTo(e, 'tl', { kind: 'window', side: 'left' }); check(e);
  const e2 = attach(e, 'pal'); check(e2); assert.ok(zoneOf(e2, 'pal'));
  // tout détacher puis tout rattacher
  let all = defaultDock(); for (const v of VIEW_IDS) all = detach(all, v, undefined, vw, vh);
  assert.equal(all.root, null); check(all);
  for (const v of VIEW_IDS) all = attach(all, v);
  check(all); assert.equal(all.floats.length, 0);
});

test('panneaux flottants : premier plan, rectangle borné, taille minimale 200 × 120', () => {
  let d = detach(detach(defaultDock(), 'dsl', undefined, 1600, 900), 'mat', undefined, 1600, 900);
  assert.ok(floatOf(d, 'mat')!.z > floatOf(d, 'dsl')!.z);
  d = raise(d, 'dsl'); assert.ok(floatOf(d, 'dsl')!.z > floatOf(d, 'mat')!.z);
  d = setFloatRect(d, 'dsl', { x: -50, y: 5000, w: 10, h: 10 }, 1000, 700);
  const f = floatOf(d, 'dsl')!; assert.ok(f.x >= 0 && f.y + f.h <= 700 && f.w >= FLOAT_MIN2.w && f.h >= FLOAT_MIN2.h);
  d = resizeFloat(d, 'dsl', 'se', -9999, -9999, 1000, 700); assert.equal(floatOf(d, 'dsl')!.w, 200); assert.equal(floatOf(d, 'dsl')!.h, 120);
  d = keepFloatsOnScreen(setFloatRect(d, 'mat', { x: 800, y: 500, w: 600, h: 400 }, 2000, 1500), 1000, 700);
  const m = floatOf(d, 'mat')!; assert.ok(m.x + m.w <= 1000 && m.y + m.h <= 700);
});

test('hit-test : bords de fenêtre prioritaires, bande d\'en-tête = empiler, bords de zone, rien au centre', () => {
  const zs = [zr('a', 0, 0, 800, 900), zr('b', 800, 0, 800, 900, false)];
  assert.deepEqual(hitTest(zs, WIN, { x: 5, y: 400 }), { kind: 'window', side: 'left' });
  assert.deepEqual(hitTest(zs, WIN, { x: 1595, y: 400 }), { kind: 'window', side: 'right' });
  assert.deepEqual(hitTest(zs, WIN, { x: 400, y: 3 }), { kind: 'window', side: 'top' });
  assert.deepEqual(hitTest(zs, WIN, { x: 400, y: 896 }), { kind: 'window', side: 'bottom' });
  assert.deepEqual(hitTest(zs, WIN, { x: 400, y: 20 + 10 }), { kind: 'stack', zone: 'a' });
  assert.deepEqual(hitTest(zs, WIN, { x: 790, y: 450 }), { kind: 'zone', zone: 'a', side: 'right' });
  assert.deepEqual(hitTest(zs, WIN, { x: 810, y: 450 }), { kind: 'zone', zone: 'b', side: 'left' });
  assert.deepEqual(hitTest(zs, WIN, { x: 1200, y: 50 }), { kind: 'zone', zone: 'b', side: 'top' });
  assert.deepEqual(hitTest(zs, WIN, { x: 1200, y: 850 }), { kind: 'zone', zone: 'b', side: 'bottom' });
  assert.equal(hitTest(zs, WIN, { x: 1200, y: 450 }), null, 'pas de dépôt au centre');
  assert.equal(hitTest(zs, WIN, { x: -5, y: 5 }), null, 'hors fenêtre');
  assert.equal(hitTest([], WIN, { x: 800, y: 450 }), null);
});

test('aperçu : moitié de la zone côté visé, quart de fenêtre pour un bord', () => {
  const zs = [zr('a', 100, 100, 400, 300)];
  assert.deepEqual(previewRect({ kind: 'zone', zone: 'a', side: 'left' }, zs, WIN), { x: 100, y: 100, w: 200, h: 300 });
  assert.deepEqual(previewRect({ kind: 'zone', zone: 'a', side: 'bottom' }, zs, WIN), { x: 100, y: 250, w: 400, h: 150 });
  assert.deepEqual(previewRect({ kind: 'window', side: 'right' }, zs, WIN), { x: 1200, y: 0, w: 400, h: 900 });
  assert.equal(previewRect({ kind: 'zone', zone: 'zz', side: 'left' }, zs, WIN), null);
});

test('opérations successives : les invariants tiennent après de nombreux déplacements', () => {
  let d = defaultDock(); let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const sides = ['left', 'right', 'top', 'bottom'] as const;
  for (let k = 0; k < 400; k++) {
    const v = VIEW_IDS[Math.floor(rnd() * VIEW_IDS.length)], r = rnd(), zs = zones(d.root);
    if (r < 0.15) d = detach(d, v, undefined, 1600, 900);
    else if (r < 0.3) d = attach(d, v);
    else if (r < 0.45) d = dockTo(d, v, { kind: 'window', side: sides[Math.floor(rnd() * 4)] });
    else if (r < 0.55 && zs.length) d = dockTo(d, v, { kind: 'stack', zone: zs[Math.floor(rnd() * zs.length)].id });
    else if (zs.length) d = dockTo(d, v, { kind: 'zone', zone: zs[Math.floor(rnd() * zs.length)].id, side: sides[Math.floor(rnd() * 4)] });
    check(d);
  }
  assert.ok(normalizeDock(JSON.parse(serializeDock(d)) ? { v: 3, dock: JSON.parse(JSON.stringify(d)) } : null));
});

test('tailles de découpe : la part d\'un enfant se règle, le voisin compense', () => {
  const d = setSplitSize(defaultDock(), [0], 0, 0.3); const top = (d.root as any).kids[0];
  assert.ok(Math.abs(top.sizes[0] - 0.3) < 1e-9); assert.ok(Math.abs(sum(top.sizes) - 1) < 1e-9);
  const lim = setSplitSize(defaultDock(), [0], 0, -5); assert.ok((lim.root as any).kids[0].sizes[0] > 0);
  assert.equal(setSplitSize(defaultDock(), [9], 0, 0.3).root !== null, true);
});

test('accordéon d\'une zone : ouvrir/fermer, révéler, réordonner, hauteurs', () => {
  let d = defaultDock();
  d = toggleView(d, 'mat'); assert.equal(findZone(d, 'panel')!.open.mat, true);
  d = toggleView(d, 'mat'); assert.equal(findZone(d, 'panel')!.open.mat, false);
  d = revealView(d, 'dsl'); assert.equal(findZone(d, 'panel')!.open.dsl, true); assert.equal(findZone(d, 'panel')!.open.inspect, true, 'les autres restent ouvertes');
  assert.equal(revealView(d, 'dsl'), d);
  const n = revealView(d, 'problems', true); assert.equal(n.last, 'problems');
  d = moveInZone(d, 'dsl', -1); assert.deepEqual(findZone(d, 'panel')!.views, ['inspect', 'dsl', 'mat', 'problems']);
  assert.equal(moveInZone(d, 'inspect', -1), d);
  const s = zoneBodySizes(['inspect', 'dsl'], { inspect: 300, dsl: 260 }, 800, 4);
  assert.equal(s.inspect, 300); assert.equal(s.dsl, 800 - 4 * 36 - 8 - 300);
  const small = zoneBodySizes(['inspect', 'dsl'], { inspect: 500, dsl: 260 }, 400, 4); assert.ok(small.inspect >= 80 && small.dsl >= 80);
});

test('vues masquées : une zone dont toutes les vues sont masquées est invisible', () => {
  let d = defaultDock(); for (const v of ['inspect', 'mat', 'dsl', 'problems'] as const) d = setHidden(d, v, true);
  assert.equal(nodeShown(d, findZone(d, 'panel')!), false); assert.equal(nodeShown(d, d.root!), true);
  check(d);
});

test('validation : JSON invalide, vue inconnue, vue en double, arbre incohérent → défaut ; vue manquante ajoutée', () => {
  const def = defaultDock();
  for (const bad of [null, 'x', 42, { v: 3 }, { v: 3, dock: null }, { v: 3, dock: { root: { t: 'zone', id: 'a', views: ['zzz'] } } },
    { v: 3, dock: { root: { t: 'zone', id: 'a', views: ['pal', 'pal'] } } },
    { v: 3, dock: { root: { t: 'split', dir: 'h', sizes: [1], kids: [{ t: 'zone', id: 'a', views: ['pal'] }, { t: 'zone', id: 'b', views: ['graph'] }] } } },
    { v: 3, dock: { root: { t: 'split', dir: 'x', sizes: [1, 1], kids: [{ t: 'zone', id: 'a', views: ['pal'] }, { t: 'zone', id: 'b', views: ['graph'] }] } } },
    { v: 3, dock: { root: { t: 'zone', id: 'a', views: ['pal'] }, floats: [{ view: 'pal' }] } },
    { v: 3, dock: { root: { t: 'zone', id: 'a', views: ['pal'] }, floats: 'oops' } },
    { v: 3, dock: { root: { t: 'split', dir: 'h', sizes: [1, -1], kids: [{ t: 'zone', id: 'a', views: ['pal'] }, { t: 'zone', id: 'b', views: ['graph'] }] } } },
    { v: 3, dock: { root: { t: 'split', dir: 'h', sizes: [1, 1], kids: [{ t: 'zone', id: 'a', views: ['pal'] }, { t: 'zone', id: 'a', views: ['graph'] }] } } }])
    assert.deepEqual(normalizeDock(bad), def, JSON.stringify(bad));
  // disposition enregistrée avant l'arbre de scène : il s'empile avec la palette, les autres zones et tailles ne bougent pas
  const old = JSON.parse(serializeDock(def)), kid = old.dock.root.kids[0].kids[0]; kid.views = ['pal']; delete kid.open.scene; delete kid.h.scene; kid.open = {};
  const up = normalizeDock(old); check(up); assert.deepEqual(zoneOf(up, 'scene')!.views, ['scene', 'pal']); assert.ok(isOpenIn(zoneOf(up, 'pal')!, 'pal') && isOpenIn(zoneOf(up, 'pal')!, 'scene')); assert.deepEqual((up.root as any).kids[0].sizes, (def.root as any).kids[0].sizes);
  const part = normalizeDock({ v: 3, dock: { root: { t: 'split', dir: 'h', sizes: [1, 1], kids: [{ t: 'zone', id: 'a', views: ['pal'] }, { t: 'zone', id: 'b', views: ['graph', 'vp'] }] } } });
  check(part); assert.ok(zoneOf(part, 'tl') && zoneOf(part, 'inspect'), 'les vues manquantes sont ajoutées');
  assert.deepEqual(zoneOf(part, 'graph')!.views, ['graph', 'vp']);
  const d = detach(dockTo(defaultDock(), 'dsl', { kind: 'window', side: 'top' }), 'mat', { x: 50, y: 60, w: 400, h: 300 }, 1600, 900);
  assert.deepEqual(normalizeDock(JSON.parse(serializeDock(d))), d, 'aller-retour de sérialisation');
});

test('migration v1/v2 → v3 : tailles conservées, repliages, panneau flottant, accordéons', () => {
  const l = normalizeLayout({ v: 2, palW: 220, rightW: 500, tlH: 260, vpH: 380, open: { pal: false, graph: true, vp: true, panel: true, tl: false }, float: { on: false, full: false, rect: { x: 100, y: 100, w: 600, h: 400 } },
    acc: { order: ['dsl', 'inspect', 'mat', 'problems'], open: { dsl: true, inspect: false, mat: true, problems: false }, h: { dsl: 200, inspect: 300, mat: 240, problems: 160 }, last: 'dsl', autoProblems: true } }, 1600, 900);
  const d = migrateLayout(l, 1600, 900); check(d);
  assert.deepEqual(findZone(d, 'panel')!.views, ['dsl', 'inspect', 'mat', 'problems']); assert.equal(findZone(d, 'panel')!.open.dsl, true); assert.equal(findZone(d, 'panel')!.h.dsl, 200);
  assert.equal(d.hidden.pal, true); assert.equal(d.hidden.tl, true); assert.equal(d.hidden.graph, false); assert.equal(d.autoProblems, true);
  const top = (d.root as any).kids[0]; assert.ok(Math.abs(top.sizes[0] * 1568 - 220) < 2);
  const fl = migrateLayout(normalizeLayout({ v: 2, float: { on: true, full: true, rect: { x: 30, y: 40, w: 640, h: 460 } } }, 1600, 900), 1600, 900); check(fl);
  assert.ok(floatOf(fl, 'vp')); assert.equal(floatOf(fl, 'vp')!.full, true); assert.equal(zoneOf(fl, 'vp'), undefined);
  const v1 = normalizeDock({ v: 1, palW: 200, rightW: 480, tlH: 200, vpH: 300, open: {} }, 1600, 900); check(v1);
  assert.deepEqual(normalizeDock(DEFAULT_LAYOUT, 1600, 900), migrateLayout(DEFAULT_LAYOUT, 1600, 900));
  assert.deepEqual(validateDock(JSON.parse(serializeDock(defaultDock())).dock), defaultDock());
  assert.ok(MIN_ZONE === 120);
});

test('menu clavier « Déplacer vers » : entrées selon l\'état de la vue', async () => {
  const { viewMenu } = await import('../src/lib/dockmenu');
  let d = defaultDock();
  const m = viewMenu(d, 'dsl'); assert.deepEqual(m[0].children!.map((c) => c.id), ['to:left', 'to:right', 'to:top', 'to:bottom']);
  assert.ok(m.some((i) => i.id === 'float') && !m.some((i) => i.id === 'attach'));
  assert.equal(m.find((i) => i.id === 'down')!.enabled, true); assert.equal(viewMenu(d, 'problems').find((i) => i.id === 'down')!.enabled, false);
  assert.equal(viewMenu(d, 'graph').some((i) => i.id === 'up'), false, 'pas de réordonnancement pour une vue seule');
  d = detach(d, 'dsl', undefined, 1600, 900);
  const f = viewMenu(d, 'dsl'); assert.ok(f.some((i) => i.id === 'attach') && f.some((i) => i.id === 'full') && !f.some((i) => i.id === 'float'));
});

test('rattacher une vue seule dans sa zone : retour exact à la place et à la taille d\'origine', () => {
  const d0 = setSplitSize(defaultDock(1800, 1000), [0], 0, 0.3);
  const f = detach(d0, 'vp', undefined, 1800, 1000); check(f);
  assert.deepEqual(attach(f, 'vp').root, d0.root);
  // disposition modifiée entre-temps : repli sur le bord par défaut, vue jamais perdue
  const moved = dockTo(f, 'tl', { kind: 'window', side: 'left' }), back = attach(moved, 'vp'); check(back); assert.ok(zoneOf(back, 'vp'));
  // aller-retour de sérialisation : la mémoire de retour est conservée, et une valeur corrompue est ignorée sans casser
  assert.deepEqual(attach(normalizeDock(JSON.parse(serializeDock(f))), 'vp').root, d0.root);
  const bad = JSON.parse(serializeDock(f)); bad.dock.floats[0].back.root = { t: 'zone', id: 'x', views: ['pal'] };
  const out = attach(normalizeDock(bad), 'vp'); check(out); assert.ok(zoneOf(out, 'vp'));
});

test('bandes du haut et du bas : la rangée principale n\'est pas une bande', () => {
  let d = dockTo(defaultDock(), 'vp', { kind: 'window', side: 'left' });       // la rangée du haut ne contient plus que des zones feuilles
  d = dockTo(d, 'dsl', { kind: 'window', side: 'top' }); check(d);
  const root = d.root as any; assert.equal(root.dir, 'v'); assert.deepEqual(root.kids[0].views, ['dsl'], 'nouvelle zone pleine largeur au-dessus, pas une colonne de plus');
  d = dockTo(d, 'mat', { kind: 'window', side: 'top' }); check(d);
  assert.deepEqual((d.root as any).kids[0].kids.map((k: any) => k.views), [['dsl'], ['mat']]);
  assert.equal(findZone(defaultDock(), 'tl')!.band, true);
});
