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
export interface CastMember { name: string; type: string; face: "kit" | "legacy" | "none" }
export type StoryItem =
  | { kind: "line"; who: string; emotion?: string; action?: string; text: string; src: number }
  | { kind: "action"; who: string; emotion?: string; action?: string; src: number }
  | { kind: "pause"; dur: number; src: number };
export interface StoryShot { framing: string; on: string[]; dur?: number; move: string; angle: string; side?: number; amount?: number; trans: { kind: string; dur: number }; items: StoryItem[]; src: number }
export interface StoryDoc {
  title: string; size?: [number, number]; fps?: number; cast: CastMember[];
  background?: string; audio?: string; captions: string;
  shots: StoryShot[]; errors: { line: number; msg: string }[];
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
const TRANS: Record<string, string> = { cut: "cut", dissolve: "dissolve", "cross dissolve": "dissolve", mix: "dissolve", fade: "fade", "fade to black": "fade", wipe: "wipe", whip: "whip", "whip pan": "whip", zoom: "zoom" };
export const framingOf = (s: string) => FRAMING[s.trim().toLowerCase()];
export const moveOf = (s: string) => MOVE[s.trim().toLowerCase()];

export function parseScript(text: string): StoryDoc {
  const doc: StoryDoc = { title: "Story", cast: [], captions: "karaoke", shots: [], errors: [] };
  let shot: StoryShot | null = null;
  const ensureShot = (src: number) => { if (!shot) { shot = { framing: "wide", on: [], move: "static", angle: "eye", trans: { kind: "cut", dur: 0 }, items: [], src }; doc.shots.push(shot); } return shot; };
  const names = () => doc.cast.map((c) => c.name.toLowerCase());
  text.split(/\r?\n/).forEach((raw, i) => {
    const src = i + 1, line = raw.replace(/\s+#.*$/, "").trim();
    if (!line || line.startsWith("#") || line.startsWith("//")) return;
    const hdr = /^(TITLE|SIZE|FPS|CAST|BACKGROUND|BG|AUDIO|CAPTIONS)\s*:\s*(.*)$/i.exec(line);
    if (hdr) {
      const k = hdr[1].toUpperCase(), v = hdr[2].trim();
      if (k === "TITLE") doc.title = v;
      else if (k === "SIZE") { const m = /(\d+)\s*[x×]\s*(\d+)/.exec(v); if (m) doc.size = [Number(m[1]), Number(m[2])]; else if (/vertical|9:16|short/i.test(v)) doc.size = [1080, 1920]; else if (/square|1:1/i.test(v)) doc.size = [1080, 1080]; else doc.errors.push({ line: src, msg: "SIZE: write it like 1920x1080" }); }
      else if (k === "FPS") doc.fps = Math.max(1, Math.min(120, Number(v) || 30));
      else if (k === "CAST") for (const part of v.split(/[|;]/)) {
        const m = /^\s*([^=]+?)\s*=\s*([\w-]+)\s*(?:\(([^)]*)\))?\s*$/.exec(part);
        if (!m) { if (part.trim()) doc.errors.push({ line: src, msg: `CAST: "${part.trim()}" should look like  Bob = man (kit)` }); continue; }
        const f = (m[3] || "kit").toLowerCase();
        doc.cast.push({ name: m[1], type: m[2].toLowerCase(), face: /legacy|pack|old/.test(f) ? "legacy" : /none|no/.test(f) ? "none" : "kit" });
      }
      else if (k === "BACKGROUND" || k === "BG") doc.background = v;
      else if (k === "AUDIO") doc.audio = v;
      else if (k === "CAPTIONS") doc.captions = v.toLowerCase();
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
        else if ((m = /^in\s*:\s*([a-z -]+?)\s*(\d+(?:\.\d+)?)?\s*s?$/i.exec(p))) { const k = TRANS[m[1].trim().toLowerCase()]; if (k) shot!.trans = { kind: k, dur: k === "cut" ? 0 : Number(m[2] || (k === "fade" ? 0.8 : 0.4)) }; else doc.errors.push({ line: src, msg: `Unknown transition "${m[1]}"` }); }
        else if ((m = /^angle\s*:\s*(\w+)/i.exec(p))) shot!.angle = /low/i.test(m[1]) ? "low" : /high/i.test(m[1]) ? "high" : /dutch|tilt/i.test(m[1]) ? "dutch" : "eye";
        else if ((m = /^side\s*:\s*(-?\d+(?:\.\d+)?)/i.exec(p))) shot!.side = Number(m[1]);
        else if ((m = /^amount\s*:\s*(\d+(?:\.\d+)?)/i.exec(p))) shot!.amount = Number(m[1]);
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
      if (doc.cast.length && !names().includes(who.toLowerCase())) doc.errors.push({ line: src, msg: `"${who}" is not in the CAST` });
      ensureShot(src).items.push(said ? { kind: "line", who, emotion, action, text: said, src } : { kind: "action", who, emotion, action, src });
      return;
    }
    doc.errors.push({ line: src, msg: `Not understood: "${line.slice(0, 60)}"` });
  });
  // people who speak but were not cast: men / women alternating
  for (const s of doc.shots) for (const it of s.items) if (it.kind !== "pause" && !names().includes(it.who.toLowerCase())) doc.cast.push({ name: it.who, type: doc.cast.length % 2 ? "woman" : "man", face: "kit" });
  return doc;
}
export const dialogue = (doc: StoryDoc) => doc.shots.flatMap((s) => s.items.filter((i): i is Extract<StoryItem, { kind: "line" }> => i.kind === "line"));
