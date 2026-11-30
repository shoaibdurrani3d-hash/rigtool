// Asset templates (round 8f): one document per library category (house, road, mountains, lake & water, grass, trees, plants, props) with
// named LAYERS stacked from the plain base to the extras (road: plain road -> dirt -> debris; mountains: plain -> grass -> dirt -> snow...).
// Each layer holds simple starter art to draw over / replace. Open one (it opens in a new tab), draw in its layers, Save as SVG (layers
// become SVG groups, hidden layers are kept but marked) and import the SVG into the library: the generator can then switch each layer on,
// off or mix it per item. The "Guides" group (base line, notes) is locked and never exported.
import type { Doc, GroupNode, Paint, Scene, SceneNode, ShapeNode, Stroke } from "../core/types";
import { addNodes, emptyScene, newDoc, uid } from "../core/doc";

export interface LayerDef { name: string; hidden?: boolean; shapes: ShapeNode[] }
export interface AssetTemplate { id: string; label: string; cat: string; note: string; w: number; h: number; base: number; layers: () => LayerDef[] }

// ---- tiny drawing kit (absolute frame coordinates) ----
let rs = 1;
const rnd = () => { rs = (rs * 16807) % 2147483647; return rs / 2147483647; };
const rr = (a: number, b: number) => a + (b - a) * rnd();
const pt = (n: number) => Math.round(n * 10) / 10;
const P = (pts: [number, number][], close = true) => "M " + pts.map(([x, y]) => pt(x) + " " + pt(y)).join(" L ") + (close ? " Z" : "");
const shape = (name: string, d: string, fill: Paint | string | null, o: { stroke?: Stroke; opacity?: number } = {}): ShapeNode => ({
  id: uid("s"), kind: "shape", name, parent: null, visible: true, locked: false, opacity: o.opacity ?? 1, depth: 1, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 },
  geom: { type: "path", d }, fill: typeof fill === "string" ? { type: "solid", color: fill } : fill, stroke: o.stroke ?? null,
});
const ell = (name: string, cx: number, cy: number, rx: number, ry: number, fill: Paint | string, opacity = 1): ShapeNode => {
  const k = 0.5523, d = `M ${pt(cx + rx)} ${pt(cy)} C ${pt(cx + rx)} ${pt(cy + ry * k)} ${pt(cx + rx * k)} ${pt(cy + ry)} ${pt(cx)} ${pt(cy + ry)} C ${pt(cx - rx * k)} ${pt(cy + ry)} ${pt(cx - rx)} ${pt(cy + ry * k)} ${pt(cx - rx)} ${pt(cy)} C ${pt(cx - rx)} ${pt(cy - ry * k)} ${pt(cx - rx * k)} ${pt(cy - ry)} ${pt(cx)} ${pt(cy - ry)} C ${pt(cx + rx * k)} ${pt(cy - ry)} ${pt(cx + rx)} ${pt(cy - ry * k)} ${pt(cx + rx)} ${pt(cy)} Z`;
  return shape(name, d, fill, { opacity });
};
const rect = (name: string, x: number, y: number, w: number, h: number, fill: Paint | string, opacity = 1) => shape(name, P([[x, y], [x + w, y], [x + w, y + h], [x, y + h]]), fill, { opacity });
const line = (name: string, pts: [number, number][], color: string, width: number, opacity = 1) => shape(name, P(pts, false), null, { stroke: { color, width }, opacity });
const lin = (x0: number, y0: number, x1: number, y1: number, c0: string, c1: string): Paint => ({ type: "linear", x0, y0, x1, y1, stops: [{ at: 0, color: c0 }, { at: 1, color: c1 }] });
const rad = (cx: number, cy: number, r: number, c0: string, c1: string): Paint => ({ type: "radial", cx, cy, r, stops: [{ at: 0, color: c0 }, { at: 1, color: c1 }] });
// an irregular blob (rocks, dirt patches, bushes)
const blob = (name: string, cx: number, cy: number, rx: number, ry: number, fill: Paint | string, jag = 0.25, n = 9, opacity = 1) =>
  shape(name, P(Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2, k = 1 + rr(-jag, jag); return [cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k] as [number, number]; })), fill, { opacity });
// a grass blade / leaf: a thin curved triangle from the ground up
const blade = (name: string, x: number, base: number, h: number, w: number, lean: number, fill: string) => shape(name, `M ${pt(x - w)} ${pt(base)} Q ${pt(x + lean * 0.4)} ${pt(base - h * 0.6)} ${pt(x + lean)} ${pt(base - h)} Q ${pt(x + lean * 0.4 + w * 0.4)} ${pt(base - h * 0.55)} ${pt(x + w)} ${pt(base)} Z`, fill);
// a slope point on a triangle peak (x0, base) - (xp, yp) - (x1, base) at height y: [left x, right x]
const slope = (x0: number, xp: number, x1: number, yp: number, base: number, y: number): [number, number] => { const t = (y - yp) / (base - yp); return [xp + (x0 - xp) * t, xp + (x1 - xp) * t]; };

// ---- the templates ----
const peaks: [number, number, number, number][] = [[880, 1220, 1560, 330], [220, 760, 1300, 170]];      // x0, xp, x1, yp (back peak first)
export const ASSET_TEMPLATES: AssetTemplate[] = [
  { id: "tpl-mountains", label: "Mountains", cat: "mountains", w: 1600, h: 800, base: 740, note: "Plain mountain, then grass, dirt and snow layers on top: switch them on / off for green, rocky or snowy peaks.",
    layers: () => {
      const B = 740;
      const plain: ShapeNode[] = [], grass: ShapeNode[] = [], dirt: ShapeNode[] = [], snow: ShapeNode[] = [];
      peaks.forEach(([x0, xp, x1, yp], i) => {
        const xm = xp + (x1 - xp) * 0.22, ridge: [number, number][] = [[xp, yp], [xp + 30, yp + 120], [xm - 10, yp + 260], [xm, B]];
        plain.push(shape(`Peak ${i + 1} lit side`, P([[x0, B], [xp, yp], ...ridge.slice(1)]), i ? "#8a93b8" : "#7880a8"));
        plain.push(shape(`Peak ${i + 1} shade side`, P([...ridge, [x1, B]]), i ? "#5a6290" : "#4e5684"));
        const yt = B - (B - yp) * 0.32, [gl, gr] = slope(x0, xp, x1, yp, B, yt), wav: [number, number][] = [];
        for (let k = 0; k <= 12; k++) { const x = gl + ((gr - gl) * k) / 12; wav.push([x, yt + (k % 2 ? -14 : 10) + rr(-6, 6)]); }
        grass.push(shape(`Peak ${i + 1} grass`, P([[gl - 8, yt + 6], ...wav, [gr + 8, yt + 6], [x1, B], [x0, B]]), lin(0, yt, 0, B, "#6aa84a", "#3e7a34")));
        for (let k = 0; k < 6; k++) { const y = rr(yt - 90, B - 40), [l, r] = slope(x0, xp, x1, yp, B, y); dirt.push(blob(`Peak ${i + 1} dirt ${k + 1}`, rr(l + 40, r - 40), y, rr(30, 70), rr(10, 22), k % 2 ? "#7a5a3c" : "#5e4430", 0.35)); }
        dirt.push(line(`Peak ${i + 1} rock streak`, [[xp + 10, yp + 140], [xp + 50, yp + 230], [xp + 40, yp + 300]], "#3e3a48", 6, 0.8));
        const ys = yp + (B - yp) * 0.3, [sl, sr] = slope(x0, xp, x1, yp, B, ys), drip: [number, number][] = [];
        for (let k = 0; k <= 10; k++) { const x = sl + ((sr - sl) * k) / 10; drip.push([x, ys + (k % 2 ? rr(30, 60) : rr(-10, 8))]); }
        snow.push(shape(`Peak ${i + 1} snow`, P([[xp, yp], ...drip.reverse()]), "#f4f6ff"));
        const [, sr2] = slope(x0, xp, x1, yp, B, ys + 20);
        snow.push(shape(`Peak ${i + 1} snow shade`, P([[xp, yp], [sr2, ys + 30], [xm + 10, ys + 50], [xp + 30, yp + 120]]), "#b8c4e8", { opacity: 0.9 }));
      });
      return [{ name: "plain mountain", shapes: plain }, { name: "grass", shapes: grass }, { name: "dirt", shapes: dirt }, { name: "snow", shapes: snow }];
    } },
  { id: "tpl-road", label: "Road", cat: "roads", w: 1600, h: 600, base: 420, note: "A plain road, then dirt and debris layers: clean city road, dusty road or a broken old one.",
    layers: () => {
      const plain = [rect("Asphalt", 0, 200, 1600, 220, lin(0, 200, 0, 420, "#4a4e58", "#3a3e48")), rect("Edge line top", 0, 214, 1600, 6, "#e8e8e0"), rect("Edge line bottom", 0, 400, 1600, 6, "#e8e8e0")];
      for (let i = 0; i < 10; i++) plain.push(rect(`Centre dash ${i + 1}`, 40 + i * 160, 306, 90, 8, "#f0c040"));
      const dirt: ShapeNode[] = [];
      for (let i = 0; i < 9; i++) dirt.push(blob(`Dirt ${i + 1}`, rr(40, 1560), i % 2 ? rr(196, 236) : rr(386, 424), rr(50, 120), rr(10, 22), i % 3 ? "#8a6a48" : "#6e5238", 0.4, 11, 0.85));
      for (let i = 0; i < 4; i++) dirt.push(blob(`Puddle mud ${i + 1}`, rr(150, 1450), rr(250, 370), rr(30, 60), rr(8, 14), "#2e2c30", 0.3, 9, 0.6));
      const debris: ShapeNode[] = [];
      for (let i = 0; i < 18; i++) debris.push(blob(`Stone ${i + 1}`, rr(20, 1580), rr(190, 430), rr(4, 11), rr(3, 8), i % 2 ? "#8a8a90" : "#6a6a72", 0.3, 7));
      for (let i = 0; i < 5; i++) { const x = rr(100, 1500), y = rr(240, 380); debris.push(line(`Crack ${i + 1}`, [[x, y], [x + rr(15, 30), y + rr(-12, 12)], [x + rr(35, 60), y + rr(-18, 18)], [x + rr(60, 90), y + rr(-10, 10)]], "#22242a", 2.5)); }
      for (let i = 0; i < 10; i++) debris.push(blob(`Leaf ${i + 1}`, rr(20, 1580), rr(195, 425), 7, 3.5, i % 2 ? "#c8742a" : "#8aa040", 0.15, 6));
      return [{ name: "plain road", shapes: plain }, { name: "dirt", shapes: dirt }, { name: "debris", shapes: debris }];
    } },
  { id: "tpl-house", label: "House", cat: "buildings", w: 900, h: 900, base: 820, note: "Walls, roof, windows & door, details, and night lights (hidden): one house, by day or lit up at night.",
    layers: () => [
      { name: "walls", shapes: [rect("Front wall", 220, 470, 400, 350, "#e8d8b8"), shape("Side wall", P([[620, 470], [760, 430], [760, 790], [620, 820]]), "#c4b090")] },
      { name: "roof", shapes: [shape("Gable roof", P([[196, 480], [420, 250], [644, 480]]), "#a8443a"), shape("Side roof", P([[420, 250], [700, 222], [790, 440], [644, 480]]), "#86342e"), rect("Eaves shadow", 220, 470, 400, 14, "#000000", 0.18)] },
      { name: "windows & door", shapes: [rect("Door", 385, 650, 70, 170, "#6a4430"), ell("Door knob", 442, 740, 5, 5, "#e8c060"), rect("Window left frame", 262, 560, 84, 84, "#f4f0e8"), rect("Window left glass", 270, 568, 68, 68, "#8ab8d8"),
        rect("Window right frame", 494, 560, 84, 84, "#f4f0e8"), rect("Window right glass", 502, 568, 68, 68, "#8ab8d8"), shape("Side window", P([[662, 560], [722, 545], [722, 625], [662, 638]]), "#7aa4c4")] },
      { name: "details", shapes: [rect("Chimney", 640, 210, 46, 110, "#8a5a48"), rect("Chimney cap", 632, 202, 62, 12, "#5a3a30"), ell("Attic window", 420, 400, 26, 26, "#f4f0e8"), ell("Attic glass", 420, 400, 19, 19, "#8ab8d8"),
        rect("Step", 370, 816, 100, 10, "#9a9088"), line("Window cross left", [[304, 568], [304, 636]], "#f4f0e8", 4), line("Window cross right", [[536, 568], [536, 636]], "#f4f0e8", 4)] },
      { name: "night lights", hidden: true, shapes: [rect("Lit window left", 270, 568, 68, 68, "#ffd27a"), rect("Lit window right", 502, 568, 68, 68, "#ffd27a"), ell("Window glow left", 304, 602, 80, 70, rad(304, 602, 80, "#ffd27a88", "#ffd27a00")), ell("Window glow right", 536, 602, 80, 70, rad(536, 602, 80, "#ffd27a88", "#ffd27a00"))] },
    ] },
  { id: "tpl-trees", label: "Trees", cat: "trees", w: 800, h: 1000, base: 940, note: "Trunk, summer leaves, then autumn leaves, snow and blossoms (hidden): one tree for every season.",
    layers: () => {
      const crown: [number, number, number][] = [[400, 330, 170], [280, 430, 130], [520, 430, 130], [340, 250, 120], [470, 260, 115]];
      return [
        { name: "trunk & branches", shapes: [ell("Ground shadow", 400, 938, 150, 16, "#000000", 0.25), shape("Trunk", P([[372, 940], [384, 600], [360, 470], [392, 520], [402, 420], [416, 520], [446, 470], [418, 600], [430, 940]]), "#6a4a32"), line("Branch", [[404, 560], [300, 470]], "#6a4a32", 14), line("Branch right", [[410, 540], [520, 460]], "#6a4a32", 12)] },
        { name: "summer leaves", shapes: crown.map(([x, y, r], i) => ell(`Leaves ${i + 1}`, x, y, r, r * 0.9, i % 2 ? "#4f9a46" : "#3e8a3c")).concat([ell("Leaf highlight", 360, 280, 70, 50, "#7cc060", 0.8)]) },
        { name: "autumn leaves", hidden: true, shapes: crown.map(([x, y, r], i) => ell(`Autumn ${i + 1}`, x, y, r, r * 0.9, i % 2 ? "#e0802e" : "#c8502a")) },
        { name: "snow", hidden: true, shapes: crown.map(([x, y, r], i) => shape(`Snow cap ${i + 1}`, `M ${pt(x - r * 0.9)} ${pt(y - r * 0.2)} Q ${pt(x)} ${pt(y - r * 1.05)} ${pt(x + r * 0.9)} ${pt(y - r * 0.2)} Q ${pt(x)} ${pt(y - r * 0.55)} ${pt(x - r * 0.9)} ${pt(y - r * 0.2)} Z`, "#f4f8ff")) },
        { name: "blossoms", hidden: true, shapes: Array.from({ length: 34 }, (_, i) => { const [x, y, r] = crown[i % crown.length], a = rr(0, Math.PI * 2), d = rr(0, r * 0.85); return ell(`Blossom ${i + 1}`, x + Math.cos(a) * d, y + Math.sin(a) * d * 0.9, rr(7, 12), rr(7, 12), i % 3 ? "#ff9ac0" : "#ffe0ec"); }) },
      ];
    } },
  { id: "tpl-grass", label: "Grass", cat: "plants", w: 1400, h: 360, base: 320, note: "Ground strip, short and tall grass, flowers, and dry grass (hidden): a lawn, a wild meadow or a dry field.",
    layers: () => {
      const B = 320, short: ShapeNode[] = [], tall: ShapeNode[] = [], flowers: ShapeNode[] = [], dry: ShapeNode[] = [];
      for (let i = 0; i < 70; i++) short.push(blade(`Blade ${i + 1}`, 10 + i * 20 + rr(-6, 6), B + 4, rr(35, 60), 5, rr(-14, 14), i % 2 ? "#5aa040" : "#4a8e38"));
      for (let i = 0; i < 26; i++) tall.push(blade(`Tall blade ${i + 1}`, 30 + i * 52 + rr(-15, 15), B + 4, rr(90, 150), 6, rr(-30, 30), "#3e7a30"));
      for (let i = 0; i < 12; i++) { const x = rr(40, 1360), h = rr(60, 110), c = ["#ff6a8a", "#ffd040", "#ffffff", "#a070ff"][i % 4]; flowers.push(line(`Stem ${i + 1}`, [[x, B], [x + rr(-6, 6), B - h]], "#3e7a30", 3), ell(`Flower ${i + 1}`, x, B - h, 9, 8, c), ell(`Flower centre ${i + 1}`, x, B - h, 3.5, 3.5, "#f0a020")); }
      for (let i = 0; i < 40; i++) dry.push(blade(`Dry blade ${i + 1}`, 15 + i * 35 + rr(-10, 10), B + 4, rr(50, 110), 5, rr(-24, 24), i % 2 ? "#c8b060" : "#a89048"));
      return [{ name: "ground strip", shapes: [shape("Ground", P([[0, 300], [350, 292], [700, 304], [1050, 294], [1400, 302], [1400, 360], [0, 360]]), "#5a4a32")] },
        { name: "short grass", shapes: short }, { name: "tall grass", shapes: tall }, { name: "flowers", shapes: flowers }, { name: "dry grass", hidden: true, shapes: dry }];
    } },
  { id: "tpl-plants", label: "Plants", cat: "plants", w: 900, h: 700, base: 640, note: "A bush, leaf highlights, flowers, and berries (hidden): plain, flowering or berry bushes.",
    layers: () => {
      const C: [number, number, number][] = [[450, 470, 170], [300, 540, 120], [600, 540, 120], [380, 400, 110], [530, 410, 100]];
      return [
        { name: "bush", shapes: [ell("Shadow", 450, 640, 260, 18, "#000000", 0.25), ...C.map(([x, y, r], i) => blob(`Bush ${i + 1}`, x, y, r, r * 0.85, i % 2 ? "#3e8040" : "#336e36", 0.08, 14))] },
        { name: "leaf highlights", shapes: Array.from({ length: 14 }, (_, i) => { const [x, y, r] = C[i % C.length]; return ell(`Highlight ${i + 1}`, x + rr(-r * 0.6, r * 0.3), y + rr(-r * 0.7, 0), rr(14, 26), rr(8, 14), "#6ab45a", 0.85); }) },
        { name: "flowers", shapes: Array.from({ length: 16 }, (_, i) => { const [x, y, r] = C[i % C.length]; return ell(`Flower ${i + 1}`, x + rr(-r * 0.7, r * 0.7), y + rr(-r * 0.7, r * 0.3), 10, 10, i % 2 ? "#ff7aa8" : "#ffe070"); }) },
        { name: "berries", hidden: true, shapes: Array.from({ length: 22 }, (_, i) => { const [x, y, r] = C[i % C.length]; return ell(`Berry ${i + 1}`, x + rr(-r * 0.7, r * 0.7), y + rr(-r * 0.6, r * 0.4), 7, 7, "#d02a3a"); }) },
      ];
    } },
  { id: "tpl-water", label: "Lake & water", cat: "water", w: 1400, h: 700, base: 640, note: "Shore, water, reflection, ripples & glints, reeds & stones: a plain pond or a lively lake.",
    layers: () => {
      const ripples: ShapeNode[] = [];
      for (let i = 0; i < 9; i++) { const x = rr(350, 1050), y = rr(290, 430), w = rr(40, 110); ripples.push(shape(`Ripple ${i + 1}`, `M ${pt(x - w)} ${pt(y)} Q ${pt(x)} ${pt(y - 10)} ${pt(x + w)} ${pt(y)}`, null, { stroke: { color: "#e8f4ff", width: 3 }, opacity: 0.7 })); }
      for (let i = 0; i < 8; i++) ripples.push(ell(`Glint ${i + 1}`, rr(400, 1000), rr(280, 440), rr(6, 14), 2.5, "#ffffff", 0.9));
      const reeds: ShapeNode[] = [];
      for (let i = 0; i < 8; i++) { const x = 170 + i * 22 + rr(-6, 6), h = rr(120, 200); reeds.push(line(`Reed ${i + 1}`, [[x, 470], [x + rr(-10, 10), 470 - h]], "#4a6a30", 4)); if (i % 2 === 0) reeds.push(ell(`Cattail ${i + 1}`, x + rr(-6, 6), 470 - h + 22, 6, 20, "#6a4028")); }
      for (let i = 0; i < 6; i++) reeds.push(blob(`Stone ${i + 1}`, 1090 + i * 30 + rr(-8, 8), 470 + rr(-30, 30), rr(16, 30), rr(10, 18), i % 2 ? "#8a8a92" : "#6e6e78", 0.25));
      return [
        { name: "shore", shapes: [ell("Shore", 700, 380, 640, 260, "#b8a070"), ell("Grass edge", 700, 380, 640, 260, rad(700, 380, 660, "#6a9a4a00", "#5a8a3a"))] },
        { name: "water", shapes: [ell("Water", 700, 370, 580, 210, lin(0, 160, 0, 580, "#3a7ab8", "#1e4a7a"))] },
        { name: "reflection", shapes: [ell("Sky reflection", 700, 320, 420, 80, "#8ac0e8", 0.45), ell("Light streak", 760, 360, 260, 18, "#e0f0ff", 0.4)] },
        { name: "ripples & glints", shapes: ripples },
        { name: "reeds & stones", shapes: reeds },
      ];
    } },
  { id: "tpl-props", label: "Props", cat: "props", w: 1200, h: 800, base: 740, note: "A street lamp and a bench: base shapes, shading, details, wear & dirt (hidden) and the light glow (hidden).",
    layers: () => [
      { name: "base shapes", shapes: [rect("Lamp pole", 300, 260, 22, 480, "#2e3a40"), rect("Lamp foot", 282, 700, 58, 40, "#2e3a40"), shape("Lamp head", P([[266, 262], [356, 262], [340, 210], [282, 210]]), "#2e3a40"),
        rect("Bench seat", 560, 590, 420, 26, "#8a5a3a"), rect("Bench back 1", 560, 500, 420, 22, "#8a5a3a"), rect("Bench back 2", 560, 536, 420, 22, "#8a5a3a"), rect("Leg left", 590, 616, 18, 124, "#2e3a40"), rect("Leg right", 932, 616, 18, 124, "#2e3a40")] },
      { name: "shading", shapes: [rect("Pole shade", 313, 260, 9, 480, "#000000", 0.35), rect("Seat shade", 560, 606, 420, 10, "#000000", 0.3), rect("Back shade", 560, 514, 420, 8, "#000000", 0.25), ell("Ground shadow", 770, 742, 260, 14, "#000000", 0.25)] },
      { name: "details", shapes: [ell("Lamp glass", 311, 268, 30, 10, "#f4f0d8"), rect("Lamp cap", 276, 200, 70, 12, "#1e2a30"), ...[600, 940].flatMap((x, i) => [ell(`Bolt ${i * 2 + 1}`, x, 511, 4, 4, "#c8c8c8"), ell(`Bolt ${i * 2 + 2}`, x, 547, 4, 4, "#c8c8c8")])] },
      { name: "wear & dirt", hidden: true, shapes: Array.from({ length: 12 }, (_, i) => blob(`Rust ${i + 1}`, i < 5 ? 311 + rr(-8, 8) : rr(570, 970), i < 5 ? rr(320, 700) : rr(500, 610), rr(5, 14), rr(4, 10), i % 2 ? "#8a4a28" : "#5a4030", 0.4, 8, 0.75)) },
      { name: "light glow", hidden: true, shapes: [ell("Glow", 311, 300, 220, 200, rad(311, 300, 220, "#ffd27aaa", "#ffd27a00")), ell("Lit glass", 311, 268, 30, 10, "#fff4c0"), shape("Light cone", P([[280, 275], [342, 275], [430, 740], [190, 740]]), lin(0, 275, 0, 740, "#ffe0a066", "#ffe0a000"))] },
    ] },
];

// a template as a document: a group per layer (bottom = first), a locked Guides group on top (never exported)
export function buildAssetTemplate(t: AssetTemplate, seed = 7): Doc {
  rs = seed; const d = newDoc("Template: " + t.label), s0 = emptyScene();
  let s: Scene = { ...s0, frame: { ...s0.frame, w: t.w, h: t.h, bg: "#cfd6e2" }, assetTemplate: { id: t.id, cat: t.cat } };
  const grp = (name: string, extra?: Record<string, unknown>, hidden = false, locked = false): GroupNode => ({ id: uid("g"), kind: "group", name, parent: null, visible: !hidden, locked, opacity: 1, depth: 1, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, children: [], ...(extra ? { extra } : {}) });
  for (const L of t.layers()) { const g = grp(L.name, undefined, !!L.hidden); s = addNodes(s, [g]); s = addNodes(s, L.shapes as SceneNode[], g.id); }
  const G = grp("Guides (not exported)", { guide: true }, false, true);
  s = addNodes(s, [G]);
  s = addNodes(s, [line("Base line (the item stands here)", [[0, t.base], [t.w, t.base]], "#ff3a6a", 2, 0.8), line("Centre", [[t.w / 2, t.base - 30], [t.w / 2, t.base + 30]], "#ff3a6a", 2, 0.8)], G.id);
  return { ...d, scene: s };
}
export const isGuide = (n: SceneNode | undefined) => !!(n?.extra as { guide?: boolean } | undefined)?.guide;
