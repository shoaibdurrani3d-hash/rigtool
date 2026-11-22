// 14H-1: the bone gizmo (rings / arrows / length handle) and Auto-key on gizmo drags.
import { describe, expect, it } from "vitest";
import { boneGizmoKind, boneHandles, hitBoneGizmo, lengthDelta, ringDelta } from "../src/engine/boneGizmo";
import type { SkBone } from "../src/engine/types";

const bone = (o: Partial<SkBone>): SkBone => ({ id: "b", name: "B", parent: "a", head: [0, 0], tail: [0, 100], ...o } as SkBone);

describe("14H bone gizmo", () => {
  it("rings for FK bones, arrows for the root and IK tips; G / R / S win once pressed", () => {
    expect(boneGizmoKind(bone({}), "rotate", true)).toBe("rotate");
    expect(boneGizmoKind(bone({ parent: null }), "rotate", true)).toBe("move");
    expect(boneGizmoKind(bone({ ik: 2 }), "rotate", true)).toBe("move");
    expect(boneGizmoKind(bone({ parent: null }), "rotate", false)).toBe("rotate");
    expect(boneGizmoKind(bone({}), "scale", false)).toBe("scale");
  });
  it("hit tests: ring around the head, handle on the tip", () => {
    const h = boneHandles({ x: 100, y: 100 }, { x: 100, y: 200 }, 1);
    expect(hitBoneGizmo(h, "rotate", 100 + h.ringR, 100, 1)).toBe("ring");
    expect(hitBoneGizmo(h, "rotate", 100, 100, 1)).toBeNull();
    expect(hitBoneGizmo(h, "scale", 100, 200, 1)).toBe("tip");
    expect(hitBoneGizmo(h, "move", 100, 200, 1)).toBe("free");
  });
  it("drag maths: a quarter turn = 90 deg, pulling the tip out lengthens, mirrored art flips", () => {
    const head = { x: 0, y: 0 };
    expect(ringDelta(head, { x: 50, y: 0 }, { x: 0, y: 50 })).toBeCloseTo(90);
    expect(ringDelta(head, { x: 50, y: 0 }, { x: 0, y: 50 }, true)).toBeCloseTo(-90);
    expect(lengthDelta(head, { x: 0, y: 100 }, { x: 0, y: 100 }, { x: 0, y: 150 }, 1)).toBeCloseTo(0.5);
    expect(lengthDelta(head, { x: 0, y: 100 }, { x: 0, y: 100 }, { x: 0, y: -900 }, 1)).toBeCloseTo(-0.8);   // clamped at 0.2
  });
});

import { useStore } from "../src/ui/store";
import { newProject, newRigLayer } from "../src/engine/project";
import { splitGroup } from "../src/rig/bones";
import { importSvg } from "../src/rig/svg";
import { isTrackAnim, trackAt } from "../src/engine/tracks";
import fs from "node:fs";
import path from "node:path";
describe("14H gizmo drags and Auto-key", () => {
  const svg = fs.readFileSync(path.join(__dirname, "..", "examples", "assets", "humanoid-felix.svg"), "utf8");
  const mk = () => { const p = newProject(); const r = newRigLayer(p, importSvg(svg, { split: splitGroup }), "F", "front"); p.layers.push(r); useStore.setState({ project: p, time: 1 }); return r.id; };
  it("Auto-key on: the dragged track is keyed at the playhead; off: set without keys", () => {
    let id = mk(); useStore.setState({ autoKey: true });
    useStore.getState().nudgeTracks(id, { "rot.x": 20 }, useStore.getState().project);
    let l = useStore.getState().project.layers.find((q) => q.id === id) as any;
    expect(isTrackAnim(l, "rot.x")).toBe(true); expect(trackAt(l, "rot.x", 1)).toBeCloseTo(20);
    id = mk(); useStore.setState({ autoKey: false });
    useStore.getState().nudgeTracks(id, { "rot.x": 20 }, useStore.getState().project);
    l = useStore.getState().project.layers.find((q) => q.id === id) as any;
    expect(isTrackAnim(l, "rot.x")).toBe(false); expect(trackAt(l, "rot.x", 1)).toBeCloseTo(20);
  });
});
