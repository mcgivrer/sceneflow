// Passe d'ambiance cinéma (dernière passe du compositeur, en espace d'affichage). Chaîne compacte réécrite pour SceneFlow ;
// les valeurs viennent de looks.ts (repris de STT shared/photo.js). Non repris : profondeur de champ, flares, gouttes sur l'objectif.
import * as THREE from 'three';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import type { LookParams } from './looks';

const FRAG = /* glsl */ `
uniform sampler2D tDiffuse; uniform vec2 uRes; uniform float uTime, uAspect;
uniform float uBars, uHal, uVig, uGrain, uGrainSize, uAberr, uMono, uDye, uExpo, uWeave, uFlicker, uDust, uScratch, uCrt, uVhs, uTube, uGate, uSat, uContrast, uGamma, uSplit;
uniform vec3 uTone, uToneHi, uLift, uGain, uShadows, uHighlights;
varying vec2 vUv;
float hash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x*p.y); }
float luma(vec3 c){ return dot(c, vec3(.2126, .7152, .0722)); }
vec3 S(vec2 uv){ return texture2D(tDiffuse, clamp(uv, 0.0, 1.0)).rgb; }
void main(){
  vec2 uv = vUv; float fr = floor(uTime*18.0);
  // flottement du film
  uv += uWeave*2.0*vec2(hash(vec2(fr, 1.0)) - .5, hash(vec2(fr, 2.0)) - .5);
  // écran cathodique : bombé
  float inside = 1.0;
  if(uCrt > 0.0){ vec2 cc = uv - .5; uv = .5 + cc*(1.0 + .55*uCrt*dot(cc, cc)); inside = step(0.0, uv.x)*step(uv.x, 1.0)*step(0.0, uv.y)*step(uv.y, 1.0); }
  // VHS : lignes instables et bande de tracking
  if(uVhs > 0.0){
    float row = floor(uv.y*90.0);
    uv.x += uVhs*.004*(hash(vec2(row, fr)) - .5)*step(.85, hash(vec2(row*.37, fr)));
    float band = fract(uTime*.11); float dd = abs(uv.y - band);
    uv.x += uVhs*.012*smoothstep(.04, .0, dd)*sin(uv.y*220.0 + uTime*40.0);
  }
  // aberration chromatique radiale
  vec2 d = uv - .5; vec2 o = d*uAberr*2.0;
  vec3 c = vec3(S(uv + o).r, S(uv).g, S(uv - o).b);
  if(uVhs > 0.0){ c.r = mix(c.r, S(uv + vec2(.005, 0.0)).r, uVhs); c.b = mix(c.b, S(uv - vec2(.005, 0.0)).b, uVhs); }
  // halation : halo chaud autour des hautes lumières (8 prises)
  if(uHal > 0.0){
    vec3 h = vec3(0.0);
    for(int i = 0; i < 8; i++){ float a = float(i)*.7854; vec3 s = S(uv + vec2(cos(a), sin(a))*vec2(.012/uAspect, .012)*(1.0 + float(i - (i/2)*2))); h += s*smoothstep(.62, 1.0, luma(s)); }
    c += h*.125*uHal*vec3(1.0, .38, .2)*1.6;
  }
  // exposition, étalonnage
  c *= uExpo;
  c = (c + uLift)*uGain;
  c = pow(max(c, 0.0), vec3(1.0/uGamma));
  c = (c - .5)*uContrast + .5;
  float l = luma(c); c = vec3(l) + (c - vec3(l))*uSat; l = luma(c);
  float sh = 1.0 - smoothstep(0.0, .5, l), hi = smoothstep(.5, 1.0, l);
  c += uShadows*sh*uSplit; c *= 1.0 + (uHighlights - 1.0)*hi*uSplit;
  c = mix(c, smoothstep(0.0, 1.0, c), uDye);
  // monochrome viré (ombres / hautes lumières)
  if(uMono > 0.0){ float g = clamp(luma(c), 0.0, 1.0); vec3 t = mix(uTone, uToneHi, smoothstep(0.0, 1.0, g))*g; c = mix(c, t, uMono); }
  // CRT : lignes de balayage, masque RVB
  if(uCrt > 0.0){
    float sl = .5 + .5*sin(vUv.y*uRes.y*3.14159);
    c *= 1.0 - uCrt*.28*(1.0 - sl);
    float px = mod(gl_FragCoord.x, 3.0); vec3 m = vec3(step(px, 1.0), step(1.0, px)*step(px, 2.0), step(2.0, px)); c *= mix(vec3(1.0), .55 + .9*m, uCrt*.35);
    c *= inside;
  }
  // vignettage, oculaire d'intensificateur
  float r = length((vUv - .5)*vec2(1.0, 1.0))*2.0;
  c *= 1.0 - uVig*smoothstep(.35, 1.2, r*.85);
  if(uTube > 0.0){ float e = length((vUv - .5)*vec2(uAspect, 1.0))*2.0; c *= mix(1.0, smoothstep(1.02, .9, e), uTube); }
  // grain
  float gn = hash(floor(vUv*uRes/uGrainSize) + fr*17.31);
  c += (gn - .5)*uGrain*2.2*(1.0 - .5*luma(c));
  // poussières, rayure, pompage
  if(uDust > 0.0){ vec2 gid = floor(vUv*vec2(40.0, 24.0)); float hh = hash(gid + fr*3.7); if(hh > .996){ vec2 p = fract(vUv*vec2(40.0, 24.0)); c += (1.0 - smoothstep(.0, .3, length(p - .5)))*.3*uDust*(hash(gid) > .5 ? 1.0 : -.7); } }
  if(uScratch > 0.0){ float x = hash(vec2(fr, 7.0)); if(hash(vec2(fr, 9.0)) > .6 && abs(vUv.x - x) < .0009) c += .3*uScratch; }
  c *= 1.0 + (hash(vec2(fr, 3.0)) - .5)*uFlicker*2.0;
  // fenêtre de projection arrondie (Super 8)
  if(uGate > 0.0){ vec2 q = abs(vUv - .5)*2.0; float e = pow(pow(q.x, 4.0) + pow(q.y, 4.0), .25); c *= 1.0 - uGate*smoothstep(.88, 1.02, e); }
  // bandes du format
  float hb = uBars*.5; if(vUv.y < hb || vUv.y > 1.0 - hb) c = vec3(0.0);
  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}`;

const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';

export class LookPass {
  readonly pass: ShaderPass;
  constructor() {
    const u = (v: number) => ({ value: v });
    const v3 = () => ({ value: new THREE.Vector3(1, 1, 1) });
    this.pass = new ShaderPass({
      uniforms: {
        tDiffuse: { value: null }, uRes: { value: new THREE.Vector2(1, 1) }, uTime: u(0), uAspect: u(1),
        uBars: u(0), uHal: u(0), uVig: u(0), uGrain: u(0), uGrainSize: u(1), uAberr: u(0), uMono: u(0), uDye: u(0), uExpo: u(1), uWeave: u(0), uFlicker: u(0), uDust: u(0), uScratch: u(0),
        uCrt: u(0), uVhs: u(0), uTube: u(0), uGate: u(0), uSat: u(1), uContrast: u(1), uGamma: u(1), uSplit: u(0),
        uTone: v3(), uToneHi: v3(), uLift: v3(), uGain: v3(), uShadows: v3(), uHighlights: v3()
      },
      vertexShader: VERT, fragmentShader: FRAG
    });
    this.pass.enabled = false;
  }
  setSize(w: number, h: number, pr: number) { (this.pass.uniforms.uRes.value as THREE.Vector2).set(w * pr, h * pr); this.pass.uniforms.uAspect.value = w / h; }
  /** Applique des paramètres (déjà interpolés) ; `t` = temps de la timeline (grain et pompage déterministes). */
  set(p: LookParams, t: number) {
    const U = this.pass.uniforms;
    U.uTime.value = t; U.uBars.value = p.bars; U.uHal.value = p.halation; U.uVig.value = p.vignette; U.uGrain.value = p.grain; U.uGrainSize.value = p.grainSize;
    U.uAberr.value = p.aberr; U.uMono.value = p.mono; U.uDye.value = p.dye; U.uExpo.value = p.expo; U.uWeave.value = p.weave; U.uFlicker.value = p.flicker;
    U.uDust.value = p.dust; U.uScratch.value = p.scratch; U.uCrt.value = p.crt; U.uVhs.value = p.vhs; U.uTube.value = p.tube; U.uGate.value = p.gate ? 1 : 0;
    U.uSat.value = p.sat; U.uContrast.value = p.contrast; U.uGamma.value = p.gamma; U.uSplit.value = p.split;
    (U.uTone.value as THREE.Vector3).set(...p.tone); (U.uToneHi.value as THREE.Vector3).set(...p.toneHi);
    (U.uLift.value as THREE.Vector3).set(...p.lift); (U.uGain.value as THREE.Vector3).set(...p.gain);
    (U.uShadows.value as THREE.Vector3).set(...p.shadows); (U.uHighlights.value as THREE.Vector3).set(...p.highlights);
  }
}
