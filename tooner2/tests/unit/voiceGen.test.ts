// F9: a WAV writer, trimming a recording's quiet ends, lips from the text timed to the sound, the built-in voice (sound + exact lips)
import { describe, expect, it } from "vitest";
import { bytesToDataUrl, encodeWav, speakBuiltIn, speechRuns, textTimedVisemes, textUnits, trimSilence } from "../../src/core/voiceGen";

const tone = (sec: number, sr: number, on: boolean) => Float32Array.from({ length: Math.round(sec * sr) }, (_, i) => (on ? 0.5 * Math.sin((i / sr) * 2 * Math.PI * 220) : 0));
const join = (...a: Float32Array[]) => { const o = new Float32Array(a.reduce((n, q) => n + q.length, 0)); let k = 0; for (const q of a) { o.set(q, k); k += q.length; } return o; };

describe("F9 voice: record + text to speech", () => {
  it("WAV: a 44-byte header, 16-bit mono samples, a data URL", () => {
    const w = encodeWav(Float32Array.from([0, 0.5, -1, 1]), 22050), v = new DataView(w.buffer);
    expect(w.length).toBe(44 + 8); expect(String.fromCharCode(...w.subarray(0, 4))).toBe("RIFF"); expect(v.getUint32(24, true)).toBe(22050); expect(v.getInt16(48, true)).toBe(-32768);
    expect(bytesToDataUrl(w).startsWith("data:audio/wav;base64,UklGR")).toBe(true);
  });
  it("a recording's quiet start and end are trimmed (a little kept)", () => {
    const sr = 16000, x = join(tone(1, sr, false), tone(0.5, sr, true), tone(1, sr, false)), y = trimSilence(x, sr, 0.1);
    expect(y.length / sr).toBeGreaterThan(0.6); expect(y.length / sr).toBeLessThan(0.8);
  });
  it("lips from the text: each phrase on its own speech run, quiet = None", () => {
    const sr = 16000, fps = 24, x = join(tone(0.2, sr, false), tone(0.5, sr, true), tone(0.4, sr, false), tone(0.5, sr, true), tone(0.2, sr, false));
    expect(speechRuns(x, sr, fps).length).toBe(2);
    const v = textTimedVisemes("Hello, moon", x, sr, fps);
    expect(v.slice(0, 4).every((q) => q === "None")).toBe(true); expect(v[Math.round(0.45 * fps)]).not.toBe("None");
    expect(v[Math.round(0.9 * fps)]).toBe("None"); const second = v.slice(Math.round(1.12 * fps), Math.round(1.6 * fps)); expect(second).toContain("BMP"); expect(second).toContain("U");
  });
  it("the built-in voice: real sound, and the mouth shapes it says (one per frame)", () => {
    const r = speakBuiltIn("Mom, go!", 24, { pitch: 120 });
    const dur = r.samples.length / r.sr; expect(dur).toBeGreaterThan(0.5); expect(r.visemes.length).toBe(Math.ceil(dur * 24));
    let e = 0; for (const s of r.samples) e += s * s; expect(Math.sqrt(e / r.samples.length)).toBeGreaterThan(0.05);
    expect(r.visemes).toContain("BMP"); expect(r.visemes).toContain("O"); expect(r.visemes[0]).toBe("None");
    expect(textUnits("cake").map((u) => u.vis)).toEqual(["CDGKNRSTXYZ", "AEI", "CDGKNRSTXYZ"]);      // a silent final e
    expect(speakBuiltIn("Go go go go", 24, { rate: 1.5 }).samples.length).toBeLessThan(speakBuiltIn("Go go go go", 24).samples.length);
  });
});
