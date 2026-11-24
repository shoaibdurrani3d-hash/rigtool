import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { newProject, newRigLayer, newCharacter, makeClip } from "../src/engine/project";
import { importSvg } from "../src/rig/svg";
import { splitGroup } from "../src/rig/bones";
import { fk, solveIK, templateBones, autoBind, boneMap, elasticOffset, TEMPLATES } from "../src/rig/skeleton";
import { affApply } from "../src/rig/rigpose";
import { apply3D, PREMADE_NAMES, rotAround } from "../src/engine/pose3d";
import { skeletonAt } from "../src/engine/render";
import { setTrack } from "../src/engine/tracks";
import { partGizmo, trackGain } from "../src/engine/gizmo";
import { cameraStateAt, makeProjector } from "../src/engine/camera";
import type { RigLayer } from "../src/engine/types";

const svg = fs.readFileSync(path.join(__dirname, "fixtures", "character.svg"), "utf8");
const near = (a: number[], b: number[], tol: number) => Math.hypot(a[0] - b[0], a[1] - b[1]) <= tol;

describe("true 3D posing", () => {
  it("rotation helper turns a point around an axis", () => {
    const q = rotAround([1, 0, 0], [0, 0, 0], [0, 1, 0], 90);
    expect(q[0]).toBeCloseTo(0); expect(Math.abs(q[2])).toBeCloseTo(1);
  });
  it("opening a leg moves the knee out of the pose plane and keeps the other foot down", () => {
    const p = newProject(); const c = newCharacter(p, "man"); c.clips.push(makeClip("pose", "relaxed", 0)); p.layers.push(c);
    const before = skeletonAt(c, p, 0.5).j;
    setTrack(c, "out.legR", 0, 45);
    const after = skeletonAt(c, p, 0.5).j;
    expect(Math.abs(after.kneeR[2] - before.kneeR[2])).toBeGreaterThan(20);
    expect(Math.max(after.ankleL[1], after.ankleR[1])).toBeCloseTo(Math.max(before.ankleL[1], before.ankleR[1]), 3);
    setTrack(c, "len.armR_up", 0, 1.5);
    const longer = skeletonAt(c, p, 0.5).j;
    const L0 = Math.hypot(...([0, 1, 2].map((i) => before.elbowR[i] - before.chest[i])) as [number, number, number]);
    const L1 = Math.hypot(...([0, 1, 2].map((i) => longer.elbowR[i] - longer.chest[i])) as [number, number, number]);
    expect(L1 / L0).toBeCloseTo(1.5, 1);
    void apply3D; void PREMADE_NAMES;
  });
  it("gizmo rings measure how a track turns the part on screen", () => {
    const p = newProject(); const c = newCharacter(p, "man"); c.clips.push(makeClip("pose", "relaxed", 0)); p.layers.push(c);
    const cam = makeProjector(cameraStateAt(p.camera, 0), p.width, p.height);
    const g = partGizmo(c, p, 0.5, cam, "armR_up")!;
    expect(g.rings.map((r) => r.key)).toEqual(["X", "Y", "Z"]);
    expect(Math.abs(trackGain(c, p, 0.5, cam, g, "a0"))).toBeGreaterThan(0.5);
  });
});

describe("custom skeletons", () => {
  const p = newProject();
  const r = newRigLayer(p, importSvg(svg, { split: splitGroup }), "Beast", "front") as RigLayer;
  const box = { x0: 0, y0: 0, x1: 400, y1: 300 };
  for (const kind of TEMPLATES) it(`template ${kind}`, () => expect(templateBones(kind, box).length).toBeGreaterThan(3));
  it("FK: at rest the bones are as drawn; rotating a parent carries the children", () => {
    r.skeleton = { bones: templateBones("Quadruped", box) };
    const B = r.skeleton.bones, P0 = fk(r, 0);
    for (const b of B) { expect(near(P0[b.id].head, b.head, 1e-6)).toBe(true); expect(near(P0[b.id].tail, b.tail, 1e-6)).toBe(true); }
    const neck = B.find((b) => b.name === "Neck")!, head = B.find((b) => b.name === "Head")!;
    setTrack(r, "rot." + neck.id, 0, 30);
    const P1 = fk(r, 0);
    expect(near(P1[head.id].head, P1[neck.id].tail, 1e-6)).toBe(true);
    expect(near(P1[head.id].tail, head.tail, 1)).toBe(false);
    r.tracks = {};
  });
  it("IK chain reaches the target", () => {
    const leg = r.skeleton!.bones.find((b) => b.name === "Front leg R 3")!;
    const target: [number, number] = [leg.tail[0] + 40, leg.tail[1] - 60];
    const d = solveIK(r, 0, leg.id, target, 3);
    for (const [k, v] of Object.entries(d)) setTrack(r, "rot." + k, 0, v);
    expect(near(fk(r, 0)[leg.id].tail, target, 2)).toBe(true);
    r.tracks = {};
  });
  it("bone map: identity at rest, follows the posed bone", () => {
    const b = r.skeleton!.bones[0];
    const m = boneMap(b, { head: b.head, tail: b.tail, rot: 0 });
    const q = affApply(m, 123, 45); expect(q[0]).toBeCloseTo(123); expect(q[1]).toBeCloseTo(45);
  });
  it("elastic tail lags when the body turns", () => {
    const hips = r.skeleton!.bones.find((b) => b.name === "Hips")!, tail = r.skeleton!.bones.find((b) => b.name === "Tail 1")!;
    r.trackAnim = { ["rot." + hips.id]: true };
    r.tracks = { ["rot." + hips.id]: [{ t: 0, v: 0, ease: "linear" }, { t: 0.3, v: 40, ease: "linear" }] };
    expect(Math.abs(elasticOffset(r, tail, 0.32))).toBeGreaterThan(0.5);
    r.tracks = {}; r.trackAnim = {};
  });
  it("auto-bind attaches each part to its nearest bone", () => {
    autoBind(r.parts, r.skeleton!.bones);
    expect(r.parts.every((q) => r.skeleton!.bones.some((b) => b.id === q.bone))).toBe(true);
  });
  it("fish template swims by itself (wave)", () => {
    const f = { ...r, skeleton: { bones: templateBones("Fish", box) }, tracks: {} } as RigLayer;
    const tip = f.skeleton!.bones.find((b) => b.name === "Spine 4")!;
    expect(near(fk(f, 0.1)[tip.id].tail, fk(f, 0.5)[tip.id].tail, 0.5)).toBe(false);
  });
});

import { flexWidths, morphPath, bendSide, autoFlexAmount, flexWarp } from "../src/vector/muscle";
describe("muscle look", () => {
  it("flex grows a one-sided bicep on the inside of the bend", () => {
    const w = flexWidths([], 1, true, 0.5);
    const at = (u: number) => w.reduce((b, q) => (Math.abs(q.u - u) < Math.abs(b.u - u) ? q : b));
    const bi = at(0.26);
    expect(bi.l).toBeGreaterThan(2.5); expect(bi.r).toBeLessThan(1.8);
    const fo = at(0.64);
    expect(fo.r).toBeGreaterThan(fo.l);
    expect(flexWidths([], 0, true)).toEqual([]);
  });
  it("bend side and auto flex", () => {
    expect(bendSide({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 })).toBe(1);
    expect(bendSide({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: -10 })).toBe(-1);
    expect(autoFlexAmount(20)).toBe(0); expect(autoFlexAmount(140)).toBe(1);
  });
  it("filled arms swell inside the bend only", () => {
    const f = flexWarp({ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 80 }, 1);
    const inside = f(50, 10), outside = f(50, -10);
    expect(inside[1]).toBeGreaterThan(20); expect(outside[1]).toBeCloseTo(-10, 0);
  });
  it("shape keys morph between drawings, even with different point counts", () => {
    const a = { closed: true, nodes: [0, 1, 2, 3].map((i) => ({ x: [0, 10, 10, 0][i], y: [0, 0, 10, 10][i], ix: 0, iy: 0, ox: 0, oy: 0 })) };
    const b = { closed: true, nodes: [0, 1, 2, 3].map((i) => ({ x: [0, 20, 20, 0][i], y: [0, 0, 20, 20][i], ix: 0, iy: 0, ox: 0, oy: 0 })) };
    const h = morphPath(a, b, 0.5);
    expect(h.nodes[2].x).toBeCloseTo(15);
    const c = { closed: true, nodes: [...b.nodes, { x: 5, y: 25, ix: 0, iy: 0, ox: 0, oy: 0 }] };
    expect(morphPath(a, c, 0.5).nodes.length).toBeGreaterThanOrEqual(24);
  });
});
