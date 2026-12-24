// Characters made with the removed slider Character Creator still open and draw (merged outlines at joints, core/outlineMerge.ts):
// fixtures/sliderBody.t2char.json is one saved with it
import { describe, expect, it } from "vitest";
import { emptyScene, subtree } from "../../src/core/doc";
import { worldAff } from "../../src/core/geom";
import { applyRigs, rigOf, setRig } from "../../src/core/rig";
import { jointMaskItems, jointNotes, setOutlineMerge } from "../../src/core/outlineMerge";
import { applyLibAnim, type MotionLib } from "../../src/core/motionLib";
import { applyPose } from "../../src/core/anim";
import { parseSavedChar, placeCharacter } from "../../src/core/myChars";
import type { Id, Scene, SceneNode } from "../../src/core/types";
import LIB from "../../src/data/stickrigLib.json";
import SAVED from "./fixtures/sliderBody.t2char.json";

const lib = LIB as unknown as MotionLib;
const kids = (s: Scene, id: Id) => (s.nodes[id] as SceneNode & { children: Id[] }).children;
const open = () => placeCharacter(emptyScene(), parseSavedChar(JSON.stringify(SAVED))!, 300, 820);
const lineOf = (s: Scene, cid: Id, part: string) => kids(s, kids(s, cid).find((c) => s.nodes[c].name === part)!).map((c) => s.nodes[c]).find((n) => jointNotes(n))!;

describe("a saved slider character", () => {
  it("opens with its joint notes pointing at its own (new) parts, and gives finite masks in every view", () => {
    const { scene, id } = open();
    for (const q of subtree(scene, id)) for (const j of jointNotes(scene.nodes[q]) ?? []) { expect(scene.nodes[j.by]?.parent).toBe(id); expect(scene.nodes[j.at]?.parent).toBe(id); }
    for (const v of [0, 45, 90, 180, 270]) { const s = applyRigs(setRig(scene, id, (r) => ({ ...r, view: v }))), l = lineOf(s, id, "Torso"), items = jointMaskItems(s, l, worldAff(s, l, false));
      expect(items.length).toBeGreaterThan(0); for (const it of items) expect([...it.rel, it.clip!.x, it.clip!.y, it.clip!.r].every(Number.isFinite)).toBe(true); }
    const off = setOutlineMerge(scene, id, false), l = lineOf(off, id, "Torso"); expect(jointMaskItems(off, l, worldAff(off, l, false))).toEqual([]);
    expect(rigOf(off.nodes[id])!.olMerge).toBe(false);
  });
  it("arms swinging behind the body do not jump a layer (front-view walk)", () => {
    const { scene, id } = open(); let s = setRig({ ...scene, anim: { fps: 24, frames: 48, tracks: {} } }, id, (r) => ({ ...r, view: 0 }));
    s = applyLibAnim(s, id, lib.anims.find((a) => a.id === "walk")!, { start: 0, loops: 2 }).scene;
    let order = ""; const prev: Record<string, number> = {}; let maxU = 0;
    for (let f = 0; f < 24; f++) {
      const sv = applyRigs(applyPose(s, f)), ks = kids(sv, id).map((c) => sv.nodes[c]), o = ks.map((n) => n.name).filter((n) => /^(Arm|Hand|Torso)/.test(n)).join(",");
      if (f) expect(o, `f${f}`).toBe(order); order = o;
      for (const n of ks.filter((q) => /^Arm/.test(q.name))) { const u = (n.extra as { behind?: { u: number } } | undefined)?.behind?.u ?? 0; maxU = Math.max(maxU, u); if (f) expect(Math.abs(u - (prev[n.name] ?? 0))).toBeLessThan(0.36); prev[n.name] = u; }
    }
    expect(maxU).toBeGreaterThan(0.5);
  });
});
