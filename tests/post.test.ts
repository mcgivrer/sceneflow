import test from 'node:test';
import assert from 'node:assert/strict';
import { BLOOM_LEVELS, BLOOM_WEIGHTS, bloomSizes } from '../src/lib/post';

test('bloom : pyramide à partir de la demi-résolution, chaque niveau divisé par deux', () => {
  const s = bloomSizes(1920, 1080);
  assert.equal(s.length, BLOOM_LEVELS);
  assert.deepEqual(s.slice(0, 3), [[960, 540], [480, 270], [240, 135]]);
});

test('bloom : coût total borné (moins de la moitié des pixels de l\'image) et tailles jamais nulles', () => {
  const px = bloomSizes(1920, 1080).reduce((a, [w, h]) => a + w * h, 0) / (1920 * 1080);
  assert.ok(px < 0.34, String(px));
  for (const [w, h] of bloomSizes(5, 3)) assert.ok(w >= 2 && h >= 2);
});

test('bloom : un poids positif par niveau', () => {
  assert.equal(BLOOM_WEIGHTS.length, BLOOM_LEVELS);
  assert.ok(BLOOM_WEIGHTS.every((w) => w >= 0 && w < 4) && BLOOM_WEIGHTS.some((w) => w > 0));
});
