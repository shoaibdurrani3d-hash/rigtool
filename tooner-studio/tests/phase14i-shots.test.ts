// 14I: a shot pack (scene SVG + audio + timeline JSON) becomes an animated Tooner project. Pure logic, no browser.
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { cameraStateAt, makeProjector } from "../src/engine/camera";
import { rigPosed } from "../src/engine/render";
import { buildShotProject, armFK, ourHand, remotionScreen, talkShape, type ShotInput, type ShotJson } from "../src/engine/shotProject";
import { shapeAt, importSvgLayers } from "../src/engine/vectorLayers";
import { evalKeys } from "../src/engine/keys";
import type { FaceKitLayer, Project, RigLayer, ShapeLayer } from "../src/engine/types";
import { buildTemplate } from "../src/facekit/templateGen";
import { mouthMap } from "../src/facekit/lipsync";
import { exprPoseFor } from "../src/facekit/kit";
import { fk } from "../src/rig/skeleton";

const dir = (...a: string[]) => path.join(__dirname, ...a);
const read = (f: string) => fs.readFileSync(f, "utf8");
type Sample = ShotJson & { chars: NonNullable<ShotJson["chars"]> };
const sample = JSON.parse(read(dir("fixtures", "shot-sample.json"))) as Sample;
const clone = <T,>(o: T) => JSON.parse(JSON.stringify(o)) as T;
const audio = { src: "data:audio/mpeg;base64,AAAA", name: "sample", dur: 3.5, peaks: [0.1, 0.2] };
const input = (shot: ShotJson = sample, face = true): ShotInput => ({
  shot, sceneSvg: read(dir("..", "examples", "assets", "shot-night-yard.svg")), audio,
  bodies: { rufusOld: read(dir("..", "examples", "assets", "humanoid-felix.svg")) },
  faces: { rufusOld: face ? buildTemplate(read(dir("fixtures", "user-eyes.svg"))) : "" }
});
const build = (shot: ShotJson = sample, face = true) => buildShotProject(input(shot, face));
const rigOf = (p: Project) => p.layers.find((l) => l.kind === "rig") as RigLayer;
const kitOf = (p: Project) => p.layers.find((l) => l.kind === "facekit") as FaceKitLayer;
const D2R = Math.PI / 180;
const rot = (v: number[], deg: number) => { const c = Math.cos(deg * D2R), s = Math.sin(deg * D2R); return [v[0] * c - v[1] * s, v[0] * s + v[1] * c]; };

describe("14I shot pack -> project", () => {
  it("round-trips through save / load and has the layers: audio + scene + 1 rig + 1 face kit", () => {
    const { project, report } = build();
    const again = JSON.parse(JSON.stringify(project)) as Project;
    expect(again).toEqual(project);
    expect(again.app).toBe("tooner-studio"); expect(again.width).toBe(1920); expect(again.fps).toBe(30);
    expect(again.duration * 30).toBeGreaterThanOrEqual(90);
    const scene = importSvgLayers(read(dir("..", "examples", "assets", "shot-night-yard.svg"))).groups.length;
    expect(project.layers.filter((l) => l.kind === "shape").length).toBe(scene);
    expect(project.layers.length).toBe(scene + 3 + project.layers.filter((l) => l.kind === "group").length)   // 14L: + the groups;
    expect(project.layers.filter((l) => l.kind === "audio").length).toBe(1);
    expect(project.layers.filter((l) => l.kind === "rig").length).toBe(1);
    expect(project.layers.filter((l) => l.kind === "facekit").length).toBe(1);
    expect(project.layers.find((l) => l.name === "01-sky-prop1")).toBeTruthy();       // scene names stay
    expect(rigOf(project).name).toBe("rufK");
    expect(kitOf(project).attach?.layer).toBe(rigOf(project).id);
    expect(kitOf(project).blink.auto).toBe(true);
    expect(report.labels).toEqual(["RUN = HANGED@2"]);
    expect(report.rigged).toBe(1);
  });

  it("the arm FK reproduces the source's conventions (up 0 down, 90 outward, signs of the two sides)", () => {
    const l = armFK([0, 0], "l", 90, 0, 100, 100), r = armFK([0, 0], "r", 90, 0, 100, 100), down = armFK([0, 0], "l", 0, 0, 100, 100);
    expect(l.elbow[0]).toBeCloseTo(-100, 6); expect(r.elbow[0]).toBeCloseTo(100, 6); expect(down.hand[1]).toBeCloseTo(200, 6);
    expect(armFK([0, 0], "l", 180, 0, 100, 100).hand[1]).toBeCloseTo(-200, 6);          // overhead
  });

  it("the posed hand is where the source engine's FK puts it (both arms, f = 0, 45, 89)", () => {
    const { project } = build(), r = rigOf(project), bones = r.skeleton!.bones, key = (n: string) => bones.find((b) => b.name === n)!;
    const keys = sample.chars.rufK.keys;
    for (const [f, k] of [[0, keys[0]], [45, keys[1]], [89, keys[2]]] as const) {
      const P = fk(r, f / 30);
      for (const side of ["l", "r"] as const) {
        const S = side === "l" ? "R" : "L", sh = P[key("Arm " + S + " 1").id].head, wr = P[key("Arm " + S + " 2").id].tail;
        // arms turn with the torso's lean: undo it to compare in the torso's frame
        const got = rot([wr[0] - sh[0], wr[1] - sh[1]], -(k.lean ?? 0));
        const exp = ourHand(r.joints, side, k[side]!.up, k[side]!.bend, [0, 0]).hand;
        expect(Math.hypot(got[0] - exp[0], got[1] - exp[1])).toBeLessThan(6);
      }
    }
    // a non-trivial pose really is far from the drawn one (the check is not vacuous)
    const P = fk(r, 89 / 30), wr = P[key("Arm L 2").id].tail, rest = r.joints.wristL;
    expect(Math.hypot(wr[0] - rest[0], wr[1] - rest[1])).toBeGreaterThan(100);
  });

  it("keys for torso lean, head tilt, hip shift and stance exist; flat runs are thinned", () => {
    const { project } = build(), r = rigOf(project), bones = r.skeleton!.bones, T = r.tracks!, id = (n: string) => bones.find((b) => b.name === n)!.id;
    expect(T["rot." + id("Lower torso")].map((k) => k.v)).toEqual([1.2, 0, -3]);
    expect(T["rot." + id("Head")].length).toBe(3);
    expect(T["root.x"].map((k) => k.v)).toEqual([5, 0, -4]);
    expect(T["rot." + id("Leg R 1")].length).toBe(3); expect(T["rot." + id("Leg L 1")].length).toBe(3);
    // stance 40 -> 46 -> 62 spreads the right (screen-left) leg clockwise more and more
    const a = T["rot." + id("Leg R 1")].map((k) => k.v);
    expect(a[2]).toBeGreaterThan(a[1]);
    expect(T["root.scale"]).toBeUndefined();                                      // constant scale: no track
    const x = r.x.map((k) => k.v);
    expect(x.length).toBe(2);                                                     // 1300 held for f45..89 is thinned to its two ends
  });

  it("camera: the main layer (p = 1) moves on screen like the Remotion layers; the sky moves ~2 % of that", () => {
    const { project } = build(), cam = sample.camera!;
    const layers = project.layers.filter((l): l is ShapeLayer => l.kind === "shape");
    const main = layers.find((l) => l.name === "05-main-shapes")!, sky = layers.find((l) => l.name === "01-sky-prop1")!;
    expect(main.depth).toBe(1); expect(sky.depth).toBe(0.02);
    const toon = (L: ShapeLayer, P: [number, number], f: number): [number, number] => {
      const E = shapeAt(L, project, f / 30), pj = makeProjector(cameraStateAt(project.camera, f / 30), 1920, 1080), c = pj.project([E.x, E.y, E.z])!;
      const k = (c.s * E.scale) / L.scale;                                       // screen px per rest px
      return [c.x + (P[0] - L.x) * k, c.y + (P[1] - L.y) * k];
    };
    for (const L of [main, sky]) for (const f of [0, 45, 89]) {
      for (const off of [[0, 0], [500, 300], [-700, 200]]) {
        const P: [number, number] = [L.x + off[0], L.y + off[1]], a = toon(L, P, f), b = remotionScreen(cam, f, 1920, 1080, P, L.depth!);
        expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeLessThan(1);
      }
    }
    const P: [number, number] = [960, 540], m0 = toon(main, P, 0), m1 = toon(main, P, 89), s0 = toon(sky, P, 0), s1 = toon(sky, P, 89);
    const dm = Math.hypot(m1[0] - m0[0], m1[1] - m0[1]), ds = Math.hypot(s1[0] - s0[0], s1[1] - s0[1]);
    expect(ds / dm).toBeGreaterThan(0.01); expect(ds / dm).toBeLessThan(0.04);
    expect(project.camera.keys.tx!.length).toBeLessThan(40);                      // eased move baked into a handful of keys
  });

  it("a shake becomes decaying camera-shake keys; no camera = no camera keys", () => {
    const s = clone(sample); s.camera!.shake = { at: 10, amp: 12, dur: 20 };
    const k = build(s).project.camera.keys;
    expect(evalKeys(k.shake, 0, -1)).toBe(0); expect(evalKeys(k.shake, 10 / 30, -1)).toBe(12); expect(evalKeys(k.shake, 30 / 30, -1)).toBe(0);
    expect(evalKeys(k.shake, 20 / 30, -1)).toBeCloseTo(6, 3);
    const n = clone(sample); n.camera = null;
    expect(Object.keys(build(n).project.camera.keys).length).toBe(0);
  });

  it("expression keys sit at the emotion changes (angry -> calm -> pleased)", () => {
    const L = kitOf(build().project), eye = L.parts.find((p) => p.kind === "eye")!;
    const ks = (L.poseKeys[eye.id] || []).map((k) => [Math.round(k.t * 30), k.v]);
    expect(ks).toEqual([[0, "angry"], [45, "calm"], [89, "pleased"]]);
    expect((L.exprs || []).map((e) => e.name).filter((n) => !/Lip/.test(n))).toEqual(["angry", "calm", "pleased"]);
  });

  it("mouth keys follow the talk value (every 3 frames, no hold on silence, 2-frame blend)", () => {
    expect([0, 0.07, 0.08, 0.31, 0.32, 0.61, 0.62, 1].map(talkShape)).toEqual(["REST", "REST", "U", "U", "E", "E", "AEI", "AEI"]);
    const L = kitOf(build().project), mouth = L.parts.find((p) => p.kind === "mouth")!, map = mouthMap(L, mouth);
    const ks = L.poseKeys[mouth.id].map((k) => [Math.round(k.t * 30), k.v, k.frames]);
    expect(ks[0][0]).toBe(0);
    expect(ks.find((k) => k[0] === 45)).toEqual([45, map.E, 2]);                  // talk 0.4 from f45 -> E
    expect(ks.filter((k) => (k[0] as number) > 45 && (k[0] as number) < 89).length).toBe(0);   // held: no new key while the shape stays
    expect(ks[ks.length - 1][0]).toBe(89);                                        // talk 0 again
    // a loud / quiet voice: shapes change on the 3-frame samples
    const s = clone(sample);
    s.chars.rufK.keys = [0, 3, 6, 9, 12].map((f, i) => ({ ...sample.chars.rufK.keys[0], f, talk: [0, 0.1, 0.5, 0.9, 0][i] }));
    const M = kitOf(build(s).project), mm = mouthMap(M, M.parts.find((p) => p.kind === "mouth")!);
    expect(M.poseKeys[M.parts.find((p) => p.kind === "mouth")!.id].map((k) => [Math.round(k.t * 30), k.v].join(":")).slice(1, 5)).toEqual(["3:" + mm.U, "6:" + mm.E, "9:" + mm.AEI, "12:" + (exprPoseFor(M.parts.find((p) => p.kind === "mouth")!, "angry") || "neutral")]);
  });

  it("the rig stands with its feet at the pack's (x, y) at the rest camera, scaled; flip mirrors it", () => {
    const s = clone(sample); s.camera = null;
    for (const flip of [true, false]) {
      s.chars.rufK.keys.forEach((k) => { k.flip = flip; k.hipShift = 0; k.lean = 0; k.headDx = 0; k.stance = 40; });
      const { project } = build(s), r = rigOf(project), pj = makeProjector(cameraStateAt(project.camera, 0), 1920, 1080);
      const J = rigPosed(r, project, 0, pj, false)!.J, tor = r.skeleton!.bones.find((b) => b.name === "Lower torso")!, shR = r.skeleton!.bones.find((b) => b.name === "Arm R 1")!;
      expect(J["h:" + tor.id].x).toBeCloseTo(1360, 0);                           // the hip column is the placement anchor
      const feet = Math.max(...rigPosed(r, project, 0, pj, false)!.parts.filter((q) => /foot/i.test(q.part.name)).flatMap((q) => q.part.items[0].kind === "vector" ? q.part.items[0].paths[0].nodes.map((n) => q.aff[1] * n.x + q.aff[3] * n.y + q.aff[5]) : [0]));
      expect(Math.abs(feet - 2160)).toBeLessThan(12);
      const side = Math.sign(J["h:" + shR.id].x - J["h:" + tor.id].x);            // the character's right arm: screen-left, or screen-right when mirrored
      expect(side).toBe(flip ? 1 : -1);
      expect(r.scale).toBeGreaterThan(2.7); expect(r.scale).toBeLessThan(2.75);
      expect(!!r.tracks!["root.flip"]).toBe(flip);
    }
  });

  it("a shot with no characters (scene + camera + audio) builds", () => {
    const s = clone(sample); s.chars = {};
    const { project, report } = build(s);
    expect(project.layers.some((l) => l.kind === "rig" || l.kind === "facekit")).toBe(false);
    expect(project.layers.some((l) => l.kind === "audio")).toBe(true);
    expect(report.rigged).toBe(0); expect(report.cameraKeys).toBeGreaterThan(0);
    expect(JSON.parse(JSON.stringify(project))).toEqual(project);
  });

  it("silhouettes and held objects are skipped / reported, not built", () => {
    const s = clone(sample); s.chars.sil1 = { rig: "rufusOld", keys: [{ ...s.chars.rufK.keys[0], sil: true }] }; s.chars.rufK.keys[1].hold = "club";
    const { project, report } = build(s);
    expect(project.layers.filter((l) => l.kind === "rig").length).toBe(1);
    expect(report.silhouettes).toEqual(["sil1"]); expect(report.held).toEqual(["rufK:club"]);
  });

  it("two characters stand in front of the main layers in JSON order, behind the foreground", () => {
    const s = clone(sample); s.chars.second = clone(s.chars.rufK);
    const { project } = build(s), rigs = project.layers.filter((l): l is RigLayer => l.kind === "rig");
    expect(rigs.map((r) => r.name)).toEqual(["rufK", "second"]);
    expect(rigs[1].z[0].v).toBeLessThan(rigs[0].z[0].v);                          // later = nearer the camera
    expect(rigs[0].z[0].v).toBeLessThan(0);
  });
});
