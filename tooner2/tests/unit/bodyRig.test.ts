// Character Creator C3: the body onto the stick person rig (core/bodyCreator/toRig.ts)
import { describe, expect, it } from "vitest";
import { emptyScene, subtree } from "../../src/core/doc";
import { applyRigs, bipedBones, poseBones, rigOf, setRig, SLOTS } from "../../src/core/rig";
import { PRESETS, START_BODIES, addBodyChar, applyBody, bodyParamsOf, buildStandin, makeBody, type PresetId } from "../../src/core/bodyCreator";
import { prj } from "../../src/core/bodyCreator/geom3";
import { addStickPerson } from "../../src/core/stickPerson";
import { applyFace, fcHeadOf } from "../../src/core/faceCreator/toScene";
import { engine } from "../../src/core/faceCreator";
import { applyLibAnim, applyLibPose, canUseLibrary, type MotionLib } from "../../src/core/motionLib";
import { applyPose } from "../../src/core/anim";
import type { Id, Scene, SceneNode } from "../../src/core/types";
import LIB from "../../src/data/stickrigLib.json";

const lib = LIB as unknown as MotionLib;
const IDS = Object.keys(PRESETS) as PresetId[];
const kids = (s: Scene, id: Id) => (s.nodes[id] as SceneNode & { children: Id[] }).children;
const finite = (s: Scene, id: Id) => { for (const q of subtree(s, id)) { const n = s.nodes[q], t = n.t; for (const k of [t.x, t.y, t.rot, t.sx, t.sy]) if (!Number.isFinite(k)) return `${n.name} t`; if (n.kind === "shape" && n.geom.type === "path" && /NaN|Infinity|undefined/.test(n.geom.d)) return `${n.name} geom`; } return ""; };

describe("Character Creator C3: body onto the rig", () => {
  it("bone ids, names, roles and parents are the biped's", () => {
    for (const id of IDS) {
      const { scene, id: cid } = addBodyChar(emptyScene(), 500, 800, PRESETS[id]), r = rigOf(scene.nodes[cid])!, B = bipedBones(PRESETS[id].H);
      expect(r.bones.map((b) => [b.id, b.name, b.role, b.parent, b.side])).toEqual(B.map((b) => [b.id, b.name, b.role, b.parent, b.side]));
      expect(r.template).toBe("biped"); expect(canUseLibrary(r)).toBe(true);
      expect(bodyParamsOf(scene, cid)?.name).toBe(PRESETS[id].name);
    }
  });
  it("bone positions in every key view come from the stand-in's joints", () => {
    for (const id of IDS) {
      const P = PRESETS[id], S = buildStandin(P), { scene, id: cid } = addBodyChar(emptyScene(), 0, 0, P), r = rigOf(scene.nodes[cid])!;
      for (const v of SLOTS) { const M = poseBones({ ...r, view: v }, v);
        for (const b of ["hips", "chest", "neck", "head", "uaR", "faR", "haR", "uaL", "faL", "haL", "thR", "shR", "ftR", "thL", "shL", "ftL"]) {
          const j = prj(S.joints[b], v), m = M.get(b)!; expect(m[4], `${id} ${v} ${b} x`).toBeCloseTo(j.x, 3); expect(m[5], `${id} ${v} ${b} y`).toBeCloseTo(j.y, 3); } }
    }
  });
  it("every part is bound to its bone; arms / legs bend (smooth binding on upper + lower bone); each shape has a drawing in all 5 views", () => {
    const { scene, id: cid } = addBodyChar(emptyScene(), 0, 0, { ...structuredClone(PRESETS.tvflat), face: {} }), r = rigOf(scene.nodes[cid])!;      // a plain head: the body alone
    const want: Record<string, string> = { "Arm R": "uaR", "Arm L": "uaL", "Hand R": "haR", "Hand L": "haL", "Leg R": "thR", "Leg L": "thL", "Shoe R": "ftR", "Shoe L": "ftL", Neck: "neck", Torso: "chest", "Head shape": "head" };
    expect(kids(scene, cid).map((c) => scene.nodes[c].name).sort()).toEqual(Object.keys(want).sort());
    for (const p of r.parts) {
      const nm = scene.nodes[p.node].name; expect(p.bone, nm).toBe(want[nm]);
      if (/^(Arm|Leg)/.test(nm)) expect(p.skin?.bones, nm).toEqual(nm.startsWith("Arm") ? [`ua${nm.slice(-1)}`, `fa${nm.slice(-1)}`] : [`th${nm.slice(-1)}`, `sh${nm.slice(-1)}`]); else expect(p.skin).toBeUndefined();
      for (const q of subtree(scene, p.node)) { const n = scene.nodes[q]; if (n.kind !== "shape") continue;
        const views = (n.extra as { views: Record<string, { d: string }> }).views; expect(Object.keys(views).sort(), n.name).toEqual(SLOTS.map(String).sort());
        const cnt = (d: string) => (d.match(/[ML] /g) ?? []).length; expect(new Set(Object.values(views).map((g) => cnt(g.d))).size, `${n.name}: same points`).toBe(1); }
    }
    for (const v of SLOTS) expect(r.order![v]!.length, `order ${v}`).toBe(11);
    // the side view: the far arm (L) is drawn before the torso, the near arm (R) after it
    const o = r.order![90]!.map((q) => scene.nodes[q].name); expect(o.indexOf("Arm L")).toBeLessThan(o.indexOf("Torso")); expect(o.indexOf("Arm R")).toBeGreaterThan(o.indexOf("Torso"));
  });
  it("standing still, every drawing sits where drawView puts it (front view: torso, head and hands line up with the stand-in)", () => {
    const P = PRESETS.stylised, S = buildStandin(P), { scene, id: cid } = addBodyChar(emptyScene(), 0, 0, P);
    const arm = kids(scene, cid).find((c) => scene.nodes[c].name === "Hand R")!, shp = kids(scene, arm)[1], n = scene.nodes[shp], t = scene.nodes[arm].t;
    const d = (n as { geom: { d: string } }).geom.d, nums = (d.match(/-?\d+\.?\d*/g) ?? []).map(Number), x = nums[0], y = nums[1];
    const c = Math.cos((t.rot * Math.PI) / 180), sn = Math.sin((t.rot * Math.PI) / 180), wx = t.x + t.sx * (c * x) - t.sy * (sn * y), wy = t.y + t.sx * (sn * x) + t.sy * (c * y);
    expect(Math.hypot(wx - S.joints.haR[0], wy - S.joints.haR[1])).toBeLessThan(P.hand.size * S.hh * 1.5);      // the hand is at the wrist
  });
  it("a library pose and a library walk give finite positions in every view and at in-between turns (360 Turn)", () => {
    for (const id of IDS) {
      const { scene, id: cid } = addBodyChar(emptyScene(), 500, 800, PRESETS[id]);
      const p = lib.poses.find((q) => q.id === "contrapposto")!; let s = applyLibPose(scene, cid, p);
      expect(finite(applyRigs(s), cid)).toBe("");
      s = setRig({ ...scene, anim: { fps: 24, frames: 10, tracks: {} } }, cid, (r) => ({ ...r, view: 90 }));
      s = applyLibAnim(s, cid, lib.anims.find((a) => a.id === "walk")!, { start: 0, loops: 1 }).scene;
      for (const f of [0, 5, 11, 17]) for (const v of [0, 30, 45, 90, 135, 180, 225, 270, 315]) {
        const sv = applyRigs(setRig(applyPose(s, f), cid, (r) => ({ ...r, view: v }))); expect(finite(sv, cid), `${id} f${f} v${v}`).toBe("");
      }
      const a = applyRigs(setRig(applyPose(s, 0), cid, (r) => ({ ...r, view: 90 }))), b = applyRigs(setRig(applyPose(s, 6), cid, (r) => ({ ...r, view: 90 })));
      const shin = (sc: Scene) => poseBones(rigOf(sc.nodes[cid])!, 90).get("shR")!;
      expect(Math.abs(shin(a)[4] - shin(b)[4]) + Math.abs(shin(a)[5] - shin(b)[5])).toBeGreaterThan(1);      // the walk moves the legs
    }
  });
  it("turning morphs the drawings (an in-between view is not a copy of a key view)", () => {
    const { scene, id: cid } = addBodyChar(emptyScene(), 0, 0, PRESETS.retro), torso = kids(scene, cid).find((c) => scene.nodes[c].name === "Torso")!, top = kids(scene, torso)[0];
    const at = (v: number) => (applyRigs(setRig(scene, cid, (r) => ({ ...r, view: v }))).nodes[top] as { geom: { d: string } }).geom.d;
    const d0 = at(0), d45 = at(45), d20 = at(20); expect(d20).not.toBe(d0); expect(d20).not.toBe(d45);
  });
  it("✔ Apply on a stick person: new body, same character (id, place); a Face Creator head is kept on the new head bone", () => {
    const st = addStickPerson(emptyScene(), 400, 800, 300), P = START_BODIES.find((b) => b.n === "Dad")?.p ?? makeBody("tvflat");
    const out = applyBody(st.scene, st.id, P), r = rigOf(out.nodes[st.id])!;
    expect(out.nodes[st.id].t.x).toBe(400); expect(kids(out, st.id).some((c) => out.nodes[c].name === "head")).toBe(true); expect(fcHeadOf(out, st.id)).toBeTruthy();
    expect(r.parts.length).toBeGreaterThanOrEqual(12); expect(r.parts.every((p) => out.nodes[p.node])).toBe(true); expect(finite(out, st.id)).toBe("");
    const fs = addStickPerson(emptyScene(), 400, 800, 300), withFace = applyFace(fs.scene, fs.id, engine().defaults()), c2 = fs.id;
    const hid = fcHeadOf(withFace, c2)!; expect(hid).toBeTruthy();
    const o2 = applyBody(withFace, c2, { ...structuredClone(PRESETS.stylised), face: {} }), r2 = rigOf(o2.nodes[c2])!;
    expect(o2.nodes[hid]).toBeTruthy(); expect(kids(o2, c2)).toContain(hid); expect(kids(o2, c2).some((c) => o2.nodes[c].name === "Head shape")).toBe(false);
    expect(r2.parts.find((p) => p.node === hid)?.bone).toBe("head"); expect(r2.h360).toBeTruthy(); expect(finite(o2, c2)).toBe("");
    const hb = poseBones(r2, 0).get("head")!; expect(Math.abs(o2.nodes[hid].t.y - hb[5])).toBeLessThan(buildStandin(PRESETS.stylised).hh);      // on the new head
  });
});
