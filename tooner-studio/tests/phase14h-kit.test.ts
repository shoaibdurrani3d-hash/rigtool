// 14H-3: a face kit on the humanoid custom skeleton: no exceptions / NaN through Walk, Run, poses, expressions, lip-sync, blink.
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { cameraStateAt, makeProjector } from "../src/engine/camera";
import { makeClip, newProject, newRigLayer } from "../src/engine/project";
import { loadFace } from "../src/face/loader";
import { hostYaw, renderFrame, skeletonHeadBone, kitPlaceOf, rigHeadPart, rigPosed } from "../src/engine/render";
import type { FaceKitLayer } from "../src/engine/types";
import { newFaceKit } from "../src/facekit/new";
import { drawKit, kitFrame, warpFrame } from "../src/facekit/kit";
import { applyExpression, expressionNames } from "../src/facekit/ops";
import { applyLipSync, DEFAULT_TIMING } from "../src/facekit/lipsync";
import { buildTemplate } from "../src/facekit/templateGen";
import { itemPoints, splitGroup } from "../src/rig/bones";
import { affApply } from "../src/rig/rigpose";
import { autoBind, humanoidFromJoints } from "../src/rig/skeleton";
import { importSvg } from "../src/rig/svg";

const svg = fs.readFileSync(path.join(__dirname, "..", "examples", "assets", "humanoid-felix.svg"), "utf8");
const ellipseKit = buildTemplate(fs.readFileSync(path.join(__dirname, "fixtures", "user-eyes.svg"), "utf8"));
const kits: [string, string | undefined][] = [["premade", undefined], ["user kit", ellipseKit]];
// a 2D context that records nothing and never fails (drawKit only needs the methods to exist)
const fakeCtx = (extra: Record<string, unknown> = {}) => new Proxy({}, { get: (_t, k) => (k in extra ? extra[k as string] : k === "measureText" ? () => ({ width: 1 }) : k === "createLinearGradient" || k === "createRadialGradient" ? () => ({ addColorStop() {} }) : () => {}), set: () => true }) as unknown as CanvasRenderingContext2D;

function setup(ksvg: string | undefined, custom = true) {
  const p = newProject();
  const r = newRigLayer(p, importSvg(svg, { split: splitGroup }), "Felix", "front");
  if (custom) { r.skeleton = { bones: humanoidFromJoints(r.joints) }; autoBind(r.parts, r.skeleton.bones); }
  p.layers.push(r);
  const { warnings, ...kit } = newFaceKit(ksvg);
  const k = { ...kit, id: "kit1", name: "face", x: 960, y: 500, attach: { layer: r.id } } as FaceKitLayer;
  p.layers.push(k);
  return { p, r, k, cam: (t = 0) => makeProjector(cameraStateAt(p.camera, t), p.width, p.height), warnings };
}
const fin = (...n: number[]) => n.every((v) => Number.isFinite(v));
const clips: [string, "anim" | "pose", string][] = [["walk", "anim", "walk"], ["run", "anim", "run"], ["pose a", "pose", "relaxed"], ["pose b", "pose", "wave"], ["pose c", "pose", "think"]];

describe("14H face kit on a custom humanoid skeleton", () => {
  for (const [label, ksvg] of kits) {
    for (const [cn, kind, ref] of clips) {
      it(`${label} · ${cn}: placed, finite, drawn, on the head`, () => {
        const { p, r, k, cam } = setup(ksvg);
        r.clips.push(makeClip(kind, ref, 0));
        const names = expressionNames(k);
        if (names.length) applyExpression(k, names[names.length - 1], 0.2, { ease: "smooth", frames: 6, hold: 12, back: true }, p.fps);
        applyLipSync(k, "hello there my friend", 0.5, p.fps, DEFAULT_TIMING);
        for (const t of [0, 0.15, 0.3, 0.5, 0.7, 0.9, 1.2]) {
          const c = cam(t), pl = kitPlaceOf(k, p, t, c)!;
          expect(pl, `place at ${t}`).toBeTruthy();
          expect(fin(pl.x, pl.y, pl.s, pl.rot, pl.depth)).toBe(true);
          const yaw = hostYaw(r, p, t, c); expect(fin(yaw)).toBe(true);
          const F = warpFrame(kitFrame(k, t, p.fps, { turn: yaw }), k.radius, { bulge: 0, taper: 0, bend: 0 });
          drawKit(fakeCtx(), F, undefined, true);
          const pr = rigPosed(r, p, t, c, false)!, hp = pr.parts.find((q) => q.part === rigHeadPart(r))!;
          const pts = itemPoints(hp.part.items), xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
          const cc = affApply(hp.aff, (Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2);
          expect(Math.hypot(pl.x - cc[0], pl.y - cc[1])).toBeLessThan(3);
        }
      });
    }
  }
  it("creating / removing the skeleton does not make the kit jump (rest pose)", () => {
    for (const [, ksvg] of kits) {
      const a = setup(ksvg, false), b = setup(ksvg, true);
      const pa = kitPlaceOf(a.k, a.p, 0, a.cam())!, pb = kitPlaceOf(b.k, b.p, 0, b.cam())!;
      expect(Math.hypot(pa.x - pb.x, pa.y - pb.y)).toBeLessThan(0.05 * pa.s * 200);
      expect(pb.s / pa.s).toBeCloseTo(1, 1);
    }
  });
  it("the whole frame draws (rig + attached kit) without throwing, with the head hidden behind the rig's own head art", async () => {
    await loadFace();
    class DM { a = 1; b = 0; c = 0; d = 1; e = 0; f = 0; inverse() { return new DM(); } transformPoint(q: { x: number; y: number }) { return { x: q.x, y: q.y }; } }
    (globalThis as Record<string, unknown>).DOMMatrix = DM; (globalThis as Record<string, unknown>).DOMPoint = class { constructor(public x = 0, public y = 0) {} };
    for (const [, ksvg] of kits) for (const [, kind, ref] of clips) {
      const { p, r, k } = setup(ksvg);
      r.clips.push(makeClip(kind, ref, 0));
      const names = expressionNames(k); if (names.length) applyExpression(k, names[1] || names[0], 0.2, { ease: "smooth", frames: 6, hold: 12, back: true }, p.fps);
      applyLipSync(k, "hello there", 0.5, p.fps, DEFAULT_TIMING);
      const ctx = fakeCtx({ canvas: { width: p.width, height: p.height }, getTransform: () => new DM() });
      for (const t of [0, 0.4, 0.8]) { const hits = renderFrame(ctx, p, t, { gpu: false }); expect(hits.some((h) => h.id === "kit1")).toBe(true); const kh = hits.find((h) => h.id === "kit1")!; expect(fin(kh.head.x, kh.head.y, kh.head.s)).toBe(true); }
    }
  });
  it("head bone / head art with other names ('HEAD', ' head ', art called 'Ball'): the kit stays on the head instead of jumping to its free spot", () => {
    for (const bn of ["HEAD", " head ", "Head 1"]) {
      const { p, r, k, cam } = setup(undefined);
      r.clips.push(makeClip("anim", "walk", 0));
      const hb0 = r.skeleton!.bones.find((b) => /^head$/i.test(b.name))!;
      hb0.name = bn;
      const hp = rigHeadPart(r)!; expect(skeletonHeadBone(r)!.id).toBe(hb0.id);
      const before = kitPlaceOf(k, p, 0.3, cam(0.3))!;
      hp.name = "Ball";                                         // art no longer called head / face / skull
      expect(rigHeadPart(r)).toBe(hp);                          // found through the head bone
      const after = kitPlaceOf(k, p, 0.3, cam(0.3))!;
      expect(Math.hypot(after.x - before.x, after.y - before.y)).toBeLessThan(1);
      expect(Math.hypot(after.x - k.x, after.y - k.y)).toBeGreaterThan(20);   // not the free position
      r.parts = r.parts.filter((q) => q !== hp);                // no head art at all: it sits on the head bone
      const bare = kitPlaceOf(k, p, 0.3, cam(0.3))!;
      expect(fin(bare.x, bare.y, bare.s, bare.rot)).toBe(true);
      expect(Math.hypot(bare.x - k.x, bare.y - k.y)).toBeGreaterThan(20);
      expect(Math.hypot(bare.x - before.x, bare.y - before.y)).toBeLessThan(120);
    }
  });
});
