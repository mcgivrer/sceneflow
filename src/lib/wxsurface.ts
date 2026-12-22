// Météo sur les surfaces : sol mouillé (flaques, reflets étirés), parois ruisselantes, neige qui se pose sur tout ce qui regarde le ciel.
// Repris et adapté de STT (dépôt mcgivrer/stt, propriété de l'utilisateur), fichier apps/infinity-network-city/src/city.mjs :
//   sol de la ville (« chaussée mouillée », couverture de neige), toits et parois des immeubles, renderReflection (caméra miroir).
// Adaptations : les shaders de STT sont propres à la ville ; ici les mêmes calculs sont greffés sur les matériaux standard de three.js,
// donc sur tous les décors et tous les objets. Échelle des flaques et des étirements réduite (nos scènes font 20 m, pas 200).
// Ajout SceneFlow : ronds des gouttes dans les flaques.
import * as THREE from 'three';

export const WXU = {
  uWxWet: { value: 0 }, uWxSnow: { value: 0 }, uWxRain: { value: 0 }, uWxTime: { value: 0 }, uWxFog: { value: new THREE.Color() },
  uWxRefl: { value: null as THREE.Texture | null }, uWxReflMat: { value: new THREE.Matrix4() }, uWxReflOn: { value: 0 }
};

const HEAD = /* glsl */ `
uniform float uWxWet, uWxSnow, uWxRain, uWxTime, uWxReflOn; uniform vec3 uWxFog; uniform sampler2D uWxRefl; uniform mat4 uWxReflMat;
varying vec3 vWxP;
float wxh(vec2 p){ p = mod(p, 1024.0); p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float wxn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(wxh(i), wxh(i + vec2(1.0, 0.0)), f.x), mix(wxh(i + vec2(0.0, 1.0)), wxh(i + vec2(1.0, 1.0)), f.x), f.y); }
// ronds des gouttes (ajout SceneFlow) : un impact par case et par période, anneau qui s'élargit et s'efface ; renvoie la pente
vec2 wxRing(vec2 p, float per, float seed){
  vec2 id = floor(p), f = fract(p) - .5; float h = wxh(id + seed), t = uWxTime / per + h, k = fract(t), n = floor(t);
  vec2 c = (vec2(wxh(id + n * 1.7 + seed), wxh(id + n * 2.3 + seed + 5.1)) - .5) * .5; vec2 d = f - c; float r = length(d) + 1e-4, R = k * .42;
  return d / r * sin((r - R) * 55.0) * (1.0 - smoothstep(.0, .07, abs(r - R))) * (1.0 - k) * step(wxh(id + n * 3.1 + seed + 2.7), .25 + .75 * uWxRain); }
vec2 wxRipples(vec2 p){ return wxRing(p * 2.6, .9, 1.0) + wxRing(p * 4.1 + 7.3, .7, 9.0) * .7; }
`;
// après la normale et l'émissif, avant l'éclairage : la matière change
const SURFACE = /* glsl */ `
vec3 wxN = inverseTransformDirection(nonPerturbedNormal, viewMatrix);
float wxCov = 0.0, wxPud = 0.0, wxUp = smoothstep(.35, .8, wxN.y);
if (uWxSnow > .01) {   // la neige tient d'abord par plaques, puis couvre tout ce qui regarde le ciel
  #ifdef WX_GROUND
  float nz = wxn(vWxP.xz * .22) * .7 + wxn(vWxP.xz * .94) * .3;
  #else
  float nz = wxn(vWxP.xz * 1.7 + vWxP.y) * .6 + wxn(vWxP.xz * 6.0) * .4;
  #endif
  wxCov = clamp((uWxSnow * 1.4 - (1.0 - nz) * .9) * 4.0, 0.0, 1.0) * wxUp;
  float grain = wxn(vWxP.xz * 38.0) * .06 + wxn(vWxP.xz * 9.0) * .05;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.86, .9, .97) * (.84 + .16 * nz + grain - .05), wxCov);
  roughnessFactor = mix(roughnessFactor, .95, wxCov); metalnessFactor *= 1.0 - wxCov; totalEmissiveRadiance *= 1.0 - .85 * wxCov;
}
if (uWxWet > .01) {
  float w = uWxWet * (1.0 - wxCov);
  #ifdef WX_GROUND
  w *= wxUp;
  wxPud = smoothstep(.5, .74, wxn(vWxP.xz * .16) * .65 + wxn(vWxP.xz * .7) * .35) * smoothstep(.15, .7, uWxWet);   // les flaques se forment peu à peu
  diffuseColor.rgb *= 1.0 - w * mix(.42, .62, wxPud);
  roughnessFactor = mix(roughnessFactor, mix(.42, .16, wxPud), w);
  #else
  diffuseColor.rgb *= 1.0 - w * mix(.12, .28, wxUp);                                          // une matière mouillée fonce et se lustre
  roughnessFactor = mix(roughnessFactor, min(roughnessFactor, mix(.55, .3, wxUp)), w);
  #endif
}
`;
// juste avant la sortie : reflets de la scène dans le sol, lustre rasant des parois
const REFLECT = /* glsl */ `
if (uWxWet > .01) {
  vec3 wxV = normalize(cameraPosition - vWxP); float w = uWxWet * (1.0 - wxCov);
  #if defined(WX_GROUND) && defined(WX_FLAT)
  if (uWxReflOn > .5 && wxN.y > .7) {
    float refl = w * mix(WX_DRY, 1.1, wxPud), fres = mix(.42, 1.0, pow(1.0 - clamp(wxV.y, 0.0, 1.0), 2.0));
    vec2 dc = normalize(wxV.xz + vec2(1e-5)), rip = uWxRain > .02 ? wxRipples(vWxP.xz) * min(1.0, uWxRain * 1.4) * mix(.03, .16, wxPud) : vec2(0.0);
    vec2 rough = (vec2(wxn(vWxP.xz * 34.0), wxn(vWxP.zx * 34.0 + 31.0)) - .5) * (1.0 - wxPud) * .16;    // le grain du sol brise les reflets ; une flaque est plane
    vec4 r0 = uWxReflMat * vec4(vWxP + vec3(rough.x + rip.x, 0.0, rough.y + rip.y), 1.0), dr = uWxReflMat * vec4(dc.x, 0.0, dc.y, 0.0);
    float stp = mix(.8, .06, wxPud), jit = wxh(floor(vWxP.xz * 60.0)) - .5; vec3 r = vec3(0.0); float ws = 0.0;
    for (int k = 0; k < 6; k++) {   // étirés vers la caméra
      vec4 rp = r0 + dr * ((float(k) - 2.5 + jit * .7) * stp); float wk = 1.0 - abs(float(k) - 2.5) / 3.6;
      if (rp.w > 0.0) { r += min(texture2D(uWxRefl, rp.xy / rp.w).rgb, vec3(12.0)) * wk; ws += wk; }
    }
    outgoingLight = outgoingLight * (1.0 - .35 * w * fres) + r / max(ws, 1e-3) * refl * fres;
  }
  #elif !defined(WX_GROUND)
  float gr = pow(clamp(1.0 - abs(dot(wxV, wxN)), 0.0, 1.0), 3.0);
  outgoingLight += uWxFog * (.3 + .1 * step(.5, wxN.y)) * gr * w;
  #endif
}
`;

/** Greffe la météo sur un matériau standard. `ground` : flaques et neige à grande échelle ; `flat` : sol plan à y ≈ 0, qui peut refléter la scène ; `soil` : sol plan naturel (terre, sable, herbe), qui boit l'eau et reflète moins, hors des flaques. */
export function patchWeather(mat: THREE.Material, kind: 'object' | 'ground' | 'flat' | 'soil') {
  const m = mat as THREE.MeshStandardMaterial;
  if (!m.isMeshStandardMaterial || m.userData.wx) return;
  m.userData.wx = kind;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, WXU);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWxP;')
      .replace('#include <project_vertex>', `#include <project_vertex>
vec4 wxw = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  wxw = instanceMatrix * wxw;
#endif
vWxP = (modelMatrix * wxw).xyz;`);
    s.fragmentShader = `#define WX_DRY ${kind === 'soil' ? '.16' : '.62'}\n` + (kind === 'object' ? '' : '#define WX_GROUND\n') + (kind === 'flat' || kind === 'soil' ? '#define WX_FLAT\n' : '') + (kind === 'soil' ? '#define WX_SOIL\n' : '') + s.fragmentShader
      .replace('#include <common>', '#include <common>\n' + HEAD)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + SURFACE)
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\n#if defined(WX_GROUND) && defined(WX_FLAT)\nreflectedLight.indirectSpecular *= 1.0 - uWxWet * uWxReflOn;\n#endif')
      .replace('#include <opaque_fragment>', REFLECT + '#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => 'wx-' + kind;
  m.needsUpdate = true;
}

const BIAS = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
/** Reflets du sol : la scène vue depuis sous le sol (caméra miroir par rapport à y = 0), dans une petite image (STT renderReflection, échelle 0,4). */
export class GroundMirror {
  readonly cam = new THREE.PerspectiveCamera();
  private rt = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType });
  constructor(private scale = 0.4) { this.cam.matrixAutoUpdate = true; }
  render(r: THREE.WebGLRenderer, scene: THREE.Scene, from: THREE.PerspectiveCamera, w: number, h: number, hide: THREE.Object3D[]) {
    const a = Math.max(2, Math.round(w * this.scale)), b = Math.max(2, Math.round(h * this.scale));
    if (this.rt.width !== a || this.rt.height !== b) this.rt.setSize(a, b);
    const q = from.quaternion, c = this.cam;
    c.position.set(from.position.x, -from.position.y, from.position.z); c.quaternion.set(-q.x, q.y, -q.z, q.w); c.updateMatrixWorld();
    c.projectionMatrix.copy(from.projectionMatrix); c.projectionMatrixInverse.copy(from.projectionMatrixInverse);
    WXU.uWxReflMat.value.multiplyMatrices(BIAS, c.projectionMatrix).multiply(c.matrixWorldInverse);
    const was = hide.map((o) => o.visible), sh = r.shadowMap.autoUpdate, ac = r.autoClear, on = WXU.uWxReflOn.value;
    hide.forEach((o) => (o.visible = false)); r.shadowMap.autoUpdate = false; r.autoClear = true;
    WXU.uWxReflOn.value = 0; WXU.uWxRefl.value = null;                       // jamais lire l'image pendant qu'on l'écrit
    r.setRenderTarget(this.rt); r.render(scene, c); r.setRenderTarget(null);
    hide.forEach((o, i) => (o.visible = was[i])); r.shadowMap.autoUpdate = sh; r.autoClear = ac;
    WXU.uWxRefl.value = this.rt.texture; WXU.uWxReflOn.value = on;
  }
  dispose() { this.rt.dispose(); }
}
