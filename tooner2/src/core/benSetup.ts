// Ben's setup round (3D-A, owner 2026-12-14 "make them perfect by using pen FFD with proper curve shape hips"): what the 360 Angle
// Creator stores for Ben, the layered base character, so every library / 3D motion shows the right drawing for where each part points.
// Done as a recipe of the creator's own edits (Generate, Layer, pen edits = a3d outlines at a point, the bend's hip joint), not as data,
// so it follows Ben's art when that changes.
import type { Geom, Id, Scene } from "./types";
import { partBind, rigOf, setRig } from "./rig";
import { affInv } from "./geom";
import { generate, partsOf, setLay, setMethod, setRowBy, setWeight, setXf, shapesOf } from "./angle360Edit";
import { akey } from "./angle360";
import { geomToPaths, mapPaths, toD } from "./paths";

type Ex = { a3d?: Record<string, string>; a3e?: Record<string, 1> };
type Box = { x0: number; y0: number; x1: number; y1: number };
// a pen edit of a part's drawing at a point: every outline of the part moved by f (one box round the whole part, so a leg's cuff moves with it)
export function penEdit(s: Scene, part: Id, key: string, f: (x: number, y: number, box: Box) => [number, number]): Scene {
  const own = shapesOf(s, part).map((n) => [n, ((n.extra ?? {}) as Ex).a3d?.[key]] as const).filter((q): q is [typeof q[0], string] => !!q[1]);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [, d] of own) for (const p of geomToPaths({ type: "path", d } as Geom)) for (const v of p.nodes) { x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); }
  let out = s;
  for (const [n, d] of own) {
    const ex = (n.extra ?? {}) as Ex, d2 = toD(mapPaths(geomToPaths({ type: "path", d } as Geom), (x, y) => f(x, y, { x0, y0, x1, y1 }), 1));
    out = { ...out, nodes: { ...out.nodes, [n.id]: { ...out.nodes[n.id], extra: { ...ex, a3d: { ...ex.a3d, [key]: d2 }, a3e: { ...(ex.a3e ?? {}), [key]: 1 } } } as never } };
  }
  return out;
}
// points near (cx, cy) move by (dx, dy), softly less further out (radius r) - a corner tucked in / rounded
export const tuck = (cx: number, cy: number, dx: number, dy: number, r: number) => (x: number, y: number): [number, number] => {
  const w = Math.max(0, 1 - Math.hypot(x - cx, y - cy) / r), k = w * w * (3 - 2 * w); return [x + dx * k, y + dy * k];
};

export interface BenOpt { hideAway?: boolean; fw?: number; hip?: number; hipZone?: number; hipZoneFront?: number; hipZoneBack?: number }
export function benSetup(s0: Scene, id: Id, o: BenOpt = {}): Scene {
  // hips (Bend: hip joint): the top of each leg (the seat) stays with the pelvis and the thigh bends round the hip joint - a wide round
  // bend seen from the front (the thighs come toward you over round hips), a tight one from the side and back (the seat's corner, then a
  // flat underside along the seat); from straight behind the link fades out (core/rig.ts)
  let s = setRig(s0, id, (q) => ({ ...q, parts: q.parts.map((p) => /^th/.test(p.bone) && p.skin && o.hideAway !== false ? { ...p, skin: { ...p.skin, hideAway: true } } : p) }));      // a shin pointing straight away hides behind the knee (arms: with the arms step)
  s = setRig(s, id, (q) => ({ ...q, parts: q.parts.map((p) => /^th/.test(p.bone) && p.skin ? { ...p, skin: { ...p.skin, hip: o.hip ?? 0.25, hipZone: o.hipZone ?? 0.07, hipZoneFront: o.hipZoneFront ?? 0.3, hipZoneBack: o.hipZoneBack ?? 0.07 } } : p) }));
  s = generate(s, id, partsOf(s, id));      // ⚡ every part's angle points from the art
  s = setRig(s, id, (q) => ({ ...q, endsFollow: true }));      // owner 2026-12-14: hands / feet fixed to the forearm / shin end, turning with it (core/rig.ts poseBones)
  const R = rigOf(s.nodes[id]); if (!R) return s;
  const body = R.parts.find((p) => p.bone === "chest")?.node;
  for (const b of ["thL", "thR"]) {
    const leg = R.parts.find((p) => p.bone === b)?.node; if (!leg || !body) continue;
    // Sit at 45 / 90 / 135 (the thigh ▲ toward / across / ▼ away at those columns): the hoodie hem over the trouser top (☰ Layer)
    for (const k of [akey(45, 1), akey(90, 0), akey(135, -1)]) s = setLay(s, id, leg, k, { rel: "below", part: body });
  }
  // feet: the row by the SHIN (a foot on its toes behind a kneeling shin is not a standing foot). When the shin points (almost) straight
  // away the foot is behind the knee: hidden (Weight 0.25 = only then, not in a walk's back swing); when it points at the camera (a kneel
  // seen from behind) the sole faces us: a drawn sole at the knee
  for (const [b, sh] of [["ftL", "shL"], ["ftR", "shR"]] as const) {
    const ft = R.parts.find((p) => p.bone === b)?.node; if (!ft || !R.bones.some((q) => q.id === sh)) continue;
    s = setRowBy(s, id, ft, sh);
    { const k = akey(0, -1), leg = R.parts.find((p) => p.bone === (b === "ftL" ? "thL" : "thR"))?.node; s = setWeight(s, id, ft, k, o.fw ?? 0.25); if (leg) s = setLay(s, id, ft, k, { rel: "below", part: leg }); s = soleAt(s, id, ft, k, 0.55, 0.8, 0.6, -0.3); }      /* behind the knee: only the shoe's tip shows under it */
    for (const c of [135, 180]) {      // a kneel seen from behind: the shoe end-on (short), turned under the knee, over the leg; Weight 0.25 = only then
      const leg = R.parts.find((p) => p.bone === (b === "ftL" ? "thL" : "thR"))?.node, k = akey(c, 1);
      s = setWeight(s, id, ft, k, 0.25); if (leg) s = setLay(s, id, ft, k, { rel: "above", part: leg });
      s = soleAt(s, id, ft, k);      /* the sole toward the camera (drawn), the side shoe hidden there */
    }
  }
  // feet seen from the front / from behind (owner's reference: the toes at the camera, the heel from behind): Ben's turned-out side shoe
  // swapped for the shoe end-on at the level points of 0 and 180 - a rounded upper on its sole, under the ankle
  for (const b of ["ftL", "ftR"]) { const p = R.parts.find((q) => q.bone === b); if (!p) continue; const jx = affInv(partBind(R, p))[4]; for (const c of [0, 180]) s = endShoeAt(s, id, p.node, akey(c, 0), jx, c === 180); }
  // the far foot at the side views (a walk's passing shoe): below the near foot (☰ Layer) at level 45 / 90
  // (the side views show one fixed side far - 270 is drawn as 90 mirrored - and for Ben that is the right foot)
  { const fa = R.parts.find((p) => p.bone === "ftR")?.node, fb = R.parts.find((p) => p.bone === "ftL")?.node;
    if (fa && fb) for (const c of [45, 90]) s = setLay(s, id, fa, akey(c, 0), { rel: "below", part: fb }); }
  // arms reaching straight at the camera (Reach 0): the bend folds the sleeve into tips, so at the arm's ▲ 0 point it hides and the HAND
  // (its row by the UPPER arm - a forearm on the lap is not a reach) shows a round sleeve end - the sleeve colour with the dark opening - and the hand in front, foreshortened;
  // reaching straight away (Reach 180): arm and hand behind the body. Weight 0.25 = only when the arm really points that way
  for (const [ua, fa, ha] of [["uaR", "faR", "haR"], ["uaL", "faL", "haL"]] as const) {
    const arm = R.parts.find((p) => p.bone === ua)?.node, hp = R.parts.find((p) => p.bone === ha), hand = hp?.node; if (!arm || !hand || !hp || !R.bones.some((q) => q.id === fa)) continue;
    const kT = akey(0, 1), kA = akey(180, -1);
    s = setXf(s, id, arm, kT, { h: 1 }); s = setWeight(s, id, arm, kT, 0.25);
    s = setXf(s, id, arm, kA, { h: 1 }); s = setWeight(s, id, arm, kA, 0.25);
    s = setRowBy(s, id, hand, ua);
    s = setXf(s, id, hand, kA, { h: 1 }); s = setWeight(s, id, hand, kA, 0.25);
    { const leg = R.parts.find((p) => p.bone === (ua === "uaR" ? "thR" : "thL"))?.node; if (leg) s = setLay(s, id, hand, akey(180, 0), { rel: "below", part: leg }); }      /* from behind: a hand on the knee is behind the thigh */
    const hb = boxOf(s, hand); if (!hb) continue;
    const sleeve = shapesOf(s, arm).find((n) => n.fill?.type === "solid" && n.fill.color === "#63b29a")?.fill ?? { type: "solid", color: "#63b29a" };
    const dark = shapesOf(s, hand).find((n) => n.fill?.type === "solid" && n.fill.color === "#402d49")?.fill ?? { type: "solid", color: "#402d49" };
    const cx = (hb.x0 + hb.x1) / 2, cy = hb.y0 + (hb.y1 - hb.y0) * 0.3, w = hb.x1 - hb.x0;
    s = addPointShape(s, hand, kT, ellipseD(cx, cy, w * 0.95, w * 0.82), sleeve, "Sleeve end (toward)", 0);
    s = addPointShape(s, hand, kT, ellipseD(cx, cy + w * 0.04, w * 0.62, w * 0.5), dark, "Sleeve opening (toward)", 1);
    s = setXf(s, id, hand, kT, { sx: 0.9, sy: 0.9, x: ua === "uaR" ? 35 : -35 }); s = setWeight(s, id, hand, kT, 0.25);
  }
  // (owner 2026-12-14 "put the hands and feet on the correct position, connected with their parent parts") wrists and ankles fitted to the
  // cuffs at every column (Transform round the joint at each point of the column; the switch points keep their own): the hand turned so its
  // wrist lies along the sleeve cuff (drawn up to 76° off at the back), the shoe moved back so its heel is under the back of the trouser cuff
  const fitCol = (part: Id | undefined, col: number, f: { r?: number; x?: number }) => { if (!part) return;
    for (const row of [-1, 0, 1]) { const k = akey(col, row), pt = rigOf(s.nodes[id])?.a360?.[part]?.pts[k]; if (pt && pt.xf && (pt.w ?? 1) < 1) continue; s = setXf(s, id, part, k, { ...(pt?.xf ?? {}), ...f }); } };
  for (const [b, sg] of [["haL", 1], ["haR", -1]] as const) { const n = R.parts.find((p) => p.bone === b)?.node; for (const [c, r] of [[0, -7], [45, 3], [90, 30], [135, 62], [180, 76]] as const) fitCol(n, c, { r: sg * r }); }
  for (const b of ["ftL", "ftR"]) { const n = R.parts.find((p) => p.bone === b)?.node; for (const [c, x] of [[45, -22], [90, -25], [135, -22]] as const) fitCol(n, c, { x }); }
  return s;
}
// the shoe seen from below (a kneeling foot from behind): Ben's side-shoe shapes hidden at this point (Sprite: swapped, not morphed) and
// a sole drawn in their colours - the sole round, the upper inside it, toe at the bottom, up at the knee
function soleAt(s: Scene, id: Id, ft: Id, key: string, lk = 0.85, wk = 0.55, up = 0.3, dx = 0): Scene {
  const b = boxOf(s, ft); if (!b) return s;
  const shp = shapesOf(s, ft), fills = shp.map((n) => n.fill).filter((f): f is { type: "solid"; color: string } => !!f && (f as { type: string }).type === "solid");
  const lum = (c: string) => { const v = parseInt(c.slice(1), 16); return ((v >> 16) & 255) * 0.3 + ((v >> 8) & 255) * 0.59 + (v & 255) * 0.11; };
  const upper = fills.slice().sort((p, q) => lum(p.color) - lum(q.color))[0] ?? { type: "solid", color: "#eba65b" }, sole = fills.slice().sort((p, q) => lum(q.color) - lum(p.color))[0] ?? { type: "solid", color: "#f5d272" };
  const nodes = { ...s.nodes }; for (const n of shp) { const ex = (n.extra ?? {}) as { a3d?: Record<string, string>; a3e?: Record<string, number> }; nodes[n.id] = { ...n, extra: { ...ex, a3d: { ...(ex.a3d ?? {}), [key]: "" }, a3e: { ...(ex.a3e ?? {}), [key]: 1 } } } as never; }
  s = setMethod({ ...s, nodes }, id, ft, "sprite", key);
  const w = b.x1 - b.x0, L = lk * w, W = wk * w, cx = (b.x0 + b.x1) / 2 + dx * w, cy = (b.y0 + b.y1) / 2 - up * w;
  s = addPointShape(s, ft, key, roundRectD(cx - W / 2, cy - L / 2, W, L, W * 0.48), sole, "Sole " + key, 0);      /* one per point (the id is made from the name) */
  return addPointShape(s, ft, key, roundRectD(cx - W * 0.36, cy - L * 0.4, W * 0.72, L * 0.8, W * 0.34), upper, "Sole tread " + key, 1);
}
// the shoe end-on (toes at the camera, or the heel from behind): the side-shoe shapes hidden at this point (Sprite) and an upper + sole
// drawn in the shoe's own colours, centred under the ankle (jx), standing on the sole line of the drawing
function endShoeAt(s: Scene, id: Id, ft: Id, key: string, jx: number, back: boolean): Scene {
  const b = boxOf(s, ft, true); if (!b) return s;
  const shp = shapesOf(s, ft).filter((n) => !(n.extra as { a3only?: number } | undefined)?.a3only), fills = shp.map((n) => n.fill).filter((f): f is { type: "solid"; color: string } => !!f && (f as { type: string }).type === "solid");
  const lum = (c: string) => { const v = parseInt(c.slice(1), 16); return ((v >> 16) & 255) * 0.3 + ((v >> 8) & 255) * 0.59 + (v & 255) * 0.11; };
  const upper = fills.slice().sort((p, q) => lum(p.color) - lum(q.color))[0] ?? { type: "solid", color: "#eba65b" }, sole = fills.slice().sort((p, q) => lum(q.color) - lum(p.color))[0] ?? { type: "solid", color: "#f5d272" };
  const nodes = { ...s.nodes }; for (const n of shp) { const ex = (n.extra ?? {}) as { a3d?: Record<string, string>; a3e?: Record<string, number> }; nodes[n.id] = { ...n, extra: { ...ex, a3d: { ...(ex.a3d ?? {}), [key]: "" }, a3e: { ...(ex.a3e ?? {}), [key]: 1 } } } as never; }
  s = setMethod({ ...s, nodes }, id, ft, "sprite", key);
  const h = b.y1 - b.y0, W = 0.9 * (b.x1 - b.x0), sh = 0.3 * h, top = b.y0 + 0.05 * h, y1 = b.y1, ub = y1 - sh * 0.6;
  const k = 0.5523, r = W / 2, cx = jx;      /* the upper: a dome (round toe / heel) down to the sole */
  const dome = `M ${cx - r} ${ub} V ${top + r * 0.9} C ${cx - r} ${top + r * 0.9 - r * 0.9 * k} ${cx - r * k} ${top} ${cx} ${top} C ${cx + r * k} ${top} ${cx + r} ${top + r * 0.9 - r * 0.9 * k} ${cx + r} ${top + r * 0.9} V ${ub} Z`;
  s = addPointShape(s, ft, key, roundRectD(cx - r * 1.08, y1 - sh, r * 2.16, sh, sh * 0.45), sole, (back ? "Heel sole " : "Toe sole ") + key, 0);
  return addPointShape(s, ft, key, dome, upper, (back ? "Heel " : "Toe ") + key, 1);
}
const roundRectD = (x: number, y: number, w: number, h: number, r: number) => { const k = 0.5523 * r; return `M ${x + r} ${y} H ${x + w - r} C ${x + w - r + k} ${y} ${x + w} ${y + r - k} ${x + w} ${y + r} V ${y + h - r} C ${x + w} ${y + h - r + k} ${x + w - r + k} ${y + h} ${x + w - r} ${y + h} H ${x + r} C ${x + r - k} ${y + h} ${x} ${y + h - r + k} ${x} ${y + h - r} V ${y + r} C ${x} ${y + r - k} ${x + r - k} ${y} ${x + r} ${y} Z`; };
const ellipseD = (cx: number, cy: number, rx: number, ry: number) => { const k = 0.5523; return `M ${cx - rx} ${cy} C ${cx - rx} ${cy - ry * k} ${cx - rx * k} ${cy - ry} ${cx} ${cy - ry} C ${cx + rx * k} ${cy - ry} ${cx + rx} ${cy - ry * k} ${cx + rx} ${cy} C ${cx + rx} ${cy + ry * k} ${cx + rx * k} ${cy + ry} ${cx} ${cy + ry} C ${cx - rx * k} ${cy + ry} ${cx - rx} ${cy + ry * k} ${cx - rx} ${cy} Z`; };
function boxOf(s: Scene, part: Id, own = false): Box | null {      // own = only the part's own drawing (not the point-only shapes added here)
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const n of shapesOf(s, part)) if (!own || !(n.extra as { a3only?: number } | undefined)?.a3only) for (const p of geomToPaths(n.geom)) for (const v of p.nodes) { x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); }
  return x1 > x0 ? { x0, y0, x1, y1 } : null;
}
// ✎ a drawing of its own at one point (a3only): a new shape inside the part (a group), at position `at` among its children (0 = behind)
function addPointShape(s: Scene, part: Id, key: string, d: string, fill: unknown, name: string, at: number): Scene {
  const g = s.nodes[part]; if (!g || g.kind !== "group") return s;
  const id = part + "_a3_" + name.replace(/\W+/g, "").toLowerCase();
  const sh = { id, kind: "shape", name, parent: part, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, geom: { type: "path", d }, fill, extra: { a3d: { [key]: d }, a3e: { [key]: 1 }, a3only: 1 } };
  const kids = [...g.children]; kids.splice(Math.min(at, kids.length), 0, id);
  return { ...s, nodes: { ...s.nodes, [id]: sh as never, [part]: { ...g, children: kids } } };
}
