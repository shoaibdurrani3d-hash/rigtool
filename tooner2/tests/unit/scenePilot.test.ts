// E6 scenery by the mouse: a recorded performance (cursor + button per frame) -> gusts / scene wind keys, camera shakes, light / lamp keys,
// cloud keys, physics (drop, shatter, throw, magnet). Events are markers on the "scene:" track and computed per frame.
import { describe, expect, it } from "vitest";
import { addNodes, emptyScene } from "../../src/core/doc";
import { applyPose, getProp, moveKeys, MODK, newAnim, poseNode, readVal, SCK, setProp, WINDK, valueAt, LITK } from "../../src/core/anim";
import type { GroupNode, Scene, ShapeNode } from "../../src/core/types";
import { SCENE_DEFAULT, SCENE_PROFILES, gustAt, gustField, sceneShake, sceneTake, lightTargets, upScene, type SIn, type SceneOpts } from "../../src/core/scenePilot";
import { physicsAt } from "../../src/core/physics";
import { swayBend } from "../../src/core/motion";
import { CHAR_EXAMPLES } from "../../src/modes/charExamples";
import { presetsOf } from "../../src/ui/presetStore";

const box = (id: string, x: number, y: number, name = id): ShapeNode => ({ id, kind: "shape", name, parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x, y, rot: 0, sx: 1, sy: 1 }, geom: { type: "rect", w: 80, h: 60 }, fill: { type: "solid", color: "#888888" }, stroke: null });
const grp = (id: string, name: string, asset: string, x = 0): GroupNode => ({ id, kind: "group", name, parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x, y: 0, rot: 0, sx: 1, sy: 1 }, children: [], gen: { asset } as never });
const scene = (): Scene => ({ ...emptyScene(), anim: { ...newAnim(), frames: 200 } });
const OFF: SceneOpts = { ...SCENE_DEFAULT, wind: false, shake: false, light: false, sky: false };
const still = (n: number, x = 500, y = 500): SIn[] => Array.from({ length: n }, () => ({ x, y, down: false }));
// a performance: a list of segments
const perf = (...segs: SIn[][]) => segs.flat();
const drag = (x0: number, y0: number, dx: number, n: number): SIn[] => Array.from({ length: n }, (_, i) => ({ x: x0 + dx * i, y: y0, down: true }));
const click = (x: number, y: number): SIn[] => [{ x, y, down: true }, { x, y, down: true }, { x, y, down: false }];

describe("wind", () => {
  it("a swipe = one gust event (a marker key on the scene track) that blows along the swipe at its speed, then calms down", () => {
    const fr = perf(still(5, 100, 800), drag(100, 800, 30, 30), still(40, 1000, 800)), r = sceneTake(scene(), fr, { ...OFF, wind: true, wStr: 1, gustW: 200, calm: 20 }, 10);
    const s = r.scene, mk = s.anim!.tracks[SCK].gust; expect(mk.length).toBe(1); expect(mk[0].f).toBe(15); expect(s.anim!.gusts![0].pts.length).toBe(30);
    const at = (f: number, x: number) => gustAt(gustField(s, f), x, 800);
    expect(at(15 + 5, 250)).toBeGreaterThan(0.3);      // passes x 250 around frame 5 of the swipe: blowing to the right
    expect(Math.abs(at(15 + 5, 900))).toBeLessThan(0.01);      // not there yet
    expect(at(15 + 26, 900)).toBeGreaterThan(0.3);      // reaches x 900 later
    expect(Math.abs(at(15 + 100, 250))).toBeLessThan(0.001);      // calm again
    expect(Math.abs(at(15 + 5, 250 + 0) - gustAt(gustField(s, 20), 250, 2000))).toBeGreaterThan(0.3);      // only near the swipe
    const back = sceneTake(scene(), perf(still(3), drag(1000, 800, -30, 20)), { ...OFF, wind: true }, 0).scene; expect(gustAt(gustField(back, 8), 1000 - 30 * 6, 800)).toBeLessThan(-0.3);      // a swipe to the left blows left
    expect(swayBend(s.wind, 250, 1, 100, 1, 0.5, 0.3, 0.6, 0.3, 1.5)).toBeGreaterThan(swayBend(s.wind, 250, 1, 100, 1, 0.5, 0.3, 0.6, 0.3, 0) + 20);      // the plant bends more in it
  });
  it("a slow swipe (a sample on every frame, close together) blows no harder than its Strength allows", () => {
    const s = sceneTake(scene(), perf(still(3), drag(300, 700, 4, 80)), { ...OFF, wind: true, wStr: 1.2, gustW: 300 }, 0).scene;
    let mx = 0; for (let f = 0; f < 140; f += 3) for (let x = 200; x <= 800; x += 50) mx = Math.max(mx, Math.abs(gustAt(gustField(s, f), x, 700)));
    expect(mx).toBeGreaterThan(0.3); expect(mx).toBeLessThanOrEqual(1.2 * 1.6 + 1e-9);
  });
  it("Mouse speed mode: keys on the scene wind (Cartoon Animator's rule: slow = breeze, fast = strong, left / right = direction)", () => {
    const fr = perf(Array.from({ length: 20 }, (_, i) => ({ x: 500 + i * 2, y: 500, down: false })), Array.from({ length: 20 }, (_, i) => ({ x: 540 - i * 60, y: 500, down: false })));
    const s = sceneTake(scene(), fr, { ...OFF, wind: true, wMode: "speed" }, 0).scene, tr = s.anim!.tracks[WINDK];
    expect(Number(valueAt(tr.strength, 15))).toBeLessThan(0.4); expect(Number(valueAt(tr.strength, 38))).toBeGreaterThan(1); expect(valueAt(tr.direction, 10)).toBe(1); expect(valueAt(tr.direction, 38)).toBe(-1);
    expect(applyPose(s, 38).wind.strength).toBeCloseTo(Number(valueAt(tr.strength, 38)), 6); expect(readVal(applyPose(s, 38), WINDK, "direction")).toBe(-1);      // the pose writes it into the scene
  });
});

describe("shake, light, sky", () => {
  it("a click = a camera shake burst that settles; holding = a wobble while held; moving the marker moves it", () => {
    const fr = perf(still(10), click(500, 500), still(30), Array.from({ length: 20 }, () => ({ x: 500, y: 500, down: true })), still(5));
    const s = sceneTake(scene(), fr, { ...OFF, shake: true, hold: true }, 0).scene, fps = 24, sh = (f: number) => sceneShake(s, f / fps);
    expect(s.anim!.tracks[SCK].shake.length).toBe(3);      // burst + burst + hold
    expect(Math.max(...[11, 12, 13].map((f) => Math.hypot(sh(f).dx, sh(f).dy)))).toBeGreaterThan(5); expect(Math.hypot(sh(40).dx, sh(40).dy)).toBeLessThan(0.5); expect(sh(5).dx).toBe(0);
    const moved = moveKeys(s, [{ id: SCK, p: "shake", f: 10 }], 20), sm = (f: number) => sceneShake(moved, f / fps);      // drag the marker 20 frames later on the timeline
    expect(Math.hypot(sm(12).dx, sm(12).dy)).toBe(0); expect(Math.hypot(sm(32).dx, sm(32).dy)).toBeCloseTo(Math.hypot(sh(12).dx, sh(12).dy), 6);
    expect(Math.max(...[50, 52, 54, 56, 58, 60].map((f) => Math.hypot(sh(f).dx, sh(f).dy)))).toBeGreaterThan(2); expect(Math.hypot(sh(80).dx, sh(80).dy)).toBe(0);      // the hold keeps shaking while held, then stops
  });
  it("💡 the cursor near the light = brighter; a click = a flash; it ends as it was", () => {
    let s = scene(); s = { ...s, lights: [{ id: "L1", type: "point", name: "Lamp light", on: true, x: 500, y: 300, angle: 0, color: "#ffd27a", intensity: 1, radius: 400, spread: 40, rim: 0, halo: 0, link: "all", ids: [] }] };
    expect(lightTargets(s).map((q) => q.id)).toEqual([LITK + "L1"]);
    const fr = perf(Array.from({ length: 20 }, (_, i) => ({ x: 500 + i * 40, y: 300, down: false })), click(1300, 300), still(20, 1300, 300));
    const r = sceneTake(s, fr, { ...OFF, light: true, range: 600 }, 0).scene, tr = r.anim!.tracks[LITK + "L1"].intensity, v = (f: number) => Number(valueAt(tr, f));
    expect(v(0)).toBeCloseTo(1, 2); expect(v(19)).toBeLessThan(0.45); expect(v(21)).toBeGreaterThan(v(19) * 2); expect(v(80)).toBeCloseTo(1, 6);
  });
  it("🏮 a lamp drawn by the Lamp generator: its brightness ('glow') is keyed", () => {
    let s = scene(); const g = grp("lamp", "Lamp", "lamp"); s = addNodes(s, [g]); s = addNodes(s, [box("gl", 600, 300, "Lamp 1 · lamp glass")], "lamp");
    expect(getProp(s.nodes.lamp, "glow")).toBe(1); expect(getProp(s.nodes.gl, "glow")).toBeUndefined(); expect(getProp(setProp(s.nodes.lamp, "glow", 0.4), "glow")).toBe(0.4);
    const r = sceneTake(s, perf(still(10, 600, 300), still(10, 1500, 300)), { ...OFF, light: true, flash: false, range: 500 }, 0).scene, tr = r.anim!.tracks.lamp.glow;
    expect(Number(valueAt(tr, 5))).toBeCloseTo(1, 2); expect(Number(valueAt(tr, 15))).toBeCloseTo(0.35, 2);
  });
  it("☁ the clouds follow the mouse left / right, lagging", () => {
    let s = scene(); s = addNodes(s, [grp("cl", "Clouds", "cloud", 0)]);
    const r = sceneTake(s, Array.from({ length: 40 }, (_, i) => ({ x: 500 + Math.min(i, 10) * 30, y: 200, down: false })), { ...OFF, sky: true, skyLazy: 70 }, 0).scene, x = (f: number) => poseNode(r, r.nodes.cl, f).t.x;
    expect(x(10)).toBeGreaterThan(30); expect(x(10)).toBeLessThan(300); expect(x(39)).toBeGreaterThan(280);
  });
});

describe("physics", () => {
  it("click › Drop it: it stays until the click, then falls and lands on the floor", () => {
    let s = scene(); s = addNodes(s, [box("ball", 500, 300)]);
    const r = sceneTake(s, perf(still(10), click(500, 300), still(5)), { ...OFF, click: "drop" }, 0, { pick: (x, y) => (Math.hypot(x - 500, y - 300) < 50 ? "ball" : null) }).scene;
    const low = sceneTake(s, perf(still(3), click(500, 300)), { ...OFF, click: "drop" }, 0, { pick: () => "ball", box: () => [460, 1040, 540, 1075] }).scene.mods!.find((m) => m.type === "collide")!;
    expect(low.p.floor).toBe(1075);      // an object standing lower than 96% of the frame keeps its own bottom as the floor (it is not lifted)
    const g = r.mods!.find((m) => m.type === "gravity")!; expect(g.p.from).toBe(10); expect(r.mods!.some((m) => m.type === "collide")).toBe(true);
    const dy = (f: number) => physicsAt(r, f)?.get("ball")?.dy ?? 0; expect(Math.abs(dy(8))).toBeLessThan(1e-6); expect(dy(25)).toBeGreaterThan(100); expect(300 + dy(150)).toBeLessThan(r.frame.h);
  });
  it("click › Shatter it here: a Shatter at that frame, its impact point = where you clicked", () => {
    let s = scene(); s = addNodes(s, [box("vase", 500, 300)]);
    const r = sceneTake(s, perf(still(6), click(530, 290)), { ...OFF, click: "shatter" }, 4, { pick: () => "vase", box: () => [460, 270, 540, 330] }).scene, m = r.mods!.find((q) => q.type === "shatter")!;
    expect(m.targets).toEqual(["vase"]); expect(m.p.at).toBe(10); expect(m.p.u).toBeCloseTo(0.88, 2); expect(m.p.v).toBeCloseTo(0.33, 2);
  });
  it("a generator item (a bench = several shapes in its generator) is grouped and falls / breaks as ONE object", () => {
    let s = scene(); const g = grp("gb", "Bench", "bench"); s = addNodes(s, [g]);
    s = addNodes(s, [{ ...box("b1", 500, 300, "Bench 1 · seat slats"), gi: 0 } as ShapeNode, { ...box("b2", 500, 340, "Bench 1 · legs"), gi: 0 } as ShapeNode, { ...box("b3", 900, 300, "Bench 2 · legs"), gi: 1 } as ShapeNode], "gb");
    const r = sceneTake(s, perf(still(6), click(500, 300), still(4)), { ...OFF, click: "drop" }, 0, { pick: () => "b2" }).scene, gm = r.mods!.find((m) => m.type === "gravity")!, item = r.nodes[gm.targets[0]];
    expect(item.kind).toBe("group"); expect(item.name).toBe("Bench 1"); expect((item as GroupNode).children.sort()).toEqual(["b1", "b2"]); expect(item.parent).toBe("gb"); expect(r.nodes.b3.parent).toBe("gb");
    const sh = sceneTake(s, perf(still(3), click(500, 300)), { ...OFF, click: "shatter" }, 0, { pick: () => "b1", box: (id, q) => (q.nodes[id]?.kind === "group" ? [460, 270, 540, 370] : null) }).scene.mods!.find((m) => m.type === "shatter")!;
    expect(sh.p.u).toBeCloseTo(0.5, 2); expect(sh.p.v).toBeCloseTo(0.3, 2);      // the box of the new group (asked with the take's own scene)
    const hold = sceneTake(scene(), perf(Array.from({ length: 20 }, () => ({ x: 500, y: 500, down: true }))), { ...OFF, shake: true, burst: true, hold: true }, 0).scene.anim!.tracks[SCK].shake.map((k) => k.f);
    expect(hold).toEqual([0, 1]);      // a click-and-hold: the jolt and the wobble get their own frames (two markers on one frame broke the timeline row)
  });
  it("drag + let go › Throw: it follows the cursor while held, then flies on with that speed", () => {
    let s = scene(); s = addNodes(s, [box("ball", 300, 600)]);
    const fr = perf(still(5, 300, 600), drag(300, 600, 25, 12), still(30, 600, 600)), r = sceneTake(s, fr, { ...OFF, drag: "throw" }, 0, { pick: (x) => (x < 350 ? "ball" : null) }).scene;
    const at = (f: number) => { const p = poseNode(r, r.nodes.ball, f), o = physicsAt(r, f)?.get("ball"); return p.t.x + (o?.dx ?? 0); };
    expect(at(10)).toBeCloseTo(300 + 25 * 5, 0); expect(r.mods!.find((m) => m.type === "gravity")!.p.from).toBe(16); expect(at(26)).toBeGreaterThan(at(16) + 100);      // carried on to the right after the release
    expect(r.anim!.gusts).toBeUndefined();      // a throw is not a gust
    // the hand stops 3 frames before the button comes up (a flick): it still flies on; resting 12 frames first = it just drops
    const flick = sceneTake(s, perf(still(5, 300, 600), drag(300, 600, 25, 12), Array.from({ length: 3 }, () => ({ x: 575, y: 600, down: true })), still(30, 575, 600)), { ...OFF, drag: "throw" }, 0, { pick: (x) => (x < 350 ? "ball" : null) }).scene;
    const rest = sceneTake(s, perf(still(5, 300, 600), drag(300, 600, 25, 12), Array.from({ length: 12 }, () => ({ x: 575, y: 600, down: true })), still(30, 575, 600)), { ...OFF, drag: "throw" }, 0, { pick: (x) => (x < 350 ? "ball" : null) }).scene;
    const gx = (q: typeof s) => Number(q.mods!.find((m) => m.type === "gravity")!.p.tvx);
    expect(gx(flick)).toBeCloseTo(25 * 24, 0); expect(gx(rest)).toBe(0);
  });
  it("cursor › Magnet: an Attractor keyed to the cursor on the selected objects, only while the take runs", () => {
    let s = scene(); s = addNodes(s, [box("a", 400, 500), box("b", 900, 500)]);
    const r = sceneTake(s, Array.from({ length: 30 }, (_, i) => ({ x: 400 + i * 20, y: 500, down: false })), { ...OFF, cursor: "magnet" }, 10, { selection: ["a", "b"] }).scene, m = r.mods!.find((q) => q.type === "attract")!;
    expect(m.targets).toEqual(["a", "b"]); expect(m.p.mode).toBe("attract"); const tr = r.anim!.tracks[MODK + m.id];
    expect(Number(valueAt(tr["p.cx"], 20))).toBeCloseTo(600, 0); expect(valueAt(tr["p.strength"], 9)).toBe(0); expect(valueAt(tr["p.strength"], 20)).toBe(900); expect(valueAt(tr["p.strength"], 41)).toBe(0);
  });
});

describe("takes and profiles", () => {
  it("a new take replaces the events inside its own frames and keeps the others", () => {
    const o = { ...OFF, shake: true }, a = sceneTake(scene(), perf(click(500, 500), still(40), click(500, 500)), o, 0).scene;
    expect(a.anim!.tracks[SCK].shake.map((k) => k.f)).toEqual([0, 43]);
    const b = sceneTake(a, perf(still(5), click(500, 500), still(5)), o, 38).scene; expect(b.anim!.tracks[SCK].shake.map((k) => k.f)).toEqual([0, 43]);      // 43 replaced by 43
    expect(b.anim!.shakes!.length).toBe(2);
    const wind = sceneTake(a, perf(still(5), drag(100, 500, 30, 10)), { ...OFF, wind: true }, 38).scene;      // a wind pass over the same frames keeps the shakes (layering passes)
    expect(wind.anim!.tracks[SCK].shake.map((k) => k.f)).toEqual([0, 43]); expect(wind.anim!.tracks[SCK].gust.length).toBe(1);
    const c = sceneTake(a, still(10), o, 38).scene; expect(c.anim!.tracks[SCK].shake.map((k) => k.f)).toEqual([0]); expect(c.anim!.shakes!.length).toBe(1);      // a quiet take over it removes it
  });
  it("ready profiles set the whole panel; saved settings open as today's", () => {
    expect(SCENE_PROFILES.map((p) => p.name)).toEqual(["Windy meadow", "Wind by mouse speed", "Earthquake", "Flickering street lamp", "Thunder flash", "Kick and break"]);
    expect(upScene({ wStr: 2, bogus: 1, click: "drop" })).toMatchObject({ wStr: 2, click: "drop", wind: true }); expect((upScene({ bogus: 1 }) as unknown as Record<string, unknown>).bogus).toBeUndefined();
  });
});

describe("example 38 + the timeline rows", () => {
  it("the windy meadow: Ben, swaying plants, three gusts and a camera shake as events, the clouds keyed", () => {
    const r = CHAR_EXAMPLES.find((q) => q.id === "scenepilot")!.make(), s = r.scene, A = s.anim!;
    expect(s.nodes[r.select].name).toBe("Ben"); expect(A.tracks[SCK].gust.length).toBe(3); expect(A.tracks[SCK].shake.length).toBe(1);
    const cl = Object.values(s.nodes).filter((n) => n.kind === "group" && n.gen?.asset === "cloud"); expect(cl.length).toBeGreaterThan(0); for (const c of cl) expect(A.tracks[c.id]?.["t.x"]?.length).toBeGreaterThan(1);
    // the first swipe crosses the frame at y 0.72 h from frame 8: a quarter across it pushes there
    expect(gustAt(gustField(s, 8 + 6), s.frame.w * 0.3, s.frame.h * 0.72)).toBeGreaterThan(0.3);
    expect(presetsOf("scenepilot")).toEqual([]);      // the preset kind exists (empty until you save one)
  });
});
