// Captions (Phase 9): subtitles from the script and its word timings. Styles: plain subtitles,
// karaoke (the word being said lights up and pops), one big word at a time, bold shorts style.
// Drawn on top of everything, fixed to the frame (the camera does not move them).
import type { CaptionLayer, Project } from "./types";

export interface CaptionWord { w: string; t0: number; t1: number }
export interface CaptionCue { id: string; t0: number; t1: number; text: string; who?: string; words?: CaptionWord[] }
export interface CaptionStyle {
  preset: "subtitle" | "karaoke" | "pop" | "bold";
  font: string; size: number;            // px for a 1080-high frame (scales with the project)
  color: string; highlight: string; outline: string; outlineWidth: number;
  box: string;                           // background box colour ("" = none)
  y: number;                             // 0 top … 1 bottom (centre of the text)
  maxWords: number;                      // karaoke / bold: words shown at once
  upper: boolean; speaker: boolean;      // CAPITALS; "Bob: " before the line
}
export const CAPTION_PRESETS: Record<CaptionStyle["preset"], Partial<CaptionStyle>> = {
  subtitle: { font: "Segoe UI, Arial, sans-serif", size: 44, color: "#ffffff", highlight: "#ffffff", outline: "#000000", outlineWidth: 6, box: "", y: 0.88, maxWords: 99, upper: false },
  karaoke: { font: "Arial Black, Segoe UI Black, Arial, sans-serif", size: 64, color: "#ffffff", highlight: "#ffd23d", outline: "#000000", outlineWidth: 10, box: "", y: 0.72, maxWords: 4, upper: true },
  pop: { font: "Arial Black, Segoe UI Black, Arial, sans-serif", size: 110, color: "#ffffff", highlight: "#ffffff", outline: "#000000", outlineWidth: 14, box: "", y: 0.6, maxWords: 1, upper: true },
  bold: { font: "Arial Black, Segoe UI Black, Arial, sans-serif", size: 72, color: "#ffffff", highlight: "#7cf2ff", outline: "#000000", outlineWidth: 12, box: "", y: 0.7, maxWords: 3, upper: true }
};
export function newCaptionStyle(preset: CaptionStyle["preset"] = "karaoke"): CaptionStyle {
  return { preset, font: "Arial", size: 60, color: "#fff", highlight: "#ffd23d", outline: "#000", outlineWidth: 8, box: "", y: 0.8, maxWords: 4, upper: false, speaker: false, ...CAPTION_PRESETS[preset] } as CaptionStyle;
}
// spread words over a cue when it has no word timings (by length)
export function cueWords(c: CaptionCue): CaptionWord[] {
  if (c.words?.length) return c.words;
  const ws = c.text.split(/\s+/).filter(Boolean), tot = ws.reduce((v, w) => v + w.length + 1, 0) || 1;
  let acc = 0;
  return ws.map((w) => { const a = c.t0 + ((c.t1 - c.t0) * acc) / tot; acc += w.length + 1; return { w, t0: a, t1: c.t0 + ((c.t1 - c.t0) * acc) / tot }; });
}
const pop = (x: number) => { const u = Math.max(0, Math.min(1, x)); return u >= 1 ? 1 : 1 + 0.25 * Math.sin(u * Math.PI) * (1 - u) + (u < 0.3 ? (u / 0.3 - 1) * 0.15 : 0); };
function wrap(ctx: CanvasRenderingContext2D, words: string[], max: number): string[][] {
  const lines: string[][] = [[]];
  for (const w of words) {
    const cur = lines[lines.length - 1], test = [...cur, w].join(" ");
    if (cur.length && ctx.measureText(test).width > max) lines.push([w]); else cur.push(w);
  }
  return lines;
}
export function drawCaptions(ctx: CanvasRenderingContext2D, p: Project, t: number) {
  for (const L of p.layers) if (L.kind === "caption" && L.visible) drawCaptionLayer(ctx, p, L, t);
}
function drawCaptionLayer(ctx: CanvasRenderingContext2D, p: Project, L: CaptionLayer, t: number) {
  const c = L.cues.find((q) => t >= q.t0 && t < q.t1);
  if (!c) return;
  const S = L.style, k = Math.min(p.width, p.height) / 1080, W = p.width;
  let size = S.size * k;
  ctx.save();
  ctx.font = `${S.preset === "subtitle" ? 600 : 900} ${size}px ${S.font}`;
  ctx.textAlign = "left"; ctx.textBaseline = "middle"; ctx.lineJoin = "round";
  const txt = (s: string) => (S.upper ? s.toUpperCase() : s);
  const words = cueWords(c);
  let shown: CaptionWord[] = words, cur = -1;
  for (let i = 0; i < words.length; i++) if (t >= words[i].t0) cur = i;
  if (S.preset !== "subtitle") {
    const n = Math.max(1, S.maxWords), g = Math.max(0, Math.floor(Math.max(0, cur) / n));
    shown = words.slice(g * n, g * n + n);
    if (S.preset === "pop" && cur < 0) shown = [];
  }
  // one long word must still fit: shrink the type to the frame width
  if (S.preset !== "subtitle") { const widest = Math.max(1, ...shown.map((w) => ctx.measureText(txt(w.w)).width)); if (widest > W * 0.86) { size *= (W * 0.86) / widest; ctx.font = `900 ${size}px ${S.font}`; } }
  const lead = S.speaker && c.who ? txt(c.who) + ": " : "";
  const lines = wrap(ctx, shown.map((w) => txt(w.w)), W * 0.84);
  if (lead && lines.length) lines[0].unshift(lead.trim());
  const lh = size * 1.18, y0 = p.height * (p.width > p.height && S.y > 0.6 && S.y < 0.86 ? 0.86 : S.y) - ((lines.length - 1) * lh) / 2;   // wide frames: low, under the action
  let wi = 0;
  lines.forEach((ln, li) => {
    const sp = Math.max(ctx.measureText(" ").width, size * 0.28 + S.outlineWidth * k * 0.5), widths = ln.map((w) => ctx.measureText(w).width), total = widths.reduce((a, b) => a + b, 0) + sp * (ln.length - 1);
    let x = (W - total) / 2;
    const y = y0 + li * lh;
    if (S.box) { ctx.fillStyle = S.box; const pad = size * 0.25; ctx.fillRect(x - pad, y - lh / 2, total + pad * 2, lh); }
    ln.forEach((w, j) => {
      const isLead = lead && li === 0 && j === 0;
      const word = isLead ? null : shown[wi++];
      const on = !!word && S.preset !== "subtitle" && words.indexOf(word) === cur;
      const said = !!word && t >= word.t0;
      const sc = on ? pop((t - word!.t0) / 0.14) * (S.preset === "pop" ? 1 : 1.12) : 1;
      ctx.save();
      ctx.translate(x + widths[j] / 2, y); ctx.scale(sc, sc); ctx.translate(-widths[j] / 2, 0);
      if (S.outlineWidth > 0) { ctx.strokeStyle = S.outline; ctx.lineWidth = S.outlineWidth * k; ctx.strokeText(w, 0, 0); }
      ctx.fillStyle = on ? S.highlight : S.preset === "karaoke" && !said ? S.color : isLead ? S.highlight : S.color;
      ctx.globalAlpha = S.preset === "karaoke" && !said ? 0.75 : 1;
      ctx.fillText(w, 0, 0);
      ctx.restore();
      x += widths[j] + sp;
    });
  });
  ctx.restore();
}
