// Props: placement (free or following a joint) and drawing.
import type { Projector, V3 } from "./camera";
import type { Animated, Project, PropLayer } from "./types";
import { trackAt } from "./tracks";
import { placementOf, skeletonAt } from "./render";
import { rigSkeleton } from "../rig/rigpose";
import { poseAt } from "./timeline";
import { drawAppearance } from "../vector/stroke";
import { appearanceAt } from "../vector/animate";

// attach points: [bone start, bone end] joints for premade characters / custom rigs
export const ATTACH: Record<string, { label: string; char: [string, string]; rig: [string, string] }> = {
  handR: { label: "Right hand", char: ["elbowR", "handR"], rig: ["wristR", "handR"] },
  handL: { label: "Left hand", char: ["elbowL", "handL"], rig: ["wristL", "handL"] },
  head: { label: "Head", char: ["neckTop", "headC"], rig: ["neck", "headTop"] },
  chest: { label: "Chest", char: ["hip", "chest"], rig: ["hip", "chest"] },
  hips: { label: "Hips", char: ["chest", "hip"], rig: ["chest", "hip"] },
  footR: { label: "Right foot", char: ["ankleR", "toeR"], rig: ["ankleR", "toeR"] },
  footL: { label: "Left foot", char: ["ankleL", "toeL"], rig: ["ankleL", "toeL"] }
};
export function newPropTracks(x: number, y: number): PropLayer["tracks"] {
  return { x: [{ t: 0, v: x }], y: [{ t: 0, v: y }], rot: [{ t: 0, v: 0 }], scale: [{ t: 0, v: 1 }], opacity: [{ t: 0, v: 1 }] };
}
function jointWorld(p: Project, l: Animated, t: number): Record<string, V3> | null {
  if (l.kind === "character") return skeletonAt(l, p, t).j;
  if (l.kind === "rig") return rigSkeleton(l, poseAt(l, t), placementOf(l, p, t), l.depth !== "3d", (k) => trackAt(l, k, t), l.tracks).j;
  return null;
}
// screen transform of a prop: centre, rotation (rad), scale (px per art unit), depth
export function propFrame(p: Project, l: PropLayer, t: number, cam: Projector): { x: number; y: number; rot: number; s: number; depth: number } | null {
  const v = (k: string, d: number) => (l.tracks[k]?.length ? trackAt(l, k, t) : d);
  const x = v("x", p.width / 2), y = v("y", p.height / 2), rot = (v("rot", 0) * Math.PI) / 180, sc = v("scale", 1);
  if (l.attach) {
    const host = p.layers.find((q) => q.id === l.attach!.layer) as Animated | undefined;
    const A = ATTACH[l.attach.joint];
    const J = host && A && (host.kind === "character" || host.kind === "rig") ? jointWorld(p, host, t) : null;
    if (J && A) {
      const [ja, jb] = host!.kind === "rig" ? A.rig : A.char;
      const a = J[ja] && cam.project(J[ja]), b = J[jb] && cam.project(J[jb]);
      if (a && b) {
        // the offset (x, y) and rotation follow the bone; a prop drawn upright sits in a hanging-down hand
        const ang = Math.atan2(b.y - a.y, b.x - a.x) - Math.PI / 2;
        const ox = (x - p.width / 2) * b.s, oy = (y - p.height / 2) * b.s;
        const ca = Math.cos(ang), sa = Math.sin(ang);
        return { x: b.x + ox * ca - oy * sa, y: b.y + ox * sa + oy * ca, rot: rot + ang, s: sc * b.s, depth: b.depth - 0.5 };
      }
    }
  }
  const c = cam.project([x, y, l.z]);
  return c ? { x: c.x, y: c.y, rot, s: sc * c.s, depth: c.depth } : null;
}
export function drawProp(ctx: CanvasRenderingContext2D, p: Project, l: PropLayer, t: number, cam: Projector, base: DOMMatrix, getImage: (src: string) => HTMLImageElement | null) {
  const f = propFrame(p, l, t, cam);
  if (!f) return null;
  const op = l.tracks.opacity?.length ? trackAt(l, "opacity", t) : 1;
  ctx.save();
  ctx.setTransform(base);
  ctx.translate(f.x, f.y); ctx.rotate(f.rot); ctx.scale(f.s, f.s); ctx.translate(-l.w / 2, -l.h / 2);
  ctx.globalAlpha *= Math.max(0, Math.min(1, op));
  for (const it of l.items) {
    if (it.kind === "vector") drawAppearance(ctx, it.paths, appearanceAt(it.appearance, t), { scale: 1 });
    else { const im = getImage(it.src); if (im) { ctx.save(); ctx.transform(it.m[0], it.m[1], it.m[2], it.m[3], it.m[4], it.m[5]); ctx.drawImage(im, 0, 0, it.w, it.h); ctx.restore(); } }
  }
  ctx.restore();
  // hit outline (screen)
  const ca = Math.cos(f.rot), sa = Math.sin(f.rot), hw = (l.w / 2) * f.s, hh = (l.h / 2) * f.s;
  const corner = (dx: number, dy: number) => ({ x: f.x + dx * ca - dy * sa, y: f.y + dx * sa + dy * ca, ix: 0, iy: 0, ox: 0, oy: 0 });
  return { closed: true, nodes: [corner(-hw, -hh), corner(hw, -hh), corner(hw, hh), corner(-hw, hh)] };
}
