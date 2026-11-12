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

import { parseScript, dialogue } from "../src/story/script";
import { findAction, lipCues } from "../src/story/build";
import { applyShots, newShot, shotState } from "../src/engine/shots";
import { transitionAt } from "../src/engine/transitions";
import { cueWords } from "../src/engine/captions";
import { newProject, newCharacter } from "../src/engine/project";
import { cameraStateAt } from "../src/engine/camera";

const SCRIPT = `TITLE: Test
SIZE: vertical
CAST: Bob = man (kit) | Ann = woman (legacy)
CAPTIONS: bold
# a note
SHOT wide | dolly-in
Bob (happy) [wave]: Hello there!
SHOT close-up on Ann | 3s | in: dissolve 0.5 | angle: low
Ann (sad): Oh no.
[Bob: walk]
(Ann: angry)
PAUSE 1.5
SHOT two-shot on Bob and Ann | orbit left | in: whip
Bob: Bye.
Zed: Who am I?
SHOT sideways
`;
describe("story script", () => {
  it("reads the header, shots and lines", () => {
    const d = parseScript(SCRIPT);
    expect(d.title).toBe("Test"); expect(d.size).toEqual([1080, 1920]); expect(d.captions).toBe("bold");
    expect(d.cast.slice(0, 2)).toMatchObject([{ name: "Bob", type: "man", face: "kit" }, { name: "Ann", type: "woman", face: "legacy" }]);
    expect(d.shots.length).toBe(4);
    expect(d.shots[0]).toMatchObject({ framing: "wide", move: "dolly-in" });
    expect(d.shots[1]).toMatchObject({ framing: "close", on: ["Ann"], dur: 3, angle: "low", trans: { kind: "dissolve", dur: 0.5 } });
    expect(d.shots[2]).toMatchObject({ framing: "two", on: ["Bob", "Ann"], move: "orbit-left", trans: { kind: "whip", dur: 0.4 } });
    expect(d.shots[0].items[0]).toMatchObject({ kind: "line", who: "Bob", emotion: "happy", action: "wave", text: "Hello there!" });
    expect(d.shots[1].items.map((i) => i.kind)).toEqual(["line", "action", "action", "pause"]);
    expect(dialogue(d).length).toBe(4);
    expect(d.errors.map((e) => e.msg).join("|")).toMatch(/Zed.*not in the CAST/);
    expect(d.errors.map((e) => e.msg).join("|")).toMatch(/Unknown framing "sideways"/);
    expect(d.cast.some((c) => c.name === "Zed")).toBe(true);           // added so the line still plays
  });
  it("actions and mouth shapes", () => {
    expect(findAction("wave")).toEqual({ kind: "anim", ref: "wave" });
    expect(findAction("scratch head")?.ref).toBe("scratch");
    expect(findAction("salute")?.kind).toBeTruthy();
    expect(findAction("zzzz")).toBeNull();
    const c = lipCues([{ w: "Bob", line: 0, t0: 1, t1: 1.3 }, { w: "ok", line: 0, t0: 2, t1: 2.2 }]);
    expect(c[0]).toEqual({ t: 1, shape: "MBP" });
    expect(c.some((q) => q.shape === "REST" && Math.abs(q.t - 1.3) < 1e-6)).toBe(true);
  });
});
describe("shots, transitions, captions", () => {
  it("framings get closer, moves move, cuts hold", () => {
    const p = newProject(); const a = newCharacter(p, "man"); p.layers.push(a); const b = newCharacter(p, "woman"); p.layers.push(b);
    const wide = newShot(p, 0, 2, { framing: "wide" }), close = newShot(p, 2, 4, { framing: "close", targets: [b.id], move: "dolly-in", in: { kind: "dissolve", dur: 0.4 } });
    expect(shotState(p, close, 0).dist).toBeLessThan(shotState(p, wide, 0).dist * 0.4);
    expect(shotState(p, close, 1).dist).toBeLessThan(shotState(p, close, 0).dist);
    expect(Math.abs(shotState(p, close, 0).tx - b.x[0].v)).toBeLessThan(1);
    p.shots = [wide, close]; applyShots(p);
    expect(cameraStateAt(p.camera, 1.99).dist).toBeCloseTo(shotState(p, wide, 1).dist, 0);
    expect(cameraStateAt(p.camera, 2.0).dist).toBeCloseTo(shotState(p, close, 0).dist, 0);       // a cut: no blend between shots
    expect(transitionAt(p.shots, 1.7)).toBeNull();
    const tr = transitionAt(p.shots, 2.1)!;
    expect(tr.kind).toBe("dissolve"); expect(tr.T).toBe(2); expect(tr.u).toBeCloseTo(0.75);
    expect(cueWords({ id: "c", t0: 0, t1: 2, text: "one two" }).map((w) => w.t0)).toEqual([0, 1]);
  });
});

import { splitCues } from "../src/story/script";
describe("story script additions (narrator, word cues, props, sets, light, music, punch-in)", () => {
  it("word cues fire on the next word", () => {
    const r = splitCues("{Rusty: hold wallet} and it {wallet: play} cost him {Rusty: flat} everything.");
    expect(r.text).toBe("and it cost him everything.");
    expect(r.cues).toEqual([{ at: 0, who: "Rusty", what: "hold wallet" }, { at: 2, who: "wallet", what: "play" }, { at: 4, who: "Rusty", what: "flat" }]);
  });
  it("reads narrator lines, PROP, SFX, SET, LIGHT, MUSIC and shot options", () => {
    const d = parseScript(`CAST: Rusty = man (kit)
PROP: wallet = art/wallet-open_13x1.png
SFX: whoosh = sfx/whoosh.wav
MUSIC: theme.mp3 30%
LIGHT: Noon
SET: park = sky: sky.png 4000 | deck: deck.png 60
SHOT full on Rusty | set: park | light: Sunset
NARRATOR: He was the first {Rusty: grin} to go upside down,
SHOT medium on Rusty | in: punch
VO: and it cost him {sfx: whoosh} everything.`);
    expect(d.errors).toEqual([]);
    expect(d.cast.map((c) => c.name)).toEqual(["Rusty"]);            // the narrator is not cast
    expect(d.props).toEqual([{ name: "wallet", file: "art/wallet-open_13x1.png" }]);
    expect(d.sfx[0].name).toBe("whoosh"); expect(d.music).toEqual({ file: "theme.mp3", volume: 0.3 }); expect(d.light).toBe("Noon");
    expect(d.sets[0]).toEqual({ name: "park", layers: [{ name: "sky", file: "sky.png", depth: 4000 }, { name: "deck", file: "deck.png", depth: 60 }] });
    expect(d.shots[0]).toMatchObject({ set: "park", light: "Sunset" });
    expect(d.shots[1].trans).toEqual({ kind: "move", dur: 0.35 });
    const lines = dialogue(d);
    expect(lines[0]).toMatchObject({ who: "Narrator", text: "He was the first to go upside down," });
    expect(lines[0].cues).toEqual([{ at: 4, who: "Rusty", what: "grin" }]);
    expect(lines[1]).toMatchObject({ who: "Narrator", text: "and it cost him everything." });
  });
  it("a punch-in glides the camera into the next framing (no cut)", () => {
    const p = newProject(); const a = newCharacter(p, "man"); p.layers.push(a);
    p.shots = [newShot(p, 0, 3, { framing: "full" }), newShot(p, 3, 5, { framing: "close", in: { kind: "move", dur: 0.4 } })];
    applyShots(p);
    const d0 = cameraStateAt(p.camera, 2.9).dist, d1 = cameraStateAt(p.camera, 3.2).dist, d2 = cameraStateAt(p.camera, 3.5).dist;
    expect(d1).toBeLessThan(d0); expect(d1).toBeGreaterThan(d2);       // on its way in at 3.2 s, arrived by 3.5 s
    expect(transitionAt(p.shots, 3.1)).toBeNull();
  });
});
