// the ready "Cartoon Animator keys" set (Keyboard shortcuts window): a mode's own action takes the key in that mode only
import { beforeEach, describe, expect, it } from "vitest";
import { applyKeySet, combosOf, CTA_KEYS, findAction, register, resetKeymap } from "../../src/ui/shortcuts";

const A = (id: string, scope: string, defaults: string[]) => register({ id, label: id, scope, defaults, run: () => {} });
describe("Cartoon Animator keys", () => {
  beforeEach(() => { resetKeymap(); A("xf.scale", "global", ["S"]); A("play", "global", ["K"]); A("mke.animate", "animate", ["Shift+K"]); A("part.replace.animate", "animate", ["Alt+S"]); A("tool.animate.spring", "animate", ["S2"]); A("frameAll", "global", ["Home"]); A("frameFirst", "global", []); A("frameLast", "global", []); A("backward", "global", ["Ctrl+["]); A("mclip.markIn.animate", "animate", []); });
  it("K, S in Animate open the editors; in the other modes they do what they did", () => {
    expect(applyKeySet(CTA_KEYS)).toBeGreaterThan(4);
    expect(findAction("K", "animate")?.id).toBe("mke.animate"); expect(findAction("K", "draw")?.id).toBe("play"); expect(findAction("S", "animate")?.id).toBe("part.replace.animate"); expect(findAction("S", "draw")?.id).toBe("xf.scale");
    expect(findAction("Ctrl+[", "animate")?.id).toBe("mclip.markIn.animate"); expect(findAction("Ctrl+[", "draw")?.id).toBe("backward");
    expect(findAction("Home", "animate")?.id).toBe("frameFirst"); expect(combosOf("frameAll")).toEqual([]); expect(findAction("End", "vfx")?.id).toBe("frameLast");
  });
  it("Reset all brings Tooner's own keys back; actions that do not exist are skipped", () => {
    applyKeySet({ ...CTA_KEYS, "no.such.action": ["Q"] }); resetKeymap(); expect(findAction("K", "animate")?.id).toBe("play"); expect(findAction("Shift+K", "animate")?.id).toBe("mke.animate"); expect(findAction("Home", "animate")?.id).toBe("frameAll"); expect(findAction("Q", "animate")).toBeUndefined();
  });
});
