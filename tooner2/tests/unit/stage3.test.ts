import { describe, expect, it } from "vitest";
import treeSvg from "../fixtures/tree-illustrator.svg?raw";
import tree2Svg from "../fixtures/tree-second.svg?raw";
import { normalizePath, parseColor, svgToParts } from "../../src/gen/svg";
import { addSource, assetFromShapes, buildUser, makeAsset, register, STD_H } from "../../src/gen/library";
import { addGenerator, defaultSpec, instances, regenerate } from "../../src/gen/generate";
import { rng } from "../../src/gen/rand";
import { emptyScene, makeShape, newDoc } from "../../src/core/doc";
import { fromJSON, toJSON } from "../../src/core/serialize";
import { geomBox } from "../../src/core/geom";
import type { ShapeNode } from "../../src/core/types";

const fx = (f: string) => (f === "tree-second.svg" ? tree2Svg : treeSvg);
const box = (d: string) => geomBox({ type: "path", d });

describe("SVG import", () => {
  it("normalises every path command to absolute M / L / C / Z (relative, H / V, S / T, arcs)", () => {
    const d = normalizePath("m10 10 h20 v20 l-5 5 c0 5 5 5 5 0 s5 -5 5 0 q5 5 10 0 t10 0 a10 10 0 0 1 20 0 z");
    expect(/^[MLCZ0-9 .\-e]+$/.test(d)).toBe(true);
    expect(d.startsWith("M 10 10 L 30 10 L 30 30")).toBe(true);
    const arc = normalizePath("M 0 0 A 50 50 0 0 1 100 0"), b = box(arc);
    expect(b.y0).toBeLessThan(-40);      // a half circle bulging up (sweep 1 in y-down = above)
  });
  it("reads colours: hex short / long, rgb(), names, none", () => {
    expect(parseColor("#abc")).toBe("#aabbcc"); expect(parseColor("rgb(255, 0, 128)")).toBe("#ff0080"); expect(parseColor("forestgreen")).toBe("#228b22"); expect(parseColor("none")).toBeNull();
  });
  it("imports an Illustrator export: style classes, layers from groups, gradient, transforms, stroke; text skipped with a warning", () => {
    const r = svgToParts(fx("tree-illustrator.svg"));
    expect(r.parts.length).toBe(5);
    expect(new Set(r.parts.map((p) => p.layer))).toEqual(new Set(["trunk", "crown"]));
    const crown = r.parts.find((p) => p.fill?.type === "linear")!;
    expect(crown.layer).toBe("crown");
    expect(crown.fill!.type === "linear" && crown.fill!.y0).toBe(50);      // the group's translate(0,-10) moved the gradient too
    expect(r.parts.find((p) => p.fill?.type === "solid" && p.fill.color === "#6fbf5a")).toBeTruthy();
    const trunk = r.parts.find((p) => p.layer === "trunk" && p.stroke)!;
    expect(trunk.stroke!.color).toBe("#3a2414"); expect(trunk.stroke!.width).toBe(2);
    expect(r.warnings.some((w) => /text/.test(w))).toBe(true);
    expect(box(crown.d).y0).toBeCloseTo(50, 0);
  });
});

describe("My library assets + automatic variation", () => {
  const a = makeAsset("Oak", svgToParts(fx("tree-illustrator.svg")).parts, "plant");
  register(a);
  it("an asset stands on its ground point, is STD_H tall and lists its colours as slots", () => {
    let y0 = Infinity, y1 = -Infinity, x0 = Infinity, x1 = -Infinity;
    for (const p of a.sources[0].parts) { const b = box(p.d); y0 = Math.min(y0, b.y0); y1 = Math.max(y1, b.y1); x0 = Math.min(x0, b.x0); x1 = Math.max(x1, b.x1); }
    expect(y1).toBeCloseTo(0, 0); expect(y1 - y0).toBeCloseTo(STD_H, 0); expect((x0 + x1) / 2).toBeCloseTo(0, 0);
    expect(a.slots).toContain("#2e6b3a"); expect(a.slots.length).toBeGreaterThanOrEqual(5);
  });
  it("variations differ from each other but stay close to the drawing (size within ~20%, base planted)", () => {
    const ctx = { size: 200, w: 0, h: 0, colors: a.slots, opts: {}, layer: 0, layers: 1, variation: 0.8 };
    const v1 = buildUser(a, rng(1), ctx), v2 = buildUser(a, rng(2), ctx);
    expect(JSON.stringify(v1.parts.map((p) => p.d))).not.toEqual(JSON.stringify(v2.parts.map((p) => p.d)));
    for (const v of [v1, v2]) {
      expect(v.h).toBeGreaterThan(200 * 0.8); expect(v.h).toBeLessThan(200 * 1.2);
      const trunk = v.parts.find((p) => p.layer === "trunk")!, b = box(trunk.d!);
      expect(Math.abs(b.y1)).toBeLessThan(3);      // still on the ground
    }
    const still = buildUser(a, rng(1), { ...ctx, variation: 0 }), still2 = buildUser(a, rng(2), { ...ctx, variation: 0 });
    expect(still.parts.map((p) => p.d)).toEqual(still2.parts.map((p) => p.d));      // variation 0 = exactly the drawing
  });
  it("generator colours recolour the slots; colour shifts per variant", () => {
    const cols = [...a.slots]; cols[a.slots.indexOf("#2e6b3a")] = "#ff0000";
    const v = buildUser(a, rng(3), { size: 200, w: 0, h: 0, colors: cols, opts: {}, layer: 0, layers: 1, variation: 0 });
    expect(v.parts.some((p) => p.fill?.type === "solid" && p.fill.color === "#ff0000")).toBe(true);
  });
  it("two drawings: layers are mixed between them", () => {
    const b = addSource(a, "Oak 2", fx("tree-second.svg")), ctx = { size: 200, w: 0, h: 0, colors: b.slots, opts: {}, layer: 0, layers: 1, variation: 0 };
    const combos = new Set<string>();
    for (let s = 1; s <= 24; s++) { const v = buildUser(b, rng(s), ctx); combos.add(v.parts.filter((p) => p.layer === "crown").length + "/" + v.parts.filter((p) => p.layer === "trunk").length); }
    expect(combos.size).toBeGreaterThanOrEqual(3);      // crown from drawing 1 or 2 x trunk from drawing 1 or 2
  });
  it("works in every generator mode with cast shadows, and scene files carry the asset", () => {
    const sp = defaultSpec(a.id, "area", undefined, { seed: 2, area: { x0: 0, y0: 600, x1: 1920, y1: 1080 } });
    const g = addGenerator(emptyScene(), sp);
    expect(g.scene.lib?.[a.id]?.name).toBe("Oak");
    const kids = (g.scene.nodes[g.id] as { children: string[] }).children.map((c) => g.scene.nodes[c] as ShapeNode);
    expect(kids.length).toBeGreaterThan(10); expect(kids.some((n) => n.name.endsWith("cast shadow"))).toBe(true);
    expect(kids.find((n) => n.motion)?.motion?.[0].type).toBe("sway");      // a plant sways
    expect(new Set(kids.filter((n) => n.name.includes("path 1")).map((n) => JSON.stringify(n.geom))).size).toBeGreaterThan(1);      // automatic variants
    const back = fromJSON(toJSON({ ...newDoc(), scene: g.scene })).doc;
    expect(back.scene.lib?.[a.id]?.sources[0].parts.length).toBe(a.sources[0].parts.length);
    expect(instances(sp).length).toBeGreaterThan(3);
    const p2 = regenerate(g.scene, g.id, { mode: "path", path: [[0, 900], [1900, 900]], pathMode: "on" });
    expect((p2.nodes[g.id] as { children: string[] }).children.length).toBeGreaterThan(5);
  });
  it("save selection as asset: shapes of any kind become one asset", () => {
    const s0 = emptyScene(), r = makeShape({ type: "rect", w: 40, h: 120, r: 6 }, 500, 500, "#7a4e2e"), e = makeShape({ type: "ellipse", rx: 80, ry: 60 }, 500, 420, "#3f8a3a");
    const sc = { ...s0, nodes: { [r.id]: r, [e.id]: e }, root: [r.id, e.id] };
    const a2 = assetFromShapes("Lollipop", sc, [r, e]);
    expect(a2.sources[0].parts.length).toBe(2); expect(a2.h).toBe(STD_H); expect(a2.slots).toEqual(["#7a4e2e", "#3f8a3a"]);
  });
});

describe("Stage 3 part 2: water + fire", async () => {
  const { ASSETS } = await import("../../src/gen/assets");
  it("water: a body with the reflection effect (box or drawn shore) + twinkling glints", () => {
    const box = ASSETS.water.build(rng(1), { size: 200, w: 1000, h: 200, colors: ASSETS.water.colors, opts: {}, layer: 0, layers: 1 });
    const body = box.parts.find((p) => p.water)!;
    expect(body.water!.reflect).toBeGreaterThan(0); expect(body.water!.fade).toBeGreaterThan(0);
    expect(box.parts.filter((p) => p.name === "glint").every((p) => p.motion?.[0].type === "twinkle")).toBe(true);
    const poly: [number, number][] = [[0, -100], [400, -150], [600, 0], [100, 0]];
    const lake = ASSETS.water.build(rng(1), { size: 200, w: 0, h: 0, colors: ASSETS.water.colors, opts: {}, layer: 0, layers: 1, poly });
    const g = geomBox({ type: "path", d: lake.parts[0].d! });
    expect(g.y0).toBeCloseTo(-150, 0); expect(g.x1).toBeCloseTo(600, 0);
    for (const p of lake.parts.filter((q) => q.name === "glint")) { expect(p.x!).toBeGreaterThan(0); expect(p.x!).toBeLessThan(600); }
  });
  it("water drawn into a path: one layer instance at the shape's corner", () => {
    const sp = defaultSpec("water", "path", undefined, { seed: 1, path: [[100, 600], [900, 600], [900, 800], [100, 800]] });
    const it = instances(sp);
    expect(it.length).toBe(1); expect(it[0].x).toBe(100); expect(it[0].y).toBe(800);
    const g = addGenerator(emptyScene(), sp), kids = (g.scene.nodes[g.id] as { children: string[] }).children.map((c) => g.scene.nodes[c] as ShapeNode);
    expect(kids[0].water).toBeTruthy();
  });
  it("fire: campfire parts, flicker on the flames (out of step), rising embers; flame only has no logs", () => {
    const camp = ASSETS.fire.build(rng(2), { size: 90, w: 0, h: 0, colors: ASSETS.fire.colors, opts: {}, layer: 0, layers: 1 });
    const fl = camp.parts.filter((p) => p.name.startsWith("flame"));
    expect(fl.length).toBe(3);
    expect(new Set(fl.map((p) => (p.motion![0] as { phase: number }).phase)).size).toBe(3);
    expect(camp.parts.filter((p) => p.name === "ember").every((p) => p.motion![0].type === "rise")).toBe(true);
    const torch = ASSETS.fire.build(rng(2), { size: 90, w: 0, h: 0, colors: ASSETS.fire.colors, opts: { style: "flame" }, layer: 0, layers: 1 });
    expect(torch.parts.some((p) => p.name === "logs" || p.name === "stones")).toBe(false);
  });
});

describe("Stage 3 part 3: buildings + props", async () => {
  const { ASSETS } = await import("../../src/gen/assets");
  const ctx = (opts: Record<string, number | string | boolean>, size = 320) => ({ size, w: 1000, h: 400, colors: ASSETS.building.colors, opts, layer: 0, layers: 1 });
  it("buildings: house / apartment / tower each have their parts; lit fraction controls the lit windows", () => {
    const names = (st: string, seed = 1) => ASSETS.building.build(rng(seed), ctx({ style: st })).parts.map((p) => p.name);
    expect(names("house")).toEqual(expect.arrayContaining(["walls", "roof", "door", "chimney", "window frames"]));
    expect(names("apartment")).toEqual(expect.arrayContaining(["walls", "cornice", "floor bands"]));
    expect(names("tower")).toEqual(expect.arrayContaining(["walls", "wall shade"]));
    const dark = ASSETS.building.build(rng(3), ctx({ style: "tower", lit: 0 })).parts, bright = ASSETS.building.build(rng(3), ctx({ style: "tower", lit: 1 })).parts;
    expect(dark.some((p) => p.name === "lit windows")).toBe(false);
    expect(bright.some((p) => p.name === "windows")).toBe(false);
    expect(bright.find((p) => p.name === "lit windows")!.glow).toBeTruthy();
    for (let s = 1; s <= 8; s++) { const it = ASSETS.building.build(rng(s), ctx({ style: "mixed" })); expect(it.parts.every((p) => (p.d ? p.d.length > 10 : true))).toBe(true); expect(Math.abs(geomBox({ type: "path", d: it.parts.find((p) => p.name === "walls")!.d! }).y1)).toBeLessThan(1); }
  });
  it("skyline layers fade toward the haze; lamps have glass with glow + light cone; fences tile along a path", () => {
    const sky = ASSETS.skyline.build(rng(1), { size: 400, w: 1920, h: 400, colors: ASSETS.skyline.colors, opts: {}, layer: 0, layers: 3 });
    expect(sky.parts[0].d!.length).toBeGreaterThan(100);
    const lamp = ASSETS.lamp.build(rng(1), { size: 170, w: 0, h: 0, colors: ASSETS.lamp.colors, opts: { style: "double" }, layer: 0, layers: 1 });
    expect(lamp.parts.filter((p) => p.name === "light cone").length).toBe(2);
    expect(lamp.parts.find((p) => p.name === "lamp glass")!.glow).toBeTruthy();
    const sp = defaultSpec("fence", "path", undefined, { seed: 1, path: [[0, 900], [1000, 900]], pathMode: "on" });
    const it = instances(sp), step = sp.size * 1.2;
    expect(it.length).toBeGreaterThanOrEqual(Math.floor(1000 / step));
    for (let i = 1; i < it.length; i++) expect(it[i].x - it[i - 1].x).toBeLessThanOrEqual(step + 1e-6);      // panels touch: no gaps
  });
});
