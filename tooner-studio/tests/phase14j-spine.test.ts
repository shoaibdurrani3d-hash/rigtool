// 14J-3: two-bone torso (lower torso pelvis -> waist, upper torso waist -> chest) on the human rig and the humanoid skeleton.
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { SR } from "../src/core/sr";
import { cameraStateAt, makeProjector } from "../src/engine/camera";
import { makeClip, newProject, newRigLayer } from "../src/engine/project";
import { rigPosed } from "../src/engine/render";
import { BONE, autoPivots, splitGroup, waistOf } from "../src/rig/bones";
import { LOWER_LEAN, rigMetrics, rigSkeleton } from "../src/rig/rigpose";
import { autoBind, elasticOffset, fk, humanoidFromJoints, humanoidJoints, isHumanoid } from "../src/rig/skeleton";
import { importSvg } from "../src/rig/svg";
import { poseAt } from "../src/engine/timeline";
import { affApply } from "../src/rig/rigpose";

const svg = fs.readFileSync(path.join(__dirname, "..", "examples", "assets", "humanoid-felix.svg"), "utf8");
function setup(custom = false) {
  const p = newProject();
  const r = newRigLayer(p, importSvg(svg, { split: splitGroup }), "Felix", "front");
  if (custom) { r.skeleton = { bones: humanoidFromJoints(r.joints) }; autoBind(r.parts, r.skeleton.bones); }
  r.clips.push(makeClip("pose", "relaxed", 0));
  p.layers.push(r);
  return { p, r, cam: makeProjector(cameraStateAt(p.camera, 0), p.width, p.height) };
}
const place = { x: 0, y: 0, z: 0, yaw: 0, scale: 1 };
const angOf = (a: number[], b: number[]) => (Math.atan2(b[0] - a[0], -(b[1] - a[1])) * 180) / Math.PI;     // from vertical, + = leaning to +x
const leanPose = Object.values(SR.POSES).find((q) => q.s && Math.abs(q.s) > 8 && q.v === "s")!;

describe("14J two-bone torso: joints and bones", () => {
  it("rig bones: HIPS = lower torso (hip -> pelvis), TORSO = upper torso (waist -> chest); a waist joint is exported", () => {
    expect(BONE.TORSO.a).toBe("waist"); expect(BONE.TORSO.label).toMatch(/Upper torso/); expect(BONE.HIPS.label).toMatch(/Lower torso/);
    const { r } = setup();
    expect(r.joints.waist).toBeTruthy();
    const w = waistOf({ hip: [0, 100], chest: [0, 0] } as any); expect(w[1]).toBeCloseTo(60);
    expect(autoPivots(r.parts, "front").waist).toBeTruthy();
  });
  it("humanoid skeleton has Lower torso (root: legs) and Upper torso (neck, head, arms)", () => {
    const { r } = setup(true), b = r.skeleton!.bones, by = (n: string) => b.find((q) => q.name === n)!;
    expect(by("Lower torso").parent).toBeNull(); expect(by("Upper torso").parent).toBe(by("Lower torso").id);
    expect(by("Neck").parent).toBe(by("Upper torso").id); expect(by("Arm R 1").parent === by("Upper torso").id || by("Shoulder R")?.parent === by("Upper torso").id).toBe(true);
    expect(by("Leg R 1").parent).toBe(by("Lower torso").id);
    expect(isHumanoid(b)).toBe(true); expect(humanoidJoints("Upper torso")).toEqual(["waist", "chest"]);
    // 14M: torso art that crosses the waist bends along both bones (the hips stay when the upper bone turns)
    const tp = r.parts.find((q) => q.name === "torso")!;
    expect(tp.mode).toBe("bend"); expect(tp.chain).toEqual([by("Lower torso").id, by("Upper torso").id]); expect(tp.bone).toBe(by("Lower torso").id);
  });
});
describe("14J two-bone torso: posing", () => {
  it("14M: the library's spine value leans the UPPER torso fully and the lower torso only by a smaller share; the upper bone keeps its length", () => {
    const { r } = setup(), M = rigMetrics(r), sol = SR.solve(leanPose, M.P, { headScale: 1, stroke: M.sole * 2 });
    const J = rigSkeleton(r, leanPose, place, true).j;
    const v = (a: string, b: string) => Math.hypot(J[b][0] - J[a][0], J[b][1] - J[a][1], J[b][2] - J[a][2]);
    expect(v("hip", "waist")).toBeCloseTo(0.4 * M.P.spine, 2); expect(v("waist", "chest")).toBeCloseTo(0.6 * M.P.spine, 2);
    const lean = (a: string, b: string) => (Math.atan2(J[b][0] - J[a][0], -(J[b][1] - J[a][1])) * 180) / Math.PI;
    expect(Math.abs(lean("hip", "waist"))).toBeLessThan(Math.abs(lean("waist", "chest")) * 0.8);
    expect(lean("hip", "waist") / lean("waist", "chest")).toBeCloseTo(LOWER_LEAN, 1);
    expect(lean("waist", "chest")).toBeCloseTo(sol.s, 0);
    for (const k of ["neck", "headTop", "handR", "elbowL"]) expect(J[k].every(Number.isFinite)).toBe(true);
  });
  it("old projects unchanged: the torso art (now on the upper bone) still maps the art's hip and chest onto the posed hip and chest", () => {
    const { p, r, cam } = setup();
    r.clips = [makeClip("pose", leanPose.id!, 0)];
    delete (r.joints as any).waist;                       // a project saved before the waist joint existed
    const pr = rigPosed(r, p, 0, cam, false)!, torso = pr.parts.find((q) => q.part.bone === "TORSO")!, W = waistOf(r.joints as any);
    for (const [k, a] of [["waist", W], ["chest", r.joints.chest]] as const) { const q = affApply(torso.aff, a[0], a[1]); expect(Math.hypot(q[0] - pr.J[k].x, q[1] - pr.J[k].y)).toBeLessThan(0.6); }
  });
  it("bend a pose forward 30°: the upper torso turns more than the lower, arms and head follow", () => {
    const { r } = setup(), pose = SR.POSES.relaxed;
    const base = rigSkeleton(r, pose, place, true).j, bent = rigSkeleton(r, pose, place, true, (k) => (k === "spine.bend" ? 30 : 0)).j;
    const ang = (J: Record<string, number[]>, a: string, b: string) => angOf([J[a][0], J[a][1]], [J[b][0], J[b][1]]);
    const low = ang(bent, "hip", "waist") - ang(base, "hip", "waist"), up = ang(bent, "waist", "chest") - ang(base, "waist", "chest");
    expect(up).toBeCloseTo(30, 0); expect(low).toBeCloseTo(12, 0); expect(up).toBeGreaterThan(low + 10);
    // the head turns with the upper torso (neck -> head top turned by the same 30°), the shoulders sit on the chest
    const head = ang(bent, "neck", "headTop") - ang(base, "neck", "headTop"); expect(head).toBeCloseTo(30, 0);
    for (const s of ["R", "L"]) expect(Math.hypot(bent["shoulder" + s][0] - bent.chest[0], bent["shoulder" + s][1] - bent.chest[1])).toBeLessThan(0.7 * Math.hypot(bent.chest[0] - bent.hip[0], bent.chest[1] - bent.hip[1]));
    // old projects: no bend track = identical joints
    const same = rigSkeleton(r, pose, place, true, () => 0).j;
    for (const k of Object.keys(base)) base[k].forEach((v, i) => expect(same[k][i]).toBeCloseTo(v, 9));
  });
  it("custom skeleton: the library's spine value turns the upper bone (lower: a share) and the bend track bends it", () => {
    const { p, r, cam } = setup(true);
    r.clips = [makeClip("pose", leanPose.id!, 0)];
    const b = r.skeleton!.bones, lo = b.find((q) => q.name === "Lower torso")!, up = b.find((q) => q.name === "Upper torso")!;
    const f = fk(r, 0.5), world = (id: string) => f[id].rot;
    expect(Math.abs(world(up.id))).toBeGreaterThan(5);                          // 14M: the upper bone takes the lean, the lower a smaller share
    { const q = world(lo.id) / world(up.id); expect(q).toBeGreaterThan(0.2); expect(q).toBeLessThan(0.6); }       // ~LOWER_LEAN (the upper bone also carries the small lag)
    r.tracks = { "spine.bend": [{ t: 0, v: 30 }] } as any;
    const g = fk(r, 0.5);
    expect(g[up.id].rot - world(up.id)).toBeCloseTo(30, 0); expect(g[lo.id].rot - world(lo.id)).toBeCloseTo(12, 0);
    const pr = rigPosed(r, p, 0.5, cam, false)!; for (const q of pr.parts) q.aff.forEach((v) => expect(Number.isFinite(v)).toBe(true));
  });
  it("the upper torso lags the spine value a little while it moves (pose.sl), not when it holds", () => {
    const { r } = setup();
    r.clips = [makeClip("anim", "walk", 0)];
    const sl = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6].map((t) => (poseAt(r, t) as any).sl || 0);
    expect(sl.some((v) => Math.abs(v) > 0.05)).toBe(true); expect(sl.every((v) => Math.abs(v) <= 12)).toBe(true);
    r.clips = [makeClip("pose", "relaxed", 0)];
    expect((poseAt(r, 1) as any).sl).toBeUndefined();
  });
  it("elastic follow-through on the upper torso wobbles after a move", () => {
    const { r } = setup(true), b = r.skeleton!.bones, lo = b.find((q) => q.name === "Lower torso")!, up = b.find((q) => q.name === "Upper torso")!;
    r.clips = [];
    r.skeleton!.library = false;
    r.tracks = { ["rot." + lo.id]: [{ t: 0, v: 0 }, { t: 0.2, v: 25 }, { t: 3, v: 25 }] } as any;
    up.elastic = 0; expect(elasticOffset(r, up, 0.35)).toBe(0);
    up.elastic = 1;
    const vals = [0.25, 0.3, 0.35, 0.4, 0.45, 0.5].map((t) => elasticOffset(r, up, t));
    expect(vals.some((v) => Math.abs(v) > 0.3)).toBe(true);
    expect(Math.abs(elasticOffset(r, up, 2.5))).toBeLessThan(0.5);               // settles
    expect(fk(r, 0.4)[up.id].rot).not.toBeCloseTo(fk(r, 0.4, undefined, false)[up.id].rot, 2);
  });
});
