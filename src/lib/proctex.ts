// Textures de relief (bump) générées par canvas : déterministes, aucune ressource externe.
import * as THREE from 'three';
import { mulberry32 } from './tracks';
import type { BumpKind } from './materials';

const cache = new Map<string, THREE.CanvasTexture>();
const N = 128;

function draw(kind: BumpKind): HTMLCanvasElement {
  const c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d')!;
  const r = mulberry32(kind.length * 977 + kind.charCodeAt(0));
  g.fillStyle = '#808080'; g.fillRect(0, 0, N, N);
  const grey = (v: number) => { const x = Math.max(0, Math.min(255, v | 0)); return `rgb(${x},${x},${x})`; };
  switch (kind) {
    case 'grain': for (let i = 0; i < 500; i++) { g.fillStyle = grey(110 + r() * 60); g.fillRect(0, r() * N, N, 1); } break;
    case 'bricks': {
      g.fillStyle = '#303030'; g.fillRect(0, 0, N, N);
      for (let y = 0; y < 8; y++) for (let x = 0; x < 4; x++) { const ox = (y % 2) * 16; g.fillStyle = grey(170 + r() * 50); g.fillRect(x * 32 + ox + 1, y * 16 + 1, 30, 14); }
      break;
    }
    case 'planks':
      for (let p = 0; p < 4; p++) { g.fillStyle = grey(150 + r() * 30); g.fillRect(p * 32 + 1, 0, 30, N); for (let i = 0; i < 60; i++) { g.fillStyle = grey(120 + r() * 80); g.fillRect(p * 32 + 2 + r() * 28, 0, 1, N); } g.fillStyle = '#202020'; g.fillRect(p * 32, 0, 1, N); }
      break;
    case 'weave':
      for (let y = 0; y < N; y += 4) for (let x = 0; x < N; x += 4) { g.fillStyle = (x + y) % 8 === 0 ? grey(200) : grey(90); g.fillRect(x, y, 4, 4); }
      break;
    case 'bumps': for (let i = 0; i < 220; i++) { const x = r() * N, y = r() * N, rad = 2 + r() * 7; const gr = g.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, grey(150 + r() * 90)); gr.addColorStop(1, 'rgba(128,128,128,0)'); g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2); } break;
    case 'cracks': g.strokeStyle = '#181818'; for (let i = 0; i < 14; i++) { g.beginPath(); let x = r() * N, y = r() * N; g.moveTo(x, y); for (let k = 0; k < 8; k++) { x += (r() - 0.5) * 30; y += (r() - 0.5) * 30; g.lineTo(x, y); } g.lineWidth = 0.6 + r(); g.stroke(); } break;
    case 'waves': for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const v = Math.sin(x / N * 6.283 * 3) * 0.5 + Math.sin((x + y * 2) / N * 6.283 * 2) * 0.5; g.fillStyle = grey(128 + v * 70); g.fillRect(x, y, 1, 1); } break;
    case 'speckle': for (let i = 0; i < 1800; i++) { g.fillStyle = grey(60 + r() * 190); g.fillRect(r() * N, r() * N, 1 + r() * 1.5, 1 + r() * 1.5); } break;
    case 'hammered': for (let i = 0; i < 90; i++) { const x = r() * N, y = r() * N, rad = 4 + r() * 8; const gr = g.createRadialGradient(x - rad * 0.3, y - rad * 0.3, 0, x, y, rad); gr.addColorStop(0, grey(60)); gr.addColorStop(0.7, grey(170)); gr.addColorStop(1, 'rgba(128,128,128,0)'); g.fillStyle = gr; g.beginPath(); g.arc(x, y, rad, 0, 6.283); g.fill(); } break;
    default: break;
  }
  return c;
}

export function bumpTexture(kind: BumpKind, repeat: number): THREE.CanvasTexture | null {
  if (kind === 'none' || typeof document === 'undefined') return null;
  const key = `${kind}|${repeat}`;
  let t = cache.get(key);
  if (!t) {
    t = new THREE.CanvasTexture(draw(kind));
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); t.anisotropy = 4;
    cache.set(key, t);
  }
  return t;
}
