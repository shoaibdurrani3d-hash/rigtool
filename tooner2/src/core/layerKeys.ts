// 3D-8 Layer Editor (Cartoon Animator's Layer Editor (L); mockup docs/mockups/mockups-3d8-layers.html): layer keys on rigged characters.
// The auto draw order (the view's own order, limbs in front of / behind the body, 360 points, the 360 head) stays; a layer key ("rig.lay",
// a hold key, rig.ts parseLay / applyLay) moves parts on top of it from its frame until the next key: Send to Front / Back (one step past
// the part next to it), Move to Top / Bottom, Release (back to auto), Release All, or an exact place (a row dragged in the list).
// "Move the whole limb": an arm moves with its hand, a leg with its foot (the parts on bones of the same limb).
import type { Id, Scene } from "./types";
import { setKey } from "./anim";
import { truePart } from "./partOps";
import { applyRigs, fmtLay, parseLay, rigOf, setRig, type LayEntry, type Rig } from "./rig";

export type LayOp = "front" | "back" | "top" | "bottom" | "release";
// the parts of the limb a part is on (an arm + its hand); a part on the body / head = itself
export function limbParts(r: Rig, part: Id): Id[] {
  const by = new Map(r.bones.map((b) => [b.id, b])), bone = by.get(r.parts.find((p) => p.node === part)?.bone ?? ""); if (!bone || bone.side === "C") return [part];
  const top = (id: string) => { let b = by.get(id)!; while (b.parent && by.get(b.parent) && by.get(b.parent)!.side !== "C") b = by.get(b.parent)!; return b.id; };
  const t = top(bone.id); return r.parts.filter((p) => by.get(p.bone) && by.get(p.bone)!.side !== "C" && top(p.bone) === t).map((p) => p.node);
}
// the order the character is drawn in now (back -> front), as the canvas shows it
export function drawnOrder(s: Scene, char: Id): Id[] { const q = applyRigs(s), n = q.nodes[char]; return n && n.kind === "group" ? [...n.children] : []; }
const partsOf = (r: Rig, s: Scene, char: Id) => { const n = s.nodes[char]; const kids = n && n.kind === "group" ? n.children : []; return kids.filter((k) => r.parts.some((p) => p.node === k) || s.nodes[k]); };
// the entries without these parts (an entry left empty goes)
const without = (L: LayEntry[], ids: Id[]): LayEntry[] => L.map((e) => ({ ...e, ids: e.ids.filter((x) => !ids.includes(x)) })).filter((e) => e.ids.length);
// the new layer value for one move
export function layValue(s: Scene, char: Id, part: Id, op: LayOp, whole: boolean): { v: string; err?: string } {
  const r = rigOf(s.nodes[char]); if (!r) return { v: "" }; const L = parseLay(r.lay), grp = whole ? limbParts(r, part) : [part], me = grp.map((g) => truePart(s, char, g, r));      // (turned left: the parts whose place it is, core/partOps.ts)
  if (op === "release") return { v: fmtLay(without(L, me)) };
  const ord = drawnOrder(s, char).filter((k) => partsOf(r, s, char).includes(k)), idx = grp.map((g) => ord.indexOf(g)).filter((i) => i >= 0); if (!idx.length) return { v: r.lay ?? "" };
  let o = op as string;
  if (op === "front") { const hi = Math.max(...idx), nx = ord.slice(hi + 1).find((k) => !grp.includes(k)); if (!nx) return { v: r.lay ?? "", err: "Already in front of everything" }; o = "above=" + nx; }
  if (op === "back") { const lo = Math.min(...idx), pv = [...ord.slice(0, lo)].reverse().find((k) => !grp.includes(k)); if (!pv) return { v: r.lay ?? "", err: "Already behind everything" }; o = "below=" + pv; }
  return { v: fmtLay([...without(L, me), { ids: me, op: o }]) };
}
// a dragged row: the parts go exactly there (index in the back -> front order, counted without them)
export function placeValue(s: Scene, char: Id, part: Id, at: number, whole: boolean): string {
  const r = rigOf(s.nodes[char]); if (!r) return ""; const grp = whole ? limbParts(r, part) : [part], me = grp.map((g) => truePart(s, char, g, r)), ord = drawnOrder(s, char).filter((k) => !grp.includes(k)), L = without(parseLay(r.lay), me);
  const op = at <= 0 ? "bottom" : at >= ord.length ? "top" : "above=" + ord[at - 1];
  return fmtLay([...L, { ids: me, op }]);
}
// a layer key at f with this value (the first layer key also keys frame 0 as it was: auto)
export function keyLay(s: Scene, char: Id, f: number, v: string): Scene {
  let out = s; if (f > 0 && !out.anim?.tracks[char]?.["rig.lay"]?.length) out = setKey(out, char, "rig.lay", 0, rigOf(out.nodes[char])?.lay ?? "");
  out = setRig(out, char, (r) => ({ ...r, lay: v || undefined })); return setKey(out, char, "rig.lay", f, v);
}
export const layerMove = (s: Scene, char: Id, part: Id, op: LayOp, f: number, whole: boolean): { scene: Scene; err?: string } => { const o = layValue(s, char, part, op, whole); return o.err ? { scene: s, err: o.err } : { scene: keyLay(s, char, f, o.v) }; };
// which parts a key holds and what it does, in words (the list and the timeline pills)
export function describeLay(s: Scene, v: string): string {
  const L = parseLay(v); if (!L.length) return "Release (auto)";
  const N: Record<string, string> = { torso: "Body", hips: "Hips", neck: "Neck", head: "Head", outer: "Jacket", outer_low: "Coat" }, nm = (id: Id) => { const n = s.nodes[id]?.name; if (!n) return "a part that is gone"; const m = /^(arm|hand|leg|foot|shoe)_([RL])$/.exec(n); return m ? `${m[2] === "R" ? "Right" : "Left"} ${m[1] === "shoe" ? "foot" : m[1]}` : N[n] ?? n; }, what = (op: string) => (op === "top" ? "Top" : op === "bottom" ? "Bottom" : op.startsWith("above=") ? "in front of " + nm(op.slice(6)) : op.startsWith("below=") ? "behind " + nm(op.slice(6)) : op);
  return L.map((e) => e.ids.map(nm).join(" + ") + ": " + what(e.op)).join(" · ");
}
export function heldBy(r: Rig, part: Id): string | null { const e = parseLay(r.lay).find((q) => q.ids.includes(part)); return e ? e.op : null; }
