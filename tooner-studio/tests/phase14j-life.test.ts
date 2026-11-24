// 14J-4: idle life (Breathing, Body sway, Legs, Arms, Head, Speed) on every rig type, non-zero and looping.
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { SR } from "../src/core/sr";
import { cameraStateAt, makeProjector } from "../src/engine/camera";
import { newCharacter, newProject, newRigLayer } from "../src/engine/project";
import { rigPosed, skeletonAt } from "../src/engine/render";
import { artBox, autoBind, fk, humanoidFromJoints, lifeDrive, templateBones } from "../src/rig/skeleton";
import { splitGroup } from "../src/rig/bones";
import { importSvg } from "../src/rig/svg";
import { DEFAULT_LIFE, poseAt } from "../src/engine/timeline";
import type { RigLayer } from "../src/engine/types";

const svg = fs.readFileSync(path.join(__dirname, "..", "examples", "assets", "humanoid-felix.svg"), "utf8");
function rig(kind: "human" | "humanoid" | "humanoid-nolib" | "quadruped" | "fish") {
  const p = newProject();
  const r = newRigLayer(p, importSvg(svg, { split: splitGroup }), "Felix", "front");
  if (kind === "humanoid" || kind === "humanoid-nolib") { r.skeleton = { bones: humanoidFromJoints(r.joints), library: kind === "humanoid" }; autoBind(r.parts, r.skeleton.bones); }
  if (kind === "quadruped" || kind === "fish") { r.skeleton = { bones: templateBones(kind === "fish" ? "Fish" : "Quadruped", artBox(r)) }; autoBind(r.parts, r.skeleton.bones); }
  r.life = { ...DEFAULT_LIFE, on: true };
  p.layers.push(r);
  return { p, r, cam: (t: number) => makeProjector(cameraStateAt(p.camera, t), p.width, p.height) };
}
const sig = (r: RigLayer, p: any, cam: any, t: number) => { const pr = rigPosed(r, p, t, cam(t), false)!, J = pr.J; return [...Object.keys(J).sort().flatMap((k) => [J[k].x, J[k].y]), ...pr.parts.flatMap((q) => q.aff)]; };
const dist = (a: number[], b: number[]) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));

describe("14J idle life on every rig type", () => {
  for (const kind of ["human", "humanoid", "humanoid-nolib", "quadruped", "fish"] as const) it(`${kind}: moves while idle (non-zero, finite) and is still when Idle life is off`, () => {
    const { p, r, cam } = rig(kind);
    const frames = [0, 0.7, 1.4, 2.1, 2.8, 3.5].map((t) => sig(r, p, cam, t));
    frames.forEach((f) => f.forEach((v) => expect(Number.isFinite(v)).toBe(true)));
    expect(Math.max(...frames.map((f) => dist(f, frames[0])))).toBeGreaterThan(0.5);
    r.life = { ...DEFAULT_LIFE, on: false };
    if (kind !== "fish") expect(dist(sig(r, p, cam, 0.7), sig(r, p, cam, 2.1))).toBeLessThan(1e-6);       // (a fish has its own swim wave)
  });
  for (const kind of ["human", "humanoid", "humanoid-nolib", "quadruped"] as const) it(`${kind}: breathing alone loops (same picture one breath later), and the controls scale it`, () => {
    const { p, r, cam } = rig(kind);
    r.life = { ...DEFAULT_LIFE, on: true, sway: 0, legs: 0, arms: 0, head: 0 };
    const T = 3.4;
    expect(dist(sig(r, p, cam, 0.9), sig(r, p, cam, 0.9 + T))).toBeLessThan(0.05);
    expect(dist(sig(r, p, cam, 0.9), sig(r, p, cam, 0.9 + T / 2))).toBeGreaterThan(0.01);
    r.life = { ...DEFAULT_LIFE, on: true, sway: 0, legs: 0, arms: 0, head: 0, breath: 0 };
    expect(dist(sig(r, p, cam, 0.9), sig(r, p, cam, 0.9 + T / 2))).toBeLessThan(1e-6);
  });
  it("2-bone torso breathes in the chest: the upper torso bone moves, the lower one is not the breathing bone", () => {
    const { r } = rig("humanoid-nolib");
    r.life = { ...DEFAULT_LIFE, on: true, sway: 0, legs: 0, arms: 0, head: 0 };
    const up = r.skeleton!.bones.find((b) => b.name === "Upper torso")!, d = lifeDrive(r, 0.85)!;
    expect(d.chest).toBe(up.id); expect(Math.abs(d.own[up.id])).toBeGreaterThan(0.1);
    const lo = r.skeleton!.bones.find((b) => b.name === "Lower torso")!;
    expect(Math.abs(d.own[lo.id] || 0)).toBeLessThan(1e-9);
    expect(fk(r, 0.85)[up.id].rot).not.toBeCloseTo(fk(r, 0.85 + 1.7)[up.id].rot, 2);
  });
  it("stick figures and premade characters: the pose carries the idle life (breath / sway / arms / head / legs)", () => {
    const p = newProject();
    for (const type of SR.CHAR_ORDER.slice(0, 4)) {
      const c = newCharacter(p, type);
      c.life = { ...DEFAULT_LIFE, on: true };
      const a = poseAt(c, 0.5), b = poseAt(c, 2.2);
      expect(JSON.stringify(a)).not.toBe(JSON.stringify(b));
      c.life = { ...DEFAULT_LIFE, on: false };
      expect(JSON.stringify(poseAt(c, 0.5))).toBe(JSON.stringify(poseAt(c, 2.2)));
      expect(skeletonAt(c as any, p, 0.5)).toBeTruthy();
    }
  });
});
