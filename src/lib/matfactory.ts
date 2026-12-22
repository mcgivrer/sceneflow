import * as THREE from 'three';
import type { MaterialDef } from './materials';
import { materialDef } from './materials';
import { bumpTexture } from './proctex';

/** Fabrique le matériau three.js d'une définition ; la couleur de l'objet est ignorée si def.fixed. */
export function makeMaterialFromDef(d: MaterialDef, color?: string | number[], emissiveOverride?: number): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({ roughness: d.roughness, metalness: d.metalness, clearcoat: d.clearcoat ?? 0, clearcoatRoughness: 0.1 });
  if (d.fixed || color === undefined) m.color.set(d.color);
  else if (typeof color === 'string') m.color.set(color);
  else m.color.setRGB(color[0], color[1], color[2], THREE.SRGBColorSpace);
  const em = emissiveOverride ?? d.emissive;
  if (em) { m.userData.emitK = em; m.emissive.copy(m.color); m.emissiveIntensity = em; }
  if (d.opacity !== undefined && d.opacity < 1) { m.transparent = true; m.opacity = d.opacity; }
  if (d.bump && d.bump !== 'none') {
    const t = bumpTexture(d.bump, d.scale ?? 4);
    if (t) { m.bumpMap = t; m.bumpScale = (d.bumpScale ?? 0.5) * 2; }
  }
  return m;
}
export const makeMaterial = (id: string, color?: string | number[], emissiveOverride?: number) =>
  makeMaterialFromDef(materialDef(id), color, emissiveOverride);
