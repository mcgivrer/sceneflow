// Point visé par la caméra à l'instant t : suit l'entité ciblée si la caméra en vise une.
import type { Timeline } from './types';
import { evalTrack, isVec } from './tracks';
import { worldPos } from './groups';

export function cameraLook(tl: Timeline | null, t: number): number[] {
  if (!tl) return [0, 1.4, 0];
  const tg = evalTrack(tl.tracks['cam.target'], t);
  if (typeof tg === 'string' && tg) {
    const p = worldPos(tl, tg, t, tl.entities[tg]?.fixed.shape === 'character' ? 1.3 : 0);   // position finale, groupes compris
    if (p) return p;
  }
  const l = evalTrack(tl.tracks['cam.look'], t);
  return isVec(l) ? l : [0, 1.4, 0];
}
