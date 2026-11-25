import { describe, expect, it } from "vitest";
import { ASSET_LIST, ASSETS } from "../../src/gen/assets";
import { addGenerator, bake, defaultSpec, instances, lockItems, regenerate, reroll } from "../../src/gen/generate";
import { contour, metaballs, area } from "../../src/gen/field";
import { poisson, rng } from "../../src/gen/rand";
import { quickScene } from "../../src/gen/quick";
import { THEME_IDS } from "../../src/gen/themes";
import { drift, swayBend, twinkle, windAt } from "../../src/core/motion";
import { emptyScene, itemOf, newDoc } from "../../src/core/doc";
import { fromJSON, toJSON } from "../../src/core/serialize";
import { geomBox } from "../../src/core/geom";
import type { ShapeNode } from "../../src/core/types";

const nums = (d: string) => (d.match(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi) || []).map(Number);

describe("nature library", () => {
  it("every asset builds parts with real, finite geometry (several seeds)", () => {
    for (const a of ASSET_LIST) for (let seed = 1; seed <= 6; seed++) {
      const sp = { ...defaultSpec(a.id, "single"), seed };
      const it = a.build(rng(seed), { size: sp.size, w: 1920, h: 600, colors: sp.colors, opts: {}, layer: 0, layers: 1 });
      expect(it.parts.length, a.id).toBeGreaterThan(0);
      expect(it.h, a.id).toBeGreaterThan(0);
      for (const p of it.parts) {
        const g = p.geom ?? { type: "path" as const, d: p.d! };
        if (g.type === "path") { const n = nums(g.d); expect(n.length, `${a.id} ${p.name}`).toBeGreaterThanOrEqual(6); /* a triangle (tent front) is 3 points */ expect(n.every(Number.isFinite), `${a.id} ${p.name}`).toBe(true); expect(g.d.startsWith("M"), `${a.id} ${p.name}`).toBe(true); }
        const b = geomBox(g); expect(b.x1 - b.x0 + b.y1 - b.y0, `${a.id} ${p.name} box`).toBeGreaterThan(0.5);
      }
    }
  });
  it("items stand on the ground: nothing of a tree / rock / bush reaches far below its origin", () => {
    for (const id of ["pine", "roundtree", "bush", "rock", "grass", "flowers", "cactus"] as const) {
      const it = ASSETS[id].build(rng(4), { size: 100, w: 0, h: 0, colors: ASSETS[id].colors, opts: {}, layer: 0, layers: 1 });
      for (const p of it.parts) if (p.name !== "shadow" || id === "bush" || id === "rock") { const b = geomBox(p.geom ?? { type: "path", d: p.d! }); expect(b.y1, `${id} ${p.name}`).toBeLessThan(25); }
    }
  });
});

describe("blue noise + contours", () => {
  it("Poisson points keep their spacing and fill the box", () => {
    const pts = poisson(rng(3), 0, 0, 1000, 500, () => 40);
    let minD = Infinity;
    for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) minD = Math.min(minD, Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1]));
    expect(minD).toBeGreaterThanOrEqual(39.9);
    expect(pts.length).toBeGreaterThan(160);      // dense packing ~ 0.6-0.7 / r^2
  });
  it("marching squares traces one closed loop around one ball (radius ~ r)", () => {
    const loops = contour(metaballs([[0, 0, 50]]), -60, -60, 60, 60, 2, 0.372);
    expect(loops.length).toBe(1);
    expect(Math.sqrt(Math.abs(area(loops[0])) / Math.PI)).toBeCloseTo(50, -0.5);
  });
});

describe("generators", () => {
  it("are deterministic: same spec = same scene geometry; reroll differs", () => {
    const sp = defaultSpec("pine", "area", undefined, { seed: 42, area: { x0: 0, y0: 600, x1: 1920, y1: 1000 } });
    const a = addGenerator(emptyScene(), sp), b = addGenerator(emptyScene(), sp);
    const geo = (s: typeof a.scene, id: string) => (s.nodes[id] as { children: string[] }).children.map((c) => { const n = s.nodes[c] as ShapeNode; return [n.t.x, n.t.y, JSON.stringify(n.geom)]; });
    expect(geo(a.scene, a.id)).toEqual(geo(b.scene, b.id));
    const c = reroll(a.scene, a.id);
    expect(geo(c, a.id)).not.toEqual(geo(a.scene, a.id));
  });
  it("area: far items are smaller and get the far depth; items are sorted back to front", () => {
    const sp = defaultSpec("roundtree", "area", undefined, { seed: 5, area: { x0: 0, y0: 500, x1: 1920, y1: 1000 }, depthFar: 0.6, depthNear: 1 });
    const it = instances(sp);
    expect(it.length).toBeGreaterThan(5);
    for (let i = 1; i < it.length; i++) expect(it[i].y).toBeGreaterThanOrEqual(it[i - 1].y);
    const top = it.filter((q) => q.y < 600), bot = it.filter((q) => q.y > 900);
    const avg = (l: typeof it, f: (q: (typeof it)[0]) => number) => l.reduce((s, q) => s + f(q), 0) / l.length;
    expect(avg(top, (q) => q.s)).toBeLessThan(avg(bot, (q) => q.s));
    expect(avg(top, (q) => q.depth)).toBeLessThan(0.75);
  });
  it("reuses a few variants (few unique bitmaps) and regenerate keeps locked items", () => {
    const sp = defaultSpec("grass", "area", undefined, { seed: 9, area: { x0: 0, y0: 800, x1: 1920, y1: 1080 } });
    let { scene, id } = addGenerator(emptyScene(), sp);
    const kids = (s: typeof scene) => (s.nodes[id] as { children: string[] }).children.map((c) => s.nodes[c] as ShapeNode);
    const uniq = new Set(kids(scene).map((n) => JSON.stringify(n.geom)));
    expect(kids(scene).length).toBeGreaterThan(100);
    expect(uniq.size).toBeLessThanOrEqual(2 * 16);
    const one = kids(scene)[10], item = itemOf(scene, one.id);
    expect(item.length).toBe(2);      // grass = 2 parts
    scene = lockItems(scene, [one.id], true);
    const after = reroll(scene, id), keptIds = kids(after).map((n) => n.id);
    for (const pid of item) expect(keptIds).toContain(pid);
    expect(kids(after).filter((n) => n.locked).length).toBe(2);
  });
  it("brush points are stable: adding points keeps the old items' look", () => {
    const sp = defaultSpec("flowers", "brush", undefined, { seed: 3, points: [{ x: 100, y: 900, s: 1, seed: 11 }, { x: 300, y: 920, s: 1, seed: 12 }] });
    const a = addGenerator(emptyScene(), sp);
    const b = regenerate(a.scene, a.id, { points: [...sp.points!, { x: 500, y: 910, s: 1, seed: 13 }] });
    const geo = (s: typeof b) => (s.nodes[a.id] as { children: string[] }).children.map((c) => s.nodes[c] as ShapeNode).filter((n) => n.gi! < 2).map((n) => JSON.stringify(n.geom));
    expect(geo(b)).toEqual(geo(a.scene));
  });
  it("bake removes the generator but keeps the shapes; files keep generators + motion + wind", () => {
    const sp = defaultSpec("pine", "single", undefined, { seed: 1, points: [{ x: 500, y: 900, s: 1, seed: 1 }] });
    const a = addGenerator(emptyScene(), sp);
    const doc = { ...newDoc(), scene: { ...a.scene, wind: { strength: 1.2, direction: -1, gustSize: 500, gustSpeed: 90 } } };
    const back = fromJSON(toJSON(doc)).doc;
    expect((back.scene.nodes[a.id] as { gen?: unknown }).gen).toEqual(sp);
    expect(back.scene.wind.strength).toBe(1.2);
    const kid = (back.scene.nodes[a.id] as { children: string[] }).children.map((c) => back.scene.nodes[c] as ShapeNode).find((n) => n.motion);
    expect(kid?.motion?.[0].type).toBe("sway");
    const baked = bake(a.scene, a.id);
    expect((baked.nodes[a.id] as { gen?: unknown }).gen).toBeUndefined();
    expect(Object.keys(baked.nodes).length).toBe(Object.keys(a.scene.nodes).length);
  });
  it("version 2 files open with a default wind", () => {
    const raw = JSON.parse(toJSON(newDoc())); raw.version = 2; delete raw.scene.wind;
    expect(fromJSON(JSON.stringify(raw)).doc.scene.wind.strength).toBe(0.5);
  });
  it("quick scenes: every kind and time of day builds fast, and two builds differ", () => {
    for (const k of ["forest", "meadow", "mountains"] as const) for (const t of THEME_IDS) {
      const T0 = performance.now(), s = quickScene(k, t, emptyScene()), ms = performance.now() - T0;
      expect(Object.keys(s.nodes).length, `${k} ${t}`).toBeGreaterThan(100);
      expect(ms, `${k} ${t} ms`).toBeLessThan(1500);
    }
    const pos = (s: ReturnType<typeof quickScene>) => Object.values(s.nodes).filter((n) => n.kind === "shape").slice(0, 200).map((n) => n.t.x.toFixed(1)).join();
    expect(pos(quickScene("forest", "day", emptyScene()))).not.toEqual(pos(quickScene("forest", "day", emptyScene())));
  });
});

describe("motion", () => {
  const w = { strength: 1, direction: 1, gustSize: 600, gustSpeed: 120 };
  it("wind blows the set way, gusts travel with time, and calm = no bend", () => {
    let pos = 0; for (let x = 0; x < 2000; x += 50) if (windAt(w, x, 0) > 0) pos++;
    expect(pos).toBe(40);
    expect(windAt({ ...w, direction: -1 }, 300, 1)).toBeLessThan(0);
    expect(windAt(w, 300, 5)).toBeCloseTo(windAt(w, 300 - 120 * 5, 0), 6);      // the gust pattern moves at gustSpeed
    expect(swayBend({ ...w, strength: 0 }, 100, 3, 200, 1, 0.5, 0.3)).toBeCloseTo(0, 6);
    const b = swayBend(w, 100, 3, 200, 1, 0.5, 0.3);
    expect(Math.abs(b)).toBeGreaterThan(1); expect(Math.abs(b)).toBeLessThan(200);
  });
  it("twinkle stays in 0..1, drift loops inside its range", () => {
    for (let t = 0; t < 10; t += 0.37) { const v = twinkle(t, 0.6, 0.5, 0.2); expect(v).toBeGreaterThanOrEqual(0.4 - 1e-9); expect(v).toBeLessThanOrEqual(1); }
    for (let t = 0; t < 200; t += 13) { const x = drift(500, t, 20, -100, 2020); expect(x).toBeGreaterThanOrEqual(-100); expect(x).toBeLessThan(2020); }
    expect(drift(500, 0, 20, -100, 2020)).toBe(500);
  });
});

describe("round 2: shadows, edges, symbol edits, paths, delete", () => {
  it("cast shadow = the item's silhouette laid on the ground (sharp / soft / off, direction)", async () => {
    const { shadowPart, buildVariant, DEFAULT_SHADOW } = await import("../../src/gen/generate");
    const it = buildVariant({ ...defaultSpec("roundtree", "single"), seed: 2 }, 0);
    const soft = shadowPart(it, { ...DEFAULT_SHADOW, type: "soft", angle: 0 }, 1)!, sharp = shadowPart(it, { ...DEFAULT_SHADOW, type: "sharp", angle: 180 }, 1)!;
    expect(soft.geom!.type).toBe("multi");
    expect(soft.blur).toBeGreaterThan(0); expect(sharp.blur).toBeUndefined();
    const bs = geomBox(soft.geom!), bl = geomBox(sharp.geom!);
    expect(bs.x1).toBeGreaterThan(it.h * 0.5);      // angle 0 = to the right, about length x height long
    expect(bl.x0).toBeLessThan(-it.h * 0.5);        // 180 = to the left
    expect(bs.y1 - bs.y0).toBeLessThan(it.h * 0.4); // flat on the ground
    expect(shadowPart(it, { ...DEFAULT_SHADOW, type: "off" }, 1)).toBeNull();
  });
  it("edge styles: sharp = only straight lines, rough = more curve segments, smooth = unchanged", async () => {
    const { edgeD, circleD } = await import("../../src/gen/field");
    const d = circleD(0, 0, 100);
    expect(edgeD(d, "smooth", 2)).toBe(d);
    const sh = edgeD(d, "sharp", 2);
    expect(sh.includes("C")).toBe(false); expect((sh.match(/L/g) || []).length).toBeGreaterThan(5);
    expect((edgeD(d, "rough", 2, 1).match(/C/g) || []).length).toBeGreaterThan(8);
  });
  it("symbol edits move / size / erase items and survive a regenerate", () => {
    const sp = defaultSpec("rock", "area", undefined, { seed: 4, area: { x0: 0, y0: 600, x1: 1920, y1: 1080 } });
    const a = addGenerator(emptyScene(), sp), list = instances(sp);
    const one = list[3], edits = { [one.gi]: { dx: 50, s: 2 }, [list[4].gi]: { del: true } };
    const b = regenerate(a.scene, a.id, { edits }), list2 = instances({ ...sp, edits });
    const moved = list2.find((q) => q.gi === one.gi)!;
    expect(moved.x).toBeCloseTo(one.x + 50, 6); expect(moved.s).toBeCloseTo(one.s * 2, 6);
    expect(list2.some((q) => q.gi === list[4].gi)).toBe(false);
    const c = regenerate(b, a.id, { colors: ["#111111", "#222222", "#333333"] });
    expect((c.nodes[a.id] as { gen: { edits: unknown } }).gen.edits).toEqual(edits);
  });
  it("path scatter: on the line / filling a closed shape (biggest in the middle) / in a band under it", () => {
    const line: [number, number][] = [[0, 500], [1000, 500]];
    const on = instances(defaultSpec("pine", "path", undefined, { seed: 1, path: line, pathMode: "on" }));
    expect(on.length).toBeGreaterThan(4); expect(on.every((q) => Math.abs(q.y - 500) < 1e-6)).toBe(true);
    const sq: [number, number][] = [[0, 0], [800, 0], [800, 800], [0, 800]];
    const fill = instances(defaultSpec("bush", "path", undefined, { seed: 1, path: sq, pathMode: "fill" }));
    expect(fill.every((q) => q.x > 0 && q.x < 800 && q.y > 0 && q.y < 800)).toBe(true);
    const mid = fill.filter((q) => Math.hypot(q.x - 400, q.y - 400) < 150), edge = fill.filter((q) => Math.min(q.x, q.y, 800 - q.x, 800 - q.y) < 80);
    const avg = (l: typeof fill) => l.reduce((s, q) => s + q.persp, 0) / l.length;
    expect(avg(mid)).toBeGreaterThan(avg(edge));
    const under = instances(defaultSpec("grass", "path", undefined, { seed: 1, path: line, pathMode: "under", band: 200 }));
    expect(under.length).toBeGreaterThan(10); expect(under.every((q) => q.y >= 500 && q.y <= 700)).toBe(true);
  });
  it("delete: erased items stay erased, an emptied generator goes away", async () => {
    const { deleteSelection } = await import("../../src/core/doc");
    const sp = defaultSpec("rock", "single", undefined, { seed: 1, points: [{ x: 100, y: 900, s: 1, seed: 1 }, { x: 400, y: 900, s: 1, seed: 2 }] });
    const a = addGenerator(emptyScene(), sp);
    const kidsOf = (s: typeof a.scene) => (s.nodes[a.id] as { children: string[] }).children.map((c) => s.nodes[c] as ShapeNode);
    const first = kidsOf(a.scene).filter((n) => n.gi === 0).map((n) => n.id);
    const b = deleteSelection(a.scene, first);
    expect(new Set(kidsOf(reroll(b, a.id)).map((n) => n.gi))).toEqual(new Set([1]));
    const c = deleteSelection(b, kidsOf(b).map((n) => n.id));
    expect(c.nodes[a.id]).toBeUndefined(); expect(c.root.length).toBe(0);
  });
});
