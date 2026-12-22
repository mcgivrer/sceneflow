// Ciel, nuages, précipitations et éclairs : shaders et fabriques three.js.
// Repris et adapté de STT (dépôt mcgivrer/stt, propriété de l'utilisateur), fichier shared/inc-core.js :
//   VNOISE_GLSL, CLOUD_GLSL, ATMO_GLSL (Rayleigh + Mie, masses d'air de Kasten et Young), maillage du ciel (étoiles, halo et disque du soleil,
//   embrasement du couchant, plafond nuageux), PRECIP_VERT / PRECIP_FRAG et makePrecip (gouttes et flocons instanciés, flou de bougé),
//   ruban d'éclair (boltMat).
// Adaptations : uniformes de SceneFlow (pas de ville : pas de lueur de ville ni de brume en hauteur) ; lune et phases (ajout SceneFlow, absente de STT) ;
// décalage des précipitations et des nuages fonction de l'heure de la timeline (déterministe) ; tirage des gouttes avec mulberry32 ;
// ruban d'éclair orienté vers la caméra dans le vertex shader (le tracé ne dépend que de la graine) ; réglage de qualité.
import * as THREE from 'three';
import { mulberry32 } from './tracks';
import { ATMO_K } from './skysim';

const VNOISE_GLSL = `float wxh(vec2 p){ p = mod(p, 1024.0); p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(wxh(i), wxh(i + vec2(1.0, 0.0)), f.x), mix(wxh(i + vec2(0.0, 1.0)), wxh(i + vec2(1.0, 1.0)), f.x), f.y); }`;

// plafond nuageux : bruit fractal sur un plan, poussé par le vent (uCloudOff) ; en qualité basse, deux octaves de moins
const CLOUD_GLSL = `float cloudF(vec3 d){ vec2 cp = d.xz / (d.y + .1) * 1.4 + uCloudOff;
    float f = vnoise(cp) * .5 + vnoise(cp * 2.03 + 3.1) * .27;
    #ifndef CLOUD_LOW
    f += vnoise(cp * 4.1 - 1.7) * .15 + vnoise(cp * 8.3 + 5.2) * .08;
    #else
    f += .23 * .5;
    #endif
    return f; }
  float cloudCov(float f, float h){ return smoothstep(.72 - .42 * uCloud, 1.0 - .3 * uCloud, f) * smoothstep(0.0, .1, h); }
  vec3 cloudCol(float f, float h, float sd){
    vec3 cc = uHorizon * (1.5 + .9 * f);
    vec3 cd = (uSkyAmb * 1.25 + uSunCol * (.25 + .45 * sd) * (1.0 - .6 * uCloud)) * (.75 + .4 * f) + vec3(1.0, .42, .16) * uDusk * .25 * f;
    return mix(cc, cd, uDay); }`;

const ATMO = { tR: [0.042, 0.098, 0.232], tM: 0.021, g: 0.8 };
const ATMO_GLSL = `float airm(float c){ c = clamp(c, -1.0, 1.0); return 1.0 / (max(c, 0.0) + .50572 * pow(max(96.07995 - degrees(acos(c)), .5), -1.6364)); }
  vec3 atmo(vec3 d, vec3 s){
    vec3 tR = vec3(${ATMO.tR.join(', ')}); float tM = ${ATMO.tM}, g = ${ATMO.g};
    float mu = dot(d, s), pR = .0596831 * (1.0 + mu * mu), pM = .0795775 * (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * mu, 1.5);
    float mv = airm(d.y), ms = airm(s.y); vec3 t = tR + tM;
    return (tR * pR + tM * pM) / t * (1.0 - exp(-t * mv)) * exp(-t * ms * .45) + tR * .06 * exp(-t * ms * .25); }`;

export const SKY_VERT = `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
export const SKY_FRAG = `varying vec3 vDir;
  uniform vec3 uTop; uniform vec3 uBottom; uniform vec3 uHorizon; uniform vec3 uSunDir; uniform vec3 uSunCol; uniform vec3 uSkyAmb;
  uniform float uDay; uniform float uDusk; uniform float uCloud; uniform vec2 uCloudOff; uniform float uFlash; uniform float uTime;
  uniform float uSunSize; uniform float uAtmoK; uniform vec3 uMoonDir; uniform float uMoonI; uniform float uMoonPh; uniform float uStars;
  ${VNOISE_GLSL}
  ${CLOUD_GLSL}
  ${ATMO_GLSL}
  float sh3(vec3 p){ p = fract(p * vec3(.1031, .103, .0973)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
  void main(){
    vec3 d = normalize(vDir);
    float h = d.y, sd = max(dot(d, uSunDir), 0.0);
    vec3 col = mix(uBottom, uTop, smoothstep(0.0, 0.45, max(h, 0.0)));                          // la nuit et l'aube : dégradé des pistes env.skyTop / skyBottom
    vec3 a = atmo(normalize(vec3(d.x, max(h, .002), d.z)), uSunDir) * uAtmoK;                   // le jour : ciel atmosphérique, voilé par les nuages
    a = mix(a, uHorizon * (.85 + .25 * max(h, 0.0)), uCloud * .8);
    col = mix(col, a, uDay);
    col *= mix(1.0, .6, clamp(-h * 3.0, 0.0, 1.0));
    col += vec3(1.0, .4, .14) * uDusk * (pow(sd, 5.0) * .9 + .12) * exp(-max(h, 0.0) * 6.0) * (1.0 - .5 * uCloud) * .25;   // embrasement du couchant
    col += uSunCol * (pow(sd, 300.0) * .5 + pow(sd, 12.0) * .06 * .3) * (1.0 - .75 * uCloud);   // halo
    col += uSunCol * 5.0 * smoothstep(cos(uSunSize), cos(uSunSize * .75), sd) * (1.0 - .9 * uCloud) * smoothstep(-.01, .01, h);   // disque
    float md = dot(d, uMoonDir);
    if (uMoonI > 0.0 && md > .9995 && h > -.02) {                                                  // lune : disque à phases
      vec3 up = abs(uMoonDir.y) < .99 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
      vec3 rr = normalize(cross(up, uMoonDir)); vec3 uu = cross(uMoonDir, rr);
      vec2 q = vec2(dot(d, rr), dot(d, uu)) / .02; float r2 = dot(q, q);
      if (r2 < 1.0) {
        vec3 n = vec3(q, sqrt(1.0 - r2)); float ph = uMoonPh * 6.2831853; vec3 L = vec3(sin(ph), 0.0, -cos(ph));
        float lit = smoothstep(0.0, .08, dot(n, L)), mare = .72 + .28 * vnoise(q * 3.1 + 7.0);
        col = mix(col, vec3(.92, .94, 1.0) * 1.9 * mare * lit * (1.0 - .8 * uCloud) + col * .03, smoothstep(1.0, .9, r2) * uMoonI);
      }
    }
    col += vec3(.45, .55, .85) * pow(max(md, 0.0), 4000.0) * .12 * uMoonI * (1.0 - .8 * uCloud);   // halo de la lune
    if (uStars > .01 && h > 0.0) {                                                                // étoiles, au-dessus de la brume
      vec3 sp = d * 260.0, cell = floor(sp); float r = sh3(cell);
      float star = step(.9965, r) * (1.0 - smoothstep(.05, .32, length(fract(sp) - .5))) * (.6 + .4 * sin(uTime * 3.0 + r * 900.0));
      col += vec3(.85, .9, 1.0) * star * 1.4 * uStars * (1.0 - uCloud) * smoothstep(.05, .3, h);
    }
    if (uCloud > .01 && h > 0.0) {                                                                // plafond nuageux
      float f = cloudF(d), cov = cloudCov(f, h);
      col = mix(col, cloudCol(f, h, sd), cov * .9);
      col += vec3(.55, .6, .95) * uFlash * (.12 + .6 * cov * f) * smoothstep(-.05, .2, h);
    }
    col += vec3(.3, .33, .5) * uFlash * .25 * exp(-abs(h) * 4.0);
    gl_FragColor = vec4(col, 1.0);
  }`;

export function makeSkyUniforms() {
  return {
    uTop: { value: new THREE.Color() }, uBottom: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() }, uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uSunCol: { value: new THREE.Color() }, uSkyAmb: { value: new THREE.Color() }, uDay: { value: 1 }, uDusk: { value: 0 }, uCloud: { value: 0 }, uCloudOff: { value: new THREE.Vector2() },
    uFlash: { value: 0 }, uTime: { value: 0 }, uSunSize: { value: 0.0105 }, uAtmoK: { value: ATMO_K }, uMoonDir: { value: new THREE.Vector3(0, 1, 0) }, uMoonI: { value: 0 }, uMoonPh: { value: 0.5 }, uStars: { value: 0 }
  };
}
export type SkyUniforms = ReturnType<typeof makeSkyUniforms>;
export function makeSkyMaterial(uniforms: SkyUniforms, lowQuality = false) {
  return new THREE.ShaderMaterial({ vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, uniforms: uniforms as never, side: THREE.BackSide, depthWrite: false, fog: false, defines: lowQuality ? { CLOUD_LOW: '' } : {} });
}

// ─── Précipitations : particules GPU dans un volume qui suit la caméra ──
// Chaque goutte reste fixe dans le monde (le volume se replie sur lui-même) et s'étire selon sa vitesse relative à la caméra (flou de bougé).
const PRECIP_VERT = `attribute vec4 aRnd;
  uniform vec3 uCenter; uniform vec3 uBox; uniform vec3 uOff[4]; uniform vec3 uVel; uniform vec3 uCamVel;
  uniform float uTime; uniform float uProj; uniform float uShutter; uniform float uSize; uniform float uTurb; uniform float uFogDensity;
  uniform float uNear; uniform float uBokeh; uniform float uMode; uniform vec3 uColA; uniform vec3 uCyan; uniform vec3 uAmber;
  varying vec2 vQ; varying float vR; varying float vA; varying float vF; varying vec3 vC;
  float fogF(float d){ float x = d * uFogDensity; return 1.0 - exp(-x * x); }
  void main(){
    float cls = floor(aRnd.w * 3.999);
    vec3 off = cls < .5 ? uOff[0] : (cls < 1.5 ? uOff[1] : (cls < 2.5 ? uOff[2] : uOff[3]));
    float spd = .82 + .12 * cls;
    vec3 q = mod(aRnd.xyz * uBox + off - uCenter, uBox) - .5 * uBox;
    float ph = aRnd.x * 41.0 + aRnd.z * 73.0, f1 = .5 + aRnd.y, f2 = .4 + aRnd.z;
    vec3 tb = vec3(sin(uTime * f1 + ph), .4 * sin(uTime * 1.6 * f2 + ph * 1.3), cos(uTime * f2 + ph * .7)) * uTurb;
    vec3 tv = vec3(cos(uTime * f1 + ph) * f1, .64 * f2 * cos(uTime * 1.6 * f2 + ph * 1.3), -sin(uTime * f2 + ph * .7) * f2) * uTurb;
    vec3 e = abs(q) / (.5 * uBox);
    float edge = 1.0 - smoothstep(.72, 1.0, max(e.x, max(e.y, e.z)));
    vec4 mv = viewMatrix * vec4(uCenter + q + tb, 1.0);
    float d = -mv.z;
    vQ = vec2(0.0); vR = 1.0; vA = 0.0; vF = 1.0; vC = vec3(0.0);
    if (d < (uMode < .5 ? 1.4 : .3) || edge <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    float r1 = fract(aRnd.y * 5.31 + aRnd.x * 2.7), r2 = fract(aRnd.z * 9.13 + aRnd.w * 3.3);
    float w = uSize * mix(.6, 1.4, r1);
    if (uMode > 1.5) w *= .3 + .7 * abs(sin(uTime * (5.0 + 6.0 * r2) + ph));                // débris : papiers et feuilles qui tournoient
    float bk = 1.0 + uBokeh * 2.2 * (1.0 - smoothstep(1.2, 7.0, d));                      // flou de proximité
    w *= bk;
    float wv = max(w, 1.3 * d / uProj);                                                   // jamais plus fin qu'un pixel…
    vec3 a = mat3(viewMatrix) * (uVel * spd + tv - uCamVel) * uShutter;
    float la = length(a);
    vec3 ax = la > 1e-5 ? a / la : vec3(0.0, 1.0, 0.0);
    float L = max(la, wv);
    vec3 cr = cross(ax, normalize(mv.xyz));
    cr = dot(cr, cr) > 1e-8 ? normalize(cr) : vec3(1.0, 0.0, 0.0);
    vec3 p = mv.xyz + cr * position.x * wv + ax * (.5 - position.y) * L;
    vQ = vec2(position.x * 2.0, position.y * 2.0 - 1.0);
    vR = L / wv;
    vA = edge * (w / wv) * min(1.0, sqrt(3.0 * wv / L)) / (bk * bk) * smoothstep(.3, uNear, d);   // …mais alors plus pâle
    vF = fogF(d);
    if (uMode < .5) {
      vC = uColA * mix(.45, 1.25, r2);                                                     // la pluie prend la couleur des lumières
      if (r1 < .1) vC = uAmber * .32; else if (r1 < .17) vC = uCyan * .3; else if (r1 < .2) vC = vec3(1.0, .3, .85) * .22;
    } else if (uMode < 1.5) vC = uColA * mix(.72, 1.1, r2) + uAmber * .05 * r1;
    else vC = mix(uColA, uColA.zyx, step(.6, r1)) * mix(.5, 1.2, r2);
    gl_Position = projectionMatrix * vec4(p, 1.0);
  }`;
const PRECIP_FRAG = `uniform float uAmt; uniform float uFlash; uniform float uMode; uniform vec3 uFog;
  varying vec2 vQ; varying float vR; varying float vA; varying float vF; varying vec3 vC;
  void main(){
    float ay = abs(vQ.y) * vR;                                    // capsule : demi-largeur 1, demi-longueur vR
    float dd = length(vec2(vQ.x, max(ay - (vR - 1.0), 0.0)));
    float sh = 1.0 - smoothstep(.25, 1.0, dd);
    if (uMode < .5) {
      sh *= mix(1.0, .3, vQ.y * .5 + .5);                         // tête de la goutte plus brillante que sa traînée
      gl_FragColor = vec4(vC * sh * vA * uAmt * (1.0 - vF) * (1.0 + uFlash * 5.0), 1.0);
    } else {
      gl_FragColor = vec4(mix(vC * (1.0 + uFlash * 2.5), uFog, vF), sh * vA * uAmt * (1.0 - vF * .9));
    }
  }`;

export interface Precip { mesh: THREE.Mesh; g: THREE.InstancedBufferGeometry; N: number; uni: Record<string, { value: any }>; box: THREE.Vector3; }
export interface PrecipOpts { mode: 0 | 1 | 2; box: [number, number, number]; shutter: number; size: number; near: number; bokeh?: number; col: THREE.Color; seed: number; }
/** Pluie (mode 0, additive : les gouttes captent la lumière) ou neige (mode 1, mate). Les tirages des gouttes viennent d'une graine fixe : aucun Math.random. */
export function makePrecip(N: number, o: PrecipOpts, shared: { fog: THREE.Color; flash: { value: number }; cyan: THREE.Color; amber: THREE.Color }): Precip {
  const g = new THREE.InstancedBufferGeometry();
  g.setIndex([0, 2, 1, 2, 3, 1]);
  g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, -0.5, 1, 0, 0.5, 1, 0], 3));
  const rnd = mulberry32(o.seed), r = new Float32Array(N * 4);
  for (let i = 0; i < r.length; i++) r[i] = rnd();
  g.setAttribute('aRnd', new THREE.InstancedBufferAttribute(r, 4));
  g.instanceCount = 0;
  const box = new THREE.Vector3(...o.box);
  const uni: Precip['uni'] = {
    uCenter: { value: new THREE.Vector3() }, uBox: { value: box }, uOff: { value: [0, 1, 2, 3].map(() => new THREE.Vector3()) }, uVel: { value: new THREE.Vector3() },
    uCamVel: { value: new THREE.Vector3() }, uTime: { value: 0 }, uProj: { value: 800 }, uShutter: { value: o.shutter }, uSize: { value: o.size }, uTurb: { value: 0 },
    uFogDensity: { value: 0 }, uFog: { value: shared.fog }, uNear: { value: o.near }, uBokeh: { value: o.bokeh || 0 }, uMode: { value: o.mode }, uColA: { value: o.col },
    uCyan: { value: shared.cyan }, uAmber: { value: shared.amber }, uAmt: { value: 0 }, uFlash: shared.flash
  };
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: uni, vertexShader: PRECIP_VERT, fragmentShader: PRECIP_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
    blending: o.mode === 0 ? THREE.AdditiveBlending : THREE.NormalBlending
  }));
  mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = 3;
  return { mesh, g, N, uni, box };
}
/** Une image de précipitations. `offsets` : décalage des 4 classes de vitesse (fonction de l'heure de la timeline, calculé par l'appelant). */
export function updatePrecip(fx: Precip, amt: number, count: number, vel: THREE.Vector3, turb: number, center: THREE.Vector3, offsets: THREE.Vector3[], camVel: THREE.Vector3, time: number, proj: number, fogDensity: number) {
  const n = Math.round(Math.min(fx.N, fx.N * Math.min(1, Math.max(0, amt)) * count));   // l'averse s'installe goutte après goutte
  fx.mesh.visible = n > 20; fx.g.instanceCount = n;
  if (!fx.mesh.visible) return;
  const u = fx.uni, b = fx.box;
  u.uAmt.value = Math.min(1, amt * 5);
  u.uVel.value.copy(vel); u.uTurb.value = turb; u.uCenter.value.copy(center);
  u.uCamVel.value.copy(camVel); u.uTime.value = time; u.uProj.value = proj; u.uFogDensity.value = fogDensity;
  (u.uOff.value as THREE.Vector3[]).forEach((o, k) => o.set(((offsets[k].x % b.x) + b.x) % b.x, ((offsets[k].y % b.y) + b.y) % b.y, ((offsets[k].z % b.z) + b.z) % b.z));
}

// ─── Éclairs : ruban orienté vers la caméra, additif ──────────
export function makeBolt(maxVerts: number) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(maxVerts * 3), 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('aDir', new THREE.BufferAttribute(new Float32Array(maxVerts * 3), 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('aQ', new THREE.BufferAttribute(new Float32Array(maxVerts * 3), 3).setUsage(THREE.DynamicDrawUsage));
  g.setDrawRange(0, 0);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    uniforms: { uI: { value: 0 }, uFogDensity: { value: 0 } },
    vertexShader: `attribute vec3 aDir; attribute vec3 aQ; uniform float uFogDensity; varying vec2 vQ; varying float vF;
      void main(){ vec3 side = normalize(cross(cameraPosition - position, aDir) + vec3(1e-6)); vec3 p = position + side * aQ.x * aQ.z; vQ = aQ.xy;
        vec4 mv = modelViewMatrix * vec4(p, 1.0); float x = length(mv.xyz) * uFogDensity; vF = (1.0 - exp(-x * x)) * .5; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float uI; varying vec2 vQ; varying float vF;
      void main(){ float c = 1.0 - abs(vQ.x), core = smoothstep(.5, 1.0, c);
        gl_FragColor = vec4(vec3(.72, .78, 1.0) * (core * 16.0 + c * c * 2.2) * vQ.y * uI * (1.0 - vF), 1.0); }`
  });
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = 4;
  return { mesh, g, mat };
}
