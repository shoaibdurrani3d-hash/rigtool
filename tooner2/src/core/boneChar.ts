// P2 (owner 2026-12-09, Cartoon Animator's Bone Editor + Layer Manager): a character is made of LAYERS that own their bones.
// Make Bone Character: a group (an imported layered SVG, a grouped drawing) = one layer per child, each with one bone in its middle
// (named after the layer, as Cartoon Animator does for PSD layers); a picture / one shape = a one-layer character with one bone in its middle. Each layer bends only by its own
// bones (freeBones.skinBindFor); bones of different layers are joined by Connect (a bone hangs from a bone of another layer), so moving
// the hip carries everything while turning the arm turns only the arm.
import type { GroupNode, Id, Scene } from "./types";
import { affApply, affInv, affMul, worldAff } from "./geom";
import { newAnim } from "./anim";
import { newMod, type Modifier } from "./mods";
import { targetBox, bonesOf } from "./deform";
import { fbDef, isBoneChar, pruneBoneKeys, type FBone, type FPin } from "./freeBones";

const uid = () => "b" + Date.now().toString(36).slice(-4) + Math.floor(Math.random() * 1296).toString(36);
// the next free Bone_N name (Cartoon Animator's naming; motion files match bones by these names)
export function nextBoneName(bones: { n: string }[], k = 0): string {
  let mx = 0; for (const b of bones) { const m = /^Bone_(\d+)$/.exec(b.n); if (m) mx = Math.max(mx, +m[1]); }
  return "Bone_" + (mx + 1 + k);
}
// the layers of a bones target, back -> front (a bone character's children; any other object is its own single layer)
export const layersOf = (s: Scene, target: Id): Id[] => { const n = s.nodes[target]; return isBoneChar(n) ? (n as GroupNode).children.filter((c) => s.nodes[c]) : n ? [target] : []; };
// the bones of one layer (a single-layer object: all of them)
export const bonesOfLayer = (s: Scene, target: Id, bones: FBone[], layer: Id): FBone[] => (isBoneChar(s.nodes[target]) ? bones.filter((b) => b.l === layer) : bones);
// a layer's box in the target's own space (where its bones are drawn)
export function layerBox(s: Scene, target: Id, layer: Id): { x0: number; y0: number; x1: number; y1: number } {
  if (layer === target) return targetBox(s, target);
  const B = targetBox(s, layer), M = affMul(affInv(worldAff(s, s.nodes[target], false)), worldAff(s, s.nodes[layer], false));
  const c = [[B.x0, B.y0], [B.x1, B.y0], [B.x1, B.y1], [B.x0, B.y1]].map(([x, y]) => affApply(M, x, y));
  return { x0: Math.min(...c.map((q) => q[0])), y0: Math.min(...c.map((q) => q[1])), x1: Math.max(...c.map((q) => q[0])), y1: Math.max(...c.map((q) => q[1])) };
}
// one bone in the middle of a box, pointing up
const midBone = (B: { x0: number; y0: number; x1: number; y1: number }, n: string, l?: string): FBone => {
  const cx = (B.x0 + B.x1) / 2, cy = (B.y0 + B.y1) / 2, L = Math.max(4, (B.y1 - B.y0) * 0.25, Math.max(B.x1 - B.x0, B.y1 - B.y0) * 0.1), r = (v: number) => Math.round(v * 100) / 100;      // a quarter of its height (a thin part: a tenth of its length)
  return { id: uid(), n, par: null, h: [r(cx), r(cy)], t: [r(cx), r(cy - L)], ...(l ? { l } : {}) };
};
const putBones = (s: Scene, m: Modifier, bones: FBone[]): Scene => pruneBoneKeys({ ...s, mods: (s.mods ?? []).map((q) => (q.id === m.id ? { ...q, p: { ...q.p, bones: JSON.stringify(bones) } } : q)) }, m.id, bones);
export const charMod = (s: Scene, target: Id): Modifier | null => bonesOf(s, target)[0] ?? (s.mods ?? []).find((m) => m.type === "bones" && m.targets[0] === target) ?? null;
// Make Bone Character: a group -> its children become layers, each with one bone in its middle (a layer that has bones keeps them);
// any other object -> one bone in its middle (if it has none). Bones it already had stay (they bend every layer).
export function makeBoneChar(s: Scene, id: Id): Scene {
  const n = s.nodes[id]; if (!n) return s;
  let out = s, m = charMod(s, id);
  if (!m) { m = newMod("bones", [id]); out = { ...out, anim: out.anim ?? newAnim(), mods: [...(out.mods ?? []), m] }; }
  const bones = [...fbDef(m.p).bones];
  if (n.kind === "group") {
    out = { ...out, nodes: { ...out.nodes, [id]: { ...n, extra: { ...n.extra, bchar: true } } } };
    let k = 0; for (const c of n.children) { if (!out.nodes[c] || bones.some((b) => b.l === c)) continue; bones.push(midBone(layerBox(out, id, c), out.nodes[c].name || nextBoneName(bones), c)); k++; }      // CTA: a layer's first bone is named after the layer
    if (!k && !bones.length) return s;
  } else if (!bones.length) bones.push(midBone(targetBox(out, id), nextBoneName(bones)));
  return putBones(out, m, bones);
}
// the layers in display order (front at the top) after moving `ids` so they sit before display row `at` (0 = the top); children back -> front
export function moveLayers(s: Scene, charId: Id, ids: Id[], at: number): Scene {
  const g = s.nodes[charId]; if (!g || g.kind !== "group") return s;
  const disp = [...g.children].reverse(), moving = disp.filter((c) => ids.includes(c)); if (!moving.length) return s;
  const before = disp.slice(0, Math.max(0, Math.min(disp.length, at))).filter((c) => !ids.includes(c)).length, rest = disp.filter((c) => !ids.includes(c));
  const nd = [...rest.slice(0, before), ...moving, ...rest.slice(before)], kids = nd.reverse();
  if (kids.every((c, i) => c === g.children[i])) return s;
  return { ...s, nodes: { ...s.nodes, [charId]: { ...g, children: kids } } };
}
// delete layers: their nodes, their bones (a bone of another layer that hung from one of them hangs from the nearest bone left above it)
// and their pins
export function deleteLayers(s: Scene, charId: Id, ids: Id[], del: (s: Scene, ids: Id[]) => Scene): Scene {
  const m = charMod(s, charId); let out = del(s, ids); if (!m) return out;
  const def = fbDef(m.p), gone = new Set(def.bones.filter((b) => b.l && ids.includes(b.l)).map((b) => b.id)), by = new Map(def.bones.map((b) => [b.id, b]));
  const up = (par: string | null) => { let q = par, d = 0; while (q && gone.has(q) && d++ < 300) q = by.get(q)?.par ?? null; return q; };
  const bones = def.bones.filter((b) => !gone.has(b.id)).map((b) => (b.par && gone.has(b.par) ? { ...b, par: up(b.par) } : b));
  const pins = def.pins.filter((q) => !(q[2] && gone.has(q[2])) && !(q[3] && ids.includes(q[3]))) as FPin[];
  out = { ...out, mods: (out.mods ?? []).map((q) => (q.id === m.id ? { ...q, p: { ...q.p, bones: JSON.stringify(bones), pins: JSON.stringify(pins) } } : q)) };
  return out;
}
