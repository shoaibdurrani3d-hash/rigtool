// 14J-1: parts keep their screen places when the camera orbits / rolls, for every rig type; "face the camera" gives the old result.
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { cameraStateAt, makeProjector } from "../src/engine/camera";
import { makeClip, newProject, newRigLayer } from "../src/engine/project";
import { partFacing } from "../src/engine/facing";
import { placementOf, rigPosed } from "../src/engine/render";
import { splitGroup } from "../src/rig/bones";
import { affApply, restAffine } from "../src/rig/rigpose";
import { autoBind, humanoidFromJoints } from "../src/rig/skeleton";
import { importSvg } from "../src/rig/svg";

const svg = fs.readFileSync(path.join(__dirname, "..", "examples", "assets", "humanoid-felix.svg"), "utf8");
function setup(custom: boolean, yaw: number, pitch: number, roll: number) {
  const p = newProject();
  const r = newRigLayer(p, importSvg(svg, { split: splitGroup }), "Felix", "front");
  delete (r as any).facing; delete (r as any).cards3d;       // an old / unset rig (Flat 2D; new rigs default to 3D cards, 14P)
  if (custom) { r.skeleton = { bones: humanoidFromJoints(r.joints) }; autoBind(r.parts, r.skeleton.bones); }
  r.clips.push(makeClip("pose", "relaxed", 0));
  p.layers.push(r);
  Object.assign(p.camera.base, { yaw, pitch, roll });
  return { p, r, cam: makeProjector(cameraStateAt(p.camera, 0), p.width, p.height) };
}
// where the head's neck joint sits relative to the torso's hip joint, in character-plane units
function rel(p: any, r: any, cam: any) {
  const pr = rigPosed(r, p, 0, cam, false)!;
  const head = pr.parts.find((q) => q.part.bone === "HEAD" || /head/i.test(q.part.name))!, torso = pr.parts.find((q) => q.part.bone === "TORSO" || /torso/i.test(q.part.name))!;
  const n = r.joints.neck, h = r.joints.hip;
  const a = affApply(head.aff, n[0], n[1]), b = affApply(torso.aff, h[0], h[1]);
  const Ra = restAffine(r, placementOf(r, p, 0), cam)!, a0 = affApply(Ra, n[0], n[1]), b0 = affApply(Ra, h[0], h[1]);
  return Math.hypot((a[0] - b[0]) - (a0[0] - b0[0]), (a[1] - b[1]) - (a0[1] - b0[1])) / Math.hypot(a0[0] - b0[0], a0[1] - b0[1]);
}
describe("14J parts stay in the character's plane by default", () => {
  for (const custom of [false, true]) for (const [yaw, pitch, roll] of [[40, 20, 0], [40, 20, 15], [-30, 10, 15]]) {
    it(`${custom ? "custom skeleton" : "human rig"} orbit ${yaw}/${pitch} roll ${roll}: no piling up`, () => {
      const { p, r, cam } = setup(custom, yaw, pitch, roll);
      expect(partFacing(r, r.parts.find((q) => /arm/i.test(q.name)) || r.parts[0])).toBe("plane");
      expect(rel(p, r, cam)).toBeLessThan(0.08);
    });
  }
  it("human rig: 'face the camera' still gives the old, different result", () => {
    const { p, r, cam } = setup(false, 40, 20, 15);
    const flat = rigPosed(r, p, 0, cam, false)!;
    r.facing = "camera";
    const bb = rigPosed(r, p, 0, cam, false)!;
    const arm = flat.parts.find((q) => /^ARM/.test(q.part.bone))!;
    expect(bb.parts.find((q) => q.part === arm.part)!.aff.slice(0, 4)).not.toEqual(arm.aff.slice(0, 4));
  });
});
