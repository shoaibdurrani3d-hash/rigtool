// Fake 2D lighting for cartoons (no 3D needed): a sun, point lights and an ambient level.
// Each lit layer is drawn on its own buffer, then:
//  - tint:   everything is multiplied by the light colour and the ambient level
//  - band:   a cel shadow on the side away from the light (the silhouette minus itself shifted
//            toward the light); "bands" = two steps, "soft" = blurred
//  - rim:    a thin bright edge on the side facing the light (stronger when back-lit)
//  - cast:   the silhouette laid flat on the ground, away from the sun (characters)
// Light directions are worked out in the world (X right, Y down, Z into the screen) and
// projected through the camera, so orbiting the camera moves the shading the right way.
import { evalKeys } from "./keys";
import type { Projector, V3 } from "./camera";
import type { Key, LightLayer, Project } from "./types";

export const LIGHT_DEFAULTS: Record<string, number> = {
  angle: 35, height: 45, strength: 1, ambient: 0.8, band: 0.35, shade: 0.55, rim: 0.4,
  castOp: 0.35, castLen: 1, x: 0, y: -200, z: -150, radius: 500, glow: 0.5, scene: 0.6
};
export const LIGHT_LABEL: Record<string, string> = {
  angle: "Sun direction", height: "Sun height", strength: "Strength", ambient: "Ambient", band: "Shadow width",
  shade: "Shadow darkness", rim: "Rim light", castOp: "Ground shadow", castLen: "Shadow length",
  x: "X", y: "Y", z: "Z", radius: "Reach", glow: "Glow", scene: "Tint background"
};
export const lightVal = (L: LightLayer, k: string, t: number) => evalKeys(L.tracks?.[k] as Key<number>[] | undefined, t, LIGHT_DEFAULTS[k] ?? 0);

export interface LightPreset { name: string; type: LightLayer["type"]; color: string; shadow: string; style: LightLayer["style"]; v: Record<string, number> }
export const LIGHT_PRESETS: LightPreset[] = [
  { name: "Morning", type: "sun", color: "#ffe2b8", shadow: "#5b5f9c", style: "cel", v: { angle: 20, height: 22, strength: 0.9, ambient: 0.85, band: 0.4, shade: 0.45, rim: 0.45, castOp: 0.3, castLen: 1.6, scene: 0.4 } },
  { name: "Noon", type: "sun", color: "#fffaf0", shadow: "#4a5a8a", style: "cel", v: { angle: 60, height: 75, strength: 1, ambient: 0.95, band: 0.25, shade: 0.4, rim: 0.2, castOp: 0.4, castLen: 0.5, scene: 0.1 } },
  { name: "Afternoon", type: "sun", color: "#fff0d0", shadow: "#4c4f86", style: "cel", v: { angle: 150, height: 40, strength: 1, ambient: 0.9, band: 0.35, shade: 0.5, rim: 0.35, castOp: 0.35, castLen: 1.1, scene: 0.25 } },
  { name: "Sunset", type: "sun", color: "#ff9a52", shadow: "#4a2f6b", style: "cel", v: { angle: 170, height: 10, strength: 1, ambient: 0.7, band: 0.5, shade: 0.6, rim: 0.8, castOp: 0.35, castLen: 3, scene: 0.7 } },
  { name: "Night", type: "sun", color: "#7f9cff", shadow: "#101a40", style: "soft", v: { angle: 120, height: 50, strength: 0.6, ambient: 0.45, band: 0.45, shade: 0.65, rim: 0.6, castOp: 0.2, castLen: 1, scene: 0.85 } },
  { name: "Moonlight", type: "sun", color: "#b8c8ff", shadow: "#18204a", style: "cel", v: { angle: 250, height: 35, strength: 0.8, ambient: 0.55, band: 0.5, shade: 0.6, rim: 0.9, castOp: 0.25, castLen: 1.4, scene: 0.75 } },
  { name: "Indoor lamp", type: "point", color: "#ffc77a", shadow: "#3a2a40", style: "soft", v: { strength: 1, ambient: 0.65, band: 0.45, shade: 0.5, rim: 0.5, radius: 600, glow: 0.6, scene: 0.5 } },
  { name: "Fire glow", type: "point", color: "#ff7a2a", shadow: "#2a1020", style: "soft", v: { strength: 1, ambient: 0.6, band: 0.5, shade: 0.55, rim: 0.7, radius: 450, glow: 0.8, scene: 0.5 } },
  { name: "Dramatic", type: "sun", color: "#ffffff", shadow: "#000000", style: "cel", v: { angle: 0, height: 20, strength: 1, ambient: 0.75, band: 0.6, shade: 0.75, rim: 0.3, castOp: 0.5, castLen: 2, scene: 0.3 } },
  { name: "Ambient only", type: "ambient", color: "#ffffff", shadow: "#303050", style: "cel", v: { ambient: 0.8, scene: 0.5 } }
];
export function newLight(preset = "Morning", id = "light_" + Date.now().toString(36)): LightLayer {
  const P = LIGHT_PRESETS.find((q) => q.name === preset) || LIGHT_PRESETS[0];
  const L: LightLayer = { id, kind: "light", name: P.type === "point" ? "Lamp" : P.type === "ambient" ? "Ambient" : "Sun", visible: true, type: P.type, color: P.color, shadow: P.shadow, style: P.style, cast: P.type === "sun", tracks: Object.fromEntries(Object.entries(LIGHT_DEFAULTS).map(([k, v]) => [k, [{ t: 0, v }]])) };
  applyLightPreset(L, P.name, 0);
  return L;
}
// set a preset's values (keys them at t when the property is animated)
export function applyLightPreset(L: LightLayer, name: string, t: number) {
  const P = LIGHT_PRESETS.find((q) => q.name === name);
  if (!P) return;
  L.color = P.color; L.shadow = P.shadow; L.style = P.style;
  if (L.type !== P.type && !Object.keys(L.tracks).length) L.type = P.type;
  for (const [k, v] of Object.entries(P.v)) {
    if (L.trackAnim?.[k]) { const ks = (L.tracks[k] || []).filter((q) => Math.abs(q.t - t) > 1e-4); ks.push({ t, v, ease: "smooth" }); ks.sort((a, b) => a.t - b.t); L.tracks[k] = ks; }
    else L.tracks[k] = [{ t: 0, v }];
  }
}

// world direction toward the sun: angle 0 = from the right, 90 = from the camera side,
// 180 = from the left, 270 = from behind; height 0 = horizon, 90 = straight above
export function sunDir(angle: number, height: number): V3 {
  const a = (angle * Math.PI) / 180, e = (Math.max(1, Math.min(89.5, height)) * Math.PI) / 180;
  return [Math.cos(e) * Math.cos(a), -Math.sin(e), -Math.cos(e) * Math.sin(a)];
}

export interface KeyLight {
  dir: V3;                       // world, toward the light (sun) — or null-ish for points
  color: string; shadow: string; style: LightLayer["style"];
  strength: number; band: number; shade: number; rim: number;
  cast: boolean; castOp: number; castLen: number; height: number;
  point?: V3; radius?: number;
}
export interface PointLight { pos: V3; color: string; strength: number; radius: number; glow: number; rim: number; band: number; shade: number; shadow: string; style: LightLayer["style"] }
export interface LightRig { key: KeyLight | null; points: PointLight[]; ambient: number; tint: string; scene: number }

const hex = (c: string): [number, number, number] => {
  let h = (c || "#ffffff").replace("#", "");
  if (h.length === 3) h = h.split("").map((x) => x + x).join("");
  const n = parseInt(h.slice(0, 6), 16) || 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const toHex = (r: number, g: number, b: number) => "#" + [r, g, b].map((x) => Math.round(Math.max(0, Math.min(255, x))).toString(16).padStart(2, "0")).join("");
export function mixColor(a: string, b: string, u: number) { const A = hex(a), B = hex(b); return toHex(A[0] + (B[0] - A[0]) * u, A[1] + (B[1] - A[1]) * u, A[2] + (B[2] - A[2]) * u); }
const mulColor = (c: string, k: number) => { const A = hex(c); return toHex(A[0] * k, A[1] * k, A[2] * k); };

// the lights of the scene at time t (null = no lights: draw as before)
export function lightRigAt(project: Project, t: number): LightRig | null {
  const ls = project.layers.filter((l): l is LightLayer => l.kind === "light" && l.visible && (l.t0 === undefined || t >= l.t0 - 1e-6) && (l.t1 === undefined || t < l.t1));
  if (!ls.length) return null;
  let key: KeyLight | null = null;
  const points: PointLight[] = [];
  let ambient = 1, tint = "#ffffff", scene = 0, nAmb = 0;
  for (const L of ls) {
    const v = (k: string) => lightVal(L, k, t);
    const amb = Math.max(0, Math.min(1.5, v("ambient")));
    // the scene's base light: the darkest ambient wins, tinted toward the light colour
    if (nAmb === 0 || amb < ambient) ambient = amb;
    tint = nAmb === 0 ? mixColor("#ffffff", L.color, 0.55 * Math.min(1, v("strength"))) : mixColor(tint, mixColor("#ffffff", L.color, 0.55), 0.5);
    scene = Math.max(scene, v("scene")); nAmb++;
    if (L.type === "sun" && !key) {
      key = { dir: sunDir(v("angle"), v("height")), color: L.color, shadow: L.shadow, style: L.style, strength: v("strength"), band: v("band"), shade: v("shade"), rim: v("rim"), cast: L.cast, castOp: v("castOp"), castLen: v("castLen"), height: v("height") };
    } else if (L.type === "point") {
      points.push({ pos: [v("x"), v("y") + project.groundY, v("z")], color: L.color, strength: v("strength"), radius: Math.max(10, v("radius")), glow: v("glow"), rim: v("rim"), band: v("band"), shade: v("shade"), shadow: L.shadow, style: L.style });
    }
  }
  return { key, points, ambient, tint, scene };
}

// ---- buffers (reused: one per lit layer per frame, plus scratch)
const POOL: HTMLCanvasElement[] = [];
let used = 0;
export const resetBuffers = Object.assign(() => { used = 0; }, { mark: () => used, release: (m: number) => { used = m; } });
export function buffer(w: number, h: number): HTMLCanvasElement {
  let c = POOL[used];
  if (!c) { c = document.createElement("canvas"); POOL[used] = c; }
  used++;
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  else { const x = c.getContext("2d")!; x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = "source-over"; x.globalAlpha = 1; x.filter = "none"; x.clearRect(0, 0, w, h); }
  return c;
}
export const canLight = () => typeof document !== "undefined" && typeof document.createElement === "function";

export interface LitAnchor { foot: V3; size: number; s: number; full?: boolean }   // full: the layer is not character-shaped (wide set pieces): no crop around the foot   // world foot point, height (world), screen scale

// screen direction (unit) toward a world direction / point, and how much it faces the camera (−1 behind … 1 front)
function screenDir(cam: Projector, from: V3, dir: V3): { x: number; y: number; front: number } | null {
  const a = cam.project(from), b = cam.project([from[0] + dir[0] * 100, from[1] + dir[1] * 100, from[2] + dir[2] * 100]);
  if (!a || !b) return null;
  let x = b.x - a.x, y = b.y - a.y;
  const n = Math.hypot(x, y) || 1;
  x /= n; y /= n;
  const toCam: V3 = [cam.pos[0] - from[0], cam.pos[1] - from[1], cam.pos[2] - from[2]];
  const tl = Math.hypot(...toCam) || 1, dl = Math.hypot(...dir) || 1;
  return { x, y, front: (toCam[0] * dir[0] + toCam[1] * dir[1] + toCam[2] * dir[2]) / (tl * dl) };
}

// multiply a buffer by a colour (alpha kept)
function multiply(c: HTMLCanvasElement, color: string, alpha: HTMLCanvasElement) {
  const x = c.getContext("2d")!;
  x.save(); x.setTransform(1, 0, 0, 1, 0, 0);
  x.globalCompositeOperation = "multiply"; x.fillStyle = color; x.fillRect(0, 0, c.width, c.height);
  x.globalCompositeOperation = "destination-in"; x.drawImage(alpha, 0, 0);      // back to the art's own outline
  x.restore();
}
// the silhouette minus itself moved by (dx, dy): an edge band on the side opposite the move
function edgeMask(src: HTMLCanvasElement, dx: number, dy: number, color: string, blur: number): HTMLCanvasElement {
  const m = buffer(src.width, src.height), x = m.getContext("2d")!;
  x.drawImage(src, 0, 0);
  x.globalCompositeOperation = "destination-out"; x.drawImage(src, dx, dy);
  x.globalCompositeOperation = "source-in"; x.fillStyle = color; x.fillRect(0, 0, m.width, m.height);
  x.globalCompositeOperation = "source-over";
  if (blur > 0) {
    const b = buffer(src.width, src.height), y = b.getContext("2d")!;
    y.filter = `blur(${blur.toFixed(1)}px)`; y.drawImage(m, 0, 0); y.filter = "none";
    y.globalCompositeOperation = "destination-in"; y.drawImage(src, 0, 0);
    return b;
  }
  return m;
}

// the colour a lit layer is multiplied by: the scene's tint at the ambient level (a little brighter where a light shades it)
export const tintOf = (rig: LightRig, shaded: boolean) => mulColor(rig.tint, Math.min(1, rig.ambient + (shaded ? 0.12 : 0)));
// a flat colour as the lit layer shows it (unlit = as drawn): the same multiply lightBuffer does, for one colour
export function litColor(color: string, rig: LightRig | null, lit: boolean, shaded = lit): string {
  if (!rig || !lit) return color;
  const t = hex(tintOf(rig, shaded)), c = hex(color);
  return toHex((c[0] * t[0]) / 255, (c[1] * t[1]) / 255, (c[2] * t[2]) / 255);
}

// light a layer's buffer in place. full = band + rim (characters, objects); tint = colour only; scene = background tint
export function lightBuffer(c: HTMLCanvasElement, rig: LightRig, cam: Projector, A: LitAnchor | null, mode: "full" | "tint" | "scene", zoom = 1, mat?: DOMMatrix, box?: [number, number, number, number]) {
  const full = mode === "full";
  if (mode === "scene") {                                          // backgrounds / images: the scene tint only
    if (rig.scene <= 0.01) return;
    const src = copyOf(c);
    multiply(c, mixColor("#ffffff", mulColor(rig.tint, rig.ambient), Math.min(1, rig.scene)), src);
    return;
  }
  const x = c.getContext("2d")!;
  const mid: V3 | null = A ? [A.foot[0], A.foot[1] - A.size / 2, A.foot[2]] : null;
  const px = A ? Math.max(4, A.size * A.s * zoom) : 100;           // the layer's height on screen (px)
  // 1) shading bands + rim from the sun (or the nearest point light)
  const shades: { d: { x: number; y: number; front: number }; band: number; shade: number; rim: number; color: string; shadow: string; style: LightLayer["style"]; k: number }[] = [];
  if (full && mid && rig.key) {
    const d = screenDir(cam, mid, rig.key.dir);
    if (d) shades.push({ d, band: rig.key.band, shade: rig.key.shade, rim: rig.key.rim, color: rig.key.color, shadow: rig.key.shadow, style: rig.key.style, k: Math.min(1.2, rig.key.strength) });
  }
  const glows: { sx: number; sy: number; r: number; color: string; k: number }[] = [];
  if (mid) for (const P of rig.points) {
    const dir: V3 = [P.pos[0] - mid[0], P.pos[1] - mid[1], P.pos[2] - mid[2]];
    const dist = Math.hypot(...dir), fall = Math.max(0, 1 - dist / P.radius) * P.strength;
    if (fall <= 0.01) continue;
    if (full) { const d = screenDir(cam, mid, dir); if (d) shades.push({ d, band: P.band, shade: P.shade * fall, rim: P.rim * fall, color: P.color, shadow: P.shadow, style: P.style, k: fall }); }
    const sp = cam.project(P.pos);
    if (sp) glows.push({ sx: mat ? mat.a * sp.x + mat.c * sp.y + mat.e : sp.x, sy: mat ? mat.b * sp.x + mat.d * sp.y + mat.f : sp.y, r: P.radius * sp.s * zoom, color: P.color, k: fall });
  }
  // the object's bounding box in buffer px (comp px through the view matrix)
  let bb: [number, number, number, number] | null = null;
  if (box) { const m = mat || new DOMMatrix(), P = (X: number, Y: number): [number, number] => [m.a * X + m.c * Y + m.e, m.b * X + m.d * Y + m.f], a = P(box[0], box[1]), b2 = P(box[2], box[3]); bb = [Math.min(a[0], b2[0]), Math.min(a[1], b2[1]), Math.max(a[0], b2[0]), Math.max(a[1], b2[1])]; }
  // 2) tint: ambient level × light colour
  const base = tintOf(rig, shades.length > 0);
  const src = copyOf(c);
  multiply(c, base, src);
  if (full) for (const S of shades) {
    const front = S.d.front;                                          // >0 light from the camera side: thinner shadow
    const w = Math.max(1, px * 0.18 * S.band * (1 - 0.6 * Math.max(0, front)) * (1 + 0.8 * Math.max(0, -front)));
    const blur = S.style === "soft" ? w * 0.45 : 0;
    const shadowCol = mixColor(S.shadow, "#ffffff", 0.35);
    if (bb) {
      // 14M: lit as ONE object: a form shade across the whole bounding box (dark on the side away from the light, none on the lit side),
      // laid over the union of the pieces, once. (The edge band below shades each piece's own edge: a group got one band per column.)
      const m = formShade(src, bb, S.d, shadowCol, S.style === "bands", Math.max(0.35, 1 - 0.55 * Math.max(0, front)));
      x.save(); x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = "multiply"; x.globalAlpha = Math.min(1, S.shade * 1.25); x.drawImage(m, 0, 0); x.restore();
    } else {
      const steps = S.style === "bands" ? [[1, 0.6], [0.5, 1]] : [[1, 1]];
      for (const [f, a] of steps) {
        const m = edgeMask(src, S.d.x * w * f * 1.0, S.d.y * w * f * 1.0, shadowCol, blur);
        x.save(); x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = "multiply"; x.globalAlpha = Math.min(1, S.shade * a); x.drawImage(m, 0, 0); x.restore();
      }
    }
    if (S.rim > 0.01) {
      const rw = Math.max(1, px * 0.025 * (1 + 1.5 * Math.max(0, -front)));
      const m = edgeMask(src, -S.d.x * rw, -S.d.y * rw, S.color, rw * 0.3);
      x.save(); x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = "lighter"; x.globalAlpha = Math.min(1, S.rim * S.k * (0.55 + 0.45 * Math.max(0, -front))); x.drawImage(m, 0, 0); x.restore();
    }
  }
  // 3) point light glow on the layer (warm pool of light, kept inside the art)
  for (const G of glows) {
    x.save(); x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = "source-atop";
    const g = x.createRadialGradient(G.sx, G.sy, 0, G.sx, G.sy, Math.max(1, G.r));
    g.addColorStop(0, G.color); g.addColorStop(1, "rgba(0,0,0,0)");
    x.globalAlpha = Math.min(0.8, 0.45 * G.k); x.fillStyle = g; x.fillRect(0, 0, c.width, c.height); x.restore();
  }
}
// 14M: the shade of a whole object: a gradient along the screen light direction across its bounding box, clipped to its pixels.
// s = -1 on the side away from the light ... +1 on the lit side; shade fades out by s = 0.25. `bands` = two flat steps (cel look).
function formShade(src: HTMLCanvasElement, bb: [number, number, number, number], d: { x: number; y: number }, color: string, bands: boolean, reach: number): HTMLCanvasElement {
  const m = buffer(src.width, src.height), g = m.getContext("2d")!;
  const cx = (bb[0] + bb[2]) / 2, cy = (bb[1] + bb[3]) / 2, R = Math.max(1, Math.abs(d.x) * (bb[2] - bb[0]) / 2 + Math.abs(d.y) * (bb[3] - bb[1]) / 2);
  const [r, gg, b] = hex(color), rgba = (a: number) => `rgba(${Math.round(r)},${Math.round(gg)},${Math.round(b)},${a})`;
  const grad = g.createLinearGradient(cx - d.x * R, cy - d.y * R, cx + d.x * R * 0.25, cy + d.y * R * 0.25);
  if (bands) { grad.addColorStop(0, rgba(1)); grad.addColorStop(0.4 * reach, rgba(1)); grad.addColorStop(0.4 * reach + 1e-4, rgba(0.55)); grad.addColorStop(0.75 * reach, rgba(0.55)); grad.addColorStop(0.75 * reach + 1e-4, rgba(0)); grad.addColorStop(1, rgba(0)); }
  else { grad.addColorStop(0, rgba(1)); grad.addColorStop(Math.min(1, reach), rgba(0)); grad.addColorStop(1, rgba(0)); }
  g.fillStyle = grad; g.fillRect(0, 0, m.width, m.height);
  g.globalCompositeOperation = "destination-in"; g.drawImage(src, 0, 0);
  return m;
}
function copyOf(c: HTMLCanvasElement) { const b = buffer(c.width, c.height); b.getContext("2d")!.drawImage(c, 0, 0); return b; }

// the cast shadow of a layer standing at A (world), as a screen polygon: its foot line sheared away from the sun along the ground
// (the same shear castShadow draws with); null = no sun / no cast
export function shadowQuad(rig: LightRig, cam: Projector, A: LitAnchor, halfWidth: number): { x: number; y: number }[] | null {
  const K = rig.key;
  if (!K || !K.cast || K.castOp <= 0.01) return null;
  const cot = Math.min(4, Math.min(5, 1 / Math.tan((Math.max(3, Math.min(89, K.height)) * Math.PI) / 180)) * K.castLen);
  const hz = Math.hypot(K.dir[0], K.dir[2]) || 1, ox = -(K.dir[0] / hz) * A.size * cot, oz = -(K.dir[2] / hz) * A.size * cot;
  const q = [[-halfWidth, 0], [halfWidth, 0], [halfWidth + ox, oz], [-halfWidth + ox, oz]].map(([dx, dz]) => cam.project([A.foot[0] + dx, A.foot[1], A.foot[2] + dz]));
  return q.every(Boolean) ? (q as { x: number; y: number }[]).map((p) => ({ x: p.x, y: p.y })) : null;
}

// the silhouette laid on the ground away from the sun (drawn under the layer)
export function castShadow(dst: CanvasRenderingContext2D | null, src: HTMLCanvasElement, rig: LightRig, cam: Projector, A: LitAnchor, zoom: DOMMatrix, ox = 0, oy = 0, measure?: { x0: number; y0: number; x1: number; y1: number }) {
  const K = rig.key;
  if (!K || !K.cast || K.castOp <= 0.01) return;
  const F = cam.project(A.foot), T = cam.project([A.foot[0], A.foot[1] - A.size, A.foot[2]]);
  const cot = Math.min(4, Math.min(5, 1 / Math.tan((Math.max(3, Math.min(89, K.height)) * Math.PI) / 180)) * K.castLen);
  const hz = Math.hypot(K.dir[0], K.dir[2]) || 1;
  const S = cam.project([A.foot[0] - (K.dir[0] / hz) * A.size * cot, A.foot[1], A.foot[2] - (K.dir[2] / hz) * A.size * cot]);
  if (!F || !T || !S) return;
  // canvas px (the buffer is in device px; F/T/S are comp px → through the viewport matrix)
  const P = (q: { x: number; y: number }) => ({ x: zoom.a * q.x + zoom.c * q.y + zoom.e, y: zoom.b * q.x + zoom.d * q.y + zoom.f });
  const f = P(F), tp = P(T), sp = P(S);
  const ux = tp.x - f.x, uy = tp.y - f.y, wx = sp.x - f.x, wy = sp.y - f.y;
  if (Math.abs(uy) < 1) return;
  const c = (wx - ux) / uy, d = wy / uy;
  if (measure) {
    // where the shadow lands (canvas px): the buffer's corners through the shear, plus the blur
    const xs: number[] = [], ys: number[] = [];
    for (const [X, Y] of [[0, 0], [src.width, 0], [0, src.height], [src.width, src.height]]) { xs.push(ox + X + c * Y - c * f.y); ys.push(oy + d * Y + f.y - d * f.y); }
    measure.x0 = Math.min(...xs) - 8; measure.x1 = Math.max(...xs) + 8; measure.y0 = Math.min(...ys) - 8; measure.y1 = Math.max(...ys) + 8;
    return;
  }
  const m = buffer(src.width, src.height), x = m.getContext("2d")!;
  x.drawImage(src, 0, 0);
  x.globalCompositeOperation = "source-in"; x.fillStyle = K.shadow; x.fillRect(0, 0, m.width, m.height);
  if (!dst) return;
  dst.save();
  // (the buffer may be a crop of the canvas starting at ox, oy)
  dst.setTransform(1, 0, 0, 1, ox, oy); dst.transform(1, 0, c, d, -c * f.y, f.y - d * f.y);
  const blur = Math.max(0, Math.min(3, cot * 0.6)) * Math.max(1, Math.hypot(zoom.a, zoom.b));
  if (blur > 0.5) dst.filter = `blur(${blur.toFixed(1)}px)`;
  dst.globalAlpha = Math.min(1, K.castOp * Math.min(1, K.strength));
  dst.drawImage(m, 0, 0);
  dst.restore();
}

// tint what is not lit separately (background, images): one pass over the frame so far
export function tintScene(dst: CanvasRenderingContext2D, rig: LightRig) {
  if (rig.scene <= 0.01) return;
  const col = mixColor("#ffffff", mulColor(rig.tint, rig.ambient), Math.min(1, rig.scene));
  const cv = dst.canvas;
  dst.save(); dst.setTransform(1, 0, 0, 1, 0, 0); dst.globalCompositeOperation = "multiply"; dst.fillStyle = col; dst.fillRect(0, 0, cv.width, cv.height); dst.restore();
}
// a soft glow where a point light is (in the scene, on top)
export function drawLightGlows(dst: CanvasRenderingContext2D, rig: LightRig, cam: Projector) {
  for (const P of rig.points) {
    if (P.glow <= 0.01) continue;
    const sp = cam.project(P.pos);
    if (!sp) continue;
    const r = Math.max(4, P.radius * sp.s * 0.35);
    dst.save(); dst.globalCompositeOperation = "lighter";
    const g = dst.createRadialGradient(sp.x, sp.y, 0, sp.x, sp.y, r);
    g.addColorStop(0, P.color); g.addColorStop(0.25, mixColor(P.color, "#000000", 0.5)); g.addColorStop(1, "rgba(0,0,0,0)");
    dst.globalAlpha = Math.min(1, P.glow * P.strength * 0.7); dst.fillStyle = g; dst.fillRect(sp.x - r, sp.y - r, r * 2, r * 2); dst.restore();
  }
}
