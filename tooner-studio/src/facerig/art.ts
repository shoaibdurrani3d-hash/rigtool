// Starter face art, drawn in code as proper filled shapes (tapered brows, egg-shaped
// eyes with thick outlines, crescent mouths with teeth and tongue) and written out
// as SVG with the face naming scheme - the same thing you would draw yourself.
import type { P2 } from "../vector/geom";
import { cubic, pathD, taper } from "./morph";

const f2 = (n: number) => n.toFixed(2);
// an egg / oval outline (narrower at the top when egg > 0, tilted by tilt radians)
function egg(cx: number, cy: number, rx: number, ry: number, egg = 0, tilt = 0, n = 64): P2[] {
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2, s = Math.sin(a);
    const x = rx * Math.cos(a) * (1 + egg * s), y = ry * s;
    return [cx + x * Math.cos(tilt) - y * Math.sin(tilt), cy + x * Math.sin(tilt) + y * Math.cos(tilt)] as P2;
  });
}
const mirrorX = (pts: P2[]): P2[] => pts.map(([x, y]) => [-x, y]);
// a brush stroke along a cubic: thin ends, full in the middle (bias moves the fat part)
function brush(p0: P2, c0: P2, c1: P2, p1: P2, w0: number, wMax: number, w1: number, bias = 0.45, n = 40): P2[] {
  return taper(cubic(p0, c0, c1, p1, n), (u) => { const k = u < bias ? u / bias : (1 - u) / (1 - bias); const e = Math.sin((Math.PI / 2) * Math.max(0, Math.min(1, k))); return (u < bias ? w0 : w1) + (wMax - (u < bias ? w0 : w1)) * e; });
}
// a brow with a small curl at the inner end (hand-inked look)
function curlBrow(side: 1 | -1, x0: number, y0: number, len: number, w: number): P2[] {
  const s = side;                                     // -1: left brow (inner end at the right)
  const outer: P2 = [x0 - s * len * 0.5, y0 + 6], inner: P2 = [x0 + s * len * 0.42, y0 - 2];
  const body = cubic(outer, [x0 - s * len * 0.22, y0 - 8], [x0 + s * len * 0.12, y0 - 9], inner, 34);
  const curl = Array.from({ length: 12 }, (_, i) => { const a = -Math.PI / 2 + (i / 11) * Math.PI * 1.15; return [inner[0] + s * Math.cos(a) * 5.5 - s * 5.5 * 0, inner[1] + 5.5 + Math.sin(a) * 5.5] as P2; }).map(([x, y]) => [x + s * 0, y - 5.5 + 5.5] as P2);
  const center = [...body, ...curl.slice(1).map(([x, y]) => [x - s * 0, y] as P2)];
  return taper(center, (u) => (u < 0.08 ? w * 0.35 + (u / 0.08) * w * 0.4 : u < 0.6 ? w * 0.75 + ((u - 0.08) / 0.52) * w * 0.25 : w * (1 - (u - 0.6) * 1.4)));
}
const P = (pts: P2[], attrs: string, id: string) => `<path id="${id}" d="${pathD(pts)}" ${attrs}/>`;
const PO = (pts: P2[], attrs: string, id: string) => `<path id="${id}" d="${pathD(pts, false)}" ${attrs}/>`;
const svg = (body: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-130 -130 260 260">\n${body}\n</svg>`;
// a mouth at rest: a thin crescent (so it reads as a line that is thick in the middle)
function restMouth(cx: number, cy: number, hw: number, curve: number, thick: number): P2[] {
  const top = cubic([cx - hw, cy], [cx - hw * 0.5, cy + curve], [cx + hw * 0.5, cy + curve], [cx + hw, cy], 36);
  const bot = cubic([cx + hw, cy], [cx + hw * 0.5, cy + curve + thick], [cx - hw * 0.5, cy + curve + thick], [cx - hw, cy], 36).slice(1, -1);
  return [...top, ...bot];
}

// ---------------------------------------------------------------- 1. Toon Classic (yellow)
export function toonClassic(): string {
  const ink = "#2e1d10", skin = "#ffcd3c";
  const eyeL = egg(-30, -18, 21, 27, 0.07, -0.08);
  const pupilL = egg(-27, -13, 8.5, 10.5);
  const shineL = egg(-24, -18, 3.2, 3.2, 0, 0, 20);
  const browL = brush([-54, -55], [-46, -68], [-28, -71], [-12, -62], 2.5, 8, 3, 0.4);
  return svg([
    `<g id="head"><circle r="100" fill="${skin}" stroke="${ink}" stroke-width="5"/></g>`,
    `<g id="eye_L">${P(eyeL, `fill="#fff" stroke="${ink}" stroke-width="4.5" stroke-linejoin="round"`, "eye_L--white")}${P(pupilL, `fill="${ink}"`, "eye_L--pupil")}${P(shineL, `fill="#fff"`, "eye_L--shine")}</g>`,
    P(browL, `fill="${ink}"`, "brow_L"),
    `<g id="mouth">${P(restMouth(0, 34, 36, 9, 1.6), `fill="#7c1d2c" stroke="${ink}" stroke-width="5" stroke-linejoin="round"`, "mouth--inner")}`
    + P([[-32, 28], [32, 28], [32, 44], [0, 47], [-32, 44]], `fill="#fff"`, "mouth--teeth_top")
    + P(egg(0, 50, 19, 10, 0, 0, 40), `fill="#ff6f86"`, "mouth--tongue") + `</g>`
  ].join("\n"));
}
// ---------------------------------------------------------------- 2. Big Eyes (peach, lashes, irises)
export function bigEyes(): string {
  const ink = "#5a3624", skin = "#f8d6bb", hair = "#6b3f22";
  const head = egg(0, 2, 98, 101, -0.03, 0, 96);
  const eyeL = egg(-34, -10, 23, 27, 0.06, -0.06);
  const iris = egg(-31, -5, 13, 13.5);
  const browL = brush([-58, -48], [-50, -61], [-28, -64], [-11, -55], 3, 9, 4, 0.42);
  const lash = brush([-55, -20], [-58, -24], [-61, -27], [-64, -31], 3, 3.2, 0.8, 0.3, 12);
  const lash2 = brush([-50, -29], [-52, -33], [-54, -37], [-56, -41], 3, 3, 0.8, 0.3, 12);
  const nose = brush([-2, 10], [6, 15], [5, 23], [-3, 26], 1.5, 3.6, 1.2, 0.5, 24);
  return svg([
    P(egg(-99, 6, 13, 19), `fill="${skin}" stroke="${ink}" stroke-width="4"`, "ear_L"),
    `<g id="head">${P(head, `fill="${skin}" stroke="${ink}" stroke-width="4"`, "head--main")}</g>`,
    P(egg(-57, 30, 13, 7.5), `fill="#ff94a8" opacity="0.5"`, "cheek_L"),
    `<g id="eye_L">${P(eyeL, `fill="#fff" stroke="${ink}" stroke-width="3.6" stroke-linejoin="round"`, "eye_L--white")}${P(iris, `fill="#7a4626" stroke="#4a2814" stroke-width="1.5"`, "eye_L--pupil")}${P(egg(-26, -11, 4.6, 4.6, 0, 0, 20), `fill="#fff"`, "eye_L--shine")}`
    + `<g id="eye_L--lash">${P(lash, `fill="${ink}"`, "l1")}${P(lash2, `fill="${ink}"`, "l2")}</g></g>`,
    P(browL, `fill="${hair}"`, "brow_L"),
    P(nose, `fill="${ink}"`, "nose"),
    `<g id="mouth">${P(restMouth(0, 46, 26, 7, 1.4), `fill="#8c2433" stroke="${ink}" stroke-width="3.6" stroke-linejoin="round"`, "mouth--inner")}`
    + P([[-23, 41], [23, 41], [23, 55], [0, 57], [-23, 55]], `fill="#fff"`, "mouth--teeth_top")
    + P(egg(0, 61, 14, 8, 0, 0, 40), `fill="#ff7a8c"`, "mouth--tongue") + `</g>`
  ].join("\n"));
}
// ---------------------------------------------------------------- 3. Bold Ink (hand-inked, curled brows)
export function boldInk(): string {
  const ink = "#141010", skin = "#ffdcb4";
  const eyeL = egg(-30, -12, 22, 25, 0.04, 0.05);
  return svg([
    `<g id="head"><circle r="100" fill="${skin}"/></g>`,
    `<g id="eye_L">${P(eyeL, `fill="#fff" stroke="${ink}" stroke-width="5.5" stroke-linejoin="round"`, "eye_L--white")}${P(egg(-24, -8, 6, 8), `fill="${ink}"`, "eye_L--pupil")}${P(egg(-22.5, -11, 1.8, 2.2, 0, 0, 16), `fill="#fff"`, "eye_L--shine")}</g>`,
    P(curlBrow(-1, -30, -50, 50, 7), `fill="${ink}"`, "brow_L"),
    `<g id="mouth">${P(restMouth(0, 40, 34, 12, 1.6), `fill="#c4262e" stroke="${ink}" stroke-width="6" stroke-linejoin="round"`, "mouth--inner")}`
    + P([[-30, 33], [30, 33], [30, 48], [0, 50], [-30, 48]], `fill="#fff" stroke="${ink}" stroke-width="2"`, "mouth--teeth_top")
    + P(egg(0, 56, 22, 11, 0, 0, 40), `fill="#e2333b"`, "mouth--tongue") + `</g>`,
    P(brush([-9, 66], [-4, 69], [4, 69], [9, 66], 1, 3.4, 1, 0.5, 20), `fill="${ink}"`, "acc_chin")
  ].join("\n"));
}
// ---------------------------------------------------------------- 4. Minimal / Kawaii
export function minimal(): string {
  const ink = "#1d1d1d";
  return svg([
    `<g id="head"><circle r="100" fill="#fff6ec" stroke="${ink}" stroke-width="3.5"/></g>`,
    P(egg(-48, 22, 12, 7), `fill="#ffb3c1" opacity="0.85"`, "cheek_L"),
    P(egg(-28, 0, 6, 9), `fill="${ink}"`, "eye_L"),
    P(brush([-40, -25], [-35, -31], [-26, -32], [-19, -28], 1.2, 4.2, 1.2, 0.5, 24), `fill="${ink}"`, "brow_L"),
    PO(cubic([-13, 24], [-6, 31], [6, 31], [13, 24], 24), `fill="none" stroke="${ink}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"`, "mouth--line")
  ].join("\n"));
}
void f2; void mirrorX;
