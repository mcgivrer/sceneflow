import { test } from 'node:test';
import assert from 'node:assert/strict';
import { placeTip, splitBar, tipText } from '../src/lib/toolbar';

test('texte de tooltip : libellé et raccourci', () => {
  assert.equal(tipText('Déplacer', 'W'), 'Déplacer (W)');
  assert.equal(tipText('Options'), 'Options');
});
test('tooltip : sous le bouton, retourné au-dessus en bas de fenêtre, jamais hors fenêtre', () => {
  const win = { w: 1000, h: 700 }, s = { w: 120, h: 28 };
  const a = placeTip({ x: 100, y: 20, w: 32, h: 32 }, s, win); assert.equal(a.below, true); assert.equal(a.y, 60); assert.equal(a.x, 100 + 16 - 60);
  const b = placeTip({ x: 100, y: 660, w: 32, h: 32 }, s, win); assert.equal(b.below, false); assert.ok(b.y + s.h <= 700 - 6 && b.y < 660);
  const c = placeTip({ x: 0, y: 20, w: 32, h: 32 }, s, win); assert.equal(c.x, 6, 'collé au bord gauche avec marge');
  const d = placeTip({ x: 990, y: 20, w: 32, h: 32 }, s, win); assert.equal(d.x, 1000 - 6 - 120);
  const e = placeTip({ x: 500, y: 5, w: 32, h: 20 }, { w: 100, h: 900 }, { w: 1000, h: 700 }); assert.ok(e.y >= 6, 'tooltip plus haut que la fenêtre : borné');
});
const ITEMS = [
  { id: 'm1', prio: 4 }, { id: 'm2', prio: 0 }, { id: 'm3', prio: 4 }, { id: 't1', prio: 1 }, { id: 't2', prio: 1 }, { id: 'sp', prio: 3 }, { id: 'op', prio: 5 }, { id: 'de', prio: 6 }, { id: 'mx', prio: 7 }
];
test('barre d\'icônes : tout tient, rien n\'est replié', () => {
  const r = splitBar(ITEMS, 9 * 36, 36, 36); assert.deepEqual(r.folded, []); assert.equal(r.shown.length, 9);
  assert.deepEqual(splitBar(ITEMS, 0, 36, 36).folded, [], 'largeur inconnue : tout est affiché');
});
test('barre d\'icônes : on replie d\'abord les moins critiques et on réserve « … »', () => {
  const r = splitBar(ITEMS, 6 * 36, 36, 36);                              // 5 boutons + « … »
  assert.deepEqual(r.folded, ['m3', 'op', 'de', 'mx']); assert.deepEqual(r.shown, ['m1', 'm2', 't1', 't2', 'sp']);
  const n = splitBar(ITEMS, 3 * 36, 36, 36);                              // 2 boutons + « … » : le mode actif (prio 0) reste
  assert.equal(n.shown.length, 2); assert.ok(n.shown.includes('m2'));
  const z = splitBar(ITEMS, 20, 36, 36); assert.equal(z.shown.length, 0); assert.equal(z.folded.length, 9);
});
test('barre d\'icônes : ordre conservé, aucune perte, sur toutes les largeurs', () => {
  for (let w = 0; w <= 400; w += 7) {
    const r = splitBar(ITEMS, w, 36, 36);
    assert.deepEqual([...r.shown, ...r.folded].sort(), ITEMS.map((i) => i.id).sort());
    if (r.folded.length) assert.ok(r.shown.length * 36 + 36 <= Math.max(w, 36) || r.shown.length === 0, String(w));
    assert.deepEqual(r.shown, ITEMS.map((i) => i.id).filter((id) => r.shown.includes(id)));
  }
});
