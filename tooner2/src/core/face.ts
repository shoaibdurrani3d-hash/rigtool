// Face rig (phase C6, TOONER2_CHARACTER_PLAN.md section 3). A face is a group node with `extra.face` (its settings); its shapes are MADE
// from the settings (never drawn by hand), so every slider - shape, expression, age, detail - is a number that can be keyed ("face.<name>").
// The face knows the view: features sit on a ball (eyes at +-20 deg, ears at +-90...), slide round the head as it turns and hide on the far
// side (one eye from the side, none from the back, the nose sticks out in profile). Put on a character it is a PART bound to the head bone
// (it turns with the head's view, follows the pose); put on any object it is a child of it and has its own Turn slider.
// Age runs baby (0) -> child (0.25) -> teen (0.45) -> adult (0.6) -> elder (1) and changes the proportions; details (wrinkles, bags, beard,
// glasses, freckles, blush) are 0..1 amounts. Lip-sync and blinks are keys on "open" / "blink".
import type { Geom, Id, Scene, SceneNode, ShapeNode } from "./types";
import { bindPart, effView, morphGeom, rigOf, viewRig, viewSide } from "./rig";
import { autoAngles } from "./head360";
import { affApply, affInv, affMul, affScale, geomBox, worldAff } from "./geom";
import { geomToPaths, mapPaths, parseD, toD } from "./paths";

// face rig v2 (owner brief 2026-12-05): every feature part can come from an SVG SET (the owner's sheets: lip-sync mouths, the chibi hair /
// eyes / brows / mouths) - a picture picker + a slider that morphs between the drawings - and every part has position / size / turn /
// opacity and a line <-> shape switch. All numbers are keyable ("face.<part>V", "face.<part>X" ...).
export const PARTS = ["hair", "eyes", "brows", "mouth", "nose", "ears"] as const;
export type PartKey = (typeof PARTS)[number];
type PartFields = { [K in PartKey as `${K}Set`]: string } & { [K in PartKey as `${K}V` | `${K}Dx` | `${K}Dy` | `${K}Sc` | `${K}Rot` | `${K}Op` | `${K}Line`]: number };
export interface HeadShape { d: string; mode: "cut" | "add" }      // erase from / add to the head (face units)
export interface PieceEdit { d?: string; op?: number; fill?: string | null; stroke?: { color: string; width: number } | null }      // a face piece edited by hand (pen, liquify, transform, Properties)
export interface FaceParams extends PartFields {
  gender: "neutral" | "female" | "male"; detail: number;      // detail 0 = flat (dots and lines) .. 1 = detailed (lids, lashes, irises, shading)
  headShapes?: HeadShape[]; edits?: Record<string, PieceEdit>;
  size: number;                                     // head radius (character units)
  head: "round" | "oval" | "square" | "long" | "heart" | "chibi" | "none"; headW: number; headH: number; jaw: number;
  eyes: "dot" | "oval" | "anime" | "cartoon" | "happy"; eyeSize: number; eyeSpacing: number; eyeY: number; eyeTilt: number; lids: number;
  brows: "none" | "line" | "thick" | "angled"; browThick: number; browY: number; browTilt: number;
  mouth: "line" | "smile" | "lips" | "cartoon"; mouthWidth: number; mouthY: number; lipThick: number;
  nose: "none" | "dot" | "button" | "line" | "big"; noseSize: number; noseY: number;
  ears: "none" | "round" | "pointy" | "cat"; earSize: number;
  hair: "none" | "short" | "spiky" | "bob" | "long" | "sidepart" | "bald" | "bun"; hairLen: number;
  special: "none" | "muzzle" | "beak";
  blink: number; lookX: number; lookY: number; smile: number; open: number; angry: number; sad: number; surprise: number;
  age: number; wrinkles: number; bags: number; beard: number; moustache: number; glasses: "none" | "round" | "square"; glassesOn: number; freckles: number; blush: number;
  turn: number; lineWidth: number;
  sNose: number; sBrows: number; sEars: number; sExtra: number;      // drawn slot states (C7) of the slots with no expression driving them
  drawn?: Partial<Record<SlotId, DrawnStroke[][]>>;      // Build canvas drawings: per slot, its states (each a list of strokes, in face units)
  host?: Id;      // face on anything: the object it sits on (follows its sway)
  skin: string; hairColor: string; eyeColor: string; lip: string; line: string;
}
export const DEFAULT_FACE: FaceParams = {
  gender: "neutral", detail: 0.5,
  hairSet: "", hairV: 0, hairDx: 0, hairDy: 0, hairSc: 1, hairRot: 0, hairOp: 1, hairLine: 0,
  eyesSet: "", eyesV: 0, eyesDx: 0, eyesDy: 0, eyesSc: 1, eyesRot: 0, eyesOp: 1, eyesLine: 0,
  browsSet: "", browsV: 0, browsDx: 0, browsDy: 0, browsSc: 1, browsRot: 0, browsOp: 1, browsLine: 0,
  mouthSet: "", mouthV: 0, mouthDx: 0, mouthDy: 0, mouthSc: 1, mouthRot: 0, mouthOp: 1, mouthLine: 0,
  noseSet: "", noseV: 0, noseDx: 0, noseDy: 0, noseSc: 1, noseRot: 0, noseOp: 1, noseLine: 0,
  earsSet: "", earsV: 0, earsDx: 0, earsDy: 0, earsSc: 1, earsRot: 0, earsOp: 1, earsLine: 0,
  size: 30, head: "round", headW: 1, headH: 1, jaw: 0.5,
  eyes: "cartoon", eyeSize: 1, eyeSpacing: 0.36, eyeY: -0.05, eyeTilt: 0, lids: 0.4,
  brows: "line", browThick: 0.5, browY: 0.32, browTilt: 0,
  mouth: "smile", mouthWidth: 0.55, mouthY: 0.45, lipThick: 0.4,
  nose: "button", noseSize: 0.5, noseY: 0.18,
  ears: "round", earSize: 0.5,
  hair: "short", hairLen: 0.5,
  special: "none",
  blink: 0, lookX: 0, lookY: 0, smile: 0.3, open: 0, angry: 0, sad: 0, surprise: 0,
  age: 0.6, wrinkles: 0, bags: 0, beard: 0, moustache: 0, glasses: "round", glassesOn: 0, freckles: 0, blush: 0,
  turn: 0, lineWidth: 0.06, sNose: 0, sBrows: 0, sEars: 0, sExtra: 0,
  skin: "#f4d6b8", hairColor: "#4a2f1b", eyeColor: "#3b6fb6", lip: "#c0605a", line: "#1c1c24",
};
// the numbers that can be keyed (timeline rows / key buttons): expressions first
export const FACE_KEYS: [keyof FaceParams, string, number, number][] = [
  ["blink", "Blink", 0, 1], ["open", "Mouth open", 0, 1], ["smile", "Smile", -1, 1], ["angry", "Angry", 0, 1], ["sad", "Sad", 0, 1], ["surprise", "Surprise", 0, 1],
  ["lookX", "Look left / right", -1, 1], ["lookY", "Look up / down", -1, 1], ["turn", "Turn (own)", -180, 180],
  ["age", "Age", 0, 1], ["wrinkles", "Wrinkles", 0, 1], ["bags", "Eye bags", 0, 1], ["beard", "Beard", 0, 1], ["moustache", "Moustache", 0, 1], ["glassesOn", "Glasses", 0, 1], ["freckles", "Freckles", 0, 1], ["blush", "Blush", 0, 1],
  ["headW", "Head width", 0.6, 1.5], ["headH", "Head height", 0.6, 1.5], ["jaw", "Jaw", 0, 1],
  ["eyeSize", "Eye size", 0.4, 2], ["eyeSpacing", "Eye spacing", 0.15, 0.6], ["eyeY", "Eye height", -0.4, 0.3], ["eyeTilt", "Eye tilt", -30, 30], ["lids", "Lid lines", 0, 1],
  ["browThick", "Brow thickness", 0, 1], ["browY", "Brow height", 0.15, 0.6], ["browTilt", "Brow tilt", -30, 30],
  ["mouthWidth", "Mouth width", 0.2, 1], ["mouthY", "Mouth height", 0.2, 0.75], ["lipThick", "Lips", 0, 1],
  ["noseSize", "Nose size", 0, 1.5], ["noseY", "Nose height", -0.1, 0.4], ["earSize", "Ear size", 0, 1.5], ["hairLen", "Hair length", 0, 1], ["lineWidth", "Line width", 0.01, 0.15],
  ["sBrows", "Drawn brows (states)", 0, 1], ["sNose", "Drawn nose (states)", 0, 1], ["sEars", "Drawn ears (states)", 0, 1], ["sExtra", "Drawn extra (states)", 0, 1],
  ["detail", "Detail (flat - detailed)", 0, 1],
];
export const PART_LABEL: Record<PartKey, string> = { hair: "Hair", eyes: "Eyes", brows: "Brows", mouth: "Mouth / lips", nose: "Nose", ears: "Ears" };
for (const p of PARTS) FACE_KEYS.push([`${p}V`, `${PART_LABEL[p]}: drawing`, 0, 60], [`${p}Dx`, `${PART_LABEL[p]}: left / right`, -1, 1], [`${p}Dy`, `${PART_LABEL[p]}: up / down`, -1, 1], [`${p}Sc`, `${PART_LABEL[p]}: size`, 0.2, 3], [`${p}Rot`, `${PART_LABEL[p]}: turn`, -180, 180], [`${p}Op`, `${PART_LABEL[p]}: opacity`, 0, 1]);
// Build canvas (C7): the slots you can draw. Drawing a slot several times = the states of its slider (0 = first drawing, 1 = last, morphing
// between); a drawn slot replaces the made feature. The eyes follow Blink (open -> closed), the mouth follows Mouth open (so lip-sync drives it)
export type SlotId = "eyeL" | "eyeR" | "mouth" | "nose" | "brows" | "ears" | "extra";
export interface DrawnStroke { d: string; fill: string | null; stroke: string | null; w: number }
export const BUILD_SLOTS: { id: SlotId; label: string; drive: keyof FaceParams; hides: RegExp }[] = [
  { id: "eyeL", label: "Left eye", drive: "blink", hides: /^(Eye white|Iris|Pupil|Shine|Lid|Bag|Crow's feet|Eye) L$/ },
  { id: "eyeR", label: "Right eye", drive: "blink", hides: /^(Eye white|Iris|Pupil|Shine|Lid|Bag|Crow's feet|Eye) R$/ },
  { id: "mouth", label: "Mouth", drive: "open", hides: /^(Mouth|Teeth|Tongue|Beak top|Beak bottom|Smile line)$/ },
  { id: "nose", label: "Nose", drive: "sNose", hides: /^(Nose|Animal nose)$/ },
  { id: "brows", label: "Brows", drive: "sBrows", hides: /^Brow [LR]$/ },
  { id: "ears", label: "Ears", drive: "sEars", hides: /^Ear [LR]$/ },
  { id: "extra", label: "Extra", drive: "sExtra", hides: /^\b$/ },
];
// the gallery: ready faces (a style = a set of settings)
export const FACE_STYLES: { id: string; label: string; p: Partial<FaceParams> }[] = [
  { id: "round", label: "Round", p: { head: "round", eyes: "cartoon", mouth: "smile", nose: "button", hair: "short" } },
  { id: "oval", label: "Oval", p: { head: "oval", headH: 1.12, eyes: "oval", mouth: "lips", nose: "line", hair: "sidepart", brows: "thick" } },
  { id: "square", label: "Square jaw", p: { head: "square", jaw: 0.9, eyes: "dot", brows: "thick", browThick: 0.8, mouth: "line", nose: "big", hair: "short" } },
  { id: "long", label: "Long", p: { head: "long", headH: 1.25, headW: 0.85, eyes: "oval", eyeSize: 0.8, mouth: "line", nose: "line", noseSize: 0.9, hair: "short" } },
  { id: "heart", label: "Heart", p: { head: "heart", jaw: 0.15, eyes: "anime", mouth: "smile", nose: "dot", hair: "bob", lids: 0.7 } },
  { id: "chibi", label: "Chibi", p: { head: "chibi", headW: 1.15, eyes: "anime", eyeSize: 1.5, eyeY: 0.08, eyeSpacing: 0.4, mouth: "smile", mouthWidth: 0.3, mouthY: 0.5, nose: "none", hair: "spiky", blush: 0.6, age: 0.3 } },
  { id: "western", label: "Western cartoon", p: { head: "round", eyes: "cartoon", eyeSize: 1.25, eyeSpacing: 0.2, mouth: "cartoon", nose: "big", noseSize: 1, ears: "round", earSize: 0.8, hair: "short" } },
  { id: "anime", label: "Anime", p: { head: "heart", eyes: "anime", eyeSize: 1.3, eyeY: 0.02, mouth: "line", mouthWidth: 0.25, nose: "dot", noseSize: 0.2, hair: "spiky", hairLen: 0.8, lids: 0.8 } },
  { id: "muzzle", label: "Animal muzzle", p: { head: "round", special: "muzzle", ears: "cat", earSize: 1, eyes: "oval", nose: "none", mouth: "smile", hair: "none", skin: "#c8925a" } },
  { id: "beak", label: "Bird beak", p: { head: "round", special: "beak", ears: "none", eyes: "dot", eyeSpacing: 0.3, nose: "none", hair: "none", brows: "none", skin: "#f2c94c" } },
];
export const faceOf = (n: SceneNode | undefined): FaceParams | null => ((n?.extra as { face?: FaceParams } | undefined)?.face ?? null);

// ---- drawing helpers (face units: head radius 1, y down) ----
type Piece = { name: string; d: string; fill: string | null; stroke: string | null; w: number; op?: number; eo?: boolean; part?: PartKey | "head" };
const f = (v: number) => (Math.round(v * 1000) / 1000).toString();
const ell = (cx: number, cy: number, rx: number, ry: number, rot = 0) => {
  const k = 0.5523, c = Math.cos((rot * Math.PI) / 180), s = Math.sin((rot * Math.PI) / 180), P = (x: number, y: number) => `${f(cx + x * c - y * s)} ${f(cy + x * s + y * c)}`;
  return `M ${P(rx, 0)} C ${P(rx, ry * k)} ${P(rx * k, ry)} ${P(0, ry)} C ${P(-rx * k, ry)} ${P(-rx, ry * k)} ${P(-rx, 0)} C ${P(-rx, -ry * k)} ${P(-rx * k, -ry)} ${P(0, -ry)} C ${P(rx * k, -ry)} ${P(rx, -ry * k)} ${P(rx, 0)} Z`;
};
const poly = (pts: [number, number][], closed = true) => "M " + pts.map((p) => f(p[0]) + " " + f(p[1])).join(" L ") + (closed ? " Z" : "");
const curve = (x0: number, y0: number, cx: number, cy: number, x1: number, y1: number) => `M ${f(x0)} ${f(y0)} Q ${f(cx)} ${f(cy)} ${f(x1)} ${f(y1)}`;
const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
const mixHex = (a: string, b: string, u: number) => { const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); const A = p(a), B = p(b); return "#" + A.map((v, i) => Math.round(lerp(v, B[i], u)).toString(16).padStart(2, "0")).join(""); };

// the face's pieces for a view angle a (0 front, 90 side facing right, 180 back) - in face units (radius 1)
export function facePieces(P0: FaceParams, a0: number): Piece[] {
  // gender: female = bigger eyes, stronger lashes, fuller lips, softer jaw, finer brows; male = smaller eyes, thicker brows, wider jaw, bigger nose
  const gF = P0.gender === "female", gM = P0.gender === "male";
  const flat = (P0.detail ?? 0.5) < 0.2;      // flat style: dots and lines
  if (flat) P0 = { ...P0, eyes: P0.eyes === "happy" ? "happy" : "dot", nose: P0.nose === "none" ? "none" : "dot", mouth: P0.mouth === "lips" || P0.mouth === "cartoon" ? "smile" : P0.mouth, brows: P0.brows === "none" ? "none" : "line", lids: 0 };
  const P: FaceParams = gF ? { ...P0, eyeSize: P0.eyeSize * 1.12, lids: Math.min(1, P0.lids + 0.3), lipThick: Math.min(1, P0.lipThick + 0.3), jaw: P0.jaw * 0.6, browThick: P0.browThick * 0.65, noseSize: P0.noseSize * 0.85 }
    : gM ? { ...P0, eyeSize: P0.eyeSize * 0.92, browThick: Math.min(1, P0.browThick * 1.4 + 0.1), jaw: Math.max(P0.jaw, 0.72), noseSize: P0.noseSize * 1.15, lipThick: P0.lipThick * 0.6 } : P0;
  const a = a0 + P.turn, out: Piece[] = [], LW = P.lineWidth, ink = P.line;
  // age: baby big low eyes, round wide head, small nose / mouth; elder narrower eyes, bigger nose / ears, thin lips, wrinkles, grey hair
  const ag = Math.max(0, Math.min(1, P.age)), baby = Math.max(0, 1 - ag / 0.45), old = Math.max(0, (ag - 0.65) / 0.35);
  const eyeK = P.eyeSize * (1 + 0.45 * baby - 0.12 * old) * (1 + 0.25 * P.surprise), eyeY = P.eyeY + 0.14 * baby, noseK = P.noseSize * (1 - 0.5 * baby + 0.35 * old);
  const earK = P.earSize * (1 + 0.3 * old), lipK = P.lipThick * (1 - 0.6 * old), mouthW = P.mouthWidth * (1 - 0.25 * baby);
  const hw = P.headW * (1 + 0.12 * baby), hh = P.headH * (1 - 0.06 * baby + 0.03 * old);
  const wr = Math.min(1, P.wrinkles + 0.8 * old), hairC = mixHex(P.hairColor, "#c9c9cf", Math.min(1, old * 1.2)), bags = Math.min(1, P.bags + 0.6 * old);
  // a feature on the ball: yaw phi (deg), height y -> screen x, how much it faces us (cos), visible?
  const at = (phi: number) => { const r = ((phi + a) * Math.PI) / 180; return { x: Math.sin(r) * hw, c: Math.cos(r) }; };
  const vis = (c: number) => c > 0.12;
  // head (behind: back hair, ears on the far side)
  const H = (): string => {
    if (P.head === "square") { const w = hw * 0.95, h = hh; return poly([[-w, -h * 0.85], [w, -h * 0.85], [w * (0.98 - 0.1 * (1 - P.jaw)), h * 0.75], [w * 0.55, h], [-w * 0.55, h], [-w * (0.98 - 0.1 * (1 - P.jaw)), h * 0.75]]).replace(/ L /g, " L "); }
    if (P.head === "heart") return `M 0 ${f(hh)} C ${f(hw * 0.5)} ${f(hh * 0.85)} ${f(hw * 1.05)} ${f(hh * 0.15)} ${f(hw)} ${f(-hh * 0.25)} C ${f(hw * 0.95)} ${f(-hh * 1.05)} ${f(-hw * 0.95)} ${f(-hh * 1.05)} ${f(-hw)} ${f(-hh * 0.25)} C ${f(-hw * 1.05)} ${f(hh * 0.15)} ${f(-hw * 0.5)} ${f(hh * 0.85)} 0 ${f(hh)} Z`;
    const ry = P.head === "oval" ? hh * 1.1 : P.head === "long" ? hh * 1.2 : P.head === "chibi" ? hh * 0.92 : hh, rx = P.head === "chibi" ? hw * 1.1 : hw;
    if (P.jaw === 0.5 || P.head === "chibi") return ell(0, 0, rx, ry);
    const j = P.jaw;      // jaw: 0 = pointed chin, 1 = wide square jaw
    return `M ${f(rx)} 0 C ${f(rx)} ${f(ry * (0.4 + 0.3 * j))} ${f(rx * (0.25 + 0.5 * j))} ${f(ry)} 0 ${f(ry)} C ${f(-rx * (0.25 + 0.5 * j))} ${f(ry)} ${f(-rx)} ${f(ry * (0.4 + 0.3 * j))} ${f(-rx)} 0 C ${f(-rx)} ${f(-ry * 0.55)} ${f(-rx * 0.55)} ${f(-ry)} 0 ${f(-ry)} C ${f(rx * 0.55)} ${f(-ry)} ${f(rx)} ${f(-ry * 0.55)} ${f(rx)} 0 Z`;
  };
  if (P.hair === "long" || P.hair === "bob" || P.hair === "bun") {
    const len = P.hair === "long" ? 0.7 + 0.8 * P.hairLen : P.hair === "bob" ? 0.35 + 0.3 * P.hairLen : 0.1;
    out.push({ name: "Hair back", d: `M ${f(-hw * 1.12)} ${f(-0.2)} C ${f(-hw * 1.2)} ${f(-1.25 * hh)} ${f(hw * 1.2)} ${f(-1.25 * hh)} ${f(hw * 1.12)} ${f(-0.2)} L ${f(hw * 1.08)} ${f(len - 0.12)} Q ${f(hw * 1.05)} ${f(len)} ${f(hw * 0.8)} ${f(len)} L ${f(-hw * 0.8)} ${f(len)} Q ${f(-hw * 1.05)} ${f(len)} ${f(-hw * 1.08)} ${f(len - 0.12)} Z`, fill: hairC, stroke: ink, w: LW });
    if (P.hair === "bun") { const b = at(180); out.push({ name: "Bun", d: ell(b.x * 0.6, -hh * 1.05, 0.38, 0.32), fill: hairC, stroke: ink, w: LW }); }
  }
  const ear = (side: 1 | -1) => { const e = at(90 * side); if (P.ears === "none" || e.c < -0.35 || earK <= 0.01) return; const x = Math.sign(e.x || side) * Math.min(Math.abs(e.x), hw) * 0.98, w = 0.22 * earK * (0.4 + 0.6 * Math.abs(Math.sin(((90 * side + a) * Math.PI) / 180)) * 0 + 0.6), h = 0.3 * earK;
    const front = Math.abs(Math.cos(((90 * side + a) * Math.PI) / 180)) < 0.5 ? 1 : 0.6;
    if (P.ears === "cat") { const t = at(50 * side); if (t.c < -0.95) return; const cx = t.x * 0.8, k = earK, w = 0.28 * k * (0.4 + 0.6 * Math.abs(t.c)); out.push({ name: side > 0 ? "Ear L" : "Ear R", d: poly([[cx - w, -0.62 * hh], [cx + Math.sign(cx || side) * 0.08 * k, -hh - 0.42 * k], [cx + w, -0.62 * hh]]), fill: P.skin, stroke: ink, w: LW }); return; }
    else if (P.ears === "pointy") out.push({ name: side > 0 ? "Ear L" : "Ear R", d: poly([[x, -0.12], [x + Math.sign(x || side) * 0.45 * earK, -0.4 - 0.2 * earK], [x, 0.22]]), fill: P.skin, stroke: ink, w: LW });
    else out.push({ name: side > 0 ? "Ear L" : "Ear R", d: ell(x, 0.05, w * front, h), fill: P.skin, stroke: ink, w: LW });
  };
  // ears behind the head when they are on the far half
  const earBack: (1 | -1)[] = [], earFront: (1 | -1)[] = [];
  for (const sd of [1, -1] as const) (at(90 * sd).c < 0 ? earBack : earFront).push(sd);
  for (const sd of earBack) ear(sd);
  if (P.head !== "none") out.push({ name: "Head", d: H(), fill: P.skin, stroke: ink, w: LW });
  for (const sd of earFront) ear(sd);
  // muzzle (animal) / beak (bird)
  const nz = at(0);
  if (P.special === "muzzle" && vis(nz.c)) out.push({ name: "Muzzle", d: ell(nz.x * 0.9, 0.42 * hh, 0.5 * hw * (0.5 + 0.5 * nz.c), 0.36 * hh), fill: mixHex(P.skin, "#ffffff", 0.55), stroke: ink, w: LW });
  // eyes
  const eye = (side: 1 | -1) => {
    const phi = side * (Math.asin(Math.min(0.9, P.eyeSpacing)) * 180) / Math.PI, e = at(phi); if (!vis(e.c)) return;
    const k = 0.17 * eyeK, rx = k * (0.35 + 0.65 * e.c), ry = k * 1.15, y = eyeY * hh, x = e.x, open = Math.max(0.04, 1 - P.blink) * (1 + 0.2 * P.surprise), tilt = P.eyeTilt * side * -1 + P.angry * 12 * side - P.sad * 8 * side;
    const lx = P.lookX * rx * 0.45, ly = P.lookY * ry * 0.4, nm = side > 0 ? "L" : "R";
    if (P.eyes === "happy" || open < 0.12) { out.push({ name: "Eye " + nm, d: curve(x - rx, y + (P.eyes === "happy" ? 0.03 : 0), x, y - (P.eyes === "happy" ? ry * 0.7 : -ry * 0.15), x + rx, y + (P.eyes === "happy" ? 0.03 : 0)), fill: null, stroke: ink, w: LW * 1.1 }); return; }
    if (P.eyes === "dot") { out.push({ name: "Eye " + nm, d: ell(x + lx * 0.5, y + ly * 0.5, rx * 0.55, ry * 0.65 * open, tilt), fill: ink, stroke: null, w: 0 }); return; }
    const sy = (P.eyes === "anime" ? 1.35 : 1) * open;
    out.push({ name: "Eye white " + nm, d: ell(x, y, rx, ry * sy, tilt), fill: "#ffffff", stroke: ink, w: LW * 0.9 });
    const ir = P.eyes === "anime" ? 0.72 : P.eyes === "cartoon" ? 0.5 : 0.62, iy = Math.min(ry * sy, ry * ir);
    out.push({ name: "Iris " + nm, d: ell(x + lx, y + ly, rx * ir, iy, tilt), fill: P.eyes === "cartoon" ? ink : P.eyeColor, stroke: null, w: 0 });
    if (P.eyes !== "cartoon") out.push({ name: "Pupil " + nm, d: ell(x + lx, y + ly, rx * ir * 0.45, iy * 0.5, tilt), fill: ink, stroke: null, w: 0 });
    out.push({ name: "Shine " + nm, d: ell(x + lx - rx * 0.2, y + ly - iy * 0.35, rx * 0.16, rx * 0.16), fill: "#ffffff", stroke: null, w: 0 });
    if (P.lids > 0.02) out.push({ name: "Lid " + nm, d: curve(x - rx * 1.05, y - ry * sy * 0.55, x, y - ry * sy * 1.25, x + rx * 1.05, y - ry * sy * 0.55), fill: null, stroke: ink, w: LW * (0.6 + P.lids) });
    if (bags > 0.02) out.push({ name: "Bag " + nm, d: curve(x - rx * 0.8, y + ry * sy * 1.05, x, y + ry * sy * 1.55, x + rx * 0.8, y + ry * sy * 1.05), fill: null, stroke: ink, w: LW * 0.6, op: bags });
    if (wr > 0.05 && e.c > 0.4) out.push({ name: "Crow's feet " + nm, d: poly([[x + side * rx * 1.25, y - 0.03], [x + side * rx * 1.6, y - 0.08], [x + side * rx * 1.25, y + 0.02], [x + side * rx * 1.6, y + 0.04]], false), fill: null, stroke: ink, w: LW * 0.5, op: wr });
  };
  eye(1); eye(-1);
  // brows
  if (P.brows !== "none") for (const side of [1, -1] as const) {
    const phi = side * (Math.asin(Math.min(0.9, P.eyeSpacing)) * 180) / Math.PI, e = at(phi); if (!vis(e.c)) continue;
    const w = 0.2 * eyeK * (0.35 + 0.65 * e.c), y = (eyeY - P.browY - 0.12 * P.surprise + 0.04 * P.angry) * hh, inner = (P.angry * 0.12 - P.sad * 0.1 - P.browTilt / 200) * side * 0, x = e.x;
    const inY = y + P.angry * 0.1 - P.sad * 0.08, outY = y - P.angry * 0.03 + P.sad * 0.06 - P.browTilt / 150;
    const xi = x - side * w * (P.brows === "angled" ? 1 : 0.9), xo = x + side * w; void inner;
    const th = (P.brows === "thick" ? 0.07 : 0.035) * (0.4 + P.browThick);
    if (P.brows === "line") out.push({ name: side > 0 ? "Brow L" : "Brow R", d: curve(xi, inY, x, Math.min(inY, outY) - 0.05, xo, outY), fill: null, stroke: ink, w: LW * (0.8 + 1.2 * P.browThick) });
    else out.push({ name: side > 0 ? "Brow L" : "Brow R", d: poly([[xi, inY - th], [x, Math.min(inY, outY) - th - 0.04], [xo, outY - th * 0.6], [xo, outY + th * 0.4], [x, Math.min(inY, outY) + th * 0.6 - 0.03], [xi, inY + th]]), fill: hairC, stroke: null, w: 0 });
  }
  // nose (sticks out in profile)
  const ns = at(0), prof = Math.abs(Math.sin((a * Math.PI) / 180));
  if (P.nose !== "none" && P.special !== "beak" && P.special !== "muzzle" && ns.c > -0.05) {
    const y = P.noseY * hh, k = 0.1 * noseK, x = ns.x + Math.sign(ns.x) * prof * k * 0.9;
    if (prof > 0.75 && P.nose !== "dot") out.push({ name: "Nose", d: poly([[ns.x * 0.97, y - k * 1.6], [x + Math.sign(ns.x) * k * 0.8, y + k * 0.4], [ns.x * 0.97, y + k * 0.7]]), fill: P.skin, stroke: ink, w: LW });
    else if (P.nose === "dot") out.push({ name: "Nose", d: ell(x, y, k * 0.35, k * 0.25), fill: ink, stroke: null, w: 0 });
    else if (P.nose === "line") out.push({ name: "Nose", d: poly([[x + 0.02, y - k * 1.6], [x - k * 0.5, y + k * 0.3], [x + k * 0.3, y + k * 0.4]], false), fill: null, stroke: ink, w: LW * 0.8 });
    else if (P.nose === "big") out.push({ name: "Nose", d: ell(x, y, k * 1.2 * (0.5 + 0.5 * ns.c), k), fill: mixHex(P.skin, "#d08070", 0.35), stroke: ink, w: LW });
    else out.push({ name: "Nose", d: ell(x, y, k * 0.7 * (0.5 + 0.5 * ns.c), k * 0.55), fill: mixHex(P.skin, "#d08070", 0.25), stroke: ink, w: LW * 0.7 });
  }
  if (P.special === "muzzle" && vis(nz.c)) out.push({ name: "Animal nose", d: poly([[nz.x * 0.9 - 0.1, 0.22 * hh], [nz.x * 0.9 + 0.1, 0.22 * hh], [nz.x * 0.9, 0.33 * hh]]), fill: ink, stroke: null, w: 0 });
  // mouth: corners go up with a smile, down when sad; it opens (lip-sync) - a dark gap with a lower lip curve
  const m = at(0);
  if (P.special === "beak" && m.c > -0.1) { const bx = m.x, dir = Math.sign(bx) || 1, len = 0.3 + 0.35 * prof, op = P.open * 0.25; out.push({ name: "Beak top", d: poly([[bx - 0.18 * (1 - prof), 0.2], [bx + dir * len * prof + (1 - prof) * 0.18, 0.28], [bx - (1 - prof) * 0.0, 0.42 - op * 0.3]]), fill: "#f39c12", stroke: ink, w: LW }); if (op > 0.01) out.push({ name: "Beak bottom", d: poly([[bx - 0.12 * (1 - prof), 0.4], [bx + dir * len * prof * 0.8 + (1 - prof) * 0.12, 0.42 + op], [bx, 0.5 + op]]), fill: "#e67e22", stroke: ink, w: LW }); }
  else if (vis(m.c) || prof > 0.85) {
    const w = 0.5 * mouthW * (0.3 + 0.7 * Math.max(0.15, m.c)), y = P.mouthY * hh + (P.special === "muzzle" ? 0.1 : 0), x = m.x * (P.special === "muzzle" ? 0.9 : 1);
    const sm = P.smile - P.sad * 0.8 - P.angry * 0.3, cy = y - sm * 0.12, open = Math.max(0, P.open + P.surprise * 0.5) * 0.3 * (1 - 0.25 * baby), round = P.surprise;
    const wx = w * (1 - 0.45 * round);
    if (open > 0.015) {
      const top = cy + sm * 0.02, bottom = y + open + Math.max(0, sm) * 0.06;
      out.push({ name: "Mouth", d: `M ${f(x - wx)} ${f(cy)} Q ${f(x)} ${f(top - 0.02 - sm * 0.05)} ${f(x + wx)} ${f(cy)} Q ${f(x)} ${f(bottom + 0.05)} ${f(x - wx)} ${f(cy)} Z`, fill: "#5a1e1e", stroke: ink, w: LW });
      if (P.mouth === "cartoon" || P.mouth === "lips") out.push({ name: "Tongue", d: ell(x, bottom - open * 0.25, wx * 0.5, open * 0.25), fill: "#d9534f", stroke: null, w: 0 });
      if (P.mouth === "cartoon") out.push({ name: "Teeth", d: `M ${f(x - wx * 0.7)} ${f(cy + 0.01)} Q ${f(x)} ${f(top - 0.01)} ${f(x + wx * 0.7)} ${f(cy + 0.01)} L ${f(x + wx * 0.6)} ${f(cy + 0.05)} Q ${f(x)} ${f(top + 0.04)} ${f(x - wx * 0.6)} ${f(cy + 0.05)} Z`, fill: "#ffffff", stroke: null, w: 0 });
    } else if (P.mouth === "lips") {
      const t = 0.03 + 0.06 * lipK;
      out.push({ name: "Mouth", d: `M ${f(x - wx)} ${f(cy)} Q ${f(x - wx * 0.4)} ${f(y - t * 1.3 - sm * 0.06)} ${f(x)} ${f(y - t * 0.8 - sm * 0.06)} Q ${f(x + wx * 0.4)} ${f(y - t * 1.3 - sm * 0.06)} ${f(x + wx)} ${f(cy)} Q ${f(x)} ${f(y + t * 1.6 + sm * 0.08)} ${f(x - wx)} ${f(cy)} Z`, fill: P.lip, stroke: ink, w: LW * 0.7 });
    } else out.push({ name: "Mouth", d: curve(x - wx, cy, x, y + sm * 0.14, x + wx, cy), fill: null, stroke: ink, w: LW * (P.mouth === "line" ? 0.9 : 1.1) });
    if (wr > 0.25 && m.c > 0.5) for (const side of [1, -1]) out.push({ name: "Smile line", d: curve(x + side * wx * 1.2, y - 0.2, x + side * wx * 1.45, y - 0.05, x + side * wx * 1.25, y + 0.08), fill: null, stroke: ink, w: LW * 0.5, op: (wr - 0.25) / 0.75 });
  }
  // beard / moustache / freckles / blush / forehead lines
  if (P.beard > 0.02 && m.c > -0.3) out.push({ name: "Beard", d: `M ${f(-hw * 0.95)} ${f(0.05)} C ${f(-hw * 0.9)} ${f(hh * 1.25 + 0.2 * P.beard)} ${f(hw * 0.9)} ${f(hh * 1.25 + 0.2 * P.beard)} ${f(hw * 0.95)} ${f(0.05)} C ${f(hw * 0.6)} ${f(0.5)} ${f(m.x + 0.3)} ${f(P.mouthY * hh + 0.12)} ${f(m.x)} ${f(P.mouthY * hh + 0.1)} C ${f(m.x - 0.3)} ${f(P.mouthY * hh + 0.12)} ${f(-hw * 0.6)} ${f(0.5)} ${f(-hw * 0.95)} ${f(0.05)} Z`, fill: hairC, stroke: null, w: 0, op: Math.min(1, P.beard * 1.4) });
  if (P.moustache > 0.02 && vis(m.c)) { const y = P.mouthY * hh - 0.08, w = 0.28 * (0.4 + 0.6 * m.c); out.push({ name: "Moustache", d: `M ${f(m.x - w)} ${f(y + 0.06)} Q ${f(m.x - w * 0.5)} ${f(y - 0.08)} ${f(m.x)} ${f(y - 0.02)} Q ${f(m.x + w * 0.5)} ${f(y - 0.08)} ${f(m.x + w)} ${f(y + 0.06)} Q ${f(m.x)} ${f(y + 0.02)} ${f(m.x - w)} ${f(y + 0.06)} Z`, fill: hairC, stroke: null, w: 0, op: Math.min(1, P.moustache * 1.4) }); }
  if (P.freckles > 0.02) for (const side of [1, -1]) { const e = at(side * 32); if (!vis(e.c)) continue; for (const [dx, dy] of [[0, 0], [0.07, 0.04], [-0.05, 0.05], [0.03, 0.09], [-0.08, -0.01]]) out.push({ name: "Freckle", d: ell(e.x + dx * e.c, (P.noseY + 0.08 + dy) * hh, 0.018, 0.018), fill: "#a0522d", stroke: null, w: 0, op: P.freckles }); }
  if (P.blush > 0.02) for (const side of [1, -1]) { const e = at(side * 38); if (!vis(e.c)) continue; out.push({ name: "Blush", d: ell(e.x, (eyeY + 0.3) * hh, 0.13 * e.c + 0.02, 0.07), fill: "#ff7b8a", stroke: null, w: 0, op: P.blush * 0.7 }); }
  if (wr > 0.05 && nz.c > 0.2) for (const k of [0, 1, 2]) out.push({ name: "Forehead line", d: curve(nz.x * 0.6 - 0.32, -0.55 * hh - k * 0.1, nz.x * 0.6, -0.6 * hh - k * 0.1, nz.x * 0.6 + 0.32, -0.55 * hh - k * 0.1), fill: null, stroke: ink, w: LW * 0.45, op: wr * (k < 2 ? 1 : Math.max(0, wr - 0.4)) });
  // hair on top (front) - its parting / fringe slides with the view
  if (P.hair !== "none" && P.hair !== "bun") {
    const fr = at(0), top = -hh, sideL = -hw * 1.03, sideR = hw * 1.03, fy = P.hair === "bald" ? -0.55 * hh : -0.45 * hh + (P.hair === "long" || P.hair === "bob" ? 0.05 : 0);
    if (P.hair === "bald") out.push({ name: "Hair", d: `M ${f(sideL)} ${f(-0.1)} C ${f(sideL)} ${f(-0.45)} ${f(sideL * 0.8)} ${f(-0.5)} ${f(sideL * 0.75)} ${f(-0.42)} L ${f(sideL * 0.85)} ${f(0.05)} Z M ${f(sideR)} ${f(-0.1)} C ${f(sideR)} ${f(-0.45)} ${f(sideR * 0.8)} ${f(-0.5)} ${f(sideR * 0.75)} ${f(-0.42)} L ${f(sideR * 0.85)} ${f(0.05)} Z`, fill: hairC, stroke: ink, w: LW * 0.7 });
    else {
      const px = fr.x * 0.55 + (P.hair === "sidepart" ? 0.3 * Math.max(0.2, fr.c) : 0), spikes = P.hair === "spiky";
      const pts: string[] = [`M ${f(sideL)} ${f(0)}`, `C ${f(sideL * 1.05)} ${f(top * 1.25)} ${f(sideR * 1.05)} ${f(top * 1.25)} ${f(sideR)} ${f(0)}`];
      if (spikes) { const n = 6; for (let i = 0; i <= n; i++) { const u = i / n, x = lerp(sideR, sideL, u), y = fy - (i % 2 ? 0.05 : -0.08) - 0.1 * Math.sin(u * Math.PI); pts.push(`L ${f(x)} ${f(y)}`); } }
      else pts.push(`C ${f(sideR * 0.95)} ${f(fy + 0.1)} ${f(px + 0.3)} ${f(fy - 0.1)} ${f(px)} ${f(fy - 0.15)}`, `C ${f(px - 0.25)} ${f(fy)} ${f(sideL * 0.9)} ${f(fy + 0.15)} ${f(sideL)} ${f(0)}`);
      if (fr.c < -0.2) out.push({ name: "Hair", d: H(), fill: hairC, stroke: ink, w: LW });      // from the back: the back of the head is hair
      else out.push({ name: "Hair", d: pts.join(" ") + " Z", fill: hairC, stroke: ink, w: LW });
    }
  }
  // glasses
  if (P.glassesOn > 0.02 && P.glasses !== "none") {
    const xs: number[] = []; let y = eyeY * hh, rr = 0.2 * eyeK;
    for (const side of [1, -1] as const) { const phi = side * (Math.asin(Math.min(0.9, P.eyeSpacing)) * 180) / Math.PI, e = at(phi); if (!vis(e.c)) continue; xs.push(e.x); const rx = rr * (0.35 + 0.65 * e.c);
      out.push({ name: "Glasses", d: P.glasses === "round" ? ell(e.x, y, rx, rr) : poly([[e.x - rx, y - rr * 0.8], [e.x + rx, y - rr * 0.8], [e.x + rx, y + rr * 0.8], [e.x - rx, y + rr * 0.8]]), fill: "#bfe4ff33", stroke: ink, w: LW * 0.9, op: P.glassesOn }); }
    if (xs.length === 2) out.push({ name: "Glasses bridge", d: curve(Math.min(...xs) + rr * 0.8, y, (xs[0] + xs[1]) / 2, y - 0.06, Math.max(...xs) - rr * 0.8, y), fill: null, stroke: ink, w: LW * 0.9, op: P.glassesOn });
    void rr; y += 0;
  }
  const withD = P.drawn ? withDrawn(P, out, a, hw, at, vis) : out;
  return finishParts(P, withDetail(P, withD, { a, hw, hh, eyeY, eyeK, ink, LW, at, vis, gF }), { a, hw, hh, eyeY, ink, LW });
}
// ---- detail level (flat .. detailed) ----
type Ctx = { a: number; hw: number; hh: number; eyeY: number; eyeK: number; ink: string; LW: number; at: (phi: number) => { x: number; c: number }; vis: (c: number) => boolean; gF: boolean };
const FLAT_DROP = /^(Shine|Pupil|Lid|Bag|Crow's feet|Freckle|Smile line|Forehead line|Tongue|Teeth) ?[LR]?$/;
const MID_DROP = /^(Bag|Crow's feet|Forehead line|Smile line) ?[LR]?$/;
function withDetail(P: FaceParams, made: Piece[], C: Ctx): Piece[] {
  const d = Math.max(0, Math.min(1, P.detail ?? 0.5));
  let out = d < 0.2 ? made.filter((q) => !FLAT_DROP.test(q.name)) : d < 0.45 ? made.filter((q) => !MID_DROP.test(q.name) || (q.op ?? 1) > 0.5) : made;
  if (d < 0.2) out = out.map((q) => (/^Iris [LR]$/.test(q.name) ? { ...q, fill: C.ink } : q));      // flat: plain dark eyes
  if (d <= 0.6) return out;
  // detailed (towards a Born in Lore look): lower lash lines, iris rings + a second shine, eyelid creases, nose shade, lip line, cheek shade
  const k = (d - 0.6) / 0.4, extra: Piece[] = [], y = C.eyeY * C.hh, eyeK = C.eyeK;
  for (const side of [1, -1] as const) {
    const phi = side * (Math.asin(Math.min(0.9, P.eyeSpacing)) * 180) / Math.PI, e = C.at(phi); if (!C.vis(e.c) || P.blink > 0.85 || P.eyes === "dot" || P.eyes === "happy") continue;
    const rx = 0.17 * eyeK * (0.35 + 0.65 * e.c), ry = 0.17 * eyeK * 1.15, x = e.x, nm = side > 0 ? "L" : "R";
    extra.push({ name: "Lower lash " + nm, d: curve(x - rx * 0.9, y + ry * 0.55, x, y + ry * 1.12, x + rx * 0.9, y + ry * 0.55), fill: null, stroke: C.ink, w: C.LW * 0.45, op: k });
    extra.push({ name: "Iris ring " + nm, d: ell(x + P.lookX * rx * 0.45, y + P.lookY * ry * 0.4, rx * 0.5, ry * 0.5), fill: null, stroke: mixHex(P.eyeColor, "#000000", 0.4), w: C.LW * 0.35, op: k });
    extra.push({ name: "Shine 2 " + nm, d: ell(x + rx * 0.22, y + ry * 0.25, rx * 0.08, rx * 0.08), fill: "#ffffff", stroke: null, w: 0, op: k });
    if (d > 0.8) extra.push({ name: "Crease " + nm, d: curve(x - rx * 0.9, y - ry * 1.05, x, y - ry * 1.6, x + rx * 0.95, y - ry * 1.0), fill: null, stroke: C.ink, w: C.LW * 0.35, op: (d - 0.8) / 0.2 });
    if (C.gF) extra.push({ name: "Lash " + nm, d: poly([[x + side * rx * 0.95, y - ry * 0.55], [x + side * rx * 1.35, y - ry * 0.85], [x + side * rx * 1.05, y - ry * 0.4]]), fill: C.ink, stroke: null, w: 0, op: k });
  }
  const n = C.at(0);
  if (n.c > 0.3 && P.nose !== "none" && P.special === "none") extra.push({ name: "Nose shade", d: curve(n.x - 0.08, P.noseY * C.hh - 0.12, n.x - 0.11, P.noseY * C.hh, n.x - 0.05, P.noseY * C.hh + 0.06), fill: null, stroke: mixHex(P.skin, "#7a4030", 0.5), w: C.LW * 0.5, op: k });
  if (n.c > 0.3 && P.special === "none") {
    for (const side of [1, -1]) { const e = C.at(side * 45); if (C.vis(e.c)) extra.push({ name: "Cheek shade", d: ell(e.x * 0.95, (C.eyeY + 0.38) * C.hh, 0.16, 0.08), fill: mixHex(P.skin, "#d0786a", 0.45), stroke: null, w: 0, op: 0.35 * k }); }
    extra.push({ name: "Lip line", d: curve(n.x - 0.03, (P.noseY + 0.12) * C.hh, n.x, (P.noseY + 0.16) * C.hh, n.x + 0.03, (P.noseY + 0.12) * C.hh), fill: null, stroke: mixHex(P.skin, "#7a4030", 0.5), w: C.LW * 0.35, op: k });
  }
  const hi = out.findIndex((q) => q.name.startsWith("Hair") && !q.name.startsWith("Hair back"));
  return hi >= 0 ? [...out.slice(0, hi), ...extra, ...out.slice(hi)] : [...out, ...extra];
}
// ---- parts: SVG sets, position / size / turn / opacity, line <-> shape ----
const PART_OF: [RegExp, PartKey | "head"][] = [[/^(Hair|Hair back|Bun)$/, "hair"], [/^(Eye white|Iris|Iris ring|Pupil|Shine|Shine 2|Lid|Lower lash|Lash|Crease|Bag|Crow's feet|Eye|Glasses|Glasses bridge|Drawn (left|right) eye)( [LR])?$/, "eyes"], [/^(Brow [LR]|Drawn brows)$/, "brows"],
  [/^(Mouth|Teeth|Tongue|Smile line|Lip line|Beak top|Beak bottom|Moustache|Drawn mouth)$/, "mouth"], [/^(Nose|Nose shade|Animal nose|Drawn nose)$/, "nose"], [/^(Ear [LR]|Drawn ears)$/, "ears"], [/^(Head|Muzzle)$/, "head"]];
export const partOfPiece = (name: string): PartKey | "head" | null => { if (/^Set (\w+) /.test(name)) return name.split(" ")[1] as PartKey; for (const [r, p] of PART_OF) if (r.test(name)) return p; return null; };
function finishParts(P: FaceParams, made: Piece[], C: { a: number; hw: number; hh: number; eyeY: number; ink: string; LW: number }): Piece[] {
  let out: Piece[] = made.map((q) => ({ ...q, part: q.part ?? partOfPiece(q.name) ?? undefined }));
  const ca = Math.cos((C.a * Math.PI) / 180), sa = Math.sin((C.a * Math.PI) / 180);
  const anchor = (p: PartKey): [number, number] => (p === "eyes" ? [0, C.eyeY * C.hh] : p === "brows" ? [0, (C.eyeY - P.browY) * C.hh] : p === "mouth" ? [0, P.mouthY * C.hh] : p === "nose" ? [0, P.noseY * C.hh] : [0, 0]);
  for (const p of PARTS) {
    const set = P[`${p}Set`] ? SETS.get(P[`${p}Set`]) : undefined;
    if (set?.items.length) {
      const v = Math.max(0, Math.min(set.items.length - 1, Number(P[`${p}V`]) || 0)), i = Math.floor(v), u = v - i, A = itemPaths(set, i), B = itemPaths(set, Math.min(set.items.length - 1, i + 1));
      const own = set.units !== "face", [ax, ay] = anchor(p), sc = own ? (p === "mouth" ? Math.max(0.2, P.mouthWidth) * 1.35 : 0.6) : 1;
      const front = p === "hair" || p === "ears" ? true : ca > -0.1, kx = p === "hair" ? Math.max(0.35, Math.abs(ca)) : 0.35 + 0.65 * Math.max(0, ca), dx = p === "hair" ? 0 : sa * C.hw * 0.85;
      const pieces: Piece[] = [];
      // in-between two drawings: a cross-fade (traced drawings have different shapes, so a shape morph would scatter them)
      if (front) for (const [L, w, tag] of [[A, 1 - u, "a"], [B, u, "b"]] as [{ d: string; fill: string }[], number, string][]) {
        if (w <= 0.001 || (tag === "b" && B === A)) continue;
        L.forEach((q, j) => { const d = toD(mapPaths(parseD(q.d), (x, y) => [ax + dx + x * sc * kx, (own ? ay : 0) + y * sc]));
          pieces.push({ name: `Set ${p} ${tag}${j}`, d, fill: q.fill, stroke: q.fill, w: 0.012, eo: true, part: p, ...(w < 0.999 ? { op: w } : {}) }); });
      }
      const first = out.findIndex((q) => q.part === p); out = out.filter((q) => q.part !== p);
      const at = p === "hair" ? out.length : first >= 0 ? Math.min(first, out.length) : out.length; out = [...out.slice(0, at), ...pieces, ...out.slice(at)];
    }
    // position / size / turn / opacity / line mode for the part's pieces (made or from a set)
    const X = Number(P[`${p}Dx`]) || 0, Y = Number(P[`${p}Dy`]) || 0, S = P[`${p}Sc`] ?? 1, R = Number(P[`${p}Rot`]) || 0, O = P[`${p}Op`] ?? 1, line = !!P[`${p}Line`];
    if (!X && !Y && S === 1 && !R && O === 1 && !line) continue;
    const [ax, ay] = anchor(p), cr = Math.cos((R * Math.PI) / 180), sr = Math.sin((R * Math.PI) / 180);
    out = out.map((q) => { if (q.part !== p) return q;
      const d = X || Y || S !== 1 || R ? toD(mapPaths(parseD(q.d), (x, y) => { const lx = (x - ax) * S, ly = (y - ay) * S; return [ax + X + lx * cr - ly * sr, ay + Y + lx * sr + ly * cr]; })) : q.d;
      return { ...q, d, op: (q.op ?? 1) * O, w: q.w * (S || 1), ...(line && q.fill ? { fill: null, stroke: q.fill === "#ffffff" ? C.ink : q.fill, w: Math.max(q.w, C.LW * 0.8) } : {}) }; });
  }
  // the head: cut shapes erase from it (a mask), added shapes join its outline
  const hs = P.headShapes ?? []; if (!hs.length) return out;
  const hi = out.findIndex((q) => q.name === "Head"); if (hi < 0) return out;
  const head = out[hi], adds = hs.filter((q) => q.mode === "add");
  const under: Piece[] = adds.map((q, i) => ({ name: "Head add " + i, d: q.d, fill: head.fill, stroke: head.stroke, w: head.w, part: "head" as const }));
  const over: Piece[] = adds.map((q, i) => ({ name: "Head add fill " + i, d: q.d, fill: head.fill, stroke: null, w: 0, part: "head" as const }));
  return [...out.slice(0, hi), ...under, head, ...over, ...out.slice(hi + 1)];
}
// ---- SVG sets (the owner's sheets): lip-sync mouths, chibi hair / eyes / brows / mouths ----
export interface FaceSetItem { name: string; label?: string; paths: { d: string; fill: string }[]; box?: number[] }
export interface FaceSet { id: string; part: PartKey; label: string; source?: string; units?: "face"; visemes?: Record<string, number>; items: FaceSetItem[] }
const SETS = new Map<string, FaceSet>(), NORM = new Map<string, { d: string; fill: string }[]>();
export { itemPaths };
export const faceSets = (part?: PartKey) => [...SETS.values()].filter((q) => !part || q.part === part);
export const faceSet = (id: string) => SETS.get(id);
let SETS_VER = 0, onLoaded: (() => void) | null = null;
export function registerFaceSets(list: FaceSet[]) { for (const q of list) SETS.set(q.id, q); NORM.clear(); THUMB.clear(); SETS_VER++; }
export const setFaceSetsListener = (f: () => void) => { onLoaded = f; };
let loading: Promise<void> | null = null;
// the sets load once (a separate download, ~0.7 MB) - the first time a face needs one or the Face section opens
export function loadFaceSets(): Promise<void> { return (loading ??= import("../data/faceSets.json").then((m) => { registerFaceSets(((m as { default?: { sets: FaceSet[] } }).default ?? (m as unknown as { sets: FaceSet[] })).sets); onLoaded?.(); })); }
// a picture of a set's drawing (for the picker)
const THUMB = new Map<string, string>();
export function setThumb(set: FaceSet, i: number, px = 44): string {
  const k = set.id + ":" + i; let t = THUMB.get(k); if (t) return t;
  t = "data:image/svg+xml;utf8," + encodeURIComponent(stateSVG(itemPaths(set, i).map((q) => ({ d: q.d, fill: q.fill, stroke: null, w: 0 })), px)); THUMB.set(k, t); return t;
}
// an item's paths, ready to place: face-unit sets as they are; sheet-unit sets (lip-sync) centred on their box, 1 unit wide
function itemPaths(set: FaceSet, i: number): { d: string; fill: string }[] {
  const key = set.id + ":" + i, hit = NORM.get(key); if (hit) return hit;
  const it = set.items[i]; let out = it?.paths ?? [];
  if (it && set.units !== "face" && it.box) { const [x0, y0, x1, y1] = it.box, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, k = 1 / Math.max(1, x1 - x0); out = out.map((q) => ({ fill: q.fill, d: toD(mapPaths(parseD(q.d), (x, y) => [(x - cx) * k, (y - cy) * k])) })); }
  NORM.set(key, out); return out;
}
// the drawn slots (Build canvas): the made feature goes, the drawing (its states morphed by the slot's slider) slides round the head
function withDrawn(P: FaceParams, made: Piece[], a: number, hw: number, at: (phi: number) => { x: number; c: number }, vis: (c: number) => boolean): Piece[] {
  let out = made; const front: Piece[] = [], back: Piece[] = [];
  for (const sl of BUILD_SLOTS) {
    const st = P.drawn?.[sl.id]; if (!st?.length) continue;
    out = out.filter((q) => !sl.hides.test(q.name));
    const v = Math.max(0, Math.min(1, Number(P[sl.drive]) || 0)), pos = v * (st.length - 1), i = Math.min(st.length - 1, Math.floor(pos)), u = pos - i, A = st[i], B = st[Math.min(st.length - 1, i + 1)];
    const xs = st[0].flatMap((q) => parseD(q.d).flatMap((sp) => sp.nodes.map((n) => n.x))), cx = xs.length ? (Math.min(...xs) + Math.max(...xs)) / 2 : 0;
    const e = at((Math.asin(Math.max(-0.95, Math.min(0.95, cx / Math.max(0.1, hw)))) * 180) / Math.PI); if (!vis(e.c) && sl.id !== "ears") continue;
    const k = sl.id === "ears" ? 1 : 0.35 + 0.65 * Math.max(0, e.c);
    for (let j = 0; j < Math.max(A.length, B.length); j++) {
      const sa = A[j], sb = B[j], useB = u >= 0.5 ? sb ?? null : null, one = sa && sb ? null : u < 0.5 ? sa ?? null : sb ?? null;
      const d0 = sa && sb ? (morphGeom({ type: "path", d: sa.d }, { type: "path", d: sb.d }, u, true) as { d: string }).d : one?.d; if (!d0) continue;
      const sty = (sa && sb ? useB ?? sa : one)!, d = toD(mapPaths(parseD(d0), (x, y) => [e.x + (x - cx) * k, y]));
      (sl.id === "ears" ? back : front).push({ name: "Drawn " + sl.label.toLowerCase(), d, fill: sty.fill, stroke: sty.stroke, w: sty.w });
    }
  }
  void a; const hi = out.findIndex((q) => q.name === "Head");
  return hi >= 0 ? [...out.slice(0, hi + 1), ...back, ...out.slice(hi + 1), ...front] : [...back, ...out, ...front];
}
// the view a face sees: on a character, its head bone's view (with own view turns); else the front
export function faceView(s: Scene, faceId: Id): number {
  const n = s.nodes[faceId], ch = n?.parent ? s.nodes[n.parent] : undefined, r = rigOf(ch); if (!n || !r) return 0;
  const p = r.parts.find((q) => q.node === faceId); if (!p) return 0;
  const vr = viewRig(r), ev = effView(vr, viewSide(r.view).a).get(p.bone);
  return (ev?.a ?? 0) + (r.h360 ? autoAngles(r.h360, r.hx ?? 0, r.hy ?? 0)[0] : 0);      // Phase 0.8: the 360 head's turn (its pad) turns a Face step face too
}
// (re)make a face's shapes from its settings + view; the shape nodes keep their ids (and objects when unchanged: the renderer caches them)
const FACE_KEY = new WeakMap<object, string>(), MADE = new WeakSet<object>();      // MADE = shape nodes this code wrote (anything else = edited by hand)
type Stamp = { fg: string; fo: number; ff: string; fs: string };
const stampOf = (n: ShapeNode): Stamp | undefined => (n.extra as { fstamp?: Stamp } | undefined)?.fstamp;
const ident = (t: SceneNode["t"]) => Math.abs(t.x) < 1e-6 && Math.abs(t.y) < 1e-6 && Math.abs(t.rot) < 1e-6 && Math.abs(t.sx - 1) < 1e-6 && Math.abs(t.sy - 1) < 1e-6;
// a face piece the user edited (pen / direct points / liquify / transform / Properties): what changed, in face units
function editOf(n: ShapeNode, R: number): PieceEdit | null {
  const st = stampOf(n); if (!st) return null;
  const e: PieceEdit = {}, gd = n.geom.type === "path" ? n.geom.d : null;
  if (gd !== st.fg || !ident(n.t)) { const t = n.t, c = Math.cos((t.rot * Math.PI) / 180), s2 = Math.sin((t.rot * Math.PI) / 180); e.d = toD(mapPaths(geomToPaths(n.geom), (x, y) => [(t.x + c * x * t.sx - s2 * y * t.sy) / R, (t.y + s2 * x * t.sx + c * y * t.sy) / R])); }
  if (Math.abs(n.opacity - st.fo) > 1e-6) e.op = n.opacity;
  const ff = JSON.stringify(n.fill ?? null), fs2 = JSON.stringify(n.stroke ?? null);
  if (ff !== st.ff) e.fill = n.fill?.type === "solid" ? n.fill.color : null;
  if (fs2 !== st.fs) e.stroke = n.stroke ? { color: n.stroke.color, width: n.stroke.width / R } : null;
  return Object.keys(e).length ? e : null;
}
export function applyFaces(s: Scene): Scene {
  let nodes: Record<Id, SceneNode> | null = null;
  for (const id in s.nodes) {
    let g = (nodes ?? s.nodes)[id], P = faceOf(g); if (!P || g.kind !== "group") continue;
    // hand edits to its pieces first: they become part of the face (kept through every slider change)
    const own = `${id}~`, cur0 = nodes ?? s.nodes; let edits: Record<string, PieceEdit> | null = null;
    for (const c of g.children) { const n = cur0[c]; if (!n || n.kind !== "shape" || !c.startsWith(own) || MADE.has(n)) continue; const e = editOf(n, P.size); if (e) { edits ??= { ...(P.edits ?? {}) }; edits[c.slice(own.length)] = { ...(edits[c.slice(own.length)] ?? {}), ...e }; } else MADE.add(n); }
    if (edits) { P = { ...P, edits }; g = { ...g, extra: { ...(g.extra as object), face: P } as never } as SceneNode; nodes ??= { ...s.nodes }; nodes[id] = g; }
    if (PARTS.some((p) => P![`${p}Set`] && !SETS.has(P![`${p}Set`]))) void loadFaceSets();      // drawn when the sets arrive
    const view = Math.round(faceView({ ...s, nodes: nodes ?? s.nodes }, id) * 2) / 2, key = SETS_VER + "|" + view + "|" + JSON.stringify(P);
    if (FACE_KEY.get(g) === key && (g as { children: Id[] }).children.length) continue;
    const pieces = facePieces({ ...DEFAULT_FACE, ...P }, view), R = P.size, cur = nodes ?? s.nodes, kids: Id[] = [], seen = new Map<string, number>();
    const sway = P.host ? hostSway({ ...s, nodes: cur }, id, P.host) : null, motion = sway ? [sway] : undefined;
    nodes ??= { ...s.nodes };
    // cut shapes (erase from the head): an invisible group the head is masked by (inverted)
    const cuts = (P.headShapes ?? []).filter((q) => q.mode === "cut"), cutsId = `${id}~Cuts`;
    if (cuts.length) {
      const ck: Id[] = cuts.map((q, i) => { const cid = `${cutsId}_${i}`; nodes![cid] = { id: cid, kind: "shape", name: "Cut " + (i + 1), parent: cutsId, visible: true, locked: true, opacity: 1, depth: 1, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, geom: { type: "path", d: scalePath(q.d, R) }, fill: { type: "solid", color: "#000000" }, stroke: null } as ShapeNode; return cid; });
      nodes[cutsId] = { id: cutsId, kind: "group", name: "Head cuts", parent: id, visible: false, locked: true, opacity: 1, depth: 1, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, children: ck } as SceneNode; kids.push(cutsId);
    }
    for (const pc0 of pieces) {
      const k = (seen.get(pc0.name) ?? 0) + 1; seen.set(pc0.name, k);
      const suffix = `${pc0.name.replace(/\s+/g, "_")}${k > 1 ? "_" + k : ""}`, cid = own + suffix, old = cur[cid] as ShapeNode | undefined, ed = P.edits?.[suffix];
      const pc = ed ? { ...pc0, ...(ed.d ? { d: ed.d } : {}), ...(ed.op !== undefined ? { op: ed.op } : {}), ...(ed.fill !== undefined ? { fill: ed.fill } : {}), ...(ed.stroke !== undefined ? { stroke: ed.stroke?.color ?? null, w: ed.stroke?.width ?? pc0.w } : {}) } : pc0;
      const geom: Geom = { type: "path", d: scalePath(pc.d, R), ...(pc.eo ? { evenodd: true } : {}) } as Geom, fill = pc.fill ? { type: "solid" as const, color: pc.fill } : null, stroke = pc.stroke ? { color: pc.stroke, width: Math.max(pc.eo ? 0.3 : 0.6, pc.w * R) } : null, op = pc.op ?? 1;
      const mask = pc.name === "Head" && cuts.length ? { mask: { id: cutsId, mode: "alpha" as const, invert: true } } : {};
      const fstamp: Stamp = { fg: (geom as { d: string }).d, fo: op, ff: JSON.stringify(fill), fs: JSON.stringify(stroke) };
      const same = old && old.kind === "shape" && MADE.has(old) && old.geom.type === "path" && (old.geom as { d: string }).d === fstamp.fg && JSON.stringify(old.fill ?? null) === fstamp.ff && JSON.stringify(old.stroke ?? null) === fstamp.fs && old.opacity === op && old.visible && JSON.stringify(old.motion) === JSON.stringify(motion) && JSON.stringify((old.extra as { mask?: unknown } | undefined)?.mask) === JSON.stringify((mask as { mask?: unknown }).mask);
      const nn = same ? old! : ({ id: cid, kind: "shape", name: pc.name, parent: id, visible: true, locked: false, opacity: op, depth: 1, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, geom, fill, stroke, ...(motion ? { motion } : {}), extra: { fstamp, ...mask } } as ShapeNode);
      MADE.add(nn); nodes[cid] = nn; kids.push(cid);
      if (pc.name === "Head" && cuts.length) cuts.forEach((q, i) => { const eid = `${own}Cut_edge_${i}`, en = { id: eid, kind: "shape", name: "Cut edge", parent: id, visible: true, locked: true, opacity: 1, depth: 1, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, geom: { type: "path", d: scalePath(q.d, R) }, fill: null, stroke: stroke, extra: { mask: { id: cid, mode: "alpha", invert: false } } } as ShapeNode; MADE.add(en); nodes![eid] = en; kids.push(eid); });
    }
    const other = (g as { children: Id[] }).children.filter((c) => !c.startsWith(own) && cur[c]);      // anything else put in the face group stays (on top)
    for (const c of (g as { children: Id[] }).children) if (c.startsWith(own) && !kids.includes(c)) { const n = nodes[c]; if (n?.kind === "group") for (const q of n.children) if (!kids.includes(q) && !q.startsWith(cutsId + "_")) delete nodes[q]; delete nodes[c]; }
    for (const c of Object.keys(nodes)) if (c.startsWith(cutsId + "_") && !cuts.some((_, i) => c === `${cutsId}_${i}`)) delete nodes[c];
    const ng = { ...g, children: [...kids, ...other] } as SceneNode; FACE_KEY.set(ng, key); nodes[id] = ng;
  }
  return nodes ? { ...s, nodes } : s;
}
// reset the hand edits of a face (all, or one part's pieces)
export function resetEdits(s: Scene, faceId: Id, part?: PartKey | "head"): Scene {
  const P = faceOf(s.nodes[faceId]); if (!P?.edits) return s;
  const edits = part ? Object.fromEntries(Object.entries(P.edits).filter(([k]) => partOfPiece(k.replace(/_\d+$/, "").replace(/_/g, " ")) !== part)) : {};
  return setFace(s, faceId, { edits });
}
const scalePath = (d: string, k: number) => d.replace(/-?\d*\.?\d+(e-?\d+)?/g, (m) => String(Math.round(parseFloat(m) * k * 100) / 100));
// keyable face values: "face.<name>" on the face group
export function getFaceProp(n: SceneNode, p: string): number | undefined { const P = faceOf(n); if (!P) return undefined; const v = ({ ...DEFAULT_FACE, ...P } as unknown as Record<string, unknown>)[p.slice(5)]; return typeof v === "number" ? v : undefined; }
export function setFaceProp(n: SceneNode, p: string, v: number): SceneNode { const P = faceOf(n); if (!P) return n; const k = p.slice(5); if ((P as unknown as Record<string, unknown>)[k] === v) return n; return { ...n, extra: { ...(n.extra as object), face: { ...P, [k]: v } } as never }; }

// ---- putting a face on, changing it, blinks + lip-sync ----
// on a character: replaces its plain Head / Face parts, bound to the head bone (turns with the head's view); elsewhere: a free face at (x, y)
export function addFace(s: Scene, charId: Id | null, style = "round", at?: { x: number; y: number }): { scene: Scene; id: Id } {
  const id = "face" + Math.random().toString(36).slice(2, 8), st = FACE_STYLES.find((q) => q.id === style) ?? FACE_STYLES[0];
  const ch = charId ? s.nodes[charId] : undefined, r = rigOf(ch);
  if (!ch || !r || ch.kind !== "group" || !r.bones.some((b) => b.role === "head" || b.id === "head")) {
    const P: FaceParams = { ...DEFAULT_FACE, ...st.p, size: 60 }, p = at ?? { x: s.frame.w / 2, y: s.frame.h / 2 };
    const g: SceneNode = { id, kind: "group", name: "Face (" + st.label + ")", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: p.x, y: p.y, rot: 0, sx: 1, sy: 1 }, children: [], extra: { face: P } as never };
    return { scene: applyFaces({ ...s, nodes: { ...s.nodes, [id]: g }, root: [...s.root, id] }), id };
  }
  const headBone = r.bones.find((b) => b.role === "head") ?? r.bones.find((b) => b.id === "head")!;
  const olds = r.parts.filter((p) => p.bone === headBone.id && !faceOf(s.nodes[p.node]) && !(s.nodes[p.node]?.extra as { prop?: unknown } | undefined)?.prop).map((p) => p.node);
  const head = olds.map((q) => s.nodes[q]).find((n) => n && /head/i.test(n.name)) ?? s.nodes[olds[0]];
  let size = 30, pos = { x: 0, y: 0 };
  if (head?.kind === "shape") { const d = head.geom.type === "path" ? head.geom.d : ""; const nums = d.match(/-?\d*\.?\d+/g)?.map(Number) ?? []; const xs = nums.filter((_, i) => i % 2 === 0); if (xs.length) size = Math.max(5, (Math.max(...xs) - Math.min(...xs)) / 2) * Math.abs(head.t.sx || 1); pos = { x: head.t.x, y: head.t.y }; }
  const P: FaceParams = { ...DEFAULT_FACE, ...st.p, size };
  const nodes = { ...s.nodes }; for (const q of olds) delete nodes[q];
  const g: SceneNode = { id, kind: "group", name: "Face (" + st.label + ")", parent: ch.id, visible: true, locked: false, opacity: 1, depth: 1, t: { x: pos.x, y: pos.y, rot: 0, sx: 1, sy: 1 }, children: [], extra: { face: P } as never };
  nodes[id] = g;
  const cur = nodes[ch.id] as typeof ch, kids = cur.children.filter((c) => !olds.includes(c));
  const at0 = olds.length ? cur.children.indexOf(olds[0]) : kids.length; kids.splice(Math.max(0, Math.min(kids.length, at0)), 0, id);
  const order = r.order ? Object.fromEntries(Object.entries(r.order).map(([k, l]) => { const i = (l as Id[]).findIndex((q) => olds.includes(q)); const nl = (l as Id[]).filter((q) => !olds.includes(q)); if (i >= 0) nl.splice(Math.min(i, nl.length), 0, id); return [k, nl]; })) : r.order;
  const rig = { ...r, parts: r.parts.filter((p) => !olds.includes(p.node)), order, shape: r.shape ? Object.fromEntries(Object.entries(r.shape).filter(([k]) => !olds.includes(k))) : r.shape } as typeof r;
  nodes[ch.id] = { ...cur, children: kids, extra: { ...(cur.extra as object), rig } as never } as SceneNode;
  return { scene: bindPart({ ...s, nodes }, ch.id, id, headBone.id), id };
}
export const faceOfChar = (s: Scene, charId: Id): Id | null => { const ch = s.nodes[charId]; return ch?.kind === "group" ? ch.children.find((c) => faceOf(s.nodes[c])) ?? null : null; };
export function setFace(s: Scene, faceId: Id, patch: Partial<FaceParams>): Scene {
  const n = s.nodes[faceId], P = faceOf(n); if (!n || !P) return s;
  return applyFaces({ ...s, nodes: { ...s.nodes, [faceId]: { ...n, extra: { ...(n.extra as object), face: { ...P, ...patch } } as never } } });
}
// age presets for the done-when check: one face, sliders only
export const AGES: { id: string; label: string; p: Partial<FaceParams> }[] = [
  { id: "baby", label: "Baby", p: { age: 0, wrinkles: 0, bags: 0, beard: 0, moustache: 0, glassesOn: 0, blush: 0.5, hairLen: 0.1 } },
  { id: "child", label: "Child", p: { age: 0.25, wrinkles: 0, bags: 0, beard: 0, moustache: 0, glassesOn: 0, blush: 0.3, freckles: 0.4 } },
  { id: "teen", label: "Teen", p: { age: 0.45, wrinkles: 0, bags: 0, beard: 0, moustache: 0, glassesOn: 0, blush: 0, freckles: 0.2 } },
  { id: "young", label: "Young man", p: { age: 0.6, wrinkles: 0, bags: 0, beard: 0.15, moustache: 0, glassesOn: 0, blush: 0, freckles: 0 } },
  { id: "elder", label: "Elder", p: { age: 1, wrinkles: 0.8, bags: 0.6, beard: 0.5, moustache: 0.7, glassesOn: 1, blush: 0, freckles: 0 } },
];
// expression presets (keyable as a group of keys)
export const EXPRESSIONS: { id: string; label: string; p: Partial<FaceParams> }[] = [
  { id: "neutral", label: "😐 Neutral", p: { smile: 0, open: 0, angry: 0, sad: 0, surprise: 0, blink: 0 } },
  { id: "happy", label: "😊 Happy", p: { smile: 1, open: 0.2, angry: 0, sad: 0, surprise: 0, blink: 0 } },
  { id: "laugh", label: "😆 Laugh", p: { smile: 1, open: 0.8, angry: 0, sad: 0, surprise: 0, blink: 0.9 } },
  { id: "sad", label: "😢 Sad", p: { smile: 0, open: 0, angry: 0, sad: 1, surprise: 0, blink: 0.2 } },
  { id: "angry", label: "😠 Angry", p: { smile: -0.3, open: 0.15, angry: 1, sad: 0, surprise: 0, blink: 0.15 } },
  { id: "surprised", label: "😮 Surprised", p: { smile: 0, open: 0.6, angry: 0, sad: 0, surprise: 1, blink: 0 } },
  { id: "worried", label: "😟 Worried", p: { smile: -0.4, open: 0.05, angry: 0, sad: 0.6, surprise: 0.3, blink: 0 } },
];
// automatic blinks: a short blink every ~3 s (varied) between two frames - keys on face.blink
export function autoBlink(s: Scene, faceId: Id, f0: number, f1: number, keyFn: (s: Scene, id: Id, p: string, f: number, v: number, hold?: boolean) => Scene): Scene {
  const fps = s.anim?.fps ?? 24; let out = s, f = f0 + Math.round(fps * 0.8), k = 0;
  while (f + 4 <= f1) { out = keyFn(out, faceId, "face.blink", f, 0); out = keyFn(out, faceId, "face.blink", f + 2, 1); out = keyFn(out, faceId, "face.blink", f + 4, 0); k++; f += Math.round(fps * (2.4 + ((k * 7) % 5) * 0.35)); }
  return out;
}
// lip-sync: the mouth opens with the voice's loudness (env = 0..1 per frame from frame f0) - keys on face.open, every 2 frames
export function lipSync(s: Scene, faceId: Id, env: number[], f0: number, keyFn: (s: Scene, id: Id, p: string, f: number, v: number) => Scene, gain = 1): Scene {
  let out = s, last = -1;
  for (let i = 0; i < env.length; i += 2) { const v = Math.round(Math.min(1, env[i] * gain) * 100) / 100; if (v === last && i + 2 < env.length) continue; out = keyFn(out, faceId, "face.open", f0 + i, v); last = v; }
  return out;
}
// loudness per frame (0..1, peak-normalised) from samples
export function envelope(samples: Float32Array, sr: number, fps: number): number[] {
  const per = sr / fps, n = Math.ceil(samples.length / per), out: number[] = [];
  for (let i = 0; i < n; i++) { let q = 0; const a = Math.floor(i * per), b = Math.min(samples.length, Math.floor((i + 1) * per)); for (let j = a; j < b; j++) q += samples[j] * samples[j]; out.push(Math.sqrt(q / Math.max(1, b - a))); }
  const mx = Math.max(1e-6, ...out); return out.map((v) => (v / mx < 0.08 ? 0 : v / mx));
}

// ---- face on anything (C7) ----
// the box of an object (all its shapes) in the coordinates of `to` (an inverse world matrix)
function subtreeBox(s: Scene, id: Id, to: ReturnType<typeof affInv>) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const walk = (k: Id) => { const n = s.nodes[k]; if (!n || !n.visible) return; if (n.kind === "group") { n.children.forEach(walk); return; } if (n.kind !== "shape") return;
    const b = geomBox(n.geom), M = affMul(to, worldAff(s, n, false)); for (const [x, y] of [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]]) { const q = affApply(M, x, y); x0 = Math.min(x0, q[0]); y0 = Math.min(y0, q[1]); x1 = Math.max(x1, q[0]); y1 = Math.max(y1, q[1]); } };
  walk(id); return Number.isFinite(x0) ? { x0, y0, x1, y1 } : null;
}
// put a face on any object (a tree, a cup, a rock): the object and the face go into one group (the object's place, keys and modifiers move
// to the group), so the face follows everything the object does; on a swaying plant the face bends with the same wind
export function addFaceTo(s: Scene, objId: Id, style = "round"): { scene: Scene; id: Id } | null {
  const n = s.nodes[objId]; if (!n) return null;
  if (rigOf(n)) return addFace(s, objId, style);
  if (faceOf(n) || (n.parent && (rigOf(s.nodes[n.parent]) || faceOf(s.nodes[n.parent])))) return null;
  const b = subtreeBox(s, objId, affInv(worldAff(s, n, false))); if (!b) return null;
  const st = FACE_STYLES.find((q) => q.id === style) ?? FACE_STYLES[0], wid = "fw" + Math.random().toString(36).slice(2, 8), id = "face" + Math.random().toString(36).slice(2, 8);
  const w = b.x1 - b.x0, h = b.y1 - b.y0, size = Math.max(6, Math.min(w, h) * 0.38);
  const P: FaceParams = { ...DEFAULT_FACE, ...st.p, head: "none", hair: "none", ears: "none", size, host: objId };
  const W: SceneNode = { id: wid, kind: "group", name: n.name + " (with face)", parent: n.parent, visible: n.visible, locked: false, opacity: 1, depth: n.depth, t: n.t, children: [objId, id] };
  const F: SceneNode = { id, kind: "group", name: "Face (" + st.label + ")", parent: wid, visible: true, locked: false, opacity: 1, depth: n.depth, t: { x: (b.x0 + b.x1) / 2, y: b.y0 + h * (h > w * 1.4 ? 0.38 : 0.5), rot: 0, sx: 1, sy: 1 }, children: [], extra: { face: P } as never };
  const nodes: Record<Id, SceneNode> = { ...s.nodes, [wid]: W, [id]: F, [objId]: { ...n, parent: wid, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 } } };
  let root = s.root;
  if (n.parent) { const pg = nodes[n.parent] as SceneNode & { children: Id[] }; nodes[n.parent] = { ...pg, children: pg.children.map((c) => (c === objId ? wid : c)) } as SceneNode; }
  else root = root.map((c) => (c === objId ? wid : c));
  let out: Scene = { ...s, nodes, root };
  const tr = s.anim?.tracks[objId];      // its move / turn / size keys now move the group (face and all)
  if (tr && Object.keys(tr).some((k) => k.startsWith("t."))) { const mine = Object.fromEntries(Object.entries(tr).filter(([k]) => k.startsWith("t."))), rest = Object.fromEntries(Object.entries(tr).filter(([k]) => !k.startsWith("t."))); out = { ...out, anim: { ...s.anim!, tracks: { ...s.anim!.tracks, [objId]: rest, [wid]: { ...(s.anim!.tracks[wid] ?? {}), ...mine } } } }; }
  if (s.mods?.some((m) => m.targets.includes(objId))) out = { ...out, mods: s.mods.map((m) => (m.targets.includes(objId) ? { ...m, targets: m.targets.map((t) => (t === objId ? wid : t)) } : m)) };
  return { scene: applyFaces(out), id };
}
// the wind sway of the host under the face, in the face's own units (the same root, height and seed: the face bends exactly with it)
function hostSway(s: Scene, faceId: Id, hostId: Id) {
  const F = s.nodes[faceId]; if (!F || !s.nodes[hostId]) return null;
  const Wf = worldAff(s, F, false), [fx, fy] = affApply(Wf, 0, 0); let best: { n: ShapeNode; sw: { strength: number; stiffness: number; flutter: number; root?: number; h?: number }; h: number; inside: boolean } | null = null;
  const walk = (k: Id) => { const n = s.nodes[k]; if (!n) return; if (n.kind === "group") { n.children.forEach(walk); return; } if (n.kind !== "shape") return;
    const sw = n.motion?.find((q) => q.type === "sway") as { type: "sway"; strength: number; stiffness: number; flutter: number; root?: number; h?: number } | undefined; if (!sw) return;
    const b = geomBox(n.geom), W = worldAff(s, n, false), h = (sw.h ?? b.y1 - b.y0) * affScale(W), p0 = affApply(W, b.x0, b.y0), p1 = affApply(W, b.x1, b.y1);
    const inside = fx >= Math.min(p0[0], p1[0]) && fx <= Math.max(p0[0], p1[0]) && fy >= Math.min(p0[1], p1[1]) && fy <= Math.max(p0[1], p1[1]);
    if (!best || (inside && !best.inside) || (inside === best.inside && h > best.h)) best = { n, sw, h, inside }; };
  walk(hostId); if (!best) return null;
  const B = best as { n: ShapeNode; sw: { strength: number; stiffness: number; flutter: number; root?: number; h?: number } }, b = geomBox(B.n.geom), Wh = worldAff(s, B.n, false), L = affMul(affInv(Wf), Wh);
  const root = affApply(L, 0, B.sw.root ?? b.y1)[1], h = (B.sw.h ?? b.y1 - b.y0) * affScale(Wh) / Math.max(1e-6, affScale(Wf)), r2 = (v: number) => Math.round(v * 100) / 100;
  return { type: "sway" as const, strength: B.sw.strength, stiffness: B.sw.stiffness, flutter: B.sw.flutter, root: r2(root / 1), h: r2(h), seedId: B.n.gi !== undefined && B.n.parent ? B.n.parent + ":" + B.n.gi : B.n.id };
}
// the face (if any) that an object / selection means: the face itself, a shape in it, or the group holding it
export function faceIn(s: Scene, id: Id | undefined): Id | null {
  const n = id ? s.nodes[id] : undefined; if (!n) return null;
  if (faceOf(n)) return n.id;
  if (n.parent && faceOf(s.nodes[n.parent])) return n.parent;
  if (n.kind === "group") return n.children.find((c) => faceOf(s.nodes[c])) ?? null;
  return null;
}

// ---- Build canvas (C7): your drawings become slot states ----
// shapes drawn on the canvas -> one state of a slot (in face units), the shapes are taken away
export function addDrawnState(s: Scene, faceId: Id, slot: SlotId, shapeIds: Id[]): Scene {
  const F = s.nodes[faceId], P = faceOf(F); if (!F || !P) return s;
  const Fi = affInv(worldAff(s, F, false)), R = P.size, strokes: DrawnStroke[] = [];
  const take = (id: Id) => { const n = s.nodes[id]; if (!n) return; if (n.kind === "group") { n.children.forEach(take); return; } if (n.kind !== "shape" || n.geom.type === "text") return;
    const M = affMul(Fi, worldAff(s, n, false)), sc = affScale(M) / R, sp = mapPaths(geomToPaths(n.geom), (x, y) => { const q = affApply(M, x, y); return [q[0] / R, q[1] / R]; });
    if (!sp.length) return;
    strokes.push({ d: toD(sp), fill: n.fill?.type === "solid" ? n.fill.color : n.fill ? "#888888" : null, stroke: n.stroke ? n.stroke.color : null, w: n.stroke ? Math.round(n.stroke.width * sc * 1000) / 1000 : 0 }); };
  shapeIds.forEach(take); if (!strokes.length) return s;
  const drawn = { ...(P.drawn ?? {}), [slot]: [...(P.drawn?.[slot] ?? []), strokes] };
  const gone = new Set<Id>(); const mark = (id: Id) => { gone.add(id); const n = s.nodes[id]; if (n?.kind === "group") n.children.forEach(mark); }; shapeIds.forEach(mark);
  const nodes = Object.fromEntries(Object.entries(s.nodes).filter(([k]) => !gone.has(k))) as Record<Id, SceneNode>;
  for (const k in nodes) { const g = nodes[k]; if (g.kind === "group" && g.children.some((c) => gone.has(c))) nodes[k] = { ...g, children: g.children.filter((c) => !gone.has(c)) } as SceneNode; }
  nodes[faceId] = { ...F, extra: { ...(F.extra as object), face: { ...P, drawn } } as never };
  return applyFaces({ ...s, nodes, root: s.root.filter((q) => !gone.has(q)) });
}
export function removeDrawnState(s: Scene, faceId: Id, slot: SlotId, i: number | "all"): Scene {
  const P = faceOf(s.nodes[faceId]); if (!P?.drawn?.[slot]) return s;
  const left = i === "all" ? [] : P.drawn[slot]!.filter((_, k) => k !== i), drawn = { ...P.drawn, [slot]: left }; if (!left.length) delete drawn[slot];
  return setFace(s, faceId, { drawn });
}
// a slot's state drawn as an SVG path list (thumbnails), in a box of size px
export function stateSVG(strokes: DrawnStroke[], px = 40): string {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const q of strokes) for (const sp of parseD(q.d)) for (const n of sp.nodes) { x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y); x1 = Math.max(x1, n.x); y1 = Math.max(y1, n.y); }
  const w = Math.max(0.05, x1 - x0, y1 - y0), pad = w * 0.15;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="${x0 - pad} ${y0 - pad} ${w + 2 * pad} ${w + 2 * pad}">` + strokes.map((q) => `<path d="${q.d}" fill="${q.fill ?? "none"}" stroke="${q.stroke ?? "none"}" stroke-width="${Math.max(q.w, w * 0.02)}"/>`).join("") + "</svg>";
}

// ---- lip-sync by mouth shapes (visemes), like Tooner for Blender / Tooner Studio ----
// Each frame of the voice is sorted into a mouth shape of the lip-sync set from its loudness and sound colour (how much of it is hiss /
// high sound, how much low): quiet = M B P (closed), hiss = S / CH / F V, loud dark vowels = O / U, open vowels = A E I, the rest = EE / L.
// It is a guess from the sound, not speech recognition: fix single frames by keying the "Mouth / lips: drawing" slider by hand.
export function visemesFromAudio(samples: Float32Array, sr: number, fps: number): string[] {
  const per = sr / fps, n = Math.ceil(samples.length / per), rms: number[] = [], hiR: number[] = [], loR: number[] = [], zcr: number[] = [];
  const aLo = 1 - Math.exp((-2 * Math.PI * 700) / sr), aHi = 1 - Math.exp((-2 * Math.PI * 3000) / sr); let lo = 0, lo3 = 0;
  for (let f = 0; f < n; f++) {
    const a = Math.floor(f * per), b = Math.min(samples.length, Math.floor((f + 1) * per)); let e = 0, eh = 0, el = 0, z = 0, prev = samples[a] ?? 0;
    for (let i = a; i < b; i++) { const x = samples[i]; lo += aLo * (x - lo); lo3 += aHi * (x - lo3); const h = x - lo3; e += x * x; eh += h * h; el += lo * lo; if ((x >= 0) !== (prev >= 0)) z++; prev = x; }
    const m = Math.max(1, b - a); rms.push(Math.sqrt(e / m)); hiR.push(e > 1e-12 ? eh / e : 0); loR.push(e > 1e-12 ? el / e : 0); zcr.push(z / m);
  }
  const mx = Math.max(1e-6, ...rms), out: string[] = [];
  for (let f = 0; f < n; f++) {
    const e = rms[f] / mx, hi = hiR[f], loV = loR[f], z = zcr[f];
    out.push(e < 0.1 ? "BMP" : hi > 0.45 || z > 0.22 ? (z > 0.32 ? "CHJSH" : e < 0.35 ? "FV" : "CDGKNRSTXYZ") : loV > 0.8 ? (e > 0.55 ? "O" : "U") : loV > 0.55 ? (e > 0.5 ? "AEI" : "L") : e > 0.6 ? "EE" : "N");
  }
  for (let f = 1; f < n - 1; f++) if (out[f - 1] === out[f + 1] && out[f] !== out[f - 1]) out[f] = out[f - 1];      // one-frame flickers out
  return out;
}
// key the mouth shapes (hold keys: the mouth snaps to each shape, like drawn lip-sync); uses the lip-sync set on the mouth
export function keyVisemes(s: Scene, faceId: Id, names: string[], f0: number, keyFn: (s: Scene, id: Id, p: string, f: number, v: number) => Scene, setId = "lipsync"): Scene {
  const set = SETS.get(setId); if (!set?.visemes) return s;
  let out = faceOf(s.nodes[faceId])?.mouthSet === setId ? s : setFace(s, faceId, { mouthSet: setId });
  let last = "";
  names.forEach((v, i) => { if (v === last && i < names.length - 1) return; out = keyFn(out, faceId, "face.mouthV", f0 + i, set.visemes![v] ?? 0); last = v; });
  const tr = out.anim?.tracks[faceId]?.["face.mouthV"];
  if (tr) out = { ...out, anim: { ...out.anim!, tracks: { ...out.anim!.tracks, [faceId]: { ...out.anim!.tracks[faceId], "face.mouthV": tr.map((k) => (k.f >= f0 && k.f <= f0 + names.length ? { ...k, o: "hold" as const } : k)) } } } };
  return out;
}
// head shapes from drawn shapes (face units): erase from the head / add to it
export function addHeadShapes(s: Scene, faceId: Id, shapeIds: Id[], mode: "cut" | "add"): Scene {
  const F = s.nodes[faceId], P = faceOf(F); if (!F || !P) return s;
  const Fi = affInv(worldAff(s, F, false)), R = P.size, add: HeadShape[] = [], gone = new Set<Id>();
  for (const id of shapeIds) { const n = s.nodes[id]; if (!n || n.kind !== "shape" || n.geom.type === "text") continue; const M = affMul(Fi, worldAff(s, n, false)); add.push({ mode, d: toD(mapPaths(geomToPaths(n.geom), (x, y) => { const q = affApply(M, x, y); return [q[0] / R, q[1] / R]; })) }); gone.add(id); }
  if (!add.length) return s;
  const nodes = Object.fromEntries(Object.entries(s.nodes).filter(([k]) => !gone.has(k))) as Record<Id, SceneNode>;
  for (const k in nodes) { const g = nodes[k]; if (g.kind === "group" && g.children.some((c) => gone.has(c))) nodes[k] = { ...g, children: g.children.filter((c) => !gone.has(c)) } as SceneNode; }
  return setFace({ ...s, nodes, root: s.root.filter((q) => !gone.has(q)) }, faceId, { headShapes: [...(P.headShapes ?? []), ...add] });
}
