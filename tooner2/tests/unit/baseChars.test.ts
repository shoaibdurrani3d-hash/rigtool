// Max and Mia (modes/baseChars.ts): built from the model's data into a biped rig with every view drawn and a 360 head
import { describe, expect, test } from "vitest";
import { emptyScene, subtree } from "../../src/core/doc";
import { applyRigs, poseBones, rigOf, setRig, SLOTS } from "../../src/core/rig";
import { addBaseChar, type BaseCharData } from "../../src/modes/baseChars";
import { spriteSetOf, type Sprite } from "../../src/core/sprites";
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
  test("every view shows every part; the drawings MORPH between views (same points), never swap", () => {
    for (const v of [0, 45, 90, 135, 180, -45, -90, -135, 22, 113]) { const s = turn(s0, id, { view: v });
      for (const c of (s.nodes[id] as SceneNode & { children: Id[] }).children) { const vis = subtree(s, c).filter((q) => s.nodes[q].kind === "shape" && shown(s, q)); expect(vis.length, `${s.nodes[c].name} at ${v}`).toBeGreaterThan(0); }
      for (const q of subtree(s, id)) { const t = s.nodes[q].t; for (const k of [t.x, t.y, t.rot, t.sx, t.sy]) expect(Number.isFinite(k)).toBe(true); } }
    const body = kid(s0, id, "body"), top = (body as SceneNode & { children: Id[] }).children.map((c) => s0.nodes[c]).find((n) => n.name === "Top")!;
    const views = (top.extra as { views: Record<string, { d: string }> }).views; expect(Object.keys(views).length).toBe(5);
    const nodes = (d: string) => (d.match(/C /g) ?? []).length; expect(new Set(Object.values(views).map((g) => nodes(g.d))).size).toBe(1);      // the same points in every view
    const d0 = (turn(s0, id, { view: 0 }).nodes[top.id] as { geom: { d: string } }).geom.d, d45 = (turn(s0, id, { view: 45 }).nodes[top.id] as { geom: { d: string } }).geom.d, d20 = (turn(s0, id, { view: 20 }).nodes[top.id] as { geom: { d: string } }).geom.d;
    expect(d20).not.toBe(d0); expect(d20).not.toBe(d45); expect(nodes(d20)).toBe(nodes(d0));      // an in-between, not a swap
  });
  test("the head: skull and hair follow the head's own turn (morphing), features move and hide", () => {
    const head = kid(s0, id, "head"), face = kid(s0, head.id, "face") as SceneNode & { children: Id[] }, skull = face.children[0];
    const d = (patch: Record<string, unknown>) => { const s = turn(s0, id, patch); return { s, g: (s.nodes[skull] as { geom: { d: string } }).geom.d }; };
    const f0 = d({}).g, h05 = d({ hx: 0.5 }).g, h025 = d({ hx: 0.25 }).g, hm05 = d({ hx: -0.5 }).g, v45 = d({ view: 45 }).g;
    expect(h05).toBe(v45); expect(h025).not.toBe(f0); expect(h025).not.toBe(h05); expect(hm05).not.toBe(h05);      // head alone turned = the body view's drawing; in-between; left = mirrored
    const front = d({ view: 0 }).s, side = d({ view: 90 }).s, back = d({ view: 180 }).s, eyeL = kid(s0, head.id, "eye_l"), eyeR = kid(s0, head.id, "eye_r"), mouth = kid(s0, head.id, "mouth");
    for (const n of [eyeL, eyeR, mouth]) { expect(shown(front, n.id)).toBe(true); expect(shown(back, n.id)).toBe(false); }
    expect(shown(side, eyeL.id)).toBe(true); expect(shown(side, eyeR.id)).toBe(false);
    expect(side.nodes[eyeL.id].t.x).toBeGreaterThan(front.nodes[eyeL.id].t.x + 20);
    expect(Math.abs(side.nodes[eyeL.id].t.sx)).toBeLessThan(0.7);
  });
  test("the new hands (28 drawings, own skin colour) and toe bones", () => {
    const rig = rigOf(s0.nodes[id])!, hands = rig.parts.filter((p) => /^ha/.test(p.bone)).map((p) => p.node);
    expect(hands.length).toBe(2);
    if (D.boneHands === false) for (const h of hands) { expect(rig.bh?.[h]).toBeUndefined(); expect((s0.nodes[h] as SceneNode & { children: Id[] }).children.length).toBeGreaterThan(0); }      // its own drawn hands
    else for (const h of hands) { const L = spriteSetOf(s0.nodes[h])!.list as { own: Sprite }[]; expect(rig.bh?.[h]).toBeUndefined(); expect(L.length).toBe(28); expect(rig.sprite?.[h]).toBe(1); for (const q of L) expect((q.own.items[0].fill as { color: string }).color).toBe(D.parts.hand_L[0].f); }
    expect(rig.bones.filter((b) => /^toe/.test(b.id)).length).toBe(2);
  });
  test("a shin pointing at the camera: its foot is drawn over the leg (back view, kicked back)", () => {
    const leg = kid(s0, id, "leg_L").id, foot = kid(s0, id, "foot_L").id, s = turn(s0, id, { view: 180, fw: { thR: -20, shR: -110 } }), ks = (s.nodes[id] as SceneNode & { children: Id[] }).children;
    expect(ks.indexOf(foot)).toBeGreaterThan(ks.indexOf(leg));
    const st = turn(s0, id, { view: 180 }), k2 = (st.nodes[id] as SceneNode & { children: Id[] }).children; expect(k2.indexOf(foot)).toBeLessThan(k2.indexOf(leg));      // standing: behind it, as drawn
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
    const skullD = (s: Scene, cid: Id) => { const h = kid(s, cid, "head"), f = kid(s, h.id, "face") as SceneNode & { children: Id[] }; return (s.nodes[f.children[0]] as { geom: { d: string } }).geom.d; };
    const ref90 = skullD(turn(s0, id, { view: 90 }), id), back = fromJSON(toJSON({ ...newDoc("t"), scene: s0 })).doc.scene, s1 = turn(back, id, { view: 90 });
    expect(skullD(s1, id)).toBe(ref90);
    const c = packCharacter(s0, id, name)!, p = placeCharacter(emptyScene(), c, 300, 700), s2 = turn(p.scene, p.id, { view: 135, fv: { "eyeL.Blink": 1 } }), h2 = kid(s2, p.id, "head");
    expect(skullD(s2, p.id)).toBe(skullD(turn(s0, id, { view: 135 }), id)); expect(rigOf(s2.nodes[p.id])!.fx!.frame).toBe(h2.id); expect(shown(s2, kid(s2, h2.id, "mouth").id)).toBe(false);
  });
});
