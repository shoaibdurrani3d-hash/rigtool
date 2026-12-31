// SVG import for My library: a small XML reader + SVG -> Tooner outlines. Handles what Illustrator / Inkscape / Figma export:
// <path> (all commands incl. relative, H / V, S / T, arcs), rect (round corners), circle, ellipse, polygon, polyline, line; <g> groups with
// transforms (matrix / translate / scale / rotate / skew); fill / stroke / opacity from attributes, inline style and <style> classes;
// linear / radial gradients (with href stops); <use> of defs; display:none skipped. Output: absolute M / L / C / Z path data in one space.
import type { Paint, Stroke, UserPart } from "../core/types";

interface El { tag: string; attrs: Record<string, string>; kids: El[]; text: string }
type M = [number, number, number, number, number, number];      // a b c d e f: x' = a x + c y + e, y' = b x + d y + f
const I: M = [1, 0, 0, 1, 0, 0];
const mul = (m: M, n: M): M => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
const ap = (m: M, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const mscale = (m: M) => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));

// ---- XML ----------------------------------------------------------------------------------------------------
export function parseXML(src: string): El {
  src = src.replace(/<\?[\s\S]*?\?>/g, "").replace(/<!--[\s\S]*?-->/g, "").replace(/<!DOCTYPE[\s\S]*?>/gi, "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_m, t: string) => t.replace(/</g, "&lt;"));
  const root: El = { tag: "#root", attrs: {}, kids: [], text: "" }, stack = [root];
  const re = /<(\/?)([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    if (m[5] !== undefined) { stack[stack.length - 1].text += m[5]; continue; }
    if (m[1]) { if (stack.length > 1) stack.pop(); continue; }
    const attrs: Record<string, string> = {}, ar = /([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
    let a: RegExpExecArray | null;
    while ((a = ar.exec(m[3]))) attrs[a[1]] = (a[2] ?? a[3]).replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
    const el: El = { tag: m[2].replace(/^svg:/, ""), attrs, kids: [], text: "" };
    stack[stack.length - 1].kids.push(el);
    if (!m[4]) stack.push(el);
  }
  return root;
}
const walkAll = (e: El, f: (e: El) => void) => { f(e); e.kids.forEach((k) => walkAll(k, f)); };

// ---- colours / CSS -----------------------------------------------------------------------------------------------
const NAMED: Record<string, string> = { black: "#000000", white: "#ffffff", red: "#ff0000", green: "#008000", blue: "#0000ff", yellow: "#ffff00", orange: "#ffa500", purple: "#800080", gray: "#808080", grey: "#808080", brown: "#a52a2a", pink: "#ffc0cb", lime: "#00ff00", navy: "#000080", teal: "#008080", olive: "#808000", maroon: "#800000", silver: "#c0c0c0", gold: "#ffd700", cyan: "#00ffff", magenta: "#ff00ff", darkgreen: "#006400", forestgreen: "#228b22", saddlebrown: "#8b4513", skyblue: "#87ceeb" };
const h2 = (v: number) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0");
export function parseColor(v: string | undefined): string | null {
  if (!v) return null;
  v = v.trim().toLowerCase();
  if (v === "none" || v === "transparent") return null;
  if (v[0] === "#") { if (v.length === 4) return "#" + v[1] + v[1] + v[2] + v[2] + v[3] + v[3]; return v.slice(0, 7); }
  const m = /^rgba?\(([^)]+)\)/.exec(v);
  if (m) { const p = m[1].split(/[\s,/]+/).filter(Boolean).map((q) => (q.endsWith("%") ? (parseFloat(q) * 2.55) : parseFloat(q))); return "#" + h2(p[0]) + h2(p[1]) + h2(p[2]); }
  return NAMED[v] ?? null;
}
function parseCSS(text: string): { sel: string; decl: Record<string, string> }[] {
  const out: { sel: string; decl: Record<string, string> }[] = [];
  for (const m of text.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^}]*)\}/g)) {
    const decl = parseDecl(m[2]);
    for (const sel of m[1].split(",")) out.push({ sel: sel.trim(), decl });
  }
  return out;
}
const parseDecl = (s: string) => { const d: Record<string, string> = {}; for (const kv of s.split(";")) { const i = kv.indexOf(":"); if (i > 0) d[kv.slice(0, i).trim().toLowerCase()] = kv.slice(i + 1).trim(); } return d; };

// ---- transforms ------------------------------------------------------------------------------------------------
export function parseTransform(s: string | undefined): M {
  let m = I;
  if (!s) return m;
  for (const t of s.matchAll(/(\w+)\s*\(([^)]*)\)/g)) {
    const a = t[2].split(/[\s,]+/).filter(Boolean).map(Number), k = t[1];
    let n: M = I;
    if (k === "matrix" && a.length >= 6) n = [a[0], a[1], a[2], a[3], a[4], a[5]];
    else if (k === "translate") n = [1, 0, 0, 1, a[0] || 0, a[1] || 0];
    else if (k === "scale") n = [a[0], 0, 0, a[1] ?? a[0], 0, 0];
    else if (k === "rotate") { const r = ((a[0] || 0) * Math.PI) / 180, c = Math.cos(r), sn = Math.sin(r), cx = a[1] || 0, cy = a[2] || 0; n = mul(mul([1, 0, 0, 1, cx, cy], [c, sn, -sn, c, 0, 0]), [1, 0, 0, 1, -cx, -cy]); }
    else if (k === "skewX") n = [1, 0, Math.tan(((a[0] || 0) * Math.PI) / 180), 1, 0, 0];
    else if (k === "skewY") n = [1, Math.tan(((a[0] || 0) * Math.PI) / 180), 0, 1, 0, 0];
    m = mul(m, n);
  }
  return m;
}

// ---- path data -> absolute segments (M L C Z), transformed -----------------------------------------------------
const f1 = (n: number) => (Math.round(n * 100) / 100).toString();
function arcToCubics(x1: number, y1: number, rx: number, ry: number, phi: number, fa: number, fs: number, x2: number, y2: number): number[][] {
  if (!rx || !ry) return [[x1, y1, x2, y2, x2, y2]];
  rx = Math.abs(rx); ry = Math.abs(ry);
  const cp = Math.cos(phi), sp = Math.sin(phi), dx = (x1 - x2) / 2, dy = (y1 - y2) / 2, x1p = cp * dx + sp * dy, y1p = -sp * dx + cp * dy;
  const lam = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (lam > 1) { rx *= Math.sqrt(lam); ry *= Math.sqrt(lam); }
  const sign = fa === fs ? -1 : 1, num = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p, den = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
  const co = sign * Math.sqrt(Math.max(0, num / (den || 1))), cxp = (co * rx * y1p) / ry, cyp = (-co * ry * x1p) / rx;
  const cx = cp * cxp - sp * cyp + (x1 + x2) / 2, cy = sp * cxp + cp * cyp + (y1 + y2) / 2;
  const ang = (ux: number, uy: number, vx: number, vy: number) => { const a = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy); return a; };
  let t1 = ang(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry), dt = ang((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
  if (!fs && dt > 0) dt -= 2 * Math.PI; else if (fs && dt < 0) dt += 2 * Math.PI;
  const n = Math.max(1, Math.ceil(Math.abs(dt) / (Math.PI / 2) - 0.2)), d = dt / n, k = (4 / 3) * Math.tan(d / 4), out: number[][] = [];      // (a half circle with rounded numbers is a little over 180 degrees: still two curves, never three)
  const pt = (t: number) => [cx + rx * Math.cos(t) * cp - ry * Math.sin(t) * sp, cy + rx * Math.cos(t) * sp + ry * Math.sin(t) * cp];
  const dv = (t: number) => [-rx * Math.sin(t) * cp - ry * Math.cos(t) * sp, -rx * Math.sin(t) * sp + ry * Math.cos(t) * cp];
  for (let i = 0; i < n; i++) {
    const a = t1 + i * d, b = a + d, p0 = pt(a), p1 = pt(b), d0 = dv(a), d1 = dv(b);
    out.push([p0[0] + k * d0[0], p0[1] + k * d0[1], p1[0] - k * d1[0], p1[1] - k * d1[1], p1[0], p1[1]]);
  }
  t1 += dt;
  return out;
}
export function normalizePath(d: string, m: M = I): string {
  const toks = d.match(/[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+\.?)(?:e[-+]?\d+)?/g) || [];
  const out: string[] = [], P = (x: number, y: number) => { const q = ap(m, x, y); return f1(q[0]) + " " + f1(q[1]); };
  let i = 0, cmd = "", x = 0, y = 0, sx = 0, sy = 0, lcx = 0, lcy = 0, lqx = 0, lqy = 0, prev = "";
  const n = () => parseFloat(toks[i++]);
  const isNum = () => i < toks.length && !/^[a-zA-Z]$/.test(toks[i]);
  while (i < toks.length) {
    if (/^[a-zA-Z]$/.test(toks[i])) cmd = toks[i++];
    else if (!cmd) { i++; continue; }
    const rel = cmd === cmd.toLowerCase(), C = cmd.toUpperCase();
    if (C === "Z") { out.push("Z"); x = sx; y = sy; prev = "Z"; if (isNum()) cmd = rel ? "l" : "L"; continue; }
    if (!isNum()) { cmd = ""; continue; }
    if (C === "M") { x = (rel ? x : 0) + n(); y = (rel ? y : 0) + n(); sx = x; sy = y; out.push("M " + P(x, y)); cmd = rel ? "l" : "L"; prev = "M"; continue; }
    if (C === "L") { x = (rel ? x : 0) + n(); y = (rel ? y : 0) + n(); out.push("L " + P(x, y)); }
    else if (C === "H") { x = (rel ? x : 0) + n(); out.push("L " + P(x, y)); }
    else if (C === "V") { y = (rel ? y : 0) + n(); out.push("L " + P(x, y)); }
    else if (C === "C" || C === "S") {
      let c1x: number, c1y: number;
      if (C === "C") { c1x = (rel ? x : 0) + n(); c1y = (rel ? y : 0) + n(); } else { c1x = prev === "C" || prev === "S" ? 2 * x - lcx : x; c1y = prev === "C" || prev === "S" ? 2 * y - lcy : y; }
      const c2x = (rel ? x : 0) + n(), c2y = (rel ? y : 0) + n(), ex = (rel ? x : 0) + n(), ey = (rel ? y : 0) + n();
      out.push("C " + P(c1x, c1y) + " " + P(c2x, c2y) + " " + P(ex, ey)); lcx = c2x; lcy = c2y; x = ex; y = ey;
    } else if (C === "Q" || C === "T") {
      let qx: number, qy: number;
      if (C === "Q") { qx = (rel ? x : 0) + n(); qy = (rel ? y : 0) + n(); } else { qx = prev === "Q" || prev === "T" ? 2 * x - lqx : x; qy = prev === "Q" || prev === "T" ? 2 * y - lqy : y; }
      const ex = (rel ? x : 0) + n(), ey = (rel ? y : 0) + n();
      out.push("C " + P(x + (2 / 3) * (qx - x), y + (2 / 3) * (qy - y)) + " " + P(ex + (2 / 3) * (qx - ex), ey + (2 / 3) * (qy - ey)) + " " + P(ex, ey)); lqx = qx; lqy = qy; x = ex; y = ey;
    } else if (C === "A") {
      const rx = n(), ry = n(), rot = n(), fa = n(), fs = n(), ex = (rel ? x : 0) + n(), ey = (rel ? y : 0) + n();
      for (const c of arcToCubics(x, y, rx, ry, (rot * Math.PI) / 180, fa ? 1 : 0, fs ? 1 : 0, ex, ey)) out.push("C " + P(c[0], c[1]) + " " + P(c[2], c[3]) + " " + P(c[4], c[5]));
      x = ex; y = ey;
    } else { i++; continue; }
    prev = C;
  }
  return out.join(" ");
}
const K = 0.5523;
export function ellipseD(cx: number, cy: number, rx: number, ry: number) { return `M ${cx + rx} ${cy} C ${cx + rx} ${cy + ry * K} ${cx + rx * K} ${cy + ry} ${cx} ${cy + ry} C ${cx - rx * K} ${cy + ry} ${cx - rx} ${cy + ry * K} ${cx - rx} ${cy} C ${cx - rx} ${cy - ry * K} ${cx - rx * K} ${cy - ry} ${cx} ${cy - ry} C ${cx + rx * K} ${cy - ry} ${cx + rx} ${cy - ry * K} ${cx + rx} ${cy} Z`; }
export function rectD(x: number, y: number, w: number, h: number, rx: number, ry: number) {
  rx = Math.min(rx, w / 2); ry = Math.min(ry, h / 2);
  if (!rx && !ry) return `M ${x} ${y} L ${x + w} ${y} L ${x + w} ${y + h} L ${x} ${y + h} Z`;
  const kx = rx * K, ky = ry * K;
  return `M ${x + rx} ${y} L ${x + w - rx} ${y} C ${x + w - rx + kx} ${y} ${x + w} ${y + ry - ky} ${x + w} ${y + ry} L ${x + w} ${y + h - ry} C ${x + w} ${y + h - ry + ky} ${x + w - rx + kx} ${y + h} ${x + w - rx} ${y + h} L ${x + rx} ${y + h} C ${x + rx - kx} ${y + h} ${x} ${y + h - ry + ky} ${x} ${y + h - ry} L ${x} ${y + ry} C ${x} ${y + ry - ky} ${x + rx - kx} ${y} ${x + rx} ${y} Z`;
}

// ---- SVG -> parts ------------------------------------------------------------------------------------------------
const num = (v: string | undefined, d = 0) => { const q = parseFloat(v ?? ""); return Number.isFinite(q) ? q : d; };
const pathBox = (d: string) => { const n = (d.match(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi) || []).map(Number); let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (let i = 0; i + 1 < n.length; i += 2) { x0 = Math.min(x0, n[i]); x1 = Math.max(x1, n[i]); y0 = Math.min(y0, n[i + 1]); y1 = Math.max(y1, n[i + 1]); } return { x0, y0, x1, y1 }; };

// hidden = layers saved hidden by Tooner (data-t2-hidden): imported, but they start switched off; cat = the template's library category
export interface SvgResult { parts: UserPart[]; warnings: string[]; box: { x0: number; y0: number; x1: number; y1: number }; hidden: string[]; cat?: string; chains: number[][]; groupNames: Record<number, string> }      // chains = each part's <g> ids, outermost first; groupNames = their id / data-name (character import)
// the name of a group / shape as the drawing program saved it: Illustrator / Figma / Affinity data-name or id (Illustrator writes "arm_l"
// as "arm_x5F_l" and adds "_1_" to repeated names), Inkscape's layer / object label (inkscape:label) before its automatic id ("g123")
export function layerName(a: Record<string, string>): string {
  const raw = a["data-name"] || a["inkscape:label"] || a.id || "";
  return raw.replace(/_x([0-9A-Fa-f]{2})_/g, (_, h: string) => String.fromCharCode(parseInt(h, 16))).replace(/_\d+_$/, "").trim();
}
export function svgToParts(src: string): SvgResult {
  const root = parseXML(src), warnings: string[] = [];
  const svg = (() => { let s: El | null = null; walkAll(root, (e) => { if (!s && e.tag === "svg") s = e; }); return s as El | null; })();
  if (!svg) throw new Error("Not an SVG file (no <svg> element)");
  const ids = new Map<string, El>(), css: { sel: string; decl: Record<string, string> }[] = [];
  walkAll(svg, (e) => { if (e.attrs.id) ids.set(e.attrs.id, e); if (e.tag === "style") css.push(...parseCSS(e.text)); });
  const parts: UserPart[] = [];
  const styleOf = (e: El, inh: Record<string, string>) => {
    const s: Record<string, string> = { ...inh };
    delete s.opacity; delete s.transform; delete s.display;
    for (const k of ["fill", "stroke", "stroke-width", "opacity", "fill-opacity", "stroke-opacity", "display", "visibility", "fill-rule"]) if (e.attrs[k] !== undefined) s[k] = e.attrs[k];
    const cls = (e.attrs.class || "").split(/\s+/).filter(Boolean);
    for (const r of css) if ((r.sel.startsWith(".") && cls.includes(r.sel.slice(1))) || (r.sel.startsWith("#") && e.attrs.id === r.sel.slice(1)) || r.sel === e.tag) Object.assign(s, r.decl);
    if (e.attrs.style) Object.assign(s, parseDecl(e.attrs.style));
    return s;
  };
  const stopsOf = (g: El): { at: number; color: string }[] => {
    let st = g.kids.filter((k) => k.tag === "stop");
    if (!st.length) { const href = (g.attrs.href || g.attrs["xlink:href"] || "").replace(/^#/, ""); const o = ids.get(href); if (o) return stopsOf(o); }
    return st.map((k) => { const s = { ...k.attrs, ...(k.attrs.style ? parseDecl(k.attrs.style) : {}) }; const c = parseColor(s["stop-color"]) ?? "#000000", op = num(s["stop-opacity"], 1); const off = s.offset?.endsWith("%") ? parseFloat(s.offset) / 100 : num(s.offset, 0); return { at: Math.max(0, Math.min(1, off)), color: op < 0.999 ? c + h2(op * 255) : c }; });
  };
  const paintOf = (v: string | undefined, m: M, d: string, alpha: number): Paint | null => {
    if (!v) return null;
    const u = /url\(\s*['"]?#([^'")]+)['"]?\s*\)/.exec(v);
    if (u) {
      const g = ids.get(u[1]);
      if (!g) { warnings.push("missing gradient #" + u[1]); return { type: "solid", color: "#808080" }; }
      const stops = stopsOf(g); if (!stops.length) return null;
      const gm = mul(m, parseTransform(g.attrs.gradientTransform)), bb = g.attrs.gradientUnits === "userSpaceOnUse" ? null : pathBox(d);
      const unit = (x: string | undefined, d0: number, lo: number, hi: number) => { if (x === undefined) return bb ? lo + (hi - lo) * d0 : d0; const p = x.endsWith("%") ? parseFloat(x) / 100 : parseFloat(x); return bb ? lo + (hi - lo) * p : p; };
      if (g.tag === "linearGradient") {
        const P0 = bb ? [unit(g.attrs.x1, 0, bb.x0, bb.x1), unit(g.attrs.y1, 0, bb.y0, bb.y1)] : ap(gm, num(g.attrs.x1), num(g.attrs.y1));
        const P1 = bb ? [unit(g.attrs.x2, 1, bb.x0, bb.x1), unit(g.attrs.y2, 0, bb.y0, bb.y1)] : ap(gm, num(g.attrs.x2, 1), num(g.attrs.y2));
        return { type: "linear", x0: P0[0], y0: P0[1], x1: P1[0], y1: P1[1], stops };
      }
      const c = bb ? [unit(g.attrs.cx, 0.5, bb.x0, bb.x1), unit(g.attrs.cy, 0.5, bb.y0, bb.y1)] : ap(gm, num(g.attrs.cx, 0.5), num(g.attrs.cy, 0.5));
      const r = bb ? unit(g.attrs.r, 0.5, 0, Math.max(bb.x1 - bb.x0, bb.y1 - bb.y0)) : num(g.attrs.r, 0.5) * mscale(gm);
      return { type: "radial", cx: c[0], cy: c[1], r, stops };
    }
    const c = parseColor(v);
    return c ? { type: "solid", color: alpha < 0.999 ? c + h2(alpha * 255) : c } : null;
  };
  const hidden: string[] = [];
  const chains: number[][] = [], groupNames: Record<number, string> = {}; let gidN = 0;      // object maps (9d): each part's chain of <g> groups
  const visit = (e: El, m: M, inh: Record<string, string>, layer: string, op: number, ch: number[] = []) => {
    const s = styleOf(e, inh);
    if (e.attrs["data-t2-hidden"] === "1" && e.tag === "g" && !layer) { delete s.display; delete s.visibility; const nm0 = e.attrs["data-name"] || e.attrs.id || ""; if (nm0 && !hidden.includes(nm0)) hidden.push(nm0); }      // a Tooner layer saved hidden
    if (s.display === "none" || s.visibility === "hidden" || ["defs", "clipPath", "mask", "symbol", "style", "title", "desc", "metadata", "linearGradient", "radialGradient", "pattern", "filter", "marker"].includes(e.tag)) return;
    const mm = mul(m, parseTransform(e.attrs.transform)), o = op * num(s.opacity, 1), nm = layerName(e.attrs);
    if (e.tag === "g" || e.tag === "svg" || e.tag === "a") { const ch2 = e.tag === "g" ? [...ch, ++gidN] : ch; if (e.tag === "g" && nm) groupNames[gidN] = nm; for (const k of e.kids) visit(k, e === svg ? I : mm, s, layer || (e !== svg && e.tag === "g" ? nm || "" : ""), o, ch2); return; }
    if (e.tag === "use") { const ref = ids.get((e.attrs.href || e.attrs["xlink:href"] || "").replace(/^#/, "")); if (ref) visit(ref, mul(mm, [1, 0, 0, 1, num(e.attrs.x), num(e.attrs.y)]), s, layer, o, ch); return; }
    let d = "";
    const a = e.attrs;
    if (e.tag === "path") d = a.d || "";
    else if (e.tag === "rect") { const w = num(a.width), h = num(a.height); if (w > 0 && h > 0) d = rectD(num(a.x), num(a.y), w, h, num(a.rx, num(a.ry)), num(a.ry, num(a.rx))); }
    else if (e.tag === "circle") { const r = num(a.r); if (r > 0) d = ellipseD(num(a.cx), num(a.cy), r, r); }
    else if (e.tag === "ellipse") { const rx = num(a.rx), ry = num(a.ry); if (rx > 0 && ry > 0) d = ellipseD(num(a.cx), num(a.cy), rx, ry); }
    else if (e.tag === "polygon" || e.tag === "polyline") { const p = (a.points || "").split(/[\s,]+/).filter(Boolean).map(Number); if (p.length >= 4) { d = "M " + p.slice(0, 2).join(" "); for (let i = 2; i + 1 < p.length; i += 2) d += " L " + p[i] + " " + p[i + 1]; if (e.tag === "polygon") d += " Z"; } }
    else if (e.tag === "line") d = `M ${num(a.x1)} ${num(a.y1)} L ${num(a.x2)} ${num(a.y2)}`;
    else if (e.tag === "text") { warnings.push("text is not imported (convert text to outlines in Illustrator)"); return; }
    else if (e.tag === "image") { warnings.push("embedded images are not imported (vector shapes only)"); return; }
    else return;
    if (!d) return;
    const nd = normalizePath(d, mm);
    if (!nd) return;
    const fillV = s.fill ?? "#000000", fo = num(s["fill-opacity"], 1), so = num(s["stroke-opacity"], 1);
    const fill = e.tag === "line" || e.tag === "polyline" && fillV === "#000000" && !s.fill ? null : paintOf(fillV, mm, nd, fo);
    const sc = s.stroke && s.stroke !== "none" ? paintOf(s.stroke, mm, nd, so) : null;
    const stroke: Stroke | null = sc && sc.type === "solid" ? { color: sc.color, width: num(s["stroke-width"], 1) * mscale(mm) } : null;
    if (!fill && !stroke) return;
    parts.push({ name: nm || e.tag + " " + (parts.length + 1), layer: layer || "main", d: nd, fill, stroke, opacity: Math.max(0, Math.min(1, o)) }); chains.push(ch);
  };
  visit(svg, I, {}, "", 1);
  if (!parts.length) throw new Error("No vector shapes found in the SVG" + (warnings.length ? " (" + warnings[0] + ")" : ""));
  let box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  for (const p of parts) { const b = pathBox(p.d); box = { x0: Math.min(box.x0, b.x0), y0: Math.min(box.y0, b.y0), x1: Math.max(box.x1, b.x1), y1: Math.max(box.y1, b.y1) }; }
  // objects (9d): each part belongs to the outermost <g> smaller than ~30% of the picture (a tree, a rock, a cliff); a big part on its own
  // (sky, ground, water) or a see-through overlay (shading drawn over other parts) stays flat
  const area = (b: { x0: number; y0: number; x1: number; y1: number }) => Math.max(0, b.x1 - b.x0) * Math.max(0, b.y1 - b.y0), A = Math.max(1, area(box)), gbox = new Map<number, { x0: number; y0: number; x1: number; y1: number }>();
  parts.forEach((p, i) => { const b = pathBox(p.d); for (const g of chains[i]) { const q = gbox.get(g); gbox.set(g, q ? { x0: Math.min(q.x0, b.x0), y0: Math.min(q.y0, b.y0), x1: Math.max(q.x1, b.x1), y1: Math.max(q.y1, b.y1) } : b); } });
  parts.forEach((p, i) => {
    const see = p.opacity < 0.9 || (p.fill?.type === "solid" && p.fill.color.length > 7 && parseInt(p.fill.color.slice(7, 9), 16) < 230);
    const g = chains[i].find((q) => area(gbox.get(q)!) < A * 0.5);
    p.obj = see ? (g !== undefined ? "g" + g + "~" : "-") : g !== undefined ? "g" + g : area(pathBox(p.d)) < A * 0.5 ? "p" + i : "-";      // "~" = shading over that object: lit by its map, not part of its form
  });
  return { parts, warnings: [...new Set(warnings)], box, hidden, chains, groupNames, ...(svg.attrs["data-t2-cat"] ? { cat: svg.attrs["data-t2-cat"] } : {}) };
}
