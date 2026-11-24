// Builds the premade Face Kit SVG (your eyes + our mouth set + nose + head) as a
// clean, Illustrator / Photoshop friendly file: XML header, unique ids, readable
// layer names (data-name), no "--" in comments, poses laid out on a sheet.
import type { FKPart } from "../engine/types";
import { bbox, dOf, moveB, type Bez, type P } from "./bez";
import { importKit } from "./import";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
let used = new Set<string>();
const idOf = (name: string) => { const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") || "shape"; let id = base, n = 2; while (used.has(id)) id = base + "_" + n++; used.add(id); return id; };
const pathEl = (name: string, b: Bez, attrs: string) => `<path id="${idOf(name)}" data-name="${esc(name)}" d="${dOf(b)}" ${attrs}/>`;
const group = (name: string, body: string, extra = "") => `<g id="${idOf(name)}" data-name="${esc(name)}"${extra}>\n${body}\n</g>`;

// ---------------------------------------------------------------- mouths
// lips: a closed shape (4 points) - a thin one reads as a line; teeth / tongue sit inside it
function lens(w: number, cy: number, top: number, bot: number, skew = 0): Bez {
  const L: P = [-w, cy + skew], R: P = [w, cy - skew], T: P = [0, top], B: P = [0, bot];
  const k = 0.56;
  return { start: L, closed: true, segs: [
    [[L[0], L[1] + (T[1] - L[1]) * k], [-w * k, T[1]], T], [[w * k, T[1]], [R[0], R[1] + (T[1] - R[1]) * k], R],
    [[R[0], R[1] + (B[1] - R[1]) * k], [w * k, B[1]], B], [[-w * k, B[1]], [L[0], L[1] + (B[1] - L[1]) * k], L]] };
}
const box = (x0: number, y0: number, x1: number, y1: number): Bez => ({ start: [x0, y0], closed: true, segs: [[[x0 + (x1 - x0) / 3, y0], [x0 + (x1 - x0) * 2 / 3, y0], [x1, y0]], [[x1, y0 + (y1 - y0) / 3], [x1, y0 + (y1 - y0) * 2 / 3], [x1, y1]], [[x0 + (x1 - x0) * 2 / 3, y1], [x0 + (x1 - x0) / 3, y1], [x0, y1]], [[x0, y0 + (y1 - y0) * 2 / 3], [x0, y0 + (y1 - y0) / 3], [x0, y0]]] });
const blob = (cx: number, cy: number, rx: number, ry: number): Bez => { const k = 0.5523; return { start: [cx, cy - ry], closed: true, segs: [[[cx + rx * k, cy - ry], [cx + rx, cy - ry * k], [cx + rx, cy]], [[cx + rx, cy + ry * k], [cx + rx * k, cy + ry], [cx, cy + ry]], [[cx - rx * k, cy + ry], [cx - rx, cy + ry * k], [cx - rx, cy]], [[cx - rx, cy - ry * k], [cx - rx * k, cy - ry], [cx, cy - ry]]] }; };
interface MouthDef { name: string; label: string; w: number; cy: number; top: number; bot: number; teethTop: number; teethBot: number; tongue: [number, number, number, number] }
// heights in face units (mouth centre 0,0); teeth: how far they reach in from the lip edge
export const MOUTHS: MouthDef[] = [
  { name: "neutral", label: "Neutral / rest", w: 22, cy: 0, top: -1.2, bot: 1.2, teethTop: 0, teethBot: 0, tongue: [0, 2, 6, 2] },
  { name: "smile", label: "Smile", w: 27, cy: -6, top: 2.5, bot: 6, teethTop: 0, teethBot: 0, tongue: [0, 5, 8, 2] },
  { name: "frown", label: "Frown (angry)", w: 20, cy: 5, top: -5, bot: -2.5, teethTop: 0, teethBot: 0, tongue: [0, -2, 6, 2] },
  { name: "sad", label: "Sad", w: 16, cy: 4, top: -3.5, bot: -1.5, teethTop: 0, teethBot: 0, tongue: [0, -1, 5, 2] },
  { name: "AEI", label: "A E I", w: 27, cy: -2, top: -9, bot: 24, teethTop: 7, teethBot: 0, tongue: [0, 22, 15, 7] },
  { name: "O", label: "O", w: 14, cy: 4, top: -11, bot: 21, teethTop: 4, teethBot: 0, tongue: [0, 20, 9, 5] },
  { name: "U", label: "U W Q OO", w: 9, cy: 3, top: -6, bot: 12, teethTop: 2, teethBot: 0, tongue: [0, 12, 5, 3] },
  { name: "E", label: "E EE", w: 29, cy: -4, top: -5, bot: 11, teethTop: 6, teethBot: 5, tongue: [0, 12, 12, 4] },
  { name: "L", label: "L TH", w: 23, cy: -1, top: -7, bot: 17, teethTop: 6, teethBot: 0, tongue: [0, 1, 11, 6] },
  { name: "FV", label: "F V", w: 23, cy: 0, top: -4, bot: 7, teethTop: 9, teethBot: 0, tongue: [0, 9, 8, 2] },
  { name: "MBP", label: "M B P", w: 21, cy: 0, top: -0.6, bot: 0.6, teethTop: 0, teethBot: 0, tongue: [0, 1, 5, 1] },
  { name: "CDK", label: "C D G K N S T X Y Z CH J SH R", w: 25, cy: -2, top: -4, bot: 8, teethTop: 6, teethBot: 6, tongue: [0, 9, 10, 2] }
];
function mouthParts(m0: MouthDef) {
  const k = 1.35, m = { ...m0, w: m0.w * k, cy: m0.cy * k, top: m0.top * k, bot: m0.bot * k, teethTop: m0.teethTop * k, teethBot: m0.teethBot * k, tongue: m0.tongue.map((v) => v * k) as MouthDef["tongue"] };
  const lips = lens(m.w, m.cy, m.top, m.bot);
  const tt = box(-m.w, m.top - 3, m.w, m.top + Math.max(0.2, m.teethTop));
  const tb = box(-m.w, m.bot - Math.max(0.2, m.teethBot), m.w, m.bot + 3);
  const [tx, ty, trx, try_] = m.tongue;
  return { lips, tt, tb, tongue: blob(tx, ty, trx, try_) };
}

// ---------------------------------------------------------------- the sheet
export type PartFile = "eyes" | "brows" | "mouth" | "nose";
// the whole kit, or one part file (eyes / brows / mouth / nose) with the head as a size guide
export function buildTemplate(eyesSvg: string, only?: PartFile): string {
  const want = (k: PartFile) => !only || only === k;
  used = new Set();
  const eyes = importKit(eyesSvg);
  const part = (kind: string, side: string) => eyes.parts.find((p) => p.kind === kind && p.side === side) as FKPart;
  const ink = "#351401", skin = "#ffd7ae";
  // face layout (artboard px): face centre, eye line, mouth, nose
  const FX = 300, FY = 330, EYE_Y = -30, MOUTH_Y = 105, NOSE_Y = 45;
  const eyePoses = ["neutral", "angry", "bored", "sad"];
  // neutral: the bored eye with its lid parked above the eye (opens fully); lower lid parked below
  const eyeLayerAt = (kind: string, side: string, role: string, pose: string): Bez | undefined => {
    const p = part(kind, side), l = p?.layers.find((q) => q.role === role);
    if (!l) return undefined;
    if (pose !== "neutral") return l.poses[pose];
    const ball = part("eye", side).layers.find((q) => q.role === "ball")!.poses.bored, bb = bbox([ball]);
    const src = l.poses.bored, sb = bbox([src]);
    if (role === "lid") return moveB(src, 0, bb.y0 - 2 - sb.y1);
    if (role === "lidShadow") { const lb = bbox([part("eye", side).layers.find((q) => q.role === "lid")!.poses.bored]); return moveB(src, 0, bb.y0 - 2 - lb.y1); }
    if (role === "lower") return moveB(src, 0, bb.y1 + 2 - sb.y0);
    return src;
  };
  const style = (kind: string, side: string, role: string) => part(kind, side).layers.find((q) => q.role === role)!.style;
  const attrs = (s: { fill: string | null; stroke: string | null; width: number; cap?: string; join?: string }) => `fill="${s.fill || "none"}"${s.stroke ? ` stroke="${s.stroke}" stroke-width="${s.width}" stroke-linecap="${s.cap || "round"}" stroke-linejoin="${s.join || "round"}"` : ""}`;
  const clipDefs: string[] = [];
  let clipN = 0;
  const eyeGroup = (side: "L" | "R", pose: string, ox: number, oy: number) => {
    const sideW = side === "L" ? "left" : "right";
    const T = (b: Bez) => moveB(b, ox, oy);
    const at = (kind: string, role: string) => { const b = eyeLayerAt(kind, side, role, pose); return b ? T(b) : undefined; };
    const ball = at("eye", "ball")!, lid = at("eye", "lid"), shadow = at("eye", "lidShadow"), lower = at("eye", "lower");
    const cb = "clip_ball_" + ++clipN, cl = "clip_lid_" + clipN;
    clipDefs.push(`<clipPath id="${cb}"><path d="${dOf(ball)}"/></clipPath>`);
    if (lid) clipDefs.push(`<clipPath id="${cl}"><path d="${dOf(lid)}"/></clipPath>`);
    const brows = pathEl("eye brow stroke", T(eyeLayerAt("brow", side, "browBack", pose)!), attrs(style("brow", side, "browBack"))) + "\n" + pathEl("eye brow", T(eyeLayerAt("brow", side, "browFront", pose)!), attrs(style("brow", side, "browFront")));
    if (only === "brows") return group(`brow ${sideW} ${pose}`, brows);
    let body = "";
    body += pathEl("eye ball", ball, attrs(style("eye", side, "ball")));
    if (!only) body += "\n" + brows;
    body += "\n" + group("inside eye", [
      pathEl("eye cornea", at("eye", "cornea")!, attrs(style("eye", side, "cornea"))),
      pathEl("pupil", at("eye", "shine")!, attrs(style("eye", side, "shine"))),
      lower ? pathEl("lower lid", lower, attrs(style("eye", side, "lower"))) : "",
      lid ? group("eye lid inner shadow", [pathEl("eye lid", lid, attrs(style("eye", side, "lid"))), shadow ? group("lid shadow clip", pathEl("lid shadow", shadow, attrs(style("eye", side, "lidShadow"))), ` clip-path="url(#${cl})"`) : ""].join("\n")) : ""
    ].filter(Boolean).join("\n"), ` clip-path="url(#${cb})"`);
    return group(`eye ${sideW} ${pose}`, body);
  };
  const mouthGroup = (m: MouthDef, ox: number, oy: number) => {
    const p = mouthParts(m), T = (b: Bez) => moveB(b, ox, oy);
    const cm = "clip_mouth_" + ++clipN;
    clipDefs.push(`<clipPath id="${cm}"><path d="${dOf(T(p.lips))}"/></clipPath>`);
    return group(`mouth ${m.name}`, [
      pathEl("lips", T(p.lips), `fill="#6b2a26" stroke="${ink}" stroke-width="3" stroke-linejoin="round"`),
      group("inside mouth", [pathEl("teeth top", T(p.tt), `fill="#ffffff"`), pathEl("teeth bottom", T(p.tb), `fill="#ffffff"`), pathEl("tongue", T(p.tongue), `fill="#e8857a"`)].join("\n"), ` clip-path="url(#${cm})"`)
    ].join("\n"));
  };
  const label = (x: number, y: number, s: string) => `<text x="${x}" y="${y}" font-family="Arial" font-size="13" fill="#7a5a48" text-anchor="middle">${esc(s)}</text>`;
  const parts: string[] = [], labels: string[] = [];
  // the face (rest poses)
  parts.push(group("head", `<circle id="${idOf("head shape")}" data-name="head shape" cx="${FX}" cy="${FY + 15}" r="165" fill="${skin}" stroke="${ink}" stroke-width="3"/>`));
  if (want("eyes") || want("brows")) parts.push(eyeGroup("L", "neutral", FX, FY + EYE_Y), eyeGroup("R", "neutral", FX, FY + EYE_Y));
  if (want("nose")) parts.push(group("nose", pathEl("nose stroke", { start: [FX - 4, FY + NOSE_Y - 10], closed: false, segs: [[[FX + 9, FY + NOSE_Y - 5], [FX + 10, FY + NOSE_Y + 7], [FX - 3, FY + NOSE_Y + 9]]] }, `fill="none" stroke="${ink}" stroke-width="3" stroke-linecap="round"`)));
  if (want("mouth")) parts.push(mouthGroup(MOUTHS[0], FX, FY + MOUTH_Y));
  labels.push(label(FX, 40, only ? only.toUpperCase() + " (rest) - the head circle is only a size guide" : "FACE (rest poses) - replace any shape, keep the layer names"));
  // pose sheet: eyes (one row), mouths (grid)
  const SX = 680;
  if (want("eyes") || want("brows")) labels.push(label(SX + 360, 40, only === "eyes" ? "EYE POSES" : only === "brows" ? "BROW POSES" : "EYE POSES (eyes + brows move together)"));
  if (want("eyes") || want("brows")) eyePoses.slice(1).forEach((pose, i) => {
    const ox = SX + 120 + i * 240, oy = 150;
    parts.push(eyeGroup("L", pose, ox, oy), eyeGroup("R", pose, ox, oy));
    labels.push(label(ox, oy + 95, pose));
  });
  if (want("mouth")) labels.push(label(SX + 360, 300, "MOUTH POSES (expressions + 8 lip sync shapes)"));
  if (want("mouth")) MOUTHS.slice(1).forEach((m, i) => {
    const col = i % 4, row = Math.floor(i / 4), ox = SX + 90 + col * 180, oy = 370 + row * 120;
    parts.push(mouthGroup(m, ox, oy));
    labels.push(label(ox, oy + 50, m.label));
  });
  const W = 1450, H = 760;
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" version="1.1" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<!-- Tooner Studio face kit. Replace any shape with your own drawing and keep the layer names. Eye layers: eye ball, eye brow stroke (back), eye brow (front), eye cornea, pupil (highlight), lower lid, eye lid (inside group eye lid inner shadow). Mouth layers: lips, teeth top, teeth bottom, tongue. Pose groups: eye left POSE, eye right POSE, mouth POSE. -->
<defs>
${clipDefs.join("\n")}
</defs>
<rect id="sheet_background" data-name="sheet background" x="0" y="0" width="${W}" height="${H}" fill="#fff6ee"/>
${parts.join("\n")}
${group("labels", labels.join("\n"))}
</svg>
`;
}
