// 🙂 What the builder page gets to edit a Face Creator face (every style) with the same screen, tabs and tools as the shapes builder and the
// Body Creator: the styles, the sliders of the style, the face's shapes for the tools, and pictures of the turned head.
import "../rig";
import { applyRigs, setRig } from "../rig";
import { emptyScene } from "../doc";
import type { Paint, Scene } from "../types";
import { carryPts, points, svgOf, type FrontPart } from "../bodyMaker/host";
import { segs, type Edits, type XY } from "../bodyMaker/edit";
import { engine, randomCreature, type Ctl, type FaceParams } from "./index";
import { bandOf, FACE_STYLES, fixedIn, intoStyle, optsOf, randomFace, STYLE_BY, styleStarts, WHO } from "./styles";
import { faceToLayers, fcHeadOf } from "./toScene";
import { addBody, bodyParts } from "../bodyMaker/scene";
import { newSpec } from "../bodyMaker/styles";
import { putFace } from "../composer";
import { FACE_W, FACE_Y, faceShapes, layerKey } from "./edit";
import { affInv, affMul, worldAff } from "../geom";

export interface FaceSpec { style: string; name?: string; P: FaceParams; ed?: Edits; col?: Record<string, string> }
const plain = (P: FaceParams): FaceParams => { const { ed: _e, ...q } = P; void _e; return q; };
const styleId = (P: FaceParams) => (P.kind === "creature" ? "creature" : STYLE_BY[P.look] ? (P.look as string) : "stylised");
export const faceSpec = (P0: FaceParams | null, style = "cartoon"): FaceSpec => { const P = P0 ? { ...engine().defaults(), ...P0 } : { ...engine().defaults(), ...styleStarts(style)[0].p, kind: "human" as const }; return { style: styleId(P), P: plain(P), ...(P.ed ? { ed: P.ed as Edits } : {}) }; };
export const faceOfSpec = (s: FaceSpec): FaceParams => ({ ...s.P, ...(s.ed ? { ed: s.ed } : {}) });
const NAME: Record<string, string> = { "Eye L": "Left eye", "Eye R": "Right eye", "Ear L": "Left ear", "Ear R": "Right ear", "Brow L": "Left brow", "Brow R": "Right brow", Marks: "Cheeks, marks" };
/** what a shape is, in words */
function nameOf(P: FaceParams, layer: string, kind: string, color: string, i: number, blur: number): string {
  const c = color.slice(0, 7).toLowerCase(), is = (k: string) => typeof P[k] === "string" && P[k].slice(0, 7).toLowerCase() === c, L = NAME[layer] ?? layer; if (layer === "Face" && kind === "f" && !i) return "Face";
  if (/^Eye/.test(layer) && kind === "f") { if (!i) return `${L}: white`; if (is("eyeCol")) return `${L}: iris`; if (/^#(0|1)[0-9a-f](0|1)[0-9a-f](0|1)[0-9a-f]$/.test(c)) return `${L}: pupil`; if (c === "#ffffff") return `${L}: shine ${i}`; }
  if (layer === "Mouth" && kind === "f") { if (is("lipCol")) return "Mouth: lips"; if (c === "#ffffff") return "Mouth: teeth / shine"; } if (blur > 0.5) return `${L}: soft colour ${i + 1}`; return kind === "f" ? (i ? `${L}: shape ${i + 1}` : L) : `${L}: line ${i + 1}`;
}
const fronts = new Map<string, FrontPart[]>();
function front(s: FaceSpec): { parts: FrontPart[]; chin: number } {
  const key = JSON.stringify([s.P, s.ed?.over, s.ed?.po]), had = fronts.get(key); if (had) return { parts: structuredClone(had), chin: 0 };
  const L = faceToLayers({ ...s.P, ...(s.ed?.over || s.ed?.po ? { ed: { ed: {}, add: [], over: s.ed.over, po: s.ed.po } } : {}) }, "f", FACE_W, FACE_Y), F = faceShapes(L), out: FrontPart[] = [], nr: Record<string, number> = {};
  for (const f of F) { if (f.of) continue;      // (an outline drawn as its own ribbon is the line of its shape)
    const i = (nr[f.layer + f.kind] = (nr[f.layer + f.kind] ?? -1) + 1), n = /^Eye/.test(f.layer) && f.kind === "f" && f.paint && f.paint.type !== "solid" && f.op > 0.9 ? `${NAME[f.layer]}: iris` : nameOf(s.P, f.layer, f.kind, f.color || (f.paint?.type === "solid" ? f.paint.color : ""), i, f.blur), grp = NAME[f.layer] ?? f.layer, S = segs(f.a)[0].S, look = { ...(f.op < 0.995 ? { op: f.op } : {}), ...(f.blur > 0.2 ? { bl: f.blur } : {}) };
    if (f.kind === "l") { out.push({ id: f.key, n, grp, t: "ink", ...points(f.a), a: f.a, w: f.w, ws: f.ws, ck: "ink", col: f.color, paint: { type: "solid", color: f.color }, ...(f.in ? { in: f.in } : {}), ...look }); continue; }
    const on = f.edge?.on, P = points(f.a, f.w || !on ? undefined : (a: XY, b: XY) => { const j = S.findIndex((q) => Math.hypot(q[0][0] - a[0], q[0][1] - a[1]) < 0.02 && Math.hypot(q[3][0] - b[0], q[3][1] - b[1]) < 0.02); return j >= 0 && !on[j]; });
    out.push({ id: f.key, n, grp, t: "fill", ...P, a: f.a, w: f.w || f.edge?.w || 0, ck: "trim", col: f.paint?.type === "solid" ? f.paint.color : "#888888", paint: (f.paint ?? { type: "solid", color: "#888888" }) as Paint, lc: f.color || f.edge?.color, ...(f.in ? { in: f.in } : {}), ...look }); }
  if (fronts.size > 30) fronts.clear(); fronts.set(key, out); return { parts: structuredClone(out), chin: 0 };
}
// the head on a stick person, turned: exactly what the canvas shows
let made: { key: string; s: Scene; id: string; head: string; M: [number, number, number, number, number, number] } | null = null;
function picture(s: FaceSpec, view = 0): string {
  const P = faceOfSpec(s), key = JSON.stringify(P); if (made?.key !== key) { const b = addBody(emptyScene(), newSpec("shapes"), 0, 0), sc = putFace(b.scene, b.id, P), head = fcHeadOf(sc, b.id)!, w = (sc.nodes[head].extra as { fcW?: number }).fcW ?? 60, k = FACE_W / w, W = affInv(worldAff(sc, sc.nodes[head], false)); made = { key, s: sc, id: b.id, head, M: affMul([k, 0, 0, k, 0, FACE_Y], W) }; }      // (on a body, as it will be: with the back of its head)
  const m = made, svg = svgOf(() => { const t = applyRigs(setRig(m.s, m.id, (r) => ({ ...r, view }))), nodes = { ...t.nodes }; for (const q of bodyParts(t, m.id)) nodes[q] = { ...nodes[q], visible: false }; return [{ ...t, nodes }, m.id]; });
  return `<g transform="matrix(${m.M.join(" ")})">${svg}</g>`;
}
const pics = new Map<string, string>(), pic = (P: FaceParams, id: string): string => { const key = JSON.stringify(P); let t = pics.get(key); if (!t) { t = engine().render(P, { id: "h" + id.replace(/\W/g, ""), w: "100%", h: "100%", vb: "-185 -265 370 410" }).svg as string; if (pics.size > 260) pics.clear(); pics.set(key, t); } return t; };
const GROUP_TABS: Record<string, string[]> = { head: ["Global", "Head"], eyes: ["Eyes", "Brows"], mid: ["Nose", "Mouth", "Ears"], hair: ["Hair", "Facial hair"], more: ["Marks & accessories", "Creature FX"], look: ["Colour & shading"] };
export interface FaceCtl { k: string; l: string; h?: string; grp: string; t: "r" | "s" | "c" | "hair"; a?: number; b?: number; d?: number; v: unknown; step?: number; o?: string[]; sw?: string[]; auto?: boolean }
/** the settings of a tab, only what this style has */
function ctls(s: FaceSpec, tab: string): FaceCtl[] {
  const E = engine(), P = s.P, cre = P.kind === "creature", st = cre ? null : s.style, CRE = new Set(E.CREATURE_KEYS), out: FaceCtl[] = []; let h = "";
  for (const g of GROUP_TABS[tab] ?? []) { h = ""; for (const c of E.S as Ctl[]) { if (c.grp !== g) continue; if (c.h) h = c.h; if ((c.vis && !c.vis(P)) || (!cre && CRE.has(c.k)) || (!c.l && c.t !== "hair") || fixedIn(st, c.k, c.t)) continue; const base = { k: c.k, l: c.l ?? "", h, grp: g, v: P[c.k] };
    if (c.t === "r") { const b = bandOf(st, c.k), v = +P[c.k]; out.push({ ...base, t: "r", a: Math.min(b ? b[0] : c.a!, v), b: Math.max(b ? b[1] : c.b!, v), d: c.d, ...(c.step ? { step: c.step } : {}) }); }
    else if (c.t === "s") { const lo = optsOf(st, c.k), o = c.o!.filter((q) => q !== "custom" && (cre || !(E.CREATURE_OPTS[c.k] ?? []).includes(q)) && (!lo || lo.includes(q) || q === P[c.k])); if (o.length > 1) out.push({ ...base, t: "s", o }); }
    else if (c.t === "c") out.push({ ...base, t: "c", sw: c.sw as string[], auto: !!c.auto }); else if (c.t === "hair") out.push({ ...base, l: "Hair", t: "hair" }); } }
  return out;
}
export const faceHost = {
  face: true, flat: true, poses: ["Face"], angles: [0, 45, 90, 135, 180],
  styles: () => [...FACE_STYLES.map((q) => ({ id: q.id, n: q.n, note: q.hint, pic: pic({ ...engine().defaults(), ...styleStarts(q.id)[0].p }, q.id) })), { id: "creature", n: "Creature", note: "Zombies, demons, goblins: horns, fangs, slit eyes", pic: pic({ ...engine().defaults(), ...randomCreature(engine().defaults(), () => 0.42) }, "cre") }],
  who: WHO.map((q) => ({ id: q.id, n: q.n })),
  starts: (id: string, who: string) => (id === "creature" ? [] : styleStarts(id, who)).map((q, i) => ({ id: String(i), n: q.n, pic: pic({ ...engine().defaults(), ...q.p }, `${id}${who}${i}`) })),
  start: (id: string, who: string, i: number): FaceSpec => ({ style: id, P: { ...engine().defaults(), ...styleStarts(id, who)[i].p, kind: "human" } }),
  newSpec: (id: string): FaceSpec => (id === "creature" ? faceHost.random(id) : faceHost.start(id, "any", 0)),
  random: (id: string, who = "any"): FaceSpec => (id === "creature" ? { style: id, P: randomCreature(engine().defaults()) } : { style: id, P: { ...randomFace(id, who), kind: "human" } }),
  into: (s: FaceSpec, id: string): FaceSpec => (id === "creature" ? { ...s, style: id, P: { ...s.P, kind: "creature" } } : { ...s, style: id, P: { ...intoStyle(s.P, id), kind: "human" } }),
  ctls, hairs: (s: FaceSpec) => { const lo = s.style === "creature" ? null : optsOf(s.style, "hairStyle"); return engine().HAIR.filter((q) => !lo || lo.includes(q.n)).map((q) => ({ id: q.n, n: q.n, pic: pic({ ...s.P, hairStyle: q.n, hat: "none" }, "hr" + q.n) })); },
  front, picture, carryPts, colour: (s: FaceSpec, k: string) => (k === "skin" ? s.P.skin : k === "ink" ? "#33190f" : "#888888") as string,
  pattern: () => null, patternSvg: () => "", sliders: () => [], layerKey,
};
