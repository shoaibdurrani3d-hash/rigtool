// V6 FFD Editor: the 109 still lattice presets of the 6 tabs (Cartoon Animator's FFD Editor layout: icon tabs, 4 thumbnails a row; owner
// 2026-12-07 "you haven't created 109 presets ... create same as it is"). Tab 1 Scale (corners / all), 2 Edges (move an edge or two),
// 3 Inner (move an inner row / column: stretch one band, squash another), 4 Curve (bulge / curve in - measured from CTA's video: the
// middle row moves ~10 % of the width, the rows round it ~8 %, the corners stay), 5 Taper (trapezoids, perspective), 6 Bend & shear.
// One click puts the shape on the key at the playhead (Additive: adds it to the shape there). They fit any box and any lattice size.
import { cageRest } from "./ffd";

type V2 = [number, number];
export interface FfdShape { id: string; name: string; at: (X: number, Y: number) => V2 }      // X, Y in -1..1 (Y down) -> the move in the same units
const S = (id: string, name: string, at: (X: number, Y: number) => V2): FfdShape => ({ id, name, at });
const A = 0.22;      // a standard move: 11 % of the box
const lo = (v: number) => (1 + v) / 2, hi = (v: number) => (1 - v) / 2;      // 0..1 toward +1 / toward -1
const bump = (v: number) => Math.cos((v * Math.PI) / 2);      // 1 in the middle, 0 at the edges (smooth)
const band = (v: number, c: number, w = 0.55) => Math.max(0, 1 - Math.abs(v - c) / w) ** 2 * (3 - 2 * Math.max(0, 1 - Math.abs(v - c) / w));      // smooth hump round c
const rot = (X: number, Y: number, deg: number, px = 0, py = 0): V2 => { const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), x = X - px, y = Y - py; return [px + x * c - y * s - X, py + x * s + y * c - Y]; };
const add = (...v: V2[]): V2 => v.reduce((s, q) => [s[0] + q[0], s[1] + q[1]], [0, 0] as V2);
// a piecewise move of the inner line at c (-1..1) by d, the edges fixed: everything between the edge and the line stretches / squashes
const inner = (v: number, c: number, d: number) => (v <= c ? d * (1 + v) / (1 + c) : d * (1 - v) / (1 - c));
const corner = (X: number, Y: number, cx: number, cy: number, k: number): V2 => { const w = (cx > 0 ? lo(X) : hi(X)) * (cy > 0 ? lo(Y) : hi(Y)); return [cx * k * w, cy * k * w]; };

const SCALE: FfdShape[] = [
  S("growAll", "Grow", (X, Y) => [X * A * 0.7, Y * A * 0.7]), S("shrinkAll", "Shrink", (X, Y) => [-X * A * 0.6, -Y * A * 0.6]),
  S("wider", "Wider", (X) => [X * A * 0.8, 0]), S("narrower", "Narrower", (X) => [-X * A * 0.6, 0]),
  S("taller", "Taller", (_, Y) => [0, Y * A * 0.8]), S("shorter", "Shorter", (_, Y) => [0, -Y * A * 0.6]),
  S("tlOut", "Top-left corner out", (X, Y) => corner(X, Y, -1, -1, A * 1.4)), S("trOut", "Top-right corner out", (X, Y) => corner(X, Y, 1, -1, A * 1.4)),
  S("brOut", "Bottom-right corner out", (X, Y) => corner(X, Y, 1, 1, A * 1.4)), S("blOut", "Bottom-left corner out", (X, Y) => corner(X, Y, -1, 1, A * 1.4)),
  S("tlIn", "Top-left corner in", (X, Y) => corner(X, Y, -1, -1, -A * 1.2)), S("trIn", "Top-right corner in", (X, Y) => corner(X, Y, 1, -1, -A * 1.2)),
  S("brIn", "Bottom-right corner in", (X, Y) => corner(X, Y, 1, 1, -A * 1.2)), S("blIn", "Bottom-left corner in", (X, Y) => corner(X, Y, -1, 1, -A * 1.2)),
  S("cornersOut", "Corners out (star)", (X, Y) => [X * Math.abs(Y) * A, Y * Math.abs(X) * A]), S("cornersIn", "Corners in (cushion)", (X, Y) => [-X * Math.abs(Y) * A, -Y * Math.abs(X) * A]),
];
const EDGES: FfdShape[] = [
  S("topUp", "Top edge up", (_, Y) => [0, -A * hi(Y) * 1.6]), S("rightOut", "Right edge out", (X) => [A * lo(X) * 1.6, 0]),
  S("bottomDown", "Bottom edge down", (_, Y) => [0, A * lo(Y) * 1.6]), S("leftOut", "Left edge out", (X) => [-A * hi(X) * 1.6, 0]),
  S("topDown", "Top edge down", (_, Y) => [0, A * hi(Y) * 1.2]), S("rightIn", "Right edge in", (X) => [-A * lo(X) * 1.2, 0]),
  S("bottomUp", "Bottom edge up", (_, Y) => [0, -A * lo(Y) * 1.2]), S("leftIn", "Left edge in", (X) => [A * hi(X) * 1.2, 0]),
  S("lrOut", "Left and right out", (X) => [X * A * 0.9, 0]), S("tbOut", "Top and bottom out", (_, Y) => [0, Y * A * 0.9]),
  S("lrIn", "Left and right in", (X) => [-X * A * 0.7, 0]), S("tbIn", "Top and bottom in", (_, Y) => [0, -Y * A * 0.7]),
  S("topLUp", "Top left half up", (X, Y) => [0, -A * hi(Y) * hi(X) * 1.8]), S("topRUp", "Top right half up", (X, Y) => [0, -A * hi(Y) * lo(X) * 1.8]),
  S("botLDown", "Bottom left half down", (X, Y) => [0, A * lo(Y) * hi(X) * 1.8]), S("botRDown", "Bottom right half down", (X, Y) => [0, A * lo(Y) * lo(X) * 1.8]),
  S("topSlideL", "Top edge slides left", (_, Y) => [-A * hi(Y) * 1.4, 0]), S("topSlideR", "Top edge slides right", (_, Y) => [A * hi(Y) * 1.4, 0]),
  S("botSlideL", "Bottom edge slides left", (_, Y) => [-A * lo(Y) * 1.4, 0]), S("botSlideR", "Bottom edge slides right", (_, Y) => [A * lo(Y) * 1.4, 0]),
  S("leftSlideUp", "Left edge slides up", (X) => [0, -A * hi(X) * 1.4]), S("leftSlideDown", "Left edge slides down", (X) => [0, A * hi(X) * 1.4]),
  S("rightSlideUp", "Right edge slides up", (X) => [0, -A * lo(X) * 1.4]), S("rightSlideDown", "Right edge slides down", (X) => [0, A * lo(X) * 1.4]),
];
const INNER: FfdShape[] = [
  S("upperUp", "Upper line up (top band squashed)", (_, Y) => [0, inner(Y, -0.33, -A * 0.9)]), S("upperDown", "Upper line down (top band stretched)", (_, Y) => [0, inner(Y, -0.33, A * 0.9)]),
  S("midUp", "Middle line up", (_, Y) => [0, inner(Y, 0, -A)]), S("midDown", "Middle line down", (_, Y) => [0, inner(Y, 0, A)]),
  S("lowerUp", "Lower line up (legs longer)", (_, Y) => [0, inner(Y, 0.33, -A * 0.9)]), S("lowerDown", "Lower line down (legs shorter)", (_, Y) => [0, inner(Y, 0.33, A * 0.9)]),
  S("midLeft", "Middle line left", (X) => [inner(X, 0, -A), 0]), S("midRight", "Middle line right", (X) => [inner(X, 0, A), 0]),
  S("leftLineIn", "Left line in", (X) => [inner(X, -0.33, A * 0.9), 0]), S("rightLineIn", "Right line in", (X) => [inner(X, 0.33, -A * 0.9), 0]),
  S("gatherH", "Inner lines to the middle", (X) => [-Math.sin(X * Math.PI) * A * 0.35, 0]), S("spreadH", "Inner lines apart", (X) => [Math.sin(X * Math.PI) * A * 0.35, 0]),
  S("gatherV", "Inner rows to the middle", (_, Y) => [0, -Math.sin(Y * Math.PI) * A * 0.35]), S("spreadV", "Inner rows apart", (_, Y) => [0, Math.sin(Y * Math.PI) * A * 0.35]),
  S("chestWide", "Upper body wider", (X, Y) => [X * A * 0.8 * band(Y, -0.35), 0]), S("hipsWide", "Hips wider", (X, Y) => [X * A * 0.8 * band(Y, 0.35), 0]),
  S("neckThin", "Neck thinner", (X, Y) => [-X * A * 0.7 * band(Y, -0.55, 0.45), 0]), S("waistThin", "Waist thinner", (X, Y) => [-X * A * 0.7 * band(Y, 0, 0.5), 0]),
  S("headBig", "Head bigger (top band)", (X, Y) => [X * A * 0.9 * band(Y, -0.8, 0.6), inner(Y, -0.4, A * 0.6)]), S("feetBig", "Feet bigger (bottom band)", (X, Y) => [X * A * 0.8 * band(Y, 0.9, 0.5), 0]),
];
const CURVE: FfdShape[] = [
  S("topBulge", "Top bulges up", (X, Y) => [0, -A * bump(X) * hi(Y) * 1.2]), S("rightBulge", "Right bulges out", (X, Y) => [A * bump(Y) * lo(X) * 1.2, 0]),
  S("bottomBulge", "Bottom bulges down", (X, Y) => [0, A * bump(X) * lo(Y) * 1.2]), S("leftBulge", "Left bulges out", (X, Y) => [-A * bump(Y) * hi(X) * 1.2, 0]),
  S("topDent", "Top curves in", (X, Y) => [0, A * bump(X) * hi(Y) * 1.0]), S("rightDent", "Right curves in", (X, Y) => [-A * bump(Y) * lo(X) * 1.0, 0]),
  S("bottomDent", "Bottom curves in", (X, Y) => [0, -A * bump(X) * lo(Y) * 1.0]), S("leftDent", "Left curves in", (X, Y) => [A * bump(Y) * hi(X) * 1.0, 0]),
  S("tbBulge", "Top and bottom bulge out", (X, Y) => [0, Y * A * bump(X) * 0.9]), S("barrel", "Left and right bulge out (barrel)", (X, Y) => [X * A * bump(Y) * 0.9, 0]),
  S("tbDent", "Top and bottom curve in", (X, Y) => [0, -Y * A * bump(X) * 0.8]), S("hourglass", "Left and right curve in (hourglass)", (X, Y) => [-X * A * bump(Y) * 0.8, 0]),
];
const TAPER: FfdShape[] = [
  S("topNarrow", "Top narrower", (X, Y) => [-X * A * hi(Y) * 1.2, 0]), S("topWide", "Top wider", (X, Y) => [X * A * hi(Y) * 1.4, 0]),
  S("botNarrow", "Bottom narrower", (X, Y) => [-X * A * lo(Y) * 1.2, 0]), S("botWide", "Bottom wider", (X, Y) => [X * A * lo(Y) * 1.4, 0]),
  S("leftShort", "Left side shorter", (X, Y) => [0, -Y * A * hi(X) * 1.2]), S("leftTall", "Left side taller", (X, Y) => [0, Y * A * hi(X) * 1.3]),
  S("rightShort", "Right side shorter", (X, Y) => [0, -Y * A * lo(X) * 1.2]), S("rightTall", "Right side taller", (X, Y) => [0, Y * A * lo(X) * 1.3]),
  S("tiltBack", "Tilt back (top far)", (X, Y) => [-X * A * hi(Y), A * hi(Y) * 0.8]), S("tiltFwd", "Tilt forward (bottom far)", (X, Y) => [-X * A * lo(Y), -A * lo(Y) * 0.8]),
  S("turnLeft", "Turn left (left far)", (X, Y) => [A * hi(X) * 0.8, -Y * A * hi(X)]), S("turnRight", "Turn right (right far)", (X, Y) => [-A * lo(X) * 0.8, -Y * A * lo(X)]),
  S("diamond", "Diamond", (X, Y) => [X * A * bump(Y) * 0.6 - X * A * (1 - bump(Y)) * 0.4, Y * A * bump(X) * 0.6 - Y * A * (1 - bump(X)) * 0.4]),
  S("topPoint", "Top pointed", (X, Y) => [-X * A * hi(Y) * 1.1, -A * bump(X) * hi(Y) * 1.2]), S("botPoint", "Bottom pointed", (X, Y) => [-X * A * lo(Y) * 1.1, A * bump(X) * lo(Y) * 1.2]),
  S("mushroom", "Mushroom (round wide top)", (X, Y) => [X * A * hi(Y) * 1.3, -A * bump(X) * hi(Y) * 0.8]), S("pear", "Pear (round wide bottom)", (X, Y) => [X * A * lo(Y) * 1.3 - X * A * hi(Y) * 0.4, A * bump(X) * lo(Y) * 0.5]),
  S("cone", "Cone (top narrow, bottom wide)", (X, Y) => [-X * A * hi(Y) * 1.1 + X * A * lo(Y) * 0.6, 0]),
];
const BEND: FfdShape[] = [
  S("shearTL", "Top leans left", (_, Y) => [-A * hi(Y) * 1.3, 0]), S("shearTR", "Top leans right", (_, Y) => [A * hi(Y) * 1.3, 0]),
  S("shearBL", "Bottom leans left", (_, Y) => [-A * lo(Y) * 1.3, 0]), S("shearBR", "Bottom leans right", (_, Y) => [A * lo(Y) * 1.3, 0]),
  S("leftUp", "Left side up", (X) => [0, -A * hi(X) * 1.3]), S("leftDown", "Left side down", (X) => [0, A * hi(X) * 1.3]),
  S("rightUp", "Right side up", (X) => [0, -A * lo(X) * 1.3]), S("rightDown", "Right side down", (X) => [0, A * lo(X) * 1.3]),
  S("bendL", "Bend left (C)", (_, Y) => [-A * bump(Y) * 1.1, 0]), S("bendR", "Bend right (C)", (_, Y) => [A * bump(Y) * 1.1, 0]),
  S("curlL", "Top curls over left", (X, Y) => { const u = hi(Y) ** 2; return add([-A * u * 1.6, A * u * 0.5], rot(X, Y, -18 * u, 0, 1)); }), S("curlR", "Top curls over right", (X, Y) => { const u = hi(Y) ** 2; return add([A * u * 1.6, A * u * 0.5], rot(X, Y, 18 * u, 0, 1)); }),
  S("sCurve", "S curve", (_, Y) => [A * Math.sin(Y * Math.PI) * 0.8, 0]), S("sCurveR", "Reverse S", (_, Y) => [-A * Math.sin(Y * Math.PI) * 0.8, 0]),
  S("waveH", "Wave across", (X) => [0, A * Math.sin(X * Math.PI * 1.5) * 0.5]), S("twistCW", "Twist clockwise", (X, Y) => rot(X, Y, 16 * (1 - Math.min(1, Math.hypot(X, Y) / 1.5)) + 4, 0, 0)),
  S("twistCCW", "Twist counterclockwise", (X, Y) => rot(X, Y, -16 * (1 - Math.min(1, Math.hypot(X, Y) / 1.5)) - 4, 0, 0)),
  S("leanL", "Lean left (curved spine)", (X, Y) => [-A * hi(Y) ** 1.7 * 1.4, A * 0.2 * hi(Y) ** 2]), S("leanR", "Lean right (curved spine)", (X, Y) => [A * hi(Y) ** 1.7 * 1.4, A * 0.2 * hi(Y) ** 2]),
];
// the 6 tabs: name, icon (an SVG path in a 24 x 24 box, as CTA's tab icons) and presets
export const FFD_SHAPE_TABS: [string, FfdShape[], string][] = [
  ["Scale", SCALE, "M8 8h8v8H8z M4 4h16v16H4z M4 4l4 4 M20 4l-4 4 M4 20l4-4 M20 20l-4-4"],
  ["Edges", EDGES, "M6 9h12v11H6z M6 4h12v5 M12 8V2 M10 4l2-2 2 2"],
  ["Inner", INNER, "M6 8h12v12H6z M10 8v12 M14 8v12 M6 3h12v5 M12 7V2"],
  ["Curve", CURVE, "M6 9h12v11H6z M6 9Q12 1 18 9 M12 7V3"],
  ["Taper", TAPER, "M8 9h8l3 11H5z M6 9Q12 2 18 9 M12 7V3"],
  ["Bend", BEND, "M8 6h11v14H8z M8 6Q4 13 8 20 M15 3H9 M11 1L9 3l2 2"],
];
export const FFD_SHAPES_ALL = FFD_SHAPE_TABS.flatMap(([, l]) => l);
// a shape as lattice moves (box units) for an nx x ny grid, times k
export function shapePts(sh: FfdShape, nx: number, ny: number, k = 1): number[] {
  const out: number[] = []; for (const [X, Y] of cageRest(nx, ny)) { const d = sh.at(X, Y); out.push((d[0] / 2) * k, (d[1] / 2) * k); } return out;
}
