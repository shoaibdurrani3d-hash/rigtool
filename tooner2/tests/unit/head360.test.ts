// F2: 360 Head Creator - head turn (rig.hx / rig.hy), points with Transform + layer order, in-betweens, Quick setup, mirror, average, keys
import { describe, expect, it } from "vitest";
import { emptyScene } from "../../src/core/doc";
import { applyPose, newAnim } from "../../src/core/anim";
import { applyRigs, rigOf } from "../../src/core/rig";
import { autoAttachByNames } from "../../src/core/charImport";
import { importCharacter } from "../../src/modes/character";
import { bindToHead } from "../../src/core/headLayers";
import { averagePoint, clearPoint, copyPoint, ensure360, keyHeadTurn, mirrorPoint, mirrorSide, pastePoint, quickSetup, setHeadTurn, setLayout, setPointOrder, setXf } from "../../src/core/head360Edit";
import { gridValue, pkey, xfAt, type Head360 } from "../../src/core/head360";
import type { Scene } from "../../src/core/types";

const SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 400">
  <g id="head"><g id="hair_back"><rect x="60" y="0" width="80" height="90"/></g><g id="face"><circle cx="100" cy="50" r="40"/></g>
    <g id="eye_l"><circle cx="85" cy="45" r="5"/></g><g id="eye_r"><circle cx="115" cy="45" r="5"/></g>
    <g id="brow_l"><rect x="78" y="34" width="14" height="3"/></g><g id="brow_r"><rect x="108" y="34" width="14" height="3"/></g>
    <g id="nose"><circle cx="100" cy="55" r="3"/></g><g id="mouth"><rect x="90" y="68" width="20" height="4"/></g></g>
  <g id="ear_r"><circle cx="142" cy="50" r="8"/></g>
  <g id="torso"><rect x="70" y="100" width="60" height="120"/></g><g id="leg_l"><rect x="72" y="220" width="20" height="170"/></g><g id="leg_r"><rect x="108" y="220" width="20" height="170"/></g></svg>`;
const make = () => { const r = importCharacter({ ...emptyScene(), anim: { ...newAnim(), frames: 24 } } as Scene, SVG, "biped"); let s = autoAttachByNames(r.scene, r.id!).scene; const ear = Object.values(s.nodes).find((n) => n.name === "ear_r")!.id; s = bindToHead(s, r.id!, ear); return { s: applyRigs(s), id: r.id! }; };
const N = (s: Scene, nm: string) => Object.values(s.nodes).find((n) => n.name === nm)!;
const h3 = (s: Scene, id: string) => rigOf(s.nodes[id])!.h360!;

describe("F2 360 head", () => {
  it("in-betweens: middle line between set points, corners = row + column, bilinear inside a cell", () => {
    const h: Head360 = { layout: "25", frame: "f", pts: { [pkey(1, 0)]: { xf: { e: { x: 10 } } }, [pkey(0, 1)]: { xf: { e: { y: -6, sx: 0.5 } } } } };
    expect(gridValue(h, "e", 0.5, 0).x).toBeCloseTo(5); expect(gridValue(h, "e", -1, 0).x).toBeCloseTo(0);
    const c = gridValue(h, "e", 1, 1); expect(c.x).toBeCloseTo(10); expect(c.y).toBeCloseTo(-6); expect(c.sx).toBeCloseTo(0.5);
    expect(xfAt(h, "e", 0.25, 0.5).x).toBeCloseTo(2.5); expect(xfAt(h, "e", 0.25, 0.5).y).toBeCloseTo(-3);
    const h2: Head360 = { ...h, pts: { ...h.pts, [pkey(1, 1)]: { xf: { e: { x: 20 } } } } };
    expect(gridValue(h2, "e", 0.5, 1).x).toBeCloseTo(10);      // between its middle point (x 0) and the set corner (x 20)
    const back: Head360 = { layout: "full", frame: "f", pts: { [pkey(2, 0)]: { xf: { e: { h: 1 } } } } }; expect(gridValue(back, "e", -2, 0).h).toBe(1);
  });
  it("a point's Transform moves the layer when the head turns there, and the drawing comes back exactly at the front", () => {
    const { s, id } = make(), e = ensure360(s, id); expect(e.ok).toBe(true);
    const eye = N(s, "eye_r"), t0 = { ...eye.t };
    let s2 = applyRigs(setHeadTurn(setXf(e.scene, id, pkey(1, 0), eye.id, { x: 12, sx: 0.6 }), id, 1, 0));
    expect(s2.nodes[eye.id].t.x - t0.x).toBeGreaterThan(5); expect(s2.nodes[eye.id].t.sx).toBeCloseTo(0.6);
    s2 = applyRigs(setHeadTurn(s2, id, 0.5, 0)); expect(s2.nodes[eye.id].t.sx).toBeCloseTo(0.8);      // half way = half the change
    s2 = applyRigs(setHeadTurn(s2, id, 0, 0)); expect(s2.nodes[eye.id].t).toEqual(t0); expect((s2.nodes[eye.id].extra as { h3?: unknown } | undefined)?.h3).toBeUndefined();
  });
  it("layer order per point: inside the head part and for a separate head part; the front gets its order back", () => {
    const { s, id } = make(), e = ensure360(s, id), head = N(s, "head"), face = N(s, "face"), mouth = N(s, "mouth"), ear = N(s, "ear_r"), ch = (q: Scene) => (q.nodes[id] as { children: string[] }).children;
    const kids0 = [...(head as { children: string[] }).children], back = [mouth.id, ...kids0.filter((q) => q !== mouth.id)];
    let s2 = setPointOrder(e.scene, id, pkey(1, 0), head.id, back);
    s2 = setPointOrder(s2, id, pkey(1, 0), id, [ear.id, head.id]);
    const c0 = [...ch(s2)];
    let t = applyRigs(setHeadTurn(s2, id, 0.8, 0));
    expect((t.nodes[head.id] as { children: string[] }).children[0]).toBe(mouth.id); expect(ch(t).indexOf(ear.id)).toBeLessThan(ch(t).indexOf(head.id));
    t = applyRigs(setHeadTurn(t, id, 0.3, 0));      // nearer the front: the drawing's order
    expect((t.nodes[head.id] as { children: string[] }).children).toEqual(kids0); expect(ch(t)).toEqual(c0); void face;
  });
  it("Quick setup: right moves the eyes right and squashes the far one, the far ear goes under the head, eyes + brows masked", () => {
    const { s, id } = make(), q = quickSetup(s, id), h = h3(q, id), eyeR = N(s, "eye_r").id, eyeL = N(s, "eye_l").id, ear = N(s, "ear_r").id;
    const R = h.pts[pkey(1, 0)].xf!; expect(R[eyeR].x!).toBeGreaterThan(3); expect(R[eyeL].x!).toBeGreaterThan(3); expect(R[eyeR].sx!).toBeLessThan(R[eyeL].sx!);
    expect(h.pts[pkey(1, 0)].order?.[id]?.indexOf(ear)).toBeLessThan(h.pts[pkey(1, 0)].order![id].indexOf(N(s, "head").id));
    expect(h.pts[pkey(0, 1)].xf![eyeR].y!).toBeLessThan(0);      // looking up: the eyes go up
    expect(rigOf(q.nodes[id])!.clip![0]![eyeR]).toBeTruthy();
    const t = applyRigs(setHeadTurn(q, id, 1, 1)); expect(t.nodes[eyeR].t.x).not.toBe(s.nodes[eyeR].t.x);      // the corner follows by itself
  });
  it("mirror, average, copy / paste, clear, layout, keys", () => {
    const { s, id } = make(), e = ensure360(s, id).scene, eyeL = N(s, "eye_l").id, eyeR = N(s, "eye_r").id;
    let s2 = setXf(e, id, pkey(1, 0), eyeR, { x: 8, r: 10 });
    s2 = mirrorPoint(s2, id, pkey(1, 0)); expect(h3(s2, id).pts[pkey(-1, 0)].xf![eyeL]).toEqual({ x: -8, r: -10 });
    s2 = setXf(s2, id, pkey(1, 1), eyeR, { x: 4 }); s2 = mirrorSide(s2, id, "right"); expect(h3(s2, id).pts[pkey(-1, 1)].xf![eyeL].x).toBe(-4);
    s2 = setXf(s2, id, pkey(1, -1), eyeR, { x: 2 }); s2 = averagePoint(s2, id, pkey(1, 0)); expect(h3(s2, id).pts[pkey(1, 0)].xf![eyeR].x).toBeCloseTo(3);
    const cp = copyPoint(s2, id, pkey(1, 0))!; s2 = pastePoint(s2, id, pkey(0, 1), cp); expect(h3(s2, id).pts[pkey(0, 1)].xf![eyeR].x).toBeCloseTo(3);
    s2 = clearPoint(s2, id, pkey(0, 1)); expect(h3(s2, id).pts[pkey(0, 1)]).toBeUndefined();
    s2 = setLayout(s2, id, "full"); expect(h3(s2, id).layout).toBe("full");
    s2 = keyHeadTurn(setHeadTurn(s2, id, 0, 0), id, 0); s2 = keyHeadTurn(setHeadTurn(s2, id, 1, 0), id, 10);
    const at5 = applyPose(s2, 5); expect(rigOf(at5.nodes[id])!.hx).toBeCloseTo(0.5, 1);
  });
});
