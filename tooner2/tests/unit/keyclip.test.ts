// Round 7 phase 2: key copy / paste, Alt-drag duplicate, lights and FX layer settings as keyable timeline tracks
import { describe, expect, it } from "vitest";
import { emptyScene, makeShape } from "../../src/core/doc";
import { FXK, LITK, applyPose, autoKey, copyKeys, dupKeys, pasteKeys, readVal, setKey, writeVal } from "../../src/core/anim";
import { newLight } from "../../src/gen/lightsets";
import { insertFx, fxOf } from "../../src/core/layerfx";
import type { Scene } from "../../src/core/types";

const two = (): Scene => { const s = emptyScene(), a = makeShape({ type: "rect", w: 10, h: 10 }, 0, 0, "#ff0000", "A"), b = makeShape({ type: "rect", w: 10, h: 10 }, 0, 0, "#00ff00", "B"); return { ...s, nodes: { [a.id]: a, [b.id]: b }, root: [a.id, b.id] }; };
describe("key clipboard", () => {
  it("copies keys with their spacing and pastes them at the playhead (same layer or another one)", () => {
    let s = two(); const [a, b] = s.root;
    s = setKey(s, a, "t.x", 10, 100); s = setKey(s, a, "t.x", 20, 300); s = { ...s, anim: { ...s.anim!, tracks: { ...s.anim!.tracks, [a]: { "t.x": s.anim!.tracks[a]["t.x"].map((k) => k.f === 10 ? { ...k, o: "hold" as const } : k) } } } };
    const clip = copyKeys(s, [{ id: a, p: "t.x", f: 10 }, { id: a, p: "t.x", f: 20 }]);
    const r1 = pasteKeys(s, clip, 50); expect(r1.keys.map((k) => k.f)).toEqual([50, 60]);
    const ks = r1.scene.anim!.tracks[a]["t.x"]; expect(ks.map((k) => k.f)).toEqual([10, 20, 50, 60]); expect(ks[2].o).toBe("hold"); expect(ks[3].v).toBe(300);
    const r2 = pasteKeys(s, clip, 5, b); expect(r2.scene.anim!.tracks[b]["t.x"].map((k) => [k.f, k.v])).toEqual([[5, 100], [15, 300]]);
  });
  it("Alt-drag duplicates: originals stay, copies land df later", () => {
    let s = two(); const a = s.root[0]; s = setKey(s, a, "t.y", 0, 1); s = setKey(s, a, "t.y", 8, 2);
    const d = dupKeys(s, [{ id: a, p: "t.y", f: 0 }, { id: a, p: "t.y", f: 8 }], 30);
    expect(d.anim!.tracks[a]["t.y"].map((k) => k.f)).toEqual([0, 8, 30, 38]);
  });
});
describe("lights and FX layers on the timeline", () => {
  it("a light's settings are keyable and pose with the playhead; auto-key catches edits", () => {
    const L = newLight("point", 1920, 1080); let s: Scene = { ...emptyScene(), lights: [L] }; const id = LITK + L.id;
    expect(readVal(s, id, "aspect")).toBe(1);      // a default for settings the light does not store
    s = setKey(s, id, "intensity", 0, 0); s = setKey(s, id, "intensity", 20, 2); s = setKey(s, id, "color", 0, "#000000"); s = setKey(s, id, "color", 20, "#ffffff");
    const p = applyPose(s, 10); expect(p.lights![0].intensity).toBeCloseTo(1, 5); expect(p.lights![0].color).toBe("#808080");
    const ed = writeVal(s, id, "intensity", 1.5), k = autoKey(s, ed, 30); expect(k.anim!.tracks[id].intensity.map((q) => q.f)).toEqual([0, 20, 30]);
  });
  it("FX layer settings key and rebuild its shapes", () => {
    const r = insertFx(emptyScene(), "point", null), id = FXK + r.id; let s = r.scene;
    s = setKey(s, id, "p.radius", 0, 100); s = setKey(s, id, "p.radius", 10, 300);
    const p = applyPose(s, 5); expect(fxOf(p.nodes[r.id])!.p.radius).toBeCloseTo(200, 5);
    const kid = p.nodes[(p.nodes[r.id] as { children: string[] }).children[0]] as { geom: { rx: number } }; expect(kid.geom.rx).toBeCloseTo(200, 5);
  });
});
