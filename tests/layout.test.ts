import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_LAYOUT, clampRect, defaultFloat, keyStep, limits, moveRect, normalizeLayout, resizeRect } from '../src/lib/layout';

test('disposition : valeurs invalides ou version inconnue → défaut', () => {
  assert.deepEqual(normalizeLayout(null), DEFAULT_LAYOUT);
  assert.deepEqual(normalizeLayout({ v: 99, palW: 300 }), DEFAULT_LAYOUT);
  const l = normalizeLayout({ v: 1, palW: 'x', rightW: 99999, tlH: -5, vpH: NaN, open: { graph: false } }, 1200, 800);
  assert.equal(l.palW, DEFAULT_LAYOUT.palW);
  assert.ok(l.rightW <= 1200 - l.palW - 16 - 260 && l.rightW >= 300);
  assert.equal(l.tlH, 90);
  assert.equal(l.open.graph, false); assert.equal(l.open.pal, true);
});

test('disposition : relecture d\'une disposition valide, bornée à la fenêtre', () => {
  const l = normalizeLayout({ v: 1, palW: 240, rightW: 500, tlH: 260, vpH: 400, open: {}, float: { on: true, full: false, rect: { x: 5000, y: -40, w: 10, h: 10 } } }, 1000, 700);
  assert.equal(l.palW, 240); assert.equal(l.float.on, true);
  assert.ok(l.float.rect.x + l.float.rect.w <= 1000 && l.float.rect.y >= 0 && l.float.rect.w >= 320 && l.float.rect.h >= 240);
});

test('panneau flottant : déplacement et redimensionnement restent dans l\'écran', () => {
  const r = { x: 100, y: 100, w: 500, h: 400 };
  assert.deepEqual(moveRect(r, 9999, 9999, 1000, 800), { x: 500, y: 400, w: 500, h: 400 });
  assert.deepEqual(moveRect(r, -9999, -9999, 1000, 800), { x: 0, y: 0, w: 500, h: 400 });
  const se = resizeRect(r, 'se', 50, 30, 1000, 800); assert.deepEqual(se, { x: 100, y: 100, w: 550, h: 430 });
  const nw = resizeRect(r, 'nw', -40, -20, 1000, 800); assert.deepEqual(nw, { x: 60, y: 80, w: 540, h: 420 });   // le coin opposé (600,500) reste fixe
  const tiny = resizeRect(r, 'w', 900, 0, 1000, 800); assert.equal(tiny.w, 320); assert.equal(tiny.x + tiny.w, 600);
  assert.deepEqual(clampRect({ x: 0, y: 0, w: 5000, h: 5000 }, 800, 600), { x: 0, y: 0, w: 800, h: 600 });
  const d = defaultFloat(1600, 900); assert.ok(d.x >= 0 && d.x + d.w <= 1600 && d.y + d.h <= 900);
});

test('séparateur au clavier : pas, Maj, bornes, sens', () => {
  assert.equal(keyStep('ArrowRight', false, true, 1, 200, 100, 400), 216);
  assert.equal(keyStep('ArrowRight', true, true, 1, 200, 100, 400), 264);
  assert.equal(keyStep('ArrowLeft', false, true, -1, 200, 100, 400), 216);   // colonne de droite : tirer à gauche l'agrandit
  assert.equal(keyStep('ArrowUp', false, false, -1, 200, 100, 400), 216);    // timeline : monter l'agrandit
  assert.equal(keyStep('ArrowDown', false, false, 1, 395, 100, 400), 400);
  assert.equal(keyStep('Home', false, true, 1, 200, 100, 400), 100);
  assert.equal(keyStep('End', false, true, 1, 200, 100, 400), 400);
  assert.equal(keyStep('a', false, true, 1, 200, 100, 400), null);
  const lim = limits(1000, 700, { palW: 180, rightW: 430 }); assert.ok(lim.rightW[1] >= 300 && lim.vpH[1] >= 140);
});
