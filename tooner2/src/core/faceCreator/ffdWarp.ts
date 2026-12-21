// Face Creator FFD (owner 2026-12-21: "add FFD modifier so any part that does not align we can fix in a few clicks"): a lattice over one
// face part. The part's SVG fragment (in the part's own space, so both eyes / brows / ears share it, mirrored) is rebuilt with every shape
// as a path whose points are bent by a Bernstein lattice (n+1 x n+1 points) over the part's box. The lattice stores offsets in units of
// that box, so it stays on the part when sliders change its size. Pictures (<image>) keep their place (they cannot bend).
import { ellipseD, normalizePath, parseTransform, parseXML, rectD } from "../../gen/svg";

type El = ReturnType<typeof parseXML>;
type M = [number, number, number, number, number, number];
export type Box = [number, number, number, number];
export interface Lattice { n: number; d: [number, number][] }      // d: (n+1)^2 offsets, row by row from the top-left, in box units

const I: M = [1, 0, 0, 1, 0, 0];
const mul = (m: M, n: M): M => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
const num = (v: string | undefined, d = 0) => { const q = parseFloat(v ?? ""); return Number.isFinite(q) ? q : d; };
const SHAPES = new Set(["path", "rect", "circle", "ellipse", "polygon", "polyline", "line"]);
const GEOM_ATTRS = new Set(["d", "x", "y", "width", "height", "rx", "ry", "cx", "cy", "r", "points", "x1", "y1", "x2", "y2", "transform"]);
const NOBOX = new Set(["clipPath", "mask", "filter", "linearGradient", "radialGradient", "defs", "pattern", "title"]);

export const latticeZero = (n = 3): Lattice => ({ n, d: Array.from({ length: (n + 1) * (n + 1) }, () => [0, 0] as [number, number]) });
export const latticeUsed = (L: Lattice | undefined | null): boolean => !!L && Array.isArray(L.d) && L.d.some((p) => Math.abs(p[0]) > 1e-4 || Math.abs(p[1]) > 1e-4);

function shapeD(e: El): string {
  const a = e.attrs;
  if (e.tag === "path") return a.d || "";
  if (e.tag === "rect") { const w = num(a.width), h = num(a.height); return w > 0 && h > 0 ? rectD(num(a.x), num(a.y), w, h, num(a.rx, num(a.ry)), num(a.ry, num(a.rx))) : ""; }
  if (e.tag === "circle") { const r = num(a.r); return r > 0 ? ellipseD(num(a.cx), num(a.cy), r, r) : ""; }
  if (e.tag === "ellipse") { const rx = num(a.rx), ry = num(a.ry); return rx > 0 && ry > 0 ? ellipseD(num(a.cx), num(a.cy), rx, ry) : ""; }
  if (e.tag === "polygon" || e.tag === "polyline") { const p = (a.points || "").split(/[\s,]+/).filter(Boolean).map(Number); if (p.length < 4) return ""; let d = "M " + p[0] + " " + p[1]; for (let i = 2; i + 1 < p.length; i += 2) d += " L " + p[i] + " " + p[i + 1]; return d + (e.tag === "polygon" ? " Z" : ""); }
  if (e.tag === "line") return `M ${num(a.x1)} ${num(a.y1)} L ${num(a.x2)} ${num(a.y2)}`;
  return "";
}
const ptsOf = (d: string) => { const n = (d.match(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi) || []).map(Number), o: [number, number][] = []; for (let i = 0; i + 1 < n.length; i += 2) o.push([n[i], n[i + 1]]); return o; };

/** The box of a fragment's visible shapes (part space), or null when it has none. */
export function fragBox(frag: string): Box | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const walk = (e: El, m: M) => {
    if (NOBOX.has(e.tag)) return;
    const mm = mul(m, parseTransform(e.attrs.transform));
    if (SHAPES.has(e.tag)) { const d = shapeD(e); if (d) for (const [x, y] of ptsOf(normalizePath(d, mm))) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } return; }
    for (const k of e.kids) walk(k, mm);
  };
  walk(parseXML(`<g>${frag}</g>`), I);
  if (!(x1 > x0) && !(y1 > y0)) return null;
  const pw = Math.max(4, (x1 - x0) * 0.08), ph = Math.max(4, (y1 - y0) * 0.08);
  return [x0 - pw, y0 - ph, x1 + pw, y1 + ph];
}
export const unionBox = (a: Box | null, b: Box | null): Box | null => (!a ? b : !b ? a : [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]);

const binom = (n: number, k: number) => { let r = 1; for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i; return r; };
const bern = (n: number, t: number) => { const o: number[] = []; for (let i = 0; i <= n; i++) o.push(binom(n, i) * Math.pow(t, i) * Math.pow(1 - t, n - i)); return o; };
/** Move one point by the lattice (box units -> part space). */
export function warpPoint(x: number, y: number, box: Box, L: Lattice): [number, number] {
  const w = box[2] - box[0] || 1, h = box[3] - box[1] || 1, n = L.n;
  const s = Math.min(1, Math.max(0, (x - box[0]) / w)), t = Math.min(1, Math.max(0, (y - box[1]) / h));
  const bs = bern(n, s), bt = bern(n, t); let dx = 0, dy = 0;
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const q = L.d[j * (n + 1) + i]; if (!q) continue; const k = bt[j] * bs[i]; dx += k * q[0]; dy += k * q[1]; }
  return [x + dx * w, y + dy * h];
}
const f2 = (v: number) => String(Math.round(v * 100) / 100);
/** Bend an absolute M/L/C/Z path: lines become curves and every curve is split in two, so the bend stays smooth. */
export function warpPath(d: string, box: Box, L: Lattice): string { return warpPathFn(d, (x, y) => warpPoint(x, y, box, L)); }
/** The same for any point function (the 360 Turn's lattice / move). */
export function warpPathFn(d: string, fn: (x: number, y: number) => [number, number]): string {
  const t = d.match(/[MLCZ]|-?\d*\.?\d+(?:e[-+]?\d+)?/gi) || [], out: string[] = [];
  let i = 0, cx = 0, cy = 0, sx = 0, sy = 0;
  const W = (x: number, y: number) => { const p = fn(x, y); return f2(p[0]) + " " + f2(p[1]); };
  const cub = (a: number[], b: number[], c: number[], e: number[]) => {      // split at 0.5 and warp both halves' points
    const m = (p: number[], q: number[]) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    const ab = m(a, b), bc = m(b, c), ce = m(c, e), abc = m(ab, bc), bce = m(bc, ce), mid = m(abc, bce);
    out.push("C " + W(ab[0], ab[1]) + " " + W(abc[0], abc[1]) + " " + W(mid[0], mid[1]), "C " + W(bce[0], bce[1]) + " " + W(ce[0], ce[1]) + " " + W(e[0], e[1]));
  };
  while (i < t.length) {
    const c = t[i++];
    if (c === "M") { cx = +t[i++]; cy = +t[i++]; sx = cx; sy = cy; out.push("M " + W(cx, cy)); }
    else if (c === "L") { const x = +t[i++], y = +t[i++]; cub([cx, cy], [cx + (x - cx) / 3, cy + (y - cy) / 3], [cx + ((x - cx) * 2) / 3, cy + ((y - cy) * 2) / 3], [x, y]); cx = x; cy = y; }
    else if (c === "C") { const a = [+t[i++], +t[i++]], b = [+t[i++], +t[i++]], e = [+t[i++], +t[i++]]; cub([cx, cy], a, b, e); cx = e[0]; cy = e[1]; }
    else if (c === "Z" || c === "z") {
      if (Math.hypot(cx - sx, cy - sy) > 0.5) cub([cx, cy], [cx + (sx - cx) / 3, cy + (sy - cy) / 3], [cx + ((sx - cx) * 2) / 3, cy + ((sy - cy) * 2) / 3], [sx, sy]);
      out.push("Z"); cx = sx; cy = sy;
    }
  }
  return out.join(" ");
}
const esc = (v: string) => v.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
const attrs = (a: Record<string, string>, skip?: Set<string>) => Object.entries(a).filter(([k]) => !skip || !skip.has(k)).map(([k, v]) => ` ${k}="${esc(v)}"`).join("");

/** The fragment with every shape bent by the lattice (transforms inside it are baked into the paths). */
export function warpFrag(frag: string, box: Box, L: Lattice): string { return warpFragFn(frag, (x, y) => warpPoint(x, y, box, L)); }
/** A fragment with every shape moved by a point function (transforms baked; pictures keep their place). */
export function warpFragFn(frag: string, fn: (x: number, y: number) => [number, number]): string {
  const emit = (e: El, m: M): string => {
    if (SHAPES.has(e.tag)) {
      const d = shapeD(e); if (!d) return "";
      const mm = mul(m, parseTransform(e.attrs.transform));
      return `<path d="${warpPathFn(normalizePath(d, mm), fn)}"${attrs(e.attrs, GEOM_ATTRS)}>${e.kids.map((k) => emit(k, mm)).join("")}</path>`;
    }
    if (e.tag === "image" || e.tag === "text") {      // cannot bend: keep it where it is (its own transform plus the baked ones)
      const mm = mul(m, parseTransform(e.attrs.transform));
      return `<${e.tag}${attrs(e.attrs, new Set(["transform"]))} transform="matrix(${mm.map(f2).join(" ")})">${esc(e.text)}</${e.tag}>`;
    }
    const mm = e.tag === "g" || e.tag === "clipPath" || e.tag === "mask" || e.tag === "defs" ? mul(m, parseTransform(e.attrs.transform)) : m;
    const keep = e.tag === "g" ? new Set(["transform"]) : undefined;
    const inner = e.kids.map((k) => emit(k, mm)).join("") + (e.text.trim() ? esc(e.text) : "");
    return `<${e.tag}${attrs(e.attrs, keep)}>${inner}</${e.tag}>`;
  };
  const root = parseXML(`<g>${frag}</g>`);
  return root.kids[0].kids.map((k) => emit(k, I)).join("");
}
