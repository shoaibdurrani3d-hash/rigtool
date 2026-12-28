// The marks an effect leaves on the ground it stands on (core/fxGround.ts): soft shadow, glow, burn mark, wet patch, stain. Flat ellipses.
import type { Mark } from "../core/fxGround";
import { program } from "./fxLayer";
const VS = `#version 300 es
uniform vec3 V; uniform vec2 Z; uniform vec4 R; out vec2 p; void main() { vec2 e = vec2(gl_VertexID % 2, gl_VertexID / 2) * 2. - 1.; p = e * 1.35; vec2 w = R.xy + p * R.zw, s = (w - V.xy) * V.z + Z * .5; gl_Position = vec4(s.x / Z.x * 2. - 1., 1. - s.y / Z.y * 2., 0., 1.); }`;
const FS = `#version 300 es
precision highp float; in vec2 p; uniform vec4 R; uniform vec3 C, Y; uniform vec4 K; uniform float uT, uP; out vec4 o;      // K = kind, strength, seed, hot · Y = the sky (what a wet floor mirrors) · uP = painted
float h2(vec2 q) { q = fract(q * vec2(123.34, 456.21)); q += dot(q, q + 45.32); return fract(q.x * q.y); }
float vn(vec2 q) { vec2 i = floor(q), f = fract(q); f = f * f * (3. - 2. * f); return mix(mix(h2(i), h2(i + vec2(1., 0.)), f.x), mix(h2(i + vec2(0., 1.)), h2(i + vec2(1., 1.)), f.x), f.y); }
float fb(vec2 q) { return vn(q) * .55 + vn(q * 2.3 + 7.1) * .29 + vn(q * 5.1 + 3.3) * .16; }
void main() {
  float r = length(p), k = K.x, sd = K.z; vec2 g = vec2(p.x * R.z, p.y * R.w * 3.6) / max(46., R.z * .22);
  if (k < .5) { float a = 1. - smoothstep(.0, 1.05, r); a = a * a * (3. - 2. * a); a = mix(a, smoothstep(.10, .24, a) * .45 + smoothstep(.46, .62, a) * .45, uP * .55); a *= K.y; o = vec4(C * a, a); }
  else if (k < 1.5) { float a = max(0., 1. - r / 1.3); a = a * a * a; o = vec4(C * a * K.y, 0.); }
  else if (k < 2.5) {      // burnt: black in the middle, torn at its edge, with rays; still glows for a moment
    float an = atan(p.y, p.x), n = fb(g * 1.1 + sd), ray = vn(vec2(an * 5. + sd, sd)) * .5 + vn(vec2(an * 13. + sd, 3.)) * .3, e = r + (n - .5) * .34 + (ray - .4) * .30 * smoothstep(.45, 1., r), w = mix(.40, .16, uP), a = 1. - smoothstep(.86 - w, .86 + w * .4, e), inn = 1. - smoothstep(.15, .8, e); a *= (.55 + .45 * inn) * (.90 + .2 * fb(g * 1.4)) * K.y;
    float c = pow(vn(g * 5. + sd * 3.), 5.) * smoothstep(.95, .2, e) * K.w * (.6 + .4 * sin(uT * 6. + n * 30.)); a = min(a, .95); o = vec4(C * a, a) + vec4(vec3(1., .34, .07) * c * 1.5, 0.); }
  else {      // wet, or stained: ragged tongues, crisp when painted, the wet one mirrors the sky
    float n = fb(g * .8 + sd), e = r + (n - .5) * .42, w = mix(.14, .045, uP), a = (1. - smoothstep(.80 - w, .80 + w, e)), sp = 0.; for (int i = 0; i < 9; i++) { float f = float(i) + sd; vec2 c = vec2(cos(f * 2.4), sin(f * 2.4)) * (.92 + .22 * h2(vec2(f, 1.))); sp = max(sp, 1. - smoothstep(.55, 1., length((p - c) * vec2(R.z / R.w * .2, 1.) * (9. + 8. * h2(vec2(f, 2.)))))); } a = max(a, sp * step(.02, K.y)) * K.y;
    float gl = k < 3.5 ? smoothstep(.52, .62, vn(vec2(g.x * .5 + sd, g.y * 2.6))) * smoothstep(.85, .5, e) * .5 : smoothstep(.62, .7, vn(vec2(g.x * .7 + sd, g.y * 2.2))) * smoothstep(.8, .45, e) * .22; o = vec4(mix(C, k < 3.5 ? Y : C + .35, gl) * a, a); }
}`;
export class GroundGL {
  private p: WebGLProgram | null = null; private L: Record<string, WebGLUniformLocation | null> = {}; private vao: WebGLVertexArrayObject | null = null;
  constructor(private gl: WebGL2RenderingContext) {}
  draw(M: Mark[], W: number, H: number, view: { x: number; y: number; k: number }, sky: number[], time: number, paint: number, glob: number): number {
    const gl = this.gl; if (!M.length) return 0; if (!this.p) { this.p = program(gl, VS, FS); for (const u of ["V", "Z", "R", "C", "Y", "K", "uT", "uP"]) this.L[u] = gl.getUniformLocation(this.p, u); } const L = this.L; gl.useProgram(this.p); gl.bindVertexArray((this.vao ??= gl.createVertexArray())); gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniform3f(L.V, view.x, view.y, view.k); gl.uniform2f(L.Z, W, H); gl.uniform3f(L.Y, sky[0], sky[1], sky[2]); gl.uniform1f(L.uT, time); gl.uniform1f(L.uP, paint);
    for (const m of M) { const g = m.kind === 1 ? 1 : glob; gl.uniform4f(L.R, m.x, m.y, m.rx, m.ry); gl.uniform3f(L.C, m.col[0] * g, m.col[1] * g, m.col[2] * g); gl.uniform4f(L.K, m.kind, m.a, m.seed, m.hot); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); } return M.length;
  }
  dispose() { if (this.p) this.gl.deleteProgram(this.p); this.p = null; }
}
