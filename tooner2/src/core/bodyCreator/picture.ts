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
/** the inside of an SVG: the body in the key view (mirrored for the other side) */
export function bodyPicture(P: BodyParams, angle: number, def: BodyRigDef = bodyRigDef(P)): string {
  const { view, flip } = viewOf(angle), v = (Math.round(view / 45) * 45) as Slot, F = fullFace(P), S = def.S, by = new Map(def.parts.map((p) => [p.key, p])), joints = jointList(P, S), defs: string[] = [], pre = "bm" + (MN++).toString(36) + "_";
  const at = headSpot(S), [dx, dy] = headAt(S, v), f = F ? headFrag(F, v) : null, place = (q: string) => (q ? `<g transform="translate(${at.x + dx} ${at.chin + dy}) scale(${at.w})">${q}</g>` : "");
  const body = def.order[v].filter((k) => !(F && k === "head")).map((k) => { const p = by.get(k)!;
    return `<g data-part="${p.name}">` + p.layers.map((l) => { const g = l.geo[v]; if (!g) return ""; const jm = /^(Arm|Leg) [RL] line$|^Neck line$|^Torso line$/.test(l.name) ? joints.filter((q) => q.line === k) : []; let mask = "";
      if (jm.length) { const id = pre + k + v; mask = ` mask="url(#${id})"`;      // the line is hidden inside the part it joins, near the joint (core/outlineMerge.ts)
        defs.push(`<mask id="${id}" maskUnits="userSpaceOnUse" x="-2000" y="-2000" width="4000" height="4000"><rect x="-2000" y="-2000" width="4000" height="4000" fill="#fff"/>` + jm.map((q, i) => { const o = by.get(q.by)?.layers.find((x) => / line$/.test(x.name) && x.geo[v]?.closed)?.geo[v]; return o ? `<path d="${polyD(o.sp, true)}" fill="url(#${id}g${i})"/>` : ""; }).join("") + "</mask>" +
          jm.map((q, i) => { const j = prj(S.joints[q.bone], v); return `<radialGradient id="${id}g${i}" gradientUnits="userSpaceOnUse" cx="${j.x}" cy="${j.y}" r="${q.r}"><stop offset=".4" stop-color="#000"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>`; }).join("")); }
      return `<path d="${polyD(g.sp, g.closed)}" fill="${l.fill ?? "none"}"${l.stroke ? ` stroke="${l.stroke.color}" stroke-width="${Math.round(l.stroke.width * 10) / 10}" stroke-linejoin="round" stroke-linecap="round"` : ""}${mask}/>`; }).join("") + "</g>"; }).join("");
  const all = `<defs>${defs.join("")}</defs>${place(f?.back ?? "")}${body}${place(f?.front ?? "")}`; return flip ? `<g transform="scale(-1 1)">${all}</g>` : all;
}
export const bodyPictures = (P: BodyParams, angles: readonly number[]): string[] => { const d = bodyRigDef(P); return angles.map((a) => bodyPicture(P, a, d)); };
/** how far above the body's top the hair / hat may reach, and how wide long hair may be (the picture's box) */
export const pictureBox = (P: BodyParams): { up: number; side: number } => { const S = bodyRigDef(P).S, w = headSpot(S).w; return fullFace(P) ? { up: Math.max(0, w * 1.95 - (S.chin - S.top)), side: w * 1.0 } : { up: 0, side: 0 }; };
