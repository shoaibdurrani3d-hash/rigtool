import { describe, expect, it } from "vitest";
import { align, applyTimings, parseTimings, speechRuns, envelope, syllables, timeFromText, tokens, type AlignLine } from "../src/story/align";

// fake speech: every syllable is a 0.17 s voiced burst; words have small gaps, punctuation and line ends longer pauses
function speak(lines: AlignLine[], rate = 16000, seed = 3) {
  let r = seed; const rnd = () => { r = (r * 16807) % 2147483647; return r / 2147483647; };
  const parts: { t0: number; t1: number; w: string; line: number }[] = [];
  let t = 0.4;
  const segs: [number, number][] = [];
  const T = tokens(lines);
  for (const k of T) {
    const n = syllables(k.w), t0 = t;
    for (let s = 0; s < n; s++) { segs.push([t, t + 0.15 + rnd() * 0.05]); t += 0.17 + rnd() * 0.05; }
    parts.push({ t0, t1: t, w: k.w, line: k.line });
    t += k.brk === 3 ? 0.7 + rnd() * 0.3 : k.brk === 2 ? 0.45 : k.brk === 1 ? 0.28 : rnd() < 0.4 ? 0.09 : 0.02;
  }
  const x = new Float32Array(Math.ceil((t + 0.5) * rate));
  for (let i = 0; i < x.length; i++) x[i] = (rnd() - 0.5) * 0.004;
  for (const [a, b] of segs) for (let i = Math.floor(a * rate); i < Math.min(x.length, b * rate); i++) { const u = (i / rate - a) / (b - a); x[i] += Math.sin(i * 0.09) * 0.3 * Math.sin(Math.PI * u); }
  return { x, rate, truth: parts };
}
const LINES: AlignLine[] = [
  { who: "Bob", text: "Hello there! How are you doing today?" },
  { who: "Ann", text: "Oh, hi Bob. I lost my ticket, again." },
  { who: "Bob", text: "Wait, the roller coaster ticket? That is terrible news." },
  { who: "Ann", text: "Yes. Help me find it, please." }
];
describe("word timing (forced alignment)", () => {
  it("syllables and tokens", () => {
    expect(syllables("hello")).toBe(2); expect(syllables("coaster")).toBe(2); expect(syllables("terrible")).toBe(3); expect(syllables("I")).toBe(1);
    const T = tokens(LINES);
    expect(T.length).toBe(30);
    expect(T[1].brk).toBe(2); expect(T[6].brk).toBe(3); expect(T[7].brk).toBe(1);
  });
  it("finds speech runs", () => {
    const { x, rate } = speak(LINES);
    const runs = speechRuns(envelope(x, rate));
    expect(runs.length).toBeGreaterThan(8);
    expect(runs[0][0] * 0.01).toBeGreaterThan(0.3); expect(runs[0][0] * 0.01).toBeLessThan(0.5);
  });
  it("lines and words land where they are said", () => {
    const { x, rate, truth } = speak(LINES);
    const R = align(LINES, x, rate);
    expect(R.words.length).toBe(truth.length);
    for (let i = 0; i < LINES.length; i++) {
      const tl = truth.filter((w) => w.line === i);
      expect(Math.abs(R.lines[i].t0 - tl[0].t0), "line " + i + " start").toBeLessThan(0.12);
      expect(Math.abs(R.lines[i].t1 - tl[tl.length - 1].t1), "line " + i + " end").toBeLessThan(0.2);
    }
    const err = R.words.map((w, i) => Math.abs(w.t0 - truth[i].t0)).sort((a, b) => a - b);
    expect(err[Math.floor(err.length / 2)], "median word error").toBeLessThan(0.12);
    expect(err[Math.floor(err.length * 0.9)], "90% word error").toBeLessThan(0.3);
    for (let i = 1; i < R.words.length; i++) expect(R.words[i].t0).toBeGreaterThanOrEqual(R.words[i - 1].t0);
  });
  it("text-only timing and imported timings", () => {
    const R = timeFromText(LINES, 1);
    expect(R.words[0].t0).toBe(1); expect(R.lines[3].t1).toBeGreaterThan(R.lines[2].t1);
    const tm = parseTimings("0.5 0.9 Hello\n0.9 1.2 there\n1.5 1.7 How");
    expect(tm.length).toBe(3);
    const A = applyTimings([{ text: "Hello there! How" }], tm);
    expect(A.words.map((w) => w.t0)).toEqual([0.5, 0.9, 1.5]);
    expect(parseTimings("1\n00:00:01,000 --> 00:00:02,000\nHi you\n").length).toBe(2);
    expect(parseTimings('[{"word":"hi","start":0.1,"end":0.3}]')[0].t1).toBe(0.3);
  });
});

// real speech (espeak-ng, word by word, so the true times are known): the words land within ~0.2 s
import fs from "node:fs";
describe("word timing on recorded speech", () => {
  it("the fixture voice", () => {
    const buf = fs.readFileSync(new URL("./fixtures/voice.wav", import.meta.url)), rate = buf.readUInt32LE(24), n = (buf.length - 44) / 2, x = new Float32Array(n);
    for (let i = 0; i < n; i++) x[i] = buf.readInt16LE(44 + i * 2) / 32768;
    const T = JSON.parse(fs.readFileSync(new URL("./fixtures/voice-truth.json", import.meta.url), "utf8"));
    const R = align(T.lines.map((t: string) => ({ text: t })), x, rate);
    const err = R.words.map((w, i) => Math.abs(w.t0 - T.truth[i].t0)).sort((a, b) => a - b);
    expect(err[Math.floor(err.length / 2)]).toBeLessThan(0.08);
    expect(err[err.length - 1]).toBeLessThan(0.3);
    R.lines.forEach((L, i) => { const tl = T.truth.filter((w: { line: number }) => w.line === i); expect(Math.abs(L.t0 - tl[0].t0)).toBeLessThan(0.05); });
  });
});
