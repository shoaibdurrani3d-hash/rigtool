// GPU vector raster (owner request 2026-12-05: a faster canvas). Shapes whose outline changes (face sliders, view turns, liquify, posing)
// used to be rasterised by Canvas2D on the CPU - only 6 per frame on the spot, the rest in workers, so they arrived a frame or more late.
// This draws them on the GPU straight into their atlas slots, in the same frame:
//   fill   = stencil-then-cover (triangle fans into the stencil: non-zero = incr / decr by facing, even-odd = invert; then the slot's
//            rectangle where the stencil is set), so any outline - holes, self-crossings, many sub-paths - fills exactly like Canvas2D;
//   stroke = a quad per segment + round joins / caps (as paintShape: lineJoin / lineCap round), through the stencil too, so overlapping
//            pieces of a see-through stroke never darken twice;
//   edges  = 4-8 x MSAA in one atlas-sized multisample buffer, resolved into the slot (blit), premultiplied like the CPU bitmaps.
// The compositing, lights, sway, maps etc. are untouched: a GPU-drawn slot is just another atlas entry. Shapes it can't draw (gradients,
// blur and masks) go to gpuSoft.ts; textures, text, glow, bump, dashes stay on the CPU path.
import type { Geom, Paint, Stroke } from "../core/types";
import { pathsOfGeom, type SubPath } from "../core/paths";
import type { RasterJob } from "./raster";

const VS = `#version 300 es
layout(location=0) in vec2 aP; uniform float uS;
void main() { gl_Position = vec4(aP * uS - 1.0, 0.0, 1.0); }`;
const FS = `#version 300 es
precision highp float; uniform vec4 uC; out vec4 o;
void main() { o = uC; }`;

// "#rgb", "#rgba", "#rrggbb", "#rrggbbaa", rgb() / rgba(), a few names -> premultiplied-ready [r, g, b, a] in 0..1 (null = not understood: CPU)
const NAMED: Record<string, [number, number, number, number]> = { black: [0, 0, 0, 1], white: [1, 1, 1, 1], transparent: [0, 0, 0, 0], red: [1, 0, 0, 1], green: [0, 128 / 255, 0, 1], blue: [0, 0, 1, 1] };
const COLS = new Map<string, [number, number, number, number] | null>();
export function parseColor(s: string): [number, number, number, number] | null {
  const hit = COLS.get(s); if (hit !== undefined) return hit;
  let r: [number, number, number, number] | null = null; const t = s.trim().toLowerCase();
  if (t[0] === "#") {
    const h = t.slice(1), x = (i: number, n: number) => parseInt(n === 1 ? h[i] + h[i] : h.slice(i, i + 2), 16) / 255;
    if (/^[0-9a-f]{3,4}$/.test(h)) r = [x(0, 1), x(1, 1), x(2, 1), h.length === 4 ? x(3, 1) : 1];
    else if (/^[0-9a-f]{6}([0-9a-f]{2})?$/.test(h)) r = [x(0, 2), x(2, 2), x(4, 2), h.length === 8 ? x(6, 2) : 1];
  } else if (/^rgba?\(/.test(t)) {
    const m = t.match(/[-\d.]+%?/g); if (m && m.length >= 3) { const v = (q: string, i: number) => (q.endsWith("%") ? parseFloat(q) / 100 : i < 3 ? parseFloat(q) / 255 : parseFloat(q)); r = [v(m[0], 0), v(m[1], 1), v(m[2], 2), m[3] !== undefined ? v(m[3], 3) : 1]; if (r.some((q) => !Number.isFinite(q))) r = null; }
  } else r = NAMED[t] ?? null;
  if (COLS.size > 4000) COLS.clear(); COLS.set(s, r); return r;
}
const solidOf = (p: Paint | null): [number, number, number, number] | null | undefined => (!p ? undefined : p.type === "solid" ? parseColor(p.color) : null);
// can the GPU draw this job exactly like the CPU would?
export function gpuCan(j: RasterJob): boolean {
  if (j.glow || j.blur || j.mask || j.bump) return false;
  const g = j.geom; if (g.type === "text") return false;
  if (g.type === "multi" && !g.parts.every((q) => q.type !== "text" && q.type !== "multi")) return false;
  if (solidOf(j.fill) === null) return false;
  if (j.stroke && (j.stroke.dash || j.stroke.brush || parseColor(j.stroke.color) === null)) return false;      // a brush stroke (BR1): its dabs are stamped on the CPU path
  return true;
}

// a cubic / line outline flattened to points in PIXELS (tolerance ~0.25 px)
type Pt = [number, number];
export function flatten(sp: SubPath[], X: (x: number, y: number) => Pt): { pts: Pt[]; closed: boolean }[] {
  const out: { pts: Pt[]; closed: boolean }[] = [];
  for (const s of sp) {
    const N = s.nodes; if (!N.length) continue;
    const pts: Pt[] = [X(N[0].x, N[0].y)], seg = s.closed ? N.length : N.length - 1;
    for (let i = 0; i < seg; i++) {
      const a = N[i], b = N[(i + 1) % N.length];
      const p0 = X(a.x, a.y), p1 = X(a.x + a.ox, a.y + a.oy), p2 = X(b.x + b.ix, b.y + b.iy), p3 = X(b.x, b.y);
      const line = !a.ox && !a.oy && !b.ix && !b.iy;
      if (line) { pts.push(p3); continue; }
      const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) + Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) + Math.hypot(p3[0] - p2[0], p3[1] - p2[1]);
      const n = Math.max(2, Math.min(96, Math.ceil(Math.sqrt(len * 1.6))));
      for (let k = 1; k <= n; k++) { const t = k / n, u = 1 - t, A = u * u * u, B = 3 * u * u * t, C = 3 * u * t * t, D = t * t * t; pts.push([A * p0[0] + B * p1[0] + C * p2[0] + D * p3[0], A * p0[1] + B * p1[1] + C * p2[1] + D * p3[1]]); }
    }
    if (s.closed && pts.length > 1) { const f = pts[0], l = pts[pts.length - 1]; if (Math.abs(f[0] - l[0]) < 1e-3 && Math.abs(f[1] - l[1]) < 1e-3) pts.pop(); }
    out.push({ pts, closed: s.closed });
  }
  return out;
}
// the points of all pieces of one pass, as the graphics card takes them (a plain list of numbers was copied twice, number by number)
export class VBuf { a = new Float32Array(1 << 16); n = 0; push(...v: number[]) { this.add(v); } add(v: number[]) { const need = this.n + v.length; if (need > this.a.length) { let s = this.a.length; while (s < need) s *= 2; const b = new Float32Array(s); b.set(this.a.subarray(0, this.n)); this.a = b; } this.a.set(v, this.n); this.n = need; } get data() { return this.a.subarray(0, this.n); } }
// fill: triangle fans from each contour's first point (stencil counts the winding)
export function fanTris(cs: { pts: Pt[] }[], out: number[]) {
  for (const c of cs) { const P = c.pts; for (let i = 1; i + 1 < P.length; i++) out.push(P[0][0], P[0][1], P[i][0], P[i][1], P[i + 1][0], P[i + 1][1]); }
}
// stroke: a quad per segment, a round fan where the line turns (and at open ends)
export function strokeTris(cs: { pts: Pt[]; closed: boolean }[], half: number, out: number[], pen?: [number, number, number, number]) {
  if (pen) {      // a pen that is an ellipse here (a circle on screen): drawn with a round one in its own space, then carried back
    const [a, b, c, d] = pen, k = a * d - b * c || 1, t: number[] = []; strokeTris(cs.map((q) => ({ closed: q.closed, pts: q.pts.map(([x, y]): Pt => [(d * x - c * y) / k, (-b * x + a * y) / k]) })), half, t);
    for (let i = 0; i < t.length; i += 2) out.push(a * t[i] + c * t[i + 1], b * t[i] + d * t[i + 1]); return;
  }
  const disc = (x: number, y: number) => { const n = Math.max(8, Math.min(32, Math.ceil(half * 1.6))); for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, b = ((i + 1) / n) * Math.PI * 2; out.push(x, y, x + Math.cos(a) * half, y + Math.sin(a) * half, x + Math.cos(b) * half, y + Math.sin(b) * half); } };
  for (const c of cs) {
    const P = c.pts, n = P.length; if (!n) continue;
    // a line of no length draws nothing (as the canvas does): a hidden line shrunk to a point leaves no dot
    if (n === 1 || P.every((q) => Math.abs(q[0] - P[0][0]) < 1e-6 && Math.abs(q[1] - P[0][1]) < 1e-6)) continue;
    const segs = c.closed ? n : n - 1;
    for (let i = 0; i < segs; i++) {
      let a = P[i], b = P[(i + 1) % n]; const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy); if (L < 1e-6) continue;
      const nx = (-dy / L) * half, ny = (dx / L) * half;
      const ex = Math.min(0.35, half * 0.5) * (dx / L), ey = Math.min(0.35, half * 0.5) * (dy / L), in0 = c.closed || i > 0, in1 = c.closed || i < segs - 1; if (in0) { a = [a[0] - ex, a[1] - ey]; } if (in1) { b = [b[0] + ex, b[1] + ey]; }      // (the pieces overlap a hair: no light crack between them)
      out.push(a[0] + nx, a[1] + ny, b[0] + nx, b[1] + ny, b[0] - nx, b[1] - ny, a[0] + nx, a[1] + ny, b[0] - nx, b[1] - ny, a[0] - nx, a[1] - ny);
    }
    for (let i = 0; i < n; i++) {      // joins: only where the direction changes enough to open a gap (flattened curves turn a little at each point)
      const end = !c.closed && (i === 0 || i === n - 1);
      if (!end) { const a = P[(i - 1 + n) % n], b = P[i], d = P[(i + 1) % n], u = Math.atan2(b[1] - a[1], b[0] - a[0]), v = Math.atan2(d[1] - b[1], d[0] - b[0]); let t = Math.abs(v - u); if (t > Math.PI) t = 2 * Math.PI - t; if (t * half < 0.06) continue; }      // (a wider gap showed as a light crack across thick lines)
      disc(P[i][0], P[i][1]);
    }
  }
}
export interface GpuJob { job: RasterJob; page: number; x: number; y: number; pw: number; ph: number; x0: number; y0: number; k: number }
export const GPU_MAX = 1000;      // bigger shapes stay on the CPU path (the scratch buffer is 1024 px)
export const SCR = 1024;
type Draw = { first: number; count: number; rule: "nonzero" | "evenodd" | "stroke"; col: [number, number, number, number]; cover: number };
// jobs are drawn into a small 4 x multisample SCRATCH buffer (packed in shelves), resolved, then copied into their atlas slots: ~36 MB of
// GPU memory instead of an atlas-sized multisample buffer
export class GpuRaster {
  private prog: WebGLProgram; private vao: WebGLVertexArrayObject; private vbo: WebGLBuffer; private uS: WebGLUniformLocation | null; private uC: WebGLUniformLocation | null;
  readonly msFb: WebGLFramebuffer; private resFb: WebGLFramebuffer; private resTex: WebGLTexture; readonly samples: number;
  drawn = 0;
  constructor(private gl: WebGL2RenderingContext) {
    const sh = (t: number, s: string) => { const x = gl.createShader(t)!; gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x) || "gpu raster shader"); return x; };
    const p = gl.createProgram()!; gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || "gpu raster link");
    this.prog = p; this.uS = gl.getUniformLocation(p, "uS"); this.uC = gl.getUniformLocation(p, "uC");
    this.vao = gl.createVertexArray()!; this.vbo = gl.createBuffer()!;
    gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0); gl.bindVertexArray(null);
    this.samples = Math.max(0, Math.min(4, gl.getParameter(gl.MAX_SAMPLES) as number));
    const col = gl.createRenderbuffer()!; gl.bindRenderbuffer(gl.RENDERBUFFER, col); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, this.samples, gl.RGBA8, SCR, SCR);
    const ds = gl.createRenderbuffer()!; gl.bindRenderbuffer(gl.RENDERBUFFER, ds); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, this.samples, gl.DEPTH24_STENCIL8, SCR, SCR);
    this.msFb = gl.createFramebuffer()!; gl.bindFramebuffer(gl.FRAMEBUFFER, this.msFb);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, col); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.RENDERBUFFER, ds);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error("gpu raster: multisample buffer");
    this.resTex = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, this.resTex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, SCR, SCR);
    this.resFb = gl.createFramebuffer()!; gl.bindFramebuffer(gl.FRAMEBUFFER, this.resFb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.resTex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  // draw the jobs into their atlas slots (tex = the atlas texture array)
  run(list: GpuJob[], tex: WebGLTexture) {
    if (!list.length) return;
    const gl = this.gl;
    gl.useProgram(this.prog); gl.uniform1f(this.uS, 2 / SCR); gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.disable(gl.CULL_FACE); gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    let batch: { q: GpuJob; sx: number; sy: number }[] = [], x = 0, y = 0, rowH = 0;
    const flush = () => { if (batch.length) this.flush(batch, tex); batch = []; x = 0; y = 0; rowH = 0; };
    for (const q of list) {
      if (q.pw > SCR || q.ph > SCR) continue;
      if (x + q.pw > SCR) { x = 0; y += rowH + 1; rowH = 0; }
      if (y + q.ph > SCR) { flush(); }
      batch.push({ q, sx: x, sy: y }); x += q.pw + 1; rowH = Math.max(rowH, q.ph);
    }
    flush();
    gl.disable(gl.SCISSOR_TEST); gl.disable(gl.STENCIL_TEST); gl.stencilMask(0xff); gl.colorMask(true, true, true, true);
    gl.bindVertexArray(null); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.drawn += list.length;
  }
  private flush(batch: { q: GpuJob; sx: number; sy: number }[], tex: WebGLTexture) {
    const gl = this.gl, verts = this.verts, draws: Draw[][] = [];
    verts.n = 0; for (const b of batch) draws.push(this.build(b.q, b.sx, b.sy, verts));
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.msFb); gl.viewport(0, 0, SCR, SCR);
    gl.disable(gl.SCISSOR_TEST); gl.clearColor(0, 0, 0, 0); gl.clearStencil(0); gl.stencilMask(0xff); gl.colorMask(true, true, true, true); gl.clear(gl.COLOR_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    gl.enable(gl.STENCIL_TEST); gl.enable(gl.SCISSOR_TEST);
    gl.bufferData(gl.ARRAY_BUFFER, verts.data, gl.STREAM_DRAW);
    batch.forEach((b, i) => { gl.scissor(b.sx, b.sy, b.q.pw, b.q.ph); for (const d of draws[i]) this.drawOne(d); });
    gl.disable(gl.SCISSOR_TEST);
    // resolve the multisample buffer, then copy each piece into its atlas slot
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.msFb); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.resFb);
    let mx = 0, my = 0; for (const b of batch) { mx = Math.max(mx, b.sx + b.q.pw); my = Math.max(my, b.sy + b.q.ph); }
    gl.blitFramebuffer(0, 0, mx, my, 0, 0, mx, my, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.resFb);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
    for (const b of batch) gl.copyTexSubImage3D(gl.TEXTURE_2D_ARRAY, 0, b.q.x, b.q.y, b.q.page, b.sx, b.sy, b.q.pw, b.q.ph);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
  }
  // a job's triangles (in scratch pixels) -> draws
  private verts = new VBuf();
  private build(q: GpuJob, sx: number, sy: number, verts: VBuf): Draw[] {
    const j = q.job, out: Draw[] = [];
    const X = (x: number, y: number): Pt => [sx + (x - q.x0) * q.k, sy + (y - q.y0) * q.k];
    const cover = verts.n / 2; verts.push(sx, sy, sx + q.pw, sy, sx + q.pw, sy + q.ph, sx, sy, sx + q.pw, sy + q.ph, sx, sy + q.ph);
    const parts: Geom[] = j.geom.type === "multi" ? j.geom.parts : [j.geom], fill = solidOf(j.fill);
    for (const g of parts) {
      const cs = flatten(pathsOfGeom(g), X);
      if (fill && fill[3] > 0 && (g.type !== "bezier" || g.closed)) { const t: number[] = []; fanTris(cs, t); if (t.length) { out.push({ first: verts.n / 2, count: t.length / 2, rule: g.type === "path" && g.evenodd ? "evenodd" : "nonzero", col: fill, cover }); verts.add(t); } }
      if (j.geom.type !== "multi" && j.stroke && j.stroke.width > 0) { const sc = parseColor(j.stroke.color)!; if (sc[3] > 0) { const t: number[] = []; strokeTris(cs, (j.stroke.width * q.k) / 2, t, j.stroke.pen); if (t.length) { out.push({ first: verts.n / 2, count: t.length / 2, rule: "stroke", col: sc, cover }); verts.add(t); } } }
    }
    return out;
  }
  private drawOne(d: Draw) {
    const gl = this.gl;
    gl.colorMask(false, false, false, false); gl.stencilFunc(gl.ALWAYS, 1, 0xff);
    if (d.rule === "nonzero") { gl.stencilOpSeparate(gl.FRONT, gl.KEEP, gl.KEEP, gl.INCR_WRAP); gl.stencilOpSeparate(gl.BACK, gl.KEEP, gl.KEEP, gl.DECR_WRAP); }
    else if (d.rule === "evenodd") gl.stencilOp(gl.KEEP, gl.KEEP, gl.INVERT);
    else gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
    gl.drawArrays(gl.TRIANGLES, d.first, d.count);
    gl.colorMask(true, true, true, true);
    gl.stencilFunc(gl.NOTEQUAL, 0, d.rule === "evenodd" ? 1 : 0xff); gl.stencilOp(gl.ZERO, gl.ZERO, gl.ZERO);
    gl.uniform4f(this.uC, d.col[0] * d.col[3], d.col[1] * d.col[3], d.col[2] * d.col[3], d.col[3]);      // premultiplied
    gl.drawArrays(gl.TRIANGLES, d.cover, 6);
  }
}
export type { Stroke };
