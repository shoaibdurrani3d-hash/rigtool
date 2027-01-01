// 🦋 Ready insects, fish and a snake (character plan C8, part 3): drawn in code from a few numbers, a side view on their own bones, made
// with the same builder as the animals (core/animals.ts makeCreature). Insects: thorax (root), head, abdomen, two feelers, a near and a far
// wing, six legs of two bones. Fish: body (root), back half, tail fin, side fin. Snake: nine pieces and a head, from the tail forward.
// What they do (critterAt) is put on the Motion layer by core/animalMoves.ts.
import { blob, limb, makeCreature, oval, tone, type Bit, type Part } from "./animals";
import { SLOTS, type Bone, type Rig, type Role, type Side } from "./rig";
import type { Id, Scene } from "./types";

export type CritterKind = "insect" | "fish" | "snake";
export interface CritterSpec {
  id: string; n: string; icon: string; k: CritterKind; len: number; depth: number;      // its length, half its depth
  h?: number; wing?: [kind: "butterfly" | "clear" | "double" | "case", len: number, width: number]; beat?: number;      // insects: how high it stands; frames of one wing beat
  col: { body: string; dark?: string; belly?: string; wing?: string; spot?: string }; more?: ("stripes" | "glow" | "waist" | "shark")[];
}
export const CRITTERS: CritterSpec[] = [
  { id: "butterfly", n: "Butterfly", icon: "🦋", k: "insect", len: 46, depth: 4.5, h: 14, wing: ["butterfly", 50, 46], beat: 8, col: { body: "#3a2f38", wing: "#f08a2c", spot: "#2a2028", belly: "#ffd27a" } },
  { id: "bee", n: "Bee", icon: "🐝", k: "insect", len: 40, depth: 9, h: 15, wing: ["clear", 30, 13], beat: 2, col: { body: "#f2b92e", dark: "#33261c", wing: "#dff1fb" }, more: ["stripes"] },
  { id: "dragonfly", n: "Dragonfly", icon: "🪰", k: "insect", len: 84, depth: 5, h: 16, wing: ["double", 52, 11], beat: 2, col: { body: "#2f8f9a", dark: "#1d5a66", wing: "#dff1fb" }, more: ["stripes"] },
  { id: "ant", n: "Ant", icon: "🐜", k: "insect", len: 46, depth: 7, h: 15, col: { body: "#6b3226", dark: "#47201a" }, more: ["waist"] },
  { id: "beetle", n: "Ladybird", icon: "🐞", k: "insect", len: 42, depth: 13, h: 15, wing: ["case", 34, 26], beat: 2, col: { body: "#2a2226", wing: "#d9362c", spot: "#221a1e" } },
  { id: "firefly", n: "Firefly", icon: "✨", k: "insect", len: 38, depth: 6.5, h: 13, wing: ["case", 27, 12], beat: 2, col: { body: "#3a3238", wing: "#54423a", belly: "#e8ff6a" }, more: ["glow"] },
  { id: "goldfish", n: "Goldfish", icon: "🐠", k: "fish", len: 84, depth: 25, col: { body: "#f2852c", belly: "#ffd08a", wing: "#f7a552" } },
  { id: "shark", n: "Shark", icon: "🦈", k: "fish", len: 190, depth: 31, col: { body: "#6f8394", belly: "#e9eef1", wing: "#5d7080" }, more: ["shark"] },
  { id: "snake", n: "Snake", icon: "🐍", k: "snake", len: 180, depth: 8, col: { body: "#5f9a4a", belly: "#c9d98a", dark: "#3c6a30" } },
];
export const critterSpec = (id: string): CritterSpec | undefined => CRITTERS.find((q) => q.id === id);
export const critterOf = (s: Scene, id: Id | null | undefined): CritterSpec | null => { const a = id ? (s.nodes[id]?.extra as { animal?: string } | undefined)?.animal : undefined; return a ? critterSpec(a) ?? null : null; };
export const flies = (sp: CritterSpec): boolean => sp.k === "insect" && !!sp.wing;
const rad = (a: number) => (a * Math.PI) / 180, f = (v: number) => String(Math.round(v * 100) / 100), W = (t: number, k = 1, ph = 0) => Math.sin(2 * Math.PI * (t * k + ph));
type P = [number, number];
/** the snake: pieces, pieces in one wave, how far it bends (degrees) */
const SN = 9, WAVE = 6, BEND = 30, snakeAng = (i: number, t: number) => BEND * W(t, 1, i / WAVE);
const bar = (id: string) => "s" + id;

function bonesOf(sp: CritterSpec): Bone[] {
  const out: Bone[] = [], bone = (id: string, name: string, parent: string | null, role: Role, side: Side, at: P, ang: number, len: number): P => { out.push({ id, name, parent, role, side, rest: Object.fromEntries(SLOTS.map((sl) => [sl, { x: at[0], y: at[1], ang, len }])) as Bone["rest"] }); return [at[0] + Math.cos(rad(ang)) * len, at[1] + Math.sin(rad(ang)) * len]; };
  const L = sp.len, d = sp.depth;
  if (sp.k === "fish") {
    const y = -d * 1.5; bone("body", "Body", null, "root", "C", [0, y], 0, L * 0.42); const e = bone("mid", "Back half", "body", "spine", "C", [0, y], 180, L * 0.34); bone("tail", "Tail fin", "mid", "tail", "C", e, 180, L * 0.24);
    bone("finL", "Far side fin", "body", "extra", "L", [L * 0.14, y + d * 0.35], 128, d * 0.9); bone("finR", "Side fin", "body", "extra", "R", [L * 0.1, y + d * 0.3], 132, d); return out;
  }
  if (sp.k === "snake") {
    const seg = L / (SN + 1); let p: P = [-L / 2, -d * 2.2], pr: string | null = null;
    for (let i = 0; i < SN; i++) { p = bone(bar(String(i)), i ? "Piece " + (i + 1) : "Tail end", pr, i ? "spine" : "root", "C", p, snakeAng(i, 0), seg); pr = bar(String(i)); }
    bone("head", "Head", pr, "head", "C", p, snakeAng(SN, 0) * 0.4, seg * 1.3); return out;
  }
  const h = sp.h!, T0: P = [-L * 0.1, -h], T1 = bone("thorax", "Thorax", null, "root", "C", T0, 0, L * 0.24); bone("abdomen", "Abdomen", "thorax", "tail", "C", T0, sp.wing?.[0] === "double" ? 178 : 170, L * (sp.wing?.[0] === "double" ? 0.66 : 0.46));
  const H1 = bone("head", "Head", "thorax", "head", "C", [T1[0], T1[1] - d * 0.1], 6, L * 0.14);
  for (const sd of ["L", "R"] as const) { const far = sd === "L"; bone("an" + sd, far ? "Far feeler" : "Feeler", "head", "antenna", sd, [H1[0] - L * 0.03, H1[1] - d * 0.55], far ? -42 : -58, L * (sp.wing?.[0] === "double" ? 0.1 : 0.24));
    if (sp.wing) { const k = sp.wing[0]; bone("wg" + sd, far ? "Far wing" : "Wing", "thorax", "wing", sd, [T0[0] + L * (k === "case" ? 0.2 : 0.13), T0[1] - d * (k === "case" ? 0.75 : 0.8)], k === "butterfly" ? (far ? 256 : 248) : k === "case" ? 176 : far ? 212 : 202, sp.wing[1]); }
    [0, 1, 2].forEach((i) => { const at: P = [T0[0] + L * (0.2 - 0.1 * i) + (far ? L * 0.03 : 0), T0[1] + d * 0.5], a = [38, 82, 138][i], b = [78, 98, 112][i], up = -at[1] * 0.42, l1 = up / Math.sin(rad(a)), j = bone(`l${i}${sd}`, `${far ? "Far leg" : "Leg"} ${i + 1}`, "thorax", "thigh", sd, at, a, Math.min(l1, -at[1] * 1.1)); bone(`k${i}${sd}`, `${far ? "Far lower leg" : "Lower leg"} ${i + 1}`, `l${i}${sd}`, "shin", sd, j, b, -j[1] / Math.sin(rad(b))); }); }
  return out;
}
function partsOf(sp: CritterSpec, B: Map<string, Bone>): Part[] {
  const c = sp.col, out: Part[] = [], len = (id: string) => B.get(id)!.rest[0]!.len, L = sp.len, d = sp.depth, lw = Math.max(0.9, Math.min(1.9, L * 0.016)), has = (k: NonNullable<CritterSpec["more"]>[number]) => !!sp.more?.includes(k);
  const base = (p: string, fill: string): Bit => ({ d: p, fill, line: tone(fill, -0.45), w: lw }), part = (bone: string, name: string, bits: Bit[]) => out.push({ bone, name, bits });
  const eye = (x: number, y: number, r: number): Bit[] => [{ d: oval(x, y, r), fill: "#17131a" }, { d: oval(x + r * 0.3, y - r * 0.35, r * 0.34), fill: "#ffffff" }];
  if (sp.k === "fish") {
    const a = len("body"), m = len("mid"), t = len("tail"), fin = c.wing ?? c.body, shark = has("shark"), finD = (l: number, w: number) => blob([[-l * 0.1, -w * 0.5], [l * 0.6, -w * 0.62], [l * 1.05, -w * 0.1], [l * 0.6, w * 0.45], [-l * 0.1, w * 0.5]], 0.45);
    part("finL", "Far side fin", [base(finD(len("finL"), d * 0.7), tone(fin, -0.2))]);
    part("tail", "Tail fin", [base(shark ? blob([[-t * 0.15, d * 0.24], [t * 0.35, d * 0.5], [t * 1.15, d * 1.5], [t * 0.78, d * 0.25], [t * 0.95, -d * 0.95], [t * 0.3, -d * 0.42], [-t * 0.15, -d * 0.24]], 0.3) : blob([[-t * 0.15, -d * 0.2], [t * 0.8, -d * 1.05], [t * 1.2, -d * 0.75], [t * 0.8, 0], [t * 1.2, d * 0.75], [t * 0.8, d * 1.05], [-t * 0.15, d * 0.2]], 0.45), fin)]);
    part("body", "Back fin", [base(shark ? blob([[a * 0.15, -d * 0.7], [-a * 0.02, -d * 1.8], [-a * 0.18, -d * 1.75], [-a * 0.22, -d * 0.7]], 0.3) : blob([[a * 0.5, -d * 0.75], [a * 0.1, -d * 1.5], [-a * 0.5, -d * 1.3], [-a * 0.45, -d * 0.6]], 0.5), fin)]);
    // the back half and the front half as one outline: both with their line first, then again without it
    const back = blob([[-a * 0.25, d * 0.99], [m * 0.35, d * 0.86], [m * 1.05, d * 0.2], [m * 1.05, -d * 0.2], [m * 0.35, -d * 0.86], [-a * 0.25, -d * 0.99]], 0.5), nose = shark ? 1.12 : 1, front = blob([[-a * 0.3, -d * 0.97], [a * 0.35, -d * 0.9], [a * 0.8, -d * (shark ? 0.42 : 0.5)], [a * nose, d * (shark ? -0.08 : 0.02)], [a * 0.78, d * 0.55], [a * 0.3, d * 0.95], [-a * 0.3, d * 0.97], [-a * 0.42, 0]], 0.5);
    part("mid", "Back half line", [base(back, c.body)]); part("body", "Body line", [base(front, c.body)]);
    part("mid", "Back half", [{ d: back, fill: c.body }, { d: blob([[-a, -d * 0.25], [m * 0.5, -d * 0.2], [m * 1.3, 0], [m * 1.3, -d * 2], [-a, -d * 2]], 0.4), fill: c.belly ?? c.body, in: true }]);      // (this bone points back: below is -y)
    const gill = shark ? [0, 1, 2].map((i) => `M ${f(a * (0.34 - i * 0.07))} ${f(-d * 0.28)} L ${f(a * (0.32 - i * 0.07))} ${f(d * 0.2)}`).join(" ") : `M ${f(a * 0.5)} ${f(-d * 0.5)} C ${f(a * 0.36)} ${f(-d * 0.2)} ${f(a * 0.36)} ${f(d * 0.25)} ${f(a * 0.5)} ${f(d * 0.5)}`;
    part("body", "Body", [{ d: front, fill: c.body }, { d: blob([[-a, d * 0.25], [a * 0.5, d * 0.3], [a * 1.4, d * 0.14], [a * 1.4, d * 2], [-a, d * 2]], 0.4), fill: c.belly ?? c.body, in: true }, { d: gill, fill: null, line: tone(c.body, -0.4), w: lw }, { d: shark ? `M ${f(a * 0.98)} ${f(d * 0.28)} C ${f(a * 0.85)} ${f(d * 0.5)} ${f(a * 0.7)} ${f(d * 0.46)} ${f(a * 0.62)} ${f(d * 0.34)}` : `M ${f(a * 0.97)} ${f(d * 0.14)} C ${f(a * 0.9)} ${f(d * 0.26)} ${f(a * 0.84)} ${f(d * 0.24)} ${f(a * 0.8)} ${f(d * 0.16)}`, fill: null, line: tone(c.body, -0.5), w: lw }, ...eye(a * 0.72, -d * 0.2, d * (shark ? 0.1 : 0.15))]);
    part("finR", "Side fin", [base(finD(len("finR"), d * 0.75), fin)]); return out;
  }
  if (sp.k === "snake") {
    const r = (i: number) => d * Math.min(1, 0.22 + i * 0.2), pc = Array.from({ length: SN }, (_, i) => limb(len(bar(String(i))), r(i), r(i + 1)));
    pc.forEach((p, i) => part(bar(String(i)), `Piece ${i + 1} line`, [base(p, c.body)])); const hl = len("head"), hd = blob([[-d * 0.6, -d * 0.85], [hl * 0.35, -d * 1.25], [hl * 0.85, -d * 0.8], [hl * 1.08, 0], [hl * 0.85, d * 0.7], [hl * 0.35, d * 1.0], [-d * 0.6, d * 0.85]], 0.5);
    pc.forEach((p, i) => part(bar(String(i)), `Piece ${i + 1}`, [{ d: p, fill: c.body }, { d: blob([[-d * 3, d * 0.3], [len(bar(String(i))) + d * 3, d * 0.3], [len(bar(String(i))) + d * 3, d * 3], [-d * 3, d * 3]], 0.1), fill: c.belly ?? c.body, in: true }, ...(i > 1 ? [{ d: oval(len(bar(String(i))) * 0.5, -d * 0.35, d * 0.62, d * 0.36), fill: c.dark ?? "#3c6a30", in: true } as Bit] : [])]));
    part("head", "Tongue", [{ d: `M ${f(hl)} ${f(d * 0.15)} L ${f(hl * 1.45)} ${f(d * 0.2)} L ${f(hl * 1.7)} ${f(-d * 0.15)} M ${f(hl * 1.45)} ${f(d * 0.2)} L ${f(hl * 1.72)} ${f(d * 0.5)}`, fill: null, line: "#c8323a", w: lw * 0.6 }]);
    part("head", "Head", [base(hd, c.body), { d: blob([[-d * 2, d * 0.35], [hl * 1.4, d * 0.3], [hl * 1.4, d * 3], [-d * 2, d * 3]], 0.1), fill: c.belly ?? c.body, in: true }, ...eye(hl * 0.62, -d * 0.5, d * 0.24)]); return out;
  }
  // ---- insects ----
  const dark = c.dark ?? c.body, legs = (sd: "L" | "R") => [0, 1, 2].forEach((i) => { const col = sd === "R" ? dark : tone(dark, -0.25), w = Math.max(1.3, L * 0.032); part(`l${i}${sd}`, `${sd === "R" ? "Leg" : "Far leg"} ${i + 1}`, [{ d: `M 0 0 L ${f(len(`l${i}${sd}`))} 0`, fill: null, line: col, w }]); part(`k${i}${sd}`, `${sd === "R" ? "Lower leg" : "Far lower leg"} ${i + 1}`, [{ d: `M 0 0 L ${f(len(`k${i}${sd}`))} 0`, fill: null, line: col, w: w * 0.8 }]); });
  const wing = (sd: "L" | "R") => { if (!sp.wing) return; const [k, l, w] = sp.wing, far = sd === "L", col = far ? tone(c.wing!, -0.18) : c.wing!, nm = far ? "Far wing" : "Wing";
    if (k === "butterfly") part("wg" + sd, nm, [base(blob([[-l * 0.02, -w * 0.06], [l * 0.35, -w * 0.5], [l * 0.95, -w * 0.62], [l * 1.1, -w * 0.25], [l * 0.72, w * 0.08], [l * 0.78, w * 0.42], [l * 0.4, w * 0.6], [l * 0.08, w * 0.28]], 0.55), col), { d: blob([[l * 0.78, -w * 0.9], [l * 1.3, -w * 0.9], [l * 1.3, w * 0.9], [l * 0.6, w * 0.9], [l * 0.66, w * 0.3], [l * 0.84, -w * 0.05], [l * 0.86, -w * 0.4]], 0.4), fill: c.spot!, in: true }, { d: oval(l * 0.58, -w * 0.28, l * 0.1, w * 0.1), fill: c.belly!, in: true }, { d: oval(l * 0.44, w * 0.26, l * 0.08, w * 0.09), fill: c.belly!, in: true }, { d: `M 0 0 L ${f(l * 0.84)} ${f(-w * 0.36)} M 0 0 L ${f(l * 0.64)} ${f(w * 0.2)}`, fill: null, line: tone(col, -0.35), w: lw * 0.7 }]);
    else if (k === "clear") part("wg" + sd, nm, [{ ...base(blob([[0, -w * 0.15], [l * 0.55, -w * 0.5], [l, -w * 0.15], [l * 0.8, w * 0.4], [l * 0.3, w * 0.4]], 0.5), col), op: 0.78 }]);
    else if (k === "double") part("wg" + sd, nm, [-1, 1].map((q) => ({ ...base(blob([[0, q * w * 0.25], [l * 0.5, q * w * 0.9 - w * 0.35], [l * 1.02, q * w * 1.15 - w * 0.2], [l * 0.95, q * w * 1.15 + w * 0.3], [l * 0.45, q * w * 0.75 + w * 0.35]], 0.5), col), op: 0.75 })));
    else part("wg" + sd, nm, [base(blob([[-l * 0.06, 0], [l * 0.1, w * 0.48], [l * 0.55, w * 0.62], [l * 1.0, w * 0.18], [l * 1.02, -w * 0.18], [l * 0.5, -w * 0.28], [l * 0.05, -w * 0.25]], 0.5), col), ...(c.spot ? ([[0.28, 0.22], [0.6, 0.34], [0.78, 0], [0.42, -0.05]] as P[]).map(([x, y]) => ({ d: oval(l * x, w * y, w * 0.11), fill: c.spot!, in: true })) : [])]); };      // (a wing case: this bone points back, so up is +y)
  legs("L"); wing("L");
  for (const sd of ["L"] as const) part("an" + sd, "Far feeler", [{ d: `M 0 0 C ${f(len("anL") * 0.5)} ${f(-d * 0.1)} ${f(len("anL") * 0.8)} 0 ${f(len("anL"))} ${f(d * 0.25)}`, fill: null, line: tone(dark, -0.2), w: lw }]);
  const al = len("abdomen"), ab: Bit[] = [base(has("waist") ? blob([[al * 0.1, 0], [al * 0.4, -d * 0.95], [al * 0.85, -d * 0.8], [al * 1.05, 0], [al * 0.85, d * 0.85], [al * 0.4, d * 0.95]], 0.5) : blob([[-d * 0.5, -d * 0.7], [al * 0.45, -d * 0.98], [al * 0.9, -d * 0.5], [al * 1.04, 0], [al * 0.9, d * 0.5], [al * 0.45, d * 0.98], [-d * 0.5, d * 0.7]], 0.5), c.body)];
  if (has("stripes")) for (const x of [0.22, 0.5, 0.78]) ab.push({ d: blob([[al * (x - 0.07), -d * 1.6], [al * (x + 0.07), -d * 1.6], [al * (x + 0.07), d * 1.6], [al * (x - 0.07), d * 1.6]], 0.1), fill: dark, in: true });
  if (has("glow")) { ab.push({ d: blob([[al * 0.55, -d * 2], [al * 1.4, -d * 2], [al * 1.4, d * 2], [al * 0.55, d * 2]], 0.1), fill: c.belly!, in: true }); part("abdomen", "Glow", [{ d: oval(al * 0.85, 0, d * 3.2), fill: c.belly!, op: 0.16 }, { d: oval(al * 0.85, 0, d * 1.9), fill: c.belly!, op: 0.3 }]); }
  part("abdomen", "Abdomen", ab); const tl = len("thorax"); if (has("waist")) part("thorax", "Waist", [{ d: `M ${f(-tl * 0.35)} ${f(d * 0.1)} L ${f(tl * 0.3)} 0`, fill: null, line: dark, w: d * 0.55 }]);
  part("thorax", "Thorax", [base(oval(tl * 0.5, 0, tl * 0.62, d * (has("waist") ? 0.62 : 0.92)), sp.id === "bee" ? tone(c.body, -0.3) : c.body)]);
  const hr = Math.max(d * 0.72, L * 0.085); part("head", "Head", [base(oval(hr * 0.75, 0, hr), sp.id === "bee" ? dark : c.body), ...(sp.wing?.[0] === "double" ? [{ d: oval(hr * 0.95, -hr * 0.2, hr * 0.62, hr * 0.7), fill: "#7a2c3a" } as Bit, { d: oval(hr * 1.15, -hr * 0.45, hr * 0.16), fill: "#ffffff" } as Bit] : [{ d: oval(hr * 1.0, -hr * 0.18, hr * 0.34, hr * 0.38), fill: "#ffffff" } as Bit, { d: oval(hr * 1.12, -hr * 0.15, hr * 0.18), fill: "#17131a" } as Bit])]);
  part("anR", "Feeler", [{ d: `M 0 0 C ${f(len("anR") * 0.5)} ${f(-d * 0.1)} ${f(len("anR") * 0.8)} 0 ${f(len("anR"))} ${f(d * 0.25)}`, fill: null, line: dark, w: lw }]);
  legs("R"); wing("R"); return out;
}
/** A ready insect, fish or snake on the canvas at (x, y) (its feet / its lowest point), `k` = its size. */
export function addCritter(s: Scene, id: string, x: number, y: number, k = 1): { scene: Scene; id: Id } | null {
  const sp = critterSpec(id); if (!sp) return null; const bones = bonesOf(sp);
  return makeCreature(s, { name: sp.n, kind: sp.id, template: sp.k === "insect" ? "insect" : "chain", bones, parts: partsOf(sp, new Map(bones.map((b) => [b.id, b]))) }, x, y, k);
}

// ---- what they do: the values at t (0..1 of one pass of `len` frames): bone -> degrees from rest, x / y = the body's place ----
const sm = (u: number) => { const t = Math.max(0, Math.min(1, u)); return t * t * (3 - 2 * t); };
const STEP = 18;      // how far an insect's leg swings while it crawls (degrees each way)
/** the wings beating and the legs drawn up (k = how far into flight) */
function inAir(v: Record<string, number>, sp: CritterSpec, t: number, len: number, k: number) {
  const beats = Math.max(1, Math.round(len / (sp.beat ?? 2))), kind = sp.wing![0], amp = kind === "butterfly" ? 62 : kind === "case" ? 30 : 42, mid = kind === "butterfly" ? -42 : kind === "case" ? 62 : 24, ph = (sp.beat ?? 2) <= 2 ? 0.25 : 0;      // (a beat of two frames: up, down)
  v.wgR = k * (mid + amp * W(t, beats, ph)); v.wgL = k * (mid + (kind === "butterfly" ? 6 : 10) + amp * W(t, beats, ph));
  for (const sd of ["R", "L"]) [0, 1, 2].forEach((i) => { v[`l${i}${sd}`] = k * [34, 30, 16][i]; v[`k${i}${sd}`] = k * [46, 40, 34][i]; }); v.abdomen = k * (kind === "double" ? 0 : -10);
}
export function critterAt(id: string, t: number, len: number, _r: Rig, sp: CritterSpec): Record<string, number> {
  const v: Record<string, number> = {}, bump = (a: number, b: number) => (t < a || t > b ? 0 : Math.sin((Math.PI * (t - a)) / (b - a)));
  if (sp.k === "fish") {
    const wag = (k: number, a: number) => { v.mid = 6 * a * W(t, k); v.tail = 17 * a * W(t, k, -0.17); v.body = -2.5 * a * W(t, k, 0.05); };
    if (id === "swim") { wag(1, 1); v.finR = 10 * W(t, 1, 0.3); v.finL = v.finR; v.y = sp.depth * 0.06 * W(t, 1); }
    else if (id === "float") { wag(2, 0.45); v.finR = 22 * W(t, 4); v.finL = 22 * W(t, 4, 0.2); v.y = sp.depth * 0.22 * W(t, 1); }
    else if (id === "dart") { const k = 1 - sm((t - 0.55) / 0.45); wag(5, 1.5 * k * Math.min(1, t * 8)); v.finR = -34 * bump(0.05, 0.9); v.finL = v.finR; v.body = (v.body ?? 0) - 4 * bump(0, 0.3); }
    return v;
  }
  if (sp.k === "snake") {
    const seg = sp.len / (SN + 1), set = (th: (i: number) => number) => { let was = 0; for (let i = 0; i <= SN; i++) { const d0 = th(i) - snakeAng(i, 0) * (i === SN ? 0.4 : 1); v[i === SN ? "head" : bar(String(i))] = d0 - was; was = d0; } };
    if (id === "slither") { set((i) => snakeAng(i, t) * (i === SN ? 0.4 : 1)); let x = 0, y = 0; const n = 48, whole = snakeTravel(sp); for (let j = 0; j < n; j++) { const a = rad(BEND * W(((j + 0.5) / n) * t)), du = (t * WAVE * seg) / n; x += Math.cos(a) * du; y += Math.sin(a) * du; } v.x = x - whole * t; v.y = y; }      // every piece goes where the piece before it was
    else if (id === "rear") { const k = sm(t / 0.28) - sm((t - 0.8) / 0.2), up = (i: number) => (i < 5 ? 0 : [-38, -78, -84, -50][i - 5] ?? 0); set((i) => (i === SN ? snakeAng(i, 0) * 0.4 * (1 - k) + k * (4 + 5 * W(t, 5)) : snakeAng(i, 0) * (i < 5 ? 1 : 1 - k) + k * (up(i) + 3 * W(t, 3, i * 0.08)))); }
    else set((i) => snakeAng(i, 0) * (i === SN ? 0.4 : 1) + (i > 5 ? 1.5 * W(t, 1, i * 0.1) : 0) + (i === SN ? -7 * bump(0.3, 0.6) : 0));
    return v;
  }
  v.anR = 7 * W(t, 3) ; v.anL = 7 * W(t, 3, 0.3);
  if (id === "still") { v.abdomen = 1.5 * W(t, 2); v.head = 3 * W(t, 1); if (sp.wing?.[0] === "butterfly") { v.wgR = -34 * Math.pow(Math.max(0, W(t, 1)), 2); v.wgL = 0.5 * v.wgR; } }
  else if (id === "crawl") { for (const sd of ["R", "L"]) [0, 1, 2].forEach((i) => { const ph = (t + ((i + (sd === "L" ? 1 : 0)) % 2) * 0.5) % 1, st = ph < 0.5, u = st ? ph * 2 : (ph - 0.5) * 2, a = st ? -STEP + 2 * STEP * u : STEP - 2 * STEP * sm(u), lift = st ? 0 : Math.sin(Math.PI * u); v[`l${i}${sd}`] = a - lift * 14; v[`k${i}${sd}`] = -a * 0.5 + lift * 26; }); v.y = sp.depth * 0.06 * W(t, 2); v.head = 2 * W(t, 2); }      // three legs at a time
  else if (sp.wing) { const k = id === "takeoff" ? sm((t - 0.05) / 0.3) : id === "land" ? 1 - sm((t - 0.72) / 0.28) : 1; inAir(v, sp, t, len, k);
    if (id === "hover") { v.y = sp.len * 0.1 * W(t, 2); v.x = sp.len * 0.07 * W(t, 1); v.thorax = -4 + 3 * W(t, 1, 0.2); } else if (id === "fly") { const big = sp.wing[0] === "butterfly" ? 0.45 : 0.2; v.y = sp.len * big * (W(t, 1) + 0.35 * W(t, 3, 0.1)); v.thorax = -8 * W(t, 1, 0.25) - 4; } else v.thorax = -14 * (id === "takeoff" ? bump(0, 1) : bump(0, 0.9)); }
  return v;
}
const snakeTravel = (sp: CritterSpec): number => { const n = 48; let x = 0; for (let j = 0; j < n; j++) x += Math.cos(rad(BEND * W((j + 0.5) / n))); return (x / n) * WAVE * (sp.len / (SN + 1)); };
/** how far one pass carries it (its own units) */
export function critterTravel(id: string, r: Rig, sp: CritterSpec): number {
  if (sp.k === "snake") return id === "slither" ? snakeTravel(sp) : 0; if (sp.k === "fish") return id === "swim" ? sp.len * 0.55 : id === "dart" ? sp.len * 2.6 : 0;
  if (id === "crawl") { const l = r.bones.find((b) => b.id === "l1R")!.rest[0]!; return 4 * Math.sin(rad(STEP)) * (-l.y) * 0.72; }
  return id === "fly" ? sp.len * (sp.wing?.[0] === "butterfly" ? 2.2 : 3.4) : id === "takeoff" ? sp.len * 1.2 : id === "land" ? sp.len : 0;
}
