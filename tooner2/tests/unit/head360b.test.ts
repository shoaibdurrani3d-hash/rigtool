// F2b: 360 Head Creator Deform (lattice 2×2 / 3×3 / 4×4 / Perspective per point, blended), Sprite switch, Weight zones
import { setSmooth } from "../../src/core/faceModel";
import { describe, expect, it } from "vitest";
import { emptyScene } from "../../src/core/doc";
import { newAnim } from "../../src/core/anim";
import { applyRigs, rigOf } from "../../src/core/rig";
import { autoAttachByNames } from "../../src/core/charImport";
import { importCharacter } from "../../src/modes/character";
import { clearSprite, discard360, ensure360, mirrorPoint, resetDv, setDv, setGrid, setHeadTurn, setPointOrder, setSpr, setWeight, setXf } from "../../src/core/head360Edit";
import { dvAt, latticeAt, orderAt, pkey, resampleDv, restHandles, sprAt, type Head360 } from "../../src/core/head360";
import type { Scene, ShapeNode } from "../../src/core/types";

const SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 400">
  <g id="head"><g id="face"><circle cx="100" cy="50" r="40"/></g>
    <g id="eye_l"><circle cx="85" cy="45" r="5"/></g><g id="eye_r"><circle cx="115" cy="45" r="5"/></g>
    <g id="nose"><g id="nose_front"><circle cx="100" cy="55" r="3"/></g><g id="nose_side"><path d="M100 50 L108 58 L100 60 Z"/></g></g><g id="mouth"><rect x="90" y="68" width="20" height="4"/></g></g>
  <g id="torso"><rect x="70" y="100" width="60" height="120"/></g><g id="leg_l"><rect x="72" y="220" width="20" height="170"/></g><g id="leg_r"><rect x="108" y="220" width="20" height="170"/></g></svg>`;
const make = () => { const r = importCharacter({ ...emptyScene(), anim: { ...newAnim(), frames: 24 } } as Scene, SVG, "biped"); const s = autoAttachByNames(r.scene, r.id!).scene; return { s: ensure360(applyRigs(s), r.id!).scene, id: r.id! }; };
const N = (s: Scene, nm: string) => Object.values(s.nodes).find((n) => n.name === nm)!;
const shapesIn = (s: Scene, id: string): ShapeNode[] => { const n = s.nodes[id]; return n.kind === "shape" ? [n] : n.kind === "group" ? n.children.flatMap((c) => shapesIn(s, c)) : []; };

describe("F2b lattice maths", () => {
  it("the grid lattices pass through their handles; Perspective keeps straight lines through the corners", () => {
    for (const g of [2, 3, 4] as const) { const R = restHandles(g), dv = R.flatMap((_, k) => [((k * 7) % 5) / 50, ((k * 3) % 4) / 40]); R.forEach(([u, v], k) => { const d = latticeAt(g, dv, u, v); expect(d[0]).toBeCloseTo(dv[2 * k]); expect(d[1]).toBeCloseTo(dv[2 * k + 1]); }); }
    const P = new Array(16).fill(0); P[2] = -0.2; P[5] = 0.1;      // TR in, BR down a bit (handles 1 and 2)
    expect(latticeAt("p", P, 1, 0)[0]).toBeCloseTo(-0.2); expect(latticeAt("p", P, 0, 0)[0]).toBeCloseTo(0);
    const mid = latticeAt("p", P, 0.5, 0.5); expect(Math.abs(mid[0]) + Math.abs(mid[1])).toBeGreaterThan(0.01);
    const re = resampleDv(4, resampleDv(2, [0, 0, 0.1, 0, 0, 0, 0.1, 0], 4), 2); expect(re[2]).toBeCloseTo(0.1); expect(re[6]).toBeCloseTo(0.1);
  });
  it("Weight: a bigger zone takes the switch earlier; sprites hold their element", () => {
    const h: Head360 = { layout: "9", frame: "f", pts: { [pkey(1, 0)]: { order: { c: ["b", "a"] }, spr: { s: 1 } } } };
    expect(orderAt(h, "c", 0.45, 0)).toBeNull(); expect(orderAt(h, "c", 0.55, 0)).toEqual(["b", "a"]); expect(sprAt(h, "s", 0.3, 0)).toBe(0); expect(sprAt(h, "s", 0.6, 0)).toBe(1);
    h.pts[pkey(1, 0)].w = 3; expect(orderAt(h, "c", 0.3, 0)).toEqual(["b", "a"]);      // the zone reaches 3/4 of the way to the front
    expect(sprAt(h, "x", 0.9, 0)).toBeNull();
  });
});
describe("F2b on a character", () => {
  it("Deform at Right bends the eye there, half at the in-between, exactly as drawn at the front", () => {
    const { s, id } = make(), eye = N(s, "eye_r"), g0 = JSON.stringify(shapesIn(s, eye.id).map((q) => q.geom));
    let s2 = setGrid(s, id, eye.id, 2); const dv = [0, 0, 0.4, 0, 0, 0, 0.4, 0];      // the right side pulled out
    s2 = applyRigs(setHeadTurn(setDv(s2, id, pkey(1, 0), eye.id, dv), id, 1, 0));
    const bent = shapesIn(s2, eye.id)[0]; expect(bent.geom.type).toBe("path"); expect((bent.extra as { h3g?: unknown }).h3g).toBeTruthy();
    expect(dvAt(rigOf(s2.nodes[id])!.h360!, eye.id, 0.5, 0)[2]).toBeCloseTo(0.2);
    s2 = applyRigs(setHeadTurn(s2, id, 0, 0)); expect(JSON.stringify(shapesIn(s2, eye.id).map((q) => q.geom))).toBe(g0); expect((shapesIn(s2, eye.id)[0].extra as { h3g?: unknown } | undefined)?.h3g).toBeUndefined();
    s2 = applyRigs(setHeadTurn(resetDv(setHeadTurn(s2, id, 1, 0), id, pkey(1, 0), [eye.id]), id, 1, 0)); expect(JSON.stringify(shapesIn(s2, eye.id).map((q) => q.geom))).toBe(g0);      // reset = back
  });
  it("Deform + Transform together, mirror onto the partner; Discard puts every node back", () => {
    const { s, id } = make(), eyeR = N(s, "eye_r"), eyeL = N(s, "eye_l"), t0 = { ...eyeR.t }, g0 = JSON.stringify(shapesIn(s, eyeR.id).map((q) => q.geom));
    let s2 = setXf(setDv(setGrid(s, id, eyeR.id, 2), id, pkey(1, 0), eyeR.id, [0, 0, 0.3, 0, 0, 0, 0.3, 0]), id, pkey(1, 0), eyeR.id, { x: 5 });
    s2 = setGrid(s2, id, eyeL.id, 2); s2 = mirrorPoint(s2, id, pkey(1, 0));
    expect(rigOf(s2.nodes[id])!.h360!.pts[pkey(-1, 0)].dv![eyeL.id]).toEqual([-0.3, 0, -0, 0, -0.3, 0, -0, 0].map((q) => q + 0));
    s2 = applyRigs(setHeadTurn(s2, id, 1, 0)); expect(s2.nodes[eyeR.id].t.x).not.toBe(t0.x);
    const d = applyRigs(discard360(s2, id)); expect(d.nodes[eyeR.id].t).toEqual(t0); expect(JSON.stringify(shapesIn(d, eyeR.id).map((q) => q.geom))).toBe(g0); expect(rigOf(d.nodes[id])!.h360).toBeUndefined();
  });
  it("Sprite: the nose's elements (named groups inside it) switch at the point; Weight moves the switch; clear = all shown", () => {
    const { s, id } = make(), nose = N(s, "nose"), [front, side] = (nose as { children: string[] }).children;
    expect(s.nodes[front].name).toBe("nose_front"); expect(s.nodes[side].name).toBe("nose_side");
    let s2 = setSmooth(setSpr(s, id, pkey(1, 0), nose.id, 1), id, 0);      // (Phase 0.8: Smooth Mode off = the hard switch this checks; Smooth Mode: turn08.test.ts)
    let t = applyRigs(setHeadTurn(s2, id, 0, 0)); expect(t.nodes[front].visible).toBe(true); expect(t.nodes[side].visible).toBe(false);      // the front: the first element
    t = applyRigs(setHeadTurn(t, id, 0.7, 0)); expect(t.nodes[front].visible).toBe(false); expect(t.nodes[side].visible).toBe(true);
    s2 = setWeight(t, id, pkey(0, 0), 3); t = applyRigs(setHeadTurn(s2, id, 0.7, 0)); expect(t.nodes[side].visible).toBe(false);      // the front's zone grew
    t = applyRigs(clearSprite(t, id, nose.id)); expect(t.nodes[front].visible).toBe(true); expect(t.nodes[side].visible).toBe(true);
    void setPointOrder;
  });
});
