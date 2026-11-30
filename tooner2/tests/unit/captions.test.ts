// Round 7 phase 7e: captions (script / SRT / VTT, lining up to speech, emphasis, styles, name cards) and emotion effects
import { describe, expect, it } from "vitest";
import { emptyScene } from "../../src/core/doc";
import { buildCaptions, captionsGroup, defaultCaptions, emphOf, pages, parseScript, parseSubtitles, screenFx, setCaptions, spaceEvenly, speechRegions, spread } from "../../src/core/captions";
import { audioEvents } from "../../src/core/audio";
import { tmOf } from "../../src/core/textmotion";
import type { Scene } from "../../src/core/types";

describe("words", () => {
  it("script: [emotion] lasts to the sentence end, *word* is always picked out", () => {
    const w = parseScript("Zeus had [angry] one rule. Gods can't fight *gods*!");
    expect(w.map((q) => q.w)).toEqual(["Zeus", "had", "one", "rule.", "Gods", "can't", "fight", "gods!"]);
    expect(w.map((q) => q.emo ?? "")).toEqual(["", "", "angry", "angry", "", "", "", ""]); expect(w[7].emph).toBe(true);
  });
  it("SRT and VTT cues give times", () => {
    const srt = "1\n00:00:01,000 --> 00:00:02,000\nHello there\n\n2\n00:00:03,500 --> 00:00:04,000\nKratos", vtt = "WEBVTT\n\n00:01.000 --> 00:02.000\n<b>Hello</b> there";
    const a = parseSubtitles(srt); expect(a.length).toBe(3); expect(a[0].t0).toBeCloseTo(1); expect(a[1].t1).toBeCloseTo(2); expect(a[2].t0).toBeCloseTo(3.5);
    expect(parseSubtitles(vtt).map((q) => q.w)).toEqual(["Hello", "there"]);
  });
  it("speech regions in a sound; words share only the speech time", () => {
    const sr = 8000, ch = new Float32Array(sr * 3); for (let i = 0; i < ch.length; i++) { const t = i / sr; ch[i] = (t > 0.5 && t < 1.2) || (t > 2 && t < 2.6) ? Math.sin(t * 2 * Math.PI * 200) * 0.5 : (Math.random() - 0.5) * 0.002; }
    const R = speechRegions(ch, sr); expect(R.length).toBe(2); expect(R[0].s).toBeCloseTo(0.5, 1); expect(R[1].e).toBeCloseTo(2.6, 1);
    const w = spread(parseScript("one two three. four five"), R); expect(w.every((q) => (q.t0 >= 0.49 && q.t1 <= 1.25) || (q.t0 >= 1.99 && q.t1 <= 2.65))).toBe(true);
    const e = spaceEvenly(parseScript("a b c"), 10); expect(e[0].t0).toBeCloseTo(10); expect(e[2].t1).toBeGreaterThan(e[0].t1);
  });
  it("names (capitals not at a sentence start, or in the list), numbers and dates are picked out", () => {
    const sp = { ...defaultCaptions(), words: parseScript("The gods met Kratos in 1986. Then March came, said Baldur") };
    const picked = sp.words.map((_, i) => emphOf(sp, i)); expect(picked).toEqual([false, false, false, true, false, true, false, true, false, false, true]);      // Kratos, 1986, March, Baldur
  });
});
describe("captions", () => {
  const sp = () => { const s = { ...defaultCaptions(), words: spaceEvenly(parseScript("Zeus had one rule. Gods can't fight gods! Kratos laughed."), 1) }; return s; };
  it("pages: sentence ends and word counts; punch keeps 1-3 words", () => {
    expect(pages(sp()).length).toBe(3); expect(pages({ ...sp(), style: "punch", maxWords: 2 }).every((p) => p.length <= 2)).toBe(true);
  });
  it("karaoke: each word lights up while it is said; punch: words pop in at their time; name cards", () => {
    const s = { ...sp(), names: [{ name: "Kratos", title: "a very angry man" }] }, b = buildCaptions(s, "c", 1920, 1080, 24);
    const first = tmOf(b.nodes[0])!; expect(first.anim.hi!.on.length).toBe(4); expect(first.anim.hi!.on[1][0]).toBeGreaterThan(first.anim.hi!.on[0][0]);
    expect(b.nodes.some((n) => n.name === "name card · Kratos")).toBe(true);
    const p = buildCaptions({ ...s, style: "punch", maxWords: 3 }, "c", 1920, 1080, 24), t = tmOf(p.nodes[0])!; expect(new Set(t.anim.times).size).toBeGreaterThan(1);
  });
  it("emotion tags: screen shake / zoom / flash right after the tagged words; their sound joins the mix", () => {
    let s: Scene = { ...emptyScene(), anim: { fps: 24, frames: 240, tracks: {} } };
    s = setCaptions(s, { words: spaceEvenly(parseScript("Calm words. [shocked] What was that?"), 1) }).scene;
    const g = captionsGroup(s)!; expect(g.depth).toBe(0);
    const t = (g.extra as { captions: { words: { w: string; t0: number }[] } }).captions.words[2].t0;
    expect(screenFx(s, t - 0.1).flash).toBeNull(); const f = screenFx(s, t + 0.05); expect(f.flash).not.toBeNull(); expect(f.zoom).toBeGreaterThan(1); expect(Math.abs(f.dx) + Math.abs(f.dy)).toBeGreaterThan(0);
    expect(audioEvents(s).some((e) => e.key === "sfx:impact" && Math.abs(e.t - t) < 0.01)).toBe(true);
  });
});
