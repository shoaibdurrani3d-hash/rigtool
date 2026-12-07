// K1: My characters - a character saved (art + rig + views...) and placed again: new ids everywhere, the rig's parts follow,
// it stands where asked, poses work on it; the front-view picture; the JSON file round trip.
import { describe, expect, it } from "vitest";
import { emptyScene, subtree } from "../../src/core/doc";
import { newAnim } from "../../src/core/anim";
import { rigOf } from "../../src/core/rig";
import { attachRest } from "../../src/core/charImport";
import { importCharacter } from "../../src/modes/character";
import { autoFitPerson } from "../../src/ui/charEditor";
import { BASE_CHARACTER_SVG } from "../../src/data/baseCharacter";
import { applyLibPose, type MotionLib } from "../../src/core/motionLib";
import { boxOf, charEntry, packCharacter, parseSavedChar, placeCharacter } from "../../src/core/myChars";
import LIB from "../../src/data/stickrigLib.json";

const base = () => { const r = importCharacter({ ...emptyScene(), anim: newAnim() }, BASE_CHARACTER_SVG, "biped"); return { s: attachRest(autoFitPerson(r.scene, r.id!), r.id!).scene, id: r.id! }; };

describe("K1 My characters", () => {
  it("save -> place twice: new ids, the rig's parts are its own nodes, it stands on the point, poses work", () => {
    const { s, id } = base(), c = packCharacter(s, id, "Hoodie guy")!;
    expect(c.name).toBe("Hoodie guy"); expect(c.thumb.startsWith("<svg")).toBe(true); expect((c.thumb.match(/<path /g) ?? []).length).toBeGreaterThan(10);
    const c2 = parseSavedChar(JSON.stringify(c))!; expect(c2.id).toBe(c.id); expect(charEntry(c2).thumb).toBe(c.thumb);
    const s0 = { ...emptyScene(), anim: newAnim() }, a = placeCharacter(s0, c2, 500, 900), b = placeCharacter(a.scene, c2, 1200, 900), sc = b.scene;
    expect(a.id).not.toBe(b.id); expect(a.id).not.toBe(id); expect(sc.root).toEqual([a.id, b.id]);
    for (const q of [a.id, b.id]) {
      const r = rigOf(sc.nodes[q])!, own = new Set(subtree(sc, q, []));
      expect(r.parts.length).toBe(rigOf(s.nodes[id])!.parts.length); expect(r.parts.every((p) => own.has(p.node))).toBe(true);
    }
    const bb = boxOf(sc, b.id)!; expect(Math.abs((bb.x0 + bb.x1) / 2 - 1200)).toBeLessThan(2); expect(Math.abs(bb.y1 - 900)).toBeLessThan(2);
    const p = (LIB as unknown as MotionLib).poses.find((q) => q.id === "victory")!, s2 = applyLibPose(sc, b.id, p);
    expect(rigOf(s2.nodes[b.id])!.pose.uaR).not.toBe(0); expect(rigOf(s2.nodes[a.id])!.pose.uaR ?? 0).toBe(0);      // only that one moves
  });
  it("a file that is not a saved character is refused", () => { expect(parseSavedChar("{}")).toBeNull(); expect(parseSavedChar("nope")).toBeNull(); });
});
