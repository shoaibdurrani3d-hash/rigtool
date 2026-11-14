// Story 2.0: the block format (STORY: 2). Indented blocks, "key: value", "- " lists, "#" notes.
//
//   STORY: 2
//   TITLE: The Lost Ticket          SIZE: 1920x1080        FPS: 30         UNITS: 1m = 180px
//   CAST:
//     Bob = man (kit: casual)
//     Ticket = prop (ticket.svg) | size: 0.12m
//     Fire = effect (fire)
//   MARK fire = (0, 0, 0)
//   DEFINE sad_look = expression: sad 70, tired 30 | posture: slump 0.6
//
//   SHOT 1: wide establishing
//   DURATION: 4.2s
//   CAMERA:
//     preset: wide | movement: dolly-in (speed: medium) | focus: Bob | lens: 35mm | angle: slight-low
//   LIGHTING:
//     key: soft_sun | intensity: 0.8 | direction: 45° left-front | color: warm
//     fill: ambient_sky | intensity: 0.35
//   CHARACTERS:
//     Bob:
//       start: { position: center, facing: camera, pose: standing, expression: happy }
//       behavior:
//         - 0.0-1.2s: wave (right hand) + smile
//       dialogue: "Hello there!"
//   TRANSITIONS:
//     in: cut | out: dissolve 0.4
//
// It is lowered into the same StoryDoc the one-line format makes (so timing, alignment, captions, lip sync
// all work the same), with the extra per-shot detail on each shot. Missing blocks keep what the shot before had.
import { framingOf, moveOf, parseScript, splitCues, NARRATOR, type CastMember, type StoryCharShot, type StoryDoc, type StoryEffect, type StoryItem, type StoryLightSpec, type StoryPlace, type StoryShot } from "./script";

interface Node { key: string; value: string; list: boolean; children: Node[]; src: number; indent: number }

// lines -> tree by indentation
function tree(lines: { text: string; src: number; indent: number }[]): Node[] {
  const root: Node = { key: "", value: "", list: false, children: [], src: 0, indent: -1 };
  const stack: Node[] = [root];
  for (const ln of lines) {
    let t = ln.text, list = false;
    if (/^-\s+/.test(t) || t === "-") { list = true; t = t.replace(/^-\s*/, ""); }
    // "key: value" (the first colon that is not inside quotes or a time like 0.0-1.2s: …)
    let key = "", value = t;
    const m = /^([^:"{]+?):\s*(.*)$/.exec(t);
    if (m && !/^\d+(\.\d+)?$/.test(m[1].trim()) && !(list && /^(\d|at\s|when\s|every\s)/i.test(t)) && !/^(MARK|DEFINE|SET|PROP|SFX)\s/.test(t)) { key = m[1].trim(); value = m[2].trim(); }
    const node: Node = { key, value, list, children: [], src: ln.src, indent: ln.indent };
    while (stack.length > 1 && stack[stack.length - 1].indent >= ln.indent) stack.pop();
    stack[stack.length - 1].children.push(node);
    stack.push(node);
  }
  return root.children;
}
const lc = (s: string) => s.toLowerCase().trim();
const num = (s: string | undefined) => { const m = /-?\d+(?:\.\d+)?/.exec(s || ""); return m ? Number(m[0]) : undefined; };
const secs = (s: string | undefined) => { if (!s) return undefined; const m = /(-?\d+(?:\.\d+)?)\s*(s|sec|f|fr|frames)?\b/i.exec(s); if (!m) return undefined; return /^f/i.test(m[2] || "") ? Number(m[1]) / 30 : Number(m[1]); };
// "a: 1 | b: 2" and "{ a: 1, b: 2 }" and "a: 1, b: 2" -> map; the part before the first "|" without a key -> "_"
export function opts(v: string): Record<string, string> {
  const out: Record<string, string> = {};
  let s = v.trim();
  if (s.startsWith("{") && s.endsWith("}")) s = s.slice(1, -1);
  const parts = splitTop(s, s.includes("|") ? "|" : ",");
  let last = "";
  parts.forEach((p, i) => {
    const m = /^\s*([\w .-]+?)\s*:\s*(.*)$/.exec(p);
    if (m && !/^\d/.test(m[1])) { last = lc(m[1]); out[last] = m[2].trim(); }
    else if (p.trim() && last && !s.includes("|")) out[last] += ", " + p.trim();       // "expression: concerned 70, sad 30" inside { … }
    else if (p.trim()) out[i === 0 ? "_" : "_" + i] = p.trim();
  });
  return out;
}
// split on a separator that is not inside (), {}, or quotes
function splitTop(s: string, sep: string): string[] {
  const out: string[] = []; let depth = 0, q = false, cur = "";
  for (const ch of s) {
    if (ch === '"') q = !q;
    if (!q && (ch === "(" || ch === "{" || ch === "[")) depth++;
    if (!q && (ch === ")" || ch === "}" || ch === "]")) depth--;
    if (!q && depth === 0 && ch === sep) { out.push(cur); cur = ""; continue; }
    cur += ch;
  }
  out.push(cur);
  return out.map((x) => x.trim()).filter((x) => x !== "");
}
const unquote = (s: string) => s.trim().replace(/^["“](.*)["”]$/s, "$1");

// expression mix "concerned 70, sad 30" -> the strongest (Phase 10A; the mixer in 10B blends them all)
export function expressionMix(v: string): { name: string; w: number }[] {
  return splitTop(v.replace(/^->\s*/, "").replace(/\bover\s+[\d.]+\s*s?\b.*$/i, ""), ",").map((p) => { const m = /^([a-z_ -]+?)\s*(\d+(?:\.\d+)?)?\s*%?$/i.exec(p.trim()); return m ? { name: lc(m[1]).replace(/[\s-]+/g, "_"), w: m[2] ? Number(m[2]) : 100 } : null; }).filter((q): q is { name: string; w: number } => !!q);
}
export const strongest = (v: string) => { const mx = expressionMix(v).sort((a, b) => b.w - a.w)[0]; return mx ? mx.name.replace(/_/g, " ") : ""; };

// light direction words -> sun angle (0 = from the right, 90 = from the front, 180 = left, 270 = behind) and height
export function lightDir(v: string): { angle?: number; height?: number } {
  const s = lc(v), deg = num(/(-?\d+(?:\.\d+)?)\s*°/.exec(s)?.[1]);
  const L = /\bleft\b/.test(s), R = /\bright\b/.test(s), F = /\bfront\b/.test(s), B = /\b(behind|back)\b/.test(s), up = /\b(above|top|overhead)\b/.test(s), low = /\b(low|below|under)\b/.test(s);
  let angle: number | undefined;
  if (deg !== undefined) angle = L ? 90 + deg : R ? 90 - deg : B ? 270 : 90 - 0 + 0 * deg;
  else if (L && F) angle = 135; else if (R && F) angle = 45; else if (L && B) angle = 225; else if (R && B) angle = 315;
  else if (L) angle = 180; else if (R) angle = 0; else if (F) angle = 90; else if (B) angle = 270;
  if (deg !== undefined && !L && !R && !B) angle = deg;
  return { angle, height: up ? 72 : low ? 12 : undefined };
}
export function colorWord(v: string | undefined): string | undefined {
  if (!v) return undefined;
  const s = lc(v);
  if (/^#[0-9a-f]{3,6}$/.test(s)) return s;
  return ({ warm: "#ffd7a0", "warm white": "#fff0d8", white: "#ffffff", neutral: "#fff8f0", cool: "#c4d6ff", cold: "#a8c4ff", orange: "#ff9a42", red: "#ff5040", blue: "#6f9cff", green: "#8dff9a", purple: "#c08cff", pink: "#ff9ad0", yellow: "#ffe36a", gold: "#ffcf5a", moon: "#b8c8ff", fire: "#ff8a30" } as Record<string, string>)[s.split(/\s+/).slice(-1)[0]] || undefined;
}
const TIME_PRESET: Record<string, string> = { morning: "Morning", dawn: "Morning", noon: "Noon", midday: "Noon", day: "Noon", afternoon: "Afternoon", evening: "Sunset", sunset: "Sunset", dusk: "Sunset", night: "Night", moonlight: "Moonlight", midnight: "Moonlight", indoor: "Indoor lamp", lamp: "Indoor lamp", fire: "Fire glow", campfire: "Fire glow", dramatic: "Dramatic" };
export const lightPresetOf = (v: string) => TIME_PRESET[lc(v).replace(/[_-]+/g, " ").split(/\s+/).find((w) => TIME_PRESET[w]) || ""] || undefined;


export function parseStory2(text: string, include?: (file: string) => string | undefined): StoryDoc {
  const doc: StoryDoc = { title: "Story", cast: [], captions: "karaoke", shots: [], errors: [], props: [], sfx: [], sets: [], version: 2, marks: {}, defines: {}, objects: [], rules: [] };
  const err = (line: number, msg: string) => doc.errors.push({ line, msg });
  // ---- lines (USE files inlined), notes stripped, tabs = 2 spaces
  const raw: { text: string; src: number; indent: number }[] = [];
  const addText = (t: string, base: number, depth = 0) => t.split(/\r?\n/).forEach((r0, i) => {
    const r = r0.replace(/\t/g, "  "), body = r.replace(/(^|\s)#(?![0-9a-f]{3,6}\b).*$/i, "").trimEnd();
    if (!body.trim() || body.trim().startsWith("//")) return;
    const u = /^USE\s*:\s*(.+)$/.exec(body);          // a top-level USE: file (a character's "use: define" is not a file)
    if (u && depth < 4) { const f = include?.(u[1].trim()); if (f !== undefined) addText(f, 0, depth + 1); else err(base + i + 1, `USE: "${u[1].trim()}" was not found next to the script`); return; }
    raw.push({ text: body.trim(), src: depth ? 0 : base + i + 1, indent: body.length - body.trimStart().length });
  });
  addText(text, 0);
  // ---- split: global part and SHOT sections
  const sections: { head: { text: string; src: number } | null; lines: typeof raw }[] = [{ head: null, lines: [] }];
  for (const ln of raw) {
    if (ln.indent === 0 && /^SHOT\b/i.test(ln.text)) sections.push({ head: { text: ln.text, src: ln.src }, lines: [] });
    else sections[sections.length - 1].lines.push(ln);
  }
  // ---- global
  const old: string[] = [];          // one-line headers the old parser already understands (SET, PROP, SFX, MUSIC, …)
  for (const n of tree(sections[0].lines)) {
    const K = n.key.toUpperCase();
    if (K === "STORY") continue;
    if (K === "CAST") { castBlock(n, doc, err); continue; }
    if (K === "UNITS") { const m = /1\s*m\s*=\s*(\d+(?:\.\d+)?)\s*px/i.exec(n.value); doc.units = m ? Number(m[1]) : num(n.value) || 180; continue; }
    if (K === "STYLE") { doc.style = lc(n.value); if (!doc.motion && /bouncy|overshoot|elastic|snappy/.test(doc.style)) doc.motion = (/(overshoot|bouncy|elastic|snappy)/.exec(doc.style) || ["overshoot"])[0]; if (!doc.light && /soft light/.test(doc.style)) doc.light = "Noon soft"; continue; }
    if (K === "DURATION") { doc.duration = secs(n.value); continue; }
    if (K === "RULES") { for (const c of n.children) doc.rules!.push({ text: flat(c), src: c.src }); continue; }
    let m: RegExpExecArray | null;
    if (!n.key && (m = /^MARK\s+([\w-]+)\s*=\s*(.+)$/i.exec(n.value))) { doc.marks![lc(m[1])] = m[2].trim(); continue; }
    if (!n.key && (m = /^DEFINE\s+([\w-]+)\s*=\s*(.+)$/i.exec(n.value))) { doc.defines![lc(m[1])] = m[2].trim(); continue; }
    if (!n.key && /^(SET|PROP|SFX)\s+/i.test(n.value)) { old.push(n.value.replace(/^(SET|PROP|SFX)\s+/i, (x) => x.trim().toUpperCase() + ": ")); continue; }
    if (n.key) old.push(n.key + ": " + n.value);
    else err(n.src, `Not understood: "${n.value.slice(0, 60)}"`);
  }
  if (old.length) {
    const o = parseScript(old.join("\n"));
    for (const e of o.errors) err(0, e.msg);
    doc.title = o.title; doc.size = o.size; doc.fps = o.fps; doc.background = o.background; doc.audio = o.audio; doc.captions = o.captions;
    doc.props.push(...o.props); doc.sfx.push(...o.sfx); doc.sets.push(...o.sets); doc.light = o.light ?? doc.light; doc.music = o.music; doc.motion = o.motion ?? doc.motion;
    for (const c of o.cast) if (!doc.cast.some((q) => lc(q.name) === lc(c.name))) doc.cast.push(c);
  }
  // ---- shots
  let prev: StoryShot | null = null;
  for (const sec of sections.slice(1)) {
    const shot = shotHead(sec.head!.text, sec.head!.src, err);
    // cascade: the camera and light carry on from the shot before unless this one says otherwise
    if (prev) { shot.lights = prev.lights; shot.env = prev.env; shot.set = prev.set; shot.lens = prev.lens; shot.dof = prev.dof; }
    for (const n of tree(sec.lines)) shotBlock(n, shot, doc, err);
    if (prev?.transOut && shot.trans.kind === "cut" && !sec.lines.some((l) => /^in\s*:/i.test(l.text))) shot.trans = prev.transOut;
    doc.shots.push(shot);
    prev = shot;
  }
  // characters that act or speak but were not cast
  const names = new Set(doc.cast.map((c) => lc(c.name)));
  for (const s of doc.shots) for (const c of s.chars || []) if (!names.has(lc(c.name))) { err(c.src, `"${c.name}" is not in the CAST`); }
  return doc;
}
const flat = (n: Node): string => [n.key ? n.key + ": " + n.value : n.value, ...n.children.map((c) => "  " + flat(c))].join("\n");

function castBlock(n: Node, doc: StoryDoc, err: (l: number, m: string) => void) {
  const entries = n.value ? splitTop(n.value, n.value.includes("|") && !n.value.includes("=") ? "|" : ";").concat() : [];
  const lines = [...(n.value ? [n.value] : []), ...n.children.map((c) => (c.key ? c.key + ": " + c.value : c.value))];
  void entries;
  for (const ln of lines) for (const part of n.value && ln === n.value ? splitTop(ln, ";") : [ln]) {
    const [head, ...rest] = splitTop(part, "|");
    const m = /^\s*([^=]+?)\s*=\s*([\w./\\-]+)\s*(?:\(([^)]*)\))?\s*$/.exec(head || "");
    if (!m) { if (part.trim()) err(n.src, `CAST: "${part.trim()}" should look like  Bob = man (kit)`); continue; }
    const name = m[1].trim(), type = m[2], inner = (m[3] || "").trim();
    const o = opts(rest.join(" | "));
    if (/^(prop|object|vehicle|effect|fx|particles|light|lamp|set|environment|world|location|model|cloth|cape|scarf|ribbon|flag|sash|tail|strap)$/i.test(type)) {
      const kind = /cloth|cape|scarf|ribbon|flag|sash|tail|strap/i.test(type) ? "cloth" : /vehicle/i.test(type) ? "vehicle" : /effect|fx|particles/i.test(type) ? "effect" : /light|lamp/i.test(type) ? "light" : /set|environment|world|location/i.test(type) ? "set" : "prop";
      const file = /\.(png|jpe?g|svg|webp|gif|glb|gltf|obj)$/i.test(inner) ? inner : undefined;
      doc.objects!.push({ name, kind, file, fx: kind === "effect" ? inner || name : undefined, size: num(o.size), opts: o });
      if (kind === "cloth") o.cloth_kind = /cape|flag/i.test(type) ? "cape" : "strip";
      if (file && kind !== "effect" && kind !== "set" && kind !== "cloth") doc.props.push({ name: lc(name), file });
      continue;
    }
    const f = lc(inner.replace(/:/g, " ") || "kit");
    const c: CastMember = { name, type: /\.(svg|psd|png)$/i.test(type) ? type : lc(type), face: /legacy|pack|old/.test(f) ? "legacy" : /\bnone\b|\bno face\b/.test(f) ? "none" : "kit", opts: f.split(/[\s,]+/).filter((w) => w && !/^(kit|legacy|none)$/.test(w)) };
    if (o.life && /off|no/i.test(o.life)) c.opts!.push("still");
    if (o.hit || o.hits) c.hit = o.hit || o.hits;
    if (o.height || o.tall) c.height = num(o.height || o.tall);
    if (o.joints || o.elastic || o.spring) c.joints = o.joints || (o.elastic ? "elastic " + o.elastic : "springy " + o.spring);
    doc.cast.push(c);
  }
}

function shotHead(text: string, src: number, err: (l: number, m: string) => void): StoryShot {
  // "SHOT 3: two-shot concern"  or the one-line form "SHOT wide on Bob | dolly-in"
  const shot: StoryShot = { framing: "medium", on: [], move: "static", angle: "eye", trans: { kind: "cut", dur: 0 }, items: [], src };
  const m = /^SHOT\s*(\d+)?\s*:?\s*(.*)$/i.exec(text)!;
  const rest = m[2].trim();
  if (rest.includes("|") || / on /i.test(rest)) {
    const o = parseScript("SHOT " + rest);
    Object.assign(shot, o.shots[0], { items: [], src });
    for (const e of o.errors) err(src, e.msg);
  } else if (rest) {
    shot.label = rest;
    // the label's words pick the framing ("wide establishing", "close-up reaction", "medium emotional")
    const words = lc(rest).replace(/[_]/g, " ");
    const hit = ["extreme close-up", "extreme closeup", "over the shoulder", "two-shot", "two shot", "close-up", "closeup", "establishing", "medium", "wide", "full", "close", "ecu", "cu", "ms", "ws", "ots"].find((w) => new RegExp("(^|\\s)" + w.replace(/[-]/g, "[- ]") + "($|\\s)").test(words));
    if (hit) shot.framing = framingOf(hit) || shot.framing;
  }
  return shot;
}

function shotBlock(n: Node, shot: StoryShot, doc: StoryDoc, err: (l: number, m: string) => void) {
  const K = lc(n.key);
  if (K === "duration") { const d = secs(n.value); if (d) shot.dur = d; return; }
  if (K === "set" || K === "location") { shot.set = lc(n.value); return; }
  if (K === "camera") return cameraBlock(n, shot, err);
  if (K === "lighting" || K === "light") return lightBlock(n, shot, err);
  if (K === "environment") {
    const o = kv(n);
    shot.env = { ...(shot.env || {}), location: o.location ?? shot.env?.location, time: o.time_of_day ?? o.time ?? shot.env?.time, ground: o.ground ?? shot.env?.ground, weather: o.weather ?? shot.env?.weather };
    if (o.location) shot.set = lc(o.location);
    if (shot.env.time && !n.children.some(() => false)) { const pr = lightPresetOf(shot.env.time); if (pr && !(shot.lights?.preset || shot.lights?.key)) shot.lights = { ...(shot.lights || {}), preset: pr }; }
    return;
  }
  if (K === "characters" || K === "cast") { for (const c of n.children) charBlock(c, shot, doc, err); return; }
  if (K === "props" || K === "props / interactions" || K === "objects") {
    for (const c of n.children) { const o = { ...opts(c.value), ...kv(c) }; (shot.objects = shot.objects || []).push({ name: c.key || c.value, position: o.position || o._, particles: o.particles, src: c.src }); if (o.particles) (shot.effects = shot.effects || []).push({ what: o.particles.split(/[|,]/)[0].trim(), at: c.key || c.value, mode: /burst/i.test(o.particles) ? "burst" : "continuous", src: c.src }); }
    return;
  }
  if (K === "effects" || K === "effects / physics" || K === "layers") { for (const c of n.children) effectLine(c, shot, err); return; }
  if (K === "events") { for (const c of n.children) { (shot.events = shot.events || []).push({ text: flat(c), src: c.src }); eventLine(c, shot, doc); } return; }
  if (K === "rules") { for (const c of n.children) (shot.rules = shot.rules || []).push({ text: flat(c), src: c.src }); return; }
  if (K === "transitions") {
    const o = { ...opts(n.value), ...kv(n) };
    if (o.in) shot.trans = trans(o.in, err, n.src);
    if (o.out) shot.transOut = trans(o.out, err, n.src);
    return;
  }
  if (K === "dialogue" || K === "narration") { pushLine(shot, K === "narration" ? "Narrator" : "Narrator", n.value, n.src); return; }
  // anything else: the one-line format inside a block shot ("NARRATOR: …", "Bob (happy) [wave]: …", "[Bob: walk]")
  const line = n.key ? n.key + ": " + n.value : n.value;
  const o = parseScript("SHOT medium\n" + line);
  if (o.errors.length || !o.shots[0]) { err(n.src, `Not understood in SHOT: "${line.slice(0, 60)}"`); return; }
  for (const it of o.shots[0].items) shot.items.push({ ...it, src: n.src } as StoryItem);
}
// a block's "key: value" children (and "a: 1 | b: 2" on its own line) as one map
function kv(n: Node): Record<string, string> {
  const out: Record<string, string> = {};
  if (n.value && /:/.test(n.value)) Object.assign(out, opts(n.value));
  for (const c of n.children) if (c.key) out[lc(c.key)] = c.value + (c.children.length ? " | " + c.children.map((q) => (q.key ? q.key + ": " + q.value : q.value)).join(" | ") : "");
  return out;
}
function trans(v: string, err: (l: number, m: string) => void, src: number): { kind: string; dur: number } {
  const o = parseScript("SHOT medium | in: " + v.replace(/\s*\|.*$/, ""));
  if (o.errors.length) { err(src, `Unknown transition "${v}"`); return { kind: "cut", dur: 0 }; }
  return o.shots[0].trans;
}

const srcOf = (n: Node, ...keys: string[]) => n.children.find((c) => keys.includes(lc(c.key)))?.src ?? n.src;
function cameraBlock(n: Node, shot: StoryShot, err0: (l: number, m: string) => void) {
  const o = kv(n);
  // errors point at the line that has the problem
  const err = (_l: number, m: string) => err0(srcOf(n, ...(/movement/.test(m) ? ["movement", "move"] : /preset/.test(m) ? ["preset", "framing", "shot"] : [])), m);
  const preset = o.preset || o.framing || o.shot;
  if (preset) { const f = framingOf(preset.replace(/[_]/g, " ")) || framingOf(preset.replace(/[_]/g, "-")) || (/group|wide/i.test(preset) ? "wide" : undefined); if (f) shot.framing = f; else err(n.src, `CAMERA preset "${preset}" is not a framing (wide, medium, close-up, two-shot, …)`); }
  const tg = o.targets || o.target || o.on;
  if (tg) shot.on = tg.split(/,|\band\b|&/).map((q) => q.trim()).filter(Boolean);
  if (o.focus) { shot.focus = o.focus.split("|")[0].trim(); if (!shot.on.length && !/center|fire|middle/i.test(shot.focus)) shot.on = [shot.focus]; const f = /\bf\s*:?\s*\/?(\d+(?:\.\d+)?)/i.exec(o.focus); if (f) shot.dof = Number(f[1]); }
  if (o.movement || o.move) {
    const mv = o.movement || o.move;
    const head = lc(mv.split(/[(|]/)[0]).replace(/_/g, " ").replace(/\s*\d+\s*°.*$/, "").trim();
    const key = moveOf(head) || moveOf(head.replace(/^slow\s+/, "")) || (/push/.test(head) ? "dolly-in" : /pull/.test(head) ? "dolly-out" : /orbit/.test(head) ? (/right/.test(head) ? "orbit-right" : "orbit-left") : /crane|rise/.test(head) ? "crane-up" : /hand ?held/.test(head) ? "handheld" : /static|still|locked|none/.test(head) ? "static" : undefined);
    if (key) shot.move = key; else err(n.src, `CAMERA movement "${mv}" is not known (static, dolly-in, dolly-out, orbit-left 25°, crane-up, pan-left, handheld, punch)`);
    const p = opts(mv.includes("(") ? mv.slice(mv.indexOf("(") + 1, mv.lastIndexOf(")")).replace(/,/g, " |") : mv.split("|").slice(1).join("|"));
    const deg = num(p.degrees) ?? num(/(\d+(?:\.\d+)?)\s*°/.exec(mv)?.[1]);
    if (deg !== undefined) shot.orbit = deg;
    const sp = p.speed || (/\bslow\b/i.test(mv) ? "slow" : /\bfast\b/i.test(mv) ? "fast" : undefined);
    if (sp) shot.speed = lc(sp);
    if (p.ease) shot.ease = lc(p.ease);
    if (p.amount) shot.amount = num(p.amount);
  }
  const ang = o.angle || "";
  const ht = o.height || "";
  const low = /low/i.test(ang) || /low/i.test(ht), high = /high|overhead|top/i.test(ang) || /high|overhead/i.test(ht);
  if (/dutch|tilt/i.test(ang)) shot.angle = "dutch"; else if (low) shot.angle = "low"; else if (high) shot.angle = "high"; else if (ang || ht) shot.angle = "eye";
  if (ht) shot.height = lc(ht);
  if (o.lens) shot.lens = num(o.lens);
  const f = o.f || o["f-stop"] || o.fstop || o.dof || o.aperture;
  if (f) shot.dof = num(f.replace(/^f\s*\/?/i, ""));
  if (o.path) { const pm = /^\s*(?:from\s+)?([a-z -]+?)\s*(\d*\.?\d+)?\s*$/i.exec(o.path); if (pm) { shot.path = lc(pm[1]).replace(/\s+/g, "-"); if (pm[2]) shot.pathAmount = Number(pm[2]); } }
  if (o.zoom) shot.zoom = num(o.zoom);
  if (o.side) shot.side = num(o.side);
}

function lightBlock(n: Node, shot: StoryShot, err: (l: number, m: string) => void) {
  const L: StoryLightSpec = {};
  if (n.value && !/:/.test(n.value)) { const pr = lightPresetOf(n.value) || n.value; L.preset = pr; }
  for (const c of n.children.length ? n.children : n.value ? [{ ...n, key: "preset", children: [] } as Node] : []) {
    const k = lc(c.key), o = opts(c.value), word = lc(o._ || "");
    const inten = num(o.intensity ?? o.strength), color = colorWord(o.color) || colorWord(word);
    if (k === "preset" || k === "time_of_day" || k === "time") { L.preset = lightPresetOf(c.value) || c.value.trim(); continue; }
    if (k === "key" || k === "sun" || k === "main") {
      if (/^(none|off)$/.test(word)) { L.key = { off: true }; continue; }
      const d = lightDir(o.direction || o.dir || word);
      L.key = { intensity: inten, angle: d.angle, height: num(o.height) ?? d.height, color, style: /soft/.test(word) || /soft/.test(o.style || "") ? "soft" : /hard|cel/.test(word) ? "cel" : undefined };
      if (!L.preset) { const pr = lightPresetOf(word); if (pr) L.preset = pr; }
      continue;
    }
    if (k === "fill" || k === "ambient") { L.fill = { intensity: inten ?? (/none|off/.test(word) ? 0 : undefined), color }; continue; }
    if (k === "rim" || k === "back" || k === "backlight") { L.rim = { intensity: /none|off/.test(word) ? 0 : inten ?? (/subtle/.test(word) ? 0.35 : /strong/.test(word) ? 0.9 : 0.6) }; continue; }
    if (k === "practical" || k === "practicals" || k === "lamp") {
      if (/^(none|off)$/.test(word)) continue;
      (L.practical = L.practical || []).push({ on: o._ ? o._.replace(/\s.*$/, "") : word, color: color || (/fire/i.test(o._ || "") ? "#ff8a30" : undefined), intensity: inten, flicker: /true|yes|on/i.test(o.flicker || "") || /flicker/i.test(c.value), radius: num(o.radius) });
      continue;
    }
    err(c.src, `LIGHTING "${c.key}" is not known (preset, key, fill, rim, practical)`);
  }
  shot.lights = L;
}

function place(o: Record<string, string>): StoryPlace {
  const p: StoryPlace = {};
  if (o.position || o.pos || o.at) p.position = o.position || o.pos || o.at;
  if (o.facing || o.face) p.facing = o.facing || o.face;
  if (o.pose) p.pose = o.pose;
  if (o.expression || o.face_expression || o.emotion) p.expression = o.expression || o.face_expression || o.emotion;
  return p;
}
function charBlock(c: Node, shot: StoryShot, doc: StoryDoc, err: (l: number, m: string) => void) {
  const name = c.key || c.value;
  if (!name) return;
  const C: StoryCharShot = { name, src: c.src };
  let defined: Record<string, string> = {};
  for (const k of c.children) {
    const key = lc(k.key);
    if (key === "use") { const d = doc.defines?.[lc(k.value)]; if (d) defined = opts(d); else err(k.src, `DEFINE "${k.value}" not found`); continue; }
    if (key === "start" || key === "end") { C[key] = place({ ...opts(k.value), ...kv({ ...k, value: "" }) }); continue; }
    if (key === "behavior" || key === "behaviour" || key === "actions") { for (const b of k.children) behaviorLine(b, name, shot, err); continue; }
    if (key === "dialogue" || key === "says" || key === "line") { pushLine(shot, name, k.value, k.src); continue; }
    if (key === "expression" || key === "position" || key === "facing" || key === "pose") { C.start = { ...(C.start || {}), ...place({ [key]: k.value }) }; continue; }
    err(k.src, `"${k.key}" is not known for a character (start, behavior, end, dialogue, use)`);
  }
  if (defined.expression && !C.start?.expression) C.start = { ...(C.start || {}), expression: defined.expression };
  (shot.chars = shot.chars || []).push(C);
}
function pushLine(shot: StoryShot, who: string, text: string, src: number) {
  const sp = splitCues(unquote(text));
  if (!sp.text) return;
  shot.items.push({ kind: "line", who: NARRATOR.test(who) ? "Narrator" : who, text: sp.text, src, ...(sp.cues.length ? { cues: sp.cues } : {}) });
}
// "0.0-1.2s: wave (right_hand) + smile"  ·  "at 2.4s: expression -> worried 60 over 0.4s"  ·  "1.5s: sit"
function behaviorLine(b: Node, who: string, shot: StoryShot, err: (l: number, m: string) => void) {
  const t = b.key ? b.key + ": " + b.value : b.value;
  const m = /^(?:at\s+)?(\d+(?:\.\d+)?)\s*(?:s|f)?\s*(?:[-–]\s*(\d+(?:\.\d+)?)\s*(?:s|f)?)?\s*:\s*(.+)$/i.exec(t);
  if (!m) { err(b.src, `Behaviour "${t.slice(0, 50)}" should look like  0.0-1.2s: wave + smile  or  at 2s: sit`); return; }
  const t0 = Number(m[1]), t1 = m[2] ? Number(m[2]) : undefined;
  for (const part of splitTop(m[3], "+")) {
    const what = part.trim().replace(/^expression\s*/i, "").trim();
    if (!what) continue;
    shot.items.push({ kind: "timed", who, t0, t1, what: /^->/.test(what) || /\d+\s*%?\s*(,|$)/.test(what) && /^[a-z]/i.test(what) && expressionMix(what).length ? "expr:" + what : what, src: b.src });
  }
}
// EVENTS that 10A can already do: "at 1.8s: Ann picks Ticket", "at 3.0s: sparks at Bob head"; the rest wait for 10B-10D
function eventLine(c: Node, shot: StoryShot, doc?: StoryDoc) {
  const t = c.key ? c.key + ": " + c.value : c.value;
  // "at 1.8s: Ann picks Ticket", "at 3s: Bob throws Ball at Ann", "1.2-2s: Bob walk to Fire": a timed action for that character
  const m = /^(?:at\s+)?(\d+(?:\.\d+)?)\s*s?\s*(?:[-–]\s*(\d+(?:\.\d+)?)\s*s?)?\s*:\s*(\w+)\s+(.+)$/i.exec(t);
  if (m && (!doc || doc.cast.some((q) => lc(q.name) === lc(m[3])) || (doc.objects || []).some((q) => lc(q.name) === lc(m[3])))) shot.items.push({ kind: "timed", who: m[3], t0: Number(m[1]), t1: m[2] ? Number(m[2]) : undefined, what: m[4].trim(), src: c.src });
}
function effectLine(c: Node, shot: StoryShot, err: (l: number, m: string) => void) {
  const t = c.key ? c.key + ": " + c.value : c.value;
  let m: RegExpExecArray | null;
  if ((m = /^post\s*:\s*(.+)$/i.exec(t))) { shot.post = splitTop(m[1], "+").map(lc); return; }
  // "at 3.2s: sparks at Bob head | burst"  ·  "0-8s: embers at Fire"
  if ((m = /^(?:at\s+)?(\d+(?:\.\d+)?)\s*s?\s*(?:[-–]\s*(\d+(?:\.\d+)?)\s*s?)?\s*:\s*([\w -]+?)(?:\s+(?:at|on|from)\s+(\w+)(?:\s+([\w_]+))?)?\s*(?:\|\s*(\w+))?\s*$/i.exec(t))) {
    const e: StoryEffect = { t: Number(m[1]), t1: m[2] ? Number(m[2]) : undefined, what: lc(m[3]).replace(/\s+/g, "_"), at: m[4], part: m[5], mode: /cont/i.test(m[6] || "") || m[2] ? "continuous" : "burst", src: c.src };
    (shot.effects = shot.effects || []).push(e); return;
  }
  // "Fire: particles fire_embers | continuous"   ·   "particles: fire_embers (attached to Fire)"
  if ((m = /^(\w+)\s*:\s*(?:particles\s+)?([\w-]+)(?:\s*\|\s*(\w+))?/i.exec(t)) && !/^particles$/i.test(m[1])) { (shot.effects = shot.effects || []).push({ what: lc(m[2]), at: m[1], mode: /burst/i.test(m[3] || "") ? "burst" : "continuous", src: c.src }); return; }
  if ((m = /^particles\s*:\s*([\w-]+)\s*(?:\((?:attached to|on|at)\s+(\w+)\))?/i.exec(t))) { (shot.effects = shot.effects || []).push({ what: lc(m[1]), at: m[2], mode: "continuous", src: c.src }); return; }
  err(c.src, `Effect "${t.slice(0, 50)}" should look like  at 3.2s: sparks at Bob head  or  Fire: particles fire_embers`);
}
