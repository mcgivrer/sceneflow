// Point visé par la caméra à l'instant t : suit l'entité ciblée si la caméra en vise une.
import type { Timeline } from './types';
import { evalTrack, isVec } from './tracks';

export function cameraLook(tl: Timeline | null, t: number): number[] {
  if (!tl) return [0, 1.4, 0];
  const tg = evalTrack(tl.tracks['cam.target'], t);
  if (typeof tg === 'string' && tg) {
    const p = evalTrack(tl.tracks[tg + '.pos'], t);
    if (isVec(p)) return [p[0], p[1] + (tl.entities[tg]?.fixed.shape === 'character' ? 1.3 : 0), p[2]];
  }
  const l = evalTrack(tl.tracks['cam.look'], t);
  return isVec(l) ? l : [0, 1.4, 0];
}
