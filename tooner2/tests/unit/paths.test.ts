// Editable paths: parse / write, geometry -> anchors, split keeps the curve, homography corners, warp at bend 0 = no change.
import { describe, expect, it } from "vitest";
import { geomToPaths, homography, mapPaths, parseD, splitSeg, toD, warpFn } from "../../src/core/paths";
import { cubicAt } from "../../src/core/geom";

describe("Editable paths", () => {
  it("path data round-trips (closing point merged into the first)", () => {
    const d = "M 0 0 L 10 0 C 15 0 20 5 20 10 L 0 10 Z", sp = parseD(d);
    expect(sp[0].closed).toBe(true); expect(sp[0].nodes.length).toBe(4);
    expect(parseD(toD(sp))[0].nodes.map((q) => [q.x, q.y])).toEqual(sp[0].nodes.map((q) => [q.x, q.y]));
  });
  it("rect / ellipse / star become anchors", () => {
    expect(geomToPaths({ type: "rect", w: 20, h: 10 })[0].nodes.length).toBe(4);
    expect(geomToPaths({ type: "ellipse", rx: 5, ry: 5 })[0].nodes.length).toBe(4);
    expect(geomToPaths({ type: "polygon", sides: 5, radius: 10, star: 0.5 })[0].nodes.length).toBe(10);
  });
  it("splitting a curve keeps its shape", () => {
    const s = parseD("M 0 0 C 0 10 20 10 20 0")[0], a = s.nodes[0], b = s.nodes[1], mid = cubicAt([a.x, a.y], [a.x + a.ox, a.y + a.oy], [b.x + b.ix, b.y + b.iy], [b.x, b.y], 0.5);
    const t = splitSeg(s, 0, 0.5);
    expect(t.nodes.length).toBe(3); expect(t.nodes[1].x).toBeCloseTo(mid[0]); expect(t.nodes[1].y).toBeCloseTo(mid[1]);
  });
  it("subdividing for curved maps makes equal parts", () => {
    const sp = mapPaths(parseD("M 0 0 L 60 0"), (x, y) => [x, y], 6)[0];
    expect(sp.nodes.map((q) => Math.round(q.x))).toEqual([0, 10, 20, 30, 40, 50, 60]);
  });
  it("homography maps the unit square to the quad; warp at bend 0 changes nothing", () => {
    const H = homography([[0, 0], [100, 10], [90, 80], [5, 100]]);
    expect(H(1, 0)[0]).toBeCloseTo(100); expect(H(1, 1)[1]).toBeCloseTo(80); expect(H(0, 1)[0]).toBeCloseTo(5);
    const f = warpFn("arc", 0, { x0: 0, y0: 0, x1: 100, y1: 50 });
    expect(f(30, 20)[0]).toBeCloseTo(30); expect(f(30, 20)[1]).toBeCloseTo(20);
  });
});

describe("Path bands (roads, dirt, bricks)", () => {
  it("the band widens toward the viewer and its details follow the path", async () => {
    const { bandFrames, road } = await import("../../src/gen/band");
    const ctx = { size: 300, w: 0, h: 0, colors: ["#333333", "#ffffff", "#ffcc00", "#888888", "#222222", "#cccccc"], opts: { width: 300, far: 0.1 }, layer: 0, layers: 1, poly: [[1500, 300], [1200, 600], [960, 1080]] as [number, number][] };
    const F = bandFrames(ctx.poly, ctx as never);
    expect(F[0].w).toBeLessThan(40); expect(F[F.length - 1].w).toBeGreaterThan(280);
    const { rng } = await import("../../src/gen/rand");
    const it = road(rng(1), ctx as never), dashes = it.parts.find((p) => p.name === "centre line")!.d!.split("M").length - 1;
    expect(dashes).toBeGreaterThan(5);
    expect(it.parts.some((p) => p.name === "asphalt")).toBe(true);
  });
  it("a road generator is one band along its path; with the 3/4 ground its width follows the ground", async () => {
    const { addGenerator, defaultSpec, setGround } = await import("../../src/gen/generate");
    const { emptyScene } = await import("../../src/core/doc");
    let s = addGenerator(emptyScene(), defaultSpec("road", "path", undefined, { path: [[900, 500], [960, 1000]], opts: { width: 300 } })).scene;
    expect(Object.values(s.nodes).filter((n) => n.kind === "shape" && n.name.endsWith("asphalt")).length).toBe(1);
    s = setGround(s, { on: true, horizon: 450, far: 0.1, grid: true });
    expect(Object.values(s.nodes).some((n) => n.kind === "shape" && n.name.endsWith("asphalt"))).toBe(true);
  });
});

describe("Curved maps stay fast (no freeze on repeated perspective / warp)", () => {
  it("a 2000-point path warped 3 times in a row: fast, and the points do not multiply", () => {
    const pts = Array.from({ length: 2000 }, (_, i) => { const a = (i / 2000) * Math.PI * 2; return `${Math.cos(a) * 300} ${Math.sin(a) * 200}`; });
    let sp = parseD("M " + pts.join(" L ") + " Z");
    const t = performance.now(), f = warpFn("arc", 0.5, { x0: -300, y0: -200, x1: 300, y1: 200 });
    for (let k = 0; k < 3; k++) sp = mapPaths(sp, f, 6);
    expect(performance.now() - t).toBeLessThan(500);
    expect(sp[0].nodes.length).toBeLessThan(2000 * 2);
  });
});

describe("Warp / perspective on every library object", () => {
  it("generated items of every built-in asset become editable shapes and bend", async () => {
    const { emptyScene } = await import("../../src/core/doc");
    const { addGenerator, defaultSpec } = await import("../../src/gen/generate");
    const { applyMap, selectionBox } = await import("../../src/ui/transformTool");
    const ids = ["pine", "roundtree", "bush", "cactus", "rock", "grass", "flowers", "cloud", "mountains", "hills", "moon", "water", "fire", "building", "skyline", "lamp", "bench", "fence", "tent", "road", "dirtpath", "bricks"] as const;
    for (const a of ids) {
      const r = addGenerator(emptyScene(), (a === "road" || a === "dirtpath" || a === "bricks" ? defaultSpec(a, "path", undefined, { path: [[200, 800], [600, 650], [1000, 500]] }) : defaultSpec(a, "single", undefined, { points: [{ x: 600, y: 600, s: 1, seed: 3 }] })));
      const b = selectionBox(r.scene, [r.id]); expect(b, a).toBeTruthy();
      const f = warpFn("arc", 0.6, b!, false);
      const out = applyMap(r.scene, [r.id], { kind: "curve", f, subdiv: 6 });
      expect(out.sel?.length, a).toBeGreaterThan(0);
      for (const gid of out.sel!) {
        const g = out.scene.nodes[gid]; expect(g?.kind, a).toBe("group");
        for (const c of (g as { children: string[] }).children) { const n = out.scene.nodes[c]; expect(n.kind === "shape" && n.geom.type, a).toBe("path"); expect(n.kind === "shape" && n.gi, a).toBeUndefined(); }
      }
      const b2 = selectionBox(out.scene, out.sel!); expect(b2, a).toBeTruthy();
      expect(Math.abs(b2!.y0 - b!.y0) + Math.abs(b2!.y1 - b!.y1) + Math.abs(b2!.x0 - b!.x0), a).toBeGreaterThan(0.5);      // it actually bent
    }
  });
});

describe("Liquify brush", () => {
  const circle = () => geomToPaths({ type: "ellipse", rx: 100, ry: 100 });
  const pts = (sp: ReturnType<typeof circle>) => sp[0].nodes;
  it("push moves the points under the brush along the drag, not the others", async () => {
    const { dab } = await import("../../src/ui/liquifyTool");
    const sp = circle(); dab(sp, "push", 100, 0, 60, 1, 30, 0);
    expect(pts(sp)[0].x).toBeGreaterThan(140); expect(pts(sp)[2].x).toBe(-100);
  });
  it("pucker pulls in, bloat pushes out, twirl turns", async () => {
    const { dab } = await import("../../src/ui/liquifyTool");
    let sp = circle(); dab(sp, "pucker", 0, 0, 300, 1); expect(Math.hypot(pts(sp)[0].x, pts(sp)[0].y)).toBeLessThan(100);
    sp = circle(); dab(sp, "bloat", 0, 0, 300, 1); expect(Math.hypot(pts(sp)[0].x, pts(sp)[0].y)).toBeGreaterThan(100);
    sp = circle(); dab(sp, "twirl", 0, 0, 300, 1); expect(Math.abs(pts(sp)[0].y)).toBeGreaterThan(5); expect(Math.hypot(pts(sp)[0].x, pts(sp)[0].y)).toBeCloseTo(100, 3);
  });
});

describe("parseD reads every path command", () => {
  it("Q / T / S / H / V, relative commands and repeated coordinates", () => {
    const q = parseD("M 0 0 Q 50 -100 100 0 T 200 0 Z"); expect(q[0].nodes.length).toBe(3); expect(q[0].closed).toBe(true);
    expect(q[0].nodes[0].oy).toBeCloseTo(-66.667, 2);
    const r = parseD("m 10 10 h 20 v 20 l -20 0 z"); expect(r[0].nodes.map((v) => [v.x, v.y])).toEqual([[10, 10], [30, 10], [30, 30], [10, 30]]);
    const l = parseD("M 0 0 L 1 2 3 4 5 6"); expect(l[0].nodes.length).toBe(4);
    const c = parseD("M 0 0 C 0 10 10 10 10 0 S 20 -10 20 0"); expect(c[0].nodes.length).toBe(3); expect(c[0].nodes[1].ox).toBeCloseTo(0); expect(c[0].nodes[1].oy).toBeCloseTo(-10);
  });
});
