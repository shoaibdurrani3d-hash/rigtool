// 🧩 Composer (core/composer.ts): a drawn part from one character onto another - same joint in every view, skeleton / motion / keys kept
import { beforeAll, describe, expect, it } from "vitest";
import { emptyScene, subtree } from "../../src/core/doc";
import { newAnim } from "../../src/core/anim";
import { geomBox } from "../../src/core/geom";
import { faceOf, isStick, putFace, slotParts, type PartSlot } from "../../src/core/composer";
import { applyRigs, rigOf, setRig } from "../../src/core/rig";
import { addBaseChar, type BaseCharData } from "../fixtures/baseChars";
import { addStickPerson } from "../../src/core/stickPerson";
import { engine, HUMAN_STARTS, CREATURE_STARTS, randomHuman, type FaceParams } from "../../src/core/faceCreator";
import { fcHeadOf } from "../../src/core/faceCreator/toScene";
import type { Id, Scene, SceneNode } from "../../src/core/types";
import MAX from "../fixtures/chars/max.json";
import MIA from "../fixtures/chars/mia.json";

type C = { scene: Scene; id: Id }; let max: C, mia: C, svg: C;
beforeAll(() => { const e = () => ({ ...emptyScene(), anim: newAnim() }); max = addBaseChar(e(), MAX as unknown as BaseCharData, 500, 800); mia = addBaseChar(e(), MIA as unknown as BaseCharData, 0, 0); svg = addStickPerson(e(), 400, 800, 300); });
const kids = (s: Scene, id: Id) => (s.nodes[id] as SceneNode & { children: Id[] }).children;
// nothing in the character points at a node that is gone
const sound = (s: Scene, id: Id) => {
  const r = rigOf(s.nodes[id])!, own = new Set(subtree(s, id, [])), k = kids(s, id);
  expect(new Set(k).size).toBe(k.length); for (const p of r.parts) { expect(k).toContain(p.node); expect(r.bones.some((b) => b.id === p.bone)).toBe(true); for (const b of p.skin?.bones ?? []) expect(r.bones.some((q) => q.id === b)).toBe(true); }
  for (const l of Object.values(r.order ?? {})) { expect(new Set(l).size).toBe(l!.length); for (const q of l!) expect(own.has(q)).toBe(true); }
  for (const key of ["bh", "sprite", "a360", "flip", "shape"] as const) for (const q of Object.keys(r[key] ?? {})) expect(own.has(q), key).toBe(true);
  if (r.h360) { expect(own.has(r.h360.frame)).toBe(true); for (const p of Object.values(r.h360.pts)) for (const q of Object.keys(p.xf ?? {})) expect(own.has(q)).toBe(true); }
  for (const q of own) { const m = (s.nodes[q].extra as { mask?: { id: Id } } | undefined)?.mask; if (m) expect(own.has(m.id)).toBe(true); }
};

// every flat colour of a slot, most used first
const slotColors = (s: Scene, id: Id, slot: PartSlot): string[] => { const m = new Map<string, number>(); for (const p of slotParts(s, id, slot)) { for (const c of rigOf(s.nodes[id])!.bh?.[p.node]?.col?.slice(0, 1) ?? []) m.set(c.toLowerCase(), 1e9); for (const q of subtree(s, p.node)) { const n = s.nodes[q]; if (n.kind === "shape" && n.fill?.type === "solid" && !/^Sprite shape/.test(n.name)) { const b = geomBox(n.geom); m.set(n.fill.color.toLowerCase(), (m.get(n.fill.color.toLowerCase()) ?? 0) + (b.x1 - b.x0) * (b.y1 - b.y0)); } } } return [...m].sort((a, b) => b[1] - a[1]).map((q) => q[0]); };
describe("a Face Creator face on a character", () => {
  // ---- faces: from the Face Creator
  const P = (i: number): FaceParams => ({ ...engine().defaults(), ...HUMAN_STARTS[i].p, kind: "human" }), vis = (s: Scene, q: Id) => s.nodes[q].visible, by = (s: Scene, id: Id, n: string) => kids(s, id).find((q) => s.nodes[q].name === n)!;
  const at = (s: Scene, id: Id, v: number) => applyRigs(setRig(s, id, (r) => ({ ...r, view: v })));
  it("a Face Creator face replaces the head: the face from the front, the back of the head from behind, long hair behind the body", () => {
    for (const c of [max, mia, svg]) { const s = putFace(c.scene, c.id, P(5)), id = c.id; sound(s, id); expect(faceOf(s, id)!.hairStyle).toBe(P(5).hairStyle); expect(fcHeadOf(s, id)).toBe(by(s, id, "head"));
      for (const v of [0, 45, 90, -45, -90, 100]) { const q = at(s, id, v); expect([vis(q, by(q, id, "head")), vis(q, by(q, id, "hair_back")), vis(q, by(q, id, "head_back"))], `view ${v}`).toEqual([true, true, false]); }
      for (const v of [135, 180, -135, 225, 120]) { const q = at(s, id, v); expect([vis(q, by(q, id, "head")), vis(q, by(q, id, "hair_back")), vis(q, by(q, id, "head_back"))], `view ${v}`).toEqual([false, false, true]); }
      const k = kids(s, id); expect(k.indexOf(by(s, id, "hair_back"))).toBe(0); }
  });
  it("another face in the same place and size, again and again; the body has the face's skin colour; expressions work", () => {
    let s = max.scene; const box = () => { const h = s.nodes[by(s, max.id, "head")], skin = subtree(s, h.id).map((q) => s.nodes[q]).find((n) => n.name === "Skin")!; return geomBox((skin as SceneNode & { geom: Parameters<typeof geomBox>[0] }).geom); }, ws: number[] = [];
    for (const i of [0, 2, 8, 12, 0]) { s = putFace(s, max.id, P(i)); sound(s, max.id); ws.push(box().x1 - box().x0); expect(slotColors(s, max.id, "hands")[0]).toBe(String(P(i).skin).toLowerCase()); expect(rigOf(s.nodes[max.id])!.fx).toBeTruthy(); }
    for (const w of ws) expect(w).toBeCloseTo(ws[0], 0); expect(kids(s, max.id).filter((q) => /head|hair/.test(s.nodes[q].name)).length).toBeLessThanOrEqual(3);
    expect(Object.values(rigOf(s.nodes[max.id])!.vt ?? {}).flatMap((o) => Object.keys(o)).every((q) => s.nodes[q])).toBe(true);
  });
  it("every start face and 20 random ones go on without an error, with finite drawings", () => {
    const all = [...HUMAN_STARTS.map((_, i) => P(i)), ...CREATURE_STARTS.map((q) => ({ ...engine().defaults(), ...q.p, kind: "creature" as const })), ...Array.from({ length: 20 }, () => randomHuman())];
    for (const p of all) { const s = putFace(mia.scene, mia.id, p); for (const q of subtree(s, mia.id)) { const n = s.nodes[q]; if (n.kind === "shape" && n.geom.type === "path") expect(n.geom.d).not.toMatch(/NaN|undefined|Infinity/); } }
  });
  it("the pose, the view and the motion it had stay when the face changes", () => {
    const s = setRig(max.scene, max.id, (r) => ({ ...r, view: 45, pose: { ...r.pose, uaL: 30 } })), q = putFace(s, max.id, P(3)), r = rigOf(q.nodes[max.id])!; expect(r.view).toBe(45); expect(r.pose.uaL).toBe(30); expect(r.bones).toEqual(rigOf(s.nodes[max.id])!.bones);
  });
  it("skin -> zombie -> ghost -> back is exact, the white collar and the clothes never change; gloves stay gloves", () => {
    const cr = (i: number): FaceParams => ({ ...engine().defaults(), ...CREATURE_STARTS[i].p, kind: "creature" }), cols = (s: Scene) => ["body", "arms", "hands", "legs", "feet"].map((q) => slotParts(s, max.id, q as PartSlot).map((p) => [rigOf(s.nodes[max.id])!.bh?.[p.node]?.col, ...subtree(s, p.node).map((x) => s.nodes[x]).filter((n) => !/^Sprite shape/.test(n.name)).map((n) => (n.kind === "shape" ? [(n.fill as { color?: string })?.color, n.stroke?.color] : 0))]));
    const a = putFace(max.scene, max.id, P(0)); let b = a; for (const i of [0, 3, 2, 5, 4]) { b = putFace(b, max.id, cr(i)); expect(slotColors(b, max.id, "hands")[0]).toBe(String(cr(i).skin).toLowerCase()); } expect(cols(putFace(b, max.id, P(0)))).toEqual(cols(a));
    const g = putFace(b, max.id, cr(3)), old = slotColors(max.scene, max.id, "legs"); expect(slotColors(g, max.id, "legs")).toEqual(old); expect(slotColors(g, max.id, "feet")).toEqual(slotColors(max.scene, max.id, "feet"));
    expect(isStick(svg.scene, svg.id)).toBe(true); expect(isStick(a, max.id)).toBe(false);
  });
});
