import { describe, expect, it } from "vitest";
import { newProject, newCharacter, makeClip } from "../src/engine/project";
import { newPropTracks, propFrame, keepPlace, attachBones, boneFrame } from "../src/engine/props";
import { skeletonAt } from "../src/engine/render";
import { cameraStateAt, makeProjector } from "../src/engine/camera";
import { setTrack } from "../src/engine/tracks";
import { fastClone } from "../src/engine/clone";
import type { PropLayer, Project, CharacterLayer } from "../src/engine/types";

function scene(pose = "relaxed") {
  const p = newProject();
  const c = newCharacter(p, "man");
  c.clips.push(makeClip("pose", pose, 0));
  p.layers.push(c);
  const prop: PropLayer = { id: "pp", kind: "prop", name: "cup", visible: true, items: [], w: 40, h: 80, z: 0, tracks: newPropTracks(p.width / 2, p.height / 2), attach: { layer: c.id, joint: "handR", at: 1 } };
  prop.tracks.ox = [{ t: 0, v: 0 }]; prop.tracks.oy = [{ t: 0, v: 0 }];
  p.layers.push(prop);
  const cam = makeProjector(cameraStateAt(p.camera, 0), p.width, p.height);
  return { p, c, prop, cam };
}

describe("objects on bones (3D)", () => {
  it("every bone of a character can carry an object", () => {
    const { p, c, cam } = scene();
    const keys = attachBones(c).map((b) => b.key);
    expect(keys.length).toBeGreaterThanOrEqual(16);
    for (const k of keys) expect(boneFrame(p, c, k, 1, 0.5, cam), k).toBeTruthy();
  });
  it("a hanging hand holds an upright object (X across, Y down the arm)", () => {
    const { p, prop, cam, c } = scene();
    const f = propFrame(p, prop, 0.5, cam)!;
    const hand = cam.project(skeletonAt(c, p, 0.5).j.handR)!;
    expect(Math.hypot(f.x - hand.x, f.y - hand.y)).toBeLessThan(0.5);
    expect(Math.abs(f.ay[0])).toBeLessThan(Math.abs(f.ay[1]));      // its up/down runs along the hanging arm
    expect(f.ay[1]).toBeGreaterThan(0);
  });
  it("does not flip when the arm swings toward the camera", () => {
    const { p, prop, cam, c } = scene();
    let prev: number | null = null, worst = 0;
    for (let a = 0; a <= 90; a += 5) {
      setTrack(c, "out.armR", 0, a);
      const f = propFrame(p, prop, 0.5, cam)!;
      const ang = Math.atan2(f.ax[1], f.ax[0]);
      if (prev !== null) worst = Math.max(worst, Math.abs(((ang - prev + Math.PI * 3) % (Math.PI * 2)) - Math.PI));
      prev = ang;
    }
    expect(worst).toBeLessThan(0.6);
  });
  it("offsets and rotations work on all three axes", () => {
    const { p, prop, cam } = scene();
    const f0 = propFrame(p, prop, 0.5, cam)!;
    prop.tracks.oz = [{ t: 0, v: 200 }];
    const f1 = propFrame(p, prop, 0.5, cam)!;
    expect(Math.abs(f1.depth - f0.depth) + Math.hypot(f1.x - f0.x, f1.y - f0.y)).toBeGreaterThan(0.1);
    prop.tracks.ry = [{ t: 0, v: 80 }];
    const f2 = propFrame(p, prop, 0.5, cam)!;
    expect(Math.hypot(f2.ax[0], f2.ax[1])).toBeLessThan(Math.hypot(f1.ax[0], f1.ax[1]) * 0.5);   // turned edge-on
  });
  it("keeps its place when attached or handed to another bone", () => {
    const { p, prop, cam, c } = scene("salute");
    const free: PropLayer = fastClone(prop); free.attach = null; free.tracks.x = [{ t: 0, v: 700 }]; free.tracks.y = [{ t: 0, v: 400 }];
    const want = propFrame(p, free, 0.5, cam)!;
    const next: PropLayer = fastClone(free); next.attach = { layer: c.id, joint: "handL", at: 1 };
    const comp = keepPlace(p, free, next, 0.5, cam, next.attach);
    const got = propFrame(p, next, 0.5, cam, { ...next.attach!, comp })!;
    expect(Math.hypot(got.x - want.x, got.y - want.y)).toBeLessThan(0.5);
    expect(Math.abs(((got.rot - want.rot + Math.PI * 3) % (Math.PI * 2)) - Math.PI)).toBeLessThan(0.01);
  });
  it("draw order follows the body", () => {
    const { p, prop, cam } = scene();
    prop.attach!.order = "back";
    const back = propFrame(p, prop, 0.5, cam)!.depth;
    prop.attach!.order = "front";
    const front = propFrame(p, prop, 0.5, cam)!.depth;
    expect(back).toBeGreaterThan(front);
  });
});

describe("fast project copies", () => {
  it("copies deeply but shares big read-only data", () => {
    const p = newProject() as Project & { layers: unknown[] };
    const peaks = [1, 2, 3];
    p.layers.push({ id: "a", kind: "audio", src: "data:x", peaks } as never);
    const q = fastClone(p);
    expect(q).not.toBe(p); expect(q.layers).not.toBe(p.layers);
    expect((q.layers[0] as { peaks: number[] }).peaks).toBe(peaks);
    (q.layers[0] as CharacterLayer).id = "b";
    expect((p.layers[0] as CharacterLayer).id).toBe("a");
  });
});

import fs from "node:fs";
import path from "node:path";
import { importSvg } from "../src/rig/svg";
import { shapesFromParts, drawShapeDef, SHAPE_ADJ0 } from "../src/engine/handshapes";
const fx = (n: string) => fs.readFileSync(path.join(__dirname, "fixtures", n), "utf8");

describe("hand / foot shape sets", () => {
  it("a single drawing (loose paths) stays one whole hand", () => {
    const sh = shapesFromParts(importSvg(fx("hand-single.svg")).parts, "hand", "My hand");
    expect(sh.length).toBe(1);
    expect(sh[0].items.length).toBe(5);                         // palm + 3 fingers + thumb
    expect(sh[0].a[1]).toBeCloseTo(20, 0); expect(sh[0].b[1]).toBeGreaterThan(240);   // wrist at the top, tip at the bottom
  });
  it("named groups give one shape each", () => {
    const sh = shapesFromParts(importSvg(fx("hands.svg")).parts, "hand", "h");
    expect(sh.map((q) => q.name)).toEqual(["Fist", "Point", "Open_Hand"]);
  });
  it("size, offset and turn change where the shape is drawn", () => {
    const sh = shapesFromParts(importSvg(fx("hand-single.svg")).parts, "hand", "h")[0];
    const mats: DOMMatrix2DInit[] = [];
    const ctx = { save() {}, restore() {}, transform(a: number, b: number, c: number, d: number, e: number, f: number) { mats.push({ a, b, c, d, e, f }); } } as unknown as CanvasRenderingContext2D;
    sh.items = [];                                               // only the transform matters here
    drawShapeDef(ctx, sh, [100, 100], [100, 200], false, SHAPE_ADJ0);
    drawShapeDef(ctx, sh, [100, 100], [100, 200], false, { ...SHAPE_ADJ0, scale: 2 });
    drawShapeDef(ctx, sh, [100, 100], [100, 200], false, { ...SHAPE_ADJ0, rot: 90 });
    const sc = (m: DOMMatrix2DInit) => Math.hypot(m.a!, m.b!);
    expect(sc(mats[1]) / sc(mats[0])).toBeCloseTo(2, 3);
    expect(Math.atan2(mats[2].b!, mats[2].a!) - Math.atan2(mats[0].b!, mats[0].a!)).toBeCloseTo(Math.PI / 2, 3);
    // the wrist stays on the hand point
    const m = mats[0], wx = m.a! * sh.a[0] + m.c! * sh.a[1] + m.e!, wy = m.b! * sh.a[0] + m.d! * sh.a[1] + m.f!;
    expect(Math.hypot(wx - 100, wy - 100)).toBeLessThan(1e-6);
  });
});

import { newFace } from "../src/face/face";
import { applyRecipe, applyEmotion, recipeByName, removeExpr, moveExpr, exprSpan } from "../src/face/ops";
import { EMO_PRESETS } from "../src/face/marks";
import type { FaceLayer } from "../src/engine/types";

describe("expression blocks", () => {
  const A = { style: 3, dur: 6, amt: 0, cyc: 0 };
  const mk = () => ({ ...newFace("Man"), id: "f", name: "F", x: 0, y: 0 }) as FaceLayer;
  it("each expression becomes a removable block that takes its keys, marks and colours", () => {
    const F = mk();
    applyRecipe(F, recipeByName("Happy")!, 1, A, { color: "blush" });
    const P = EMO_PRESETS.find((q) => q.marks.length && q.color)!;
    applyEmotion(F, P.n, 3, A, { style: "flat", mix: true, color: true, hold: 1 });
    expect(F.exprs!.length).toBe(2);
    const [, second] = F.exprs!;
    const [a, b] = exprSpan(F, second.id, 24);
    expect(a).toBeCloseTo(3); expect(b).toBeGreaterThan(3.9);
    removeExpr(F, second.id);
    expect(F.exprs!.length).toBe(1);
    expect(F.extras.some((x) => x.kind === "mark")).toBe(false);
    expect(F.colorEvents.length).toBe(1);
    expect(F.feat.mouth.every((k) => k.t < 2)).toBe(true);
  });
  it("blocks move with everything they added", () => {
    const F = mk();
    const id = applyRecipe(F, recipeByName("Angry")!, 1, A, { color: "rage" });
    moveExpr(F, id, 2);
    expect(F.feat.mouth[0].t).toBeCloseTo(3); expect(F.colorEvents[0].t).toBeCloseTo(3); expect(F.exprs![0].t).toBeCloseTo(3);
  });
});
