<script lang="ts">
  import { gradePixel, lookOf, paramsOf } from '../lib/looks';
  import type { Vec3 } from '../lib/looks';

  /** Miniature d'une ambiance : scène synthétique étalonnée par la version logicielle de la chaîne (mêmes valeurs que le rendu). */
  let { id, w = 176, h = 99 }: { id: string; w?: number; h?: number } = $props();
  let cv: HTMLCanvasElement;

  // scène de référence : ciel dégradé, sol, deux façades, lampe chaude, enseigne magenta
  function scene(x: number, y: number): Vec3 {
    let c: Vec3 = y < 0.62 ? [0.16 + 0.55 * (1 - y), 0.22 + 0.45 * (1 - y), 0.38 + 0.5 * (1 - y)] : [0.22, 0.2, 0.19];
    if (x > 0.08 && x < 0.34 && y > 0.22 && y < 0.62) c = [0.32, 0.26, 0.24];
    if (x > 0.62 && x < 0.9 && y > 0.12 && y < 0.62) c = [0.2, 0.24, 0.3];
    if (x > 0.66 && x < 0.74 && y > 0.25 && y < 0.34) c = [0.95, 0.85, 0.55];
    if (x > 0.38 && x < 0.54 && y > 0.3 && y < 0.42) c = [1, 0.3, 0.7];
    const d = Math.hypot((x - 0.46) * 1.7, y - 0.2);
    if (d < 0.07) c = [1, 0.95, 0.8]; else if (d < 0.2) { const k = (0.2 - d) / 0.13 * 0.35; c = [c[0] + k, c[1] + k * 0.8, c[2] + k * 0.5]; }
    return c;
  }
  $effect(() => {
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const p = paramsOf(lookOf(id), w / h);
    const img = ctx.createImageData(w, h);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const x = i / w, y = j / h, r = Math.hypot((x - 0.5) * 2, (y - 0.5) * 2);
      const o = (j * w + i) * 4;
      if (Math.abs(y - 0.5) > (1 - p.bars) / 2) { img.data[o + 3] = 255; continue; }
      const g = gradePixel(scene(x, y), p, r);
      const n = (Math.sin(i * 12.9898 + j * 78.233) * 43758.5453 % 1 - 0.5) * p.grain * 2.2;
      img.data[o] = Math.max(0, Math.min(255, (g[0] + n) * 255)); img.data[o + 1] = Math.max(0, Math.min(255, (g[1] + n) * 255)); img.data[o + 2] = Math.max(0, Math.min(255, (g[2] + n) * 255)); img.data[o + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  });
</script>

<canvas bind:this={cv} width={w} height={h} aria-label="Aperçu de l'ambiance {lookOf(id).label}"></canvas>

<style>canvas { width: 176px; max-width: 100%; height: auto; border: 1px solid var(--line2); display: block; image-rendering: auto; }</style>
