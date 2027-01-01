// 360 Turn (owner 2026-12-21, mockup v2 "Build 360 Turn v2"): the made face turns like Cartoon Animator's 360 head - angle points
// (Quick 4 / Normal 9 / Advanced 25 / Full 360) holding each layer's Transform (move / turn / size / hide), Deform (a lattice or
// Perspective) and the layer order, blended smoothly between the points every frame (the same blending as the character's head turn:
// core/head360.ts, so the window's Preview and the character on the canvas move the same). Quick Head Turn Setup makes the points from
// the maximum angles (each part slides by its own amount, the far eye / brow narrow, the near ear comes round over the face, the far
// one goes behind - Auto Layering; Auto Masking clips the eyes, brows and mouth by the Face). Turning on a ball is optional (off).
// The record lives on the face (P.turn) with layer NAMES and moves in face widths; Apply turns it into the character's head settings.
import "../rig";      // (load order: the rig first, as in the app - head360 <-> faceSetup <-> lips import each other)
import type { Id } from "../types";
import { parseTransform, parseXML } from "../../gen/svg";
import { affApply, affInv, affMul, type Aff } from "../geom";
import { ballXf, dvAt, dvLayers, full, gridOf, isZero, latticeAt, orderAt, padPoints, pkey, ROLE_DEPTH, xfAff, xfAt, type Head360, type HGrid, type HLayout, type HPoint, type HXf, type QuickSet } from "../head360";
import { engine, type FaceParams } from "./index";
import { fragBox, warpFragFn, type Box } from "./ffdWarp";
// The iris (iris, pupil, shine) is a layer of its own INSIDE its eye: "Iris L / R". It turns with the eye, keeps under the lids and inside the
// eye's white, and takes its own move / size / bend / hide at a point on top (`inner`: where it sits in the eye's drawing).

export interface FcTurn {
  layout: HLayout; quick: QuickSet; ball?: boolean;
  pts: Record<string, HPoint>;      // xf / dv / order keyed by layer NAME (order container = "head"); moves in face widths
  mask: Record<string, boolean>;      // ✂ clipped by the Face (the same at every point, as Cartoon Animator)
  grid?: Record<string, HGrid>;      // each layer's lattice (Perspective for the Face by Quick setup; 4×4 when not set)
  ed?: Record<string, string[]>;      // the layers you changed at a point (✎ on its card)
  take?: { fps: number; hx: number[]; hy: number[] };      // ● Record: the mouse's head turn, written as Head keys on Apply
}
export const DEFAULT_MASK = ["Eye L", "Eye R", "Brow L", "Brow R", "Mouth", "Marks"];
export const defaultTurn = (): FcTurn => ({ layout: "9", quick: { r: 40, l: 40, u: 30, d: 15, mask: true, layer: true, hair: false }, ball: false, pts: {}, mask: Object.fromEntries(DEFAULT_MASK.map((n) => [n, true])) });
export const turnOf = (P: FaceParams): FcTurn => (P.turn as FcTurn | undefined) ?? defaultTurn();

// ---- the face split into its named layers (the same names as on the character) ----
type El = ReturnType<typeof parseXML>;
const esc = (v: string) => v.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
const ser = (e: El): string => `<${e.tag}${Object.entries(e.attrs).map(([k, v]) => ` ${k}="${esc(v)}"`).join("")}>${e.kids.map(ser).join("")}${e.text.trim() ? esc(e.text) : ""}</${e.tag}>`;
const PART_NAME: Record<string, string> = { hat: "Hat", glasses: "Glasses", horns: "Horns" };
export interface Split { order: string[]; frag: Record<string, string>; box: Record<string, Box>; skin: string; defs: string; W: number; Hf: number; cy: number; inner: Record<string, { of: string; frag: string; E: Aff }> }
const irisOpen = (n: string) => `<g data-iris="${n}">`;
let cacheKey = "", cacheVal: Split | null = null;
export function splitFace(P: FaceParams): Split {
  const { turn: _t, ...rest } = P; void _t; const key = JSON.stringify(rest);
  if (key === cacheKey && cacheVal) return cacheVal;
  const E = engine(), r = E.render(P, { id: "tn", layers: true }), G = r.G, doc = parseXML(r.svg), svg = doc.kids.find((k) => k.tag === "svg")!;
  const defs = svg.kids.filter((k) => k.tag === "defs" || k.tag === "clipPath").map(ser).join("");
  const order: string[] = [], frag: Record<string, string> = {}, inner: Split["inner"] = {}; let skin = "";
  const irisOf = (e: El, m: Aff): { up: El; i: number; E: Aff } | null => { for (let i = 0; i < e.kids.length; i++) { const q = e.kids[i]; if (q.attrs["data-part"] === "iris") return { up: e, i, E: m }; if (q.tag === "g") { const r = irisOf(q, affMul(m, parseTransform(q.attrs.transform) as Aff)); if (r) return r; } } return null; };
  const add = (n: string, s: string) => { if (!s) return; if (!frag[n]) { order.push(n); frag[n] = ""; } frag[n] += s; };
  const walk = (e: El) => {
    const L = e.attrs["data-layer"]; if (!L) { e.kids.forEach(walk); return; }
    for (const k of e.kids) {
      const side = k.attrs["data-side"], part = k.attrs["data-part"];
      if ((L === "Ears" || L === "Eyes" || L === "Brows") && side) { const nm = `${L.slice(0, -1)} ${+side < 0 ? "L" : "R"}`, ir = L === "Eyes" && !frag[nm] ? irisOf(k, parseTransform(k.attrs.transform) as Aff) : null;
        if (ir) { const el = ir.up.kids[ir.i], n2 = "Iris" + nm.slice(3); inner[n2] = { of: nm, frag: ser(el), E: ir.E }; ir.up.kids[ir.i] = { ...el, tag: "g", attrs: { "data-iris": n2 }, kids: [el], text: "" } as El; }
        add(nm, ser(k)); if (ir) { const n2 = "Iris" + nm.slice(3); order.push(n2); frag[n2] = ""; } continue; }
      if ((L === "Accessories" || L === "Creature FX") && part && PART_NAME[part]) { add(PART_NAME[part], ser(k)); continue; }
      if (L === "Face" && !skin && k.tag === "path" && k.attrs.fill && k.attrs.fill !== "none") skin = k.attrs.d;
      add(L, ser(k));
    }
  };
  walk(svg);
  const box: Record<string, Box> = {}; for (const n of order) { const q = inner[n], b = fragBox(q ? `<g transform="matrix(${q.E.join(" ")})">${q.frag}</g>` : frag[n]); if (b) box[n] = b; }
  let x0 = 1e9, x1 = -1e9; for (const [x] of G.dense as [number, number][]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); }
  cacheKey = key; cacheVal = { order, frag, box, skin, defs, W: x1 - x0, Hf: G.chinY - G.top, cy: (G.top + G.chinY) / 2, inner };
  return cacheVal;
}

// ---- Quick Head Turn Setup ----
const ROLE: Record<string, string> = { "Eye L": "eye", "Eye R": "eye", "Brow L": "brow", "Brow R": "brow", Nose: "nose", Mouth: "mouth", Marks: "blush", Beard: "mouth", Moustache: "mouth", "Hair front": "hairF", "Hair strands": "hairF", "Hair back": "hairB", Glasses: "extra", Hat: "extra", Horns: "extra", "Ear L": "ear", "Ear R": "ear", Face: "face" };
// how far each layer slides (face widths at the full turn), how far up / down, how much it narrows on the far side
const RULE: Record<string, { k: number; ky: number; sq?: number; sqn?: number }> = {
  Eye: { k: 0.25, ky: 0.18, sq: 0.55, sqn: 0.08 }, Brow: { k: 0.25, ky: 0.19, sq: 0.5, sqn: 0.08 }, Nose: { k: 0.36, ky: 0.22, sqn: 0.12 }, Mouth: { k: 0.23, ky: 0.18, sqn: 0.3 },
  Marks: { k: 0.15, ky: 0.15, sqn: 0.2 }, Beard: { k: 0.12, ky: 0.12, sqn: 0.15 }, Moustache: { k: 0.21, ky: 0.17, sqn: 0.25 }, "Hair front": { k: 0.09, ky: 0.07, sqn: 0.04 }, "Hair strands": { k: 0.07, ky: 0.05, sqn: 0.04 }, "Hair back": { k: -0.05, ky: -0.03 },
  Glasses: { k: 0.21, ky: 0.18, sqn: 0.2 }, Hat: { k: 0.05, ky: 0.05 }, "Hat back": { k: -0.03, ky: -0.02 }, Horns: { k: 0.1, ky: 0.08 }, "Creature FX": { k: 0.1, ky: 0.08 }, Accessories: { k: 0.2, ky: 0.15 },
};
const FEATURES = ["Eye L", "Eye R", "Brow L", "Brow R", "Nose", "Mouth", "Marks", "Beard", "Moustache", "Glasses", "Hair front"];
const r3 = (v: number) => Math.round(v * 1000) / 1000;
/** A pad point's angles: yaw (right +) and pitch (up +), in degrees. */
export function pointAngles(t: FcTurn, x: number, y: number): [number, number] {
  const q = t.quick, yaw = t.layout === "full" ? x * 90 : x * (x >= 0 ? q.r : q.l), pitch = y * (y >= 0 ? q.u : q.d);
  return [yaw, pitch];
}
/** Quick Head Turn Setup: every pad point of the layout made from the maximum angles (your ✎ points are kept unless `all`). */
export function quickTurn(P: FaceParams, t0: FcTurn, all = true): FcTurn {
  const S = splitFace(P), t: FcTurn = { ...t0, pts: {}, grid: { ...(t0.grid ?? {}), Face: "p" }, ...(all ? { ed: {} } : {}) };
  if (t0.quick.mask) t.mask = { ...Object.fromEntries(DEFAULT_MASK.map((n) => [n, true])), ...(all ? {} : t0.mask) };
  const names = S.order;
  for (const [x, y] of padPoints(t.layout)) {
    const key = pkey(x, y); if (key === "0:0") continue;
    if (!all && t0.ed?.[key]?.length && t0.pts[key]) { t.pts[key] = t0.pts[key]; continue; }
    const [yaw, pitch] = pointAngles(t, x, y), ay = Math.abs(yaw), sg = Math.sign(yaw), s = sg * Math.sin((Math.min(ay, 90) * Math.PI) / 180), as = Math.abs(s);
    const sp = Math.sin((-pitch * Math.PI) / 180);      // down +
    const back = ay >= 135, xf: Record<string, HXf> = {}, dv: Record<string, number[]> = {};
    for (const n of names) {
      if (n === "Face") { if (as > 1e-6 || Math.abs(sp) > 1e-6) { const v = new Array(16).fill(0); const relax = ay > 90 ? Math.max(0, 1 - (ay - 90) / 60) : 1;
        v[8] = r3(s * 0.08 * relax); v[9] = r3(sp * 0.05); v[12] = r3(s * 0.16 * relax); v[13] = r3(sp * 0.07);      // T, B middles: the face's middle and chin go with the turn
        if (s > 0) v[14] = r3(-0.04 * as * relax); else v[10] = r3(0.04 * as * relax);      // the near side bows out a little
        dv.Face = v; } continue; }
      const side = / L$/.test(n) ? -1 : / R$/.test(n) ? 1 : 0, base = n.replace(/ [LR]$/, "");
      if (base === "Ear") { const near = side * s < 0; xf[n] = { x: r3(near ? s * 0.17 : -s * 0.11), y: r3(-sp * 0.08), sx: r3(near ? 1 + 0.55 * as : 1 - 0.5 * as), ...(near || ay < 75 ? {} : { h: 1 }) }; continue; }
      const R = RULE[base]; if (!R) continue;
      const far = side ? side * s > 0 : false, sx = 1 - (side ? (far ? R.sq ?? 0 : R.sqn ?? 0) : R.sqn ?? 0) * as, o: HXf = { x: r3(s * R.k), y: r3(sp * R.ky), sx: r3(sx), sy: r3(1 - 0.1 * Math.abs(sp)) };
      if (t.ball && ROLE[n] && S.box[n]) {      // optional: the part on a ball (for round faces)
        const b = S.box[n], u = ((b[0] + b[2]) / 2) / (S.W / 2), v = (((b[1] + b[3]) / 2) - S.cy) / (S.Hf / 2), z = ballXf(u, v, ROLE_DEPTH[ROLE[n]] ?? 1, yaw, pitch);
        Object.assign(o, { x: r3(z.dx / 2), y: r3((z.dy * S.Hf) / 2 / S.W), sx: r3(z.sx), sy: r3(z.sy) }); if (z.hide) o.h = 1;
      }
      if ((far && (base === "Eye" || base === "Brow") && ay >= 85) || (back && FEATURES.includes(n))) o.h = 1;
      xf[n] = o;
    }
    const p: HPoint = { xf, ...(Object.keys(dv).length ? { dv } : {}) };
    if (t.quick.layer) {      // Auto Layering: the near ear over the face once it comes round; from behind the back hair over everything
      let ord = [...names]; const nearEar = s > 0 ? "Ear L" : "Ear R";
      if (ay >= 20 && ord.includes(nearEar) && ord.includes("Face")) { ord = ord.filter((q) => q !== nearEar); ord.splice(ord.indexOf("Face") + 1, 0, nearEar); }
      if (back && ord.includes("Hair back")) { ord = ord.filter((q) => q !== "Hair back"); ord.push("Hair back"); }
      if (ord.some((q, i) => q !== names[i])) p.order = { head: ord };
    }
    t.pts[key] = p;
  }
  return t;
}

/** The turn as a Head360 record keyed by layer names (frame "head"), for the shared blending. */
export const turnHead = (t: FcTurn): Head360 => ({ layout: t.layout, frame: "head", pts: t.pts, quick: t.quick, grid: t.grid ?? {} });

// ---- one frame: the face at a pad place (hx, hy), drawn as SVG ----
const fm = (m: Aff) => `matrix(${m.map((v) => Math.round(v * 1000) / 1000).join(" ")})`;
export interface LayerAt { name: string; T: Aff | null; bend: ((x: number, y: number) => [number, number]) | null; hide: boolean; own?: Aff | null }      // own: an iris' own move (T = with its eye's, where it is seen)
/** Every layer's place at (hx, hy): its move / turn / size (around its box centre) and its lattice bend. */
export function layersAt(P: FaceParams, t: FcTurn, hx: number, hy: number): { S: Split; order: string[]; at: Record<string, LayerAt> } {
  const S = splitFace(P), H = turnHead(t), order = orderAt(H, "head", hx, hy)?.filter((n) => S.frag[n] !== undefined) ?? S.order;
  for (const n of S.order) if (!order.includes(n)) order.push(n);
  const dvs = new Set(dvLayers(H)), at: Record<string, LayerAt> = {};
  for (const n of S.order) {
    const b = S.box[n], o0 = xfAt(H, n, hx, hy), o = { ...o0, x: o0.x * S.W, y: o0.y * S.W };
    let bend: LayerAt["bend"] = null;
    if (b && dvs.has(n)) { const g = gridOf(H, n), dv = dvAt(H, n, hx, hy); if (dv.some((v) => Math.abs(v) > 1e-6)) { const bw = b[2] - b[0] || 1, bh = b[3] - b[1] || 1; bend = (x, y) => { const m = latticeAt(g, dv, (x - b[0]) / bw, (y - b[1]) / bh); return [x + m[0] * bw, y + m[1] * bh]; }; } }
    at[n] = { name: n, T: isZero(o) || !b ? null : xfAff(o, (b[0] + b[2]) / 2, (b[1] + b[3]) / 2), bend, hide: o.h >= 0.5 };
  }
  for (const [n, q] of Object.entries(S.inner)) {      // an iris goes with its eye, and lies right in front of it
    const a = at[n], e = at[q.of]; if (a) { a.own = a.T; a.T = a.T && e?.T ? affMul(e.T, a.T) : a.T ?? e?.T ?? null; if (e?.hide) a.hide = true; }
    const i = order.indexOf(n); if (i >= 0) order.splice(i, 1); order.splice(order.indexOf(q.of) + 1, 0, n);
  }
  return { S, order, at };
}
/** a layer's drawing with the layers inside it (an eye with its iris) as they are at this point */
function fragWith(S: Split, n: string, at: Record<string, LayerAt>, tag: boolean): string {
  let s = S.frag[n];
  for (const [m, q] of Object.entries(S.inner)) { if (q.of !== n) continue; const whole = irisOpen(m) + q.frag + "</g>", a = at[m]; if (!s.includes(whole)) continue; let body = "";
    if (!a || !(a.hide && !at[n]?.hide)) { const Ei = affInv(q.E), b = a?.bend, f = b ? warpFragFn(q.frag, (x, y) => { const p = affApply(q.E, x, y), w = b(p[0], p[1]); return affApply(Ei, w[0], w[1]); }) : q.frag, T = a?.own ? affMul(affMul(Ei, a.own), q.E) : null; body = `<g${tag ? ` data-tl="${m}"` : ""}${T ? ` transform="${fm(T)}"` : ""}>${f}</g>`; }
    s = s.replace(whole, () => body); }
  return s;
}
export function turnSVG(P: FaceParams, hx: number, hy: number, opt: { id?: string; w?: number | string; h?: number | string; vb?: string; masked?: boolean; ghost?: [number, number][]; tag?: boolean } = {}): string {
  const t = turnOf(P), id = opt.id ?? "t", body = (hx0: number, hy0: number, pre: string) => {
    const { S, order, at } = layersAt(P, t, hx0, hy0), face = at.Face;
    const skinD = S.skin ? (face?.bend ? warpFragFn(`<path d="${S.skin}"/>`, face.bend) : `<path d="${S.skin}"/>`) : "";
    const clip = skinD ? `<clipPath id="${pre}fm">${face?.T ? `<g transform="${fm(face.T)}">${skinD}</g>` : skinD}</clipPath>` : "";
    const out = order.map((n) => { const a = at[n]; if (!a || a.hide || S.inner[n]) return ""; let s = fragWith(S, n, at, !!opt.tag); if (a.bend) s = warpFragFn(s, a.bend); if (a.T) s = `<g transform="${fm(a.T)}">${s}</g>`;
      s = opt.masked !== false && t.mask[n] && skinD ? `<g clip-path="url(#${pre}fm)">${s}</g>` : s; return opt.tag ? `<g data-tl="${n}">${s}</g>` : s; }).join("");
    return clip + out;
  };
  const S = splitFace(P), main = body(hx, hy, id + "_"), ghosts = (opt.ghost ?? []).map(([a, b], i) => `<g opacity="0.22" pointer-events="none">${body(a, b, id + "g" + i + "_").replace(/ data-tl="[^"]*"/g, "")}</g>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${opt.vb ?? "-200 -250 400 470"}" width="${opt.w ?? 400}" height="${opt.h ?? 470}">${S.defs}${ghosts}${main}</svg>`;
}
/** A point you can move: where a layer's box centre is at (hx, hy) (for dragging it in the window). */
export function layerCentre(P: FaceParams, hx: number, hy: number, n: string): [number, number] | null {
  const { S, at } = layersAt(P, turnOf(P), hx, hy), b = S.box[n]; if (!b) return null; const c: [number, number] = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
  return at[n]?.T ? affApply(at[n].T!, c[0], c[1]) : c;
}

// ---- edits at a point ----
const LR = (n: string) => n.replace(/ L$/, " \u0000").replace(/ R$/, " L").replace(/ \u0000$/, " R");
export function setPointXf(t: FcTurn, key: string, n: string, patch: HXf): FcTurn {
  const p = t.pts[key] ?? {}, xf = { ...(p.xf ?? {}), [n]: { ...(p.xf?.[n] ?? {}), ...patch } };
  return { ...t, pts: { ...t.pts, [key]: { ...p, xf } }, ed: { ...(t.ed ?? {}), [key]: [...new Set([...(t.ed?.[key] ?? []), n])] } };
}
export function setPointDv(t: FcTurn, key: string, n: string, dv: number[], g: HGrid): FcTurn {
  const p = t.pts[key] ?? {};
  return { ...t, grid: { ...(t.grid ?? {}), [n]: g }, pts: { ...t.pts, [key]: { ...p, dv: { ...(p.dv ?? {}), [n]: dv } } }, ed: { ...(t.ed ?? {}), [key]: [...new Set([...(t.ed?.[key] ?? []), n])] } };
}
export function setPointOrder(t: FcTurn, key: string, order: string[]): FcTurn { const p = t.pts[key] ?? {}; return { ...t, pts: { ...t.pts, [key]: { ...p, order: { head: order } } }, ed: { ...(t.ed ?? {}), [key]: [...new Set([...(t.ed?.[key] ?? []), "order"])] } }; }
export function resetPoint(t: FcTurn, key: string, n?: string): FcTurn {
  const pts = { ...t.pts }, ed = { ...(t.ed ?? {}) };
  if (!n) { delete pts[key]; delete ed[key]; }
  else { const p = { ...(pts[key] ?? {}) }; if (p.xf) { const x = { ...p.xf }; delete x[n]; p.xf = x; } if (p.dv) { const d = { ...p.dv }; delete d[n]; p.dv = d; } pts[key] = p; ed[key] = (ed[key] ?? []).filter((q) => q !== n); }
  return { ...t, pts, ed };
}
/** Mirror: the point onto its mirror point (x -> -x), left / right layers swapped, moves and lattices flipped. */
export function mirrorTurnPoint(t: FcTurn, key: string): FcTurn {
  const [x, y] = key.split(":").map(Number), to = pkey(-x, y), p = t.pts[key]; if (!p || to === key) return t;
  const xf: Record<string, HXf> = {}, dv: Record<string, number[]> = {};
  for (const [n, o] of Object.entries(p.xf ?? {})) xf[LR(n)] = { ...o, ...(o.x !== undefined ? { x: -o.x } : {}), ...(o.r !== undefined ? { r: -o.r } : {}) };
  for (const [n, v] of Object.entries(p.dv ?? {})) { const g = t.grid?.[n] ?? 4; dv[LR(n)] = mirDv(g, v); }
  const order = p.order?.head ? { head: p.order.head.map(LR) } : undefined;
  return { ...t, pts: { ...t.pts, [to]: { xf, ...(Object.keys(dv).length ? { dv } : {}), ...(order ? { order } : {}) } }, ed: { ...(t.ed ?? {}), [to]: Object.keys(xf) } };
}
function mirDv(g: HGrid, dv: number[]): number[] {
  const R = g === "p" ? [[0, 0], [1, 0], [1, 1], [0, 1], [0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]] : Array.from({ length: (g as number) * (g as number) }, (_, k) => [(k % (g as number)) / ((g as number) - 1), Math.floor(k / (g as number)) / ((g as number) - 1)]);
  const out = new Array(dv.length).fill(0);
  R.forEach(([u, v], k) => { const m = R.findIndex(([a, b]) => Math.abs(a - (1 - u)) < 1e-6 && Math.abs(b - v) < 1e-6); out[2 * m] = -dv[2 * k] || 0; out[2 * m + 1] = dv[2 * k + 1]; });
  return out;
}
/** Average: the point made from its neighbours' blend (what it would be with nothing set there). */
export function averageTurnPoint(t: FcTurn, key: string, P: FaceParams): FcTurn {
  const [x, y] = key.split(":").map(Number), without = { ...t, pts: { ...t.pts } }; delete without.pts[key];
  const H = turnHead(without), S = splitFace(P), xf: Record<string, HXf> = {};
  for (const n of S.order) { const o = xfAt(H, n, x, y); if (!isZero(o)) xf[n] = { x: o.x, y: o.y, r: o.r, sx: o.sx, sy: o.sy, ...(o.h >= 0.5 ? { h: 1 } : {}) }; }
  return { ...t, pts: { ...t.pts, [key]: { ...(t.pts[key] ?? {}), xf } } };
}
export { full };
/** The character's head settings from the face's turn: layer names -> node ids, face widths -> head units. */
export function toCharHead(t: FcTurn, frame: Id, ids: Record<string, Id>, width: number): Head360 {
  const id = (n: string) => ids[n], pts: Record<string, HPoint> = {};
  for (const [k, p] of Object.entries(t.pts)) {
    const xf: Record<Id, HXf> = {}, dv: Record<Id, number[]> = {};
    for (const [n, o] of Object.entries(p.xf ?? {})) if (id(n)) xf[id(n)] = { ...o, ...(o.x !== undefined ? { x: o.x * width } : {}), ...(o.y !== undefined ? { y: o.y * width } : {}) };
    for (const [n, v] of Object.entries(p.dv ?? {})) if (id(n)) dv[id(n)] = v;
    const order = p.order?.head ? { [frame]: p.order.head.filter((n) => !/^Iris [LR]$/.test(n)).map(id).filter(Boolean) } : undefined;      // (an iris lies inside its eye: it has no place of its own in the order)
    pts[k] = { ...(Object.keys(xf).length ? { xf } : {}), ...(Object.keys(dv).length ? { dv } : {}), ...(order ? { order } : {}), ...(p.w !== undefined ? { w: p.w } : {}) };
  }
  const grid: Record<Id, HGrid> = {}; for (const [n, g] of Object.entries(t.grid ?? {})) if (id(n)) grid[id(n)] = g;
  return { layout: t.layout, frame, pts, quick: { ...t.quick, hair: false }, grid, auto: false };
}

/** A pad point's name: Front, Right, Up-Left... (Full 360: Profile R / Back; 25: with its angles). */
export function pointName(t: FcTurn, x: number, y: number): string {
  if (!x && !y) return "Front";
  const [yaw, pitch] = pointAngles(t, x, y), V = pitch > 0 ? "Up" : pitch < 0 ? "Down" : "", H = yaw > 0 ? "Right" : yaw < 0 ? "Left" : "";
  if (t.layout === "full" && Math.abs(x) >= 2) return "Back" + (V ? " " + V : "");
  const half = t.layout === "25" || t.layout === "full" ? (Math.abs(x) % 1 || Math.abs(y) % 1 ? ` ${Math.round(Math.abs(yaw))}°` : "") : "";
  const prof = t.layout === "full" && Math.abs(x) === 1 ? "Profile " + (yaw > 0 ? "R" : "L") : "";
  return (prof || [V, H].filter(Boolean).join("-")) + (prof && V ? " " + V : "") + half;
}
