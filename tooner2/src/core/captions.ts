// Captions + emotions (owner round 7 phase 7e). Words with times come from a pasted script (lined up to the voice clip by finding where
// speech is, or spaced evenly) or from an SRT / VTT subtitle file. They become captions in one of three styles - karaoke (a line, the word
// being said lights up), punch (1-3 big words that pop in as they are said), subtitle (plain lines) - built from Text Motion blocks.
// Names, numbers and dates are picked out (accent colour; click a word to change it). A name from your list brings a name card when it is
// said. Emotion tags ([angry] in the script, or per word) restyle the caption and add a sound, a screen shake, a zoom punch or a flash.
import type { GroupNode, Id, Scene, SceneNode, ShapeNode } from "./types";
import { buildTM, defaultTMAnim, defaultTMStyle, type TMSpec, type TMStyle } from "./textmotion";

export type Emo = "angry" | "funny" | "shocked" | "sad" | "love" | "scary" | "epic" | "mysterious";
export const EMOS: { v: Emo; label: string; color: string; em: string; inP?: string; sfx: string; shake: number; flash: string | null; zoom: number }[] = [
  { v: "angry", label: "Angry", color: "#ff3b2f", em: "shake", sfx: "impact", shake: 1, flash: null, zoom: 0.03 },
  { v: "funny", label: "Funny", color: "#ffd23a", em: "wave", sfx: "sparkle", shake: 0, flash: null, zoom: 0 },
  { v: "shocked", label: "Shocked", color: "#ffffff", em: "pulse", inP: "punch", sfx: "impact", shake: 0.5, flash: "#ffffff", zoom: 0.08 },
  { v: "sad", label: "Sad", color: "#6aa8ff", em: "float", sfx: "ding", shake: 0, flash: null, zoom: 0 },
  { v: "love", label: "Love", color: "#ff6fb4", em: "heartbeat", sfx: "heartbeat", shake: 0, flash: "#ff6fb4", zoom: 0.02 },
  { v: "scary", label: "Scary", color: "#c01818", em: "flicker", inP: "blur", sfx: "heartbeat", shake: 0.3, flash: "#000000", zoom: 0 },
  { v: "epic", label: "Epic", color: "#f0c040", em: "none", inP: "stamp", sfx: "impact", shake: 0.6, flash: "#fff0c0", zoom: 0.06 },
  { v: "mysterious", label: "Mysterious", color: "#b28cff", em: "float", inP: "blur", sfx: "whoosh", shake: 0, flash: null, zoom: 0 },
];
export interface CWord { w: string; t0: number; t1: number; emph?: boolean; emo?: Emo }      // emph undefined = automatic
export interface NameEntry { name: string; title: string }
export interface CaptionSpec {
  words: CWord[]; script: string; voice: string | null; style: "karaoke" | "punch" | "subtitle"; maxWords: number; pos: "bottom" | "middle" | "top";
  font: string; size: number; color: string; hi: string; accent: string; plate: boolean; outline: boolean; autoNames: boolean; autoNumbers: boolean;
  names: NameEntry[]; fx: { sound: boolean; shake: boolean; flash: boolean; strength: number }; start: number;
}
export const defaultCaptions = (): CaptionSpec => ({ words: [], script: "", voice: null, style: "karaoke", maxWords: 6, pos: "bottom", font: "rubik", size: 64, color: "#ffffff", hi: "#ffd23a", accent: "#ff4f3a", plate: false, outline: true, autoNames: true, autoNumbers: true, names: [], fx: { sound: true, shake: true, flash: true, strength: 1 }, start: 0 });
export const captionsOf = (n: SceneNode | undefined): CaptionSpec | null => ((n?.extra as { captions?: CaptionSpec } | undefined)?.captions ?? null);
export const captionsGroup = (s: Scene): GroupNode | null => { for (const id of s.root) { const n = s.nodes[id]; if (n?.kind === "group" && captionsOf(n)) return n; } return null; };

// ---- words from a script: [emotion] tags last to the end of the sentence (or [none]); *word* = always picked out ----
export function parseScript(text: string): CWord[] {
  const out: CWord[] = []; let emo: Emo | undefined;
  for (const tok of text.replace(/\s+/g, " ").trim().split(" ")) {
    if (!tok) continue;
    const tag = /^\[(\w+)\]$/.exec(tok); if (tag) { const k = tag[1].toLowerCase(); emo = EMOS.some((e) => e.v === k) ? (k as Emo) : undefined; continue; }
    const forced = /^\*(.+)\*([.,!?;:]*)$/.exec(tok), w = forced ? forced[1] + forced[2] : tok;
    out.push({ w, t0: 0, t1: 0, ...(forced ? { emph: true } : {}), ...(emo ? { emo } : {}) });
    if (/[.!?]$/.test(w)) emo = undefined;
  }
  return out;
}
// SRT / VTT: cues with times; the words of a cue share its time by their length
export function parseSubtitles(text: string): CWord[] {
  const out: CWord[] = [], ts = (q: string) => { const m = /(?:(\d+):)?(\d+):(\d+)[.,](\d+)/.exec(q); return m ? (+(m[1] ?? 0)) * 3600 + +m[2] * 60 + +m[3] + +("0." + m[4]) : 0; };
  for (const block of text.replace(/\r/g, "").split(/\n\s*\n/)) {
    const lines = block.split("\n").map((l) => l.trim()).filter(Boolean), ti = lines.findIndex((l) => l.includes("-->")); if (ti < 0) continue;
    const [a, b] = lines[ti].split("-->"), t0 = ts(a), t1 = ts(b), words = parseScript(lines.slice(ti + 1).join(" ").replace(/<[^>]+>/g, "").replace(/\{[^}]*\}/g, ""));
    spread(words, [{ s: t0, e: t1 }]); out.push(...words);
  }
  return out;
}
// ---- timing ----
const syll = (w: string) => Math.max(1, (w.toLowerCase().match(/[aeiouy]+/g) ?? []).length);
// share the speech time between the words by their length, skipping the silences between regions; a phrase end (. , ! ? ; :) that comes
// near a silence snaps to it, so sentences start when the voice starts again
export function spread(words: CWord[], regions: { s: number; e: number }[]) {
  const total = regions.reduce((a, r) => a + Math.max(0, r.e - r.s), 0); if (!words.length || total <= 0) return words;
  const at = (u: number) => { let acc = 0; for (const r of regions) { const L = r.e - r.s; if (u <= acc + L + 1e-9) return r.s + Math.max(0, u - acc); acc += L; } return regions[regions.length - 1].e; };      // speech-time -> clock
  const wt = words.map((w) => syll(w.w)), sum = wt.reduce((a, b) => a + b, 0), ends: number[] = []; let acc = 0;
  const cuts = regions.slice(0, -1).reduce<number[]>((a, r) => [...a, (a.length ? a[a.length - 1] : 0) + (r.e - r.s)], []).map((c) => c / total);      // region ends (fractions)
  words.forEach((w, i) => { acc += wt[i]; if (/[.,!?;:]$/.test(w.w) || i === words.length - 1) ends.push(i); });
  let u0 = 0, i0 = 0, wsum = 0; const used = new Set<number>();
  for (const e of ends) {
    for (let i = i0; i <= e; i++) wsum += wt[i];
    let f = wsum / sum; if (e === words.length - 1) f = 1;
    else { let best = -1, bd = 0.15; cuts.forEach((c, k) => { if (!used.has(k) && Math.abs(c - f) < bd) { bd = Math.abs(c - f); best = k; } }); if (best >= 0) { f = cuts[best]; used.add(best); } }
    const u1 = Math.max(u0, f * total), pw = wt.slice(i0, e + 1).reduce((a, b) => a + b, 0); let u = u0;
    for (let i = i0; i <= e; i++) { const d = ((u1 - u0) * wt[i]) / pw; words[i].t0 = at(u + 0.0001); words[i].t1 = at(u + d); u += d; }
    u0 = u1; i0 = e + 1;
  }
  return words;
}
export const spaceEvenly = (words: CWord[], start: number, wps = 2.6) => spread(words, [{ s: start, e: start + words.reduce((a, w) => a + syll(w.w), 0) / (wps * 1.4) + words.length * 0.02 }]);
// where someone is speaking in a sound (20 ms windows, a threshold between the quiet and loud parts, short gaps joined)
export function speechRegions(ch: Float32Array, sr: number): { s: number; e: number }[] {
  const win = Math.max(1, Math.round(sr * 0.02)), E: number[] = [];
  for (let i = 0; i + win <= ch.length; i += win) { let s = 0; for (let k = i; k < i + win; k++) s += ch[k] * ch[k]; E.push(Math.sqrt(s / win)); }
  if (!E.length) return [];
  const so = [...E].sort((a, b) => a - b), lo = so[Math.floor(so.length * 0.2)], hi = so[Math.floor(so.length * 0.95)], thr = Math.max(0.005, lo + (hi - lo) * 0.22);
  const out: { s: number; e: number }[] = []; let st = -1;
  E.forEach((e, i) => { if (e > thr && st < 0) st = i; if ((e <= thr || i === E.length - 1) && st >= 0) { out.push({ s: (st * win) / sr, e: ((i + 1) * win) / sr }); st = -1; } });
  const merged: { s: number; e: number }[] = [];
  for (const r of out) { const last = merged[merged.length - 1]; if (last && r.s - last.e < 0.28) last.e = r.e; else merged.push({ ...r }); }
  return merged.filter((r) => r.e - r.s >= 0.12);
}
// ---- picking out names / numbers / dates ----
const MONTHS = /^(jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|june?|july?|aug(ust)?|sep(t(ember)?)?|oct(ober)?|nov(ember)?|dec(ember)?)$/i;
const clean = (w: string) => w.replace(/[^\p{L}\p{N}'-]/gu, "");
export function isAutoEmph(words: CWord[], i: number, spec: Pick<CaptionSpec, "autoNames" | "autoNumbers" | "names">): boolean {
  const w = clean(words[i].w); if (!w) return false;
  if (spec.autoNumbers && (/\d/.test(w) || MONTHS.test(w))) return true;
  if (spec.names.some((n) => n.name.toLowerCase().split(/\s+/).includes(w.toLowerCase()))) return true;
  if (spec.autoNames && /^\p{Lu}/u.test(w) && w.length > 1 && w !== "I" && i > 0 && !/[.!?]$/.test(words[i - 1].w)) return true;      // a capital not at a sentence start
  return false;
}
export const emphOf = (spec: CaptionSpec, i: number) => spec.words[i].emph ?? isAutoEmph(spec.words, i, spec);

// ---- captions: words -> pages (shown together) -> Text Motion blocks ----
export function pages(spec: CaptionSpec): number[][] {
  const out: number[][] = []; let cur: number[] = [], chars = 0;
  const max = spec.style === "punch" ? Math.max(1, Math.min(3, spec.maxWords)) : Math.max(1, spec.maxWords);
  spec.words.forEach((w, i) => {
    const prev = spec.words[i - 1], gap = prev ? w.t0 - prev.t1 : 0;
    if (cur.length && (cur.length >= max || gap > (spec.style === "punch" ? 0.45 : 0.7) || (spec.style !== "punch" && chars + w.w.length > 34) || (prev && /[.!?]$/.test(prev.w)))) { out.push(cur); cur = []; chars = 0; }
    cur.push(i); chars += w.w.length + 1;
  });
  if (cur.length) out.push(cur);
  return out;
}
const emoOf = (v?: Emo) => EMOS.find((e) => e.v === v);
export function buildCaptions(spec: CaptionSpec, gid: Id, fw: number, fh: number, fps: number): { nodes: SceneNode[]; kids: Id[] } {
  const nodes: SceneNode[] = [], kids: Id[] = [], P = pages(spec), y = spec.pos === "top" ? fh * 0.14 : spec.pos === "middle" ? fh * 0.5 : fh * 0.84;
  const F = (t: number) => t * fps;
  P.forEach((pg, k) => {
    const ws = pg.map((i) => spec.words[i]), next = P[k + 1] ? spec.words[P[k + 1][0]] : null, emo = emoOf(ws.find((w) => w.emo)?.emo);
    const t0 = ws[0].t0, end = Math.min(ws[ws.length - 1].t1 + 0.35, next ? next.t0 - 0.02 : Infinity);
    const text = pg.map((i) => (emphOf(spec, i) ? "{" + spec.words[i].w + "}" : spec.words[i].w)).join(" ");
    const style: TMStyle = { ...defaultTMStyle(), font: spec.font, size: spec.style === "punch" ? spec.size * 1.5 : spec.size, fill: spec.color, accent: emo ? emo.color : spec.accent, weight: 800, caps: spec.style === "punch", track: 0.01, lead: 1.1,
      outlines: spec.outline ? [{ color: "#0c0a12", width: spec.style === "punch" ? 9 : 6 }] : [], shadow: { dx: 0, dy: 6, blur: 4, color: "#000000", opacity: 0.5 }, extrude: null, glow: null,
      plate: spec.plate ? { shape: "box", color: "#000000", pad: 22, border: null, borderW: 0, opacity: 0.55 } : null };
    const atF = Math.round(F(t0)), outF = F(end), times = spec.style === "punch" ? ws.map((w) => Math.round(F(w.t0))) : ws.map(() => atF);
    const inDur = spec.style === "punch" ? 5 : 3, inEnd = Math.max(...times) + inDur;
    const anim = { ...defaultTMAnim(), unit: "word" as const, inP: emo?.inP ?? (spec.style === "punch" ? "pop" : "fade"), inDur, stagger: 0, at: atF, times, emP: emo?.em ?? "none", emAmt: 0.8 * spec.fx.strength,
      outP: spec.style === "punch" ? "none" : "fade", outDur: spec.style === "punch" ? 0 : 3, hold: Math.max(0, outF - inEnd), ...(spec.style === "karaoke" ? { hi: { color: spec.hi, on: ws.map((w) => [F(w.t0), F(w.t1)] as [number, number]) } } : {}) };
    const id = "cp" + gid + "_" + k, tspec: TMSpec = { text, aside: "", style, anim }, tk = buildTM(tspec, id, 0);
    nodes.push({ id, kind: "group", name: "caption " + (k + 1), parent: gid, visible: true, locked: false, opacity: 1, depth: 0, t: { x: fw / 2, y, rot: 0, sx: 1, sy: 1 }, children: tk.map((q) => q.id), extra: { tm: tspec } } as GroupNode, ...tk); kids.push(id);
  });
  // name cards: the first time each listed name is said (and again after 20 s)
  for (const ne of spec.names) {
    const first = ne.name.toLowerCase().split(/\s+/)[0]; let last = -1e9;
    spec.words.forEach((w, i) => { if (clean(w.w).toLowerCase() !== first || w.t0 - last < 20) return; last = w.t0;
      const id = "cn" + gid + "_" + i, tspec: TMSpec = { text: ne.name, aside: ne.title, style: { ...defaultTMStyle(), font: "rubik", weight: 800, size: 54, fill: "#ffffff", outlines: [], shadow: null, extrude: null, glow: null, caps: true, track: 0.04, align: "left", asideFont: "alegreya", asideColor: spec.hi, asideSize: 0.5, plate: { shape: "box", color: "#14101c", pad: 26, border: spec.hi, borderW: 3, opacity: 0.9 } },
        anim: { ...defaultTMAnim(), unit: "line", inP: "slideRight", inDur: 10, stagger: 0, at: Math.round(F(w.t0)), hold: Math.round(fps * 3), outP: "slideLeft", outDur: 10 }, sound: { sfx: "swoosh", each: false, vol: 0.6 } };
      const tk = buildTM(tspec, id, 0);
      nodes.push({ id, kind: "group", name: "name card · " + ne.name, parent: gid, visible: true, locked: false, opacity: 1, depth: 0, t: { x: fw * 0.2, y: fh * 0.66, rot: 0, sx: 1, sy: 1 }, children: tk.map((q) => q.id), extra: { tm: tspec } } as GroupNode, ...tk); kids.push(id); });
  }
  return { nodes, kids };
}
// put the captions spec in the scene (create / rebuild the Captions group, on top, fixed to the screen)
export function setCaptions(s: Scene, patch: Partial<CaptionSpec>): { scene: Scene; id: Id } {
  const g0 = captionsGroup(s), cur = g0 ? captionsOf(g0)! : defaultCaptions(), spec: CaptionSpec = { ...cur, ...patch, fx: { ...cur.fx, ...(patch.fx ?? {}) } };
  const id = g0?.id ?? "captions", nodes = { ...s.nodes }; const drop = (q: Id) => { const n = nodes[q]; if (!n) return; if (n.kind === "group") n.children.forEach(drop); delete nodes[q]; };
  g0?.children.forEach(drop);
  const b = buildCaptions(spec, id, s.frame.w, s.frame.h, s.anim?.fps ?? 24); for (const n of b.nodes) nodes[n.id] = n;
  nodes[id] = { id, kind: "group", name: "Captions", parent: null, visible: g0?.visible ?? true, locked: false, opacity: g0?.opacity ?? 1, depth: 0, t: g0?.t ?? { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, children: b.kids, extra: { captions: spec } } as GroupNode;
  return { scene: { ...s, nodes, root: g0 ? s.root : [...s.root, id] }, id };
}
// ---- emotion screen effects at time t (shake offset, zoom punch, flash) ----
export interface EmoEvent { t: number; emo: Emo }
export function emoEvents(spec: CaptionSpec): EmoEvent[] {
  const out: EmoEvent[] = []; for (const pg of pages(spec)) { const w = pg.map((i) => spec.words[i]).find((q) => q.emo); if (w) out.push({ t: w.t0, emo: w.emo! }); } return out;
}
const fxCache = new WeakMap<object, EmoEvent[]>();
export function screenFx(s: Scene, t: number): { dx: number; dy: number; zoom: number; flash: { color: string; a: number } | null } {
  const g = captionsGroup(s), spec = g ? captionsOf(g) : null, r = { dx: 0, dy: 0, zoom: 1, flash: null as { color: string; a: number } | null };
  if (!spec || !g!.visible) return r;
  let ev = fxCache.get(spec); if (!ev) { ev = emoEvents(spec); fxCache.set(spec, ev); }
  const k = spec.fx.strength;
  for (const e of ev) {
    const d = t - e.t; if (d < 0 || d > 1.2) continue; const E = emoOf(e.emo)!;
    if (spec.fx.shake && E.shake) { const a = E.shake * 22 * k * Math.exp(-d * 7); r.dx += Math.sin(d * 83 + e.t) * a; r.dy += Math.cos(d * 71 + e.t * 3) * a; }
    if (E.zoom) r.zoom *= 1 + E.zoom * k * Math.exp(-d * 6) * Math.min(1, d * 25);
    if (spec.fx.flash && E.flash) { const a = 0.65 * Math.min(1, k) * Math.exp(-d * 9); if (a > 0.01 && (!r.flash || a > r.flash.a)) r.flash = { color: E.flash, a }; }
  }
  return r;
}
export const flashShape = (fw: number, fh: number, color: string): ShapeNode => ({ id: "__flash", kind: "shape", name: "flash", parent: null, visible: true, locked: true, opacity: 1, depth: 0, t: { x: fw / 2, y: fh / 2, rot: 0, sx: 1, sy: 1 }, geom: { type: "rect", w: fw * 1.2, h: fh * 1.2 }, fill: { type: "solid", color }, stroke: null } as ShapeNode);
