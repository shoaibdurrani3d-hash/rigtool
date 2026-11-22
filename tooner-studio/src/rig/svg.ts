// SVG import (Illustrator / Inkscape / Affinity exports) -> named parts made of
// vector items with their own appearance. Works without a DOM (tests, workers).
import { mapPath, node, type P2, type VNode, type VPath } from "../vector/geom";
import { newFill, newStroke, type Appearance, type Paint, type Stop } from "../vector/stroke";

// ------------------------------------------------------------- tiny XML --
export interface XNode { tag: string; attrs: Record<string, string>; children: XNode[]; text: string }
export function parseXml(src: string): XNode {
  const root: XNode = { tag: "#root", attrs: {}, children: [], text: "" };
  const stack = [root];
  const re = /<!\[CDATA\[([\s\S]*?)\]\]>|<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!DOCTYPE[\s\S]*?>|<\/\s*([\w:.-]+)\s*>|<([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    const top = stack[stack.length - 1];
    if (m[1] !== undefined) top.text += m[1];
    else if (m[2]) { while (stack.length > 1 && stack.pop()!.tag !== m[2]) { /* tolerate bad nesting */ } }
    else if (m[3]) {
      const attrs: Record<string, string> = {};
      const ar = /([\w:.-]+)\s*=\s*("([^"]*)"|'([^']*)')/g;
      let a: RegExpExecArray | null;
      while ((a = ar.exec(m[4] || ""))) attrs[a[1]] = decodeEntities(a[3] !== undefined ? a[3] : a[4]);
      const n: XNode = { tag: m[3].replace(/^svg:/, ""), attrs, children: [], text: "" };
      top.children.push(n);
      if (!m[5]) stack.push(n);
    } else if (m[6] !== undefined) top.text += decodeEntities(m[6]);
  }
  return root;
}
function decodeEntities(s: string) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, e: string) => {
    if (e[0] === "#") return String.fromCharCode(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
    return ({ amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" } as Record<string, string>)[e.toLowerCase()];
  });
}
// Illustrator escapes characters in ids as _xHH_ (e.g. _x5F_ = "_", _x2D_ = "-")
export function cleanName(s: string): string {
  return s.replace(/_x([0-9a-fA-F]{2,4})_/g, (_, h: string) => String.fromCharCode(parseInt(h, 16))).replace(/_\d+_$/, "").trim();
}

// ------------------------------------------------------------ transforms --
// affine a b c d e f (see Mat below)
const I: Mat = [1, 0, 0, 1, 0, 0];
export function mul(m: Mat, n: Mat): Mat {
  return [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
}
export function parseTransform(s?: string): Mat {
  let m: Mat = I.slice() as Mat;
  if (!s) return m;
  const re = /(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/g;
  let t: RegExpExecArray | null;
  while ((t = re.exec(s))) {
    const v = (t[2].match(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi) || []).map(Number);
    let n: Mat = I;
    if (t[1] === "matrix" && v.length >= 6) n = [v[0], v[1], v[2], v[3], v[4], v[5]];
    else if (t[1] === "translate") n = [1, 0, 0, 1, v[0] || 0, v[1] || 0];
    else if (t[1] === "scale") n = [v[0] ?? 1, 0, 0, v[1] ?? v[0] ?? 1, 0, 0];
    else if (t[1] === "rotate") {
      const a = ((v[0] || 0) * Math.PI) / 180, c = Math.cos(a), sn = Math.sin(a);
      n = [c, sn, -sn, c, 0, 0];
      if (v.length >= 3) n = mul(mul([1, 0, 0, 1, v[1], v[2]], n), [1, 0, 0, 1, -v[1], -v[2]]);
    } else if (t[1] === "skewX") n = [1, 0, Math.tan(((v[0] || 0) * Math.PI) / 180), 1, 0, 0];
    else if (t[1] === "skewY") n = [1, Math.tan(((v[0] || 0) * Math.PI) / 180), 0, 1, 0, 0];
    m = mul(m, n);
  }
  return m;
}
const apply = (m: Mat, x: number, y: number): P2 => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const matScale = (m: Mat) => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) || 1;

// ------------------------------------------------------------ path data --
export function parsePathData(d: string): VPath[] {
  const tok = d.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/g) || [];
  const out: VPath[] = [];
  let i = 0, cmd = "", x = 0, y = 0, sx = 0, sy = 0, lcx = 0, lcy = 0, lqx = 0, lqy = 0, prev = "";
  let cur: VPath | null = null;
  const num = () => parseFloat(tok[i++]);
  const isNum = () => i < tok.length && !/^[a-zA-Z]$/.test(tok[i]);
  const start = (px: number, py: number) => { cur = { closed: false, nodes: [node(px, py)] }; out.push(cur); sx = px; sy = py; };
  const last = (): VNode => cur!.nodes[cur!.nodes.length - 1];
  const line = (px: number, py: number) => { if (!cur) start(x, y); cur!.nodes.push(node(px, py)); x = px; y = py; };
  const cubic = (c1x: number, c1y: number, c2x: number, c2y: number, px: number, py: number) => {
    if (!cur) start(x, y);
    const a = last(); a.ox = c1x - a.x; a.oy = c1y - a.y;
    cur!.nodes.push(node(px, py, c2x - px, c2y - py)); x = px; y = py; lcx = c2x; lcy = c2y;
  };
  while (i < tok.length) {
    if (/^[a-zA-Z]$/.test(tok[i])) cmd = tok[i++];
    const rel = cmd === cmd.toLowerCase(), C = cmd.toUpperCase();
    const ox = rel ? x : 0, oy = rel ? y : 0;
    if (C === "M") { const px = num() + ox, py = num() + oy; start(px, py); x = px; y = py; cmd = rel ? "l" : "L"; prev = "M"; continue; }
    if (C === "Z") { if (cur) { const c = cur as VPath; const f = c.nodes[0], l = c.nodes[c.nodes.length - 1]; if (c.nodes.length > 1 && Math.hypot(f.x - l.x, f.y - l.y) < 1e-6) { f.ix = l.ix; f.iy = l.iy; c.nodes.pop(); } c.closed = true; } x = sx; y = sy; cur = null; prev = "Z"; continue; }
    if (!isNum()) { i++; continue; }
    if (C === "L") line(num() + ox, num() + oy);
    else if (C === "H") line(num() + ox, y);
    else if (C === "V") line(x, num() + oy);
    else if (C === "C") { const a = num() + ox, b = num() + oy, c = num() + ox, e = num() + oy, f = num() + ox, g = num() + oy; cubic(a, b, c, e, f, g); }
    else if (C === "S") { const r1x = prev === "C" || prev === "S" ? 2 * x - lcx : x, r1y = prev === "C" || prev === "S" ? 2 * y - lcy : y; const c = num() + ox, e = num() + oy, f = num() + ox, g = num() + oy; cubic(r1x, r1y, c, e, f, g); }
    else if (C === "Q" || C === "T") {
      let qx: number, qy: number;
      if (C === "Q") { qx = num() + ox; qy = num() + oy; } else { qx = prev === "Q" || prev === "T" ? 2 * x - lqx : x; qy = prev === "Q" || prev === "T" ? 2 * y - lqy : y; }
      const px = num() + ox, py = num() + oy;
      cubic(x + (2 / 3) * (qx - x), y + (2 / 3) * (qy - y), px + (2 / 3) * (qx - px), py + (2 / 3) * (qy - py), px, py);
      lqx = qx; lqy = qy;
    } else if (C === "A") {
      const rx = num(), ry = num(), rot = num(), fa = num(), fs = num(), px = num() + ox, py = num() + oy;
      for (const c of arcToCubics(x, y, rx, ry, rot, fa, fs, px, py)) cubic(c[0], c[1], c[2], c[3], c[4], c[5]);
      x = px; y = py;
    } else i++;
    prev = C;
  }
  return out.filter((p) => p.nodes.length > 0);
}
function arcToCubics(x1: number, y1: number, rx: number, ry: number, phiDeg: number, fa: number, fs: number, x2: number, y2: number): number[][] {
  if (!rx || !ry) return [[x1, y1, x2, y2, x2, y2]];
  const phi = (phiDeg * Math.PI) / 180, c = Math.cos(phi), s = Math.sin(phi);
  const dx = (x1 - x2) / 2, dy = (y1 - y2) / 2, x1p = c * dx + s * dy, y1p = -s * dx + c * dy;
  rx = Math.abs(rx); ry = Math.abs(ry);
  const lam = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (lam > 1) { rx *= Math.sqrt(lam); ry *= Math.sqrt(lam); }
  const num = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p, den = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
  const k = (fa === fs ? -1 : 1) * Math.sqrt(Math.max(0, num / den));
  const cxp = (k * rx * y1p) / ry, cyp = (-k * ry * x1p) / rx;
  const cx = c * cxp - s * cyp + (x1 + x2) / 2, cy = s * cxp + c * cyp + (y1 + y2) / 2;
  const ang = (ux: number, uy: number, vx: number, vy: number) => { const a = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy); return a; };
  const t1 = ang(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
  let dt = ang((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
  if (!fs && dt > 0) dt -= 2 * Math.PI; else if (fs && dt < 0) dt += 2 * Math.PI;
  const segs = Math.ceil(Math.abs(dt) / (Math.PI / 2)), out: number[][] = [];
  for (let i = 0; i < segs; i++) {
    const a1 = t1 + (i * dt) / segs, a2 = t1 + ((i + 1) * dt) / segs, al = (4 / 3) * Math.tan((a2 - a1) / 4);
    const p = (a: number) => [cx + rx * Math.cos(a) * c - ry * Math.sin(a) * s, cy + rx * Math.cos(a) * s + ry * Math.sin(a) * c];
    const d = (a: number) => [-rx * Math.sin(a) * c - ry * Math.cos(a) * s, -rx * Math.sin(a) * s + ry * Math.cos(a) * c];
    const P1 = p(a1), P2 = p(a2), D1 = d(a1), D2 = d(a2);
    out.push([P1[0] + al * D1[0], P1[1] + al * D1[1], P2[0] - al * D2[0], P2[1] - al * D2[1], P2[0], P2[1]]);
  }
  return out;
}

// ---------------------------------------------------------------- styles --
export type Style = Record<string, string>;
export function parseCss(text: string): Record<string, Style> {
  const rules: Record<string, Style> = {};
  const re = /([^{}]+)\{([^}]*)\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text.replace(/\/\*[\s\S]*?\*\//g, "")))) {
    const decl = parseDecl(m[2]);
    for (const sel of m[1].split(",")) { const k = sel.trim(); if (k) rules[k] = { ...(rules[k] || {}), ...decl }; }
  }
  return rules;
}
function parseDecl(s: string): Style {
  const o: Style = {};
  for (const part of s.split(";")) { const i = part.indexOf(":"); if (i > 0) o[part.slice(0, i).trim()] = part.slice(i + 1).trim(); }
  return o;
}
const PROPS = ["opacity", "fill", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin", "stroke-miterlimit", "fill-opacity", "stroke-opacity", "fill-rule", "stroke-dasharray", "display", "visibility", "stop-color", "stop-opacity"];
export function ownStyle(n: XNode, css: Record<string, Style>): Style {
  const st: Style = {};
  for (const p of PROPS) if (n.attrs[p] !== undefined) st[p] = n.attrs[p];
  for (const c of (n.attrs.class || "").split(/\s+/)) if (c && css["." + c]) Object.assign(st, css["." + c]);
  if (n.attrs.id && css["#" + n.attrs.id]) Object.assign(st, css["#" + n.attrs.id]);
  if (n.attrs.style) Object.assign(st, parseDecl(n.attrs.style));
  return st;
}
const NAMED: Record<string, string> = { black: "#000000", white: "#ffffff", red: "#ff0000", green: "#008000", blue: "#0000ff", yellow: "#ffff00", gray: "#808080", grey: "#808080", orange: "#ffa500", pink: "#ffc0cb", purple: "#800080", brown: "#a52a2a" };
export function cssColor(v: string | undefined): string | null {
  if (!v) return null;
  v = v.trim().toLowerCase();
  if (v === "none" || v === "transparent") return null;
  if (NAMED[v]) return NAMED[v];
  if (/^#[0-9a-f]{3}$/.test(v)) return "#" + v[1] + v[1] + v[2] + v[2] + v[3] + v[3];
  if (/^#[0-9a-f]{6}/.test(v)) return v.slice(0, 7);
  const m = /rgba?\(\s*([\d.]+)%?\s*,\s*([\d.]+)%?\s*,\s*([\d.]+)%?/.exec(v);
  if (m) return "#" + [m[1], m[2], m[3]].map((x) => Math.max(0, Math.min(255, Math.round(Number(x)))).toString(16).padStart(2, "0")).join("");
  return "#000000";
}

// --------------------------------------------------------------- import ---
export interface VecItem { kind: "vector"; paths: VPath[]; appearance: Appearance }
export type Mat = [number, number, number, number, number, number];
export interface ImgItem { kind: "image"; src: string; w: number; h: number; m: Mat }
export type PartItem = VecItem | ImgItem;
export interface ImportedPart { name: string; items: PartItem[] }
export interface ImportedArt { width: number; height: number; parts: ImportedPart[]; warnings: string[] }

const SKIP = new Set(["defs", "style", "title", "desc", "metadata", "clipPath", "mask", "symbol", "linearGradient", "radialGradient", "pattern", "filter", "sodipodi:namedview"]);
const DRAW = new Set(["path", "rect", "circle", "ellipse", "line", "polyline", "polygon", "image", "use", "text"]);

// the parts of an SVG that every importer needs: styles, ids, art size, and the level whose children are
// the "layers" (single wrapper groups are stepped into)
export interface SvgDoc { svg: XNode; css: Record<string, Style>; ids: Record<string, XNode>; width: number; height: number; container: XNode; m0: Mat; st0: Style; warnings: string[] }
export function prepSvg(text: string): SvgDoc {
  const doc = parseXml(text);
  const svg = findFirst(doc, "svg");
  if (!svg) throw new Error("not an SVG file");
  const warnings: string[] = [];
  let css: Record<string, Style> = {};
  walkAll(svg, (n) => { if (n.tag === "style") css = { ...css, ...parseCss(n.text) }; });
  const ids: Record<string, XNode> = {};
  walkAll(svg, (n) => { if (n.attrs.id) ids[n.attrs.id] = n; });
  const vb = (svg.attrs.viewBox || "").split(/[\s,]+/).map(Number);
  const width = vb.length === 4 ? vb[2] : parseFloat(svg.attrs.width) || 1000;
  const height = vb.length === 4 ? vb[3] : parseFloat(svg.attrs.height) || 1000;
  const base: Mat = vb.length === 4 ? [1, 0, 0, 1, -vb[0], -vb[1]] : I;
  // part level: top-level groups/elements; descend while there is a single wrapper group
  let container = svg, m0 = base, st0: Style = ownStyle(svg, css);
  for (;;) {
    const kids = container.children.filter((c) => !SKIP.has(c.tag));
    if (kids.length === 1 && kids[0].tag === "g" && kids[0].children.filter((c) => !SKIP.has(c.tag)).length > 1) {
      m0 = mul(m0, parseTransform(kids[0].attrs.transform)); st0 = { ...st0, ...ownStyle(kids[0], css) }; container = kids[0];
    } else break;
  }
  return { svg, css, ids, width, height, container, m0, st0, warnings };
}
export const svgNodeName = (c: XNode) => cleanName(c.attrs["data-name"] || c.attrs["inkscape:label"] || c.attrs.id || "");
export const isSvgDrawable = (c: XNode) => !SKIP.has(c.tag) && (c.tag === "g" || DRAW.has(c.tag));

export function importSvg(text: string, opt: { split?: (group: string, children: string[]) => boolean } = {}): ImportedArt {
  const { css, ids, width, height, container, m0, st0, warnings } = prepSvg(text);
  const parts: ImportedPart[] = [];
  let n = 0;
  const nameOf = svgNodeName;
  const emit = (c: XNode, m: Mat, st: Style, op: number) => {
    if (SKIP.has(c.tag) || (c.tag !== "g" && !DRAW.has(c.tag))) return;
    const own = ownStyle(c, css);
    // descend into groups whose children are separate body parts (e.g. "Arm R" > upper, lower, hand)
    if (c.tag === "g" && opt.split) {
      const kids = c.children.filter((k) => !SKIP.has(k.tag) && (k.tag === "g" || DRAW.has(k.tag)));
      if (kids.length > 1 && opt.split(nameOf(c), kids.map(nameOf))) {
        const m2 = mul(m, parseTransform(c.attrs.transform)), st2 = { ...st, ...own };
        const op2 = op * (c.attrs.opacity !== undefined ? parseFloat(c.attrs.opacity) : own.opacity !== undefined ? parseFloat(own.opacity) : 1);
        for (const k of kids) emit(k, m2, st2, op2);
        return;
      }
    }
    const items: PartItem[] = [];
    collect(c, m, st, items, css, ids, warnings, op);
    if (!items.length) return;
    n++;
    parts.push({ name: nameOf(c) || c.tag + " " + n, items });
  };
  for (const c of container.children) emit(c, m0, st0, 1);
  return { width, height, parts, warnings: Array.from(new Set(warnings)) };
}

export function findFirst(n: XNode, tag: string): XNode | null { if (n.tag === tag) return n; for (const c of n.children) { const r = findFirst(c, tag); if (r) return r; } return null; }
export function walkAll(n: XNode, f: (n: XNode) => void) { f(n); for (const c of n.children) walkAll(c, f); }

function paintFrom(v: string | undefined, ids: Record<string, XNode>, css: Record<string, Style>): Paint | null {
  if (!v) return null;
  const ref = /url\(\s*['"]?#([^'")]+)['"]?\s*\)/.exec(v);
  if (ref) {
    const g = ids[ref[1]];
    if (!g) return null;
    const stops = gradientStops(g, ids, css);
    if (!stops.length) return null;
    if (g.tag === "radialGradient") return { type: "radial", angle: 0, stops };
    const x1 = parseFloat(g.attrs.x1 ?? "0"), y1 = parseFloat(g.attrs.y1 ?? "0"), x2 = parseFloat(g.attrs.x2 ?? "1"), y2 = parseFloat(g.attrs.y2 ?? "0");
    return { type: "linear", angle: (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI, stops };
  }
  const c = cssColor(v);
  return c ? { type: "solid", color: c } : null;
}
function gradientStops(g: XNode, ids: Record<string, XNode>, css: Record<string, Style>): Stop[] {
  let stops = g.children.filter((c) => c.tag === "stop");
  const href = g.attrs["xlink:href"] || g.attrs.href;
  if (!stops.length && href && ids[href.slice(1)]) stops = ids[href.slice(1)].children.filter((c) => c.tag === "stop");
  return stops.map((s) => {
    const st = ownStyle(s, css);
    const off = s.attrs.offset || "0";
    return { o: off.endsWith("%") ? parseFloat(off) / 100 : parseFloat(off), c: cssColor(st["stop-color"]) || "#000000" };
  });
}

export function collect(n: XNode, parent: Mat, inherited: Style, out: PartItem[], css: Record<string, Style>, ids: Record<string, XNode>, warn: string[], opacity: number) {
  if (SKIP.has(n.tag)) return;
  const own = ownStyle(n, css);
  const st: Style = { ...inherited, ...own };
  if (st.display === "none" || st.visibility === "hidden") return;
  const m = mul(parent, parseTransform(n.attrs.transform));
  const op = opacity * (n.attrs.opacity !== undefined ? parseFloat(n.attrs.opacity) : own.opacity !== undefined ? parseFloat(own.opacity) : 1);
  if (n.tag === "g" || n.tag === "a" || n.tag === "switch") { for (const c of n.children) collect(c, m, st, out, css, ids, warn, op); return; }
  if (n.tag === "use") {
    const href = (n.attrs["xlink:href"] || n.attrs.href || "").slice(1);
    const t = ids[href];
    if (t) collect(t, mul(m, [1, 0, 0, 1, parseFloat(n.attrs.x || "0"), parseFloat(n.attrs.y || "0")]), st, out, css, ids, warn, op);
    return;
  }
  if (n.tag === "text") { warn.push("Text was skipped: outline text in Illustrator (Type > Create Outlines) before exporting."); return; }
  if (n.tag === "image") {
    const href = n.attrs["xlink:href"] || n.attrs.href || "";
    if (!href.startsWith("data:")) { warn.push("Linked images were skipped: embed images before exporting."); return; }
    const x = parseFloat(n.attrs.x || "0"), y = parseFloat(n.attrs.y || "0");
    out.push({ kind: "image", src: href, w: parseFloat(n.attrs.width || "0"), h: parseFloat(n.attrs.height || "0"), m: mul(m, [1, 0, 0, 1, x, y]) });
    return;
  }
  const A = (k: string) => parseFloat(n.attrs[k] || "0");
  let paths: VPath[] = [];
  const K = 0.5522847498;
  if (n.tag === "path") paths = parsePathData(n.attrs.d || "");
  else if (n.tag === "rect") {
    const x = A("x"), y = A("y"), w = A("width"), h = A("height");
    let rx = n.attrs.rx !== undefined ? A("rx") : A("ry"), ry = n.attrs.ry !== undefined ? A("ry") : rx;
    rx = Math.min(rx, w / 2); ry = Math.min(ry, h / 2);
    if (!rx && !ry) paths = [{ closed: true, nodes: [node(x, y), node(x + w, y), node(x + w, y + h), node(x, y + h)] }];
    else {
      const kx = rx * K, ky = ry * K;
      paths = [{ closed: true, nodes: [node(x + rx, y, -kx, 0), node(x + w - rx, y, 0, 0, kx, 0), node(x + w, y + ry, 0, -ky), node(x + w, y + h - ry, 0, 0, 0, ky), node(x + w - rx, y + h, kx, 0), node(x + rx, y + h, 0, 0, -kx, 0), node(x, y + h - ry, 0, ky), node(x, y + ry, 0, 0, 0, -ky)] }];
    }
  } else if (n.tag === "circle" || n.tag === "ellipse") {
    const cx = A("cx"), cy = A("cy"), rx = n.tag === "circle" ? A("r") : A("rx"), ry = n.tag === "circle" ? A("r") : A("ry"), kx = rx * K, ky = ry * K;
    paths = [{ closed: true, nodes: [node(cx, cy - ry, -kx, 0, kx, 0, true), node(cx + rx, cy, 0, -ky, 0, ky, true), node(cx, cy + ry, kx, 0, -kx, 0, true), node(cx - rx, cy, 0, ky, 0, -ky, true)] }];
  } else if (n.tag === "line") paths = [{ closed: false, nodes: [node(A("x1"), A("y1")), node(A("x2"), A("y2"))] }];
  else if (n.tag === "polyline" || n.tag === "polygon") {
    const v = (n.attrs.points || "").match(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi)?.map(Number) || [];
    const nodes: VNode[] = [];
    for (let i = 0; i + 1 < v.length; i += 2) nodes.push(node(v[i], v[i + 1]));
    paths = [{ closed: n.tag === "polygon", nodes }];
  }
  if (!paths.length) return;
  paths = paths.map((p) => mapPath(p, (x, y) => apply(m, x, y)));
  const items: Appearance["items"] = [];
  const fillPaint = st.fill === undefined ? { type: "solid", color: "#000000" } as Paint : paintFrom(st.fill, ids, css);
  if (fillPaint) items.push(newFill("#000", { paint: fillPaint, opacity: op * (st["fill-opacity"] !== undefined ? parseFloat(st["fill-opacity"]) : 1), rule: st["fill-rule"] === "evenodd" ? "evenodd" : "nonzero" }));
  const strokePaint = paintFrom(st.stroke, ids, css);
  if (strokePaint) {
    const sw = (st["stroke-width"] !== undefined ? parseFloat(st["stroke-width"]) : 1) * matScale(m);
    const dash = st["stroke-dasharray"] && st["stroke-dasharray"] !== "none" ? st["stroke-dasharray"].split(/[\s,]+/).map(Number).filter((x) => !isNaN(x)).map((x) => x * matScale(m)) : [];
    items.push(newStroke("#000", sw, {
      paint: strokePaint, opacity: op * (st["stroke-opacity"] !== undefined ? parseFloat(st["stroke-opacity"]) : 1),
      cap: (st["stroke-linecap"] as "butt" | "round" | "square") || "butt", join: (st["stroke-linejoin"] as "miter" | "round" | "bevel") || "miter",
      miter: st["stroke-miterlimit"] ? parseFloat(st["stroke-miterlimit"]) : 4, dash
    }));
  }
  if (items.length) out.push({ kind: "vector", paths, appearance: { items } });
}
