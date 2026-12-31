// Motion Pilot on real art (MP-2): Ben (rigged) walks under a drawn mouse path (Walk by mouse movement, Flip), free-bone Ben, the Spring
// Library's butterflies as a flock, an FFD clip, an elastic motion on a click, a group's picture sequence, an object's own saved keys.
// Each take = transform keys on the object's rows + one "🕹 Puppet Clip". Then Convert to Path and Path Properties.
import { describe, expect, it } from "vitest";
import { emptyScene, groupNodes } from "../../src/core/doc";
import { applyPose, getProp, MODK, newAnim, poseNode, seqOf, setKey, valueAt } from "../../src/core/anim";
import type { Scene, ShapeNode } from "../../src/core/types";
import { addLayeredCharacter } from "../fixtures/charExamples";
import LIB from "../../src/data/stickrigLib.json";
import { toLib3D } from "../../src/core/lib3d";
import type { MotionLib } from "../../src/core/motionLib";
import { rigOf } from "../../src/core/rig";
import { boneMap } from "../../src/core/boneMap";
import { ends } from "../../src/core/motion3d";
import { affApply, worldAff } from "../../src/core/geom";
import { mclipsOf, mend } from "../../src/core/motionClips";
import { PILOT_DEFAULT, PUPPET_DEFAULT, type PIn } from "../../src/core/pilot";
import { pilotPath, pilotTarget, type PSource } from "../../src/core/pilotRun";
import { SPRING_SAMPLES, addSpringSample } from "../../src/core/springSamples";
import { svgPartGroups } from "../../src/core/charImport";
import { makeBoneChar } from "../../src/core/boneChar";
import { humanBones } from "../../src/core/fbHuman";
import { LAYERED_CHARACTER_SVG } from "../fixtures/layeredCharacter";
import { ffdLayersOf } from "../../src/core/deform";
import { CHAR_EXAMPLES } from "../fixtures/charExamples";
import { captureOAnim, ELASTIC } from "../../src/core/objAnims";
import { detachPath, followPathKeys, pathModOf, resetPathOffset, takeRange, takeToPath } from "../../src/core/takePath";
import { effectOf, modIndex } from "../../src/core/mods";

const L3 = toLib3D(LIB as unknown as MotionLib), WALK: PSource = { kind: "lib", src: { kind: "lib", anim: L3.anims.find((q) => q.id === "walk")! }, id: "walk", name: "Walk" };
const ben = () => { let s: Scene = { ...emptyScene(), anim: { ...newAnim(), frames: 200 } }; const a = addLayeredCharacter(s); s = a.scene; s = { ...s, nodes: { ...s.nodes, [a.id]: { ...s.nodes[a.id], t: { ...s.nodes[a.id].t, x: 500 } } } }; return { s: applyPose(s, 0), id: a.id }; };
const path = (f: (i: number) => [number, number], click?: (i: number) => boolean) => (i: number): PIn => { const [x, y] = f(i); return { x, y, click: !!click?.(i) }; };
const feet = (s: Scene, id: string, f: number) => { const n = poseNode(s, s.nodes[id], f), r = rigOf(applyPose(s, f).nodes[id])!, bm = boneMap(r), e = ends(r, [bm.shR!, bm.shL!]), W = worldAff(s, n, false); return [affApply(W, ...e.view[bm.shR!]), affApply(W, ...e.view[bm.shL!])]; };
const WALKO = { ...PILOT_DEFAULT, mx: 1, my: 0, faceOn: true, face: "flip" as const, motion: true, mKind: "lib" as const, mId: "walk", mName: "Walk" };
const box = (id: string, x: number, y: number, o: Partial<ShapeNode> = {}): ShapeNode => ({ id, kind: "shape", name: id, parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x, y, rot: 0, sx: 1, sy: 1 }, geom: { type: "rect", w: 80, h: 60 }, fill: { type: "solid", color: "#888888" }, stroke: null, ...o });
const boxes = (n: number): { s: Scene; ids: string[] } => { let s: Scene = { ...emptyScene(), anim: { ...newAnim(), frames: 200 } }; const ids: string[] = []; for (let i = 0; i < n; i++) { const id = "o" + i; ids.push(id); s = { ...s, nodes: { ...s.nodes, [id]: box(id, 300 + i * 100, 500) }, root: [...s.root, id] }; } return { s, ids }; };
// where an object is drawn: its posed place (an object on a converted path is put on it by the pose itself) + what its modifiers add (turn / size)
const shown = (s: Scene, id: string, f: number) => { const p = applyPose(s, f), n = p.nodes[id], l = modIndex(p).get(id), e = l ? effectOf(p, id, l, f / (p.anim?.fps ?? 24)) : null; return { x: n.t.x + (e?.dx ?? 0), y: n.t.y + (e?.dy ?? 0), rot: n.t.rot + (e?.drot ?? 0), sx: n.t.sx * (e?.sx ?? 1), sy: n.t.sy * (e?.sy ?? 1) }; };

describe("pilot sessions on real characters", () => {
  it("what the selection pilots: a part of Ben = Ben (rig), any other object itself", () => {
    const { s, id } = ben(), part = Object.values(s.nodes).find((n) => n.parent && n.parent !== id && n.kind === "shape")!;
    expect(pilotTarget(s, part.id)).toEqual({ id, kind: "rig" }); expect(pilotTarget(s, undefined)).toBeNull();
  });
  it("Ben walks under the cursor: Position X keys + his Flip (view) keys on his own rows, ONE Puppet Clip with the walk's bones; the standing foot stays planted", () => {
    const { s, id } = ben(), y0 = s.nodes[id].t.y, set = { ...PUPPET_DEFAULT, lazy: 20, opt: false };
    const go = (i: number): [number, number] => [800 + (i < 60 ? i * 8 : (120 - i) * 8), 300 + Math.sin(i / 5) * 80];
    const r = pilotPath(s, [id], WALKO, set, WALK, 0, 110, path(go)), t = r.scene, c = mclipsOf(t, id)[0], tr = t.anim!.tracks[id];
    expect(r.keyed).toEqual([id]); expect(r.clips.length).toBe(1); expect(c.name).toBe("🕹 Puppet Clip · Walk"); expect(c.at).toBe(0); expect(mend(c)).toBe(110); expect(c.tk).toBe(1);
    expect(tr["t.x"].length).toBe(110); expect(tr["rig.view"].length).toBeGreaterThan(1); expect(tr["t.y"]).toBeUndefined();      // Y is locked: no Position Y keys
    expect(Object.keys(c.keys).some((p) => p.startsWith("rig.r."))).toBe(true); expect(Object.keys(c.keys).some((p) => p.startsWith("t.") || p === "rig.view")).toBe(false);
    const at = (f: number) => poseNode(t, t.nodes[id], f);
    expect(at(0).t.x).toBeCloseTo(500, 0); expect(at(60).t.x).toBeGreaterThan(500 + 380); expect(at(60).t.y).toBeCloseTo(y0, 3);
    expect(Number(rigOf(at(40))!.view)).toBe(90); expect(Number(rigOf(at(100))!.view)).toBe(-90); expect(at(109).t.x).toBeLessThan(at(70).t.x - 100);      // (Lazy Mouse 20 = a string: the way back begins when it is tight again)
    const F = Array.from({ length: 41 }, (_, i) => feet(t, id, 15 + i)), floor = Math.max(...F.flatMap((q) => [q[0][1], q[1][1]]));
    let worst = 0, n = 0; for (let i = 0; i < 40; i++) for (const k of [0, 1]) if (F[i][k][1] > floor - 1.5 && F[i + 1][k][1] > floor - 1.5) { n++; worst = Math.max(worst, Math.abs(F[i + 1][k][0] - F[i][k][0])); }
    expect(n).toBeGreaterThan(15); expect(worst).toBeLessThan(3);      // a foot flat on the floor does not slide
    // Transform Key Optimization on: far fewer keys, the feet still hold
    const ro = pilotPath(s, [id], WALKO, { ...set, opt: true }, WALK, 0, 110, path(go)).scene; expect(ro.anim!.tracks[id]["t.x"].length).toBeLessThan(15); expect(Object.keys(mclipsOf(ro, id)[0].keys)).toContain("tko.x");      // a few Position X keys; the stride correction rides in the Puppet Clip
    const G = Array.from({ length: 41 }, (_, i) => feet(ro, id, 15 + i)); let w2 = 0; for (let i = 0; i < 40; i++) for (const k of [0, 1]) if (G[i][k][1] > floor - 1.5 && G[i + 1][k][1] > floor - 1.5) w2 = Math.max(w2, Math.abs(G[i + 1][k][0] - G[i][k][0])); expect(w2).toBeLessThan(4);
    // a hand-drawn take (uneven speed, a shaky hand): few Position X keys, the stride correction plays on top, the feet still hold
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5, hand = (i: number): [number, number] => [800 + i * 7 + Math.sin(i / 9) * 40 + rnd() * 6, 300];
    const rh = pilotPath(s, [id], WALKO, { ...set, opt: true }, WALK, 0, 110, path(hand)).scene, kx = rh.anim!.tracks[id]["t.x"], tko = mclipsOf(rh, id)[0].keys["tko.x"];
    expect(kx.length).toBeLessThan(25); expect(tko.length).toBeGreaterThan(10);
    expect(poseNode(rh, rh.nodes[id], 50).t.x - Number(valueAt(kx, 50))).toBeCloseTo(Number(valueAt(tko, 50)), 6);      // played back = keys + the correction
    const Hf = Array.from({ length: 61 }, (_, i) => feet(rh, id, 20 + i)); let w3 = 0, n3 = 0; for (let i = 0; i < 60; i++) for (const k of [0, 1]) if (Hf[i][k][1] > floor - 1.5 && Hf[i + 1][k][1] > floor - 1.5) { n3++; w3 = Math.max(w3, Math.abs(Hf[i + 1][k][0] - Hf[i][k][0])); }
    expect(n3).toBeGreaterThan(15); expect(w3).toBeLessThan(4);
    // a still mouse: the walk eases back to the pose he had
    const t2 = pilotPath(s, [id], WALKO, set, WALK, 0, 60, path((i) => [800 + Math.min(i, 20) * 8, 300])).scene, ps = Object.keys(mclipsOf(t2, id)[0].keys).filter((p) => /^rig\.[rf]\./.test(p));
    expect(ps.length).toBeGreaterThan(5); const end = poseNode(t2, t2.nodes[id], 59);
    expect(Math.max(...ps.map((p) => Math.abs(Number(getProp(end, p)) - Number(getProp(s.nodes[id], p) ?? 0))))).toBeLessThan(8);
  });
  it("no Blend Motion = keys only (no clip); Blend with current motion off cuts the clips under a new take, on keeps them", () => {
    const { s, id } = ben(), o = { ...PILOT_DEFAULT, my: 0 }, p = path((i) => [800 + i * 5, 300]);
    const k = pilotPath(s, [id], o, PUPPET_DEFAULT, null, 0, 40, p); expect(k.clips.length).toBe(0); expect(mclipsOf(k.scene, id).length).toBe(0); expect(k.scene.anim!.tracks[id]["t.x"].length).toBeGreaterThan(1);
    const a = pilotPath(s, [id], WALKO, PUPPET_DEFAULT, WALK, 0, 40, p).scene;
    const cut = pilotPath(a, [id], WALKO, { ...PUPPET_DEFAULT, blend: false }, WALK, 20, 40, p).scene; expect(mclipsOf(cut, id).map((q) => [q.at, mend(q)])).toEqual([[0, 20], [20, 60]]);
    const both = pilotPath(a, [id], WALKO, { ...PUPPET_DEFAULT, blend: true }, WALK, 20, 40, p).scene; expect(mclipsOf(both, id).map((q) => [q.at, mend(q)])).toEqual([[0, 40], [20, 60]]);
  });
  it("free-bone Ben walks with Flip (mirrored by his size: Scale X keys) and his bones turn in the Puppet Clip", () => {
    let s: Scene = { ...emptyScene(), anim: { ...newAnim(), frames: 200 } }; const r = svgPartGroups(s, LAYERED_CHARACTER_SVG, 500, 1000, 700); s = r.scene;
    const g = groupNodes(s, r.ids, "Ben (free bones)"); s = humanBones(makeBoneChar(g.scene, g.id!), g.id!).scene; const id = g.id!;
    const out = pilotPath(applyPose(s, 0), [id], WALKO, { ...PUPPET_DEFAULT, lazy: 10 }, WALK, 0, 80, path((i) => [900 + (i < 40 ? i : 80 - i) * 10, 400])).scene;
    const c = mclipsOf(out, id)[0]; expect(c.fb).toBe(1); expect(Object.keys(c.keys).some((p) => p.startsWith("@mod:"))).toBe(true); expect(out.anim!.tracks[id]["t.sx"].length).toBeGreaterThan(1);
    expect(poseNode(out, out.nodes[id], 30).t.sx).toBeGreaterThan(0); expect(poseNode(out, out.nodes[id], 75).t.sx).toBeLessThan(0);
  });
  it("Flock: five butterflies follow the leader's path (keys on each one), Uniform = each 6 frames behind the one before; Turn points them along the way", () => {
    let s: Scene = { ...emptyScene(), anim: { ...newAnim(), frames: 200 } }; const bf = SPRING_SAMPLES.find((q) => q.id === "butterfly")!, ids: string[] = [];
    for (let i = 0; i < 5; i++) { const r = addSpringSample(s, bf, 300 + i * 120, 500 + (i % 2) * 60, 0.5); s = r.scene; ids.push(r.id); }
    const o = { ...PILOT_DEFAULT, faceOn: true, face: "turn" as const, fwd: 0, smooth: 2, leader: ids[0], members: ids.slice(1), delay: "uniform" as const, delayF: 6 };
    const lead = (i: number): [number, number] => [300 + i * 9, 500 - Math.sin(i / 8) * 150];
    const r = pilotPath(applyPose(s, 0), ids, o, { ...PUPPET_DEFAULT, lazy: 0, opt: false }, null, 0, 90, path(lead)), out = r.scene;
    expect(r.keyed).toEqual(ids); expect(r.clips.length).toBe(0);
    const X = (id: string, f: number) => poseNode(out, out.nodes[id], f).t.x;
    for (const k of [1, 2, 4]) expect(X(ids[k], 70) - (300 + k * 120)).toBeCloseTo(X(ids[0], 70 - 6 * k) - 300, 0);
    const r40 = poseNode(out, out.nodes[ids[0]], 40).t.rot, r20 = poseNode(out, out.nodes[ids[0]], 20).t.rot; expect(Math.abs(r40 - r20)).toBeGreaterThan(20);      // they turn into the curves
    // Random: each follower its own delay inside the range
    const rr = pilotPath(applyPose(s, 0), ids, { ...o, delay: "random", delayMin: 4, delayMax: 20 }, { ...PUPPET_DEFAULT, lazy: 0, opt: false }, null, 0, 90, path((i) => [300 + i * 9, 500])).scene;
    const lag = ids.slice(1).map((id, k) => Math.round(((X(ids[0], 80) - 300) - (poseNode(rr, rr.nodes[id], 80).t.x - (300 + (k + 1) * 120))) / 9)); expect(lag.every((d) => d >= 4 && d <= 20)).toBe(true); expect(new Set(lag).size).toBeGreaterThan(1);
  });
});
describe("Blend Motion kinds on objects", () => {
  it("an FFD clip: its frames follow the mouse onto a new FFD layer named as the Puppet Clip", () => {
    const { s, ids } = boxes(1), o = { ...PILOT_DEFAULT, motion: true, mKind: "ffd" as const, mId: "breathe" };
    const r = pilotPath(s, ids, o, PUPPET_DEFAULT, { kind: "ffd", id: "breathe" }, 0, 30, path((i) => [300 + i * 6, 500]));
    const L = ffdLayersOf(r.scene, ids[0]); expect(L.length).toBe(1); expect(L[0].name).toBe("🕹 Puppet Clip · Breathe"); expect(r.ffd.length).toBe(1);
  });
  it("an elastic motion on a click: Fade In plays once from the click and stays; with a flock the followers fade in one after another", () => {
    let { s, ids } = boxes(3); for (const id of ids) s = { ...s, nodes: { ...s.nodes, [id]: { ...s.nodes[id], opacity: 0 } } };
    const fade = ELASTIC.find((a) => a.id === "el_fadein")!, o = { ...PILOT_DEFAULT, motion: true, mKind: "anim" as const, mId: fade.id, trig: "click" as const, click: "play" as const, leader: ids[0], members: ids.slice(1), delay: "uniform" as const, delayF: 10 };
    const r = pilotPath(s, ids, o, { ...PUPPET_DEFAULT, lazy: 0 }, { kind: "anim", anim: fade }, 0, 70, path((i) => [300 + i * 3, 500], (i) => i === 5)), out = r.scene, op = (id: string, f: number) => poseNode(out, out.nodes[id], f).opacity;
    expect(r.clips.length).toBe(3); expect(mclipsOf(out, ids[0])[0].name).toBe("🕹 Puppet Clip · Fade In"); expect(Object.keys(mclipsOf(out, ids[0])[0].keys)).toEqual(["opacity"]);
    expect(op(ids[0], 4)).toBe(0); expect(op(ids[0], 13)).toBeGreaterThan(0.2); expect(op(ids[0], 13)).toBeLessThan(0.8); expect(op(ids[0], 30)).toBeCloseTo(1, 2); expect(op(ids[0], 69)).toBeCloseTo(1, 2);
    expect(op(ids[1], 13)).toBe(0); expect(op(ids[1], 40)).toBeCloseTo(1, 2); expect(op(ids[2], 23)).toBe(0); expect(op(ids[2], 50)).toBeCloseTo(1, 2);
  });
  it("Pop In scales on top of the pilot's own size and turn; the object ends as it is", () => {
    const { s, ids } = boxes(1), pop = ELASTIC.find((a) => a.id === "el_pop")!, o = { ...PILOT_DEFAULT, motion: true, mKind: "anim" as const, mId: pop.id, trig: "click" as const };
    const out = pilotPath(s, ids, o, { ...PUPPET_DEFAULT, lazy: 0, opt: false }, { kind: "anim", anim: pop }, 0, 50, path(() => [300, 500], (i) => i === 3)).scene, n = (f: number) => poseNode(out, out.nodes[ids[0]], f);
    expect(n(2).t.sx).toBe(1); expect(Math.abs(n(3).t.sx)).toBeLessThan(0.5); expect(Math.max(...Array.from({ length: 20 }, (_, i) => n(5 + i).t.sx))).toBeGreaterThan(1.03); expect(n(49).t.sx).toBeCloseTo(1, 3);
  });
  it("a picture sequence: a group shows one of its layers at a time, the pictures change while the mouse moves and stop with it", () => {
    let s: Scene = { ...emptyScene(), anim: { ...newAnim(), frames: 200 } }; const kids = ["p1", "p2", "p3", "p4"];
    for (const k of kids) s = { ...s, nodes: { ...s.nodes, [k]: box(k, 0, 0, { parent: "g" }) } };
    s = { ...s, nodes: { ...s.nodes, g: { id: "g", kind: "group", name: "Flame", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 300, y: 500, rot: 0, sx: 1, sy: 1 }, children: kids } as Scene["nodes"][string] }, root: [...s.root, "g"] };
    const o = { ...PILOT_DEFAULT, motion: true, mKind: "seq" as const, mId: "seq" };
    const r = pilotPath(s, ["g"], o, { ...PUPPET_DEFAULT, lazy: 0 }, { kind: "seq" }, 0, 60, path((i) => [300 + Math.min(i, 30) * 8, 500])), out = r.scene, vis = (f: number) => { const p = applyPose(out, f); return kids.map((k) => (p.nodes[k].visible ? 1 : 0)).join(""); };
    expect(r.clips.length).toBe(1); expect(Object.keys(mclipsOf(out, "g")[0].keys)).toEqual(["seq"]); expect(seqOf(out.nodes.g)).toBe(0);
    const seen = Array.from({ length: 30 }, (_, f) => vis(f)); expect(new Set(seen)).toEqual(new Set(["1000", "0100", "0010", "0001"])); expect(seen.every((v) => v.split("").filter((c) => c === "1").length === 1)).toBe(true);
    expect(vis(40)).toBe(vis(59));      // it holds the picture it stopped on
  });
  it("an object's own keys saved as an animation (opacity, size, turn) blend onto another object, relative to how they end", () => {
    let { s, ids } = boxes(2); const [a, b] = ids;
    for (const [f, op, sx, rot] of [[10, 0.2, 2, 90], [20, 1, 1, 0], [30, 0.4, 3, -45]] as const) { s = setKey(s, a, "opacity", f, op); s = setKey(s, a, "t.sx", f, sx); s = setKey(s, a, "t.rot", f, rot); }
    const an = captureOAnim(s, a, "Blink turn")!; expect(an.len).toBe(20); expect(an.tr.opacity.map((k) => [k.f, k.v])).toEqual([[0, 0.2], [10, 1], [20, 0.4]]); expect(an.tr["t.sx"].map((k) => k.v)).toEqual([0.6667, 0.3333, 1]); expect(an.tr["t.rot"].map((k) => k.v)).toEqual([135, 45, 0]);
    expect(captureOAnim(s, b, "none")).toBeNull();
    const o = { ...PILOT_DEFAULT, motion: true, mKind: "anim" as const, mId: an.id, trig: "click" as const };
    const out = pilotPath(s, [b], o, { ...PUPPET_DEFAULT, lazy: 0, opt: false }, { kind: "anim", anim: an }, 40, 40, path(() => [400, 500], (i) => i === 0)).scene, n = (f: number) => poseNode(out, out.nodes[b], f);
    expect(n(79).opacity).toBeCloseTo(0.4, 2); expect(n(79).t.sx).toBeCloseTo(1, 2); expect(n(79).t.rot).toBeCloseTo(0, 1); expect(n(52).t.rot).toBeGreaterThan(20);
  });
});
describe("Convert to Path and Path Properties", () => {
  const take = () => { const { s, ids } = boxes(1), go = (i: number): [number, number] => [300 + i * 8, 500 - Math.sin(i / 10) * 180];
    return { id: ids[0], go, s: pilotPath(s, ids, PILOT_DEFAULT, { ...PUPPET_DEFAULT, lazy: 0 }, null, 10, 80, path(go)).scene }; };
  it("the take's position keys become an editable pen path; the object follows it at the take's own timing (Path progress keys)", () => {
    const { s, id, go } = take(); expect(takeRange(s, id)).toEqual([10, 89]);
    const r = takeToPath(s, id)!, out = r.scene, pn = out.nodes[r.path], m = pathModOf(out, id)!;
    expect(pn.kind).toBe("shape"); expect(pn.kind === "shape" && pn.geom.type).toBe("path"); expect(m.id).toBe(r.mod); expect(m.p.path).toBe(r.path); expect(applyPose(out, 50).nodes[id].t.x).toBeGreaterThan(500);      // the object itself is on the path (its box and handles too)
    expect(out.anim!.tracks[id]?.["t.x"]).toBeUndefined(); expect(out.anim!.tracks[id]?.["t.y"]).toBeUndefined();
    const pk = out.anim!.tracks[MODK + m.id]["p.progress"]; expect(pk[0]).toMatchObject({ f: 10, v: 0 }); expect(pk[pk.length - 1]).toMatchObject({ f: 89, v: 100 });
    const pts = (pn.kind === "shape" && pn.geom.type === "path" ? pn.geom.d : "").split("C").length; expect(pts).toBeGreaterThan(3); expect(pts).toBeLessThan(30);      // a few points to reshape, not one per frame
    let worst = 0; for (let f = 10; f < 90; f++) { const q = shown(out, id, f), [x, y] = go(f - 10); worst = Math.max(worst, Math.hypot(q.x - x, q.y - y)); } expect(worst).toBeLessThan(12);
    expect(takeToPath(boxes(1).s, "o0")).toBeNull();      // nothing keyed: nothing to convert
  });
  it("a path that runs back over itself (there and back) or loops keeps its order: the object is where it was at every frame", () => {
    for (const go of [(i: number): [number, number] => [300 + (i < 45 ? i : 90 - i) * 9, 500], (i: number): [number, number] => [600 + Math.cos(i / 7) * (120 + i * 2), 500 + Math.sin(i / 7) * (120 + i * 2)]]) {
      const { s, ids } = boxes(1), id = ids[0], t = pilotPath(s, ids, PILOT_DEFAULT, { ...PUPPET_DEFAULT, lazy: 0 }, null, 0, 90, path(go)).scene, r = takeToPath(t, id)!;
      let worst = 0; for (let f = 0; f < 90; f++) { const q = shown(r.scene, id, f), w = shown(t, id, f); worst = Math.max(worst, Math.hypot(q.x - w.x, q.y - w.y)); } expect(worst).toBeLessThan(14);      // against the take itself
      const pk = r.scene.anim!.tracks[MODK + r.mod]["p.progress"].map((k) => Number(k.v)); expect(pk.every((v, i) => i === 0 || v >= pk[i - 1] - 1e-9)).toBe(true);      // forward only
    }
  });
  it("only the selected keys' frames can be converted; keys outside stay", () => {
    const { s, id } = take(), r = takeToPath(s, id, 30, 60)!; expect(r.scene.anim!.tracks[id]["t.x"].every((k) => k.f < 30 || k.f > 60)).toBe(true); expect(r.scene.anim!.tracks[MODK + r.mod]["p.progress"][0].f).toBeGreaterThanOrEqual(30);
  });
  it("Follow path keys off = one even run; Follow Path turns it along the path; offsets move / turn / size it; Reset offset; Detach leaves it where it is", () => {
    const { s, id } = take(), r = takeToPath(s, id)!, mid = r.mod; let out = followPathKeys(r.scene, mid, false);
    expect(out.anim!.tracks[MODK + mid]["p.progress"].map((k) => [k.f, k.v])).toEqual([[10, 0], [89, 100]]); out = followPathKeys(out, mid, true); expect(out.anim!.tracks[MODK + mid]["p.progress"].length).toBeGreaterThan(2);
    const setP = (sc: Scene, p: Record<string, number | boolean | string>): Scene => ({ ...sc, mods: sc.mods!.map((m) => (m.id === mid ? { ...m, p: { ...m.p, ...p } } : m)) });
    const base = shown(out, id, 50), fol = shown(setP(out, { orient: true }), id, 50); expect(base.rot).toBe(0); expect(Math.abs(fol.rot)).toBeGreaterThan(5);
    expect(shown(setP(out, { orient: true, oax: "y" }), id, 50).rot - fol.rot).toBeCloseTo(90, 6);
    const off = shown(setP(out, { ox: 40, oy: -25, orot: 30, osw: 200, osh: 50 }), id, 50); expect(off.x - base.x).toBeCloseTo(40, 6); expect(off.y - base.y).toBeCloseTo(-25, 6); expect(off.rot).toBeCloseTo(30, 6); expect(off.sx).toBeCloseTo(2, 6); expect(off.sy).toBeCloseTo(0.5, 6);
    const keyed = setKey(setP(out, { ox: 40 }), MODK + mid, "p.ox", 50, 40), rs = resetPathOffset(keyed, mid); expect(rs.mods!.find((m) => m.id === mid)!.p.ox).toBe(0); expect(rs.anim!.tracks[MODK + mid]["p.ox"]).toBeUndefined(); expect(rs.anim!.tracks[MODK + mid]["p.progress"]).toBeTruthy();
    const posed = applyPose(out, 50), det = detachPath(posed, mid); expect(pathModOf(det, id)).toBeUndefined(); expect(det.anim!.tracks[MODK + mid]).toBeUndefined(); expect(det.nodes[id].t.x).toBeCloseTo(base.x, 3); expect(det.nodes[id].t.y).toBeCloseTo(base.y, 3); expect(det.nodes[r.path]).toBeTruthy();
  });
  it("Ben's recorded walk on a path: his Puppet Clip (the walk) stays and keeps playing", () => {
    const { s, id } = ben(), t = pilotPath(s, [id], WALKO, { ...PUPPET_DEFAULT, lazy: 20 }, WALK, 0, 60, path((i) => [800 + i * 8, 300])).scene, r = takeToPath(t, id)!;
    expect(mclipsOf(r.scene, id).length).toBe(1); expect(shown(r.scene, id, 50).x).toBeGreaterThan(shown(r.scene, id, 10).x + 200);
    const a = rigOf(applyPose(r.scene, 20).nodes[id])!, b = rigOf(applyPose(r.scene, 30).nodes[id])!; expect(JSON.stringify(a.pose)).not.toBe(JSON.stringify(b.pose));
  });
});
describe("examples", () => {
  it("example 35: Ben's walk take (keys + one Puppet Clip) and five butterflies' flock takes (keys)", () => {
    const ex = CHAR_EXAMPLES.find((q) => q.id === "pilot")!, r = ex.make(), s = r.scene;
    expect(mclipsOf(s, r.select).map((c) => c.name)).toEqual(["🕹 Puppet Clip · Walk"]); expect(s.anim!.tracks[r.select]["t.x"].length).toBeGreaterThan(3);
    const b = poseNode(s, s.nodes[r.select], 60).t.x, e = poseNode(s, s.nodes[r.select], 139).t.x; expect(e).toBeLessThan(b - 100);      // he walked back
    expect(Number(rigOf(applyPose(s, 30).nodes[r.select])!.view)).toBe(90); expect(Number(rigOf(applyPose(s, 120).nodes[r.select])!.view)).toBe(-90);
    expect(Object.values(s.nodes).filter((n) => n.name.startsWith("Butterfly ")).every((n) => (s.anim!.tracks[n.id]?.["t.x"]?.length ?? 0) > 1)).toBe(true);
  });
});
