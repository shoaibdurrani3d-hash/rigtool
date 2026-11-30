// Cards, boards, meters, tokens (owner round 7 phase 7c): ready-made animated graphics for explainer videos - a parchment card, checklist,
// numbered points, poll board, corkboard of pinned notes, comment card, chapter / quote / call-to-action cards, meters (emotion, energy,
// power...) and stats panels, an objective tracker, a portrait chain with labelled arrows, a big date stamp, and background shapes
// (ribbon, speech / thought bubble, burst, torn paper, brush stroke, badge, frame) with text. A card is a group (extra.card = settings)
// rebuilt from its settings: paper / shapes + Text Motion blocks; its parts appear one after another (extra.appear on any node), meters
// fill to values that can change over time, a token shows any object of the scene inside its circle.
import type { Geom, GroupNode, Id, Paint, Scene, SceneNode, ShapeNode } from "./types";
import { uid } from "./doc";
import { defaultTMAnim, defaultTMStyle, buildTM, layoutTM, type TMAnim, type TMSpec, type TMStyle } from "./textmotion";

export type CardKind = "parchment" | "checklist" | "points" | "poll" | "cork" | "comment" | "chapter" | "quote" | "cta" | "meter" | "stats" | "objective" | "chain" | "datestamp"
  | "ribbon" | "bubble" | "thought" | "burst" | "torn" | "brush" | "badge" | "frame";
export const CARD_KINDS: { v: CardKind; label: string; group: "Cards" | "Boards" | "Bars" | "Shapes" }[] = [
  { v: "parchment", label: "Parchment card", group: "Cards" }, { v: "checklist", label: "Checklist", group: "Cards" }, { v: "points", label: "Numbered points", group: "Cards" }, { v: "comment", label: "Comment card", group: "Cards" },
  { v: "chapter", label: "Chapter card", group: "Cards" }, { v: "quote", label: "Quote card", group: "Cards" }, { v: "cta", label: "Call to action", group: "Cards" }, { v: "datestamp", label: "Date stamp", group: "Cards" },
  { v: "poll", label: "Poll / vote board", group: "Boards" }, { v: "cork", label: "Corkboard notes", group: "Boards" }, { v: "chain", label: "Portrait chain", group: "Boards" },
  { v: "meter", label: "Meter (emotion / power)", group: "Bars" }, { v: "stats", label: "Stats panel", group: "Bars" }, { v: "objective", label: "Objective tracker", group: "Bars" },
  { v: "ribbon", label: "Ribbon banner", group: "Shapes" }, { v: "bubble", label: "Speech bubble", group: "Shapes" }, { v: "thought", label: "Thought bubble", group: "Shapes" }, { v: "burst", label: "Burst", group: "Shapes" },
  { v: "torn", label: "Torn paper", group: "Shapes" }, { v: "brush", label: "Brush stroke", group: "Shapes" }, { v: "badge", label: "Badge", group: "Shapes" }, { v: "frame", label: "Frame", group: "Shapes" },
];
export interface CardTheme { paper: string; ink: string; accent: string; border: string | null; borderW: number; corner: number; shadow: boolean; titleFont: string; bodyFont: string }
export interface CardItem { text: string; checked?: boolean; art?: Id | null; value?: number; note?: string }
export interface MeterSpec { values: { f: number; v: number }[]; low: string; high: string; track: string; fmt: "%" | "value" | "none"; max: number; segments: number }
export interface CardAnim { inP: string; at: number; inDur: number; stagger: number; outP: string; hold: number; outDur: number; emP: string }
export interface CardSpec { kind: CardKind; w: number; h: number; title: string; body: string; note: string; items: CardItem[]; theme: CardTheme; anim: CardAnim; meter: MeterSpec; sound?: import("./audio").CardSound }
export const cardOf = (n: SceneNode | undefined): CardSpec | null => ((n?.extra as { card?: CardSpec } | undefined)?.card ?? null);

const paperTheme = (): CardTheme => ({ paper: "#efe2c4", ink: "#3a2418", accent: "#b8242a", border: null, borderW: 0, corner: 10, shadow: true, titleFont: "alegreya-sc", bodyFont: "alegreya" });
const darkTheme = (): CardTheme => ({ paper: "#1c1622", ink: "#f2e6cf", accent: "#e0b050", border: "#b08a4a", borderW: 3, corner: 14, shadow: true, titleFont: "alegreya-sc", bodyFont: "alegreya" });
const meter0 = (): MeterSpec => ({ values: [{ f: 0, v: 0.2 }, { f: 24, v: 0.85 }], low: "#e8c040", high: "#d02a20", track: "#2a1a1a", fmt: "none", max: 100, segments: 0 });
// the sounds each kind comes with (changeable in the card's panel)
const KIND_SOUND: Partial<Record<CardKind, [string | null, string | null]>> = { parchment: ["paper", null], checklist: ["paper", "scribble"], cta: ["pop", "click"], points: ["paper", "pop"], poll: ["whoosh", "pop"], cork: [null, "pop"], comment: ["pop", null], chapter: ["riser", null], quote: ["whoosh", null], meter: ["riser", null], stats: ["whoosh", "click"], objective: ["riser", null], chain: [null, "pop"], datestamp: ["stamp", null], ribbon: ["swoosh", null], bubble: ["pop", null], thought: ["sparkle", null], burst: ["impact", null], torn: ["paper", null], brush: ["swoosh", null], badge: ["ding", null], frame: ["whoosh", null] };
export function defaultCard(kind: CardKind): CardSpec { const d = defaultCard0(kind), ks = KIND_SOUND[kind]; return ks ? { ...d, sound: { sfx: ks[0], items: ks[1], vol: 0.7 } } : d; }
function defaultCard0(kind: CardKind): CardSpec {
  const base: CardSpec = { kind, w: 900, h: 560, title: "The law of Olympus", body: "Gods can't\n{fight gods}", note: "signed: you", items: [], theme: paperTheme(), anim: { inP: "drop", at: 0, inDur: 14, stagger: 8, outP: "fade", hold: 144, outDur: 10, emP: "none" }, meter: meter0() };
  switch (kind) {
    case "checklist": return { ...base, w: 640, h: 520, title: "Now hiring", body: "Job: kill a god", items: [{ text: "Mortal", checked: true }, { text: "Angry", checked: true }, { text: "Has a plan", checked: false }] };
    case "points": return { ...base, w: 820, h: 560, title: "Things to remember", body: "", items: [{ text: "Sons overthrow fathers" }, { text: "The rock was not a baby" }, { text: "Gaia remembers" }], theme: { ...paperTheme(), accent: "#2a6a8a" } };
    case "poll": return { ...base, w: 1100, h: 420, title: "Who should be born next?", body: "", items: [{ text: "Baldur?" }, { text: "Hades?" }, { text: "Atreus?" }], theme: { ...paperTheme(), shadow: true }, anim: { ...base.anim, inP: "pop", stagger: 10 } };
    case "cork": return { ...base, w: 1100, h: 620, title: "Things to remember", body: "", items: [{ text: "Sons overthrow fathers", note: "(family tradition)" }, { text: "The rock", note: "(not a baby)" }, { text: "Gaia raised you", note: "(she remembers)" }], theme: { ...paperTheme(), paper: "#c89a62", border: "#6a4424", borderW: 18 } };
    case "comment": return { ...base, w: 820, h: 300, title: "Your comment", body: "do Baldur next!!", note: "most liked = next video", items: [{ text: "4,200" }], theme: { ...paperTheme(), accent: "#b8242a" }, anim: { ...base.anim, inP: "slideUp" } };
    case "chapter": return { ...base, w: 900, h: 260, title: "Chapter V", body: "The Gravedigger", note: "", theme: { ...darkTheme(), paper: "#00000000", border: null, borderW: 0, shadow: false, titleFont: "alegreya-sc", bodyFont: "fraktur" }, anim: { ...base.anim, inP: "blur", inDur: 20 } };
    case "quote": return { ...base, w: 900, h: 400, title: "", body: "The gods are not\nwhat they {seem}", note: "- the Gravedigger", theme: darkTheme(), anim: { ...base.anim, inP: "fade" } };
    case "cta": return { ...base, w: 760, h: 380, title: "Keep the lore going", body: "", items: [{ text: "Become a channel member", checked: true }, { text: "Like the video", checked: true }, { text: "Subscribe", checked: true }], theme: darkTheme(), anim: { ...base.anim, inP: "pop" } };
    case "meter": return { ...base, w: 620, h: 110, title: "Anger", body: "", note: "", theme: { ...darkTheme(), paper: "#00000000", border: null, borderW: 0, shadow: false, ink: "#f4ead8", titleFont: "rubik" }, anim: { ...base.anim, inP: "slideRight", inDur: 10 } };
    case "stats": return { ...base, w: 640, h: 360, title: "Stats", body: "", items: [{ text: "Energy", value: 0.8 }, { text: "Power", value: 0.45 }, { text: "Hope", value: 0.15 }], theme: darkTheme(), meter: { ...meter0(), low: "#40c0e0", high: "#40e080", fmt: "%" } };
    case "objective": return { ...base, w: 820, h: 240, title: "Objective: reach Olympus", body: "", items: [{ text: "3" }, { text: "5" }], theme: darkTheme(), meter: { ...meter0(), values: [{ f: 0, v: 0 }, { f: 30, v: 0.6 }], low: "#e0b050", high: "#f0d070", fmt: "value", max: 5, segments: 5 } };
    case "chain": return { ...base, w: 1300, h: 360, title: "", body: "", items: [{ text: "Ouranos", note: "overthrew" }, { text: "Cronos", note: "overthrew" }, { text: "You", note: "next?" }, { text: "Kratos" }], theme: { ...darkTheme(), paper: "#00000000", border: null, borderW: 0, shadow: false }, anim: { ...base.anim, inP: "pop", stagger: 18 } };
    case "datestamp": return { ...base, w: 700, h: 300, title: "Remember", body: "1 · 11 · 15", note: "", theme: { ...paperTheme(), paper: "#00000000", border: null, shadow: false, ink: "#f3e6cc", accent: "#c0281e" }, anim: { ...base.anim, inP: "stamp" } };
    case "ribbon": return { ...base, w: 760, h: 140, title: "", body: "Chapter one", note: "", theme: { ...paperTheme(), paper: "#b8242a", ink: "#fff3dc", accent: "#7a1418" }, anim: { ...base.anim, inP: "unfold" } };
    case "bubble": return { ...base, w: 600, h: 260, title: "", body: "Wait... {what?!}", note: "", theme: { ...paperTheme(), paper: "#ffffff", ink: "#1a1420", border: "#1a1420", borderW: 6 }, anim: { ...base.anim, inP: "pop" } };
    case "thought": return { ...base, w: 600, h: 300, title: "", body: "I could be a god...", note: "", theme: { ...paperTheme(), paper: "#ffffff", ink: "#1a1420", border: "#1a1420", borderW: 6 }, anim: { ...base.anim, inP: "pop" } };
    case "burst": return { ...base, w: 520, h: 520, title: "", body: "Boom!", note: "", theme: { ...paperTheme(), paper: "#ffd23a", ink: "#1a1010", accent: "#c0281e", border: "#1a1010", borderW: 6 }, anim: { ...base.anim, inP: "punch" } };
    case "torn": return { ...base, w: 820, h: 300, title: "", body: "Meanwhile...", note: "", theme: { ...paperTheme(), shadow: true }, anim: { ...base.anim, inP: "slideUp" } };
    case "brush": return { ...base, w: 900, h: 200, title: "", body: "Exactly one", note: "", theme: { ...paperTheme(), paper: "#b8242a", ink: "#fff3dc" }, anim: { ...base.anim, inP: "slideRight" } };
    case "badge": return { ...base, w: 360, h: 360, title: "Rank", body: "Legend", note: "", theme: { ...darkTheme(), paper: "#2a1a3a" }, anim: { ...base.anim, inP: "spin" } };
    case "frame": return { ...base, w: 900, h: 520, title: "", body: "The end?", note: "", theme: { ...darkTheme(), paper: "#00000000" }, anim: { ...base.anim, inP: "fade" } };
    default: return base;
  }
}

// ---- building blocks ----
type Out = { nodes: SceneNode[]; kids: Id[] };
const S = (parent: Id, x: number, y: number, geom: Geom, fill: Paint | null, stroke: ShapeNode["stroke"] = null, extra?: Record<string, unknown>, rot = 0, opacity = 1, name = "part"): ShapeNode =>
  ({ id: uid("s"), kind: "shape", name, parent, visible: true, locked: false, opacity, depth: 1, t: { x, y, rot, sx: 1, sy: 1 }, geom, fill, stroke, ...(extra ? { extra } : {}) } as ShapeNode);
const solid = (c: string): Paint => ({ type: "solid", color: c });
const textStyle = (font: string, size: number, color: string, p: Partial<TMStyle> = {}): TMStyle => ({ ...defaultTMStyle(), font, size, fill: color, outlines: [], shadow: null, extrude: null, glow: null, caps: false, track: 0.02, lead: 1.1, ...p });
// a Text Motion block as a child of the card (its own reveal timing)
function T(o: Out, parent: Id, x: number, y: number, text: string, style: TMStyle, anim: Partial<TMAnim>, aside = ""): void {
  const id = uid("tm"), spec: TMSpec = { text, aside, style, anim: { ...defaultTMAnim(), outP: "stay", ...anim } }, kids = buildTM(spec, id, 1);
  if (style.align !== "center") { const lw = layoutTM(spec).w; x += style.align === "left" ? lw / 2 : -lw / 2; }      // left / right blocks start / end at x
  const g: GroupNode = { id, kind: "group", name: "text", parent, visible: true, locked: false, opacity: 1, depth: 1, t: { x, y, rot: 0, sx: 1, sy: 1 }, children: kids.map((k) => k.id), extra: { tm: spec } };
  o.nodes.push(g, ...kids); o.kids.push(id);
}
const add = (o: Out, ...n: ShapeNode[]) => { for (const q of n) { o.nodes.push(q); o.kids.push(q.id); } };
// a node pops / fades in at a frame (generic, any node): a TMAnim used for one unit
export const appearOf = (n: SceneNode | undefined): TMAnim | null => ((n?.extra as { appear?: TMAnim } | undefined)?.appear ?? null);
const appear = (inP: string, at: number, inDur = 10): { appear: TMAnim } => ({ appear: { ...defaultTMAnim(), unit: "line", inP, at, inDur, stagger: 0, outP: "stay", hold: -1 } });
const R = (x: number) => Math.round(x * 10) / 10;
const pathD = (pts: [number, number][], closed = true) => "M " + pts.map((q) => R(q[0]) + " " + R(q[1])).join(" L ") + (closed ? " Z" : "");
// break a long label into lines of about n letters (whole words)
export function wrap(text: string, n: number): string {
  if (text.includes("\n")) return text; const out: string[] = []; let cur = "";
  for (const w of text.split(/\s+/)) { if (cur && (cur + " " + w).length > n) { out.push(cur); cur = w; } else cur = cur ? cur + " " + w : w; }
  if (cur) out.push(cur); return out.join("\n");
}
const hash = (a: number, b: number) => { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); };
function paper(o: Out, gid: Id, w: number, h: number, th: CardTheme, geom?: Geom) {
  const g = geom ?? ({ type: "rect", w, h, r: th.corner } as Geom);
  if (th.shadow) add(o, S(gid, 8, 14, g, solid("#000000"), null, undefined, 0, 0.35, "shadow"));
  add(o, { ...S(gid, 0, 0, g, solid(th.paper), th.border && th.borderW > 0 ? { color: th.border, width: th.borderW } : null, undefined, 0, 1, "paper"), ...(th.shadow ? {} : {}) });
}
// a portrait token: ring + disc (+ the chosen object inside, or "?"), revealed at a frame
function token(o: Out, gid: Id, x: number, y: number, r: number, th: CardTheme, art: Id | null | undefined, at: number, label?: string) {
  const ap = appear("pop", at, 10);
  add(o, S(gid, x, y, { type: "ellipse", rx: r + 7, ry: r + 7 }, solid(th.accent), { color: "#1a1420", width: 3 }, ap, 0, 1, "token ring"));
  add(o, S(gid, x, y, { type: "ellipse", rx: r, ry: r }, solid(art ? "#2a2440" : "#1e1a30"), null, { ...ap, cardu: art ? { role: "art", ref: art, r } : undefined }, 0, 1, "token"));
  if (!art) T(o, gid, x, y + r * 0.04, "?", textStyle("luckiest", r * 1.1, th.accent, { outlines: [] }), { unit: "line", inP: "pop", at: at + 4, inDur: 8 });
  if (label) T(o, gid, x, y + r + 36, label, textStyle(th.titleFont, 28, th.ink, { caps: true, track: 0.12, plate: { shape: "box", color: "#1a1420", pad: 12, border: th.accent, borderW: 2, opacity: 0.9 } }), { unit: "line", inP: "fade", at: at + 6, inDur: 8 });
}
function meterBar(o: Out, gid: Id, x: number, y: number, w: number, h: number, m: MeterSpec, at: number, value?: number) {
  const values = value !== undefined ? [{ f: at, v: 0 }, { f: at + 20, v: value }] : m.values.map((q) => ({ f: q.f + at, v: q.v }));
  const ap = appear("fade", at, 6);
  add(o, S(gid, x, y, { type: "rect", w: w + 8, h: h + 8, r: (h + 8) / 2 }, solid(m.track), { color: "#000000", width: 2 }, ap, 0, 1, "meter track"));
  add(o, S(gid, x, y, { type: "rect", w, h, r: h / 2 }, { type: "linear", x0: -w / 2, y0: 0, x1: w / 2, y1: 0, stops: [{ at: 0, color: m.low }, { at: 1, color: m.high }] }, null, { ...ap, cardu: { role: "meterFill", w, values } }, 0, 1, "meter fill"));
  if (m.segments > 1) for (let k = 1; k < m.segments; k++) add(o, S(gid, x - w / 2 + (w * k) / m.segments, y, { type: "rect", w: 3, h: h + 8 }, solid(m.track), null, ap, 0, 1, "meter tick"));
  if (m.fmt !== "none") add(o, S(gid, x + w / 2 + 24, y, { type: "text", text: "0", size: h * 1.3, font: "'T2 Anton', sans-serif", align: "left" } as Geom, solid("#f4ead8"), null, { ...ap, cardu: { role: "meterText", values, fmt: m.fmt, max: m.max } }, 0, 1, "meter value"));
}
// a tick that draws itself on (checklists)
const tick = (o: Out, gid: Id, x: number, y: number, s: number, color: string, at: number) => add(o, S(gid, 0, 0, { type: "path", d: pathD([[x - s * 0.35, y], [x - s * 0.08, y + s * 0.3], [x + s * 0.42, y - s * 0.38]], false) }, null, { color, width: Math.max(4, s * 0.14) }, { drawOn: { at, dur: 6 } }, 0, 1, "tick"));

// ---- the card's parts for each kind ----
export function buildCard(spec: CardSpec, gid: Id): Out {
  const o: Out = { nodes: [], kids: [] }, th = spec.theme, w = spec.w, h = spec.h, a = spec.anim, t0 = a.at + Math.round(a.inDur * 0.6), st = a.stagger;
  const titleT = (y: number, size = 40, color = th.accent) => spec.title.trim() && T(o, gid, 0, y, spec.title, textStyle(th.titleFont, size, color, { caps: true, track: 0.1, weight: 700 }), { unit: "letter", inP: "fade", stagger: 0.6, inDur: 8, at: t0 });
  const rule = (y: number, ww = w - 120) => add(o, S(gid, 0, y, { type: "rect", w: ww, h: 3 }, solid(th.ink), null, appear("unfold", t0 + 4, 10), 0, 0.7, "rule"));
  switch (spec.kind) {
    case "parchment": {
      paper(o, gid, w, h, th); titleT(-h / 2 + 64, 38, th.ink); rule(-h / 2 + 102);
      T(o, gid, 0, 0, spec.body, textStyle(th.bodyFont, 74, th.ink, { caps: true, accent: th.accent, weight: 700, lead: 1.05 }), { unit: "letter", inP: "type", stagger: 1.2, inDur: 1, at: t0 + 10 });
      if (spec.note.trim()) T(o, gid, w / 2 - 170, h / 2 - 50, spec.note, textStyle("alegreya", 30, th.ink, { italic: true, weight: 400 }), { unit: "word", inP: "fade", at: t0 + 30 });
      break;
    }
    case "checklist": case "cta": {
      paper(o, gid, w, h, th); const cta = spec.kind === "cta";
      titleT(-h / 2 + (cta ? 52 : 60), cta ? 36 : 38, th.accent); if (!cta) rule(-h / 2 + 96);
      if (spec.body.trim() && !cta) T(o, gid, 0, -h / 2 + 150, spec.body, textStyle(th.bodyFont, 46, th.ink, { caps: true, weight: 700 }), { unit: "word", inP: "fade", at: t0 + 4 });
      const top = -h / 2 + (cta ? 120 : 220), gap = Math.min(76, (h / 2 - top - 30) / Math.max(1, spec.items.length - 0.5));
      spec.items.forEach((it, i) => {
        const y = top + i * gap, x = -w / 2 + 70, at = t0 + 10 + i * st;
        add(o, S(gid, x, y, { type: "rect", w: 40, h: 40, r: 6 }, null, { color: th.ink, width: 4 }, appear("pop", at, 8), 0, 1, "box"));
        if (it.checked) tick(o, gid, x, y, 40, cta ? th.accent : "#2a8a3a", at + 8);
        T(o, gid, x + 50 + 0, y, it.text, textStyle(th.bodyFont, cta ? 34 : 42, th.ink, { caps: !cta, weight: 700, align: "left" }), { unit: "word", inP: "slideRight", at: at + 2, inDur: 8 });
      });
      // left-aligned text blocks are centred on their x: shift by half their width at layout time (approx.)
      break;
    }
    case "points": {
      paper(o, gid, w, h, th); titleT(-h / 2 + 60, 38, th.accent); rule(-h / 2 + 96);
      const top = -h / 2 + 170, gap = Math.min(110, (h / 2 - top - 40) / Math.max(1, spec.items.length - 0.6));
      spec.items.forEach((it, i) => { const y = top + i * gap, x = -w / 2 + 90, at = t0 + 8 + i * st;
        add(o, S(gid, x, y, { type: "ellipse", rx: 34, ry: 34 }, solid(th.accent), { color: "#1a1420", width: 3 }, appear("pop", at, 8), 0, 1, "number"));
        T(o, gid, x, y + 2, String(i + 1), textStyle("anton", 40, "#ffffff"), { unit: "line", inP: "pop", at: at + 2, inDur: 6 });
        T(o, gid, x + 60, y, it.text, textStyle(th.bodyFont, 42, th.ink, { caps: true, weight: 700, align: "left" }), { unit: "word", inP: "slideRight", at: at + 4, inDur: 8 }); });
      break;
    }
    case "poll": {
      if (spec.title.trim()) T(o, gid, 0, -h / 2, spec.title, textStyle("rubik", 46, "#ffffff", { caps: true, weight: 800, outlines: [{ color: "#141018", width: 4 }] }), { unit: "word", inP: "slideUp", at: a.at, inDur: 8 });
      const n = Math.max(1, spec.items.length), cw = Math.min(280, (w - 40 * (n - 1)) / n), ch = h * 0.8;
      spec.items.forEach((it, i) => { const x = -((n - 1) * (cw + 40)) / 2 + i * (cw + 40), y = 40, at = t0 + i * st, ap = appear("flip", at, 10);
        const card = (q: ShapeNode) => ({ ...q, extra: { ...(q.extra ?? {}), ...ap } }) as ShapeNode;
        add(o, card(S(gid, x + 6, y + 12, { type: "rect", w: cw, h: ch, r: 10 }, solid("#000000"), null, undefined, (hash(i, 1) - 0.5) * 4, 0.35, "card shadow")), card(S(gid, x, y, { type: "rect", w: cw, h: ch, r: 10 }, solid(th.paper), null, undefined, (hash(i, 1) - 0.5) * 4, 1, "card")));
        token(o, gid, x, y - ch * 0.12, cw * 0.3, th, it.art, at + 6);
        T(o, gid, x, y + ch * 0.32, it.text, textStyle(th.titleFont, 34, th.accent, { caps: true, weight: 700 }), { unit: "letter", inP: "pop", stagger: 1, at: at + 12, inDur: 8 });
        if (it.value !== undefined) meterBar(o, gid, x, y + ch / 2 + 40, cw - 40, 18, { ...spec.meter, fmt: "none" }, at + 16, it.value); });
      break;
    }
    case "cork": {
      paper(o, gid, w, h, th); add(o, S(gid, 0, 0, { type: "rect", w: w - th.borderW * 2, h: h - th.borderW * 2, r: 4 }, solid("#d8aa70"), null, undefined, 0, 1, "cork"));
      for (let k = 0; k < 60; k++) add(o, S(gid, (hash(k, 3) - 0.5) * (w - 60), (hash(k, 4) - 0.5) * (h - 60), { type: "ellipse", rx: 3, ry: 3 }, solid("#a07040"), null, undefined, 0, 0.6, "cork dot"));
      if (spec.title.trim()) T(o, gid, 0, -h / 2 + 4, spec.title, textStyle("alegreya-sc", 28, "#3a2418", { caps: true, track: 0.14, weight: 700, plate: { shape: "box", color: "#efe2c4", pad: 14, border: "#6a4424", borderW: 3, opacity: 1 } }), { unit: "line", inP: "fade", at: a.at });
      const n = Math.max(1, spec.items.length), nw = Math.min(260, (w - 120) / n - 30);
      spec.items.forEach((it, i) => { const x = -((n - 1) * (nw + 40)) / 2 + i * (nw + 40), y = 30, rot = (hash(i, 5) - 0.5) * 8, at = t0 + i * st, ap = appear("drop", at, 12);
        add(o, { ...S(gid, x + 5, y + 10, { type: "rect", w: nw, h: nw * 1.05 }, solid("#000000"), null, ap, rot, 0.3, "note shadow") }, S(gid, x, y, { type: "rect", w: nw, h: nw * 1.05 }, solid(i % 2 ? "#f6f0dc" : "#fffaf0"), null, ap, rot, 1, "note"), S(gid, x, y - nw * 0.5, { type: "ellipse", rx: 11, ry: 11 }, solid("#d02a20"), { color: "#5a0a0a", width: 2 }, appear("pop", at + 10, 6), 0, 1, "pin"));
        T(o, gid, x, y, wrap(it.text, 11), textStyle("alegreya-sc", nw * 0.12, "#2a1a10", { caps: true, weight: 700, lead: 1, asideSize: 0.62, asideColor: "#5a4030" }), { unit: "word", inP: "fade", at: at + 12, inDur: 6 }, it.note ?? ""); });
      break;
    }
    case "comment": {
      paper(o, gid, w, h, th);
      add(o, S(gid, -w / 2 + 80, -h / 2 + 90, { type: "ellipse", rx: 44, ry: 44 }, solid(th.accent), { color: "#1a1420", width: 3 }, appear("pop", t0, 8), 0, 1, "avatar"));
      T(o, gid, -w / 2 + 80, -h / 2 + 92, "A", textStyle("luckiest", 48, "#ffffff"), { unit: "line", inP: "pop", at: t0 + 2 });
      T(o, gid, -w / 2 + 300, -h / 2 + 66, spec.title, textStyle("alegreya-sc", 24, th.ink, { caps: true, track: 0.14, weight: 700 }), { unit: "line", inP: "fade", at: t0 + 2 });
      T(o, gid, -w / 2 + 340, -h / 2 + 112, spec.body, textStyle("alegreya", 48, th.ink, { weight: 700 }), { unit: "letter", inP: "type", stagger: 1, inDur: 1, at: t0 + 6 });
      rule(h / 2 - 96, w - 80);
      T(o, gid, -w / 2 + 120, h / 2 - 50, (spec.items[0]?.text ?? "0"), textStyle("anton", 40, th.accent), { unit: "letter", inP: "count", inDur: 40, stagger: 0, at: t0 + 30 }, "");
      if (spec.note.trim()) T(o, gid, w / 2 - 200, h / 2 - 50, spec.note, textStyle("alegreya", 28, th.ink, { italic: true, weight: 400 }), { unit: "word", inP: "fade", at: t0 + 34 });
      break;
    }
    case "chapter": {
      T(o, gid, 0, -50, spec.title, textStyle(th.titleFont, 30, th.accent, { caps: true, track: 0.3, weight: 700 }), { unit: "letter", inP: "fade", order: "center", stagger: 1, at: a.at, inDur: 10 });
      add(o, S(gid, -260, -50, { type: "rect", w: 220, h: 2 }, solid(th.accent), null, appear("unfold", a.at + 6, 12), 0, 0.8, "line"), S(gid, 260, -50, { type: "rect", w: 220, h: 2 }, solid(th.accent), null, appear("unfold", a.at + 6, 12), 0, 0.8, "line"));
      T(o, gid, 0, 40, spec.body, textStyle(th.bodyFont, 96, th.ink, { glow: { color: "#ffb060", size: 26, strength: 0.4 } }), { unit: "word", inP: "blur", stagger: 6, inDur: 18, at: a.at + 10 });
      if (spec.note.trim()) T(o, gid, 0, 130, spec.note, textStyle("alegreya", 26, th.accent, { italic: true, weight: 400 }), { unit: "line", inP: "fade", at: a.at + 30 });
      break;
    }
    case "quote": {
      paper(o, gid, w, h, th);
      T(o, gid, -w / 2 + 80, -h / 2 + 70, "“", textStyle("alegreya", 200, th.accent, { weight: 700 }), { unit: "line", inP: "pop", at: t0 });
      T(o, gid, 0, -10, spec.body, textStyle(th.bodyFont, 56, th.ink, { italic: true, weight: 400, accent: th.accent }), { unit: "word", inP: "fade", stagger: 3, inDur: 10, at: t0 + 6 });
      if (spec.note.trim()) T(o, gid, w / 2 - 220, h / 2 - 50, spec.note, textStyle("alegreya-sc", 28, th.accent, { caps: true, weight: 700 }), { unit: "line", inP: "fade", at: t0 + 24 });
      break;
    }
    case "meter": {
      T(o, gid, -w / 2 + 70, -38, spec.title, textStyle(th.titleFont, 30, th.ink, { caps: true, weight: 800, track: 0.06 }), { unit: "line", inP: "fade", at: a.at });
      meterBar(o, gid, 0, 12, w, 34, spec.meter, a.at + 4);
      break;
    }
    case "stats": {
      paper(o, gid, w, h, th); titleT(-h / 2 + 50, 34, th.accent);
      const top = -h / 2 + 130, gap = Math.min(90, (h / 2 - top - 30) / Math.max(1, spec.items.length - 0.6));
      spec.items.forEach((it, i) => { const y = top + i * gap, at = t0 + i * st;
        T(o, gid, -w / 2 + 90, y, it.text, textStyle(th.titleFont, 28, th.ink, { caps: true, weight: 700 }), { unit: "line", inP: "fade", at });
        meterBar(o, gid, 60, y, w - 330, 22, spec.meter, at + 2, it.value ?? 0.5); });
      break;
    }
    case "objective": {
      paper(o, gid, w, h, th); titleT(-h / 2 + 52, 34, th.ink);
      meterBar(o, gid, -90, 30, w - 320, 34, spec.meter, t0 + 4);
      add(o, S(gid, w / 2 - 70, 30, { type: "polygon", sides: 5, radius: 28, star: 0.5 }, solid(th.accent), { color: "#1a1420", width: 3 }, appear("pop", t0 + 30, 10), 0, 1, "goal star"));
      break;
    }
    case "chain": {
      const n = Math.max(1, spec.items.length), gapX = Math.min(330, w / n), r = Math.min(90, gapX * 0.3);
      spec.items.forEach((it, i) => { const x = -((n - 1) * gapX) / 2 + i * gapX, at = a.at + i * st;
        token(o, gid, x, 0, r, { ...th, accent: i === n - 1 ? "#c0281e" : th.accent }, it.art, at, it.text);
        if (i < n - 1 && it.note) { const ax = x + r + 20, bx = x + gapX - r - 20, mid = (ax + bx) / 2;
          add(o, S(gid, 0, 0, { type: "path", d: `M ${R(bx)} -20 Q ${R(mid)} -70 ${R(ax)} -20` }, null, { color: i === n - 2 ? "#f0c040" : "#d02a20", width: 5 }, { drawOn: { at: at + st - 6, dur: 8 } }, 0, 1, "chain arrow"));
          add(o, S(gid, 0, 0, { type: "path", d: pathD([[ax + 14, -32], [ax, -20], [ax + 16, -10]], false) }, null, { color: i === n - 2 ? "#f0c040" : "#d02a20", width: 5 }, appear("fade", at + st + 2, 4), 0, 1, "chain head"));
          T(o, gid, mid, -84, it.note, textStyle("rubik", 22, i === n - 2 ? "#f0c040" : "#ffffff", { caps: true, weight: 800 }), { unit: "line", inP: "pop", at: at + st - 2, inDur: 6 }); } });
      break;
    }
    case "datestamp": {
      T(o, gid, 0, 0, spec.body, textStyle("anton", 170, th.ink, { extrude: { depth: 10, angle: 70, color: "#2a2030" }, outlines: [{ color: "#1a1420", width: 6 }], track: 0.04 }), { unit: "word", inP: "stamp", stagger: 8, inDur: 10, at: a.at });
      const sg = uid("tm"), spec2: TMSpec = { text: spec.title, aside: "", style: textStyle("special-elite" as never, 40, th.accent, { font: "typewriter", caps: true, plate: { shape: "sharp", color: "#00000000", pad: 14, border: th.accent, borderW: 4, opacity: 1 } }), anim: { ...defaultTMAnim(), unit: "line", inP: "stamp", at: a.at + 30, inDur: 8, outP: "stay" } };
      const k2 = buildTM(spec2, sg, 1); o.nodes.push({ id: sg, kind: "group", name: "stamp", parent: gid, visible: true, locked: false, opacity: 1, depth: 1, t: { x: w * 0.28, y: h * 0.42, rot: -8, sx: 1, sy: 1 }, children: k2.map((k) => k.id), extra: { tm: spec2 } } as GroupNode, ...k2); o.kids.push(sg);
      break;
    }
    default: {      // background shapes with text
      const gm = shapeGeom(spec.kind, w, h);
      if (spec.kind === "ribbon") { add(o, S(gid, -w / 2 - 10, 26, { type: "path", d: pathD([[0, -40], [-90, -40], [-60, 0], [-90, 40], [0, 40]]) }, solid(th.accent), null, undefined, 0, 1, "ribbon end"), S(gid, w / 2 + 10, 26, { type: "path", d: pathD([[0, -40], [90, -40], [60, 0], [90, 40], [0, 40]]) }, solid(th.accent), null, undefined, 0, 1, "ribbon end")); }
      paper(o, gid, w, h, th, gm);
      if (spec.kind === "frame") add(o, S(gid, 0, 0, { type: "rect", w: w - 40, h: h - 40, r: 4 }, null, { color: th.accent, width: 2 }, undefined, 0, 1, "inner frame"), ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sy]) => S(gid, sx * (w / 2 - 20), sy * (h / 2 - 20), { type: "polygon", sides: 4, radius: 16 }, solid(th.accent), null, undefined, 0, 1, "corner")));
      if (spec.kind === "badge" && spec.title.trim()) T(o, gid, 0, -h * 0.2, spec.title, textStyle(th.titleFont, 28, th.accent, { caps: true, track: 0.2, weight: 700 }), { unit: "line", inP: "fade", at: t0 });
      const ty = spec.kind === "bubble" ? -h * 0.08 : spec.kind === "thought" ? -h * 0.1 : spec.kind === "badge" ? h * 0.06 : 0;
      T(o, gid, 0, ty, spec.body, textStyle(spec.kind === "burst" ? "bangers" : spec.kind === "brush" || spec.kind === "torn" ? "marker" : spec.kind === "badge" || spec.kind === "ribbon" ? "alegreya-sc" : "luckiest", spec.kind === "burst" ? 110 : spec.kind === "badge" ? 54 : 64, th.ink, { caps: spec.kind !== "thought", accent: th.accent, weight: 700, ...(spec.kind === "burst" ? { outlines: [{ color: "#1a1010", width: 6 }], skew: -6 } : {}) }), { unit: spec.kind === "burst" ? "letter" : "word", inP: spec.kind === "burst" ? "punch" : "pop", stagger: 2, at: t0, inDur: 8 });
    }
  }
  return o;
}
// outlines of the background shapes (centred)
export function shapeGeom(kind: CardKind, w: number, h: number): Geom {
  const W = w / 2, H = h / 2;
  switch (kind) {
    case "bubble": return { type: "path", d: `M ${-W + 30} ${-H} L ${W - 30} ${-H} Q ${W} ${-H} ${W} ${-H + 30} L ${W} ${H * 0.55 - 30} Q ${W} ${H * 0.55} ${W - 30} ${H * 0.55} L ${-W * 0.2} ${H * 0.55} L ${-W * 0.45} ${H} L ${-W * 0.4} ${H * 0.55} L ${-W + 30} ${H * 0.55} Q ${-W} ${H * 0.55} ${-W} ${H * 0.55 - 30} L ${-W} ${-H + 30} Q ${-W} ${-H} ${-W + 30} ${-H} Z` };
    case "thought": { let d = ""; const N = 14; for (let i = 0; i < N; i++) { const a = (i / N) * Math.PI * 2, x = Math.cos(a) * W * 0.85, y = Math.sin(a) * H * 0.62 - H * 0.12, r = Math.min(W, H) * 0.3; d += circleD(x, y, r); } d += circleD(0, -H * 0.12, Math.min(W * 0.8, H * 0.55)) + circleD(-W * 0.55, H * 0.68, H * 0.11) + circleD(-W * 0.7, H * 0.9, H * 0.07); return { type: "path", d }; }
    case "burst": return { type: "polygon", sides: 14, radius: Math.min(W, H), star: 0.68 };
    case "torn": { const pts: [number, number][] = []; const N = 18; for (let i = 0; i <= N; i++) pts.push([-W + (2 * W * i) / N, -H + (hash(i, 7) - 0.5) * 22]); for (let i = N; i >= 0; i--) pts.push([-W + (2 * W * i) / N, H + (hash(i, 8) - 0.5) * 22]); return { type: "path", d: pathD(pts) }; }
    case "brush": { const pts: [number, number][] = []; const N = 24; for (let i = 0; i <= N; i++) { const u = i / N, taper = Math.sin(u * Math.PI) ** 0.35; pts.push([-W + 2 * W * u, -H * taper + (hash(i, 9) - 0.5) * 16]); } for (let i = N; i >= 0; i--) { const u = i / N, taper = Math.sin(u * Math.PI) ** 0.35; pts.push([-W + 2 * W * u, H * taper + (hash(i, 10) - 0.5) * 16]); } return { type: "path", d: pathD(pts) }; }
    case "badge": return { type: "polygon", sides: 12, radius: Math.min(W, H), star: 0.9 };
    case "ribbon": return { type: "rect", w, h, r: 0 };
    case "frame": return { type: "rect", w, h, r: 6 };
    default: return { type: "rect", w, h, r: 10 };
  }
}
const circleD = (x: number, y: number, r: number) => { const k = r * 0.5523; return `M ${R(x + r)} ${R(y)} C ${R(x + r)} ${R(y + k)} ${R(x + k)} ${R(y + r)} ${R(x)} ${R(y + r)} C ${R(x - k)} ${R(y + r)} ${R(x - r)} ${R(y + k)} ${R(x - r)} ${R(y)} C ${R(x - r)} ${R(y - k)} ${R(x - k)} ${R(y - r)} ${R(x)} ${R(y - r)} C ${R(x + k)} ${R(y - r)} ${R(x + r)} ${R(y - k)} ${R(x + r)} ${R(y)} Z`; };

export function makeCard(spec: CardSpec, x: number, y: number): { group: GroupNode; nodes: SceneNode[] } {
  const id = uid("card"), o = buildCard(spec, id);
  return { group: { id, kind: "group", name: CARD_KINDS.find((k) => k.v === spec.kind)?.label ?? "Card", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x, y, rot: 0, sx: 1, sy: 1 }, children: o.kids, extra: { card: spec } }, nodes: o.nodes };
}
// rebuild after a settings change (all parts new)
export function setCard(s: Scene, gid: Id, patch: Partial<CardSpec>): Scene {
  const g = s.nodes[gid], cur = cardOf(g); if (!g || g.kind !== "group" || !cur) return s;
  const spec: CardSpec = { ...cur, ...patch, theme: { ...cur.theme, ...(patch.theme ?? {}) }, anim: { ...cur.anim, ...(patch.anim ?? {}) }, meter: { ...cur.meter, ...(patch.meter ?? {}) } };
  const nodes = { ...s.nodes }; const drop = (id: Id) => { const n = nodes[id]; if (!n) return; if (n.kind === "group") n.children.forEach(drop); delete nodes[id]; };
  g.children.forEach(drop);
  const o = buildCard(spec, gid); for (const n of o.nodes) nodes[n.id] = { ...n, depth: g.depth };
  nodes[gid] = { ...g, children: o.kids, extra: { ...(g.extra ?? {}), card: spec } } as GroupNode;
  return { ...s, nodes };
}
// switch kind, keeping the text / items where they fit
export function switchKind(cur: CardSpec, kind: CardKind): CardSpec {
  const d = defaultCard(kind);
  return { ...d, w: d.w, h: d.h, anim: { ...d.anim, at: cur.anim.at, hold: cur.anim.hold } };
}
// a meter's value at frame f (linear between its keys)
export function meterAt(values: { f: number; v: number }[], f: number): number {
  if (!values.length) return 0; if (f <= values[0].f) return values[0].v; const L = values[values.length - 1]; if (f >= L.f) return L.v;
  let i = 1; while (values[i].f < f) i++; const a = values[i - 1], b = values[i], u = (f - a.f) / (b.f - a.f || 1), e = u * u * (3 - 2 * u);
  return a.v + (b.v - a.v) * e;
}
export const meterLabel = (v: number, fmt: MeterSpec["fmt"], max: number) => (fmt === "%" ? Math.round(v * 100) + "%" : fmt === "value" ? Math.round(v * max) + " / " + max : "");

// the card itself comes in / goes out as one unit
export const cardAnim = (a: CardAnim): TMAnim => ({ ...defaultTMAnim(), unit: "line", inP: a.inP, at: a.at, inDur: a.inDur, stagger: 0, outP: a.outP, hold: a.hold, outDur: a.outDur, emP: a.emP, emAmt: 1 });
