import { describe, expect, it } from "vitest";
import { emptyScene, makeShape, addNodes } from "../../src/core/doc";
import { applyPose, autoKey, easeFrac, easeKeys, keyFrames, moveKeys, removeKeys, setKey, toggleTrack, valueAt, viewAt, type Key } from "../../src/core/anim";
import { fromJSON, toJSON } from "../../src/core/serialize";
import { newDoc } from "../../src/core/doc";

const scene = () => { const a = makeShape({ type: "rect", w: 10, h: 10 }, 100, 50, "#ff0000", "A"); return { s: addNodes(emptyScene(), [a]), id: a.id }; };
describe("Animation core (A1)", () => {
  it("linear, eased, hold and colour interpolation", () => {
    const K: Key[] = [{ f: 0, v: 0 }, { f: 10, v: 100 }];
    expect(valueAt(K, 5)).toBeCloseTo(50); expect(valueAt(K, -3)).toBe(0); expect(valueAt(K, 99)).toBe(100);
    const E: Key[] = [{ f: 0, v: 0, o: "ease" }, { f: 10, v: 100, i: "ease" }];
    expect(valueAt(E, 1) as number).toBeLessThan(5); expect(valueAt(E, 5) as number).toBeCloseTo(50, 0); expect(valueAt(E, 9) as number).toBeGreaterThan(95);
    expect(valueAt([{ f: 0, v: 0, o: "hold" }, { f: 10, v: 100 }], 9.9)).toBe(0);
    expect(valueAt([{ f: 0, v: "#000000" }, { f: 10, v: "#ffffff" }], 5)).toBe("#808080");
    expect(easeFrac({ f: 0, v: 0, o: "ease" }, { f: 1, v: 1 }, 0.5)).toBeLessThan(0.5);
  });
  it("stopwatch, auto-key, pose at a frame, undo-free re-pose", () => {
    let { s, id } = scene();
    s = toggleTrack(s, id, "t.x", 0); expect(s.anim!.tracks[id]["t.x"]).toEqual([{ f: 0, v: 100, i: "linear", o: "linear" }]);
    const moved = { ...s, nodes: { ...s.nodes, [id]: { ...s.nodes[id], t: { ...s.nodes[id].t, x: 300 } } } };
    s = autoKey(s, moved, 20); expect(s.anim!.tracks[id]["t.x"].map((k) => [k.f, k.v])).toEqual([[0, 100], [20, 300]]);
    expect(applyPose(s, 10).nodes[id].t.x).toBeCloseTo(200); expect(applyPose(s, 30).nodes[id].t.x).toBe(300);
    const op = { ...s, nodes: { ...s.nodes, [id]: { ...s.nodes[id], opacity: 0.5 } } };
    expect(autoKey(s, op, 5).anim!.tracks[id].opacity).toBeUndefined();      // not animated: a plain edit
    s = setKey(s, id, "fill", 0, "#ff0000"); s = setKey(s, id, "fill", 20, "#0000ff");
    const p = applyPose(s, 10).nodes[id]; expect(p.kind === "shape" && p.fill?.type === "solid" && p.fill.color).toBe("#800080");
    expect(keyFrames(s)).toEqual([0, 20]);
    s = toggleTrack(s, id, "t.x", 0); expect(s.anim!.tracks[id]["t.x"]).toBeUndefined();
  });
  it("move / delete / ease keys; in / out points and solo hide layers when drawing", () => {
    let { s, id } = scene();
    s = setKey(s, id, "t.y", 0, 0); s = setKey(s, id, "t.y", 10, 100);
    s = moveKeys(s, [{ id, p: "t.y", f: 10 }], 5); expect(s.anim!.tracks[id]["t.y"].map((k) => k.f)).toEqual([0, 15]);
    s = easeKeys(s, [{ id, p: "t.y", f: 0 }], "ease"); expect(s.anim!.tracks[id]["t.y"][0]).toMatchObject({ i: "ease", o: "ease" });
    s = removeKeys(s, [{ id, p: "t.y", f: 0 }]); expect(s.anim!.tracks[id]["t.y"].length).toBe(1);
    const b = makeShape({ type: "rect", w: 10, h: 10 }, 0, 0, "#00ff00", "B"); s = addNodes(s, [b]);
    s = { ...s, anim: { ...s.anim!, layers: { [id]: { inF: 10, outF: 20 } } } };
    expect(viewAt(s, 5).nodes[id].visible).toBe(false); expect(viewAt(s, 15).nodes[id].visible).toBe(true); expect(s.nodes[id].visible).toBe(true);
    s = { ...s, anim: { ...s.anim!, layers: { [b.id]: { solo: true } } } }; expect(viewAt(s, 0).nodes[id].visible).toBe(false); expect(viewAt(s, 0).nodes[b.id].visible).toBe(true);
  });
  it("keys are saved and opened with the file", () => {
    let { s, id } = scene(); s = setKey(s, id, "t.x", 0, 1); s = setKey(s, id, "t.x", 12, 9);
    const d = { ...newDoc(), scene: s }, back = fromJSON(toJSON(d)).doc.scene;
    expect(back.anim!.tracks[id]["t.x"].map((k) => k.v)).toEqual([1, 9]); expect(back.anim!.fps).toBe(24);
  });
});

describe("Motion record (A2)", () => {
  it("samples -> per-frame values -> keys every N frames or the fewest (smart); auto-orient; replaces keys in the recorded time", async () => {
    const { perFrame, keyFramesOf, writeMotion, mrec } = await import("../../src/ui/motionRecord");
    const samples = Array.from({ length: 50 }, (_, i) => ({ f: 10 + i * 0.5, x: 100 + i * 10, y: 200 }));      // frames 10..34.5, a straight line
    const P = perFrame(samples, 0); expect(P[0].f).toBe(10); expect(P[P.length - 1].f).toBe(34); expect(P[4].x).toBeCloseTo(180);
    expect(keyFramesOf(P, "every", 4, 0)).toEqual([10, 14, 18, 22, 26, 30, 34]);
    expect(keyFramesOf(P, "smart", 1, 2)).toEqual([10, 34]);      // a straight, even move: just the ends
    const curve = P.map((q, i) => ({ ...q, y: 200 + Math.sin(i / 3) * 60 }));
    expect(keyFramesOf(curve, "smart", 1, 2).length).toBeGreaterThan(4);
    let { s, id } = scene(); s = setKey(s, id, "t.x", 20, 999); s = setKey(s, id, "t.x", 60, 5);
    const out = writeMotion(s, id, curve, { ...mrec, keys: "every", every: 6, ease: "auto", orient: true }, 0);
    const kx = out.anim!.tracks[id]["t.x"]; expect(kx.some((k) => k.f === 20 && k.v === 999)).toBe(false); expect(kx.some((k) => k.f === 60)).toBe(true);      // the old key inside 10..34 replaced, the one after kept
    expect(kx[0]).toMatchObject({ f: 10, o: "ease" }); expect(out.anim!.tracks[id]["t.rot"].length).toBe(kx.length - 1);
    expect(Math.abs(out.anim!.tracks[id]["t.rot"][0].v as number)).toBeLessThan(0.01);
  });
});
