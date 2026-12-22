// Chaîne de post-traitement légère : scène antialiasée → bloom par pyramide → sortie (tone mapping, sRGB) → ambiance.
// Remplace EffectComposer + UnrealBloomPass : l'antialiasing ×4 n'est résolu qu'une fois (au lieu de chaque passe), les halos
// viennent d'une pyramide (réductions puis agrandissements additionnés, une passe chacun, à demi-résolution ou moins) au lieu de flous
// gaussiens en deux passes, et ils sont ajoutés dans la passe de sortie, sans mélange en pleine résolution.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { LENS_HEAD, LENS_MIX, LENS_UV } from './wxlens';
import type { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

/** Poids des niveaux de la pyramide (demi-résolution → 1/256), calés par moindres carrés sur l'ancien UnrealBloomPass (rayon 0,5). */
export const BLOOM_WEIGHTS = [0.241, 1.263, 0.884, 0.991, 1.017, 1.199, 1.071, 0.844];
export const BLOOM_LEVELS = BLOOM_WEIGHTS.length;

/** Tailles des niveaux pour une image w × h (jamais moins de 2 px). */
export function bloomSizes(w: number, h: number, n = BLOOM_LEVELS): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < n; i++) { w = Math.max(2, Math.round(w / 2)); h = Math.max(2, Math.round(h / 2)); out.push([w, h]); }
  return out;
}

const VERT = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
// Réduction à 13 échantillons (5 boîtes 2×2 qui se recouvrent) : stable, sans scintillement sur les gouttes. Seuil sur chaque échantillon au premier niveau.
const DOWN = /* glsl */ `
uniform sampler2D tSrc; uniform vec2 uPx; varying vec2 vUv;
vec3 s(float x, float y){
  vec3 c = texture2D(tSrc, vUv + vec2(x, y) * uPx).rgb;
  #ifdef THRESHOLD
    c = min(c, vec3(3e4)) * smoothstep(THRESHOLD, THRESHOLD + 0.01, dot(c, vec3(0.2126, 0.7152, 0.0722)));
  #endif
  return c;
}
void main(){
  vec3 c = s(0.,0.) * 0.125;
  c += (s(-2.,2.) + s(2.,2.) + s(-2.,-2.) + s(2.,-2.)) * 0.03125;
  c += (s(0.,2.) + s(-2.,0.) + s(2.,0.) + s(0.,-2.)) * 0.0625;
  c += (s(-1.,1.) + s(1.,1.) + s(-1.,-1.) + s(1.,-1.)) * 0.125;
  gl_FragColor = vec4(c, 1.0);
}`;
// Agrandissement par filtre tente 3×3, additionné au niveau supérieur.
const UP = /* glsl */ `
uniform sampler2D tSrc; uniform vec2 uPx; uniform float uGain; varying vec2 vUv;
vec3 s(float x, float y){ return texture2D(tSrc, vUv + vec2(x, y) * uPx).rgb; }
void main(){
  vec3 c = s(0.,0.) * 4.0 + (s(0.,1.) + s(0.,-1.) + s(1.,0.) + s(-1.,0.)) * 2.0 + s(1.,1.) + s(-1.,1.) + s(1.,-1.) + s(-1.,-1.);
  gl_FragColor = vec4(c * (uGain / 16.0), 1.0);
}`;
const outFrag = (wx: boolean) => /* glsl */ `
#include <tonemapping_pars_fragment>
uniform sampler2D tScene, tBloom; uniform float uBloom; varying vec2 vUv;
${wx ? LENS_HEAD : ''}
void main(){
  vec2 uv = vUv;
  ${wx ? LENS_UV : ''}
  vec4 c = texture2D(tScene, uv);
  if (uBloom > 0.0) c.rgb += texture2D(tBloom, uv).rgb * uBloom;
  ${wx ? LENS_MIX : ''}
  gl_FragColor = vec4(c.rgb, 1.0);
  gl_FragColor.rgb = ACESFilmicToneMapping(gl_FragColor.rgb);
  gl_FragColor = sRGBTransferOETF(gl_FragColor);
}`;

/** Météo à l'écran : intensité des gouttes et des nappes (0 à 1), inclinaison (rad), éclair, avancée et dérive des gouttes, temps de la timeline. */
export interface ScreenWeather { lens: number; sheet: number; slant: number; flash: number; dropT: number; dropSlant: number; time: number; light: number; }

export class PostChain {
  bloom = true;
  strength = 0.32;
  /** null : pas de météo à l'écran (la passe de sortie n'en calcule rien). */
  weather: ScreenWeather | null = null;
  readonly weights = [...BLOOM_WEIGHTS];
  readonly sceneRT: THREE.WebGLRenderTarget;
  private outRT: THREE.WebGLRenderTarget;
  private levels: THREE.WebGLRenderTarget[] = [];
  private quad = new FullScreenQuad();
  private first: THREE.ShaderMaterial; private down: THREE.ShaderMaterial; private up: THREE.ShaderMaterial; private out: THREE.ShaderMaterial; private outWx: THREE.ShaderMaterial;

  constructor(private renderer: THREE.WebGLRenderer, threshold = 1.0) {
    const half = { type: THREE.HalfFloatType, depthBuffer: false, stencilBuffer: false } as const;
    this.sceneRT = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, samples: 4 });
    this.outRT = new THREE.WebGLRenderTarget(2, 2, half);
    for (let i = 0; i < BLOOM_LEVELS; i++) this.levels.push(new THREE.WebGLRenderTarget(2, 2, half));
    const mat = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>, extra: THREE.ShaderMaterialParameters = {}) =>
      new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...extra });
    const src = () => ({ tSrc: { value: null }, uPx: { value: new THREE.Vector2() } });
    this.first = mat(DOWN, src(), { defines: { THRESHOLD: threshold.toFixed(3) } });
    this.down = mat(DOWN, src());
    // résultat = agrandi × gain + niveau déjà présent × poids (facteur constant)
    this.up = mat(UP, { ...src(), uGain: { value: 1 } }, { blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.ConstantAlphaFactor, transparent: true });
    const base = () => ({ tScene: { value: null }, tBloom: { value: null }, uBloom: { value: 0 }, toneMappingExposure: { value: 1 } });
    this.out = mat(outFrag(false), base());
    this.outWx = mat(outFrag(true), { ...base(), uRes: { value: new THREE.Vector2(1, 1) }, uTime: { value: 0 }, uLens: { value: 0 }, uSheet: { value: 0 }, uSlant: { value: 0 }, uWxFlash: { value: 0 }, uDropT: { value: 0 }, uDropSlant: { value: 0 }, uSheetC: { value: new THREE.Color() } });
  }

  /** Taille en pixels réels (déjà multipliée par le pixel ratio). */
  setSize(w: number, h: number) {
    w = Math.max(2, Math.floor(w)); h = Math.max(2, Math.floor(h));
    this.sceneRT.setSize(w, h); this.outRT.setSize(w, h);
    bloomSizes(w, h).forEach(([a, b], i) => this.levels[i].setSize(a, b));
  }

  private blit(m: THREE.ShaderMaterial, src: THREE.WebGLRenderTarget, dst: THREE.WebGLRenderTarget | null) {
    if (m.uniforms.tSrc) { m.uniforms.tSrc.value = src.texture; (m.uniforms.uPx.value as THREE.Vector2).set(1 / src.width, 1 / src.height); }
    this.renderer.setRenderTarget(dst); this.quad.material = m; this.quad.render(this.renderer);
  }

  /** Calcule les halos dans le premier niveau (demi-résolution). */
  renderBloom() {
    const L = this.levels, n = L.length, W = this.weights;
    this.blit(this.first, this.sceneRT, L[0]);
    for (let i = 1; i < n; i++) this.blit(this.down, L[i - 1], L[i]);
    for (let i = n - 2; i >= 0; i--) {
      this.up.uniforms.uGain.value = i === n - 2 ? W[n - 1] : 1;
      this.up.blendAlpha = W[i];
      this.blit(this.up, L[i + 1], L[i]);
    }
    return L[0];
  }

  render(scene: THREE.Scene, cam: THREE.Camera, look?: ShaderPass) {
    const r = this.renderer, auto = r.autoClear;
    r.setRenderTarget(this.sceneRT); r.autoClear = true; r.render(scene, cam);
    r.autoClear = false;
    const W = this.weather, wx = !!W && (W.lens > 0.01 || W.sheet > 0.01 || W.flash > 0.01), out = wx ? this.outWx : this.out;
    if (W && wx) {
      const V = out.uniforms; (V.uRes.value as THREE.Vector2).set(this.sceneRT.width, this.sceneRT.height); V.uTime.value = W.time; V.uLens.value = W.lens; V.uSheet.value = W.sheet;
      V.uSlant.value = W.slant; V.uWxFlash.value = W.flash; V.uDropT.value = W.dropT; V.uDropSlant.value = W.dropSlant; (V.uSheetC.value as THREE.Color).setRGB(0.5, 0.58, 0.72).multiplyScalar(W.light);
    }
    const U = out.uniforms, on = this.bloom && this.strength > 0;
    U.uBloom.value = on ? this.strength : 0;
    U.tBloom.value = on ? this.renderBloom().texture : null;
    U.tScene.value = this.sceneRT.texture; U.toneMappingExposure.value = r.toneMappingExposure;
    const withLook = !!look?.enabled;
    this.blit(out, this.sceneRT, withLook ? this.outRT : null);
    if (withLook) { look!.renderToScreen = true; look!.render(r, this.outRT, this.outRT, 0, false); }
    r.setRenderTarget(null); r.autoClear = auto;
  }

  dispose() {
    for (const t of [this.sceneRT, this.outRT, ...this.levels]) t.dispose();
    for (const m of [this.first, this.down, this.up, this.out, this.outWx]) m.dispose();
    this.quad.dispose();
  }
}
