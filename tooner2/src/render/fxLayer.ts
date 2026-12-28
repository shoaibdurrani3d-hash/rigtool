// VFX areas (F1): the picture of where an effect may show (white = here), and a layer to paint something apart and put it back through a mask.
import { affInv, affMul, camAff, pathOf, worldAff, type Aff } from "../core/geom";
import { areaNodes, type FxArea } from "../core/fxArea";
import { BN, burnLevel, burnMap, burnOf, burnVal } from "../core/fxBurn";
import type { Scene, SceneNode } from "../core/types";

const VS = `#version 300 es
out vec2 uv; void main() { vec2 p = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.); uv = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }`;
export function program(gl: WebGL2RenderingContext, vs: string, fs: string): WebGLProgram {
  const p = gl.createProgram()!; for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) { const h = gl.createShader(t)!; gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) console.error("fx layer shader", gl.getShaderInfoLog(h)); gl.attachShader(p, h); gl.deleteShader(h); }
  gl.linkProgram(p); return p;
}
export const FULL_VS = VS;
export class AreaMasks {
  private T = new Map<string, { t: WebGLTexture; used: number }>(); private cv: HTMLCanvasElement | OffscreenCanvas | null = null; private n = 0;
  constructor(private gl: WebGL2RenderingContext) {}
  // the mask of one effect for this view (null = it shows everywhere)
  get(s: Scene, a: FxArea | undefined, depth: number, cam: Scene["camera"], W: number, H: number, view: { x: number; y: number; k: number }): { key: string; tex: WebGLTexture } | null {
    if (!a?.areas.length) return null; const L = areaNodes(s, a); if (!L.length) return null; const sc = Math.min(1, 1280 / Math.max(W, H)), w = Math.max(2, Math.round(W * sc)), h = Math.max(2, Math.round(H * sc)), k = view.k * sc, C = camAff(cam, s.frame.w, s.frame.h, depth), M = L.map((n) => affMul(C, worldAff(s, n, false)));
    const key = JSON.stringify([w, h, view.x, view.y, k, a.inv ? 1 : 0, a.soft ?? 0, L.map((n, i) => [n.geom, n.stroke?.width ?? 0, M[i]])]), hit = this.T.get(key); if (hit) { hit.used = ++this.n; return { key, tex: hit.t }; }
    const cv = (this.cv ??= typeof document !== "undefined" ? document.createElement("canvas") : new OffscreenCanvas(2, 2)); cv.width = w; cv.height = h; const x = cv.getContext("2d") as CanvasRenderingContext2D; x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, w, h);
    if (a.inv) { x.fillStyle = "#fff"; x.fillRect(0, 0, w, h); x.globalCompositeOperation = "destination-out"; } const b = Math.min(120, (a.soft ?? 0) * k * 0.5); x.filter = b > 0.3 ? `blur(${b.toFixed(2)}px)` : "none"; x.fillStyle = x.strokeStyle = "#fff"; x.lineCap = x.lineJoin = "round";
    L.forEach((n, i) => { const m = M[i]; x.setTransform(k * m[0], k * m[1], k * m[2], k * m[3], k * (m[4] - view.x) + w / 2, k * (m[5] - view.y) + h / 2); const p = pathOf(n.geom); if (n.stroke) { x.lineWidth = n.stroke.width; x.stroke(p); } else x.fill(p); }); x.filter = "none"; x.globalCompositeOperation = "source-over";
    const gl = this.gl, t = gl.createTexture()!; gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv as TexImageSource); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    for (const [q, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, q, v); gl.activeTexture(gl.TEXTURE0);
    if (this.T.size >= 12) { let o = "", m = Infinity; for (const [q, v] of this.T) if (v.used < m) { m = v.used; o = q; } gl.deleteTexture(this.T.get(o)!.t); this.T.delete(o); }
    this.T.set(key, { t, used: ++this.n }); return { key, tex: t };
  }
  dispose() { for (const v of this.T.values()) this.gl.deleteTexture(v.t); this.T.clear(); }
}
// something painted apart, then put onto the picture through a mask
const FS = `#version 300 es
precision highp float; in vec2 uv; uniform sampler2D s, m; out vec4 o; void main() { o = texture(s, uv) * texture(m, uv).a; }`;
export class ApartLayer {
  private fb: WebGLFramebuffer | null = null; tex: WebGLTexture | null = null; private z = [0, 0]; private back: WebGLFramebuffer | null = null; private p: WebGLProgram | null = null; private vao: WebGLVertexArrayObject | null = null;
  constructor(private gl: WebGL2RenderingContext) {}
  begin(W: number, H: number) {
    const gl = this.gl; this.back = gl.getParameter(gl.FRAMEBUFFER_BINDING) as WebGLFramebuffer | null;
    if (!this.tex || this.z[0] !== W || this.z[1] !== H) { if (this.tex) gl.deleteTexture(this.tex); this.tex = gl.createTexture()!; gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, W, H); for (const [q, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, q, v); gl.activeTexture(gl.TEXTURE0); this.fb ??= gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tex, 0); this.z = [W, H]; }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb); gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
  }
  // back to the picture; the caller draws with its own program (put) or through a mask (through)
  end(W: number, H: number) { const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, this.back); gl.viewport(0, 0, W, H); gl.bindVertexArray((this.vao ??= gl.createVertexArray())); gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); }
  through(mask: WebGLTexture, W: number, H: number) { const gl = this.gl; this.end(W, H); this.p ??= program(gl, VS, FS); gl.useProgram(this.p); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, mask); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.uniform1i(gl.getUniformLocation(this.p, "s"), 0); gl.uniform1i(gl.getUniformLocation(this.p, "m"), 1); gl.drawArrays(gl.TRIANGLES, 0, 3); }
  dispose() { const gl = this.gl; if (this.tex) gl.deleteTexture(this.tex); if (this.fb) gl.deleteFramebuffer(this.fb); if (this.p) gl.deleteProgram(this.p); }
}

// ---- burn away / fall apart (core/fxBurn.ts): an object painted apart comes back eaten by its map, with a glowing edge and a burnt border
const BFS = `#version 300 es
precision highp float; in vec2 uv; uniform sampler2D s; uniform highp sampler2D F; uniform vec3 V; uniform vec2 Z; uniform vec4 I0; uniform vec4 I1; uniform vec4 B; uniform float T, uE, uG, uC, uD, uS, uK, uT; uniform vec3 hot, emb, ash; out vec4 o;
float h2(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h2(i), h2(i + vec2(1., 0.)), f.x), mix(h2(i + vec2(0., 1.)), h2(i + vec2(1., 1.)), f.x), f.y); }
float map(vec2 l) { return texture(F, clamp((l - B.xy) / B.zw, .002, .998)).r; }
void main() {
  vec2 w = vec2(V.x + (uv.x - .5) * Z.x / V.z, V.y + (.5 - uv.y) * Z.y / V.z), l = vec2(I0.x * w.x + I0.y * w.y + I0.z, I1.x * w.x + I1.y * w.y + I1.z); float px = length(vec2(I0.x, I1.x)) / V.z, e = max(B.z, B.w) / ${BN}.;      // l = the object's own space; px = one pixel in it
  float f = map(l); vec2 g = vec2(map(l + vec2(e, 0.)) - map(l - vec2(e, 0.)), map(l + vec2(0., e)) - map(l - vec2(0., e))) / (2. * e); float gl = max(length(g), .18 / max(B.z, B.w));
  float fine = (vn(l / max(px * 3., e * .55)) - .5) * .65 + (vn(l / max(px * 1.5, e * .22)) - .5) * .35, d = (f - T) / gl + fine * min(e * 1.6, uC * .3 + e * .5);      // how far the front still is, in the object's units
  if (d < -px * 1.5) { o = vec4(0.); return; }
  float st = smoothstep(0., .04, T + .03), ch = 1. - smoothstep(uE * .5, uE + uC + 1e-3, d + (vn(l / (e * 2.2)) - .5) * uC * .55); vec2 q = uv; if (uS > 0.) { vec2 c = vec2(vn(l / (e * 3.) + vec2(uT * .7, 0.)), vn(l / (e * 3.) + vec2(7.7, uT * .6))) - .5; q += c * uS * ch * ch * 2. / px / Z * vec2(1., -1.); }
  vec4 c = texture(s, q); if (c.a <= .002) { o = vec4(0.); return; }
  float a = smoothstep(-px, px, d), bk = ch * uD * st; c.rgb = mix(c.rgb, (ash * (.75 + .5 * vn(l / (e * .8)))) * c.a * mix(1., .35 + .9 * dot(c.rgb / c.a, vec3(.3, .59, .11)), .35), bk);
  if (uG > 0. && uE > 0.) { float fl = .72 + .5 * vn(l / (e * 1.4) + vec2(0., -uT * 2.6)), x = clamp(1. - d / uE, 0., 1.), r = x * x * (3. - 2. * x) * fl * st, gr = exp(-max(d - uE * .4, 0.) / (uE * 1.5 + 1e-3)) * .35 * fl * st, sp = step(.93, h2(floor(l / (e * .5)))) * smoothstep(.46, .12, length(fract(l / (e * .5)) - .5)) * ch * (.5 + .5 * sin(uT * 5. + h2(floor(l / (e * .5))) * 40.)) * st; vec3 em = mix(emb, hot, smoothstep(.45, .95, r)); c.rgb += (em * r * 1.25 + emb * (gr + sp * .5)) * uG * c.a / uK; }
  o = c * a; }`;
export interface BurnDraw { id: string; n: SceneNode; m: Aff; a: number }
export class BurnGL {
  private layer: ApartLayer; private p: WebGLProgram | null = null; private L: Record<string, WebGLUniformLocation | null> = {}; private T = new Map<number, WebGLTexture>();
  constructor(private gl: WebGL2RenderingContext) { this.layer = new ApartLayer(gl); }
  begin(W: number, H: number) { this.layer.begin(W, H); }
  end(s: Scene, b: BurnDraw, W: number, H: number, view: { x: number; y: number; k: number }, time: number) {
    const gl = this.gl, B = burnOf(b.n)!, M = burnMap(s, b.n); this.layer.end(W, H); if (!this.p) { this.p = program(gl, VS, BFS); for (const u of ["s", "F", "V", "Z", "I0", "I1", "B", "T", "uE", "uG", "uC", "uD", "uS", "uK", "uT", "hot", "emb", "ash"]) this.L[u] = gl.getUniformLocation(this.p, u); }
    const L = this.L, num = (k: string) => Number(burnVal(B, k)), rgb = (k: string) => { const v = parseInt(String(burnVal(B, k)).replace("#", "").slice(0, 6), 16) || 0; return [(v >> 16 & 255) / 255, (v >> 8 & 255) / 255, (v & 255) / 255] as const; }; gl.useProgram(this.p); gl.activeTexture(gl.TEXTURE1); if (M) gl.bindTexture(gl.TEXTURE_2D, this.map(M.id, M.F)); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.layer.tex);
    const I = affInv(b.m), x = B.box; gl.uniform1i(L.s, 0); gl.uniform1i(L.F, 1); gl.uniform3f(L.V, view.x, view.y, view.k); gl.uniform2f(L.Z, W, H); gl.uniform4f(L.I0, I[0], I[2], I[4], 0); gl.uniform4f(L.I1, I[1], I[3], I[5], 0); gl.uniform4f(L.B, x[0], x[1], x[2] - x[0], x[3] - x[1]); gl.uniform1f(L.T, M ? burnLevel(b.a) : -9);
    gl.uniform1f(L.uE, num("edge")); gl.uniform1f(L.uG, num("glow")); gl.uniform1f(L.uC, num("char")); gl.uniform1f(L.uD, num("dark")); gl.uniform1f(L.uS, num("shift")); gl.uniform1f(L.uK, 1); gl.uniform1f(L.uT, time); gl.uniform3f(L.hot, ...rgb("hot")); gl.uniform3f(L.emb, ...rgb("ember")); gl.uniform3f(L.ash, ...rgb("ash")); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  private map(id: number, F: Float32Array): WebGLTexture {
    const gl = this.gl; let t = this.T.get(id); if (t) return t; if (this.T.size > 12) { const k = this.T.keys().next().value!; gl.deleteTexture(this.T.get(k)!); this.T.delete(k); } t = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, BN, BN, 0, gl.RED, gl.FLOAT, F);
    for (const [q, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, q, v); this.T.set(id, t); return t;
  }
  dispose() { this.layer.dispose(); for (const t of this.T.values()) this.gl.deleteTexture(t); this.T.clear(); if (this.p) this.gl.deleteProgram(this.p); }
}
