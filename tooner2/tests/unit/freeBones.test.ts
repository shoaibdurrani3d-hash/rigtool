// V6b Free bones + Spring: bones bend any object (pins hold), chains follow their parents, keys pose them; spring bones lag behind the
// object's motion and settle, within their angle limits; Spring on FFD: the far side of the lattice lags, the anchored side stays.
import { describe, expect, it } from "vitest";
import { addNodes, emptyScene, makeShape } from "../../src/core/doc";
import { newAnim, setKey } from "../../src/core/anim";
import type { Scene } from "../../src/core/types";
import type { Modifier } from "../../src/core/mods";
import { fbDef, fbSkin, poseFb, restrictSkin, skinPoint, springAt, springOf, SPRING_PRESETS, ffdSpringPts } from "../../src/core/freeBones";
import { ffdParts } from "../../src/core/deform";

const bones = JSON.stringify([{ id: "a", n: "Bone 1", par: null, h: [0, 0], t: [100, 0] }, { id: "b", n: "Bone 2", par: "a", h: [100, 0], t: [200, 0] }]);
const mod = (p: Modifier["p"], target = "x"): Modifier => ({ id: "fb1", type: "bones", name: "Free bones", on: true, targets: [target], p: { bones, pins: "", soft: 0.5, ...p } });
function scene(p: Modifier["p"] = {}): { s: Scene; id: string } {
  const sh = makeShape({ type: "rect", w: 200, h: 40 }, 100, 0, "#f80", "Tail");
  let s: Scene = { ...emptyScene(), anim: { ...newAnim(), frames: 120 } }; s = addNodes(s, [sh]);
  s = { ...s, mods: [mod(p, sh.id)] };
  return { s, id: sh.id };
}

describe("V6b free bones", () => {
  it("a bone turned 90 deg turns the art round its head; the child follows; stretch lengthens; a pin holds its spot", () => {
    const def = fbDef(mod({ rb: false }).p), P = poseFb(def, { r_a: 90 });      // rb off = the rigid swing (a bending root: tests/unit/rootBend)
    expect(P.get("a")!.T[0]).toBeCloseTo(0, 9); expect(P.get("a")!.T[1]).toBeCloseTo(100, 9);
    expect(P.get("b")!.H[1]).toBeCloseTo(100, 9); expect(P.get("b")!.T[1]).toBeCloseTo(200, 9);      // the child rides on the parent's tip
    const S = poseFb(def, { s_a: 2 }); expect(S.get("a")!.T[0]).toBeCloseTo(200, 9); expect(S.get("b")!.H[0]).toBeCloseTo(200, 9);
    const sk = fbSkin(def, P, 200)!, q = skinPoint(sk, 150, 0); expect(q[0]).toBeCloseTo(0, 1); expect(q[1]).toBeCloseTo(150, 1);      // on bone b: turned with it
    const pinned = fbDef(mod({ pins: JSON.stringify([[190, 18]]) }).p), ps = fbSkin(pinned, poseFb(pinned, { r_b: 60 }), 200)!, at = skinPoint(ps, 190, 18);
    expect(Math.hypot(at[0] - 190, at[1] - 18)).toBeLessThan(2);      // the pin's spot stays
    const mid = skinPoint(ps, 150, 0); expect(Math.hypot(mid[0] - 150, mid[1])).toBeGreaterThan(5);      // between: bends
  });

  it("keys pose the bones (ordinary modifier keys); ffdParts hands the warp the skin", () => {
    let { s, id } = scene(); s = setKey(setKey(s, "mod:fb1", "p.r_b", 0, 0), "mod:fb1", "p.r_b", 10, 45);
    const P = ffdParts(s, id, 5); expect(P?.fb?.b.length).toBe((17 + 1) * 10);      // root bone a bends in 17 pieces (base + 16), + bone b
  });

  it("spring: a tail on a moving object lags behind, overshoots, then settles; the angle stays inside its limits", () => {
    const g = { id: "g1", name: "Tail", bones: ["a", "b"], ...springOf("default") };
    let { s, id } = scene({ spr: JSON.stringify([g]) });
    s = setKey(setKey(s, id, "t.y", 0, 0), id, "t.y", 12, -600);      // a fast move up (across the tail), then it stops
    const m = s.mods![0], at = (f: number) => springAt(s, m, f, 24)!.get("b")!;
    expect(Math.abs(at(6)[0])).toBeGreaterThan(0.05);      // lags while it moves
    const signs = new Set<number>(); for (let f = 12; f < 60; f++) signs.add(Math.sign(Math.round(at(f)[0] * 100)));
    expect(signs.has(1) && signs.has(-1)).toBe(true);      // swings past and back (bounces)
    expect(Math.abs(at(119)[0])).toBeLessThan(0.02);      // settles
    for (let f = 0; f < 120; f++) expect(Math.abs(at(f)[0])).toBeLessThanOrEqual((g.cw * Math.PI) / 180 + 1e-6);
    const tight = { ...g, cw: 5, ccw: 5 }, s2 = { ...s, mods: [{ ...m, p: { ...m.p, spr: JSON.stringify([tight]) } }] }, m2 = s2.mods![0];
    for (let f = 0; f < 60; f++) expect(Math.abs(springAt(s2, m2, f, 24)!.get("b")![0])).toBeLessThanOrEqual((5 * Math.PI) / 180 + 1e-6);
    expect(SPRING_PRESETS.length).toBe(10);
  });

  it("gravity droops a still spring bone at frame 0 (settled before the first frame); a heavier preset droops more", () => {
    const run = (pre: string) => { const { s } = scene({ spr: JSON.stringify([{ id: "g", name: "T", bones: ["a", "b"], ...springOf(pre) }]) }); return springAt(s, s.mods![0], 0, 24)!.get("a")![0]; };
    expect(run("weighted")).toBeGreaterThan(0.1); expect(run("weighted")).toBeGreaterThan(run("stiff"));
  });

  it("Spring on FFD: the lattice's far side lags behind a jump, the anchored (bottom) row stays", () => {
    const sh = makeShape({ type: "rect", w: 100, h: 100 }, 0, 0, "#f80", "Jelly");
    let s: Scene = { ...emptyScene(), anim: { ...newAnim(), frames: 60 } }; s = addNodes(s, [sh]);
    s = setKey(setKey(s, sh.id, "t.y", 0, 0), sh.id, "t.y", 8, -300);
    const m: Modifier = { id: "f1", type: "ffd", name: "FFD", on: true, targets: [sh.id], p: { nx: 3, ny: 3, keys: "", intensity: 1, sprOn: true, sprPreset: "jelly", sprAnchor: "bottom" } }; s = { ...s, mods: [m] };
    const pts = ffdSpringPts(s, m, 3, 3, { x0: -50, y0: -50, x1: 50, y1: 50 }, 5, 24, () => new Array(18).fill(0))!;
    expect(Math.abs(pts[1])).toBeGreaterThan(0.01);      // the top row lags (box units)
    expect(Math.abs(pts[(2 * 3) * 2 + 1])).toBeLessThan(1e-9);      // the bottom row is the anchor
    expect(ffdParts(s, sh.id, 5)?.ls.length).toBe(1);
  });
  it("Character Mask: a part bound to a bone follows only it (and the bones below); the rest follows the others", () => {
    const def = fbDef({ bones: JSON.stringify([{ id: "body", n: "Body", par: null, h: [0, 100], t: [0, -100] }, { id: "arm", n: "Arm", par: "body", h: [0, -50], t: [100, -50] }, { id: "hand", n: "Hand", par: "arm", h: [100, -50], t: [130, -50] }]), pins: JSON.stringify([[0, 90]]) } as Modifier["p"]);
    const sk = fbSkin(def, poseFb(def, { r_arm: 90 } as Modifier["p"]), 300)!;
    const arm = restrictSkin(sk, { only: ["arm"] })!, rest = restrictSkin(sk, { not: ["arm"] })!;
    expect(arm.ids).toEqual(["arm", "hand"]); expect(rest.ids).toEqual([...Array(17).fill("body"), "pin", "pin", "pin", "pin"]);      // the root body bone bends in 17 pieces
    const near = [20, -50] as const, a = skinPoint(arm, near[0], near[1]), r = skinPoint(rest, near[0], near[1]);      // a point of the arm close to the body
    expect(Math.hypot(a[0] - 0, a[1] - -30)).toBeLessThan(1); expect(Math.hypot(r[0] - near[0], r[1] - near[1])).toBeLessThan(1e-6);      // the arm part turns 90° about the shoulder; the body there does not move
    expect(restrictSkin(sk, undefined)).toBe(sk); expect(restrictSkin(sk, { only: ["nope"] })).toBeNull();
  });
});

// owner 2026-12-19: springs on a part of a rigged character that already walks (bones on the vest / an arm of a rig character)
import { addStickPerson } from "../../src/core/stickPerson";
import { rigOf as rigOf19 } from "../../src/core/rig";
import { setKey as setKey19, newAnim as newAnim19 } from "../../src/core/anim";
import { springWorldAt, worldAt as worldAt19, springAt as springAt19 } from "../../src/core/freeBones";
import { newMod as newMod19 } from "../../src/core/mods";
import { emptyScene as emptyScene19 } from "../../src/core/doc";
describe("springs on a part of a rigged character", () => {
  it("the spring reads where the rig's bones put the part (not only its own keys), so the arm's swing drives it", () => {
    let s: Scene = { ...emptyScene19(), anim: { ...newAnim19(), frames: 48 } }; const a = addStickPerson(s, 500, 800); s = a.scene;
    const rig = rigOf19(s.nodes[a.id])!, part = rig.parts.find((q) => q.bone === "uaL")!.node;
    for (const [f, v] of [[0, -60], [12, 60], [24, -60], [36, 60], [48, -60]] as const) s = setKey19(s, a.id, "rig.r.uaL", f, v);      // the arm swings (a walk's arm)
    const W0 = springWorldAt(s, part, 0), W12 = springWorldAt(s, part, 12);
    expect(Math.abs(Math.atan2(W12[1], W12[0]) - Math.atan2(W0[1], W0[0]))).toBeGreaterThan(1);      // the posed part turns with the arm (~120°)
    expect(worldAt19(s, part, 12)).toEqual(worldAt19(s, part, 0));      // (keys alone do not see it: the old reading)
    const m = newMod19("bones", [part]);
    s = { ...s, mods: [{ ...m, p: { ...m.p, bones: JSON.stringify([{ id: "b1", n: "Up", par: null, h: [0, 0], t: [0, 40] }, { id: "b2", n: "Low", par: "b1", h: [0, 40], t: [0, 80] }]), spr: JSON.stringify([{ id: "g", name: "Loose", bones: ["b2"], bounce: 60, speed: 20, gravity: 0, cw: 90, ccw: 90, translate: false, stretch: 0, squash: 0 }]) } }] };
    const mx = Math.max(...[3, 6, 9, 15, 18, 21].map((f) => Math.abs(springAt19(s, s.mods![0], f, 24)!.get("b2")![0])));
    expect(mx).toBeGreaterThan(0.05);      // the loose forearm trails the swing (radians)
  });
});
