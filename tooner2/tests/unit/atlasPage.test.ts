// the texture sheets of the drawing engine: a page tidied in place takes its live pictures back, close together (renderer.ts tidy)
import { describe, expect, it } from "vitest";
import { Atlas, type Slot } from "../../src/render/atlas";
describe("atlas pages", () => {
  it("allocIn stays on its page; the pictures kept of a full page fit back and leave room", () => {
    const A = new Atlas(512, 2), all: Slot[] = []; for (let i = 0; ; i++) { const s = A.allocIn(0, 20 + (i * 7) % 60, 18 + (i * 13) % 50); if (!s) break; expect(s.page).toBe(0); all.push(s); }
    expect(all.length).toBeGreaterThan(30); const keep = all.filter((_, i) => i % 5 === 0).sort((a, b) => b.h - a.h); A.clearPage(0);
    const back = keep.map((q) => A.allocIn(0, q.w, q.h)); expect(back.every(Boolean)).toBe(true); expect(A.pages[0].used).toBeLessThan(512 * 0.45);
    for (let i = 0; i < back.length; i++) for (let j = 0; j < i; j++) { const a = back[i]!, b = back[j]!; expect(a.x + a.w < b.x || b.x + b.w < a.x || a.y + a.h < b.y || b.y + b.h < a.y).toBe(true); }
  });
});
