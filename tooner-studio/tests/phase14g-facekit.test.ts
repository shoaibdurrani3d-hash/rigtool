// 14G-2: the face kit attaches to the rig's head (sized to the head art, follows the head bone, own head circle hidden).
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { cameraStateAt, makeProjector } from "../src/engine/camera";
import { makeClip, newProject, newRigLayer } from "../src/engine/project";
import { kitPlaceOf, rigHasHeadArt, rigHeadPart, rigPosed } from "../src/engine/render";
import type { FaceKitLayer, RigLayer } from "../src/engine/types";
import { newFaceKit } from "../src/facekit/new";
import { kitFrame, withoutHead } from "../src/facekit/kit";
import { buildTemplate } from "../src/facekit/templateGen";
import { itemPoints, splitGroup } from "../src/rig/bones";
import { affApply } from "../src/rig/rigpose";
import { autoBind, humanoidFromJoints } from "../src/rig/skeleton";
import { importSvg } from "../src/rig/svg";

const svg = fs.readFileSync(path.join(__dirname, "..", "examples", "assets", "humanoid-felix.svg"), "utf8");
function setup(kitSvg?: string) {
  const p = newProject();
  const r = newRigLayer(p, importSvg(svg, { split: splitGroup }), "Felix", "front");
  p.layers.push(r);
  const made = newFaceKit(kitSvg);
  const { warnings: _w, ...kit } = made; void _w;
  const k = { ...kit, id: "kit1", name: "Felix face", x: 960, y: 500, attach: { layer: r.id } } as FaceKitLayer;
  p.layers.push(k);
  return { p, r, k, cam: (t = 0) => makeProjector(cameraStateAt(p.camera, t), p.width, p.height) };
}
const box = (r: RigLayer) => {
  const pts = itemPoints(rigHeadPart(r)!.items);
  const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
  return { cx: (Math.min(...xs) + Math.max(...xs)) / 2, cy: (Math.min(...ys) + Math.max(...ys)) / 2, w: Math.max(...xs) - Math.min(...xs) };
};
const kits: [string, string | undefined][] = [["premade kit", undefined], ["the user's eyes kit", buildTemplate(fs.readFileSync(path.join(__dirname, "fixtures", "user-eyes.svg"), "utf8"))]];

describe("14G face kit on a rig's head", () => {
  for (const [label, ksvg] of kits) {
    it(`${label}: sits on the head art's centre, scaled to the head width (rest)`, () => {
      const { p, r, k, cam } = setup(ksvg);
      expect(rigHasHeadArt(r)).toBe(true);
      const pl = kitPlaceOf(k, p, 0, cam())!;
      const rest = rigPosed(r, p, 0, cam(), true)!, hp = rest.parts.find((q) => q.part === rigHeadPart(r))!, B = box(r);
      const c = affApply(hp.aff, B.cx, B.cy);
      expect(Math.hypot(pl.x - c[0], pl.y - c[1])).toBeLessThan(2);
      const headW = Math.hypot(hp.aff[0], hp.aff[1]) * B.w;
      expect(pl.s * 2 * k.radius).toBeCloseTo(headW, 1);          // kit head width (2 * radius) -> head width
      expect(pl.rot).toBeCloseTo(0, 3);
    });
  }
  it("a free kit (not attached) is placed in the scene as before", () => {
    const { p, k, cam } = setup(); k.attach = null;
    const pl = kitPlaceOf(k, p, 0, cam())!;
    expect(pl.rot).toBe(0); expect(pl.s).toBeCloseTo(cam().project([k.x, k.y, k.z])!.s * k.scale, 6);
  });
  it("turning the head bone 30° turns the kit with it and keeps it on the head", () => {
    const { p, r, k, cam } = setup();
    r.skeleton = { bones: humanoidFromJoints(r.joints) }; autoBind(r.parts, r.skeleton.bones);
    const head = r.skeleton.bones.find((b) => b.name === "Head")!, B = box(r), t = 0.5;
    r.clips.push(makeClip("pose", "relaxed", 0));
    const base = kitPlaceOf(k, p, t, cam(t))!;
    r.tracks = { ["rot." + head.id]: [{ t: 0, v: 30 }] };
    const turned = kitPlaceOf(k, p, t, cam(t))!;
    let d = ((turned.rot - base.rot) * 180) / Math.PI; d = ((d + 540) % 360) - 180;
    expect(Math.abs(d)).toBeCloseTo(30, 0);
    const hp = rigPosed(r, p, t, cam(t), false)!.parts.find((q) => q.part === rigHeadPart(r))!;
    const c = hp.map ? hp.map(B.cx, B.cy) : affApply(hp.aff, B.cx, B.cy);
    expect(Math.hypot(turned.x - c[0], turned.y - c[1])).toBeLessThan(2);
  });
  it("the kit's own head circle is hidden on a rig with head art (kept for a free face)", () => {
    const { p, r, k } = setup();
    const F = kitFrame(k, 0, p.fps, { turn: 0 });
    expect(F.parts.some((q) => q.part.kind === "head")).toBe(true);
    expect(withoutHead(F).parts.some((q) => q.part.kind === "head")).toBe(false);
    expect(withoutHead(F).parts.length).toBe(F.parts.length - 1);
    expect(rigHasHeadArt(r)).toBe(true);
    r.parts = r.parts.filter((q) => q !== rigHeadPart(r));
    expect(rigHasHeadArt(r)).toBe(false);                          // a rig without head art keeps the kit's head
  });
});
