// The ready-made stick person (phase C1): a biped rig with every view drawn - head, face (eyes slide round the head and hide from
// behind), a body that joins the shoulders and the hips (narrower from the side), stick limbs, hands, feet (round from the front, long from the side). Outlines that change
// between views have the same points in every view, so turning MORPHS smoothly.
import type { Geom, Id, Scene, SceneNode, ShapeNode } from "./types";
import { addNodes, uid } from "./doc";
import type { SubPath } from "./paths";
import { toD } from "./paths";
import { affInv, affMul, type Aff } from "./geom";
import { applyRigs, bipedBones, bipedOrder, poseBones, type Rig, type Views } from "./rig";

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
  // three tones: the near limbs, the body, the far limbs - so an arm in front of the body and crossing legs can be read
  const dark = lum < 0.45, bones = bipedBones(H), ink = dark ? "#f6f2e9" : "#1c1c24", far = dark ? "#b4bacb" : "#62626f", mid = dark ? "#d6d9e2" : "#363641", eye = "#1c1c24", skin = "#f6f2e9", lw = Math.max(3, H * 0.045), tone = (k: string) => (k.endsWith("L") ? far : ink);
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
    if (["upperArm", "forearm", "thigh", "shin"].includes(b.role)) shape(b.id, b.id, b.name, { type: "path", d: `M 0 0 L ${L.toFixed(2)} 0` }, null, { color: tone(b.id), width: lw }, M.get(b.id)!);
  }
  // hands: a ball at the hand; feet: a shoe per view (round from the front, long from the side)
  for (const sd of ["R", "L"] as const) {
    const hm = M.get(`ha${sd}`)!, hr = H * 0.034; shape(`ha${sd}`, `ha${sd}`, `Hand ${sd}`, path(egg(0, 0, hr, hr)), tone(sd), null, at(hm[4], hm[5]));
    const fm = M.get(`ft${sd}`)!, f = H * 0.03, g = (dx: number, rx: number) => path(egg(dx, f * 0.1, rx, f * 0.85, 0.8, 1));
    const v = per(g(0, f * 1.15), g(f * 0.7, f * 1.6), g(f * 1.05, f * 1.95), g(f * 0.6, f * 1.5), g(0, f * 1.15));
    shape(`ft${sd}`, `ft${sd}`, `Foot ${sd}`, v[0]!, tone(sd), null, at(fm[4], fm[5]), v);
  }
  // hips: they cover where the legs start; torso: from the hips to the shoulders, with the neck (narrow from the side)
  const cm = M.get("chest")!, hip = M.get("hips")!, w = lw / 2;
  const hp = (l: number, r: number) => path(egg(((l + r) / 2) * H, 0, ((r - l) / 2) * H + w, H * 0.05, 1, 1)), pv = per(hp(-0.07, 0.07), hp(-0.03, 0.06), hp(-0.025, 0.025), hp(-0.03, 0.06), hp(-0.07, 0.07));
  shape("hips", "hips", "Hips", pv[0]!, mid, null, at(hip[4], hip[5]), pv);
  const tor = (sl: number, sr: number, wl: number, wr: number, hl: number, hr: number): Geom => { const X = (v: number) => v * H, ys = -0.155 * H, yw = -0.02 * H, yh = 0.055 * H, yb = 0.1 * H, yn = -0.215 * H, c = (sl + sr) / 2, m = (hl + hr) / 2, k = 0.06 * H, n = 0.028 * H;
    return path({ closed: true, nodes: [
      { x: X(sr) + w, y: ys + w * 0.4, ix: 0, iy: -w * 1.1, ox: 0, oy: k * 0.7 }, { x: X(wr), y: yw, ix: X(sr - wr) * 0.12, iy: -k * 0.8, ox: 0, oy: k * 0.5 }, { x: X(hr) + w, y: yh, ix: 0, iy: -k * 0.4, ox: 0, oy: k * 0.6 }, { x: X(m), y: yb, ix: (X(hr - hl) / 2 + w) * 0.55, iy: 0, ox: -(X(hr - hl) / 2 + w) * 0.55, oy: 0 },
      { x: X(hl) - w, y: yh, ix: 0, iy: k * 0.6, ox: 0, oy: -k * 0.4 }, { x: X(wl), y: yw, ix: 0, iy: k * 0.5, ox: 0, oy: -k * 0.8 }, { x: X(sl) - w, y: ys + w * 0.4, ix: 0, iy: k * 0.7, ox: 0, oy: -w * 1.1 },
      { x: X(c * 0.3) - n, y: yn + 0.03 * H, ix: -X(sr - sl) * 0.2, iy: 0.006 * H, ox: 0, oy: -0.01 * H }, { x: X(c * 0.3) - n, y: yn, ix: 0, iy: 0.01 * H, ox: 0, oy: 0 }, { x: X(c * 0.3) + n, y: yn, ix: 0, iy: 0, ox: 0, oy: 0.01 * H }, { x: X(c * 0.3) + n, y: yn + 0.03 * H, ix: 0, iy: -0.01 * H, ox: X(sr - sl) * 0.2, oy: 0.006 * H },
    ] }); };
  const tv = per(tor(-0.138, 0.138, -0.1, 0.1, -0.066, 0.066), tor(-0.078, 0.116, -0.056, 0.092, -0.028, 0.058), tor(-0.028, 0.034, -0.05, 0.052, -0.026, 0.026), tor(-0.078, 0.116, -0.056, 0.092, -0.028, 0.058), tor(-0.138, 0.138, -0.1, 0.1, -0.066, 0.066));
  shape("chest", "chest", "Torso", tv[0]!, mid, null, at(cm[4], cm[5]), tv);
  // head + face (the eyes: two dots that slide round the head; the far one shrinks into the near one from the side; hidden from behind)
  const hm = M.get("head")!, hr = H * 0.11, hx = hm[4], hy = hm[5] - hr * 0.9;
  const hv = per(path(egg(0, 0, hr, hr)), path(egg(0, 0, hr * 0.97, hr)), path(egg(0, 0, hr * 0.93, hr)), path(egg(0, 0, hr * 0.97, hr)), path(egg(0, 0, hr, hr)));
  shape("head", "head", "Head", hv[0]!, skin, dark ? null : { color: ink, width: lw * 0.6 }, at(hx, hy), hv);
  const e = H * 0.014, eyes = (x1: number, r1: number, x2: number, r2: number) => path(egg(x1, -hr * 0.05, r1, e * 1.5), egg(x2, -hr * 0.05, r2, e * 1.5));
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
