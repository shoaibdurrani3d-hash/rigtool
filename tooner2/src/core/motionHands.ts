// ✋ The hands of a 3D motion: a fist in a punch or a run, a pointing hand where it points, an open one where it waves (Cartoon Animator
// switches the hand drawing with a sprite key). The motion brings the keys in its clip; a hand picked by you (its own key) always wins.
import type { Id, Scene } from "./types";
import { poseNode, setKey } from "./anim";
import { boneAngle, counterparts, poseBones, rigOf, viewRig, viewSide } from "./rig";
import { boneMap } from "./boneMap";
import { spriteOf, spriteSetOf } from "./sprites";

/** what one hand does: one gesture, or [part of the motion 0..1, gesture] in turn */
type G = string | [number, string][];
const both = (g: G) => ({ R: g, L: g }), one = (R: G, L: G) => ({ R, L });
const FIST = both("Fist"), OPEN = both("Open"), FLAT = both("Flat"), HOLD = both("Hold");
const HANDS_OF: Record<string, { R: G; L: G }> = {
  ...Object.fromEntries("run dash sprint jog ninjarunanim chasedrun march angrystomp fightidle punch kick attack block dodge superland flyingkickanim swordcombo superjump superflightanim powerupanim boxfront lungereps liftreps flexloop fistpumpanim celebrate victoryanim skianim cyclinganim rows proudwalk swagger climb situps".split(" ").map((k) => [k, FIST])),
  ...Object.fromEntries("clap jacks welcome shrug dunnoshake t3_shrug t3_hug t3_clap despair hulaanim t3_disco panicrun panicloop jump leap freefall comicfallanim fallback happybounce excitedbounce skip".split(" ").map((k) => [k, OPEN])),
  ...Object.fromEntries("pushups crawl swimanim burpee sunsalute robotwalk bow t3_bow".split(" ").map((k) => [k, FLAT])),
  ...Object.fromEntries("carrywalk kayakanim golfswing batswing sweep digging paintroller liftheavy push".split(" ").map((k) => [k, HOLD])),
  wave: one("Palm spread", "Relaxed"), walkwave: one("Palm spread", "Relaxed"), runwave: one("Palm spread", "Fist"), pointexplain: one("Point", "Relaxed"), t3_pointcam: one("Point", "Fist"), dramapointanim: one("Point", "Fist"), scheming: both("Elegant"), stopgesture: one("Stop", "Relaxed"), thumbsuppop: one([[0, "Relaxed"], [0.3, "Thumb up"]], "Fist"), peacepop: one("Two", "Relaxed"), shh: one("One", "Relaxed"), counting: one([[0, "One"], [0.33, "Two"], [0.66, "Three"]], "Relaxed"),
  raisehandeager: one("Palm", "Relaxed"), saluteanim: one("Flat", "Fist"), facepalmanim: one("Flat", "Relaxed"), handshakeloop: one("Side, flat", "Relaxed"), beckon: one([[0, "Palm"], [0.5, "Half closed"]], "Relaxed"), phonetalk: one("Phone", "Relaxed"), walkphone: one("Phone", "Relaxed"), walktext: one("Hold", "Relaxed"), phonescroll: one("Point", "Hold"), walkcoffee: one("Hold", "Relaxed"), walkread: both("Hold"), drinkcup: one("Hold", "Relaxed"), eatingloop: one("Pinch", "Relaxed"), stirpot: one("Hold", "Hold"), knocking: one("Fist", "Relaxed"), hammering: one("Hold", "Hold"), checkwatch: one("Relaxed", "Fist"), typing: both("Half closed"), canewalk: one("Hold", "Relaxed"), zombiewalk: both("Grab"), tremble: both("Half closed"), energyblast: both("Palm"), handsigns: both([[0, "Two"], [0.33, "Flat"], [0.66, "Horns"]]), villainlaugh: both("Grab"), dribble: one("Spread", "Relaxed"), jumpshot: one("Spread", "Open"), pitch: one([[0, "Grab"], [0.55, "Open"]], "Fist"), kickball: both("Half closed"), tennisswing: one("Hold", "Open"), tennisserveanim: one("Hold", [[0, "Grab"], [0.4, "Open"]]), archeryanim: one([[0, "Pinch"], [0.7, "Open"]], "Hold"), fencelungeanim: one("Hold", "Open"), skatepush: both("Open"), pickup: one([[0, "Open"], [0.5, "Hold"]], "Relaxed"), putdown: one([[0, "Hold"], [0.5, "Open"]], "Relaxed"), t3_reach: one([[0, "Relaxed"], [0.4, "Open"]], "Relaxed"), scratch: one("Half closed", "Relaxed"), think: one("Half closed", "Relaxed"), t3_think: one("Half closed", "Relaxed"), crying: both("Fist"), hit: both("Open"), trip: both("Open"), attack: FIST,
};
/** the sprite keys of a motion on this character (its own drawings by their names; a hand without that drawing stays as it is) */
export function motionHands(s: Scene, char: Id, motion: string, from: number, to: number, loops: number, flip: boolean): Scene {
  const H = HANDS_OF[motion] ?? both("Relaxed"), r = rigOf(s.nodes[char]); if (!r) return s; const bm = boneMap(r);
  for (const side of ["R", "L"] as const) {
    const bone = side === "R" ? bm.haR : bm.haL, part = bone ? r.parts.find((q) => q.bone === bone)?.node : undefined, list = part ? spriteSetOf(s.nodes[part])?.list ?? [] : []; if (!part || !list.length || r.bh?.[part] || r.sprite?.[part]) continue;      // (a hand you gave it stays)
    const g = H[flip ? (side === "R" ? "L" : "R") : side], steps: [number, string][] = typeof g === "string" ? [[0, g]] : g, idx = (n: string) => (n === "Relaxed" ? 0 : list.findIndex((q) => spriteOf(q)?.name === n) + 1); if (steps.some(([, n]) => n !== "Relaxed" && !idx(n))) continue;      // Relaxed = its own drawing, one for every angle
    const n = typeof g === "string" ? 1 : loops, len = (to - from) / Math.max(1, n); for (let k = 0; k < n; k++) for (const [t, name] of steps) s = setKey(s, char, "rig.p." + part, Math.round(from + len * (k + t)), idx(name));
    if (steps.some(([, q]) => q === "Thumb up")) s = thumbUp(s, char, part, bone!, Math.round(from + len * 0.3), Math.round(from + len * 0.62));
  }
  return s;
}
/** a thumb up points up: the hand is flipped and turned at the wrist by how the forearm lies when it stops (drawn along the arm, the thumb would point sideways or down) */
function thumbUp(s: Scene, char: Id, part: Id, bone: string, f0: number, f1: number): Scene {
  const r = rigOf(poseNode(s, s.nodes[char], f1)); if (!r) return s; const { a, mirror } = viewSide(r.view), m = poseBones(viewRig(r), a).get(mirror ? counterparts(r).get(bone) ?? bone : bone); if (!m) return s;
  let d = (boneAngle(m) * Math.PI) / 180; if (mirror) d = Math.PI - d; const flip = Math.cos(d) < -0.02, th = d + (flip ? 1 : -1) * (Math.PI / 2); let turn = ((-Math.PI / 2 - th) * 180) / Math.PI; turn = ((turn % 360) + 540) % 360 - 180;
  if (flip) s = setKey(setKey(s, char, "rig.x." + part, Math.max(0, f0 - 1), 0), char, "rig.x." + part, f0, 1);
  return setKey(setKey(s, char, `rig.t.${part}.r`, f0, 0), char, `rig.t.${part}.r`, f1, Math.round(mirror ? -turn : turn));
}
