import { describe, expect, it } from "vitest";
import { addPad, easeTo, lookNow, padsOf, press, release, setPad, type Pad } from "../../src/core/pads";
import { addStickPerson } from "../../src/core/stickPerson";
import { applyPose, getProp, setProp, valueAt } from "../../src/core/anim";
import { addNodes, emptyScene, makeShape, newDoc } from "../../src/core/doc";
import { fromJSON, toJSON } from "../../src/core/serialize";
import { audioOf } from "../../src/core/audio";
import { mclipsOf, mend, putMClips, type MClip } from "../../src/core/motionClips";
import type { Scene } from "../../src/core/types";

const man = () => { const r = addStickPerson(emptyScene(), 700, 900); return { s: { ...r.scene, anim: { fps: 24, frames: 120, tracks: {} } } as Scene, id: r.id }; };
const P = (p: Partial<Pad>): Pad => ({ id: "p", key: "1", n: "x", icon: "", mode: "stay", ease: 4, ...p }), at = (s: Scene, id: string, p: string, f: number) => Number(getProp(applyPose(s, f).nodes[id], p));
describe("puppet stage pads (E8)", () => {
  it("a key belongs to one pad; pads are saved in the file", () => { let s = addPad(addPad(emptyScene(), { n: "a", icon: "", mode: "stay", ease: 0, sfx: "pop" }), { n: "b", icon: "", mode: "stay", ease: 0, sfx: "ding" }); expect(padsOf(s).map((q) => q.key)).toEqual(["1", "2"]); s = setPad(s, padsOf(s)[1].id, { key: "1" }); expect(padsOf(s).map((q) => q.key)).toEqual(["", "1"]); const d = newDoc(); expect(padsOf(fromJSON(toJSON({ ...d, scene: s })).doc.scene)).toEqual(padsOf(s)); expect(setPad(setPad(s, padsOf(s)[0].id, null), padsOf(s)[1].id, null).pads).toBeUndefined(); });
  it("a pose kept as it is: eases in from what is there and stays; the frames before do not change", () => {
    const { s, id } = man(), posed = { ...s, nodes: { ...s.nodes, [id]: setProp(s.nodes[id], "rig.r.uaL", 70) } }, v = lookNow(posed, id, "pose"); expect(v["rig.r.uaL"]).toBe(70); expect(Object.keys(v).some((p) => p.endsWith(".head"))).toBe(false);
    const q = press(applyPose(s, 30), P({ char: id, vals: v, what: "pose" }), 30).scene; expect(at(q, id, "rig.r.uaL", 29)).toBe(0); expect(at(q, id, "rig.r.uaL", 32)).toBeGreaterThan(20); expect(at(q, id, "rig.r.uaL", 34)).toBe(70); expect(at(q, id, "rig.r.uaL", 100)).toBe(70);
    const h = press(applyPose(s, 30), P({ char: id, vals: v, what: "pose", mode: "hold" }), 30), b = release(applyPose(h.scene, 50), P({ char: id, vals: v, what: "pose", mode: "hold" }), 50, h.held); expect(at(b, id, "rig.r.uaL", 49)).toBeCloseTo(70); expect(at(b, id, "rig.r.uaL", 54)).toBe(0);
  });
  it("a second take over the first one: the held value ends where the new one begins", () => { const { s, id } = man(); let q = easeTo(s, id, 10, { "rig.r.uaL": 40 }, 4); q = easeTo(applyPose(q, 40), id, 40, { "rig.r.uaL": -20 }, 4); const K = q.anim!.tracks[id]["rig.r.uaL"]; expect(valueAt(K, 39)).toBe(40); expect(valueAt(K, 40)).toBe(40); expect(valueAt(K, 44)).toBe(-20); });
  it("shows and hides an object", () => { const n = makeShape({ type: "rect", w: 10, h: 10 }, 0, 0, "#fff", "Hat"), s0 = addNodes(emptyScene(), [n]), p = P({ show: n.id, mode: "switch", ease: 0 }), a = press(s0, p, 20); expect(at(a.scene, n.id, "opacity", 19)).toBe(1); expect(at(a.scene, n.id, "opacity", 20)).toBe(0); const b = press(applyPose(a.scene, 50), p, 50).scene; expect(at(b, n.id, "opacity", 49)).toBe(0); expect(at(b, n.id, "opacity", 50)).toBe(1); });
  it("a sound and a motion clip start at the press; the clip that played gives way; held = until it is let go", () => {
    const { s, id } = man(), c = (p: Partial<MClip>): MClip => ({ id: "m1", char: id, name: "Wave", at: 0, off: 0, len: 48, full: 48, keys: { "rig.r.uaL": [{ f: 0, v: 0 }, { f: 48, v: 90 }] }, src: { kind: "collect" }, ex: 1, ...p }); expect(audioOf(press(s, P({ sfx: "pop" }), 12).scene).clips[0]).toMatchObject({ at: 12, sfx: "pop" });
    const s1 = putMClips(s, [c({ loop: 3 })]), r = press(s1, P({ char: id, clip: c({}), mode: "hold", ease: 6 }), 30), L = mclipsOf(r.scene, id); expect(L.length).toBe(2); expect(mend(L[0])).toBe(144); expect(mend(mclipsOf(press(s1, P({ char: id, clip: c({}), ease: 6 }), 30).scene, id)[0])).toBe(36); expect(L[1].at).toBe(30); expect(mend(L[1])).toBeGreaterThan(500); const u = release(r.scene, P({ char: id, clip: c({}), mode: "hold", ease: 6 }), 75, r.held); expect(mend(mclipsOf(u, id)[1])).toBe(75);
  });
});
