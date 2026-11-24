// The viewport / export renderer. Vector shapes stay vectors in the document; each one is rasterised by the worker pool at the size it has on
// screen (half-octave zoom buckets), in batches, packed into an atlas held in ONE texture array, and the GPU (WebGL2) composites everything in
// a single instanced draw call: panning never re-rasterises, moving / rotating neither; zooming re-rasterises only shapes that cross a bucket
// (the old bitmap is drawn scaled meanwhile). The frame border and the dimmed area outside the frame are drawn here too (no 2D overlay work per frame).
import { affApply, affMul, affOf, affScale, contentKey, geomBox, strokePad, type Aff } from "../core/geom";
import type { Id, Scene } from "../core/types";
import { Atlas, type Slot } from "./atlas";
import { RasterPool } from "./rasterPool";
import type { BatchResult } from "./raster";

export interface View { cx: number; cy: number; zoom: number }      // world point at the canvas centre, CSS px per world unit
interface Entry { slot: Slot; x0: number; y0: number; w: number; h: number }
export interface RenderStats { ms: number; items: number; drawn: number; calls: number; queued: number; pages: number; textures: number }

const VS = `#version 300 es
layout(location=0) in vec3 aA; layout(location=1) in vec3 aB; layout(location=2) in vec4 aRect; layout(location=3) in vec4 aUV; layout(location=4) in vec4 aTint; layout(location=5) in float aLayer;
uniform vec3 uView; uniform vec2 uSize; out vec2 vUV; out vec4 vTint; flat out float vLayer;
const vec2 Q[6] = vec2[6](vec2(0.,0.), vec2(1.,0.), vec2(0.,1.), vec2(1.,0.), vec2(1.,1.), vec2(0.,1.));
void main() {
  vec2 q = Q[gl_VertexID], l = aRect.xy + q * aRect.zw;
  vec2 w = vec2(dot(aA, vec3(l, 1.)), dot(aB, vec3(l, 1.)));
  vec2 s = (w - uView.yz) * uView.x + uSize * 0.5;
  vUV = mix(aUV.xy, aUV.zw, q); vTint = aTint; vLayer = aLayer;
  gl_Position = vec4(s.x / uSize.x * 2. - 1., 1. - s.y / uSize.y * 2., 0., 1.);
}`;
const FS = `#version 300 es
precision mediump float; precision mediump sampler2DArray;
in vec2 vUV; in vec4 vTint; flat in float vLayer; uniform sampler2DArray uTex; out vec4 o;
void main() { o = texture(uTex, vec3(vUV, vLayer)) * vTint; }`;
const FLOATS = 19, MAX_LAYERS = 8;
const KEYS = new WeakMap<object, string>();      // nodes are immutable: their raster key is computed once
export const bucket = (s: number) => Math.min(32, Math.max(1 / 32, Math.pow(2, Math.round(Math.log2(Math.max(1e-6, s)) * 2) / 2)));
const hex = (c: string): [number, number, number] => { const m = /^#?([0-9a-f]{6})$/i.exec(c.trim()); const v = m ? parseInt(m[1], 16) : 0x808080; return [(v >> 16 & 255) / 255, (v >> 8 & 255) / 255, (v & 255) / 255]; };

export class Renderer {
  readonly gl: WebGL2RenderingContext;
  private prog: WebGLProgram;
  private vbo: WebGLBuffer;
  private vao: WebGLVertexArrayObject;
  private tex: WebGLTexture | null = null;
  private layers = 0;
  private atlas: Atlas;
  private entries = new Map<string, Entry>();          // content@k -> slot
  private byContent = new Map<string, number[]>();     // content -> buckets available
  private white: Slot | null = null;
  private data = new Float32Array(FLOATS * 1024);
  private loc: Record<string, WebGLUniformLocation | null> = {};
  readonly pool: RasterPool;
  stats: RenderStats = { ms: 0, items: 0, drawn: 0, calls: 0, queued: 0, pages: 0, textures: 0 };
  prof = { uploadMs: 0, uploads: 0 };
  onDirty: () => void = () => {};
  background = "#2a2a2e";
  showFrame = true;        // border + dimmed outside (viewport); off for exports

  constructor(readonly canvas: HTMLCanvasElement) {
    const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, premultipliedAlpha: true, preserveDrawingBuffer: false });
    if (!gl) throw new Error("WebGL2 is not available");
    this.gl = gl;
    const sh = (t: number, s: string) => { const x = gl.createShader(t)!; gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x) || "shader"); return x; };
    const p = gl.createProgram()!; gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || "link");
    this.prog = p;
    for (const u of ["uView", "uSize", "uTex"]) this.loc[u] = gl.getUniformLocation(p, u);
    this.vao = gl.createVertexArray()!; this.vbo = gl.createBuffer()!;
    gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    const at = (loc: number, n: number, off: number) => { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, FLOATS * 4, off * 4); gl.vertexAttribDivisor(loc, 1); };
    at(0, 3, 0); at(1, 3, 3); at(2, 4, 6); at(3, 4, 10); at(4, 4, 14); at(5, 1, 18);
    this.atlas = new Atlas(Math.min(2048, gl.getParameter(gl.MAX_TEXTURE_SIZE)), Math.min(MAX_LAYERS, gl.getParameter(gl.MAX_ARRAY_TEXTURE_LAYERS)));
    this.pool = new RasterPool((r) => this.receive(r));
  }

  // the texture array grows (1, 2, 4, 8 layers) by copying the old layers: GPU memory follows what the scene needs
  private ensureLayers(n: number) {
    if (n <= this.layers) return;
    const gl = this.gl, size = this.atlas.size, want = Math.min(this.atlas.maxPages, Math.max(n, this.layers ? this.layers * 2 : 1));
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, t);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA8, size, size, want);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, k, v);
    if (this.tex) {
      const fb = gl.createFramebuffer();
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fb);
      for (let l = 0; l < this.layers; l++) { gl.framebufferTextureLayer(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, this.tex, 0, l); gl.copyTexSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, l, 0, 0, size, size); }
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null); gl.deleteFramebuffer(fb); gl.deleteTexture(this.tex);
    }
    this.tex = t; this.layers = want;
  }
  private upload(slot: Slot, src: TexImageSource | Uint8Array) {
    const gl = this.gl;
    this.ensureLayers(slot.page + 1);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    if (src instanceof Uint8Array) gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, slot.x, slot.y, slot.page, slot.w, slot.h, 1, gl.RGBA, gl.UNSIGNED_BYTE, src);
    else gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, slot.x, slot.y, slot.page, slot.w, slot.h, 1, gl.RGBA, gl.UNSIGNED_BYTE, src);
  }
  private whiteSlot(): Slot {
    if (!this.white) { this.white = this.atlas.alloc(4, 4)!; this.upload(this.white, new Uint8Array(64).fill(255)); }
    return this.white;
  }
  // every page is full: forget all bitmaps (what is visible is rasterised again)
  private reset() { this.atlas.clear(); this.entries.clear(); this.byContent.clear(); this.white = null; }
  private receive(r: BatchResult) {
    const T = performance.now();
    try {
      if (!r.bmp || !r.items.length) { r.bmp?.close(); this.onDirty(); return; }
      let slot = this.atlas.alloc(r.W, r.H);
      if (!slot) { this.reset(); slot = this.atlas.alloc(r.W, r.H); }
      if (!slot) { r.bmp.close(); return; }
      this.upload(slot, r.bmp); r.bmp.close();
      for (const it of r.items) {
        this.entries.set(it.key, { slot: { page: slot.page, x: slot.x + it.px, y: slot.y + it.py, w: it.pw, h: it.ph }, x0: it.x0, y0: it.y0, w: it.w, h: it.h });
        const at = it.key.lastIndexOf("@"), c = it.key.slice(0, at), k = +it.key.slice(at + 1), list = this.byContent.get(c) || [];
        if (!list.includes(k)) list.push(k);
        this.byContent.set(c, list);
      }
      this.onDirty();
    } finally { this.prof.uploadMs += performance.now() - T; this.prof.uploads++; }
  }

  // draw the scene; dpr = device pixels per CSS px
  render(scene: Scene, view: View, cssW: number, cssH: number, dpr: number, hidden?: Set<Id>) {
    const T0 = performance.now(), gl = this.gl;
    const W = Math.max(1, Math.round(cssW * dpr)), H = Math.max(1, Math.round(cssH * dpr));
    if (this.canvas.width !== W || this.canvas.height !== H) { this.canvas.width = W; this.canvas.height = H; }
    const pxPerUnit = view.zoom * dpr, sz = this.atlas.size;
    let n = 0;
    const push = (m: Aff, x0: number, y0: number, w: number, h: number, s: Slot, t0: number, t1: number, t2: number, t3: number) => {
      if (this.data.length < (n + 1) * FLOATS) { const d = new Float32Array(this.data.length * 2); d.set(this.data); this.data = d; }
      const d = this.data, o = n * FLOATS;
      d[o] = m[0]; d[o + 1] = m[2]; d[o + 2] = m[4]; d[o + 3] = m[1]; d[o + 4] = m[3]; d[o + 5] = m[5];
      d[o + 6] = x0; d[o + 7] = y0; d[o + 8] = w; d[o + 9] = h;
      d[o + 10] = s.x / sz; d[o + 11] = s.y / sz; d[o + 12] = (s.x + s.w) / sz; d[o + 13] = (s.y + s.h) / sz;
      d[o + 14] = t0; d[o + 15] = t1; d[o + 16] = t2; d[o + 17] = t3; d[o + 18] = s.page;
      n++;
    };
    const wh = this.whiteSlot(), solid: Slot = { ...wh, x: wh.x + 1, y: wh.y + 1, w: 2, h: 2 }, I: Aff = [1, 0, 0, 1, 0, 0];
    const rect = (x: number, y: number, w: number, h: number, r: number, g: number, b: number, a: number) => push(I, x, y, w, h, solid, r * a, g * a, b * a, a);
    const [br, bg, bb] = hex(scene.frame.bg);
    rect(0, 0, scene.frame.w, scene.frame.h, br, bg, bb, 1);
    const jobs: { key: string; geom: never; fill: never; stroke: never; k: number }[] = [];
    let count = 0;
    const halfW = cssW / 2 / view.zoom, halfH = cssH / 2 / view.zoom;
    const walk = (ids: Id[], parent: Aff, op: number) => {
      for (const id of ids) {
        const nd = scene.nodes[id];
        if (!nd || !nd.visible || hidden?.has(id)) continue;
        const m = affMul(parent, affOf(nd.t)), o = op * nd.opacity;
        if (nd.kind === "group") { walk(nd.children, m, o); continue; }
        count++;
        if (o <= 0) continue;
        const b = geomBox(nd.geom), pad = strokePad(nd.stroke);
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (const [x, y] of [[b.x0 - pad, b.y0 - pad], [b.x1 + pad, b.y0 - pad], [b.x0 - pad, b.y1 + pad], [b.x1 + pad, b.y1 + pad]]) { const q = affApply(m, x, y); x0 = Math.min(x0, q[0]); y0 = Math.min(y0, q[1]); x1 = Math.max(x1, q[0]); y1 = Math.max(y1, q[1]); }
        if (x1 < view.cx - halfW || x0 > view.cx + halfW || y1 < view.cy - halfH || y0 > view.cy + halfH) continue;      // off screen: not drawn, not rasterised
        let c = KEYS.get(nd);
        if (!c) { c = contentKey(nd.geom, nd.fill, nd.stroke); KEYS.set(nd, c); }
        const k = bucket(affScale(m) * pxPerUnit), key = c + "@" + k;
        let e = this.entries.get(key);
        if (!e) {
          jobs.push({ key, geom: nd.geom as never, fill: nd.fill as never, stroke: nd.stroke as never, k });
          const alt = this.byContent.get(c);      // meanwhile: the nearest bucket we already have, drawn scaled
          if (alt?.length) { const kb = alt.reduce((a, q) => (Math.abs(Math.log2(q / k)) < Math.abs(Math.log2(a / k)) ? q : a)); e = this.entries.get(c + "@" + kb); }
        }
        if (e) push(m, e.x0, e.y0, e.w, e.h, e.slot, o, o, o, o);
      }
    };
    walk(scene.root, I, 1);
    const drawn = n - 1;
    if (this.showFrame) {
      // dim everything outside the frame (4 rects), then a 1-px border
      const vx0 = view.cx - halfW, vy0 = view.cy - halfH, vx1 = view.cx + halfW, vy1 = view.cy + halfH, fw = scene.frame.w, fh = scene.frame.h, px = 1 / view.zoom;
      const dim = (x0: number, y0: number, x1: number, y1: number) => { if (x1 > x0 && y1 > y0) rect(x0, y0, x1 - x0, y1 - y0, 0.118, 0.118, 0.133, 0.62); };
      dim(vx0, vy0, vx1, Math.min(0, vy1)); dim(vx0, Math.max(fh, vy0), vx1, vy1); dim(vx0, 0, Math.min(0, vx1), fh); dim(Math.max(fw, vx0), 0, vx1, fh);
      for (const [x, y, w, h] of [[0, 0, fw, px], [0, fh - px, fw, px], [0, 0, px, fh], [fw - px, 0, px, fh]]) rect(x, y, w, h, 1, 1, 1, 0.35);
    }
    if (jobs.length) this.pool.request(jobs);
    gl.viewport(0, 0, W, H);
    const [r0, g0, b0] = hex(this.background);
    gl.clearColor(r0, g0, b0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(this.prog); gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.subarray(0, n * FLOATS), gl.STREAM_DRAW);
    gl.uniform3f(this.loc.uView, pxPerUnit, view.cx, view.cy); gl.uniform2f(this.loc.uSize, W, H); gl.uniform1i(this.loc.uTex, 0);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.tex);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, n);
    this.stats = { ms: performance.now() - T0, items: count, drawn, calls: 1, queued: this.pool.queued, pages: this.atlas.pages.length, textures: this.entries.size };
    return this.stats;
  }
  idle() { return this.pool.idle(); }
  dispose() { this.pool.dispose(); }
}
