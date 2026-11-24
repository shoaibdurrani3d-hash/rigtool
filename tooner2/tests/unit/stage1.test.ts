import { describe, expect, it } from "vitest";
import { fitPath, ribbon, simplify, smoothThrough, sampleNodes } from "../../src/core/fit";
import { extractPalette, harmony, luma, swapPalette, applyPatch, MOODS, lookFromMood } from "../../src/core/looks";
import { addNodes, defaultLook, emptyScene, makeShape, newDoc } from "../../src/core/doc";
import { fromJSON, toJSON } from "../../src/core/serialize";
import { camAff, affApply, geomBox, recentre } from "../../src/core/geom";
import { VERSION } from "../../src/core/types";

const dist = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]);

describe("curve fitting (freehand pen)", () => {
  it("fits a noisy circle-ish stroke with few smooth segments that stay within the tolerance", () => {
    const pts: [number, number][] = [];
    for (let i = 0; i <= 200; i++) { const a = (i / 200) * Math.PI * 1.5; pts.push([100 * Math.cos(a) + (i % 2 ? 0.8 : -0.8), 100 * Math.sin(a)]); }
    const nodes = fitPath(pts, 2);
    expect(nodes.length).toBeGreaterThan(1);
    expect(nodes.length).toBeLessThan(12);
    const s = sampleNodes(nodes, false, 20);
    // every fitted sample is close to the true arc (radius 100)
    for (const q of s) expect(Math.abs(Math.hypot(q[0], q[1]) - 100)).toBeLessThan(4);
    expect(dist([nodes[0].x, nodes[0].y], pts[0])).toBeLessThan(1e-6);
  });
  it("closed fit + RDP simplify + curve pen smoothing", () => {
    const sq: [number, number][] = [[0, 0], [50, 0.2], [100, 0], [100, 50], [100, 100], [50, 100], [0, 100], [0, 50]];
    expect(simplify(sq, 1).length).toBeLessThan(sq.length);
    const c = fitPath(sq, 3, true);
    expect(c.length).toBeGreaterThan(2);
    const sm = smoothThrough([[0, 0], [100, 50], [200, 0]], [false, false, false], false);
    expect(sm[1].ix).toBeCloseTo(-sm[1].ox); expect(Math.abs(sm[1].ox)).toBeGreaterThan(10);      // smooth: opposite equal handles
    const co = smoothThrough([[0, 0], [100, 50], [200, 0]], [false, true, false], false);
    expect(co[1].ox).toBe(0);      // corner point: no handles
  });
  it("pressure ribbon is wider where the pressure is higher", () => {
    const c: [number, number][] = Array.from({ length: 11 }, (_, i) => [i * 10, 0]);
    const thin = ribbon(c, c.map(() => 2)), thick = ribbon(c, c.map(() => 20));
    const h = (poly: number[][]) => Math.max(...poly.map((p) => p[1])) - Math.min(...poly.map((p) => p[1]));
    expect(h(thick)).toBeGreaterThan(h(thin) * 5);
  });
});

describe("palettes, moods", () => {
  it("harmony gives distinct colours; swap keeps light / dark order; extract finds the main colours", () => {
    const p = harmony("#4a7bc0", "triadic");
    expect(new Set(p).size).toBe(p.length); expect(p.length).toBeGreaterThanOrEqual(6);
    let s = emptyScene();
    s = addNodes(s, [makeShape({ type: "rect", w: 1000, h: 1000 }, 0, 0, "#ff0000"), makeShape({ type: "rect", w: 10, h: 10 }, 0, 0, "#00ff00")]);
    const ex = extractPalette(s, 3);
    expect(ex).toContain("#ff0000");
    const pal = ["#000000", "#808080", "#ffffff"], sw = swapPalette(s, pal);
    const cols = Object.values(sw.nodes).map((n) => (n.kind === "shape" && n.fill?.type === "solid" ? n.fill.color : ""));
    expect(cols.every((c) => pal.includes(c))).toBe(true);
    // the red (darker) shape ends darker than or equal to the green one
    expect(luma(cols[0])).toBeLessThanOrEqual(luma(cols[1]));
  });
  it("moods + presets patch the look without losing fields", () => {
    const L = lookFromMood(MOODS[2], "western-story");
    expect(L.kit).toBe("western-story"); expect(L.bloom.strength).toBeGreaterThan(0); expect(L.fog).toEqual(defaultLook().fog);
    expect(applyPatch(L, { grain: { amount: 0.5 } }).grain).toEqual({ amount: 0.5, size: L.grain.size });
  });
});

describe("file format v2", () => {
  it("migrates a version 1 file (look off, camera at rest, palette) and round-trips the new fields", () => {
    const v1 = JSON.stringify({ format: "tooner2", version: 1, meta: { name: "old" }, scene: { frame: { w: 100, h: 50, bg: "#000000" }, root: ["a"], nodes: { a: { kind: "shape", geom: { type: "rect", w: 1, h: 1 }, fill: { type: "solid", color: "#ff0000" } } } } });
    const r = fromJSON(v1);
    expect(r.doc.version).toBe(VERSION);
    expect(r.doc.scene.look).toEqual(defaultLook());
    expect(r.doc.scene.camera).toEqual({ x: 0, y: 0, zoom: 1 });
    const d = newDoc();
    const n = makeShape({ type: "bezier", nodes: [{ x: 0, y: 0, ix: 0, iy: 0, ox: 10, oy: 0 }, { x: 20, y: 20, ix: -5, iy: 0, ox: 0, oy: 0 }], closed: true }, 5, 5, "#fff");
    n.fill = { type: "linear", x0: 0, y0: 0, x1: 0, y1: 10, stops: [{ at: 0, color: "#000000" }, { at: 1, color: "#ffffff" }] }; n.blend = "multiply"; n.glow = { color: "#ffaa00", size: 12, strength: 1 };
    d.scene = addNodes({ ...d.scene, camera: { x: 10, y: -5, zoom: 1.5 }, look: { ...d.scene.look, bloom: { strength: 0.7, threshold: 0.6, radius: 20 } } }, [n]);
    const back = fromJSON(toJSON(d));
    expect(back.warnings).toEqual([]);
    expect(back.doc).toEqual(d);
  });
});

describe("camera parallax", () => {
  it("depth 0 is fixed, depth 1 moves with the camera, depth 0.5 half as much; zoom scales by depth", () => {
    const cam = { x: 100, y: 0, zoom: 1 };
    expect(affApply(camAff(cam, 1920, 1080, 0), 500, 500)).toEqual([500, 500]);
    expect(affApply(camAff(cam, 1920, 1080, 1), 500, 500)[0]).toBeCloseTo(400);
    expect(affApply(camAff(cam, 1920, 1080, 0.5), 500, 500)[0]).toBeCloseTo(450);
    const z = camAff({ x: 0, y: 0, zoom: 2 }, 1920, 1080, 1);
    expect(affApply(z, 960, 540)).toEqual([960, 540]);
    expect(affApply(z, 1060, 540)[0]).toBeCloseTo(1160);
  });
  it("bezier bounds + recentre", () => {
    const r = recentre([{ x: 100, y: 100, ix: 0, iy: 0, ox: 0, oy: 0 }, { x: 200, y: 140, ix: 0, iy: 0, ox: 0, oy: 0 }], false);
    expect(r.cx).toBeCloseTo(150); expect(r.cy).toBeCloseTo(120);
    const b = geomBox({ type: "bezier", nodes: r.nodes, closed: false });
    expect(b.x0).toBeCloseTo(-50); expect(b.y1).toBeCloseTo(20);
  });
});
