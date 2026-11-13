// Objects (props): free in the scene or attached to any bone of a character or rig.
//
// An attached object lives in the bone's own 3D frame: Y runs along the bone,
// X across it, Z out of it. The frame comes from the bone's rest direction turned
// the shortest way onto its current direction, so it never flips when the bone
// points at the camera (the old screen-angle method spun there). Offsets and
// rotations are keyable on all three axes, the object is drawn as a card in 3D,
// and its draw order follows the host (in front of / behind the body).
import { FACE_JOINTS, FACE_PARTS } from "./kitPlace";
import { drawParticles } from "./particles";
import type { Projected, Projector, V3 } from "./camera";
import type { Animated, Layer, Project, PropLayer, PropAttach } from "./types";
import { trackAt } from "./tracks";
import { placementOf, skeletonAt } from "./render";
import { rigSkeleton, restAffine, affApply } from "../rig/rigpose";
import { fk } from "../rig/skeleton";
import { poseAt } from "./timeline";
import { frontWeight } from "./skeleton3d";
import { drawAppearance } from "../vector/stroke";
import { appearanceAt } from "../vector/animate";

type Rest = "down" | "up" | "fwd";
// bones of premade characters [from, to] and of humanoid rigs; rest = direction in the rest pose
export const ATTACH: Record<string, { label: string; char: [string, string]; rig: [string, string]; rest: Rest }> = {
  handR: { label: "Right hand", char: ["elbowR", "handR"], rig: ["wristR", "handR"], rest: "down" },
  forearmR: { label: "Right forearm", char: ["elbowR", "handR"], rig: ["elbowR", "wristR"], rest: "down" },
  upperArmR: { label: "Right upper arm", char: ["chest", "elbowR"], rig: ["shoulderR", "elbowR"], rest: "down" },
  handL: { label: "Left hand", char: ["elbowL", "handL"], rig: ["wristL", "handL"], rest: "down" },
  forearmL: { label: "Left forearm", char: ["elbowL", "handL"], rig: ["elbowL", "wristL"], rest: "down" },
  upperArmL: { label: "Left upper arm", char: ["chest", "elbowL"], rig: ["shoulderL", "elbowL"], rest: "down" },
  head: { label: "Head", char: ["neckTop", "headC"], rig: ["neck", "headTop"], rest: "up" },
  neck: { label: "Neck", char: ["chest", "neckTop"], rig: ["chest", "neck"], rest: "up" },
  chest: { label: "Chest", char: ["hip", "chest"], rig: ["hip", "chest"], rest: "up" },
  hips: { label: "Hips", char: ["chest", "hip"], rig: ["chest", "hip"], rest: "down" },
  thighR: { label: "Right thigh", char: ["hip", "kneeR"], rig: ["hipR", "kneeR"], rest: "down" },
  shinR: { label: "Right shin", char: ["kneeR", "ankleR"], rig: ["kneeR", "ankleR"], rest: "down" },
  footR: { label: "Right foot", char: ["ankleR", "toeR"], rig: ["ankleR", "toeR"], rest: "fwd" },
  thighL: { label: "Left thigh", char: ["hip", "kneeL"], rig: ["hipL", "kneeL"], rest: "down" },
  shinL: { label: "Left shin", char: ["kneeL", "ankleL"], rig: ["kneeL", "ankleL"], rest: "down" },
  footL: { label: "Left foot", char: ["ankleL", "toeL"], rig: ["ankleL", "toeL"], rest: "fwd" }
};
// every bone an object can follow on a host (custom skeletons list their own bones)
export function attachBones(h: Layer): { key: string; label: string }[] {
  if (h.kind === "rig" && h.skeleton?.bones.length) return [...h.skeleton.bones.map((b) => ({ key: "bone:" + b.id, label: b.name })), ...FACE_JOINTS];
  if (h.kind === "character" || h.kind === "rig") return [{ key: "hands", label: "Both hands (held)" }, ...Object.entries(ATTACH).map(([key, a]) => ({ key, label: a.label })), ...FACE_JOINTS];
  return [];
}
export function newPropTracks(x: number, y: number): PropLayer["tracks"] {
  return { x: [{ t: 0, v: x }], y: [{ t: 0, v: y }], rot: [{ t: 0, v: 0 }], scale: [{ t: 0, v: 1 }], opacity: [{ t: 0, v: 1 }] };
}

// ------------------------------------------------------------------ vectors
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const norm = (a: V3): V3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
// rotate v about unit axis k by angle (cos c, sin s)
const rodrigues = (v: V3, k: V3, c: number, s: number): V3 => add(add(mul(v, c), cross(k, v), s), k, dot(k, v) * (1 - c));
const D2R = Math.PI / 180;

// a frame: origin + three axes (world units), plus how to put it on screen
export interface Frame3 { o: V3; X: V3; Y: V3; Z: V3; unit: number; screen?: boolean; hostDepth?: number; refDepth?: number; grip?: number; rest?: V3 }   // rest: the bone's rest direction (world)   // grip: hand to hand (the "hands" joint)

// the bone frame at time t
export function boneFrame(p: Project, host: Animated, joint: string, at: number, t: number, cam: Projector): Frame3 | null {
  const unit = host.kind === "character" ? host.scale : host.kind === "rig" ? placementOf(host, p, t).scale : 1;
  const pl = placementOf(host, p, t), hc = cam.project([pl.x, pl.y, pl.z]);
  // custom skeletons pose in art space, drawn flat: a screen-space frame
  if (joint.startsWith("bone:") && host.kind === "rig" && host.skeleton?.bones.length) {
    const b = host.skeleton.bones.find((q) => q.id === joint.slice(5));
    const Ra = restAffine(host, placementOf(host, p, t), cam);
    if (!b || !Ra) return null;
    const P = fk(host, t)[b.id];
    const h = affApply(Ra, P.head[0], P.head[1]), tl = affApply(Ra, P.tail[0], P.tail[1]);
    const o: V3 = [h[0] + (tl[0] - h[0]) * at, h[1] + (tl[1] - h[1]) * at, 0];
    const Y = norm([tl[0] - h[0], tl[1] - h[1], 0]);
    const X: V3 = [-Y[1], Y[0], 0];          // a bone pointing down gives X = screen right
    const s = Math.hypot(Ra[0], Ra[1]);
    return { o, X, Y, Z: [0, 0, -1], unit: s, screen: true, hostDepth: hc ? hc.depth : 0, refDepth: hc ? hc.depth : 0 };
  }
  if (joint.startsWith("face:")) {
    // a face part (eye, mouth...) of the face on this character: a screen frame at that point
    const fp = FACE_PARTS.get(host.id)?.[joint === "face:eyes" ? "eyeL" : joint.slice(5)];
    if (!fp) return boneFrame(p, host, "head", 1, t, cam);          // no face on it: the head
    const c = Math.cos(fp.rot), s = Math.sin(fp.rot);
    return { o: [fp.x, fp.y, 0], X: [c, s, 0], Y: [-s, c, 0], Z: [0, 0, -1], unit: fp.s, screen: true, hostDepth: fp.depth - 1, refDepth: fp.depth };
  }
  if (joint === "hands") {
    // held in both hands: between them, level with them, as wide as the grip
    let J: Record<string, V3>;
    if (host.kind === "character") J = skeletonAt(host, p, t).j;
    else if (host.kind === "rig") J = rigSkeleton(host, poseAt(host, t), placementOf(host, p, t), host.depth !== "3d", (k) => trackAt(host, k, t), host.tracks).j;
    else return null;
    const a = J.handR || J.wristR, b = J.handL || J.wristL;
    if (!a || !b) return null;
    const o = add(a, sub(b, a), 0.5);
    let X: V3 = len(sub(b, a)) > 1e-6 ? norm(sub(b, a)) : [1, 0, 0];
    if (X[0] < 0) X = mul(X, -1);                               // never mirrored
    const Y0: V3 = [0, 1, 0], Y = norm(sub(Y0, mul(X, dot(Y0, X)))), Z = cross(X, Y);
    return { o, X, Y, Z, unit, hostDepth: hc ? hc.depth : 0, refDepth: hc ? hc.depth : undefined, grip: len(sub(b, a)) };
  }
  const A = ATTACH[joint];
  if (!A) return null;
  let J: Record<string, V3>, L: V3, F: V3, wf: number;
  if (host.kind === "character") { const sk = skeletonAt(host, p, t); J = sk.j; L = sk.left; F = sk.forward; wf = Math.max(0, Math.min(1, frontWeight(poseAt(host, t)))); }
  else if (host.kind === "rig") { const sk = rigSkeleton(host, poseAt(host, t), placementOf(host, p, t), host.depth !== "3d", (k) => trackAt(host, k, t), host.tracks); J = sk.j; L = sk.left; F = sk.forward; wf = sk.wf; }
  else return null;
  const [ja, jb] = host.kind === "rig" ? A.rig : A.char;
  const a = J[ja], b = J[jb];
  if (!a || !b) return null;
  const o = add(a, sub(b, a), at);
  const Y = len(sub(b, a)) > 1e-6 ? norm(sub(b, a)) : [0, 1, 0] as V3;
  const d0: V3 = A.rest === "down" ? [0, 1, 0] : A.rest === "up" ? [0, -1, 0] : norm([F[0], 0, F[2]]);
  // X: across the pose plane (the body's side for front poses, its facing for side
  // poses, as the 2D library poses are drawn), carried by the shortest turn from
  // the rest direction
  let X0 = norm([(1 - wf) * F[0] + wf * L[0], 0, (1 - wf) * F[2] + wf * L[2]]);
  let ax = cross(d0, Y);
  const c = dot(d0, Y);
  // close to pointing the other way, the turn's axis is undefined (it would spin the object over): there it leans
  // on a fixed one, at right angles to the rest direction and the body's side (an arm swung up overhead)
  if (c < -0.8) {
    let fix = cross(d0, X0); if (len(fix) < 1e-6) fix = cross(d0, [0, 0, 1]);
    fix = norm(fix); if (dot(fix, ax) < 0) fix = mul(fix, -1);
    const w = Math.min(1, (-0.8 - c) / 0.2), s0 = len(ax) || 1e-9;
    ax = add(mul(ax, (1 - w) / s0), fix, w);
  }
  const s = len(ax);
  if (s > 1e-9) { const k = mul(ax, 1 / s), sn = Math.sqrt(Math.max(0, 1 - c * c)); X0 = rodrigues(X0, k, c, sn); }
  const X = norm(sub(X0, mul(Y, dot(X0, Y))));
  const Z = cross(X, Y);
  const ref = J.chest || J.hip;
  return { o, X, Y, Z, unit, hostDepth: hc ? hc.depth : 0, refDepth: ref ? cam.project(ref)?.depth : undefined, rest: d0 };
}

// which parent is active at t (keyable parent switching) and its compensation
export function activeAttach(l: PropLayer, t: number): PropAttach | null {
  let cur: PropAttach | null = l.attach || null;
  for (const sw of l.parents || []) if (sw.t <= t + 1e-6) cur = sw.to;
  return cur;
}
const tv = (l: PropLayer, k: string, t: number, d: number) => (l.tracks[k]?.length ? trackAt(l, k, t) : d);

// where an object is in the world at t: free (x, y, z), on a body part, or riding on another object (a flame on a
// fireball), with the turn it carries from what it rides on
export function propWorld(p: Project, l: PropLayer, t: number, cam: Projector, depth = 0): { pos: V3; rot: number } | null {
  const att = activeAttach(l, t), host = att ? p.layers.find((q) => q.id === att.layer) : undefined;
  const ox = tv(l, "ox", t, 0), oy = tv(l, "oy", t, 0), oz = tv(l, "oz", t, 0);
  if (att && host && (host.kind === "character" || host.kind === "rig")) {
    const F = boneFrame(p, host as Animated, att.joint, att.at ?? 1, t, cam);
    return F ? { pos: [F.o[0] + ox, F.o[1] + oy, F.o[2] + oz], rot: tv(l, "rot", t, 0) } : null;
  }
  if (att && host && host.kind === "prop" && depth < 8) {
    const H = propWorld(p, host as PropLayer, t, cam, depth + 1);
    if (!H) return null;
    const a = (H.rot * Math.PI) / 180, c = Math.cos(a), s2 = Math.sin(a);
    return { pos: [H.pos[0] + ox * c - oy * s2, H.pos[1] + ox * s2 + oy * c, H.pos[2] + oz], rot: H.rot + tv(l, "rot", t, 0) };
  }
  return { pos: [tv(l, "x", t, p.width / 2), tv(l, "y", t, p.height / 2), tv(l, "z", t, l.z)], rot: tv(l, "rot", t, 0) };
}

export interface PropPlace { o: Projected; ax: [number, number]; ay: [number, number]; depth: number; x: number; y: number; rot: number; s: number }
// where the object is at t: screen origin + screen vectors for one art pixel along x / y
export function propFrame(p: Project, l: PropLayer, t: number, cam: Projector, att?: PropAttach | null): PropPlace | null {
  if (att !== undefined) return propFrameAt(p, l, t, cam, att);
  // a hand-off with a blend: for a moment it eases from where the old parent carries it to the new one (no pop)
  let prev: PropAttach | null = l.attach || null, sw: { t: number; to: PropAttach | null } | null = null;
  for (const q of l.parents || []) { if (q.t <= t + 1e-6) { if (sw) prev = sw.to; sw = q; } }
  const cur = sw ? sw.to : prev, bl = sw?.to?.blend || 0;
  if (!sw || bl <= 0 || t >= sw.t + bl) return propFrameAt(p, l, t, cam, cur);
  const A = propFrameAt(p, l, t, cam, prev), B = propFrameAt(p, l, t, cam, cur);
  if (!A || !B) return B || A;
  const u0 = (t - sw.t) / bl, u = u0 * u0 * (3 - 2 * u0), m = (a: number, b: number) => a + (b - a) * u;
  const o = { ...B.o, x: m(A.o.x, B.o.x), y: m(A.o.y, B.o.y), s: m(A.o.s, B.o.s) };
  const ax: [number, number] = [m(A.ax[0], B.ax[0]), m(A.ax[1], B.ax[1])], ay: [number, number] = [m(A.ay[0], B.ay[0]), m(A.ay[1], B.ay[1])];
  return { ...B, o, ax, ay, x: o.x, y: o.y, rot: Math.atan2(ax[1], ax[0]), s: Math.hypot(ax[0], ax[1]) };
}
function propFrameAt(p: Project, l: PropLayer, t: number, cam: Projector, att: PropAttach | null): PropPlace | null {
  const W = p.width, H = p.height;
  const sc = tv(l, "scale", t, 1);
  const c = att?.comp || {};
  const rx = tv(l, "rx", t, 0) + (c.rx || 0), ry = tv(l, "ry", t, 0) + (c.ry || 0), rz = tv(l, "rot", t, 0) + (c.rz || 0);
  let F: Frame3 | null = null, off: V3 = [0, 0, 0], size = sc;
  const host = att ? p.layers.find((q) => q.id === att.layer) as Animated | undefined : undefined;
  const hostP = att ? p.layers.find((q) => q.id === att.layer) : undefined;
  if (att && hostP && hostP.kind === "prop") {
    // riding on another object: its position and turn (the offset turns with it)
    const Wp = propWorld(p, l, t, cam);
    if (!Wp) return null;
    F = { o: Wp.pos, X: cam.right as V3, Y: cam.down as V3, Z: mul(cam.forward as V3, -1), unit: 1 };
    const hr = Wp.rot - tv(l, "rot", t, 0);
    return placeFrom(F, [0, 0, 0], size, rx, ry, rz + hr, l, cam, null, t);
  }
  if (att && host && (host.kind === "character" || host.kind === "rig")) {
    F = boneFrame(p, host, att.joint, att.at ?? 1, t, cam);
    const fr = att.follow?.rot;
    if (F && !F.screen && (fr === "2d" || fr === "none")) {
      // flat (2D): facing the camera, turned only by the bone's angle on screen from its rest angle; none: upright
      let phi = 0;
      if (fr === "2d") {
        const a0 = cam.project(F.o), a1 = cam.project(add(F.o, F.Y, 50)), r1 = F.rest ? cam.project(add(F.o, F.rest, 50)) : null;
        if (a0 && a1) phi = Math.atan2(a1.y - a0.y, a1.x - a0.x) - (r1 ? Math.atan2(r1.y - a0.y, r1.x - a0.x) : Math.PI / 2);
      }
      const R = cam.right as V3, Dn = cam.down as V3, cs = Math.cos(phi), sn = Math.sin(phi);
      F = { ...F, X: add(mul(R, cs), Dn, sn), Y: add(mul(R, -sn), Dn, cs), Z: mul(cam.forward as V3, -1) };
    }
    if (F) {
      const ox = l.tracks.ox ? tv(l, "ox", t, 0) : tv(l, "x", t, W / 2) - W / 2;     // older files: x / y were offsets from the centre
      const oy = l.tracks.oy ? tv(l, "oy", t, 0) : tv(l, "y", t, H / 2) - H / 2;
      const fs = att.follow ? !!att.follow.scale : att.scaleWith;     // (follow.scale replaces scaleWith)
      const u = fs || F.screen ? F.unit : 1;          // flat skeletons work in art pixels
      off = [(ox + (c.ox || 0)) * u, (oy + (c.oy || 0)) * u, (tv(l, "oz", t, 0) + (c.oz || 0)) * u];
      if (fs || F.screen) size *= F.unit;
      if (F.grip !== undefined && !att.keepSize && !att.follow) size = sc * Math.max(F.grip * 1.12, (F.unit || 1) * 60) / Math.max(1, l.w);      // as wide as the hands hold it
      if (l.billboard) F = { ...F, X: F.screen ? [1, 0, 0] : cam.right as V3, Y: F.screen ? [0, 1, 0] : cam.down as V3, Z: F.screen ? [0, 0, -1] : mul(cam.forward as V3, -1) };
    }
  }
  if (!F) {
    // free in the scene: x / y / z, facing the camera unless it is a 3D card
    const pos: V3 = [tv(l, "x", t, W / 2) + (c.ox || 0), tv(l, "y", t, H / 2) + (c.oy || 0), tv(l, "z", t, l.z) + (c.oz || 0)];
    F = l.billboard === false ? { o: pos, X: [1, 0, 0], Y: [0, 1, 0], Z: [0, 0, -1], unit: 1 } : { o: pos, X: cam.right as V3, Y: cam.down as V3, Z: mul(cam.forward as V3, -1), unit: 1 };
  }
  return placeFrom(F, off, size, rx, ry, rz, l, cam, att, t);
}
function placeFrom(F: Frame3, off: V3, size: number, rx: number, ry: number, rz: number, l: PropLayer, cam: Projector, att: PropAttach | null, T0 = 0): PropPlace | null {
  // object axes: rotate X, then Y, then Z (degrees) inside the frame
  const R = (v: V3): V3 => {
    let q = v;
    q = [q[0], q[1] * Math.cos(rx * D2R) - q[2] * Math.sin(rx * D2R), q[1] * Math.sin(rx * D2R) + q[2] * Math.cos(rx * D2R)];
    q = [q[0] * Math.cos(ry * D2R) + q[2] * Math.sin(ry * D2R), q[1], -q[0] * Math.sin(ry * D2R) + q[2] * Math.cos(ry * D2R)];
    q = [q[0] * Math.cos(rz * D2R) - q[1] * Math.sin(rz * D2R), q[0] * Math.sin(rz * D2R) + q[1] * Math.cos(rz * D2R), q[2]];
    return q;
  };
  const Fr = F;
  const toW = (v: V3): V3 => add(add(mul(Fr.X, v[0]), Fr.Y, v[1]), Fr.Z, v[2]);
  const ex = toW(R([1, 0, 0])), ey = toW(R([0, 1, 0]));
  let o: Projected | null, ax: [number, number], ay: [number, number];
  if (F.screen) {
    // flat: frame axes are screen directions; Z only foreshortens (cos of the X / Y turn)
    const O = add(F.o, toW(off));
    o = { x: O[0], y: O[1], s: size, depth: F.hostDepth || 0 };
    ax = [ex[0] * size, ex[1] * size]; ay = [ey[0] * size, ey[1] * size];
  } else {
    const O = add(F.o, toW(off));
    const k = Math.max(1, Math.max(l.w, l.h) / 2) * size;      // sample across the object: perspective stays right
    o = cam.project(O);
    const px = cam.project(add(O, ex, k)), py = cam.project(add(O, ey, k));
    if (!o || !px || !py) return null;
    ax = [((px.x - o.x) / k) * size, ((px.y - o.y) / k) * size]; ay = [((py.x - o.x) / k) * size, ((py.y - o.y) / k) * size];
  }
  if (!o) return null;
  // draw order next to the host: in front, behind, or by where the bone is
  let depth = o.depth;
  if (att && F.hostDepth !== undefined) {
    const order = att.order || "auto";
    const behind = order === "back" || (order === "auto" && F.refDepth !== undefined && o.depth > F.refDepth + 4);   // ("between" is drawn inside the character, see render)
    depth = F.hostDepth + (behind ? 0.5 : -0.5);
  }
  // squash and stretch (x / y scale of the art)
  const sxk = l.tracks.sx?.length ? trackAt(l, "sx", T0) : 1, syk = l.tracks.sy?.length ? trackAt(l, "sy", T0) : 1;
  if (sxk !== 1 || syk !== 1) { ax = [ax[0] * sxk, ax[1] * sxk]; ay = [ay[0] * syk, ay[1] * syk]; }
  return { o, ax, ay, depth, x: o.x, y: o.y, rot: Math.atan2(ax[1], ax[0]), s: Math.hypot(ax[0], ax[1]) };
}

export function drawProp(ctx: CanvasRenderingContext2D, p: Project, l: PropLayer, t: number, cam: Projector, base: DOMMatrix, getImage: (src: string) => HTMLImageElement | null, f: PropPlace | null = propFrame(p, l, t, cam)) {
  if (!f) return null;
  const op = l.tracks.opacity?.length ? trackAt(l, "opacity", t) : 1;
  const [a, b] = f.ax, [c, d] = f.ay;
  if (Math.abs(a * d - b * c) < 1e-6) return null;             // seen exactly edge-on
  ctx.save();
  ctx.setTransform(base);
  ctx.transform(a, b, c, d, f.o.x, f.o.y);
  ctx.globalAlpha *= Math.max(0, Math.min(1, op));
  const lt = t - (l.start || 0);
  if (l.fx && l.fxMode === "trail") {
    // trailing: every particle is drawn where the emitter was when it was born (moving with the object's past)
    const st = l.start || 0;
    drawParticles(ctx, l.fx, lt, (b) => { const g = propFrame(p, l, st + b, cam); if (!g) return null; const M = new DOMMatrix([base.a, base.b, base.c, base.d, base.e, base.f]); return M.multiply(new DOMMatrix([g.ax[0], g.ax[1], g.ay[0], g.ay[1], g.o.x, g.o.y])); });
    ctx.restore(); return hitBox(l, f);
  }
  if (l.fx) { drawParticles(ctx, l.fx, lt); ctx.restore(); return hitBox(l, f); }
  ctx.translate(-l.w / 2, -l.h / 2);
  if (l.clip && l.clip.length > 2) { ctx.beginPath(); l.clip.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.clip(); }
  if (l.blend && l.blend !== "normal") ctx.globalCompositeOperation = l.blend === "add" ? "lighter" : l.blend;
  if (l.sheet) {
    // one frame of the sheet (cells left to right, top to bottom)
    const S = l.sheet, it = l.items.find((q) => q.kind === "image"), im = it && it.kind === "image" ? getImage(it.src) : null;
    let fr = Math.floor(lt * S.fps);
    if (S.loop) fr = ((fr % S.frames) + S.frames) % S.frames;
    else if (S.hold) fr = Math.max(0, Math.min(S.frames - 1, fr));
    if (im && it && it.kind === "image" && fr >= 0 && fr < S.frames) { const cw = it.w / S.cols, ch = it.h / S.rows; ctx.drawImage(im, (fr % S.cols) * (im.naturalWidth / S.cols), Math.floor(fr / S.cols) * (im.naturalHeight / S.rows), im.naturalWidth / S.cols, im.naturalHeight / S.rows, 0, 0, cw, ch); }
    ctx.restore(); return hitBox(l, f);
  }
  for (const it of l.items) {
    if (it.kind === "vector") drawAppearance(ctx, it.paths, appearanceAt(it.appearance, t), { scale: 1 });
    else { const im = getImage(it.src); if (im) { ctx.save(); ctx.transform(it.m[0], it.m[1], it.m[2], it.m[3], it.m[4], it.m[5]); ctx.drawImage(im, 0, 0, it.w, it.h); ctx.restore(); } }
  }
  ctx.restore();
  return hitBox(l, f);
}
function hitBox(l: PropLayer, f: PropPlace) {
  const [a, b] = f.ax, [c, d] = f.ay;
  // hit outline (screen)
  const hw = l.w / 2, hh = l.h / 2;
  const corner = (u: number, v: number) => ({ x: f.o.x + a * u + c * v, y: f.o.y + b * u + d * v, ix: 0, iy: 0, ox: 0, oy: 0 });
  return { closed: true, nodes: [corner(-hw, -hh), corner(hw, -hh), corner(hw, hh), corner(-hw, hh)] };
}

// The compensation that keeps the object exactly where it is on screen when it
// changes parent at t (attach, detach or switch): solved on screen for position
// (Newton steps, so perspective is handled) and for the in-plane angle.
// `from` is the layer as it is now; `next` is the layer with its new tracks.
export function keepPlace(p: Project, from: PropLayer, next: PropLayer, t: number, cam: Projector, to: PropAttach | null): NonNullable<PropAttach["comp"]> {
  const want = propFrame(p, from, t, cam);
  const comp = { ox: 0, oy: 0, oz: 0, rx: 0, ry: 0, rz: 0 };
  if (!want) return comp;
  const tryAt = (cc: typeof comp) => propFrame(p, next, t, cam, to ? { ...to, comp: cc } : { layer: "", joint: "", comp: cc });
  const wrap = (a: number) => ((a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  for (let it = 0; it < 4; it++) {
    const g = tryAt(comp);
    if (!g) break;
    comp.rz += (wrap(want.rot - g.rot) * 180) / Math.PI;
    const g1 = tryAt(comp), gx = tryAt({ ...comp, ox: comp.ox + 1 }), gy = tryAt({ ...comp, oy: comp.oy + 1 });
    if (!g1 || !gx || !gy) break;
    const j00 = gx.x - g1.x, j10 = gx.y - g1.y, j01 = gy.x - g1.x, j11 = gy.y - g1.y, det = j00 * j11 - j01 * j10;
    if (Math.abs(det) < 1e-9) break;
    const ex = want.x - g1.x, ey = want.y - g1.y;
    comp.ox += (j11 * ex - j01 * ey) / det; comp.oy += (-j10 * ex + j00 * ey) / det;
  }
  return comp;
}
// files from before 6.1 stored attached offsets as x / y around the frame centre
export function migrateProps(p: Project) {
  for (const l of p.layers) {
    if (l.kind !== "prop") continue;
    if (!l.tracks.z) l.tracks.z = [{ t: 0, v: l.z }];
    if (!l.attach || l.tracks.ox) continue;
    l.tracks.ox = (l.tracks.x || [{ t: 0, v: p.width / 2 }]).map((k) => ({ ...k, v: k.v - p.width / 2 }));
    l.tracks.oy = (l.tracks.y || [{ t: 0, v: p.height / 2 }]).map((k) => ({ ...k, v: k.v - p.height / 2 }));
  }
}
