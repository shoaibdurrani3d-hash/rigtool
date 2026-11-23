// 14J-2: the humanoid custom skeleton bends its knees (the whole-leg art bends through thigh + shin) like the human rig.
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { cameraStateAt, makeProjector } from "../src/engine/camera";
import { makeClip, newProject, newRigLayer } from "../src/engine/project";
import { rigPosed } from "../src/engine/render";
import { splitGroup } from "../src/rig/bones";
import { affApply } from "../src/rig/rigpose";
import { autoBind, humanoidFromJoints } from "../src/rig/skeleton";
import { importSvg } from "../src/rig/svg";

const svg = fs.readFileSync(path.join(__dirname, "..", "examples", "assets", "humanoid-felix.svg"), "utf8");
function setup(clip: { kind: "anim" | "pose"; ref: string }, custom: boolean) {
  const p = newProject();
  const r = newRigLayer(p, importSvg(svg, { split: splitGroup }), "Felix", "front");
  if (custom) { r.skeleton = { bones: humanoidFromJoints(r.joints) }; autoBind(r.parts, r.skeleton.bones); }
  r.clips.push(makeClip(clip.kind, clip.ref, 0));
  p.layers.push(r);
  return { p, r, cam: (t: number) => makeProjector(cameraStateAt(p.camera, t), p.width, p.height) };
}
const ang = (a: { x: number; y: number }, b: { x: number; y: number }, c: { x: number; y: number }) => {
  const u = [a.x - b.x, a.y - b.y], v = [c.x - b.x, c.y - b.y];
  return (Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1]) / (Math.hypot(...u) * Math.hypot(...v) || 1)))) * 180) / Math.PI;
};
const cases: [string, "anim" | "pose", string, number[]][] = [["Walk", "anim", "walk", [0.15, 0.45, 0.75]], ["Run", "anim", "run", [0.1, 0.3, 0.5]], ["squat", "pose", "squat", [0.5]], ["kneel", "pose", "fullkneel", [0.5]], ["sit", "pose", "chairsit", [0.5]]];
describe("14J humanoid legs bend", () => {
  it("leg art spanning thigh + shin is bound as a bending part on the thigh bone", () => {
    const { r } = setup({ kind: "anim", ref: "walk" }, true);
    const bones = r.skeleton!.bones, leg = r.parts.find((q) => q.name === "leg_R")!;
    expect(bones.find((b) => b.id === leg.bone)!.name).toBe("Leg R 1");
    expect(leg.mode).toBe("bend");
    // single-segment parts stay rigid on their own bone
    expect(r.parts.find((q) => q.name === "upper_arm_R")!.mode).toBe("rigid");
  });
  for (const [label, kind, ref, times] of cases) it(`${label}: knee angle matches the human rig, the shin art follows the posed knee / ankle`, () => {
    const H = setup({ kind, ref }, false), C = setup({ kind, ref }, true);
    for (const t of times) {
      const ph = rigPosed(H.r, H.p, t, H.cam(t), false)!, pc = rigPosed(C.r, C.p, t, C.cam(t), false)!;
      for (const s of ["R", "L"]) {
        const kh = ang(ph.J["hip" + s], ph.J["knee" + s], ph.J["ankle" + s]);
        const bones = C.r.skeleton!.bones, b1 = bones.find((b) => b.name === `Leg ${s} 1`)!, b2 = bones.find((b) => b.name === `Leg ${s} 2`)!;
        const kc = ang(pc.J["h:" + b1.id], pc.J["t:" + b1.id], pc.J["t:" + b2.id]);
        expect(Math.abs(kh - kc)).toBeLessThan(3);
        // the leg ART: its knee and ankle points land on the posed knee / ankle
        const part = pc.parts.find((q) => q.part.name === "leg_" + s)!, art = C.r.joints;
        const at = (k: string) => { const a = art[k]; return part.map ? part.map(a[0], a[1]) : affApply(part.aff, a[0], a[1]); };
        // the middle of the thigh art follows the thigh bone (it stayed behind when the whole leg was bound rigidly to the shin)
        const hp = art["hip" + s], kp = art["knee" + s], mid = at("hip" + s) && (part.map ? part.map((hp[0] + kp[0]) / 2, (hp[1] + kp[1]) / 2) : affApply(part.aff, (hp[0] + kp[0]) / 2, (hp[1] + kp[1]) / 2));
        const th = [(pc.J["h:" + b1.id].x + pc.J["t:" + b1.id].x) / 2, (pc.J["h:" + b1.id].y + pc.J["t:" + b1.id].y) / 2];
        expect(Math.hypot(mid[0] - th[0], mid[1] - th[1])).toBeLessThan(0.05 * Math.hypot(pc.J["h:" + b1.id].x - pc.J["t:" + b1.id].x, pc.J["h:" + b1.id].y - pc.J["t:" + b1.id].y) + 4);
        for (const [k, id] of [["knee" + s, "t:" + b1.id], ["ankle" + s, "t:" + b2.id]] as const) {
          const q = at(k);
          expect(Math.hypot(q[0] - pc.J[id].x, q[1] - pc.J[id].y)).toBeLessThan(0.12 * Math.hypot(pc.J["h:" + b1.id].x - pc.J["t:" + b2.id].x, pc.J["h:" + b1.id].y - pc.J["t:" + b2.id].y) + 8);
        }
      }
    }
  });
});
