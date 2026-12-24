// Character Creator: the creator's pictures. The same layers the rig gets (bodyRigDef: clothes, shading, lines) as SVG in any key view, the
// lines merged at the joints as on the canvas, and the Face Creator head turned as the character turns it. A head's drawing is made once per
// face and view, then only moved and sized, so dragging a body slider stays quick.
import { emptyScene } from "../doc";
import { pathsSvg, putFace, slotParts } from "../composer";
import type { FaceParams } from "../faceCreator";
import { shapesOf } from "../myChars";
import { applyRigs, rigOf, setRig, type Slot } from "../rig";
import type { Id, Scene } from "../types";
import { polyD } from "./clothes";
import { effOf } from "./edits";
import { fullFace, headSpot } from "./face";
import { prj } from "./geom3";
import { PRESETS, viewOf, type BodyParams } from "./params";
import { addBodyChar, bodyRigDef, jointList, type BodyRigDef } from "./toRig";

interface Frag { back: string; front: string }
let ref: { scene: Scene; id: Id; S: BodyRigDef["S"] } | null = null;
const heads = new Map<string, { scene: Scene; views: Partial<Record<Slot, Frag>> }>();
const headAt = (S: BodyRigDef["S"], v: number) => { const p = prj(S.joints.head, v), q = prj(S.joints.head, 0); return [p.x - q.x, p.y - q.y]; };
/** the head in one key view, chin at 0,0 and 1 wide (back = long hair, drawn behind the body) */
function headFrag(F: FaceParams, v: Slot): Frag {
  if (!ref) { const B = { ...structuredClone(PRESETS.tvflat), face: {} }, r = addBodyChar(emptyScene(), 0, 0, B); ref = { ...r, S: bodyRigDef(B).S }; }
  const key = JSON.stringify(F); let h = heads.get(key);
  if (!h) { h = { scene: putFace(ref.scene, ref.id, F, headSpot(ref.S)), views: {} }; heads.set(key, h); if (heads.size > 60) heads.delete(heads.keys().next().value!); }
  let f = h.views[v]; if (f) return f;
  const at = headSpot(ref.S), [dx, dy] = headAt(ref.S, v), k = 1 / at.w, s = applyRigs(setRig(h.scene, ref.id, (r) => ({ ...r, view: v }))), back = new Set(["hair_back"]);
  const svg = (l: Id[]) => { const q = pathsSvg(l.flatMap((id) => shapesOf(s, id).paths)); return q.body ? `<defs>${q.defs}</defs><g transform="scale(${k}) translate(${-(at.x + dx)} ${-(at.chin + dy)})">${q.body}</g>` : ""; };
  const parts = slotParts(s, ref.id, "head").map((p) => p.node), ord = rigOf(s.nodes[ref.id])!.order?.[v] ?? parts; parts.sort((a, b) => ord.indexOf(a) - ord.indexOf(b));
  f = { back: svg(parts.filter((q) => back.has(s.nodes[q].name))), front: svg(parts.filter((q) => !back.has(s.nodes[q].name))) }; h.views[v] = f; return f;
}
let MN = 0;
/** the inside of an SVG: the body in the key view (mirrored for the other side). Every layer group has data-key = its layer (armR, torso, head...). */
export function bodyPicture(P0: BodyParams, angle: number, def: BodyRigDef = bodyRigDef(P0)): string {
  const P = def.P, { view, flip } = viewOf(angle), v = (Math.round(view / 45) * 45) as Slot, F = fullFace(P), S = def.S, E = def.ed[v], by = new Map(def.parts.map((p) => [p.key, p])), joints = jointList(P, S), defs: string[] = [], pre = "bm" + (MN++).toString(36) + "_";
  const at = headSpot(S), [dx, dy] = headAt(S, v), f = F ? headFrag(F, v) : null, HM = headMatrix(P0, def, v), place = (q: string, key: string) => (q ? `<g data-key="${key}" transform="matrix(${HM.map((x) => Math.round(x * 1e5) / 1e5).join(" ")})"><g transform="translate(${at.x + dx} ${at.chin + dy}) scale(${at.w})">${q}</g></g>` : "");
  const solid = (sp: [number, number][][]) => sp.filter((q) => q.some((p) => Math.abs(p[0] - q[0][0]) + Math.abs(p[1] - q[0][1]) > 0.05));      // an outline waiting as a point draws nothing
  const layer = (k: string): string => { const p = by.get(k)!;
    return `<g data-key="${k}" data-part="${p.name}">` + p.layers.map((l) => { const g = l.geo[v], sp = g ? solid(g.sp) : []; if (!g || !sp.length) return ""; const jm = /^(Arm|Leg) [RL] line$|^Neck line$|^Torso line$/.test(l.name) ? joints.filter((q) => q.line === k) : []; let mask = "";
      if (jm.length) { const id = pre + k + v; mask = ` mask="url(#${id})"`;      // the line is hidden inside the part it joins, near the joint (core/outlineMerge.ts)
        defs.push(`<mask id="${id}" maskUnits="userSpaceOnUse" x="-2000" y="-2000" width="4000" height="4000"><rect x="-2000" y="-2000" width="4000" height="4000" fill="#fff"/>` + jm.map((q, i) => { const o = by.get(q.by)?.layers.find((x) => / line$/.test(x.name) && x.geo[v]?.closed)?.geo[v]; return o ? `<path d="${polyD(o.sp, true)}" fill="url(#${id}g${i})"/>` : ""; }).join("") + "</mask>" +
          jm.map((q, i) => { const j = E.joint(q.bone); return `<radialGradient id="${id}g${i}" gradientUnits="userSpaceOnUse" cx="${j[0]}" cy="${j[1]}" r="${q.r}"><stop offset=".4" stop-color="#000"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>`; }).join("")); }
      return `<path d="${polyD(sp, g.closed)}" fill="${l.fill ?? "none"}"${l.stroke ? ` stroke="${l.stroke.color}" stroke-width="${Math.round(l.stroke.width * 10) / 10}" stroke-linejoin="round" stroke-linecap="round"` : ""}${mask}/>`; }).join("") + "</g>"; };
  // hair behind the head: at the very back, or where the angle's own order has it
  const own = P0.edits?.order?.[v], back = f?.back ? place(f.back, "hair") : "", hi = back && own?.includes("hair") ? own.indexOf("hair") : -1, after = hi > 0 ? new Set(own!.slice(0, hi)) : null, ord = def.order[v]; let hairAt = -1; if (after) ord.forEach((k, i) => { if (after.has(k)) hairAt = i; });
  const body = ord.map((k, i) => (F && k === "head" ? (E.hidden("head") ? "" : place(f!.front, "head")) : layer(k)) + (i === hairAt ? back : "")).join(""), all = `<defs>${defs.join("")}</defs>${hairAt < 0 ? back : ""}${body}`; return flip ? `<g transform="scale(-1 1)">${all}</g>` : all;
}
/** the hand edits of the head in one angle (it only moves, turns and sizes evenly: its own shape is the Face Creator's) */
export function headMatrix(P: BodyParams, def: BodyRigDef, v: Slot): [number, number, number, number, number, number] {
const E = def.ed[v], e = effOf({ ...def.P, morph: P.morph, edits: P.edits }, v, "head"), J = E.joint0("head"), to = E.joint("head"), a = (((e?.r ?? 0) + E.turn("head")) * Math.PI) / 180, k = e ? Math.sqrt(Math.abs(e.sx * e.sy)) : 1, c = Math.cos(a) * k, s = Math.sin(a) * k;
  return [c, s, -s, c, to[0] - c * J[0] + s * J[1], to[1] - s * J[0] - c * J[1]];
}
export const bodyPictures = (P: BodyParams, angles: readonly number[]): string[] => { const d = bodyRigDef(P); return angles.map((a) => bodyPicture(P, a, d)); };
/** how far above the body's top the hair / hat may reach, and how wide long hair may be (the picture's box) */
export const pictureBox = (P: BodyParams): { up: number; side: number } => { const S = bodyRigDef(P).S, w = headSpot(S).w; return fullFace(P) ? { up: Math.max(0, w * 1.95 - (S.chin - S.top)), side: w * 1.0 } : { up: 0, side: 0 }; };
