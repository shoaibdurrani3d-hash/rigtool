// F4: Face Key Editor (Morph drag, head keys, Template, Detail sliders, Default Key, per-frame Transform / Deform + Mirror) and Face Puppet
// (presets, mouse -> values, blend) on a head made from named layers
import { describe, expect, it } from "vitest";
import { emptyScene } from "../../src/core/doc";
import { applyPose, autoKey, newAnim, rigAuto } from "../../src/core/anim";
import { applyRigs, rigKeyProps, rigOf } from "../../src/core/rig";
import { autoAttachByNames } from "../../src/core/charImport";
import { importCharacter } from "../../src/modes/character";
import { ensureFx } from "../../src/core/faceSetup";
import { quickSetup } from "../../src/core/head360Edit";
import { applyTemplate, blendVals, defaultKey, frameXf, headBoneOf, headVals, keyFrameDv, keyFrameXf, keyMany, mirrorFrame, morphVals, PROFILES, puppetVals, resetAll, sliders, TEMPLATE_STYLES, valNow } from "../../src/core/faceKeys";
import type { Scene, ShapeNode } from "../../src/core/types";

const SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 400">
  <g id="head"><g id="face"><circle cx="100" cy="50" r="40"/></g>
    <g id="eye_l"><ellipse cx="85" cy="45" rx="7" ry="5"/></g><g id="eye_r"><ellipse cx="115" cy="45" rx="7" ry="5"/></g>
    <g id="iris_l"><circle cx="85" cy="45" r="2"/></g><g id="iris_r"><circle cx="115" cy="45" r="2"/></g>
    <g id="brow_l"><rect x="78" y="34" width="14" height="3"/></g><g id="brow_r"><rect x="108" y="34" width="14" height="3"/></g>
    <g id="nose"><circle cx="100" cy="55" r="3"/></g><g id="mouth"><ellipse cx="100" cy="70" rx="9" ry="3"/></g></g>
  <g id="torso"><rect x="70" y="100" width="60" height="120"/></g><g id="leg_l"><rect x="72" y="220" width="20" height="170"/></g><g id="leg_r"><rect x="108" y="220" width="20" height="170"/></g></svg>`;
const make = () => { const r = importCharacter({ ...emptyScene(), anim: { ...newAnim(), frames: 48 } } as Scene, SVG, "biped"); let s = autoAttachByNames(r.scene, r.id!).scene; s = quickSetup(applyRigs(s), r.id!); s = ensureFx(s, r.id!).scene; return { s: applyRigs(s), id: r.id! }; };
const N = (s: Scene, nm: string) => Object.values(s.nodes).find((n) => n.name === nm)!;
const fv = (s: Scene, id: string, k: string) => rigOf(s.nodes[id])!.fv?.[k] ?? 0;
const tr = (s: Scene, id: string, p: string) => s.anim!.tracks[id]?.[p] ?? [];

describe("F4 face keys", () => {
  it("Morph: drag up on the brows raises both, down drops; toward the nose = angry on each side; Eyes (look) = both irises; keys at the frame", () => {
    const { s, id } = make(), base = (p: string) => valNow(s, id, p);
    const up = morphVals(s, id, ["browL", "browR"], base, 0, -0.6);
    expect(up["rig.e.browL.Raise"]).toBeCloseTo(0.6); expect(up["rig.e.browR.Raise"]).toBeCloseTo(0.6); expect(up["rig.e.browL.Drop"]).toBe(0);
    const inw = morphVals(s, id, ["browL", "browR"], base, 0.5, 0);      // right: inward for the left brow, outward for the right one
    expect(inw["rig.e.browL.Angry"]).toBeCloseTo(0.5); expect(inw["rig.e.browR.Sad"]).toBeCloseTo(0.5);
    const look = morphVals(s, id, ["look"], base, -0.4, 0.3);
    expect(look["rig.e.irisL.Look Left"]).toBeCloseTo(0.4); expect(look["rig.e.irisR.Look Down"]).toBeCloseTo(0.3);
    const s1 = keyMany(s, id, 12, up); expect(tr(s1, id, "rig.e.browL.Raise").map((k) => k.f)).toEqual([0, 12]); expect(fv(s1, id, "browL.Raise")).toBeCloseTo(0.6);
    // a second drag starts from the keyed values: down 0.8 from 0.6 raise = 0.2 drop
    const dn = morphVals(s1, id, ["browL"], (p) => valNow(s1, id, p), 0, 0.8); expect(dn["rig.e.browL.Raise"]).toBe(0); expect(dn["rig.e.browL.Drop"]).toBeCloseTo(0.2);
  });
  it("head keys: Head Orientation turns (rig.hx / hy), Head Tilting turns the Head bone", () => {
    const { s, id } = make(), base = (p: string) => valNow(s, id, p), hb = headBoneOf(s, id)!;
    const t = headVals(s, id, "turn", base, 0.5, -0.4); expect(t["rig.hx"]).toBeCloseTo(0.8); expect(t["rig.hy"]).toBeCloseTo(0.64);
    const l = headVals(s, id, "tilt", base, 0.5, 0); expect(l["rig.r." + hb]).toBeCloseTo(15);
    const s1 = keyMany(s, id, 6, { ...t, ...l }); expect(rigOf(s1.nodes[id])!.hx).toBeCloseTo(0.8); expect(rigOf(s1.nodes[id])!.pose[hb]).toBeCloseTo(15);
  });
  it("Template × strength keys the whole expression (other sliders 0); Default Key neutralises Head, Face and Eye", () => {
    const { s, id } = make(), happy = TEMPLATE_STYLES.Comic.find((q) => q.name === "Happy")!;
    let s1 = keyMany(s, id, 0, { "rig.e.eyeL.Blink": 1 });
    s1 = applyTemplate(s1, id, 0, happy, 0.5);
    expect(fv(s1, id, "mouth.Smile Open")).toBeCloseTo(0.5); expect(fv(s1, id, "eyeL.Happy")).toBeCloseTo(0.4); expect(fv(s1, id, "eyeL.Blink")).toBe(0);
    expect(sliders(s1, id).length).toBeGreaterThan(40);
    s1 = keyMany(s1, id, 10, { "rig.hx": 1 }); s1 = defaultKey(s1, id, 10);
    expect(fv(s1, id, "mouth.Smile Open")).toBe(0); expect(rigOf(s1.nodes[id])!.hx).toBe(0); expect(tr(s1, id, "rig.hx").map((k) => k.f)).toEqual([0, 10]);
  });
  it("Transform / Deform at a frame: keyable (rig.k / rig.d), drawn on top of the expression, Mirror to the pair, Reset All", () => {
    const { s, id } = make(), m = N(s, "mouth").id, bl = N(s, "brow_l").id, br = N(s, "brow_r").id;
    let s1 = keyFrameXf(s, id, 5, m, { y: 4, sx: 0.2 }); s1 = applyRigs(s1);
    expect(rigKeyProps(rigOf(s1.nodes[id])!)).toContain(`rig.k.${m}.y`);
    expect(s1.nodes[m].t.y).toBeGreaterThan(s.nodes[m].t.y + 3); expect(s1.nodes[m].t.sx).toBeCloseTo(s.nodes[m].t.sx * 1.2, 2);
    s1 = keyFrameXf(s1, id, 5, bl, { x: 2, r: 10 }); s1 = mirrorFrame(s1, id, 5, "browL", "transform", false);
    expect(frameXf(s1, id, br)).toMatchObject({ x: -2, r: -10 });
    const mouthShape = (q: Scene) => JSON.stringify((q.nodes[(q.nodes[m] as { children: string[] }).children[0]] as ShapeNode).geom);
    const g0 = mouthShape(applyRigs(s)); let s2 = keyFrameDv(s, id, 5, m, Array.from({ length: 24 }, (_, i) => (i % 2 ? 0.3 : 0))); s2 = applyRigs(s2);
    expect(mouthShape(s2)).not.toBe(g0);
    s2 = applyRigs(resetAll(s2, id, 5, "both")); expect(mouthShape(s2)).toBe(g0);
    // keys between frames blend: at frame 0 nothing, at 5 the move (one key = held)
    const s3 = applyRigs(applyPose(keyFrameXf(keyFrameXf(s, id, 0, m, {}), id, 10, m, { y: 10 }), 5)); expect(frameXf(s3, id, m).y).toBeCloseTo(5);
  });
  it("Face Puppet: a preset's base + the mouse (head turn, eyes, brows, talk), every driven prop given; Blend adds onto old keys", () => {
    const { s, id } = make(), talk = PROFILES.Comic.find((q) => q.name === "Talk")!;
    const v = puppetVals(s, id, talk.feats, talk.w ?? {}, talk.base, { x: 0.5, y: 0.5, speed: 1, t: 0.125 });
    expect(v["rig.hx"]).toBeCloseTo(0.3); expect(v["rig.e.irisL.Look Right"]).toBeCloseTo(0.5); expect(v["rig.e.irisL.Look Left"]).toBe(0);
    expect(v["rig.e.browR.Raise"]).toBeCloseTo(0.3); expect(v["rig.e.mouth.Open"]).toBeGreaterThan(0.5); expect(v["rig.e.mouth.Smile"]).toBeCloseTo(0.25);
    const still = puppetVals(s, id, talk.feats, talk.w ?? {}, talk.base, { x: 0, y: 0, speed: 0, t: 1 }); expect(still["rig.e.mouth.Open"]).toBe(0);
    const s1 = keyMany(s, id, 3, { "rig.hx": 0.5 }); expect(blendVals(s1, id, 3, { "rig.hx": 0.7, "rig.e.mouth.Open": 0.4 })).toEqual({ "rig.hx": 1, "rig.e.mouth.Open": 0.4 });
  });
  it("a tool that writes its own keys (Head turn, Face Key Editor) is not shifted again when the edit is committed in Setup", () => {
    const { s, id } = make(), was = rigAuto.on;
    try { rigAuto.on = false;
      const a = keyMany(s, id, 30, { "rig.hx": 0.5 }), done = autoKey(s, a, 30);
      expect(tr(done, id, "rig.hx").find((k) => k.f === 30)?.v).toBeCloseTo(0.5);
      const b = keyMany(done, id, 30, { "rig.hx": 0.8 }), done2 = autoKey(done, b, 30);      // the same key dragged again
      expect(tr(done2, id, "rig.hx").find((k) => k.f === 30)?.v).toBeCloseTo(0.8);
    } finally { rigAuto.on = was; }
  });
});
