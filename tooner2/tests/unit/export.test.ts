// A6 export helpers: zip writer, frame count / timing, output size
import { describe, expect, it } from "vitest";
import { crc32, zip } from "../../src/core/zip";
import { frameCount, frameName, outSize, srcFrame } from "../../src/render/exporter";
import { emptyScene } from "../../src/core/doc";

describe("export", () => {
  it("crc32 matches the standard check value", () => { expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926); });
  it("zip: local headers, central directory and end record", async () => {
    const b = new Uint8Array(await zip([{ name: "a.png", data: new Uint8Array([1, 2, 3]) }, { name: "b.png", data: new Uint8Array([4]) }]).arrayBuffer());
    const dv = new DataView(b.buffer);
    expect(dv.getUint32(0, true)).toBe(0x04034b50);
    const e = b.length - 22; expect(dv.getUint32(e, true)).toBe(0x06054b50); expect(dv.getUint16(e + 10, true)).toBe(2);
    const cd = dv.getUint32(e + 16, true); expect(dv.getUint32(cd, true)).toBe(0x02014b50);
    expect(b.length).toBe(30 + 5 + 3 + 30 + 5 + 1 + (46 + 5) * 2 + 22);
  });
  it("frame count and source frames follow the export frame rate", () => {
    expect(frameCount({ from: 0, to: 24, fps: 24, scale: 1, format: "png" }, 24)).toBe(25);
    expect(frameCount({ from: 0, to: 24, fps: 12, scale: 1, format: "png" }, 24)).toBe(13);
    expect(srcFrame(3, 10, 24, 12)).toBe(16);
    expect(frameName(0)).toBe("frame_0001.png");
  });
  it("output size is even (video encoders need it)", () => {
    const s = { ...emptyScene(), frame: { w: 1001, h: 333, bg: "#000" } };
    const o = outSize(s, 0.5); expect(o.w % 2).toBe(0); expect(o.h % 2).toBe(0); expect(outSize(emptyScene(), 1)).toEqual({ w: 1920, h: 1080 });
  });
});
