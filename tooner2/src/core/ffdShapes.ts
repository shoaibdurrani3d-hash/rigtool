// V6 FFD editor: the still lattice shapes of the preset tabs (keys 1..6, as Cartoon Animator's FFD Editor): one click puts the shape on
// the current key (or adds it to the shape there with Additive). Made with the library's shape tools, so they fit any box.
import { cageRest } from "./ffd";
import { SHAPE_TOOLS as T } from "./ffdLib";

type V2 = [number, number];
export interface FfdShape { id: string; name: string; at: (X: number, Y: number) => V2 }
const S = (id: string, name: string, at: (X: number, Y: number) => V2): FfdShape => ({ id, name, at });
const add = (...v: V2[]): V2 => v.reduce((s, q) => [s[0] + q[0], s[1] + q[1]], [0, 0] as V2);
// perspective-like keystones (the far edge smaller)
const keyst = (X: number, Y: number, k: number, side: "top" | "bottom" | "left" | "right"): V2 =>
  side === "top" ? [-X * k * (1 - Y) / 2, k * 0.25 * (1 - Y) / 2] : side === "bottom" ? [-X * k * (1 + Y) / 2, -k * 0.25 * (1 + Y) / 2]
  : side === "left" ? [k * 0.25 * (1 - X) / 2, -Y * k * (1 - X) / 2] : [-k * 0.25 * (1 + X) / 2, -Y * k * (1 + X) / 2];
export const FFD_SHAPE_TABS: [string, FfdShape[]][] = [
  ["Basic", [
    S("grow", "Grow", (X, Y) => [X * 0.15, Y * 0.15]), S("shrink", "Shrink", (X, Y) => [-X * 0.15, -Y * 0.15]),
    S("wide", "Wider", (X) => [X * 0.18, 0]), S("narrow", "Narrower", (X) => [-X * 0.15, 0]),
    S("tall", "Taller", (_, Y) => [0, (Y - 1) * 0.15]), S("short", "Shorter", (_, Y) => [0, -(Y - 1) * 0.12]),
    S("turnL", "Turn left", (X, Y) => T.rot(X, Y, -12, 0, 1)), S("turnR", "Turn right", (X, Y) => T.rot(X, Y, 12, 0, 1)),
    S("tiltC", "Tilt (centre)", (X, Y) => T.rot(X, Y, 10, 0, 0)), S("twist", "Twist", (X, Y) => T.twist(X, Y, 25)),
  ]],
  ["Squash & Stretch", [
    S("squash", "Squash", (X, Y) => T.squash(X, Y, -0.25)), S("squashH", "Squash hard", (X, Y) => T.squash(X, Y, -0.45)),
    S("stretch", "Stretch", (X, Y) => T.squash(X, Y, 0.25)), S("stretchH", "Stretch long", (X, Y) => T.squash(X, Y, 0.5)),
    S("splat", "Landing splat", (X, Y) => T.splat(X, Y, -0.35)), S("squashTop", "Squash from top", (X, Y) => T.squash(X, Y, -0.25, -1)),
    S("stretchTop", "Stretch down", (X, Y) => T.squash(X, Y, 0.25, -1)), S("squashC", "Squash (centre)", (X, Y) => T.squash(X, Y, -0.25, 0)),
  ]],
  ["Shear", [
    S("leanL", "Lean left", (X, Y) => T.lean(X, Y, -0.35)), S("leanR", "Lean right", (X, Y) => T.lean(X, Y, 0.35)),
    S("shearL", "Shear left", (X, Y) => T.lean(X, Y, -0.3, 1, 1)), S("shearR", "Shear right", (X, Y) => T.lean(X, Y, 0.3, 1, 1)),
    S("dragL", "Speed drag (moving right)", (X, Y) => add(T.lean(X, Y, -0.28, 1, 2.2), T.squash(X, Y, 0.08))), S("dragR", "Speed drag (moving left)", (X, Y) => add(T.lean(X, Y, 0.28, 1, 2.2), T.squash(X, Y, 0.08))),
    S("stopR", "Sudden stop (to the right)", (X, Y) => add(T.lean(X, Y, 0.4, 1, 1.4), T.squash(X, Y, -0.08))), S("hangL", "Hang down left", (X, Y) => T.lean(X, Y, -0.3, -1)),
  ]],
  ["Convex & Concave", [
    S("bulge", "Bulge", (X, Y) => T.puff(X, Y, 0.3)), S("pinch", "Pinch", (X, Y) => T.puff(X, Y, -0.25)),
    S("belly", "Belly out", (X, Y) => T.puff(X, Y, 0.35, 0, 0.35, 0.7)), S("hourglass", "Hourglass", (X, Y) => [-X * 0.22 * (1 - Y * Y), 0]),
    S("barrel", "Barrel", (X, Y) => [X * 0.22 * (1 - Y * Y), 0]), S("topBig", "Big top", (X, Y) => T.taper(X, Y, 0.35)),
    S("topSmall", "Small top", (X, Y) => T.taper(X, Y, -0.35)), S("dentL", "Dent from left", (X, Y) => T.dent(X, Y, 0.35, -1)),
    S("dentR", "Dent from right", (X, Y) => T.dent(X, Y, 0.35, 1)), S("vshape", "V shape", (X, Y) => T.wings(X, Y, 0.25)),
  ]],
  ["Perspective", [
    S("faceUp", "Face up (top far)", (X, Y) => keyst(X, Y, 0.3, "top")), S("faceDown", "Face down (bottom far)", (X, Y) => keyst(X, Y, 0.3, "bottom")),
    S("faceL", "Turn away left", (X, Y) => keyst(X, Y, 0.3, "left")), S("faceR", "Turn away right", (X, Y) => keyst(X, Y, 0.3, "right")),
    S("lay", "Lie back", (X, Y) => add(keyst(X, Y, 0.35, "top"), [0, (Y - 1) * -0.2])),
  ]],
  ["Acting", [
    S("proud", "Proud (chest out)", (X, Y) => add(T.puff(X, Y, 0.25, 0, -0.1, 0.8), T.lean(X, Y, -0.08))), S("sad", "Sad (droop)", (X, Y) => add(T.squash(X, Y, -0.12), T.taper(X, Y, -0.12), T.lean(X, Y, 0.1, 1, 2.5))),
    S("scared", "Scared (shrink back)", (X, Y) => add(T.squash(X, Y, -0.15), T.lean(X, Y, -0.2, 1, 2))), S("happy", "Happy (up)", (X, Y) => add(T.squash(X, Y, 0.12), T.taper(X, Y, 0.12))),
    S("tired", "Tired (melt a little)", (X, Y) => T.melt(X, Y, 0.18)), S("inhale", "Breathe in", (X, Y) => add(T.squash(X, Y, 0.06), T.puff(X, Y, 0.12, 0, -0.1, 0.8))),
  ]],
];
// a shape as lattice moves (box units) for an nx x ny grid, times k
export function shapePts(sh: FfdShape, nx: number, ny: number, k = 1): number[] {
  const out: number[] = []; for (const [X, Y] of cageRest(nx, ny)) { const d = sh.at(X, Y); out.push((d[0] / 2) * k, (d[1] / 2) * k); } return out;
}
