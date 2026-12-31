// Motion Pilot core (MP-2: the panel as Cartoon Animator's): the simulator (Move strengths, Lazy Mouse, Rotate / Scale / Z by a mouse
// direction, Face Cursor Flip / Turn with the Forward Angle, the Wave channels and tweens, Motion by movement / click, flock delays), the
// profiles, and a take = transform keys on the object's own rows + one Puppet Clip. MP-1's takes (one clip) keep playing.
import { describe, expect, it } from "vitest";
import { emptyScene } from "../../src/core/doc";
import { newAnim, poseNode, applyPose } from "../../src/core/anim";
import type { Scene, ShapeNode } from "../../src/core/types";
import { mclipsOf, putMClips, mend, type MClip } from "../../src/core/motionClips";
import { settleClips } from "../../src/core/motionClipOps";
import { PFOLDERS, PILOT_DEFAULT, PILOT_PROFILES, PUPPET_DEFAULT, cutUnder, flockDelays, pilotStart, pilotStep, puppetClip, sectionOf, takeKeys, thinKeys, tweenAt, upOpts, upSet, type PIn, type PMotion, type PStart, type PilotOpts , stringOf} from "../../src/core/pilot";

const box = (id: string, x: number, y: number): ShapeNode => ({ id, kind: "shape", name: id, parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x, y, rot: 0, sx: 1, sy: 1 }, geom: { type: "rect", w: 80, h: 60 }, fill: { type: "solid", color: "#888888" }, stroke: null });
const scene = (): Scene => { const s = emptyScene(); return { ...s, anim: newAnim(), nodes: { ...s.nodes, a: box("a", 300, 400), b: box("b", 500, 400) }, root: [...s.root, "a", "b"] }; };
const ST: PStart = { x: 300, y: 400, rot: 0, sx: 1, sy: 1, flipSx: true };
const ENV = { fps: 24, ref: 1080, anchor: [300, 400] as [number, number] };
const SET = { ...PUPPET_DEFAULT, lazy: 0 };
const run = (o: Partial<PilotOpts>, path: (i: number) => [number, number], n = 40, set = SET, st0: PStart = ST, env: { fps: number; ref: number; anchor: [number, number]; motion?: PMotion } = ENV, click?: (i: number) => boolean) => {
  const O = { ...PILOT_DEFAULT, ...o }, st = pilotStart(st0, O), out = [];
  for (let i = 0; i < n; i++) { const [x, y] = path(i); out.push(pilotStep(st, O, set, { x, y, click: !!click?.(i) } as PIn, env)); }
  return out;
};
const still = (): [number, number] => [300, 400];
describe("Motion Pilot simulator: Transform", () => {
  it("Move X / Y are strengths: 1 = with the cursor, 0 = locked, 0.5 = half the travel; Move off = it stays; Local = along its own turned axes", () => {
    const a = run({}, (i) => [300 + i * 10, 400 - i * 5]); expect(a[39].x).toBeCloseTo(690, 3); expect(a[39].y).toBeCloseTo(205, 3);
    expect(run({ my: 0 }, (i) => [300 + i * 10, 400 - i * 5])[39].y).toBe(400);
    expect(run({ mx: 0.5 }, (i) => [300 + i * 10, 400])[39].x).toBeCloseTo(495, 3);
    const off = run({ move: false }, (i) => [300 + i * 10, 400 - i * 5])[39]; expect(off.x).toBe(300); expect(off.y).toBe(400);
    const loc = run({ space: "local" }, (i) => [300 + i * 10, 400], 40, SET, { ...ST, rot: 90 })[39]; expect(loc.x).toBeCloseTo(300, 3); expect(loc.y).toBeCloseTo(790, 3);
  });
  it("Lazy Mouse is a string (Cartoon Animator: a distance between cursor and object): the same gap at any speed, more = longer, 0 = glued", () => {
    const at = (lazy: number, v: number) => run({}, (i) => [300 + Math.min(i, 60) * v, 400], 100, { ...PUPPET_DEFAULT, lazy }), gap = (lazy: number, v: number, i: number) => 300 + Math.min(i, 60) * v - at(lazy, v)[i].x;
    expect(gap(0, 20, 30)).toBeCloseTo(0, 3); for (const l of [20, 45]) { const R = stringOf(l, 1080), slow = gap(l, 4, 58), fast = gap(l, 25, 58); expect(Math.abs(slow - R)).toBeLessThan(8); expect(fast - slow).toBeLessThan(45); expect(Math.abs(gap(l, 25, 99) - R)).toBeLessThan(2); }      // (it gives a little at speed and comes to rest at its length)
    const still = run({}, (i) => [300 + 20 * Math.sin(i), 400 + 20 * Math.cos(i * 1.7)], 40, { ...PUPPET_DEFAULT, lazy: 20 }); expect(Math.max(...still.map((q) => Math.abs(q.x - still[0].x)))).toBeLessThan(1);      // a trembling hand does not move it
  });
  it("Turn on a string: the head points at the cursor, also in curves", () => {
    const P = (i: number): [number, number] => [600 + Math.cos(i / 9) * 260 - 260, 400 + Math.sin(i / 9) * 260], o = run({ faceOn: true, face: "turn", smooth: 3, fwd: 90 }, P, 120, { ...PUPPET_DEFAULT, lazy: 25 }); let worst = 0;
    for (let i = 30; i < 120; i++) { const c = P(i), a = (Math.atan2(c[1] - o[i].y, c[0] - o[i].x) * 180) / Math.PI; worst = Math.max(worst, Math.abs(((o[i].rot - a + 540) % 360) - 180)); } expect(worst).toBeLessThan(22);
  });
  it("steps of the screen (part frames) give the same way as whole frames", () => {
    const P = (t: number) => ({ x: 300 + 200 * Math.sin(t / 10), y: 400 - 150 * Math.sin(t / 7) }), O = { ...PILOT_DEFAULT, faceOn: true, face: "turn" as const, wr: true, wr0: -5, wr1: 5 }, set = { ...PUPPET_DEFAULT, lazy: 25 }, S0 = { x: 0, y: 0, rot: 0, sx: 1, sy: 1, flipSx: true };
    const go = (k: number) => { const st = pilotStart(S0, O), out: { x: number; y: number; rot: number }[] = []; for (let i = 1; i <= 80 * k; i++) { const q = pilotStep(st, O, set, { ...P(i / k), click: false }, { fps: 24, ref: 1080, anchor: [300, 400], df: 1 / k }); if (i % k === 0) out.push(q); } return out; }, a = go(1), b = go(3); for (const i of [20, 50, 79]) { expect(Math.hypot(a[i].x - b[i].x, a[i].y - b[i].y)).toBeLessThan(12); expect(Math.abs(a[i].rot - b[i].rot)).toBeLessThan(9); }
  });
  it("Rotate R and Scale W / H: an amount and the mouse direction that drives it (X right, -X left, Y up, -Y down); Uniform Scale; Z by a direction", () => {
    const right = (i: number): [number, number] => [300 + Math.min(i, 20) * 54, 400], up = (i: number): [number, number] => [300, 400 - Math.min(i, 20) * 27];      // one frame height right / half a frame height up
    expect(run({ move: false, rot: true, rr: 3, rAx: "x" }, right)[39].rot).toBeCloseTo(180, 3); expect(run({ move: false, rot: true, rr: 3, rAx: "-x" }, right)[39].rot).toBeCloseTo(-180, 3);
    expect(run({ move: false, rot: true, rr: 1, rAx: "y" }, up)[39].rot).toBeCloseTo(30, 3); expect(run({ move: false, rot: true, rr: 1, rAx: "-y" }, up)[39].rot).toBeCloseTo(-30, 3);
    expect(run({ move: false, rot: false, rr: 3 }, right)[39].rot).toBe(0);
    const s = run({ move: false, scale: true, sw: 2, swAx: "-y", uni: true }, up)[39]; expect(s.sx).toBeCloseTo(0.5, 4); expect(s.sy).toBeCloseTo(0.5, 4);      // smaller as the mouse goes up (depth)
    const s2 = run({ move: false, scale: true, sw: 1, swAx: "x", sh: 2, shAx: "y", uni: false }, (i) => [300 + Math.min(i, 20) * 54, 400 - Math.min(i, 20) * 27])[39]; expect(s2.sx).toBeCloseTo(2, 4); expect(s2.sy).toBeCloseTo(2, 4);
    const z = run({ mx: 1, my: 0, mz: 1, mzAx: "y" }, (i) => [300, 400 + Math.min(i, 20) * 54])[39]; expect(z.z).toBeCloseTo(1080, 4); expect(z.sx).toBe(1); expect(z.y).toBe(400);      // mouse down = nearer (Z is depth: a multiplier of the mouse's travel, like X and Y)
    expect(run({ mx: 0, my: 0, mz: 0.5, mzAx: "y" }, (i) => [300, 400 - Math.min(i, 20) * 10])[39].z).toBeCloseTo(-100, 4); /* Y: up = further (Cartoon Animator) */ expect(upOpts({ ...PILOT_DEFAULT, zv: undefined, mz: 1, mzAx: "-y" }).mzAx).toBe("y"); expect(run({}, (i) => [300 + i, 400], 10, SET, { ...ST, z: -250 })[9].z).toBe(-250);      // its own depth when Z is 0
  });
  it("Face Cursor Flip mirrors when the cursor turns back (after two frames that way); off never flips; Forward Angle 270 = the drawing faces left", () => {
    const path = (i: number): [number, number] => [300 + (i < 20 ? i : 40 - i) * 12, 400];
    const f = run({ faceOn: true, face: "flip" }, path); expect(f[15].sx).toBe(1); expect(f[30].sx).toBe(-1); expect(f[30].dir).toBe(-1);
    expect(f.filter((q, i) => i > 0 && Math.sign(q.sx) !== Math.sign(f[i - 1].sx)).length).toBe(1);
    expect(run({ faceOn: false, face: "flip" }, path).every((q) => q.sx === 1)).toBe(true);
    expect(run({ faceOn: true, face: "flip", fwd: 270 }, (i) => [300 + i * 12, 400])[20].sx).toBe(-1);
  });
  it("a rig turns its view instead of mirroring (Flip = its side view the other way)", () => {
    const r = run({ faceOn: true, face: "flip" }, (i) => [300 - i * 12, 400], 20, SET, { ...ST, flipSx: false, view: 45, side: 45 })[19]; expect(r.view).toBe(-45); expect(r.sx).toBe(1);
  });
  it("Face Cursor Turn (Override Rotation): it points along its travel from the Forward Angle, Smoothness makes it gentler, Rotate is overridden, it keeps its heading when it stops", () => {
    const right = (i: number): [number, number] => [300 + i * 12, 400], down = (i: number): [number, number] => [300, 400 + i * 12];
    const T = { faceOn: true, face: "turn" as const, smooth: 0 };
    expect(run({ ...T, fwd: 90 }, right)[30].rot).toBeCloseTo(0, 3); expect(run({ ...T, fwd: 90 }, down)[30].rot).toBeCloseTo(90, 3);
    expect(run({ ...T, fwd: 0 }, right)[30].rot).toBeCloseTo(90, 3); expect(run({ ...T, fwd: 270 }, right)[30].rot).toBeCloseTo(-180, 3);      // drawn pointing up / left
    expect(run({ ...T, fwd: 90 }, right)[30].sx).toBe(1);      // it turns, it is not mirrored
    const quick = run({ ...T, smooth: 0 }, down), slow = run({ ...T, smooth: 6 }, down); expect(quick[3].rot).toBeCloseTo(90, 3); expect(slow[3].rot).toBeLessThan(75); expect(slow[39].rot).toBeCloseTo(90, 0);
    expect(run({ ...T, rot: true, rr: 3, rAx: "x" }, right)[30].rot).toBeCloseTo(0, 3);
    const stop = run({ ...T }, (i) => [300, 400 + Math.min(i, 10) * 12], 40); expect(stop[39].rot).toBeCloseTo(90, 3);
    const loop = run({ ...T }, (i) => [300 + Math.cos(i / 6) * 200, 400 + Math.sin(i / 6) * 200], 120); expect(Math.abs(loop[119].rot - loop[20].rot)).toBeGreaterThan(300);      // a loop keeps turning the same way (no snap back)
  });
});
describe("Motion Pilot simulator: Wave", () => {
  it("Move Amplitude: from .. to in % of the frame height (Y up), there and back in Loop Duration frames, starting from the middle", () => {
    const w = run({ move: false, wm: true, wy0: -2, wy1: 2, wmLen: 12 }, still, 80), ys = w.slice(20).map((q) => 400 - q.y);
    expect(Math.max(...ys)).toBeCloseTo(21.6, 1); expect(Math.min(...ys)).toBeCloseTo(-21.6, 1); expect(Math.abs(400 - w[0].y)).toBeLessThan(3);
    expect(w[32].y).toBeCloseTo(w[44].y, 3); expect(w.every((q) => q.x === 300)).toBe(true);
    const x = run({ move: false, wm: true, wx0: 0, wx1: 4, wy0: 0, wy1: 0, wmLen: 12 }, still, 60).slice(20).map((q) => q.x - 300); expect(Math.max(...x)).toBeCloseTo(43.2, 1); expect(Math.min(...x)).toBeGreaterThanOrEqual(-0.001);
    const z = run({ move: false, wm: true, wy0: 0, wy1: 0, wz0: -50, wz1: 50, wmLen: 12 }, still, 60).slice(20).map((q) => q.z); expect(Math.max(...z)).toBeCloseTo(540, 1); expect(Math.min(...z)).toBeCloseTo(-540, 1);      // Z wave = depth (1 = 1% of the frame height)
    const loc = run({ move: false, wm: true, wy0: -2, wy1: 2, wmLen: 12, wmSpace: "local" }, still, 60, SET, { ...ST, rot: 90 }).slice(20); expect(Math.max(...loc.map((q) => Math.abs(q.x - 300)))).toBeCloseTo(21.6, 1); expect(Math.max(...loc.map((q) => Math.abs(q.y - 400)))).toBeLessThan(0.01);
  });
  it("Rotate and Scale Amplitude have their own range, tween and loop; Lock Ratio keeps width and height together", () => {
    const r = run({ move: false, wr: true, wr0: -90, wr1: 90, wrLen: 32 }, still, 120).slice(20).map((q) => q.rot); expect(Math.max(...r)).toBeCloseTo(90, 0); expect(Math.min(...r)).toBeCloseTo(-90, 0);
    const s = run({ move: false, ws: true, wsw0: 100, wsw1: 200, wsLock: true, wsLen: 16 }, still, 80).slice(20); expect(Math.max(...s.map((q) => q.sx))).toBeCloseTo(2, 2); expect(Math.min(...s.map((q) => q.sx))).toBeCloseTo(1, 2); expect(s.every((q) => Math.abs(q.sx - q.sy) < 1e-9)).toBe(true);
    const u = run({ move: false, ws: true, wsw0: 100, wsw1: 100, wsh0: 50, wsh1: 150, wsLock: false, wsLen: 16 }, still, 80).slice(20); expect(u.every((q) => Math.abs(q.sx - 1) < 1e-9)).toBe(true); expect(Math.max(...u.map((q) => q.sy))).toBeCloseTo(1.5, 2);
  });
  it("tweens: Linear goes evenly there and back; Random Cycle picks a new place every half loop; Noise never repeats - all stay inside the range and are the same every time", () => {
    for (const t of ["linear", "cycle", "noise"] as const) { const v = Array.from({ length: 400 }, (_, i) => tweenAt(t, i / 23, 2)); expect(Math.min(...v)).toBeGreaterThanOrEqual(0); expect(Math.max(...v)).toBeLessThanOrEqual(1); expect(tweenAt(t, 0, 2)).toBeCloseTo(0.5, 6); expect(tweenAt(t, 3.37, 2)).toBe(tweenAt(t, 3.37, 2)); }
    expect(tweenAt("linear", 0.25)).toBeCloseTo(1, 6); expect(tweenAt("linear", 0.75)).toBeCloseTo(0, 6); expect(tweenAt("linear", 1.125)).toBeCloseTo(0.75, 6);
    const c = [1, 2, 3, 4, 5].map((k) => tweenAt("cycle", k / 2, 1)); expect(new Set(c.map((q) => q.toFixed(3))).size).toBeGreaterThan(3);
    const n = Array.from({ length: 40 }, (_, i) => tweenAt("noise", 2 + i * 0.37, 1).toFixed(2)); expect(new Set(n).size).toBeGreaterThan(15);
  });
  it("Use Mouse Movement: the wave runs with the mouse's speed (a still mouse = calm, faster = more), Speed makes it more sensitive", () => {
    const o = { wm: true, wy0: -2, wy1: 2, wmLen: 12, wMouse: true, my: 0 }, calm = run(o, still, 60); expect(calm.every((q) => Math.abs(q.y - 400) < 1e-6)).toBe(true);
    const turns = (a: { y: number }[]) => a.filter((q, i) => i > 1 && Math.sign(q.y - a[i - 1].y) !== Math.sign(a[i - 1].y - a[i - 2].y)).length;
    const slow = run(o, (i) => [300 + i * 6, 400], 120), fast = run(o, (i) => [300 + i * 30, 400], 120), keen = run({ ...o, wSpeed: 9 }, (i) => [300 + i * 6, 400], 120);
    expect(turns(fast)).toBeGreaterThan(turns(slow) + 3); expect(turns(keen)).toBeGreaterThan(turns(slow) + 3);
  });
});
describe("Motion Pilot simulator: Motion and Flock", () => {
  const M: PMotion = { len: 24, travel: 5 };
  it("Use Mouse Movement: the frames follow the mouse's travel (Speed 3 = one stride per stride of ground), stop with it, loop; Reverse plays them backward", () => {
    const a = run({ motion: true, my: 0 }, (i) => [300 + Math.min(i, 40) * 10, 400], 60, SET, ST, { ...ENV, motion: M });
    expect(a[10].mu - a[9].mu).toBeCloseTo(2, 3); expect(a[40].mk).toBeGreaterThanOrEqual(3); expect(a[59].mu).toBe(a[45].mu); expect(a[20].mw).toBeGreaterThan(0.9); expect(a[59].mw).toBeLessThan(0.3);      // it eases back to rest
    const fast = run({ motion: true, my: 0, mSpeed: 6 }, (i) => [300 + i * 10, 400], 12, SET, ST, { ...ENV, motion: M }); expect(fast[10].mu - fast[9].mu).toBeCloseTo(4, 3);
    const back = run({ motion: true, my: 0, reverse: true }, (i) => [300 + i * 10, 400], 12, SET, ST, { ...ENV, motion: M }); expect(back[10].mu).toBeGreaterThan(back[11].mu);
  });
  it("an object animation (no ground travel) steps a frame per frame while the mouse moves and holds its frame when it stops", () => {
    const H: PMotion = { len: 8, travel: 0, hold: true }, a = run({ motion: true }, (i) => [300 + Math.min(i, 20) * 10, 400], 40, SET, ST, { ...ENV, motion: H });
    expect(a[0].mw).toBe(0); expect(a[5].mw).toBe(1); expect(a[6].mu - a[5].mu).toBeCloseTo(1, 6); expect(a[39].mw).toBe(1); expect(a[39].mu).toBe(a[25].mu);
    const left = run({ motion: true }, (i) => [300 - i * 10, 400], 10, SET, ST, { ...ENV, motion: H }); expect(left[6].mu).toBeGreaterThan(left[5].mu);      // not backward without Reverse Animation
  });
  it("Use Mouse Click: Click to play plays it once and holds its last frame; Click to loop starts / stops a loop", () => {
    const p = run({ motion: true, trig: "click", click: "play" }, still, 60, SET, ST, { ...ENV, motion: M }, (i) => i === 5);
    expect(p[4].mu).toBe(0); expect(p[4].mw).toBe(0); expect(p[10].mu).toBeCloseTo(6, 3); expect(p[59].mu).toBe(24); expect(p[59].mw).toBeGreaterThan(0.99);
    const l = run({ motion: true, trig: "click", click: "loop" }, still, 90, SET, ST, { ...ENV, motion: M }, (i) => i === 2 || i === 70);
    expect(l[60].mk).toBeGreaterThanOrEqual(2); expect(l[89].mu).toBe(l[72].mu);
  });
  it("Flock delays: None = together, Uniform = a line, Random = each its own inside the range, the same every time", () => {
    expect(flockDelays(4, "none", 6)).toEqual([0, 0, 0, 0]); expect(flockDelays(4, "uniform", 6)).toEqual([0, 6, 12, 18]);
    const r = flockDelays(8, "random", 6, 10, 60); expect(r[0]).toBe(0); expect(r.slice(1).every((d) => d >= 10 && d <= 60)).toBe(true); expect(new Set(r.slice(1)).size).toBeGreaterThan(3); expect(flockDelays(8, "random", 6, 10, 60)).toEqual(r);
  });
});
describe("Puppet Profiles and settings", () => {
  it("the ready profiles sit in Cartoon Animator's four folders; a profile carries its own section only", () => {
    expect(PFOLDERS).toEqual(["1. Transform", "2. Wave", "3. Motion", "4. Flock"]);
    expect(PILOT_PROFILES.filter((p) => p.folder === "1. Transform").map((p) => p.name)).toEqual(["Follow_Flip", "Follow_Forward Angle", "Follow_Body along the way", "Move_Depth", "Move Rotate_X Clockwise", "Move Scale_X Right Enlarge", "Move Rotate Scale_X Right Enlarge", "Rotate", "Rotate Scale_X Right Enlarge", "Scale_Keep Symmetry"]);
    for (const f of PFOLDERS) expect(PILOT_PROFILES.some((p) => p.folder === f)).toBe(true);
    const tr = Object.keys(sectionOf(PILOT_DEFAULT, "transform")), wv = Object.keys(sectionOf(PILOT_DEFAULT, "wave"));
    for (const p of PILOT_PROFILES) { const ks = Object.keys(p.o); if (p.folder === "1. Transform") expect(ks.every((k) => tr.includes(k))).toBe(true); if (p.folder === "2. Wave") expect(ks.every((k) => wv.includes(k))).toBe(true); }
    const flip = PILOT_PROFILES.find((p) => p.id === "follow_flip")!; expect({ ...PILOT_DEFAULT, wm: true, ...flip.o }.wm).toBe(true); expect(flip.o.faceOn).toBe(true);
  });
  it("settings saved by MP-1 open as today's (Move strengths, Flip, wave ranges, key optimization)", () => {
    const o = upOpts({ moveX: true, moveY: false, moveZ: false, strength: 50, rot: false, face: "flip", faceLeft: true, wY: true, wY0: -10.8, wY1: 10.8, wLen: 10, wSpeed: true, motion: true, mId: "walk", mName: "Walk", mKind: "lib", trig: "move", mSpeed: 4, inPlace: true, delay: "uniform", delayF: 8 });
    expect(o.move).toBe(true); expect(o.mx).toBe(0.5); expect(o.my).toBe(0); expect(o.faceOn).toBe(true); expect(o.face).toBe("flip"); expect(o.fwd).toBe(270); expect(o.wm).toBe(true); expect(o.wy1).toBeCloseTo(1, 6); expect(o.wmLen).toBe(10); expect(o.wMouse).toBe(true); expect(o.mId).toBe("walk"); expect(o.mSpeed).toBe(4); expect(o.delayF).toBe(8);
    expect(upOpts({ ...PILOT_DEFAULT, mx: 0.3 }).mx).toBe(0.3); expect(upSet({ lazy: 60, opt: "off", start: "center" })).toEqual({ lazy: 60, start: "center", blend: false, opt: false }); expect(upSet({ lazy: 10, opt: "smooth", blend: true }).opt).toBe(true);
  });
});
describe("a take = transform keys on the object's rows + one Puppet Clip", () => {
  const frames = (n: number, x0: number) => Array.from({ length: n }, (_, i) => ({ "t.x": x0 + i * 7, "t.y": 400 + Math.sin(i / 3) * 20, "t.rot": i * 1.5, "t.sx": i < n / 2 ? 1 : -1, "t.sy": 1, opacity: Math.min(1, i / 10) }));
  const PRE = { "t.x": 300, "t.y": 400, "t.rot": 0, "t.sx": 1, "t.sy": 1, opacity: 1 };
  it("the keys play back what was recorded (a key on every frame without optimization), hold after the take, and only what moved is keyed", () => {
    const fr = frames(30, 300), r = takeKeys(scene(), "a", 10, fr, PRE, false), s = r.scene, tr = s.anim!.tracks.a;
    expect(r.props).toEqual(["t.x", "t.y", "t.rot", "t.sx"]); expect(tr["t.sy"]).toBeUndefined(); expect(tr["t.x"].length).toBe(30); expect(tr["t.x"][0].f).toBe(10);
    for (const i of [0, 7, 15, 29]) { const n = poseNode(s, s.nodes.a, 10 + i); expect(n.t.x).toBeCloseTo(fr[i]["t.x"], 3); expect(n.t.y).toBeCloseTo(fr[i]["t.y"], 3); expect(n.t.rot).toBeCloseTo(fr[i]["t.rot"], 3); expect(n.t.sx).toBe(fr[i]["t.sx"]); }
    expect(poseNode(s, s.nodes.a, 80).t.x).toBeCloseTo(fr[29]["t.x"], 3); expect(applyPose(s, 20).nodes.b.t.x).toBe(500); expect(s.anim!.frames).toBeGreaterThanOrEqual(40);
  });
  it("Transform Key Optimization keeps far fewer keys and stays close; a flip is never smoothed into a squash", () => {
    const fr = frames(60, 300), s = takeKeys(scene(), "a", 0, fr, PRE, true).scene, tr = s.anim!.tracks.a; expect(tr["t.x"].length).toBeLessThan(6); expect(tr["t.y"].length).toBeLessThan(56); expect(tr["t.sx"].length).toBe(4);
    for (let i = 0; i < 60; i++) { const n = poseNode(s, s.nodes.a, i); expect(Math.abs(n.t.y - fr[i]["t.y"])).toBeLessThan(3); expect(Math.abs(n.t.sx)).toBeGreaterThan(0.99); }
    expect(thinKeys([0, 1, 2, 3, 4], 0.1).map((q) => q.f)).toEqual([0, 4]); expect(thinKeys([0, 1, 5, 3, 4], 0.1).length).toBe(5);
  });
  it("a second take replaces the keys inside its own frames and leaves the others", () => {
    let s = takeKeys(scene(), "a", 0, frames(40, 300), PRE, false).scene; s = takeKeys(s, "a", 20, frames(10, 900), PRE, false).scene; const kx = s.anim!.tracks.a["t.x"];
    expect(kx.length).toBe(40); expect(poseNode(s, s.nodes.a, 10).t.x).toBeCloseTo(370, 3); expect(poseNode(s, s.nodes.a, 20).t.x).toBeCloseTo(900, 3); expect(poseNode(s, s.nodes.a, 29).t.x).toBeCloseTo(963, 3); expect(poseNode(s, s.nodes.a, 35).t.x).toBeCloseTo(545, 3);
  });
  it("the Puppet Clip holds what the blended motion drove (not the transform) and plays it back; nothing blended = no clip", () => {
    const fr = frames(30, 300), s0 = takeKeys(scene(), "a", 5, fr, PRE, false).scene, c = puppetClip(s0, "a", "🕹 Puppet Clip · Fade In", 5, fr, PRE)!;
    expect(Object.keys(c.keys)).toEqual(["opacity"]); expect(c.src.kind).toBe("pilot"); expect(c.tk).toBe(1); expect(c.at).toBe(5); expect(mend(c)).toBe(35);
    const s = settleClips(putMClips(s0, [c]), "a"); expect(poseNode(s, s.nodes.a, 5).opacity).toBeCloseTo(0, 3); expect(poseNode(s, s.nodes.a, 10).opacity).toBeCloseTo(0.5, 2); expect(poseNode(s, s.nodes.a, 30).opacity).toBe(1); expect(poseNode(s, s.nodes.a, 12).t.x).toBeCloseTo(fr[7]["t.x"], 3);
    expect(puppetClip(s0, "a", "x", 5, fr.map(({ opacity: _o, ...r }) => r), PRE)).toBeNull();
  });
  it("under a Puppet Clip the take's own transform keys rule over another clip's travel; Blend off cuts the clips under the take", () => {
    const walk: MClip = { id: "w", char: "a", name: "Walk", at: 0, off: 0, len: 40, full: 40, keys: { "t.x": [{ f: 0, v: 0 }, { f: 40, v: 400 }], opacity: [{ f: 0, v: 1 }, { f: 40, v: 1 }] }, t0: { x: 300, y: 400, sx: 1, sy: 1 }, src: { kind: "collect" }, align: "off" };
    let s = putMClips(scene(), [walk]); expect(poseNode(s, s.nodes.a, 20).t.x).toBeCloseTo(500, 3);
    const fr = frames(20, 1000); s = takeKeys(s, "a", 10, fr, PRE, false).scene; const c = puppetClip(s, "a", "p", 10, fr, PRE)!; s = putMClips(s, [walk, c]);
    expect(poseNode(s, s.nodes.a, 20).t.x).toBeCloseTo(fr[10]["t.x"], 3);
    const cut = cutUnder(putMClips(scene(), [walk]), "a", 20, 60); expect(mend(mclipsOf(cut, "a")[0])).toBe(20); expect(mclipsOf(cutUnder(putMClips(scene(), [{ ...walk, at: 30 }]), "a", 20, 80), "a").length).toBe(0);
  });
  it("a take recorded with MP-1 (one clip holding its place, turn and size) still plays as it did", () => {
    const old: MClip = { id: "o", char: "a", name: "🕹 Pilot take 1", at: 10, off: 0, len: 30, full: 30, keys: { "t.x": [{ f: 0, v: 0 }, { f: 29, v: 203 }], "t.y": [{ f: 0, v: 0 }, { f: 29, v: -60 }], "t.rot": [{ f: 0, v: 0 }, { f: 29, v: 40 }], "t.sx": [{ f: 0, v: 1 }, { f: 14, v: 1 }, { f: 15, v: -1 }, { f: 29, v: -1 }] }, pre: { "t.rot": 0 }, t0: { x: 300, y: 400, sx: 1, sy: 1 }, src: { kind: "pilot" }, align: "off", pin: 1, ax: 600, ay: 0 };
    const s = settleClips(putMClips(scene(), [old]), "a"), n = poseNode(s, s.nodes.a, 39); expect(n.t.x).toBeCloseTo(1103, 3); expect(n.t.y).toBeCloseTo(340, 3); expect(n.t.rot).toBeCloseTo(40, 3); expect(n.t.sx).toBe(-1); expect(poseNode(s, s.nodes.a, 12).t.sx).toBe(1);
  });
});
