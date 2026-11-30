// Round 8c: light setups from the owner's reference sheets (film stills, moods, times of day / weather)
import { describe, expect, it } from "vitest";
import { LIGHT_SETUPS, SETUP_GROUPS, applySetup } from "../../src/gen/lightsets";
import { emptyScene } from "../../src/core/doc";

const hex = /^#[0-9a-f]{6}$/i;
describe("reference light setups", () => {
  it("15 film looks, 12 moods, 8 times / weather, each a full look with valid colours", () => {
    const n = (g: string) => LIGHT_SETUPS.filter((q) => q.group === g).length;
    expect([n("film"), n("mood"), n("time")]).toEqual([15, 12, 8]);
    expect(SETUP_GROUPS.map((g) => g.id)).toEqual(["scene", "film", "mood", "time"]);
    expect(new Set(LIGHT_SETUPS.map((q) => q.id)).size).toBe(LIGHT_SETUPS.length);
    for (const q of LIGHT_SETUPS.filter((x) => x.group)) {
      expect(q.pal!.sky).toHaveLength(4); expect(q.pal!.mountains).toHaveLength(5); expect(q.pal!.cloud).toHaveLength(3);
      for (const c of [q.bg, q.pal!.tint, q.pal!.haze, ...q.pal!.sky, ...q.pal!.mountains, ...q.pal!.cloud, ...q.lights.map((l) => l.color)]) expect(c).toMatch(hex);
      expect(q.lights.filter((l) => l.type === "sun")).toHaveLength(1);
    }
    const moods = LIGHT_SETUPS.filter((q) => q.group === "mood").map((q) => q.label.split(" ")[0].toLowerCase());
    expect(moods).toEqual(["despair", "hope", "solitude", "sadness", "cheerful", "jolly", "tranquility", "epicness", "fury", "fear", "mysterious", "barren"]);
  });
  it("the colours follow the pictures: fury is red, the underwater cave teal, deep night near black", () => {
    const by = (id: string) => LIGHT_SETUPS.find((q) => q.id === id)!;
    const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
    const [r, g, b] = rgb(by("fury").pal!.sky[2]); expect(r).toBeGreaterThan(g * 3); expect(r).toBeGreaterThan(b * 3);
    const t = rgb(by("underwater-cave").pal!.sky[1]); expect(t[1]).toBeGreaterThan(t[0] * 2); expect(t[2]).toBeGreaterThan(t[0] * 2);
    expect(rgb(by("deep-night").bg).reduce((a, v) => a + v, 0)).toBeLessThan(60);
  });
  it("applying one sets the lights, background and look", () => {
    const s = applySetup(emptyScene(), LIGHT_SETUPS.find((q) => q.id === "desert-sunset")!);
    expect(s.frame.bg).toBe(LIGHT_SETUPS.find((q) => q.id === "desert-sunset")!.bg);
    expect(s.lights!.some((l) => l.type === "sun")).toBe(true); expect(s.look.rays.strength).toBeCloseTo(0.5);
  });
});
