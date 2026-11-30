// Round 7 phase 7d: synthesised effects, sound events (clips, Text Motion, cards), mixing, waveform peaks
import { describe, expect, it } from "vitest";
import { emptyScene, addNodes } from "../../src/core/doc";
import { SFX, synth } from "../../src/core/sfx";
import { audioEvents, mixEvents, peaks, sfxPCM, type AudioClip } from "../../src/core/audio";
import { makeTM, defaultTM, lookSpec } from "../../src/core/textmotion";
import { makeCard, defaultCard } from "../../src/core/cards";
import type { Scene } from "../../src/core/types";

const rms = (a: Float32Array, i0 = 0, i1 = a.length) => { let s = 0; for (let i = i0; i < i1; i++) s += a[i] * a[i]; return Math.sqrt(s / Math.max(1, i1 - i0)); };
describe("effects", () => {
  it("every effect is audible, finite, never clips, the same every time", () => {
    for (const q of SFX) { const a = synth(q.id); expect(a.every(Number.isFinite)).toBe(true); expect(rms(a)).toBeGreaterThan(0.01); expect(Math.max(...Array.from(a, Math.abs))).toBeLessThanOrEqual(0.951); expect(synth(q.id)[100]).toBe(a[100]); }
  });
});
describe("events + mix", () => {
  const clip = (p: Partial<AudioClip>): AudioClip => ({ id: "c" + Math.random(), name: "x", kind: "sfx", sfx: "pop", track: "sfx", at: 24, vol: 1, fadeIn: 0, fadeOut: 0, trim: 0, ...p });
  it("clips play at their frame; muted clips / tracks do not", () => {
    const s: Scene = { ...emptyScene(), anim: { fps: 24, frames: 96, tracks: {} }, audio: { clips: [clip({}), clip({ at: 48, mute: true }), clip({ at: 60, track: "music" })], mute: { music: true } } };
    const ev = audioEvents(s); expect(ev.length).toBe(1); expect(ev[0].t).toBe(1);
    const [L] = mixEvents(ev, sfxPCM, 0, 2); expect(rms(L, 0, 47000)).toBe(0); expect(rms(L, 48000, 52000)).toBeGreaterThan(0.01);
  });
  it("fade in / trim / length change the mix", () => {
    const ev = [{ t: 0, key: "sfx:whoosh", vol: 1, fadeIn: 0.3, fadeOut: 0, trim: 0 }], [a] = mixEvents(ev, sfxPCM, 0, 0.7), [b] = mixEvents([{ ...ev[0], fadeIn: 0 }], sfxPCM, 0, 0.7);
    expect(rms(a, 0, 4800)).toBeLessThan(rms(b, 0, 4800));
    const [c] = mixEvents([{ ...ev[0], fadeIn: 0, len: 0.1 }], sfxPCM, 0, 0.7); expect(rms(c, 6000, 30000)).toBe(0);
  });
  it("Text Motion sounds (one per letter) and card sounds (in + each item) join the list", () => {
    const sp = lookSpec({ ...defaultTM(), text: "ABC" }, "typewriter"); sp.anim.at = 10; sp.anim.stagger = 2;
    const { group, kids } = makeTM(sp, 0, 0); let s: Scene = addNodes({ ...emptyScene(), anim: { fps: 24, frames: 96, tracks: {} } }, [group]); s = { ...s, nodes: { ...s.nodes, ...Object.fromEntries(kids.map((k) => [k.id, k])) } };
    let ev = audioEvents(s); expect(ev.length).toBe(3); expect(ev.map((e) => Math.round(e.t * 24))).toEqual([10, 12, 14]); expect(ev[0].key).toBe("sfx:type");
    const cd = makeCard(defaultCard("checklist"), 0, 0); s = addNodes(s, [cd.group]); s = { ...s, nodes: { ...s.nodes, ...Object.fromEntries(cd.nodes.map((n) => [n.id, n])) } };
    ev = audioEvents(s); expect(ev.filter((e) => e.key === "sfx:scribble").length).toBe(3); expect(ev.some((e) => e.key === "sfx:paper")).toBe(true);
  });
  it("peaks for waveforms", () => { const p = peaks(sfxPCM("sfx:ding")!, 20); expect(p.length).toBe(20); expect(p[0]).toBeGreaterThan(p[19]); });
});
