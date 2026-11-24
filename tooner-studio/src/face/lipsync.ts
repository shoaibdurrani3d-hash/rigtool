// Lip sync: Rhubarb Lip Sync timings (A-H, X) -> mouth keys, or automatic
// mouth shapes from the loudness of an audio layer.
import type { AudioLayer, FaceKey, FaceLayer } from "../engine/types";

export interface Cue { start: number; end: number; value: string }
// Rhubarb JSON ({mouthCues:[...]}) or its TSV output ("0.00\tX")
export function parseRhubarb(text: string): Cue[] {
  const s = text.trim();
  if (s.startsWith("{")) {
    const d = JSON.parse(s);
    if (!d.mouthCues) throw new Error("not a Rhubarb timing file (no mouthCues)");
    return d.mouthCues.map((c: Cue) => ({ start: Number(c.start), end: Number(c.end), value: String(c.value) }));
  }
  const rows = s.split(/\r?\n/).map((l) => l.trim().split(/\s+/)).filter((r) => r.length >= 2 && !isNaN(Number(r[0])));
  if (!rows.length) throw new Error("no timings found");
  return rows.map((r, i) => ({ start: Number(r[0]), end: i < rows.length - 1 ? Number(rows[i + 1][0]) : Number(r[0]) + 0.3, value: r[1] }));
}
// merge repeats and blips shorter than minSec (the neighbour covers them)
export function compact(cues: Cue[], minSec: number): { t: number; v: string }[] {
  const out: { t: number; v: string }[] = [];
  cues.forEach((c, i) => {
    if (out.length && c.value === out[out.length - 1].v) return;
    if (out.length && c.end - c.start < minSec && c.value !== "X" && i < cues.length - 1) return;
    out.push({ t: c.start, v: c.value });
  });
  return out;
}
// write the mouth keys (hard cuts, like the panel's hold keys)
export function applyCues(F: FaceLayer, cues: Cue[], t0: number, fps: number, minFrames = 2) {
  const seq = compact(cues, minFrames / fps);
  if (!seq.length) return 0;
  const a = t0 + seq[0].t, b = t0 + (cues[cues.length - 1]?.end ?? seq[seq.length - 1].t + 0.2);
  F.feat.mouth = F.feat.mouth.filter((k) => k.t < a - 1e-6 || k.t > b + 1e-6);
  for (const q of seq) F.feat.mouth.push({ t: t0 + q.t, v: "vis_" + q.v, style: 5, dur: 1, amt: 0, cyc: 0, ease: "hold" } as FaceKey);
  F.feat.mouth.sort((x, y) => x.t - y.t);
  return seq.length;
}
// automatic: loudness (waveform peaks, 50 per second) -> mouth openness, with
// rounded / closed shapes mixed in so it reads as speech
export function autoCues(A: AudioLayer, fps: number): Cue[] {
  const per = 50, step = Math.max(1, Math.round(per / Math.min(fps, 15)));
  const cues: Cue[] = [];
  const peak = Math.max(0.05, ...A.peaks);
  let flip = 0;
  for (let i = Math.floor(A.offset * per); i < Math.min(A.peaks.length, (A.offset + A.dur) * per); i += step) {
    let lv = 0;
    for (let j = i; j < i + step && j < A.peaks.length; j++) lv = Math.max(lv, A.peaks[j]);
    lv /= peak;
    let v = "X";
    if (lv > 0.08) {
      flip++;
      v = lv < 0.22 ? (flip % 3 === 0 ? "A" : "B") : lv < 0.45 ? (flip % 4 === 0 ? "F" : "C") : lv < 0.7 ? (flip % 3 === 0 ? "E" : "D") : "D";
    }
    const t = A.start + i / per - A.offset;
    cues.push({ start: t - A.start, end: t - A.start + step / per, value: v });
  }
  return cues;
}
// letters -> the closest viseme (A closed, B teeth, C open, D wide, E round, F oo, G f/v, H l)
export const LETTER_SHAPE: Record<string, string> = { A: "D", B: "A", C: "B", D: "B", E: "C", F: "G", G: "B", H: "C", I: "B", J: "B", K: "B", L: "H", M: "A", N: "B", O: "E", P: "A", Q: "F", R: "B", S: "B", T: "B", U: "F", V: "G", W: "F", X: "B", Y: "B", Z: "B", " ": "X" };
// typed text -> mouth keys (a quick way to sync a line of dialogue)
export function textCues(text: string, dur: number): Cue[] {
  const chars = text.toUpperCase().replace(/[^A-Z ]/g, "").split("");
  if (!chars.length) return [];
  const d = dur / chars.length;
  return chars.map((c, i) => ({ start: i * d, end: (i + 1) * d, value: LETTER_SHAPE[c] || "B" })).concat([{ start: dur, end: dur + 0.2, value: "X" }]);
}

// ---- the 8-mouth text lip sync (same timing engine as the face kit) on a legacy face
import { textToShapes, timeShapes, type LipTiming, type Shape } from "../facekit/lipsync";
import { newExpr } from "./ops";
export const SHAPE_VIS: Record<Shape, string> = { AEI: "vis_D", O: "vis_E", U: "vis_F", E: "vis_C", L: "vis_H", FV: "vis_G", MBP: "vis_A", CDK: "vis_B", REST: "vis_X" };
export const VIS_SHAPE: Record<string, Shape> = Object.fromEntries(Object.entries(SHAPE_VIS).map(([k, v]) => [v, k as Shape]));
export function applyLipSync8(F: FaceLayer, text: string, t0: number, fps: number, T: LipTiming, map: Partial<Record<Shape, string>> = {}): number {
  const cues = timeShapes(textToShapes(text), T, fps);
  if (!cues.length) return 0;
  const id = newExpr(F, "Lip sync: " + (text.length > 18 ? text.slice(0, 18) + "…" : text), t0);
  const end = t0 + cues[cues.length - 1].t + cues[cues.length - 1].frames / fps;
  const keep = F.feat.mouth.filter((k) => k.t < t0 - 1e-6 || k.t > end + 1e-6);
  const keys = cues.map((c) => ({ t: t0 + c.t, v: map[c.shape] || SHAPE_VIS[c.shape], style: T.blend > 0 ? 3 : 5, dur: Math.max(1, Math.min(T.blend, c.frames)), amt: 0, cyc: 0, src: id } as FaceKey));
  F.feat.mouth = [...keep, ...keys].sort((a, b) => a.t - b.t);
  return cues.length;
}
