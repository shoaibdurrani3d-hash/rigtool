// GPU vector raster, part 2 (owner 2026-12-24, Dexter characters): the shapes gpuRaster.ts leaves out - linear / radial gradients, blur, and
// shapes cut by others (clip masks, the soft inner shade, merged outlines at joints) - also drawn on the GPU in the same frame. Before, they
// went to the raster workers and came a frame or more late: while a shaded character turned, fills were missing.
// A job = its colours (drawn like in gpuRaster) x its mask (the masks' outlines, the strongest wins), each blurred on the GPU when it is soft.
// Soft parts are drawn smaller (a blur hides nothing but detail): cheap at any zoom. The result is copied into the job's atlas slot.
import type { Geom, Paint } from "../core/types";
import { affApply, affScale } from "../core/geom";
import { pathsOfGeom } from "../core/paths";
import { fanTris, flatten, GPU_MAX, parseColor, SCR, strokeTris, type GpuJob, type GpuRaster } from "./gpuRaster";
import type { MaskItem, RasterJob } from "./raster";

const STOPS = 8;
const VS = `#version 300 es
layout(location=0) in vec2 aP; uniform float uS;
void main() { gl_Position = vec4(aP * uS - 1.0, 0.0, 1.0); }`;
// uT: 0 = one colour, 1 = linear, 2 = radial, 3 = a value that fades out to the rim of a circle (merged outlines at joints)
const FS = `#version 300 es
precision highp float; uniform int uT, uN; uniform vec4 uC, uG, uSC[${STOPS}]; uniform float uSA[${STOPS}]; out vec4 o;
void main() {
  if (uT == 0) { o = uC; return; }
  vec2 p = gl_FragCoord.xy;
  if (uT == 3) { float d = distance(p, uG.xy); o = vec4(uC.a * (uG.w >= uG.z ? step(d, uG.z) : clamp((uG.z - d) / (uG.z - uG.w), 0.0, 1.0))); return; }
  vec2 a = uG.zw - uG.xy; float t = uT == 1 ? dot(p - uG.xy, a) / max(1e-6, dot(a, a)) : distance(p, uG.xy) / max(1e-3, uG.z);
  vec4 c = uSC[0]; for (int i = 1; i < uN; i++) { float s0 = uSA[i - 1], s1 = uSA[i]; if (t >= s1) c = uSC[i]; else if (t > s0) { c = mix(uSC[i - 1], uSC[i], (t - s0) / max(1e-6, s1 - s0)); break; } else break; }
  o = vec4(c.rgb * c.a, c.a);
}`;
const PVS = `#version 300 es
layout(location=0) in vec2 aP; uniform float uS; void main() { gl_Position = vec4(aP * uS - 1.0, 0.0, 1.0); }`;
const BLUR = `#version 300 es
precision highp float; uniform sampler2D uX; uniform vec2 uD; uniform float uSig; uniform vec4 uB; uniform vec2 uO; out vec4 o;
void main() { vec2 p = gl_FragCoord.xy + uO; vec4 c = vec4(0.0); float w = 0.0; int R = int(ceil(uSig * 2.8));
  for (int i = -R; i <= R; i++) { float g = exp(-0.5 * float(i * i) / (uSig * uSig)); vec2 q = p + uD * float(i); if (q.x > uB.x && q.x < uB.z && q.y > uB.y && q.y < uB.w) c += texelFetch(uX, ivec2(q), 0) * g; w += g; }
  o = c / w; }`;
// colour x mask: uA = where (scratch pixels), scale; each side clamped to its own piece
const COMP = `#version 300 es
precision highp float; uniform sampler2D uX, uM; uniform vec2 uO; uniform vec4 uA, uMB, uCB, uA2, uMB2; uniform vec2 uK; uniform int uMode; out vec4 o;
vec4 at(sampler2D t, vec2 org, float k, vec4 b) { return texture(t, clamp(org + (gl_FragCoord.xy - uO) * k, b.xy + 0.5, b.zw - 0.5) / ${SCR}.0); }
void main() { vec4 c = at(uX, uA.xy, uK.x, uCB); if (uMode > 0) { float m = at(uM, uA.zw, uK.y, uMB).a; c *= uMode == 1 ? m : 1.0 - m; } if (uA2.w > 0.0) c *= at(uM, uA2.xy, uA2.z, uMB2).a; o = c; }`;      // (uA2: a second mask, both cut)

const stopsOf = (p: Extract<Paint, { type: "linear" | "radial" }>) => [...p.stops].sort((a, b) => a.at - b.at);
const paintOk = (p: Paint | null): boolean => !p || (p.type === "solid" ? !!parseColor(p.color) : (p.type === "linear" || p.type === "radial") && p.stops.length > 0 && p.stops.length <= STOPS && p.stops.every((q) => !!parseColor(q.color)));
const geomOk = (g: Geom): boolean => g.type !== "text" && (g.type !== "multi" || g.parts.every((q) => q.type !== "text" && q.type !== "multi"));
/** can this job be drawn here (what gpuCan leaves out)? Text, textures, brush strokes, dashes, bump, glow, brightness masks stay on the CPU path */
export function gpuSoftCan(j: RasterJob): boolean {
  if (j.glow || j.bump || !geomOk(j.geom) || !paintOk(j.fill)) return false;
  if (j.stroke && (j.stroke.dash || j.stroke.brush || !parseColor(j.stroke.color))) return false;
  const M = j.mask; if (!M) return true;
  if (M.mode !== "alpha" || !M.items.length || M.items.length > 60) return false; const bl = M.items[0].blur ?? 0;
  if (M.also && !M.also.every((m) => geomOk(m.geom) && m.fill?.type !== "texture")) return false;
  return M.items.every((m) => geomOk(m.geom) && m.fill?.type !== "texture" && !m.shrink && Math.abs((m.blur ?? 0) - bl) < 1e-6);
}

interface Draw { first: number; count: number; rule: "nonzero" | "evenodd" | "stroke"; cover: number; u: (gl: WebGL2RenderingContext) => void }
interface Shelf { x: number; y: number; h: number }
const place = (s: Shelf, w: number, h: number): [number, number] | null => { let { x, y, h: rh } = s; if (x + w > SCR) { x = 0; y += rh + 2; rh = 0; } if (y + h > SCR || w > SCR) return null; s.x = x + w + 2; s.y = y; s.h = Math.max(rh, h); return [x, y]; };
interface Piece { x: number; y: number; w: number; h: number; s: number; sig: number; mg: number }      // mg = room round it (what lies just outside counts in a blur) - on its sheet; s = how much smaller it is drawn; sig = its blur there (px)
interface Item { q: GpuJob; col: Piece; msk: Piece | null; msk2: Piece | null; out: [number, number] }
/** a blurred piece is drawn smaller, so the blur needs few steps */
const small = (sig: number) => Math.max(1, sig / 2.5);
/** a sharp piece is drawn twice as big and averaged down (16 samples per pixel): with 4 samples a line thinner than a pixel looked dotted */
export const twice = (j: RasterJob, k: number, pw: number, ph: number) => pw * 2 + 4 <= SCR && ph * 2 + 4 <= SCR && (j.stroke && j.stroke.width > 0 ? j.stroke.width * k < 2.5 : pw * ph < 20000);

export class GpuSoft {
  private paint: WebGLProgram; private blur: WebGLProgram; private comp: WebGLProgram; private vao: WebGLVertexArrayObject; private vbo: WebGLBuffer;
  private T: { tex: WebGLTexture; fb: WebGLFramebuffer }[] = []; private U = new Map<string, WebGLUniformLocation | null>();
  constructor(private gl: WebGL2RenderingContext, private base: GpuRaster) {
    const sh = (t: number, s: string) => { const x = gl.createShader(t)!; gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x) || "gpu soft shader"); return x; };
    const mk = (v: string, f: string) => { const p = gl.createProgram()!; gl.attachShader(p, sh(gl.VERTEX_SHADER, v)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, f)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || "gpu soft link"); return p; };
    this.paint = mk(VS, FS); this.blur = mk(PVS, BLUR); this.comp = mk(PVS, COMP);
    this.vao = gl.createVertexArray()!; this.vbo = gl.createBuffer()!; gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0); gl.bindVertexArray(null);
    for (let i = 0; i < 4; i++) {      // colours, masks, half-blurred, result
      const tex = gl.createTexture()!, fb = gl.createFramebuffer()!; gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, SCR, SCR); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0); if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error("gpu soft: buffer"); this.T.push({ tex, fb });
    }
    gl.bindTexture(gl.TEXTURE_2D, null); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  private u(p: WebGLProgram, n: string) { const k = (p === this.paint ? "p" : p === this.blur ? "b" : "c") + n; let l = this.U.get(k); if (l === undefined) this.U.set(k, (l = this.gl.getUniformLocation(p, n))); return l; }
  run(list: GpuJob[], atlas: WebGLTexture) {
    if (!list.length) return; const gl = this.gl, unit = gl.getParameter(gl.ACTIVE_TEXTURE) as number;
    gl.disable(gl.CULL_FACE); gl.disable(gl.DEPTH_TEST);
    let batch: Item[] = [], C: Shelf = { x: 0, y: 0, h: 0 }, M: Shelf = { x: 0, y: 0, h: 0 }, O: Shelf = { x: 0, y: 0, h: 0 };
    const flush = () => { if (batch.length) this.flush(batch, atlas, unit); batch = []; C = { x: 0, y: 0, h: 0 }; M = { x: 0, y: 0, h: 0 }; O = { x: 0, y: 0, h: 0 }; };
    for (const q of list) {
      const j = q.job, sc = (j.blur ?? 0) * q.k, sm = (j.mask?.items[0]?.blur ?? 0) * q.k, big = twice(j, q.k, q.pw, q.ph) ? 0.5 : 1, kc = sc > 0.05 ? small(sc) : big, km = sm > 0.05 ? small(sm) : big, mg = sm > 0.05 ? Math.ceil((sm / km) * 2.8) : 0, size = (k: number, e = 0): [number, number] => [Math.ceil(q.pw / k) + 1 + 2 * e, Math.ceil(q.ph / k) + 1 + 2 * e];
      for (let t = 0; t < 2; t++) {
        const c = place(C, ...size(kc)), m = j.mask ? place(M, ...size(km, mg)) : [0, 0], m2 = j.mask?.also ? place(M, ...size(big)) : [0, 0], o = place(O, q.pw, q.ph); if (!c || !m || !m2 || !o) { if (t) break; flush(); continue; }
        const pc = (xy: number[], k: number, sig: number, e = 0): Piece => { const [w, h] = size(k, e); return { x: xy[0], y: xy[1], w, h, s: k, sig: sig / k, mg: e }; };
        batch.push({ q, col: pc(c, kc, sc), msk: j.mask ? pc(m, km, sm, mg) : null, msk2: j.mask?.also ? pc(m2, big, 0) : null, out: o as [number, number] }); break;
      }
    }
    flush();
    gl.disable(gl.SCISSOR_TEST); gl.disable(gl.STENCIL_TEST); gl.stencilMask(0xff); gl.colorMask(true, true, true, true); gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(unit); gl.bindVertexArray(null); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.base.drawn += list.length;
  }
  private flush(batch: Item[], atlas: WebGLTexture, unit: number) {
    const gl = this.gl, [col, msk, tmp, out] = this.T; gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    this.sheet(batch.map((b) => ({ p: b.col, f: (v: number[]) => this.colours(b, v) })), col.fb, false);
    const M = batch.filter((b) => b.msk); if (M.length) this.sheet(M.flatMap((b) => [{ p: b.msk!, f: (v: number[]) => this.masks(b.q, b.msk!, b.q.job.mask!.items, v) }, ...(b.msk2 ? [{ p: b.msk2, f: (v: number[]) => this.masks(b.q, b.msk2!, b.q.job.mask!.also!, v) }] : [])]), msk.fb, true);
    // soft pieces: along, then down
    gl.disable(gl.STENCIL_TEST); gl.disable(gl.BLEND); gl.enable(gl.SCISSOR_TEST); gl.viewport(0, 0, SCR, SCR); gl.activeTexture(gl.TEXTURE7);
    const soft = (ps: Piece[], S: { tex: WebGLTexture; fb: WebGLFramebuffer }) => { if (!ps.length) return; gl.useProgram(this.blur); gl.uniform1f(this.u(this.blur, "uS"), 2 / SCR); gl.uniform1i(this.u(this.blur, "uX"), 7); gl.uniform2f(this.u(this.blur, "uO"), 0, 0); this.quad();
      for (const dir of [0, 1]) { gl.bindTexture(gl.TEXTURE_2D, dir ? tmp.tex : S.tex); gl.bindFramebuffer(gl.FRAMEBUFFER, dir ? S.fb : tmp.fb); gl.uniform2f(this.u(this.blur, "uD"), dir ? 0 : 1, dir ? 1 : 0); for (const p of ps) { gl.scissor(p.x, p.y, p.w, p.h); gl.uniform1f(this.u(this.blur, "uSig"), p.sig); gl.uniform4f(this.u(this.blur, "uB"), p.x, p.y, p.x + p.w, p.y + p.h); gl.drawArrays(gl.TRIANGLES, 0, 6); } } };
    soft(batch.map((b) => b.col).filter((p) => p.sig > 0.05), col); soft(M.map((b) => b.msk!).filter((p) => p.sig > 0.05), msk);
    // colour x mask
    gl.bindFramebuffer(gl.FRAMEBUFFER, out.fb); gl.useProgram(this.comp); gl.uniform1f(this.u(this.comp, "uS"), 2 / SCR); gl.bindTexture(gl.TEXTURE_2D, col.tex); gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, msk.tex); gl.uniform1i(this.u(this.comp, "uX"), 7); gl.uniform1i(this.u(this.comp, "uM"), 6); this.quad();
    for (const b of batch) { const c = b.col, m = b.msk; gl.scissor(b.out[0], b.out[1], b.q.pw, b.q.ph); gl.uniform2f(this.u(this.comp, "uO"), b.out[0], b.out[1]); gl.uniform4f(this.u(this.comp, "uA"), c.x, c.y, m ? m.x + m.mg : 0, m ? m.y + m.mg : 0); gl.uniform2f(this.u(this.comp, "uK"), 1 / c.s, m ? 1 / m.s : 1);
      gl.uniform4f(this.u(this.comp, "uCB"), c.x, c.y, c.x + c.w, c.y + c.h); gl.uniform4f(this.u(this.comp, "uMB"), m?.x ?? 0, m?.y ?? 0, m ? m.x + m.w : 1, m ? m.y + m.h : 1); gl.uniform1i(this.u(this.comp, "uMode"), !m ? 0 : b.q.job.mask!.invert ? 2 : 1); const z = b.msk2; gl.uniform4f(this.u(this.comp, "uA2"), z?.x ?? 0, z?.y ?? 0, z ? 1 / z.s : 1, z ? 1 : 0); gl.uniform4f(this.u(this.comp, "uMB2"), z?.x ?? 0, z?.y ?? 0, z ? z.x + z.w : 1, z ? z.y + z.h : 1); gl.drawArrays(gl.TRIANGLES, 0, 6); }
    gl.disable(gl.SCISSOR_TEST); gl.activeTexture(unit); gl.bindTexture(gl.TEXTURE_2D_ARRAY, atlas);
    for (const b of batch) gl.copyTexSubImage3D(gl.TEXTURE_2D_ARRAY, 0, b.q.x, b.q.y, b.q.page, b.out[0], b.out[1], b.q.pw, b.q.ph);
  }
  private quad() { this.gl.bufferData(this.gl.ARRAY_BUFFER, new Float32Array([0, 0, SCR, 0, SCR, SCR, 0, 0, SCR, SCR, 0, SCR]), this.gl.STREAM_DRAW); }
  /** pieces drawn with smooth edges, then resolved onto a sheet; most = where several overlap the strongest counts (masks) */
  private sheet(list: { p: Piece; f: (v: number[]) => Draw[] }[], to: WebGLFramebuffer, most: boolean) {
    const gl = this.gl, verts: number[] = [], D = list.map((q) => q.f(verts)); gl.bindFramebuffer(gl.FRAMEBUFFER, this.base.msFb); gl.viewport(0, 0, SCR, SCR);
    gl.disable(gl.SCISSOR_TEST); gl.clearColor(0, 0, 0, 0); gl.clearStencil(0); gl.stencilMask(0xff); gl.colorMask(true, true, true, true); gl.clear(gl.COLOR_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    gl.enable(gl.STENCIL_TEST); gl.enable(gl.SCISSOR_TEST); gl.enable(gl.BLEND); gl.blendEquation(most ? gl.MAX : gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(this.paint); gl.uniform1f(this.u(this.paint, "uS"), 2 / SCR); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STREAM_DRAW); let mx = 0, my = 0;
    list.forEach(({ p }, i) => { gl.scissor(p.x, p.y, p.w, p.h); mx = Math.max(mx, p.x + p.w); my = Math.max(my, p.y + p.h); for (const d of D[i]) this.one(d); });
    gl.blendEquation(gl.FUNC_ADD); gl.disable(gl.SCISSOR_TEST); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.base.msFb); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, to); gl.blitFramebuffer(0, 0, mx, my, 0, 0, mx, my, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    // one pixel read back from the copy, on the GPU: the masks clear the same buffer right after the colours, and under load that clear could
    // reach the copy (whole sheets of colours came out empty when several canvases drew at once). Do not remove.
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, to); gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, this.T[2].tex); gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, 1, 1);
  }
  private one(d: Draw) {
    const gl = this.gl; gl.colorMask(false, false, false, false); gl.stencilFunc(gl.ALWAYS, 1, 0xff);
    if (d.rule === "nonzero") { gl.stencilOpSeparate(gl.FRONT, gl.KEEP, gl.KEEP, gl.INCR_WRAP); gl.stencilOpSeparate(gl.BACK, gl.KEEP, gl.KEEP, gl.DECR_WRAP); } else if (d.rule === "evenodd") gl.stencilOp(gl.KEEP, gl.KEEP, gl.INVERT); else gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
    gl.drawArrays(gl.TRIANGLES, d.first, d.count); gl.colorMask(true, true, true, true); gl.stencilFunc(gl.NOTEQUAL, 0, d.rule === "evenodd" ? 1 : 0xff); gl.stencilOp(gl.ZERO, gl.ZERO, gl.ZERO); d.u(gl); gl.drawArrays(gl.TRIANGLES, d.cover, 6);
  }
  private push(t: number[], verts: number[], rule: Draw["rule"], cover: number, u: Draw["u"], out: Draw[]) { if (!t.length) return; out.push({ first: verts.length / 2, count: t.length / 2, rule, cover, u }); for (const v of t) verts.push(v); }
  private cover(p: Piece, verts: number[]) { const c = verts.length / 2; verts.push(p.x, p.y, p.x + p.w, p.y, p.x + p.w, p.y + p.h, p.x, p.y, p.x + p.w, p.y + p.h, p.x, p.y + p.h); return c; }
  private one4 = (c: [number, number, number, number]): Draw["u"] => (gl) => { gl.uniform1i(this.u(this.paint, "uT"), 0); gl.uniform4f(this.u(this.paint, "uC"), c[0] * c[3], c[1] * c[3], c[2] * c[3], c[3]); };
  private colours(b: Item, verts: number[]): Draw[] {
    const j = b.q.job, p = b.col, k = b.q.k / p.s, X = (x: number, y: number): [number, number] => [p.x + (x - b.q.x0) * k, p.y + (y - b.q.y0) * k], out: Draw[] = [], cover = this.cover(p, verts), F = j.fill; let u: Draw["u"] | null = null;
    if (F?.type === "solid") { const c = parseColor(F.color)!; u = c[3] > 0 ? this.one4(c) : null; }
    else if (F?.type === "linear" || F?.type === "radial") { const st = stopsOf(F), cs = new Float32Array(STOPS * 4), at = new Float32Array(STOPS), g = F.type === "linear" ? [...X(F.x0, F.y0), ...X(F.x1, F.y1)] : [...X(F.cx, F.cy), Math.max(0.001, F.r) * k, 0]; st.forEach((q, i) => { cs.set(parseColor(q.color)!, i * 4); at[i] = Math.max(0, Math.min(1, q.at)); });
      u = (gl) => { gl.uniform1i(this.u(this.paint, "uT"), F.type === "linear" ? 1 : 2); gl.uniform1i(this.u(this.paint, "uN"), st.length); gl.uniform4f(this.u(this.paint, "uG"), g[0], g[1], g[2], g[3]); gl.uniform4fv(this.u(this.paint, "uSC[0]"), cs); gl.uniform1fv(this.u(this.paint, "uSA[0]"), at); }; }
    for (const g of j.geom.type === "multi" ? j.geom.parts : [j.geom]) { const cs = flatten(pathsOfGeom(g), X); if (u && (g.type !== "bezier" || g.closed)) { const t: number[] = []; fanTris(cs, t); this.push(t, verts, g.type === "path" && g.evenodd ? "evenodd" : "nonzero", cover, u, out); }
      if (j.geom.type !== "multi" && j.stroke && j.stroke.width > 0) { const sc = parseColor(j.stroke.color)!; if (sc[3] > 0) { const t: number[] = []; strokeTris(cs, (j.stroke.width * k) / 2, t, j.stroke.pen); this.push(t, verts, "stroke", cover, this.one4(sc), out); } } }
    return out;
  }
  private masks(job: GpuJob, p: Piece, items: MaskItem[], verts: number[]): Draw[] {
    const b = { q: job }, k = b.q.k / p.s, out: Draw[] = [], cover = this.cover(p, verts), P = (x: number, y: number): [number, number] => [p.x + p.mg + (x - b.q.x0) * k, p.y + p.mg + (y - b.q.y0) * k];
    for (const m of items) {
      const X = (x: number, y: number): [number, number] => { const q = affApply(m.rel, x, y); return P(q[0], q[1]); }, al = m.clip ? 1 : Math.max(0, Math.min(1, m.alpha ?? 1)); let u = this.one4([1, 1, 1, al]);
      if (m.clip) { const c = P(m.clip.x, m.clip.y), r = Math.max(1e-3, m.clip.r + (m.grow ?? 0)) * k, soft = Math.max(0, Math.min(1, m.clip.soft ?? 1)); u = (gl) => { gl.uniform1i(this.u(this.paint, "uT"), 3); gl.uniform4f(this.u(this.paint, "uC"), 1, 1, 1, 1); gl.uniform4f(this.u(this.paint, "uG"), c[0], c[1], r, soft >= 1 ? r : r * soft); }; }
      for (const g of m.geom.type === "multi" ? m.geom.parts : [m.geom]) { const cs = flatten(pathsOfGeom(g), X); if (g.type !== "bezier" || g.closed) { const t: number[] = []; fanTris(cs, t); this.push(t, verts, g.type === "path" && g.evenodd ? "evenodd" : "nonzero", cover, u, out); }
        if (m.geom.type !== "multi" && m.grow && m.grow > 0) { const t: number[] = []; strokeTris(cs, m.grow * k * affScale(m.rel), t); this.push(t, verts, "stroke", cover, u, out); } }
    }
    return out;
  }
}
export { GPU_MAX };
