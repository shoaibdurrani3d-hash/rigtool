// Text -> mouth animation with 8 mouth shapes (plus rest), and timing you control:
// how many frames each shape holds, overall speed, pauses between words and at
// punctuation, how long the blend between shapes takes, or fit to a length.
import type { FaceKitLayer, FKPart, FKPoseKey } from "../engine/types";

export const SHAPES = ["AEI", "O", "U", "E", "L", "FV", "MBP", "CDK", "REST"] as const;
export type Shape = (typeof SHAPES)[number];
export const SHAPE_LABEL: Record<Shape, string> = { AEI: "A E I", O: "O", U: "U W Q OO", E: "E EE", L: "L TH", FV: "F V", MBP: "M B P", CDK: "C D G K N S T X Y Z CH J SH R", REST: "Rest" };
// frames each shape stays on screen (at 1x speed, 24-30 fps feel)
export const DEFAULT_HOLD: Record<Shape, number> = { AEI: 4, O: 4, U: 4, E: 4, L: 3, FV: 3, MBP: 3, CDK: 3, REST: 4 };
const ALIASES: Record<Shape, string[]> = {
  AEI: ["AEI", "AI", "A", "AE", "AH"], O: ["O", "OH"], U: ["U", "UW", "WQ", "QW", "OO", "W", "UWQ", "UWQOO"], E: ["E", "EE", "EEE"], L: ["L", "LTH", "TH"],
  FV: ["FV", "F", "V"], MBP: ["MBP", "BMP", "M", "PBM"], CDK: ["CDK", "ETC", "CONS", "CDGKNSTXYZ", "CDKNSTXYZ", "CHJSH", "CDGKNSTXYZCHJSHR", "CDGK"], REST: ["REST", "NEUTRAL", "IDLE", "CLOSED", "NORMAL"]
};
// which of the mouth's poses plays each shape (by name), unless the user set it
export function mouthMap(L: FaceKitLayer, mouth: FKPart): Record<Shape, string> {
  const norm = (s: string) => s.toUpperCase().replace(/[^A-Z]/g, "");
  const out = {} as Record<Shape, string>;
  for (const sh of SHAPES) {
    const user = L.mouthMap?.[sh];
    if (user && mouth.poses.includes(user)) { out[sh] = user; continue; }
    const hit = mouth.poses.find((p) => ALIASES[sh].includes(norm(p)));
    out[sh] = hit || (sh === "REST" ? mouth.rest : sh === "MBP" ? mouth.rest : mouth.rest);
  }
  return out;
}

export interface LipTiming { hold: Record<Shape, number>; speed: number; wordGap: number; comma: number; stop: number; blend: number; fitSeconds?: number }
export const DEFAULT_TIMING: LipTiming = { hold: { ...DEFAULT_HOLD }, speed: 1, wordGap: 2, comma: 6, stop: 10, blend: 2 };

// letters -> shapes (digraphs first, silent final e, double letters merge)
export function textToShapes(text: string): { shape: Shape; word: number; pause?: "word" | "comma" | "stop" }[] {
  const out: { shape: Shape; word: number; pause?: "word" | "comma" | "stop" }[] = [];
  const words = text.toLowerCase().split(/(\s+|[,;:]|[.!?]+)/).filter((w) => w && w.trim() !== "" || /[,;:.!?]/.test(w));
  let wi = 0;
  for (const w of words) {
    if (/^[,;:]$/.test(w)) { out.push({ shape: "REST", word: wi, pause: "comma" }); continue; }
    if (/^[.!?]+$/.test(w)) { out.push({ shape: "REST", word: wi, pause: "stop" }); continue; }
    const s = w.replace(/[^a-z']/g, "");
    if (!s) continue;
    if (out.length && !out[out.length - 1].pause) out.push({ shape: "REST", word: wi, pause: "word" });
    wi++;
    for (let i = 0; i < s.length; i++) {
      const two = s.slice(i, i + 2), c = s[i];
      let sh: Shape | null = null, skip = 0;
      if (two === "th") { sh = "L"; skip = 1; }
      else if (two === "sh" || two === "ch") { sh = "CDK"; skip = 1; }
      else if (two === "oo" || (two === "ou" && (s[i + 2] === "l" || i + 2 >= s.length))) { sh = "U"; skip = 1; }
      else if (two === "ee" || two === "ea" || two === "ie") { sh = "E"; skip = 1; }
      else if (two === "ph") { sh = "FV"; skip = 1; }
      else if (two === "wh" || two === "qu") { sh = "U"; skip = 1; }
      else if (two === "ow" || two === "ou" || two === "oa") { sh = "O"; skip = 1; }
      else if (two === "ck" || two === "ng") { sh = "CDK"; skip = 1; }
      else if (c === "e" && i === s.length - 1 && s.length > 2) sh = null;                 // silent final e
      else if ("ai".includes(c)) sh = "AEI";
      else if (c === "e") sh = "E";
      else if (c === "o") sh = "O";
      else if (c === "u") sh = "U";
      else if (c === "y") sh = i === s.length - 1 ? "E" : "CDK";
      else if ("wq".includes(c)) sh = "U";
      else if ("bmp".includes(c)) sh = "MBP";
      else if ("fv".includes(c)) sh = "FV";
      else if (c === "l") sh = "L";
      else if ("cdgknstxzjrh".includes(c)) sh = "CDK";
      i += skip;
      if (!sh) continue;
      const prev = out[out.length - 1];
      if (prev && prev.shape === sh && !prev.pause) continue;                          // the same shape held
      out.push({ shape: sh, word: wi });
    }
  }
  if (!out.length || out[out.length - 1].pause !== "stop") out.push({ shape: "REST", word: wi, pause: "stop" });
  return out;
}

export interface Cue { t: number; shape: Shape; frames: number }
export function timeShapes(seq: ReturnType<typeof textToShapes>, T: LipTiming, fps: number): Cue[] {
  const cues: Cue[] = [];
  let f = 0;
  for (const s of seq) {
    const frames = s.pause === "word" ? T.wordGap : s.pause === "comma" ? T.comma : s.pause === "stop" ? T.stop : T.hold[s.shape];
    if (frames <= 0) continue;
    const n = Math.max(1, Math.round(frames / Math.max(0.1, T.speed)));
    cues.push({ t: f / fps, shape: s.shape, frames: n });
    f += n;
  }
  if (T.fitSeconds && f > 0) { const k = (T.fitSeconds * fps) / f; for (const c of cues) { c.t *= k; c.frames = Math.max(1, Math.round(c.frames * k)); } }
  return cues;
}
// write the mouth pose keys (one removable "Lip sync" block)
export function applyLipSync(L: FaceKitLayer, text: string, t0: number, fps: number, T: LipTiming): { cues: Cue[]; id: string } {
  const mouth = L.parts.find((p) => p.kind === "mouth");
  if (!mouth) throw new Error("this face has no mouth");
  const map = mouthMap(L, mouth), cues = timeShapes(textToShapes(text), T, fps);
  const id = "lip" + Date.now().toString(36);
  const end = t0 + (cues.length ? cues[cues.length - 1].t + cues[cues.length - 1].frames / fps : 0);
  const keep = (L.poseKeys[mouth.id] || []).filter((k) => k.t < t0 - 1e-6 || k.t > end + 1e-6);
  const keys: FKPoseKey[] = cues.map((c) => ({ t: t0 + c.t, v: map[c.shape], ease: "smooth", frames: Math.min(T.blend, c.frames), src: id }));
  L.poseKeys[mouth.id] = [...keep, ...keys].sort((a, b) => a.t - b.t);
  L.exprs = [...(L.exprs || []), { id, name: "Lip sync: " + (text.length > 18 ? text.slice(0, 18) + "…" : text), t: t0 }];
  return { cues, id };
}
