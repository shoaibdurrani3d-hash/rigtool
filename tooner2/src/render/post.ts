// Post effects on the GPU (Look & Light): bloom (bright pass + blur at 1/4 size), volume light rays (radial blur toward the light),
// ground fog, grain (in world units, so it sticks to the picture), vignette (on the frame), colour grade. Only runs when some effect is on.
import type { Look } from "../core/types";

const FSV = `#version 300 es
out vec2 vUV; void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); vUV = p; gl_Position = vec4(p * 2. - 1., 0., 1.); }`;
const BRIGHT = `#version 300 es
precision mediump float; in vec2 vUV; uniform sampler2D uT; uniform float uTh; out vec4 o;
void main() { vec4 c = texture(uT, vUV); float l = dot(c.rgb, vec3(.299, .587, .114)); o = vec4(c.rgb * smoothstep(uTh, uTh + .25, l), 1.); }`;
const BLUR = `#version 300 es
precision mediump float; in vec2 vUV; uniform sampler2D uT; uniform vec2 uDir; out vec4 o;
void main() { vec4 s = texture(uT, vUV) * .227;
  s += (texture(uT, vUV + uDir * 1.385) + texture(uT, vUV - uDir * 1.385)) * .316;
  s += (texture(uT, vUV + uDir * 3.231) + texture(uT, vUV - uDir * 3.231)) * .070; o = s; }`;
// depth blur (the scene camera's Blur by depth): one direction of a soft blur, 8 taps each side
const DOF = `#version 300 es
precision highp float; in vec2 vUV; uniform sampler2D uT; uniform vec2 uDir; out vec4 o;
void main() { vec4 s = vec4(0.); float k = 0.; for (int i = -8; i <= 8; i++) { float f = float(i), w = exp(-f * f / 24.); s += texture(uT, vUV + uDir * f) * w; k += w; } o = s / k; }`;
const SMALL = `#version 300 es
precision highp float; in vec2 vUV; uniform sampler2D uT; uniform vec2 uDir; out vec4 o;
void main() { o = (texture(uT, vUV + uDir) + texture(uT, vUV - uDir) + texture(uT, vUV + vec2(uDir.x, -uDir.y)) + texture(uT, vUV + vec2(-uDir.x, uDir.y))) * .25; }`;
// the blurred layers over the picture. uBack = they are the backdrop: its colours are blurred, its outer edge is not (it would fade at the sides of the frame)
const LAY = `#version 300 es
precision highp float; in vec2 vUV; uniform sampler2D uT, uS; uniform float uBack; out vec4 o;
void main() { o = texture(uT, vUV); if (uBack > .5) o = vec4(o.rgb / max(o.a, 1e-3), 1.) * texture(uS, vUV).a; }`;
// the camera's tilt: the picture (drawn larger, straight) turned; Catmull-Rom, so that it stays as crisp as it was
const TURN = `#version 300 es
precision highp float; in vec2 vUV; uniform sampler2D uT; uniform vec2 uOut, uIn, uCS; out vec4 o;
void main() { vec2 d = (vUV - .5) * uOut, p = vec2(uCS.x * d.x - uCS.y * d.y, uCS.y * d.x + uCS.x * d.y) + uIn * .5, c = floor(p - .5) + .5, f = p - c;
  vec2 w0 = f * (-.5 + f * (1. - .5 * f)), w1 = 1. + f * f * (-2.5 + 1.5 * f), w2 = f * (.5 + f * (2. - 1.5 * f)), w3 = f * f * (-.5 + .5 * f), w = w1 + w2, a = (c - 1.) / uIn, b = (c + w2 / w) / uIn, e = (c + 2.) / uIn; vec4 s = vec4(0.);
  s += texture(uT, vec2(a.x, a.y)) * w0.x * w0.y + texture(uT, vec2(b.x, a.y)) * w.x * w0.y + texture(uT, vec2(e.x, a.y)) * w3.x * w0.y;
  s += texture(uT, vec2(a.x, b.y)) * w0.x * w.y + texture(uT, vec2(b.x, b.y)) * w.x * w.y + texture(uT, vec2(e.x, b.y)) * w3.x * w.y;
  s += texture(uT, vec2(a.x, e.y)) * w0.x * w3.y + texture(uT, vec2(b.x, e.y)) * w.x * w3.y + texture(uT, vec2(e.x, e.y)) * w3.x * w3.y; o = vec4(max(s.rgb, 0.), 1.); }`;
// light shafts (screen-space scattering): every pixel marches all the way to the light and gathers the bright pixels on the way; Length = how slowly they fade
const RAYS = `#version 300 es
precision mediump float; in vec2 vUV; uniform sampler2D uT; uniform vec2 uLight; uniform float uLen; out vec4 o;
void main() { vec2 d = (vUV - uLight) / 48.; vec2 p = vUV; vec3 s = vec3(0.); float w = 1., decay = mix(.9, .995, uLen);
  for (int i = 0; i < 48; i++) { p -= d; s += texture(uT, p).rgb * w; w *= decay; } o = vec4(s * (2.5 / 48.), 1.); }`;
const COMP = `#version 300 es
precision highp float; in vec2 vUV; uniform sampler2D uScene, uBloom, uRays;
uniform vec3 uView; uniform vec2 uSize; uniform vec4 uFrame;      // view: px per unit, cx, cy; frame: w, h (world)
uniform float uBloomK; uniform vec3 uRaysC; uniform vec4 uFog; uniform vec2 uFogBand; uniform vec2 uGrain; uniform float uVig;
uniform vec4 uGrade; uniform vec4 uTint; uniform int uTone; out vec4 o;
// tone mapping (HDR -> screen): soft = the art's colours untouched up to 88 %, only light above that rolls off (no hard clip, bright light goes white);
// filmic = ACES (the Unity / Blender look); off = clip
vec3 tone(vec3 c) {
  c = max(c, 0.);
  if (uTone == 1) return clamp((c * (2.51 * c + .03)) / (c * (2.43 * c + .59) + .14), 0., 1.);
  if (uTone == 2) return clamp(c, 0., 1.);
  float k = .88; vec3 hi = k + (1. - k) * (1. - exp(-(c - k) / (1. - k)));      // each channel rolls off on its own: very bright light heads to white
  return mix(c, hi, step(k, c));
}
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
void main() {
  vec3 c = texture(uScene, vUV).rgb;
  vec2 px = vec2(vUV.x, 1. - vUV.y) * uSize, w = (px - uSize * .5) / uView.x + uView.yz;      // world position of this pixel
  vec2 f = w / uFrame.xy;                                                                     // frame coordinates (0..1 inside the frame)
  c += texture(uBloom, vUV).rgb * uBloomK + texture(uRays, vUV).rgb * uRaysC;
  if (uFog.a > 0.) { float a = uFog.a * smoothstep(uFogBand.x, uFogBand.y, f.y) * (.8 + .4 * noise(w * .004 + vec2(0., f.y * 3.))); c = mix(c, uFog.rgb, clamp(a, 0., 1.)); }
  // grade: exposure (stops), contrast, saturation, tint
  c *= exp2(uGrade.x);
  c = (c - .5) * (1. + uGrade.y) + .5;
  float l = dot(c, vec3(.299, .587, .114)); c = mix(vec3(l), c, 1. + uGrade.z);
  c = mix(c, c * uTint.rgb, uTint.a);
  if (uVig > 0.) { vec2 q = f - .5; c *= 1. - uVig * smoothstep(.25, .75, length(q * vec2(1., uFrame.y / uFrame.x) * 1.2)); }
  if (uGrain.x > 0.) { float g = hash(floor(w / max(.2, uGrain.y))) - .5; c += g * uGrain.x * .25; }
  o = vec4(clamp(tone(c), 0., 1.), 1.);
}`;

export const lookActive = (L: Look | undefined) => !!L && (L.grade.tone === "filmic" || L.bloom.strength > 0 || L.rays.strength > 0 || L.fog.density > 0 || L.grain.amount > 0 || L.vignette > 0 || L.grade.exposure !== 0 || L.grade.contrast !== 0 || L.grade.saturation !== 0 || L.grade.tintAmount > 0);
const hex3 = (c: string): [number, number, number] => { const m = /^#?([0-9a-f]{6})/i.exec(c.trim()); const v = m ? parseInt(m[1], 16) : 0x808080; return [(v >> 16 & 255) / 255, (v >> 8 & 255) / 255, (v & 255) / 255]; };

interface Target { tex: WebGLTexture; fb: WebGLFramebuffer; w: number; h: number; plain?: boolean }      // plain = 8 bits, as the screen (no effects follow)
export class Post {
  private progs: Record<string, { p: WebGLProgram; u: Record<string, WebGLUniformLocation | null> }> = {};
  private scene: Target | null = null;
  private small: Target[] = [];
  private vao: WebGLVertexArrayObject;
  readonly hdr: boolean;      // HDR light buffer: the scene and bloom render into 16-bit float targets (lights add past white), tone mapped at the end
  constructor(private gl: WebGL2RenderingContext) {
    this.hdr = !!gl.getExtension("EXT_color_buffer_float");
    const mk = (fs: string, names: string[]) => {
      const sh = (t: number, s: string) => { const x = gl.createShader(t)!; gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x) || "post shader"); return x; };
      const p = gl.createProgram()!; gl.attachShader(p, sh(gl.VERTEX_SHADER, FSV)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || "post link");
      return { p, u: Object.fromEntries(names.map((n) => [n, gl.getUniformLocation(p, n)])) };
    };
    this.progs.bright = mk(BRIGHT, ["uT", "uTh"]);
    this.progs.blur = mk(BLUR, ["uT", "uDir"]);
    this.progs.dof = mk(DOF, ["uT", "uDir"]); this.progs.small = mk(SMALL, ["uT", "uDir"]); this.progs.lay = mk(LAY, ["uT", "uS", "uBack"]); this.progs.turn = mk(TURN, ["uT", "uOut", "uIn", "uCS"]);
    this.progs.rays = mk(RAYS, ["uT", "uLight", "uLen"]);
    this.progs.comp = mk(COMP, ["uScene", "uBloom", "uRays", "uView", "uSize", "uFrame", "uBloomK", "uRaysC", "uFog", "uFogBand", "uGrain", "uVig", "uGrade", "uTint", "uTone"]);
    this.vao = gl.createVertexArray()!;
  }
  private target(t: Target | null, w: number, h: number, plain = false): Target {
    const gl = this.gl;
    if (t && t.w === w && t.h === h && !!t.plain === plain) return t;
    if (t) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fb); }
    const tex = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, this.hdr && !plain ? gl.RGBA16F : gl.RGBA8, w, h);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    const fb = gl.createFramebuffer()!; gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { tex, fb, w, h, plain };
  }
  // the framebuffer the scene is drawn into (full size)
  begin(W: number, H: number, plain = false): WebGLFramebuffer {
    this.scene = this.target(this.scene, W, H, plain); this.turned = null;
    return this.scene.fb;
  }
  // the camera's tilt: the drawn picture turned by a (radians, screen direction) into W x H; toScreen = nothing follows
  private turnT: Target | null = null; private turned: Target | null = null;
  turn(W: number, H: number, a: number, toScreen: boolean) {
    const gl = this.gl, S = this.scene!; this.turned = toScreen ? null : (this.turnT = this.target(this.turnT, W, H));
    this.pass("turn", this.turned, W, H, (u) => { gl.uniform1i(u.uT, 0); gl.uniform2f(u.uOut, W, H); gl.uniform2f(u.uIn, S.w, S.h); gl.uniform2f(u.uCS, Math.cos(a), Math.sin(a)); }, [S.tex]);
    gl.activeTexture(gl.TEXTURE0);
  }
  // depth blur: some layers on a clear picture of their own, then blurred (r = pixels) and laid over dst
  private lay: Target | null = null; private layS: Record<number, [Target, Target]> = {};
  layerBegin(W: number, H: number, plain: boolean) {
    const gl = this.gl; this.lay = this.target(this.lay, W, H, plain);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.lay.fb); gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
  }
  layerEnd(dst: WebGLFramebuffer | null, W: number, H: number, r: number, back: boolean) {
    const gl = this.gl, L = this.lay!, ds = r > 40 ? 8 : r > 16 ? 4 : r > 7 ? 2 : 1, w = Math.max(1, Math.ceil(W / ds)), h = Math.max(1, Math.ceil(H / ds)), q = this.layS[ds], pl = !!L.plain;
    const A = this.target(q?.[0] ?? null, w, h, pl), B = this.target(q?.[1] ?? null, w, h, pl), st = r / 8; this.layS[ds] = [A, B]; let src = L.tex;
    if (ds > 1) { const k = ds / 4; this.pass("small", A, W, H, (u) => { gl.uniform1i(u.uT, 0); gl.uniform2f(u.uDir, k / W, k / H); }, [src]); src = A.tex; }
    this.pass("dof", B, W, H, (u) => { gl.uniform1i(u.uT, 0); gl.uniform2f(u.uDir, st / W, 0); }, [src]);
    this.pass("dof", A, W, H, (u) => { gl.uniform1i(u.uT, 0); gl.uniform2f(u.uDir, 0, st / H); }, [B.tex]);
    const pr = this.progs.lay; gl.bindFramebuffer(gl.FRAMEBUFFER, dst); gl.viewport(0, 0, W, H); gl.useProgram(pr.p); gl.bindVertexArray(this.vao); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, L.tex); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, A.tex); gl.uniform1i(pr.u.uT, 0); gl.uniform1i(pr.u.uS, 1); gl.uniform1f(pr.u.uBack, back ? 1 : 0); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  sceneTexture() { return this.scene!.tex; }
  private pass(name: string, dst: Target | null, W: number, H: number, setup: (u: Record<string, WebGLUniformLocation | null>) => void, srcs: WebGLTexture[]) {
    const gl = this.gl, pr = this.progs[name];
    gl.bindFramebuffer(gl.FRAMEBUFFER, dst ? dst.fb : null);
    gl.viewport(0, 0, dst ? dst.w : W, dst ? dst.h : H);
    gl.useProgram(pr.p); gl.bindVertexArray(this.vao); gl.disable(gl.BLEND);
    srcs.forEach((t, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); });
    setup(pr.u);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  // run the effects and write the final picture to the screen
  finish(L: Look, W: number, H: number, view: { cx: number; cy: number; pxPerUnit: number }, fw: number, fh: number) {
    const gl = this.gl, sw = Math.max(1, W >> 2), sh = Math.max(1, H >> 2);
    for (let i = 0; i < 3; i++) this.small[i] = this.target(this.small[i] ?? null, sw, sh);
    const [A, B, R] = this.small, src = (this.turned ?? this.scene!).tex;
    const needBright = L.bloom.strength > 0 || L.rays.strength > 0;
    if (needBright) {
      this.pass("bright", A, W, H, (u) => { gl.uniform1i(u.uT, 0); gl.uniform1f(u.uTh, L.rays.strength > 0 && L.bloom.strength <= 0 ? 0.55 : L.bloom.threshold); }, [src]);
      if (L.rays.strength > 0) {
        const lx = (L.rays.x * fw - view.cx) * view.pxPerUnit / W + 0.5, ly = 1 - ((L.rays.y * fh - view.cy) * view.pxPerUnit / H + 0.5);
        this.pass("rays", R, W, H, (u) => { gl.uniform1i(u.uT, 0); gl.uniform2f(u.uLight, lx, ly); gl.uniform1f(u.uLen, Math.max(0.05, Math.min(1, L.rays.length))); }, [A.tex]);
      }
      if (L.bloom.strength > 0) {
        const r = Math.max(0.5, (L.bloom.radius * view.pxPerUnit) / 4 / 3.2);      // radius in world units -> tap spacing at 1/4 size (the 5-tap kernel reaches ~3.2 spacings)
        for (let it = 0; it < 2; it++) {
          this.pass("blur", B, W, H, (u) => { gl.uniform1i(u.uT, 0); gl.uniform2f(u.uDir, (r * (it + 1)) / sw, 0); }, [A.tex]);
          this.pass("blur", A, W, H, (u) => { gl.uniform1i(u.uT, 0); gl.uniform2f(u.uDir, 0, (r * (it + 1)) / sh); }, [B.tex]);
        }
      }
    }
    const [fr, fg, fb] = hex3(L.fog.color), [tr, tg, tb] = hex3(L.grade.tint), [rr, rg, rb] = hex3(L.rays.color);
    if (!(L.rays.strength > 0)) { gl.bindFramebuffer(gl.FRAMEBUFFER, R.fb); gl.viewport(0, 0, sw, sh); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); }
    if (!(L.bloom.strength > 0)) { gl.bindFramebuffer(gl.FRAMEBUFFER, A.fb); gl.viewport(0, 0, sw, sh); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); }
    this.pass("comp", null, W, H, (u) => {
      gl.uniform1i(u.uScene, 0); gl.uniform1i(u.uBloom, 1); gl.uniform1i(u.uRays, 2);
      gl.uniform3f(u.uView, view.pxPerUnit, view.cx, view.cy); gl.uniform2f(u.uSize, W, H); gl.uniform4f(u.uFrame, fw, fh, 0, 0);
      gl.uniform1f(u.uBloomK, L.bloom.strength); gl.uniform3f(u.uRaysC, rr * L.rays.strength, rg * L.rays.strength, rb * L.rays.strength);
      gl.uniform4f(u.uFog, fr, fg, fb, L.fog.density); gl.uniform2f(u.uFogBand, L.fog.top, Math.max(L.fog.top + 0.01, L.fog.bottom));
      gl.uniform2f(u.uGrain, L.grain.amount, L.grain.size); gl.uniform1f(u.uVig, L.vignette);
      gl.uniform4f(u.uGrade, L.grade.exposure, L.grade.contrast, L.grade.saturation, 0); gl.uniform4f(u.uTint, tr, tg, tb, L.grade.tintAmount); gl.uniform1i(u.uTone, L.grade.tone === "filmic" ? 1 : L.grade.tone === "off" ? 2 : 0);
    }, [src, A.tex, R.tex]);
    gl.activeTexture(gl.TEXTURE0);
  }
}
