// D3b Webcam face: tracker values -> channels (neutral, mirror, dead zone, smoothing) -> the character's sliders; Face Creator faces get look
// sliders and mouth drawings; blend on the next take; reduce keys; the profile read back; the tracker's version has no usage logging
// @ts-ignore (node modules: the app has no node types)
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { emptyScene } from "../../src/core/doc";
import { newAnim } from "../../src/core/anim";
import { rigOf } from "../../src/core/rig";
import { addBaseChar, loadBaseChar } from "../../src/modes/baseChars";
import { putFace } from "../../src/core/composer";
import { HUMAN_STARTS } from "../../src/core/faceCreator";
import { ensureFx, featureLayer, fxOf } from "../../src/core/faceSetup";
import { headBoneOf, showVals } from "../../src/core/faceKeys";
import { addFClip, clipFromFrames, clipVals } from "../../src/core/faceClips";
import { ensureMouths, mouthSwaps } from "../../src/core/faceMouths";
import { blendOver, chanOf, cleanSet, deadZone, defaultSet, ensureLook, faceVals, keyCount, neutralOf, newDrive, pickMouth, rawOf, reduceClip, step, WFEATS, type Chan, type Raw } from "../../src/core/faceTrack";
import type { Id, Scene, SceneNode } from "../../src/core/types";

const raw = (bs: Record<string, number> = {}, o: Partial<Raw> = {}): Raw => ({ yaw: 0, pitch: 0, roll: 0, bs, ...o });
const rest: Chan = chanOf(raw(), null, true), plain = () => ({ ...defaultSet(), smooth: 0, dead: 0 });
// a head matrix (column by column): turned yaw to the picture's right, then rolled
const mat = (yaw: number, roll: number) => { const a = (yaw * Math.PI) / 180, b = (roll * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b); return [cb * ca, sb * ca, -sa, 0, -sb, cb, 0, 0, cb * sa, sb * sa, ca, 0, 0, 0, -40, 1]; };
let mia: { s: Scene; id: Id }, fc: { s: Scene; id: Id };
beforeAll(async () => {
  const D = await loadBaseChar("mia"), s0 = { ...emptyScene(), anim: { ...newAnim(), frames: 48 } } as Scene, m = addBaseChar(s0, D, 960, 540); mia = { s: m.scene, id: m.id };
  const s1 = ensureFx(putFace(m.scene, m.id, { ...HUMAN_STARTS.find((q) => q.n === "Realistic woman")!.p }), m.id).scene; fc = { s: ensureMouths(ensureLook(s1, m.id), m.id), id: m.id };
}, 60000);

describe("D3b tracker values -> channels", () => {
  it("the head matrix gives turn and tilt; Mirror flips both sides, the nod stays", () => {
    const r = rawOf({}, mat(20, 0)); expect(r.yaw).toBeCloseTo(20); expect(r.pitch).toBeCloseTo(0); expect(rawOf({}, mat(0, 12)).roll).toBeCloseTo(12);
    expect(chanOf(r, null, false).turn).toBeCloseTo(20 / 30); expect(chanOf(r, null, true).turn).toBeCloseTo(-20 / 30);
    expect(chanOf(raw({}, { pitch: 15 }), null, true).nod).toBeCloseTo(0.5);
  });
  it("Mirror: your left eye closes the eye on the left of the picture; without it the one on the right; both eyes to your left = the same side", () => {
    const wink = raw({ eyeBlinkLeft: 0.7 }), look = raw({ eyeLookOutLeft: 0.6, eyeLookInRight: 0.6 });
    expect([chanOf(wink, null, true).blinkL, chanOf(wink, null, true).blinkR]).toEqual([1, 0]); expect([chanOf(wink, null, false).blinkL, chanOf(wink, null, false).blinkR]).toEqual([0, 1]);
    expect(chanOf(look, null, true).lookX).toBeLessThan(-0.5); expect(chanOf(look, null, false).lookX).toBeGreaterThan(0.5);
  });
  it("neutral: a resting face that already reads high gives nothing; more than it still counts", () => {
    const n = neutralOf([raw({ mouthPucker: 0.9, browInnerUp: 0.4 }, { yaw: 8 }), raw({ mouthPucker: 1, browInnerUp: 0.4 }, { yaw: 12 })])!; expect(n.yaw).toBe(10);
    const c = chanOf(raw({ mouthPucker: 0.95, browInnerUp: 0.4 }, { yaw: 10 }), n, false); expect([c.pucker, c.inn, c.turn]).toEqual([0, 0, 0]);
    expect(chanOf(raw({ browInnerUp: 0.8 }), n, false).inn).toBe(1); expect(neutralOf([])).toBeNull();
  });
  it("looking down is not a blink, and closing the eyes is not looking down", () => { const c = chanOf(raw({ eyeBlinkLeft: 0.25, eyeBlinkRight: 0.25, eyeLookDownLeft: 0.7, eyeLookDownRight: 0.7 }), null, true); expect(c.blinkL).toBeLessThan(0.1); expect(c.lookY).toBeLessThan(-0.9);
    const shut = chanOf(raw({ eyeBlinkLeft: 0.6, eyeBlinkRight: 0.6, eyeLookDownLeft: 0.7, eyeLookDownRight: 0.7 }), null, true); expect(shut.blinkL).toBeGreaterThan(0.85); expect(shut.lookY).toBeGreaterThan(-0.15); });
  it("dead zone: small = 0, the full value stays full; smoothing calms the shake, keeps a fast blink", () => {
    expect([deadZone(0.04, 0.05), deadZone(-0.05, 0.05), deadZone(1, 0.05), deadZone(-1, 0.05)]).toEqual([0, 0, 1, -1]);
    const shake = (smooth: number) => { const st = newDrive(), set = { ...plain(), smooth, mirror: false }, v: number[] = []; for (let i = 0; i < 60; i++) v.push(step(st, raw({}, { yaw: i % 2 ? 1 : -1 }), set, i / 30).turn); const t = v.slice(20); return Math.max(...t) - Math.min(...t); };
    expect(shake(0.6)).toBeLessThan(shake(0) * 0.45);
    const st = newDrive(), set = { ...plain(), smooth: 0.6 }; let top = 0; for (let i = 0; i < 30; i++) top = Math.max(top, step(st, raw(i >= 10 && i < 14 ? { eyeBlinkLeft: 0.8 } : {}), set, i / 30).blinkL); expect(top).toBeGreaterThan(0.85);
  });
});

describe("D3b channels -> the character", () => {
  it("only the features that are on give values; strength scales; the tilt follows the picture", () => {
    const hb = "rig.r." + headBoneOf(mia.s, mia.id), c = { ...rest, turn: 0.5, tilt: 0.5, upL: 0.5, upR: 0.5, inn: 0.5 }, set = plain();
    const a = faceVals(mia.s, mia.id, c, set, newDrive()), b = faceVals(mia.s, mia.id, c, { ...set, k: { ...set.k, turn: 2 } }, newDrive());
    expect(a["rig.hx"]).toBeGreaterThan(0.1); expect(b["rig.hx"]).toBeCloseTo(a["rig.hx"] * 2, 2); expect(a[hb]).toBeCloseTo(-15); expect(a["rig.e.browL.Raise"]).toBeCloseTo(0.5);
    const solo = faceVals(mia.s, mia.id, c, { ...set, on: { ...Object.fromEntries(WFEATS.map((f) => [f, false])), brows: true } as never }, newDrive());
    expect(Object.keys(solo).length).toBeGreaterThan(4); expect(Object.keys(solo).every((p) => p.startsWith("rig.e.brow"))).toBe(true);
  });
  it("a Sprite mouth picks one clear drawing and does not flicker round the switch", () => {
    const q = { jaw: 0, smile: 0, frown: 0, pucker: 0, wide: 0, press: 0, sneerL: 0, sneerR: 0 }, all = () => true;
    expect(pickMouth(q, "", all)).toBe(""); expect(pickMouth({ ...q, jaw: 0.8 }, "", all)).toBe("Open"); expect(pickMouth({ ...q, jaw: 0.6, smile: 0.8 }, "", all)).toBe("Smile Open"); expect(pickMouth({ ...q, jaw: 0.6, pucker: 0.8 }, "", all)).toBe("O"); expect(pickMouth({ ...q, smile: 0.8 }, "", all)).toBe("Smile");
    let m = "", n = 0; for (let i = 0; i < 40; i++) { const k = pickMouth({ ...q, smile: i % 2 ? 0.37 : 0.31 }, m, all); if (k !== m) n++; m = k; } expect(n).toBeLessThanOrEqual(1);
  });
  it("a Face Creator face: look sliders move the iris inside the eye, and the mouth really opens (drawings of the same face)", () => {
    const fx = fxOf(fc.s, fc.id)!; expect(Object.keys(fx.exp.irisL ?? {})).toContain("Look Left"); expect(mouthSwaps(fc.s, fc.id)).toBe(true);
    const M = featureLayer(fc.s, fc.id, "mouth")!.id, shown = (s: Scene) => (s.nodes[M] as SceneNode & { children: Id[] }).children.map((c) => s.nodes[c]).filter((n) => n.visible).map((n) => n.name);
    expect(shown(fc.s)).toEqual(["Neutral"]);
    const v = faceVals(fc.s, fc.id, { ...rest, jaw: 0.9 }, plain(), newDrive()); expect(v["rig.e.mouth.Open"]).toBe(1); expect(v["rig.e.mouth.Smile"]).toBe(0);
    expect(ensureMouths(fc.s, fc.id)).toBe(fc.s); expect(ensureLook(fc.s, fc.id)).toBe(fc.s);      // made once
    const s2 = showVals(fc.s, fc.id, { ...v, "rig.e.irisL.Look Left": 1 }); expect(rigOf(s2.nodes[fc.id])!.fv!["mouth.Open"]).toBe(1);
  });
});

describe("D3b recording + profile", () => {
  it("blend goes on top of the keys AND of an earlier take; capped", () => {
    const s = addFClip(mia.s, clipFromFrames(mia.id, "a", 0, Array.from({ length: 10 }, () => ({ "rig.hx": 0.3, "rig.e.mouth.Smile": 1.2 }))));
    const v = blendOver(s, mia.id, 5, { "rig.hx": 0.2, "rig.e.mouth.Smile": 0.9, "rig.hy": 0.1 }); expect(v["rig.hx"]).toBeCloseTo(0.5); expect(v["rig.e.mouth.Smile"]).toBe(1.5); expect(v["rig.hy"]).toBeCloseTo(0.1);
  });
  it("reduce keys: far fewer keys, the motion stays within the tolerance", () => {
    const c = clipFromFrames(mia.id, "a", 0, Array.from({ length: 72 }, (_, i) => ({ "rig.hx": 0.6 * Math.sin(i / 12) + 0.004 * Math.sin(i * 7) }))), r = reduceClip(c, 0.03); expect(keyCount(r)).toBeLessThan(keyCount(c) / 3);
    for (let f = 0; f < 72; f++) expect(Math.abs(clipVals([r], f, undefined)["rig.hx"] - clipVals([c], f, undefined)["rig.hx"])).toBeLessThan(0.035); expect(reduceClip(c, 0)).toBe(c);
  });
  it("a profile survives saving; a broken one gives the defaults", () => { const p = { ...defaultSet(), mirror: false, smooth: 0.7, neutral: raw({ jawOpen: 0.1 }) }; expect(cleanSet(JSON.parse(JSON.stringify(p)))).toEqual(p); expect(cleanSet({ k: { turn: "x" }, smooth: 9 }).k.turn).toBe(1); expect(cleanSet(null)).toEqual(defaultSet()); });
  it("nothing is sent: the bundled tracker has no logging address (newer MediaPipe versions do)", () => {
    for (const f of ["vision_bundle.mjs", "wasm/vision_wasm_internal.js", "wasm/vision_wasm_internal.wasm"]) expect(/https?:\/\/[\w.-]*(googleapis|gstatic|google-analytics)|odml\.pa|\/v1\/log|goo\.gle/.test(readFileSync("node_modules/@mediapipe/tasks-vision/" + f, "latin1")), f).toBe(false);
  });
});
