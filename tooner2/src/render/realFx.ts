// The "Real" particles (F1): every particle plays a small 3D simulation of smoke or fire (public/vfx, made by prototypes/vfx2/bake). A map pair keeps,
// for 64 moments: a = light from the right, from above, from behind + thickness; b = light from the left, from below, from the front + heat. So one map
// is lit from any side, in any colour, and burns by itself. The layers of an effect are painted into two pictures (smoke, and the light of the fire),
// then put into the scene together: soft edges, fire that adds light and turns into smoke, glow, a film-like curve for the brightest parts.
import { REAL, type RealFx } from "../core/particles";
import { PLAIN, type FxEnv } from "../core/fxMatch";
import { LS, MU, PP, RS, VP, XS } from "./realFx2";

const KINDS = ["flame", "boom", "smoke", "wisp", "crown", "column", "splat", "gush", "ring", "crack", "split", "glass", "dry", "frost", "flake"];
const VS = `#version 300 es
precision highp float;
layout(location=0) in vec4 a; layout(location=1) in vec4 b; layout(location=2) in vec4 c; layout(location=3) in vec4 d; layout(location=4) in vec4 e; layout(location=5) in vec4 f;
uniform vec3 uView; uniform vec2 uSize; out vec2 q; out vec2 vW; flat out float vL; out float vY, vG; flat out vec4 B, C, D, E, Ff; flat out vec2 rt;
void main() { q = vec2(gl_VertexID % 2, gl_VertexID / 2) * 2. - 1.; vL = clamp(log2(96. / max(1., a.z * uView.x)) - .35, 0., 3.); B = b; C = c; D = d; E = e; Ff = f; rt = vec2(cos(a.w), sin(a.w)); vec2 k = q * vec2(a.z, a.z * b.x), p = a.xy + vec2(k.x * rt.x - k.y * rt.y, k.x * rt.y + k.y * rt.x); vY = p.y; vW = p; vG = (p.y - f.z) / max(a.z, 1.);
  vec2 s = (p - uView.yz) * uView.x + uSize * .5; gl_Position = vec4(s.x / uSize.x * 2. - 1., 1. - s.y / uSize.y * 2., 0., 1.); }`;
const FS = `#version 300 es
precision highp float; precision highp sampler2DArray;
flat in float vL; in vec2 q; in float vY, vG; flat in vec4 B, C, D, E, Ff; flat in vec2 rt; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
uniform sampler2DArray uA, uB; uniform vec3 uF[3], uHaze; uniform vec4 uL; uniform vec2 uSun; uniform float uDot, uLoop, uToon, uK, uBody;      // uL = to the light x y z, its strength · uSun = sky, fire on smoke
${MU}
vec3 lin(vec3 c) { return pow(max(c, 0.), vec3(2.2)); }
float st(float v, float n) { float x = v * n, f = fract(x); return (floor(x) + smoothstep(.34, .66, f)) / n; }
vec3 heat(float t) { float s = Ff.x * .16; vec3 c = mix(lin(uF[2]), lin(uF[1]), smoothstep(.04, .42 + s, t)); c = mix(c, lin(uF[0]), smoothstep(.40 + s, 1.05, t)); return c * 7.5 * pow(max(t, 0.), uDot + uLoop > .5 ? 1.4 : 2.3); }      // a fire ball that cools goes dark, not red
vec2 cell(vec2 u, float f) { return (vec2(mod(f, 8.), floor(f / 8.)) + clamp(u, .004, .996)) / 8.; }
void main() {
  float lod = min(E.w + vL + uToon * (uLoop > .5 ? 1.9 : 2.4), 4.);      // painted: the fine curls go first, then the light gets its steps
  if (uDot > .5) { float l = length(q), s = mix(1., .35, clamp(E.w, 0., 1.)); float g = exp(-l * l * 7. * s) + .30 * exp(-l * l * 2.4) - .05; if (E.w > 2.) g = pow(max(0., 1. - l), 2.4) * .8; if (l > 1. || g <= 0.) discard; g = mix(g, smoothstep(.75, .65, l), uToon); g = min(g, 1.) * C.a; if (vY > Ff.z) discard;
    if (D.x > .001) { vec3 k = heat(D.x * mix(.42, 1., smoothstep(.0, .75, g))); o0 = vec4(0., 0., 0., g * (1. - D.w) * .7); o1 = vec4(k * g, g * (1. - D.w) * .7); } else { vec3 k = lin(C.rgb); if (D.w > 0.) { o0 = vec4(k * g * (1. - D.w), g * (1. - D.w)); o1 = vec4(k * g * D.w * 1.6, 0.); } else { o0 = vec4(mix(k, uHaze, Ff.y) * g * uK, g); o1 = vec4(0., 0., 0., g); } } return; }
  vec2 u = q * .5 + .5; if (B.w > .5) u.x = 1. - u.x; float f0 = min(floor(B.z), 63.), k = fract(B.z), f1 = uLoop > .5 ? mod(f0 + 1., 64.) : min(f0 + 1., 63.);
  vec4 A = mix(textureLod(uA, vec3(cell(u, f0), B.y), lod), textureLod(uA, vec3(cell(u, f1), B.y), lod), k), Z = mix(textureLod(uB, vec3(cell(u, f0), B.y), lod), textureLod(uB, vec3(cell(u, f1), B.y), lod), k);
  if (uToon > 0. && uLoop < .5) { float l2 = max(lod - uToon * 1.2, 0.); vec4 A2 = textureLod(uA, vec3(cell(u, f0), B.y), l2), Z2 = textureLod(uB, vec3(cell(u, f0), B.y), l2); A.rgb = A2.rgb; Z.rgb = Z2.rgb; }      // the light keeps more of the form than the outline does
  { vec2 b = min(u, 1. - u); float g = smoothstep(0., .07, b.x) * smoothstep(0., .07, uLoop > .5 ? u.y : b.y); A.a *= g; Z.a *= g; }      // no map ends in a straight edge
  if (Ff.w > 0.) { float g = smoothstep(.02, Ff.w, 1. - u.y) * smoothstep(0., .12, u.x) * smoothstep(0., .12, 1. - u.x); A.a *= g; Z.a *= sqrt(g); }
  float a = clamp((A.a - E.z * (1. - A.a * .55)) / (1. - E.z * .8), 0., 1.), gr = 1. - smoothstep(-.30, .06, vG); if (Ff.z < 1e8) a *= gr;
  { float w = clamp(fwidth(a) * .8, .012, .2); a = mix(a, smoothstep(.31 - w, .31 + w, a) * mix(1., .82 + .18 * smoothstep(.3, .8, a), .6), uToon); } a = mix(a, 1. - (1. - a) * (1. - a), uBody);
  if (uBody > .7) { float w = mix(textureLod(uB, vec3(cell(u, f0), B.y), min(E.w + max(3.6, vL + 1.), 4.)).a, textureLod(uB, vec3(cell(u, f1), B.y), min(E.w + max(3.6, vL + 1.), 4.)).a, k); Z.a = sqrt(mix(Z.a * Z.a, w * w * 1.25, .62) * smoothstep(0., .25, A.a + Z.a)); }      // burning gas glows as a whole, the threads only give it detail
  float h = Z.a * Z.a * 1.2 * D.x; if (Ff.z < 1e8) h *= gr; if (a < .003 && h < .004) discard;
  // the light, turned into the particle's own space
  vec3 L = vec3(uL.x * rt.x + uL.y * rt.y, uL.x * rt.y - uL.y * rt.x, uL.z); vec2 H = vec2(E.x * rt.x + E.y * rt.y, E.x * rt.y - E.y * rt.x), U = vec2(-rt.y, rt.x); if (B.w > .5) { L.x = -L.x; H.x = -H.x; U.x = -U.x; }
  #define SIX(v) (A.r * max((v).x, 0.) + Z.r * max(-(v).x, 0.) + A.g * max((v).y, 0.) + Z.g * max(-(v).y, 0.) + Z.b * max((v).z, 0.) + A.b * max(-(v).z, 0.))
  float sun = SIX(L); sun = mix(sun, sun * sun * 1.5, .55); float sk = SIX(vec3(U, 0.)), dn = SIX(vec3(-U, 0.)), fr = SIX(vec3(H, .45)); fr = fr * fr * 1.3; vec3 lv = sun * D.y * uL.w * 1.75 * uKc + (sk * mix(.45, 1., D.y) * .42 * uSc + dn * .16 * uGc) * uSun.x, lp = vec3(0.);
  for (int i = 0; i < 4; i++) { if (i >= uPn) break; vec2 d = uPl[i].xy - vW; float t = length(d) / uPl[i].z; if (t >= 1.) continue; d /= max(length(d), 1e-3); vec3 v = vec3(d.x * rt.x + d.y * rt.y, d.x * rt.y - d.y * rt.x, .45); if (B.w > .5) v.x = -v.x; float g = SIX(v); lp += uPc[i] * uPl[i].w * (1. - t) * (1. - t) * g * g * 2.; }
  float pil = 0.; if (uToon > 0. && uLoop < .5) { vec2 d = normalize(L.xy + 1e-4) * .085; float l3 = min(lod + .7, 4.); pil = (textureLod(uA, vec3(cell(u - d, f0), B.y), l3).a - textureLod(uA, vec3(cell(u + d, f0), B.y), l3).a) + .32 * (textureLod(uA, vec3(cell(u - d * .5, f0), B.y), l3 - .8).b - textureLod(uA, vec3(cell(u + d * .5, f0), B.y), l3 - .8).b); }      // the outline as a soft pillow: the side toward the light, the side away from it
  float wh = smoothstep(.45, .85, mix(dot(C.rgb, vec3(.3, .59, .11)), max(C.r, max(C.g, C.b)), .6)), pv = clamp((min(sun, mix(9., .42, wh)) * mix(.62, 1., D.y) - .16) / .42 * .55 + .22 - .06 * wh + pil * mix(1.5, 1.9, wh), 0., 1.), t3 = mix(clamp(st(pv, 2.6) / .97, 0., 1.), pv, .15); if (uToon > 0.) { float g = dot(lp, vec3(.34)); lp *= mix(1., mix(st(g, 2.6), g, .3) / max(g, 1e-3), uToon); }
  lv = lv * uK + lp;
vec3 ab = lin(C.rgb);
  vec3 c = ab * (lv * vec3(1.03, 1., .96) + lin(uF[1]) * fr * D.z * uSun.y * 1.7); float top = max(c.r, max(c.g, c.b)); if (top > .5) c *= (.5 + .42 * (1. - exp((.5 - top) / .42))) / top; if (uToon > 0.) {      // painted: a shadow side in the light of the sky, a middle and a light side in the light of the sun, like the drawn clouds; soot is never pure black, its shape stays readable
    vec3 sb = C.rgb * .84 + .115; sb = max(mix(vec3(dot(sb, vec3(.3, .59, .11))), sb, 1.22), 0.); vec3 ek = pow(max(uKc * pow(max(uL.w, .01), uL.w > 1. ? .35 : 1.), 0.), vec3(.4545)), es = pow(max(mix(uGc, uSc, .7 + .3 * clamp(sk * 1.6, 0., 1.)) * pow(max(uSun.x, .01), uSun.x > 1. ? .35 : 1.), 0.), vec3(.4545)); vec3 pc = lin(min(sb * mix(mix(es, vec3(dot(es, vec3(.34))) * vec3(1.05, 1., .96), .35 - .3 * wh) * mix(.54, .97, wh), mix(ek, es, .22 * wh) * mix(1.1, 1.26, wh), t3), 1.)) * uK + sb * sb * (lp + lin(uF[1]) * fr * min(D.z, 1.2) * uSun.y * mix(1., smoothstep(.12, .30, fr) * 1.4, .7) * .42); float tp = max(pc.r, max(pc.g, pc.b)); if (tp > .55) pc *= (.55 + mix(.37, .42, wh) * (1. - exp((.55 - tp) / mix(.37, .27, wh)))) / tp; c = mix(c, pc, uToon); }
  c = mix(c, uHaze, Ff.y); vec3 em = h > .002 ? heat(h) * smoothstep(0., .04, h) * min(1., C.a * 1.4) : vec3(0.);
  float al = a * C.a, cv = al * (1. - D.w); o0 = vec4(c * al * (1. - D.w * .6), cv); o1 = vec4(em, cv); }`;
// Water: a map pair keeps, for 64 moments of a real liquid simulation: a = which way the front surface looks (x y), thickness, cover; b = which way the
// inner surface looks (x y), foam, light that reaches it. Out: colour + how much it hides, light (reflections of the sun), how far it bends the background.
const WS = `#version 300 es
precision highp float; precision highp sampler2DArray;
flat in float vL; in vec2 q; in float vY, vG; flat in vec4 B, C, D, E, Ff; flat in vec2 rt; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; layout(location=2) out vec4 o2;
uniform sampler2DArray uA, uB; uniform vec3 uHaze; uniform vec4 uL, uW; uniform vec2 uSun; uniform float uDot, uRing, uToon, uK;      // uW = clear, foam, bend, shine
${MU}
vec3 lin(vec3 c) { return pow(max(c, 0.), vec3(2.2)); }
vec2 cell(vec2 u, float f) { return (vec2(mod(f, 8.), floor(f / 8.)) + clamp(u, .004, .996)) / 8.; }
vec2 turn(vec2 n) { if (B.w > .5) n.x = -n.x; return vec2(n.x * rt.x + n.y * rt.y, -n.x * rt.y + n.y * rt.x); }      // (y up) from the particle's space to the picture's
void main() {
  float lod = min(E.w + vL + uToon * 1.1, 4.); vec3 lt = uKc * .55 + uSc * .45; vec3 body = lin(C.rgb), L = normalize(vec3(uL.x, -uL.y, .62)); float o = C.a, sky = uSun.x, gr = Ff.z < 1e8 ? 1. - smoothstep(-.10, .03, vG) : 1.; vec2 n, m; float th, cv, fo, li;
  if (uDot > .5) { float l = dot(q, q); if (l > 1.) discard; n = vec2(q.x, -q.y); n = vec2(n.x * rt.x + n.y * rt.y, -n.x * rt.y + n.y * rt.x) * .96; m = vec2(0.); th = 4. + sqrt(1. - l) * 9.; cv = smoothstep(1., .72, l); fo = 0.; li = .8; }
  else {
    vec2 u = q * .5 + .5; if (B.w > .5) u.x = 1. - u.x; float f0 = min(floor(B.z), 63.), k = fract(B.z), f1 = min(f0 + 1., 63.); vec3 s0 = vec3(cell(u, f0), B.y), s1 = vec3(cell(u, f1), B.y);
    vec4 A = mix(textureLod(uA, s0, lod), textureLod(uA, s1, lod), k);
    if (uRing > .5) {      // rings: only the slope of the surface shows
      vec2 s = turn(A.xy * 2. - 1.) * A.a; float r = length(s), up = dot(s, normalize(vec2(uL.x, -uL.y) + 1e-4)); if (r < .012) discard; float a = smoothstep(.0, .5, r) * o, lit = max(up, 0.), sh = max(-up, 0.); lit = mix(lit, smoothstep(.16, .22, lit) * .6, uToon); sh = mix(sh, smoothstep(.16, .22, sh) * .6, uToon);
      vec3 c = mix(body, vec3(.75, .88, 1.), clamp(lit * 2.2, 0., 1.)) * (.35 + .65 * sky) * uK * uSc; float al = clamp((lit * 1.1 + sh * .75) * o * 1.3, 0., .9); c = mix(c, uHaze, Ff.y); o0 = vec4(c * al, al); o1 = vec4(vec3(1., .98, .94) * pow(lit, 2.) * 1.1 * uW.w * uL.w * o * uK, 0.); o2 = vec4(s * uW.z * .7, 0., 1.) * a; return; }
    vec4 Z = mix(textureLod(uB, s0, lod), textureLod(uB, s1, lod), k); vec2 b = min(u, 1. - u); float g = smoothstep(0., .05, b.x) * smoothstep(0., .05, b.y); if (Ff.w > 0.) g *= smoothstep(0., Ff.w, 1. - u.y); if (uRing < -.5) g *= smoothstep(1.02, .74, length(u - .5) * 2. + (A.x - .5) * .34 + (Z.w - .5) * .2);      // a burst in the air never fills its picture up to the straight sides
    n = turn(A.xy * 2. - 1.); m = turn(Z.xy * 2. - 1.); th = A.z * A.z * 24. * g; cv = A.a; fo = Z.z; li = Z.a; float thin = th * .5 + cv * .6; cv = smoothstep(E.z * 1.5, E.z * 1.5 + .35, min(thin, cv)) * g; }
  cv *= gr; if (cv < .004) discard;
  float nl = min(length(n), .995); n *= nl / max(length(n), 1e-4); vec3 N = vec3(n, sqrt(1. - nl * nl)), H = normalize(L + vec3(0., 0., 1.)); float ml = min(length(m), .98); vec3 M = vec3(m, sqrt(max(0., 1. - ml * ml)));
  float cl = uW.x, fr = .03 + .97 * pow(1. - N.z, 3.6), hide = 1. - exp(-th * mix(1.6, .042, sqrt(cl))), sun = uL.w;
  vec3 R = reflect(vec3(0., 0., -1.), N); float up = smoothstep(-.45, .85, R.y); vec3 env = mix(body * .30, mix(vec3(.62, .82, 1.), vec3(1.), .35), up * up) * sky;
  float dif = max(dot(N, L), 0.); vec3 inn = body * (.34 * sky + (.30 + .9 * li) * sun * mix(.45 + .75 * dif, .8 + .5 * max(dot(M, L), 0.), cl)); inn += mix(body, vec3(1.), .35) * pow(max(dot(M, normalize(vec3(-L.x, -L.y, .7))), 0.), 5.) * .55 * cl * sun;      // light that has gone through and comes out at the far side
  inn = inn * lt + body * lamps(N) * .8 / max(uK, .1); env *= uSc;
  float sp = pow(max(dot(N, H), 0.), 170.) * 5. + pow(max(dot(N, H), 0.), 22.) * .16 + pow(max(dot(M, H), 0.), 60.) * .5 * cl; sp *= uW.w * sun * (.35 + .65 * li) * smoothstep(.0, 2.2, th) * mix(1., .45, smoothstep(.3, 1.5, fwidth(n.x) + fwidth(n.y))); fr *= min(1., uW.w) * mix(.45, 1., cl);
  if (uToon > 0.) { dif = floor(dif * 2.99) / 2.; inn = mix(inn, body * (.30 + .95 * dif * sun + .2 * sky), uToon); sp = mix(sp, smoothstep(.9, 1.05, sp) * 2.4, uToon); env = mix(env, vec3(.8, .93, 1.) * step(.5, up) * sky, uToon); }
  float f = clamp((fo * 1.25 - .12) * uW.y + max(0., uW.y - 1.) * smoothstep(.25, 1.5, th) * (.35 + .5 * N.y + .4 * li), 0., 1.); f = mix(f, smoothstep(.35, .45, f), uToon); vec3 foam = mix(mix(body, vec3(1.), .86), vec3(1.), cl * .5) * (.36 * sky * uSc + .74 * li * sun * uKc + lamps(N) * .6 / max(uK, .1));
  float al = clamp(mix(hide, 1., fr * .85), 0., 1.); vec3 c = inn * hide * (1. - fr) + env * fr; al = mix(al, .96, f); c = mix(c, foam, f) * uK; c = mix(c, uHaze * al, Ff.y); float a = cv * o; al *= a;
  o0 = vec4(c * a, al); o1 = vec4(vec3(1., .985, .95) * uKc * sp * (1. - f * .7) * a * uK, a * mix(.25, 1., hide)); o2 = vec4((n * .75 + m * .35) * uW.z * min(1., .35 + th * .14) * (1. - f), 0., 1.) * a; }`;
// Lightning: line pieces with round ends; a white-hot core and a coloured skin. They are put together with "the brighter one wins", so joints do not shine double.
const VB = `#version 300 es
precision highp float;
layout(location=0) in vec4 a; layout(location=1) in vec4 b; layout(location=2) in vec4 c; uniform vec3 uView; uniform vec2 uSize; out vec2 q; flat out vec4 W; flat out float vC; out float vY;
void main() { float k = uView.x; vec2 A = (a.xy - uView.yz) * k, B = (a.zw - uView.yz) * k, d = B - A; float l = max(length(d), 1e-3), w = max(b.x, b.y) * k, R = max(w, .7) * 9. + 2.; d /= l; vec2 e = vec2(gl_VertexID % 2, gl_VertexID / 2) * 2. - 1.; q = vec2(e.x < 0. ? -R : l + R, e.y * R); W = vec4(b.xy * k, b.z, l); vC = c.x;
  vec2 p = A + d * q.x + vec2(-d.y, d.x) * q.y; vY = p.y / k + uView.z; vec2 s = p + uSize * .5; gl_Position = vec4(s.x / uSize.x * 2. - 1., 1. - s.y / uSize.y * 2., 0., 1.); }`;
const BS = `#version 300 es
precision highp float;
in vec2 q; flat in vec4 W; flat in float vC; in float vY; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; uniform vec3 uF[3]; uniform float uToon;
vec3 lin(vec3 c) { return pow(max(c, 0.), vec3(2.2)); }
void main() { if (vY > vC) discard; float u = clamp(q.x / W.w, 0., 1.), d = length(vec2(q.x - u * W.w, q.y)), w0 = mix(W.x, W.y, u), w = max(w0, .62), I = W.z * min(1., w0 / w * 1.15 + .1);
  float co = smoothstep(w + .75, max(w - .75, 0.), d), sk = exp(-max(d - w * .6, 0.) / (w * .85 + .6)), ha = exp(-d / (w * 2.8)) - .05; if (co + ha <= .001) discard;
  vec3 c = lin(uF[0]) * co * 4.2 + lin(uF[1]) * sk * 3.4 + lin(uF[2]) * max(ha, 0.) * 1.5; if (uToon > 0.) c = mix(c, lin(uF[0]) * co * 3. + lin(uF[1]) * step(d, w * 2.4) * (1. - co) * 1.3, uToon);
  o0 = vec4(0.); o1 = vec4(c * I, 0.); }`;
// Cracks: one still picture per kind: distance to the crack, when it gets there, how wide it opens, how the loose plate tilts. The shader opens it, looks down
// into the gap (the far wall is seen, dark or glowing from below), lights the broken edges and the plates.
const CS = `#version 300 es
precision highp float; precision highp sampler2DArray;
in vec2 q; flat in vec4 B, C, D, E, Ff; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; layout(location=2) out vec4 o2;
uniform sampler2DArray uA; uniform vec3 uF[3], uHaze; uniform vec4 uL, uW, uC; uniform vec2 uSun; uniform float uGlass, uToon, uK;      // uC = opens, deep, plates, light from below on the ground
${MU}
vec3 lin(vec3 c) { return pow(max(c, 0.), vec3(2.2)); }
float hs(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hs(i), hs(i + vec2(1, 0)), f.x), mix(hs(i + vec2(0, 1)), hs(i + 1.), f.x), f.y); }
vec3 heat(float t) { vec3 c = mix(lin(uF[2]), lin(uF[1]), smoothstep(.04, .45, t)); c = mix(c, lin(uF[0]), smoothstep(.45, 1.1, t)); return c * 6. * pow(max(t, 0.), 1.5); }
vec4 T(vec2 p) { return textureLod(uA, vec3(clamp(p * .5 + .5, .002, .998), B.y), 0.); }
float P;      // how far it has run
float gap(vec4 a) { float op = smoothstep(a.g * .84, a.g * .84 + .16, P); return a.b * a.b * .075 * uC.x * op - a.r * a.r * .16 + (op > .01 && uC.x > 0. ? mix(.0010, .0004, uGlass) : -1.); }      // > 0 = inside
void main() {
  P = B.z / 63. * 1.001; vec2 m = B.w > .5 ? vec2(-1., 1.) : vec2(1.), r = E.xy, p = vec2(q.x * r.x + q.y * r.y, -q.x * r.y + q.y * r.x) * m; if (length(p) > 1.) discard; vec4 A = T(p); float g = gap(A), px = max(length(dFdx(p)), length(dFdy(p))) * .75 + 1e-5, in1 = smoothstep(-px, px, g), ar = smoothstep(A.g * .84, A.g * .84 + .12, P), o = C.a, rim = smoothstep(1., .93, length(p));
  float e = .008; vec2 G = vec2(gap(T(p + vec2(e, 0.))) - gap(T(p - vec2(e, 0.))), gap(T(p + vec2(0., e))) - gap(T(p - vec2(0., e)))); G *= m; G = vec2(G.x * r.x - G.y * r.y, G.x * r.y + G.y * r.x); float gl = length(G); G /= max(gl, 1e-5);      // toward the gap, on the picture
  vec2 Ld = normalize(uL.xy + 1e-4); float far = max(-g, 0.), tilt = (A.a - .502) * 2.05, pl = smoothstep(length(p) * .75, length(p) * .75 + .3, P) * step(.03, abs(tilt)) * rim;
  if (uGlass > .5) {
    float ln = smoothstep(px * 1.2, 0., max(-g, 0.)) * ar * rim, a1 = tilt * 9.; vec2 b = vec2(cos(a1), sin(a1)) * abs(tilt) * pl * uC.z; float sh = clamp(dot(b, Ld) * .9, -1., 1.), al = clamp(abs(sh) * .30 * uW.w + abs(tilt) * pl * .05, 0., .5); vec3 c = sh > 0. ? vec3(1.) : vec3(.05, .09, .12);
    float ed = exp(-far / .010) * ar * rim; al = max(al, ed * .22); vec3 lc = mix(lin(C.rgb), vec3(1.), .5); c = mix(c, lc, ed * .6); float br = .30 + .70 * abs(dot(G, Ld)); br = mix(br, 1., smoothstep(.12, .02, length(p))); al = mix(al, .9 * br, ln * .85); c = mix(c, lc * (.45 + .6 * max(dot(G, -Ld), 0.) + .2 * br), ln); float a = al * o;
    o0 = vec4(c * uK * a, a); o1 = vec4(lc * ln * pow(max(dot(G, -Ld), 0.), 6.) * 3. * uW.w * uL.w * o, 0.); o2 = vec4((b * 1.3 + G * ed * .5 * ar) * uW.z * vec2(1., -1.), 0., 1.) * max(pl, ed) * o; return; }
  vec3 st = lin(C.rgb) * (uKc * .5 + uSc * .5), c = vec3(0.), em = vec3(0.); float al = 0.;
  // inside: walk from this place toward the far wall
  if (in1 > 0.) { vec2 up = vec2(0., -1.); up = vec2(up.x * r.x + up.y * r.y, -up.x * r.y + up.y * r.x) * m; float H = .075 * uC.y, f = 1., g0 = g; for (int i = 1; i <= 16; i++) { float g1 = gap(T(p + up * H * float(i) / 16.)); if (g1 < 0.) { f = (float(i) - 1. + max(g0, 0.) / max(max(g0, 0.) - max(g1, -.02), 1e-5)) / 16.; break; } g0 = g1; }
    float n = vn(p * 46. + f * 9.) * .5 + vn(p * 120.) * .3 + .2, wall = pow(1. - clamp(f, 0., 1.), 1.7); wall = mix(wall, floor(wall * 2.99) / 2.5, uToon); c = st * wall * (.35 + .55 * n) * (uSun.x * .5 + .5 * uL.w); float ht = D.x * smoothstep(.08, .95, f) * (.52 + .75 * vn(p * 13. + vec2(0., D.z * .25)) - .22 * vn(p * 40. - D.z * .4)); ht = mix(ht, floor(ht * 4.) / 4., uToon); em = heat(ht) * in1; al = in1; }
  // the edge: the side toward the light shines, the other one is in shadow; loose plates the same
  float w = A.b * A.b * .075 * uC.x, ed = exp(-far / (.0035 + w * .30)) * ar * rim * (1. - in1), l = dot(G, Ld), s1 = l * ed * .75; float v = mix(tilt, 0., smoothstep(.02, .0, .02)) * uC.z * pl * .8; float sh = s1 + v * (1. - in1); if (uToon > 0.) sh = mix(sh, sign(sh) * smoothstep(.10, .14, abs(sh)) * .32, uToon); float gr = (vn(p * 90.) - .5) * .25 * pl * uC.z; sh += gr * abs(tilt); float sa = min(abs(sh), .8) * (sh > 0. ? .55 : .9);
  vec3 sc = sh > 0. ? mix(st, vec3(1.), .55) * (.5 + .5 * uL.w) : st * .06; c = mix(sc * sa, c, al); al = max(al, sa * (1. - al) + al); em += heat(D.x * .55) * exp(-far / (.010 + w * .9)) * ar * rim * (1. - in1) * .09 * uC.w;
  float dk = ed * .30 * (1. - in1); c *= 1. - dk; al = max(al, dk); al *= o; c = mix(c * o * uK, uHaze * al, Ff.y); o0 = vec4(c, al); o1 = vec4(em * o, al); }`;
// Debris: a solid piece = the space inside some flat cuts, every piece with its own cuts (no picture, sharp at any size). The ray of every pixel is cut with them.
const VD = `#version 300 es
precision highp float;
layout(location=0) in vec4 a; layout(location=1) in vec4 b; layout(location=2) in vec4 c; layout(location=3) in vec4 d; layout(location=4) in vec4 e; layout(location=5) in vec4 f; uniform vec3 uView; uniform vec2 uSize; uniform vec4 uS;
out vec2 q; out vec2 vW; out float vY; flat out vec4 A, Cc, Ff; flat out vec4 M0, M1, M2; flat out float vPx;
void main() { A = a; M0 = b; M1 = c; M2 = d; Cc = e; Ff = f; vPx = 1. / max(a.z * uView.x, .5); vec2 k = vec2(gl_VertexID % 2, gl_VertexID / 2) * 2. - 1.; float R = a.w > .5 ? 1. : max(1., uS.y) * 1.02 + vPx; q = k * (R + (a.w > .5 ? vec2(0.) : abs(f.xy) * .5)); vec2 p = a.xy + (a.w > .5 ? q * vec2(1., .30) : q) * a.z; vY = p.y; vW = p; vec2 s = (p - uView.yz) * uView.x + uSize * .5; gl_Position = vec4(s.x / uSize.x * 2. - 1., 1. - s.y / uSize.y * 2., 0., 1.); }`;
const DS = `#version 300 es
precision highp float;
in vec2 q; in float vY; flat in vec4 A, Cc, Ff; flat in vec4 M0, M1, M2; flat in float vPx; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; layout(location=2) out vec4 o2;
uniform vec3 uF[3], uHaze; uniform vec4 uL, uS; uniform vec2 uSun; uniform float uKind, uToon, uK, uClr;      // uS = broken, long, shine, bend · uKind 0 stone 1 brick 2 wood 3 glass 4 metal 5 ice piece 6 ice crystal 7 ice block
${MU}
vec3 lin(vec3 c) { return pow(max(c, 0.), vec3(2.2)); }
float h1(float n) { return fract(sin(n * 91.345 + 13.7) * 47453.5453); }
float hs(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float vn(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(mix(hs(i), hs(i + vec3(1, 0, 0)), f.x), mix(hs(i + vec3(0, 1, 0)), hs(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(hs(i + vec3(0, 0, 1)), hs(i + vec3(1, 0, 1)), f.x), mix(hs(i + vec3(0, 1, 1)), hs(i + 1.), f.x), f.y), f.z); }
vec3 heat(float t) { vec3 c = mix(lin(uF[2]), lin(uF[1]), smoothstep(.04, .45, t)); c = mix(c, lin(uF[0]), smoothstep(.45, 1.1, t)); return c * 6. * pow(max(t, 0.), 1.5); }
const int NP = 17; vec4 pl[NP]; int np;
void cuts() {
  float s = M0.w * 577.; np = 0; int K = int(uKind + .5);
  if (K == 5) { vec3 B = vec3(.95, .30 + .25 * h1(s + 1.), .26 + .22 * h1(s + 2.)); for (int i = 0; i < 12; i++) { float z = 1. - 2. * (float(i) + .5) / 12., r = sqrt(1. - z * z), a = float(i) * 2.39996 + h1(s + float(i)) * 2.4; vec3 n = normalize(vec3(cos(a) * r, sin(a) * r, z + (h1(s + 40. + float(i)) - .5) * .7)); pl[np++] = vec4(n, length(n * B) * (1. - uS.x * .55 * h1(s + 80. + float(i))) * .9); } }
  else if (K == 6) { float w = .15 + .09 * h1(s + 1.), tx = .72 + .1 * h1(s + 2.); for (int i = 0; i < 6; i++) { float a = float(i) * 1.0472 + (h1(s + 10. + float(i)) - .5) * .5, o = w * (.72 + .5 * h1(s + 20. + float(i))); vec3 n = normalize(vec3(.05 + .05 * uS.x, cos(a), sin(a))); pl[np++] = vec4(n, o); n = normalize(vec3(.30 + .35 * h1(s + 30. + float(i)), cos(a + .3), sin(a + .3))); pl[np++] = vec4(n, n.x * (tx + .25 * h1(s + 50. + float(i)))); } pl[np++] = vec4(-1., 0., 0., 1.); }
  else if (K == 7) { vec3 B = vec3(.52, .95, .34); for (int i = 0; i < 6; i++) { vec3 n = vec3(0.); int k = i / 2; n[k] = i % 2 == 0 ? 1. : -1.; float o = B[k] * (1. - .10 * uS.x * h1(s + float(i))); n = normalize(n + (vec3(h1(s + 60. + float(i)), h1(s + 70. + float(i)), h1(s + 80. + float(i))) - .5) * .16 * (k == 1 ? .5 : 1.)); pl[np++] = vec4(n, o); } for (int i = 0; i < 11; i++) { vec3 n = normalize(vec3(h1(s + 20. + float(i)) - .5, (h1(s + 30. + float(i)) - .5) * .9, h1(s + 40. + float(i)) * .6 - .08) / B); pl[np++] = vec4(n, dot(abs(n), B) * (.93 - uS.x * .24 * h1(s + 50. + float(i)))); } }
  else if (K == 0) { for (int i = 0; i < 15; i++) { float z = 1. - 2. * (float(i) + .5) / 15., r = sqrt(1. - z * z), a = float(i) * 2.39996 + h1(s + float(i)) * 1.5; vec3 n = normalize(vec3(cos(a) * r, sin(a) * r, z + (h1(s + 40. + float(i)) - .5) * .5)); pl[np++] = vec4(n, .62 - uS.x * .34 * h1(s + 80. + float(i))); } }
  else {
    vec3 B = K == 1 ? vec3(.74, .36, .24) : K == 2 ? vec3(.88, .055 + .06 * h1(s + 1.), .03 + .035 * h1(s + 2.)) : vec3(.9, .9, K == 3 ? .022 : .03); if (K == 1) B.x *= 1. - uS.x * .75 * h1(s + 3.);
    pl[np++] = vec4(0, 0, 1, B.z); pl[np++] = vec4(0, 0, -1, B.z);
    if (K < 3) { pl[np++] = vec4(0, 1, 0, B.y); pl[np++] = vec4(0, -1, 0, B.y); float t = K == 2 ? 2.6 : uS.x * .8; pl[np++] = vec4(normalize(vec3(1., (h1(s + 4.) - .5) * t, (h1(s + 5.) - .5) * t)), B.x); pl[np++] = vec4(normalize(vec3(-1., (h1(s + 6.) - .5) * t, (h1(s + 7.) - .5) * t)), B.x * (.6 + .4 * h1(s + 8.)));
      if (K == 1) for (int i = 0; i < 7; i++) { vec3 n = normalize(vec3(h1(s + 20. + float(i)) - .5, h1(s + 30. + float(i)) - .5, h1(s + 40. + float(i)) - .5) * vec3(1., 1.4, 1.6)); pl[np++] = vec4(n, dot(abs(n), B) * (1. - uS.x * .42 * h1(s + 50. + float(i))) - .015); } 
      else for (int i = 0; i < 3; i++) { float a = (h1(s + 20. + float(i)) - .5) * .34; pl[np++] = vec4(normalize(vec3(a, i == 1 ? -1. : 1., 0.)), B.y * (.55 + .5 * h1(s + 30. + float(i)))); } }
    else { int n = 5; for (int i = 0; i < 6; i++) { float a = (float(i) + (h1(s + float(i) + 10.) - .5) * .95) * 1.0472; pl[np++] = vec4(cos(a), sin(a), 0., (.34 + .42 * h1(s + 20. + float(i))) * (1. - uS.x * .25)); } }
  }
}
int ib; float eb; bool hit(vec3 o, vec3 d, out float tn, out float tf, out int id, out float ed) { ib = 0; float f2 = 1e9; tn = -1e9; tf = 1e9; id = 0; float t2 = -1e9; for (int i = 0; i < np; i++) { float dn = dot(pl[i].xyz, d), h = pl[i].w - dot(pl[i].xyz, o); if (abs(dn) < 1e-5) { if (h < 0.) return false; continue; } float t = h / dn; if (dn < 0.) { if (t > tn) { t2 = tn; tn = t; id = i; } else t2 = max(t2, t); } else if (t < tf) { f2 = tf; tf = t; ib = i; } else f2 = min(f2, t); } ed = tn - t2; eb = f2 - tf; return tn < tf; }
void main() {
  o1 = vec4(0.); o2 = vec4(0.); if (A.w > .5) { float g = smoothstep(1., .25 - .25 * Ff.y * 0., length(q)); g = mix(g * g * (3. - 2. * g), g * g, Cc.z); float a = g * M2.w; if (a < .003) discard; o0 = vec4(uHaze * a * M1.w, a); o1 = vec4(0., 0., 0., a); return; }
  if (Ff.w < -.5 ? vY < Ff.z : vY > Ff.z) discard; cuts(); vec3 sc = vec3(uS.y, 1., 1.); mat3 M = mat3(vec3(M0.x, M1.x, M2.x), vec3(M0.y, M1.y, M2.y), vec3(M0.z, M1.z, M2.z)); int K = int(uKind + .5);      // picture (y up) -> piece
  vec3 rd = M * vec3(0., 0., -1.) / sc, sumc = vec3(0.), sume = vec3(0.), L = normalize(vec3(uL.x, -uL.y, .62)); float cov = 0.; vec2 be = vec2(0.); float bl = length(Ff.xy); int N = bl > vPx * 2. ? 9 : 4; float sh = 0., gn = N > 4 ? fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5 : 0.;
  for (int i = 0; i < 9; i++) { if (i >= N) break; float u = (float(i) + .5 + gn) / float(N) - .5; vec2 j = vec2(fract(float(i) * .5 + .25) - .5, u) * vPx * 1.1, p = q - Ff.xy * u + j; float tn, tf, ed; int id; vec3 ro = M * vec3(p.x, -p.y, 2.) / sc; if (!hit(ro, rd, tn, tf, id, ed)) continue; cov += 1.;
    if (N > 4 || i == 0 || cov == 1.) {
      vec3 P = ro + rd * tn, n = pl[id].xyz, Q = P * 3.1 + M0.w * 57.; vec3 alb = lin(Cc.rgb); float rough = K == 0 ? .55 : K == 1 ? .38 : K == 2 ? .22 : K == 4 ? .16 : .04; vec3 g; float e = .06;
      if (K == 2) { vec3 W = P * vec3(2.2, 26., 30.) + M0.w * 31.; float a0 = vn(W); g = vec3(0., vn(W + vec3(0., .4, 0.)) - a0, vn(W + vec3(0., 0., .4)) - a0) * 2.2; alb *= .62 + .62 * a0; }
      else { float a0 = vn(Q * 1.6) + .5 * vn(Q * 4.3); g = (vec3(vn((Q + vec3(e, 0., 0.)) * 1.6) + .5 * vn((Q + vec3(e, 0., 0.)) * 4.3), vn((Q + vec3(0., e, 0.)) * 1.6) + .5 * vn((Q + vec3(0., e, 0.)) * 4.3), vn((Q + vec3(0., 0., e)) * 1.6) + .5 * vn((Q + vec3(0., 0., e)) * 4.3)) - a0) / e * .42; alb *= K == 0 ? .62 + .5 * a0 : K == 1 ? .72 + .36 * a0 : 1.; if (K == 1 && vn(Q * 9.) > .74) alb *= 1.35; }
      g -= n * dot(g, n); n = normalize(n - g * rough * mix(1., .25, uToon)); vec3 nv = normalize((n / sc) * M);      // back to the picture: rows of M are the piece's axes
      float rim = smoothstep(.05, .0, ed * length(rd * sc)), nl = max(dot(nv, L), 0.), up = nv.y * .5 + .5; alb = mix(alb, alb * 1.5 + .03, rim * (K < 2 ? .55 : .2)); if (uToon > 0.) nl = mix(nl, smoothstep(.28, .34, nl) * .55 + smoothstep(.68, .74, nl) * .45, uToon);
      if (K > 4) {      // ice: the light of the back faces shows through the front ones, white broken edges, frost inside
        vec3 nb = normalize((pl[ib].xyz / sc) * M), nf = normalize((pl[id].xyz / sc) * M), H2 = normalize(L + vec3(0., 0., 1.)), R = reflect(vec3(0., 0., -1.), nv), Pm = ro + rd * mix(tn, tf, .45); float th = (tf - tn) * length(rd * sc), f = .035 + .9 * pow(1. - clamp(nf.z, 0., 1.), 4.), r1 = smoothstep(.055, .0, ed * length(rd * sc)), r2 = smoothstep(.05, .0, eb * length(rd * sc)), lb = dot(-nb, L) * .5 + .5, s2 = smoothstep(-.35, .8, R.y), fz = vn(Pm * 4.6 + M0.w * 31.) * .6 + vn(Pm * 13. + M0.w * 7.) * .4;
        if (uToon > 0.) lb = mix(lb, floor(lb * 3.99) / 3., uToon); float cl = clamp(uClr, 0., 1.), root = K == 6 ? smoothstep(.1, -.95, P.x) : 0., fr = smoothstep(.50 + .22 * cl - root * .25, .82, fz) * (1.1 - cl * .5); vec3 b0 = lin(Cc.rgb), deep = b0 * b0 * .8, c = mix(mix(b0, deep, min(1., th * .55)) * (.30 + 1.15 * lb * lb), b0 * 1.1, .2 + .3 * max(dot(nf, L), 0.)) * (.55 * uSun.x * uSc + .55 * uL.w * uKc + (uPn > 0 ? lamps(nf) * .8 / max(uK, .1) : vec3(0.))); c = mix(c, vec3(.86, .94, 1.) * (.45 * uSun.x * uSc + .5 * uL.w * uKc), clamp(fr * .8 + r1 * .75 + r2 * .28, 0., 1.)); c = mix(c, mix(b0 * .5, vec3(.92, .97, 1.), s2 * s2) * uSun.x * uSc, f * .8);
        float sp2 = pow(max(dot(nv, H2), 0.), 90.) * 3.4 + pow(max(dot(nf, H2), 0.), 18.) * .22 + pow(max(dot(-nb, normalize(vec3(-L.xy, L.z))), 0.), 30.) * .35; float a = clamp((K == 7 ? .10 : .42) * (1.35 - cl * .7) + fr * (K == 7 ? .3 : .5) + r1 * .6 + r2 * .18 + f * .6 + th * (K == 7 ? .03 : .22) * (1.2 - cl) + (1. - lb) * (K == 7 ? .04 : .10), 0., .97); sume += vec3(.95, .98, 1.) * uKc * sp2 * uS.z * uL.w; if (Cc.w > .01) sume += heat(Cc.w * (.30 + .30 * lb + .35 * r1 + .25 * fz)); sh += a; sumc += c * a; be += (nf.xy * .55 + nb.xy * .35); continue; }
      vec3 H = normalize(L + vec3(0., 0., 1.)), c; float sp = pow(max(dot(nv, H), 0.), K == 4 ? 46. : K == 3 ? 120. : 14.); 
      if (K == 3) { float f = .05 + .8 * pow(1. - abs(nv.z), 3.); c = mix(alb * .5, vec3(.75, .9, 1.) * uSun.x, .5) * f + vec3(1.) * rim * .35; sume += vec3(1., .98, .94) * sp * 5. * uS.z * uL.w; sh += clamp(f + rim * .4 + .10, 0., .9); be += nv.xy * .8; }
      else if (K == 4) { float sc2 = vn(vec3(P.x * 5., P.y * 70., M0.w * 40.)); alb *= .55 + .5 * sc2 + .35 * smoothstep(.62, .8, vn(Q * 2.)); vec3 R = reflect(vec3(0., 0., -1.), nv); float s2 = smoothstep(-.3, .7, R.y); c = alb * ((.12 + .16 * up * uSun.x) * uSc + .75 * nl * uL.w * uKc) + mix(alb * .15, vec3(.8, .9, 1.) * uSc, s2 * s2) * (.10 + .22 * sc2) * uS.z * uSun.x; sume += vec3(1.) * sp * 2.2 * uS.z * uL.w; sh += 1.; }
      else { c = alb * (nl * 1.25 * uL.w * vec3(1.04, 1., .95) * uKc + (.16 + .34 * up) * uSun.x * vec3(.92, .97, 1.08) * mix(uGc, uSc, up)) + sp * .10 * uS.z * uL.w; sh += 1.; }
      if (uPn > 0) c += (K == 3 ? alb * .2 : alb) * lamps(nv) / max(uK, .1);
      if (Cc.w > .01) { float v = vn(Q * 2.2) * .65 + vn(Q * 6.) * .35, ht = Cc.w * smoothstep(.62, .30, v) + Cc.w * .28; sume += heat(ht); c *= .35; }
      sumc += c; } else { sh += sh / max(cov - 1., 1.); sumc += sumc / max(cov - 1., 1.); sume += sume / max(cov - 1., 1.); be += be / max(cov - 1., 1.); } }
  if (cov < .5) discard; float cv = cov / float(N), o = M2.w * cv; if (K == 6 && Ff.z < 1e8) o *= smoothstep(0., .10 + .06 * vn(vec3(q.x * 26., M0.w * 40., 0.)), Ff.w < -.5 ? (vY - Ff.z) / A.z : (Ff.z - vY) / A.z); vec3 c = sumc / cov * uK, e = sume / cov; if (K > 4) c /= max(sh / cov, .01); float al = sh / cov; c = mix(c, uHaze, M1.w); o0 = vec4(c * o * (K > 4 ? al : 1.), o * al); o1 = vec4(e * o, o * al); if (K == 3 || K > 4) o2 = vec4(be / cov * uS.w, 0., 1.) * o; else o2 = vec4(0., 0., 0., o); }`;
// A shockwave: a thin front of pressed air. It bends what is behind it, the air right after it may turn white, and it can glow.
const PS = `#version 300 es
precision highp float;
in vec2 q; in float vY, vG; flat in vec4 B, C, D, E, Ff; flat in vec2 rt; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; layout(location=2) out vec4 o2; uniform vec3 uF[3], uHaze; uniform vec4 uP; uniform vec2 uSun; uniform vec4 uL; uniform float uToon, uK;      // uP = width, white air, bend
${MU}
vec3 lin(vec3 c) { return pow(max(c, 0.), vec3(2.2)); }
float hs(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hs(i), hs(i + vec2(1, 0)), f.x), mix(hs(i + vec2(0, 1)), hs(i + 1.), f.x), f.y); }
vec3 heat(float t) { vec3 c = mix(lin(uF[2]), lin(uF[1]), smoothstep(.04, .45, t)); c = mix(c, lin(uF[0]), smoothstep(.45, 1.1, t)); return c * 6. * pow(max(t, 0.), 1.5); }
void main() {
  if (vY > Ff.z) discard; float l = length(q); vec2 d = q / max(l, 1e-4); float w = uP.x, sd = Ff.x * 90., n = vn(d * 2.6 + sd) * .6 + vn(d * 7. + sd) * .4, r0 = .93 + (n - .5) * mix(.055, .022, clamp(D.x, 0., 1.)) * (1. - uToon * .7), x = (r0 - l) / w; if (x < -.6 || l < .001) discard;
  float px = fwidth(l) * 1.5 / w, front = smoothstep(-px - .03, px + .03, x), tail = exp(-max(x, 0.) * 3.2), body = front * tail, neg = front * exp(-pow((x - 1.35) / .55, 2.)) * .35, o = C.a * (Ff.z < 1e8 ? 1. - smoothstep(-.09, 0., vG) : 1.), str = .72 + .56 * vn(d * 3.4 + sd + 9.);
  vec2 dv = vec2(d.x * rt.x - d.y * rt.y, d.x * rt.y + d.y * rt.x) * vec2(1., B.x > .8 ? 1. : B.x * 1.3); float b = (body - neg) * uP.z * str * smoothstep(0., .25, l);
  vec2 qa = vec2(q.x, q.y * max(B.x, 1.)); float cl = vn(qa * 5. + sd) * .45 + vn(qa * 12. + sd) * .30 + vn(qa * 27. + sd) * .25; cl = smoothstep(.18, .85, cl); float air = front * exp(-pow((x - .35) / .42, 2.)) * uP.y * (.40 + .75 * cl) * (.6 + .4 * str); air = clamp(mix(air, smoothstep(.28, .34, air) * .7, uToon), 0., .92) * o;
  float rm = exp(-pow((x - .05) / (.055 + px), 2.)) * (.88 + .16 * str); float st = vn(vec2(atan(q.y, q.x) * 26., l * 5. + sd)); vec3 c = lin(C.rgb) * (.55 * uSun.x * uSc + .45 * uL.w * uKc) * uK; c = mix(c, uHaze, Ff.y); float dk = body * .10 * min(uP.z, 1.) * o;
  o0 = vec4(c * air, max(air, dk * (1. - air) + air)); o1 = vec4((heat(D.x * rm) + heat(D.x * .46 * body * (.45 + .9 * st))) * o, air); o2 = vec4(dv.x * b, -dv.y * b, 0., 1.) * min(1., (body + neg) * 3.) * o; }`;
const ONE = new Set(["ring", "crack", "split", "glass", "dry", "frost", "flake"]);      // kinds with one picture per seed
const FULL = `#version 300 es
out vec2 uv; void main() { vec2 p = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.); uv = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }`;
const FB = `#version 300 es
precision highp float; in vec2 uv; uniform sampler2D s; out vec4 o; void main() { vec3 c = texture(s, uv).rgb; o = vec4(min(c, vec3(12.)) * smoothstep(.10, 1.2, max(c.r, max(c.g, c.b))), 1.); }`;
const FC = `#version 300 es
precision highp float; in vec2 uv; uniform sampler2D s0, s1, gl, s2, bg, mk; uniform sampler2D wp; uniform float uGlow, uWat, uPx, uPaint, uMk, uWr; uniform vec3 uLo; out vec4 o;
vec3 cub(vec2 u, float l) { vec2 r = vec2(textureSize(gl, int(l))), x = u * r - .5, f = fract(x); x -= f; vec2 w0 = (1. - f) * (1. - f) * (1. - f) / 6., w1 = (4. - 6. * f * f + 3. * f * f * f) / 6., w3 = f * f * f / 6., w2 = 1. - w0 - w1 - w3, g0 = w0 + w1, g1 = w2 + w3, a = (x - .5 + w1 / g0) / r, b = (x + 1.5 + w3 / g1) / r;
  return (textureLod(gl, a, l).rgb * g0.x + textureLod(gl, vec2(b.x, a.y), l).rgb * g1.x) * g0.y + (textureLod(gl, vec2(a.x, b.y), l).rgb * g0.x + textureLod(gl, b, l).rgb * g1.x) * g1.y; }
vec3 film(vec3 c) { float m = max(c.r, max(c.g, c.b)); vec3 t = c / (1. + m * .62); t = mix(t, vec3(m / (1. + m * .62)), smoothstep(3., 16., m) * .6); c = t * 1.42; return pow(clamp((c * (2.35 * c + .012)) / (c * (2.2 * c + .60) + .115), 0., 1.), vec3(1. / 2.2)); }
void main() { vec4 S = texture(s0, uv); vec3 E = texture(s1, uv).rgb, G = vec3(0.); if (uGlow > 0.) for (int i = 1; i < 7; i++) G += cub(uv, float(i)) * .05;
  if (uPaint > 0.) {      // painted light: all the fire of an effect together gets a few clean steps, like cut paper; the glow round it stays soft
    float m = max(E.r, max(E.g, E.b)), t = m / (m + .8), w = clamp(fwidth(t) * .75, .004, .09), b = 0.; const vec4 A = vec4(.055, .26, .50, .74), V = vec4(.26, .25, .23, .14); for (int i = 0; i < 4; i++) b += V[i] * smoothstep(A[i] - w, A[i] + w, t); t = mix(t, mix(b, t, .12), uPaint); if (m > 1e-4) E *= .8 * t / max(1. - min(t, .97), .03) / m; }
  E += G * uGlow;
  vec3 e = film(E), c = S.a > .002 ? pow(clamp(S.rgb / S.a, 0., 1.), vec3(1. / 2.2)) * S.a : S.rgb; float m = max(e.r, max(e.g, e.b));
  if (uWr > 0. && S.a > .004) {      // finishing: never pure black or white, and the light of the scene bleeds softly over the edges, like in a photograph
    c = S.a * uLo + c * (1. - max(uLo.r, max(uLo.g, uLo.b)) - .035 * uWr); vec2 rr = vec2(textureSize(s0, 0)); rr = vec2(rr.y / rr.x, 1.) * .024; float ab = 0.; for (int i = 0; i < 14; i++) { float an = float(i) * 2.4, q = sqrt((float(i) + .7) / 14.); ab += min(texture(s0, uv + vec2(cos(an), sin(an)) * rr * q).a, 1.); } ab /= 14.; vec3 b = textureLod(wp, uv, 4.6).rgb; float ed = clamp((S.a - ab) * 1.25, 0., 1.); ed = ed * ed * (3. - 2. * ed) * uWr; c += b * ed * .42 * (S.a - c * .8); }
  // the fire covers what is behind it as far as it is bright: it reads on a dark night and on a white sky
  float n = (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5) / 200.; e += n * step(.004, m); o = vec4(c * (1. - m) + e, 1. - (1. - S.a) * (1. - m * .96));
  if (uWat > .5) { vec4 W = texture(s2, uv); if (W.a > .003) { vec2 z = vec2(textureSize(s2, 0)), d = -W.xy * uPx * vec2(z.y / z.x, 1.); vec2 v = clamp(uv + d, .001, .999); vec3 b = vec3(texture(bg, uv + (v - uv) * .96).r, texture(bg, v).g, texture(bg, uv + (v - uv) * 1.04).b); float k = min(W.a, 1.) * (1. - o.a); o = vec4(o.rgb + b * k, o.a + k); } } if (uMk > .5) o *= texture(mk, uv).a; }`;
interface Tex { a: WebGLTexture; b: WebGLTexture }
interface Buf { fb: WebGLFramebuffer; s0: WebGLTexture; s1: WebGLTexture; s2: WebGLTexture | null; fw: WebGLFramebuffer | null; bg: WebGLTexture | null; hdr: boolean; gfb: WebGLFramebuffer; g: WebGLTexture; w: number; h: number }
const IMG = new Map<string, Promise<ImageBitmap[]>>();      // the pictures are read once for the whole app
const load = (kind: string) => { let p = IMG.get(kind); if (!p) IMG.set(kind, (p = Promise.all((ONE.has(kind) ? ["1_a", "2_a"] : ["1_a", "2_a", "1_b", "2_b"]).map(async (q) => { const r = await fetch(`./vfx/${kind}${q}.webp`); if (!r.ok) throw new Error("effect map " + kind + q); return createImageBitmap(await r.blob(), { premultiplyAlpha: "none", colorSpaceConversion: "none" }); })))); return p; };
export class RealGL {
  private P = new Map<string, { p: WebGLProgram; L: Record<string, WebGLUniformLocation | null> }>(); private T = new Map<string, Tex>(); private busy = new Map<string, Promise<void>>(); private buf: Buf | null = null; private vao: WebGLVertexArrayObject; private vb: WebGLBuffer; private none: WebGLVertexArrayObject; private dead = false;
  constructor(private gl: WebGL2RenderingContext, private ready: () => void) {
    this.vao = gl.createVertexArray()!; this.vb = gl.createBuffer()!; this.none = gl.createVertexArray()!; gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.vb); for (let i = 0; i < 6; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, REAL * 4, i * 16); gl.vertexAttribDivisor(i, 1); }
  }
  get waiting() { return this.busy.size; }
  async idle() { while (this.busy.size) await Promise.all([...this.busy.values()]); }
  private prog(vs: string, fs: string, us: string[]) {
    let q = this.P.get(fs); if (q) return q; const gl = this.gl, c = (t: number, s: string) => { const x = gl.createShader(t)!; gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x) || "effect shader"); return x; };
    const p = gl.createProgram()!; gl.attachShader(p, c(gl.VERTEX_SHADER, vs)); gl.attachShader(p, c(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || "effect link"); q = { p, L: Object.fromEntries([...us, "uKc", "uSc", "uGc", "uPl", "uPc", "uPn"].map((u) => [u, gl.getUniformLocation(p, u)])) }; this.P.set(fs, q); return q;
  }
  // the maps of a kind; null = still loading (the picture is drawn again when they are there)
  private tex(kind: string): Tex | null {
    const t = this.T.get(kind); if (t) return t; if (!KINDS.includes(kind) || this.busy.has(kind)) return null;
    this.busy.set(kind, load(kind).then((im) => { if (this.dead) return; const gl = this.gl, mk = (l: ImageBitmap[]) => { const x = gl.createTexture()!; gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, x); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 5, gl.RGBA8, l[0].width, l[0].height, l.length); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); l.forEach((b, i) => gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, b.width, b.height, 1, gl.RGBA, gl.UNSIGNED_BYTE, b)); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, k, v); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); return x; }; this.T.set(kind, { a: mk(im.slice(0, 2)), b: im.length > 2 ? mk(im.slice(2)) : mk(im.slice(0, 1)) }); })
      .catch((e) => { console.error(e); IMG.delete(kind); }).finally(() => { this.busy.delete(kind); if (!this.dead) this.ready(); })); return null;
  }
  private target(w: number, h: number): Buf {
    const gl = this.gl, o = this.buf; if (o && o.w === w && o.h === h) return o; if (o) this.drop(o);
    const t = (W: number, H: number, l: number) => { const x = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, x); gl.texStorage2D(gl.TEXTURE_2D, l, gl.RGBA16F, W, H); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, l > 1 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return x; };
    gl.activeTexture(gl.TEXTURE0); const s0 = t(w, h, 1), s1 = t(w, h, 1), gw = Math.max(64, w >> 1), gh = Math.max(64, h >> 1), g = t(gw, gh, 7), fb = gl.createFramebuffer()!, gfb = gl.createFramebuffer()!; gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, s0, 0); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, s1, 0); gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]); gl.bindFramebuffer(gl.FRAMEBUFFER, gfb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, g, 0);
    return (this.buf = { fb, s0, s1, s2: null, fw: null, bg: null, hdr: false, gfb, g, w, h });
  }
  // water: a third picture (how far it bends what is behind it) and a copy of the scene so far
  private wet(T: Buf, back: WebGLFramebuffer | null, W: number, H: number, hdr: boolean) {
    const gl = this.gl, t = (w: number, h: number, f: number) => { const x = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, x); gl.texStorage2D(gl.TEXTURE_2D, 1, f, w, h); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return x; };
    gl.activeTexture(gl.TEXTURE0); if (!T.fw) { T.s2 = t(T.w, T.h, gl.RGBA16F); T.fw = gl.createFramebuffer()!; gl.bindFramebuffer(gl.FRAMEBUFFER, T.fw); [T.s0, T.s1, T.s2].forEach((x, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, x, 0)); }
    const z = this.bz; if (!T.bg || T.hdr !== hdr || !z || z[0] !== W || z[1] !== H) { if (T.bg) gl.deleteTexture(T.bg); T.bg = t(W, H, hdr ? gl.RGBA16F : gl.RGB8); T.hdr = hdr; this.bz = [W, H]; }      // RGB: the screen has no alpha channel
    gl.bindFramebuffer(gl.FRAMEBUFFER, back); gl.bindTexture(gl.TEXTURE_2D, T.bg); gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, W, H);
  }
  private bz: number[] | null = null;
  // a soft picture of what is behind the effect (for the light over its edges)
  private bh: { t: WebGLTexture; W: number; H: number; hdr: boolean } | null = null;
  private behind(back: WebGLFramebuffer | null, W: number, H: number, hdr: boolean) {
    const gl = this.gl; let b = this.bh; gl.activeTexture(gl.TEXTURE8); if (!b || b.W !== W || b.H !== H || b.hdr !== hdr) { if (b) gl.deleteTexture(b.t); const t = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, Math.max(1, Math.min(7, Math.floor(Math.log2(Math.max(W, H))) + 1)), hdr ? gl.RGBA16F : gl.RGB8, W, H); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); this.bh = b = { t, W, H, hdr }; }
    gl.bindTexture(gl.TEXTURE_2D, b.t); gl.bindFramebuffer(gl.FRAMEBUFFER, back); gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, W, H); gl.generateMipmap(gl.TEXTURE_2D); gl.activeTexture(gl.TEXTURE0);
  }
  // the layers of one effect together, onto whatever is being painted now
  draw(L: { r: RealFx; glob: number; env?: FxEnv }[], W: number, H: number, view: { x: number; y: number; k: number }, haze: number[], hdr = false, mask: WebGLTexture | null = null): number {
    const gl = this.gl, back = gl.getParameter(gl.FRAMEBUFFER_BINDING) as WebGLFramebuffer | null, sc = Math.min(1, 1600 / Math.max(W, H)), w = Math.max(2, Math.round(W * sc)), h = Math.max(2, Math.round(H * sc)), T = this.target(w, h); let calls = 0, glow = 0; const wet = L.some((q) => q.r.water); if (wet) this.wet(T, back, W, H, hdr);
    gl.bindFramebuffer(gl.FRAMEBUFFER, wet ? T.fw : T.fb); if (wet) gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1, gl.COLOR_ATTACHMENT2]); gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const prep = (q: { p: WebGLProgram; L: Record<string, WebGLUniformLocation | null> }) => { gl.useProgram(q.p); gl.uniform3f(q.L.uView, view.k * sc, view.x, view.y); gl.uniform2f(q.L.uSize, w, h); gl.uniform1i(q.L.uA, 0); gl.uniform1i(q.L.uB, 1); gl.uniform3f(q.L.uHaze, haze[0] ** 2.2, haze[1] ** 2.2, haze[2] ** 2.2); };
    let EV: FxEnv = PLAIN; const lights = (q: { L: Record<string, WebGLUniformLocation | null> }) => { gl.uniform3fv(q.L.uKc, EV.key); gl.uniform3fv(q.L.uSc, EV.sky); gl.uniform3fv(q.L.uGc, EV.gnd); const N = Math.min(4, EV.L.length); gl.uniform1i(q.L.uPn, N); if (N) { gl.uniform4fv(q.L.uPl, EV.L.slice(0, N).flatMap((l) => [l.x, l.y, l.r, l.I])); gl.uniform3fv(q.L.uPc, EV.L.slice(0, N).flatMap((l) => l.col)); } };
    const fire = this.prog(VS, FS, ["uView", "uSize", "uA", "uB", "uF", "uHaze", "uL", "uSun", "uDot", "uLoop", "uToon", "uK", "uBody"]); gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.vb); let on: typeof fire | null = null;
    for (const { r, glob, env } of L) { EV = env ?? PLAIN;
      if (r.kind === "bolt") {      // light only, the brighter one wins
        const z = this.prog(VB, BS, ["uView", "uSize", "uF", "uToon"]); prep(z); on = z; gl.drawBuffers(wet ? [gl.NONE, gl.COLOR_ATTACHMENT1, gl.NONE] : [gl.NONE, gl.COLOR_ATTACHMENT1]); gl.uniform3fv(z.L.uF, r.fire.flat()); gl.uniform1f(z.L.uToon, r.toon); gl.blendEquation(gl.MAX);
        lights(z); gl.bufferData(gl.ARRAY_BUFFER, r.data.subarray(0, r.n * REAL), gl.STREAM_DRAW); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, r.n); gl.blendEquation(gl.FUNC_ADD); gl.drawBuffers(wet ? [gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1, gl.COLOR_ATTACHMENT2] : [gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]); calls++; glow = Math.max(glow, r.glow); continue; }
      if (r.plant) { const z = this.prog(VP, PP, ["uView", "uSize", "uHaze", "uL", "uSun", "uToon", "uK"]), a = (r.ldir * Math.PI) / 180; prep(z); on = z; gl.uniform4f(z.L.uL, Math.cos(a) * 0.86, Math.sin(a) * 0.86, 0.5, r.sun); gl.uniform2f(z.L.uSun, r.amb, 1); gl.uniform1f(z.L.uToon, r.toon); gl.uniform1f(z.L.uK, glob); if (wet) gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1, gl.COLOR_ATTACHMENT2]); lights(z); gl.bufferData(gl.ARRAY_BUFFER, r.data.subarray(0, r.n * REAL), gl.STREAM_DRAW); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, r.n); calls++; continue; }
      if (r.solid || r.wave || r.slash) {
        if (r.kind === "flake") { const t = this.tex("flake"); if (!t) continue; gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t.a); }
        const z = r.sheet ? this.prog(VD, LS, ["uView", "uSize", "uA", "uF", "uHaze", "uL", "uS", "uSun", "uKind", "uToon", "uK"]) : r.slash ? this.prog(VS, XS, ["uView", "uSize", "uF", "uHaze", "uL", "uP", "uSun", "uToon", "uK"]) : r.solid ? this.prog(VD, DS, ["uView", "uSize", "uF", "uHaze", "uL", "uS", "uSun", "uKind", "uToon", "uK", "uClr"]) : this.prog(VS, PS, ["uView", "uSize", "uF", "uHaze", "uL", "uP", "uSun", "uToon", "uK"]), a = (r.ldir * Math.PI) / 180; prep(z); on = z; if (wet) gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1, gl.COLOR_ATTACHMENT2]);
        gl.uniform3fv(z.L.uF, r.fire.flat()); gl.uniform4f(z.L.uL, Math.cos(a) * 0.86, Math.sin(a) * 0.86, 0.5, r.sun); gl.uniform2f(z.L.uSun, r.amb, r.firel); gl.uniform1f(z.L.uToon, r.toon); gl.uniform1f(z.L.uK, glob); if (r.solid) { gl.uniform4f(z.L.uS, r.solid.chip, r.solid.long, r.solid.shine, r.solid.bend); gl.uniform1f(z.L.uKind, (r.sheet ? ["leaf", "maple", "petal", "feather", "seed", "bfly", "flake"] : ["rock", "brick", "wood", "shard", "metal", "ice", "spike", "iceb"]).indexOf(r.kind)); if (!r.sheet) gl.uniform1f(z.L.uClr, r.solid.clear); } else if (r.slash) gl.uniform4f(z.L.uP, r.slash.arc, r.slash.wide, r.slash.streaks, r.slash.bend); else gl.uniform4f(z.L.uP, r.wave!.wide, r.wave!.air, r.wave!.bend, 0);
        lights(z); gl.bufferData(gl.ARRAY_BUFFER, r.data.subarray(0, r.n * REAL), gl.STREAM_DRAW); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, r.n); calls++; glow = Math.max(glow, r.glow); continue; }
      const ck = r.crack, wa = r.water, q = r.kind === "frost" ? this.prog(VS, RS, ["uView", "uSize", "uA", "uF", "uHaze", "uL", "uW", "uC", "uSun", "uToon", "uK"]) : ck ? this.prog(VS, CS, ["uView", "uSize", "uA", "uF", "uHaze", "uL", "uW", "uC", "uSun", "uGlass", "uToon", "uK"]) : wa ? this.prog(VS, WS, ["uView", "uSize", "uA", "uB", "uHaze", "uL", "uSun", "uDot", "uRing", "uToon", "uK", "uW"]) : fire; if (on !== q) { prep(q); on = q; if (wet) gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1, wa ? gl.COLOR_ATTACHMENT2 : gl.NONE]); }
      const dot = r.kind === "dot" || r.kind === "drop", t = dot ? null : this.tex(r.kind); if (!dot && !t) continue; if (t) { gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t.b); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t.a); }
      const a = (r.ldir * Math.PI) / 180; gl.uniform4f(q.L.uL, Math.cos(a) * 0.86, Math.sin(a) * 0.86, 0.5, r.sun); gl.uniform2f(q.L.uSun, r.amb, r.firel); gl.uniform1f(q.L.uDot, dot ? 1 : 0); if (wa) { gl.uniform4f(q.L.uW, wa.clear, wa.foam, wa.bend, wa.shine); gl.uniform1f(q.L.uRing, r.kind === "ring" ? 1 : r.kind === "splat" ? -1 : 0); } if (ck) { gl.uniform4f(q.L.uC, ck.wide, ck.deep, ck.plate, 1); gl.uniform1f(q.L.uGlass, r.kind === "glass" ? 1 : 0); if (!wa) gl.uniform4f(q.L.uW, 0, 0, 0, 1); } if (!wa) gl.uniform1f(q.L.uLoop, r.kind === "flame" ? 1 : 0); gl.uniform1f(q.L.uToon, r.toon); gl.uniform1f(q.L.uK, glob); if (!wa) gl.uniform1f(q.L.uBody, r.kind === "boom" ? 0.8 : r.kind === "smoke" ? 0.45 : 0); if (!wa) gl.uniform3fv(q.L.uF, r.fire.flat());
      lights(q); gl.bufferData(gl.ARRAY_BUFFER, r.data.subarray(0, r.n * REAL), gl.STREAM_DRAW); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, r.n); calls++; glow = Math.max(glow, r.glow);
    }
    gl.bindVertexArray(this.none); gl.disable(gl.BLEND); gl.activeTexture(gl.TEXTURE0);
    if (glow > 0) { const b = this.prog(FULL, FB, ["s"]); gl.useProgram(b.p); gl.bindFramebuffer(gl.FRAMEBUFFER, T.gfb); gl.viewport(0, 0, Math.max(64, w >> 1), Math.max(64, h >> 1)); gl.bindTexture(gl.TEXTURE_2D, T.s1); gl.uniform1i(b.L.s, 0); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindTexture(gl.TEXTURE_2D, T.g); gl.generateMipmap(gl.TEXTURE_2D); calls++; }
    const c = this.prog(FULL, FC, ["s0", "s1", "gl", "s2", "bg", "uGlow", "uWat", "uPx", "uPaint", "uMk", "mk", "uWr", "wp", "uLo"]); if (mask) { gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, mask); } let paint = 0; for (const q of L) if (q.r.kind !== "dot") paint = Math.max(paint, q.env?.paint ?? 0); gl.useProgram(c.p); gl.bindFramebuffer(gl.FRAMEBUFFER, back); gl.viewport(0, 0, W, H); [T.s0, T.s1, T.g].forEach((x, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, x); }); gl.uniform1i(c.L.s0, 0); gl.uniform1i(c.L.s1, 1); gl.uniform1i(c.L.gl, 2); gl.uniform1f(c.L.uGlow, glow); gl.uniform1f(c.L.uPaint, paint); gl.uniform1i(c.L.mk, 7); gl.uniform1f(c.L.uMk, mask ? 1 : 0); { const E = L.find((q) => q.r.kind !== "dot" && q.env && q.env.wrap > 0)?.env; if (E) this.behind(back, W, H, hdr); gl.uniform1f(c.L.uWr, E?.wrap ?? 0); gl.uniform3f(c.L.uLo, E?.lo[0] ?? 0, E?.lo[1] ?? 0, E?.lo[2] ?? 0); gl.uniform1i(c.L.wp, 8); } gl.uniform1i(c.L.s2, 5); gl.uniform1i(c.L.bg, 6); gl.uniform1f(c.L.uWat, wet ? 1 : 0); gl.uniform1f(c.L.uPx, 0.028); if (wet) { gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, T.s2); gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, T.bg); }
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.activeTexture(gl.TEXTURE0); return calls + 1;
  }
  private drop(o: Buf) { const gl = this.gl; for (const x of [o.s0, o.s1, o.g, o.s2, o.bg]) if (x) gl.deleteTexture(x); if (o.fw) gl.deleteFramebuffer(o.fw); gl.deleteFramebuffer(o.fb); gl.deleteFramebuffer(o.gfb); }
  dispose() { this.dead = true; if (this.buf) this.drop(this.buf); this.buf = null; if (this.bh) this.gl.deleteTexture(this.bh.t); this.bh = null; for (const t of this.T.values()) { this.gl.deleteTexture(t.a); this.gl.deleteTexture(t.b); } this.T.clear(); }
}
