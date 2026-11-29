// Lights fix: back to before setups / resets, new light options, area light
import { describe, expect, it } from "vitest";
import { emptyScene } from "../../src/core/doc";
import { LIGHT_SETUPS, applySetup, newLight, resetAll, resetLights, resetLook, restoreBase, withBase } from "../../src/gen/lightsets";
import { fromJSON, toJSON } from "../../src/core/serialize";
import { newDoc } from "../../src/core/doc";

describe("lights fix", () => {
  it("a setup remembers the scene before it; Back to before restores lights, look, background, palette", () => {
    const s0 = emptyScene(), s1 = applySetup(s0, LIGHT_SETUPS[0], false), s2 = applySetup(s1, LIGHT_SETUPS[1], false);
    expect(s1.frame.bg).not.toBe(s0.frame.bg); expect(s2.lookBase!.bg).toBe(s0.frame.bg);      // the FIRST state is kept across setups
    const r = restoreBase(s2);
    expect(r.frame.bg).toBe(s0.frame.bg); expect(r.lights ?? []).toEqual([]); expect(r.look).toEqual(s0.look); expect(r.lookBase).toBeUndefined();
  });
  it("resets: lights only, look effects only (kit kept), everything plain", () => {
    const s = applySetup(emptyScene(), LIGHT_SETUPS[0], false);
    expect(resetLights(s).lights).toEqual([]); expect(resetLights(s).look).toBe(s.look);
    const rl = resetLook(s); expect(rl.look.grade.tintAmount).toBe(0); expect(rl.look.bloom.strength).toBe(0); expect(rl.look.kit).toBe(s.look.kit);
    const ra = resetAll(s); expect(ra.lights).toEqual([]); expect(ra.frame.bg).toBe(emptyScene().frame.bg); expect(ra.lookBase).toBeUndefined();
  });
  it("withBase does not overwrite an existing snapshot; the snapshot is saved with the file", () => {
    const s = withBase(emptyScene()), t = withBase({ ...s, frame: { ...s.frame, bg: "#ff0000" } });
    expect(t.lookBase!.bg).toBe(emptyScene().frame.bg);
    expect(fromJSON(toJSON({ ...newDoc(), scene: t })).doc.scene.lookBase!.bg).toBe(emptyScene().frame.bg);
  });
  it("an area light has a size", () => { const L = newLight("area", 1920, 1080); expect(L.type).toBe("area"); expect(L.w! > 0 && L.h! > 0).toBe(true); });
});
