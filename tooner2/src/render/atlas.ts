// Shelf packer for the texture atlas pages: rasterised shapes are packed into a few big GPU textures so the whole scene is drawn in a handful of draw calls.
export interface Slot { page: number; x: number; y: number; w: number; h: number }
interface Shelf { y: number; h: number; x: number }
export class Atlas {
  pages: { shelves: Shelf[]; used: number }[] = [];
  constructor(readonly size: number, readonly maxPages: number) {}
  // reserve w x h px (+1 px gutter); null when every page is full (the caller then clears and re-rasterises what is visible)
  alloc(w: number, h: number): Slot | null {
    const W = w + 2, H = h + 2;
    if (W > this.size || H > this.size) return null;
    for (let p = 0; p < this.maxPages; p++) { const r = this.allocIn(p, w, h); if (r) return r; }
    return null;
  }
  // the same on one page
  allocIn(p: number, w: number, h: number): Slot | null {
    const W = w + 2, H = h + 2, pg = this.pages[p] ?? (this.pages[p] = { shelves: [], used: 0 });
    for (const s of pg.shelves) if (H <= s.h && s.x + W <= this.size && s.h <= H * 1.5 + 8) { const r = { page: p, x: s.x + 1, y: s.y + 1, w, h }; s.x += W; return r; }
    if (pg.used + H <= this.size) { const s = { y: pg.used, h: H, x: W }; pg.shelves.push(s); pg.used += H; return { page: p, x: 1, y: s.y + 1, w, h }; }
    return null;
  }
  clear() { this.pages = []; }
  clearPage(p: number) { if (this.pages[p]) this.pages[p] = { shelves: [], used: 0 }; }
}
