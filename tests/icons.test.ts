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
  const need = ['mode-wire', 'mode-face', 'mode-shadow', 'mode-material', 'mode-render', 'options', 'detach', 'attach', 'maximize', 'restore', 'more', 'select', 'move', 'rotate', 'space-world', 'space-local', 'snap-on', 'snap-off', 'view-edit', 'view-plan', 'plan-from-view', 'look-preview', 'ok'];
  for (const n of need) assert.ok(ICON_IDS.includes(n as never), n);
});
