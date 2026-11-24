// Word timing from the audio and the known script (Phase 9) - local "forced alignment" without any
// model: the audio is split into speech and pauses (energy, 10 ms frames); the script's word gaps,
// commas, full stops and line ends are matched to the pauses in order (dynamic programming, so a
// long pause pulls in the nearest sentence or line break); then the words between two matched pauses
// share the speech time between them by their syllables. It is not phoneme-exact, but it lands words
// and lines where the speech is; every word time can be fixed by hand or imported.
export interface AlignLine { text: string; who?: string }
export interface AlignWord { w: string; line: number; t0: number; t1: number }
export interface AlignResult { words: AlignWord[]; lines: { t0: number; t1: number }[]; speech: [number, number][] }

const HOP = 0.01;
export function syllables(word: string): number {
  const w = word.toLowerCase().replace(/[^a-z]/g, "");
  if (!w) return /\d/.test(word) ? Math.max(1, word.replace(/\D/g, "").length) : 1;
  let n = (w.match(/[aeiouy]+/g) || []).length;
  if (w.length > 2 && w.endsWith("e") && !/[^aeiouy]le$/.test(w) && n > 1) n--;
  return Math.max(1, n);
}
interface Tok { w: string; line: number; weight: number; brk: number }   // brk after the word: 0 word, 1 comma, 2 sentence, 3 line
export function tokens(lines: AlignLine[]): Tok[] {
  const out: Tok[] = [];
  lines.forEach((L, li) => {
    const ws = L.text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w));
    ws.forEach((w, i) => {
      const last = i === ws.length - 1;
      out.push({ w: w.replace(/^[^\p{L}\p{N}']+|[^\p{L}\p{N}']+$/gu, ""), line: li, weight: syllables(w) + 0.35, brk: last ? 3 : /[.!?…]["')\]]*$/.test(w) ? 2 : /[,;:—–-]["')\]]*$/.test(w) ? 1 : 0 });
    });
  });
  return out;
}
// energy envelope in dB, one value per 10 ms
export function envelope(x: Float32Array, rate: number): Float32Array {
  const hop = Math.max(1, Math.round(rate * HOP)), win = hop * 2.5, n = Math.max(1, Math.floor(x.length / hop));
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, Math.round(i * hop + hop / 2 - win / 2)), b = Math.min(x.length, Math.round(a + win));
    let s = 0; for (let j = a; j < b; j++) s += x[j] * x[j];
    out[i] = 10 * Math.log10(s / Math.max(1, b - a) + 1e-12);
  }
  return out;
}
const pct = (a: Float32Array, q: number) => { const s = Array.from(a).sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.max(0, Math.floor(q * (s.length - 1))))]; };
// speech runs [start, end) in frames
export function speechRuns(db: Float32Array): [number, number][] {
  if (!db.length) return [];
  const floor = pct(db, 0.1), peak = pct(db, 0.97), thr = floor + Math.max(8, 0.3 * (peak - floor));
  const on = Array.from(db, (v) => v > thr);
  // short dips (stops, plosives) stay speech; tiny blips are noise
  const runs: [number, number][] = [];
  let i = 0;
  while (i < on.length) { if (!on[i]) { i++; continue; } let j = i; while (j < on.length && on[j]) j++; runs.push([i, j]); i = j; }
  const merged: [number, number][] = [];
  for (const r of runs) { const L = merged[merged.length - 1]; if (L && r[0] - L[1] < 7) L[1] = r[1]; else merged.push([r[0], r[1]]); }
  return merged.filter((r) => r[1] - r[0] >= 5);
}
// script timing without audio: syllables and pauses at an even speaking rate
export function timeFromText(lines: AlignLine[], start = 0, rate = 1): AlignResult {
  const T = tokens(lines), words: AlignWord[] = [];
  let t = start;
  for (const k of T) {
    const d = (0.07 + 0.16 * syllables(k.w)) / rate;
    words.push({ w: k.w, line: k.line, t0: t, t1: t + d }); t += d;
    t += (k.brk === 3 ? 0.55 : k.brk === 2 ? 0.4 : k.brk === 1 ? 0.22 : 0.04) / rate;
  }
  return { words, lines: lineSpans(lines.length, words), speech: [] };
}
function lineSpans(n: number, words: AlignWord[]) {
  const out: { t0: number; t1: number }[] = [];
  for (let i = 0; i < n; i++) { const ws = words.filter((w) => w.line === i); out.push(ws.length ? { t0: ws[0].t0, t1: ws[ws.length - 1].t1 } : { t0: 0, t1: 0 }); }
  return out;
}
export function align(lines: AlignLine[], samples: Float32Array, rate: number): AlignResult {
  const T = tokens(lines);
  if (!T.length) return { words: [], lines: lines.map(() => ({ t0: 0, t1: 0 })), speech: [] };
  const db = envelope(samples, rate), runs = speechRuns(db);
  if (!runs.length) return timeFromText(lines);
  const speech: [number, number][] = runs.map((r) => [r[0] * HOP, r[1] * HOP]);
  // speech time <-> real time
  const cum: number[] = [0];
  for (const r of runs) cum.push(cum[cum.length - 1] + (r[1] - r[0]));
  const S = cum[cum.length - 1];
  const realAt = (sf: number) => { let k = 0; while (k < runs.length - 1 && cum[k + 1] < sf) k++; return (runs[k][0] + Math.min(runs[k][1] - runs[k][0], sf - cum[k])) * HOP; };
  // pauses between speech runs
  const gaps = runs.slice(1).map((r, i) => ({ a: runs[i][1] * HOP, b: r[0] * HOP, sf: cum[i + 1] }));
  // expected position of each word gap (speech time, by weight)
  const W = T.reduce((v, k) => v + k.weight, 0);
  const exp: number[] = [];
  { let acc = 0; for (const k of T) { acc += k.weight; exp.push((acc / W) * S); } }
  const B = T.length - 1, G = gaps.length;                  // the last word has no gap after it
  // DP: boundaries (word gaps, in order) vs pauses (in order): match, skip a boundary, skip a pause
  const INF = 1e18, dp = new Float64Array((B + 1) * (G + 1)).fill(INF), from = new Int8Array((B + 1) * (G + 1));
  const at = (i: number, j: number) => i * (G + 1) + j;
  dp[at(0, 0)] = 0;
  const skipB = (i: number) => [0.05, 0.9, 1.8, 3][T[i].brk];
  const skipG = (j: number) => Math.min(4, (gaps[j].b - gaps[j].a) / 0.12);
  const match = (i: number, j: number) => {
    const len = gaps[j].b - gaps[j].a, dt = Math.abs(exp[i] - gaps[j].sf) * HOP;
    return dt / 0.45 - (0.4 + 0.6 * T[i].brk) * Math.min(1, len / 0.25);
  };
  for (let i = 0; i <= B; i++) for (let j = 0; j <= G; j++) {
    const c = dp[at(i, j)];
    if (c >= INF) continue;
    if (i < B && j < G) { const v = c + match(i, j); if (v < dp[at(i + 1, j + 1)]) { dp[at(i + 1, j + 1)] = v; from[at(i + 1, j + 1)] = 1; } }
    if (i < B) { const v = c + skipB(i); if (v < dp[at(i + 1, j)]) { dp[at(i + 1, j)] = v; from[at(i + 1, j)] = 2; } }
    if (j < G) { const v = c + skipG(j); if (v < dp[at(i, j + 1)]) { dp[at(i, j + 1)] = v; from[at(i, j + 1)] = 3; } }
  }
  const anchor = new Array<number>(B).fill(-1);
  for (let i = B, j = G; i > 0 || j > 0;) { const f = from[at(i, j)]; if (f === 1) { anchor[i - 1] = j - 1; i--; j--; } else if (f === 2) i--; else j--; }
  // words between matched pauses share that stretch of speech by weight
  const words: AlignWord[] = new Array(T.length);
  let i0 = 0, sf0 = 0;
  for (let i = 0; i <= B; i++) {
    const end = i === B || anchor[i] >= 0;
    if (!end) continue;
    const sf1 = i === B ? S : gaps[anchor[i]].sf;
    const chunk = T.slice(i0, i + 1), cw = chunk.reduce((v, k) => v + k.weight, 0) || 1;
    let acc = 0;
    chunk.forEach((k, n) => {
      const a = sf0 + ((sf1 - sf0) * acc) / cw; acc += k.weight;
      const b = sf0 + ((sf1 - sf0) * acc) / cw;
      words[i0 + n] = { w: k.w, line: k.line, t0: realAt(a + 1e-6), t1: realAt(b) };
    });
    i0 = i + 1; sf0 = sf1;
  }
  return { words, lines: lineSpans(lines.length, words), speech };
}
// word timings typed or exported elsewhere: "start end word" lines, SRT/VTT cues, or JSON
// ([{word|text|w, start|t0, end|t1}] or {words: [...]}) - matched to the script's words in order
export function parseTimings(text: string): { w: string; t0: number; t1: number }[] {
  const s = text.trim();
  if (s.startsWith("[") || s.startsWith("{")) {
    const d = JSON.parse(s), arr = Array.isArray(d) ? d : d.words || d.segments?.flatMap((g: { words?: unknown[] }) => g.words || []) || [];
    return arr.map((q: Record<string, unknown>) => ({ w: String(q.word ?? q.text ?? q.w ?? "").trim(), t0: Number(q.start ?? q.t0), t1: Number(q.end ?? q.t1) })).filter((q: { t0: number }) => !isNaN(q.t0));
  }
  const ts = (x: string) => { const m = /(?:(\d+):)?(\d+):(\d+)[.,](\d+)/.exec(x); return m ? (Number(m[1] || 0) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number("0." + m[4])) : Number(x); };
  if (/-->/.test(s)) {
    const out: { w: string; t0: number; t1: number }[] = [];
    for (const blk of s.split(/\r?\n\r?\n/)) {
      const ls = blk.split(/\r?\n/), k = ls.findIndex((l) => l.includes("-->"));
      if (k < 0) continue;
      const [a, b] = ls[k].split("-->").map((q) => ts(q.trim())), txt = ls.slice(k + 1).join(" ").trim(), ws = txt.split(/\s+/).filter(Boolean);
      ws.forEach((w, i) => out.push({ w, t0: a + ((b - a) * i) / ws.length, t1: a + ((b - a) * (i + 1)) / ws.length }));
    }
    return out;
  }
  return s.split(/\r?\n/).map((l) => l.trim().split(/\s+/)).filter((r) => r.length >= 3 && !isNaN(Number(r[0]))).map((r) => ({ t0: Number(r[0]), t1: Number(r[1]), w: r.slice(2).join(" ") }));
}
// imported timings -> the script's words (in order; extra / missing words are skipped)
export function applyTimings(lines: AlignLine[], tm: { w: string; t0: number; t1: number }[]): AlignResult {
  const T = tokens(lines), norm = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  const words: AlignWord[] = [];
  let j = 0;
  for (const k of T) {
    let hit = -1;
    for (let q = j; q < Math.min(tm.length, j + 6); q++) if (norm(tm[q].w) === norm(k.w)) { hit = q; break; }
    if (hit < 0) hit = Math.min(j, tm.length - 1);
    const m = tm[hit] || { t0: words.length ? words[words.length - 1].t1 : 0, t1: (words.length ? words[words.length - 1].t1 : 0) + 0.3 };
    words.push({ w: k.w, line: k.line, t0: m.t0, t1: m.t1 });
    j = hit + 1;
  }
  return { words, lines: lineSpans(lines.length, words), speech: [] };
}
