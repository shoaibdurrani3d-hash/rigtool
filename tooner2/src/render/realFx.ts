// The "Real" particles (F1): every particle plays a small 3D simulation of smoke or fire (public/vfx, made by prototypes/vfx2/bake). A map pair keeps,
// for 64 moments: a = light from the right, from above, from behind + thickness; b = light from the left, from below, from the front + heat. So one map
// is lit from any side, in any colour, and burns by itself. The layers of an effect are painted into two pictures (smoke, and the light of the fire),
// then put into the scene together: soft edges, fire that adds light and turns into smoke, glow, a film-like curve for the brightest parts.
import { REAL, type RealFx } from "../core/particles";

const KINDS = ["flame", "boom", "smoke", "wisp"], CELL = 192, ROW = 8;
const VS = `#version 300 es
precision highp float;
layout(location=0) in vec4 a; layout(location=1) in vec4 b; layout(location=2) in vec4 c; layout(location=3) in vec4 d; layout(location=4) in vec4 e; layout(location=5) in vec4 f;
uniform vec3 uView; uniform vec2 uSize; out vec2 q; out float vY, vG; flat out vec4 B, C, D, E, Ff; flat out vec2 rt;
void main() { q = vec2(gl_VertexID % 2, gl_VertexID / 2) * 2. - 1.; B = b; C = c; D = d; E = e; Ff = f; rt = vec2(cos(a.w), sin(a.w)); vec2 k = q * vec2(a.z, a.z * b.x), p = a.xy + vec2(k.x * rt.x - k.y * rt.y, k.x * rt.y + k.y * rt.x); vY = p.y; vG = (p.y - f.z) / max(a.z, 1.);
  vec2 s = (p - uView.yz) * uView.x + uSize * .5; gl_Position = vec4(s.x / uSize.x * 2. - 1., 1. - s.y / uSize.y * 2., 0., 1.); }`;
const FS = `#version 300 es
precision highp float; precision highp sampler2DArray;
in vec2 q; in float vY, vG; flat in vec4 B, C, D, E, Ff; flat in vec2 rt; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
uniform sampler2DArray uA, uB; uniform vec3 uF[3], uHaze; uniform vec4 uL; uniform vec2 uSun; uniform float uDot, uLoop, uToon, uK, uBody;      // uL = to the light x y z, its strength · uSun = sky, fire on smoke
vec3 lin(vec3 c) { return pow(max(c, 0.), vec3(2.2)); }
float st(float v, float n) { float x = v * n, f = fract(x); return (floor(x) + smoothstep(.42, .58, f)) / n; }
vec3 heat(float t) { t = mix(t, st(t, 5.), uToon * .85); float s = Ff.x * .16; vec3 c = mix(lin(uF[2]), lin(uF[1]), smoothstep(.04, .42 + s, t)); c = mix(c, lin(uF[0]), smoothstep(.40 + s, 1.05, t)); return c * 7.5 * pow(max(t, 0.), uDot + uLoop > .5 ? 1.4 : 2.3); }      // a fire ball that cools goes dark, not red
vec2 cell(vec2 u, float f) { return (vec2(mod(f, 8.), floor(f / 8.)) + clamp(u, .004, .996)) / 8.; }
void main() {
  if (uDot > .5) { float l = length(q), s = mix(1., .35, clamp(E.w, 0., 1.)); float g = exp(-l * l * 7. * s) + .30 * exp(-l * l * 2.4) - .05; if (l > 1. || g <= 0.) discard; g = mix(g, smoothstep(.75, .65, l), uToon); g = min(g, 1.) * C.a; if (vY > Ff.z) discard;
    if (D.x > .001) { vec3 k = heat(D.x * mix(.42, 1., smoothstep(.0, .75, g))); o0 = vec4(0., 0., 0., g * (1. - D.w) * .7); o1 = vec4(k * g, g * (1. - D.w) * .7); } else { vec3 k = lin(C.rgb); if (D.w > 0.) { o0 = vec4(k * g * (1. - D.w), g * (1. - D.w)); o1 = vec4(k * g * D.w * 1.6, 0.); } else { o0 = vec4(mix(k, uHaze, Ff.y) * g * uK, g); o1 = vec4(0., 0., 0., g); } } return; }
  vec2 u = q * .5 + .5; if (B.w > .5) u.x = 1. - u.x; float f0 = min(floor(B.z), 63.), k = fract(B.z), f1 = uLoop > .5 ? mod(f0 + 1., 64.) : min(f0 + 1., 63.);
  vec4 A = mix(textureLod(uA, vec3(cell(u, f0), B.y), E.w), textureLod(uA, vec3(cell(u, f1), B.y), E.w), k), Z = mix(textureLod(uB, vec3(cell(u, f0), B.y), E.w), textureLod(uB, vec3(cell(u, f1), B.y), E.w), k);
  { vec2 b = min(u, 1. - u); float g = smoothstep(0., .07, b.x) * smoothstep(0., .07, uLoop > .5 ? u.y : b.y); A.a *= g; Z.a *= g; }      // no map ends in a straight edge
  if (Ff.w > 0.) { float g = smoothstep(.02, Ff.w, 1. - u.y) * smoothstep(0., .12, u.x) * smoothstep(0., .12, 1. - u.x); A.a *= g; Z.a *= sqrt(g); }
  float a = clamp((A.a - E.z * (1. - A.a * .55)) / (1. - E.z * .8), 0., 1.), gr = 1. - smoothstep(-.30, .06, vG); if (Ff.z < 1e8) a *= gr;
  a = mix(a, smoothstep(.30, .36, a), uToon); a = mix(a, 1. - (1. - a) * (1. - a), uBody);
  if (uBody > .7) { float w = mix(textureLod(uB, vec3(cell(u, f0), B.y), E.w + 3.6).a, textureLod(uB, vec3(cell(u, f1), B.y), E.w + 3.6).a, k); Z.a = sqrt(mix(Z.a * Z.a, w * w * 1.25, .62) * smoothstep(0., .25, A.a + Z.a)); }      // burning gas glows as a whole, the threads only give it detail
  float h = Z.a * Z.a * 1.2 * D.x; if (Ff.z < 1e8) h *= gr; if (a < .003 && h < .004) discard;
  // the light, turned into the particle's own space
  vec3 L = vec3(uL.x * rt.x + uL.y * rt.y, uL.x * rt.y - uL.y * rt.x, uL.z); vec2 H = vec2(E.x * rt.x + E.y * rt.y, E.x * rt.y - E.y * rt.x), U = vec2(-rt.y, rt.x); if (B.w > .5) { L.x = -L.x; H.x = -H.x; U.x = -U.x; }
  #define SIX(v) (A.r * max((v).x, 0.) + Z.r * max(-(v).x, 0.) + A.g * max((v).y, 0.) + Z.g * max(-(v).y, 0.) + Z.b * max((v).z, 0.) + A.b * max(-(v).z, 0.))
  float sun = SIX(L); sun = mix(sun, sun * sun * 1.5, .55); float sk = SIX(vec3(U, 0.)), dn = SIX(vec3(-U, 0.)), fr = SIX(vec3(H, .45)); fr = fr * fr * 1.3; float lum = sun * D.y * uL.w * 1.75 + (sk * mix(.45, 1., D.y) * .42 + dn * .16) * uSun.x; lum = mix(lum, st(lum, 3.2), uToon);
  vec3 c = lin(C.rgb) * (lum * vec3(1.03, 1., .96) * uK + lin(uF[1]) * fr * D.z * uSun.y * 1.7); float top = max(c.r, max(c.g, c.b)); if (top > .5) c *= (.5 + .42 * (1. - exp((.5 - top) / .42))) / top; c = mix(c, uHaze, Ff.y); vec3 em = h > .002 ? heat(h) * smoothstep(0., .04, h) * min(1., C.a * 1.4) : vec3(0.);
  float al = a * C.a, cv = al * (1. - D.w); o0 = vec4(c * al * (1. - D.w * .6), cv); o1 = vec4(em, cv); }`;
const FULL = `#version 300 es
out vec2 uv; void main() { vec2 p = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.); uv = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }`;
const FB = `#version 300 es
precision highp float; in vec2 uv; uniform sampler2D s; out vec4 o; void main() { vec3 c = texture(s, uv).rgb; o = vec4(min(c, vec3(12.)) * smoothstep(.10, 1.2, max(c.r, max(c.g, c.b))), 1.); }`;
const FC = `#version 300 es
precision highp float; in vec2 uv; uniform sampler2D s0, s1, gl; uniform float uGlow; out vec4 o;
vec3 cub(vec2 u, float l) { vec2 r = vec2(textureSize(gl, int(l))), x = u * r - .5, f = fract(x); x -= f; vec2 w0 = (1. - f) * (1. - f) * (1. - f) / 6., w1 = (4. - 6. * f * f + 3. * f * f * f) / 6., w3 = f * f * f / 6., w2 = 1. - w0 - w1 - w3, g0 = w0 + w1, g1 = w2 + w3, a = (x - .5 + w1 / g0) / r, b = (x + 1.5 + w3 / g1) / r;
  return (textureLod(gl, a, l).rgb * g0.x + textureLod(gl, vec2(b.x, a.y), l).rgb * g1.x) * g0.y + (textureLod(gl, vec2(a.x, b.y), l).rgb * g0.x + textureLod(gl, b, l).rgb * g1.x) * g1.y; }
vec3 film(vec3 c) { float m = max(c.r, max(c.g, c.b)); vec3 t = c / (1. + m * .62); t = mix(t, vec3(m / (1. + m * .62)), smoothstep(3., 16., m) * .6); c = t * 1.42; return pow(clamp((c * (2.35 * c + .012)) / (c * (2.2 * c + .60) + .115), 0., 1.), vec3(1. / 2.2)); }
void main() { vec4 S = texture(s0, uv); vec3 E = texture(s1, uv).rgb, G = vec3(0.); if (uGlow > 0.) for (int i = 1; i < 7; i++) G += cub(uv, float(i)) * .05; E += G * uGlow;
  vec3 e = film(E), c = S.a > .002 ? pow(clamp(S.rgb / S.a, 0., 1.), vec3(1. / 2.2)) * S.a : S.rgb; float m = max(e.r, max(e.g, e.b)); 
  // the fire covers what is behind it as far as it is bright: it reads on a dark night and on a white sky
  float n = (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5) / 200.; e += n * step(.004, m); o = vec4(c * (1. - m) + e, 1. - (1. - S.a) * (1. - m * .96)); }`;
interface Tex { a: WebGLTexture; b: WebGLTexture }
interface Buf { fb: WebGLFramebuffer; s0: WebGLTexture; s1: WebGLTexture; gfb: WebGLFramebuffer; g: WebGLTexture; w: number; h: number }
const IMG = new Map<string, Promise<ImageBitmap[]>>();      // the pictures are read once for the whole app
const load = (kind: string) => { let p = IMG.get(kind); if (!p) IMG.set(kind, (p = Promise.all(["1_a", "2_a", "1_b", "2_b"].map(async (q) => { const r = await fetch(`./vfx/${kind}${q}.webp`); if (!r.ok) throw new Error("effect map " + kind + q); return createImageBitmap(await r.blob(), { premultiplyAlpha: "none", colorSpaceConversion: "none" }); })))); return p; };
export class RealGL {
  private P = new Map<string, { p: WebGLProgram; L: Record<string, WebGLUniformLocation | null> }>(); private T = new Map<string, Tex>(); private busy = new Map<string, Promise<void>>(); private buf: Buf | null = null; private vao: WebGLVertexArrayObject; private vb: WebGLBuffer; private none: WebGLVertexArrayObject; private dead = false;
  constructor(private gl: WebGL2RenderingContext, private ready: () => void) {
    this.vao = gl.createVertexArray()!; this.vb = gl.createBuffer()!; this.none = gl.createVertexArray()!; gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.vb); for (let i = 0; i < 6; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, REAL * 4, i * 16); gl.vertexAttribDivisor(i, 1); }
  }
  get waiting() { return this.busy.size; }
  async idle() { while (this.busy.size) await Promise.all([...this.busy.values()]); }
  private prog(vs: string, fs: string, us: string[]) {
    let q = this.P.get(fs); if (q) return q; const gl = this.gl, c = (t: number, s: string) => { const x = gl.createShader(t)!; gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x) || "effect shader"); return x; };
    const p = gl.createProgram()!; gl.attachShader(p, c(gl.VERTEX_SHADER, vs)); gl.attachShader(p, c(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || "effect link"); q = { p, L: Object.fromEntries(us.map((u) => [u, gl.getUniformLocation(p, u)])) }; this.P.set(fs, q); return q;
  }
  // the maps of a kind; null = still loading (the picture is drawn again when they are there)
  private tex(kind: string): Tex | null {
    const t = this.T.get(kind); if (t) return t; if (!KINDS.includes(kind) || this.busy.has(kind)) return null;
    this.busy.set(kind, load(kind).then((im) => { if (this.dead) return; const gl = this.gl, mk = (l: ImageBitmap[]) => { const x = gl.createTexture()!; gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, x); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 5, gl.RGBA8, CELL * ROW, CELL * ROW, l.length); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); l.forEach((b, i) => gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, CELL * ROW, CELL * ROW, 1, gl.RGBA, gl.UNSIGNED_BYTE, b)); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, k, v); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); return x; }; this.T.set(kind, { a: mk(im.slice(0, 2)), b: mk(im.slice(2)) }); })
      .catch((e) => { console.error(e); IMG.delete(kind); }).finally(() => { this.busy.delete(kind); if (!this.dead) this.ready(); })); return null;
  }
  private target(w: number, h: number): Buf {
    const gl = this.gl, o = this.buf; if (o && o.w === w && o.h === h) return o; if (o) this.drop(o);
    const t = (W: number, H: number, l: number) => { const x = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, x); gl.texStorage2D(gl.TEXTURE_2D, l, gl.RGBA16F, W, H); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, l > 1 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return x; };
    gl.activeTexture(gl.TEXTURE0); const s0 = t(w, h, 1), s1 = t(w, h, 1), gw = Math.max(64, w >> 1), gh = Math.max(64, h >> 1), g = t(gw, gh, 7), fb = gl.createFramebuffer()!, gfb = gl.createFramebuffer()!; gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, s0, 0); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, s1, 0); gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]); gl.bindFramebuffer(gl.FRAMEBUFFER, gfb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, g, 0);
    return (this.buf = { fb, s0, s1, gfb, g, w, h });
  }
  // the layers of one effect together, onto whatever is being painted now
  draw(L: { r: RealFx; glob: number }[], W: number, H: number, view: { x: number; y: number; k: number }, haze: number[]): number {
    const gl = this.gl, back = gl.getParameter(gl.FRAMEBUFFER_BINDING) as WebGLFramebuffer | null, sc = Math.min(1, 1600 / Math.max(W, H)), w = Math.max(2, Math.round(W * sc)), h = Math.max(2, Math.round(H * sc)), T = this.target(w, h); let calls = 0, glow = 0;
    gl.bindFramebuffer(gl.FRAMEBUFFER, T.fb); gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const q = this.prog(VS, FS, ["uView", "uSize", "uA", "uB", "uF", "uHaze", "uL", "uSun", "uDot", "uLoop", "uToon", "uK", "uBody"]); gl.useProgram(q.p); gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.vb); gl.uniform3f(q.L.uView, view.k * sc, view.x, view.y); gl.uniform2f(q.L.uSize, w, h); gl.uniform1i(q.L.uA, 0); gl.uniform1i(q.L.uB, 1); gl.uniform3f(q.L.uHaze, haze[0] ** 2.2, haze[1] ** 2.2, haze[2] ** 2.2);
    for (const { r, glob } of L) {
      const dot = r.kind === "dot", t = dot ? null : this.tex(r.kind); if (!dot && !t) continue; if (t) { gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t.b); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t.a); }
      const a = (r.ldir * Math.PI) / 180; gl.uniform4f(q.L.uL, Math.cos(a) * 0.86, Math.sin(a) * 0.86, 0.5, r.sun); gl.uniform2f(q.L.uSun, r.amb, r.firel); gl.uniform1f(q.L.uDot, dot ? 1 : 0); gl.uniform1f(q.L.uLoop, r.kind === "flame" ? 1 : 0); gl.uniform1f(q.L.uToon, r.toon); gl.uniform1f(q.L.uK, glob); gl.uniform1f(q.L.uBody, r.kind === "boom" ? 0.8 : r.kind === "smoke" ? 0.45 : 0); gl.uniform3fv(q.L.uF, r.fire.flat());
      gl.bufferData(gl.ARRAY_BUFFER, r.data.subarray(0, r.n * REAL), gl.STREAM_DRAW); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, r.n); calls++; glow = Math.max(glow, r.glow);
    }
    gl.bindVertexArray(this.none); gl.disable(gl.BLEND); gl.activeTexture(gl.TEXTURE0);
    if (glow > 0) { const b = this.prog(FULL, FB, ["s"]); gl.useProgram(b.p); gl.bindFramebuffer(gl.FRAMEBUFFER, T.gfb); gl.viewport(0, 0, Math.max(64, w >> 1), Math.max(64, h >> 1)); gl.bindTexture(gl.TEXTURE_2D, T.s1); gl.uniform1i(b.L.s, 0); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindTexture(gl.TEXTURE_2D, T.g); gl.generateMipmap(gl.TEXTURE_2D); calls++; }
    const c = this.prog(FULL, FC, ["s0", "s1", "gl", "uGlow"]); gl.useProgram(c.p); gl.bindFramebuffer(gl.FRAMEBUFFER, back); gl.viewport(0, 0, W, H); [T.s0, T.s1, T.g].forEach((x, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, x); }); gl.uniform1i(c.L.s0, 0); gl.uniform1i(c.L.s1, 1); gl.uniform1i(c.L.gl, 2); gl.uniform1f(c.L.uGlow, glow);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.activeTexture(gl.TEXTURE0); return calls + 1;
  }
  private drop(o: Buf) { const gl = this.gl; for (const x of [o.s0, o.s1, o.g]) gl.deleteTexture(x); gl.deleteFramebuffer(o.fb); gl.deleteFramebuffer(o.gfb); }
  dispose() { this.dead = true; if (this.buf) this.drop(this.buf); this.buf = null; for (const t of this.T.values()) { this.gl.deleteTexture(t.a); this.gl.deleteTexture(t.b); } this.T.clear(); }
}
