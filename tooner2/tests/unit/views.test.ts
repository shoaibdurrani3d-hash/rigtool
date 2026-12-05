// V4 body views (TOONER2_FEATURE_PLAN.md section 9 "V4 plan"): per-part move / scale / turn / hide per view (turn x up / level / down),
// views not set blend from their neighbours, the left side uses the right mirrored, up / down by rig.pitch; applyRigs places the part.
import { describe, expect, it } from "vitest";
import { emptyScene } from "../../src/core/doc";
import { newAnim } from "../../src/core/anim";
import { applyRigs, getRigProp, rigOf, setRig, setRigProp } from "../../src/core/rig";
import { attachRest, partOrder } from "../../src/core/charImport";
import { importCharacter } from "../../src/modes/character";
import { SAMPLE_CHARACTER_SVG } from "../../src/data/sampleCharacter";
import { copyToNeighbours, mirrorView, offsetAt, setKeys, setOff } from "../../src/core/views";
import type { Scene } from "../../src/core/types";

const base = (): Scene => ({ ...emptyScene(), anim: { ...newAnim(), frames: 48 } });
const sample = () => { const r = importCharacter(base(), SAMPLE_CHARACTER_SVG, "biped"), s = attachRest(r.scene, r.id!).scene; return { s, id: r.id! }; };
const part = (s: Scene, id: string, nm: string) => partOrder(s, id).find((q) => s.nodes[q].name === nm)!;
describe("V4 body views", () => {
  it("blends: front-level is the base, a set view, its mirror on the left, in between", () => {
    const vt = setOff(undefined, "90:0", "arm", { x: 20, r: 10 });
    expect(offsetAt(undefined, "arm", 90).x).toBe(0);
    expect(offsetAt(vt, "arm", 90)).toMatchObject({ x: 20, r: 10 });
    expect(offsetAt(vt, "arm", 45).x).toBeCloseTo(10);      // half way from the front
    expect(offsetAt(vt, "arm", 270)).toMatchObject({ x: -20, r: -10 });      // left side: the right one mirrored
    expect(offsetAt(vt, "arm", 180).x).toBeCloseTo(0);      // between the two sides
    expect(offsetAt(vt, "leg", 90).x).toBe(0);      // other parts: nothing
    const own = setOff(vt, "270:0", "arm", { x: 5 }); expect(offsetAt(own, "arm", 270).x).toBe(5);      // the left side's own setting wins
  });
  it("up / down: their difference to level, by the pitch; hide", () => {
    let vt = setOff(undefined, "0:1", "head", { y: -10 }); vt = setOff(vt, "90:0", "head", { x: 8 });
    expect(offsetAt(vt, "head", 0, 0.5).y).toBeCloseTo(-5);
    expect(offsetAt(vt, "head", 90, 1)).toMatchObject({ x: 8, y: -10 });      // up row only set at the front: the same difference all round
    expect(offsetAt(vt, "head", 0, -1).y).toBe(0);      // down row not set
    vt = setOff(vt, "90:0", "arm", { h: 1 });
    expect(offsetAt(vt, "arm", 90).h).toBe(1); expect(offsetAt(vt, "arm", 0).h).toBe(0);
  });
  it("edits: reset clears, mirror and copy to neighbours, the blue dots", () => {
    let vt = setOff(undefined, "45:0", "arm", { x: 6, s: 1.2 });
    expect([...setKeys(vt)]).toEqual(["45:0"]);
    vt = mirrorView(vt, "45:0"); expect(vt["315:0"].arm).toMatchObject({ x: -6, s: 1.2 });
    vt = copyToNeighbours(vt, "45:0"); expect(vt["0:0"].arm.x).toBe(6); expect(vt["90:0"].arm.x).toBe(6);
    vt = setOff(vt, "45:0", "arm", { x: 0, s: 1 }); expect(vt["45:0"]).toBeUndefined();
  });
  it("applyRigs: the part moves in its view only, round its joint; hidden there; rig.pitch is keyable", () => {
    const { s, id } = sample(), arm = part(s, id, "arm_r"), t0 = s.nodes[arm].t;
    const s1 = setRig(s, id, (r) => ({ ...r, vt: setOff(setOff(undefined, "0:0", arm, { x: 30 }), "0:0", part(s, id, "hand_r"), { h: 1 }) }));
    expect(s1.nodes[arm].t.x).toBeCloseTo(t0.x + 30); expect(s1.nodes[arm].t.y).toBeCloseTo(t0.y);
    expect(s1.nodes[part(s, id, "hand_r")].visible).toBe(false);
    const s2 = setRig(s1, id, (r) => ({ ...r, vt: setOff(r.vt, "0:0", part(s, id, "hand_r"), { h: 0 }) }));
    expect(s2.nodes[part(s, id, "hand_r")].visible).toBe(true);
    const s3 = setRig(s1, id, (r) => ({ ...r, vt: setOff(r.vt, "0:0", arm, { x: 0, r: 90 }) })), rig = rigOf(s3.nodes[id])!;
    expect(Math.abs(s3.nodes[arm].t.rot - t0.rot)).toBeGreaterThan(1);      // turned round the shoulder
    void rig;
    const n2 = setRigProp(s1.nodes[id], "rig.pitch", 0.4); expect(getRigProp(n2, "rig.pitch")).toBe(0.4);
    expect(applyRigs({ ...s1, nodes: { ...s1.nodes, [id]: n2 } })).toBeTruthy();
  });
});
