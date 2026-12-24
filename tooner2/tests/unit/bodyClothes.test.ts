// Character Creator C4: clothes details (core/bodyCreator/clothes.ts) in the creator's drawing and on the rig
import { describe, expect, it } from "vitest";
import { emptyScene, subtree } from "../../src/core/doc";
import { applyRigs, poseBones, rigOf, setRig, SLOTS } from "../../src/core/rig";
import { CC_SLIDERS, KEY_VIEWS, PRESETS, START_BODIES, addBodyChar, buildStandin, drawView, loadBody, saveBody, setVal, type BodyParams, type PresetId } from "../../src/core/bodyCreator";
import { area } from "../../src/core/bodyCreator/shape2";
import { skirtClothes, torsoClothes, type CLayer } from "../../src/core/bodyCreator/clothes";
import { applyLibAnim, type MotionLib } from "../../src/core/motionLib";
import { applyPose } from "../../src/core/anim";
import type { Id, Scene, SceneNode } from "../../src/core/types";
import LIB from "../../src/data/stickrigLib.json";

const lib = LIB as unknown as MotionLib;
const IDS = Object.keys(PRESETS) as PresetId[];
const bad = (s: string) => /NaN|undefined|Infinity/.test(s);
const kids = (s: Scene, id: Id) => (s.nodes[id] as SceneNode & { children: Id[] }).children;
const named = (s: Scene, id: Id, n: string) => kids(s, id).find((c) => s.nodes[c].name === n)!;
const sb = (n: string) => structuredClone(START_BODIES.find((b) => b.n === n)!.p);
const withVals = (P: BodyParams, o: Record<string, string | number>) => { const Q = structuredClone(P); for (const [k, v] of Object.entries(o)) setVal(Q, k, v); return Q; };
/** the layer counts of one view: [name, [points per piece]] */
const shapeOf = (L: CLayer[] | null) => (L ?? []).map((l) => [l.name, l.sp.map((p) => p.length)]);
const finiteL = (L: CLayer[] | null) => (L ?? []).every((l) => l.sp.every((p) => p.every((q) => Number.isFinite(q[0]) && Number.isFinite(q[1]))));
const finite = (s: Scene, id: Id) => { for (const q of subtree(s, id)) { const n = s.nodes[q], t = n.t; for (const k of [t.x, t.y, t.rot, t.sx, t.sy]) if (!Number.isFinite(k)) return `${n.name} t`; if (n.kind === "shape" && n.geom.type === "path" && /NaN|Infinity|undefined/.test(n.geom.d)) return `${n.name} geom`; } return ""; };
/** every clothes option (each switch value, open front, stripes...) on a body */
const CLOTHES = CC_SLIDERS.filter((s) => (s.sec === "Top" || s.sec === "Bottom") && s.t === "s");
function variants(P: BodyParams): [string, BodyParams][] {
  const out: [string, BodyParams][] = [];
  for (const s of CLOTHES) for (const o of s.o!) out.push([`${s.k}=${o}`, withVals(P, { [s.k]: o, ...(s.k.startsWith("bottom.pattern") ? { "bottom.type": "skirt" } : {}) })]);
  for (const k of ["shirt", "jacket", "hoodie"]) out.push([`open ${k}`, withVals(P, { "top.kind": k, "top.open": 0.6 })]);
  out.push(["dress + stripes", withVals(P, { "bottom.type": "dress", "top.pattern": "stripes", "top.patN": 7 })], ["long skirt wide", withVals(P, { "bottom.type": "skirt", "bottom.len": 1, "bottom.flare": 1.2, "bottom.belt": "on" })]);
  return out;
}

describe("Character Creator C4: clothes details", () => {
  it("every clothes option draws in all 5 key views (+ a mirror) with no NaN, on every preset", () => {
    for (const id of IDS) for (const [n, P] of variants(PRESETS[id])) for (const v of [...KEY_VIEWS, 270]) {
      const r = drawView(P, v); expect(bad(r.svg), `${id} ${n} ${v}`).toBe(false);
      expect(r.parts.some((p) => p.name === "Skirt"), `${id} ${n}`).toBe(P.bottom.type === "skirt" || P.bottom.type === "dress");
    }
  });
  it("every clothes layer has the same pieces and points in every key view (turning morphs)", () => {
    for (const id of IDS) for (const [n, P] of variants(PRESETS[id])) {
      const S = buildStandin(P), t0 = JSON.stringify(shapeOf(torsoClothes(P, S, 0))), s0 = JSON.stringify(shapeOf(skirtClothes(P, S, 0)));
      for (const v of KEY_VIEWS) {
        const T = torsoClothes(P, S, v), K = skirtClothes(P, S, v);
        expect(JSON.stringify(shapeOf(T)), `${id} ${n} torso ${v}`).toBe(t0); expect(JSON.stringify(shapeOf(K)), `${id} ${n} skirt ${v}`).toBe(s0);
        expect(finiteL(T) && finiteL(K), `${id} ${n} ${v} finite`).toBe(true);
      }
    }
  });
  it("details appear where they should: v-stripes / buttons / pockets face front and fold away at the back; stripes stay horizontal", () => {
    const P = withVals(PRESETS.tvflat, { "top.kind": "jacket", "top.open": 0.4, "top.pattern": "stripes" }), S = buildStandin(P);
    const lay = (v: number, n: string) => torsoClothes(P, S, v).find((l) => l.name === n)!;
    const wid = (pts: [number, number][]) => Math.max(...pts.map((p) => p[0])) - Math.min(...pts.map((p) => p[0]));
    expect(Math.abs(area(lay(0, "Open front").sp[0]))).toBeGreaterThan(50); expect(Math.abs(area(lay(180, "Open front").sp[0]))).toBeLessThan(1);      // front panel folds flat at the back
    for (const v of KEY_VIEWS) for (const p of lay(v, "Top stripes").sp) { const ys = p.map((q) => q[1]); expect(Math.max(...ys) - Math.min(...ys)).toBeLessThan(S.T * 0.3); }
    const H = withVals(P, { "top.kind": "hoodie" }), hood = (v: number) => torsoClothes(H, buildStandin(H), v).find((l) => l.name === "Hood")!.sp.map(wid).reduce((a, b) => a + b, 0);
    expect(hood(180)).toBeGreaterThan(hood(0));      // the hood is seen from the back
  });
  it("rig: the skirt is its own part on the HIPS bone (rigid), drawn after the torso and before the near arm; clothes layers in every view", () => {
    for (const P of [sb("Aunt Vee"), sb("Lena"), withVals(PRESETS.stylised, { "bottom.type": "skirt", "bottom.pattern": "vstripes", "top.kind": "hoodie", "top.cuff": "on" })]) {
      const { scene, id: cid } = addBodyChar(emptyScene(), 0, 0, P), r = rigOf(scene.nodes[cid])!, sk = kids(scene, cid).find((c) => /skirt/i.test(scene.nodes[c].name))!;
      expect(sk, P.name).toBeTruthy();
      const part = r.parts.find((p) => p.node === sk)!; expect(part.bone).toBe("hips"); expect(part.skin).toBeUndefined();
      for (const v of SLOTS) { const o = r.order![v]!; expect(new Set(o).size).toBe(o.length); expect(o.length).toBeGreaterThanOrEqual(12); expect(o.indexOf(sk)).toBe(o.indexOf(named(scene, cid, "Torso")) + 1); }
      // legs under a skirt / dress show skin only (no trouser layer)
      expect(kids(scene, named(scene, cid, "Leg R")).map((c) => scene.nodes[c].name).filter((n) => !/ (shade|rim)$/.test(n))).toEqual(["Leg R skin", "Leg R line"]);
      for (const g of kids(scene, cid)) if (!/^(head|head_back|hair_back)$/.test(scene.nodes[g].name)) for (const q of subtree(scene, g)) { const n = scene.nodes[q]; if (n.kind !== "shape") continue;
        const views = (n.extra as { views: Record<string, { d: string }> }).views; expect(Object.keys(views).length, n.name).toBe(5);
        const cnt = (d: string) => (d.match(/[ML] /g) ?? []).length; expect(new Set(Object.values(views).map((x) => cnt(x.d))).size, `${P.name} ${n.name}: same points`).toBe(1); }
    }
    const H = addBodyChar(emptyScene(), 0, 0, withVals(PRESETS.stylised, { "top.kind": "hoodie", "top.cuff": "on", "top.pattern": "vstripes" }));
    const tor = named(H.scene, H.id, "Torso"), arm = named(H.scene, H.id, "Arm R");
    expect(kids(H.scene, tor).map((c) => H.scene.nodes[c].name)).toEqual(expect.arrayContaining(["Top", "Top vstripes", "Hood", "Pocket", "Strings", "Torso line"]));
    expect(kids(H.scene, arm).map((c) => H.scene.nodes[c].name)).toContain("Cuff R");
  });
  it("a library walk with a skirt (and with a hoodie / jacket) gives finite positions in every view; the legs move, the skirt follows the hips", () => {
    for (const P of [sb("Lena"), sb("Aunt Vee"), withVals(sb("Marco"), { "top.kind": "jacket", "top.open": 0.35 })]) {
      const { scene, id: cid } = addBodyChar(emptyScene(), 500, 800, P);
      let s = setRig({ ...scene, anim: { fps: 24, frames: 10, tracks: {} } }, cid, (r) => ({ ...r, view: 90 }));
      s = applyLibAnim(s, cid, lib.anims.find((a) => a.id === "walk")!, { start: 0, loops: 1 }).scene;
      for (const f of [0, 4, 9, 15]) for (const v of [0, 30, 45, 90, 135, 180, 225, 315]) {
        const sv = applyRigs(setRig(applyPose(s, f), cid, (r) => ({ ...r, view: v }))); expect(finite(sv, cid), `${P.name} f${f} v${v}`).toBe("");
        // a leg swinging in front of the body stays UNDER the skirt / dress (rig part cover "legs")
        const ks = kids(sv, cid).map((c) => sv.nodes[c].name), si = ks.findIndex((n) => /skirt/i.test(n));
        if (si >= 0) for (const n of ["Leg R", "Leg L", "Shoe R", "Shoe L"]) expect(ks.indexOf(n), `${P.name} f${f} v${v} ${n} under the skirt: ${ks.join(",")}`).toBeLessThan(si);
      }
      const at = (f: number) => applyRigs(setRig(applyPose(s, f), cid, (r) => ({ ...r, view: 90 }))), M = (sc: Scene) => poseBones(rigOf(sc.nodes[cid])!, 90);
      const a = at(0), b = at(6), sh = (sc: Scene) => M(sc).get("shR")!;
      expect(Math.abs(sh(a)[4] - sh(b)[4]) + Math.abs(sh(a)[5] - sh(b)[5])).toBeGreaterThan(1);
      const sk = kids(a, cid).find((c) => /skirt/i.test(a.nodes[c].name));
      if (sk) for (const sc of [a, b]) { const hp = M(sc).get("hips")!, part = rigOf(sc.nodes[cid])!.parts.find((p) => p.node === sk)!;
        expect(part.bone).toBe("hips"); expect(Math.hypot(sc.nodes[sk].t.x - hp[4], sc.nodes[sk].t.y - hp[5])).toBeLessThan(400); }
    }
  });
  it("💾 / 📂: new clothes round-trip; a body saved before C4 (v1, no clothes details) opens with plain details", () => {
    const P = withVals(sb("Lena"), { "bottom.pattern": "vstripes", "top.kind": "jacket", "top.open": 0.3 });
    expect(loadBody(saveBody(P))).toEqual(P);
    const old = structuredClone(PRESETS.retro) as unknown as { top: Record<string, unknown>; bottom: Record<string, unknown> };
    for (const k of ["kind", "neck", "open", "inner", "pattern", "acc", "patN", "patW", "cuff"]) delete old.top[k];
    for (const k of ["flare", "pattern", "acc", "patN", "patW", "belt", "cuff"]) delete old.bottom[k];
    const Q = loadBody(JSON.stringify({ tooner: "body", v: 1, body: old }));
    expect(Q.top.kind).toBe("tee"); expect(Q.top.pattern).toBe("plain"); expect(Q.bottom.belt).toBe("off"); expect(Q.top.col).toBe(PRESETS.retro.top.col);
    expect(loadBody(JSON.stringify({ body: { preset: "retro", bottom: { type: "kilt" }, top: { kind: "cape" } } })).bottom.type).toBe("pants");
  });
});
