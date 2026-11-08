import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { SR } from "../src/core/sr";
import { cameraStateAt, makeProjector } from "../src/engine/camera";
import { makeClip, newProject, newRigLayer } from "../src/engine/project";
import { placementOf, rigPosed } from "../src/engine/render";
import { boneForName, splitGroup, tokens, BONE } from "../src/rig/bones";
import { bendMapper, boneAffine, limbCurve, poseRig, rigMetrics, rigSkeleton, subdivide, affApply } from "../src/rig/rigpose";
import { cleanName, importSvg, parsePathData, parseTransform } from "../src/rig/svg";
import { flatten } from "../src/vector/geom";
import { poseAt } from "../src/engine/timeline";

const svg = fs.readFileSync(path.join(__dirname, "fixtures", "character.svg"), "utf8");
const near = (a: number[], b: number[], tol: number) => Math.hypot(a[0] - b[0], a[1] - b[1]) <= tol;

describe("SVG import", () => {
  const art = importSvg(svg, { split: splitGroup });
  it("reads Illustrator layers as parts (wrapper group skipped, limb group split)", () => {
    expect(art.width).toBe(400);
    expect(art.parts.map((p) => p.name)).toEqual([
      "Leg_R", "Foot_R", "Thigh_L", "Shin_L", "Shoe_L", "Pants", "Torso", "Upper_Arm_R", "Lower_Arm_R", "Hand_R", "Upper Arm L", "Forearm_L", "Hand_L", "Head"
    ]);
  });
  it("resolves CSS classes, gradients and stroke widths", () => {
    const torso = art.parts.find((p) => p.name === "Torso")!.items[0];
    expect(torso.kind).toBe("vector");
    if (torso.kind !== "vector") return;
    const fill = torso.appearance.items.find((i) => i.kind === "fill")!;
    expect(fill.paint.type).toBe("linear");
    const st = torso.appearance.items.find((i) => i.kind === "stroke")!;
    expect(st.kind === "stroke" && st.width).toBe(4);
    const eye = art.parts.find((p) => p.name === "Head")!.items[3];
    expect(eye.kind === "vector" && eye.appearance.items.length).toBe(1);    // fill only
    expect(art.warnings.join(" ")).toMatch(/Text was skipped/);
  });
  it("parses path data incl. relative, h/v, arcs, quadratic and transforms", () => {
    const p = parsePathData("M10,10 h20 v20 h-20 z m50,0 a10,10 0 0 1 20,0 q10,10 20,0")[1];
    expect(p.nodes.length).toBeGreaterThan(2);
    const f = flatten(p, 0.2);
    expect(f.pts[f.pts.length - 1].x).toBeCloseTo(100, 3);
    expect(Math.min(...f.pts.map((q) => q.y))).toBeCloseTo(0, 0);      // top of the arc
    const m = parseTransform("translate(10 20) rotate(90) scale(2)");
    expect(m[4]).toBe(10); expect(m[1]).toBeCloseTo(2); expect(m[2]).toBeCloseTo(-2);
    expect(cleanName("Upper_x5F_Arm_x5F_R_1_")).toBe("Upper_Arm_R");
  });
});

describe("bone names", () => {
  const cases: [string, string][] = [
    ["Upper_Arm_R", "ARM_R_UPPER"], ["Forearm L", "ARM_L_LOWER"], ["lowerArmLeft", "ARM_L_LOWER"], ["R Hand", "HAND_R"], ["hand_l", "HAND_L"],
    ["Thigh_L", "LEG_L_UPPER"], ["Shin R", "LEG_R_LOWER"], ["Shoe_L", "FOOT_L"], ["leg-right", "LEG_R"], ["ArmL", "ARM_L"], ["rleg", "LEG_R"],
    ["Head", "HEAD"], ["Hair back", "HEAD"], ["Eyes", "HEAD"], ["Torso", "TORSO"], ["Shirt", "TORSO"], ["Pants", "HIPS"], ["Skirt", "HIPS"],
    ["Left Upper Leg", "LEG_L_UPPER"], ["arm 2 R", "ARM_R_LOWER"], ["Right Boot", "FOOT_R"]
  ];
  for (const [n, b] of cases) it(`${n} -> ${b}`, () => expect(boneForName(n, "R")).toBe(b));
  it("tokenises camelCase and digits", () => expect(tokens("UpperArm2Left")).toEqual(["upper", "arm", "2", "left"]));
  it("splits groups made of several body parts only", () => {
    expect(splitGroup("Arm R", ["upper arm", "forearm", "hand"])).toBe(true);
    expect(splitGroup("Head", ["Path", "Path", "Eye"])).toBe(false);
  });
});

describe("auto rig", () => {
  const p = newProject();
  const art = importSvg(svg, { split: splitGroup });
  const r = newRigLayer(p, art, "Hero", "front");
  const bone = (n: string) => r.parts.find((q) => q.name === n)!.bone;
  it("maps every part to a bone", () => {
    expect(bone("Leg_R")).toBe("LEG_R"); expect(r.parts.find((q) => q.name === "Leg_R")!.mode).toBe("bend");
    expect(bone("Upper_Arm_R")).toBe("ARM_R_UPPER"); expect(bone("Hand_L")).toBe("HAND_L"); expect(bone("Pants")).toBe("HIPS");
  });
  it("finds pivots where the parts meet", () => {
    const J = r.joints;
    expect(near(J.shoulderR, [120, 222], 14)).toBe(true);
    expect(near(J.elbowR, [120, 318], 10)).toBe(true);
    expect(near(J.wristR, [120, 412], 14)).toBe(true);
    expect(near(J.kneeL, [225, 597], 10)).toBe(true);
    expect(near(J.ankleL, [225, 720], 14)).toBe(true);
    expect(near(J.hipR, [175, 462], 16)).toBe(true);
    expect(J.headTop[1]).toBeLessThan(60);
    expect(J.neck[1]).toBeGreaterThan(180); expect(J.neck[1]).toBeLessThan(215);
    expect(J.toeL[0]).not.toBe(J.ankleL[0]);
  });
  it("derives proportions from the art", () => {
    const M = rigMetrics(r);
    expect(M.P.ua).toBeGreaterThan(80); expect(M.P.ua).toBeLessThan(115);
    expect(M.sw).toBeCloseTo(80, -1);
    expect(M.sole).toBeGreaterThan(30);
  });
});

describe("posing", () => {
  it("a bone mapped onto itself is the identity", () => {
    const m = boneAffine([10, 20], [40, 60], [10, 20], [40, 60], 1);
    expect(affApply(m, 3, 7)[0]).toBeCloseTo(3); expect(affApply(m, 3, 7)[1]).toBeCloseTo(7);
    const flip = boneAffine([0, 0], [0, 10], [0, 0], [0, 10], -1);
    expect(affApply(flip, 5, 5)[0]).toBeCloseTo(-5);
  });
  it("bending a straight limb along a straight curve keeps the art", () => {
    const cv = limbCurve([0, 0], [0, 50], [0, 100], 0);
    const f = bendMapper([[0, 0], [0, 50], [0, 100]], cv, 1);
    for (const q of [[5, 10], [-8, 70], [3, 120]]) { const r = f(q[0], q[1]); expect(r[0]).toBeCloseTo(q[0], 1); expect(r[1]).toBeCloseTo(q[1], 1); }
    // bent 90 degrees: the end follows the posed tip
    const cv2 = limbCurve([0, 0], [0, 50], [50, 50], 0);
    const g = bendMapper([[0, 0], [0, 50], [0, 100]], cv2, 1);
    const tip = g(0, 100);
    expect(Math.hypot(tip[0] - 50, tip[1] - 50)).toBeLessThan(1);
  });
  it("subdivision keeps the shape", () => {
    const art = importSvg(svg, { split: splitGroup });
    const leg = art.parts[0].items[0];
    if (leg.kind !== "vector") throw new Error();
    const s = subdivide(leg.paths[0], 10);
    expect(s.nodes.length).toBeGreaterThan(leg.paths[0].nodes.length * 3);
    expect(flatten(s, 0.3).length).toBeCloseTo(flatten(leg.paths[0], 0.3).length, 0);
  });
  it("library poses drive the custom character and keep it on the ground", () => {
    const p = newProject();
    const r = newRigLayer(p, importSvg(svg, { split: splitGroup }), "Hero", "front");
    r.clips.push(makeClip("anim", "walk", 0));
    p.layers.push(r);
    const cam = makeProjector(cameraStateAt(p.camera, 0), p.width, p.height);
    for (const t of [0, 0.3, 0.7, 1.1]) {
      const pr = rigPosed(r, p, t, cam, false)!;
      expect(pr.parts.length).toBe(r.parts.length);
      const lows = pr.parts.filter((q) => /FOOT/.test(q.part.bone)).map((q) => {
        const it = q.part.items[0];
        if (it.kind !== "vector") return 0;
        return Math.max(...flatten(it.paths[0], 1).pts.map((s) => affApply(q.aff, s.x, s.y)[1]));
      });
      const low = Math.max(...lows);
      expect(Math.abs(low - p.groundY)).toBeLessThan(18);
      for (const k of Object.keys(pr.J)) expect(Number.isFinite(pr.J[k].x)).toBe(true);
    }
  });
  it("rest view shows the art exactly as drawn, scaled onto the ground", () => {
    const p = newProject();
    const r = newRigLayer(p, importSvg(svg, { split: splitGroup }), "Hero", "front");
    p.layers.push(r);
    const cam = makeProjector(cameraStateAt(p.camera, 0), p.width, p.height);
    const pr = rigPosed(r, p, 0, cam, true)!;
    const M = rigMetrics(r);
    const g = affApply(pr.parts[0].aff, r.joints.hip[0], M.groundArt);
    expect(g[0]).toBeCloseTo(placementOf(r, p, 0).x, 3); expect(g[1]).toBeCloseTo(p.groundY, 3);
  });
  it("turning in 3D narrows the body and swaps the near limbs", () => {
    const p = newProject();
    const r = newRigLayer(p, importSvg(svg, { split: splitGroup }), "Hero", "front");
    r.depth = "3d";
    const cam = makeProjector(cameraStateAt(p.camera, 0), p.width, p.height);
    const pose = SR.POSES.relaxed;
    const place = { x: 960, y: p.groundY, z: 0, yaw: 90, scale: 1 };
    const front = poseRig(r, rigSkeleton(r, { ...pose, fv: 0 }, place, false), cam, false)!;
    const torsoW = (pp: typeof front.parts[number]) => Math.hypot(pp.aff[0], pp.aff[1]);
    const t0 = front.parts.find((q) => q.part.bone === "TORSO")!;
    const turned = poseRig(r, rigSkeleton(r, { ...pose, fv: 0 }, { ...place, yaw: 30 }, false), cam, false)!;
    const t1 = turned.parts.find((q) => q.part.bone === "TORSO")!;
    expect(torsoW(t1)).toBeLessThan(torsoW(t0) * 0.8);
    const idx = (list: typeof front.parts, b: string) => list.findIndex((q) => q.part.bone === b);
    const away = poseRig(r, rigSkeleton(r, { ...pose, fv: 0 }, { ...place, yaw: 150 }, false), cam, false)!;
    expect(Math.sign(idx(turned.parts, "HAND_R") - idx(turned.parts, "HAND_L"))).not.toBe(Math.sign(idx(away.parts, "HAND_R") - idx(away.parts, "HAND_L")));
    expect(BONE.ARM_R.chain!.length).toBe(3);
  });
  it("poseAt works for rig layers", () => {
    const p = newProject();
    const r = newRigLayer(p, importSvg(svg, { split: splitGroup }), "Hero", "front");
    r.clips.push(makeClip("pose", "salute", 0));
    expect(poseAt(r, 0.5).a).toBeDefined();
  });
});

describe("user art: stroked line limbs named from the viewer's side", () => {
  const user = fs.readFileSync(path.join(__dirname, "fixtures", "user-character.svg"), "utf8");
  const r = newRigLayer(newProject(), importSvg(user, { split: splitGroup }), "User", "front");
  const b = (n: string) => r.parts.find((q) => q.name === n)!.bone;
  it("flips viewer-side names so the character's right is on screen left", () => {
    expect(b("right arm")).toBe("ARM_L"); expect(b("left leg")).toBe("LEG_R"); expect(b("face")).toBe("HEAD"); expect(b("body")).toBe("TORSO");
  });
  it("puts pivots on the line ends, the elbow half way, the foot hook as the toe", () => {
    const J = r.joints;
    expect(near(J.shoulderL, [297.27, 483.96], 1)).toBe(true);
    expect(near(J.wristL, [425.72, 812.82], 1)).toBe(true);
    expect(near(J.hipR, [304.94, 836.37], 1)).toBe(true);
    expect(near(J.ankleR, [265.23, 1194.35], 1)).toBe(true);
    expect(J.toeR[1]).toBeCloseTo(J.ankleR[1], 3);
    expect(J.elbowL[0]).toBeGreaterThan(380);           // on the curve, not on the chord
  });
  it("stray unnamed paths don't move the body pivots; thick strokes stay above the ground", () => {
    expect(r.joints.hip[1]).toBeGreaterThan(830); expect(r.joints.hip[1]).toBeLessThan(840);
    expect(rigMetrics(r).sole).toBeCloseTo(10, 3);
  });
});
