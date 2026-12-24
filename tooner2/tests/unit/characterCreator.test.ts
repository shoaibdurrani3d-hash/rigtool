import { describe, expect, it } from "vitest";
import { CC_LOCKS, CC_SECTIONS, CC_SLIDERS, KEY_VIEWS, PRESETS, START_BODIES, drawView, getVal, loadBody, lookAlike, presetRange, randomBody, rng, saveBody, setVal, type PresetId } from "../../src/core/bodyCreator";

const IDS = Object.keys(PRESETS) as PresetId[];
const bad = (s: string) => /NaN|undefined|Infinity/.test(s);

describe("Character Creator C2 window logic", () => {
  it("every slider path exists on every preset and every section has sliders", () => {
    for (const id of IDS) for (const s of CC_SLIDERS) expect(getVal(PRESETS[id], s.k), `${id} ${s.k}`).not.toBeUndefined();
    for (const sec of CC_SECTIONS.slice(1)) expect(CC_SLIDERS.some((s) => s.sec === sec), sec).toBe(true);
  });
  it("🎲 Random stays inside the preset's ranges and keeps the body mode", () => {
    for (const id of IDS) for (let seed = 1; seed < 40; seed++) {
      const P = randomBody(id, rng(seed));
      expect(P.mode).toBe(PRESETS[id].mode);
      for (const s of CC_SLIDERS) if (s.t === "r") {
        const [a, b] = presetRange(id, s), v = Number(getVal(P, s.k));
        expect(v, `${id} ${s.k}`).toBeGreaterThanOrEqual(a - 1e-9); expect(v, `${id} ${s.k}`).toBeLessThanOrEqual(b + 1e-9);
      }
      expect(bad(drawView(P, 45).svg)).toBe(false);
    }
  });
  it("🎲 on one section changes only that section", () => {
    const P = randomBody("stylised", rng(7), "Hands");
    for (const s of CC_SLIDERS) if (s.sec !== "Hands") expect(getVal(P, s.k)).toEqual(getVal(PRESETS.stylised, s.k));
  });
  it("👪 look-alikes keep the locked sections and change the others", () => {
    const base = PRESETS.tvflat, locks = new Set(["Proportions", "Top"]);
    let changed = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const V = lookAlike(base, locks, seed, 0.6);
      for (const s of CC_SLIDERS) if (locks.has(s.sec)) expect(getVal(V, s.k), s.k).toEqual(getVal(base, s.k));
      if (getVal(V, "arm.len") !== getVal(base, "arm.len")) changed++;
      expect(lookAlike(base, locks, seed, 0.6)).toEqual(V);          // same seed = same variant
    }
    expect(changed).toBeGreaterThan(8);
    const all = lookAlike(base, new Set(CC_LOCKS), 3);
    for (const s of CC_SLIDERS) expect(getVal(all, s.k)).toEqual(getVal(base, s.k));
  });
  it("💾 Save / 📂 Open round trip; bad values are refused", () => {
    for (const st of START_BODIES) expect(loadBody(saveBody(st.p))).toEqual(st.p);
    const P = setVal(setVal(structuredClone(PRESETS.retro), "arm.w.2", 4.5), "hand.fingers", "5");
    const Q = loadBody(saveBody(P));
    expect(Q.arm.w[2]).toBe(4.5); expect(Q.hand.fingers).toBe(5);
    const R = loadBody(JSON.stringify({ body: { preset: "retro", H: "tall", top: { col: "red; x" }, shape: { type: "cube" }, extra: 1 } }));
    expect(R.H).toBe(PRESETS.retro.H); expect(R.top.col).toBe(PRESETS.retro.top.col); expect(R.shape.type).toBe("ball"); expect((R as unknown as { extra?: number }).extra).toBeUndefined();
    expect(() => loadBody("null")).toThrow();
  });
  it("start bodies (3 presets + 9 variants) draw in all 5 views with no NaN", () => {
    expect(START_BODIES.length).toBe(12);
    for (const st of START_BODIES) for (const v of [...KEY_VIEWS, 270]) expect(bad(drawView(st.p, v).svg), `${st.n} ${v}`).toBe(false);
  });
});
