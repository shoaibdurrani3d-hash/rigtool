// 14G-1: wide-shouldered humanoid art plays the library; the humanoid custom skeleton plays it too.
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { SR } from "../src/core/sr";
import { cameraStateAt, makeProjector } from "../src/engine/camera";
import { makeClip, newProject, newRigLayer } from "../src/engine/project";
import { rigPosed } from "../src/engine/render";
import { splitGroup, BONE } from "../src/rig/bones";
import { affApply, easeInward } from "../src/rig/rigpose";
import { autoBind, humanoidFromJoints, humanoidJoints, isHumanoid } from "../src/rig/skeleton";
import { importSvg } from "../src/rig/svg";
import type { RigLayer } from "../src/engine/types";

const svg = fs.readFileSync(path.join(__dirname, "..", "examples", "assets", "humanoid-felix.svg"), "utf8");
function setup(clip: { kind: "anim" | "pose"; ref: string }, custom = false) {
  const p = newProject();
  const r = newRigLayer(p, importSvg(svg, { split: splitGroup }), "Felix", "front");
  if (custom) { r.skeleton = { bones: humanoidFromJoints(r.joints) }; autoBind(r.parts, r.skeleton.bones); }
  r.clips.push(makeClip(clip.kind, clip.ref, 0));
  p.layers.push(r);
  return { p, r, cam: (t: number) => makeProjector(cameraStateAt(p.camera, t), p.width, p.height) };
}
const poses = ["relaxed", ...Object.keys(SR.POSES).filter((k) => k !== "relaxed").slice(10, 12)];
const walkTimes = [0, 0.15, 0.3, 0.45, 0.6, 0.75, 0.9, 1.05];

describe("14G humanoid on the human rig", () => {
  it("imports as 12 parts with the shoulder pivots well off the body column", () => {
    const { r } = setup({ kind: "anim", ref: "walk" });
    expect(r.parts.length).toBe(12);
    expect(r.joints.chest[0] - r.joints.shoulderR[0]).toBeGreaterThan(80);
  });
  it("Walk: the hands / elbows never cross the body's centre line", () => {
    const { p, r, cam } = setup({ kind: "anim", ref: "walk" });
    for (const t of walkTimes) {
      const J = rigPosed(r, p, t, cam(t), false)!.J;
      // body axis: pelvis -> chest on screen; lateral = across it (screen right positive)
      const ax = [J.chest.x - J.hip.x, J.chest.y - J.hip.y], L = Math.hypot(ax[0], ax[1]), lat = [-ax[1] / L, ax[0] / L];
      const side = (k: string) => (J[k].x - J.hip.x) * lat[0] + (J[k].y - J.hip.y) * lat[1];
      const sgn = Math.sign(lat[0]) || 1;
      for (const k of ["elbow", "wrist", "hand"]) { expect(side(k + "R") * sgn).toBeLessThan(0); expect(side(k + "L") * sgn).toBeGreaterThan(0); }
    }
  });
  it("Walk and 3 poses: the shoulder stays on the art's shoulder pivot of the torso, no part is left behind", () => {
    for (const c of [{ kind: "anim" as const, ref: "walk" }, ...poses.map((ref) => ({ kind: "pose" as const, ref }))]) {
      const { p, r, cam } = setup(c);
      for (const t of c.kind === "anim" ? walkTimes : [0.5]) {
        const pr = rigPosed(r, p, t, cam(t), false)!;
        const torso = pr.parts.find((q) => q.part.bone === "TORSO")!;
        for (const s of ["R", "L"]) {
          const q = affApply(torso.aff, r.joints["shoulder" + s][0], r.joints["shoulder" + s][1]);
          expect(Math.hypot(q[0] - pr.J["shoulder" + s].x, q[1] - pr.J["shoulder" + s].y)).toBeLessThan(0.03 * torso.scale * 300 + 6);
        }
        for (const q of pr.parts) {
          const bd = BONE[q.part.bone];
          const a = r.joints[bd.a], pa = q.map ? q.map(a[0], a[1]) : affApply(q.aff, a[0], a[1]);
          expect(Math.hypot(pa[0] - pr.J[bd.a].x, pa[1] - pr.J[bd.a].y)).toBeLessThan(2);   // every part's anchor is on its own joint
        }
      }
    }
  });
  it("easing only touches reaches toward the centre line; outward and small reaches are as before", () => {
    expect(easeInward(-30, 90)).toBe(-30); expect(easeInward(5, 90)).toBe(5);
    expect(easeInward(400, 90)).toBeLessThan(90 * 0.31); expect(easeInward(70, 90)).toBeGreaterThan(easeInward(20, 90));
  });
});

describe("14G humanoid custom skeleton plays the library", () => {
  it("is recognised as a humanoid (names -> joints)", () => {
    const { r } = setup({ kind: "anim", ref: "walk" }, true);
    expect(isHumanoid(r.skeleton!.bones)).toBe(true);
    expect(humanoidJoints("Arm R 2")).toEqual(["elbowR", "wristR"]); expect(humanoidJoints("Tail 1")).toBeNull();
  });
  it("gives the same joint angles as the human rig for Walk and 3 poses", () => {
    for (const c of [{ kind: "anim" as const, ref: "walk" }, ...poses.map((ref) => ({ kind: "pose" as const, ref }))]) {
      const H = setup(c), C = setup(c, true);
      for (const t of c.kind === "anim" ? [0.15, 0.45, 0.75] : [0.5]) {
        const jh = rigPosed(H.r, H.p, t, H.cam(t), false)!.J, jc = rigPosed(C.r, C.p, t, C.cam(t), false)!.J;
        const ang = (a: { x: number; y: number }, b: { x: number; y: number }) => (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
        const diff = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);
        let n = 0;
        for (const b of C.r.skeleton!.bones) {
          const jj = humanoidJoints(b.name);
          if (!jj || /^foot/i.test(b.name)) continue;      // feet: the human rig levels the toe, the bone keeps its drawn toe
          expect(diff(ang(jc["h:" + b.id], jc["t:" + b.id]), ang(jh[jj[0]], jh[jj[1]]))).toBeLessThan(1); n++;
        }
        expect(n).toBeGreaterThanOrEqual(12);
      }
    }
  });
  it("the shoulder joint of the custom skeleton stays on the torso's shoulder pivot, and the feet stay on the ground", () => {
    const { p, r, cam } = setup({ kind: "anim", ref: "walk" }, true);
    const rest = rigPosed(r, p, 0, cam(0), true)!;
    for (const t of walkTimes) {
      const pr = rigPosed(r, p, t, cam(t), false)!;
      const shR = r.skeleton!.bones.find((b) => b.name === "Arm R 1")!;
      const torPart = pr.parts.find((q) => q.part.name === "torso")!;      // 14M: bends along lower + upper torso
      const q = torPart.map ? torPart.map(r.joints.shoulderR[0], r.joints.shoulderR[1]) : affApply(torPart.aff, r.joints.shoulderR[0], r.joints.shoulderR[1]);
      // the torso part (rigid on the Torso bone) and the arm bone's head agree to within the clavicle's own turn
      expect(Math.hypot(q[0] - pr.J["h:" + shR.id].x, q[1] - pr.J["h:" + shR.id].y)).toBeLessThan(12);
      const low = Math.max(...pr.parts.filter((x) => /^foot/i.test(x.part.name)).flatMap((x) => { const it = x.part.items[0]; return it.kind === "vector" ? it.paths[0].nodes.map((n) => affApply(x.aff, n.x, n.y)[1]) : [0]; }));
      expect(Math.abs(low - p.groundY)).toBeLessThan(25);
    }
    expect(rest.parts.length).toBe(12);
  });
  it("a skeleton opted out (library: false) or a layer without clips stays as drawn", () => {
    const { p, r, cam } = setup({ kind: "anim", ref: "walk" }, true);
    (r as RigLayer).skeleton!.library = false;
    const a = rigPosed(r, p, 0.45, cam(0.45), false)!, b = rigPosed(r, p, 0.45, cam(0.45), true)!;
    for (const k of Object.keys(b.J)) expect(a.J[k].x).toBeCloseTo(b.J[k].x, 3);
  });
});
