import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { frontYaw } from "../src/engine/skeleton3d";
import { HAND_POSE_NAMES, FOOT_STYLE_NAMES, handGeo, footGeo, shapeFor, shapeAnchors, type ShapeSet } from "../src/engine/handshapes";
import { importSvg } from "../src/rig/svg";
import { splitGroup } from "../src/rig/bones";
import { newProject, newRigLayer, makeClip } from "../src/engine/project";
import { allViews, chooseView, viewAngle } from "../src/rig/rigpose";
import { autoDepth, editView, generateView } from "../src/rig/views";
import { cameraStateAt, makeProjector } from "../src/engine/camera";
import { rigPosed } from "../src/engine/render";
import { useStore, keyTimes } from "../src/ui/store";
import { evalKeys } from "../src/engine/keys";

const fx = (n: string) => fs.readFileSync(path.join(__dirname, "fixtures", n), "utf8");

describe("facing with front poses", () => {
  it("side facings keep front poses on the camera, other facings are respected", () => {
    expect(frontYaw(0)).toBeCloseTo(90); expect(frontYaw(180)).toBeCloseTo(90);
    expect(((frontYaw(270) % 360) + 360) % 360).toBeCloseTo(270); expect(frontYaw(90)).toBeCloseTo(90);
    expect(frontYaw(45)).toBeCloseTo(45); expect(frontYaw(135)).toBeCloseTo(135);
  });
});

describe("keyframing (stopwatch)", () => {
  it("stopwatch off = one static value; on = keys at the playhead; keys can be moved and deleted", () => {
    const s = useStore.getState();
    s.load(newProject());
    s.addCharacter("man");
    const id = useStore.getState().selection!;
    const L = () => useStore.getState().project.layers.find((l) => l.id === id) as never as { x: { t: number; v: number }[]; anim?: Record<string, boolean> };
    useStore.getState().setTime(2);
    useStore.getState().keyCharacter(id, "x", 500);
    expect(L().x).toEqual([{ t: 0, v: 500 }]);                 // no surprise animation
    useStore.getState().toggleAnim(id, "x");                     // stopwatch on at 2s
    useStore.getState().setTime(4);
    useStore.getState().keyCharacter(id, "x", 900);
    expect(L().x.length).toBe(2);
    expect(evalKeys(L().x, 3, 0)).toBeGreaterThan(500);
    expect(keyTimes(useStore.getState().project, id)).toEqual([2, 4]);
    useStore.getState().moveKeys(id, 4, 5);
    expect(keyTimes(useStore.getState().project, id)).toEqual([2, 5]);
    useStore.getState().deleteKeysAt(id, 5);
    expect(L().x.length).toBe(1);
    useStore.getState().toggleAnim(id, "x");                     // off: back to one value
    expect(L().anim!.x).toBe(false);
  });
  it("camera stopwatch and reset", () => {
    const s = useStore.getState();
    s.setTime(1);
    s.toggleCamAnim("yaw");
    expect(useStore.getState().project.camera.keys.yaw!.length).toBe(1);
    s.setTime(3); useStore.getState().setCameraBase({ yaw: 40 });
    expect(keyTimes(useStore.getState().project, "camera")).toEqual([1, 3]);
    useStore.getState().resetCamera();
    expect(useStore.getState().project.camera.keys).toEqual({});
    expect(useStore.getState().project.camera.base.yaw).toBe(0);
  });
});

describe("hand and foot shapes", () => {
  it("built-in library has the extra gestures and foot styles", () => {
    expect(HAND_POSE_NAMES.length).toBe(16); expect(FOOT_STYLE_NAMES.length).toBe(13);
    expect(handGeo(9).fingers.length).toBe(5); expect(footGeo(8)?.outline).toBeDefined(); expect(footGeo(6)).toBeNull();
  });
  it("custom SVG hand set: one shape per group, gestures matched by name", () => {
    const art = importSvg(fx("hands.svg"), { split: splitGroup });
    const set: ShapeSet = { id: "s", name: "h", kind: "hand", shapes: art.parts.map((p) => ({ name: p.name, items: p.items, ...shapeAnchors(p.items, "hand") })) };
    expect(set.shapes.map((q) => q.name)).toEqual(["Fist", "Point", "Open_Hand"]);
    expect(shapeFor(set, 2)!.name).toBe("Fist"); expect(shapeFor(set, 3)!.name).toBe("Point"); expect(shapeFor(set, 1)!.name).toBe("Open_Hand");
    expect(set.shapes[1].a[1]).toBeCloseTo(10 - 0, 0);         // wrist at the top
  });
});

describe("multi-view rigs", () => {
  const p = newProject();
  const r = newRigLayer(p, importSvg(fx("character.svg"), { split: splitGroup }), "Hero", "front");
  autoDepth(r);
  it("auto depth puts face features in front", () => { expect(r.parts.find((q) => q.name === "Head")!.depth || 0).toBe(0); });
  it("generates ¾ and back views from the front", () => {
    const q = generateView(r, 45)!, b = generateView(r, 180)!;
    expect(viewAngle(q.art)).toBe(45); expect(q.parts.length).toBe(r.parts.length);
    // back view: mirrored, so the right shoulder moves to screen right
    expect(b.joints.shoulderR[0]).toBeGreaterThan(b.joints.shoulderL[0]);
    r.views = [q, b];
    expect(allViews(r).length).toBe(3);
  });
  it("picks the drawing from the viewing angle", () => {
    expect(viewAngle(chooseView(r, 5).art)).toBe(0);
    expect(viewAngle(chooseView(r, 50).art)).toBe(45);
    expect(viewAngle(chooseView(r, -40).art)).toBe(45);       // mirrored ¾
    expect(viewAngle(chooseView(r, 170).art)).toBe(180);
    expect(viewAngle(chooseView(r, 100).art)).toBe(45);       // no side view: nearest
  });
  it("turning the character in 3D switches to the back view", () => {
    r.depth = "3d"; r.clips = [makeClip("pose", "relaxed", 0)]; r.yaw = [{ t: 0, v: 270 }];
    p.layers = [r];
    const cam = makeProjector(cameraStateAt(p.camera, 0), p.width, p.height);
    const pr = rigPosed(r, p, 0.2, cam, false)!;
    const head = pr.parts.find((q) => q.part.bone === "HEAD")!;
    expect(r.views![1].parts.some((q) => q.id === head.part.id)).toBe(true);
  });
  it("editing another view swaps it in", () => {
    const before = r.parts;
    editView(r, 0);
    expect(viewAngle(r.art)).toBe(45);
    expect(r.views![0].parts).toBe(before);
  });
});

describe("generated views of art with the face drawn inside one group", () => {
  it("removes eyes/mouth from the back view and slides them in ¾", () => {
    const p = newProject();
    const r = newRigLayer(p, importSvg(fx("user-character.svg"), { split: splitGroup }), "U", "front");
    const face = r.parts.find((q) => q.name === "face")!;
    const back = generateView(r, 180)!.parts.find((q) => q.name === "face")!;
    const q34 = generateView(r, 45)!.parts.find((q) => q.name === "face")!;
    expect(face.items.length).toBe(13);
    expect(back.items.length).toBeLessThanOrEqual(4);          // head shape + outline only
    expect(q34.items.length).toBe(13);
  });
});
