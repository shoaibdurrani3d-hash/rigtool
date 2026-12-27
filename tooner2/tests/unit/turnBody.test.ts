// 🔄 Body 360 (core/turnBody.ts): a part's change at an angle belongs to its bone, what hangs on it follows, a mirror goes to the twin
import { describe, expect, it } from "vitest";
import { emptyScene } from "../../src/core/doc";
import { rigOf, setRig } from "../../src/core/rig";
import { attachRest } from "../../src/core/charImport";
import { importCharacter } from "../../src/modes/character";
import { SAMPLE_CHARACTER_SVG } from "../../src/data/sampleCharacter";
import { averageBodyPoint, bodyAt, bodyFixOf, bodyParts, bodyPosed, bodyValue, boneOffset, mirrorBodyPoint, resetBodyPoint, setBodyOrder, setBodyXf, twinBone } from "../../src/core/turnBody";
import { offsetAff, offsetAt, setOff } from "../../src/core/views";
import type { Id, Scene } from "../../src/core/types";

const sample = () => { const r = importCharacter(emptyScene(), SAMPLE_CHARACTER_SVG, "biped"), s = attachRest(r.scene, r.id!).scene; return { s, id: r.id! }; };
const part = (s: Scene, id: Id, bone: string) => { const r = rigOf(s.nodes[id])!, p = r.parts.find((q) => q.bone === bone)!; return s.nodes[p.node]; };
const at = (s: Scene, id: Id, view: number) => setRig(s, id, (r) => ({ ...r, view, pose: {} }));

describe("Body 360", () => {
  it("a change belongs to its angle: full there, nothing at the angles beside it, part of it between", () => {
    const { s, id } = sample(), r = rigOf(s.nodes[id])!, arm = r.bones.find((b) => b.role === "upperArm" && b.side === "R")!, name = part(s, id, arm.id).name;
    const t = setBodyXf(s, id, "1:0", name, { x: 0.2, y: 0, r: 0, sx: 1, sy: 1 }), f = bodyFixOf(t, id);
    expect(f.vt?.["90:0"]?.[arm.id]?.x).toBe(20);
    expect(boneOffset(f, arm.id, 90).x).toBeCloseTo(20); expect(boneOffset(f, arm.id, 45).x).toBeCloseTo(0); expect(boneOffset(f, arm.id, 135).x).toBeCloseTo(0); expect(boneOffset(f, arm.id, 0).x).toBe(0);
    const mid = boneOffset(f, arm.id, 67.5).x; expect(mid).toBeGreaterThan(5); expect(mid).toBeLessThan(15);
    expect(bodyValue(t, id, name, 1).x).toBeCloseTo(0.2);
    const d = (v: number) => part(at(t, id, v), id, arm.id).t.x - part(at(s, id, v), id, arm.id).t.x;
    expect(Math.abs(d(90))).toBeGreaterThan(10); expect(Math.abs(d(0))).toBeLessThan(1e-6); expect(Math.abs(d(45))).toBeLessThan(1e-6);
  });
  it("what hangs on the bone follows the move and the turn, the body does not; a size is not passed on", () => {
    const { s, id } = sample(), r = rigOf(s.nodes[id])!, arm = r.bones.find((b) => b.role === "upperArm" && b.side === "R")!, hand = r.bones.find((b) => b.role === "hand" && b.side === "R")!, chest = r.bones.find((b) => b.role === "spine" || b.role === "chest")!;
    const t = setBodyXf(s, id, "1:0", part(s, id, arm.id).name, { x: 0.3, y: 0.1, r: 25, sx: 1, sy: 1.4 });
    const a = at(t, id, 90), b = at(s, id, 90), h1 = part(a, id, hand.id).t, h0 = part(b, id, hand.id).t, c1 = part(a, id, chest.id).t, c0 = part(b, id, chest.id).t;
    expect(Math.hypot(h1.x - h0.x, h1.y - h0.y)).toBeGreaterThan(20); expect(Math.abs((((h1.rot - h0.rot) % 360) + 540) % 360 - 180 - 25)).toBeLessThan(0.01);
    expect(Math.abs(Math.hypot(h1.sx, 0) - Math.hypot(h0.sx, 0))).toBeLessThan(1e-6); expect(Math.abs(h1.sy - h0.sy)).toBeLessThan(1e-6);
    expect(Math.hypot(c1.x - c0.x, c1.y - c0.y)).toBeLessThan(1e-6);
  });
  it("mirror gives the change to the twin bone on the mirror turn, the other way round; reset takes it off", () => {
    const { s, id } = sample(), r = rigOf(s.nodes[id])!, arm = r.bones.find((b) => b.role === "upperArm" && b.side === "R")!, twin = twinBone(r.bones, arm.id); expect(twin).not.toBe(arm.id); expect(r.bones.find((b) => b.id === twin)!.side).toBe("L");
    const name = part(s, id, arm.id).name, t = mirrorBodyPoint(setBodyXf(s, id, "1:0", name, { x: 0.2, y: 0.05, r: 10, sx: 1, sy: 1 }), id, "1:0"), f = bodyFixOf(t, id);
    expect(f.vt?.["270:0"]?.[twin]).toEqual({ x: -20, y: 5, r: -10, s: 1, sy: 1 }); expect(f.vt?.["270:0"]?.[arm.id]).toBeUndefined();
    const u = resetBodyPoint(resetBodyPoint(t, id, "1:0"), id, "-1:0"); expect(rigOf(u.nodes[id])!.bfix).toBeUndefined();
  });
  it("hide and order are per part, at that angle only; average is half way between the angles beside it", () => {
    const { s, id } = sample(), parts = bodyParts(s, id), n = parts[2].name;
    const t = setBodyXf(s, id, "0.5:0", n, { x: 0, y: 0, r: 0, sx: 1, sy: 1, h: 1 }); expect(bodyFixOf(t, id).hide?.["45:0"]).toEqual([n]);
    expect(bodyAt(bodyPosed(t, id, 0.5, 0), id).hide[n]).toBe(true); expect(bodyAt(bodyPosed(t, id, 1, 0), id).hide[n]).toBeFalsy();
    const o0 = bodyAt(bodyPosed(s, id, 1, 0), id).order, o1 = [...o0]; o1.push(o1.shift()!); const w = setBodyOrder(s, id, "1:0", o1);
    expect(bodyAt(bodyPosed(w, id, 1, 0), id).order[o1.length - 1]).toBe(o0[0]); expect(bodyAt(bodyPosed(w, id, 0, 0), id).order).toEqual(bodyAt(bodyPosed(s, id, 0, 0), id).order);
    const r = rigOf(s.nodes[id])!, arm = r.bones.find((b) => b.role === "upperArm" && b.side === "R")!, an = part(s, id, arm.id).name;
    const v = averageBodyPoint(setBodyXf(setBodyXf(s, id, "0.5:0", an, { x: 0.1, y: 0, r: 0, sx: 1, sy: 1 }), id, "1.5:0", an, { x: 0.3, y: 0, r: 0, sx: 1, sy: 1 }), id, "1:0");
    expect(bodyFixOf(v, id).vt?.["90:0"]?.[arm.id]?.x).toBe(20);
  });
  it("views.ts: a part's height can be sized on its own (sy), old settings read as before", () => {
    const vt = setOff(undefined, "90:0", "p", { s: 1.2 }); expect(offsetAt(vt, "p", 90).sy).toBeCloseTo(1.2);
    const v2 = setOff(undefined, "90:0", "p", { s: 1, sy: 1.5 }), o = offsetAt(v2, "p", 90); expect(o.s).toBe(1); expect(o.sy).toBe(1.5);
    const m = offsetAff(o, 10, 20); expect(m[0]).toBeCloseTo(1); expect(m[3]).toBeCloseTo(1.5); expect(m[5]).toBeCloseTo(20 - 30);
  });
});
