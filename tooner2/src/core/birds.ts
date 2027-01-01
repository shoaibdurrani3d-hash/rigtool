// 🐦 Ready birds (character plan C8, part 2): drawn in code from a few numbers (BirdSpec), a side view standing on its own bones - body
// (root), neck, head, tail, two wings of two bones each (folded along the body at rest; the far one darker, behind) and two legs with a
// foot. Made with the same builder as the four-legged animals (core/animals.ts makeCreature); their moves are in core/animalMoves.ts.
import { blob, limb, makeCreature, oval, tone, type Bit, type Part } from "./animals";
import { SLOTS, type Bone, type Role, type Side } from "./rig";
import type { Id, Scene } from "./types";

export interface BirdSpec {
  id: string; n: string; icon: string;
  len: number; depth: number; stand: number;      // the body's length, half its depth, how steeply it stands (-30 = the chest up)
  neck: [len: number, r: number]; head: number; beak: [len: number, depth: number, kind: "cone" | "hook" | "flat"];
  tail: [len: number, width: number]; wing: [len: number, width: number]; leg: [len: number, r: number];
  col: { body: string; belly?: string; wing?: string; head?: string; beak: string; leg: string; eye?: string; tail?: string };
  more?: ("ring" | "disc" | "tufts" | "cheek" | "bars" | "cap")[];
}
export const BIRDS: BirdSpec[] = [
  { id: "sparrow", n: "Sparrow", icon: "🐦", len: 44, depth: 15, stand: -26, neck: [7, 10], head: 11, beak: [9, 6, "cone"], tail: [26, 12], wing: [40, 16], leg: [15, 1.7], col: { body: "#b98a5e", belly: "#e9dcc6", wing: "#7a5234", head: "#8a5a36", beak: "#4a3a30", leg: "#b8836a" }, more: ["cheek", "bars"] },
  { id: "crow", n: "Crow", icon: "🐦‍⬛", len: 78, depth: 24, stand: -22, neck: [12, 16], head: 17, beak: [24, 10, "cone"], tail: [44, 18], wing: [74, 26], leg: [26, 2.6], col: { body: "#2b2d36", wing: "#1c1d24", beak: "#15151a", leg: "#25252c", eye: "#d8d8e0" } },
  { id: "eagle", n: "Eagle", icon: "🦅", len: 120, depth: 38, stand: -36, neck: [18, 24], head: 24, beak: [26, 17, "hook"], tail: [56, 30], wing: [130, 44], leg: [34, 4.6], col: { body: "#5a3d28", wing: "#4a3020", head: "#f3efe6", beak: "#e8b32a", leg: "#e8b32a", tail: "#f3efe6", eye: "#f2d24a" } },
  { id: "duck", n: "Duck", icon: "🦆", len: 90, depth: 30, stand: -12, neck: [30, 13], head: 17, beak: [26, 9, "flat"], tail: [22, 18], wing: [70, 26], leg: [20, 3.4], col: { body: "#b9a184", belly: "#e6dccb", wing: "#8a755c", head: "#1f6b4a", beak: "#e8b32a", leg: "#e8862a" }, more: ["ring", "bars"] },
  { id: "owl", n: "Owl", icon: "🦉", len: 74, depth: 34, stand: -62, neck: [5, 26], head: 27, beak: [8, 9, "hook"], tail: [30, 26], wing: [78, 34], leg: [16, 4.4], col: { body: "#a57a4c", belly: "#e3cfa8", wing: "#7d5a36", beak: "#d9b24a", leg: "#c9b48a", eye: "#f2c21a" }, more: ["disc", "tufts", "bars"] },
  { id: "pigeon", n: "Pigeon", icon: "🕊", len: 70, depth: 25, stand: -24, neck: [14, 15], head: 14, beak: [11, 5, "cone"], tail: [36, 18], wing: [66, 24], leg: [18, 2.6], col: { body: "#8d95a4", belly: "#a9b0bd", wing: "#767e8e", head: "#6c7688", beak: "#3b3b44", leg: "#d9606a", eye: "#e8863a" }, more: ["ring", "bars"] },
];
export const birdSpec = (id: string): BirdSpec | undefined => BIRDS.find((q) => q.id === id);
/** the wing and leg bones: + R (the near one) or L */
export const WING = ["w1", "w2"], BLEG = ["lg", "ft"];
const rad = (a: number) => (a * Math.PI) / 180, f = (v: number) => String(Math.round(v * 100) / 100);
type P = [number, number];
function bonesOf(sp: BirdSpec): Bone[] {
  const out: Bone[] = [], bone = (id: string, name: string, parent: string | null, role: Role, side: Side, at: P, ang: number, len: number): P => { out.push({ id, name, parent, role, side, rest: Object.fromEntries(SLOTS.map((sl) => [sl, { x: at[0], y: at[1], ang, len }])) as Bone["rest"] }); return [at[0] + Math.cos(rad(ang)) * len, at[1] + Math.sin(rad(ang)) * len]; };
  const a = sp.stand, ux = Math.cos(rad(a)), uy = Math.sin(rad(a)), [lg, lr] = sp.leg, J: P = [0, -lg - lr * 1.2], C: P = [J[0] + sp.len * 0.06, J[1] - sp.depth * 0.55], B0: P = [C[0] - (sp.len / 2) * ux, C[1] - (sp.len / 2) * uy];
  const B1 = bone("body", "Body", null, "root", "C", B0, a, sp.len), [nl] = sp.neck, na = a - 38, N0: P = [B1[0] - ux * sp.depth * 0.35 + uy * sp.depth * 0.25, B1[1] - uy * sp.depth * 0.35 - ux * sp.depth * 0.25], N1 = bone("neck", "Neck", "body", "neck", "C", N0, na, nl + sp.depth * 0.5);
  bone("head", "Head", "neck", "head", "C", N1, 0, sp.head * 1.2);
  bone("tail", "Tail", "body", "tail", "C", [B0[0] + ux * sp.depth * 0.3, B0[1] + uy * sp.depth * 0.3], Math.max(a + 170, 146), sp.tail[0]);      // (a bird that stands steeply keeps its tail off the ground)
  for (const sd of ["L", "R"] as const) {
    const k = sd === "R" ? 0 : 1, S: P = [B1[0] - ux * sp.len * 0.3 + uy * sp.depth * (0.42 + k * 0.1), B1[1] - uy * sp.len * 0.3 - ux * sp.depth * (0.42 + k * 0.1)], W = bone("w1" + sd, sd === "R" ? "Wing" : "Far wing", "body", "wing", sd, S, a + 180 - 6, sp.wing[0] * 0.5);
    bone("w2" + sd, sd === "R" ? "Wing tip" : "Far wing tip", "w1" + sd, "wing", sd, W, a + 180 + 2, sp.wing[0] * 0.5);
    const L0: P = [J[0] + (sd === "R" ? -sp.depth * 0.1 : sp.depth * 0.22), J[1] - sp.depth * 0.1], L1 = bone("lg" + sd, sd === "R" ? "Leg" : "Far leg", "body", "shin", sd, L0, 90, -L0[1] - lr * 0.8);
    bone("ft" + sd, sd === "R" ? "Foot" : "Far foot", "lg" + sd, "foot", sd, L1, 0, lr * 4.2);
  }
  return out;
}
function partsOf(sp: BirdSpec, B: Map<string, Bone>): Part[] {
  const c = sp.col, out: Part[] = [], L = (id: string) => B.get(id)!.rest[0]!.len, lw = Math.max(1.2, sp.len * 0.018), has = (k: NonNullable<BirdSpec["more"]>[number]) => !!sp.more?.includes(k);
  const base = (d: string, fill: string): Bit => ({ d, fill, line: tone(fill, -0.45), w: lw }), part = (bone: string, name: string, bits: Bit[]) => out.push({ bone, name, bits });
  const wingC = c.wing ?? tone(c.body, -0.2), belly = c.belly ?? c.body, headC = c.head ?? c.body, [, ww] = sp.wing, d = sp.depth;
  const wing = (sd: "L" | "R") => { const col = sd === "R" ? wingC : tone(wingC, -0.22), l1 = L("w1" + sd), l2 = L("w2" + sd), nm = sd === "R" ? "Wing" : "Far wing";
    const inner = blob([[-ww * 0.3, -ww * 0.2], [l1 * 0.4, -ww * 0.5], [l1 * 1.05, -ww * 0.42], [l1 * 1.12, ww * 0.2], [l1 * 0.55, ww * 0.58], [-ww * 0.1, ww * 0.42]], 0.5), tip = blob([[-ww * 0.15, -ww * 0.4], [l2 * 0.5, -ww * 0.36], [l2 * 1.02, -ww * 0.02], [l2 * 0.6, ww * 0.34], [-ww * 0.1, ww * 0.48]], 0.45);
    part("w2" + sd, nm + " tip line", [base(tip, tone(col, -0.12))]); part("w1" + sd, nm + " line", [base(inner, col)]);
    part("w2" + sd, nm + " tip", [{ d: tip, fill: tone(col, -0.12) }, ...(has("bars") && sd === "R" ? [{ d: `M ${f(l2 * 0.15)} ${f(-ww * 0.3)} L ${f(l2 * 0.25)} ${f(ww * 0.38)} M ${f(l2 * 0.45)} ${f(-ww * 0.3)} L ${f(l2 * 0.52)} ${f(ww * 0.3)}`, fill: null, line: tone(col, -0.4), w: lw } as Bit] : [])]);
    part("w1" + sd, nm, [{ d: inner, fill: col }, ...(sd === "R" ? [{ d: `M ${f(l1 * 0.3)} ${f(ww * 0.12)} C ${f(l1 * 0.6)} ${f(ww * 0.3)} ${f(l1 * 0.9)} ${f(ww * 0.22)} ${f(l1 * 1.05)} ${f(ww * 0.05)}`, fill: null, line: tone(col, -0.35), w: lw } as Bit] : [])]); };
  const leg = (sd: "L" | "R") => { const col = sd === "R" ? c.leg : tone(c.leg, -0.25), r = sp.leg[1], ll = L("lg" + sd), fl = L("ft" + sd);
    part("lg" + sd, sd === "R" ? "Leg" : "Far leg", [base(limb(ll, r * 1.5, r), col)]);
    part("ft" + sd, sd === "R" ? "Foot" : "Far foot", [{ d: `M ${f(-fl * 0.45)} ${f(-r * 0.2)} L 0 0 L ${f(fl)} ${f(-r * 0.1)} M 0 0 L ${f(fl * 0.85)} ${f(-r * 1.6)} M 0 0 L ${f(fl * 0.9)} ${f(r * 0.6)}`, fill: null, line: col, w: r * 1.5 }]); };
  wing("L"); leg("L");
  const [tl, tw] = sp.tail; part("tail", "Tail", [base(blob([[-tw * 0.2, -tw * 0.32], [tl * 0.6, -tw * 0.5], [tl, -tw * 0.42], [tl * 1.06, 0], [tl, tw * 0.42], [tl * 0.6, tw * 0.5], [-tw * 0.2, tw * 0.32]], 0.4), c.tail ?? wingC), { d: `M ${f(tl * 0.35)} ${f(-tw * 0.12)} L ${f(tl)} ${f(-tw * 0.16)} M ${f(tl * 0.35)} ${f(tw * 0.12)} L ${f(tl)} ${f(tw * 0.16)}`, fill: null, line: tone(c.tail ?? wingC, -0.35), w: lw * 0.8 }]);
  const bl = L("body"), body: Bit[] = [base(blob([[-d * 0.25, -d * 0.45], [bl * 0.45, -d * 0.98], [bl * 0.92, -d * 0.82], [bl + d * 0.42, -d * 0.1], [bl * 0.95, d * 0.8], [bl * 0.45, d * 1.04], [0, d * 0.55], [-d * 0.4, 0]], 0.5), c.body)];
  if (belly !== c.body) body.push({ d: blob([[bl + d, -d * 0.1], [bl * 0.8, d * 0.25], [bl * 0.35, d * 0.45], [-d, d * 0.3], [-d, d * 2.4], [bl + d, d * 2.4]], 0.4), fill: belly, in: true });
  part("body", "Body", body);
  const [, nr] = sp.neck, nl = L("neck"), neck: Bit[] = [base(limb(nl, nr * 1.25, nr * 0.95, -nr * 0.2), headC === c.body ? c.body : c.body)];
  if (has("ring")) neck.push({ d: blob([[nl * 0.42, -nr * 2], [nl * 0.62, -nr * 2], [nl * 0.62, nr * 2], [nl * 0.42, nr * 2]], 0.2), fill: "#f4f1ea", in: true });
  if (headC !== c.body) neck.push({ d: blob([[nl * 0.62, -nr * 2], [nl * 2, -nr * 2], [nl * 2, nr * 2], [nl * 0.62, nr * 2]], 0.2), fill: headC, in: true });
  part("neck", "Neck", neck);
  const r = sp.head, hx = r * 0.35, [bk, bd, kind] = sp.beak, bx = hx + r * 0.86, head: Bit[] = [];
  if (has("tufts")) head.push(base(blob([[hx - r * 0.55, -r * 0.7], [hx - r * 0.75, -r * 1.55], [hx - r * 0.1, -r * 0.95]], 0.3), wingC), base(blob([[hx + r * 0.1, -r * 0.9], [hx + r * 0.5, -r * 1.55], [hx + r * 0.6, -r * 0.7]], 0.3), wingC));
  const beak = kind === "hook" ? blob([[bx - bd * 0.2, -bd * 0.55], [bx + bk * 0.6, -bd * 0.5], [bx + bk, bd * 0.1], [bx + bk * 0.82, bd * 0.75], [bx + bk * 0.55, bd * 0.3], [bx - bd * 0.2, bd * 0.45]], 0.5)
    : kind === "flat" ? blob([[bx - bd * 0.3, -bd * 0.45], [bx + bk * 0.6, -bd * 0.4], [bx + bk, -bd * 0.15], [bx + bk, bd * 0.4], [bx + bk * 0.5, bd * 0.5], [bx - bd * 0.3, bd * 0.5]], 0.45)
      : blob([[bx - bd * 0.3, -bd * 0.5], [bx + bk, 0], [bx - bd * 0.3, bd * 0.5]], 0.12);
  head.push(base(beak, c.beak), base(oval(hx, 0, r, r * 0.96), headC));
  if (has("disc")) head.push({ d: oval(hx + r * 0.2, r * 0.02, r * 0.74, r * 0.8), fill: belly, in: true });
  if (has("cheek")) head.push({ d: oval(hx + r * 0.1, r * 0.25, r * 0.5, r * 0.4), fill: belly, in: true }, { d: oval(hx + r * 0.45, r * 0.55, r * 0.3, r * 0.26), fill: "#2e2320", in: true });
  const big = has("disc"), ex = hx + r * (big ? 0.28 : 0.38), ey = -r * (big ? 0.08 : 0.2), er = r * (big ? 0.3 : 0.16);
  if (c.eye) head.push({ d: oval(ex, ey, er, er), fill: c.eye, line: tone(c.eye, -0.5), w: lw * 0.7 }, { d: oval(ex + er * 0.1, ey, er * 0.5), fill: "#17131a" }); else head.push({ d: oval(ex, ey, er), fill: "#17131a" }, { d: oval(ex + er * 0.3, ey - er * 0.3, er * 0.32), fill: "#ffffff" });
  // the beak lies under the head's outline, its marks inside the head: the head oval is the part's first shape with marks
  part("head", "Beak", [head[has("tufts") ? 2 : 0]]); if (has("tufts")) part("head", "Ear tufts", [head[0], head[1]]);
  part("head", "Head", head.slice(has("tufts") ? 3 : 1));
  leg("R"); wing("R");
  return out;
}
/** A ready bird on the canvas, standing: its feet at (x, y), `k` = its size. */
export function addBird(s: Scene, id: string, x: number, y: number, k = 1): { scene: Scene; id: Id } | null {
  const sp = birdSpec(id); if (!sp) return null; const bones = bonesOf(sp);
  return makeCreature(s, { name: sp.n, kind: sp.id, template: "bird", bones, parts: partsOf(sp, new Map(bones.map((b) => [b.id, b]))) }, x, y, k);
}
/** the bird a node is (its spec), or null */
export const birdOf = (s: Scene, id: Id | null | undefined): BirdSpec | null => { const a = id ? (s.nodes[id]?.extra as { animal?: string } | undefined)?.animal : undefined; return a ? birdSpec(a) ?? null : null; };
