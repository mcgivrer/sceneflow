import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ICONS, ICON_IDS } from '../src/lib/icons';

test('icônes : src/lib/icons.ts correspond à src/assets/icons.json (généré, à jour)', () => {
  const json = JSON.parse(readFileSync('src/assets/icons.json', 'utf8')) as { id: string; label: string; tip: string; key?: string; svg: string }[];
  assert.deepEqual(ICON_IDS, json.map((i) => i.id), 'ids et ordre : relancer npm run icons');
  for (const j of json) { const d = ICONS[j.id as keyof typeof ICONS]; assert.equal(d.svg, j.svg, j.id); assert.equal(d.tip, j.tip); assert.equal(d.key, j.key); }
});
test('icônes : ids uniques, libellés et bulles non vides, SVG limité aux formes autorisées', () => {
  assert.equal(new Set(ICON_IDS).size, ICON_IDS.length);
  for (const id of ICON_IDS) {
    const d = ICONS[id];
    assert.ok(d.label.trim() && d.tip.trim(), id);
    assert.ok(/^(?:<(?:path|circle|rect|line|polyline|polygon|ellipse|g)\b[^<>]*\/?>|<\/g>|\s)*$/.test(d.svg), id);
    assert.ok(!/\bon\w+\s*=|javascript:|<script/i.test(d.svg), id);
  }
});
test('icônes : toutes celles que l\'interface référence existent', () => {
  const need = ['mode-wire', 'mode-face', 'mode-shadow', 'mode-material', 'mode-render', 'options', 'detach', 'attach', 'maximize', 'restore', 'more', 'select', 'move', 'rotate', 'space-world', 'space-local', 'snap-on', 'snap-off', 'view-edit', 'view-plan', 'plan-from-view', 'look-preview', 'ok',
    'undo', 'redo', 'run-view', 'layout', 'example', 'generate', 'refine', 'cancel', 'history', 'help', 'fit', 'arrange', 'delete', 'unset', 'edit', 'customize', 'open', 'copy', 'to-start', 'play', 'pause', 'seed', 'grip', 'up', 'down', 'expand', 'collapse', 'close', 'fullscreen', 'reset-layout'];
  for (const n of need) assert.ok(ICON_IDS.includes(n as never), n);
});

// ─── Lot 12b : icônes des types de nœuds, des vues et des menus ───
import { KINDS, nodeIcon } from '../src/lib/catalog';
import { VIEW_IDS, VIEW_ICONS, VIEW_LABELS, defaultDock, floatOf, detach } from '../src/lib/dock';
import { menuItems } from '../src/lib/nodemenu';
import type { MenuItem } from '../src/lib/nodemenu';
import { viewMenu } from '../src/lib/dockmenu';
import { exampleGraph } from '../src/lib/example';

test('icônes : chaque type de nœud et chaque vue a son icône dans le jeu', () => {
  for (const k of Object.keys(KINDS)) assert.ok(ICON_IDS.includes(nodeIcon(k as never)), 'nœud ' + k);
  for (const v of VIEW_IDS) assert.ok(ICON_IDS.includes(VIEW_ICONS[v]), 'vue ' + v);
  assert.equal(new Set(VIEW_IDS.map((v) => VIEW_ICONS[v])).size, VIEW_IDS.length, 'une icône par vue');
  assert.ok(VIEW_IDS.every((v) => VIEW_LABELS[v]));
});
test('icônes : les icônes des menus contextuels existent, le texte des entrées est conservé', () => {
  const walk = (a: MenuItem[]): MenuItem[] => a.flatMap((x) => [x, ...(x.children ? walk(x.children) : [])]);
  const g = exampleGraph(), hero = g.nodes.find((n) => n.type === 'object')!.id;
  const d0 = defaultDock(), d1 = detach(d0, 'dsl', undefined, 1600, 900);
  assert.ok(floatOf(d1, 'dsl'));
  const all = [...menuItems(g, { kind: 'pane' }, true), ...menuItems(g, { kind: 'node', ids: [hero] }, true), ...menuItems(g, { kind: 'edge', id: 'x' }, false), ...viewMenu(d0, 'inspect'), ...viewMenu(d1, 'dsl'), ...viewMenu({ ...d0, max: 'vp' }, 'vp')];
  for (const it of walk(all)) {
    if (it.sep) continue;
    assert.ok(it.label.trim(), it.id + ' garde son texte');
    if (it.icon) assert.ok(ICON_IDS.includes(it.icon), it.id + ' : icône inconnue ' + it.icon);
  }
  const top = menuItems(g, { kind: 'node', ids: [hero] }, true).filter((x) => !x.sep);
  assert.ok(top.every((x) => x.icon), 'copier, couper, coller, dupliquer, supprimer : une icône chacun');
  const create = menuItems(g, { kind: 'pane' }, true)[0];
  assert.ok(walk(create.children!).filter((x) => x.id.startsWith('create:')).every((x) => x.icon === nodeIcon(x.id.slice(7) as never)), 'Créer : l\'icône du type de nœud devant chaque entrée');
});
