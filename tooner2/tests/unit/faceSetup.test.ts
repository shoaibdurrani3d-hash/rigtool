// F3: Facial Animation Setup - expressions per feature (12-point box deform, transform, element), made defaults, Sprite / Smooth Mode,
// strength / flip / mirror / reset / clear, keyable strengths that blend, riding the 360 head turn
import { describe, expect, it } from "vitest";
import { emptyScene } from "../../src/core/doc";
import { applyPose, newAnim, setKey } from "../../src/core/anim";
import { applyRigs, rigKeyProps, rigOf } from "../../src/core/rig";
import { autoAttachByNames } from "../../src/core/charImport";
import { importCharacter } from "../../src/modes/character";
import { clearExp, ensureFx, expand12, expList, featureLayer, flipExp, fxOf, getExp, mirrorExp, REST12, resetExp, setExpLayer, setMode, showExp, strength, targetsOf } from "../../src/core/faceSetup";
import { quickSetup, setHeadTurn } from "../../src/core/head360Edit";
import type { Scene, ShapeNode } from "../../src/core/types";

const SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 400">
  <g id="head"><g id="face"><circle cx="100" cy="50" r="40"/></g>
    <g id="eye_l"><g id="white_l"><ellipse cx="85" cy="45" rx="7" ry="5"/></g><g id="lid_l"><rect x="78" y="40" width="14" height="3"/></g></g><g id="eye_r"><ellipse cx="115" cy="45" rx="7" ry="5"/></g>
    <g id="iris_l"><circle cx="85" cy="45" r="2"/></g><g id="iris_r"><circle cx="115" cy="45" r="2"/></g>
    <g id="brow_l"><rect x="78" y="34" width="14" height="3"/></g><g id="brow_r"><rect x="108" y="34" width="14" height="3"/></g>
    <g id="nose"><circle cx="100" cy="55" r="3"/></g><g id="mouth"><g id="AEI"><ellipse cx="100" cy="70" rx="9" ry="5"/></g><g id="BMP"><rect x="90" y="69" width="20" height="2"/></g></g></g>
  <g id="torso"><rect x="70" y="100" width="60" height="120"/></g><g id="leg_l"><rect x="72" y="220" width="20" height="170"/></g><g id="leg_r"><rect x="108" y="220" width="20" height="170"/></g></svg>`;
const make = () => { const r = importCharacter({ ...emptyScene(), anim: { ...newAnim(), frames: 24 } } as Scene, SVG, "biped"); const s = autoAttachByNames(r.scene, r.id!).scene; return { s: applyRigs(s), id: r.id! }; };
const N = (s: Scene, nm: string) => Object.values(s.nodes).find((n) => n.name === nm)!;
const geoms = (s: Scene, id: string): string => { const n = s.nodes[id]; return n.kind === "shape" ? JSON.stringify((n as ShapeNode).geom) : n.kind === "group" ? n.children.map((c) => geoms(s, c)).join("|") : ""; };

describe("F3 facial animation setup", () => {
  it("the 12-point box: its border handles drive a 4×4 lattice (inner handles follow)", () => {
    const dv = REST12.flatMap(([, v]) => [0, (1 - v) * 0.6]), g = expand12(dv);
    expect(g[2 * 5 + 1]).toBeCloseTo(0.4); expect(g[2 * 0 + 1]).toBeCloseTo(0.6); expect(g[2 * 15 + 1]).toBeCloseTo(0);
  });
  it("features found, lists like Cartoon Animator (eye 18 / 12, mouth 23 / 11), Sprite Mode when the layer has elements", () => {
    const { s, id } = make(), e = ensureFx(s, id); expect(e.ok).toBe(true); const fx = fxOf(e.scene, id)!;
    expect(featureLayer(s, id, "irisR")!.name).toBe("iris_r"); expect(featureLayer(s, id, "browL")!.name).toBe("brow_l");
    expect(fx.mode).toEqual({ eye: "sprite", mouth: "sprite" });      // eye_l and mouth hold several drawings
    expect(expList(fx, "eyeL").length).toBe(18); expect(expList(fx, "mouth").length).toBe(23);
    const sm = fxOf(setMode(setMode(e.scene, id, "eye", "smooth"), id, "mouth", "smooth"), id)!; expect(expList(sm, "eyeL").length).toBe(12); expect(expList(sm, "mouth").length).toBe(11);
    expect(targetsOf(e.scene, id, sm, "eyeL").length).toBe(3);      // Smooth Mode: the eye + the layers under it
    expect(getExp(fx, "mouth", "BMP").layers[N(s, "mouth").id].spr).toBe(1);      // an element named like the mouth shape
    expect(rigKeyProps(rigOf(e.scene.nodes[id])!)).toContain("rig.e.eyeL.Blink");
  });
  it("a made Blink closes the eye at strength 1, half at 0.5, the drawing comes back at 0; a brow Raise moves it up", () => {
    const { s, id } = make(), s1 = ensureFx(s, id).scene, eye = N(s, "eye_r").id, brow = N(s, "brow_l").id, g0 = geoms(s1, eye), b0 = s1.nodes[brow].t.y;
    let t = applyRigs(showExp(s1, id, "eyeR", "Blink", 1)); const g1 = geoms(t, eye); expect(g1).not.toBe(g0);
    t = applyRigs(showExp(t, id, "eyeR", "Blink", 0.5)); expect(geoms(t, eye)).not.toBe(g1);
    t = applyRigs(showExp(t, id, null, null)); expect(geoms(t, eye)).toBe(g0);
    t = applyRigs(showExp(t, id, "browL", "Raise", 1)); expect(t.nodes[brow].t.y).toBeLessThan(b0);
  });
  it("strength, flip, mirror to the other side, reset, clear", () => {
    const { s, id } = make(), s1 = ensureFx(s, id).scene, eyeR = N(s, "eye_r").id, brL = N(s, "brow_l").id, brR = N(s, "brow_r").id;
    const d0 = getExp(fxOf(s1, id)!, "eyeR", "Sad").layers[eyeR].dv!;
    let s2 = strength(s1, id, "eyeR", "Sad", 1.2); expect(getExp(fxOf(s2, id)!, "eyeR", "Sad").layers[eyeR].dv![1]).toBeCloseTo(d0[1] * 1.2);
    s2 = flipExp(s2, id, "eyeR", "Sad", eyeR); const fl = getExp(fxOf(s2, id)!, "eyeR", "Sad").layers[eyeR].dv!; expect(fl[1]).toBeCloseTo(d0[2 * 3 + 1] * 1.2);
    s2 = setExpLayer(s2, id, "browL", "Raise", brL, { xf: { y: -9, r: 5 } }); s2 = mirrorExp(s2, id, "browL", "Raise");
    expect(getExp(fxOf(s2, id)!, "browR", "Raise").layers[brR].xf).toEqual({ y: -9, r: -5 });
    s2 = clearExp(s2, id, "eyeR", "Sad"); expect(getExp(fxOf(s2, id)!, "eyeR", "Sad").layers).toEqual({});
    s2 = resetExp(s2, id, "eyeR", "Sad"); expect(getExp(fxOf(s2, id)!, "eyeR", "Sad").layers[eyeR].dv![1]).toBeCloseTo(d0[1]);
  });
  it("keyed strengths animate; an expression rides the 360 turn; the mouth's element switches with BMP", () => {
    const { s, id } = make(); let s1 = ensureFx(quickSetup(s, id), id).scene; const eye = N(s, "eye_r").id, mouth = N(s, "mouth"), [aei, bmp] = (mouth as { children: string[] }).children;
    s1 = setKey(setKey(s1, id, "rig.e.eyeR.Blink", 0, 0), id, "rig.e.eyeR.Blink", 10, 1);
    expect(rigOf(applyPose(s1, 5).nodes[id])!.fv!["eyeR.Blink"]).toBeCloseTo(0.5, 1);
    const turned = applyRigs(setHeadTurn(applyPose(s1, 10), id, 1, 0)), front = applyRigs(setHeadTurn(applyPose(s1, 10), id, 0, 0));
    const plain = applyRigs(setHeadTurn(applyPose(s1, 0), id, 1, 0));      // turned, not blinking
    expect(geoms(turned, eye)).toBe(geoms(front, eye)); expect(geoms(turned, eye)).not.toBe(geoms(plain, eye)); expect(turned.nodes[eye].t.x).not.toBe(front.nodes[eye].t.x);
    const m = applyRigs(showExp(s1, id, "mouth", "BMP", 1)); expect(m.nodes[bmp].visible).toBe(true); expect(m.nodes[aei].visible).toBe(false);
  });
});
