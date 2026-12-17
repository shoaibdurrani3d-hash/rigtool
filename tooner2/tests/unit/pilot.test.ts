// MP-1 Motion Pilot core: the simulator (move, lazy mouse, flip / turn, rotate, wave, motion frames, flock delays) and a take as ONE clip
// that plays back exactly what was piloted (its place and size are its own: pin).
import { describe, expect, it } from "vitest";
import { emptyScene } from "../../src/core/doc";
import { newAnim, poseNode, applyPose } from "../../src/core/anim";
import type { Scene, ShapeNode } from "../../src/core/types";
import { mclipsOf, putMClips, mend } from "../../src/core/motionClips";
import { settleClips, flattenMClip } from "../../src/core/motionClipOps";
import { PILOT_DEFAULT, PUPPET_DEFAULT, PILOT_TEMPLATES, cutUnder, flockDelays, pilotStart, pilotStep, takeClip, takeName, thinKeys, type PIn, type PStart, type PilotOpts } from "../../src/core/pilot";

const box = (id: string, x: number, y: number): ShapeNode => ({ id, kind: "shape", name: id, parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x, y, rot: 0, sx: 1, sy: 1 }, geom: { type: "rect", w: 80, h: 60 }, fill: { type: "solid", color: "#f80" }, stroke: null } as unknown as ShapeNode);
const scene = (): Scene => { const s = emptyScene(); return { ...s, anim: newAnim(), nodes: { ...s.nodes, a: box("a", 300, 400), b: box("b", 500, 400) }, root: [...s.root, "a", "b"] }; };
const ST: PStart = { x: 300, y: 400, rot: 0, sx: 1, sy: 1, flipSx: true };
const ENV = { fps: 24, ref: 1080, anchor: [300, 400] as [number, number] };
const run = (o: Partial<PilotOpts>, path: (i: number) => [number, number], n = 40, set = { ...PUPPET_DEFAULT, lazy: 0 }, extra: Partial<PIn> = {}) => {
  const O = { ...PILOT_DEFAULT, ...o }, st = pilotStart(ST, O), out = [];
  for (let i = 0; i < n; i++) { const [x, y] = path(i); out.push(pilotStep(st, O, set, { x, y, wheel: 0, click: false, ...extra }, ENV)); }
  return out;
};
describe("MP-1 pilot simulator", () => {
  it("Move X / Y follow the cursor from the object's place; Move Y off keeps it on the floor; strength scales the travel", () => {
    const a = run({}, (i) => [300 + i * 10, 400 - i * 5]); expect(a[39].x).toBeCloseTo(690, 3); expect(a[39].y).toBeCloseTo(205, 3);
    const b = run({ moveY: false }, (i) => [300 + i * 10, 400 - i * 5]); expect(b[39].y).toBe(400);
    const c = run({ strength: 50 }, (i) => [300 + i * 10, 400]); expect(c[39].x).toBeCloseTo(495, 3);
  });
  it("Lazy Mouse: the object trails the cursor (more = further behind) and still arrives", () => {
    const at = (lazy: number) => run({}, (i) => [300 + Math.min(i, 10) * 30, 400], 80, { ...PUPPET_DEFAULT, lazy });
    const g = at(0), l = at(35), h = at(80);
    expect(g[10].x).toBeCloseTo(600, 3); expect(l[10].x).toBeLessThan(g[10].x - 20); expect(h[10].x).toBeLessThan(l[10].x - 40);
    expect(l[79].x).toBeCloseTo(600, 0);
  });
  it("Face Flip mirrors when the cursor turns back (after two frames that way); Turn goes through thin over 6 frames; Off never flips", () => {
    const path = (i: number): [number, number] => [300 + (i < 20 ? i : 40 - i) * 12, 400];
    const f = run({ face: "flip" }, path); expect(f[15].sx).toBe(1); expect(f[30].sx).toBe(-1); expect(f[30].dir).toBe(-1);
    const flips = f.filter((q, i) => i > 0 && Math.sign(q.sx) !== Math.sign(f[i - 1].sx)).length; expect(flips).toBe(1);
    const t = run({ face: "turn" }, path), mid = t.filter((q) => Math.abs(q.sx) < 0.99); expect(mid.length).toBeGreaterThanOrEqual(4); expect(mid.length).toBeLessThanOrEqual(6); expect(t[39].sx).toBe(-1);
    const o = run({ face: "off" }, path); expect(o.every((q) => q.sx === 1)).toBe(true);
    const left = run({ face: "flip", faceLeft: true }, (i) => [300 + i * 12, 400]); expect(left[20].sx).toBe(-1);      // art drawn facing left, going right = mirrored
  });
  it("a rig turns its view instead of mirroring (Flip = its side angle, Turn = through the front)", () => {
    const O = { ...PILOT_DEFAULT, face: "flip" as const }, st = pilotStart({ ...ST, flipSx: false, view: 45, side: 45 }, O); let last = pilotStep(st, O, { ...PUPPET_DEFAULT, lazy: 0 }, { x: 300, y: 400, wheel: 0, click: false }, ENV);
    for (let i = 1; i < 20; i++) last = pilotStep(st, O, { ...PUPPET_DEFAULT, lazy: 0 }, { x: 300 - i * 12, y: 400, wheel: 0, click: false }, ENV);
    expect(last.view).toBe(-45); expect(last.sx).toBe(1);
  });
  it("Rotate: nose up / down along the path within the limit (Flip), a lean toward the travel (Off), and back to level when it stops", () => {
    const up = run({ face: "flip", rot: true, rotLimit: 45 }, (i) => [300 + i * 10, 400 - i * 10]); expect(up[39].rot).toBeLessThan(-35); expect(up[39].rot).toBeGreaterThanOrEqual(-45.01);
    const lim = run({ face: "flip", rot: true, rotLimit: 20 }, (i) => [300 + i * 4, 400 + i * 30]); expect(lim[39].rot).toBeCloseTo(20, 0);
    const lean = run({ rot: true, rotLimit: 30 }, (i) => [300 - i * 40, 400]); expect(lean[39].rot).toBeLessThan(-10);
    const stop = run({ face: "flip", rot: true }, (i) => [300 + Math.min(i, 10) * 10, 400 - Math.min(i, 10) * 10], 60); expect(Math.abs(stop[59].rot)).toBeLessThan(0.5);
  });
  it("Wave adds a flutter inside its range; Scale by speed and Move Z change the size", () => {
    const w = run({ moveX: false, moveY: false, wY: true, wY0: -12, wY1: 12, wLen: 10 }, () => [300, 400], 60), ys = w.slice(20).map((q) => q.y - 400);
    expect(Math.max(...ys)).toBeGreaterThan(10); expect(Math.max(...ys)).toBeLessThanOrEqual(12.001); expect(Math.min(...ys)).toBeLessThan(-10); expect(w[0].y - 400).toBeLessThan(3);
    const sp = run({ spd: true, spdMin: 90, spdMax: 120 }, (i) => [300 + i * 80, 400]); expect(sp[39].sx).toBeGreaterThan(1.1);
    const z = run({ moveZ: true }, () => [300, 400], 40, { ...PUPPET_DEFAULT, lazy: 0 }, { wheel: 5 }); expect(z[39].sx).toBeCloseTo(Math.exp(0.5), 2); expect(z[39].sy).toBeCloseTo(Math.exp(0.5), 2);
  });
  it("Motion: its frames follow the mouse's travel (Speed 3 = one stride per stride of ground), stop with it, loop; a click plays it once", () => {
    const O = { ...PILOT_DEFAULT, motion: true, mBlend: false }, env = { ...ENV, motion: { len: 24, travel: 5 } }, st = pilotStart(ST, O), mus: number[] = [], ks: number[] = [];
    for (let i = 0; i < 60; i++) { const q = pilotStep(st, O, { ...PUPPET_DEFAULT, lazy: 0 }, { x: 300 + Math.min(i, 40) * 10, y: 400, wheel: 0, click: false }, env); mus.push(q.mu); ks.push(q.mk); }
    expect(mus[10] - mus[9]).toBeCloseTo(2, 3);      // 10 px a frame / 5 px an own frame
    expect(ks[40]).toBeGreaterThanOrEqual(3); expect(mus[59]).toBe(mus[45]);      // looped; holds when the mouse stops
    const C = { ...O, trig: "click" as const, click: "play" as const }, sc = pilotStart(ST, C), got: number[] = [];
    for (let i = 0; i < 40; i++) got.push(pilotStep(sc, C, PUPPET_DEFAULT, { x: 300, y: 400, wheel: 0, click: i === 5 }, env).mu);
    expect(got[4]).toBe(0); expect(got[10]).toBeCloseTo(6, 3); expect(got[39]).toBe(24);
  });
  it("Flock delays: none = together, uniform = a line, random = each its own (half .. twice)", () => {
    expect(flockDelays(4, "none", 6)).toEqual([0, 0, 0, 0]); expect(flockDelays(4, "uniform", 6)).toEqual([0, 6, 12, 18]);
    const r = flockDelays(6, "random", 6); expect(r[0]).toBe(0); expect(r.slice(1).every((d) => d >= 3 && d <= 12)).toBe(true); expect(new Set(r.slice(1)).size).toBeGreaterThan(1);
    expect(flockDelays(6, "random", 6)).toEqual(r);      // the same each time (a take can be made again)
  });
  it("eight templates, each fills the sections", () => { expect(PILOT_TEMPLATES.map((t) => t.name)).toEqual(["Walk under the cursor", "Run under the cursor", "Fly anywhere", "Float like a balloon", "Hop", "Swim", "Shake / nervous", "Follow the leader"]); });
});
describe("MP-1 a take = one motion clip", () => {
  const frames = (n: number, x0: number) => Array.from({ length: n }, (_, i) => ({ "t.x": x0 + i * 7, "t.y": 400 + Math.sin(i / 3) * 20, "t.rot": i * 1.5, "t.sx": i < n / 2 ? 1 : -1, "t.sy": 1 }));
  const add = (s: Scene, id: string, at: number, fr: Record<string, number>[], opt: "off" | "smooth" | "strong" = "off") => { const c = takeClip(s, id, takeName(s, id), at, fr, { "t.rot": 0 }, opt)!; return settleClips(putMClips(s, [...mclipsOf(s), c]), id); };
  it("plays back exactly what was recorded, holds its last frame after, and the object is untouched before", () => {
    const fr = frames(30, 300), s = add(scene(), "a", 10, fr), c = mclipsOf(s, "a")[0];
    expect(c.name).toBe("🕹 Pilot take 1"); expect(c.src.kind).toBe("pilot"); expect(c.at).toBe(10); expect(mend(c)).toBe(40);
    for (const i of [0, 7, 15, 29]) { const n = poseNode(s, s.nodes.a, 10 + i); expect(n.t.x).toBeCloseTo(fr[i]["t.x"], 3); expect(n.t.y).toBeCloseTo(fr[i]["t.y"], 3); expect(n.t.rot).toBeCloseTo(fr[i]["t.rot"], 3); expect(n.t.sx).toBe(fr[i]["t.sx"]); }
    expect(poseNode(s, s.nodes.a, 80).t.x).toBeCloseTo(fr[29]["t.x"], 3); expect(poseNode(s, s.nodes.a, 3).t.x).toBe(300); expect(poseNode(s, s.nodes.a, 3).t.rot).toBe(0);
    expect(applyPose(s, 20).nodes.b.t.x).toBe(500);      // the other object is not moved
  });
  it("a second take starts where it was piloted from (not re-aligned), in any order on the timeline; moving a take keeps its path", () => {
    let s = add(scene(), "a", 40, frames(20, 300)); const f2 = frames(20, 900); s = add(s, "a", 5, f2);
    expect(mclipsOf(s, "a").map((c) => c.name)).toEqual(["🕹 Pilot take 1", "🕹 Pilot take 2"]);
    expect(poseNode(s, s.nodes.a, 5).t.x).toBeCloseTo(900, 3); expect(poseNode(s, s.nodes.a, 24).t.x).toBeCloseTo(f2[19]["t.x"], 3);
    expect(poseNode(s, s.nodes.a, 40).t.x).toBeCloseTo(300, 3); expect(poseNode(s, s.nodes.a, 59).t.x).toBeCloseTo(300 + 19 * 7, 3);
    const id = mclipsOf(s, "a")[1].id, moved = settleClips(putMClips(s, mclipsOf(s).map((c) => (c.id === id ? { ...c, at: 70 } : c))), "a");
    expect(poseNode(moved, moved.nodes.a, 70).t.x).toBeCloseTo(900, 3); expect(poseNode(moved, moved.nodes.a, 80).t.x).toBeCloseTo(f2[10]["t.x"], 3);
  });
  it("Key optimization thins the keys (Off = every frame) and stays close; a flip is never smoothed into a squash", () => {
    const fr = frames(60, 300), k = (opt: "off" | "smooth" | "strong") => mclipsOf(add(scene(), "a", 0, fr, opt), "a")[0].keys;
    expect(k("off")["t.x"].length).toBe(60); expect(k("smooth")["t.x"].length).toBeLessThan(6); expect(k("strong")["t.y"].length).toBeLessThan(k("off")["t.y"].length);
    const s = add(scene(), "a", 0, fr, "smooth"); for (let i = 0; i < 60; i++) { const n = poseNode(s, s.nodes.a, i); expect(Math.abs(n.t.y - fr[i]["t.y"])).toBeLessThan(3); expect(Math.abs(n.t.sx)).toBeGreaterThan(0.99); }
    expect(thinKeys([0, 1, 2, 3, 4], 0.1).map((q) => q.f)).toEqual([0, 4]); expect(thinKeys([0, 1, 5, 3, 4], 0.1).length).toBe(5);
  });
  it("Blend off cuts the object's other clips where the take plays; Flatten makes ordinary keys of a take", () => {
    let s = add(scene(), "a", 0, frames(40, 300)); s = cutUnder(s, "a", 20, 50); expect(mend(mclipsOf(s, "a")[0])).toBe(20);
    s = cutUnder(add(scene(), "a", 30, frames(10, 300)), "a", 20, 50); expect(mclipsOf(s, "a").length).toBe(0);
    const t = add(scene(), "a", 4, frames(20, 300)), fl = flattenMClip(t, mclipsOf(t, "a")[0].id);
    expect(mclipsOf(fl, "a").length).toBe(0); expect(fl.anim!.tracks.a["t.x"].length).toBeGreaterThan(1); expect(poseNode(fl, fl.nodes.a, 14).t.x).toBeCloseTo(300 + 10 * 7, 1);
  });
});
