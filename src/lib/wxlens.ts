// Météo à l'écran : perles et gouttes qui glissent sur l'objectif (chacune une petite lentille), nappes de pluie au loin, éclair.
// Repris de STT (dépôt mcgivrer/stt, propriété de l'utilisateur), fichier shared/photo.js : beads, slideCell, slide, sheet et leur composition.
// Adaptation : appliqué en lumière linéaire dans la passe de sortie de SceneFlow ; temps = celui de la timeline (rejouable).
export const LENS_HEAD = /* glsl */ `
uniform vec2 uRes; uniform float uTime, uLens, uSheet, uSlant, uWxFlash, uDropT, uDropSlant; uniform vec3 uSheetC;
float h21(vec2 p){ p = fract(p*vec2(233.34, 851.73)); p += dot(p, p + 23.45); return fract(p.x*p.y); }
vec3 beads(vec2 uv, float sc, float seed){
  vec2 p = uv*vec2(uRes.x/uRes.y, 1.0)*sc, id = floor(p), f = fract(p) - .5;
  float h = h21(id + seed), h2 = h21(id + seed + 3.7), h3 = h21(id + seed + 9.1);
  if(h3 > uLens*.12) return vec3(0.0);
  float life = fract(uTime*(.04 + .07*h2) + h), vis = smoothstep(0.0, .04, life)*(1.0 - smoothstep(.7, 1.0, life));
  vec2 c = (vec2(h21(id + seed + 1.3), h21(id + seed + 5.9)) - .5)*.5;
  float r = mix(.06, .15, h)*(.6 + .4*vis); vec2 dv = (f - c)*vec2(1.0, .85);
  float m = (1.0 - smoothstep(r*.6, r, length(dv)))*vis;
  return vec3(dv/r*m, m);
}
vec3 slideCell(vec2 p, vec2 id, float seed){
  vec2 f = p - id; float h = h21(id + seed), h2 = h21(id + seed + 4.3), h3 = h21(id + seed + 8.1);
  if(h3 > uLens*.3) return vec3(0.0);
  float cyc = fract(uDropT*(.45 + 1.1*h2) + h*13.0), yD = 1.1 - cyc*1.25, xo = .5 + (h - .5)*.55;
  float xD = xo + sin(yD*7.0 + h*9.0)*.035;
  vec2 d = (f - vec2(xD, yD))*vec2(1.0, 2.94); d.y *= d.y > 0.0 ? .55 : 1.0;
  float r = .065 + .045*h2, m = 1.0 - smoothstep(r*.55, r, length(d)), above = f.y - yD;
  float xT = xo + sin(f.y*7.0 + h*9.0)*.035, tw = .016*(1.0 - smoothstep(0.0, .7, above));
  float trail = step(0.0, above)*(1.0 - smoothstep(tw*.35, tw + 1e-4, abs(f.x - xT)))*(1.0 - smoothstep(.05, .7, above));
  float bead = step(.62, h21(vec2(floor(f.y*38.0), id.x + seed)))*trail;
  vec2 n = d/r*m + vec2((f.x - xT)/max(tw, 1e-3), 0.0)*trail*.3;
  return vec3(n, max(m, trail*.45 + bead*.35));
}
vec3 slide(vec2 uv, float sc, float seed){
  vec2 p = vec2(uv.x*uRes.x/uRes.y + (uv.y - .5)*uDropSlant, uv.y*.34)*sc, id = floor(p);
  vec3 a = slideCell(p, id, seed), b = slideCell(p, id + vec2(0.0, 1.0), seed);
  return a.z >= b.z ? a : b;
}
float sheet(vec2 uv, float sc, float sp, float seed){
  vec2 p = uv*vec2(uRes.x/uRes.y, 1.0); float cs = cos(uSlant), sn = sin(uSlant);
  p = vec2(p.x*cs - p.y*sn, p.x*sn + p.y*cs);
  float cx = p.x*sc, h = h21(vec2(floor(cx), seed)), y = fract(p.y*(2.0 + 2.0*h) + uTime*sp*(.8 + .5*h) + h*7.0);
  return (1.0 - smoothstep(0.0, .16, abs(fract(cx) - .5)))*smoothstep(0.0, .02, y)*(1.0 - smoothstep(.02, .24, y))*step(.55, h);
}`;
export const LENS_UV = /* glsl */ `
  float rim = 0.0, glint = 0.0, inDrop = 0.0;
  if(uLens > .01){ vec3 a = slide(vUv, 4.0, 1.0), b = beads(vUv, 14.0, 7.0);
    uv -= (a.xy + b.xy*.6)*.045;
    rim = max(a.z*smoothstep(.6, 1.0, length(a.xy)), b.z*smoothstep(.6, 1.0, length(b.xy))*.7);
    glint = a.z*(1.0 - smoothstep(0.0, .22, length(a.xy - a.z*vec2(-.35, .4)))) + b.z*(1.0 - smoothstep(0.0, .25, length(b.xy - b.z*vec2(-.35, .4))))*.6;
    inDrop = max(a.z, b.z); }`;
export const LENS_MIX = /* glsl */ `
  c.rgb = c.rgb*(1.0 - .3*rim)*(1.0 + .25*inDrop) + uSheetC*glint*.4;
  if(uSheet > .01) c.rgb += uSheetC*(sheet(vUv, 170.0, 2.6, 1.0)*.55 + sheet(vUv, 95.0, 1.9, 2.0)*.35 + sheet(vUv, 300.0, 3.3, 3.0)*.3)*uSheet*.2;
  c.rgb *= 1.0 + uWxFlash*.22;`;
