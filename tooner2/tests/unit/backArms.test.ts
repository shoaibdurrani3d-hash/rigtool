// Owner 2026-12-06 "fix the back view arms": arms drawn at an angle to their bone (your own shapes: an arm drawn straight down on a bone
// that leans out) were held out wide in the back views, and the 3/4 back rest leaned the arms inward. Checks on the 3 kinds of characters
// (your own shapes, the imported SVG, the stick person): the arms' drawings at every view, the back view = the front mirrored (standing
// and in a walk), and files saved before the fix are repaired when they open.
import { describe, expect, it } from "vitest";
import { emptyScene, subtree } from "../../src/core/doc";
import { newAnim, applyPose } from "../../src/core/anim";
import { bipedBones, fixArmRests, rigOf, setRig, type Rig } from "../../src/core/rig";
import { attachRest } from "../../src/core/charImport";
import { addStickPerson } from "../../src/core/stickPerson";
import { importCharacter, rigSelection } from "../../src/modes/character";
import { autoFitPerson } from "../../src/ui/charEditor";
import { SAMPLE_CHARACTER_SVG } from "../../src/data/sampleCharacter";
import { BASE_CHARACTER_SVG } from "../../src/data/baseCharacter";
import { applyLibAnim, type LibAnim, type MotionLib } from "../../src/core/motionLib";
import { affApply, worldAff } from "../../src/core/geom";
import { skinMode } from "../../src/core/skin";
import { geomToPaths, parseD } from "../../src/core/paths";
import { fromJSON, toJSON } from "../../src/core/serialize";
import LIB from "../../src/data/stickrigLib.json";
import type { Id, Scene, SceneNode } from "../../src/core/types";

const lib = LIB as unknown as MotionLib, walk = lib.anims.find((a) => a.id === "walk") as LibAnim;
const base = (): Scene => ({ ...emptyScene(), anim: { ...newAnim(), frames: 48 } });
const mk = (id: string, x: number, y: number, rx: number, ry: number): SceneNode => ({ id, kind: "shape", name: id, parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x, y, rot: 0, sx: 1, sy: 1 }, geom: { type: "ellipse", rx, ry }, fill: { type: "solid", color: "#888" }, stroke: { color: "#222", width: 2 } } as unknown as SceneNode);
skinMode.mesh = false;      // bending parts baked into their outlines
// a part's long axis (world): degrees from straight down (+ = its lower end to screen left), and its centre x
function axis(s: Scene, nid: Id): { d: number; x: number } {
  const pts: number[][] = [];
  for (const q of subtree(s, nid, [])) { const n = s.nodes[q]; if (!n || n.kind !== "shape" || !n.visible) continue; const W = worldAff(s, n, false); for (const sp of n.geom.type === "path" ? parseD((n.geom as { d: string }).d) : geomToPaths(n.geom)) for (const p of sp.nodes) pts.push(affApply(W, p.x, p.y)); }
  const mx = pts.reduce((a, p) => a + p[0], 0) / pts.length, my = pts.reduce((a, p) => a + p[1], 0) / pts.length;
  let xx = 0, yy = 0, xy = 0; for (const [x, y] of pts) { xx += (x - mx) ** 2; yy += (y - my) ** 2; xy += (x - mx) * (y - my); }
  let d = (0.5 * Math.atan2(2 * xy, xx - yy) * 180) / Math.PI - 90; while (d > 90) d -= 180; while (d < -90) d += 180; return { d, x: mx };
}
type Kind = { s: Scene; id: Id; arms: [string, string]; body: string; drawnDown?: boolean };
const KINDS: Record<string, () => Kind> = {
  own: () => { const ns = [mk("head", 400, 260, 36, 40), mk("body", 400, 400, 48, 90), mk("arm_r", 340, 400, 12, 70), mk("arm_l", 460, 400, 12, 70), mk("leg_r", 380, 570, 15, 80), mk("leg_l", 420, 570, 15, 80), mk("foot_r", 375, 660, 22, 9), mk("foot_l", 425, 660, 22, 9)]; const s0 = base(), o = { ...s0.nodes }; for (const n of ns) o[n.id] = n; const r = rigSelection({ ...s0, nodes: o, root: ns.map((n) => n.id) }, ns.map((n) => n.id), "biped"); return { s: r.scene, id: r.id!, arms: ["arm_r", "arm_l"], body: "body", drawnDown: true }; },
  svg: () => { const r = importCharacter(base(), SAMPLE_CHARACTER_SVG, "biped"); return { s: attachRest(autoFitPerson(r.scene, r.id!), r.id!).scene, id: r.id!, arms: ["arm_r", "arm_l"], body: "torso" }; },      // the owner's base character (charactorMain.svg)
  base: () => { const r = importCharacter(base(), BASE_CHARACTER_SVG, "biped"); return { s: attachRest(autoFitPerson(r.scene, r.id!), r.id!).scene, id: r.id!, arms: ["arm_R", "arm_L"], body: "body" }; },
  stick: () => { const r = addStickPerson(base(), 960, 900, 300); return { s: r.scene, id: r.id, arms: ["Upper arm R", "Upper arm L"], body: "Torso" }; },
};
const part = (c: Kind, nm: string) => (c.s.nodes[c.id] as unknown as { children: Id[] }).children.find((q) => c.s.nodes[q]?.name === nm)!;
const at = (c: Kind, s: Scene, v: number, f: number) => applyPose(setRig(s, c.id, (q) => ({ ...q, view: v })), f);

describe("arms seen from every side", () => {
  for (const [k, make] of Object.entries(KINDS)) {
    it(`${k}: the back view is the front mirrored, and the arms never splay`, () => {
      const c = make(), cx = axis(at(c, c.s, 0, 0), part(c, c.body)).x;
      for (let v = 0; v <= 360; v += 15) {
        const s = at(c, c.s, v, 0);
        for (const a of c.arms) { const q = axis(s, part(c, a)); if (c.drawnDown) expect(Math.abs(q.d), `${k} ${a} at ${v}: ${q.d.toFixed(1)} deg off straight down`).toBeLessThan(3.5); }
      }
      // standing and in a walk (frame 9): view 180 = view 0 mirrored about the body's centre line, right and left arms swapping places
      let s1 = c.s; s1 = applyLibAnim(s1, c.id, walk, { start: 0, loops: 2, travel: false }).scene;
      for (const [sc, f] of [[c.s, 0], [s1, 9]] as const) {
        const F = at(c, sc, 0, f), B = at(c, sc, 180, f);
        for (const [i, a] of c.arms.entries()) {
          const qf = axis(F, part(c, a)), qb = axis(B, part(c, a)), other = axis(F, part(c, c.arms[1 - i]));
          expect(Math.abs((qb.x - cx) + (qf.x - cx)), `${k} ${a} frame ${f}: back x mirrors front x`).toBeLessThan(6);
          expect(Math.abs(qb.d + qf.d), `${k} ${a} frame ${f}: back lean ${qb.d.toFixed(1)} = minus front lean ${qf.d.toFixed(1)}`).toBeLessThan(3.5);
          void other;
        }
      }
    });
  }
  it("stick person: from 3/4 back the arms lean out (they leaned in)", () => {
    const c = KINDS.stick(), s = at(c, c.s, 135, 0), r = axis(s, part(c, "Upper arm R")), l = axis(s, part(c, "Upper arm L"));
    expect(r.x).toBeGreaterThan(l.x);      // seen from behind the right arm is on the screen right
    expect(r.d).toBeLessThan(-2); expect(l.d).toBeGreaterThan(2);      // lower ends out to the sides
  });
});

describe("files saved before the fix", () => {
  // a rig as the old template made it: the arm chain's 3/4 back rest with the front's lean (95 / 85), heads along the chain
  const oldRig = (): Rig => {
    const bones = bipedBones(300).map((b) => ({ ...b, rest: { ...b.rest } }));
    for (const side of ["R", "L"] as const) {
      const k = side === "R" ? -1 : 1, ang = 90 - 5 * k; let x = 0, y = 0;
      for (const id of [`ua${side}`, `fa${side}`, `ha${side}`]) { const b = bones.find((q) => q.id === id)!, o = b.rest[135]!; if (id === `ua${side}`) { x = o.x; y = o.y; } b.rest[135] = { ...o, x, y, ang }; x += Math.cos((ang * Math.PI) / 180) * o.len; y += Math.sin((ang * Math.PI) / 180) * o.len; }
    }
    return { bones, parts: [], view: 0, pose: {}, template: "biped" };
  };
  it("the old 3/4 back lean is turned to lean out, the chain stays joined; a fixed rig is left alone", () => {
    const r0 = oldRig(), r1 = fixArmRests(r0), g = (r: Rig, id: string) => r.bones.find((q) => q.id === id)!.rest[135]!;
    expect(g(r0, "uaR").ang).toBeCloseTo(95); expect(g(r1, "uaR").ang).toBeCloseTo(85); expect(g(r1, "uaL").ang).toBeCloseTo(95); expect(g(r1, "haR").ang).toBeCloseTo(85);
    const tip = (q: { x: number; y: number; ang: number; len: number }) => [q.x + Math.cos((q.ang * Math.PI) / 180) * q.len, q.y + Math.sin((q.ang * Math.PI) / 180) * q.len];
    expect(Math.hypot(tip(g(r1, "uaR"))[0] - g(r1, "faR").x, tip(g(r1, "uaR"))[1] - g(r1, "faR").y)).toBeLessThan(1e-6);
    expect(fixArmRests(r1)).toBe(r1);      // only once
    const now: Rig = { bones: bipedBones(300), parts: [], view: 0, pose: {}, template: "biped" }; expect(fixArmRests(now)).toBe(now);      // the new template
  });
  it("opening an old file repairs its characters", () => {
    const c = KINDS.stick(), old = oldRig(), n = c.s.nodes[c.id];
    const s = { ...c.s, nodes: { ...c.s.nodes, [c.id]: { ...n, extra: { ...(n.extra as object), rig: { ...rigOf(n)!, bones: rigOf(n)!.bones.map((b) => ({ ...b, rest: { ...b.rest, 135: old.bones.find((q) => q.id === b.id)?.rest[135] ?? b.rest[135] } })) } } } as SceneNode } };
    expect(rigOf(s.nodes[c.id])!.bones.find((q) => q.id === "uaR")!.rest[135]!.ang).toBeCloseTo(95);
    const back = fromJSON(toJSON({ format: "tooner2", version: 3, meta: { name: "t", app: "Tooner 2" }, scene: s } as never)).doc.scene;
    expect(rigOf(back.nodes[c.id])!.bones.find((q) => q.id === "uaR")!.rest[135]!.ang).toBeCloseTo(85);
  });
});
