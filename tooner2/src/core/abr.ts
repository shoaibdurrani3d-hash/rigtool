// BR2b (TOONER2_FEATURE_PLAN.md "BR plan", owner: "yes abr"): Photoshop .abr brush files. Version 1 / 2 (computed + sampled brushes) and
// version 6 / 7 / 10 (8BIM sections: "samp" = the sampled tips, "desc" = an action descriptor with the presets and their settings).
// Pure: returns each brush's name, its tip (8-bit alpha, any size) and the settings mapped onto our DabRecipe; the UI turns the tip into a
// picture tip (<= 128 px PNG). Patterns ("patt") are not read: a preset's texture becomes one of our grains.
import { COLOR0, DUAL0, DYN0, SCAT0, TEX0, XFER0, type Ctl, type DabRecipe, type TexMode } from "./brushEngine";

export interface AbrTip { w: number; h: number; a: Uint8Array }      // alpha 0..255, row by row
export interface AbrBrush { name: string; size: number; tip?: AbrTip; computed?: boolean; r: Partial<DabRecipe> }
export interface AbrFile { version: number; brushes: AbrBrush[]; warnings: string[] }

class R {
  p = 0;
  constructor(readonly v: DataView) {}
  get left() { return this.v.byteLength - this.p; }
  u8() { return this.v.getUint8(this.p++); }
  u16() { const x = this.v.getUint16(this.p); this.p += 2; return x; }
  i16() { const x = this.v.getInt16(this.p); this.p += 2; return x; }
  u32() { const x = this.v.getUint32(this.p); this.p += 4; return x; }
  i32() { const x = this.v.getInt32(this.p); this.p += 4; return x; }
  f64() { const x = this.v.getFloat64(this.p); this.p += 8; return x; }
  str4() { let s = ""; for (let i = 0; i < 4; i++) s += String.fromCharCode(this.u8()); return s; }
  bytes(n: number) { const b = new Uint8Array(this.v.buffer, this.v.byteOffset + this.p, n); this.p += n; return b; }
  uni() { const n = this.u32(); let s = ""; for (let i = 0; i < n; i++) { const c = this.u16(); if (c) s += String.fromCharCode(c); } return s; }      // UTF-16 BE, may end with a 0
  pascal() { const n = this.u8(); let s = ""; for (let i = 0; i < n; i++) s += String.fromCharCode(this.u8()); return s; }
  key() { const n = this.u32(); if (n === 0) return this.str4(); let s = ""; for (let i = 0; i < n; i++) s += String.fromCharCode(this.u8()); return s; }
}

// PackBits rows (sampled tips): first the byte count of each row, then the rows
function rle(r: R, w: number, h: number, bpp: number): Uint8Array {
  const counts: number[] = []; for (let i = 0; i < h; i++) counts.push(r.u16());
  const rowBytes = w * bpp, out = new Uint8Array(rowBytes * h);
  for (let y = 0; y < h; y++) {
    const end = r.p + counts[y]; let o = y * rowBytes;
    while (r.p < end && o < (y + 1) * rowBytes) {
      const n = r.v.getInt8(r.p++);
      if (n >= 0) { for (let i = 0; i <= n && o < (y + 1) * rowBytes; i++) out[o++] = r.u8(); }
      else if (n > -128) { const b = r.u8(); for (let i = 0; i < 1 - n && o < (y + 1) * rowBytes; i++) out[o++] = b; }
    }
    r.p = end;
  }
  return out;
}
// a sampled tip's pixels (8 or 16 bit gray = coverage), raw or RLE
function tipData(r: R, top: number, left: number, bottom: number, right: number, depth: number, compr: number): AbrTip {
  const w = right - left, h = bottom - top, bpp = depth >> 3;
  if (w <= 0 || h <= 0 || w > 10000 || h > 10000) throw new Error("bad tip size " + w + " x " + h);
  const raw = compr ? rle(r, w, h, bpp) : r.bytes(w * h * bpp).slice();
  if (bpp === 1) return { w, h, a: raw };
  const a = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) a[i] = raw[i * 2];      // 16 bit: the high byte
  return { w, h, a };
}

// ---- version 1 / 2 ----
function parseV12(r: R, version: number, out: AbrFile) {
  const count = r.u16();
  for (let i = 0; i < count && r.left > 6; i++) {
    const type = r.u16(), size = r.u32(), end = r.p + size;
    try {
      if (type === 1) {      // computed
        r.u32(); const spacing = r.u16(), diameter = r.u16(), roundness = r.u16(), angle = r.u16(), hardness = r.u16();
        out.brushes.push({ name: "Computed " + (i + 1), size: diameter, computed: true, r: { tip: "round", spacing: spacing / 100, roundness: roundness / 100, angle, hardness: hardness / 100 } });
      } else if (type === 2) {      // sampled
        r.u32(); const spacing = r.u16(); let name = "Sampled " + (i + 1);
        if (version === 2) { const nm = r.uni(); if (nm) name = nm; }
        r.u8(); r.p += 8;      // antialias + the short bounds; then the long bounds (as GIMP reads them)
        const top = r.i32(), left = r.i32(), bottom = r.i32(), right = r.i32();
        const depth = r.u16(), compr = r.u8(), tip = tipData(r, top, left, bottom, right, depth, compr);
        out.brushes.push({ name, size: Math.max(tip.w, tip.h), tip, r: { spacing: Math.max(0.01, spacing / 100) } });
      }
    } catch (e) { out.warnings.push(`brush ${i + 1}: ${(e as Error).message}`); }
    r.p = end;
  }
}

// ---- version 6+ : the 8BIM sections ----
type Desc = { [k: string]: unknown; _class?: string };
function value(r: R, type: string): unknown {
  switch (type) {
    case "Objc": case "GlbO": return descriptor(r);
    case "VlLs": { const n = r.u32(), a: unknown[] = []; for (let i = 0; i < n; i++) a.push(value(r, r.str4())); return a; }
    case "doub": return r.f64();
    case "UntF": { const unit = r.str4(), v = r.f64(); return { unit, v }; }
    case "UnFl": { const unit = r.str4(), n = r.u32(), a: number[] = []; for (let i = 0; i < n; i++) a.push(r.f64()); return { unit, v: a[0] ?? 0 }; }
    case "TEXT": return r.uni();
    case "enum": { const t = r.key(), e = r.key(); return { type: t, e }; }
    case "long": return r.i32();
    case "comp": { const hi = r.i32(), lo = r.u32(); return hi * 4294967296 + lo; }
    case "bool": return !!r.u8();
    case "type": case "GlbC": { const nm = r.uni(), c = r.key(); return { name: nm, c }; }
    case "tdta": case "alis": case "Pth ": { const n = r.u32(); r.p += n; return null; }
    case "obj ": { const n = r.u32(); for (let i = 0; i < n; i++) refItem(r, r.str4()); return null; }
    default: throw new Error("descriptor type " + JSON.stringify(type));
  }
}
function refItem(r: R, t: string) {
  if (t === "prop") { r.uni(); r.key(); r.key(); } else if (t === "Clss") { r.uni(); r.key(); } else if (t === "Enmr") { r.uni(); r.key(); r.key(); r.key(); }
  else if (t === "rele") { r.uni(); r.key(); r.u32(); } else if (t === "Idnt" || t === "indx") r.u32(); else if (t === "name") { r.uni(); r.key(); r.uni(); }
  else throw new Error("reference type " + t);
}
export function descriptor(r: R): Desc {
  r.uni(); const cls = r.key(), n = r.u32(), d: Desc = { _class: cls };
  for (let i = 0; i < n; i++) { const k = r.key(), t = r.str4(); d[k] = value(r, t); }
  return d;
}
const num = (v: unknown, d = 0): number => (typeof v === "number" ? v : v && typeof v === "object" && "v" in (v as object) ? Number((v as { v: number }).v) : d);
const pct = (v: unknown, d = 0) => num(v, d * 100) / 100;
const CTLS: Ctl[] = ["off", "fade", "pressure", "tilt", "wheel", "rotation", "initial", "direction"];
const ctl = (o: unknown): Ctl => CTLS[num((o as Desc | undefined)?.bVTy, 0)] ?? "off";
const jit = (o: unknown) => pct((o as Desc | undefined)?.jitter, 0);
const MODES: Record<string, TexMode> = { Mltp: "multiply", Sbtr: "subtract", Drkn: "darken", Ovrl: "overlay", CDdg: "colorDodge", CBrn: "colorBurn", linearBurn: "linearBurn", hardMix: "hardMix", linearHeight: "linearHeight", height: "height" };
// one preset descriptor -> our recipe (keys as Photoshop writes them; anything missing keeps our default)
export function presetToRecipe(p: Desc): { name: string; size: number; uuid?: string; r: Partial<DabRecipe> } {
  const b = (p.Brsh ?? {}) as Desc, r: Partial<DabRecipe> = {};
  const size = num(b.Dmtr, 30);
  r.hardness = pct(b.Hrdn, 1); r.angle = num(b.Angl, 0); r.roundness = Math.max(0.01, pct(b.Rndn, 1)); r.spacing = Math.max(0.01, pct(b.Spcn, 0.25));
  if (b.flipX) r.flipX = true; if (b.flipY) r.flipY = true;
  if (b._class === "computedBrush") r.tip = "round";
  if (p.useTipDynamics) r.dyn = { ...DYN0, on: true, sizeJ: jit(p.szVr), sizeC: ctl(p.szVr), minD: pct(p.minimumDiameter, 0), tiltScale: pct(p.tiltScale, 0), angJ: jit(p.angleDynamics), angC: ctl(p.angleDynamics), roundJ: jit(p.roundnessDynamics), roundC: ctl(p.roundnessDynamics), minRound: pct(p.minimumRoundness, 0.25) || 0.25, flipXJ: !!p.flipX, flipYJ: !!p.flipY };
  else r.dyn = { ...DYN0, on: false };
  const fade = num((p.szVr as Desc | undefined)?.fStp, 0); if (fade) r.fade = fade;
  if (p.useScatter) r.scat = { ...SCAT0, on: true, scatter: jit(p.scatterDynamics), both: !!p.bothAxes, scatC: ctl(p.scatterDynamics), count: Math.max(1, num(p["Cnt "], 1)), countJ: jit(p.countDynamics), countC: ctl(p.countDynamics) };
  if (p.usePaintDynamics) r.xfer = { ...XFER0, on: true, opJ: jit(p.opVr), opC: ctl(p.opVr), minOp: pct((p.opVr as Desc | undefined)?.Mnm, 0), flowJ: jit(p.prVr), flowC: ctl(p.prVr), minFlow: pct((p.prVr as Desc | undefined)?.Mnm, 0) };
  if (p.useColorDynamics) r.color = { ...COLOR0, on: true, perTip: p.colorDynamicsPerTip !== false, fgbgJ: jit(p.clVr), fgbgC: ctl(p.clVr), hueJ: pct(p["H   "], 0), satJ: pct(p.Strt, 0), briJ: pct(p.Brgh, 0), purity: pct(p.purity, 0) };
  if (p.useTexture) {
    const m = (p.textureBlendMode as { e?: string } | undefined)?.e ?? "Mltp";
    r.tex = { ...TEX0, on: true, invert: !!p.InvT, scale: pct(p.textureScale, 1), bright: num(p.textureBrightness, 0) / 150, contrast: num(p.textureContrast, 0) / 100, each: !!p.TxtC, mode: MODES[m] ?? "multiply", depth: pct(p.textureDepth, 1), minDepth: pct(p.minimumDepth, 0), depthJ: jit(p.textureDepthDynamics), depthC: ctl(p.textureDepthDynamics) };
  }
  const du = p.dualBrush as Desc | undefined;
  if (du && du.useDualBrush) { const db = (du.Brsh ?? {}) as Desc; r.dual = { ...DUAL0, on: true, mode: MODES[(du.BlnM as { e?: string } | undefined)?.e ?? "Mltp"] ?? "multiply", tip: "spatter", size: Math.max(0.05, num(db.Dmtr, size) / Math.max(1, size)), spacing: pct(db.Spcn, 0.25), scatter: jit(du.scatterDynamics), both: !!du.bothAxes, count: Math.max(1, num(du["Cnt "], 1)), flip: !!du.Flip }; }
  if (p.Nose) r.noise = true; if (p.Wtdg) r.wet = true; if (p["Rpt "]) r.build = true;
  return { name: String(p["Nm  "] ?? "Brush"), size, uuid: typeof b.sampledData === "string" ? b.sampledData : undefined, r };
}
function parseV6(r: R, sub: number, out: AbrFile) {
  const tips = new Map<string, AbrTip>(), order: string[] = []; let presets: Desc[] = [];
  while (r.left >= 12) {
    const sig = r.str4(); if (sig !== "8BIM") { out.warnings.push("unexpected section " + JSON.stringify(sig)); break; }
    const key = r.str4(), len = r.u32(), end = r.p + len;
    try {
      if (key === "samp") {
        while (r.p < end - 4) {
          const n = r.u32(), iend = r.p + n;
          const start = r.p, id = r.pascal();
          r.p = start + (sub === 1 ? 47 : 301);      // the per-tip header (GIMP / Krita: 47 bytes for sub-version 1, 301 for 2) - the uuid is its first pascal string
          const top = r.i32(), left = r.i32(), bottom = r.i32(), right = r.i32(), depth = r.u16(), compr = r.u8();
          try { const t = tipData(r, top, left, bottom, right, depth, compr); tips.set(id, t); order.push(id); } catch (e) { out.warnings.push(`tip ${order.length + 1}: ${(e as Error).message}`); }
          r.p = iend + ((4 - (n % 4)) % 4);      // items are padded to 4 bytes
        }
      } else if (key === "desc") {
        r.u32();      // descriptor version (16)
        const d = descriptor(r), list = d.Brsh; if (Array.isArray(list)) presets = list as Desc[];
      }
    } catch (e) { out.warnings.push(`${key}: ${(e as Error).message}`); }
    r.p = end;
  }
  const used = new Set<string>();
  for (const p of presets) {
    const m = presetToRecipe(p), tip = m.uuid ? tips.get(m.uuid) : undefined; if (m.uuid) used.add(m.uuid);
    out.brushes.push({ name: m.name, size: m.size, tip, computed: !m.uuid, r: m.r });
  }
  order.filter((id) => !used.has(id)).forEach((id, i) => { const t = tips.get(id)!; out.brushes.push({ name: "Sampled tip " + (i + 1), size: Math.max(t.w, t.h), tip: t, r: { spacing: 0.25 } }); });      // tips no preset uses
}

export function parseAbr(buf: ArrayBuffer): AbrFile {
  const r = new R(new DataView(buf)), out: AbrFile = { version: 0, brushes: [], warnings: [] };
  if (buf.byteLength < 4) throw new Error("Not a Photoshop brush file (too short)");
  const version = r.u16(); out.version = version;
  if (version === 1 || version === 2) parseV12(r, version, out);
  else if (version === 6 || version === 7 || version === 10) parseV6(r, r.u16(), out);
  else throw new Error("Unsupported .abr version " + version);
  return out;
}
export type { R as AbrReader };
