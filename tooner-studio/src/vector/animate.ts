// Time-varying appearance: width-point keyframes (stroke swelling, e.g. a bicep
// pump), keyframed paints (solid <-> gradient, stop colours) and bulge profiles.
import { easeU } from "../engine/keys";
import type { Ease } from "../engine/types";
import { widthAt, type Appearance, type AppearanceItem, type Paint, type Stop, type StrokeStyle, type WidthPt } from "./stroke";

export interface WidthKey { t: number; widths: WidthPt[]; ease?: Ease }
export interface PaintKey { t: number; paint: Paint; ease?: Ease }

function segment<K extends { t: number; ease?: Ease }>(keys: K[], t: number): [K, K, number] {
  const s = keys.slice().sort((a, b) => a.t - b.t);
  if (t <= s[0].t) return [s[0], s[0], 0];
  const last = s[s.length - 1];
  if (t >= last.t) return [last, last, 0];
  for (let i = 0; i < s.length - 1; i++) if (t >= s[i].t && t <= s[i + 1].t) {
    const u = (t - s[i].t) / Math.max(1e-6, s[i + 1].t - s[i].t);
    return [s[i], s[i + 1], easeU(s[i].ease, u)];
  }
  return [last, last, 0];
}
export function lerpWidths(a: WidthPt[], b: WidthPt[], w: number): WidthPt[] {
  if (w <= 0) return a.map((p) => ({ ...p }));
  if (w >= 1) return b.map((p) => ({ ...p }));
  const us = Array.from(new Set([...a.map((p) => p.u), ...b.map((p) => p.u), 0, 1])).sort((x, y) => x - y);
  return us.map((u) => {
    const [al, ar] = widthAt(a, u), [bl, br] = widthAt(b, u);
    return { u, l: al + (bl - al) * w, r: ar + (br - ar) * w };
  });
}
export function widthsAt(st: StrokeStyle, t: number): WidthPt[] {
  if (!st.widthKeys || !st.widthKeys.length) return st.widths;
  const [a, b, w] = segment(st.widthKeys, t);
  return lerpWidths(a.widths, b.widths, w);
}

const hex = (c: string) => { const m = /^#?([0-9a-f]{6})/i.exec(c); const n = m ? parseInt(m[1], 16) : 0; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const toHex = (v: number[]) => "#" + v.map((x) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, "0")).join("");
export const mixColor = (a: string, b: string, w: number) => { const A = hex(a), B = hex(b); return toHex(A.map((x, i) => x + (B[i] - x) * w)); };
// any paint as gradient stops (solid = two equal stops)
function stopsOf(p: Paint): Stop[] { return p.type === "solid" ? [{ o: 0, c: p.color }, { o: 1, c: p.color }] : p.stops; }
function stopAt(st: Stop[], o: number): string {
  const s = st.slice().sort((a, b) => a.o - b.o);
  if (o <= s[0].o) return s[0].c;
  for (let i = 0; i < s.length - 1; i++) if (o >= s[i].o && o <= s[i + 1].o) return mixColor(s[i].c, s[i + 1].c, (o - s[i].o) / Math.max(1e-6, s[i + 1].o - s[i].o));
  return s[s.length - 1].c;
}
export function lerpPaint(a: Paint, b: Paint, w: number): Paint {
  if (w <= 0) return a;
  if (w >= 1) return b;
  if (a.type === "solid" && b.type === "solid") return { type: "solid", color: mixColor(a.color, b.color, w) };
  const g = a.type !== "solid" ? a : (b as Exclude<Paint, { type: "solid" }>);
  const sa = stopsOf(a), sb = stopsOf(b);
  const os = Array.from(new Set([...sa.map((s) => s.o), ...sb.map((s) => s.o)])).sort((x, y) => x - y);
  const ga = a.type !== "solid" ? a : null, gb = b.type !== "solid" ? b : null;
  const ang = (ga?.angle ?? gb!.angle) + ((gb?.angle ?? ga!.angle) - (ga?.angle ?? gb!.angle)) * w;
  const pt = (k: "p0" | "p1") => {
    const pa = ga?.[k] || gb?.[k], pb = gb?.[k] || ga?.[k];
    return pa && pb ? ([pa[0] + (pb[0] - pa[0]) * w, pa[1] + (pb[1] - pa[1]) * w] as [number, number]) : undefined;
  };
  return { type: w < 0.5 ? (ga ? ga.type : g.type) : gb ? gb.type : g.type, angle: ang, stops: os.map((o) => ({ o, c: mixColor(stopAt(sa, o), stopAt(sb, o), w) })), p0: pt("p0"), p1: pt("p1") };
}
export function paintAt(paint: Paint, keys: PaintKey[] | undefined, t: number): Paint {
  if (!keys || !keys.length) return paint;
  const [a, b, w] = segment(keys, t);
  return lerpPaint(a.paint, b.paint, w);
}
// appearance at time t (resolves width and paint keyframes)
export function appearanceAt(ap: Appearance, t: number): Appearance {
  if (!ap.items.some((i) => (i.kind === "stroke" && i.widthKeys?.length) || i.paintKeys?.length)) return ap;
  return { items: ap.items.map((i) => itemAt(i, t)) };
}
export function itemAt<T extends AppearanceItem>(i: T, t: number): T {
  let r = i;
  if (i.paintKeys?.length) r = { ...r, paint: paintAt(i.paint, i.paintKeys, t) };
  if (i.kind === "stroke" && i.widthKeys?.length) r = { ...r, widths: widthsAt(i as StrokeStyle, t) } as T;
  return r;
}

// a muscle bulge on a stroke: swells the width around u0
export function bulgeWidths(widths: WidthPt[], u0: number, size: number, amount: number): WidthPt[] {
  if (amount <= 0) return widths;
  const us = new Set([0, 1, ...widths.map((p) => p.u)]);
  for (const k of [-2, -1.4, -0.9, -0.5, -0.2, 0, 0.2, 0.5, 0.9, 1.4, 2]) { const u = u0 + k * size; if (u > 0 && u < 1) us.add(u); }
  return [...us].sort((a, b) => a - b).map((u) => {
    const [l, r] = widthAt(widths, u), g = 1 + amount * Math.exp(-(((u - u0) / size) ** 2) * 1.6);
    return { u, l: l * g, r: r * g };
  });
}
export const bulgeGain = (t: number, amount: number, u0 = 0.5, size = 0.28) => 1 + amount * Math.exp(-(((t - u0) / size) ** 2) * 1.6);
