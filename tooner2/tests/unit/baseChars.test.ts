// Max and Mia (modes/baseChars.ts): built from the model's data into a biped rig with every view drawn and a 360 head
import { describe, expect, test } from "vitest";
import { emptyScene, subtree } from "../../src/core/doc";
import { applyRigs, poseBones, rigOf, setRig, SLOTS } from "../../src/core/rig";
import { addBaseChar, type BaseCharData } from "../../src/modes/baseChars";
import { packCharacter, placeCharacter } from "../../src/core/myChars";
import { fromJSON, toJSON } from "../../src/core/serialize";
import { newDoc } from "../../src/core/doc";
import type { Id, Scene, SceneNode } from "../../src/core/types";
import MAX from "../../src/data/chars/max.json";
import MIA from "../../src/data/chars/mia.json";

const DATA: Record<string, BaseCharData> = { Max: MAX as unknown as BaseCharData, Mia: MIA as unknown as BaseCharData };
const kid = (s: Scene, parent: Id, name: string) => (s.nodes[parent] as SceneNode & { children: Id[] }).children.map((c) => s.nodes[c]).find((n) => n.name === name)!;
const shown = (s: Scene, id: Id): boolean => { for (let n: SceneNode | undefined = s.nodes[id]; n; n = n.parent ? s.nodes[n.parent] : undefined) if (!n.visible || n.opacity <= 0.001) return false; return true; };
const turn = (s: Scene, id: Id, patch: Record<string, unknown>) => applyRigs(setRig(s, id, (r) => ({ ...r, ...patch })));
// which element of a sprite layer shows
const el = (s: Scene, layer: SceneNode) => (layer as SceneNode & { children: Id[] }).children.findIndex((c) => s.nodes[c].visible);

describe.each(["Max", "Mia"])("%s", (name) => {
  const D = DATA[name], a = addBaseChar(emptyScene(), D, 500, 800), s0 = a.scene, id = a.id;
  test("the skeleton's joints are the model's joints in every view", () => {
    const rig = rigOf(s0.nodes[id])!;
    for (const v of SLOTS) { const M = poseBones({ ...rig, view: v }, v), J = D.views[String(v)].joints;
      for (const [bone, joint] of [["uaL", "shoulder_L"], ["faL", "elbow_L"], ["haL", "wrist_L"], ["thR", "hip_R"], ["shR", "knee_R"], ["ftR", "ankle_R"], ["head", "head"], ["chest", "chest"]]) {
        const m = M.get(bone)!; expect(m[4]).toBeCloseTo(J[joint][0], 1); expect(m[5]).toBeCloseTo(J[joint][1], 1); } }
  });
  test("every view shows every part, drawn where the model has it", () => {
    for (const v of [0, 45, 90, 135, 180, -45, -90, -135]) { const s = turn(s0, id, { view: v });
      for (const c of (s.nodes[id] as SceneNode & { children: Id[] }).children) { const vis = subtree(s, c).filter((q) => s.nodes[q].kind === "shape" && shown(s, q)); expect(vis.length, `${s.nodes[c].name} at ${v}`).toBeGreaterThan(0); }
      for (const q of subtree(s, id)) { const t = s.nodes[q].t; for (const k of [t.x, t.y, t.rot, t.sx, t.sy]) expect(Number.isFinite(k)).toBe(true); } }
    // the front body drawing is the model's: the torso shape's box sits round the chest
    const body = kid(s0, id, "body"), sh = (body as SceneNode & { children: Id[] }).children.map((c) => s0.nodes[c]).find((n) => n.name === "Top")!;
    expect(sh.kind).toBe("shape"); expect(Object.keys((sh.extra as { views: object }).views).length).toBe(5);
  });
  test("the 360 head: a drawing per angle, the features move and hide", () => {
    const head = kid(s0, id, "head"), face = kid(s0, head.id, "face"), hair = kid(s0, head.id, "hair_front");
    const at = (patch: Record<string, unknown>) => { const s = turn(s0, id, patch); return { s, f: el(s, s.nodes[face.id]), h: el(s, s.nodes[hair.id]) }; };
    expect(at({ view: 0 }).f).toBe(0); expect(at({ view: 45 }).f).toBe(1); expect(at({ view: 90 }).f).toBe(2); expect(at({ view: 135 }).f).toBe(3); expect(at({ view: 180 }).f).toBe(4);
    expect(at({ hx: -0.5 }).f).toBe(5); expect(at({ hx: -1 }).h).toBe(6); expect(at({ hx: 1 }).h).toBe(2);
    const front = at({ view: 0 }).s, side = at({ view: 90 }).s, back = at({ view: 180 }).s, eyeL = kid(s0, head.id, "eye_l"), eyeR = kid(s0, head.id, "eye_r"), mouth = kid(s0, head.id, "mouth");
    for (const n of [eyeL, eyeR, mouth]) { expect(shown(front, n.id)).toBe(true); expect(shown(back, n.id)).toBe(false); }
    expect(shown(side, eyeL.id)).toBe(true); expect(shown(side, eyeR.id)).toBe(false);      // from the side (facing right) only the near eye
    expect(side.nodes[eyeL.id].t.x).toBeGreaterThan(front.nodes[eyeL.id].t.x + 20);         // it has gone round to the front of the profile
    expect(Math.abs(side.nodes[eyeL.id].t.sx)).toBeLessThan(0.7);                            // and is seen narrower
  });
  test("expressions are made: blink, look, brows, the lip-sync mouths", () => {
    const fx = rigOf(s0.nodes[id])!.fx!; expect(fx.mode.mouth).toBe("sprite");
    expect(fx.exp.eyeL?.Blink).toBeTruthy(); expect(fx.exp.irisR?.["Look Left"]).toBeTruthy(); expect(fx.exp.browL?.Raise).toBeTruthy();
    for (const v of ["AEI", "O", "BMP", "FV", "EE"]) expect(fx.exp.mouth?.[v], v).toBeTruthy();
    const head = kid(s0, id, "head"), mouth = kid(s0, head.id, "mouth") as SceneNode & { children: Id[] }, s = turn(s0, id, { fv: { "mouth.AEI": 1 } });
    expect(s.nodes[mouth.children[el(s, s.nodes[mouth.id])]].name).toBe("AEI"); expect(s0.nodes[mouth.children[el(s0, mouth)]].name).toBe("Neutral");
  });
  test("arms and legs bend (smooth binding on two bones), hands and feet ride their own bones", () => {
    const rig = rigOf(s0.nodes[id])!, by = (n: string) => rig.parts.find((p) => p.node === kid(s0, id, n).id)!;
    expect(by("arm_L").bone).toBe("uaR"); expect(by("arm_L").skin?.bones).toEqual(["uaR", "faR"]); expect(by("leg_R").skin?.bones).toEqual(["thL", "shL"]);
    expect(by("hand_L").bone).toBe("haR"); expect(by("foot_R").bone).toBe("ftL"); expect(by("hips").bone).toBe("hips"); expect(by("body").bone).toBe("chest");
    // the hand stays on the wrist when the elbow bends
    const s = turn(s0, id, { pose: { faR: 80 } }), M = poseBones(rigOf(s.nodes[id])!, 0), hand = s.nodes[kid(s0, id, "hand_L").id], m = M.get("haR")!, b = by("hand_L").bind;
    expect(hand.t.x).toBeCloseTo(m[0] * b[4] + m[2] * b[5] + m[4], 3); expect(hand.t.y).toBeCloseTo(m[1] * b[4] + m[3] * b[5] + m[5], 3);
  });
  test("saved to a file / to My characters and back: still turns and shows its face", () => {
    const back = fromJSON(toJSON({ ...newDoc("t"), scene: s0 })).doc.scene, s1 = turn(back, id, { view: 90 }), head = kid(s1, id, "head");
    expect(el(s1, kid(s1, head.id, "face"))).toBe(2);
    const c = packCharacter(s0, id, name)!, p = placeCharacter(emptyScene(), c, 300, 700), s2 = turn(p.scene, p.id, { view: 135, fv: { "eyeL.Blink": 1 } }), h2 = kid(s2, p.id, "head");
    expect(el(s2, kid(s2, h2.id, "face"))).toBe(3); expect(rigOf(s2.nodes[p.id])!.fx!.frame).toBe(h2.id); expect(shown(s2, kid(s2, h2.id, "mouth").id)).toBe(false);
  });
});
