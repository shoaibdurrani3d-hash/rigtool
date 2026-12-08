import { describe, expect, it } from "vitest";
import { parseAbr } from "../../src/core/abr";

// BR2b: .abr import - files written here in Photoshop's layout (v2: sampled brushes; v6: 8BIM samp + desc sections, raw + PackBits tips)
class W {
  b: number[] = [];
  u8(x: number) { this.b.push(x & 255); return this; }
  u16(x: number) { return this.u8(x >> 8).u8(x); }
  u32(x: number) { return this.u16((x >>> 16) & 0xffff).u16(x & 0xffff); }
  i32(x: number) { return this.u32(x >>> 0); }
  f64(x: number) { const d = new DataView(new ArrayBuffer(8)); d.setFloat64(0, x); for (let i = 0; i < 8; i++) this.u8(d.getUint8(i)); return this; }
  s4(s: string) { for (const c of s) this.u8(c.charCodeAt(0)); return this; }
  uni(s: string) { this.u32(s.length + 1); for (const c of s) this.u16(c.charCodeAt(0)); return this.u16(0); }
  key(k: string) { return k.length === 4 ? this.u32(0).s4(k) : this.u32(k.length).s4(k); }
  raw(a: number[]) { a.forEach((x) => this.u8(x)); return this; }
  buf() { return new Uint8Array(this.b).buffer; }
}
type V = ["TEXT", string] | ["UntF", string, number] | ["bool", boolean] | ["long", number] | ["Objc", string, [string, V][]] | ["VlLs", V[]];
function val(w: W, v: V) {
  w.s4(v[0]);
  if (v[0] === "TEXT") w.uni(v[1]); else if (v[0] === "UntF") w.s4(v[1]).f64(v[2]); else if (v[0] === "bool") w.u8(v[1] ? 1 : 0); else if (v[0] === "long") w.i32(v[1]);
  else if (v[0] === "Objc") desc(w, v[1], v[2]); else { w.u32(v[1].length); v[1].forEach((q) => val(w, q)); }
}
function desc(w: W, cls: string, items: [string, V][]) { w.uni("").key(cls).u32(items.length); for (const [k, v] of items) { w.key(k); val(w, v); } }
const tip = (n: number) => Array.from({ length: n * n }, (_, i) => ((i % n) + Math.floor(i / n)) % 2 ? 255 : 40);

describe(".abr import", () => {
  it("version 2: a sampled brush with its name, spacing and tip", () => {
    const w = new W().u16(2).u16(1), body = new W().u32(0).u16(30).uni("Grainy").u8(1).raw(new Array(8).fill(0)).i32(0).i32(0).i32(4).i32(6).u16(8).u8(0).raw(tip(4).concat(tip(4).slice(0, 8)));
    w.u16(2).u32(body.b.length).raw(body.b);
    const f = parseAbr(w.buf());
    expect(f.version).toBe(2); expect(f.brushes.length).toBe(1);
    const b = f.brushes[0]; expect(b.name).toBe("Grainy"); expect(b.tip!.w).toBe(6); expect(b.tip!.h).toBe(4); expect(b.r.spacing).toBeCloseTo(0.3);
  });
  it("version 6: sampled tips (raw + RLE) and the preset settings from the descriptor", () => {
    const uuid = "$11111111-2222-3333-4444-555555555555", uuid2 = "$aaaaaaaa-2222-3333-4444-555555555555";
    const item = (id: string, rleRows: boolean) => {
      const it = new W().u8(id.length).s4(id); while (it.b.length < 47) it.u8(0);
      it.i32(0).i32(0).i32(3).i32(3).u16(8).u8(rleRows ? 1 : 0);
      if (rleRows) { it.u16(2).u16(2).u16(2); for (let r = 0; r < 3; r++) it.u8(-2 & 255).u8(200); }      // each row: 3 x 200
      else it.raw([0, 128, 255, 0, 128, 255, 0, 128, 255]);
      const out = new W().u32(it.b.length).raw(it.b); while ((out.b.length - 4) % 4) out.u8(0); return out.b;
    };
    const samp = [...item(uuid, false), ...item(uuid2, true)];
    const d = new W().u32(16);
    desc(d, "null", [["Brsh", ["VlLs", [["Objc", "brushPreset", [
      ["Nm  ", ["TEXT", "Dry ink"]],
      ["Brsh", ["Objc", "sampledBrush", [["Dmtr", ["UntF", "#Pxl", 40]], ["Angl", ["UntF", "#Ang", 30]], ["Rndn", ["UntF", "#Prc", 80]], ["Spcn", ["UntF", "#Prc", 15]], ["sampledData", ["TEXT", uuid]]]]],
      ["useTipDynamics", ["bool", true]], ["szVr", ["Objc", "brVr", [["bVTy", ["long", 2]], ["fStp", ["long", 25]], ["jitter", ["UntF", "#Prc", 30]]]]], ["minimumDiameter", ["UntF", "#Prc", 10]],
      ["angleDynamics", ["Objc", "brVr", [["bVTy", ["long", 7]], ["jitter", ["UntF", "#Prc", 5]]]]],
      ["useScatter", ["bool", true]], ["Cnt ", ["long", 3]], ["bothAxes", ["bool", true]], ["scatterDynamics", ["Objc", "brVr", [["bVTy", ["long", 0]], ["jitter", ["UntF", "#Prc", 120]]]]],
      ["useColorDynamics", ["bool", true]], ["H   ", ["UntF", "#Prc", 20]], ["Wtdg", ["bool", true]],
    ]]]]]]);
    const w = new W().u16(6).u16(1).s4("8BIM").s4("samp").u32(samp.length).raw(samp).s4("8BIM").s4("desc").u32(d.b.length).raw(d.b);
    const f = parseAbr(w.buf());
    expect(f.warnings).toEqual([]); expect(f.brushes.length).toBe(2);
    const a = f.brushes[0]; expect(a.name).toBe("Dry ink"); expect(a.size).toBe(40); expect(Array.from(a.tip!.a)).toEqual([0, 128, 255, 0, 128, 255, 0, 128, 255]);
    expect(a.r.angle).toBe(30); expect(a.r.roundness).toBeCloseTo(0.8); expect(a.r.spacing).toBeCloseTo(0.15);
    expect(a.r.dyn).toMatchObject({ on: true, sizeC: "pressure", sizeJ: 0.3, minD: 0.1, angC: "direction" }); expect(a.r.fade).toBe(25);
    expect(a.r.scat).toMatchObject({ on: true, scatter: 1.2, count: 3, both: true }); expect(a.r.color).toMatchObject({ on: true, hueJ: 0.2 }); expect(a.r.wet).toBe(true);
    const b = f.brushes[1]; expect(b.name).toBe("Sampled tip 1"); expect(Array.from(b.tip!.a)).toEqual(new Array(9).fill(200));
  });
  it("rejects files that are not brushes", () => { expect(() => parseAbr(new W().u16(9).u16(0).buf())).toThrow(/version 9/); });
});
