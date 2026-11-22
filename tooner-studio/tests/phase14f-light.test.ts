// Phase 14F item 2: vector layers use the scene's lights (pure math: roles, anchors, shade colours, shadow polygon).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { importSvgLayers, vectorLayersFromSvg } from "../src/engine/vectorLayers";
import { shapeLightAnchor, shapeLighting, shapeLightRole } from "../src/engine/vectorLight";
import { litColor, lightRigAt, newLight, shadowQuad } from "../src/engine/lighting";
import { newProject } from "../src/engine/project";
import { makeProjector, cameraStateAt } from "../src/engine/camera";
import type { ShapeLayer } from "../src/engine/types";

const SVG = readFileSync(new URL("../examples/assets/shot-night-yard.svg", import.meta.url), "utf8");
const setup = () => { const p = newProject(); const layers = vectorLayersFromSvg(p, importSvgLayers(SVG, "shot-night-yard.svg"), { parallax: true }); return { p, layers, by: (n: string) => layers.find((l) => l.name === n)! }; };
const sunProject = () => {
  const { p, layers, by } = setup();
  const sun = newLight("Morning", "sun1"); sun.tracks = { ...(sun.tracks || {}) };
  p.layers.push(sun);
  return { p, layers, by, rig: lightRigAt(p, 0)! };
};

describe("14F lighting: roles", () => {
  it("emissive things (sky, moon, torches) are imported as No light; set pieces and the character are lit", () => {
    const { by } = setup();
    for (const n of ["01-sky-prop1", "02-sky-prop2", "03-sky-prop3", "torch-left", "torch-right"]) expect(shapeLightRole(by(n)), n).toBe("none");
    expect(shapeLighting(by("03-sky-prop3"))).toBeUndefined();
    expect(shapeLightRole(by("04-mid-prop1"))).toBe("object");
    expect(shapeLightRole(by("06-main-char-rufB"))).toBe("object");
  });
  it("frame-sized rectangles (background page, floor) are backdrops: tint only, no cast shadow", () => {
    const { by } = setup();
    for (const n of ["00-background", "05-main-shapes"]) { const r = shapeLighting(by(n))!; expect(r.mode).toBe("tint"); expect(r.cast).toBe(false); }
  });
  it("objects get the full cel look + a cast shadow; the panel switches override", () => {
    const { by } = setup(), c = by("06-main-char-rufB");
    expect(shapeLighting(c)).toMatchObject({ mode: "full", cast: true });
    expect(shapeLighting({ ...c, noCast: true })!.cast).toBe(false);
    expect(shapeLighting({ ...c, unlit: true })).toBeUndefined();
    expect(shapeLighting({ ...c, litAs: "backdrop" })!.mode).toBe("tint");
    expect(shapeLightRole({ ...by("03-sky-prop3"), unlit: false, depth: 1 })).toBe("object");
  });
  it("the anchor is the bottom centre of the drawing, at the layer's depth", () => {
    const { by } = setup(), c = by("06-main-char-rufB"), A = shapeLightAnchor(c);
    expect(A.foot[2]).toBe(c.z);
    expect(A.foot[1]).toBeGreaterThan(c.y); expect(A.size).toBeGreaterThan(100); expect(A.full).toBe(true);
    const half = shapeLightAnchor({ ...c, scale: c.scale / 2 });
    expect(half.size).toBeCloseTo(A.size / 2, 6);
  });
});

describe("14F lighting: shade colours", () => {
  it("a lit layer's colours are multiplied by the scene tint; an unlit layer keeps its colours", () => {
    const { rig } = sunProject();
    const white = litColor("#ffffff", rig, true), orig = "#c8507a";
    expect(litColor(orig, rig, false)).toBe(orig);                     // No light: as drawn
    expect(litColor(orig, null, true)).toBe(orig);                     // no lights in the scene: as drawn
    const lit = litColor(orig, rig, true), rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
    expect(lit).not.toBe(orig);
    rgb(lit).forEach((v, i) => expect(v).toBeLessThanOrEqual(rgb(orig)[i] + 1));      // multiply never brightens
    expect(litColor("#000000", rig, true)).toBe("#000000");
    expect(white).toBe(litColor("#ffffff", rig, true));
  });
  it("a darker ambient (night) darkens a lit layer more than a bright one", () => {
    const { rig } = sunProject();
    const night = { ...rig, ambient: 0.35 }, day = { ...rig, ambient: 1 };
    const lum = (h: string) => parseInt(h.slice(1, 3), 16) + parseInt(h.slice(3, 5), 16) + parseInt(h.slice(5, 7), 16);
    expect(lum(litColor("#ffcc88", night, true))).toBeLessThan(lum(litColor("#ffcc88", day, true)));
  });
});

describe("14F lighting: cast shadow polygon", () => {
  it("falls on the ground away from the sun, from the layer's foot line", () => {
    const { p, by, rig } = sunProject(), cam = makeProjector(cameraStateAt(p.camera, 0), p.width, p.height);
    const A = shapeLightAnchor(by("06-main-char-rufB") as ShapeLayer);
    const q = shadowQuad({ ...rig, key: { ...rig.key!, dir: [-0.6, -0.8, 0], cast: true, castOp: 0.5, height: 40, castLen: 1 } }, cam, A, 60)!;
    expect(q.length).toBe(4);
    const foot = cam.project(A.foot)!;
    expect(q[0].x).toBeCloseTo(foot.x - 60 * foot.s, 3); expect(q[1].x).toBeCloseTo(foot.x + 60 * foot.s, 3);
    expect(q[2].x).toBeGreaterThan(q[1].x + 10);                       // sun from the left: shadow runs right
    const mirrored = shadowQuad({ ...rig, key: { ...rig.key!, dir: [0.6, -0.8, 0], cast: true, castOp: 0.5, height: 40, castLen: 1 } }, cam, A, 60)!;
    expect(mirrored[3].x).toBeLessThan(mirrored[0].x - 10);            // sun from the right: runs left
  });
  it("a lower sun throws a longer shadow; no sun / no cast = no polygon", () => {
    const { p, by, rig } = sunProject(), cam = makeProjector(cameraStateAt(p.camera, 0), p.width, p.height), A = shapeLightAnchor(by("06-main-char-rufB"));
    const key = (h: number) => ({ ...rig, key: { ...rig.key!, dir: [-0.6, -0.8, 0] as [number, number, number], cast: true, castOp: 0.5, height: h, castLen: 1 } });
    const len = (h: number) => { const q = shadowQuad(key(h), cam, A, 10)!; return Math.hypot(q[2].x - q[1].x, q[2].y - q[1].y); };
    expect(len(20)).toBeGreaterThan(len(60));
    expect(shadowQuad({ ...rig, key: null }, cam, A, 10)).toBeNull();
    expect(shadowQuad({ ...rig, key: { ...rig.key!, cast: false } }, cam, A, 10)).toBeNull();
  });
});
});
