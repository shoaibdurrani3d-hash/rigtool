// Turns a dropped/opened file into parts for a rig: SVG (vector), PSD (one part
// per layer, groups kept together unless they hold several body parts) or a
// single bitmap. Runs in the renderer (PSD layers decode to canvases).
import { matchName, splitGroup } from "./bones";
import { importSvg, type ImportedArt, type ImportedPart, type PartItem } from "./svg";

export type ArtKind = "svg" | "psd" | "image";
export function sniff(name: string, b: Uint8Array): ArtKind | null {
  if (b[0] === 0x38 && b[1] === 0x42 && b[2] === 0x50 && b[3] === 0x53) return "psd";                 // 8BPS
  if ((b[0] === 0x89 && b[1] === 0x50) || (b[0] === 0xff && b[1] === 0xd8) || (b[8] === 0x57 && b[9] === 0x45)) return "image";
  const head = new TextDecoder().decode(b.slice(0, 2048)).trimStart();
  if (head.startsWith("<") && /<svg/i.test(head)) return "svg";
  if (/\.svg$/i.test(name)) return "svg";
  if (/\.psd$/i.test(name)) return "psd";
  if (/\.(png|jpe?g|webp)$/i.test(name)) return "image";
  return null;
}
function mime(b: Uint8Array) { return b[0] === 0xff ? "image/jpeg" : b[0] === 0x89 ? "image/png" : "image/webp"; }
function toDataUrl(b: Uint8Array, type: string): string {
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return "data:" + type + ";base64," + btoa(s);
}
function imageSize(src: string): Promise<{ w: number; h: number }> {
  return new Promise((r) => { const im = new Image(); im.onload = () => r({ w: im.naturalWidth, h: im.naturalHeight }); im.onerror = () => r({ w: 512, h: 512 }); im.src = src; });
}

interface PsdLayer { name?: string; hidden?: boolean; left?: number; top?: number; canvas?: HTMLCanvasElement; children?: PsdLayer[]; opacity?: number }

export async function artFromFile(name: string, data: ArrayBuffer): Promise<ImportedArt> {
  const b = new Uint8Array(data);
  const kind = sniff(name, b);
  const base = name.replace(/\.[^.]+$/, "");
  if (kind === "svg") return importSvg(new TextDecoder().decode(b), { split: splitGroup });
  if (kind === "image") {
    const src = toDataUrl(b, mime(b));
    const { w, h } = await imageSize(src);
    return { width: w, height: h, parts: [{ name: base, items: [{ kind: "image", src, w, h, m: [1, 0, 0, 1, 0, 0] }] }], warnings: ["A single image becomes one part: use “Add art” to bring in more parts, or import a layered PSD/SVG."] };
  }
  if (kind === "psd") {
    const { readPsd } = await import("ag-psd");
    const psd = readPsd(data, { skipCompositeImageData: true, skipThumbnail: true }) as { width: number; height: number; children?: PsdLayer[] };
    const parts: ImportedPart[] = [];
    const warnings: string[] = [];
    const itemsOf = (l: PsdLayer, out: PartItem[]) => {
      if (l.hidden) return;
      if (l.children) { for (const c of l.children) itemsOf(c, out); return; }
      if (!l.canvas || !l.canvas.width || !l.canvas.height) return;
      out.push({ kind: "image", src: l.canvas.toDataURL("image/png"), w: l.canvas.width, h: l.canvas.height, m: [1, 0, 0, 1, l.left || 0, l.top || 0] });
    };
    const emit = (l: PsdLayer) => {
      if (l.hidden) return;
      if (l.children && l.children.length > 1 && splitGroup(l.name || "", l.children.map((c) => c.name || ""))) { for (const c of l.children) emit(c); return; }
      const items: PartItem[] = [];
      itemsOf(l, items);
      if (items.length) parts.push({ name: l.name || "Layer " + (parts.length + 1), items });
    };
    const top = psd.children || [];
    // a single wrapper group holding the whole character
    const roots = top.length === 1 && top[0].children && !matchName(top[0].name || "").group ? top[0].children : top;
    for (const l of roots) emit(l);
    if (!parts.length) warnings.push("No visible pixel layers were found in the PSD.");
    return { width: psd.width, height: psd.height, parts, warnings };
  }
  throw new Error("Unsupported file: use SVG (from Illustrator), PSD or PNG/JPG");
}
