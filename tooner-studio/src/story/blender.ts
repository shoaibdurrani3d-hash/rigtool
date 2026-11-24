// Phase 13: the Blender bridge. Tooner keeps what it is good at (the characters: rig, poses, face kit, expressions,
// lip sync, its cel shading) and hands everything else to Blender: the 3D set and objects, the camera, the sun, and
// ALL physics. Per frame it writes
//   - every character as a cut-out picture (drawn by Tooner, as seen from the shot camera's side), with the card's
//     place in the world (4 corners, metres) and its joints on the card (for the armature in Blender);
//   - the camera (position, orientation, lens, shift), the lights, every 3D object's placement;
// and once: the physics rules (who is a rigid body, pushes, "when X hits Y: Y tumbles"), which the Blender script
// turns into Rigid Body World settings and a bake -> find contacts -> apply -> re-bake loop.
// Coordinates: Tooner world (x right, y down, z away, px) -> Blender (x right, y away, z up, metres):
//   B(x, y, z) = (x, z, -y) / units.
import type { Project, PropLayer, Animated, Layer } from "../engine/types";
import { cameraStateAt, makeProjector, type V3, type Projector } from "../engine/camera";
import { renderFrame, placementOf, isShown, imagesReady } from "../engine/render";
import { lightRigAt } from "../engine/lighting";
import { propWorld, activeAttach } from "../engine/props";
import { trackAt } from "../engine/tracks";
import { loadFace } from "../face/loader";

export interface BlenderRule { who: string; kind: string; args: Record<string, string> }
export interface BlenderJob { dir: string; height?: number; rules?: string; t0?: number; t1?: number }
type Write = (rel: string, data: string, b64: boolean) => Promise<void>;
const log = (m: string) => console.log("[tooner] " + m);

// "BLENDER:" block of a story: one line per object, e.g.
//   - Barrel: active | mass: 40kg | push: (-7, 0, 0) at 4.4s | bounce: 0.3 | shape: cylinder
//   - Rusty: card | mass: 25kg | tumble when hit by Barrel | react: 4.6s
//   - Park: ground
export function parseBlenderRules(text: string): BlenderRule[] {
  const out: BlenderRule[] = [];
  for (const raw of text.split("\n")) {
    const line = raw.replace(/#.*/, "").trim().replace(/^-\s*/, "");
    const m = /^([^:|]+):\s*(.*)$/.exec(line);
    if (!m) continue;
    const parts = m[2].split("|").map((q) => q.trim()).filter(Boolean);
    const args: Record<string, string> = {};
    let kind = "";
    for (const p of parts) {
      const kv = /^([a-z ]+?)\s*:\s*(.+)$/i.exec(p);
      if (kv) args[kv[1].toLowerCase()] = kv[2];
      else if (!kind) kind = p.toLowerCase();
      else {
        const w = /^(tumble|ragdoll|break|bounce)\s+when\s+hit\s+by\s+(.+)$/i.exec(p);
        if (w) { args.when = w[2].trim(); args.then = w[1].toLowerCase(); } else args[p.toLowerCase()] = "1";
      }
    }
    out.push({ who: m[1].trim(), kind: kind || "active", args });
  }
  return out;
}
// the story text without its BLENDER: block (the rest goes to the normal parser)
export function splitBlenderBlock(script: string): { story: string; rules: string } {
  const m = /^BLENDER\s*:\s*$/m.exec(script);
  if (!m) return { story: script, rules: "" };
  const rest = script.slice(m.index + m[0].length), end = /^\S/m.exec(rest);
  const rules = end ? rest.slice(0, end.index) : rest;
  return { story: script.slice(0, m.index) + (end ? rest.slice(end.index) : ""), rules };
}

const isChar = (l: Layer): l is Animated => l.kind === "character" || l.kind === "rig";
const tv = (l: PropLayer, k: string, t: number, d: number) => (l.tracks[k]?.length ? trackAt(l, k, t) : d);
const r4 = (v: number) => Math.round(v * 1e4) / 1e4;
const v3 = (a: V3) => a.map(r4) as V3;

// a character's height in world px (art height for rigs)
export function charHeight(l: Animated): number {
  if (l.kind === "rig") return Math.max(20, (l.art?.height || 400) * (l.scale || 1));
  return 300 * (l.scale || 1);
}
// what is drawn on a character's card: the character, its faces, what it holds (not 3D models: Blender has those)
function cardLayers(p: Project, who: Animated, t: number): Layer[] {
  return p.layers.filter((l) => {
    if (l.id === who.id) return true;
    if (l.kind === "light") return true;          // Tooner's cel shading on the drawing
    if ((l.kind === "face" || l.kind === "facekit" || l.kind === "facerig") && l.attach?.layer === who.id) return true;
    if (l.kind === "prop" && !l.model && !l.helper) { const a = activeAttach(l, t); return a?.layer === who.id; }
    return false;
  });
}
// the card camera: level, looking at the character from the shot camera's side, nearly orthographic
function cardCamera(main: Projector, foot: V3, h: number, px: number) {
  let dx = foot[0] - main.pos[0], dz = foot[2] - main.pos[2];
  const n = Math.hypot(dx, dz) || 1; dx /= n; dz /= n;
  const yaw = (Math.atan2(dx, dz) * 180) / Math.PI;
  const E = 2.6 * h, T: V3 = [foot[0], foot[1] - 0.9 * h, foot[2]], D = 12 * E;
  const fov = (2 * Math.atan(E / 2 / D) * 180) / Math.PI;
  const cam = makeProjector({ tx: T[0], ty: T[1], tz: T[2], dist: D, yaw, pitch: 0, roll: 0, fov, shake: 0, shakeSpeed: 1 }, px, px);
  const r = cam.right, d = cam.down, e = E / 2;
  const at = (a: number, b: number): V3 => [T[0] + r[0] * a * e + d[0] * b * e, T[1] + r[1] * a * e + d[1] * b * e, T[2] + r[2] * a * e + d[2] * b * e];
  return { cam, E, corners: [at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)] as V3[] };   // top-left, top-right, bottom-right, bottom-left
}

// the drawn pixels' bounds on a card, as fractions (u0, v0, u1, v1); [] when empty. Sampled every 4th pixel.
function alphaBox(ctx: CanvasRenderingContext2D, px: number): number[] {
  const d = ctx.getImageData(0, 0, px, px).data;
  let x0 = px, y0 = px, x1 = -1, y1 = -1;
  for (let y = 0; y < px; y += 4) for (let x = 0; x < px; x += 4) if (d[(y * px + x) * 4 + 3] > 40) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return x1 < 0 ? [] : [r4(x0 / px), r4(y0 / px), r4(Math.min(px, x1 + 4) / px), r4(Math.min(px, y1 + 4) / px)];
}

export async function exportForBlender(p: Project, job: BlenderJob, write: Write, shotTimes?: { t0: number; t1: number; label?: string }[]) {
  await imagesReady(p);
  if (p.layers.some((l) => l.kind === "face" || l.kind === "facerig" || l.kind === "facekit")) await loadFace();
  const MM = p.layers.some((l) => l.kind === "prop" && l.model) ? await import("../engine/models") : null;
  const U = p.units || 180, fps = p.fps || 24;
  const t0 = job.t0 || 0, t1 = job.t1 ?? p.duration, N = Math.max(1, Math.round((t1 - t0) * fps));
  const outH = job.height || 640, k = outH / p.height;
  const W = p.width, H = p.height;
  const chars = p.layers.filter(isChar).filter((l) => l.visible);
  const models = p.layers.filter((l): l is PropLayer => l.kind === "prop" && !!l.model && l.visible && !l.helper);
  const assets: Record<string, string> = {};
  const fileOf = (src: string, name: string) => {
    if (!assets[src]) assets[src] = "assets/" + name.replace(/[^a-z0-9_-]+/gi, "_") + "_" + Object.keys(assets).length + ".glb";
    return assets[src];
  };
  // pass 1: cameras, lights, objects, card places; the sharpest each character's card has to be
  const cams: unknown[] = [], lights: unknown[] = [], objs: Record<string, unknown[]> = {}, cards: Record<string, { corners: V3[]; shown: boolean; foot: V3 }[]> = {};
  const need: Record<string, number> = {};
  for (let i = 0; i < N; i++) {
    const t = t0 + i / fps;
    const cs = cameraStateAt(p.camera, t), cam = makeProjector(cs, W, H);
    cams.push({ pos: v3(cam.pos), fwd: v3(cam.forward), right: v3(cam.right), down: v3(cam.down), fov: r4(cs.fov), sx: r4(cs.shiftX || 0), sy: r4(cs.shiftY || 0), fstop: r4(cs.fstop || 0), focus: r4(cs.focus || 0) });
    const rig = lightRigAt(p, t);
    lights.push(rig ? { sun: rig.key ? { dir: v3(rig.key.dir), color: rig.key.color, strength: r4(rig.key.strength), cast: rig.key.cast !== false } : null, points: rig.points.map((q) => ({ pos: v3(q.pos), color: q.color, strength: r4(q.strength), radius: r4(q.radius) })), ambient: r4(rig.ambient), tint: rig.tint } : null);
    for (const l of models) {
      const Wp = propWorld(p, l, t, cam);
      const op = l.tracks.opacity?.length ? trackAt(l, "opacity", t) : 1;
      const mu = MM?.modelUnits(l.model!.src);
      if (!Wp || !mu) { (objs[l.id] ||= []).push(null); continue; }
      const sc = l.tracks.scale?.length ? trackAt(l, "scale", t) : 1, kk = (l.model!.size * sc) / mu.size;
      const A = l.model!.anchor;
      const inner: V3 = A ? [-A.x, -(A.y ?? MM!.groundAt(l.model!.src, A.x, A.z) ?? 0), -A.z] : [-mu.base[0], -mu.base[1], -mu.base[2]];
      (objs[l.id] ||= []).push({ at: v3(Wp.pos), k: [r4(kk * tv(l, "sx", t, 1)), r4(kk * tv(l, "sy", t, 1)), r4(kk * tv(l, "sx", t, 1))], rot: [r4(trackAt(l, "rx", t)), r4(trackAt(l, "ry", t)), r4(Wp.rot)], inner: v3(inner), show: op > 0.01 });
    }
    for (const c of chars) {
      const pl = placementOf(c, p, t), foot: V3 = [pl.x, pl.y, pl.z], h = charHeight(c);
      const cc = cardCamera(cam, foot, h, 64);
      (cards[c.id] ||= []).push({ corners: cc.corners.map(v3), shown: isShown(c, t), foot: v3(foot) });
      const q = cam.project([foot[0], foot[1] - h * 0.5, foot[2]]);
      if (q && isShown(c, t)) need[c.id] = Math.max(need[c.id] || 0, cc.E * q.s * k * 1.3);
    }
  }
  // pass 2: the drawings
  const charOut: unknown[] = [];
  for (const c of chars) {
    const px = Math.max(256, Math.min(1600, Math.round((need[c.id] || 512) / 16) * 16));
    const dir = "cards/" + c.name.replace(/[^a-z0-9_-]+/gi, "_");
    const canvas = document.createElement("canvas"); canvas.width = px; canvas.height = px;
    const ctx = canvas.getContext("2d")!;
    const joints: Record<string, [number, number]>[] = [];
    const boxes: number[][] = [];
    log(`card ${c.name}: ${N} frames at ${px}×${px}`);
    for (let i = 0; i < N; i++) {
      const t = t0 + i / fps;
      const cs = cameraStateAt(p.camera, t), main = makeProjector(cs, W, H);
      const pl = placementOf(c, p, t), cc = cardCamera(main, [pl.x, pl.y, pl.z], charHeight(c), px);
      const sub: Project = { ...p, width: px, height: px, background: undefined as unknown as string, shots: [], layers: cardLayers(p, c, t) };
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, px, px);
      const hits = renderFrame(ctx, sub, t, { cam: cc.cam, transparent: true, noCast: true, noCaptions: true, noTransition: true });
      const J: Record<string, [number, number]> = {};
      const hh = hits.find((q) => q.id === c.id);
      if (hh) for (const [n, q] of Object.entries(hh.joints)) J[n] = [r4(q.x / px), r4(q.y / px)];
      joints.push(J);
      // where the drawing really is on the card (u0, v0, u1, v1): Blender keeps its lowest point on the ground
      boxes.push(alphaBox(ctx, px));
      await write(dir + "/" + String(i + 1).padStart(4, "0") + ".png", canvas.toDataURL("image/png").split(",")[1], true);
      if (i % 24 === 0) log(`  ${c.name} ${i}/${N}`);
    }
    charOut.push({ id: c.id, name: c.name, dir, px, height: r4(charHeight(c) / U), frames: cards[c.id], joints, boxes });
  }
  for (const [src, f] of Object.entries(assets)) void src, void f;
  const objOut = models.map((l) => ({ id: l.id, name: l.name, file: fileOf(l.model!.src, l.name), env: !!l.model!.env, frames: objs[l.id] }));
  for (const [src, f] of Object.entries(assets)) await write(f, src.startsWith("data:") ? src.split(",")[1] : "", true);
  const scene = {
    tooner: 1, name: p.name, fps, frames: N, t0, width: W, height: H, outHeight: outH, units: U, groundY: p.groundY ?? 0,
    shots: (shotTimes || p.shots?.map((q) => ({ t0: q.t0, t1: q.t1, label: q.name })) || []).map((q) => ({ f0: Math.round((q.t0 - t0) * fps), f1: Math.round((q.t1 - t0) * fps), label: q.label || "" })),
    camera: cams, lights, objects: objOut, characters: charOut, rules: parseBlenderRules(job.rules || "")
  };
  await write("scene.json", JSON.stringify(scene), false);
  log(`Blender scene written: ${N} frames, ${charOut.length} characters, ${objOut.length} 3D objects, ${scene.rules.length} physics rules`);
  return scene;
}
