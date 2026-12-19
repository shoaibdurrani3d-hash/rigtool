// MP-2 fix round (owner 2026-12-19): Move Z is depth (drawing order + size), Step tween, a flock waits for its delay, Space Local under a
// turned parent, piloting an object that is on a path (Path Offset keys), Prop motions on parts (a car's tires), an object's own parts'
// keys saved, Reallusion's profile names, a flock of characters, the car example.
import { describe, expect, it } from "vitest";
import { addNodes, drawOrder, emptyScene, zSorted } from "../../src/core/doc";
import { applyPose, MODK, newAnim, poseNode, setKey } from "../../src/core/anim";
import type { GroupNode, Scene, ShapeNode } from "../../src/core/types";
import { affApply, worldAff, zScale } from "../../src/core/geom";
import { PILOT_DEFAULT, PILOT_PROFILES, PUPPET_DEFAULT, tweenAt, type PIn } from "../../src/core/pilot";
import { pilotPath, partsNamed, type PSource } from "../../src/core/pilotRun";
import { captureOAnim, PROP_MOTIONS } from "../../src/core/objAnims";
import { pathModOf, takeToPath } from "../../src/core/takePath";
import { effectOf, modIndex } from "../../src/core/mods";
import { mclipsOf } from "../../src/core/motionClips";
import { addLayeredCharacter, CHAR_EXAMPLES } from "../../src/modes/charExamples";
import LIB from "../../src/data/stickrigLib.json";
import { toLib3D } from "../../src/core/lib3d";
import type { MotionLib } from "../../src/core/motionLib";
import { rigOf } from "../../src/core/rig";

const box = (id: string, x: number, y: number, o: Partial<ShapeNode> = {}): ShapeNode => ({ id, kind: "shape", name: id, parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x, y, rot: 0, sx: 1, sy: 1 }, geom: { type: "rect", w: 80, h: 60 }, fill: { type: "solid", color: "#888888" }, stroke: null, ...o });
const grp = (id: string, x: number, y: number, rot = 0): GroupNode => ({ id, kind: "group", name: id, parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x, y, rot, sx: 1, sy: 1 }, children: [] });
const scene = (): Scene => ({ ...emptyScene(), anim: { ...newAnim(), frames: 200 } });
const boxes = (n: number): { s: Scene; ids: string[] } => { let s = scene(); const ids: string[] = []; for (let i = 0; i < n; i++) { const id = "o" + i; ids.push(id); s = addNodes(s, [box(id, 300 + i * 100, 500)]); } return { s, ids }; };
const path = (f: (i: number) => [number, number], click?: (i: number) => boolean) => (i: number): PIn => { const [x, y] = f(i); return { x, y, click: !!click?.(i) }; };
const shown = (s: Scene, id: string, f: number) => { const p = applyPose(s, f), n = p.nodes[id], l = modIndex(p).get(id), e = l ? effectOf(p, id, l, f / (p.anim?.fps ?? 24)) : null; return { x: n.t.x + (e?.dx ?? 0), y: n.t.y + (e?.dy ?? 0) }; };
const L3 = toLib3D(LIB as unknown as MotionLib), WALK: PSource = { kind: "lib", src: { kind: "lib", anim: L3.anims.find((q) => q.id === "walk")! }, id: "walk", name: "Walk" };

describe("Move Z = depth", () => {
  it("nearer (Z +) draws in front of its siblings and bigger; Z 0 changes nothing; the layer order holds among equal Z", () => {
    let { s, ids } = boxes(3); const [a, b, c] = ids;
    expect(zSorted(s, s.root)).toEqual(s.root);
    s = { ...s, nodes: { ...s.nodes, [a]: { ...s.nodes[a], t: { ...s.nodes[a].t, z: 300 } }, [c]: { ...s.nodes[c], t: { ...s.nodes[c].t, z: -200 } } } };
    expect(zSorted(s, [a, b, c])).toEqual([c, b, a]); expect(drawOrder(s).map((n) => n.id)).toEqual([c, b, a]);      // a (nearest) is drawn last = in front
    expect(zScale(0)).toBe(1); expect(zScale(500)).toBeCloseTo(2, 9); expect(zScale(-1000)).toBeCloseTo(0.5, 9);
    expect(worldAff(s, s.nodes[a], false)[0]).toBeCloseTo(zScale(300), 9); expect(worldAff(s, s.nodes[b], false)[0]).toBe(1);
  });
  it("a take with Move Z keys Position Z (depth), not the size", () => {
    const { s, ids } = boxes(1), t = pilotPath(s, ids, { ...PILOT_DEFAULT, mx: 0, my: 0, mz: 1, mzAx: "y" }, { ...PUPPET_DEFAULT, lazy: 0, opt: false }, null, 0, 30, path((i) => [300, 500 - i * 10])).scene;
    const tr = t.anim!.tracks[ids[0]]; expect(tr["t.z"].length).toBe(30);
    const to = pilotPath(s, ids, { ...PILOT_DEFAULT, mx: 0, my: 0, mz: 1, mzAx: "y" }, { ...PUPPET_DEFAULT, lazy: 20, opt: true }, null, 0, 40, path((i) => [300, 500 - Math.min(i, 30) * 10])).scene;
    expect(to.anim!.tracks[ids[0]]["t.z"].length).toBeLessThan(15);      // Key Optimization: few Position Z keys expect(tr["t.sx"]).toBeUndefined(); expect(poseNode(t, t.nodes[ids[0]], 29).t.z).toBeGreaterThan(250);
  });
});

describe("Wave Step tween and flock wait", () => {
  it("Step (Twitch) jumps among the start, the high and the low point", () => {
    const v = Array.from({ length: 8 }, (_, i) => tweenAt("step", i / 4 + 0.01)); expect(v).toEqual([0.5, 1, 0.5, 0, 0.5, 1, 0.5, 0]);
  });
  it("a follower's wave and motion wait for its delay: it stays still until its turn", () => {
    const { s, ids } = boxes(3), o = { ...PILOT_DEFAULT, move: false, wm: true, wy0: -2, wy1: 2, wmLen: 12, leader: ids[0], members: ids.slice(1), delay: "uniform" as const, delayF: 15 };
    const t = pilotPath(s, ids, o, { ...PUPPET_DEFAULT, lazy: 0, opt: false }, null, 0, 60, path(() => [300, 500])).scene, y = (id: string, f: number) => poseNode(t, t.nodes[id], f).t.y;
    expect(Math.max(...Array.from({ length: 10 }, (_, f) => Math.abs(y(ids[0], f) - 500)))).toBeGreaterThan(5);      // the leader waves at once
    for (let f = 0; f < 14; f++) expect(y(ids[1], f)).toBeCloseTo(500, 6);      // the first follower waits 15 frames
    for (let f = 0; f < 29; f++) expect(y(ids[2], f)).toBeCloseTo(500, 6);      // the second 30
    expect(Math.max(...Array.from({ length: 20 }, (_, i) => Math.abs(y(ids[2], 35 + i) - 500)))).toBeGreaterThan(1);
  });
});

describe("Space under a turned parent", () => {
  const nested = () => { let s = scene(); s = addNodes(s, [grp("P", 500, 500, 90)]); s = addNodes(s, [box("c", 0, 0)], "P"); return s; };
  const world = (s: Scene, f: number) => { const p = applyPose(s, f); return affApply(worldAff(p, p.nodes.c, false), 0, 0); };
  it("World: the child follows the cursor on the screen's axes; Local: along its own facing (turned with its parent)", () => {
    const s = nested(), go = path((i) => [500 + i * 5, 500]), set = { ...PUPPET_DEFAULT, lazy: 0, opt: false };
    const w = pilotPath(s, ["c"], { ...PILOT_DEFAULT, mx: 1, my: 0 }, set, null, 0, 21, go).scene, [wx, wy] = world(w, 20);
    expect(wx - 500).toBeCloseTo(100, 3); expect(wy - 500).toBeCloseTo(0, 3);
    const l = pilotPath(s, ["c"], { ...PILOT_DEFAULT, mx: 1, my: 0, space: "local" }, set, null, 0, 21, go).scene, [lx, ly] = world(l, 20);
    expect(lx - 500).toBeCloseTo(0, 3); expect(ly - 500).toBeCloseTo(100, 3);      // the parent is turned 90°: its child's "forward" is down the screen
  });
});

describe("an object on a path is piloted again", () => {
  it("the new take is Path Offset keys (it stays on its path, the offset follows the mouse)", () => {
    const { s, ids } = boxes(1), id = ids[0], t0 = pilotPath(s, ids, PILOT_DEFAULT, { ...PUPPET_DEFAULT, lazy: 0 }, null, 0, 80, path((i) => [300 + i * 8, 500])).scene, r = takeToPath(t0, id)!, mid = pathModOf(r.scene, id)!.id;
    const t = pilotPath(r.scene, ids, { ...PILOT_DEFAULT, mx: 0, my: 1 }, { ...PUPPET_DEFAULT, lazy: 0, opt: false }, null, 0, 40, path((i) => [300, 500 - i * 3])).scene;
    expect(pathModOf(t, id)?.id).toBe(mid); expect(t.anim!.tracks[id]?.["t.x"]).toBeUndefined(); expect(t.anim!.tracks[id]?.["t.y"]).toBeUndefined();
    const oy = t.anim!.tracks[MODK + mid]["p.oy"]; expect(oy.length).toBeGreaterThan(5); expect(Number(oy[oy.length - 1].v)).toBeCloseTo(-117, 0);
    for (const f of [10, 30]) { const a = shown(r.scene, id, f), b = shown(t, id, f); expect(b.x).toBeCloseTo(a.x, 1); expect(b.y - a.y).toBeCloseTo(-(f) * 3, 0); }
  });
});

describe("Prop motions on parts", () => {
  const car = () => { let s = scene(); s = addNodes(s, [grp("car", 400, 600)]); s = addNodes(s, [box("body", 0, -80), grp("tf", 120, 0), grp("tb", -120, 0)], "car");
    s = { ...s, nodes: { ...s.nodes, tf: { ...s.nodes.tf, name: "Tire front" }, tb: { ...s.nodes.tb, name: "Tire back" } } }; s = addNodes(s, [box("rubber", 0, 0)], "tf"); s = addNodes(s, [box("rubber2", 0, 0)], "tb"); return s; };
  it("Rotating tires: the parts named Tire turn while it moves and stop when the mouse stops; the body does not", () => {
    const s = car(), tires = PROP_MOTIONS.find((q) => q.id === "pm_tires")!; expect(partsNamed(s, "car", "tire")).toEqual(["tf", "tb"]);
    const t = pilotPath(s, ["car"], { ...PILOT_DEFAULT, mx: 1, my: 0, motion: true, mKind: "anim", mId: tires.id, mName: tires.name, trig: "move", mSpeed: 3 }, { ...PUPPET_DEFAULT, lazy: 0 }, { kind: "anim", anim: tires }, 0, 80, path((i) => [400 + Math.min(i, 50) * 10, 600])).scene;
    const rot = (id: string, f: number) => applyPose(t, f).nodes[id].t.rot;
    expect(Math.abs(rot("tf", 30) - rot("tf", 10))).toBeGreaterThan(20); expect(rot("tb", 30)).toBeCloseTo(rot("tf", 30), 6);
    expect(rot("tf", 75)).toBeCloseTo(rot("tf", 65), 3); expect(rot("body", 30)).toBe(0); expect(rot("rubber", 30)).toBe(0);
  });
  it("an object's own animation keeps its parts' keys (by name) for Blend Motion", () => {
    let s = car(); s = setKey(setKey(s, "tf", "t.rot", 0, 0), "tf", "t.rot", 12, 180); s = setKey(setKey(s, "car", "t.x", 0, 400), "car", "t.x", 12, 500);
    const a = captureOAnim(s, "car", "Mine")!; expect(a.kids?.["Tire front"]?.["t.rot"].map((k) => k.v)).toEqual([-180, 0]); expect(a.len).toBe(12);
  });
  it("example 37: the car drives there and back (Flip), its tires turn", () => {
    const r = CHAR_EXAMPLES.find((q) => q.id === "pilot3")!.make(), s = r.scene, tf = Object.values(s.nodes).find((n) => n.name === "Tire front")!.id;
    expect(poseNode(s, s.nodes[r.select], 60).t.x).toBeGreaterThan(poseNode(s, s.nodes[r.select], 5).t.x + 500); expect(poseNode(s, s.nodes[r.select], 120).t.sx).toBeLessThan(0);
    expect(Math.abs(applyPose(s, 40).nodes[tf].t.rot - applyPose(s, 20).nodes[tf].t.rot)).toBeGreaterThan(20);
    const ar = Object.values(s.nodes).find((n) => n.name === "Arches")!.id; expect(applyPose(s, 40).nodes[ar].t.rot).toBe(0);      // only the tires turn
  });
});

describe("profiles and a flock of characters", () => {
  it("the Wave, Motion and Flock folders hold Reallusion's names", () => {
    const names = (f: string) => PILOT_PROFILES.filter((p) => p.folder === f).map((p) => p.name);
    for (const n of ["Tween_Linear", "Jitter Tween", "Shake Tween", "Twitch Tween", "Swing", "Breath", "Pulse", "Flash", "Hover", "X-axis Wiggle", "Y-axis Vibration"]) expect(names("2. Wave")).toContain(n);
    for (const n of ["Rotating tires", "Swim Speed Control", "Walking in Reverse", "Flapping Wings"]) expect(names("3. Motion")).toContain(n);
    for (const n of ["Uniform Follow", "Random Follow", "Uniform Quick Follow", "Follow Wave", "Follow Motion"]) expect(names("4. Flock")).toContain(n);
  });
  it("three Bens walk as a flock: each has its own keys and its own Puppet Clip, each starts later than the one before", () => {
    let s = scene(); const ids: string[] = []; for (let i = 0; i < 3; i++) { const a = addLayeredCharacter(s); s = a.scene; s = { ...s, nodes: { ...s.nodes, [a.id]: { ...s.nodes[a.id], t: { ...s.nodes[a.id].t, x: 400 - i * 150 } } } }; ids.push(a.id); }
    const o = { ...PILOT_DEFAULT, mx: 1, my: 0, faceOn: true, face: "flip" as const, motion: true, mKind: "lib" as const, mId: "walk", mName: "Walk", leader: ids[0], members: ids.slice(1), delay: "uniform" as const, delayF: 10 };
    const t = pilotPath(applyPose(s, 0), ids, o, { ...PUPPET_DEFAULT, lazy: 10 }, WALK, 0, 80, path((i) => [400 + i * 7, 300])).scene;
    for (const id of ids) { expect(mclipsOf(t, id).length).toBe(1); expect(t.anim!.tracks[id]["t.x"].length).toBeGreaterThan(1); expect(Number(rigOf(applyPose(t, 70).nodes[id])!.view)).toBe(90); }
    const x = (id: string, f: number) => poseNode(t, t.nodes[id], f).t.x;
    expect(x(ids[1], 8)).toBeCloseTo(x(ids[1], 0), 1); expect(x(ids[1], 40)).toBeGreaterThan(x(ids[1], 0) + 100); expect(x(ids[2], 18)).toBeCloseTo(x(ids[2], 0), 1);
  });
});
