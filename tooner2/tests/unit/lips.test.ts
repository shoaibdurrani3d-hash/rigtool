// F5: the Lips track (rig.lip hold keys = mouth shapes), lips from a list / from text, the newer keys win, Sprite Mode = the mouth's own
// drawing, Smooth Mode = a mix of smooth expressions, a moved voice clip carries its lips
import { describe, expect, it } from "vitest";
import { emptyScene } from "../../src/core/doc";
import { applyPose, newAnim } from "../../src/core/anim";
import { applyRigs, rigKeyProps, rigOf } from "../../src/core/rig";
import { autoAttachByNames } from "../../src/core/charImport";
import { importCharacter } from "../../src/modes/character";
import { ensureFx, fxOf, setMode } from "../../src/core/faceSetup";
import { clearLips, keyLip, linkVoice, lipAt, lipKeys, LIPS, lipsFromNames, shiftLips, textToVisemes, voiceOf, withLip } from "../../src/core/lips";
import type { Scene } from "../../src/core/types";

const SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 400">
  <g id="head"><g id="face"><circle cx="100" cy="50" r="40"/></g>
    <g id="eye_l"><ellipse cx="85" cy="45" rx="7" ry="5"/></g><g id="eye_r"><ellipse cx="115" cy="45" rx="7" ry="5"/></g>
    <g id="nose"><circle cx="100" cy="55" r="3"/></g><g id="mouth"><g id="Smile"><rect x="90" y="69" width="20" height="3"/></g><g id="AEI"><ellipse cx="100" cy="70" rx="9" ry="5"/></g><g id="O"><circle cx="100" cy="70" r="5"/></g><g id="BMP"><rect x="90" y="69" width="20" height="2"/></g></g></g>
  <g id="torso"><rect x="70" y="100" width="60" height="120"/></g><g id="leg_l"><rect x="72" y="220" width="20" height="170"/></g><g id="leg_r"><rect x="108" y="220" width="20" height="170"/></g></svg>`;
const make = () => { const r = importCharacter({ ...emptyScene(), anim: { ...newAnim(), frames: 96 } } as Scene, SVG, "biped"); let s = autoAttachByNames(r.scene, r.id!).scene; s = ensureFx(applyRigs(s), r.id!).scene; return { s: applyRigs(s), id: r.id! }; };
const N = (s: Scene, nm: string) => Object.values(s.nodes).find((n) => n.name === nm)!;
const shown = (s: Scene, nm: string) => s.nodes[N(s, nm).id].visible !== false;

describe("F5 lips", () => {
  it("text -> mouth shapes: digraphs, vowels longer, spaces close the lips", () => {
    const v = textToVisemes("hello world", 2);
    expect(v).toContain("L"); expect(v).toContain("O"); expect(v).toContain("BMP"); expect(v.every((q) => LIPS.includes(q))).toBe(true);
    expect(textToVisemes("she", 3).slice(0, 3)).toEqual(["CHJSH", "CHJSH", "CHJSH"]);
  });
  it("lips from a list: a key where the shape changes, rest after; the newer keys replace the old ones in their range", () => {
    const { s, id } = make();
    let s1 = keyLip(s, id, 12, LIPS.indexOf("O")); s1 = lipsFromNames(s1, id, ["AEI", "AEI", "BMP", "BMP", "O"], 10);
    expect(lipKeys(s1, id).map((k) => [k.f, LIPS[k.v as number]])).toEqual([[10, "AEI"], [12, "BMP"], [14, "O"], [15, "None"]]);
    expect(lipKeys(s1, id).every((k) => k.o === "hold")).toBe(true); expect(lipAt(s1, id, 13)).toBe(LIPS.indexOf("BMP"));
    expect(rigKeyProps(rigOf(s1.nodes[id])!)).toContain("rig.lip");
    expect(lipKeys(clearLips(s1, id, 11, 20), id).map((k) => k.f)).toEqual([10]);
  });
  it("Sprite Mode: the Lips key shows the mouth's own drawing (over a held smile) and the drawing as drawn at rest", () => {
    const { s, id } = make(); expect(fxOf(s, id)!.mode.mouth).toBe("sprite");
    let s1 = keyLip(keyLip(s, id, 0, LIPS.indexOf("O")), id, 6, 0); s1 = { ...s1, nodes: { ...s1.nodes, [id]: { ...s1.nodes[id], extra: { ...(s1.nodes[id].extra as object), rig: { ...rigOf(s1.nodes[id])!, fv: { "mouth.Smile Open": 1 } } } as never } } };
    const a = applyPose(s1, 2); expect(shown(a, "O")).toBe(true); expect(shown(a, "AEI")).toBe(false);
    const b = applyPose(s1, 8); expect(shown(b, "O")).toBe(false);
  });
  it("Smooth Mode: a shape = a mix of the smooth mouth expressions (U = Pucker, AEI = Open)", () => {
    const { s, id } = make(), fx = fxOf(setMode(s, id, "mouth", "smooth"), id)!;
    expect(withLip(fx, {}, LIPS.indexOf("U"))).toEqual({ "mouth.Pucker": 1 }); expect(withLip(fx, { "mouth.Open": 0.1 }, LIPS.indexOf("AEI"))["mouth.Open"]).toBeCloseTo(0.9);
    expect(withLip(fx, { x: 1 }, 0)).toEqual({ x: 1 });
  });
  it("a voice clip moved by 5 frames carries the lips inside its range (and the link moves)", () => {
    const { s, id } = make(); let s1 = lipsFromNames(s, id, ["AEI", "AEI", "O", "O"], 20); s1 = keyLip(s1, id, 60, LIPS.indexOf("BMP")); s1 = linkVoice(s1, id, { clip: "c1", at: 20, len: 4 });
    s1 = shiftLips(s1, "c1", 5); expect(lipKeys(s1, id).map((k) => k.f)).toEqual([25, 27, 29, 60]); expect(voiceOf(s1, id)).toEqual({ clip: "c1", at: 25, len: 4 });
    expect(shiftLips(s1, "other", 5)).toBe(s1);
  });
});
