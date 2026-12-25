// The second VFX system (F1): "shader drawings". Every particle is a square on which a small shader draws a whole effect live - a puff of
// lit lobes, a licking flame, a fire ball with a crust, a shock ring, a water crown, lightning, a magic circle - from its age, its own
// seed, five colours and six shape sliders. One program per kind, built the first time it is used.
// A kind sets D (distance inside its edge, in half-sizes; > 0 = inside), C (its colour), M (how opaque), G (light round it).
const VS = `#version 300 es
precision highp float;
layout(location=0) in vec2 aP; layout(location=1) in vec4 aM; layout(location=2) in vec2 aL; layout(location=3) in vec4 aC;
uniform vec3 uView; uniform vec2 uSize; out vec2 vQ; flat out vec4 vA; flat out float vO; flat out float vPx; flat out float vHs; flat out float vH; out float vY;
const vec2 Q[6] = vec2[6](vec2(-1.,-1.), vec2(1.,-1.), vec2(-1.,1.), vec2(1.,-1.), vec2(1.,1.), vec2(-1.,1.));
void main() { vec2 q = Q[gl_VertexID] * 1.4, w = aP + aM.xy * q.x * .5 + aM.zw * q.y * .5; vQ = vec2(q.x, -q.y); vA = vec4(aC.rgb, aL.x); vO = aL.y; vH = aC.a; vY = w.y;
  vHs = max(length(aM.xy), length(aM.zw)) * .5; vPx = 1. / max(vHs * uView.x, .5); vec2 s = (w - uView.yz) * uView.x + uSize * .5; gl_Position = vec4(s.x / uSize.x * 2. - 1., 1. - s.y / uSize.y * 2., 0., 1.); }`;
const HEAD = `#version 300 es
precision highp float;
in vec2 vQ; flat in vec4 vA; flat in float vO; flat in float vPx; flat in float vHs; flat in float vH; in float vY;
uniform float K[6]; uniform vec3 uC0, uC1, uC2, uC3, uC4, uHaze; uniform float uBlend, uHalo, uLine, uAddK, uGlob, uClip, uClipY, uSoft, uTwos, uTime, uHold, uSp; uniform int uPass; out vec4 o;
#define K1 K[0]
#define K2 K[1]
#define K3 K[2]
#define K4 K[3]
#define K5 K[4]
#define K6 K[5]
#define TAU 6.2831853
#define ss smoothstep
float D = -1., M = 1., G = 0., PX = 0., THIN = 0.; vec3 C = vec3(1.);
float h1(float p) { p = fract(p * .1031); p *= p + 33.33; p *= p + p; return fract(p); }
float h2(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float n1(float x) { float i = floor(x), f = x - i; return mix(h1(i), h1(i + 1.), f); }      // straight pieces: jagged lines
float vn(vec2 p) { vec2 i = floor(p), f = p - i; f = f * f * (3. - 2. * f); return mix(mix(h2(i), h2(i + vec2(1., 0.)), f.x), mix(h2(i + vec2(0., 1.)), h2(i + 1.), f.x), f.y); }
float fbm(vec2 p) { float s = 0., a = .5; for (int i = 0; i < 4; i++) { s += a * vn(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.3; a *= .5; } return s / .9375; }
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
float smin(float a, float b, float k) { float h = clamp(.5 + .5 * (b - a) / k, 0., 1.); return mix(b, a, h) - k * h * (1. - h); }
float smax(float a, float b, float k) { return -smin(-a, -b, k); }
float cap(vec2 p, vec2 a, vec2 b, float ra, float rb) { vec2 d = b - a; float h = clamp(dot(p - a, d) / max(dot(d, d), 1e-6), 0., 1.); return mix(ra, rb, h) - length(p - a - d * h); }      // a rod, thick ra .. rb
float eo(float x) { x = 1. - clamp(x, 0., 1.); return 1. - x * x * x; }
// the five colours as bands: v = 1 the first (lightest / hottest) .. 0 the fourth
vec3 pal(float v) { float w = mix(clamp(fwidth(v), .004, clamp(.04 * PX / vPx, .04, .2)), .13, uBlend); vec3 c = mix(uC3, uC2, ss(.25 - w, .25 + w, v)); c = mix(c, uC1, ss(.5 - w, .5 + w, v)); return mix(c, uC0, ss(.75 - w, .75 + w, v)); }
float edge(float d) { return ss(-vPx, vPx, d); }
`;
const TAIL = `
void main() {
  if (uClip > .5 && vY > uClipY) discard;
  float a = vA.x, s = vA.y * 97.3 + 1.7, sec = vA.z, t = (uHold > .5 ? uTime : sec) * uSp;
  if (uTwos > .5) { float q = floor(sec * 12.) / 12.; a *= sec > .001 && uHold < .5 ? q / sec : 1.; t = floor(t * 12.) / 12.; }
  PX = max(vPx, max(length(vec2(dFdx(vQ.x), dFdy(vQ.x))), length(vec2(dFdx(vQ.y), dFdy(vQ.y)))));      // one screen pixel in the drawing's own units, on its squashed side (thin streaks and flat rings stay smooth)
  fx(vQ, clamp(a, 0., 1.), s, t + s);
  float pw = THIN > 0. ? PX : clamp(length(vec2(dFdx(D), dFdy(D))), vPx, PX);
  float L = uLine / max(vHs, 1.), sf = uSoft * .35, A = ss(-pw - sf, pw + sf, D) * M, O = 0.;
  if (uLine > 0. && uPass < 1) O = ss(-pw, pw, D + L) * M;
  if (uPass == 0) A = 0.;
  vec3 c = mix(uC4, C, O > 0. ? A / max(max(A, O), 1e-4) : 1.); A = max(A, O);
  float g = uPass > 0 && uPass < 9 ? 0. : clamp(G, 0., 1.5) * uHalo * ss(1.4, .55, length(vQ));
  if (A < .003 && g < .003) discard;
  c = mix(c * uGlob, uHaze, vH); o = vec4(c * A + mix(uC1, uC2, .3) * g * (1. - A * .7), A * (1. - uAddK)) * vO;
}`;
// lit lobes: many balls in one; the ball on top gives the light. sh = the light side (-1 .. 1)
const LOBES = `
float lobes(vec2 q, float s, float t, float bump, out float lit) {
  float best = -9., wt = 1e-5; lit = 0.; vec3 L = normalize(vec3(-.55, .75, .5));
  for (int i = 0; i < 9; i++) { float f = float(i), an = f * 2.399 + s * 3.7 + (h1(f + s) - .5) * .9 + t * .12 * (h1(f * 3. + s) - .5), rr = i == 0 ? 0. : mix(.12, .36 + .2 * h1(f * 7. + s), bump), r = i == 0 ? mix(.8, .52, bump) : mix(.66, .27 + .19 * h1(f * 5. + s), bump);
    vec2 c = vec2(cos(an), sin(an) * .92) * rr; vec2 e = q - c; float d = r - length(e); best = max(best, d);
    if (d > 0.) { float z = sqrt(r * r - dot(e, e)), hh = z + h1(f * 11. + s) * .2 + c.y * .25, w = exp(hh * 17.); wt += w; lit += w * dot(vec3(e, z) / r, L); } }
  lit /= wt; return best;
}`;
export const KINDS: Record<string, string> = {
  // a cartoon puff; hot = it starts as fire and cools to smoke. In "one mass" mode it is drawn in passes: all outlines, all shadows, all light sides
  puff: LOBES + `
void fx(vec2 q, float a, float s, float t) {
  float l = length(q); q = rot(K6 * 1.6 * (1. - l) * (h1(s) - .3) * (.4 + a)) * q; vec2 w = vec2(fbm(q * 2.4 + s + t * .25), fbm(q * 2.4 + s + 9. - t * .25)) - .5; q += w * K2 * .5;
  float lit; D = lobes(q, s, uHold > .5 ? t : t * .8, K1, lit);
  float e = ss(1. - max(K3, .02), 1., a), nz = fbm(q * 2.1 + s * 3. + 4.); if (e > 0.) D = min(D, (nz + .28 * length(q + vec2(.2, -.25)) - mix(.05, 1.15, e)) * .7);
  float hot = K5 > 0. ? K5 * (1.55 - a * 2.6) : -9., v = lit * .5 + .5;
  if (K5 > 0.) G = max(0., 1. - a * 2.2) * exp(-max(0., -D) * 4.);
  if (uPass == 1) v = v * .86 + .1 + (q.y * .1) - .16 * a;
  float b = mix(.95, .42, K4), w1 = mix(.02, .16, uBlend); C = mix(uC2, uC1, ss(b * .55 - w1 - .06, b * .55 + w1 - .06, v)); C = mix(C, uC0, ss(1. - .3 * (1.2 - K4) - w1, 1. - .3 * (1.2 - K4) + w1, v));
  if (K5 > 0.) { float H = hot + (v - .5) * .7 + (nz - .5) * .9; vec3 sm = mix(uC4, uC3, ss(.55 - w1, .55 + w1, v)); C = mix(sm, pal(clamp(H, 0., 1.)), ss(-.02, .06, H)); }
}`,
  flame: `
void fx(vec2 q, float a, float s, float t) {
  float y = (q.y + 1.) * .5, sp = t * 1.5, yy = max(y, 0.); float x = q.x - (vn(vec2(s * 9., y * 2.1 - sp)) - .5) * K1 * 1.35 * yy - (vn(vec2(s * 5. + 3., y * 5. - sp * 1.8)) - .5) * K1 * .5 * yy - (K5 - .5) * 1.3 * yy * yy;
  float base = sqrt(clamp(y / .24, 0., 1.)), w = (.3 + .42 * K6) * pow(clamp(1. - y, 0., 1.), .72) * mix(base, 1., .12) * step(0., y);
  float n = fbm(vec2(x * 3.4 + s * 7., y * 2. - sp * 1.5)), m = vn(vec2(x * 7. + s, y * 4.2 - sp * 2.6));
  float lick = (n - .5) * mix(.2, 1.15, K2) * (.12 + yy * .75) + (m - .5) * K2 * .22 * yy;
  float tear = K4 * ss(.42, 1., y) * (.62 - n) * 1.1, life = uHold > .5 ? 0. : (1. - ss(0., .14, a)) * .5 + ss(.55, 1., a) * (.25 + n * .6);
  D = w - abs(x) + lick - tear - life - ss(.8, 1.18, y) * .55; D = min(D, y * 1.4 + .02);
  float v = clamp(D / max(w + .1, .12), 0., 1.) * 1.05 + (1. - y) * .32 - .28 + (K3 - .5) * .5 + (n - .5) * .25; C = pal(v);
  G = exp(-length(vec2(q.x * 1.25, q.y + .25)) * 1.9) * (1. - life);
}`,
  blast: LOBES + `
void fx(vec2 q, float a, float s, float t) {
  float l = length(q), g = eo(a * 3.2) * .88 + a * .1; vec2 p = q / max(g, .05); vec2 w = vec2(fbm(p * 1.9 + s - t * .3), fbm(p * 1.9 + s + 13. + t * .3)) - .5; vec2 pw = p + w * (.12 + .5 * K1);
  float lit; D = lobes(pw, s, t * 2., .45 + .55 * K1, lit) * g; float n = fbm(pw * 2.6 + s * 2.), v = lit * .5 + .5, z = ss(-.05, .55, D / max(g, .05));
  float e = ss(1. - max(K4, .02) * .8, 1., a); if (e > 0.) D = min(D, (n + .25 * (1. - l) - mix(.0, 1.05, e)) * .8); if (K6 > 0.) D = min(D, l - K6 * ss(.1, .9, a) * (.95 + w.x));
  // the light side and the folds stay hot longest; a dark crust eats in from the shadow side
  float H = 1.12 - a * (.75 + 1.9 * K3) + (v - .62) * mix(.4, 1.3, K5) + (n - .5) * (.5 + 1.3 * K2) + z * .12, wd = mix(.03, .15, uBlend); vec3 sm = mix(uC4, uC3, ss(.52 - wd, .52 + wd, v)); C = mix(sm, pal(clamp(H, 0., 1.)), ss(.0, .07, H));
  G = exp(-max(l - g * .6, 0.) * 2.6) * max(0., 1.15 - a * 1.9);
}`,
  ring: `
void fx(vec2 q, float a, float s, float t) {
  float l = length(q), an = atan(q.y, q.x); vec2 dr = q / max(l, 1e-4); float k = uHold > .5 ? .72 : 1. - pow(1. - a, 2.6), fade = uHold > .5 ? 1. : pow(1. - a, 1.1);
  float wob = (fbm(dr * 1.8 + s) - .5) * K3 * .55, f = an / TAU * floor(18. + 10. * h1(s)), sp = pow(1. - abs(fract(f) * 2. - 1.), 1.6) * h1(floor(f) + s) * K6 * .4;
  for (int i = 0; i < 2; i++) { if (i == 1 && K4 <= 0.) break; float R = mix(.08, .93, i == 0 ? k : k * mix(.4, .75, K4)) * (1. + wob) * (1. - K6 * .3 + sp), th = (.05 + .42 * K1) * fade * (i == 0 ? 1. : .5) + .004, u = (R - l) / th;
    float d = min(R - l, (l - (R - th)) * mix(1., .6, K5)); d -= K2 * (vn(dr * 4.5 + s * 3.) * .8 + .3) * th * (.25 + a) * ss(.2, 1., u); if (d > D) { D = d; C = pal(1. - u * .95); M = mix(1., pow(clamp(1. - u, 0., 1.), .8) + .15, K5); } G = max(G, exp(-abs(l - R + th * .3) * 9.) * fade * .8); }
  M = min(M, 1.);
}`,
  star: `
float arm(vec2 q, float N, float s, float g, out float re) { float l = length(q), f = atan(q.y, q.x) / TAU * N + s, i = mod(floor(f), N), u = abs(fract(f) * 2. - 1.); float len = mix(1., .42 + .58 * h1(i + s * 7.), K2) * .98, inn = .2 + .3 * K3; re = mix(inn, len, pow(1. - u, mix(1.9, .95, K3))) * g; return (re - l) * .62; }
void fx(vec2 q, float a, float s, float t) {
  float g = eo(a * 3.4) * (1. + a * .06), l = length(q), N = floor(mix(6., 26., K1)), re, r2; q += (vec2(vn(q * 4. + s), vn(q * 4. + s + 9.)) - .5) * K5 * .3;
  D = arm(q, N, floor(s), g, re); float hole = ss(.28, 1., a) * K4 * 1.15; hole *= step(.34, hole); float cut = l - re * hole; D = min(D, cut);
  float v = 1. - l / max(re, .01); C = pal(clamp(v * 1.35 + .12 - a * .25, 0., 1.)); if (K6 > 0.) { float d2 = arm(rot(.4) * q / mix(.4, .72, K6), max(5., N - 3.), floor(s) + 5., g, r2); d2 = min(d2, cut); C = mix(C, uC0, edge(d2)); }
  G = exp(-l * 2.4) * (1. - a);
}`,
  rays: `
void fx(vec2 q, float a, float s, float t) {
  float l = length(q), an = atan(q.y, q.x), N = floor(mix(8., 44., K1)), f = an / TAU * N; D = -1.;
  for (int j = -1; j <= 1; j++) { float i = floor(f) + float(j), id = mod(i, N) + floor(s) + (uHold > .5 && K5 > .5 ? floor(t * 11.) * 7. : 0.), jit = (h1(id) - .5) * .7 * K5, ln = mix(.5, .25 + h1(id * 3.) * .75, K5) * mix(.35, 1.1, K4), dl = h1(id * 5.) * .22 * K5, b = clamp((a - dl) / max(1. - dl, .1), 0., 1.);
    float r0 = mix(K3 * .85, 1., pow(b, .85)), r1; if (uHold > .5) { r0 = K3 * .85 + dl * 1.1; r1 = 1.25; ln = 9.; } else r1 = min(1., mix(K3 * .85, 1.05, eo(b * 1.8))); r0 = max(r0, r1 - ln); float an0 = (i + .5 + jit) / N * TAU, da = an - an0; da = abs(mod(da + 3.14159, TAU) - 3.14159); if (da > 1.2) continue; float lat = sin(da) * l, u = clamp((l - r0) / max(r1 - r0, .01), 0., 1.);
    float w = mix(.008, .07, K2) * pow(u, .85) * (uHold > .5 ? 2.6 : ss(1., .9, u) * 1.25) * (.5 + .7 * h1(id * 9.)); if (K6 > .5 && q.y < -.02) w = 0.; float d = w - lat; d = min(d, min(l - r0, r1 - l) * .6); if (w > .001 && d > D) { D = d; C = pal(clamp(d / w * .8 + .25, 0., 1.)); } }
  G = exp(-l * 3.) * (1. - a) * .5;
}`,
  slash: `
void fx(vec2 q, float a, float s, float t) {
  float hd = eo(a * 2.3), tl = pow(clamp((a - .2) / .8, 0., 1.), 1.4);
  for (int i = 0; i < 2; i++) { if (i == 1 && K6 <= 0.) break; float u, l; vec2 p = q; if (K5 > .5) { u = (p.x + 1.) * .5; l = .9 + p.y + (u - .5) * (u - .5) * .5; } else { float S = mix(1.3, 5.7, K1), th = atan(p.y, p.x); u = .5 - th / S; l = length(p); }
    float w0 = (tl < hd - .01 ? (u - tl) / (hd - tl) : -1.), ro = i == 0 ? .95 : .95 - .1 - .5 * K2, tk = mix(.08, .62, K2) * (i == 0 ? 1. : .16 * K6); if (w0 < 0. || w0 > 1.) { D = max(D, -abs(w0 - .5) * .3); continue; }
    float pr = pow(w0, 1.1) * pow(1. - w0, .32) * 1.75, st = vn(vec2(l * 26. + s, u * 5. + s * 3.)), st2 = vn(vec2(l * 11. + s * 2., u * 2.)), W = tk * pr; float d = min(ro - l, l - (ro - W)); float in01 = clamp((ro - l) / max(W, .01), 0., 1.);
    d -= (K3 * .5 * st * in01 + K4 * st2 * (1. - w0) * .9) * W * .8; if (d > D) { D = d; C = pal(clamp(1. - in01 * 1.15 + (st - .5) * .5 * K3, 0., 1.)); } G = max(G, exp(-abs(l - ro + W * .4) * 7.) * pr * .6 * (1. - a)); }
}`,
  streak: `
void fx(vec2 q, float a, float s, float t) {
  float u = (q.x + 1.) * .5; if (u < 0. || u > 1.) { D = -1.; return; } q.y += (vn(vec2(q.x * 2.4 - t * 3., s)) - .5) * K3 * .7; float w = mix(.5, .16, K1) * pow(u, mix(.5, 1.3, K1)) * pow(1. - u, .3) * 1.5; float n = vn(vec2(q.y * 16. + s, u * 2. - t));
  w *= 1. - ss(.6, 1., a) * .9; D = w - abs(q.y) - K2 * n * w * (1. - u) * 1.8; THIN = 1.; C = pal(clamp(D / max(w, max(.02, PX * 1.5)) * (.7 + .6 * K4) + .35 * ss(w * .7, w * 2.5, PX) + .1 + u * .25, 0., 1.)); G = exp(-length(vec2((q.x - .55) * .9, q.y * 3.)) * 3.);
}`,
  bolt: `
float jx(float y, float sd) { float amp = mix(.12, .75, K1); return ((n1(y * 3.1 + sd) - .5) + (n1(y * 7.3 + sd * 1.7) - .5) * .5 + (n1(y * 16. + sd * 2.3) - .5) * .26 + (n1(y * 34. + sd) - .5) * .1) * amp; }
void fx(vec2 q, float a, float s, float t) {
  float y = (1. - q.y) * .5, fr = floor(t * mix(0., 16., K4)), sd = s * 13. + fr * 3.71, gr = uHold > .5 ? 1.2 : mix(1.2, a * 5., step(.01, K5)), ap = uHold > .5 ? 1. : 1. - ss(.45, 1., a), env = 1. - ss(.86, 1., y), w = mix(.018, .085, K3) * (.35 + .65 * ap) * (1.15 - y * .45) * (.12 + .88 * ss(0., .26, y)) * (gr < 1.02 ? .02 + .98 * ss(0., .22, gr - y) : 1.);
  if (y < -.01 || y > 1.01) { D = -.3; } float cut = min(y + .01, min(1.005, gr) - y) * 2.; float x0 = jx(y, sd) * env, d = min(w - abs(q.x - x0) * .8, cut), ef = ss(1.03, .93, y) * ss(-.03, .09, y) * (gr < 1.02 ? ss(-.01, .16, gr - y) : 1.), gl = exp(-abs(q.x - x0) * 9.) * step(0., cut + .02) * ef; d = min(d, w * (ef * 1.6 - .25) - abs(q.x - x0) * .8); D = d;
  if (K6 > 0.) { float x1 = x0 + (jx(y * 1.4, sd + 40.)) * .3 * ss(0., .2, y) * env; D = max(D, min(w * .45 * K6 - abs(q.x - x1), cut)); }
  for (int i = 0; i < 6; i++) { float f = float(i); if (f >= floor(K2 * 6. + .5)) break; float yb = .08 + .72 * h1(f * 3.1 + sd * .13 + s), len = .16 + .3 * h1(f * 5.3 + s), sl = (h1(f * 7.7 + s) < .5 ? -1. : 1.) * (.7 + 1.1 * h1(f * 2.3 + s)), u = (y - yb) / len; if (u < 0. || u > 1. || y > gr) continue;
    float xb = jx(yb, sd) * (1. - ss(.86, 1., yb)) + sl * (y - yb) + (jx(y * 1.7, sd + f * 9.) - jx(yb * 1.7, sd + f * 9.)) * .55, bd = (w * .62 * (1. - u) + .002) - abs(q.x - xb) * .7; D = max(D, bd); gl = max(gl, exp(-abs(q.x - xb) * 14.) * (1. - u) * .6 * (gr < 1.02 ? ss(0., .16, gr - y) : 1.)); }
  C = pal(clamp(D / w * 1.5 + .35, 0., 1.)); G = gl * ap * (.75 + .25 * h1(fr + s)); M = mix(1., ap, .5); if (ap < .02) M = 0.;
}`,
  zap: `
void fx(vec2 q, float a, float s, float t) {
  float l = length(q), an = atan(q.y, q.x) / TAU + .5, fr = floor(t * mix(1., 18., K4)), ap = uHold > .5 ? 1. : 1. - ss(.5, 1., a), w = mix(.012, .06, K3) * (.4 + .6 * ap); float n = floor(1. + K2 * 3.99);
  for (int i = 0; i < 5; i++) { float f = float(i); if (f >= n) break; float sd = s * 7. + fr * 1.37 + f * 17., N = 13.; float u = an * N, i0 = floor(u), r0 = h1(mod(i0, N) + sd), r1 = h1(mod(i0 + 1., N) + sd), u2 = an * 37., j0 = floor(u2), q0 = h1(mod(j0, 37.) + sd * 2.), q1 = h1(mod(j0 + 1., 37.) + sd * 2.);
    float R = mix(.3, .9, K6) * (1. - f * .05) + ((mix(r0, r1, fract(u)) - .5) * .5 + (mix(q0, q1, fract(u2)) - .5) * .2) * K1, on = ss(K5 * .75 - .05, K5 * .75 + .1, h1(floor(fract(an + h1(sd)) * 5.) + sd * 3.)); float d = w * (.3 + .7 * on) * step(.2, on + 1. - ss(0., .1, K5)) - abs(l - R) * .7; D = max(D, d); G = max(G, exp(-abs(l - R) * 11.) * on * .7 * ap); }
  C = pal(clamp(D / w * 1.4 + .3, 0., 1.)); M = ss(0., .3, ap);
}`,
  beam: `
void fx(vec2 q, float a, float s, float t) {
  float hd = uHold > .5 ? 1. : -1. + 2. * eo(a * 3.5), cl = uHold > .5 ? 1. : 1. - ss(.6, 1., a), u = (q.x + 1.) * .5; float n = fbm(vec2(q.x * 3. - t * 7., q.y * 3. + s)), n2 = vn(vec2(q.x * 2.2 - t * 11., q.y * 13. + s));
  float w = mix(.06, .5, K1) * cl * (1. + K4 * .35 * sin(q.x * 9. - t * 16.)); w += (n - .5) * K2 * w * 1.3; float st = K5 * .16 * exp(-max(u, 0.) * 11.) * cl; if (uHold < .5 || K1 < .5) w *= sqrt(clamp((hd - q.x) / .1, 0., 1.)); float y = abs(q.y); if (cl < .03) { D = -1.; return; } D = min(w + st * .6 - y, min(q.x + 1., hd - q.x)); D = max(D, (w + st) - length(q - vec2(-.93, 0.))); float v = 1. - y / max(w + st * .6, .01); C = pal(clamp(v * 1.25 + (n2 - .5) * K3 * .7, 0., 1.));
  if (K6 > 0. && q.x < hd && q.x > -1.) { float p = q.x * 8. - t * 13.; float sy = sin(p) * (w + .1), d = .03 * K6 * cl - abs(q.y - sy) * .55; if (d > 0. && (cos(p) > 0. || y > w)) { D = max(D, d); C = uC0; } }
  G = exp(-max(y - w * .5, 0.) * 6.) * step(q.x, hd + .1) * step(.02, cl) * step(-1.15, q.x) * cl;
}`,
  crown: `
float wat(vec2 q, float a, float s) {
  float N = floor(mix(4., 11.99, K1)), g = eo(a * 1.6), B = -.72, d = -9.; float pw = (.2 + .62 * K3 * g) * (1.), ph = .1 * (1. - ss(.55, 1., a)); d = ph * (1. - length(vec2((q.x) / max(pw, .01), (q.y - B) / max(ph, .001)))) ;
  if (ph < .006) d = -9.;
  for (int i = 0; i < 12; i++) { float f = float(i); if (f >= N) break; float r = h1(f * 3.7 + s), r2 = h1(f * 9.1 + s), u = N > 1. ? f / (N - 1.) * 2. - 1. : 0.; u += (r - .5) * .3 * K6; float H = mix(1., .45 + .75 * r2, K6) * (1.62 * K2 + .12) * (1. - .45 * u * u), dl = r * .08 * K6, b = clamp((a - dl) / (1. - dl), 0., 1.);
    float bx = u * pw * .92, vx = u * (.25 + .75 * K3) * .8, ty = B + H * 4. * b * (1. - b) * mix(1., .9, b); vec2 tip = vec2(bx + vx * b * 1.15, ty), foot = vec2(bx * .95, B); float up = ss(.42, .85, b); vec2 st = mix(foot, tip, up * .92); float th = (.045 + .1 * K4) * (1. - b * .35) * (.7 + .5 * r);
    float c = cap(q, st, tip, th * mix(1.25, .35, up), th * .55); c = smax(c, th * (1.05 + .3 * r) * (1. - ss(.85, 1., b)) - length((q - tip) * vec2(1., .82)), .05); d = smax(d, c, .09 * (1. - up * .7));
    if (K5 > 0. && r2 > 1. - K5) { float b2 = clamp(a * 1.05 + .04, 0., 1.); vec2 dp = vec2(bx + vx * b2 * 1.9, B + H * 1.22 * 4. * b2 * (1. - b2)); d = max(d, th * .55 * (1. - ss(.8, 1., b2)) * step(.1, b2) - length(q - dp)); } }
  return max(d, -9.); }
void fx(vec2 q, float a, float s, float t) {
  D = wat(q, a, s); D = min(D, q.y + .84); float e = wat(q + vec2(-.035, .045), a, s), e2 = wat(q + vec2(.05, -.06), a, s); C = uC1; C = mix(C, uC2, edge(.035 - e2) * step(0., D)); C = mix(C, uC0, edge(.028 - e) * edge(D - .012)); float deep = ss(.05, .16, D); C = mix(C, mix(uC1, uC2, .45), deep * .7); if (D < .012) C = mix(uC1, uC3, .55);
  M = 1. - ss(.92, 1., a);
}`,
  splat: `
float ink(vec2 q, float a, float s, float g) {
  float d = (.3 + .08 * K5) * g - length(q * vec2(1., 1.06)); float N = floor(5. + K1 * 9.99);
  for (int i = 0; i < 15; i++) { float f = float(i); if (f >= N) break; float r = h1(f * 5.1 + s), r2 = h1(f * 8.3 + s), an = (f + (r - .5) * .8 * K6) / N * TAU + s, ln = mix(.62, .38 + .6 * r2, K6) * g; vec2 dr = vec2(cos(an), sin(an)); float bl = (.035 + .07 * r) * (.6 + .9 * K5); float c = cap(q, dr * .2 * g, dr * ln, .13 * (.5 + K5), bl * .5); d = smax(d, c, .07); d = smax(d, bl * g - length(q - dr * ln), .04);
    if (r > 1. - K2) d = max(d, (.015 + .05 * r2) * g - length((q - dr * min(ln + .12 + .22 * r, .98) ))); }
  if (K3 > 0.) for (int i = 0; i < 5; i++) { float f = float(i), r = h1(f * 3.3 + s * 2.), x = (f - 2.) * .15 + (r - .5) * .12, L = K3 * (.25 + .95 * r) * ss(.05, .9, a); d = smax(d, cap(q, vec2(x, -.1), vec2(x, -.22 - L), .05, .035 + .02 * r), .05); }
  return d; }
void fx(vec2 q, float a, float s, float t) {
  float g = uHold > .5 ? 1. : eo(a * 9.) ; D = ink(q, uHold > .5 ? 1. : a, s, g); float e = ink(q + vec2(-.03, .04), uHold > .5 ? 1. : a, s, g), e2 = ink(q + vec2(.04, -.05), uHold > .5 ? 1. : a, s, g); C = uC1; C = mix(C, uC2, edge(.03 - e2)); if (K4 > 0.) C = mix(C, uC0, edge(e * -1. + .03) * edge(D - .02) * step(.35, vn(q * 5. + s)) * ss(0., .2, K4)); if (D > .1) C = mix(C, mix(uC1, uC2, .35), .8);
}`,
  drop: `
void fx(vec2 q, float a, float s, float t) {
  q.y += sin(q.x * 5. - t * 9.) * K2 * .1 * (1. - ss(.0, 1., (q.x + 1.) * .5)); float d = .42 - length(q - vec2(.42, 0.)); d = smax(d, cap(q, vec2(.35, 0.), vec2(mix(.2, -.95, K1), 0.), .36, .02), .1); if (K4 > 0.) d = max(d, .09 * step(.35, K4 * (1.3 - a)) - length(q - vec2(-.75 - .2 * K1 + a * .1, .06))); D = d;
  C = uC1; C = mix(C, uC2, edge(q.y * -1. - .1 - .12 * q.x) * .9); if (D < .06 + vPx) C = mix(C, uC3, .45); vec2 g = (q - vec2(.5, .17)); C = mix(C, uC0, edge(.13 * K3 - length(g * vec2(.75, 1.5)))); C = mix(C, uC0, edge(.045 * K3 - length(q - vec2(.24, .15))));
}`,
  ripple: `
void fx(vec2 q, float a, float s, float t) {
  float l = length(q); vec2 dr = q / max(l, 1e-4); float N = floor(1. + K1 * 4.99), wob = (vn(dr * 1.6 + s) - .5) * K4 * .16; l *= 1. + wob; M = 0.; D = -1.; float an = atan(q.y, q.x);
  for (int i = 0; i < 6; i++) { float f = float(i); if (f >= N) break; float b = uHold > .5 ? fract(t * .22 + f / N) : clamp((a * 1.35 - f * .16) / 1.0, 0., 1.); if (b <= 0. || b >= 1.) continue; float R = .96 * (1. - pow(1. - b, 1.7)), th = mix(.015, .1, K2) * (1. - b * .75), d = th - abs(l - R); float br = vn(vec2(an * 2.2 + s + f * 5., f + s)) ; d -= K3 * ss(.35, .75, br) * th * (1.2 + b); float m = 1. - b * b; if (d > D) { D = d; M = m; C = mix(uC1, uC0, ss(-.3, .9, (dr.y - dr.x * .5) * .8)); C = mix(C, uC2, ss(.3, 1., -(dr.y)) * .8); } }
  if (K5 > 0. && D < 0.) { float R = .96 * (1. - pow(1. - a, 1.7)); float d = R - l; if (d > 0.) { D = d; C = uC2; M = K5 * (1. - a) * .8; } }
}`,
  falls: `
void fx(vec2 q, float a, float s, float t) {
  float y = (1. - q.y) * .5, v = K3 > .5 ? 1. - y : y, sp = t * mix(.6, 3.4, K5), wd = mix(1., mix(.3, 1., pow(clamp(v, 0., 1.), .7)), K4) * .9; float x = q.x / wd; if (uHold < .5) { if (v > eo(a * 2.) || v < ss(.55, 1., a)) { D = -1.; return; } }
  float xx = x + (vn(vec2(x * 2.5 + s, v * 2.2 - sp * .8)) - .5) * .22; float n = fbm(vec2(xx * mix(2.5, 7., K1) + s, v * .8 - sp)), n2 = vn(vec2(xx * mix(8., 20., K1) + s * 3., v * 1.7 - sp * 1.6)), e = vn(vec2(sign(x) * 4. + s, v * 6. - sp * 2.4)); D = (1. - abs(x)) * wd - e * .16 * (.3 + K2) - .01; D = min(D, y * 2. + .02);
  float b = n * .72 + n2 * .28, w = mix(.012, .12, uBlend); C = mix(uC3, uC2, ss(.34 - w, .34 + w, b)); C = mix(C, uC1, ss(.47 - w, .47 + w, b)); C = mix(C, uC0, ss(.66 - w, .66 + w, b)); if (K2 > 0.) C = mix(C, uC0, ss(.045 * K2 + .012, .045 * K2 - .012, D - e * .05 + .015) * .85);
  float f = vn(vec2(x * 6. + s, v * 5. - sp * 1.6)); if (K6 > 0.) C = mix(C, uC0, ss(1. - K6 * .28 - .02, 1. - K6 * .28 + .02, v + (f - .5) * .3)); D = min(D, (1. - v) * 2. - f * .42 * ss(.7, 1., v));
}`,
  wave: `
float top(float x, float s, float t) { float f = mix(14., 3.5, K5), v = mix(.4, 3.4, K4); float w = sin(x * f + t * v) * .5 + sin(x * f * 1.73 - t * v * .8 + s) * .3 + sin(x * f * .47 + t * v * .5 + 2.) * .4; return .35 + w * K1 * .3; }
void fx(vec2 q, float a, float s, float t) {
  float Y = top(q.x, s, t); D = min(Y - q.y, q.y + 1.); D = min(D, 1.4 - abs(q.x)); float dp = (Y - q.y), n = vn(vec2(q.x * 9. + t * .8, dp * 22. - t * .4 + s)), n2 = vn(vec2(q.x * 4. - t * .5, q.y * 16.)); C = pal(.62 - dp * .42);
  if (K3 > 0.) C = mix(C, uC1, ss(.8 - K3 * .2, .84 - K3 * .2, n2 * (1. - dp * .35)) * .85); if (K2 > 0.) { float f = .05 + .12 * K2 * (.4 + n); C = mix(C, uC0, edge(f - dp)); C = mix(C, uC0, edge(.012 * K2 + .012 * n - abs(dp - f - .06 - .03 * n))); }
  M = ss(1.4, 1.15, abs(q.x));
}`,
  bubble: `
void fx(vec2 q, float a, float s, float t) {
  float l = length(q), an = atan(q.y, q.x), pop = uHold > .5 ? 0. : ss(1. - .12 * step(.05, K3), 1., a); float R = .9 + sin(an * 2. + t * 5.) * .035 * K4 + sin(an * 3. - t * 4.) * .02 * K4, w = mix(.03, .14, K1); float hue = an / TAU + l * .4 + t * .07; vec3 rb = .5 + .5 * cos(TAU * (hue + vec3(0., .33, .67)));
  D = R - l; float rim = ss(R - w * 2.4, R - w * .4, l); C = mix(uC2, uC1, rim); C = mix(C, rb, K5 * rim * .7); M = mix(.13, .92, rim * rim); vec2 g = q - vec2(-.38, .42); float gl = max(edge(.17 * K2 - length(rot(.8) * g * vec2(.65, 1.7))), edge(.05 * K2 - length(q - vec2(-.62, .1)))); gl = max(gl, edge(min(.03 * K2 - abs(l - .74), .6 - abs(an + .75)))*.8); C = mix(C, uC0, gl); M = max(M, gl);
  if (pop > 0.) { float f = an / TAU * 14.; D = min(D, .05 - abs(l - .9 - pop * .2)); D = min(D, (.3 - abs(fract(f) - .5)) * .3); C = uC0; M = 1. - pop; }
}`,
  orb: `
void fx(vec2 q, float a, float s, float t) {
  float l = length(q), ap = uHold > .5 ? 1. : ss(0., .15, a) * (1. - ss(.8, 1., a)), v = t * mix(.2, 2.2, K5), R = .78 * mix(.5, 1., ap); vec2 p = rot(K4 * 3.4 * (1. - l) + v * .6) * q; float n = fbm(p * 2.3 + s + vec2(v * .3, -v * .2)), n2 = fbm(rot(-v * .5) * q * 3.6 + n * 2.2 + s); vec2 dr = q / max(l, 1e-4); float sp = K6 * pow(vn(rot(v * .3) * dr * 5. + s), 2.) * .6;
  D = R + sp * .5 + (vn(dr * 3. + v + s) - .5) * K1 * .14 - l; float r = l / R; float H = pow(max(0., 1. - r), 1.1) * 1.7 * K3 + pow(clamp(r, 0., 1.), 5.) * K2 * .7 + (n2 - .5) * (.7 + 1.5 * K1) + .06; C = pal(clamp(H, 0., 1.)); G = exp(-max(l - R * .8, 0.) * 4.2) * ap; M = ss(0., .1, ap);
}`,
  portal: `
void fx(vec2 q, float a, float s, float t) {
  float l = length(q), ap = uHold > .5 ? 1. : ss(0., .2, a) * (1. - ss(.8, 1., a)), v = t * mix(.2, 2.6, K4); float R = .84 * ap; float tw = K1 * 6.5 * (1. - l / max(R, .01)); vec2 p = rot(tw + v) * q; float an = atan(p.y, p.x), arms = floor(2. + K5 * 5.99); float sw = .5 + .5 * sin(an * arms + fbm(p * 2.6 + s) * 3.2); vec2 dr = q / max(l, 1e-4); float n = fbm(rot(v * .7) * dr * 1.7 + l * 1.5 + s);
  D = R + (n - .5) * K2 * .5 - l; float r = l / max(R, .01); float H = sw * .62 + .1 + (n - .5) * .5 + pow(clamp(r, 0., 1.2), 5.) * K6 * .8 - (1. - r) * .15; C = pal(clamp(H, 0., 1.)); C = mix(C, uC4, ss(K3 * .8 + .05, K3 * .8 - .22, r + (sw - .5) * .3) * step(.01, K3)); G = exp(-abs(l - R) * 5.) * ap;
}`,
  rune: `
float seg(vec2 p, vec2 a, vec2 b) { vec2 d = b - a; return length(p - a - d * clamp(dot(p - a, d) / dot(d, d), 0., 1.)); }
void fx(vec2 q, float a, float s, float t) {
  float ap = uHold > .5 ? vA.w : eo(a * 2.5) * (1. - ss(.8, 1., a)), l = length(q), w = mix(.008, .035, K4), v = t * mix(0., 1.1, K5), an = atan(q.y, q.x), d = 9.; d = min(d, abs(l - .95)); if (K2 > .15) d = min(d, abs(l - .885) + w * .4); if (K2 > .4) d = min(d, abs(l - .64)); if (K2 > .7) d = min(d, abs(l - .27)); if (K2 > .85) { float tk = abs(fract((an + v * .5) / TAU * 48.) - .5) / 48. * TAU * l; if (l > .885 && l < .95) d = min(d, .5 / 48. * TAU * l - tk + .0); }
  float N = floor(3. + K1 * 5.99), k = N < 5. ? 1. : 2.; vec2 p = rot(-v * .6) * q; for (int i = 0; i < 9; i++) { float f = float(i); if (f >= N) break; float a0 = f / N * TAU + 1.5708, a1 = (f + k) / N * TAU + 1.5708; d = min(d, seg(p, vec2(cos(a0), sin(a0)) * .64, vec2(cos(a1), sin(a1)) * .64)); if (N < 5.) d = min(d, seg(p, -vec2(cos(a0), sin(a0)) * .64, -vec2(cos(a1), sin(a1)) * .64)); }
  if (K6 > .3) { vec2 p2 = rot(v) * q; float f2 = 9.; for (int i = 0; i < 4; i++) { float a0 = float(i) / 4. * TAU, a1 = a0 + TAU / 4.; f2 = min(f2, seg(p2, vec2(cos(a0), sin(a0)) * .27, vec2(cos(a1), sin(a1)) * .27)); } d = min(d, f2); }
  if (K3 > 0. && l > .66 && l < .87) { float Z = 22., f = fract((an + v * .35) / TAU + 1.) * Z, i = floor(f); vec2 c = vec2((fract(f) - .5) * TAU / Z * l, l - .765) / .075; float gd = 9.; for (int j = 0; j < 4; j++) { float g = float(j) + i * 4.; vec2 A = floor(vec2(h1(g * 1.7 + 3.), h1(g * 2.9 + 1.)) * 3.) - 1., B = floor(vec2(h1(g * 3.1 + 7.), h1(g * 4.3 + 5.)) * 3.) - 1.; if (dot(A - B, A - B) < .5) B.y = -A.y + .5; gd = min(gd, seg(c, A * vec2(.6, .8), B * vec2(.6, .8))); } d = min(d, gd * .075 + w * .15); }
  float rv = fract(an / TAU + .25 + 1.); D = w * (.5 + .5 * ap) - d; D = min(D, (ap * 1.05 - rv) * 2.); C = pal(clamp(D / w * .8 + .4, 0., 1.)); G = exp(-max(d - w, 0.) * 22.) * ap * .8 * step(rv, ap * 1.05) + exp(-l * 1.6) * .16 * ap; M = ss(0., .15, ap);
}`,
  shield: `
float hex(vec2 p) { p = abs(p); return max(dot(p, vec2(.5, .8660254)), p.x); }
void fx(vec2 q, float a, float s, float t) {
  float ap = uHold > .5 ? 1. : ss(0., .12, a) * (1. - ss(.6, 1., a)), l = length(q), v = t * mix(.2, 1.8, K5); float R = .92; D = R - l; float z = sqrt(max(0., 1. - l * l / (R * R))), bu = 1. / (.55 + .45 * z); vec2 p = q * bu * mix(2.2, 7., K1); vec2 r = vec2(1., 1.7320508), h = r * .5, A = mod(p, r) - h, B = mod(p - h, r) - h, g = dot(A, A) < dot(B, B) ? A : B, id = p - g; float e = .5 - hex(g);
  float wv = exp(-pow((fract(v * .45) * 2.6 - .8 - (q.y * .6 + q.x * .35 + .5)) * 4.5, 2.)) * K3, cell = h2(floor(id * 3.) + s), rim = pow(l / R, 4.); float ln = ss(.075 + vPx * 5., .03, e); float H = rim * K2 * 1.1 + ln * (.35 + wv) + wv * .4 * step(.35, cell); C = pal(clamp(.35 + H * .7, 0., 1.)); M = clamp(K4 * .5 + rim * K2 + ln * (.35 + .6 * wv) + wv * .35 * cell, 0., 1.) * ap; if (K6 > 0. && cell < K6 * (uHold > .5 ? 1. : ss(.2, 1., a) * 1.3)) M = 0.; G = exp(-abs(l - R) * 8.) * ap * K2;
}`,
  glint: `
void fx(vec2 q, float a, float s, float t) {
  float tw = uHold > .5 ? 1. - K4 * (.5 + .5 * sin(t * 5.)) : sin(a * 3.14159) * (1. - K4 * .3 * (1. + sin(t * 26.))); tw = max(tw, 0.); float w = mix(.2, .05, K5); vec2 p = abs(q); float L = mix(.14, 1., K1) * tw; float d1 = w * tw * (1. - p.x / max(L, .01)) - p.y * (1. + p.x * 1.), d2 = w * tw * (1. - p.y / max(L, .01)) - p.x * (1. + p.y); D = max(d1, d2) * .8;
  float c = (.05 + .12 * K3) * tw - length(q); D = smax(D, c, .06); if (K2 > 0.) { vec2 r = abs(rot(.785398) * q); float L2 = L * K2 * .75; D = max(D, max(w * .7 * tw * (1. - r.x / max(L2, .01)) - r.y, w * .7 * tw * (1. - r.y / max(L2, .01)) - r.x) * .8); } C = pal(clamp(D * 9. + .45, 0., 1.)); if (K1 < .01 || tw < .06) D = -1.; else D -= vPx * .6; G = (exp(-length(q) * mix(9., 3., K3)) + .3 * step(.01, K1) * exp(-min(p.x, p.y) * 30.) * exp(-max(p.x, p.y) * 3.)) * tw;
}`,
  crack: `
void fx(vec2 q, float a, float s, float t) {
  float l = length(q), g = uHold > .5 ? 1. : eo(a * 7.), an = atan(q.y, q.x), N = floor(4. + K1 * 6.99), wd = mix(.016, .085, K2), jg = .2 + 1.1 * K6, S = floor(s) * 1.7 + s, gl = 9.; D = -1.;
  for (int j = -1; j <= 1; j++) { float i = floor(an / TAU * N) + float(j), id = mod(i, N) + S, r = h1(id * 3.3), len = (.52 + .48 * r) * g, ab = (i + .5 + (h1(id * 5.1) - .5) * .6) / N * TAU; vec2 dr = vec2(cos(ab), sin(ab)); float x = dot(q, dr), y = dot(q, vec2(-dr.y, dr.x)); if (K3 > 0.) { float xc = clamp(x, 0., len), oc = ((n1(xc * 5.5 + id * 7.) - .5) * jg * .3 + (n1(xc * 13. + id * 3.) - .5) * jg * .11) * ss(0., .15, xc); gl = min(gl, length(vec2(x - xc, y - oc))); } if (x < -.05 || x > len) continue;
    float off = (n1(x * 5.5 + id * 7.) - .5) * jg * .3 + (n1(x * 13. + id * 3.) - .5) * jg * .11, w = wd * pow(max(0., 1. - x / max(len, .01)), .8) * (1. + .5 * (n1(x * 9. + id) - .5)); off *= ss(0., .15, x); D = max(D, w - abs(y - off) * .85);
    for (int b = 0; b < 2; b++) { float fb = float(b), xb = (.2 + .28 * fb + .14 * h1(id * 9. + fb)), sg = h1(id * 2.2 + fb * 3.) < .5 ? -1. : 1., ln = (.22 + .22 * r) * g; if (xb > len * .8 || h1(id * 4.4 + fb) > .45 + K1 * .5) continue; float u = x - xb; if (u < 0. || u > ln) continue; float ob = (n1(xb * 5.5 + id * 7.) - .5) * jg * .3 + sg * u * (.75 + .5 * h1(id + fb)) + (n1(u * 16. + id * 5.) - .5) * jg * .1 * ss(0., .08, u); D = max(D, wd * .55 * pow(1. - u / ln, .8) - abs(y - ob) * .75); } }
  D = max(D, wd * 1.1 * g - l * .8 + (n1(an * 2.5 + s) - .5) * wd * .8);
  if (K4 > 0.) { float c = an / TAU * N, i = floor(c), on = step(1. - K4 * .75, h1(mod(i, N) + S)), r0 = .3 + .4 * h1(mod(i, N) + S * 2.); vec2 A = vec2(cos(i / N * TAU), sin(i / N * TAU)) * r0, B = vec2(cos((i + 1.) / N * TAU), sin((i + 1.) / N * TAU)) * (r0 + .18 * (h1(i + S) - .5)), e = normalize(B - A); float d = abs(dot(q - A, vec2(-e.y, e.x)) + (n1(dot(q - A, e) * 14. + s) - .5) * .07); if (r0 < g * .8) D = max(D, wd * .32 * on - d - (1. - on)); }
  C = mix(uC2, uC3, ss(0., wd * .5, D)); if (K3 > 0.) { float H = clamp(D / wd * 1.7 + .3 - (uHold > .5 ? 0. : a * .45) + (vn(q * 6. + t) - .5) * .4, 0., 1.); C = mix(C, pal(H), step(.01, K3)); G = exp(-gl * 11.) * K3 * ss(1.1, .5, l); }
  else if (K5 > 0. && D < 0.) { D += wd * .38 * K5; C = mix(uC1, uC0, ss(-.4, .6, -q.y)); }
}`,
  rock: `
float N0;
float poly(vec2 q, float s, out vec2 A, out vec2 B) { float an = atan(q.y, q.x), f = an / TAU * N0 + s, i = floor(f); float r0 = mix(.85, .5 + .45 * h1(mod(i, N0) + floor(s * 3.)), K2), r1 = mix(.85, .5 + .45 * h1(mod(i + 1., N0) + floor(s * 3.)), K2), a0 = (i - s) / N0 * TAU, a1 = (i + 1. - s) / N0 * TAU; A = vec2(cos(a0), sin(a0)) * r0; B = vec2(cos(a1), sin(a1)) * r1; vec2 e = normalize(B - A); return dot(q - A, vec2(-e.y, e.x)); }
void fx(vec2 q, float a, float s, float t) {
  N0 = floor(5. + K1 * 4.99); vec2 A, B, A2, B2; D = poly(q, s, A, B); vec2 c = (vec2(h1(s * 3.), h1(s * 5.)) - .4) * .22; float inn = mix(.05, .6, K3), d2 = poly((q - c) / inn, s, A2, B2);
  vec2 m = normalize(A + B); float v = .5 + .5 * dot(m, normalize(vec2(-.55, .8))) + (h1(floor(atan(q.y, q.x) / TAU * N0 + s) + s) - .5) * .18; C = v > .72 ? uC0 : v > .42 ? uC1 : v > .16 ? uC2 : uC3; if (d2 > 0.) C = mix(uC1, uC0, .45); if (abs(d2 * inn) < .012 + vPx * .5) C = mix(C, uC0, .4);
  if (K4 > 0.) { float cr = abs(fbm(q * 2.4 + s * 3.) - .5); C = mix(C, mix(uC4, vec3(1., .75, .3), .85), ss(.05, .02, cr) * K4); G = K4 * exp(-length(q) * 2.4) * .8; }
}`,
  shard: `
void fx(vec2 q, float a, float s, float t) {
  float g = uHold > .5 ? 1. : mix(1., eo(a * 4.), step(.01, K4)); float w = mix(.5, .2, K1), sh = (h1(s) - .5) * K2 * .5, y = (q.y + 1.) / max(2. * g, .02) - .0; if (y < 0. || y > 1.) { D = -1.; } float tp = .72 + .1 * h1(s * 3.); float lw = w * mix(.72, 1., min(y / .4, 1.)), pw = y < tp ? lw : lw * (1. - y) / (1. - tp); float x = q.x - sh * y; D = min(pw - abs(x), min(y, 1. - y) * 1.6) * .85; float rd = w * (.12 + .3 * (h1(s * 7.) - .5)), rx = y < tp ? rd : mix(rd, 0., (y - tp) / (1. - tp));
  C = x < rx ? uC1 : uC2; if (x < rx - w * .55) C = uC0; if (y > tp && x > rx) C = mix(uC2, uC3, .7); if (y > tp && x < rx) C = mix(uC1, uC0, .75); float gl = abs(x + y * .9 - .25 - .5 * h1(s)) ; C = mix(C, uC0, ss(.05, .03, gl) * K3); if (D < .025 + vPx) C = mix(C, uC0, .6); G = exp(-max(-D, 0.) * 7.) * .6;
}`,
  cloud: `
float cl(vec2 q, float s, float t, out float lit) { float best = -9., wt = 1e-5; lit = 0.; vec3 L = normalize(vec3(-.45, .8, .45)); float W = mix(.55, .86, K6); for (int i = 0; i < 15; i++) { float f = float(i), u = f / 14. * 2. - 1., r1 = h1(f * 3.1 + s), r2 = h1(f * 7.9 + s); float hp = (1. - u * u); float r = mix(.12, .2, K1) + (.13 + .12 * r2) * hp; vec2 c = vec2(u * W + (r1 - .5) * .1 + sin(t * .3 + f) * .02 * K5, -.2 + hp * (.02 + .56 * r1) * mix(1.2, .7, K6)); vec2 e = q - c; float d = r - length(e); best = max(best, d); if (d > 0.) { float z = sqrt(r * r - dot(e, e)), hh = z + c.y * .3 + r1 * .1, w = exp(hh * 26.); wt += w; lit += w * dot(vec3(e, z) / r, L); } } lit /= wt; return best; }
void fx(vec2 q, float a, float s, float t) {
  vec2 w = vec2(fbm(q * 3. + s + t * .06), fbm(q * 3. + s + 5.)) - .5; vec2 p = q + w * (.06 + K4 * .35 * ss(.3, 1., abs(q.x))); float lit; D = cl(p, s, t, lit); float fl = p.y + .34 + (vn(vec2(p.x * 5. + s, s)) - .5) * .05; D = K2 > 0. ? min(D, fl + (1. - K2) * .3) : D; float ap = uHold > .5 ? 0. : ss(.75, 1., a); if (ap > 0.) D = min(D, fbm(q * 2.4 + s) - ap); 
  float yy = (p.y + .35) / .9; 
  float v = lit * .5 + .5; v = v * .7 + yy * .45; float wd = mix(.02, .16, uBlend); C = mix(uC3, uC2, ss(.26 - wd, .26 + wd, v + (1. - K3) * .3)); C = mix(C, uC1, ss(.46 - wd, .46 + wd, v + (.5 - K3) * .3)); C = mix(C, uC0, ss(.72 - wd, .72 + wd, v + (.5 - K3) * .3));
}`,
  fog: `
void fx(vec2 q, float a, float s, float t) {
  float ap = uHold > .5 ? 1. : ss(0., .3, a) * (1. - ss(.65, 1., a)), v = t * mix(.02, .7, K4); vec2 p = q * vec2(mix(1., .35, K3), 1.) * mix(4.5, 1.2, K1); vec2 w = vec2(fbm(p + s + v), fbm(p + s + 8. - v * .7)); float n = fbm(p + w * 1.3 + vec2(v * 1.4, 0.) + s * 2.); float m = ss(1., .25, length(q * vec2(.95, 1.))); if (K5 > 0.) m *= ss(1.1, -.3, q.y + (n - .5) * K5 * 1.4); float d = ss(.25 + K2 * .3, .75, n * .75 + m * .35); if (K6 > .02) { float b = mix(9., 3., K6); d = mix(d, floor(d * b + .5) / b, .85); } D = 1.; M = d * m * ap; C = mix(uC2, uC0, ss(.35, .8, n + q.y * .2)); C = mix(C, uC1, .35);
}`,
  tornado: `
void fx(vec2 q, float a, float s, float t) {
  float ap = uHold > .5 ? 1. : ss(0., .2, a) * (1. - ss(.8, 1., a)), y = (q.y + 1.) * .5, v = t * mix(.8, 6., K5); float cx = (sin(y * 3.6 + t * 1.3) * .2 + sin(y * 7. - t * 2.1) * .06) * K2 * (.35 + .65 * (1. - y) + .2); float w = mix(mix(.42, .05, K4), .86, pow(clamp(y, 0., 1.), 1.35)) * ap; float X = (q.x - cx) / max(w, .01), c = clamp(X, -1., 1.), an = asin(c); float cur = y * 13. + (1. - sqrt(1. - c * c)) * 1.1; float n = vn(vec2(an * 1.3 + v, cur * mix(.5, 1.5, K1))), n2 = vn(vec2(an * 2.8 + v * 1.7 + s, cur * mix(1.2, 3.2, K1)));
  float ed = vn(vec2(sign(X) * 3. + s, y * 11. - t * 2.)) ; D = (1. - abs(X)) * w + (n - .55) * K3 * .22 * (.5 + y) - ed * .03; D = min(D, min(y * 1.5 + .02, (1. - y) * 1.6 - (n - .3) * .2 - .1 * (1. - sqrt(1. - c * c)))); float H = .52 + .34 * cos(an + .75) - .2 + (n - .5) * 1.05 + (n2 - .5) * .5; C = pal(clamp(H, 0., 1.)); M = mix(1., .35 + .65 * ss(.35, .6, n + abs(X) * .3), K6);
}`,
  gust: `
void fx(vec2 q, float a, float s, float t) {
  float hd = eo(a * 1.5), tl = pow(clamp((a - .15) / .85, 0., 1.), 1.5), w = mix(.012, .07, K2); vec2 pr = vec2(0.); float L = mix(.7, 1.6, K3); D = -1.; const int N = 44;
  for (int i = 0; i <= N; i++) { float u = float(i) / float(N); vec2 p; float cut = 1. - .42 * step(.02, K1); if (u < cut) { float z = u / cut; p = vec2(-.95 + z * L, -.12 + sin(z * 5. + s) * .12 * K4 + (1. - z) * .05); } else { float z = (u - cut) / (1. - cut), th = -1.5708 + z * TAU * (.55 + .8 * K1), r = .3 * (1. - z * .72); vec2 e = vec2(-.95 + L, -.12 + sin(5. + s) * .12 * K4); p = e + vec2(cos(th), sin(th)) * r + vec2(0., .3); }
    if (i > 0 && u > tl && u - 1. / float(N) < hd) { float k = clamp((u - tl) / max(hd - tl, .01), 0., 1.), ww = w * pow(sin(clamp(k, .02, .98) * 3.14159), .6); D = max(D, cap(q, pr, p, ww, ww)); } pr = p; }
  C = pal(clamp(D / w * .6 + .55, 0., 1.));
}`,
};
interface ShDraw { kind: string; k: number[]; c: number[][]; blend: number; halo: number; line: number; soft: number; twos: boolean; hold: boolean; join: boolean; sp: number }
export class ShaderSprites {
  private progs = new Map<string, { p: WebGLProgram; l: Record<string, WebGLUniformLocation | null> }>();
  constructor(readonly gl: WebGL2RenderingContext) {}
  private prog(kind: string) {
    let q = this.progs.get(kind); if (q) return q; const gl = this.gl, body = KINDS[kind] ?? KINDS.puff;
    const sh = (t: number, s: string) => { const x = gl.createShader(t)!; gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error("shader drawing " + kind + ": " + gl.getShaderInfoLog(x)); return x; };
    const p = gl.createProgram()!; gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, HEAD + body + TAIL)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error("shader drawing " + kind + ": " + gl.getProgramInfoLog(p));
    const l: Record<string, WebGLUniformLocation | null> = {}; for (const u of ["uView", "uSize", "K", "uC0", "uC1", "uC2", "uC3", "uC4", "uHaze", "uBlend", "uHalo", "uLine", "uAddK", "uGlob", "uClip", "uClipY", "uSoft", "uTwos", "uTime", "uHold", "uSp", "uPass"]) l[u] = gl.getUniformLocation(p, u);
    this.progs.set(kind, (q = { p, l })); return q;
  }
  // the caller has bound the particles' vertex array with their data
  draw(d: ShDraw, n: number, W: number, H: number, view: { x: number; y: number; k: number }, time: number, add: number, glob: number, clipY: number | null, haze: number[]): number {
    const gl = this.gl, { p, l } = this.prog(d.kind); gl.useProgram(p); gl.uniform3f(l.uView, view.k, view.x, view.y); gl.uniform2f(l.uSize, W, H); gl.uniform1fv(l.K, d.k); for (let i = 0; i < 5; i++) gl.uniform3fv(l["uC" + i], d.c[i]); gl.uniform3f(l.uHaze, haze[0], haze[1], haze[2]);
    gl.uniform1f(l.uBlend, d.blend); gl.uniform1f(l.uHalo, d.halo); gl.uniform1f(l.uLine, d.line); gl.uniform1f(l.uSoft, d.soft); gl.uniform1f(l.uTwos, d.twos ? 1 : 0); gl.uniform1f(l.uHold, d.hold ? 1 : 0); gl.uniform1f(l.uTime, time); gl.uniform1f(l.uSp, d.sp); gl.uniform1f(l.uAddK, add); gl.uniform1f(l.uGlob, glob); gl.uniform1f(l.uClip, clipY === null ? 0 : 1); gl.uniform1f(l.uClipY, clipY ?? 0);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); let c = 0; const go = (pass: number) => { gl.uniform1i(l.uPass, pass); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, n); c++; };
    if (d.join) { if (d.line > 0 || d.halo > 0) go(0); go(1); } else go(-1); return c;
  }
}
