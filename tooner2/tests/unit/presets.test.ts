// K5: one preset format for brushes, light setups, FFD, poses, animations - make / read back (one, a list, a bundle), wrong files refused,
// the lists kept before K5 moved in.
import { describe, expect, it } from "vitest";
import { fileNameOf, fromLegacy, makePreset, parsePresets, USER_CAT } from "../../src/core/presets";

describe("K5 presets", () => {
  it("make -> JSON -> back; a list and a { presets } bundle read too; other kinds / junk refused", () => {
    const a = makePreset("brush", " Ink ", { size: 8 }), b = makePreset("light", "Dusk", { lights: [] });
    expect(a.name).toBe("Ink"); expect(a.format).toBe("tooner2-preset"); expect(a.version).toBe(1);
    expect(parsePresets(JSON.stringify(a))).toEqual([a]);
    expect(parsePresets(JSON.stringify([a, b]), "brush")).toEqual([a]);
    expect(parsePresets(JSON.stringify({ presets: [a, b] })).length).toBe(2);
    expect(parsePresets("{}")).toEqual([]); expect(parsePresets("not json")).toEqual([]); expect(parsePresets(JSON.stringify({ format: "x", kind: "brush", id: "1", data: 1 }))).toEqual([]);
    expect(fileNameOf(a)).toBe("Ink (brush).t2preset.json");
  });
  it("the old lists move in: brush presets {name, s}, my light setups, my poses (category -> User Created)", () => {
    const br = fromLegacy("brush", [{ name: "Old", s: { size: 3 } }]); expect(br[0].name).toBe("Old"); expect(br[0].data).toEqual({ size: 3 });
    const li = fromLegacy("light", [{ id: "my-1", label: "Night", lights: [] }]); expect(li[0].id).toBe("my-1"); expect(li[0].name).toBe("Night");
    const po = fromLegacy("pose", [{ id: "my_1", n: "Wave", cat: "Mine", native: { pose: {}, fw: {}, root: { x: 0, y: 0 } } }]); expect(po[0].name).toBe("Wave"); expect((po[0].data as { cat: string }).cat).toBe(USER_CAT);
    expect(fromLegacy("ffd", "nope")).toEqual([]);
  });
});
