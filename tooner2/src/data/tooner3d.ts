// 3D-L: our own 3D motion library ("made by me for our biped, no Mixamo" - ANIMATION_2D_3D_PLAN.md 3D-L). Motions the 2D library
// cannot hold: the body turning (yaw), going toward / away from the camera (made for a camera: cam), limbs in different planes
// (kneeling on one knee, sitting cross-legged, pointing at the camera, hugging, clapping in front). Same key format as the library
// (core/motionLib.ts SRPose: v = drawn from the side "s" (facing right; forward = negative arm / leg angles, a spine leaning forward = +)
// or the front "f" (the right arm outward = +, the left outward = -); d3 = the missing depth per bone (core/lib3d.ts: side-drawn x =
// sideways, the character's right -x; front-drawn z = forward), on top of the automatic rules), plus yaw (deg, + = turned to its left)
// and go ([forward, sideways], leg = 150). They play on any biped (core/boneMap.ts) and were checked from 5 angles (0, 45, 90, 135, 180).
import type { LibAnim, SRPose } from "../core/motionLib";

const CAT = { turn: "3D Turns", walk: "3D Walks", sit: "3D Sit & Kneel", dance: "3D Dance", gest: "3D Gestures" };
const ST: SRPose = { v: "s", s: 2, a: [4, -10, -4, -10], l: [0, 0, 0, 0] };      // standing, arms relaxed
const at = (p: SRPose, o: Partial<SRPose>): SRPose => ({ ...p, ...o });
// the walk cycle (as the library's "walk"), going forward 2 steps a cycle
const WALK: [number, SRPose][] = [
  [0, { v: "s", s: 4, a: [22, -12, -20, -28], l: [-26, 6, 22, 8], f: [-12, 10] }], [3, { v: "s", s: 5, a: [15, -15, -14, -25], l: [-15, 22, 15, 25], f: [0, 30] }],
  [6, { v: "s", s: 4, a: [0, -15, 2, -18], l: [2, 4, -14, 55], f: [0, 15] }], [9, { v: "s", s: 5, a: [-14, -25, 15, -15], l: [15, 25, -15, 22], f: [30, 0] }],
  [12, { v: "s", s: 4, a: [-20, -28, 22, -12], l: [22, 8, -26, 6], f: [10, -12] }], [15, { v: "s", s: 5, a: [-14, -25, 15, -15], l: [15, 25, -15, 22], f: [30, 0] }],
  [18, { v: "s", s: 4, a: [2, -18, 0, -15], l: [-14, 55, 2, 4], f: [15, 0] }], [21, { v: "s", s: 5, a: [15, -15, -14, -25], l: [-15, 22, 15, 25], f: [0, 30] }],
  [24, { v: "s", s: 4, a: [22, -12, -20, -28], l: [-26, 6, 22, 8], f: [-12, 10] }],
];
const turn = (id: string, n: string, deg: number, len: number): LibAnim => {
  const s = Math.sign(deg), q = (k: number) => Math.round(deg * k);
  return { id, n, cat: CAT.turn, len, loop: false, keys: [
    [0, at(ST, { yaw: 0 })],
    [Math.round(len * 0.25), at(ST, { s: 4, l: s > 0 ? [0, 0, -28, 45] : [-28, 45, 0, 0], a: [10, -20, -10, -20], yaw: q(0.3) })],      // the step: the foot on the turning side lifts first
    [Math.round(len * 0.5), at(ST, { s: 3, a: [6, -14, -6, -14], yaw: q(0.6) })],
    [Math.round(len * 0.75), at(ST, { s: 4, l: s > 0 ? [-28, 45, 0, 0] : [0, 0, -28, 45], a: [10, -20, -10, -20], yaw: q(0.9) })],
    [len, at(ST, { yaw: deg })],
  ] };
};
const KNEEL: SRPose = { hk: "R", hko: 1, v: "s", s: 3, a: [-10, -25, 6, -12], l: [-88, 92, 0, 97], f: [0, 70], d3: { k: "x", v: { thR: -0.05, shR: -0.03, thL: 0.03, shL: 0.03 } } };      // the right foot forward, the left knee on the floor
const SIT_X: SRPose = { v: "f", s: 0, a: [18, -30, -18, 30], l: [72, -150, -72, 150], d3: { k: "z", v: { thR: 0.55, thL: 0.55, shR: 0.12, shL: 0.12, faR: 0.9, faL: 0.9, haR: 0.9, haL: 0.9 } } };      // cross-legged on the floor: thighs out + forward, shins crossed in front
export const TOONER3D: LibAnim[] = [
  // ---- turns: the body turns where it stands (Turn With Projection carries the view) ----
  turn("t3_turn180", "Turn Around (180°)", 180, 24),
  turn("t3_turnL90", "Turn Left (90°)", 90, 18),
  turn("t3_turnR90", "Turn Right (90°)", -90, 18),
  { id: "t3_spin", n: "Spin (360°)", cat: CAT.turn, len: 24, loop: false, keys: [
    [0, at(ST, { yaw: 0 })], [4, at(ST, { s: 0, a: [-30, -100, 30, -100], l: [0, 0, -40, 70], d3: { k: "x", v: { faR: 0.3, faL: -0.3, haR: 0.3, haL: -0.3 } }, yaw: 20 })],
    [8, at(ST, { s: 0, a: [-30, -100, 30, -100], l: [0, 0, -40, 70], d3: { k: "x", v: { faR: 0.3, faL: -0.3, haR: 0.3, haL: -0.3 } }, yaw: 110 })],
    [12, at(ST, { s: 0, a: [-30, -100, 30, -100], l: [0, 0, -40, 70], d3: { k: "x", v: { faR: 0.3, faL: -0.3, haR: 0.3, haL: -0.3 } }, yaw: 200 })],
    [16, at(ST, { s: 0, a: [-30, -100, 30, -100], l: [0, 0, -40, 70], d3: { k: "x", v: { faR: 0.3, faL: -0.3, haR: 0.3, haL: -0.3 } }, yaw: 290 })],
    [20, at(ST, { s: 2, a: [0, -40, 0, -40], l: [0, 0, -15, 25], yaw: 350 })], [24, at(ST, { yaw: 360 })] ] },
  { id: "t3_look", n: "Look Around", cat: CAT.turn, len: 48, loop: true, keys: [
    [0, at(ST, { yaw: 0 })], [12, at(ST, { h: -6, yaw: 35 })], [24, at(ST, { yaw: 0 })], [36, at(ST, { h: -6, yaw: -35 })], [48, at(ST, { yaw: 0 })] ] },
  // ---- walks made for a camera (the projection is set for you; Z on: nearer = bigger) ----
  { id: "t3_walkto", n: "Walk Toward Camera", cat: CAT.walk, len: 24, loop: true, travel: { steps: 2, key: 0 }, cam: 0, z: true, keys: WALK },
  { id: "t3_walkaway", n: "Walk Away from Camera", cat: CAT.walk, len: 24, loop: true, travel: { steps: 2, key: 0 }, cam: 180, z: true, keys: WALK },
  { id: "t3_walkdiag", n: "Walk Diagonal (3/4)", cat: CAT.walk, len: 24, loop: true, travel: { steps: 2, key: 0 }, cam: 45, z: true, keys: WALK },
  { id: "t3_walkcircle", n: "Walk in a Circle", cat: CAT.walk, len: 96, loop: true, keys: [0, 1, 2, 3].flatMap((c) => WALK.filter(([f]) => c === 3 || f < 24).map(([f, p]) => { const t = c * 24 + f, a = (t / 96) * 2 * Math.PI, R = 160; return [t, { ...p, yaw: (t / 96) * 360, go: [Math.round(R * Math.sin(a)), Math.round(R * (1 - Math.cos(a)))] }] as [number, SRPose]; })) },
  // ---- sit & kneel ----
  { id: "t3_kneeldown", n: "Kneel Down (one knee)", cat: CAT.sit, len: 24, loop: false, keys: [
    [0, ST], [10, { v: "s", s: 8, a: [-14, -20, 10, -14], l: [-60, 50, 20, 30], d3: { k: "x", v: { thR: -0.03, thL: 0.01 } } }], [24, KNEEL] ] },
  { id: "t3_kneelup", n: "Stand Up from Kneel", cat: CAT.sit, len: 24, loop: false, keys: [
    [0, KNEEL], [12, { v: "s", s: 10, a: [-14, -20, 10, -14], l: [-60, 50, 20, 30], d3: { k: "x", v: { thR: -0.03, thL: 0.01 } } }], [24, ST] ] },
  { id: "t3_kneelidle", n: "Kneeling Idle", cat: CAT.sit, len: 48, loop: true, keys: [[0, KNEEL], [24, at(KNEEL, { s: 6, h: 4 })], [48, KNEEL]] },
  { id: "t3_sitcross", n: "Sit Cross-Legged", cat: CAT.sit, len: 48, loop: true, keys: [[0, SIT_X], [24, at(SIT_X, { s: 3, h: 3 })], [48, SIT_X]] },
  { id: "t3_sitchair", n: "Sit on a Chair (idle)", cat: CAT.sit, len: 48, loop: true, keys: [
    [0, { hk: "RL", v: "s", s: 0, a: [-5, -55, 0, -60], l: [-90, 90, -90, 90], d3: { k: "x", v: { uaR: 0.06, faR: 0.3, uaL: -0.06, faL: -0.3, thR: -0.11, shR: -0.03, thL: 0.11, shL: 0.03 } } }], [24, { hk: "RL", v: "s", s: 3, h: 3, a: [-5, -58, 0, -62], l: [-90, 90, -90, 90], d3: { k: "x", v: { uaR: 0.06, faR: 0.3, uaL: -0.06, faL: -0.3, thR: -0.11, shR: -0.03, thL: 0.11, shL: 0.03 } } }], [48, { hk: "RL", v: "s", s: 0, a: [-5, -55, 0, -60], l: [-90, 90, -90, 90], d3: { k: "x", v: { uaR: 0.06, faR: 0.3, uaL: -0.06, faL: -0.3, thR: -0.11, shR: -0.03, thL: 0.11, shL: 0.03 } } }] ] },
  // ---- dance ----
  { id: "t3_bounce", n: "Dance Bounce", cat: CAT.dance, len: 24, loop: true, keys: [
    [0, { v: "f", s: 0, a: [40, -60, -40, 60], l: [6, 0, -6, 0], yaw: -15 }], [6, { v: "f", s: 4, a: [120, -30, -40, 70], l: [12, -30, -6, 0], d3: { k: "z", v: { thR: 0.5 } }, yaw: 0 }],
    [12, { v: "f", s: 0, a: [40, -60, -40, 60], l: [6, 0, -6, 0], yaw: 15 }], [18, { v: "f", s: -4, a: [40, -70, -120, 30], l: [6, 0, -12, 30], d3: { k: "z", v: { thL: 0.5 } }, yaw: 0 }],
    [24, { v: "f", s: 0, a: [40, -60, -40, 60], l: [6, 0, -6, 0], yaw: -15 }] ] },
  { id: "t3_twist", n: "Dance Twist", cat: CAT.dance, len: 24, loop: true, keys: [
    [0, { v: "s", s: 6, a: [-40, -90, 30, -90], l: [-20, 40, -20, 40], d3: { k: "x", v: { thR: -0.09, thL: 0.09 } }, yaw: -30, lift: 0 }],
    [6, { v: "s", s: 4, a: [-5, -90, -5, -90], l: [-10, 20, -10, 20], d3: { k: "x", v: { thR: -0.05, thL: 0.05 } }, yaw: 0 }],
    [12, { v: "s", s: 6, a: [30, -90, -40, -90], l: [-20, 40, -20, 40], d3: { k: "x", v: { thR: -0.09, thL: 0.09 } }, yaw: 30 }],
    [18, { v: "s", s: 4, a: [-5, -90, -5, -90], l: [-10, 20, -10, 20], d3: { k: "x", v: { thR: -0.05, thL: 0.05 } }, yaw: 0 }],
    [24, { v: "s", s: 6, a: [-40, -90, 30, -90], l: [-20, 40, -20, 40], d3: { k: "x", v: { thR: -0.09, thL: 0.09 } }, yaw: -30 }] ] },
  { id: "t3_disco", n: "Disco Point", cat: CAT.dance, len: 24, loop: true, keys: [
    [0, { v: "f", b: -6, a: [150, 0, -30, 40], l: [10, 0, -4, 0], d3: { k: "z", v: { uaR: 0.3 } } }], [12, { v: "f", b: 6, a: [-30, 0, -20, 20], l: [4, 0, -10, 0], d3: { k: "z", v: { uaR: 0.5, faR: 0.5 } } }],
    [24, { v: "f", b: -6, a: [150, 0, -30, 40], l: [10, 0, -4, 0], d3: { k: "z", v: { uaR: 0.3 } } }] ] },
  // ---- gestures (the hands / fingers: hand pictures on Pose › Hands & feet) ----
  { id: "t3_pointcam", n: "Point at Camera", cat: CAT.gest, len: 24, loop: false, cam: 0, keys: [[0, ST], [10, { v: "s", s: 3, a: [-88, -4, -4, -10] }], [24, { v: "s", s: 3, a: [-90, 0, -4, -10] }]] },
  { id: "t3_reach", n: "Reach Out (both arms)", cat: CAT.gest, len: 24, loop: false, keys: [[0, ST], [14, { v: "s", s: 12, a: [-80, -10, -80, -10], d3: { k: "x", v: { uaR: -0.12, faR: -0.1, uaL: 0.12, faL: 0.1 } } }], [24, { v: "s", s: 10, a: [-84, -6, -84, -6], d3: { k: "x", v: { uaR: -0.12, faR: -0.1, uaL: 0.12, faL: 0.1 } } }]] },
  { id: "t3_hug", n: "Hug", cat: CAT.gest, len: 30, loop: false, keys: [[0, ST], [12, { v: "s", s: 4, a: [-70, -10, -70, -10], d3: { k: "x", v: { uaR: -0.45, faR: -0.3, uaL: 0.45, faL: 0.3 } } }], [30, { v: "s", s: 6, a: [-70, -30, -70, -30], d3: { k: "x", v: { uaR: -0.35, faR: 1.4, haR: 1.4, uaL: 0.35, faL: -1.4, haL: -1.4 } } }]] },
  { id: "t3_clap", n: "Clap in Front", cat: CAT.gest, len: 12, loop: true, keys: [
    [0, { v: "s", s: 2, a: [-40, -60, -40, -60], d3: { k: "x", v: { uaR: -0.2, faR: -0.25, haR: -0.25, uaL: 0.2, faL: 0.25, haL: 0.25 } } }],
    [6, { v: "s", s: 2, a: [-40, -60, -40, -60], d3: { k: "x", v: { uaR: -0.2, faR: 0.33, haR: 0.33, uaL: 0.2, faL: -0.33, haL: -0.33 } } }],
    [12, { v: "s", s: 2, a: [-40, -60, -40, -60], d3: { k: "x", v: { uaR: -0.2, faR: -0.25, haR: -0.25, uaL: 0.2, faL: 0.25, haL: 0.25 } } }] ] },
  { id: "t3_bow", n: "Polite Bow", cat: CAT.gest, len: 36, loop: false, keys: [[0, ST], [12, { v: "s", b: 3, s: 24, h: 6, a: [-6, -8, -6, -8], l: [-2, 2, -2, 2] }], [24, { v: "s", b: 3, s: 24, h: 6, a: [-6, -8, -6, -8], l: [-2, 2, -2, 2] }], [36, ST]] },
  { id: "t3_shrug", n: "Shrug", cat: CAT.gest, len: 24, loop: false, keys: [[0, { v: "f", a: [8, 0, -8, 0], l: [4, 0, -4, 0] }], [8, { v: "f", h: 8, a: [12, 50, -12, -50], l: [4, 0, -4, 0], d3: { k: "z", v: { faR: 0.6, faL: 0.6, haR: 0.6, haL: 0.6 } } }], [16, { v: "f", h: 8, a: [12, 50, -12, -50], l: [4, 0, -4, 0], d3: { k: "z", v: { faR: 0.6, faL: 0.6, haR: 0.6, haL: 0.6 } } }], [24, { v: "f", a: [8, 0, -8, 0], l: [4, 0, -4, 0] }]] },
  { id: "t3_think", n: "Think (hand to chin)", cat: CAT.gest, len: 48, loop: true, keys: [
    [0, { v: "s", s: 4, h: 10, a: [-30, -135, -40, -95], d3: { k: "x", v: { uaR: -0.2, faR: 0.18, haR: 0.18, uaL: 0.2, faL: -0.5, haL: -0.5 } } }],
    [24, { v: "s", s: 4, h: 14, a: [-32, -138, -40, -95], d3: { k: "x", v: { uaR: -0.2, faR: 0.18, haR: 0.18, uaL: 0.2, faL: -0.5, haL: -0.5 } } }],
    [48, { v: "s", s: 4, h: 10, a: [-30, -135, -40, -95], d3: { k: "x", v: { uaR: -0.2, faR: 0.18, haR: 0.18, uaL: 0.2, faL: -0.5, haL: -0.5 } } }] ] },
].map((a) => ({ ...a, checked: true }) as unknown as LibAnim);
