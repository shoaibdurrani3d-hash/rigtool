// Bones of a custom rig, name -> bone matching and automatic pivots.
import { bbox, flatten, type P2, type VPath } from "../vector/geom";
import type { RigPart } from "../engine/types";
import type { PartItem } from "./svg";

// a bone runs from joint a to joint b; chain bones (whole limbs) bend through 3 joints
export interface BoneDef { id: string; label: string; a: string; b: string; chain?: string[]; side?: "R" | "L"; group: string }
const limb = (s: "R" | "L"): BoneDef[] => [
  { id: "ARM_" + s + "_UPPER", label: "Upper arm " + s, a: "shoulder" + s, b: "elbow" + s, side: s, group: "upper" },
  { id: "ARM_" + s + "_LOWER", label: "Forearm " + s, a: "elbow" + s, b: "wrist" + s, side: s, group: "lower" },
  { id: "HAND_" + s, label: "Hand " + s, a: "wrist" + s, b: "hand" + s, side: s, group: "hand" },
  { id: "ARM_" + s, label: "Whole arm " + s + " (bends)", a: "shoulder" + s, b: "wrist" + s, chain: ["shoulder" + s, "elbow" + s, "wrist" + s], side: s, group: "arm" },
  { id: "LEG_" + s + "_UPPER", label: "Thigh " + s, a: "hip" + s, b: "knee" + s, side: s, group: "thigh" },
  { id: "LEG_" + s + "_LOWER", label: "Shin " + s, a: "knee" + s, b: "ankle" + s, side: s, group: "shin" },
  { id: "FOOT_" + s, label: "Foot " + s, a: "ankle" + s, b: "toe" + s, side: s, group: "foot" },
  { id: "LEG_" + s, label: "Whole leg " + s + " (bends)", a: "hip" + s, b: "ankle" + s, chain: ["hip" + s, "knee" + s, "ankle" + s], side: s, group: "leg" }
];
export const BONES: BoneDef[] = [
  // 14J: two-bone torso. HIPS = lower torso (hip -> waist), TORSO = upper torso (waist -> chest). Old projects: a straight spine gives the same picture.
  { id: "TORSO", label: "Upper torso (waist → chest)", a: "waist", b: "chest", group: "torso" },
  { id: "HIPS", label: "Lower torso / hips (pelvis → waist)", a: "hip", b: "pelvis", group: "hips" },
  { id: "HEAD", label: "Head", a: "neck", b: "headTop", group: "head" },
  ...limb("R"), ...limb("L")
];
export const BONE: Record<string, BoneDef> = Object.fromEntries(BONES.map((b) => [b.id, b]));
export const JOINTS = ["hip", "waist", "chest", "neck", "headTop", "shoulderR", "elbowR", "wristR", "handR", "shoulderL", "elbowL", "wristL", "handL",
  "hipR", "kneeR", "ankleR", "toeR", "hipL", "kneeL", "ankleL", "toeL"];
export const JOINT_LABEL: Record<string, string> = {
  hip: "Pelvis", waist: "Waist", chest: "Chest / shoulders", neck: "Neck", headTop: "Head top",
  shoulderR: "Shoulder R", elbowR: "Elbow R", wristR: "Wrist R", handR: "Hand tip R", shoulderL: "Shoulder L", elbowL: "Elbow L", wristL: "Wrist L", handL: "Hand tip L",
  hipR: "Hip R", kneeR: "Knee R", ankleR: "Ankle R", toeR: "Toe R", hipL: "Hip L", kneeL: "Knee L", ankleL: "Ankle L", toeL: "Toe L"
};
export const otherSide = (id: string) => id.replace(/_(R|L)(_|$)/, (_, s: string, e: string) => "_" + (s === "R" ? "L" : "R") + e);

// ------------------------------------------------------------ names -> bones
export function tokens(name: string): string[] {
  return name.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/([A-Za-z])(\d)/g, "$1 $2").replace(/(\d)([A-Za-z])/g, "$1 $2").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
}
const SIDE_R = new Set(["r", "right", "rt", "rgt", "der"]), SIDE_L = new Set(["l", "left", "lt", "lft", "izq"]);
const has = (t: string[], ...w: string[]) => w.some((x) => (x.includes(" ") ? t.join(" ").includes(x) : t.includes(x)));
const RULES: [string, (t: string[]) => boolean][] = [
  ["hand", (t) => has(t, "hand", "hands", "palm", "fist", "fingers", "finger", "glove", "mitt", "thumb")],
  ["foot", (t) => has(t, "foot", "feet", "shoe", "shoes", "boot", "boots", "toe", "toes", "sneaker", "heel", "sock")],
  ["lower", (t) => has(t, "forearm", "fore arm", "lower arm", "lowerarm", "arm lower", "arm 2", "arm low", "wrist") || (has(t, "arm") && has(t, "lower", "low", "bottom", "2", "b"))],
  ["upper", (t) => has(t, "upper arm", "upperarm", "arm upper", "bicep", "biceps", "arm 1", "shoulder", "sleeve") || (has(t, "arm") && has(t, "upper", "up", "top", "1", "a"))],
  ["arm", (t) => has(t, "arm", "arms")],
  ["shin", (t) => has(t, "shin", "calf", "lower leg", "lowerleg", "leg lower", "leg 2", "knee") || (has(t, "leg") && has(t, "lower", "low", "bottom", "2", "b"))],
  ["thigh", (t) => has(t, "thigh", "upper leg", "upperleg", "leg upper", "leg 1", "trouser", "pant leg") || (has(t, "leg") && has(t, "upper", "up", "top", "1", "a"))],
  ["leg", (t) => has(t, "leg", "legs")],
  ["head", (t) => has(t, "head", "face", "hair", "eye", "eyes", "mouth", "nose", "ear", "ears", "brow", "brows", "hat", "cap", "glasses", "beard", "mustache", "moustache", "skull", "helmet", "fringe", "bangs", "ponytail")],
  ["hips", (t) => has(t, "pelvis", "hips", "hip", "pants", "shorts", "skirt", "waist", "belt", "butt", "trousers", "groin")],
  ["torso", (t) => has(t, "torso", "body", "chest", "shirt", "jacket", "trunk", "belly", "spine", "neck", "coat", "top", "vest", "dress", "tshirt", "sweater", "hoodie", "abdomen", "back")]
];
const GROUP_TO_BONE: Record<string, (s: string) => string> = {
  hand: (s) => "HAND_" + s, foot: (s) => "FOOT_" + s, lower: (s) => "ARM_" + s + "_LOWER", upper: (s) => "ARM_" + s + "_UPPER", arm: (s) => "ARM_" + s,
  shin: (s) => "LEG_" + s + "_LOWER", thigh: (s) => "LEG_" + s + "_UPPER", leg: (s) => "LEG_" + s
};
export interface NameMatch { group: string | null; side: "R" | "L" | null }
export function matchName(name: string): NameMatch {
  const t = tokens(name);
  let side: "R" | "L" | null = null;
  for (const w of t) { if (SIDE_R.has(w)) side = "R"; else if (SIDE_L.has(w)) side = "L"; }
  // glued forms: "armr", "rarm", "lhand"...
  if (!side) for (const w of t) {
    const m = /^(r|l)(arm|hand|leg|foot|thigh|shin|forearm|shoe)$|^(arm|hand|leg|foot|thigh|shin|forearm|shoe)(r|l)$/.exec(w);
    if (m) { side = (m[1] || m[4]) === "r" ? "R" : "L"; t.push(m[2] || m[3]); }
  }
  const tt = t.filter((w) => !SIDE_R.has(w) && !SIDE_L.has(w));
  for (const [g, f] of RULES) if (f(tt)) return { group: g, side };
  return { group: null, side };
}
export function boneForName(name: string, fallbackSide: "R" | "L" = "R"): string | null {
  const m = matchName(name);
  if (!m.group) return null;
  if (m.group === "head") return "HEAD";
  if (m.group === "hips") return "HIPS";
  if (m.group === "torso") return "TORSO";
  return GROUP_TO_BONE[m.group](m.side || fallbackSide);
}
// should the importer split this group into its children? (2+ children are different body parts)
export function splitGroup(_group: string, children: string[]): boolean {
  const g = new Set(children.map((c) => matchName(c).group).filter(Boolean) as string[]);
  return g.size >= 2;
}

// 14J: the waist, 40 % of the way from the pelvis to the chest (projects made before it have no waist joint)
export const WAIST_AT = 0.4;
export function waistOf(J: Record<string, P2>): P2 {
  return J.waist || [J.hip[0] + (J.chest[0] - J.hip[0]) * WAIST_AT, J.hip[1] + (J.chest[1] - J.hip[1]) * WAIST_AT];
}

// ------------------------------------------------------------ geometry helpers
export function itemPoints(items: PartItem[]): P2[] {
  const pts: P2[] = [];
  for (const it of items) {
    if (it.kind === "vector") for (const p of it.paths) for (const s of flatten(p, 1).pts) pts.push([s.x, s.y]);
    else {
      const m = it.m;
      for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) { const x = (it.w * i) / 4, y = (it.h * j) / 4; pts.push([m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]); }
    }
  }
  return pts;
}
export function partsBox(parts: RigPart[]) {
  const pts = parts.flatMap((p) => itemPoints(p.items));
  if (!pts.length) return { x0: 0, y0: 0, x1: 0, y1: 0 };
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  return { x0, y0, x1, y1 };
}
export { bbox };

// principal axis of a point cloud -> its two ends (inset into rounded ends) and half width
export interface Axis { c: P2; u: P2; e0: P2; e1: P2; len: number; half: number }
export function principalAxis(pts: P2[]): Axis | null {
  if (pts.length < 2) return null;
  let cx = 0, cy = 0;
  for (const p of pts) { cx += p[0]; cy += p[1]; }
  cx /= pts.length; cy /= pts.length;
  let sxx = 0, syy = 0, sxy = 0;
  for (const p of pts) { const dx = p[0] - cx, dy = p[1] - cy; sxx += dx * dx; syy += dy * dy; sxy += dx * dy; }
  const ang = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  const u: P2 = [Math.cos(ang), Math.sin(ang)], v: P2 = [-u[1], u[0]];
  let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
  for (const p of pts) {
    const a = (p[0] - cx) * u[0] + (p[1] - cy) * u[1], b = (p[0] - cx) * v[0] + (p[1] - cy) * v[1];
    a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b);
  }
  const len = a1 - a0, half = (b1 - b0) / 2;
  const inset = Math.min(half * 0.75, len * 0.25);
  // cross-section centre near each end
  const endC = (aEnd: number, dir: number) => {
    let s = 0, n = 0;
    for (const p of pts) {
      const a = (p[0] - cx) * u[0] + (p[1] - cy) * u[1];
      if ((aEnd - a) * dir >= 0 && Math.abs(aEnd - a) < len * 0.18 + 1e-6) { s += (p[0] - cx) * v[0] + (p[1] - cy) * v[1]; n++; }
    }
    const b = n ? s / n : 0, aa = aEnd - dir * inset;
    return [cx + u[0] * aa + v[0] * b, cy + u[1] * aa + v[1] * b] as P2;
  };
  return { c: [cx, cy], u, e0: endC(a0, -1), e1: endC(a1, 1), len, half };
}
const dist = (a: P2, b: P2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const mid = (a: P2, b: P2): P2 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const lerp = (a: P2, b: P2, t: number): P2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

// ------------------------------------------------------------ auto map
// Assigns bones from part names; limbs without a side get one from their position
// (front art: the character's right is on screen left).
export function autoMap(parts: RigPart[], view: "front" | "side"): void {
  const known = parts.filter((p) => matchName(p.name).group);
  const core = known.filter((p) => ["head", "torso", "hips"].includes(matchName(p.name).group!));
  const box = partsBox(core.length ? core : known.length ? known : parts), cx = (box.x0 + box.x1) / 2;
  const centre = (p: RigPart) => { const pts = itemPoints(p.items); return pts.reduce((s, q) => s + q[0], 0) / Math.max(1, pts.length); };
  // front view: the character's right is on screen left. If the art is named the
  // other way round (from the viewer's side), flip the names' sides.
  let flip = false;
  if (view === "front") {
    let agree = 0, disagree = 0;
    for (const p of parts) {
      const m = matchName(p.name);
      if (!m.side || !m.group || !GROUP_TO_BONE[m.group]) continue;
      const x = centre(p);
      if (Math.abs(x - cx) < 1) continue;
      if ((m.side === "R") === (x < cx)) agree++; else disagree++;
    }
    flip = disagree > agree;
  }
  for (const p of parts) {
    const m = matchName(p.name);
    let side: "R" | "L" = m.side ? (flip ? (m.side === "R" ? "L" : "R") : m.side) : "R";
    if (!m.side && m.group && GROUP_TO_BONE[m.group]) side = view === "front" ? (centre(p) < cx ? "R" : "L") : "R";
    const b = m.group && GROUP_TO_BONE[m.group] ? GROUP_TO_BONE[m.group](side) : boneForName(p.name, side);
    p.bone = b || "TORSO";
    p.mode = b && BONE[b].chain ? "bend" : "rigid";
  }
  // side art (facing right): two unsided parts of the same group -> the one drawn last is the near side (L)
  if (view === "side") {
    const seen: Record<string, RigPart[]> = {};
    for (const p of parts) {
      const m = matchName(p.name);
      if (m.group && GROUP_TO_BONE[m.group] && !m.side) (seen[m.group] = seen[m.group] || []).push(p);
    }
    for (const list of Object.values(seen)) if (list.length >= 2) list[list.length - 1].bone = list[list.length - 1].bone.replace("_R", "_L");
  }
}

// a limb drawn as one stroked line: its two ends, the point half way along it
// and a short sharp end segment ("hook": a stick foot or hand) if there is one
export interface LineLimb { a: P2; b: P2; mid: P2; hookA?: P2; hookB?: P2 }
export function lineLimb(parts?: RigPart[]): LineLimb | null {
  if (!parts || !parts.length) return null;
  let best: VPath | null = null, bl = 0;
  for (const p of parts) for (const it of p.items) {
    if (it.kind !== "vector") return null;
    const filled = it.appearance.items.some((i) => i.kind === "fill" && i.on);
    for (const path of it.paths) {
      if (path.closed && filled) return null;
      if (path.closed) continue;
      const L = flatten(path, 1).length;
      if (L > bl) { bl = L; best = path; }
    }
  }
  if (!best || best.nodes.length < 2) return null;
  let nodes = best.nodes.slice();
  const pt = (n: { x: number; y: number }): P2 => [n.x, n.y];
  // sharp short last/first segment = hook
  const hookAt = (ns: typeof nodes): P2 | undefined => {
    if (ns.length < 3) return undefined;
    const a = ns[ns.length - 3], b = ns[ns.length - 2], c = ns[ns.length - 1];
    const d1: P2 = [b.x - (b.ix ? b.x + b.ix : a.x + a.ox), b.y - (b.iy ? b.y + b.iy : a.y + a.oy)];
    if (!d1[0] && !d1[1]) { d1[0] = b.x - a.x; d1[1] = b.y - a.y; }
    const d2: P2 = [c.x - b.x, c.y - b.y];
    const l2 = Math.hypot(d2[0], d2[1]), l1 = Math.hypot(d1[0], d1[1]) || 1;
    const cos = (d1[0] * d2[0] + d1[1] * d2[1]) / (l1 * (l2 || 1));
    return l2 < bl * 0.25 && cos < 0.6 ? pt(c) : undefined;
  };
  const hookB = hookAt(nodes);
  if (hookB) nodes = nodes.slice(0, -1);
  const rev = nodes.slice().reverse();
  const hookA = hookAt(rev);
  if (hookA) nodes = nodes.slice(1);
  const core: VPath = { closed: false, nodes };
  const f = flatten(core, 0.5);
  const half = f.length / 2;
  let m = f.pts[0];
  for (const q of f.pts) { m = q; if (q.d >= half) break; }
  return { a: pt(nodes[0]), b: pt(nodes[nodes.length - 1]), mid: [m.x, m.y], hookA, hookB };
}

// ------------------------------------------------------------ auto pivots
// Estimates every joint from the parts' shapes: each bone's principal axis gives
// its two ends; ends shared between neighbouring bones become the joint.
export function autoPivots(parts: RigPart[], view: "front" | "side"): Record<string, P2> {
  // geometry per bone; parts whose names were recognised win over unnamed extras
  // (stray dots or details that fell back to the torso)
  const byBone: Record<string, P2[]> = {}, partsOf: Record<string, RigPart[]> = {};
  const named = (p: RigPart) => boneForName(p.name) !== null;
  for (const p of parts) if (p.visible !== false) (partsOf[p.bone] = partsOf[p.bone] || []).push(p);
  for (const k of Object.keys(partsOf)) {
    const list = partsOf[k].some(named) ? partsOf[k].filter(named) : partsOf[k];
    partsOf[k] = list;
    byBone[k] = list.flatMap((p) => itemPoints(p.items));
  }
  const ax: Record<string, Axis | null> = {};
  for (const k of Object.keys(byBone)) ax[k] = principalAxis(byBone[k]);
  const box = partsBox(parts.filter((p) => p.visible !== false && (named(p) || !parts.some(named))));
  const H = Math.max(1, box.y1 - box.y0), W = Math.max(1, box.x1 - box.x0), cx = (box.x0 + box.x1) / 2;
  const J: Record<string, P2> = {};
  const bb = (pts?: P2[]) => {
    if (!pts || !pts.length) return null;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    return { x0, y0, x1, y1, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
  };
  // the head itself, not a hat / hair / ears on the head bone (the face goes on it)
  const headOnly = (partsOf.HEAD || []).filter((p) => /^(head|face|skull)\b/i.test(p.name.replace(/[_-]/g, " ")));
  const torso = bb(byBone.TORSO), head = bb(headOnly.length ? headOnly.flatMap((p) => itemPoints(p.items)) : byBone.HEAD), hips = bb(byBone.HIPS);
  // body column
  const colX = torso ? torso.cx : head ? head.cx : cx;
  const topBody = torso ? torso.y0 : box.y0 + H * 0.2;
  const headTop: P2 = head ? [head.cx, head.y0] : [colX, box.y0];
  const neck: P2 = head && torso ? [mid([head.cx, head.y1], [torso.cx, torso.y0])[0], Math.min(head.y1 - (head.y1 - head.y0) * 0.08, torso.y0 + (torso.y1 - torso.y0) * 0.06)] : head ? [head.cx, head.y1] : [colX, topBody];
  J.headTop = headTop; J.neck = neck;

  // limbs: chain of up to 3 bones per side
  const order = (a: P2, b: P2, near: P2): [P2, P2] => (dist(a, near) <= dist(b, near) ? [a, b] : [b, a]);
  const doLimb = (s: "R" | "L", arm: boolean) => {
    const segs = arm ? ["ARM_" + s + "_UPPER", "ARM_" + s + "_LOWER", "HAND_" + s] : ["LEG_" + s + "_UPPER", "LEG_" + s + "_LOWER", "FOOT_" + s];
    const names = arm ? ["shoulder" + s, "elbow" + s, "wrist" + s, "hand" + s] : ["hip" + s, "knee" + s, "ankle" + s, "toe" + s];
    const whole = ax[arm ? "ARM_" + s : "LEG_" + s];
    const anchor: P2 = arm ? [colX, topBody + (torso ? (torso.y1 - torso.y0) * 0.1 : H * 0.05)] : [colX, torso ? torso.y1 : box.y0 + H * 0.5];
    const A = segs.map((k) => ax[k] || null);
    if (A[0] && A[1]) {
      const [u0, u1] = order(A[0].e0, A[0].e1, anchor);       // root, elbow side of the upper bone
      const [l0, l1] = order(A[1].e0, A[1].e1, u1);
      J[names[0]] = u0; J[names[1]] = mid(u1, l0); J[names[2]] = l1;
    } else if (whole && lineLimb(partsOf[arm ? "ARM_" + s : "LEG_" + s])) {
      const L = lineLimb(partsOf[arm ? "ARM_" + s : "LEG_" + s])!;
      const fwd = dist(L.a, anchor) <= dist(L.b, anchor);
      const r = fwd ? L.a : L.b, tip = fwd ? L.b : L.a;
      J[names[0]] = r; J[names[2]] = tip; J[names[1]] = L.mid;
      const hook = fwd ? L.hookB : L.hookA;
      if (hook) J[names[3]] = arm ? hook : [tip[0] + Math.max(1, Math.abs(hook[0] - tip[0])), tip[1]];
    } else if (whole) {
      const [r, tip] = order(whole.e0, whole.e1, anchor);
      J[names[0]] = r; J[names[2]] = tip;
      // elbow / knee: the cloud point nearest the middle of the chord, pulled to the axis
      J[names[1]] = lerp(r, tip, 0.5);
    } else if (A[0]) {
      const [u0, u1] = order(A[0].e0, A[0].e1, anchor);
      J[names[0]] = u0; J[names[1]] = u1; J[names[2]] = lerp(u0, u1, 2);
    } else if (A[1]) {
      const [l0, l1] = order(A[1].e0, A[1].e1, anchor);
      J[names[1]] = l0; J[names[2]] = l1; J[names[0]] = lerp(l1, l0, 2);
    }
    const end = A[2];
    if (end) {
      const prev = J[names[2]] || anchor;
      const [h0, h1] = order(end.e0, end.e1, prev);
      if (!J[names[2]]) J[names[2]] = h0;
      if (!arm) {
        // foot: ankle stays at the bottom of the shin; the toe pivot sits level with the
        // ankle (flat foot = the library's rest), pointing forward (screen right, or
        // outwards for a front view's right foot)
        const far = dist(end.e0, J[names[2]]) > dist(end.e1, J[names[2]]) ? end.e0 : end.e1;
        const len = Math.max(end.len / 2, Math.abs(far[0] - J[names[2]][0]));
        J[names[3]] = [J[names[2]][0] + len, J[names[2]][1]];
      } else J[names[3]] = h1;
      if (!J[names[0]]) { J[names[1]] = J[names[1]] || lerp(anchor, J[names[2]], 0.5); J[names[0]] = anchor; }
    }
  };
  for (const s of ["R", "L"] as const) { doLimb(s, true); doLimb(s, false); }

  // chest = between the shoulders, pelvis = between the hips
  const sR = J.shoulderR, sL = J.shoulderL, hR = J.hipR, hL = J.hipL;
  J.chest = sR && sL ? mid(sR, sL) : sR || sL ? [colX, (sR || sL)[1]] : [colX, topBody + (torso ? (torso.y1 - torso.y0) * 0.12 : H * 0.06)];
  J.hip = hR && hL ? mid(hR, hL) : hR || hL ? [colX, (hR || hL)[1]] : hips ? [hips.cx, hips.cy] : torso ? [torso.cx, torso.y1 - (torso.y1 - torso.y0) * 0.08] : [colX, box.y0 + H * 0.52];
  if (view === "side") { J.chest = [J.chest[0], J.chest[1]]; }
  J.waist = waistOf(J);     // 14J: the joint between the lower and the upper torso

  // fill anything missing with stick-figure proportions around the body column
  const S = Math.max(1, J.hip[1] - J.chest[1]);
  const def = (k: string, p: P2) => { if (!J[k]) J[k] = p; };
  for (const s of ["R", "L"] as const) {
    const sg = view === "front" ? (s === "R" ? -1 : 1) : 0;
    const shW = view === "front" ? S * 0.35 : 0, hpW = view === "front" ? S * 0.18 : 0;
    def("shoulder" + s, [J.chest[0] + sg * shW, J.chest[1]]);
    def("elbow" + s, [J["shoulder" + s][0] + sg * S * 0.1, J["shoulder" + s][1] + S * 0.55]);
    def("wrist" + s, [J["elbow" + s][0] + sg * S * 0.05, J["elbow" + s][1] + S * 0.55]);
    def("hand" + s, lerp(J["elbow" + s], J["wrist" + s], 1.35));
    def("hip" + s, [J.hip[0] + sg * hpW, J.hip[1]]);
    def("knee" + s, [J["hip" + s][0], J["hip" + s][1] + S * 0.7]);
    def("ankle" + s, [J["knee" + s][0], J["knee" + s][1] + S * 0.7]);
    def("toe" + s, [J["ankle" + s][0] + (view === "front" ? sg * S * 0.08 : S * 0.25), J["ankle" + s][1] + S * 0.04]);
  }
  void W;
  return J;
}
