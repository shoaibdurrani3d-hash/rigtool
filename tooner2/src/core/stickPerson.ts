// The ready-made stick person (phase C1): a biped rig with every view drawn - head, face (eyes slide round the head and hide from
// behind), torso (narrower from the side), stick limbs, hands, feet (round from the front, long from the side). Outlines that change
// between views have the same points in every view, so turning MORPHS smoothly.
import type { Geom, Id, Scene, SceneNode, ShapeNode } from "./types";
import { addNodes, uid } from "./doc";
import type { SubPath } from "./paths";
import { toD } from "./paths";
import { affInv, affMul, type Aff } from "./geom";
import { SLOTS, applyRigs, bipedBones, bipedOrder, poseBones, type Rig, type Slot, type Views } from "./rig";

const K = 0.5523;
// an ellipse as 4 bezier nodes (clockwise from the right); w0 / w1 = width at the top / bottom (an egg when they differ)
function egg(cx: number, cy: number, rx: number, ry: number, top = 1, bot = 1): SubPath {
  return { closed: true, nodes: [
    { x: cx + rx, y: cy, ix: 0, iy: -K * ry, ox: 0, oy: K * ry },
    { x: cx, y: cy + ry, ix: K * rx * bot, iy: 0, ox: -K * rx * bot, oy: 0 },
    { x: cx - rx, y: cy, ix: 0, iy: K * ry, ox: 0, oy: -K * ry },
    { x: cx, y: cy - ry, ix: -K * rx * top, iy: 0, ox: K * rx * top, oy: 0 },
  ] };
}
const path = (...sp: SubPath[]): Geom => ({ type: "path", d: toD(sp) });
const per = <V>(f: V, q: V, s: V, qb: V, b: V): Views => ({ 0: f, 45: q, 90: s, 135: qb, 180: b }) as never;

export function addStickPerson(s: Scene, x: number, y: number, H = 300, name = "Stick person"): { scene: Scene; id: Id } {
  // the lines are dark on a light background and light on a dark one (a dark stick figure vanishes on the dark default canvas)
  const bg = s.frame.bg ?? "#1b2a4a", m = /^#?([0-9a-f]{6})/i.exec(bg), v = m ? parseInt(m[1], 16) : 0x1b2a4a, lum = (0.299 * ((v >> 16) & 255) + 0.587 * ((v >> 8) & 255) + 0.114 * (v & 255)) / 255;
  const bones = bipedBones(H), ink = lum < 0.45 ? "#f3efe6" : "#1c1c24", eye = "#1c1c24", skin = "#f4efe6", shirt = "#e9eef5", lw = Math.max(2.5, H * 0.02);
  const rig: Rig = { bones, parts: [], view: 0, pose: {}, template: "biped" };
  const M = poseBones(rig, 0), cid = uid("ch"), parts: ShapeNode[] = [], keyOf = new Map<string, Id>();
  const shape = (key: string, bone: string, nm: string, geom: Geom, fill: string | null, stroke: { color: string; width: number } | null, at: Aff, views?: Views) => {
    const id = uid("p"), n: ShapeNode = { id, kind: "shape", name: nm, parent: cid, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, geom,
      fill: fill ? { type: "solid", color: fill } : null, stroke: stroke ? { ...stroke } : null, ...(views ? { extra: { views } as never } : {}) };
    parts.push(n); keyOf.set(key, id);
    rig.parts.push({ node: id, bone, bind: affMul(affInv(M.get(bone)!), at) });
  };
  const at = (bx: number, by: number): Aff => [1, 0, 0, 1, bx, by];
  // limbs: lines along their bone (bound with no offset)
  for (const b of bones) {
    const L = b.rest[0]!.len;
    if (["upperArm", "forearm", "thigh", "shin"].includes(b.role)) shape(b.id, b.id, b.name, { type: "path", d: `M 0 0 L ${L.toFixed(2)} 0` }, null, { color: ink, width: lw }, M.get(b.id)!);
  }
  // hands: a dot at the hand; feet: a shoe per view (round from the front, long from the side)
  for (const sd of ["R", "L"] as const) {
    const hm = M.get(`ha${sd}`)!, hr = H * 0.022; shape(`ha${sd}`, `ha${sd}`, `Hand ${sd}`, path(egg(0, 0, hr, hr)), skin, { color: ink, width: lw * 0.8 }, at(hm[4], hm[5]));
    const fm = M.get(`ft${sd}`)!, f = H * 0.03, g = (dx: number, rx: number) => path(egg(dx, -f * 0.35, rx, f * 0.42, 0.8, 1));
    const v = per(g(0, f * 0.75), g(f * 0.45, f * 1.05), g(f * 0.8, f * 1.3), g(f * 0.3, f * 0.95), g(0, f * 0.75));
    shape(`ft${sd}`, `ft${sd}`, `Foot ${sd}`, v[0]!, ink, null, at(fm[4], fm[5]), v);
  }
  // torso: an egg, narrower from the side
  const cm = M.get("chest")!, tw = H * 0.13, th = H * 0.17, cy0 = cm[5] - H * 0.0;
  const tor = (rx: number, dx: number) => path(egg(dx, 0, rx, th, 0.85, 1.1));
  const tv = per(tor(tw, 0), tor(tw * 0.86, H * 0.005), tor(tw * 0.68, H * 0.012), tor(tw * 0.86, -H * 0.005), tor(tw, 0));
  shape("chest", "chest", "Torso", tv[0]!, shirt, { color: lum < 0.45 ? "#1c1c24" : ink, width: lw }, at(cm[4], cy0 - H * 0.15 - th * 0.15), tv);      // the torso hangs from the shoulders (the chest bone starts low, at the waist)
  // head + face (the eyes: two dots that slide round the head; the far one shrinks into the near one from the side; hidden from behind)
  const hm = M.get("head")!, hr = H * 0.11, hx = hm[4], hy = hm[5] - hr * 0.9;
  const hv = per(path(egg(0, 0, hr, hr)), path(egg(0, 0, hr * 0.97, hr)), path(egg(0, 0, hr * 0.93, hr)), path(egg(0, 0, hr * 0.97, hr)), path(egg(0, 0, hr, hr)));
  shape("head", "head", "Head", hv[0]!, skin, { color: lum < 0.45 ? "#1c1c24" : ink, width: lw }, at(hx, hy), hv);
  const e = H * 0.012, eyes = (x1: number, r1: number, x2: number, r2: number) => path(egg(x1, -hr * 0.05, r1, e * 1.3), egg(x2, -hr * 0.05, r2, e * 1.3));
  const fv = per(eyes(-hr * 0.35, e, hr * 0.35, e), eyes(hr * 0.05, e * 0.8, hr * 0.6, e), eyes(hr * 0.72, e * 0.05, hr * 0.72, e), null, null);
  shape("face", "head", "Face", fv[0]!, eye, null, at(hx, hy), fv);
  // a second shape set on the face: eyes closed (the same points, flattened) - the Shape slider blinks
  const shut = (x1: number, r1: number, x2: number, r2: number) => path(egg(x1, -hr * 0.05, r1 * 1.2, e * 0.18), egg(x2, -hr * 0.05, r2 * 1.2, e * 0.18));
  const fc = per(shut(-hr * 0.35, e, hr * 0.35, e), shut(hr * 0.05, e * 0.8, hr * 0.6, e), shut(hr * 0.72, e * 0.05, hr * 0.72, e), null, null);
  (parts[parts.length - 1].extra as { sets?: Views[]; setNames?: string[] }).sets = [fc]; (parts[parts.length - 1].extra as { setNames?: string[] }).setNames = ["Eyes closed"];
  rig.order = bipedOrder((k) => keyOf.get(k));
  const group: SceneNode = { id: cid, kind: "group", name, parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x, y, rot: 0, sx: 1, sy: 1 }, children: [], extra: { rig } as never };
  let sc = addNodes(s, [group]);
  sc = addNodes(sc, parts, cid);
  return { scene: applyRigs(sc), id: cid };
}
export const VIEW_SLOTS = SLOTS as readonly Slot[];
