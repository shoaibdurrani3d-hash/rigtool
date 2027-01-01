// 🐕 Ready animals (character plan C8, part 1: the four-legged ones). Every animal is drawn in code from a few numbers (AnimalSpec): a side
// view on its own bones - hips (the whole back), chest, neck, head, two ears, a tail of three bones and four legs of three bones each (the
// far pair darker, behind the body). The parts are plain shapes bound to their bones, so every editor of the app works on them (Part window,
// pose tool, keys, FFD, spring). Their motions are in core/animalMoves.ts. Own drawings: nothing is traced or taken from anywhere.
import { uid } from "./doc";
import { affInv, affMul, type Aff } from "./geom";
import { poseBones, SLOTS, type Bone, type Rig, type Role, type Side } from "./rig";
import type { Id, Scene, SceneNode, ShapeNode } from "./types";

export type EarKind = "point" | "flop" | "round" | "long" | "leaf";
export type TailKind = "thin" | "bushy" | "bob" | "hair" | "tuft";
export interface AnimalSpec {
  id: string; n: string; icon: string;
  h: number; len: number;      // the back above the ground, hips -> chest
  chest: number; belly: number; rump: number; rise?: number;      // half the depth at the chest, in the middle (under the spine), at the rump; the chest higher than the rump
  neck: [len: number, ang: number, r0: number, r1: number];      // ang: 0 = forward, -90 = straight up
  head: [skull: number, muzzle: number, mr: number, ang: number];
  ear: [kind: EarKind, size: number]; tail: [kind: TailKind, len: number, ang: number, r: number];
  leg: [r: number, foot: "paw" | "hoof", thick?: number];      // thick: how heavy the upper legs are (1 = a dog)
  col: { coat: string; belly?: string; point?: string; mane?: string; foot?: string; tip?: string; eye?: string };      // point = nose, tip = tail tip / socks
  more?: ("mane" | "antlers" | "horns" | "patches" | "spots" | "udder" | "whiskers" | "stripe" | "mask")[];
}
export const ANIMALS: AnimalSpec[] = [
  { id: "dog", n: "Dog", icon: "🐕", h: 118, len: 120, chest: 31, belly: 22, rump: 25, rise: 4, neck: [44, -52, 24, 17], head: [21, 30, 11, -2], ear: ["flop", 24], tail: ["thin", 66, 215, 7], leg: [9, "paw"], col: { coat: "#c98a4b", belly: "#ecd2a8", point: "#2a2024", tip: "#ecd2a8" } },
  { id: "cat", n: "Cat", icon: "🐈", h: 74, len: 88, chest: 19, belly: 17, rump: 19, neck: [22, -48, 15, 13], head: [17, 10, 8, 4], ear: ["point", 15], tail: ["thin", 88, 196, 5.5], leg: [6, "paw"], col: { coat: "#8b8f98", belly: "#e6e3dc", point: "#d98a8a", tip: "#e6e3dc", eye: "#b7d957" }, more: ["whiskers", "stripe"] },
  { id: "horse", n: "Horse", icon: "🐎", h: 236, len: 170, chest: 50, belly: 46, rump: 50, rise: 6, neck: [104, -50, 40, 24], head: [26, 52, 17, 38], ear: ["leaf", 22], tail: ["hair", 150, 112, 14], leg: [11, "hoof", 1.25], col: { coat: "#9a5a33", belly: "#9a5a33", point: "#2b1c16", mane: "#2b1c16", foot: "#2b1c16" }, more: ["mane"] },
  { id: "deer", n: "Deer", icon: "🦌", h: 176, len: 122, chest: 34, belly: 28, rump: 33, rise: 4, neck: [82, -62, 25, 15], head: [19, 32, 10, 26], ear: ["leaf", 26], tail: ["bob", 18, 200, 9], leg: [6.5, "hoof", 0.95], col: { coat: "#b9824f", belly: "#efe2c8", point: "#2a2024", foot: "#2a2024", tip: "#efe2c8" }, more: ["antlers", "spots"] },
  { id: "cow", n: "Cow", icon: "🐄", h: 186, len: 176, chest: 52, belly: 56, rump: 50, neck: [58, -18, 40, 30], head: [28, 40, 21, 34], ear: ["leaf", 22], tail: ["tuft", 120, 100, 4.5], leg: [12, "hoof", 1.2], col: { coat: "#f4f1ea", belly: "#f4f1ea", point: "#e6a7a0", foot: "#3a3432", tip: "#2b2624", mane: "#2b2624" }, more: ["patches", "horns", "udder"] },
  { id: "rabbit", n: "Rabbit", icon: "🐇", h: 62, len: 52, chest: 19, belly: 23, rump: 28, rise: -10, neck: [10, -40, 16, 15], head: [17, 11, 9, 10], ear: ["long", 40], tail: ["bob", 12, 200, 10], leg: [6, "paw", 1.1], col: { coat: "#cdbfae", belly: "#f3ede2", point: "#d98a8a", tip: "#ffffff" }, more: ["whiskers"] },
  { id: "fox", n: "Fox", icon: "🦊", h: 84, len: 98, chest: 21, belly: 16, rump: 19, rise: 2, neck: [30, -46, 17, 13], head: [17, 26, 7, 6], ear: ["point", 22], tail: ["bushy", 96, 200, 17], leg: [6, "paw"], col: { coat: "#e0752d", belly: "#f6ead8", point: "#241a1c", foot: "#3a2a2a", tip: "#f6ead8" }, more: ["mask"] },
  { id: "bear", n: "Bear", icon: "🐻", h: 150, len: 150, chest: 52, belly: 50, rump: 52, rise: -6, neck: [34, -22, 44, 36], head: [31, 26, 16, 14], ear: ["round", 13], tail: ["bob", 12, 190, 9], leg: [16, "paw", 1.5], col: { coat: "#7a5238", belly: "#8a6044", point: "#1f1716", tip: "#7a5238" } },
];
export const animalSpec = (id: string): AnimalSpec | undefined => ANIMALS.find((q) => q.id === id);
/** the ids of an animal's bones: ear / leg bones end with the side (R = the near one) */
export const TAIL = ["tail", "tail2", "tail3"], LEGS = { f: ["fl", "fs", "ff"], h: ["hl", "hs", "hf"] } as const;

// ---- colours and shapes ----
const hex = (v: number) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0");
/** a colour made darker (k < 0) or lighter (k > 0) */
export const tone = (c: string, k: number): string => { const n = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)), t = k < 0 ? 0 : 255, a = Math.abs(k); return "#" + n.map((v) => hex(v + (t - v) * a)).join(""); };
const f = (v: number) => String(Math.round(v * 100) / 100);
type P = [number, number];
/** a smooth closed outline through a few points */
export function blob(p: P[], k = 0.5): string {
  const n = p.length, at = (i: number) => p[((i % n) + n) % n]; let d = `M ${f(p[0][0])} ${f(p[0][1])}`;
  for (let i = 0; i < n; i++) { const a = at(i - 1), b = at(i), c = at(i + 1), e = at(i + 2), t = k / 3 * 2; d += ` C ${f(b[0] + (c[0] - a[0]) * t / 2)} ${f(b[1] + (c[1] - a[1]) * t / 2)} ${f(c[0] - (e[0] - b[0]) * t / 2)} ${f(c[1] - (e[1] - b[1]) * t / 2)} ${f(c[0])} ${f(c[1])}`; }
  return d + " Z";
}
/** a limb along its bone: round at both ends, r0 thick at the joint, r1 at the far end */
export const limb = (L: number, r0: number, r1: number, x0 = 0): string => blob([[x0 - r0 * 0.7, -r0 * 0.72], [x0 + (L - x0) * 0.45, -(r0 + r1) / 2], [L + r1 * 0.7, -r1 * 0.72], [L + r1, 0], [L + r1 * 0.7, r1 * 0.72], [x0 + (L - x0) * 0.45, (r0 + r1) / 2], [x0 - r0 * 0.7, r0 * 0.72], [x0 - r0, 0]], 0.55);
export const oval = (x: number, y: number, a: number, b = a): string => blob([[x - a, y], [x, y - b], [x + a, y], [x, y + b]], 0.83);
export interface Bit { d: string; fill: string | null; line?: string | null; w?: number; in?: boolean; op?: number }      // in = drawn only inside the part's first shape

// ---- the bones ----
const rad = (a: number) => (a * Math.PI) / 180;
function bonesOf(sp: AnimalSpec): Bone[] {
  const out: Bone[] = [], end = new Map<string, P>();
  const bone = (id: string, name: string, parent: string | null, role: Role, side: Side, at: P, ang: number, len: number) => { const rest = Object.fromEntries(SLOTS.map((sl) => [sl, { x: at[0], y: at[1], ang, len }])) as Bone["rest"]; out.push({ id, name, parent, role, side, rest }); end.set(id, [at[0] + Math.cos(rad(ang)) * len, at[1] + Math.sin(rad(ang)) * len]); return end.get(id)!; };
  const rise = sp.rise ?? 0, A: P = [-sp.len / 2, -sp.h + sp.rump], B: P = [sp.len / 2, -sp.h - rise + sp.chest], sa = (Math.atan2(B[1] - A[1], B[0] - A[0]) * 180) / Math.PI, SL = Math.hypot(B[0] - A[0], B[1] - A[1]);
  bone("hips", "Back", null, "root", "C", A, sa, SL); bone("chest", "Chest", "hips", "spine", "C", B, sa, 0.01);
  const [nl, na, , n1] = sp.neck, [rs, , , ha] = sp.head, N0: P = [B[0] + sp.chest * 0.12, B[1] - sp.chest * 0.42], N1 = bone("neck", "Neck", "chest", "neck", "C", N0, na, nl);
  bone("head", "Head", "neck", "head", "C", [N1[0] - Math.cos(rad(na)) * n1 * 0.2, N1[1] - Math.sin(rad(na)) * n1 * 0.2], ha, rs * 1.6);
  const H0 = out[out.length - 1].rest[0]!, hp = (x: number, y: number): P => [H0.x + Math.cos(rad(ha)) * x - Math.sin(rad(ha)) * y, H0.y + Math.sin(rad(ha)) * x + Math.cos(rad(ha)) * y];
  const flop = sp.ear[0] === "flop", up = flop ? ha + 96 : sp.ear[0] === "long" ? ha - 118 : sp.ear[0] === "leaf" ? ha - 128 : ha - 112;      // a hanging ear lies behind the eye
  for (const sd of ["L", "R"] as const) bone("ear" + sd, sd === "R" ? "Ear" : "Far ear", "head", "ear", sd, hp(rs * (flop ? (sd === "R" ? -0.12 : 0.2) : sd === "R" ? 0.3 : 0.62), -rs * (flop ? 0.5 : 0.78)), up, sp.ear[1]);
  const [, tl, ta] = sp.tail; let T: P = [A[0] - sp.rump * 0.62, A[1] - sp.rump * (ta > 150 ? 0.45 : 0.15)], prev = "hips"; const bend = sp.id === "cat" ? -26 : sp.tail[0] === "thin" ? 24 : sp.tail[0] === "bushy" ? -10 : 6;
  TAIL.forEach((id, i) => { T = bone(id, "Tail " + (i + 1), prev, "tail", "C", T, ta - bend * i, tl / 3); prev = id; });
  // the legs: the joint inside the body, three bones down to the ground (front: shoulder, forearm, paw; back: thigh, shin, hock)
  for (const sd of ["L", "R"] as const) {
    const dx = sd === "R" ? -sp.len * 0.02 : sp.len * 0.035, F: P = [B[0] - sp.chest * 0.25 + dx, B[1] + sp.chest * 0.15], H: P = [A[0] + sp.rump * 0.15 + dx, A[1] + sp.rump * 0.1], name = sd === "R" ? "" : "Far ";
    const leg = (ids: readonly string[], names: string[], roles: Role[], parent: string, at: P, angs: number[], part: number[]) => { const hgt = -at[1]; let p = at, pr = parent; ids.forEach((id, i) => { const len = (hgt * part[i]) / Math.sin(rad(angs[i])); p = bone(id + sd, name + names[i], pr, roles[i], sd, p, angs[i], len); pr = id + sd; }); };
    leg(LEGS.f, ["Front leg", "Front shin", "Front paw"], ["upperArm", "forearm", "hand"], "chest", F, [104, 84, 90], [0.4, 0.42, 0.18]);
    leg(LEGS.h, ["Back leg", "Back shin", "Back paw"], ["thigh", "shin", "foot"], "hips", H, [62, 122, 84], [0.36, 0.32, 0.32]);
  }
  return out;
}

// ---- the drawing: every part in its bone's own space (x along the bone from its joint) ----
function partsOf(sp: AnimalSpec, B: Map<string, Bone>): Part[] {
  const c = sp.col, coat = c.coat, far = tone(coat, -0.2), line = tone(coat, -0.42), belly = c.belly ?? tone(coat, 0.35), point = c.point ?? "#2a2024", tip = c.tip ?? belly, L = (id: string) => B.get(id)!.rest[0]!.len, out: Part[] = [];
  const has = (k: NonNullable<AnimalSpec["more"]>[number]) => !!sp.more?.includes(k), lw = Math.max(1.4, sp.h * 0.013), thick = sp.leg[2] ?? 1, lr = sp.leg[0], hoof = sp.leg[1] === "hoof", foot = c.foot ?? (hoof ? point : coat);
  const part = (bone: string, name: string, bits: Bit[]) => out.push({ bone, name, bits });
  const base = (d: string, fill: string): Bit => ({ d, fill, line: tone(fill, -0.42), w: lw });
  // a leg: the upper part heavy where it joins the body, the lowest one with its paw or hoof
  const leg = (ids: readonly string[], sd: "L" | "R", front: boolean) => {
    const col = sd === "R" ? coat : far, fc = sd === "R" ? foot : tone(foot, -0.18), [a, b, e] = ids.map((q) => q + sd), nm = (sd === "R" ? "" : "Far ") + (front ? "front" : "back");
    const r0 = (front ? sp.chest * 0.34 : sp.rump * 0.7) * Math.min(1.15, thick), r1 = lr * (front ? 1.2 : 1.3) * thick, r2 = lr * 1.02, r3 = lr * (hoof ? 0.8 : 0.9), Le = L(e);
    const D = [limb(L(a), r0, r1), limb(L(b), r1, r2), limb(Le - r3 * 0.6, r2, r3)], N = [" leg", " shin", " paw"], ids3 = [a, b, e];
    const footBit = hoof ? base(blob([[Le - r3 * 1.5, -r3 * 1.05], [Le - r3 * 0.2, -r3 * 1.75], [Le, -r3 * 1.7], [Le, r3 * 1.05], [Le - r3 * 1.5, r3 * 0.95]], 0.25), fc)
      : base(blob([[Le - r3 * 1.5, r3 * 0.9], [Le - r3 * 1.55, -r3 * 0.9], [Le - r3 * 0.9, -r3 * 2.3], [Le, -r3 * 2.1], [Le, r3 * 0.95]], 0.45), sd === "R" && c.tip && !c.foot ? tip : fc);
    // every piece with its line first, then every piece again without one: no lines inside the knees, one outline round the whole leg
    ids3.forEach((q, i) => part(q, nm + N[i] + " line", [base(D[i], col)]));
    ids3.forEach((q, i) => part(q, nm + N[i], [{ d: D[i], fill: col }, ...(i === 2 ? [footBit] : [])]));
  };
  leg(LEGS.h, "L", false); leg(LEGS.f, "L", true);
  // the tail
  const [tk, , , tr] = sp.tail, tc = c.mane && (tk === "hair" || tk === "tuft") ? c.mane : coat;
  TAIL.forEach((id, i) => { const l = L(id), bits: Bit[] = [];
    if (tk === "bob") { if (i === 0) bits.push(base(oval(l * 1.2, 0, tr * 1.25, tr), tip)); }
    else if (tk === "bushy") { const a = tr * [0.75, 1.15, 1][i], b = tr * [1.15, 1, 0.25][i]; bits.push(base(limb(l, a, b), i === 2 ? tip : coat)); }
    else if (tk === "hair") { const a = tr * [0.7, 1.1, 1.05][i], b = tr * [1.1, 1.05, 0.3][i]; bits.push(base(limb(l, a, b), tc)); }
    else if (tk === "tuft") { bits.push(base(limb(l, tr, tr * 0.9), coat)); if (i === 2) bits.push(base(blob([[l * 0.55, -tr * 1.6], [l * 1.1, -tr * 3], [l * 1.75, 0], [l * 1.1, tr * 3], [l * 0.55, tr * 1.6]], 0.5), tc)); }
    else bits.push(base(limb(l, tr * [1, 0.85, 0.7][i], tr * [0.85, 0.7, 0.45][i]), i === 2 && c.tip && tk === "thin" && sp.id !== "cat" ? coat : coat));
    if (bits.length) part(id, "Tail " + (i + 1), bits); });
  // the body: the back, the chest in front, the belly, the rump
  const SLn = L("hips"), rr = sp.rump, rc = sp.chest, bl = sp.belly;
  const trunk = blob([[0, -rr], [SLn * 0.5, -(rr + rc) / 2 * 0.94], [SLn, -rc], [SLn + rc * 0.62, -rc * 0.5], [SLn + rc * 0.74, rc * 0.25], [SLn * 0.93, rc * 0.98], [SLn * 0.5, bl], [SLn * 0.1, rr * 0.82], [-rr * 0.72, rr * 0.45], [-rr * 0.86, -rr * 0.35]], 0.5);
  const body: Bit[] = [base(trunk, coat)];
  if (belly !== coat) body.push({ d: blob([[SLn + rc * 0.9, rc * 0.1], [SLn * 0.9, rc * 0.5], [SLn * 0.5, bl * 0.55], [SLn * 0.08, rr * 0.45], [-rr, rr * 0.6], [-rr, rr * 2], [SLn + rc, rc * 2]], 0.4), fill: belly, in: true });
  if (has("patches")) for (const [x, y, a, b] of [[0.22, -0.55, 0.16, 0.62], [0.6, -0.1, 0.2, 0.7], [0.95, -0.7, 0.12, 0.5], [0.02, 0.5, 0.1, 0.4]]) body.push({ d: blob([[SLn * (x - a), rc * y], [SLn * (x - a * 0.2), rc * (y - b)], [SLn * (x + a), rc * (y - b * 0.3)], [SLn * (x + a * 0.7), rc * (y + b * 0.8)], [SLn * (x - a * 0.5), rc * (y + b)]], 0.6), fill: c.mane ?? "#2b2624", in: true });
  if (has("spots")) for (let i = 0; i < 9; i++) body.push({ d: oval(SLn * (0.12 + 0.095 * i), -rc * (0.55 - 0.22 * (i % 3)), rc * 0.075, rc * 0.06), fill: tip, in: true, op: 0.9 });
  if (has("stripe")) for (let i = 0; i < 6; i++) body.push({ d: blob([[SLn * (0.14 + 0.14 * i), -rc * 1.1], [SLn * (0.18 + 0.14 * i), -rc * 0.5], [SLn * (0.15 + 0.14 * i), rc * 0.05], [SLn * (0.125 + 0.14 * i), -rc * 0.5]], 0.5), fill: tone(coat, -0.28), in: true });
  if (has("udder")) part("hips", "Udder", [base(blob([[SLn * 0.12, bl * 0.7], [SLn * 0.3, bl * 0.7], [SLn * 0.3, bl * 1.22], [SLn * 0.2, bl * 1.34], [SLn * 0.1, bl * 1.15]], 0.5), c.point ?? "#e6a7a0")]);
  part("hips", "Body", body);
  // the far ear, the neck (a mane on it), the head, the near ear
  const [nl, , n0, n1] = sp.neck, [rs, ml, mr] = sp.head, mane = c.mane ?? tone(coat, -0.3), [ek, es] = sp.ear;
  const ear = (sd: "L" | "R") => { const col = sd === "R" ? coat : far, inn = sd === "R" ? tone(c.point && sp.id !== "dog" ? belly : coat, sp.id === "dog" ? -0.18 : 0) : tone(far, -0.1), w = es * (ek === "long" ? 0.24 : ek === "round" ? 0.95 : ek === "flop" ? 0.52 : 0.42), bits: Bit[] = [];
    if (ek === "round") bits.push(base(oval(es * 0.55, 0, es, w), col), { d: oval(es * 0.6, 0, es * 0.55, w * 0.55), fill: inn });
    else if (ek === "flop") bits.push(base(blob([[-es * 0.1, -w * 0.8], [es * 0.55, -w], [es * 1.05, -w * 0.1], [es * 0.8, w * 0.75], [-es * 0.05, w * 0.7]], 0.55), tone(col, -0.16)));
    else { const sharp = ek === "point"; bits.push(base(blob([[-es * 0.08, -w], [es * 0.55, -w * (sharp ? 0.62 : 0.95)], [es * 1.05, 0], [es * 0.55, w * (sharp ? 0.62 : 0.95)], [-es * 0.08, w]], sharp ? 0.28 : 0.5), col), { d: blob([[es * 0.1, -w * 0.5], [es * 0.55, -w * 0.38], [es * 0.88, 0], [es * 0.55, w * 0.38], [es * 0.1, w * 0.5]], sharp ? 0.28 : 0.5), fill: inn }); }
    part("ear" + sd, sd === "R" ? "Ear" : "Far ear", bits); };
  ear("L");
  if (has("antlers")) part("head", "Antlers", [{ d: `M ${f(rs * 0.5)} ${f(-rs * 0.8)} C ${f(rs * 0.2)} ${f(-rs * 2)} ${f(rs * 0.7)} ${f(-rs * 2.8)} ${f(rs * 1.5)} ${f(-rs * 3.1)} M ${f(rs * 0.45)} ${f(-rs * 1.7)} L ${f(-rs * 0.2)} ${f(-rs * 2.5)} M ${f(rs * 0.75)} ${f(-rs * 2.55)} L ${f(rs * 0.5)} ${f(-rs * 3.4)} M ${f(rs * 0.42)} ${f(-rs * 1.25)} L ${f(rs * 1.2)} ${f(-rs * 1.7)}`, fill: null, line: "#8a6a48", w: Math.max(3, rs * 0.24) }]);
  if (has("horns")) part("head", "Horns", [base(blob([[rs * 0.45, -rs * 0.8], [rs * 0.5, -rs * 1.5], [rs * 1.05, -rs * 1.85], [rs * 0.75, -rs * 1.35], [rs * 0.85, -rs * 0.8]], 0.5), "#e9dfc8")]);
  const neck: Bit[] = [base(blob([[-n0 * 0.75, -n0 * 0.85], [nl * 0.5, -(n0 + n1) * 0.47], [nl + n1 * 0.2, -n1 * 0.9], [nl + n1 * 0.6, 0], [nl + n1 * 0.2, n1 * 0.9], [nl * 0.45, (n0 + n1) * 0.5], [-n0 * 0.55, n0 * 1.05], [-n0 * 1.05, n0 * 0.1]], 0.5), coat)];
  if (belly !== coat) neck.push({ d: blob([[nl + n1, n1 * 0.25], [nl * 0.5, (n0 + n1) * 0.22], [-n0, n0 * 0.5], [-n0, n0 * 2.4], [nl + n1 * 2, n1 * 2.4]], 0.4), fill: belly, in: true });
  part("neck", "Neck", neck);
  if (has("mane")) part("neck", "Mane", [base(blob([[-n0 * 0.2, -n0 * 0.78], [nl * 0.5, -(n0 + n1) * 0.5 - n1 * 0.22], [nl + n1 * 0.35, -n1 * 1.05], [nl + n1 * 0.2, -n1 * 0.5], [nl * 0.5, -(n0 + n1) * 0.3], [0, -n0 * 0.38]], 0.45), mane)]);
  // the head: the skull and the muzzle are one outline; nose, mouth, eye on it
  const hx = rs * 0.7, mx = hx + rs * 0.72 + ml, my = rs * 0.2, head: Bit[] = [base(blob([[hx - rs, -rs * 0.1], [hx - rs * 0.45, -rs * 0.92], [hx + rs * 0.35, -rs * 0.95], [hx + rs * 0.95, -rs * 0.35 + (my - mr) * 0.35], [mx - mr * 0.5, my - mr], [mx + mr * 0.45, my - mr * 0.5], [mx + mr * 0.5, my + mr * 0.45], [mx - mr * 0.6, my + mr], [hx + rs * 0.5, rs * 0.92], [hx - rs * 0.55, rs * 0.85]], 0.5), coat)];
  if (belly !== coat) head.push({ d: blob([[mx + mr * 2, my - mr * 0.2], [mx - mr, my + mr * 0.1], [hx + rs * 0.3, rs * 0.45], [hx - rs * 1.2, rs * 0.55], [hx - rs * 1.2, rs * 2], [mx + mr * 2, rs * 2]], 0.4), fill: belly, in: true });
  if (has("mask")) head.push({ d: blob([[mx + mr * 2, my - mr * 1.6], [mx - mr * 1.2, my - mr * 0.3], [hx + rs * 0.2, rs * 0.3], [hx - rs * 1.3, rs * 0.2], [hx - rs * 1.3, rs * 2], [mx + mr * 2, rs * 2]], 0.4), fill: belly, in: true });
  if (has("patches")) head.push({ d: oval(hx - rs * 0.1, -rs * 0.35, rs * 0.7, rs * 0.75), fill: c.mane ?? "#2b2624", in: true });
  if (sp.id === "cow" || sp.id === "horse") head.push({ d: oval(mx, my, mr * 1.25, mr * 1.3), fill: sp.id === "cow" ? point : tone(coat, -0.25), in: true });
  head.push({ d: sp.id === "cow" || sp.id === "horse" ? oval(mx + mr * 0.05, my - mr * 0.25, mr * 0.16, mr * 0.24) : blob([[mx + mr * 0.05, my - mr * 0.95], [mx + mr * 0.62, my - mr * 0.55], [mx + mr * 0.35, my - mr * 0.1], [mx - mr * 0.1, my - mr * 0.45]], 0.6), fill: sp.id === "cow" ? tone(point, -0.45) : point });
  head.push({ d: `M ${f(mx + mr * 0.3)} ${f(my + mr * 0.35)} C ${f(mx - mr * 0.3)} ${f(my + mr * 0.75)} ${f(mx - mr * 1.1)} ${f(my + mr * 0.6)} ${f(mx - mr * 1.5 - ml * 0.25)} ${f(my + mr * 0.25)}`, fill: null, line, w: lw });
  const ex = hx + rs * 0.3, ey = -rs * 0.28, er = Math.max(2.2, rs * 0.15);
  if (c.eye) head.push({ d: oval(ex, ey, er * 1.35, er * 1.2), fill: c.eye, line, w: lw * 0.7 }, { d: oval(ex + er * 0.1, ey, er * 0.45, er * 1.05), fill: "#17131a" });
  else head.push({ d: oval(ex, ey, er, er * 1.08), fill: "#17131a" }, { d: oval(ex + er * 0.3, ey - er * 0.35, er * 0.32), fill: "#ffffff" });
  if (has("whiskers")) head.push({ d: `M ${f(mx - mr * 0.2)} ${f(my)} L ${f(mx + mr * 1.6)} ${f(my - mr * 0.7)} M ${f(mx - mr * 0.2)} ${f(my + mr * 0.25)} L ${f(mx + mr * 1.8)} ${f(my + mr * 0.2)} M ${f(mx - mr * 0.2)} ${f(my + mr * 0.5)} L ${f(mx + mr * 1.5)} ${f(my + mr * 1.05)}`, fill: null, line: "#ffffffcc", w: Math.max(0.9, lw * 0.55) });
  part("head", "Head", head);
  ear("R");
  leg(LEGS.h, "R", false); leg(LEGS.f, "R", true);
  return out;
}

const T0 = { x: 0, y: 0, rot: 0, sx: 1, sy: 1 };
export interface Part { bone: string; name: string; bits: Bit[] }
/** a drawn creature as a character: its bones, every part a group bound to its bone; `kind` = the id kept on it (extra.animal) */
export function makeCreature(s: Scene, o: { name: string; kind: string; template: string; bones: Bone[]; parts: Part[] }, x: number, y: number, k: number): { scene: Scene; id: Id } {
  const rig: Rig = { bones: o.bones, parts: [], view: 0, pose: {}, template: o.template }, M = poseBones(rig, 0), cid = uid("an"), nodes: Record<Id, SceneNode> = {}, kids: Id[] = [];
  const shape = (pid: Id, name: string, b: Bit, more: object = {}): ShapeNode => ({ id: uid("p"), kind: "shape", name, parent: pid, visible: true, locked: false, opacity: b.op ?? 1, depth: 1, t: { ...T0 }, geom: { type: "path", d: b.d }, fill: b.fill ? { type: "solid", color: b.fill } : null, stroke: b.line ? { color: b.line, width: b.w ?? 1.5, join: "round", cap: "round" } : null, ...more }) as unknown as ShapeNode;
  for (const p of o.parts) {
    const gid = uid("g"), ch: Id[] = [], add = (n: SceneNode) => { nodes[n.id] = n; return n.id; }, inner = p.bits.filter((b) => b.in);
    p.bits.filter((b) => !b.in).forEach((b, i) => { ch.push(add(shape(gid, i ? `${p.name} ${i + 1}` : p.name, b)));
      if (!i && inner.length) {      // marks drawn only inside the part's outline (belly, patches): a hidden copy of the outline cuts them
        const mk = shape(gid, p.name + " mask", { d: b.d, fill: "#ffffff" }, { extra: { isMask: true } }), mg = uid("g"), ids = inner.map((q, j) => add(shape(mg, `${p.name} mark ${j + 1}`, q)));
        ch.push(add(mk)); nodes[mg] = { id: mg, kind: "group", name: p.name + " marks", parent: gid, visible: true, locked: false, opacity: 1, depth: 1, t: { ...T0 }, children: ids, extra: { mask: { id: mk.id, mode: "alpha", invert: false } } } as unknown as SceneNode; ch.push(mg);
        if (b.line) ch.push(add(shape(gid, p.name + " line", { d: b.d, fill: null, line: b.line, w: b.w }))); } });      // (the outline again, over the marks)
    nodes[gid] = { id: gid, kind: "group", name: p.name, parent: cid, visible: true, locked: false, opacity: 1, depth: 1, t: { ...T0 }, children: ch } as unknown as SceneNode; kids.push(gid);
    rig.parts.push({ node: gid, bone: p.bone, bind: affMul(affInv(M.get(p.bone)!), M.get(p.bone)! as Aff) });
  }
  nodes[cid] = { id: cid, kind: "group", name: o.name, parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x, y, rot: 0, sx: k, sy: k }, children: kids, extra: { rig, animal: o.kind } } as unknown as SceneNode;
  return { scene: { ...s, nodes: { ...s.nodes, ...nodes }, root: [...s.root, cid] }, id: cid };
}
/** A ready animal on the canvas: its feet at (x, y), `k` = its size. */
export function addAnimal(s: Scene, id: string, x: number, y: number, k = 1): { scene: Scene; id: Id } | null {
  const sp = animalSpec(id); if (!sp) return null; const bones = bonesOf(sp);
  return makeCreature(s, { name: sp.n, kind: sp.id, template: "quadruped", bones, parts: partsOf(sp, new Map(bones.map((b) => [b.id, b]))) }, x, y, k);
}
/** the animal a node is (its spec), or null */
export const animalOf = (s: Scene, id: Id | null | undefined): AnimalSpec | null => { const a = id ? (s.nodes[id]?.extra as { animal?: string } | undefined)?.animal : undefined; return a ? animalSpec(a) ?? null : null; };
