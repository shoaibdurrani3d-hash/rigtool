// Draws shader effects (core/shaderFx.ts). The carrier's silhouette is rasterised once (per look / pose) into a small mask - red = a soft
// version (the energy, falling off to the edge), green = the sharp one - and one quad per pass runs the effect shader over it.
import type { Id, Scene } from "../core/types";
import { affApply, contentKey, geomBox, hashStr, paintShape, type Aff } from "../core/geom";
import { sfxVal, type SfxPass } from "../core/shaderFx";
import { leaves } from "./particlesGL";

const VS = `#version 300 es
precision highp float;
uniform vec4 uBox; uniform vec3 uA, uB; uniform vec3 uView; uniform vec2 uSize; out vec2 vUV;
const vec2 Q[6] = vec2[6](vec2(0.,0.), vec2(1.,0.), vec2(0.,1.), vec2(1.,0.), vec2(1.,1.), vec2(0.,1.));
void main() { vec2 q = Q[gl_VertexID], l = mix(uBox.xy, uBox.zw, q), w = vec2(dot(uA, vec3(l, 1.)), dot(uB, vec3(l, 1.))); vUV = q;
  vec2 s = (w - uView.yz) * uView.x + uSize * .5; gl_Position = vec4(s.x / uSize.x * 2. - 1., 1. - s.y / uSize.y * 2., 0., 1.); }`;
const FS = `#version 300 es
precision highp float;
in vec2 vUV; uniform sampler2D uM; uniform vec2 uAsp, uDir; uniform float uTime, uScale, uSpeed, uWarp, uErode, uHoles, uReach, uTaper, uGrow, uSoft, uRim, uB0, uB1, uOp, uAddK, uGlob, uInside, uStreak, uCurl, uSway, uAmt, uTipFade, uTipCol, uDetail, uOut; uniform int uNoise; uniform vec3 uC0, uC1, uC2, uRimC; out vec4 o;
vec2 h2(vec2 p) { p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return fract(sin(p) * 43758.5453); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h2(i).x, h2(i + vec2(1., 0.)).x, f.x), mix(h2(i + vec2(0., 1.)).x, h2(i + 1.).x, f.x), f.y); }
float fbm(vec2 p) { return vn(p) * .55 + vn(p * 2.03 + 11.) * .3 + vn(p * 4.1 + 5.) * .15; }
float cells(vec2 p) { vec2 i = floor(p), f = fract(p); float d = 1.; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(float(x), float(y)); d = min(d, length(g + h2(i + g) - f)); } return d; }
void main() {
  vec2 perp = vec2(-uDir.y, uDir.x), p = vUV * uAsp; float al = dot(p, uDir), ac = dot(p, perp);
  // the pattern lives in flow space: across / along the direction, stretched along it (streaks) and moving with it
  vec2 q = vec2(ac / uScale, al / (uScale * uStreak) - uTime * uSpeed);
  vec2 cw = vec2(fbm(q * .55 + vec2(3.1, uTime * .11)), fbm(q * .55 + vec2(9.7, -uTime * .13))) - .5; q += cw * uCurl * 2.;      // curl: the pattern swirls
  float bend = (vn(q * 1.9 + 1.7) + vn(q * 3.7 + 8.3) - 1.) * uWarp, sway = sin(al / max(uScale, 1.) * 1.1 - uTime * uSpeed * 2.4 + cw.x * 3.) * uSway;
  vec2 fl = uDir;      // which way it streams here: the direction, turned outward from the shape (auras wrap round a body)
  if (uOut > 0.) { vec2 ex = 6. / uAsp; vec2 g = vec2(texture(uM, vUV + vec2(ex.x, 0.)).b - texture(uM, vUV - vec2(ex.x, 0.)).b, texture(uM, vUV + vec2(0., ex.y)).b - texture(uM, vUV - vec2(0., ex.y)).b); float gl = length(g); if (gl > .002) fl = normalize(mix(uDir, -g / gl, uOut)); }
  vec2 fp = vec2(-fl.y, fl.x);
  float e = 0., tt = 0.;      // the silhouette smeared against the flow: it streams off the shape, bends and thins out
  for (int k = 0; k < 12; k++) { float t = float(k) / 11.; vec2 s = vUV - (fl * uReach * uAmt * t + fp * (bend * (.2 + .8 * t) + sway * t * t)) / uAsp; float m = texture(uM, s).r * (1. - t * uTaper); if (m > e) { e = m; tt = t; } }
  float f1 = fbm(q), n = uNoise == 1 ? min(1., cells(q * 1.3) * 1.5) : uNoise == 2 ? 1.25 * pow(abs(f1 * 2. - 1.), .75) + .15 * vn(q * 6.) * uDetail : uNoise == 3 ? 1. - 1.2 * pow(abs(f1 * 2. - 1.), .6) : f1 + (vn(q * 5.3 + 2.) - .5) * .25 * uDetail;
  float v = e + uGrow - n * uErode * (.2 + .55 * tt + .8 * (1. - e)) - (1. - uAmt) * 1.6;      // eaten more toward the tips and the edge; Amount dissolves it
  if (uHoles > 0.) v -= uHoles * smoothstep(.36, .1, cells(q * .8 + 17.)) * (.35 + .65 * tt) * 1.4;
  float sharp = texture(uM, vUV).g; if (uInside > .5 && uInside < 1.5) v = max(v, (sharp * 1.2 - (1. - sharp)) * step(.02, uAmt));
  float th = .2, aa = max(fwidth(v) * .8, uSoft * .25), a = smoothstep(th - aa, th + aa, v); if (uInside > 1.5) a *= 1. - sharp;
  a *= 1. - uTipFade * smoothstep(.15, 1., tt); if (a < .004) discard;
  float vc = v - uTipCol * tt * .5;      // the colours cool toward the tips
  vec3 c = mix(uC2, uC1, smoothstep(th + uB1 - aa, th + uB1 + aa, vc)); c = mix(c, uC0, smoothstep(th + uB0 - aa, th + uB0 + aa, vc));
  if (uRim > 0.) c = mix(uRimC, c, smoothstep(th + uRim - aa, th + uRim + aa, v));
  c *= uGlob; a *= uOp; o = vec4(c * a, a * (1. - uAddK));
}`;
const rgb = (c: string): [number, number, number] => { const v = parseInt(c.replace("#", "").slice(0, 6), 16) || 0; return [(v >> 16 & 255) / 255, (v >> 8 & 255) / 255, (v & 255) / 255]; };
interface Mask { tex: WebGLTexture; box: [number, number, number, number]; used: number }
export class ShaderFxGL {
  private prog: WebGLProgram; private vao: WebGLVertexArrayObject; private L: Record<string, WebGLUniformLocation | null> = {}; private masks = new Map<string, Mask>(); private tick = 0;
  constructor(readonly gl: WebGL2RenderingContext) {
    const sh = (t: number, s: string) => { const x = gl.createShader(t)!; gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x) || "fx shader"); return x; };
    const p = (this.prog = gl.createProgram()!); gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || "fx link");
    for (const u of ["uBox", "uA", "uB", "uView", "uSize", "uM", "uAsp", "uDir", "uTime", "uScale", "uSpeed", "uWarp", "uErode", "uHoles", "uReach", "uTaper", "uGrow", "uSoft", "uRim", "uB0", "uB1", "uOp", "uAddK", "uGlob", "uInside", "uStreak", "uCurl", "uSway", "uAmt", "uTipFade", "uTipCol", "uDetail", "uOut", "uNoise", "uC0", "uC1", "uC2", "uRimC"]) this.L[u] = gl.getUniformLocation(p, u);
    this.vao = gl.createVertexArray()!;
  }
  // the carrier's mask: its shapes as they stand now (a posed character: its parts where the pose puts them), with room around for the effect
  private mask(scene: Scene, id: Id, pad: number, spread: number): Mask | null {
    const list = leaves(scene, id).filter((q) => q.fill || q.stroke); if (!list.length) return null;
    const key = hashStr(list.map((q) => contentKey(q.geom, q.fill ? { type: "solid", color: "#fff" } : null, q.stroke ? { ...q.stroke, color: "#fff" } : null) + q.rel.map((v) => Math.round(v * 20)).join()).join("|")) + "@" + Math.round(pad / 16) + "," + Math.round(spread);
    let m = this.masks.get(key); if (m) { m.used = ++this.tick; return m; }
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const q of list) { const b = geomBox(q.geom), w = q.stroke ? q.stroke.width / 2 : 0; for (const [x, y] of [[b.x0 - w, b.y0 - w], [b.x1 + w, b.y0 - w], [b.x0 - w, b.y1 + w], [b.x1 + w, b.y1 + w]]) { const p = affApply(q.rel, x, y); x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); } }
    if (!(x1 > x0) || !(y1 > y0)) return null;
    const size = Math.min(x1 - x0, y1 - y0), box: Mask["box"] = [x0 - pad, y0 - pad, x1 + pad, y1 + pad], bw = box[2] - box[0], bh = box[3] - box[1], k = Math.min(1.5, 448 / Math.max(bw, bh)), W = Math.max(8, Math.ceil(bw * k)), H = Math.max(8, Math.ceil(bh * k));
    const draw = (col: string, blur: number) => { const c = new OffscreenCanvas(W, H), x = c.getContext("2d")!; if (blur > 0) x.filter = `blur(${blur.toFixed(1)}px)`; for (const q of list) { x.setTransform(k, 0, 0, k, -box[0] * k, -box[1] * k); x.transform(...q.rel); paintShape(x, q.geom, q.fill ? { type: "solid", color: col } : null, q.stroke ? { ...q.stroke, color: col, brush: undefined } : null); } return c; };
    const cv = new OffscreenCanvas(W, H), c = cv.getContext("2d")!; c.fillStyle = "#000"; c.fillRect(0, 0, W, H); c.globalCompositeOperation = "lighter";
    c.drawImage(draw("#ff0000", Math.max(1.5, Math.min(size * 0.3, spread) * k)), 0, 0); c.drawImage(draw("#00ff00", 0), 0, 0); c.drawImage(draw("#0000ff", Math.max(4, Math.min(size * 0.6, Math.max(60, spread * 2.5)) * k)), 0, 0);      // blue = a very soft one: which way is "out" far from the shape
    const gl = this.gl, tex = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, tex); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv);
    for (const [a, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, v);
    m = { tex, box, used: ++this.tick }; this.masks.set(key, m);
    if (this.masks.size > 40) { let old: string | null = null; for (const [a, q] of this.masks) if (old === null || q.used < this.masks.get(old)!.used) old = a; if (old) { gl.deleteTexture(this.masks.get(old)!.tex); this.masks.delete(old); } }
    return m;
  }
  // one pass; M = the carrier's matrix on the page; val reads a setting (its keys, else its value). Returns the draw calls made.
  draw(scene: Scene, id: Id, pass: SfxPass, val: (k: string) => number, M: Aff, time: number, fps: number, op: number, W: number, H: number, view: { x: number; y: number; k: number }, glob: number): number {
    const reach = val("reach"), warp = val("warp"), spread = Number(sfxVal(pass, "spread")), m = this.mask(scene, id, Math.ceil((reach * 1.05 + warp * 1.2 + spread * 1.5 + 24) / 16) * 16, spread); if (!m) return 0;
    const gl = this.gl, L = this.L, st = Math.max(1, Math.round(Number(sfxVal(pass, "step")))), t = Math.floor((time * fps) / st + 1e-6) * st / fps, a = (val("dir") * Math.PI) / 180, noise = String(sfxVal(pass, "noise"));
    gl.useProgram(this.prog); gl.bindVertexArray(this.vao); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, m.tex); gl.uniform1i(L.uM, 0);
    gl.uniform4f(L.uBox, ...m.box); gl.uniform3f(L.uA, M[0], M[2], M[4]); gl.uniform3f(L.uB, M[1], M[3], M[5]); gl.uniform3f(L.uView, view.k, view.x, view.y); gl.uniform2f(L.uSize, W, H);
    gl.uniform2f(L.uAsp, m.box[2] - m.box[0], m.box[3] - m.box[1]); gl.uniform2f(L.uDir, Math.cos(a), Math.sin(a)); gl.uniform1f(L.uTime, t);
    for (const [u, k] of [["uScale", "scale"], ["uSpeed", "speed"], ["uWarp", "warp"], ["uErode", "erode"], ["uHoles", "holes"], ["uReach", "reach"], ["uTaper", "taper"], ["uGrow", "grow"], ["uSoft", "soft"], ["uRim", "rim"], ["uB0", "b0"], ["uB1", "b1"], ["uAddK", "add"], ["uStreak", "streak"], ["uCurl", "curl"], ["uSway", "sway"], ["uAmt", "amt"], ["uTipFade", "tipFade"], ["uTipCol", "tipCol"], ["uDetail", "detail"], ["uOut", "out"]]) gl.uniform1f(L[u], val(k));
    gl.uniform1f(L.uOp, val("op") * op); gl.uniform1f(L.uGlob, sfxVal(pass, "lit") ? glob : 1); { const b = sfxVal(pass, "body"); gl.uniform1f(L.uInside, b === "solid" ? 1 : b === "outside" ? 2 : 0); } gl.uniform1i(L.uNoise, noise === "cells" ? 1 : noise === "sharp" ? 2 : noise === "wisps" ? 3 : 0);
    for (const [u, k] of [["uC0", "c0"], ["uC1", "c1"], ["uC2", "c2"], ["uRimC", "rimC"]]) gl.uniform3fv(L[u], rgb(String(sfxVal(pass, k))));
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.drawArrays(gl.TRIANGLES, 0, 6); return 1;
  }
}
