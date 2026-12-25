// Draws VFX particles (F1, core/particles.ts): one instanced draw call per emitter (a second one for its glow). The art is rasterised once
// into a texture array of its own (a layer per variant x frame, with mipmaps: tiny flakes stay clean), in light / body / shade slots that
// the shader turns into the particle's colour. The scene's lights, global light and depth haze act on particles as on every other shape.
import { ShaderSprites } from "./shaderSprites";
import type { Id, Scene, SceneNode } from "../core/types";
import { INST, SPLASH_FRAMES, type Drawn } from "../core/particles";
import { ART, drawArtCell, drawSplash } from "../core/particleArt";
import { affApply, affInv, affMul, contentKey, geomBox, paintShape, worldAff } from "../core/geom";

const VS = `#version 300 es
precision highp float;
layout(location=0) in vec2 aP; layout(location=1) in vec4 aM; layout(location=2) in vec2 aL; layout(location=3) in vec4 aC;
uniform vec3 uView; uniform vec2 uSize; uniform float uGrow; uniform float uGlob; uniform int uMask; uniform int uNL;
uniform vec4 uLP[8]; uniform vec3 uLC[8]; uniform vec4 uLS[8]; uniform vec4 uLX[8]; uniform vec4 uLY[8]; uniform vec4 uLB[8];
out vec2 vQ; flat out vec2 vL; flat out vec4 vC; out vec3 vAdd; out vec3 vMul; out vec3 vSub; out float vY;
const vec2 Q[6] = vec2[6](vec2(-.5,-.5), vec2(.5,-.5), vec2(-.5,.5), vec2(.5,-.5), vec2(.5,.5), vec2(-.5,.5));
void main() {
  vec2 q = Q[gl_VertexID], w = uGrow > 0. ? aP + q * uGrow * length(aM.xy) : aP + aM.xy * q.x + aM.zw * q.y;
  vY = w.y; vQ = q + .5; vL = aL; vC = aC; vAdd = vec3(0.); vMul = vec3(1.); vSub = vec3(0.);
  if (uGrow == 0. && uMask > 0) for (int i = 0; i < 8; i++) {      // the scene's point / spot / area lights: the same fall-off as in the main shader, per corner
    if (i >= uNL) break; if (((uMask >> i) & 1) == 0 || uLB[i].y < 0.) continue;
    vec2 d = w - uLP[i].xy; float cr = cos(uLX[i].w), sr = sin(uLX[i].w); vec2 p = vec2(cr * d.x + sr * d.y, -sr * d.x + cr * d.y); p.y *= uLX[i].z;
    float dist = uLY[i].w > .5 ? length(max(abs(p) - uLY[i].yz, 0.)) : length(p), t = clamp((dist / uLP[i].z - uLX[i].x) / max(1. - uLX[i].x, 1e-3), 0., 1.); int ft = int(uLX[i].y + .5);
    float f = ft == 1 ? 1. - t : ft == 2 ? (1. / (1. + 16. * t * t) - 1. / 17.) * 17. / 16. : ft == 3 ? 1. - step(1., t) : (1. - t) * (1. - t);
    if (uLS[i].w > .5) f *= smoothstep(uLS[i].z, max(uLY[i].x, uLS[i].z + .02), dot(d / max(length(d), 1e-3), uLS[i].xy));
    float I = uLP[i].w * f; if (uLB[i].x > 1.5) vSub += uLC[i] * I; else if (uLB[i].x > .5) vMul *= mix(vec3(1.), uLC[i], clamp(I, 0., 1.)); else vAdd += uLC[i] * I;
  }
  vec2 s = (w - uView.yz) * uView.x + uSize * .5; gl_Position = vec4(s.x / uSize.x * 2. - 1., 1. - s.y / uSize.y * 2., 0., 1.);
}`;
const FS = `#version 300 es
precision highp float; precision mediump sampler2DArray;
in vec2 vQ; flat in vec2 vL; flat in vec4 vC; in vec3 vAdd; in vec3 vMul; in vec3 vSub; in float vY; uniform float uClip, uClipY;
uniform sampler2DArray uTex; uniform float uGrow; uniform float uGlob; uniform float uShade; uniform float uAddK; uniform float uGlow; uniform vec3 uHaze; uniform float uOwn; out vec4 o;
void main() {
  if (uGrow > 0.) { float r = length(vQ - .5) * 2.; if (r >= 1.) discard; float g = (1. - r) * (1. - r); o = vec4(vC.rgb * g * g * uGlow * vL.y, 0.); return; }
  if (uClip > .5 && vY > uClipY) discard;
  vec4 t = texture(uTex, vec3(vQ, vL.x)); if (t.a < .004) discard;
  vec3 b = vC.rgb, li = mix(b, vec3(1.), .5 * uShade), sh = b * mix(vec3(1.), vec3(.60, .62, .80), uShade);
  vec3 c = uOwn > .5 ? t.rgb * b : li * t.r + b * t.g + sh * t.b;
  vec3 alb = c; c *= uGlob; c += vAdd * (alb * .75 + t.a * .06); c *= vMul; c = max(c - vSub * t.a * .6, 0.);
  c = mix(c, uHaze * t.a, vC.a); o = vec4(c, t.a * (1. - uAddK)) * vL.y;
}`;
// merged blobs: 1) every particle as a soft disc into a field (red = body, green = holes, blue = young / hot); 2) the field cut into one flat
// cartoon shape: hard (or soft) edge, a light side and a shaded side, a hot core, an outline, a wobbling edge
// (uGlob = soft here) a round puff with a firm edge, so merged puffs keep their bumps; fog: a soft cloud
const FSF = `#version 300 es
precision highp float;
in vec2 vQ; flat in vec2 vL; flat in vec4 vC; uniform float uGlob; uniform float uK; uniform float uMelt; uniform float uThin; out vec4 o;
void main() { vec2 q = (vQ - .5) * 2.; float r = length(q); if (r >= 1.) discard; float g = 1. - r * r, f = mix(smoothstep(1., .7, r), g * sqrt(g), uGlob) * vL.y; f *= uK;
  if (vL.x > .5) { float rc = min(1., length(vec2(q.x, q.y * mix(1., 5., uThin)))), gc = 1. - rc * rc; o = vec4(0., uMelt < .5 ? (.15 + .85 * vC.g) * smoothstep(1., .72, r) * step(.05, vL.y) : uThin > 0. ? gc * sqrt(gc) * vL.y * uK * 2. : f, 0., 0.); return; }      // (round puffs: a dark puff carries its own level, so it only covers the puffs behind it)
  float rl = min(1., length(vec2(q.x, q.y * 3.2))), gl = 1. - rl * rl;      // a thin streak along the flight of some of them: the flowing tongues
  o = vec4(f, 0., f * vC.r, uMelt > .5 ? step(vC.g, .45) * gl * gl * vL.y * uK * vC.r : (.15 + .85 * vC.g) * step(r, .86) * step(.05, vL.y)); }`;
// a flame ribbon: one strip along a line, painted in its own space (x along it from the head, y across it; 1 = the body's half width)
const VSR = `#version 300 es
precision highp float;
layout(location=0) in vec2 aP; layout(location=1) in vec2 aU; uniform vec3 uView; uniform vec2 uSize; out vec2 vU;
void main() { vU = aU; vec2 s = (aP - uView.yz) * uView.x + uSize * .5; gl_Position = vec4(s.x / uSize.x * 2. - 1., 1. - s.y / uSize.y * 2., 0., 1.); }`;
const FSR = `#version 300 es
precision highp float;
in vec2 vU; uniform float uAsp, uTime, uLick, uDark, uStrand, uBlend, uFade, uHalo, uWarp, uEdge, uHead, uCool, uOp, uSeed, uAddK, uTail; uniform vec3 uC0, uC1, uC2, uC3, uC4; out vec4 o;
float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1., 0.)), f.x), mix(h(i + vec2(0., 1.)), h(i + 1.), f.x), f.y); }
float fbm(vec2 p) { float a = .5, s = 0.; for (int i = 0; i < 4; i++) { s += a * n(p); p = p * 2.03 + vec2(17., 9.); a *= .5; } return s / .9375; }
void main() {
  float u = vU.x, y = vU.y, x = u * uAsp, t = uTime, uu = clamp(u, 0., 1.); vec2 sd = vec2(uSeed * 13.7, uSeed * 7.1);
  float gx = (x - .7) * (x < .7 ? 1. : .42), gr = gx * gx + y * y, glow = uHalo * (exp(-gr / .6) + .13 * exp(-gr / 2.2));      // a tight light round the hot tip, a faint wider one, reaching back along the hot part      // light round the head
  float w1 = fbm(vec2(x * .2 - t * .55, y * .45) + sd) - .5, w2 = fbm(vec2(x * .5 - t * .9, y * .9) + sd + 31.) - .5;
  float yw = y + (w1 * 1.6 + w2 * .7) * uWarp * smoothstep(0., .07, uu) * (.22 + 1.2 * uu);      // the whole body curls, more toward the tail
  yw += (fbm(vec2(x * .8 - t * 2.6, 3.) + sd + 50.) - .5) * .75 * uWarp * smoothstep(0., .03, uu) * (1. - smoothstep(.15, .5, uu));      // the head flickers
  float hm = 1. - smoothstep(.1, .45, uu), e = pow(smoothstep(0., .035, uu), .55) * mix(.17, 1., pow(smoothstep(0., max(uHead, .02), uu), 1.25)) * mix(1., .62 + .25 * min(uTail, 1.), uu) * (1. + uTail * smoothstep(.4, .85, uu)) * (1. + (fbm(vec2(x * 1.1 - t * 3., 7.) + sd) - .5) * 1.1 * hm), b = 1. - abs(yw) / max(e, .001);      // 1 in the middle, 0 on the edge
  b += (fbm(vec2(x * .7 - t * 1.3, yw * 2.2) + sd + 5.) - .5) * uEdge * (.5 + 1.6 * uu);
  b += (fbm(vec2(x * .25 - t * .3, yw * .9) + sd + 70.) - .5) * uTail * 1.7 * smoothstep(.4, .8, uu);      // billows
  b -= smoothstep(.88, 1., uu) * 3.5; float tl = smoothstep(.52, 1., uu); b -= pow(tl, 1.25) * 3.3 * (1. - .6 * min(uTail, 1.)) * (1. - fbm(vec2(x * .11 - t * .3, yw * 2.3) + sd + 11.));      // the tail splits into long strands that thin to points (shapes, not a blur)
  if (u < 0.) b = -1.;
  float a = smoothstep(0., mix(.03, .22, uu * uu * uFade) + fwidth(b), b) * (1. - smoothstep(.7, 1., uu) * uFade * .5);
  float chip = step(.86, n(vec2(x * 1.6 - t * .9, y * 7.) + sd + 60.)) * uStrand * smoothstep(.4, .6, uu) * (1. - smoothstep(.85, 1., uu)) * step(b, -.12) * smoothstep(-1.2, -.5, b);      // small dark chips that break off beside the tail
  float lk = fbm(vec2(x * .22 - t * 1.6, yw * 3.2 + w1 * 3.) + sd + 3.), lk2 = fbm(vec2(x * .9 - t * 2.2, yw * 4.5) + sd + 8.);      // long flowing tongues
  float H = 1. - pow(uu, .7) * uCool * 1.2 + (clamp(b, 0., 1.) - .55) * (.3 + .5 * hm) + ((lk - .5) * 1.5 + (lk2 - .5) * .5) * uLick * (.4 + uu * .8) * (1. - smoothstep(.55, .85, uu) * .9), bw = mix(fwidth(H) * 1.2, .12, uBlend);
  vec3 c = mix(uC4, uC3, smoothstep(.2 - bw, .2 + bw, H)); c = mix(c, uC2, smoothstep(.42 - bw, .42 + bw, H)); c = mix(c, uC1, smoothstep(.62 - bw, .62 + bw, H)); c = mix(c, uC0, smoothstep(.8 - bw, .8 + bw, H));
  float nb = fbm(vec2(x * .38 - t * .45, yw * 1.2) + sd + 23.); c = mix(c, uC4 * .6, smoothstep(.6, .63, nb) * (1. - smoothstep(.3, .5, H)) * uDark);      // dark pools in the cool part
  float rd = abs(fbm(vec2(x * .5 - t * .8, yw * 1.5 + w2 * 2.) + sd + 41.) - .5); c = mix(c, uC4 * .3, (1. - smoothstep(.012, .03, rd)) * uStrand * smoothstep(.05, .2, uu) * (1. - smoothstep(.6, .9, uu)));      // thin dark strands
  c = mix(c, mix(uC0, vec3(1.), .55), exp(-((x - .9) * (x - .9) * .5 + yw * yw * 14.)) * .8);      // the hot point it comes from
  if (chip > a) { a = chip; c = uC4 * .3; }
  a *= uOp; o = vec4(c * a + mix(uC1, uC2, .35) * glow * uOp * (1. - a * .7), a * (1. - uAddK));
}`;
const VSC = `#version 300 es
void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2. - 1., 0., 1.); }`;
const FSC = `#version 300 es
precision highp float;
uniform sampler2D uF; uniform vec2 uSize; uniform vec3 uView; uniform float uTime, uSoft, uWob, uLine, uShade, uCore, uOp, uGlob, uAddK, uPx, uSeam, uDeep, uBlend, uAgeFade, uHalo, uClipY, uClip, uLick, uDark, uMelt; uniform vec3 uC0, uC1, uC2, uC3, uSeamC; out vec4 o;
float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1., 0.)), f.x), mix(h(i + vec2(0., 1.)), h(i + 1.), f.x), f.y); }
uniform float uInv;
float D(vec2 uv) { vec4 f = texture(uF, uv); return (f.r - f.g * 1.7) * uInv; }
void main() {
  vec2 px = gl_FragCoord.xy, w = vec2(px.x - uSize.x * .5, uSize.y * .5 - px.y) / uView.x + uView.yz, q = w / max(uPx, 1.) * 3.;
  vec2 wv = (vec2(n(q + uTime * .7) + .5 * n(q * 2.3 - uTime), n(q + 7.3 - uTime * .6) + .5 * n(q * 2.3 + 3.1 + uTime)) - .75) * uWob * uView.x;
  vec2 uv = (px + wv) / uSize; vec4 f = texture(uF, uv); f.rgb *= uInv; if (uMelt > .5) f.a *= uInv; float d = uMelt > .5 ? f.r - f.g * 1.7 * (1. - uDark) : f.r, th = mix(.5, .4, uSoft), aa = max(fwidth(d) * .9, uSoft * .39 + uBlend * .03);
  float heat = clamp(f.b / max(f.r, .02), 0., 1.); if (uMelt > .5) aa = max(aa, (1. - heat) * (1. - heat) * uAgeFade * .45);      // the old end is soft like smoke
  if (uClip > .5 && w.y > uClipY) discard;
  float hole = uMelt > .5 ? 0. : smoothstep(-1., 1., (f.g - f.a) / max(fwidth(f.g - f.a) * .8, .02 + uSoft * .25));
  float a = smoothstep(th - aa, th + aa, d) * (1. - hole), halo = uHalo * pow(clamp(d / th, 0., 1.), 2.2) * (1. - a), bloom = 0.; vec3 c;
  if (uCore > 0. && uHalo > 0.) {      // light spilling from the hot part: the young stuff, blurred wide
    vec2 R = vec2(uPx * uView.x * 1.1) / uSize; float s = 0.; for (int i = 0; i < 18; i++) { float an = float(i) * 2.399, rr = sqrt((float(i) + .5) / 18.); vec4 t = texture(uF, uv + vec2(cos(an), sin(an)) * rr * R); float y = t.b / max(t.r, .05 / uInv); s += t.b * y * y * y * (1. - rr * .7); }
    bloom = uHalo * (1. - exp(-s * uInv / 18. * 1.2)) * .55; halo = 0.; }
  if (a < .004 && halo < .004 && bloom < .004) discard;
  vec2 off = vec2(-.55, .83) * uPx * uView.x * .075 / uSize;      // toward the light (upper left)
  float h0 = f.a;      // which puff is on top here (every puff has its own level): puffs overlap like drawn circles
  if (uCore > 0.) {      // hot to cool: the colour runs by how young the stuff is here, hotter in the middle of the shape; hard bands or a soft gradient
    float hh = heat * heat * heat, v = hh * (.5 + .5 * uCore) + max(0., d - th) * uDeep * .3 + (1. - uCore) * .3 + uLick * .3 * smoothstep(.12, .8, f.a) * step(.5, uMelt), bw = mix(.012, .16, uBlend); halo *= .25 + .75 * hh;      // only the youngest part is hot
    c = mix(uC3, uC2, smoothstep(.1 - bw, .1 + bw, v)); c = mix(c, uC1, smoothstep(.34 - bw, .34 + bw, v)); c = mix(c, uC0, smoothstep(.7 - bw, .7 + bw, v));
    c = mix(c, min(c * 1.15 + .07, vec3(1.)), uShade * max(1. - smoothstep(th, th + .32, d), .45 * clamp(d - 1.05, 0., 1.)));      // a lighter rim, and lighter where lobes lie over each other
    a *= mix(1., smoothstep(.02, .55, heat), uAgeFade); halo *= mix(1., smoothstep(.0, .6, heat), uAgeFade);
  } else {      // each puff: a crescent of shade on its side away from the light
    float dn = texture(uF, uv - off).a, k = uShade * (1. - uSoft); c = mix(uC1, uC2, k * max(step(dn, h0 - .004), 1. - smoothstep(th - aa, th + aa, D(uv - off))));
  }
  if (uSeam > 0.) {      // the drawn arcs where one puff overlaps another: only well inside the cloud, and not on every puff (a hand leaves some out)
    vec2 e = uSeam / uSize, r = vec2(uPx * uView.x * .17) / uSize; float a1 = texture(uF, uv + vec2(e.x, 0.)).a, a2 = texture(uF, uv - vec2(e.x, 0.)).a, a3 = texture(uF, uv + vec2(0., e.y)).a, a4 = texture(uF, uv - vec2(0., e.y)).a;
    float ins = min(min(D(uv + vec2(r.x, 0.)), D(uv - vec2(r.x, 0.))), min(D(uv + vec2(0., r.y)), D(uv - vec2(0., r.y)))), top = max(max(a1, a2), max(a3, a4));
    c = mix(c, uSeamC, step(.004, max(abs(a1 - a2), abs(a3 - a4))) * smoothstep(th, th + .25, ins) * step(fract(top * 53.), .7)); }
  if (uLine > 0.) { vec2 e = uLine / uSize; float m = min(min(D(uv + vec2(e.x, 0.)), D(uv - vec2(e.x, 0.))), min(D(uv + vec2(0., e.y)), D(uv - vec2(0., e.y)))); c = mix(c, uSeamC, 1. - smoothstep(th - aa, th + aa, m)); }
  if (uDark > 0.) c = mix(c, uSeamC, uDark * smoothstep(.42, .55, f.g) * (1. - smoothstep(.4, .65, heat)));
  c *= uGlob; a *= uOp; halo *= uOp; o = vec4(c * a + c * halo + mix(uC2, uC1, .5) * bloom * 1.6 * uOp * (1. - a * .85), a * (1. - uAddK));
}`;
export interface PartLights { n: number; P: Float32Array; C: Float32Array; S: Float32Array; X: Float32Array; Y: Float32Array; B: Float32Array }
interface Tex { tex: WebGLTexture; used: number; own: boolean }
export class ParticleGL {
  private prog: WebGLProgram; private vao: WebGLVertexArrayObject; private vbo: WebGLBuffer; private loc: Record<string, WebGLUniformLocation | null> = {};
  private progF!: WebGLProgram; private progC!: WebGLProgram; private locF: Record<string, WebGLUniformLocation | null> = {}; private locC: Record<string, WebGLUniformLocation | null> = {}; private vaoC!: WebGLVertexArrayObject;
  private shd: ShaderSprites | null = null;
  private progR: WebGLProgram | null = null; private locR: Record<string, WebGLUniformLocation | null> = {}; private vaoR: WebGLVertexArrayObject | null = null; private vboR: WebGLBuffer | null = null;
  private field: { tex: WebGLTexture; fb: WebGLFramebuffer; w: number; h: number } | null = null;
  time = 0;
  private float = false;      // a float buffer: many overlapping particles add up without clipping (else each is drawn at 1/8 strength)
  private texs = new Map<string, Tex>(); private tick = 0;
  constructor(readonly gl: WebGL2RenderingContext) {
    const sh = (t: number, s: string) => { const x = gl.createShader(t)!; gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x) || "particle shader"); return x; };
    const p = (this.prog = gl.createProgram()!); gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || "particle link");
    for (const u of ["uView", "uSize", "uGrow", "uGlob", "uMask", "uNL", "uLP", "uLC", "uLS", "uLX", "uLY", "uLB", "uTex", "uShade", "uAddK", "uGlow", "uHaze", "uOwn", "uClip", "uClipY"]) this.loc[u] = gl.getUniformLocation(p, u);
    this.float = !!gl.getExtension("EXT_color_buffer_float");
    const mk = (vs: string, fs: string) => { const q = gl.createProgram()!; gl.attachShader(q, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(q, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(q); if (!gl.getProgramParameter(q, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(q) || "blob link"); return q; };
    this.progF = mk(VS, FSF); this.progC = mk(VSC, FSC); this.vaoC = gl.createVertexArray()!;
    for (const u of ["uView", "uSize", "uGrow", "uMask", "uNL", "uGlob", "uK", "uMelt", "uThin"]) this.locF[u] = gl.getUniformLocation(this.progF, u);
    for (const u of ["uF", "uSize", "uView", "uTime", "uSoft", "uWob", "uLine", "uShade", "uCore", "uOp", "uGlob", "uAddK", "uPx", "uC0", "uC1", "uC2", "uSeam", "uSeamC", "uC3", "uDeep", "uBlend", "uAgeFade", "uHalo", "uClipY", "uClip", "uInv", "uLick", "uDark", "uMelt"]) this.locC[u] = gl.getUniformLocation(this.progC, u);
    this.vao = gl.createVertexArray()!; this.vbo = gl.createBuffer()!; gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    [[2, 0], [4, 2], [2, 6], [4, 8]].forEach(([n, o], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, INST * 4, o * 4); gl.vertexAttribDivisor(i, 1); });
  }
  // the art's texture array: variants x frames, then the splash frames; own pictures: one layer each, then the splash frames
  private texFor(scene: Scene, art: string, pics: Id[] | undefined): Tex {
    const own = (pics ?? []).filter((id) => scene.nodes[id]), key = own.length ? "own:" + own.map((id) => leaves(scene, id).map((q) => contentKey(q.geom, q.fill, q.stroke) + q.rel.map((v) => Math.round(v * 100)).join()).join("+")).join("|") : art;
    let t = this.texs.get(key); if (t) { t.used = ++this.tick; return t; }
    const gl = this.gl, A = ART[art] ?? ART.flake, res = own.length ? 256 : A.res, n = own.length || A.variants * A.frames, N = n + SPLASH_FRAMES, tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, Math.floor(Math.log2(res)) - 1, gl.RGBA8, res, res, N); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    const cv = new OffscreenCanvas(res, res), c = cv.getContext("2d")!;
    for (let i = 0; i < N; i++) {
      c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, res, res);
      if (i >= n) { c.translate(res / 2, res / 2); c.scale(res / 2 - 1.5, res / 2 - 1.5); drawSplash(c, i - n); }
      else if (own.length) {
        const list = leaves(scene, own[i]); let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (const q of list) { const b = geomBox(q.geom); for (const [x, y] of [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]]) { const p = affApply(q.rel, x, y); x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); } }
        const k = (res - 6) / Math.max(1e-3, x1 - x0, y1 - y0);
        for (const q of list) { c.setTransform(k, 0, 0, k, res / 2 - ((x0 + x1) / 2) * k, res / 2 - ((y0 + y1) / 2) * k); c.transform(...q.rel); c.globalAlpha = q.op; paintShape(c, q.geom, q.fill, q.stroke); c.globalAlpha = 1; }
      } else drawArtCell(c, A, Math.floor(i / A.frames), i % A.frames, 0, 0, res);
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, res, res, 1, gl.RGBA, gl.UNSIGNED_BYTE, cv);
    }
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, k, v);
    t = { tex, used: ++this.tick, own: own.length > 0 }; this.texs.set(key, t);
    if (this.texs.size > 24) { let old: string | null = null; for (const [k, q] of this.texs) if (old === null || q.used < this.texs.get(old)!.used) old = k; if (old) { gl.deleteTexture(this.texs.get(old)!.tex); this.texs.delete(old); } }
    return t;
  }
  private drawRibbon(d: Drawn, W: number, H: number, view: { x: number; y: number; k: number }): number {
    const gl = this.gl, r = d.ribbon!, EXT = 3.4, P = r.pts, N = r.n, V = new Float32Array((N + 1) * 8), pad = (r.hw * 3) / r.len;
    if (!this.progR) {
      const sh = (t: number, s: string) => { const x = gl.createShader(t)!; gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x) || "ribbon shader"); return x; };
      const p = (this.progR = gl.createProgram()!); gl.attachShader(p, sh(gl.VERTEX_SHADER, VSR)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FSR)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || "ribbon link");
      for (const u of ["uView", "uSize", "uAsp", "uTime", "uLick", "uDark", "uStrand", "uBlend", "uFade", "uHalo", "uWarp", "uEdge", "uHead", "uCool", "uTail", "uOp", "uSeed", "uAddK", "uC0", "uC1", "uC2", "uC3", "uC4"]) this.locR[u] = gl.getUniformLocation(p, u);
      this.vaoR = gl.createVertexArray(); this.vboR = gl.createBuffer(); gl.bindVertexArray(this.vaoR); gl.bindBuffer(gl.ARRAY_BUFFER, this.vboR); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 16, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 16, 8);
    }
    let acc = 0;
    for (let i = -1; i < N; i++) {      // (one extra pair ahead of the head: room for its glow)
      const j = Math.max(0, i), a = Math.max(0, j - 1), b = Math.min(N - 1, j + 1); let tx = P[b * 2] - P[a * 2], ty = P[b * 2 + 1] - P[a * 2 + 1]; const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l;
      if (i > 0) acc += Math.hypot(P[i * 2] - P[i * 2 - 2], P[i * 2 + 1] - P[i * 2 - 1]);
      const x = i < 0 ? P[0] - tx * r.hw * 3 : P[i * 2], y = i < 0 ? P[1] - ty * r.hw * 3 : P[i * 2 + 1], u = i < 0 ? -pad : acc / r.len, o = (i + 1) * 8, w = r.hw * EXT;
      V[o] = x - ty * w; V[o + 1] = y + tx * w; V[o + 2] = u; V[o + 3] = EXT; V[o + 4] = x + ty * w; V[o + 5] = y - tx * w; V[o + 6] = u; V[o + 7] = -EXT;
    }
    gl.useProgram(this.progR); gl.bindVertexArray(this.vaoR); gl.bindBuffer(gl.ARRAY_BUFFER, this.vboR); gl.bufferData(gl.ARRAY_BUFFER, V, gl.STREAM_DRAW); const L = this.locR, t = this.time * r.flow;
    gl.uniform3f(L.uView, view.k, view.x, view.y); gl.uniform2f(L.uSize, W, H); gl.uniform1f(L.uAsp, r.len / r.hw); gl.uniform1f(L.uTime, r.twos ? Math.floor(t * 12) / 12 : t); gl.uniform1f(L.uLick, r.lick); gl.uniform1f(L.uDark, r.dark); gl.uniform1f(L.uStrand, r.strand); gl.uniform1f(L.uBlend, r.blend); gl.uniform1f(L.uFade, r.fade);
    gl.uniform1f(L.uHalo, r.halo); gl.uniform1f(L.uWarp, r.warp); gl.uniform1f(L.uEdge, r.edge); gl.uniform1f(L.uHead, r.head); gl.uniform1f(L.uCool, r.cool); gl.uniform1f(L.uTail, r.tail); gl.uniform1f(L.uOp, r.op); gl.uniform1f(L.uSeed, r.seed); gl.uniform1f(L.uAddK, d.add);
    for (let i = 0; i < 5; i++) gl.uniform3fv(L["uC" + i], r.c[i]);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.drawArrays(gl.TRIANGLE_STRIP, 0, (N + 1) * 2); return 1;
  }
  private drawBlob(d: Drawn, W: number, H: number, view: { x: number; y: number; k: number }, glob: number): number {
    const gl = this.gl, b = d.blob!, target = gl.getParameter(gl.FRAMEBUFFER_BINDING) as WebGLFramebuffer | null;
    if (!this.field || this.field.w !== W || this.field.h !== H) {
      if (this.field) { gl.deleteTexture(this.field.tex); gl.deleteFramebuffer(this.field.fb); }
      const tex = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, 1, this.float ? gl.RGBA16F : gl.RGBA8, W, H);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      const fb = gl.createFramebuffer()!; gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0); this.field = { tex, fb, w: W, h: H };
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.field.fb); gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(this.progF); gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo); gl.bufferData(gl.ARRAY_BUFFER, d.data.subarray(0, d.n * INST), gl.STREAM_DRAW);
    const F = this.locF; gl.uniform3f(F.uView, view.k, view.x, view.y); gl.uniform2f(F.uSize, W, H); gl.uniform1f(F.uGrow, 0); gl.uniform1i(F.uMask, 0); gl.uniform1i(F.uNL, 0); gl.uniform1f(F.uGlob, b.melt ? b.fuse : b.soft); const K = this.float || !b.melt ? 1 : 0.125; gl.uniform1f(F.uK, K); gl.uniform1f(F.uMelt, b.melt ? 1 : 0); gl.uniform1f(F.uThin, b.strand);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); if (b.melt) gl.blendEquation(gl.FUNC_ADD); else gl.blendEquation(gl.MAX); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, d.n); gl.blendEquation(gl.FUNC_ADD);      // the highest value wins everywhere: puffs join as a true union (the notches between them stay), and alpha = the puff on top
    gl.bindFramebuffer(gl.FRAMEBUFFER, target); gl.viewport(0, 0, W, H);
    gl.useProgram(this.progC); gl.bindVertexArray(this.vaoC); const C = this.locC;
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.field.tex); gl.uniform1i(C.uF, 0);
    gl.uniform2f(C.uSize, W, H); gl.uniform3f(C.uView, view.k, view.x, view.y); gl.uniform1f(C.uTime, this.time); gl.uniform1f(C.uSoft, b.soft); gl.uniform1f(C.uWob, b.wob); gl.uniform1f(C.uLine, b.line * view.k); gl.uniform1f(C.uShade, d.shade); gl.uniform1f(C.uCore, b.core);
    gl.uniform1f(C.uOp, b.op); gl.uniform1f(C.uGlob, d.lit ? glob : 1); gl.uniform1f(C.uAddK, d.add); gl.uniform1f(C.uPx, b.px); gl.uniform3fv(C.uC0, b.c0); gl.uniform3fv(C.uC1, b.c1); gl.uniform3fv(C.uC2, b.c2); gl.uniform3fv(C.uC3, b.c3); gl.uniform1f(C.uDeep, b.deep); gl.uniform1f(C.uBlend, b.blend); gl.uniform1f(C.uAgeFade, b.ageFade); gl.uniform1f(C.uHalo, b.halo); gl.uniform1f(C.uInv, 1 / K); gl.uniform1f(C.uLick, b.lick); gl.uniform1f(C.uDark, b.dark); gl.uniform1f(C.uMelt, b.melt ? 1 : 0); gl.uniform1f(C.uClip, b.clipY === null ? 0 : 1); gl.uniform1f(C.uClipY, b.clipY ?? 0); gl.uniform1f(C.uSeam, b.seam * view.k * 0.5); gl.uniform3fv(C.uSeamC, b.lc);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.drawArrays(gl.TRIANGLES, 0, 3);
    return 2;
  }
  // returns the draw calls made; the caller binds its own program / buffers again afterwards
  draw(scene: Scene, d: Drawn, pics: Id[] | undefined, W: number, H: number, view: { x: number; y: number; k: number }, haze: number[], glob: number, LT: PartLights, mask: number): number {
    if (d.ribbon) return this.drawRibbon(d, W, H, view);
    if (d.sh) { const gl = this.gl; gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo); gl.bufferData(gl.ARRAY_BUFFER, d.data.subarray(0, d.n * INST), gl.STREAM_DRAW); this.shd ??= new ShaderSprites(gl); return this.shd.draw(d.sh, d.n, W, H, view, this.time, d.add, d.lit ? glob : 1, d.clipY, haze); }
    if (d.blob) return this.drawBlob(d, W, H, view, glob);
    const gl = this.gl, L = this.loc, T = this.texFor(scene, d.art, pics); let calls = 1;
    gl.useProgram(this.prog); gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo); gl.bufferData(gl.ARRAY_BUFFER, d.data.subarray(0, d.n * INST), gl.STREAM_DRAW);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, T.tex); gl.uniform1i(L.uTex, 0);
    gl.uniform3f(L.uView, view.k, view.x, view.y); gl.uniform2f(L.uSize, W, H); gl.uniform1f(L.uShade, d.shade); gl.uniform1f(L.uAddK, d.add); gl.uniform1f(L.uGlow, d.glow); gl.uniform1f(L.uOwn, T.own ? 1 : 0); gl.uniform3f(L.uHaze, haze[0], haze[1], haze[2]);
    gl.uniform1f(L.uClip, d.clipY === null ? 0 : 1); gl.uniform1f(L.uClipY, d.clipY ?? 0); gl.uniform1f(L.uGlob, d.lit ? glob : 1); gl.uniform1i(L.uMask, d.lit ? mask : 0); gl.uniform1i(L.uNL, LT.n);
    if (d.lit && mask && LT.n) { gl.uniform4fv(L.uLP, LT.P); gl.uniform3fv(L.uLC, LT.C); gl.uniform4fv(L.uLS, LT.S); gl.uniform4fv(L.uLX, LT.X); gl.uniform4fv(L.uLY, LT.Y); gl.uniform4fv(L.uLB, LT.B); }
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    if (d.glow > 0) { gl.uniform1f(L.uGrow, d.glowSize); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, d.n); calls++; }
    gl.uniform1f(L.uGrow, 0); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, d.n); return calls;
  }
}

// the shapes of an own picture (an object or a group), in its own space
type Leaf = { geom: import("../core/types").Geom; fill: import("../core/types").Paint | null; stroke: import("../core/types").Stroke | null; op: number; rel: [number, number, number, number, number, number] };
export function leaves(s: Scene, id: Id): Leaf[] {
  const root = s.nodes[id]; if (!root) return []; const inv = affInv(worldAff(s, root, false)), out: Leaf[] = [];
  const eat = (n: SceneNode, op: number) => { if (n !== root && !n.visible) return; if (n.kind === "group") n.children.forEach((c) => s.nodes[c] && eat(s.nodes[c], op * n.opacity)); else out.push({ geom: n.geom, fill: n.fill, stroke: n.stroke, op: op * n.opacity, rel: affMul(inv, worldAff(s, n, false)) }); };
  eat(root, 1); return out;
}
