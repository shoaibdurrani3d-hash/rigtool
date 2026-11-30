// Text Motion (owner round 7 phase 7a): a text block animated per letter, word or line - In, Emphasis (while it is on screen) and Out,
// with stagger and order - and styled like titles in animated videos: built-in fonts, fill or gradient, an accent colour for {words in
// braces}, up to 3 outlines, extrude (3D depth), drop shadow, glow, slant, letter spacing, CAPS, and a small aside line under it.
// It is a group (extra.tm = the settings) whose shapes are rebuilt from the settings; each shape knows its unit (extra.tmu) and the
// renderer moves / fades it from tmState() at the current frame. The group's own transform places the whole block (keyable as usual).
import type { GroupNode, Id, Paint, Scene, SceneNode, ShapeNode } from "./types";
import { measureLine, textFont } from "./geom";
import { fontCss } from "./fonts";
import { uid } from "./doc";

export type TMUnit = "letter" | "word" | "line";
export interface TMStyle {
  font: string; size: number; weight?: number; italic?: boolean; skew: number; track: number; lead: number; align: "left" | "center" | "right"; caps: boolean;
  fill: string; fill2: string | null; gradAngle: number; accent: string; accentScale: number;
  outlines: { color: string; width: number }[]; extrude: { depth: number; angle: number; color: string } | null;
  shadow: { dx: number; dy: number; blur: number; color: string; opacity: number } | null; glow: { color: string; size: number; strength: number } | null;
  asideFont: string; asideColor: string; asideSize: number;
  plate?: { shape: "pill" | "box" | "sharp" | "underline"; color: string; pad: number; border: string | null; borderW: number; opacity: number } | null;      // a plate behind the text (badges, stamps)
  persp?: { taper: number; tilt: number } | null;      // signs on surfaces: letters shrink toward the end (taper = end size) on a tilted baseline
}
export interface TMAnim { unit: TMUnit; inP: string; inDur: number; stagger: number; order: "forward" | "backward" | "center" | "edges" | "random"; emP: string; emAmt: number; emSpeed: number; outP: string; outDur: number; outStagger: number; at: number; hold: number;
  times?: number[]; hi?: { color: string; on: [number, number][] } }      // times = each unit's own start frame (captions: when the word is said); hi = highlight colour while [from, to) (karaoke)
export interface TMSpec { text: string; aside: string; style: TMStyle; anim: TMAnim; callout?: import("./callout").Callout; sound?: import("./audio").TMSound }
export interface TMU { i: number; n: number; layer: "face" | "outline" | "extrude" | "shadow" | "plate"; ch?: string }      // a shape's unit (ch = its text, for count / scramble)

export const defaultTMStyle = (): TMStyle => ({ font: "luckiest", size: 96, skew: 0, track: 0.02, lead: 1.05, align: "center", caps: true, fill: "#ffffff", fill2: null, gradAngle: 90, accent: "#e8433a", accentScale: 1,
  outlines: [{ color: "#1a1420", width: 8 }], extrude: null, shadow: { dx: 0, dy: 10, blur: 6, color: "#000000", opacity: 0.45 }, glow: null, asideFont: "alegreya", asideColor: "#f4ead8", asideSize: 0.34 });
export const defaultTMAnim = (): TMAnim => ({ unit: "letter", inP: "pop", inDur: 10, stagger: 2, order: "forward", emP: "none", emAmt: 1, emSpeed: 1, outP: "fade", outDur: 8, outStagger: 1, at: 0, hold: 48 });
export const defaultTM = (): TMSpec => ({ text: "Your {text} here", aside: "", style: defaultTMStyle(), anim: defaultTMAnim() });
export const tmOf = (n: SceneNode | undefined): TMSpec | null => ((n?.extra as { tm?: TMSpec } | undefined)?.tm ?? null);

// ---- layout: units with their text, centre and size (group space, the block centred on 0,0) ----
interface Unit { text: string; x: number; y: number; size: number; accent: boolean; aside: boolean; font: string; italic?: boolean; weight?: number; key?: number }      // key: pieces of one line share it (line mode)
type Tok = { s: string; accent: boolean };
function tokens(line: string): Tok[] {      // {braced} parts are accent words
  const out: Tok[] = []; let acc = false, cur = "";
  for (const c of line) { if (c === "{" || c === "}") { if (cur) out.push({ s: cur, accent: acc }); cur = ""; acc = c === "{"; } else cur += c; }
  if (cur) out.push({ s: cur, accent: acc });
  return out;
}
export function layoutTM(spec: TMSpec): { units: Unit[]; w: number; h: number } {
  const S = spec.style, units: Unit[] = [], rows: { u: Unit[]; w: number; h: number }[] = [];
  const block = (text: string, size: number, fontId: string, aside: boolean, italic?: boolean, weight?: number) => {
    for (const raw of (S.caps && !aside ? text.toUpperCase() : text).split("\n")) {
      const toks = tokens(raw), row: Unit[] = []; let x = 0, hmax = size;
      for (const tk of toks) {
        const sz = tk.accent && !aside ? size * S.accentScale : size, font = textFont({ size: sz, font: fontCss(fontId), italic, weight: weight ?? S.weight ?? 700 }), tr = S.track * sz;
        hmax = Math.max(hmax, sz);
        const pushRun = (s: string) => {      // letters, words or the whole run, with letter spacing; kerning kept from prefix widths
          if (spec.anim.unit === "letter") { let pre = ""; for (const ch of s) { const a = measureLine(pre, font, sz), b = measureLine(pre + ch, font, sz); if (ch.trim()) row.push({ text: ch, x: x + (a + b) / 2 + tr * [...pre].length, y: 0, size: sz, accent: tk.accent, aside, font: fontId, italic, weight }); pre += ch; } x += measureLine(s, font, sz) + tr * [...s].length; }
          else if (spec.anim.unit === "word") { for (const part of s.split(/(\s+)/)) { if (!part) continue; const w = measureLine(part, font, sz) + tr * [...part].length; if (part.trim()) row.push({ text: part, x: x + w / 2, y: 0, size: sz, accent: tk.accent, aside, font: fontId, italic, weight }); x += w; } }
          else { const w = measureLine(s, font, sz) + tr * [...s].length; if (s.trim()) row.push({ text: s, x: x + w / 2, y: 0, size: sz, accent: tk.accent, aside, font: fontId, italic, weight }); x += w; }
        };
        pushRun(tk.s);
      }
      if (spec.anim.unit === "line") for (const u of row) u.key = rows.length;      // the accent pieces of a line move with it
      rows.push({ u: row, w: x, h: hmax * (aside ? 1.15 : S.lead) });
    }
  };
  block(spec.text, S.size, S.font, false, S.italic, S.weight);
  if (spec.aside.trim()) block(spec.aside, S.size * S.asideSize, S.asideFont, true, true, 400);
  const W = Math.max(1, ...rows.map((r) => r.w)), H = rows.reduce((a, r) => a + r.h, 0);
  let y = -H / 2;
  for (const r of rows) {
    const off = S.align === "left" ? -W / 2 : S.align === "right" ? W / 2 - r.w : -r.w / 2;
    for (const u of r.u) { u.x += off; u.y = y + r.h / 2; units.push(u); }
    y += r.h;
  }
  if (spec.anim.unit !== "line") units.forEach((u, k) => { u.key = k; });
  return { units, w: W, h: H };
}
// the animation index of each unit (pieces with the same key share one) and how many there are
export function unitIndex(units: Unit[]): { idx: number[]; n: number } { const keys = [...new Set(units.map((u) => u.key ?? 0))]; return { idx: units.map((u) => keys.indexOf(u.key ?? 0)), n: keys.length }; }

// ---- the shapes: shadow, extrude, outlines (outer first), face - per unit ----
const shade = (hex: string, k: number) => { const v = parseInt(hex.slice(1, 7), 16), f = (c: number) => Math.round(Math.max(0, Math.min(255, c * k))).toString(16).padStart(2, "0"); return "#" + f((v >> 16) & 255) + f((v >> 8) & 255) + f(v & 255); };
export function buildTM(spec: TMSpec, gid: Id, depth: number, ids: Id[] = []): ShapeNode[] {
  const S = spec.style, { units, w, h } = layoutTM(spec), out: ShapeNode[] = [], UI = unitIndex(units); let k = 0;
  if (S.persp && (S.persp.taper !== 1 || S.persp.tilt)) {      // fake perspective: sizes run from 1 to taper along the line, the baseline tilts
    const tp = Math.max(0.1, S.persp.taper), tn = Math.tan((S.persp.tilt * Math.PI) / 180);
    for (const u of units) { const f = (u.x + w / 2) / Math.max(1, w), kk = 1 + (tp - 1) * f; (u as Unit & { k?: number }).k = kk; u.x = -w / 2 + (u.x + w / 2) * (1 + (tp - 1) * f / 2); u.y = u.y * kk + (u.x + w / 2) * tn; }
  }
  if (S.plate && S.plate.opacity > 0) {      // the plate behind everything, sized to the text block
    const P = S.plate, pw = w + P.pad * 2, ph = P.shape === "underline" ? Math.max(4, S.size * 0.12) : h + P.pad * 1.2, py = P.shape === "underline" ? h / 2 + ph : 0;
    out.push({ id: ids[k++] ?? uid("s"), kind: "shape", name: "plate", parent: gid, visible: true, locked: false, opacity: P.opacity, depth, t: { x: 0, y: py, rot: 0, sx: 1, sy: 1 },
      geom: { type: "rect", w: pw, h: ph, r: P.shape === "pill" ? ph / 2 : P.shape === "box" ? Math.min(14, ph * 0.2) : 0 }, fill: { type: "solid", color: P.color }, stroke: P.border && P.borderW > 0 ? { color: P.border, width: P.borderW } : null, extra: { tmu: { i: 0, n: UI.n, layer: "plate" } } } as ShapeNode);
  }
  const a = (S.gradAngle * Math.PI) / 180, gx = Math.cos(a) * w / 2, gy = Math.sin(a) * h / 2;
  const mk = (u: Unit, i: number, layer: TMU["layer"], name: string, extra: Partial<ShapeNode>, dx = 0, dy = 0): ShapeNode => ({
    id: ids[k++] ?? uid("s"), kind: "shape", name, parent: gid, visible: true, locked: false, opacity: 1, depth, t: { x: u.x + dx * ((u as Unit & { k?: number }).k ?? 1), y: u.y + dy * ((u as Unit & { k?: number }).k ?? 1), rot: 0, sx: (u as Unit & { k?: number }).k ?? 1, sy: (u as Unit & { k?: number }).k ?? 1 },
    geom: { type: "text", text: u.text, size: u.size, font: fontCss(u.font), weight: u.aside ? 400 : u.weight ?? S.weight ?? 700, italic: u.italic, skew: u.aside ? 0 : S.skew, align: "center", lead: 1 },
    fill: null, stroke: null, extra: { tmu: { i: UI.idx[i], n: UI.n, layer, ch: u.text } }, ...extra } as ShapeNode);
  units.forEach((u, i) => {
    const base = u.aside ? S.asideColor : u.accent ? S.accent : S.fill;
    const face: Paint = !u.aside && !u.accent && S.fill2 ? { type: "linear", x0: -gx - u.x, y0: -gy - u.y, x1: gx - u.x, y1: gy - u.y, stops: [{ at: 0, color: S.fill }, { at: 1, color: S.fill2 }] } : { type: "solid", color: base };
    if (S.shadow && S.shadow.opacity > 0) out.push(mk(u, i, "shadow", "shadow", { fill: { type: "solid", color: S.shadow.color }, opacity: S.shadow.opacity, ...(S.shadow.blur > 0 ? { blur: S.shadow.blur } : {}), ...(S.outlines.length && !u.aside ? { stroke: { color: S.shadow.color, width: S.outlines.reduce((q, o) => q + o.width, 0) * 2 } } : {}) }, S.shadow.dx, S.shadow.dy));
    if (S.extrude && S.extrude.depth > 0 && !u.aside) {
      const ea = (S.extrude.angle * Math.PI) / 180, steps = Math.max(1, Math.min(12, Math.round(S.extrude.depth / 2))), sw = S.outlines.reduce((q, o) => q + o.width, 0) * 2;
      for (let s = steps; s >= 1; s--) { const d = (S.extrude.depth * s) / steps; out.push(mk(u, i, "extrude", "extrude", { fill: { type: "solid", color: shade(S.extrude.color, 1 - 0.25 * (s / steps)) }, ...(sw ? { stroke: { color: shade(S.extrude.color, 1 - 0.25 * (s / steps)), width: sw } } : {}) }, Math.cos(ea) * d, Math.sin(ea) * d)); }
    }
    if (!u.aside) { let acc = S.outlines.reduce((q, o) => q + o.width, 0); for (let j = S.outlines.length - 1; j >= 0; j--) { const o = S.outlines[j]; if (o.width > 0) out.push(mk(u, i, "outline", "outline", { fill: { type: "solid", color: o.color }, stroke: { color: o.color, width: acc * 2 } })); acc -= o.width; } }
    out.push(mk(u, i, "face", u.text, { fill: face, ...(S.glow && S.glow.strength > 0 && !u.aside ? { glow: { color: S.glow.color, size: S.glow.size, strength: S.glow.strength } } : {}) }));
  });
  return out;
}
// a new Text Motion block at (x, y)
export function makeTM(spec: TMSpec, x: number, y: number, name = "Text motion"): { group: GroupNode; kids: ShapeNode[] } {
  const id = uid("tm"), kids = buildTM(spec, id, 1);
  return { group: { id, kind: "group", name, parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x, y, rot: 0, sx: 1, sy: 1 }, children: kids.map((q) => q.id), extra: { tm: spec } }, kids };
}
// rebuild after a settings change (ids kept where possible)
export function setTM(s: Scene, gid: Id, patch: { text?: string; aside?: string; style?: Partial<TMStyle>; anim?: Partial<TMAnim>; callout?: import("./callout").Callout | null; sound?: import("./audio").TMSound | null }): Scene {
  const g = s.nodes[gid], cur = tmOf(g); if (!g || g.kind !== "group" || !cur) return s;
  const spec: TMSpec = { ...cur, ...(patch.text !== undefined ? { text: patch.text } : {}), ...(patch.aside !== undefined ? { aside: patch.aside } : {}), style: { ...cur.style, ...(patch.style ?? {}) }, anim: { ...cur.anim, ...(patch.anim ?? {}) } };
  if (patch.callout !== undefined) { if (patch.callout) spec.callout = patch.callout; else delete spec.callout; }
  if (patch.sound !== undefined) { if (patch.sound) spec.sound = patch.sound; else delete spec.sound; }
  const kids = buildTM(spec, gid, g.depth, g.children), nodes = { ...s.nodes };
  for (const c of g.children) delete nodes[c];
  for (const q of kids) nodes[q.id] = q;
  nodes[gid] = { ...g, children: kids.map((q) => q.id), extra: { ...(g.extra ?? {}), tm: spec } } as GroupNode;
  return { ...s, nodes };
}

// ---- animation ----
const cl = (v: number) => Math.max(0, Math.min(1, v));
const oCubic = (p: number) => 1 - (1 - p) ** 3, iCubic = (p: number) => p ** 3;
const oBack = (p: number, s = 1.9) => 1 + (s + 1) * (p - 1) ** 3 + s * (p - 1) ** 2;
const oElastic = (p: number) => (p <= 0 ? 0 : p >= 1 ? 1 : 2 ** (-10 * p) * Math.sin((p * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1);
const oBounce = (p: number) => { const n = 7.5625, d = 2.75; return p < 1 / d ? n * p * p : p < 2 / d ? n * (p -= 1.5 / d) * p + 0.75 : p < 2.5 / d ? n * (p -= 2.25 / d) * p + 0.9375 : n * (p -= 2.625 / d) * p + 0.984375; };
const hash = (a: number, b: number) => { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); };
export interface TMState { dx: number; dy: number; rot: number; sx: number; sy: number; op: number; blur: number; text?: string; hi?: string }
const ID = (): TMState => ({ dx: 0, dy: 0, rot: 0, sx: 1, sy: 1, op: 1, blur: 0 });
type Fx = (p: number, s: number, i: number, n: number) => Partial<TMState>;      // p = 0..1 progress, s = font size, i / n = unit
export const TM_IN: Record<string, { label: string; f: Fx }> = {
  none: { label: "Appear", f: (p) => ({ op: p > 0 ? 1 : 0 }) },
  fade: { label: "Fade", f: (p) => ({ op: oCubic(p) }) },
  pop: { label: "Pop", f: (p) => { const k = oBack(p); return { sx: k, sy: k, op: cl(p * 4) }; } },
  slideUp: { label: "Slide up", f: (p, s) => ({ dy: (1 - oCubic(p)) * s * 0.8, op: oCubic(p) }) },
  slideDown: { label: "Slide down", f: (p, s) => ({ dy: -(1 - oCubic(p)) * s * 0.8, op: oCubic(p) }) },
  slideLeft: { label: "Slide from right", f: (p, s) => ({ dx: (1 - oCubic(p)) * s * 1.5, op: oCubic(p) }) },
  slideRight: { label: "Slide from left", f: (p, s) => ({ dx: -(1 - oCubic(p)) * s * 1.5, op: oCubic(p) }) },
  drop: { label: "Drop + bounce", f: (p, s) => ({ dy: -(1 - oBounce(p)) * s * 2.2, op: cl(p * 5) }) },
  rise: { label: "Rise", f: (p, s) => ({ dy: (1 - oBack(p, 1.2)) * s * 0.6, op: cl(p * 2), rot: (1 - oCubic(p)) * 8 }) },
  punch: { label: "Zoom punch", f: (p) => { const k = 1 + (1 - oCubic(p)) * 2.2; return { sx: k, sy: k, op: cl(p * 3) }; } },
  stamp: { label: "Stamp", f: (p, s, i) => { const k = p < 0.6 ? 2.4 - 1.4 * oCubic(p / 0.6) : 1 + Math.sin((p - 0.6) * 40) * 0.05 * (1 - p); return { sx: k, sy: k, op: cl(p * 4), rot: (1 - cl(p / 0.6)) * (hash(i, 1) - 0.5) * 20 }; } },
  type: { label: "Typewriter", f: (p) => ({ op: p > 0 ? 1 : 0 }) },
  spin: { label: "Spin in", f: (p) => { const k = oCubic(p); return { rot: (1 - k) * -360, sx: k, sy: k, op: cl(p * 3) }; } },
  flip: { label: "Flip", f: (p) => ({ sx: Math.max(0.01, oBack(p, 1.4)), op: cl(p * 3) }) },
  unfold: { label: "Unfold", f: (p) => ({ sy: Math.max(0.01, oBack(p, 2)), op: cl(p * 3) }) },
  blur: { label: "Blur in", f: (p) => ({ op: oCubic(p), blur: (1 - oCubic(p)) * 14, sx: 1 + (1 - p) * 0.15, sy: 1 + (1 - p) * 0.15 }) },
  scramble: { label: "Scramble / decode", f: (p) => ({ op: p > 0 ? 1 : 0 }) },
  elastic: { label: "Elastic", f: (p) => { const k = oElastic(p); return { sx: k, sy: k, op: cl(p * 4) }; } },
  swing: { label: "Swing", f: (p) => ({ rot: (1 - oElastic(p)) * -70, op: cl(p * 3) }) },
  wave: { label: "Wave in", f: (p, s) => ({ dy: (1 - oBack(p, 2.5)) * s * 0.9, rot: (1 - oCubic(p)) * -25, op: cl(p * 3) }) },
  flicker: { label: "Flicker on", f: (p, s, i) => ({ op: p >= 1 ? 1 : hash(i, Math.floor(p * 14)) > 0.55 - p * 0.4 ? 1 : 0.1 }) },
  roll: { label: "Roll in", f: (p, s) => ({ dx: -(1 - oCubic(p)) * s * 3, rot: (1 - oCubic(p)) * -360, op: cl(p * 3) }) },
  squash: { label: "Squash land", f: (p, s) => { const fall = cl(p / 0.55), land = cl((p - 0.55) / 0.45); return { dy: -(1 - fall * fall) * s * 1.8, sy: p < 0.55 ? 1.15 : 1 - Math.sin(land * Math.PI) * 0.35, sx: p < 0.55 ? 0.9 : 1 + Math.sin(land * Math.PI) * 0.25, op: cl(p * 5) }; } },
  count: { label: "Count up (numbers)", f: (p) => ({ op: p > 0 ? 1 : 0 }) },
};
export const TM_OUT: Record<string, { label: string; f: Fx }> = {      // p = 0 (still in) .. 1 (gone)
  none: { label: "Cut", f: (p) => ({ op: p > 0 ? 0 : 1 }) },
  stay: { label: "Stay", f: () => ({}) },
  fade: { label: "Fade", f: (p) => ({ op: 1 - p }) },
  popOut: { label: "Pop out", f: (p) => { const k = 1 - iCubic(p); return { sx: k + Math.sin(p * Math.PI) * 0.2, sy: k + Math.sin(p * Math.PI) * 0.2, op: 1 - cl((p - 0.6) / 0.4) }; } },
  slideUp: { label: "Slide up", f: (p, s) => ({ dy: -iCubic(p) * s, op: 1 - p }) },
  slideDown: { label: "Slide down", f: (p, s) => ({ dy: iCubic(p) * s, op: 1 - p }) },
  slideLeft: { label: "Slide left", f: (p, s) => ({ dx: -iCubic(p) * s * 2, op: 1 - p }) },
  slideRight: { label: "Slide right", f: (p, s) => ({ dx: iCubic(p) * s * 2, op: 1 - p }) },
  fall: { label: "Fall", f: (p, s, i) => ({ dy: p * p * s * 6, rot: p * (hash(i, 2) - 0.5) * 120, op: 1 - cl((p - 0.5) / 0.5) }) },
  zoomOut: { label: "Shrink", f: (p) => { const k = 1 - iCubic(p); return { sx: k, sy: k, op: 1 - cl((p - 0.7) / 0.3) }; } },
  blowUp: { label: "Blow up", f: (p) => { const k = 1 + iCubic(p) * 2.5; return { sx: k, sy: k, op: 1 - p }; } },
  typeOff: { label: "Backspace", f: (p) => ({ op: p > 0 ? 0 : 1 }) },
  spinOut: { label: "Spin out", f: (p) => { const k = 1 - iCubic(p); return { rot: p * 360, sx: k, sy: k, op: 1 - p }; } },
  flipOut: { label: "Flip out", f: (p) => ({ sx: Math.max(0.01, 1 - iCubic(p)), op: 1 - cl((p - 0.8) / 0.2) }) },
  blurOut: { label: "Blur out", f: (p) => ({ op: 1 - p, blur: p * 14 }) },
  scatter: { label: "Scatter", f: (p, s, i) => { const a = hash(i, 3) * Math.PI * 2, d = iCubic(p) * s * 4; return { dx: Math.cos(a) * d, dy: Math.sin(a) * d, rot: (hash(i, 4) - 0.5) * 360 * p, op: 1 - p }; } },
};
export const TM_EM: Record<string, { label: string; f: (t: number, s: number, i: number, amt: number) => Partial<TMState> }> = {      // t = seconds since it settled
  none: { label: "None", f: () => ({}) },
  wave: { label: "Wave", f: (t, s, i, a) => ({ dy: Math.sin(t * 5 - i * 0.6) * s * 0.08 * a }) },
  pulse: { label: "Pulse", f: (t, s, i, a) => { const k = 1 + Math.sin(t * 6) * 0.05 * a; return { sx: k, sy: k }; } },
  shake: { label: "Shake (angry)", f: (t, s, i, a) => ({ dx: (hash(i, Math.floor(t * 30)) - 0.5) * s * 0.08 * a, dy: (hash(i + 9, Math.floor(t * 30)) - 0.5) * s * 0.08 * a }) },
  wobble: { label: "Wobble", f: (t, s, i, a) => ({ rot: Math.sin(t * 7 + i) * 6 * a }) },
  float: { label: "Float", f: (t, s, i, a) => ({ dy: Math.sin(t * 2 + i * 0.4) * s * 0.06 * a }) },
  jelly: { label: "Jelly", f: (t, s, i, a) => { const k = Math.sin(t * 9 + i * 0.5) * 0.08 * a; return { sx: 1 + k, sy: 1 - k }; } },
  flicker: { label: "Flicker (scary)", f: (t, s, i, a) => ({ op: hash(i, Math.floor(t * 18)) < 0.08 * a ? 0.25 : 1 }) },
  heartbeat: { label: "Heartbeat", f: (t, s, i, a) => { const ph = (t * 1.3) % 1, k = 1 + (Math.exp(-((ph - 0.1) ** 2) * 600) + 0.7 * Math.exp(-((ph - 0.3) ** 2) * 600)) * 0.12 * a; return { sx: k, sy: k }; } },
  swing: { label: "Swing", f: (t, s, i, a) => ({ rot: Math.sin(t * 3) * 8 * a }) },
  glitch: { label: "Glitch", f: (t, s, i, a) => { const on = hash(i, Math.floor(t * 12)) < 0.12 * a; return on ? { dx: (hash(i, Math.floor(t * 40)) - 0.5) * s * 0.5, sx: 1.1 } : {}; } },
};
// the order a unit starts in (0 .. n-1)
function rank(i: number, n: number, order: TMAnim["order"]): number {
  if (order === "backward") return n - 1 - i;
  if (order === "center") return Math.abs(i - (n - 1) / 2) * 2 * ((n - 1) / Math.max(1, n - 1)) / 2;
  if (order === "edges") return ((n - 1) / 2 - Math.abs(i - (n - 1) / 2));
  if (order === "random") { const r = Array.from({ length: n }, (_, k) => k).sort((x, y) => hash(x, 7) - hash(y, 7)); return r.indexOf(i); }
  return i;
}
// when the whole block is fully in / starts going out / is gone (frames)
export function tmTimes(a: TMAnim, n: number): { inEnd: number; outStart: number; end: number } {
  const span = a.order === "center" || a.order === "edges" ? (n - 1) / 2 : n - 1;
  const inEnd = (a.times?.length ? Math.max(...a.times) : a.at + Math.max(0, span) * a.stagger) + a.inDur, outStart = a.hold < 0 || a.outP === "stay" ? Infinity : inEnd + a.hold;
  return { inEnd, outStart, end: outStart + Math.max(0, span) * a.outStagger + a.outDur };
}
const SCR = "ABCDEFGHJKLMNPQRSTUVWXYZ0123456789#$%&";
// the plate: opens sideways with the first unit, fades with the block's out
export function tmPlateState(a: TMAnim, n: number, f: number): TMState {
  const st = ID(), T = tmTimes(a, n), p = a.inDur > 0 ? cl((f - a.at) / Math.max(4, a.inDur)) : f >= a.at ? 1 : 0;
  if (f < a.at) return { ...st, op: 0 };
  st.sx = Math.max(0.01, oBack(p, 1.2)); st.op = cl(p * 3);
  if (f >= T.outStart) st.op *= 1 - cl((f - T.outStart) / Math.max(1, T.end - T.outStart));
  return st;
}
// a unit's state at frame f (fps for the emphasis clock); size = font size; ch = its text (count / scramble)
export function tmState(a: TMAnim, u: TMU, f: number, fps: number, size: number, all?: string): TMState {
  const n = u.n, r = rank(u.i, n, a.order), st = ID(), T = tmTimes(a, n);
  const t0 = a.times?.[u.i] ?? a.at + r * a.stagger, pin = a.inDur > 0 ? cl((f - t0) / a.inDur) : f >= t0 ? 1 : 0;
  if (f < t0) return { ...st, op: 0 };
  const merge = (q: Partial<TMState>) => { st.dx += q.dx ?? 0; st.dy += q.dy ?? 0; st.rot += q.rot ?? 0; st.sx *= q.sx ?? 1; st.sy *= q.sy ?? 1; st.op *= q.op ?? 1; st.blur += q.blur ?? 0; };
  merge((TM_IN[a.inP] ?? TM_IN.fade).f(pin, size, u.i, n));
  if (a.inP === "scramble" && pin < 0.85 && u.ch) st.text = [...u.ch].map((c, k) => (c.trim() ? SCR[Math.floor(hash(u.i * 31 + k, Math.floor(f / 2)) * SCR.length)] : c)).join("");
  if (a.inP === "count" && all !== undefined) st.text = countText(all, u, oCubic(pin));
  const os = T.outStart + (a.outP === "typeOff" ? n - 1 - u.i : r) * a.outStagger;      // out in the same order (Backspace: from the end)
  if (f >= t0 + a.inDur && f < os) merge((TM_EM[a.emP] ?? TM_EM.none).f((f - t0 - a.inDur) / fps, size, u.i, a.emAmt * (a.emSpeed > 0 ? 1 : 0)));
  const hw = a.hi?.on[u.i]; if (hw && f >= hw[0] && f < hw[1]) st.hi = a.hi!.color;      // karaoke: this word is being said
  if (f >= os) { const po = a.outDur > 0 ? cl((f - os) / a.outDur) : 1; merge((TM_OUT[a.outP] ?? TM_OUT.fade).f(po, size, u.i, n)); }
  return st;
}
// counting numbers: the digits of the block's number at a fraction of its value; letter units show their place (blank before the number has
// that many digits), word / line units show the whole number
export function countText(all: string, u: TMU, k: number): string {
  const m = /\d[\d,.]*/.exec(all); if (!m) return u.ch ?? "";
  const target = parseFloat(m[0].replace(/,/g, "")), dec = (m[0].split(".")[1] ?? "").length;
  const s = (target * k).toFixed(dec), [ip, dp] = s.split("."), g = m[0].includes(",") ? ip.replace(/\B(?=(\d{3})+(?!\d))/g, ",") : ip, now = dp !== undefined ? g + "." + dp : g;
  if (!u.ch || [...u.ch].length !== 1) return now;
  const full = all.slice(0, m.index) + now.padStart(m[0].length, " ") + all.slice(m.index + m[0].length);      // same length as the text: places line up
  let seen = -1; for (let p = 0; p < all.length; p++) { if (!all[p].trim()) continue; if (++seen === u.i) return full[p] ?? u.ch; }
  return u.ch;
}
// the main text as shown (CAPS, no braces), for counting
export const tmDisplay = (spec: TMSpec) => (spec.style.caps ? spec.text.toUpperCase() : spec.text).replace(/[{}]/g, "");

// ---- looks: whole style + animation set-ups to start from (your own text is kept) ----
type Look = { id: string; label: string; style: Partial<TMStyle>; anim: Partial<TMAnim>; sample?: string; aside?: string; sound?: import("./audio").TMSound };
const OL = (c: string, w: number) => [{ color: c, width: w }];
export const TM_LOOKS: Look[] = [
  { id: "cartoon", sound: { sfx: "pop", each: true, vol: 0.5 }, label: "Cartoon punch", style: { font: "luckiest", fill: "#ffffff", fill2: null, outlines: OL("#1a1420", 8), extrude: null, shadow: { dx: 0, dy: 10, blur: 6, color: "#000000", opacity: 0.45 }, glow: null, skew: 0, caps: true, track: 0.02 }, anim: { unit: "letter", inP: "pop", stagger: 2, inDur: 10, emP: "none", outP: "popOut" } },
  { id: "headline", sound: { sfx: "swoosh", each: false, vol: 0.7 }, label: "Headline + aside", sample: "Can't sleep", aside: "(a god with insomnia)", style: { font: "rubik", weight: 800, fill: "#ffffff", fill2: null, outlines: OL("#141018", 5), extrude: null, shadow: { dx: 0, dy: 6, blur: 4, color: "#000000", opacity: 0.5 }, glow: null, skew: 0, caps: true, track: 0, asideFont: "alegreya", asideColor: "#f4ead8", asideSize: 0.36 }, anim: { unit: "word", inP: "slideUp", stagger: 3, inDur: 9, emP: "none", outP: "fade" } },
  { id: "chapter", sound: { sfx: "riser", each: false, vol: 0.6 }, label: "Chapter title", sample: "The Gravedigger", aside: "chapter five", style: { font: "fraktur", fill: "#f6e6c4", fill2: null, outlines: [], extrude: null, shadow: { dx: 0, dy: 4, blur: 10, color: "#000000", opacity: 0.6 }, glow: { color: "#ffb060", size: 28, strength: 0.5 }, caps: false, track: 0.01, asideFont: "alegreya-sc", asideColor: "#e0a050", asideSize: 0.3 }, anim: { unit: "word", inP: "blur", stagger: 6, inDur: 20, emP: "none", outP: "blurOut" } },
  { id: "retro", sound: { sfx: "stamp", each: true, vol: 0.7 }, label: "Retro name reveal", sample: "Tommy\n{Vercetti}", style: { font: "anton", fill: "#ffffff", fill2: "#ffc6e0", gradAngle: 90, accent: "#ff4f9a", accentScale: 1.35, outlines: [{ color: "#2a0f3a", width: 5 }, { color: "#ffffff", width: 4 }], extrude: { depth: 16, angle: 60, color: "#4a1460" }, shadow: null, glow: null, skew: -8, caps: true, track: 0.01, lead: 0.95 }, anim: { unit: "word", inP: "stamp", stagger: 6, inDur: 12, emP: "none", outP: "slideLeft" } },
  { id: "label", sound: { sfx: "scribble", each: false, vol: 0.6 }, label: "Handwritten label", sample: "Night sentinels", style: { font: "caveat", fill: "#ffffff", fill2: null, outlines: OL("#141018", 4), extrude: null, shadow: { dx: 0, dy: 3, blur: 3, color: "#000000", opacity: 0.4 }, glow: null, skew: 0, caps: true, track: 0.02 }, anim: { unit: "letter", inP: "type", stagger: 1, inDur: 1, emP: "none", outP: "fade" } },
  { id: "comic", sound: { sfx: "impact", each: false, vol: 0.8 }, label: "Comic shout", sample: "Boom!", style: { font: "bangers", fill: "#ffd23a", fill2: "#ff8a1e", gradAngle: 90, outlines: OL("#1a1010", 7), extrude: { depth: 10, angle: 45, color: "#c0281e" }, shadow: null, glow: null, skew: -6, caps: true, track: 0.03 }, anim: { unit: "letter", inP: "punch", stagger: 1, inDur: 8, emP: "shake", emAmt: 0.6, outP: "blowUp" } },
  { id: "typewriter", sound: { sfx: "type", each: true, vol: 0.6 }, label: "Typewriter note", sample: "Remember these numbers", style: { font: "typewriter", fill: "#f2ead8", fill2: null, outlines: [], extrude: null, shadow: { dx: 2, dy: 3, blur: 2, color: "#000000", opacity: 0.5 }, glow: null, caps: false, track: 0 }, anim: { unit: "letter", inP: "type", stagger: 1.5, inDur: 1, emP: "none", outP: "typeOff", outStagger: 0.5 } },
  { id: "classic", sound: { sfx: "ding", each: false, vol: 0.4 }, label: "Classical gold", sample: "The Law of Olympus", style: { font: "cinzel", fill: "#f6d88a", fill2: "#a8702a", gradAngle: 90, outlines: OL("#2a1a0a", 3), extrude: null, shadow: { dx: 0, dy: 5, blur: 6, color: "#000000", opacity: 0.5 }, glow: null, caps: true, track: 0.08 }, anim: { unit: "letter", inP: "fade", order: "center", stagger: 1, inDur: 14, emP: "none", outP: "fade" } },
  { id: "neon", sound: { sfx: "glitch", each: false, vol: 0.4 }, label: "Neon sign", sample: "Ice cream", style: { font: "monoton", fill: "#ffe0f4", fill2: null, outlines: OL("#ff4fbf", 3), extrude: null, shadow: null, glow: { color: "#ff4fbf", size: 30, strength: 1 }, caps: true, track: 0.04 }, anim: { unit: "letter", inP: "flicker", stagger: 2, inDur: 14, emP: "flicker", emAmt: 0.5, outP: "none" } },
  { id: "stamp", sound: { sfx: "stamp", each: true, vol: 0.8 }, label: "Date stamp", sample: "1 · 11 · 15", style: { font: "anton", fill: "#f3e6cc", fill2: null, outlines: OL("#1a1420", 6), extrude: { depth: 8, angle: 70, color: "#2a2030" }, shadow: null, glow: null, skew: 0, caps: true, track: 0.04 }, anim: { unit: "word", inP: "stamp", stagger: 8, inDur: 10, emP: "none", outP: "fade" } },
  { id: "scary", sound: { sfx: "heartbeat", each: false, vol: 0.7 }, label: "Scary", sample: "Mother demon", style: { font: "fraktur", fill: "#e8e0d0", fill2: "#8a1010", gradAngle: 90, outlines: OL("#0a0a0a", 4), extrude: null, shadow: { dx: 0, dy: 0, blur: 14, color: "#ff2020", opacity: 0.6 }, glow: null, caps: false, track: 0.02 }, anim: { unit: "letter", inP: "blur", stagger: 2, inDur: 16, emP: "flicker", emAmt: 0.6, outP: "blurOut" } },
  { id: "counter", sound: { sfx: "click", each: false, vol: 0.6 }, label: "Counter", sample: "4,200", aside: "likes", style: { font: "anton", fill: "#ffffff", fill2: null, outlines: OL("#141018", 6), extrude: null, shadow: { dx: 0, dy: 6, blur: 4, color: "#000000", opacity: 0.5 }, glow: null, caps: true, track: 0.02 }, anim: { unit: "letter", inP: "count", stagger: 0, inDur: 36, emP: "none", outP: "fade" } },
  { id: "map", sound: { sfx: "paper", each: false, vol: 0.5 }, label: "Map label", sample: "Docks", style: { font: "alegreya-sc", fill: "#f4ead8", fill2: null, outlines: OL("#2a1a10", 4), extrude: null, shadow: null, glow: null, caps: true, track: 0.18 }, anim: { unit: "letter", inP: "fade", order: "center", stagger: 1.5, inDur: 10, emP: "none", outP: "fade" } },
  { id: "badge", sound: { sfx: "whoosh", each: false, vol: 0.4 }, label: "Corner badge", sample: "God of War · 2005", style: { font: "alegreya-sc", weight: 700, size: 30, fill: "#f4ead8", fill2: null, outlines: [], extrude: null, shadow: null, glow: null, caps: true, track: 0.12, plate: { shape: "box", color: "#14101c", pad: 16, border: "#c8a060", borderW: 2, opacity: 0.85 } }, anim: { unit: "line", inP: "fade", stagger: 0, inDur: 10, emP: "none", outP: "stay" } },
  { id: "datetag", sound: { sfx: "stamp", each: false, vol: 0.8 }, label: "Date tag", sample: "2044", style: { font: "anton", fill: "#1a1420", fill2: null, outlines: [], extrude: null, shadow: { dx: 3, dy: 5, blur: 4, color: "#000000", opacity: 0.4 }, glow: null, caps: true, track: 0.1, plate: { shape: "sharp", color: "#f3e6cc", pad: 18, border: "#1a1420", borderW: 3, opacity: 1 } }, anim: { unit: "word", inP: "stamp", stagger: 0, inDur: 10, emP: "none", outP: "stay" } },
  { id: "callout", sound: { sfx: "swoosh", each: false, vol: 0.5 }, label: "Callout label", sample: "King Novik", style: { font: "rubik", weight: 800, fill: "#ffffff", fill2: null, outlines: OL("#141018", 5), extrude: null, shadow: { dx: 0, dy: 4, blur: 3, color: "#000000", opacity: 0.45 }, glow: null, caps: true, track: 0.01 }, anim: { unit: "letter", inP: "rise", stagger: 1, inDur: 8, emP: "none", outP: "fade" } },
  { id: "sign", sound: { sfx: "glitch", each: false, vol: 0.4 }, label: "Painted sign", sample: "Ice cream", style: { font: "bebas", fill: "#ffd0ea", fill2: "#ff6fb4", gradAngle: 90, outlines: OL("#3a1048", 4), extrude: { depth: 6, angle: 90, color: "#3a1048" }, shadow: null, glow: null, caps: true, track: 0.12, persp: { taper: 0.75, tilt: -4 } }, anim: { unit: "letter", inP: "flicker", stagger: 1, inDur: 10, emP: "none", outP: "stay" } },
  { id: "glitch", sound: { sfx: "glitch", each: false, vol: 0.6 }, label: "Glitch decode", sample: "Access denied", style: { font: "rubik", weight: 800, fill: "#e8fff6", fill2: null, outlines: OL("#0a1a20", 4), extrude: null, shadow: { dx: 4, dy: 0, blur: 0, color: "#ff2a6a", opacity: 0.7 }, glow: { color: "#30ffd0", size: 16, strength: 0.5 }, caps: true, track: 0.05 }, anim: { unit: "letter", inP: "scramble", stagger: 1, inDur: 18, emP: "glitch", emAmt: 0.7, outP: "scatter" } },
];
// apply a look (keeps the text unless "withSample")
export function lookSpec(cur: TMSpec, id: string, withSample = false): TMSpec {
  const L = TM_LOOKS.find((q) => q.id === id); if (!L) return cur;
  const keep = { ...(cur.callout ? { callout: cur.callout } : {}), ...(L.sound || cur.sound ? { sound: L.sound ?? cur.sound } : {}) };
  const style = { ...defaultTMStyle(), size: cur.style.size, align: cur.style.align, ...L.style }, anim = { ...defaultTMAnim(), at: cur.anim.at, hold: cur.anim.hold, ...L.anim };
  return { text: withSample && L.sample ? L.sample : cur.text, aside: withSample ? L.aside ?? "" : cur.aside, style, anim, ...keep };
}
