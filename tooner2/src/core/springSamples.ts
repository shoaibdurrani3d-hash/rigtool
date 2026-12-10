// P3 step 4 (approved mockup p3_mock "Spring Library: the 14 templates + 14 samples to drag"): Cartoon Animator's 14 spring samples
// (Props › _Spring › Sample: octopus, plant, beard, butterfly, wings, bow, jelly, hood, blob, bubble, plates, burger, cap, feather) - a
// drawing already on a spring rig. CTA's own art is not ours to copy: each sample here is simple art drawn for Tooner on the same idea.
// pins = free pins that keep the solid part still (the octopus' head, the plant's pot) while the strands spring.
import type { Id, Scene, ShapeNode } from "./types";
import { uid } from "./doc";
import { addSpringTemplate, type SpringTemplate } from "./springTemplates";

type P = [number, number];
export interface SpringSample extends SpringTemplate { art: () => ShapeNode[] }
const r1 = (v: number) => Math.round(v * 10) / 10;
const INK = "#2a2f3a";
const node = (name: string, geom: ShapeNode["geom"], fill: string | null, stroke: string | null = INK, w = 4, x = 0, y = 0): ShapeNode => ({ id: uid("s"), kind: "shape", name, parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x, y, rot: 0, sx: 1, sy: 1 }, geom, fill: fill ? { type: "solid", color: fill } : null, stroke: stroke ? { color: stroke, width: w } : null });
const path = (name: string, d: string, fill: string | null, stroke: string | null = INK, w = 4) => node(name, { type: "path", d }, fill, stroke, w);
const ell = (name: string, x: number, y: number, rx: number, ry: number, fill: string | null, stroke: string | null = INK, w = 4) => node(name, { type: "ellipse", rx, ry }, fill, stroke, w, x, y);
const mx = (d: string) => d.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, a, b) => `${r1(-a)} ${b}`);      // the same path mirrored left <-> right
// a smooth line through the points (Catmull-Rom)
function smooth(c: P[], n = 6): P[] {
  const out: P[] = [];
  for (let i = 0; i < c.length - 1; i++) { const p0 = c[Math.max(0, i - 1)], p1 = c[i], p2 = c[i + 1], p3 = c[Math.min(c.length - 1, i + 2)];
    for (let k = 0; k < n; k++) { const t = k / n, t2 = t * t, t3 = t2 * t, f = (a: number, b: number, cc: number, d: number) => 0.5 * (2 * b + (-a + cc) * t + (2 * a - 5 * b + 4 * cc - d) * t2 + (-a + 3 * b - 3 * cc + d) * t3); out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]); } }
  out.push(c[c.length - 1]); return out;
}
// a band along a chain, w(u) wide (u = 0 at its root .. 1 at its tip): a closed outline (a tentacle, a leaf, a ribbon)
function band(c: P[], w: (u: number) => number): string {
  const s = smooth(c), len = [0]; for (let i = 1; i < s.length; i++) len.push(len[i - 1] + Math.hypot(s[i][0] - s[i - 1][0], s[i][1] - s[i - 1][1]));
  const L: string[] = [], R: string[] = [], tot = len[len.length - 1] || 1;
  s.forEach((p, i) => { const a = s[Math.max(0, i - 1)], b = s[Math.min(s.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1, h = w(len[i] / tot) / 2, nx = -dy / d, ny = dx / d;
    L.push(`${r1(p[0] + nx * h)} ${r1(p[1] + ny * h)}`); R.push(`${r1(p[0] - nx * h)} ${r1(p[1] - ny * h)}`); });
  return `M ${L.join(" L ")} L ${R.reverse().join(" L ")} Z`;
}
const leaf = (u: number) => Math.sin(Math.PI * u) * 34 + 3;
const tentacles = (n: number, x0: number, dx: number, len: number, wave: number): P[][] => Array.from({ length: n }, (_, i) => { const x = x0 + i * dx, s = x / Math.max(1, Math.abs(x0)), wv = i % 2 ? wave : -wave; return [[x, 0], [x + s * 16, len * 0.33], [x + s * 30 + wv, len * 0.66], [x + s * 42, len]] as P[]; });
const rays = (k: number, r0: number, r1_: number): P[][] => Array.from({ length: k }, (_, i) => { const a = (i / k) * Math.PI * 2 - Math.PI / 2; return [[Math.cos(a) * r0, Math.sin(a) * r0], [Math.cos(a) * r1_, Math.sin(a) * r1_]] as P[]; });
const eyes = (y: number, dx: number, r: number): ShapeNode[] => [ell("Eye", -dx, y, r, r * 1.1, "#ffffff", INK, 3), ell("Eye", dx, y, r, r * 1.1, "#ffffff", INK, 3), ell("Pupil", -dx + 2, y + 2, r * 0.45, r * 0.5, INK, null), ell("Pupil", dx + 2, y + 2, r * 0.45, r * 0.5, INK, null)];

const OCTO = tentacles(6, -40, 16, 100, 8);
const STEM: P[] = [[0, 80], [0, 37.5], [0, -5], [0, -47.5], [0, -90]], LEAF_L: P[] = [[0, -5], [-35, -25], [-70, -30], [-98, -18]], LEAF_R: P[] = [[0, -47.5], [35, -70], [70, -78], [94, -66]];
const BEARD: P[][] = [[[-38, -50], [-44, -5], [-36, 40], [-20, 82]], [[0, -42], [0, 10], [0, 60], [0, 108]], [[38, -50], [44, -5], [36, 40], [20, 82]]];
const BFLY: P[][] = [[[-6, -8], [-45, -55], [-95, -62]], [[6, -8], [45, -55], [95, -62]], [[-6, 10], [-40, 45], [-62, 85]], [[6, 10], [40, 45], [62, 85]]];
const WING_L: P[] = [[-12, 0], [-55, -35], [-100, -45], [-140, -25]], WING_R: P[] = WING_L.map(([x, y]) => [-x, y] as P);
const BOW: P[][] = [[[-8, 0], [-45, -35], [-85, -15]], [[8, 0], [45, -35], [85, -15]], [[-6, 6], [-22, 50], [-42, 100]], [[6, 6], [22, 50], [42, 100]]];
const JELLY: P[][] = [-36, -12, 12, 36].map((x, i) => { const w = i % 2 ? 7 : -7; return [[x, 2], [x * 1.1 + w, 36], [x * 1.15 - w, 70], [x * 1.2 + w, 106]] as P[]; });
const HOOD: P[][] = [[[0, -60], [0, -5], [5, 50], [15, 106]], [[-45, -52], [-60, 0], [-72, 58]], [[45, -52], [60, 0], [72, 58]]];
const STACK = (y0: number, y1: number, n: number): P[] => Array.from({ length: n + 1 }, (_, i) => [0, y0 + ((y1 - y0) * i) / n] as P);
const CAP: P[] = [[40, -38], [78, -5], [100, 45], [104, 92]];
const FEATHER: P[] = [[0, 110], [8, 50], [4, -10], [-12, -65], [-35, -110]];

export const SPRING_SAMPLES: SpringSample[] = [
  { id: "octopus", name: "Octopus", preset: "rubbery", chains: OCTO, pins: [[0, -60], [-32, -42], [32, -42], [0, -22]], note: "a head that stays put, six tentacles that wobble",
    art: () => [...OCTO.map((c) => path("Tentacle", band(c, (u) => 22 * (1 - u) + 5), "#9b59d0")), ell("Head", 0, -38, 58, 52, "#a66bd8"), ...eyes(-40, 20, 12)] },
  { id: "plant", name: "Plant", preset: "smooth", chains: [STEM, LEAF_L, LEAF_R], pins: [[-30, 100], [30, 100], [0, 118]], note: "a stem with two leaves and a flower, in a pot that stays still",
    art: () => [path("Stem", band(STEM, (u) => 10 - 4 * u), "#4caf50"), path("Leaf", band(LEAF_L, leaf), "#5cc160"), path("Leaf", band(LEAF_R, leaf), "#5cc160"),
      ...[0, 72, 144, 216, 288].map((a) => ell("Petal", Math.cos((a - 90) * Math.PI / 180) * 14, -98 + Math.sin((a - 90) * Math.PI / 180) * 14, 11, 11, "#ffd23f", INK, 3)), ell("Flower", 0, -98, 9, 9, "#f28c28", INK, 3),
      path("Pot", "M -38 80 L 38 80 L 30 126 L -30 126 Z", "#c8693a"), path("Rim", "M -44 72 L 44 72 L 44 86 L -44 86 Z", "#d9804f")] },
  { id: "beard", name: "Beard", preset: "weighted", chains: BEARD, pins: [[0, -62], [-40, -62], [40, -62]], note: "a beard that swings under the chin (the moustache stays)",
    art: () => [path("Beard", "M -60 -70 Q -72 30 -20 86 Q 0 116 20 86 Q 72 30 60 -70 Q 30 -40 0 -46 Q -30 -40 -60 -70 Z", "#8b5a2b"), ...BEARD.map((c) => path("Strand", band(c, (u) => 5 - 3 * u), "#6e4420", null)),
      path("Moustache", "M -46 -62 Q -25 -82 0 -66 Q 25 -82 46 -62 Q 25 -54 0 -58 Q -25 -54 -46 -62 Z", "#6e4420")] },
  { id: "butterfly", name: "Butterfly", preset: "fast", chains: BFLY, pins: [[0, -30], [0, 0], [0, 30]], note: "four wings that flap round a still body",
    art: () => { const up = "M -4 -6 C -40 -110 -130 -95 -100 -40 C -85 -10 -40 0 -4 -6 Z", lo = "M -4 8 C -60 20 -85 70 -60 95 C -35 105 -10 60 -4 8 Z";
      return [path("Wing", up, "#ff9f1c"), path("Wing", mx(up), "#ff9f1c"), path("Wing", lo, "#ffbf69"), path("Wing", mx(lo), "#ffbf69"), ell("Spot", -70, -55, 10, 10, "#ffffff", null), ell("Spot", 70, -55, 10, 10, "#ffffff", null), ell("Spot", -45, 62, 7, 7, "#ffffff", null), ell("Spot", 45, 62, 7, 7, "#ffffff", null),
        path("Antenna", "M -2 -48 Q -12 -75 -22 -84", null, INK, 3), path("Antenna", "M 2 -48 Q 12 -75 22 -84", null, INK, 3), ell("Body", 0, 5, 7, 42, "#3a2f2a"), ell("Head", 0, -42, 9, 9, "#3a2f2a")]; } },
  { id: "wings", name: "Wings", preset: "light", chains: [WING_L, WING_R], pins: [[0, 0], [0, -20], [0, 20]], note: "a pair of wings that flutter",
    art: () => { const w = "M -10 -5 C -60 -72 -130 -72 -150 -25 C -130 -15 -120 0 -105 5 C -95 20 -75 25 -60 25 C -45 35 -25 30 -10 10 Z", f = "M -40 -20 Q -60 0 -62 22 M -75 -35 Q -95 -10 -100 8 M -110 -45 Q -128 -30 -135 -20";
      return [path("Wing", w, "#f7f4ff"), path("Feathers", f, null, "#b9b2dc", 3), path("Wing", mx(w), "#f7f4ff"), path("Feathers", mx(f), null, "#b9b2dc", 3)]; } },
  { id: "bow", name: "Bow", preset: "rubbery", chains: BOW, pins: [[0, 0]], note: "a ribbon bow: loops and tails that bounce",
    art: () => { const lp = "M -6 -4 C -40 -60 -105 -50 -95 -5 C -90 25 -40 20 -6 4 Z";
      return [path("Tail", band(BOW[2], () => 18), "#d62839"), path("Tail", band(BOW[3], () => 18), "#d62839"), path("Loop", lp, "#e63946"), path("Loop", mx(lp), "#e63946"), ell("Knot", 0, 0, 13, 15, "#c1121f")]; } },
  { id: "jelly", name: "Jelly", preset: "smooth", chains: JELLY, pins: [[0, -40], [-40, -20], [40, -20]], note: "a jellyfish: a dome with trailing tentacles",
    art: () => [...JELLY.map((c) => path("Tentacle", band(c, (u) => 9 - 5 * u), "#ff8fab")), path("Dome", "M -70 0 C -70 -80 70 -80 70 0 Q 52 12 35 2 Q 18 12 0 2 Q -18 12 -35 2 Q -52 12 -70 0 Z", "#ffb3c6"), ell("Shine", -25, -40, 12, 8, "#ffffff", null)] },
  { id: "hood", name: "Hood", preset: "weighted", chains: HOOD, pins: [[0, -64], [-30, -58], [30, -58]], note: "a hood and cape that sway and settle",
    art: () => [path("Cape", "M -45 -62 Q -84 20 -82 76 Q -40 96 15 114 Q 62 92 82 76 Q 84 20 45 -62 Q 0 -82 -45 -62 Z", "#3a7d44"), ell("Hood", 0, -55, 40, 34, "#2d6a36"), ell("Opening", 0, -50, 26, 22, "#1b2a1f", null)] },
  { id: "blob", name: "Blob", preset: "squashy", chains: rays(8, 25, 75), pins: [[0, 0]], note: "a round blob that squashes and wobbles",
    art: () => [ell("Blob", 0, 0, 82, 76, "#7bd389"), ...eyes(-14, 24, 12), path("Mouth", "M -18 22 Q 0 36 18 22", null, INK, 4)] },
  { id: "bubble", name: "Bubble", preset: "stretchy", chains: rays(8, 30, 70), pins: [[0, 0]], note: "a soap bubble that stretches as it moves",
    art: () => [ell("Bubble", 0, 0, 72, 72, "#bde0fe", "#4a90c2", 4), path("Shine", "M -45 -25 Q -40 -48 -15 -55", null, "#ffffff", 6), ell("Glint", 35, -40, 6, 6, "#ffffff", null)] },
  { id: "plates", name: "Plates", preset: "rubbery", chains: [STACK(100, -100, 5)], pins: [[-60, 100], [60, 100]], note: "a wobbly stack of plates (the bottom one stays)",
    art: () => STACK(100, -100, 5).flatMap(([, y]) => [ell("Plate", 0, y, 70, 12, "#ffffff"), ell("Rim", 0, y, 50, 7, null, "#8ecae6", 3)]) },
  { id: "burger", name: "Burger", preset: "squashy", chains: [STACK(80, -70, 3)], pins: [[-60, 76], [60, 76], [0, 86]], note: "a burger that squashes and jiggles",
    art: () => [path("Bun", "M -75 60 Q -75 92 0 92 Q 75 92 75 60 Z", "#e9a23b"), path("Patty", "M -80 40 Q -84 58 -70 60 L 70 60 Q 84 58 80 40 Q 78 22 60 22 L -60 22 Q -78 22 -80 40 Z", "#6b3e26"),
      path("Cheese", "M -80 20 L 80 20 L 70 30 L 55 22 L 20 36 L -10 22 L -45 34 L -70 22 Z", "#ffd166"), path("Lettuce", "M -85 10 Q -70 22 -55 10 Q -40 22 -25 10 Q -10 22 5 10 Q 20 22 35 10 Q 50 22 65 10 Q 78 20 88 8 L 85 0 L -85 0 Z", "#8ac926"),
      ell("Tomato", 0, -6, 74, 9, "#ef476f"), path("Bun", "M -80 -10 Q -80 -95 0 -95 Q 80 -95 80 -10 Z", "#f4a259"), ...[[-30, -60], [5, -75], [35, -55], [-5, -45], [50, -35], [-50, -35]].map(([x, y]) => ell("Seed", x, y, 5, 3, "#fff8e1", null))] },
  { id: "cap", name: "Cap", preset: "weighted", chains: [CAP], pins: [[-40, -20], [0, -45], [20, 5], [-50, 15]], note: "a beanie whose bobble tail swings",
    art: () => [path("Tail", band(CAP, (u) => 30 - 14 * u), "#d62828"), ell("Bobble", 104, 100, 20, 20, "#ffffff"), path("Cap", "M -70 10 Q -70 -75 0 -78 Q 55 -78 62 -30 L 62 10 Z", "#e63946"), path("Band", "M -75 5 L 68 5 L 68 30 L -75 30 Z", "#f1faee")] },
  { id: "feather", name: "Feather", preset: "light", chains: [FEATHER], note: "a feather that floats and curls",
    art: () => [path("Vane", band(FEATHER, (u) => Math.sin(Math.PI * Math.min(1, u * 1.08)) * 55 + 4), "#6ec6ff"), path("Quill", band(FEATHER, (u) => 5 - 3 * u), "#e9f5ff", INK, 2)] },
];

// add a sample at (x, y): its rig + its art (the Spring Editor treats it like a template: "Use my art" swaps the art for yours)
export function addSpringSample(sc: Scene, s: SpringSample, x: number, y: number, size = 1): { scene: Scene; id: Id } {
  const r = addSpringTemplate(sc, { ...s, id: "smp_" + s.id }, x, y, size, s.art());
  return { scene: { ...r.scene, nodes: { ...r.scene.nodes, [r.id]: { ...r.scene.nodes[r.id], name: s.name, extra: { ...(r.scene.nodes[r.id].extra ?? {}), springSample: s.id } } } }, id: r.id };
}
// the box round a rig's strands (its own units): to fit it on a drawing
export function rigBox(t: SpringTemplate): { x0: number; y0: number; x1: number; y1: number } {
  const ps = t.chains.flat(); let x0 = Math.min(...ps.map((p) => p[0])), x1 = Math.max(...ps.map((p) => p[0])), y0 = Math.min(...ps.map((p) => p[1])), y1 = Math.max(...ps.map((p) => p[1]));
  if (t.disc) { x0 = Math.min(x0, -t.disc); x1 = Math.max(x1, t.disc); y0 = Math.min(y0, -t.disc); y1 = Math.max(y1, t.disc); }
  return { x0, y0, x1, y1 };
}
// a sample's thumbnail: its art as an SVG
export function sampleSvg(s: SpringSample): string {
  const B = rigBox(s), m = 42, cx = (B.x0 + B.x1) / 2, cy = (B.y0 + B.y1) / 2, h = Math.max(B.x1 - B.x0, B.y1 - B.y0) / 2 + m;
  const el = s.art().map((n) => { const st = `fill="${n.fill && n.fill.type === "solid" ? n.fill.color : "none"}" stroke="${n.stroke?.color ?? "none"}" stroke-width="${r1((n.stroke?.width ?? 0) * 0.4)}" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round"`;      // outlines the same thickness at any thumbnail size
    return n.geom.type === "ellipse" ? `<ellipse cx="${n.t.x}" cy="${n.t.y}" rx="${n.geom.rx}" ry="${n.geom.ry}" ${st}/>` : n.geom.type === "path" ? `<path d="${n.geom.d}" ${st}/>` : ""; }).join("");
  return `<svg viewBox="${r1(cx - h)} ${r1(cy - h)} ${r1(h * 2)} ${r1(h * 2)}" xmlns="http://www.w3.org/2000/svg">${el}</svg>`;
}
