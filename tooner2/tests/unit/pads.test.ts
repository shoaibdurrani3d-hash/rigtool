import { describe, expect, it } from "vitest";
import { ELASTIC } from "../../src/core/objAnims";
import { addPad, idleAll, replay, easeTo, lookNow, padsOf, press, release, setPad, type Pad } from "../../src/core/pads";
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
  it("several pads may sit on one key; pads are saved in the file", () => { let s = addPad(addPad(emptyScene(), { n: "a", icon: "", mode: "stay", ease: 0, sfx: "pop" }), { n: "b", icon: "", mode: "stay", ease: 0, sfx: "ding" }); expect(padsOf(s).map((q) => q.key)).toEqual(["1", "2"]); s = setPad(s, padsOf(s)[1].id, { key: "1" }); expect(padsOf(s).map((q) => q.key)).toEqual(["1", "1"]); const d = newDoc(); expect(padsOf(fromJSON(toJSON({ ...d, scene: s })).doc.scene)).toEqual(padsOf(s)); expect(setPad(setPad(s, padsOf(s)[0].id, null), padsOf(s)[1].id, null).pads).toBeUndefined(); });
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
  it("an object: an elastic motion plays from the press, the frames before stay; held = again and again, then back; its next press backward", () => {
    const n = makeShape({ type: "rect", w: 10, h: 10 }, 0, 0, "#fff", "Box"), s0 = { ...addNodes(emptyScene(), [n]), anim: { fps: 24, frames: 200, tracks: {} } } as Scene, pop = ELASTIC.find((q) => q.id === "el_fadein")!, pulse = ELASTIC.find((q) => q.id === "el_pulse")!;
    const a = press(s0, P({ obj: n.id, oa: pop }), 30).scene; expect([at(a, n.id, "opacity", 10), at(a, n.id, "opacity", 29), at(a, n.id, "opacity", 30), at(a, n.id, "opacity", 46), at(a, n.id, "opacity", 90)]).toEqual([1, 1, 0, 1, 1]);
    const r = press(s0, P({ obj: n.id, oa: pop }), 30, true).scene; expect(at(r, n.id, "opacity", 30)).toBe(1); expect(at(r, n.id, "opacity", 46)).toBe(0);
    const p = P({ obj: n.id, oa: pulse, mode: "hold", ease: 4 }), h = press(s0, p, 10); expect(at(h.scene, n.id, "t.sx", 16)).toBeCloseTo(1.12); expect(at(h.scene, n.id, "t.sx", 100)).toBeCloseTo(1.12, 1); const b = release(applyPose(h.scene, 40), p, 40, h.held); expect(at(b, n.id, "t.sx", 16)).toBeCloseTo(1.12); expect(at(b, n.id, "t.sx", 60)).toBe(1); expect(at(press(s0, { ...p, speed: 2 }, 10).scene, n.id, "t.sx", 13)).toBeCloseTo(1.12);
  });
  it("flip and fade: a key at the press, back when let go", () => {
    const n = makeShape({ type: "rect", w: 10, h: 10 }, 0, 0, "#fff", "Box"), s0 = addNodes(emptyScene(), [n]), f = P({ obj: n.id, flip: "x", mode: "switch", ease: 0 }), a = press(s0, f, 20); expect([at(a.scene, n.id, "t.sx", 19), at(a.scene, n.id, "t.sx", 20)]).toEqual([1, -1]); expect(at(release(applyPose(a.scene, 40), f, 40, a.held), n.id, "t.sx", 41)).toBe(1);
    const o = P({ obj: n.id, op: 0.2, turn: 1, ease: 10 }), b = press(s0, o, 20).scene; expect(at(b, n.id, "opacity", 20)).toBe(1); expect(at(b, n.id, "opacity", 30)).toBeCloseTo(0.2); expect(at(press(applyPose(b, 50), o, 50, true).scene, n.id, "opacity", 60)).toBe(1);
  });
  it("💤 idle: it plays under the take, another motion comes over it and it goes on after; a pilot take keeps the presses at their frames", () => {
    const { s, id } = man(), c = (nm: string, v: number, len: number): MClip => ({ id: "m" + nm, char: id, name: nm, at: 0, off: 0, len, full: len, keys: { "rig.r.uaL": [{ f: 0, v }, { f: len, v }] }, src: { kind: "collect" }, ex: 1 });
    let q = addPad(addPad(s, { n: "Idle", icon: "", mode: "stay", ease: 0, char: id, clip: c("Idle", 10, 24), idle: 1 }), { n: "Wave", icon: "", mode: "stay", ease: 4, char: id, clip: c("Wave", 80, 20) }); q = idleAll(q, 0, 100); expect(at(q, id, "rig.r.uaL", 90)).toBeCloseTo(10);
    const w = padsOf(q)[1], r = replay(q, [{ p: w, f: 30, down: true }]); expect(at(r, id, "rig.r.uaL", 20)).toBeCloseTo(10); expect(at(r, id, "rig.r.uaL", 40)).toBeCloseTo(80); expect(at(r, id, "rig.r.uaL", 70)).toBeCloseTo(10); expect(mclipsOf(r, id).length).toBe(2);
    const h = { ...w, mode: "hold" as const }, z = replay(q, [{ p: h, f: 30, down: true }, { p: h, f: 60, down: false }]); expect(at(z, id, "rig.r.uaL", 50)).toBeCloseTo(80); expect(at(z, id, "rig.r.uaL", 75)).toBeCloseTo(10);
  });
  it("a pad's motion pressed in a pilot take: he keeps his place, the motion is seen, and after it the take goes on", () => {
    const { s, id } = man(), x0 = s.nodes[id].t.x, wave: MClip = { id: "w", char: id, name: "Wave", at: 0, off: 0, len: 24, full: 24, keys: { "rig.r.uaL": [{ f: 0, v: 80 }, { f: 24, v: 80 }], "t.x": [{ f: 0, v: 0 }], "rig.view": [{ f: 0, v: 0 }] }, t0: { x: x0, y: s.nodes[id].t.y, sx: 1, sy: 1 }, src: { kind: "collect" }, ex: 1 };
    const tk: MClip = { ...wave, id: "tk", name: "Puppet", len: 80, full: 80, tk: 1, ex: undefined, keys: { "rig.r.uaL": [{ f: 0, v: 5 }, { f: 80, v: 5 }] } }; let q = putMClips(s, [tk]); q = { ...q, anim: { ...q.anim!, tracks: { [id]: { "t.x": [{ f: 0, v: x0 }, { f: 80, v: x0 + 800 }], "rig.view": [{ f: 0, v: 90 }, { f: 80, v: 90 }] } } } };
    const r = replay(q, [{ p: P({ char: id, clip: wave }), f: 20, down: true }]); for (const f of [10, 25, 32, 50, 70]) expect(at(r, id, "t.x", f)).toBeCloseTo(at(q, id, "t.x", f), 3); expect(at(r, id, "rig.r.uaL", 32)).toBeCloseTo(80, 0); expect(at(r, id, "rig.view", 32)).toBeCloseTo(0, 0); expect(at(r, id, "rig.view", 60)).toBeCloseTo(90); expect(at(r, id, "rig.r.uaL", 60)).toBeCloseTo(5);
  });
});
