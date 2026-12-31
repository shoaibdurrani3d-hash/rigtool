// 😀 What the builder page gets to make an EXPRESSION of a face (ui/exprMaker.tsx): the same screen, sliders and drawing tools as the Face
// Creator (host.ts), with the tabs of the features only. The face under it is the character's own; the lids and the look have sliders of
// their own, and a wink or one raised brow is made with "Which eye" / "Which brow".
import type { Id, Scene } from "../types";
import { applyRigs, setRig } from "../rig";
import { emptyScene } from "../doc";
import { affInv, affMul, worldAff, type Aff } from "../geom";
import { addBody, bodyParts } from "../bodyMaker/scene";
import { newSpec } from "../bodyMaker/styles";
import { svgOf, type FrontPart } from "../bodyMaker/host";
import { putFace } from "../composer";
import { exprOf, installExp, ownVals, startP } from "../faceExpr";
import { realP } from "../faceDraw";
import { TEMPLATE_STYLES, type Template } from "../faceKeys";
import { engine, type Ctl, type FaceParams } from "./index";
import { faceHost, type FaceCtl, type FaceSpec } from "./host";
import { fcHeadOf } from "./toScene";
import { FACE_W, FACE_Y } from "./edit";

interface Base { s: Scene; id: Id; M: Aff }
const BASES = new WeakMap<object, Base>();
/** the face on a body of its own, for pictures */
function baseOf(P0: FaceParams): Base { let b = BASES.get(P0); if (!b) { const q = addBody(emptyScene(), newSpec("shapes"), 0, 0), s = putFace(q.scene, q.id, P0), h = fcHeadOf(s, q.id)!, w = (s.nodes[h].extra as { fcW?: number }).fcW ?? 60, k = FACE_W / w; b = { s, id: q.id, M: affMul([k, 0, 0, k, 0, FACE_Y], affInv(worldAff(s, s.nodes[h], false))) }; BASES.set(P0, b); } return b; }
function shot(b: Base, s: Scene, vals: Record<string, number>, view = 0): string {
  const fv = Object.fromEntries(Object.entries(vals).filter(([, v]) => v > 0).map(([k, v]) => [k.slice(6), v])), svg = svgOf(() => { const t = applyRigs(setRig(s, b.id, (r) => ({ ...r, view, fv }))), nodes = { ...t.nodes }; for (const q of bodyParts(t, b.id)) nodes[q] = { ...nodes[q], visible: false }; return [{ ...t, nodes }, b.id]; }); return `<g transform="matrix(${b.M.join(" ")})">${svg}</g>`;
}
const PICS = new WeakMap<object, Map<string, string>>(), frame = (g: string) => `<svg viewBox="-98 -232 196 196" width="100%" height="100%">${g}</svg>`;
const pic = (P0: FaceParams, key: string, make: () => string): string => { let m = PICS.get(P0); if (!m) PICS.set(P0, (m = new Map())); let q = m.get(key); if (!q) { try { q = frame(make()); } catch (e) { console.error(e); q = frame(""); } if (m.size > 90) m.clear(); m.set(key, q); } return q; };
/** a small picture of this face with an expression made by hand / a ready one */
export const exprPic = (P0: FaceParams, o: { n: string; p: Record<string, unknown>; b: Record<string, unknown> }): string => pic(P0, JSON.stringify(o), () => { const b = baseOf(P0), s = installExp(b.s, b.id, o); return shot(b, s, ownVals(s, b.id, o.n)); });
export const readyPic = (P0: FaceParams, vals: Record<string, number>): string => pic(P0, JSON.stringify(vals), () => { const b = baseOf(P0); return shot(b, b.s, vals); });

const num = (k: string, l: string, a: number, b: number, h: string, grp: string, P: FaceParams): FaceCtl => ({ k, l, h, grp, t: "r", a, b, d: 0, v: Number((P as Record<string, unknown>)[k] ?? 0) });
const side = (k: string, l: string, h: string, grp: string, P: FaceParams): FaceCtl => ({ k, l, h, grp, t: "s", o: ["both", "left", "right"], v: (P as Record<string, unknown>)[k] ?? "both" });
export interface ExprStart { n: string; pic: string; P: FaceParams }
/** the page's host for expressions of the face P0 on this character */
export function exprHost(sc: Scene, char: Id, P0: FaceParams, mine: { n: string; P: FaceParams; pic: string }[]) {
  const starts: ExprStart[] = [{ n: "As drawn", pic: readyPic(P0, {}), P: P0 }, ...Object.values(TEMPLATE_STYLES).flat().filter((t: Template) => t.name !== "Neutral").flatMap((t: Template) => { const P = startP(sc, char, t); if (!P) return []; return [{ n: t.name, P, pic: exprPic(P0, exprOf(t.name + " ", P0, P)) }]; }), ...mine];
  const plain = (s: FaceSpec, side0 = 1): FaceSpec => ({ ...s, P: realP(s.P, side0) }), only = (P: FaceParams, k: string) => String((P as Record<string, unknown>)[k] ?? "both");
  return {
    ...faceHost, expr: true, tabs: [["xstart", "Start"], ["feyes", "Eyes"], ["xbrows", "Brows"], ["xnose", "Nose"], ["xmouth", "Mouth"], ["shape", "Shape"]], startsX: () => starts.map((q, i) => ({ id: String(i), n: q.n, pic: q.pic })), startX: (i: number) => structuredClone(starts[i].P),
    /** both eyes as they will be: each looks its own way, a wink closes one */
    front(s: FaceSpec): { parts: FrontPart[]; chin: number } {
      const pt = (g: string) => g.split("/")[0], R = faceHost.front(plain(s, 1)), own = faceHost.front({ ...s, P: P0 }), e = only(s.P, "xEyes"), b = only(s.P, "xBrows"), look = Number((s.P as Record<string, unknown>).xLook ?? 0), L = look ? faceHost.front(plain(s, -1)) : R, brows = b !== "both" || Object.keys(exprOf("x", P0, s.P).p).some((k) => /brow/i.test(k)) ? b : e;
      const from = (g: string) => (g === "Eye_L" ? (e === "right" ? own : L) : g === "Eye_R" ? (e === "left" ? own : R) : g === "Brow_L" ? (brows === "right" ? own : R) : g === "Brow_R" ? (brows === "left" ? own : R) : /^(Nose|Mouth)$/.test(g) ? R : own), done = new Set<string>(), out: FrontPart[] = [];      // (hair, cheeks and the head stay as they are: an expression does not change them)
      for (const p of own.parts) { const g = pt(p.id); if (done.has(g)) continue; done.add(g); out.push(...from(g).parts.filter((q) => pt(q.id) === g)); } return { ...R, parts: structuredClone(out) };
    },
    picture(s: FaceSpec, view = 0): string { const b = baseOf(P0), P = { ...s.P, ...(s.ed ? { ed: s.ed } : {}) } as FaceParams, o = exprOf("now", P0, P), q = installExp(b.s, b.id, o); return shot(b, q, ownVals(q, b.id, "now"), view); },
    ctls(s: FaceSpec, tab: string): FaceCtl[] {
      const E = engine(), P = s.P, all = (t: string, g: string): FaceCtl[] => faceHost.ctls(plain(s), t).filter((c) => c.grp === g).map((c) => { const q = (E.S as Ctl[]).find((z) => z.k === c.k), v = Number((P as Record<string, unknown>)[c.k]); return c.t === "r" && q && Number.isFinite(v) ? { ...c, v, a: Math.min(q.a!, v), b: Math.max((q as { max?: number }).max ?? q.b!, v) } : { ...c, v: (P as Record<string, unknown>)[c.k] }; });      // (an expression may go further than the style's own faces do)
      if (tab === "eyes") return [side("xEyes", "Which eye", "Lids and look", "Eyes", P), num("xShut", "Close the eyes", 0, 1, "Lids and look", "Eyes", P), num("xLow", "Lower lid up (smile)", 0, 1, "Lids and look", "Eyes", P), num("xAng", "Lids: angry to sad", -1, 1, "Lids and look", "Eyes", P), num("xArc", "Closed as a smile", 0, 1, "Lids and look", "Eyes", P), num("xLook", "Both eyes look left / right", -1, 1, "Lids and look", "Eyes", P), ...all("eyes", "Eyes")];
      if (tab === "brows") return [side("xBrows", "Which brow", "", "Brows", P), ...all("eyes", "Brows")]; if (tab === "nose") return all("mid", "Nose"); if (tab === "mouth") return all("mid", "Mouth"); return [];
    },
  };
}
