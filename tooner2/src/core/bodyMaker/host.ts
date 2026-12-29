// 🧍 What the builder page (docs/prototypes/dexter/builder, opened by ui/bodyMaker.tsx) asks the app for in its Body mode: the front drawing
// of a body as editable points, small pictures, the test views, sliders and models of a style. Everything goes over as plain data.
import { emptyScene } from "../doc";
import { geomBox } from "../geom";
import { applyRigs, setRig, type Rig, type Slot } from "../rig";
import { shapesOf } from "../myChars";
import { skinMode } from "../skin";
import type { Paint, Scene } from "../types";
import { drawBody, drawPlain } from "./draw";
import { HANDS } from "./hands";
import { applyOrder, carrier, editKey, ownLines, segs, type XY } from "./edit";
import { GROUPS, OUTFITS, TAKES, dressIn, keepOutfits, mixOutfit, myOutfits, outfitOf, sameClothes, type Outfit, type Take } from "./outfits";
import { addBody, paintOf, patOf } from "./scene";
import { FOOT_KINDS, HAND_KINDS, modelOf, newSpec, randomSpec, slider0, slidersOf, STYLES, styleOf, type BodySpec, type StyleId } from "./styles";

export const TEST_POSES: { n: string; r: Partial<Rig> }[] = [
  { n: "Stand", r: {} }, { n: "Walk", r: { fw: { uaR: -28, faR: 12, uaL: 30, faL: 40, thR: 28, shR: -6, thL: -20, shL: -34 } } }, { n: "Run", r: { fw: { chest: 10, uaR: -48, faR: 80, uaL: 42, faL: 88, thR: 62, shR: -62, thL: -24, shL: -72 } } },
  { n: "Sit", r: { fw: { uaR: 24, faR: 34, uaL: 24, faL: 34, thR: 84, shR: -84, thL: 84, shL: -84 } } }, { n: "Wave", r: { pose: { uaR: 88, faR: 62, uaL: 14, faL: -38 }, sprite: {} } }, { n: "Arms up", r: { pose: { uaR: 150, uaL: -150 } } },
];
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;"), r2 = (v: number) => Math.round(v * 100) / 100;
/** a pattern fill as an SVG pattern (the same tiles as the canvas: core/geom.ts drawPattern) */
export function patternSvg(id: string, p: Extract<Paint, { type: "pattern" }>, cx: number, cy: number, z = 1): string {
  const s = p.scale * z, q = Math.max(0.02, Math.min(1, p.size)), c = esc(p.color), two = p.kind === "checker", w = two ? 2 * s : s;
  const tile = p.kind === "dots" ? `<circle cx="${r2(s / 2)}" cy="${r2(s / 2)}" r="${r2((q * s) / 2)}" fill="${c}"/>` : p.kind === "stripes" ? `<rect width="${r2(q * s)}" height="${r2(s)}" fill="${c}"/>` : p.kind === "checker" ? `<path d="M0 0H${r2(s)}V${r2(s)}H0ZM${r2(s)} ${r2(s)}H${r2(2 * s)}V${r2(2 * s)}H${r2(s)}Z" fill="${c}"/>` : `<path d="M${r2(s / 2)} 0V${r2(s)}${p.kind === "grid" ? `M0 ${r2(s / 2)}H${r2(s)}` : ""}" stroke="${c}" stroke-width="${r2(q * s * 0.5)}"/>`;
  return `<pattern id="${id}" patternUnits="userSpaceOnUse" width="${r2(w)}" height="${r2(w)}" patternTransform="translate(${r2(cx)} ${r2(cy)}) rotate(${p.angle})">${p.bg ? `<rect width="${r2(w)}" height="${r2(w)}" fill="${esc(p.bg)}"/>` : ""}${tile}</pattern>`;
}
/** the body as it really is on the canvas, as SVG shapes (bends as outlines) */
export const picture = (spec: BodySpec, view = 0, pose = 0): string => svgOf(() => { const a = addBody(emptyScene(), spec, 0, 0); return [applyRigs(setRig(a.scene, a.id, (r) => ({ ...r, ...TEST_POSES[pose].r, view }))), a.id]; });
/** a part of a scene as SVG shapes */
export function svgOf(make: () => [Scene, string]): string {
  const was = skinMode.mesh; skinMode.mesh = false;
  try {
    const [s, id] = make(); let defs = ""; const k = "bp" + Math.random().toString(36).slice(2, 7);
    const body = shapesOf(s, id).paths.map((p, i) => { let fill = p.fill, clip = ""; if (p.clip) { defs += `<clipPath id="${k}c${i}"><path d="${esc(p.clip)}"/></clipPath>`; clip = ` clip-path="url(#${k}c${i})"`; }
      if (p.paint && p.W && (p.paint.type === "linear" || p.paint.type === "radial")) { const q = p.paint, st = q.stops.map((z) => `<stop offset="${z.at}" stop-color="${esc(z.color)}"/>`).join(""), M = `gradientUnits="userSpaceOnUse" gradientTransform="matrix(${p.W.map(r2).join(" ")})"`; defs += q.type === "linear" ? `<linearGradient id="${k}g${i}" ${M} x1="${r2(q.x0)}" y1="${r2(q.y0)}" x2="${r2(q.x1)}" y2="${r2(q.y1)}">${st}</linearGradient>` : `<radialGradient id="${k}g${i}" ${M} cx="${r2(q.cx)}" cy="${r2(q.cy)}" r="${r2(q.r)}">${st}</radialGradient>`; fill = `url(#${k}g${i})`; }
      if (p.paint?.type === "pattern" && p.W) { const b = geomBox({ type: "path", d: p.d }), z = Math.hypot(p.W[0], p.W[1]); defs += patternSvg(`${k}p${i}`, p.paint, (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, z); fill = `url(#${k}p${i})`; }
      // (a free gradient: its middle colour, then every colour point as a soft oval)
      let over = ""; if (p.paint?.type === "freeform" && p.W) { const q = p.paint, W = p.W, b = geomBox({ type: "path", d: p.d }), R = Math.max(b.x1 - b.x0, b.y1 - b.y0) * 0.42, n = q.points.length, mid = "#" + [1, 3, 5].map((c) => Math.round(q.points.reduce((s, z) => s + parseInt(z.color.slice(c, c + 2), 16), 0) / n).toString(16).padStart(2, "0")).join(""); fill = mid; defs += `<clipPath id="${k}f${i}"><path d="${esc(p.d)}"/></clipPath>`;
        q.points.forEach((z, j) => { defs += `<radialGradient id="${k}f${i}_${j}"><stop offset="0" stop-color="${esc(z.color)}"/><stop offset=".45" stop-color="${esc(z.color)}" stop-opacity=".75"/><stop offset="1" stop-color="${esc(z.color)}" stop-opacity="0"/></radialGradient>`; const x = W[0] * z.x + W[2] * z.y + W[4], y = W[1] * z.x + W[3] * z.y + W[5]; over += `<ellipse cx="${r2(x)}" cy="${r2(y)}" rx="${r2(R * (z.rx ?? 1))}" ry="${r2(R * (z.ry ?? 1))}" transform="rotate(${r2(z.rot ?? 0)} ${r2(x)} ${r2(y)})" fill="url(#${k}f${i}_${j})"/>`; }); over = `<g clip-path="url(#${k}f${i})">${over}</g>`; }
      const blur = p.blur ? ` style="filter:blur(${r2(p.blur / 2)}px)"` : "", el = `<path d="${esc(p.d)}" fill="${esc(fill)}" stroke="${esc(p.stroke)}" stroke-width="${r2(p.w)}" stroke-linejoin="round" stroke-linecap="round"${p.op < 1 ? ` opacity="${r2(p.op)}"` : ""}${blur}/>`; const all = clip ? `<g${clip}>${el + over}</g>` : el + over; if (!p.hide) return all; defs += `<mask id="${k}h${i}" maskUnits="userSpaceOnUse" x="-400" y="-700" width="800" height="900"><rect x="-400" y="-700" width="800" height="900" fill="#fff"/><path d="${esc(p.hide)}" fill="#000"/></mask>`; return `<g mask="url(#${k}h${i})">${all}</g>`; }).join("");
    return (defs ? `<defs>${defs}</defs>` : "") + body;
  } finally { skinMode.mesh = was; }
}
export interface Pt { x: number; y: number; s: number; l: number; ho?: XY; hi?: XY }
/** a path as the builder's points; hide(i) = this curve shows no line */
export function points(d: string, hide?: (a: XY, b: XY) => boolean): { pts: Pt[]; closed: boolean } {
  const L = segs(d)[0], S = L.S, n = S.length, at = (i: number): Pt => { const q = S[i % n], p = i > 0 || L.closed ? S[(i - 1 + n) % n] : null, o: XY = i < n ? [q[1][0] - q[0][0], q[1][1] - q[0][1]] : [0, 0], v: XY = i < n ? q[0] : S[n - 1][3], h: XY = p ? [p[2][0] - p[3][0], p[2][1] - p[3][1]] : [0, 0];
    const a = Math.hypot(...o), b = Math.hypot(...h), same = a > 0.4 && b > 0.4 && (o[0] * h[0] + o[1] * h[1]) / (a * b) < -0.98, end = !L.closed && (i === 0 || i === n); return { x: r2(v[0]), y: r2(v[1]), s: same || end ? 1 : 0, l: i < n && hide?.(S[i][0], S[i][3]) ? 2 : 0, ho: o.map(r2) as XY, hi: h.map(r2) as XY }; };
  return { pts: Array.from({ length: L.closed ? n : n + 1 }, (_, i) => at(i)), closed: L.closed };
}
const SIDE: Record<string, string> = { arm_R: "Right arm", arm_L: "Left arm", hand_R: "Right hand", hand_L: "Left hand", leg_R: "Right leg", leg_L: "Left leg", foot_R: "Right foot", foot_L: "Left foot", torso: "Body", hips: "Hips", neck: "Neck", outer: "Jacket / coat", outer_low: "Coat tails" };
export interface FrontPart { ws?: number[]; lc?: string; op?: number; bl?: number; id: string; n: string; grp: string; t: "fill" | "ink"; closed: boolean; pts: Pt[]; a: string; w: number; ck: string; col: string; of?: string; in?: string; paint?: Paint }
/** the drawing you change: the front without your changes, or another angle with what the front gave it; every shape with its line, back to front */
export function front(spec: BodySpec, v: Slot = 0): { parts: FrontPart[]; chin: number } {
  const B = v ? drawBody(spec, v) : applyOrder(drawPlain(spec), spec.ed), out: FrontPart[] = [], hand = spec.hand | 0, kind = spec.hk ?? "natural";
  for (const k of B.order[v]) { const p = B.parts.find((q) => q.key === k); if (!p) continue; const done = new Set<unknown>(), id = (q: string) => editKey(p.key, q, hand, kind); let last: string | undefined;
    for (const q of p.prims) { const d = q.v[v]; if (!d || done.has(q) || q.shade || !segs(d).length) continue; const nm = SIDE[p.key] ?? p.key, name = q.name.toLowerCase() === nm.split(" ").pop()!.toLowerCase() ? nm : `${nm}: ${q.name.toLowerCase()}`;
      if (q.fill) { const L = ownLines(p, q, v); L.forEach((l) => done.add(l)); const E = new Set<string>(); L.forEach((l) => segs(l.v[v]!).forEach((z) => z.S.forEach((s) => { const K = (a: XY, b: XY) => `${Math.round(a[0] * 10)},${Math.round(a[1] * 10)}|${Math.round(b[0] * 10)},${Math.round(b[1] * 10)}`; E.add(K(s[0], s[3])); E.add(K(s[3], s[0])); })));
        const P = points(d, (a, b) => !E.has(`${Math.round(a[0] * 10)},${Math.round(a[1] * 10)}|${Math.round(b[0] * 10)},${Math.round(b[1] * 10)}`)); last = id(q.key); out.push({ id: last, n: name, grp: nm, t: "fill", ...P, a: d, w: L[0]?.line ?? 0, ck: q.fill, col: paintOf(spec, q.fill), ...(q.paint && v ? { paint: q.paint } : {}), ...(q.mask ? { in: id(q.mask) } : {}) }); }
      else out.push({ id: id(q.key), n: name, grp: nm, t: "ink", ...points(d), a: d, w: q.line ?? 1, ck: q.ink ?? "ink", col: q.ink ? paintOf(spec, q.ink) : spec.col.ink, ...(q.mask ? { in: id(q.mask) } : {}), ...(last ? { of: last } : {}) }); } }
  return { parts: out, chin: B.chin };
}
/** your points carried onto the outline as it is after a slider moved */
export function carryPts(pts: Pt[], a: string, b: string): Pt[] { const f = carrier(a, b); return pts.map((p) => { const v: XY = [p.x, p.y], q = f(v), h = (o?: XY): XY | undefined => { if (!o) return undefined; const z = f.from([p.x + o[0], p.y + o[1]], v); return [r2(z[0] - q[0]), r2(z[1] - q[1])]; }; return { ...p, x: r2(q[0]), y: r2(q[1]), ...(p.ho ? { ho: h(p.ho) } : {}), ...(p.hi ? { hi: h(p.hi) } : {}) }; }); }

const cache = new Map<string, string>();
const thumb = (spec: BodySpec, key: string): string => { let t = cache.get(key); if (cache.size > 700) cache.clear(); if (!t) cache.set(key, (t = `<svg viewBox="-84 -262 168 268" xmlns="http://www.w3.org/2000/svg">${picture(spec)}</svg>`)); return t; };
const handPic = (spec: BodySpec, i: number): string => { const p = drawPlain(spec).parts.find((q) => q.key === "hand_R")!, c = p.sheet![i], X = c.prims.flatMap((z) => segs(z.d).flatMap((q) => q.S.map((s) => s[0]))), x0 = Math.min(...X.map((v) => v[0])), x1 = Math.max(...X.map((v) => v[0])), y0 = Math.min(...X.map((v) => v[1])), y1 = Math.max(...X.map((v) => v[1])), z = Math.max(x1 - x0, y1 - y0) * 1.16;
  return `<svg viewBox="${r2((x0 + x1 - z) / 2)} ${r2((y0 + y1 - z) / 2)} ${r2(z)} ${r2(z)}" xmlns="http://www.w3.org/2000/svg">${c.prims.map((q) => `<path d="${q.d}" fill="${q.line ? "none" : q.paint?.type === "solid" ? q.paint.color : paintOf(spec, q.fill ?? "skin")}" stroke="${q.line ? spec.col.ink : "none"}" stroke-width="${q.line ?? 0}" stroke-linejoin="round" stroke-linecap="round"/>`).join("")}</svg>`; };
/** the body in an outfit as a small picture (without your own drawings: they stay on, whatever it wears) */
const wearPic = (spec: BodySpec, q: Outfit, take: Take): string => { const { ed, ...s } = spec; void ed; const d = dressIn({ ...s, hand: 0 }, q, take); return thumb(d, JSON.stringify(d)); }, outfit = (id: string) => [...myOutfits(), ...OUTFITS].find((q) => q.id === id);
/** what the builder page gets */
export const bodyHost = {
  styles: () => STYLES.map((s) => ({ id: s.id, n: s.name, note: s.note, clothes: s.clothes, pic: thumb(newSpec(s.id), s.id) })),
  models: (id: StyleId) => styleOf(id).models.map((q) => ({ id: q.id, n: q.n, note: q.note, pic: thumb(newSpec(id, q.id), id + q.id) })),
  model: (s: BodySpec) => modelOf(s).id,
  sliders: (id: StyleId) => slidersOf(id).map((q) => ({ k: q.k, l: q.l, grp: q.grp, tip: q.tip, d: slider0(q) })),
  hands: (s: BodySpec) => HANDS.map((h, i) => ({ n: h.n, g: h.g, pic: handPic(s, i) })),
  handKinds: HAND_KINDS, footKinds: FOOT_KINDS, poses: TEST_POSES.map((q) => q.n),
  newSpec, random: (id: StyleId) => randomSpec(id), front, carryPts, picture, colour: (s: BodySpec, ck: string) => paintOf(s, ck as never),
  groups: [...GROUPS, "Mine"], takes: TAKES,
  outfits: (s: BodySpec, g: string, take: Take = "all") => (g === "Mine" ? myOutfits() : OUTFITS.filter((q) => q.g === g)).map((q) => ({ id: q.id, n: q.n, pic: wearPic(s, q, take), on: sameClothes(dressIn(s, q, take), s) })),
  dress: (s: BodySpec, id: string, take: Take = "all") => { const q = outfit(id); return q ? dressIn(s, q, take) : s; }, mix: (s: BodySpec) => mixOutfit(s),
  keepOutfit: (s: BodySpec, n: string) => { keepOutfits([...myOutfits(), outfitOf(s, n, "my" + Date.now().toString(36))]); }, dropOutfit: (id: string) => keepOutfits(myOutfits().filter((q) => q.id !== id)),
  /** another body in the clothes you chose (the clothes a body type comes with do not go along) */
  sameWear: (from: BodySpec, to: BodySpec) => (!styleOf(from.style).clothes || sameClothes(from, newSpec(from.style, from.model)) ? to : dressIn(to, outfitOf(from, "", ""))),
  pattern: (s: BodySpec, ck: string) => patOf(s, ck as never), patternSvg,
};
export type BodyHost = typeof bodyHost;
