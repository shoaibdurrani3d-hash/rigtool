// Merged outlines at joints (core/outlineMerge.ts + the body rig's joint notes in core/bodyCreator/toRig.ts)
import { describe, expect, it } from "vitest";
import { emptyScene, subtree } from "../../src/core/doc";
import { affApply, worldAff } from "../../src/core/geom";
import { applyRigs, poseBones, rigOf, setRig } from "../../src/core/rig";
import { PRESETS, START_BODIES, addBodyChar, applyBody } from "../../src/core/bodyCreator";
import { jointMaskItems, jointNotes, setOutlineMerge } from "../../src/core/outlineMerge";
import { addStickPerson } from "../../src/core/stickPerson";
import { applyLibAnim, type MotionLib } from "../../src/core/motionLib";
import { applyPose } from "../../src/core/anim";
import type { Id, Scene, SceneNode } from "../../src/core/types";
import LIB from "../../src/data/stickrigLib.json";

const lib = LIB as unknown as MotionLib;
const kids = (s: Scene, id: Id) => (s.nodes[id] as SceneNode & { children: Id[] }).children;
const groupNamed = (s: Scene, cid: Id, n: string) => kids(s, cid).find((c) => s.nodes[c].name === n)!;
const lineOf = (s: Scene, g: Id) => kids(s, g).map((c) => s.nodes[c]).find((n) => jointNotes(n))!;
const lena = START_BODIES.find((b) => b.n === "Lena")!.p;

describe("merged outlines at joints", () => {
  it("each part's outline carries joint notes to the part it joins, both ways (hips, shoulders, neck)", () => {
    const { scene, id } = addBodyChar(emptyScene(), 0, 0, PRESETS.stylised), G = (n: string) => groupNamed(scene, id, n);
    const torsoLine = lineOf(scene, G("Torso")), by = new Set(jointNotes(torsoLine)!.map((j) => scene.nodes[j.by].name));
    expect(torsoLine.name).toBe("Torso line"); expect([...by].sort()).toEqual(["Arm L", "Arm R", "Leg L", "Leg R", "Neck"]);
    for (const [part, joins] of [["Arm R", ["Torso"]], ["Leg L", ["Torso"]], ["Neck", ["Torso"]]] as const) {
      const l = lineOf(scene, G(part)); expect(l.name, part).toMatch(/line$/);
      expect(jointNotes(l)!.map((j) => scene.nodes[j.by].name).sort(), part).toEqual([...joins].sort());
      for (const j of jointNotes(l)!) { expect(scene.nodes[j.at].parent).toBe(id); expect(j.r).toBeGreaterThan(0); }
    }
    // only outlines carry notes (colour pieces and inner lines do not)
    for (const q of subtree(scene, id)) { const n = scene.nodes[q]; if (jointNotes(n)) expect(n.name).toMatch(/^(Arm|Leg) [RL] line$|^Neck line$|^Torso line$/); }
  });
  it("the joint circle sits on the posed joint in every view and walk frame (360 turn + library walk), with finite masks", () => {
    for (const P of [PRESETS.stylised, lena, PRESETS.retro]) {
      const { scene, id } = addBodyChar(emptyScene(), 500, 800, P);
      let s = setRig({ ...scene, anim: { fps: 24, frames: 10, tracks: {} } }, id, (r) => ({ ...r, view: 90 }));
      s = applyLibAnim(s, id, lib.anims.find((a) => a.id === "walk")!, { start: 0, loops: 1 }).scene;
      for (const f of [0, 5, 11]) for (const v of [0, 30, 45, 90, 135, 180, 225, 270, 315]) {
        const sv = applyRigs(setRig(applyPose(s, f), id, (r) => ({ ...r, view: v }))), M = poseBones(rigOf(sv.nodes[id])!, v), C = worldAff(sv, sv.nodes[id], false);
        for (const part of ["Torso", "Arm R", "Leg L"]) {
          const line = lineOf(sv, groupNamed(sv, id, part)), W = worldAff(sv, line, false), items = jointMaskItems(sv, line, W);
          expect(items.length, `${P.name} ${part} f${f} v${v}`).toBeGreaterThan(0);
          for (const it of items) { expect([...it.rel, it.clip!.x, it.clip!.y, it.clip!.r].every(Number.isFinite), `${P.name} ${part} f${f} v${v}`).toBe(true); expect(it.clip!.r).toBeGreaterThan(0); }
          // every circle is on its note's joint, and that joint is the joining bone's posed start (world)
          const centres = jointNotes(line)!.map((j) => affApply(worldAff(sv, sv.nodes[j.at], false), j.x, j.y));
          for (const it of items) { const [wx, wy] = affApply(W, it.clip!.x, it.clip!.y); expect(Math.min(...centres.map(([x, y]) => Math.hypot(wx - x, wy - y))), `${P.name} ${part} f${f} v${v}`).toBeLessThan(0.2); }
          const bone = part === "Arm R" ? "uaR" : part === "Leg L" ? "thL" : "thR", j = jointNotes(line)!.find((q) => sv.nodes[q.at].name === (part === "Torso" ? "Leg R" : part))!;
          const [jx, jy] = affApply(worldAff(sv, sv.nodes[j.at], false), j.x, j.y), m = M.get(bone)!, [bx, by] = affApply(C, m[4], m[5]);
          // the circle follows the DRAWN part (its group); in mirror views a posed limb's drawing can sit a few units off the bone start
          if (v <= 180) expect(Math.hypot(jx - bx, jy - by), `${P.name} ${part} joint f${f} v${v}`).toBeLessThan(0.5);      // mirror views: see notes (posed limb drawing a few units off its bone)
        }
      }
    }
  });
  it("switching it off hides nothing; old characters have no notes; ✔ Apply builds fresh notes on the new parts", () => {
    const { scene, id } = addBodyChar(emptyScene(), 0, 0, PRESETS.tvflat), line = lineOf(scene, groupNamed(scene, id, "Torso"));
    expect(jointMaskItems(scene, line, worldAff(scene, line, false)).length).toBeGreaterThan(0);
    const off = setOutlineMerge(scene, id, false); expect(jointMaskItems(off, off.nodes[line.id], worldAff(off, off.nodes[line.id], false))).toEqual([]);
    expect(rigOf(setOutlineMerge(off, id, true).nodes[id])!.olMerge).toBe(true);
    const st = addStickPerson(emptyScene(), 400, 800, 300);
    for (const q of subtree(st.scene, st.id)) expect(jointNotes(st.scene.nodes[q])).toBeUndefined();
    const out = applyBody(st.scene, st.id, lena), tl = lineOf(out, groupNamed(out, st.id, "Torso"));
    for (const j of jointNotes(tl)!) { expect(out.nodes[j.by]?.parent).toBe(st.id); expect(out.nodes[j.at]?.parent).toBe(st.id); }
  });
  it("arms swinging behind the body do not jump a layer: their place stays, the behind amount changes gradually (front-view walk)", () => {
    const P = START_BODIES.find((b) => b.n === "Theo")!.p, { scene, id } = addBodyChar(emptyScene(), 300, 820, P);
    let s = setRig({ ...scene, anim: { fps: 24, frames: 48, tracks: {} } }, id, (r) => ({ ...r, view: 0 }));
    s = applyLibAnim(s, id, lib.anims.find((a) => a.id === "walk")!, { start: 0, loops: 2 }).scene;
    for (const v of [0, 20, 45]) { let order = "", prev: Record<string, number> = {}, maxU = 0;
      for (let f = 0; f < 24; f++) {
        const sv = applyRigs(setRig(applyPose(s, f), id, (r) => ({ ...r, view: v }))), ks = kids(sv, id).map((c) => sv.nodes[c]);
        const o = ks.map((n) => n.name).filter((n) => /^(Arm|Hand|Torso)/.test(n)).join(","); if (f) expect(o, `v${v} f${f} layer order`).toBe(order); order = o;
        for (const n of ks.filter((q) => /^Arm/.test(q.name))) { const u = (n.extra as { behind?: { u: number } } | undefined)?.behind?.u ?? 0; maxU = Math.max(maxU, u);
          if (f) expect(Math.abs(u - (prev[n.name] ?? 0)), `v${v} f${f} ${n.name} step`).toBeLessThan(0.36); prev[n.name] = u; }
      }
      if (v === 0) expect(maxU).toBeGreaterThan(0.5);      // the swing back does reach "behind"
    }
  });
  it("hands: ink round every piece under the skin, open at the wrist (no line across it), the same points in every view; arm outlines are lines on top", () => {
    const { scene, id } = addBodyChar(emptyScene(), 0, 0, PRESETS.stylised), hand = groupNamed(scene, id, "Hand R"), arm = groupNamed(scene, id, "Arm R");
    const names = kids(scene, hand).map((c) => scene.nodes[c].name); expect(names).toEqual(["Hand R line", "Hand R wrist", "Hand R", "Hand R details"]);
    const line = scene.nodes[kids(scene, hand)[0]] as SceneNode & { geom: { d: string }; fill?: unknown };
    expect(line.geom.d.includes("Z")).toBe(false); expect(line.fill).toBeNull();      // ink strokes only, the palm open at the wrist
    for (const c of kids(scene, hand)) { const v = (scene.nodes[c].extra as { views: Record<string, { d: string }> }).views, cnt = (d: string) => (d.match(/[ML] /g) ?? []).length; expect(new Set(Object.values(v).map((g) => cnt(g.d))).size).toBe(1); }
    const al = kids(scene, arm).map((c) => scene.nodes[c]); expect(al[al.length - 1].name).toBe("Arm R line"); expect((al[al.length - 1] as SceneNode & { fill?: unknown }).fill).toBeNull();
  });
});
