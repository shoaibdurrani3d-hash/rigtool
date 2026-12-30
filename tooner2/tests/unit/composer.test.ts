// 🧩 Composer (core/composer.ts): a drawn part from one character onto another - same joint in every view, skeleton / motion / keys kept
import { beforeAll, describe, expect, it } from "vitest";
import { deleteNodes, emptyScene, subtree } from "../../src/core/doc";
import { newAnim } from "../../src/core/anim";
import { affApply, geomBox, worldAff, type Aff } from "../../src/core/geom";
import { atRest, faceOf, isStick, sideHeadsToo, openPart, packPart, parsePart, PART_SLOTS, putFace, recolorSlot, skinOf, slotColors, slotParts, swapParts, type PartSlot } from "../../src/core/composer";
import { applyRigs, poseBones, rigOf, setRig, SLOTS } from "../../src/core/rig";
import { applyLibAnim, type MotionLib } from "../../src/core/motionLib";
import { applyPose } from "../../src/core/anim";
import { addBaseChar, type BaseCharData } from "../../src/modes/baseChars";
import { addStickPerson } from "../../src/core/stickPerson";
import { engine, HUMAN_STARTS, CREATURE_STARTS, randomHuman, type FaceParams } from "../../src/core/faceCreator";
import { fcHeadOf } from "../../src/core/faceCreator/toScene";
import type { Id, Scene, SceneNode } from "../../src/core/types";
import MAX from "../../src/data/chars/max.json";
import MIA from "../../src/data/chars/mia.json";
import LIB from "../../src/data/stickrigLib.json";

type C = { scene: Scene; id: Id }; let max: C, mia: C, svg: C;
beforeAll(() => { const e = () => ({ ...emptyScene(), anim: newAnim() }); max = addBaseChar(e(), MAX as unknown as BaseCharData, 500, 800); mia = addBaseChar(e(), MIA as unknown as BaseCharData, 0, 0); svg = addStickPerson(e(), 400, 800, 300); });
const kids = (s: Scene, id: Id) => (s.nodes[id] as SceneNode & { children: Id[] }).children;
const slots = PART_SLOTS.map((q) => q.id);
// nothing in the character points at a node that is gone
const sound = (s: Scene, id: Id) => {
  const r = rigOf(s.nodes[id])!, own = new Set(subtree(s, id, [])), k = kids(s, id);
  expect(new Set(k).size).toBe(k.length); for (const p of r.parts) { expect(k).toContain(p.node); expect(r.bones.some((b) => b.id === p.bone)).toBe(true); for (const b of p.skin?.bones ?? []) expect(r.bones.some((q) => q.id === b)).toBe(true); }
  for (const l of Object.values(r.order ?? {})) { expect(new Set(l).size).toBe(l!.length); for (const q of l!) expect(own.has(q)).toBe(true); }
  for (const key of ["bh", "sprite", "a360", "flip", "shape"] as const) for (const q of Object.keys(r[key] ?? {})) expect(own.has(q), key).toBe(true);
  if (r.h360) { expect(own.has(r.h360.frame)).toBe(true); for (const p of Object.values(r.h360.pts)) for (const q of Object.keys(p.xf ?? {})) expect(own.has(q)).toBe(true); }
  for (const q of own) { const m = (s.nodes[q].extra as { mask?: { id: Id } } | undefined)?.mask; if (m) expect(own.has(m.id)).toBe(true); }
};

describe("composer", () => {
  it.each(slots)("%s: Mia's part takes Max's place; bones and the other parts stay; no loose references", (slot) => {
    const out = swapParts(max.scene, max.id, mia.scene, mia.id, slot), r0 = rigOf(max.scene.nodes[max.id])!, r = rigOf(out.nodes[max.id])!;
    expect(r.bones).toEqual(r0.bones); sound(out, max.id); expect(slotParts(out, max.id, slot).length).toBe(slotParts(mia.scene, mia.id, slot).length);
    for (const p of slotParts(max.scene, max.id, slot)) expect(out.nodes[p.node]).toBeUndefined();
    for (const o of slots) if (o !== slot) expect(slotParts(out, max.id, o).map((p) => p.node)).toEqual(slotParts(max.scene, max.id, o).map((p) => p.node));
    expect(mia.scene.nodes[mia.id]).toBeDefined();
  });
  it("a part keeps its place on the bone in every view, sized by the bones (arm: shoulder at the shoulder, wrist at the wrist)", () => {
    const out = swapParts(max.scene, max.id, mia.scene, mia.id, "arms"), a = rigOf(atRest(mia.scene, mia.id).nodes[mia.id])!, b = rigOf(out.nodes[max.id])!, pa = slotParts(mia.scene, mia.id, "arms")[0], pb = slotParts(out, max.id, "arms").find((p) => p.bone === pa.bone)!;
    const len = (r: typeof a) => ["ua", "fa"].reduce((t, q) => t + Math.max(...SLOTS.map((v) => r.bones.find((x) => x.id === q + pa.bone.slice(-1))!.rest[v]!.len)), 0), k = len(b) / len(a);
    for (const [x, y] of [[0, 0], [30, -50], [-12, 80]]) { const p = affApply(pa.bind as Aff, x, y), q = affApply(pb.bind as Aff, x, y); expect(q[0]).toBeCloseTo(p[0] * k, 6); expect(q[1]).toBeCloseTo(p[1] * k, 6); }
  });
  it("long hair: behind the face from the front, over the back from behind; short hair on Mia leaves nothing in front of the face", () => {
    const out = swapParts(max.scene, max.id, mia.scene, mia.id, "head"), r = rigOf(out.nodes[max.id])!, id = (n: string) => kids(out, max.id).find((q) => out.nodes[q].name === n)!;
    for (const v of [0, 45]) expect(r.order![v as 0]!.indexOf(id("hair_back"))).toBeLessThan(r.order![v as 0]!.indexOf(id("body")));
    expect(r.order![180]!.indexOf(id("hair_back"))).toBeGreaterThan(r.order![180]!.indexOf(id("body")));
    const o2 = swapParts(mia.scene, mia.id, max.scene, max.id, "head"), r2 = rigOf(o2.nodes[mia.id])!, name = (q: Id) => o2.nodes[q].name; expect(r2.order![0]!.map(name)).not.toContain("hair_back"); expect(r2.order![0]!.map(name).indexOf("head")).toBeGreaterThan(r2.order![0]!.map(name).indexOf("body"));
    expect(r.fx && out.nodes[r.fx.frame]).toBeTruthy(); sound(o2, mia.id);
  });
  it("a library walk keeps playing: the same bone poses with the new legs, and finger keys move to the new hand", () => {
    const walk = (LIB as unknown as MotionLib).anims.find((a) => a.id === "walk")!, hand = slotParts(max.scene, max.id, "hands")[0].node; let s = applyLibAnim(max.scene, max.id, walk, { start: 0, loops: 1 }).scene;
    s = { ...s, anim: { ...s.anim!, tracks: { ...s.anim!.tracks, [max.id]: { ...s.anim!.tracks[max.id], [`rig.fc.${hand}.curl`]: [] } } } };
    const out = swapParts(swapParts(s, max.id, mia.scene, mia.id, "legs"), max.id, mia.scene, mia.id, "hands"), A = rigOf(applyPose(s, 6).nodes[max.id])!, B = rigOf(applyPose(out, 6).nodes[max.id])!;
    expect([...poseBones(B, 90)]).toEqual([...poseBones(A, 90)]);
    const keys = Object.keys(out.anim!.tracks[max.id]); expect(keys.some((k) => k.includes(hand))).toBe(false); expect(keys.some((k) => k === `rig.fc.${slotParts(out, max.id, "hands").find((p) => p.bone === slotParts(max.scene, max.id, "hands")[0].bone)!.node}.curl`)).toBe(true);
  });
  it("skin follows the character (and can be left alone); colours change on the whole part", () => {
    const a = skinOf(max.scene, max.id)!, b = skinOf(mia.scene, mia.id)!; expect(a).not.toBe(b);
    expect(slotColors(swapParts(max.scene, max.id, mia.scene, mia.id, "arms"), max.id, "arms")).toContain(a); expect(slotColors(swapParts(max.scene, max.id, mia.scene, mia.id, "arms", { skin: false }), max.id, "arms")).toContain(b);
    const c = slotColors(max.scene, max.id, "body")[0], re = recolorSlot(max.scene, max.id, "body", c, "#112233"); expect(slotColors(re, max.id, "body")[0]).toBe("#112233"); expect(slotColors(re, max.id, "body")).not.toContain(c);
    const lines = (q: Scene) => new Set(subtree(q, slotParts(q, max.id, "body")[0].node, []).map((x) => q.nodes[x]).flatMap((n) => (n.kind === "shape" && n.stroke ? [n.stroke.color] : []))); expect([...lines(re)]).not.toEqual([...lines(max.scene)]);
  });
  it("another kind of character (stick person): every slot both ways; legs with no hips piece keep this character's hips", () => {
    for (const slot of slots) { const x = swapParts(max.scene, max.id, svg.scene, svg.id, slot), y = swapParts(svg.scene, svg.id, max.scene, max.id, slot); sound(x, max.id); sound(y, svg.id); for (const v of SLOTS) applyRigs(setRig(x, max.id, (r) => ({ ...r, view: v }))); }
    const x = swapParts(max.scene, max.id, svg.scene, svg.id, "legs"); expect(slotParts(x, max.id, "legs").some((p) => p.bone === "hips")).toBe(true);
  });
  it("My parts: saved, read back as text and used = the same as swapping from the character", () => {
    for (const slot of ["head", "arms", "hands", "feet"] as PartSlot[]) {
      const p = parsePart(JSON.stringify(packPart(mia.scene, mia.id, slot, "x")))!; expect(p.slot).toBe(slot); expect(p.thumb).toContain("<path"); const o = openPart(p, emptyScene());
      const a = swapParts(max.scene, max.id, o.scene, o.id, slot), b = swapParts(max.scene, max.id, mia.scene, mia.id, slot); sound(a, max.id);
      const f = (s: Scene) => slotParts(s, max.id, slot).map((q) => [q.bone, q.bind.map((v) => +v.toFixed(4)), subtree(atRest(s, max.id), q.node, []).filter((x) => { const n = atRest(s, max.id).nodes[x]; return n.kind === "shape" && n.visible; }).length]); expect(f(a)).toEqual(f(b)); expect(slotColors(a, max.id, slot)).toEqual(slotColors(b, max.id, slot));
    }
    expect(parsePart("{}")).toBeNull();
  });
  // ---- faces: from the Face Creator
  const P = (i: number): FaceParams => ({ ...engine().defaults(), ...HUMAN_STARTS[i].p, kind: "human" }), vis = (s: Scene, q: Id) => s.nodes[q].visible, by = (s: Scene, id: Id, n: string) => kids(s, id).find((q) => s.nodes[q].name === n)!;
  const at = (s: Scene, id: Id, v: number) => applyRigs(setRig(s, id, (r) => ({ ...r, view: v })));
  it("a Face Creator face replaces the head: the face from the front, the back of the head from behind, long hair behind the body", () => {
    for (const c of [max, mia, svg]) { const s = putFace(c.scene, c.id, P(5)), id = c.id; sound(s, id); expect(faceOf(s, id)!.hairStyle).toBe(P(5).hairStyle); expect(fcHeadOf(s, id)).toBe(by(s, id, "head"));
      const NM = ["head", "hair_back", "head_side", "head_back34", "head_back"], seen = (v: number, look = 0) => { const q = at(look ? setRig(s, id, (r) => ({ ...r, vo: { ...(r.vo ?? {}), [r.bones.find((b) => b.role === "head")!.id]: look } })) : s, id, v); return NM.filter((n) => vis(q, by(q, id, n))).join(); };
      // a real side face and a 3/4 back between them (owner 2026-12-30: "the face is also just looking at front"), on both sides
      for (const v of [0, 45, 60, -45, -60]) expect(seen(v), `view ${v}`).toBe("head,hair_back"); for (const v of [75, 90, 105, -75, -90]) expect(seen(v), `view ${v}`).toBe("head_side");
      for (const v of [120, 135, 150, -135, 225]) expect(seen(v), `view ${v}`).toBe("head_back34"); for (const v of [165, 180, -170]) expect(seen(v), `view ${v}`).toBe("head_back");
      // a head that looks aside shows the drawing of ITS view, the body its own
      expect(seen(0, 80)).toBe("head_side"); expect(seen(45, -45)).toBe("head,hair_back"); expect(seen(90, 60)).toBe("head_back34"); expect(seen(-90, -60)).toBe("head_back34");
      const k = kids(s, id); expect(k.indexOf(by(s, id, "hair_back"))).toBe(0); }
  });
  it("another face in the same place and size, again and again; the body has the face's skin colour; expressions work", () => {
    let s = max.scene; const box = () => { const h = s.nodes[by(s, max.id, "head")], skin = subtree(s, h.id).map((q) => s.nodes[q]).find((n) => n.name === "Skin")!; return geomBox((skin as SceneNode & { geom: Parameters<typeof geomBox>[0] }).geom); }, ws: number[] = [];
    for (const i of [0, 2, 8, 12, 0]) { s = putFace(s, max.id, P(i)); sound(s, max.id); ws.push(box().x1 - box().x0); expect(slotColors(s, max.id, "hands")[0]).toBe(String(P(i).skin).toLowerCase()); expect(rigOf(s.nodes[max.id])!.fx).toBeTruthy(); }
    for (const w of ws) expect(w).toBeCloseTo(ws[0], 0); expect(kids(s, max.id).filter((q) => /head|hair/.test(s.nodes[q].name)).length).toBeLessThanOrEqual(5);
    expect(Object.values(rigOf(s.nodes[max.id])!.vt ?? {}).flatMap((o) => Object.keys(o)).every((q) => s.nodes[q])).toBe(true);
  });
  it("the side face blinks, looks and speaks with the front one, and points the way it goes on both sides", () => {
    const s = putFace(mia.scene, mia.id, P(1)), id = mia.id, r = rigOf(s.nodes[id])!, tw = r.fx!.twin!, eye = subtree(s, by(s, id, "head_side")).find((q) => s.nodes[q].name === "Eye L")!, front = Object.keys(tw).find((q) => tw[q][0] === eye)!; expect(s.nodes[front].name).toBe("Eye L");
    const T = (q: Scene) => JSON.stringify(subtree(q, by(q, id, "head_side")).map((n) => [q.nodes[n].t, (q.nodes[n] as { geom?: unknown }).geom, q.nodes[n].visible])), rest = T(at(s, id, 90));
    for (const k of ["eyeL.Blink", "mouth.Smile", "browL.Raise"]) { const list = r.fx!.exp[k.split(".")[0] as "eyeL"]; if (!list?.[k.split(".")[1]]) continue; expect(T(at(setRig(s, id, (q) => ({ ...q, fv: { [k]: 1 } })), id, 90)), k).not.toBe(rest); }
    const nose = (v: number) => { const q = at(s, id, v), h = by(q, id, "head_side"), W = (n: string) => { const g = subtree(q, h).find((c) => q.nodes[c].name === n)!, sh = subtree(q, g).map((c) => q.nodes[c]).find((c) => c.kind === "shape")! as SceneNode & { geom: Parameters<typeof geomBox>[0] }, b = geomBox(sh.geom), a = worldAff(q, sh); return affApply(a, (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2)[0]; }; return W("Eye L") - W("Face"); };
    expect(nose(90)).toBeGreaterThan(0); expect(nose(-90)).toBeLessThan(0);
  });
  it("a character made before the side views gets them, its pose and view stay", () => {
    const s = putFace(max.scene, max.id, P(3)), id = max.id, gone = [by(s, id, "head_side"), by(s, id, "head_back34")], old = setRig(deleteNodes(s, gone), id, (r) => ({ ...r, view: 90, pose: { ...r.pose, uaL: 20 }, fx: { ...r.fx!, twin: undefined }, parts: r.parts.filter((p) => !gone.includes(p.node)), order: r.order && Object.fromEntries(Object.entries(r.order).map(([v, l]) => [v, l!.filter((q) => !gone.includes(q))])) }));
    const t = sideHeadsToo(old); sound(t, id); expect(rigOf(t.nodes[id])!.view).toBe(90); expect(rigOf(t.nodes[id])!.pose.uaL).toBe(20); expect(vis(at(t, id, 90), by(t, id, "head_side"))).toBe(true); expect(vis(at(t, id, 90), by(t, id, "head"))).toBe(false); expect(sideHeadsToo(t)).toBe(t);
  });
  it("every start face and 20 random ones go on without an error, with finite drawings", () => {
    const all = [...HUMAN_STARTS.map((_, i) => P(i)), ...CREATURE_STARTS.map((q) => ({ ...engine().defaults(), ...q.p, kind: "creature" as const })), ...Array.from({ length: 20 }, () => randomHuman())];
    for (const p of all) { const s = putFace(mia.scene, mia.id, p); for (const q of subtree(s, mia.id)) { const n = s.nodes[q]; if (n.kind === "shape" && n.geom.type === "path") expect(n.geom.d).not.toMatch(/NaN|undefined|Infinity/); } }
  });
  it("a saved face, or a character with one, gives its face to a body of another size; clothes keep the face", () => {
    const a = putFace(mia.scene, mia.id, P(2)), p = parsePart(JSON.stringify(packPart(a, mia.id, "head", "f")))!, o = openPart(p, emptyScene()), s = swapParts(max.scene, max.id, o.scene, o.id, "head"); expect(faceOf(s, max.id)!.hairStyle).toBe("long"); sound(s, max.id);
    const h = by(s, max.id, "head"), t = swapParts(s, max.id, mia.scene, mia.id, "legs"); expect(by(t, max.id, "head")).toBe(h); sound(t, max.id); expect(slotColors(swapParts(s, max.id, mia.scene, mia.id, "hands"), max.id, "hands")[0]).toBe(skinOf(s, max.id));
  });
  it("the pose, the view and the motion it had stay when the face changes", () => {
    const s = setRig(max.scene, max.id, (r) => ({ ...r, view: 45, pose: { ...r.pose, uaL: 30 } })), q = putFace(s, max.id, P(3)), r = rigOf(q.nodes[max.id])!; expect(r.view).toBe(45); expect(r.pose.uaL).toBe(30); expect(r.bones).toEqual(rigOf(s.nodes[max.id])!.bones);
  });
  it("skin -> zombie -> ghost -> back is exact, the white collar and the clothes never change; gloves stay gloves", () => {
    const cr = (i: number): FaceParams => ({ ...engine().defaults(), ...CREATURE_STARTS[i].p, kind: "creature" }), cols = (s: Scene) => ["body", "arms", "hands", "legs", "feet"].map((q) => slotParts(s, max.id, q as PartSlot).map((p) => [rigOf(s.nodes[max.id])!.bh?.[p.node]?.col, ...subtree(s, p.node).map((x) => s.nodes[x]).filter((n) => !/^Sprite shape/.test(n.name)).map((n) => (n.kind === "shape" ? [(n.fill as { color?: string })?.color, n.stroke?.color] : 0))]));
    const a = putFace(max.scene, max.id, P(0)); let b = a; for (const i of [0, 3, 2, 5, 4]) { b = putFace(b, max.id, cr(i)); expect(slotColors(b, max.id, "hands")[0]).toBe(String(cr(i).skin).toLowerCase()); } expect(cols(putFace(b, max.id, P(0)))).toEqual(cols(a));
    const g = putFace(b, max.id, cr(3)), old = slotColors(max.scene, max.id, "legs"); expect(slotColors(g, max.id, "legs")).toEqual(old); expect(slotColors(g, max.id, "feet")).toEqual(slotColors(max.scene, max.id, "feet"));
    const h = swapParts(g, max.id, mia.scene, mia.id, "arms"); expect(slotColors(h, max.id, "arms")).toContain(String(cr(3).skin).toLowerCase()); expect(slotColors(swapParts(putFace(h, max.id, P(0)), max.id, mia.scene, mia.id, "body"), max.id, "body")).toContain(String(P(0).skin).toLowerCase());
    expect(isStick(svg.scene, svg.id)).toBe(true); expect(isStick(a, max.id)).toBe(false);
  });
});
