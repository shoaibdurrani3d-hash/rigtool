// The story script (Phase 9): a plain-text screenplay that becomes a scene.
//
//   TITLE: The Lost Ticket          SIZE: 1920x1080   FPS: 30
//   CAST: Bob = man (kit) | Ann = woman (legacy)
//   BACKGROUND: park.png            AUDIO: voice.wav   CAPTIONS: karaoke
//
//   SHOT wide | dolly-in | in: dissolve 0.4
//   Bob (happy) [wave]: Hello there! How are you?
//   SHOT close-up on Ann | shake | angle: low
//   Ann (surprised): Oh! I lost my ticket.
//   [Bob: walk]          (Ann: sad)          PAUSE 1.5
//
// Lines: Name (emotion) [action]: what they say. Shots: framing [on names] | length | move |
// in: transition [seconds] | angle: low/high/dutch | side: degrees. "#" starts a note.
export interface CastMember { name: string; type: string; face: "kit" | "legacy" | "none"; opts?: string[]; joints?: string; hit?: string; height?: number }   // height: metres, head to toe (12C)   // joints: elastic / springy / bouncy / stiff (10E)   // type: a character type, or an art file (SVG / PSD / PNG) to rig; opts: face style words (kiwi…)
// {Rusty: flat} inside a line: fires on the next word (at = word index in the line)
export interface WordCue { at: number; who: string; what: string }
export type StoryItem =
  | { kind: "line"; who: string; emotion?: string; action?: string; text: string; src: number; cues?: WordCue[] }
  | { kind: "action"; who: string; emotion?: string; action?: string; src: number }
  | { kind: "pause"; dur: number; src: number }
  | { kind: "timed"; who: string; t0: number; t1?: number; what: string; src: number };   // Story 2: at a time in the shot (seconds from its start)
// Story 2 (block format): what a shot says about each character, its light, objects and effects
export interface StoryPlace { position?: string; facing?: string; pose?: string; expression?: string }
export interface StoryCharShot { name: string; start?: StoryPlace; end?: StoryPlace; src: number }
export interface StoryLightSpec {
  preset?: string;
  key?: { intensity?: number; angle?: number; height?: number; color?: string; style?: string; off?: boolean };
  fill?: { intensity?: number; color?: string };
  rim?: { intensity?: number };
  practical?: { on: string; color?: string; intensity?: number; flicker?: boolean; radius?: number }[];
}
export interface StoryObjPlace { name: string; position?: string; particles?: string; src: number }
export interface StoryEffect { t?: number; t1?: number; what: string; at?: string; part?: string; mode: "burst" | "continuous"; src: number }
export interface StoryShot { framing: string; on: string[]; dur?: number; move: string; angle: string; side?: number; amount?: number; trans: { kind: string; dur: number }; items: StoryItem[]; src: number; set?: string; light?: string; x?: number;
  path?: string; pathAmount?: number; dof?: number; zoom?: number;
  // Story 2
  label?: string; lens?: number; focus?: string; orbit?: number; speed?: string; ease?: string; height?: string;
  chars?: StoryCharShot[]; lights?: StoryLightSpec; objects?: StoryObjPlace[]; effects?: StoryEffect[];
  env?: { location?: string; time?: string; ground?: string; weather?: string };
  events?: { text: string; src: number }[]; rules?: { text: string; src: number }[]; post?: string[]; transOut?: { kind: string; dur: number } }   // path: the camera flies in from that side (bottom-right...), dof: f-stop, zoom: lens zoom at the end
export interface StorySet { name: string; layers: { name: string; file: string; depth: number; y?: number }[] }   // y: move the layer up (-) or down (+), frame pixels
export interface StoryDoc {
  title: string; size?: [number, number]; fps?: number; cast: CastMember[];
  background?: string; audio?: string; captions: string;
  shots: StoryShot[]; errors: { line: number; msg: string }[];
  props: { name: string; file: string }[]; sfx: { name: string; file: string }[]; sets: StorySet[];
  light?: string; music?: { file: string; volume: number };
  motion?: string;        // overshoot / bouncy / smooth: how poses and expressions change
  // Story 2
  version?: number; units?: number; style?: string; duration?: number;
  marks?: Record<string, string>; defines?: Record<string, string>;
  objects?: { name: string; kind: "prop" | "vehicle" | "effect" | "light" | "set" | "cloth"; file?: string; fx?: string; size?: number; opts: Record<string, string> }[];
  rules?: { text: string; src: number }[];
}
export const NARRATOR = /^(narrator|vo|voice ?over|v\.o\.)$/i;
// "words {Who: what} more words" -> clean text + the cues, each on the word after it
export function splitCues(text: string): { text: string; cues: WordCue[] } {
  const cues: WordCue[] = [];
  let words = 0, out = "";
  for (const part of text.split(/(\{[^}]*\})/)) {
    const m = /^\{\s*(?:([^:}]+?)\s*:)?\s*([^}]*?)\s*\}$/.exec(part);
    if (m) { cues.push({ at: words, who: (m[1] || "").trim(), what: m[2].trim() }); continue; }
    out += part;
    words += part.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
  }
  return { text: out.replace(/\s+/g, " ").trim(), cues };
}
const FRAMING: Record<string, string> = {
  establishing: "establish", establish: "establish", ews: "establish", "extreme wide": "establish", wide: "wide", ws: "wide", "long shot": "wide", ls: "wide",
  full: "full", "full body": "full", fs: "full", medium: "medium", ms: "medium", mid: "medium", "medium shot": "medium", mcu: "close",
  "close-up": "close", closeup: "close", close: "close", cu: "close", "extreme close-up": "xclose", "extreme closeup": "xclose", ecu: "xclose", xcu: "xclose", xclose: "xclose",
  "two-shot": "two", "two shot": "two", two: "two", "2-shot": "two", ots: "ots", "over the shoulder": "ots", "over-the-shoulder": "ots"
};
const MOVE: Record<string, string> = {
  static: "static", still: "static", "dolly-in": "dolly-in", "dolly in": "dolly-in", "push in": "dolly-in", "push-in": "dolly-in", "zoom in": "dolly-in",
  "dolly-out": "dolly-out", "dolly out": "dolly-out", "pull back": "dolly-out", "pull out": "dolly-out", "zoom out": "dolly-out",
  "pan-left": "pan-left", "pan left": "pan-left", "pan-right": "pan-right", "pan right": "pan-right", "orbit-left": "orbit-left", "orbit left": "orbit-left", orbit: "orbit-left",
  "orbit-right": "orbit-right", "orbit right": "orbit-right", "crane-up": "crane-up", "crane up": "crane-up", "crane-down": "crane-down", "crane down": "crane-down",
  punch: "push-punch", "punch in": "push-punch", "punch-in": "push-punch", "push-punch": "push-punch", "crash zoom": "push-punch", shake: "shake", impact: "shake", handheld: "handheld"
};
const TRANS: Record<string, string> = { punch: "move", "punch in": "move", "punch-in": "move", move: "move", glide: "move", "camera move": "move", cut: "cut", dissolve: "dissolve", "cross dissolve": "dissolve", mix: "dissolve", fade: "fade", "fade to black": "fade", wipe: "wipe", whip: "whip", "whip pan": "whip", zoom: "zoom" };
export const framingOf = (s: string) => FRAMING[s.trim().toLowerCase()];
export const moveOf = (s: string) => MOVE[s.trim().toLowerCase()];

export function parseScript(text: string, include?: (file: string) => string | undefined): StoryDoc {
  if (/^\s*STORY\s*:\s*2\b/im.test(text)) return parseStory2(text, include);
  const doc: StoryDoc = { title: "Story", cast: [], captions: "karaoke", shots: [], errors: [], props: [], sfx: [], sets: [] };
  let shot: StoryShot | null = null;
  const ensureShot = (src: number) => { if (!shot) { shot = { framing: "wide", on: [], move: "static", angle: "eye", trans: { kind: "cut", dur: 0 }, items: [], src }; doc.shots.push(shot); } return shot; };
  const names = () => doc.cast.map((c) => c.name.toLowerCase());
  text.split(/\r?\n/).forEach((raw, i) => {
    const src = i + 1, line = raw.replace(/\s+#.*$/, "").trim();
    if (!line || line.startsWith("#") || line.startsWith("//")) return;
    const hdr = /^(TITLE|SIZE|FPS|CAST|BACKGROUND|BG|AUDIO|CAPTIONS|PROP|SFX|SET|LIGHT|MUSIC|MOTION)\s*:\s*(.*)$/i.exec(line);
    if (hdr) {
      const k = hdr[1].toUpperCase(), v = hdr[2].trim();
      if (k === "TITLE") doc.title = v;
      else if (k === "SIZE") { const m = /(\d+)\s*[x×]\s*(\d+)/.exec(v); if (m) doc.size = [Number(m[1]), Number(m[2])]; else if (/vertical|9:16|short/i.test(v)) doc.size = [1080, 1920]; else if (/square|1:1/i.test(v)) doc.size = [1080, 1080]; else doc.errors.push({ line: src, msg: "SIZE: write it like 1920x1080" }); }
      else if (k === "FPS") doc.fps = Math.max(1, Math.min(120, Number(v) || 30));
      else if (k === "CAST") for (const part of v.split(/[|;]/)) {
        const m = /^\s*([^=]+?)\s*=\s*([\w./\\-]+)\s*(?:\(([^)]*)\))?\s*$/.exec(part);
        if (!m) { if (part.trim()) doc.errors.push({ line: src, msg: `CAST: "${part.trim()}" should look like  Bob = man (kit)` }); continue; }
        const f = (m[3] || "kit").toLowerCase();
        doc.cast.push({ name: m[1], type: /\.(svg|psd|png)$/i.test(m[2]) ? m[2] : m[2].toLowerCase(), face: /legacy|pack|old/.test(f) ? "legacy" : /\bnone\b|\bno face\b/.test(f) ? "none" : "kit", opts: f.split(/[\s,]+/).filter((w) => w && !/^(kit|legacy|none)$/.test(w)) });
      }
      else if (k === "BACKGROUND" || k === "BG") doc.background = v;
      else if (k === "AUDIO") doc.audio = v;
      else if (k === "CAPTIONS") doc.captions = v.toLowerCase();
      else if (k === "PROP" || k === "SFX") {
        const m = /^\s*([^=]+?)\s*=\s*(.+?)\s*$/.exec(v);
        if (m) (k === "PROP" ? doc.props : doc.sfx).push({ name: m[1].toLowerCase(), file: m[2] }); else doc.errors.push({ line: src, msg: `${k}: write it like  ${k === "PROP" ? "wallet = wallet.png" : "whoosh = whoosh.wav"}` });
      } else if (k === "SET") {
        // SET park = sky: sky.png 4000 | hills: far.png 1500 | track: coaster.png 300 | deck: platform.png 40
        const m = /^\s*([^=]+?)\s*=\s*(.+)$/.exec(v);
        if (!m) { doc.errors.push({ line: src, msg: "SET: write it like  park = sky: sky.png 4000 | deck: platform.png 40" }); return; }
        const set: StorySet = { name: m[1].trim().toLowerCase(), layers: [] };
        for (const part of m[2].split("|")) {
          const q = /^\s*(?:([\w -]+?)\s*:)?\s*(\S+\.(?:png|jpe?g|webp|gif|svg))\s*(-?\d+(?:\.\d+)?)?(?:\s+y\s*([+-]?\d+(?:\.\d+)?))?\s*$/i.exec(part);
          if (q) set.layers.push({ name: (q[1] || q[2]).trim(), file: q[2], depth: Number(q[3] ?? 500), ...(q[4] ? { y: Number(q[4]) } : {}) });
          else if (part.trim()) doc.errors.push({ line: src, msg: `SET layer "${part.trim()}" should look like  sky: sky.png 4000  (name: file depth)` });
        }
        doc.sets.push(set);
      } else if (k === "LIGHT") doc.light = v;
      else if (k === "MOTION") doc.motion = v.toLowerCase();
      else if (k === "MUSIC") { const m = /^(.+?)\s*(?:\s(\d+(?:\.\d+)?)%?)?$/.exec(v); doc.music = { file: m ? m[1].trim() : v, volume: m && m[2] ? Number(m[2]) / (Number(m[2]) > 1 ? 100 : 1) : 0.35 }; }
      return;
    }
    const sh = /^SHOT\b\s*(.*)$/i.exec(line);
    if (sh) {
      const parts = sh[1].split("|").map((q) => q.trim()).filter(Boolean);
      shot = { framing: "medium", on: [], move: "static", angle: "eye", trans: { kind: "cut", dur: 0 }, items: [], src };
      doc.shots.push(shot);
      parts.forEach((p, n) => {
        let m: RegExpExecArray | null;
        if (n === 0 && !/^(in|angle|side|amount)\s*:/i.test(p) && !/^\d/.test(p)) {
          const on = /^(.*?)\s+on\s+(.+)$/i.exec(p), fr = on ? on[1] : p;
          const f = framingOf(fr);
          if (f) shot!.framing = f; else doc.errors.push({ line: src, msg: `Unknown framing "${fr}" (wide, medium, close-up, extreme close-up, full, two-shot, over the shoulder, establishing)` });
          if (on) shot!.on = on[2].split(/,|\band\b|&/).map((q) => q.trim()).filter(Boolean);
        } else if ((m = /^(\d+(?:\.\d+)?)\s*s(?:ec(?:onds?)?)?$/i.exec(p))) shot!.dur = Number(m[1]);
        else if ((m = /^in\s*:\s*([a-z -]+?)\s*(\d+(?:\.\d+)?)?\s*s?$/i.exec(p))) { const k = TRANS[m[1].trim().toLowerCase()]; if (k) shot!.trans = { kind: k, dur: k === "cut" ? 0 : Number(m[2] || (k === "fade" ? 0.8 : k === "move" ? 0.35 : 0.4)) }; else doc.errors.push({ line: src, msg: `Unknown transition "${m[1]}"` }); }
        else if ((m = /^angle\s*:\s*(\w+)/i.exec(p))) shot!.angle = /low/i.test(m[1]) ? "low" : /high/i.test(m[1]) ? "high" : /dutch|tilt/i.test(m[1]) ? "dutch" : "eye";
        else if ((m = /^side\s*:\s*(-?\d+(?:\.\d+)?)/i.exec(p))) shot!.side = Number(m[1]);
        else if ((m = /^amount\s*:\s*(\d+(?:\.\d+)?)/i.exec(p))) shot!.amount = Number(m[1]);
        else if ((m = /^set\s*:\s*(.+)$/i.exec(p))) shot!.set = m[1].trim().toLowerCase();
        else if ((m = /^light\s*:\s*(.+)$/i.exec(p))) shot!.light = m[1].trim();
        else if ((m = /^path\s*:\s*([a-z -]+?)\s*(\d*\.?\d+)?$/i.exec(p))) { shot!.path = m[1].trim().toLowerCase().replace(/\s+/g, "-"); if (m[2]) shot!.pathAmount = Number(m[2]); }
        else if ((m = /^dof\s*:\s*f?\/?(\d+(?:\.\d+)?)$/i.exec(p))) shot!.dof = Number(m[1]);
        else if ((m = /^zoom\s*:\s*(\d+(?:\.\d+)?)x?$/i.exec(p))) shot!.zoom = Number(m[1]);
        else if (moveOf(p)) shot!.move = moveOf(p);
        else doc.errors.push({ line: src, msg: `Not understood in SHOT: "${p}"` });
      });
      return;
    }
    let m = /^(?:PAUSE|WAIT|BEAT)\s*(\d+(?:\.\d+)?)?\s*s?$/i.exec(line) || (/^\.{3,}\s*(\d+(?:\.\d+)?)?\s*s?$/.exec(line));
    if (m) { ensureShot(src).items.push({ kind: "pause", dur: Number(m[1] || 1), src }); return; }
    // [Bob: walk]  /  (Ann: sad)
    if ((m = /^[[(]\s*([^:\])]+?)\s*:\s*([^\])]+?)\s*[\])]$/.exec(line))) {
      const isEmo = line.startsWith("(");
      ensureShot(src).items.push({ kind: "action", who: m[1], ...(isEmo ? { emotion: m[2] } : { action: m[2] }), src });
      return;
    }
    // Bob (happy) [wave]: text      /      Bob [wave]
    m = /^([^\[(:]+?)\s*(?:\(([^)]*)\))?\s*(?:\[([^\]]*)\])?\s*(?:\(([^)]*)\))?\s*(?::\s*(.*))?$/.exec(line);
    if (m && (m[5] !== undefined || m[2] || m[3] || m[4])) {
      const who = m[1].trim(), emotion = (m[2] || m[4] || "").trim() || undefined, action = (m[3] || "").trim() || undefined, said = (m[5] || "").trim();
      const narr = NARRATOR.test(who);
      if (doc.cast.length && !narr && !names().includes(who.toLowerCase())) doc.errors.push({ line: src, msg: `"${who}" is not in the CAST` });
      const sp = splitCues(said);
      ensureShot(src).items.push(said ? { kind: "line", who: narr ? "Narrator" : who, emotion, action, text: sp.text, src, ...(sp.cues.length ? { cues: sp.cues } : {}) } : { kind: "action", who, emotion, action, src });
      return;
    }
    doc.errors.push({ line: src, msg: `Not understood: "${line.slice(0, 60)}"` });
  });
  // people who speak but were not cast: men / women alternating
  for (const s of doc.shots) for (const it of s.items) if (it.kind !== "pause" && !NARRATOR.test(it.who) && it.who !== "Narrator" && !names().includes(it.who.toLowerCase())) doc.cast.push({ name: it.who, type: doc.cast.length % 2 ? "woman" : "man", face: "kit" });
  return doc;
}
export const dialogue = (doc: StoryDoc) => doc.shots.flatMap((s) => s.items.filter((i): i is Extract<StoryItem, { kind: "line" }> => i.kind === "line"));

import { parseStory2 } from "./script2";
