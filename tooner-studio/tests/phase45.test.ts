import { describe, expect, it } from "vitest";
import { SR } from "../src/core/sr";
import { newCharacter, newProject, makeClip } from "../src/engine/project";
import { poseAt, bakeLayer, simplifyTracks, poseInClip } from "../src/engine/timeline";
import { poseCtx, reachLimb, constrain, limbEnd } from "../src/engine/posing";
import { cameraStateAt, makeProjector } from "../src/engine/camera";
import { newPropTracks, propFrame } from "../src/engine/props";
import { skeletonAt } from "../src/engine/render";
import type { PropLayer } from "../src/engine/types";

describe("joint locks and limits", () => {
  const p = newProject();
  const c = newCharacter(p, "man");
  c.clips.push(makeClip("pose", "walkcontact", 0));
  p.layers.push(c);
  it("a locked knee keeps its angle: IK swings the leg as one piece", () => {
    c.locks = ["l1"];
    const ctx = poseCtx(c, p, 0.5);
    const e = limbEnd(ctx, "legR");
    const d = reachLimb(ctx, "legR", [e[0] + 30, e[1] - 20]);
    expect(d.l1).toBeUndefined(); expect(Math.abs(d.l0)).toBeGreaterThan(1);
    expect(constrain(ctx, { l1: 20, a0: 5 })).toEqual({ a0: 5 });
    c.locks = [];
  });
  it("natural limits stop knees bending backwards", () => {
    const ctx = poseCtx(c, p, 0.5);
    const cur = SR.norm(ctx.pose).l[1];
    const out = constrain(ctx, { l1: -cur - 60 });
    expect(cur + out.l1).toBeGreaterThanOrEqual(-5 - 1e-9);
  });
});

describe("baking keeps transition styles; simplify", () => {
  it("the key that starts a transition carries the layer's transition style", () => {
    const p = newProject();
    const c = newCharacter(p, "man");
    c.transition = { style: "elastic", strength: 0.5 };
    c.clips.push({ ...makeClip("pose", "relaxed", 0), dur: 1 });
    c.clips.push({ ...makeClip("pose", "salute", 1), dur: 1, blend: 0.5 });
    bakeLayer(c, SR.CHAR_TYPES.man, () => 0);
    const k = c.tracks!.a0.find((q) => Math.abs(q.t - 1) < 1e-6)!;
    expect(k.ease).toBe("elastic");
  });
  it("simplify removes in-between linear keys but keeps styled ones", () => {
    const p = newProject();
    const c = newCharacter(p, "man");
    c.tracks = { a0: [0, 1, 2, 3, 4].map((t) => ({ t, v: t * 10, ease: "linear" as const })), b: [{ t: 0, v: 0, ease: "linear" }, { t: 1, v: 5, ease: "bouncy" }, { t: 2, v: 10, ease: "linear" }] };
    simplifyTracks(c);
    expect(c.tracks.a0.length).toBe(2); expect(c.tracks.b.length).toBe(3);
  });
});

describe("clip in-point", () => {
  it("left-trimmed clips start later in the animation", () => {
    const c = { ...makeClip("anim", "wave", 0), dur: 2 };
    const later = poseInClip({ ...c, offset: 0.4 }, 0);
    const ref = poseInClip(c, 0.4);
    expect(later.a![0]).toBeCloseTo(ref.a![0], 5);
  });
});

describe("props follow joints", () => {
  it("an object attached to the right hand sits on the hand", () => {
    const p = newProject();
    const c = newCharacter(p, "man");
    c.clips.push(makeClip("pose", "salute", 0));
    p.layers.push(c);
    const prop: PropLayer = { id: "pp", kind: "prop", name: "cup", visible: true, items: [], w: 40, h: 40, z: 0, tracks: newPropTracks(p.width / 2, p.height / 2), attach: { layer: c.id, joint: "handR" } };
    const cam = makeProjector(cameraStateAt(p.camera, 0), p.width, p.height);
    const f = propFrame(p, prop, 0.5, cam)!;
    const hand = cam.project(skeletonAt(c, p, 0.5).j.handR)!;
    expect(Math.hypot(f.x - hand.x, f.y - hand.y)).toBeLessThan(0.5);
  });
});

describe("camera shake keys", () => {
  it("shake amount is keyable and changes the framing", () => {
    const p = newProject();
    p.camera.keys.shake = [{ t: 0, v: 0, ease: "linear" }, { t: 1, v: 20 }];
    expect(cameraStateAt(p.camera, 0).shake).toBe(0);
    const a = cameraStateAt(p.camera, 0.8);
    expect(a.shake).toBeGreaterThan(10);
    expect(Math.abs(a.tx - p.camera.base.tx)).toBeGreaterThan(0.01);
  });
});
void poseAt;
