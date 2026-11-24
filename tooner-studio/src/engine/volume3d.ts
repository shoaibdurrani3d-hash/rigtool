// 14Q (option B): "3D volume". Every art part of a flat-art skeleton character becomes a real 3D object: a FRONT surface (the art, at the bone's plane), a BACK surface
// (the art mirrored when seen from behind) a small thickness behind it, and SIDE WALLS along the art's outline (marching squares on the texture's alpha), so a part seen from
// the side has volume. All parts of one character go through ONE z-buffer (WebGL2, per-pixel depth, perspective-correct texture), so limbs and torso interleave by real depth.
// The vertices come from render.ts (`cardsPosed`): art (x, y, local z) -> skinned along the bone chain -> bone 3D frames -> layer yaw -> the REAL Projector -> comp px + depth.
// The GL image is drawn into the 2D canvas of renderFrame, so the viewport, the preview and renderHQ / video export give the same pixels. No GL (no WebGL2, a plain node test):
// `volumeSupported()` is false and render.ts falls back to the 14P cards.
export interface VContour { segs: Float32Array }        // per segment: u0 v0 u1 v1 r g b (texture px, wall colour 0..1)
export interface VLayer { tex: WebGLTexture; w: number; h: number; art: (u: number, v: number) => [number, number]; contour: VContour | null; nx: number; ny: number }
export type V3F = (x: number, y: number, z: number) => [number, number, number] | null;      // art x, y + local z (+ = toward the viewer) -> comp px x, y + camera depth
export interface VPartIn { layers: VLayer[]; V: V3F; thick: number; z0: number; erase: boolean; head: boolean; flip: number }      // flip = -1 for a mirrored character (root.flip): the front surface's winding is reversed
export const V3S = ((globalThis as unknown as { __V3S?: { n: number; ms: number; tris: number; tex: number; build: number; gl: number; blit: number } }).__V3S ||= { n: 0, ms: 0, tris: 0, tex: 0, build: 0, gl: 0, blit: 0 });

const ANISO = false;
const AA = true;       // MSAA 4x + alpha-to-coverage: the art's own (alpha) edges are antialiased in the z-buffer pass (SS > 1 = supersample as well; costs 4x the fill without a GPU)
let GL: { c: HTMLCanvasElement; g: WebGL2RenderingContext; pT: WebGLProgram; pW: WebGLProgram; pD: WebGLProgram; vbo: WebGLBuffer; vao: WebGLVertexArrayObject; aniso: number } | null | undefined;
const VS = `#version 300 es
layout(location=0) in vec4 aClip; layout(location=1) in vec2 aUV; layout(location=2) in vec3 aCol;
out vec2 vUV; out vec3 vCol; uniform float uDz;
void main(){ vUV = aUV; vCol = aCol; vec4 p = aClip; p.z += uDz * p.w; gl_Position = p; }`;
const FT = `#version 300 es
precision highp float; in vec2 vUV; in vec3 vCol; out vec4 o; uniform sampler2D uTex; uniform float uErase;
void main(){ vec4 c = texture(uTex, vUV); if (c.a < (uErase > 0.5 ? 0.5 : 0.02)) discard; o = uErase > 0.5 ? vec4(0.0) : c; }`;
const FW = `#version 300 es
precision highp float; in vec2 vUV; in vec3 vCol; out vec4 o; uniform float uErase;
void main(){ o = uErase > 0.5 ? vec4(0.0) : vec4(vCol, 1.0); }`;
function prog(g: WebGL2RenderingContext, fs: string): WebGLProgram | null {
  const mk = (type: number, src: string) => { const s = g.createShader(type)!; g.shaderSource(s, src); g.compileShader(s); return g.getShaderParameter(s, g.COMPILE_STATUS) ? s : null; };
  const v = mk(g.VERTEX_SHADER, VS), f = mk(g.FRAGMENT_SHADER, fs);
  if (!v || !f) return null;
  const p = g.createProgram()!; g.attachShader(p, v); g.attachShader(p, f); g.linkProgram(p);
  return g.getProgramParameter(p, g.LINK_STATUS) ? p : null;
}
function gl() {
  if (GL !== undefined) return GL;
  GL = null;
  if (typeof document === "undefined") return GL;
  try {
    const c = document.createElement("canvas"); c.width = 16; c.height = 16;
    const g = c.getContext("webgl2", { antialias: AA, alpha: true, premultipliedAlpha: true, depth: true, preserveDrawingBuffer: false, powerPreference: "high-performance" }) as WebGL2RenderingContext | null;
    if (!g) return GL;
    const FDEC = `#version 300 es
precision highp float; in vec2 vUV; in vec3 vCol; out vec4 o; uniform sampler2D uTex; uniform vec4 uMap; uniform vec2 uCv;
void main(){ vec2 uv = vec2((uMap.x + gl_FragCoord.x / uMap.z) / uCv.x, (uMap.y + (uMap.w - gl_FragCoord.y) / uMap.z) / uCv.y); o = texture(uTex, uv); }`;
    const pT = prog(g, FT), pW = prog(g, FW), pD = prog(g, FDEC);
    if (!pT || !pW || !pD) return GL;
    const vbo = g.createBuffer()!, vao = g.createVertexArray()!;
    g.bindVertexArray(vao); g.bindBuffer(g.ARRAY_BUFFER, vbo);
    g.enableVertexAttribArray(0); g.vertexAttribPointer(0, 4, g.FLOAT, false, 36, 0);
    g.enableVertexAttribArray(1); g.vertexAttribPointer(1, 2, g.FLOAT, false, 36, 16);
    g.enableVertexAttribArray(2); g.vertexAttribPointer(2, 3, g.FLOAT, false, 36, 24);
    const ext = g.getExtension("EXT_texture_filter_anisotropic");
    GL = { c, g, pT, pW, pD, vbo, vao, aniso: ext ? Math.min(4, g.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT)) : 0 };
  } catch { GL = null; }
  return GL;
}
export const volumeSupported = () => !!gl();

// ---- textures --------------------------------------------------------------
const TEXS = new WeakMap<object, WebGLTexture>();
const VOL_TEX: WebGLTexture[] = [];                  // volatile textures (the 2D scratch canvas is reused): uploaded at once, one GL texture per use in a frame
let volUse = 0;
export const volumeNewFrame = () => { volUse = 0; };
function upload(g: WebGL2RenderingContext, t: WebGLTexture, src: TexImageSource, mip: boolean) {
  g.bindTexture(g.TEXTURE_2D, t);
  g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, false);
  g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, src);
  if (mip) g.generateMipmap(g.TEXTURE_2D);
  g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, mip ? g.LINEAR_MIPMAP_LINEAR : g.LINEAR); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.LINEAR);
  g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
  const G = GL!; if (G.aniso && ANISO) g.texParameterf(g.TEXTURE_2D, 0x84fe, G.aniso);
}
// `key` = the cached Tex / image object (stable: uploaded once); volatile = a canvas that is overwritten every frame (uploaded now, valid for this frame)
export function volumeTexture(key: object, src: TexImageSource, volatile: boolean): WebGLTexture | null {
  const G = gl(); if (!G) return null;
  const g = G.g;
  V3S.tex++;
  if (!volatile) { let t = TEXS.get(key); if (!t) { t = g.createTexture()!; upload(g, t, src, true); TEXS.set(key, t); } return t; }
  const t = VOL_TEX[volUse] || (VOL_TEX[volUse] = g.createTexture()!); volUse++;
  upload(g, t, src, false);
  return t;
}

// ---- outline -----------------------------------------------------------------
// marching squares on the alpha of a small copy of the texture (<= 112 cells on the long side); each contour piece becomes one wall quad. Colour: the art a few cells inside the edge, darkened.
const CONT = new WeakMap<object, VContour>();
let SMALL: HTMLCanvasElement | null = null;
const MAXC = 112;
export function contourOf(key: object, src: CanvasImageSource, w: number, h: number, volatile: boolean): VContour | null {
  if (typeof document === "undefined") return null;
  if (!volatile) { const c = CONT.get(key); if (c) return c; }
  const sc = Math.min(1, MAXC / Math.max(w, h)), cw = Math.max(2, Math.round(w * sc)), ch = Math.max(2, Math.round(h * sc));
  const cv = SMALL || (SMALL = document.createElement("canvas"));
  if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; }
  const x = cv.getContext("2d", { willReadFrequently: true })!;
  x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, cw, ch); x.imageSmoothingEnabled = true; x.drawImage(src, 0, 0, cw, ch);
  const d = x.getImageData(0, 0, cw, ch).data, W = cw + 2, H = ch + 2, A = new Float32Array(W * H);
  for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) A[(j + 1) * W + i + 1] = d[(j * cw + i) * 4 + 3] / 255;
  const out: number[] = [], kx = w / cw, ky = h / ch;
  const col = (mx: number, my: number, nx: number, ny: number): [number, number, number] => {
    // walk inward (toward the opaque side) up to 5 cells and take the first well-covered pixel
    for (let s = 5; s >= 0; s--) {
      const i = Math.floor(mx + nx * s), j = Math.floor(my + ny * s);
      if (i < 0 || j < 0 || i >= cw || j >= ch) continue;
      const k = (j * cw + i) * 4, a = d[k + 3];
      if (a > 200) return [(d[k] / a) * 0.8, (d[k + 1] / a) * 0.8, (d[k + 2] / a) * 0.8];
    }
    const i = Math.max(0, Math.min(cw - 1, Math.floor(mx))), j = Math.max(0, Math.min(ch - 1, Math.floor(my))), k = (j * cw + i) * 4, a = d[k + 3] || 1;
    return [(d[k] / a) * 0.8, (d[k + 1] / a) * 0.8, (d[k + 2] / a) * 0.8];
  };
  const seg = (ax: number, ay: number, bx: number, by: number) => {
    const mx = (ax + bx) / 2 - 1, my = (ay + by) / 2 - 1;      // (-1: the 1-cell padding)
    // inward = toward larger alpha: gradient of the padded alpha at the middle
    const gi = Math.round(mx + 1), gj = Math.round(my + 1), gx = A[gj * W + Math.min(W - 1, gi + 1)] - A[gj * W + Math.max(0, gi - 1)], gy = A[Math.min(H - 1, gj + 1) * W + gi] - A[Math.max(0, gj - 1) * W + gi], L = Math.hypot(gx, gy) || 1;
    const c = col(mx - 0.5, my - 0.5, gx / L, gy / L);
    out.push((ax - 1) * kx, (ay - 1) * ky, (bx - 1) * kx, (by - 1) * ky, Math.min(1, c[0]), Math.min(1, c[1]), Math.min(1, c[2]));
  };
  // cell corners at integer padded coords; value at (i, j) = A[j*W+i]; the pixel centre is at +0.5, so shift by 0.5 when emitting
  for (let j = 0; j < H - 1; j++) for (let i = 0; i < W - 1; i++) {
    const tl = A[j * W + i], tr = A[j * W + i + 1], br = A[(j + 1) * W + i + 1], bl = A[(j + 1) * W + i];
    const c = (tl >= 0.5 ? 8 : 0) | (tr >= 0.5 ? 4 : 0) | (br >= 0.5 ? 2 : 0) | (bl >= 0.5 ? 1 : 0);
    if (c === 0 || c === 15) continue;
    const f = (a0: number, a1: number) => (a1 === a0 ? 0.5 : Math.max(0, Math.min(1, (0.5 - a0) / (a1 - a0))));
    const E = [() => [i + f(tl, tr) + 0.5, j + 0.5], () => [i + 1 + 0.5, j + f(tr, br) + 0.5], () => [i + f(bl, br) + 0.5, j + 1 + 0.5], () => [i + 0.5, j + f(tl, bl) + 0.5]];
    const put = (a: number, b: number) => { const p = E[a](), q = E[b](); seg(p[0], p[1], q[0], q[1]); };
    switch (c) {
      case 1: case 14: put(3, 2); break;
      case 2: case 13: put(2, 1); break;
      case 3: case 12: put(3, 1); break;
      case 4: case 11: put(0, 1); break;
      case 5: put(0, 3); put(2, 1); break;
      case 6: case 9: put(0, 2); break;
      case 7: case 8: put(0, 3); break;
      case 10: put(0, 1); put(3, 2); break;
    }
  }
  const r: VContour = { segs: new Float32Array(simplify(out, kx, ky)) };
  if (!volatile) CONT.set(key, r);
  return r;
}


// chain the unit segments into polylines (their ends are shared exactly) and thin them out (Douglas-Peucker, 0.6 of a mask cell): a straight edge becomes ONE wall quad, not one per cell
function simplify(segs: number[], kx: number, ky: number): number[] {
  const n = segs.length / 7;
  if (n < 3) return segs;
  const key = (x: number, y: number) => Math.round(x * 1000) + "," + Math.round(y * 1000);
  const at = new Map<string, number[]>();
  for (let i = 0; i < n; i++) for (const e of [0, 2]) { const k = key(segs[i * 7 + e], segs[i * 7 + e + 1]); const a = at.get(k); if (a) a.push(i * 2 + (e ? 1 : 0)); else at.set(k, [i * 2 + (e ? 1 : 0)]); }
  const used = new Uint8Array(n), out: number[] = [];
  const tol = 0.6 * Math.max(kx, ky);
  const next = (x: number, y: number) => { const a = at.get(key(x, y)); if (a) for (const c of a) { const i = c >> 1; if (!used[i]) return c; } return -1; };
  for (let s0 = 0; s0 < n; s0++) {
    if (used[s0]) continue;
    used[s0] = 1;
    const pts: number[][] = [[segs[s0 * 7], segs[s0 * 7 + 1], segs[s0 * 7 + 4], segs[s0 * 7 + 5], segs[s0 * 7 + 6]], [segs[s0 * 7 + 2], segs[s0 * 7 + 3], segs[s0 * 7 + 4], segs[s0 * 7 + 5], segs[s0 * 7 + 6]]];
    for (let dir = 0; dir < 2; dir++) {
      for (;;) {
        const e = dir === 0 ? pts[pts.length - 1] : pts[0], c = next(e[0], e[1]);
        if (c < 0) break;
        const i = c >> 1; used[i] = 1;
        const far = c & 1 ? 0 : 2, q = [segs[i * 7 + far], segs[i * 7 + far + 1], segs[i * 7 + 4], segs[i * 7 + 5], segs[i * 7 + 6]];
        if (dir === 0) pts.push(q); else pts.unshift(q);
      }
    }
    // Douglas-Peucker (open polyline; a closed loop is split at its far point first)
    const dp = (a: number, b: number, keep: Uint8Array) => {
      let m = -1, md = 0;
      const ax = pts[a][0], ay = pts[a][1], bx = pts[b][0], by = pts[b][1], dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1e-9;
      for (let i = a + 1; i < b; i++) { const d = Math.abs((pts[i][0] - ax) * dy - (pts[i][1] - ay) * dx) / L; if (d > md) { md = d; m = i; } }
      if (m >= 0 && md > tol) { keep[m] = 1; dp(a, m, keep); dp(m, b, keep); }
    };
    const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
    const closed = pts.length > 3 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 1e-3;
    if (closed) { let f = 1, fd = 0; for (let i = 1; i < pts.length - 1; i++) { const d = Math.hypot(pts[i][0] - pts[0][0], pts[i][1] - pts[0][1]); if (d > fd) { fd = d; f = i; } } keep[f] = 1; dp(0, f, keep); dp(f, pts.length - 1, keep); } else dp(0, pts.length - 1, keep);
    let prev = 0;
    for (let i = 1; i < pts.length; i++) if (keep[i]) { const m = pts[Math.min(pts.length - 1, Math.floor((prev + i) / 2))]; out.push(pts[prev][0], pts[prev][1], pts[i][0], pts[i][1], m[2], m[3], m[4]); prev = i; }
  }
  return out;
}

// ---- the frame -----------------------------------------------------------------
// draw all `parts` of one character with one z-buffer into `ctx` (pixels = base o comp px). kit = the face kit already drawn (screen-aligned, ctx size) as a decal on the head's front surface.
export function drawVolume(ctx: CanvasRenderingContext2D, base: DOMMatrix, parts: VPartIn[], kit: HTMLCanvasElement | null, SS: number): { box: [number, number, number, number] | null; tris: number } {
  const G = gl();
  if (!G) return { box: null, tris: 0 };
  const T0 = performance.now(), g = G.g, CW = ctx.canvas.width, CH = ctx.canvas.height;
  const pre: number[] = [];                         // stride 8: x y d u v r g b  (canvas px)
  const groups: { kind: "t" | "w"; tex?: WebGLTexture; first: number; count: number; erase: boolean; head?: boolean; keep: number }[] = [];      // keep: +1 draws only the triangles that face the viewer in the front surface's own winding (the slab is closed by the walls: the far surface is never visible), -1 = the opposite, 0 = both
  const P = (V: V3F, x: number, y: number, z: number): [number, number, number] | null => { const q = V(x, y, z); return q ? [base.a * q[0] + base.c * q[1] + base.e, base.b * q[0] + base.d * q[1] + base.f, q[2]] : null; };
  let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity, dmin = Infinity, dmax = -Infinity;
  const push = (p: number[], u: number, v: number, r: number, gg: number, b: number) => {
    pre.push(p[0], p[1], p[2], u, v, r, gg, b);
    bx0 = Math.min(bx0, p[0]); by0 = Math.min(by0, p[1]); bx1 = Math.max(bx1, p[0]); by1 = Math.max(by1, p[1]); dmin = Math.min(dmin, p[2]); dmax = Math.max(dmax, p[2]);
  };
  for (const part of parts) {
    const zf = part.z0, zb = part.z0 - part.thick;
    for (const L of part.layers) {
      const { nx, ny } = L;
      for (const [z, front] of [[zf, true], [zb, false]] as const) {
        const first = pre.length / 8;
        const g0: (number[] | null)[] = [];
        for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const a = L.art((L.w * i) / nx, (L.h * j) / ny); g0.push(P(part.V, a[0], a[1], z)); }
        for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
          const a = g0[j * (nx + 1) + i], b = g0[j * (nx + 1) + i + 1], c = g0[(j + 1) * (nx + 1) + i], d = g0[(j + 1) * (nx + 1) + i + 1];
          if (!a || !b || !c || !d) continue;
          const u0 = i / nx, u1 = (i + 1) / nx, v0 = j / ny, v1 = (j + 1) / ny;
          push(a, u0, v0, 0, 0, 0); push(b, u1, v0, 0, 0, 0); push(c, u0, v1, 0, 0, 0);
          push(b, u1, v0, 0, 0, 0); push(d, u1, v1, 0, 0, 0); push(c, u0, v1, 0, 0, 0);
        }
        const count = pre.length / 8 - first;
        if (count) groups.push({ kind: "t", tex: L.tex, first, count, erase: part.erase, head: part.head && front, keep: part.flip * (front ? 1 : -1) });
      }
      if (L.contour && part.thick > 0.5) {
        const s = L.contour.segs, first = pre.length / 8;
        for (let k = 0; k < s.length; k += 7) {
          const a0 = L.art(s[k], s[k + 1]), a1 = L.art(s[k + 2], s[k + 3]);
          const A = P(part.V, a0[0], a0[1], zf), B = P(part.V, a1[0], a1[1], zf), C = P(part.V, a0[0], a0[1], zb), D = P(part.V, a1[0], a1[1], zb);
          if (!A || !B || !C || !D) continue;
          const r = s[k + 4], gg = s[k + 5], b = s[k + 6];
          push(A, 0, 0, r, gg, b); push(B, 0, 0, r, gg, b); push(C, 0, 0, r, gg, b);
          push(B, 0, 0, r, gg, b); push(D, 0, 0, r, gg, b); push(C, 0, 0, r, gg, b);
        }
        const count = pre.length / 8 - first;
        if (count) groups.push({ kind: "w", first, count, erase: part.erase, keep: 0 });
      }
    }
  }
  const T1 = performance.now(); V3S.build += T1 - T0;
  const nv = pre.length / 8;
  if (!nv || !(bx1 >= bx0)) return { box: null, tris: 0 };
  // the part of the picture on the canvas
  const ox = Math.max(0, Math.floor(bx0) - 2), oy = Math.max(0, Math.floor(by0) - 2), ex = Math.min(CW, Math.ceil(bx1) + 2), ey = Math.min(CH, Math.ceil(by1) + 2);
  const bw = ex - ox, bh = ey - oy;
  if (bw < 1 || bh < 1) return { box: [bx0, by0, bx1, by1], tris: 0 };
  const ss = Math.max(1, Math.min(SS, Math.floor(7000 / Math.max(bw, bh))));
  const gw = Math.ceil(bw * ss), gh = Math.ceil(bh * ss);
  const c = G.c;
  if (c.width < gw || c.height < gh) { c.width = Math.max(c.width, gw); c.height = Math.max(c.height, gh); }
  // clip coords: x_ndc * d, y_ndc * d, (A d + B), d  (z_ndc = A + B / d: linear in 1/d, so the depth test and the texture are perspective-correct)
  const dn = Math.max(1e-3, dmin - 1), df = Math.max(dn + 1, dmax + 1), Bz = -2 / (1 / dn - 1 / df), Az = 1 - Bz / df;
  const buf = new Float32Array(nv * 9);
  for (let i = 0; i < nv; i++) {
    const k = i * 8, o = i * 9, d = pre[k + 2];
    const nxd = ((pre[k] - ox) * ss) / (gw / 2) - 1, nyd = 1 - ((pre[k + 1] - oy) * ss) / (gh / 2);
    buf[o] = nxd * d; buf[o + 1] = nyd * d; buf[o + 2] = Az * d + Bz; buf[o + 3] = d;
    buf[o + 4] = pre[k + 3]; buf[o + 5] = pre[k + 4]; buf[o + 6] = pre[k + 5]; buf[o + 7] = pre[k + 6]; buf[o + 8] = pre[k + 7];
  }
  g.bindVertexArray(G.vao); g.bindBuffer(g.ARRAY_BUFFER, G.vbo); g.bufferData(g.ARRAY_BUFFER, buf, g.STREAM_DRAW);
  g.viewport(0, 0, gw, gh); g.enable(g.SCISSOR_TEST); g.scissor(0, 0, gw, gh);
  g.clearColor(0, 0, 0, 0); g.clearDepth(1); g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT);
  g.enable(g.DEPTH_TEST); g.depthFunc(g.LEQUAL); g.depthMask(true); g.disable(g.BLEND); g.disable(g.CULL_FACE);
  for (const pg of [G.pT, G.pW]) { g.useProgram(pg); g.uniform1f(g.getUniformLocation(pg, "uDz"), 0); }
  let cur: WebGLProgram | null = null;
  for (const gr of groups) {
    const pg = gr.kind === "t" ? G.pT : G.pW;
    if (pg !== cur) { g.useProgram(pg); cur = pg; }
    if (gr.keep) { g.enable(g.CULL_FACE); g.cullFace(g.BACK); g.frontFace(gr.keep > 0 ? g.CW : g.CCW); } else g.disable(g.CULL_FACE);
    if (gr.kind === "t" && !gr.erase) g.enable(g.SAMPLE_ALPHA_TO_COVERAGE); else g.disable(g.SAMPLE_ALPHA_TO_COVERAGE);
    g.uniform1f(g.getUniformLocation(pg, "uErase"), gr.erase ? 1 : 0);
    if (gr.kind === "t") { g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, gr.tex!); g.uniform1i(g.getUniformLocation(pg, "uTex"), 0); }
    g.drawArrays(g.TRIANGLES, gr.first, gr.count);
  }
  g.disable(g.SAMPLE_ALPHA_TO_COVERAGE);
  if (kit) {                                         // the face: a screen-space decal on the head's FRONT surface (depth-tested against everything nearer, e.g. an arm in front of the face)
    const kt = volumeTexture(kit, kit as unknown as TexImageSource, true);
    if (kt) {
      g.useProgram(G.pD); g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, kt);
      g.uniform1i(g.getUniformLocation(G.pD, "uTex"), 0); g.uniform4f(g.getUniformLocation(G.pD, "uMap"), ox, oy, ss, gh); g.uniform2f(g.getUniformLocation(G.pD, "uCv"), CW, CH);
      g.uniform1f(g.getUniformLocation(G.pD, "uDz"), -2e-4);
      g.depthMask(false); g.enable(g.BLEND); g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA);
      g.enable(g.CULL_FACE); g.cullFace(g.BACK);
      for (const gr of groups) if (gr.head && !gr.erase) { g.frontFace(gr.keep > 0 ? g.CW : g.CCW); g.drawArrays(g.TRIANGLES, gr.first, gr.count); }
      g.disable(g.CULL_FACE);
      g.disable(g.BLEND); g.depthMask(true);
    }
  }
  const T2 = performance.now(); V3S.gl += T2 - T1;
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.imageSmoothingEnabled = true; (ctx as CanvasRenderingContext2D & { imageSmoothingQuality: string }).imageSmoothingQuality = "high";
  ctx.drawImage(c, 0, c.height - gh, gw, gh, ox, oy, gw / ss, gh / ss);
  ctx.restore();
  V3S.blit += performance.now() - T2; V3S.n++; V3S.ms += performance.now() - T0; V3S.tris += nv / 3;
  return { box: [bx0, by0, bx1, by1], tris: nv / 3 };
}
