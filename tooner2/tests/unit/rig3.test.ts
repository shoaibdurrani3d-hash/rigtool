// Posing rework step 2: two angles per bone (side to side + forward / back), the mirror twin (turning past the back / front never swaps
// the sides), front-view knees bending forward, edits split by the view.
import { describe, expect, it } from "vitest";
import { emptyScene } from "../../src/core/doc";
import { addStickPerson } from "../../src/core/stickPerson";
import { boneAngle, boneTip, moveRoot, pinPoint, poseBones, restAt, rigOf, setRig, solveIK2, turnBone, twinRig, viewRig, withPins, type Rig } from "../../src/core/rig";
import type { Scene } from "../../src/core/types";

const make = () => addStickPerson(emptyScene(), 960, 900, 300);
const rig = (s: Scene, id: string) => rigOf(s.nodes[id])!;
const len = (r: Rig, id: string, a: number) => restAt(r.bones.find((b) => b.id === id)!, a).len;
// where a bone's tip is drawn at view v (character space, the mirror applied)
function tipAt(r0: Rig, id: string, v: number): [number, number] {
  const r = { ...r0, view: v }, vr = viewRig(r), a = v % 360 > 180 ? 360 - (v % 360) : v % 360, mir = v % 360 > 180, M = poseBones(withPins(vr, a), a);
  const cp = vr === r ? id : id.endsWith("R") ? id.slice(0, -1) + "L" : id.endsWith("L") ? id.slice(0, -1) + "R" : id;
  const [x, y] = boneTip(M.get(cp)!, len(r, cp, a)); return [mir ? -x : x, y];
}

describe("two angles per bone", () => {
  it("a forward swing turns the limb from the side; from the front it is its true 3D projection (shorter, the lean shows more)", () => {
    const { scene, id } = make(), r = { ...rig(scene, id), fw: { uaR: 60 } }, r0 = rig(scene, id);
    const side = poseBones({ ...r, view: 90 }, 90).get("uaR")!, side0 = poseBones({ ...r0, view: 90 }, 90).get("uaR")!;
    expect(boneAngle(side) - boneAngle(side0)).toBeCloseTo(-60, 3);      // hangs down, swings toward +x (the front from the side)
    const f = poseBones(r, 0).get("uaR")!, f0 = poseBones(r0, 0).get("uaR")!, rho = (boneAngle(f0) * Math.PI) / 180, c60 = Math.cos(Math.PI / 3);
    // V5.1 true 3D: the rest direction (cos rho, sin rho, 0) swung 60 deg toward the front -> (cos rho, sin rho cos 60, ...) seen from the front
    expect(boneAngle(f)).toBeCloseTo((Math.atan2(Math.sin(rho) * c60, Math.cos(rho)) * 180) / Math.PI, 3);
    expect(Math.hypot(f[0], f[1])).toBeCloseTo(Math.hypot(Math.cos(rho), Math.sin(rho) * c60), 3);      // shorter: 0.5 for a bone hanging straight down
  });
  it("posing in a view edits the angle that view shows (exact)", () => {
    const { scene, id } = make(), r = rig(scene, id);
    for (const a of [0, 45, 90, 135, 180]) {
      const m0 = poseBones(r, a).get("thL")!, r2 = turnBone(r, "thL", 25, a), m1 = poseBones(r2, a).get("thL")!;
      expect(boneAngle(m1) - boneAngle(m0)).toBeCloseTo(25, 3);
    }
    expect(turnBone(r, "thL", 25, 90).fw?.thL).toBeCloseTo(-25, 6);      // from the side: all forward / back (a down bone: turning clockwise = back)
    expect(turnBone(r, "thL", 25, 0).pose.thL).toBeCloseTo(25, 6);
  });
  it("the twin is its own inverse and exchanges left and right", () => {
    const { scene, id } = make(), r = { ...rig(scene, id), pose: { uaR: 40, faL: -10 }, fw: { thR: 30 }, root: { x: 5, y: 2 }, pins: { ftL: { x: 12, y: 0 } } };
    const t = twinRig(r);
    expect(t.pose.uaL).toBe(-40); expect(t.fw!.thL).toBe(30); expect(t.root).toEqual({ x: -5, y: 2 }); expect(t.pins!.ftR).toEqual({ x: -12, y: 0 });
    const tt = twinRig(t); expect(tt.pose.uaR).toBe(40); expect(tt.pose.faL).toBe(-10); expect(tt.fw!.thR).toBe(30); expect(tt.root).toEqual(r.root); expect(tt.pins).toEqual(r.pins);
  });
  it("turning past the back and the front: a raised arm never jumps to the other side", () => {
    const { scene, id } = make(), r = { ...rig(scene, id), pose: { uaR: 70 }, fw: { thL: 40, shL: -60 } };
    for (const [v0, v1] of [[179.5, 180.5], [359.5, 0.5], [89, 271]] as const) for (const b of ["haR", "shL"]) {
      const p = tipAt(r, b, v0), q = tipAt(r, b, v1);
      if (v0 === 89) { expect(Math.abs(p[0] + q[0])).toBeLessThan(25); continue; }      // side and other side: mirror images
      expect(Math.hypot(p[0] - q[0], p[1] - q[1])).toBeLessThan(6);
    }
  });
  it("front view crouch: the knees bend forward (the legs get shorter) and part a little; the feet stay on the pins", () => {
    const { scene, id } = make(), r0 = rig(scene, id), M0 = poseBones(r0, 0);
    const ft = (r: Rig, b: string) => boneTip(poseBones(withPins(r, 0), 0).get(b)!, len(r, b, 0));
    const pins = { ftR: { x: ft(r0, "shR")[0], y: ft(r0, "shR")[1] }, ftL: { x: ft(r0, "shL")[0], y: ft(r0, "shL")[1] } };
    const r = withPins({ ...r0, pins, root: { x: 0, y: 40 } }, 0), M = poseBones(r, 0);
    for (const s of ["R", "L"]) {
      const [x, y] = boneTip(M.get("sh" + s)!, len(r, "sh" + s, 0)); expect(Math.hypot(x - pins[("ft" + s) as "ftR"].x, y - pins[("ft" + s) as "ftR"].y)).toBeLessThan(1.5);
      expect(r.fw!["th" + s]).toBeGreaterThan(10); expect(r.fw!["sh" + s]).toBeLessThan(-20);      // knee forward
      const knee = M.get("sh" + s)!, knee0 = M0.get("sh" + s)!, out = (knee[4] - knee0[4]) * (s === "R" ? -1 : 1);
      expect(out).toBeGreaterThan(0); expect(out).toBeLessThan(25);      // the knees part a little (each to its own side), never both one way
    }
    const side = poseBones({ ...r, view: 90 }, 90), hip = side.get("thR")!, knee = side.get("shR")!;
    expect(knee[4]).toBeGreaterThan(hip[4] + 10);      // seen from the side, the knee is in front of the hip
  });
  it("pins and the body offset turn with the view: a crouch made from the front still stands right from the back and the side", () => {
    const { scene, id } = make(), r0 = rig(scene, id);
    const r1 = { ...r0, pins: { ftR: pinPoint(r0, "ftR")!, ftL: pinPoint(r0, "ftL")! } }, r = moveRoot(r1, 0, 40, 0);
    expect(r.pins!.ftR.z).toBe(0);
    for (const v of [180, 90, 225, 315]) {
      const rv = { ...r, view: v }, vr = viewRig(rv), a = v > 180 ? 360 - v : v, M = poseBones(withPins(vr, a), a), M0 = poseBones({ ...vr, pins: undefined, root: undefined }, a);
      for (const s of ["R", "L"]) {
        const ank = boneTip(M.get("sh" + s)!, len(r, "sh" + s, a)), ank0 = boneTip(M0.get("sh" + s)!, len(r, "sh" + s, a));
        expect(Math.hypot(ank[0] - ank0[0], ank[1] - ank0[1])).toBeLessThan(2);      // the feet stay where they stand in that view
      }
      if (v === 180) for (const s of ["R", "L"]) expect(Math.sign(M.get("sh" + s)![4])).toBe(Math.sign(M.get("th" + s)![4]));      // the legs do not cross
    }
  });
  it("turning spins the character where it stands: the body offset and the hips tilt look the same in every view (owner video)", () => {
    const { scene, id } = make(), r = { ...rig(scene, id), root: { x: 23, y: 33 }, pose: { hips: 20 } };
    const at = (v: number) => { const vr = viewRig({ ...r, view: v }), a = v > 180 ? 360 - v : v, M = poseBones(vr, a), h = M.get("hips")!, sgn = v > 180 ? -1 : 1; return { x: sgn * h[4], y: h[5], ang: sgn * boneAngle(h) }; };
    const f = at(0);
    for (const v of [45, 90, 135, 180, 225, 270, 315]) { const q = at(v); expect(Math.abs(q.y - f.y)).toBeLessThan(1e-6); expect(Math.abs(q.x - f.x)).toBeLessThan(4); }      // hips x: only the drawn views' own small offsets
    const tilt = (v: number) => { const q = at(v), r0 = { ...rig(scene, id), view: v }, vr0 = viewRig(r0), a = v > 180 ? 360 - v : v, b0 = boneAngle(poseBones(vr0, a).get("hips")!) * (v > 180 ? -1 : 1); return ((q.ang - b0) % 360 + 540) % 360 - 180; };
    for (const v of [0, 90, 180, 270]) expect(Math.abs(tilt(v) - (v > 180 ? -20 : 20)) < 1e-6 || Math.abs(tilt(v) - 20) < 1e-6).toBe(true);
    const leg = (v: number) => { const vr = viewRig({ ...r, view: v }), M = poseBones(vr, v); return Math.hypot(M.get("thR")![0], M.get("thR")![1]); };
    expect(leg(90)).toBeCloseTo(1, 6);      // the tilt shortens nothing from the side
  });
  it("side view IK bends the knee forward (the limit is on the forward swing)", () => {
    const { scene, id } = make(), r0 = { ...rig(scene, id), view: 90 }, M = poseBones(r0, 90), hip = M.get("thR")!;
    const r = solveIK2(r0, "thR", "shR", hip[4], hip[5] + 100, 90), M2 = poseBones(r, 90);
    expect(M2.get("shR")![4]).toBeGreaterThan(hip[4]);
    expect(r.fw!.shR).toBeLessThan(0);
  });
  it("Forward / back is keyable (rig.f)", async () => {
    const { getRigProp, setRigProp } = await import("../../src/core/rig");
    const { scene, id } = make(), n = setRigProp(scene.nodes[id], "rig.f.thR", 33);
    expect(getRigProp(n, "rig.f.thR")).toBe(33); expect(setRig(scene, id, (q) => q)).toBeTruthy();
  });
  it("drawings with different points auto-morph (no pop half way): resampled, lined up, the middle is in between", async () => {
    const { morphGeom } = await import("../../src/core/rig"); const { parseD } = await import("../../src/core/paths");
    const sq = { type: "path" as const, d: "M 0 -12 L 10 8 L -10 8 Z" }, circ = { type: "ellipse" as const, rx: 20, ry: 20 };
    expect(morphGeom(sq, circ, 0.5)).toBe(circ);      // old behaviour without auto: swap
    const m = morphGeom(sq, circ, 0.5, true) as { d: string }, sp = parseD(m.d);
    expect(sp.length).toBe(1); expect(sp[0].nodes.length).toBe(48);
    const r = Math.max(...sp[0].nodes.map((q) => Math.hypot(q.x, q.y))); expect(r).toBeGreaterThan(14); expect(r).toBeLessThan(20.5);
  });
});

