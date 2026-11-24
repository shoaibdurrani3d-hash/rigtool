// "My library": objects, sprite-sheet / video effects and particle presets you keep across
// projects (stored on this computer in IndexedDB). Placing one copies it into the project,
// so project files stay self-contained.
import { useSyncExternalStore } from "react";
import type { Asset, SheetDef } from "../engine/types";
import type { PartItem } from "../rig/svg";
import { artFromFile } from "../rig/importArt";

let list: Asset[] = [];
const subs = new Set<() => void>();
const emit = () => { list = list.slice(); subs.forEach((f) => f()); };
function db(): Promise<IDBDatabase | null> {
  return new Promise((res) => {
    try { const r = indexedDB.open("tooner-library", 1); r.onupgradeneeded = () => r.result.createObjectStore("assets", { keyPath: "id" }); r.onsuccess = () => res(r.result); r.onerror = () => res(null); } catch { res(null); }
  });
}
async function tx(fn: (s: IDBObjectStore) => void) { const d = await db(); if (!d) return; await new Promise<void>((res) => { const t = d.transaction("assets", "readwrite"); fn(t.objectStore("assets")); t.oncomplete = () => res(); t.onerror = () => res(); }); }
let loaded = false;
export async function loadLibrary() {
  if (loaded) return; loaded = true;
  const d = await db(); if (!d) return;
  await new Promise<void>((res) => { const r = d.transaction("assets").objectStore("assets").getAll(); r.onsuccess = () => { list = (r.result as Asset[]).sort((a, b) => a.id.localeCompare(b.id)); res(); }; r.onerror = () => res(); });
  emit();
}
export function useAssets(): Asset[] { return useSyncExternalStore((cb) => { subs.add(cb); return () => { subs.delete(cb); }; }, () => list); }
export async function saveAsset(a: Asset) { list = [...list.filter((q) => q.id !== a.id), a]; emit(); await tx((s) => s.put(a)); }
export async function removeAsset(id: string) { list = list.filter((q) => q.id !== id); emit(); await tx((s) => s.delete(id)); }
export const assetId = () => "as_" + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36);

const loadImg = (src: string) => new Promise<HTMLImageElement>((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error("image")); im.src = src; });
// a small picture of the art for the library tile
async function thumbOf(items: PartItem[], w: number, h: number, sheet?: SheetDef): Promise<string | undefined> {
  const it = items.find((q) => q.kind === "image");
  if (!it || it.kind !== "image") return undefined;
  try {
    const im = await loadImg(it.src), c = document.createElement("canvas"); c.width = 96; c.height = 96;
    const x = c.getContext("2d")!, sw = sheet ? im.naturalWidth / sheet.cols : im.naturalWidth, sh = sheet ? im.naturalHeight / sheet.rows : im.naturalHeight;
    const mid = sheet ? Math.floor(sheet.frames / 2) : 0, k = Math.min(96 / sw, 96 / sh);
    x.drawImage(im, sheet ? (mid % sheet.cols) * sw : 0, sheet ? Math.floor(mid / sheet.cols) * sh : 0, sw, sh, (96 - sw * k) / 2, (96 - sh * k) / 2, sw * k, sh * k);
    return c.toDataURL("image/png");
  } catch { return undefined; }
  void w; void h;
}
// rows / columns of a sprite sheet: from the file name ("drop_4x2.png", "fire 8 x 4"), or from
// the empty gaps between the cells of a transparent sheet
export async function detectGrid(name: string, src: string): Promise<{ cols: number; rows: number } | null> {
  const m = /(\d{1,2})\s*[x×]\s*(\d{1,2})(?!\d)/i.exec(name);
  if (m && Number(m[1]) * Number(m[2]) > 1 && Number(m[1]) <= 32 && Number(m[2]) <= 32) return { cols: Number(m[1]), rows: Number(m[2]) };
  try {
    const im = await loadImg(src), W = Math.min(512, im.naturalWidth), H = Math.min(512, im.naturalHeight), c = document.createElement("canvas"); c.width = W; c.height = H;
    const x = c.getContext("2d", { willReadFrequently: true })!; x.drawImage(im, 0, 0, W, H);
    const d = x.getImageData(0, 0, W, H).data, col = new Array(W).fill(0), row = new Array(H).fill(0);
    for (let yy = 0; yy < H; yy++) for (let xx = 0; xx < W; xx++) if (d[(yy * W + xx) * 4 + 3] > 12) { col[xx]++; row[yy]++; }
    const runs = (v: number[]) => { let n = 0, on = false; for (const q of v) { if (q > 0 && !on) { n++; on = true; } else if (q === 0) on = false; } return n; };
    const cols = runs(col), rows = runs(row);
    return cols * rows > 1 && cols <= 32 && rows <= 32 ? { cols, rows } : null;
  } catch { return null; }
}
// an image / SVG / PSD file -> a library asset (a sprite sheet when its grid is recognised)
export async function assetFromFile(name: string, data: ArrayBuffer): Promise<Asset> {
  const art = await artFromFile(name, data), items = art.parts.flatMap((q) => q.items);
  if (!items.length) throw new Error("nothing to draw");
  const clean = name.replace(/\.[^.]+$/, "").replace(/^art$/, "Object");
  const img = items.length === 1 && items[0].kind === "image" ? items[0] : null;
  const g = img ? await detectGrid(name, img.src) : null;
  const sheet: SheetDef | undefined = g ? { cols: g.cols, rows: g.rows, frames: g.cols * g.rows, fps: 12, loop: true } : undefined;
  return { id: assetId(), name: clean, kind: sheet ? "sheet" : "object", items, w: art.width, h: art.height, sheet, blend: "normal", thumb: await thumbOf(items, art.width, art.height, sheet) };
}
// a video clip (stock explosion, smoke...) -> a sprite sheet: its frames laid out on one image,
// so it plays exactly the same in the editor and in exports
export async function assetFromVideo(file: File, fps = 12, maxFrames = 64, cell = 256): Promise<Asset> {
  const url = URL.createObjectURL(file), v = document.createElement("video");
  v.muted = true; v.playsInline = true; v.src = url;
  await new Promise<void>((res, rej) => { v.onloadeddata = () => res(); v.onerror = () => rej(new Error("this video format is not supported (try MP4 / WebM)")); });
  const dur = Math.min(v.duration || 0, maxFrames / fps), n = Math.max(1, Math.min(maxFrames, Math.floor(dur * fps)));
  const k = Math.min(1, cell / Math.max(v.videoWidth, v.videoHeight)), cw = Math.round(v.videoWidth * k), ch = Math.round(v.videoHeight * k);
  const cols = Math.ceil(Math.sqrt(n)), rows = Math.ceil(n / cols), c = document.createElement("canvas"); c.width = cols * cw; c.height = rows * ch;
  const x = c.getContext("2d")!;
  for (let i = 0; i < n; i++) {
    await new Promise<void>((res) => { v.onseeked = () => res(); v.currentTime = Math.min(v.duration - 0.001, i / fps); });
    x.drawImage(v, (i % cols) * cw, Math.floor(i / cols) * ch, cw, ch);
  }
  URL.revokeObjectURL(url);
  const src = c.toDataURL("image/png"), items: PartItem[] = [{ kind: "image", src, w: c.width, h: c.height, m: [1, 0, 0, 1, 0, 0] } as PartItem];
  const sheet: SheetDef = { cols, rows, frames: n, fps, loop: false };
  return { id: assetId(), name: file.name.replace(/\.[^.]+$/, ""), kind: "sheet", items, w: c.width, h: c.height, sheet, blend: "screen", thumb: await thumbOf(items, c.width, c.height, sheet) };
}
