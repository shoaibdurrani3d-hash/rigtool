// D3b: mouth drawings for a Face Creator face. Its head has ONE mouth drawing (closed), so "Open" could only stretch the lips and never
// opened. This draws the same face's mouth again with the Face Creator's own sliders (open, round, corners, width) and puts the drawings in
// the Mouth layer as elements, named like the lip-sync set - so the webcam, the Face Puppet, the Face Key Editor and the Lips all use them.
import type { Id, Scene, SceneNode } from "./types";
import { applyRigs, rigOf, setRig } from "./rig";
import { boxInParent } from "./head360";
import { defaultExp, expList, featureLayer, fxOf, VISEMES, type Exp } from "./faceSetup";
import { faceParamsFor, faceToLayers } from "./faceCreator/toScene";
import type { FaceParams } from "./faceCreator";

type G = SceneNode & { children: Id[] };
const num = (v: unknown, d: number) => (typeof v === "number" ? v : d);
// each mouth = changes on the face's own mouth sliders (w = × its width)
const SHAPES: [string, { open?: number; round?: number; corners?: number; w?: number; teeth?: number; lips?: number }][] = [
  ["Smile", { corners: 0.95, w: 1.12 }], ["Smile Open", { open: 0.8, round: 0.15, corners: 1, w: 1.18, teeth: 0.5 }], ["Frown", { corners: -0.8, w: 0.96 }],
  ["AEI", { open: 0.85, round: 0.4, w: 0.98 }], ["O", { open: 0.85, round: 1, w: 0.68, teeth: 0.2 }], ["U", { open: 0.3, round: 1, w: 0.58, teeth: 0.1 }], ["QW", { open: 0.42, round: 1, w: 0.52, teeth: 0.1 }], ["EE", { open: 0.4, round: 0, corners: 0.4, w: 1.16, teeth: 0.9 }],
  ["BMP", { lips: 0.6, w: 0.94 }], ["FV", { open: 0.18, round: 0.1, teeth: 1, w: 0.96 }], ["L", { open: 0.5, round: 0.4, w: 0.9 }], ["TH", { open: 0.34, round: 0.3, teeth: 0.8, w: 0.96 }], ["N", { open: 0.3, round: 0.2 }], ["CDGKNRSTXYZ", { open: 0.34, round: 0.15, teeth: 0.9, w: 1.04 }], ["CHJSH", { open: 0.42, round: 0.7, teeth: 0.8, w: 0.8 }],
];
const HAS_SPR = (e: Exp | undefined) => !!e && Object.values(e.layers).some((l) => l.spr !== undefined);
/** Does this character's mouth swap drawings? */
export const mouthSwaps = (s: Scene, charId: Id): boolean => { const fx = fxOf(s, charId); return fx?.mode.mouth === "sprite" && Object.values(fx.exp.mouth ?? {}).some(HAS_SPR); };

export function ensureMouths(s0: Scene, charId: Id): Scene {
  const fx = fxOf(s0, charId), P = fx ? faceParamsFor(s0, charId) : null, L = fx && featureLayer(s0, charId, "mouth"); if (!fx || !P || !L || P.look === "dexter" || mouthSwaps(s0, charId)) return s0;
  // the head straight and at rest: the drawings are made in the layer's own space
  const r0 = rigOf(s0.nodes[charId])!, s = applyRigs(setRig(s0, charId, (r) => ({ ...r, fv: {}, fk: {}, hx: 0, hy: 0 }))), M = s.nodes[L.id] as G; if (M?.kind !== "group" || !M.children.length) return s0;
  const get = (id: Id) => s.nodes[id], boxOf = (nodes: (id: Id) => SceneNode | undefined, id: Id) => { const n = nodes(id); return n ? boxInParent(nodes, n, n.t) : null; };
  const mouthOf = (q: FaceParams, tag: string) => { const f = faceToLayers(q, `${L.id}_${tag}`, 100), k = f.kids.find((i) => f.nodes[i].name === "Mouth"); return k ? { f, k, g: f.nodes[k] as G } : null; };
  // where the face's own mouth sits against a fresh drawing of it: size and place
  const ref = mouthOf(P, "ref"), a = ref && boxOf((i) => ref.f.nodes[i], ref.k), b = boxOf(get, L.id); if (!ref || !a || !b || a.x1 - a.x0 < 1e-3) return s0;
  const T = M.t, k = (b.x1 - b.x0) / (a.x1 - a.x0) / (Math.abs(T.sx) || 1), ox = ((b.x0 + b.x1) / 2 - T.x) / (T.sx || 1) - ((a.x0 + a.x1) / 2) * k, oy = ((b.y0 + b.y1) / 2 - T.y) / (T.sy || 1) - ((a.y0 + a.y1) / 2) * k;
  const nodes = { ...s.nodes }, textures = { ...(s.textures ?? {}) }, own = `${L.id}_Neutral`, kids: Id[] = [own];
  const grp = (id: Id, name: string, children: Id[], visible: boolean, t = { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }) => ({ id, kind: "group", name, parent: L.id, visible, locked: false, opacity: 1, depth: 1, t, children }) as unknown as SceneNode;
  nodes[own] = grp(own, "Neutral", M.children, true); for (const c of M.children) nodes[c] = { ...nodes[c], parent: own };
  const p = P as Record<string, unknown>, W = num(p.mouthW, 1), lipU = num(p.lipUp, 0.5), lipL = num(p.lipLow, 0.5);
  for (const [name, q] of SHAPES) {
    const m = mouthOf({ ...P, mouthOpen: q.open ?? 0, openRound: q.round ?? num(p.openRound, 0.3), corners: q.corners ?? num(p.corners, 0.05) * 0.5, mouthW: W * (q.w ?? 1), teethH: q.teeth ?? num(p.teethH, 0.45), ...(q.lips ? { lipUp: lipU * q.lips, lipLow: lipL * q.lips } : {}) } as FaceParams, name.replace(/\W/g, "")); if (!m) continue;
    const id = `${L.id}_m_${name.replace(/\W/g, "")}`, take = (i: Id) => { const n = m.f.nodes[i]; if (!n) return; nodes[i] = n; if (n.kind === "group") n.children.forEach(take); };
    m.g.children.forEach(take); for (const c of m.g.children) nodes[c] = { ...nodes[c], parent: id };
    nodes[id] = grp(id, name, m.g.children, false, { x: ox, y: oy, rot: 0, sx: k, sy: k }); kids.push(id); for (const x of m.f.textures) textures[x.id] = x;
  }
  nodes[L.id] = { ...M, children: kids } as SceneNode;
  let out: Scene = { ...s, nodes, textures };
  // the expressions: the drawing of that name (made defaults only - an expression you changed yourself stays yours)
  const exp: Record<string, Exp> = {}, fx1 = { ...fx, mode: { ...fx.mode, mouth: "sprite" as const } }, at = (nm: string) => kids.findIndex((i) => nodes[i].name === nm);
  const ALIAS: Record<string, string> = { Open: "AEI", Pucker: "U", Surprise: "O", Wide: "EE", Narrow: "BMP", Sad: "Frown" };
  for (const e of expList(fx1, "mouth")) {
    const was = fx.exp.mouth?.[e], made = defaultExp(s, charId, fx.frame, "mouth", e); if (was && JSON.stringify(was.layers) !== JSON.stringify(made.layers)) { exp[e] = was; continue; }
    const i = at(ALIAS[e] ?? e); exp[e] = i > 0 ? { layers: { [L.id]: { spr: i } } } : /^Sneer/.test(e) ? made : { layers: VISEMES.includes(e) ? {} : made.layers };
  }
  out = setRig(out, charId, (r) => ({ ...r, fx: { ...fx1, exp: { ...fx1.exp, mouth: exp } }, fv: r0.fv, fk: r0.fk, hx: r0.hx, hy: r0.hy }));
  return applyRigs(out);
}
