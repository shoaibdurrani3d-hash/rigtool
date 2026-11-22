// 14H-2: Parts face: the camera / stay in the character's plane / follow the body.
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { cameraStateAt, makeProjector } from "../src/engine/camera";
import { makeClip, newProject, newRigLayer } from "../src/engine/project";
import { partFacing } from "../src/engine/facing";
import { billboardAff, placementOf, rigPosed } from "../src/engine/render";
import { splitGroup } from "../src/rig/bones";
import { affApply, affScale, restAffine } from "../src/rig/rigpose";
import { autoBind, humanoidFromJoints } from "../src/rig/skeleton";
import { importSvg } from "../src/rig/svg";

const svg = fs.readFileSync(path.join(__dirname, "..", "examples", "assets", "humanoid-felix.svg"), "utf8");
function setup(custom = false) {
  const p = newProject();
  const r = newRigLayer(p, importSvg(svg, { split: splitGroup }), "Felix", "front");
  if (custom) { r.skeleton = { bones: humanoidFromJoints(r.joints) }; autoBind(r.parts, r.skeleton.bones); }
  r.clips.push(makeClip("pose", "relaxed", 0));
  p.layers.push(r);
  p.camera.base.yaw = 40; p.camera.base.pitch = 20;
  return { p, r, cam: makeProjector(cameraStateAt(p.camera, 0), p.width, p.height) };
}
const lin = (m: number[]) => m.slice(0, 4);

describe("14H parts face", () => {
  it("the camera really is orbited in the test", () => {
    const { p } = setup(); const s = cameraStateAt(p.camera, 0);
    expect(Math.abs(s.yaw)).toBeGreaterThan(30); expect(Math.abs(s.pitch)).toBeGreaterThan(10);
  });
  it("defaults: old rigs billboard (torso excepted), custom skeletons and new rigs stay flat; a part overrides", () => {
    const { r } = setup(); const torso = r.parts.find((q) => q.bone === "TORSO")!, arm = r.parts.find((q) => /ARM/.test(q.bone))!;
    expect(r.facing).toBe("plane");
    delete r.facing;
    expect(partFacing(r, arm)).toBe("camera"); expect(partFacing(r, torso)).toBe("plane");
    r.facing = "plane"; expect(partFacing(r, arm)).toBe("plane");
    arm.facing = "camera"; expect(partFacing(r, arm)).toBe("camera");
    torso.facing = "camera"; r.facing = "body"; expect(partFacing(r, torso)).toBe("camera");
  });
  it("stay in the character's plane: every part's transform is the character's transform; camera facing = the old result", () => {
    const { p, r, cam } = setup();
    r.facing = "camera"; r.parts.forEach((q) => (q.facing = "camera"));
    const old = rigPosed(r, p, 0, cam, false)!;
    delete r.facing; r.parts.forEach((q) => delete q.facing);
    const oldDefault = rigPosed(r, p, 0, cam, false)!;
    for (const q of oldDefault.parts) if (q.part.bone !== "TORSO") expect(lin(q.aff)).toEqual(lin(old.parts.find((o) => o.part === q.part)!.aff));   // unchanged
    r.facing = "plane"; r.parts.forEach((q) => delete q.facing);
    const flat = rigPosed(r, p, 0, cam, false)!;
    expect(flat.parts.length).toBe(r.parts.length);
    const Ra = restAffine(r, placementOf(r, p, 0), cam)!;
    for (const q of flat.parts) {
      // a limb may be turned by its pose, but the part's linear map is the character's plane map up to that turn: same area scale
      for (const x of q.aff) expect(Number.isFinite(x)).toBe(true);
      expect(affScale(q.aff)).toBeCloseTo(affScale(Ra), 2);   // (breathing scales the torso a hair)
    }
    // the torso (upright in the relaxed pose) has exactly the character's linear map
    const torso = flat.parts.find((q) => q.part.bone === "TORSO")!;
    lin(torso.aff).forEach((v, i) => expect(v).toBeCloseTo(lin(Ra)[i], 1));
    // and the parts keep their relative places: the head sits above the torso exactly as the art has it
    const head = flat.parts.find((q) => q.part.bone === "HEAD")!;
    const hc = r.joints.headTop || r.joints.neck;
    const a = affApply(head.aff, hc[0], hc[1]), b = affApply(Ra, hc[0], hc[1]);
    const ref = affApply(Ra, r.joints.hip[0], r.joints.hip[1]), got = affApply(torso.aff, r.joints.hip[0], r.joints.hip[1]);
    expect(Math.hypot((a[0] - got[0]) - (b[0] - ref[0]), (a[1] - got[1]) - (b[1] - ref[1]))).toBeLessThan(0.1 * affScale(Ra) * 300);
    // while facing the camera the parts are NOT the character's transform (squash / skew gone)
    const arm = old.parts.find((q) => /^ARM/.test(q.part.bone))!;
    expect(lin(arm.aff)).not.toEqual(lin(flat.parts.find((q) => q.part === arm.part)!.aff));
  });
  it("custom skeleton: flat by default, a part can face the camera, nothing is NaN", () => {
    const { p, r, cam } = setup(true);
    r.clips = [makeClip("anim", "walk", 0)];
    const a = rigPosed(r, p, 0.3, cam, false)!;
    const arm = r.parts.find((q) => /arm/i.test(q.name))!; arm.facing = "camera";
    const b = rigPosed(r, p, 0.3, cam, false)!;
    for (const q of [...a.parts, ...b.parts]) q.aff.forEach((v) => expect(Number.isFinite(v)).toBe(true));
    expect(lin(a.parts.find((q) => q.part === arm)!.aff)).not.toEqual(lin(b.parts.find((q) => q.part === arm)!.aff));
    for (const q of a.parts) if (q.part !== arm) expect(lin(q.aff)).toEqual(lin(b.parts.find((o) => o.part === q.part)!.aff));
    // billboardAff keeps the pivot where it is
    const M: any = [1, 0, 0, 1, 5, 6], Ra: any = [2, 1, -0.4, 2, 100, 100], aff = [2, 1, -0.4, 2, 110, 112] as any;
    const w = billboardAff(Ra, aff, M, [10, 20]), g = affApply(w, 10, 20), e = affApply(aff, 10, 20);
    expect(g[0]).toBeCloseTo(e[0]); expect(g[1]).toBeCloseTo(e[1]);
  });
});
