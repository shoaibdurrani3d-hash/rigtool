// Ben's setup round (3D-A, owner 2026-12-14 "make them perfect by using pen FFD with proper curve shape hips"): what the 360 Angle
// Creator stores for Ben, the layered base character, so every library / 3D motion shows the right drawing for where each part points.
// Done as a recipe of the creator's own edits (Generate, Layer, pen edits = a3d outlines at a point, the bend's hip joint), not as data,
// so it follows Ben's art when that changes.
import type { Geom, Id, Scene } from "../../src/core/types";
import { partBind, rigOf, setRig } from "../../src/core/rig";
import { affInv } from "../../src/core/geom";
import { generate, partsOf, setLay, setMethod, setRowBy, setWeight, setXf, shapesOf } from "./angle360Edit";
import { akey, aparse } from "../../src/core/angle360";
import { geomToPaths, mapPaths, parseD, toD } from "../../src/core/paths";
import SHEET from "./benSheet.json";
import { elOfShape } from "../../src/core/sprites";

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
  // 3D-A finish: Sit from behind (the thighs ▼ away at 180) folds the thigh tops into sharp cuts with white gaps under the hoodie - the
  // BODY gets a round seat there (two halves and the seam, trouser colours, point-only drawings at its 180 ▼ point), its row taken from
  // the thigh (a3by), so it shows only while he sits seen from behind; under the hoodie (first in the part)
  { const bb = body ? boxOf(s, body, true) : null, leg0 = R.parts.find((p) => p.bone === "thL")?.node, tr = leg0 ? shapesOf(s, leg0).find((n) => n.fill?.type === "solid")?.fill : undefined;
    if (body && bb && tr) { const w = bb.x1 - bb.x0, cx = (bb.x0 + bb.x1) / 2, cy = bb.y1 - w * 0.02, k = akey(180, -1), dark = { type: "solid", color: "#343c62" };
      s = addPointShape(s, body, k, `M ${cx} ${cy - w * 0.02} L ${cx} ${cy + w * 0.16}`, null, "Seat seam (from behind)", 0);
      s = addPointShape(s, body, k, ellipseD(cx + w * 0.14, cy + w * 0.05, w * 0.17, w * 0.14) + ` M ${cx - w * 0.3} ${cy - w * 0.06} L ${cx + w * 0.3} ${cy - w * 0.06} L ${cx + w * 0.3} ${cy + w * 0.06} L ${cx - w * 0.3} ${cy + w * 0.06} Z`, tr, "Seat R (from behind)", 0);
      s = addPointShape(s, body, k, ellipseD(cx - w * 0.14, cy + w * 0.05, w * 0.17, w * 0.14), tr, "Seat L (from behind)", 0);
      s = byBone(s, body, /^Seat /, "thL", { stroke: { color: dark.color, width: w * 0.012 } }); } }
  // feet: the row by the SHIN (a foot on its toes behind a kneeling shin is not a standing foot). When the shin points (almost) straight
  // away the foot is behind the knee: hidden (Weight 0.25 = only then, not in a walk's back swing); when it points at the camera (a kneel
  // seen from behind) the sole faces us: a drawn sole at the knee
  for (const [b, sh] of [["ftL", "shL"], ["ftR", "shR"]] as const) {
    const ft = R.parts.find((p) => p.bone === b)?.node; if (!ft || !R.bones.some((q) => q.id === sh)) continue;
    s = setRowBy(s, id, ft, sh);
    { const k = akey(0, -1), leg = R.parts.find((p) => p.bone === (b === "ftL" ? "thL" : "thR"))?.node; s = setWeight(s, id, ft, k, o.fw ?? 0.25); if (leg) s = setLay(s, id, ft, k, { rel: "below", part: leg }); }      /* behind the knee: only the shoe's tip shows under it */
    for (const c of [135, 180]) {      // a kneel seen from behind: the shoe end-on (short), turned under the knee, over the leg; Weight 0.25 = only then
      const leg = R.parts.find((p) => p.bone === (b === "ftL" ? "thL" : "thR"))?.node, k = akey(c, 1);
      s = setWeight(s, id, ft, k, c === 135 ? 0.4 : 0.1); if (leg) s = setLay(s, id, ft, k, { rel: "above", part: leg });      /* at 135 a kneeling shin points at you only so far (0.77); a raised knee's shin reaches 0.66 on the way down - not a sole. At 180 only once
      the shin points right at you (0.95: it folds into the knee from 0.9) - not over a leg still half down */
    }
  }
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
  // (owner 2026-12-14 "wire Ben's hand and foot sheet in as sprites") Ben's own hand / foot sheet, drawn in his style, swapped in by
  // angle (Sprite: each point shows its sheet drawing, no morph). Hands: front relaxed, 3/4, side, back (the reach at the camera: the
  // palm in the sleeve end). Feet: front, 3/4 front, side, 3/4 back, back; a kneel's back foot from the front: the heel (back), from
  // behind: the sole. Ben's own hand / foot drawings stay in the part, hidden at every point
  for (const p of R.parts.filter((q) => /^(ha|ft)[LR]$/.test(q.bone))) {
    const hand = p.bone.startsWith("ha"), col: Record<number, string> = hand ? { 0: "Relaxed", 45: "3/4", 90: "Side", 135: "Back", 180: "Back" } : { 0: "Front", 45: "3/4 front", 90: "Side", 135: "3/4 back", 180: "Back" };
    const special: Record<string, string> = hand ? { [akey(0, 1)]: "Palm" } : { [akey(0, -1)]: "Front", [akey(45, -1)]: "Back", [akey(135, 1)]: "Sole", [akey(180, 1)]: "Sole" };
    const nameL = /_L$/.test(s.nodes[p.node]?.name ?? "");      /* the sheet is drawn as the _R hand / foot */
    s = sheetOn(s, id, p.node, hand ? "hands" : "feet", nameL, affInv(partBind(R, p))[4], (nm) => nameL && (hand || nm === "Front" || nm === "Back" || nm === "Sole"), (k) => special[k] ?? col[aparse(k)[0]]);
  }
  // (owner 2026-12-14 "put the hands and feet on the correct position, connected with their parent parts") wrists and ankles fitted to the
  // cuffs at every column (Transform round the joint at each point of the column; the switch points keep their own): the hand turned so its
  // wrist lies along the sleeve cuff (drawn up to 76° off at the back), the shoe moved back so its heel is under the back of the trouser cuff
  const fitCol = (part: Id | undefined, col: number, f: { r?: number; x?: number }) => { if (!part) return;
    for (const row of [-1, 0, 1]) { const k = akey(col, row), pt = rigOf(s.nodes[id])?.a360?.[part]?.pts[k]; if (pt && pt.xf && (pt.w ?? 1) < 1) continue; s = setXf(s, id, part, k, { ...(pt?.xf ?? {}), ...f }); } };
  for (const [b, sg] of [["haL", 1], ["haR", -1]] as const) { const n = R.parts.find((p) => p.bone === b)?.node; for (const [c, r] of [[0, -7], [45, 3], [90, 26], [135, 62], [180, 76]] as const) fitCol(n, c, { r: sg * r }); }
  for (const b of ["ftL", "ftR"]) { const n = R.parts.find((p) => p.bone === b)?.node; for (const [c, x] of [[45, -13], [90, -8], [135, -7]] as const) fitCol(n, c, { x }); }
  // the kneeling foot seen from behind (▲ 135 / ▲ 180, the sheet's sole): stood up on its toes (r against the foot's turn there),
  // its bottom on the floor line - at 180 hung from the knee (the shin pointing at you folds into it), at 135 at the end of the shin (measured on the Kneel pose). Upright (u):
  // the drawing stands on the screen whatever way the shin turns on the way down (Kneel Down / Stand Up play through these points)
  for (const [b, m] of [["ftL", 1], ["ftR", -1]] as const) { const n = R.parts.find((q) => q.bone === b)?.node; if (!n) continue;
    for (const [c, u, x, y] of [[180, 2, 4.7 * m, -30.3], [135, 1, m > 0 ? -54.5 : 54.3, m > 0 ? -4.4 : 87.8]] as const) { const k = akey(c, 1), pt = rigOf(s.nodes[id])?.a360?.[n]?.pts[k]; s = setXf(s, id, n, k, { ...(pt?.xf ?? {}), u, r: 0, x, y }); } }      /* the right foot's 135 point is what the mirrored 225 view shows of a left kneel (measured there) */
  // the kneeling leg seen from the front (the foot's ▼ 0 point: the shin points straight away and folds into the knee): owner's reference -
  // the knee rests round on the floor and the foot stands on its toes behind it, peeking out at the knee's inner side. The sheet's front
  // shoe turned upright (r against the foot's turn there), its bottom on the floor line; a round knee in the trouser colour from the
  // folded leg's end down to the floor (both in the foot, behind the thigh; upright on the screen, hung from the knee - the ankle
  // drops while the shin swings round on the way down). Measured on the Kneel pose (the knee shape: from the foot's own joint as drawn)
  for (const [b, m] of [["ftL", 1], ["ftR", -1]] as const) {
    const p = R.parts.find((q) => q.bone === b), n = p?.node, k = akey(0, -1); if (!p || !n) continue;
    const pt = rigOf(s.nodes[id])?.a360?.[n]?.pts[k], J = affInv(partBind(R, p)), leg = R.parts.find((q) => q.bone === (b === "ftL" ? "thL" : "thR"))?.node;
    s = setXf(s, id, n, k, { ...(pt?.xf ?? {}), u: 2, r: 0, x: -42.3 * m, y: 1.6 });      /* u 2: from the knee */
    const trouser = (leg && shapesOf(s, leg).map((q) => q.fill).find((f) => f?.type === "solid")) || { type: "solid", color: "#3f4971" };
    const xa = J[4] + m * 9, xb = J[4] + m * 74, x0 = Math.min(xa, xb), x1 = Math.max(xa, xb), y0 = J[5] - 37, y1 = J[5] + 55, rr = (x1 - x0) / 2, kk = 0.5523 * rr;
    s = addPointShape(s, n, k, `M ${x0} ${y0} H ${x1} V ${y1 - rr} C ${x1} ${y1 - rr + kk} ${x0 + rr + kk} ${y1} ${x0 + rr} ${y1} C ${x0 + rr - kk} ${y1} ${x0} ${y1 - rr + kk} ${x0} ${y1 - rr} Z`, trouser, "Knee on the floor", 1e9);
  }
  return s;
}
// a sheet (hands / feet: drawings with their colours, drawn over Ben's own front drawing at ORIG) put into the part as point-only shapes:
// each sheet drawing shows at the points pick names (Sprite = swapped by zone), the part's own shapes hidden at every point.
// Placed by the box of the part's own drawing (the sheet was drawn round it, the same scale); mirrorOf: which drawings a part gets mirrored (a left hand; a left foot's front / back / sole -
// the side views show both shoes toe forward)
const ORIG = { hands: { x0: 186.6, x1: 226.28, y0: 342.86, y1: 386.66 }, feet: { x0: 148.07, x1: 224.29, y0: 603.43, y1: 642.82 } };
function sheetOn(s: Scene, id: Id, part: Id, kind: "hands" | "feet", isL: boolean, jx: number, mirrorOf: (name: string) => boolean, pick: (key: string) => string | undefined): Scene {
  const pad = rigOf(s.nodes[id])?.a360?.[part], B = boxOf(s, part, true), g = s.nodes[part]; if (!pad || !B || !g || g.kind !== "group") return s;
  const keys = Object.keys(pad.pts), O = ORIG[kind], k = (B.x1 - B.x0) / (O.x1 - O.x0);
  const nodes = { ...s.nodes }, kids = [...g.children];
  for (const n of shapesOf(s, part)) { const ex = (n.extra ?? {}) as Ex & { a3only?: number }; if (ex.a3only) continue; nodes[n.id] = { ...n, extra: { ...ex, a3d: Object.fromEntries(keys.map((q) => [q, ""])), a3e: Object.fromEntries(keys.map((q) => [q, 1])) } } as never; }
  for (const sp of (SHEET as Record<string, { name: string; items: { d: string; fill: string }[] }[]>)[kind]) {
    const at = keys.filter((q) => pick(q) === sp.name); if (!at.length) continue;
    const mirror = mirrorOf(sp.name), bx0 = isL && !mirror ? 2 * jx - B.x1 : B.x0;      /* a left part shown unmirrored: its box mirrored round the joint (the right part's place) */
    const f = (x: number, y: number): [number, number] => [bx0 + ((mirror ? O.x0 + O.x1 - x : x) - O.x0) * k, B.y0 + (y - O.y0) * k];
    sp.items.forEach((it, i) => { const d = toD(mapPaths(parseD(it.d), f)), sid = part + "_sheet_" + sp.name.replace(/\W+/g, "").toLowerCase() + "_" + i;
      nodes[sid] = { id: sid, kind: "shape", name: "Sheet " + sp.name + (i ? " " + i : ""), parent: part, visible: false, locked: false, opacity: 1, depth: 1, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, geom: { type: "path", d }, fill: { type: "solid", color: it.fill }, extra: { a3d: Object.fromEntries(at.map((q) => [q, d])), a3e: Object.fromEntries(at.map((q) => [q, 1])), a3only: 1 } } as never;
      kids.push(sid); }); }
  nodes[part] = { ...g, children: kids } as never;
  return setMethod({ ...s, nodes }, id, part, "sprite", null);
}
// 3D-7 (Sprite Editor ＋ from the sheet): one more of Ben's sheet drawings put into a hand / foot as an element (hidden at every point:
// it shows when a sprite key / Hands Facing / the Sprite Editor's angle table picks it). Placed like sheetOn (a left part mirrored the same way)
export const SHEET_NAMES = { hands: (SHEET as { hands: { name: string }[] }).hands.map((q) => q.name), feet: (SHEET as { feet: { name: string }[] }).feet.map((q) => q.name) };
export const sheetItems = (kind: "hands" | "feet", name: string): { d: string; fill: string }[] => (SHEET as Record<string, { name: string; items: { d: string; fill: string }[] }[]>)[kind].find((q) => q.name === name)?.items ?? [];
export function addSheetDrawing(s: Scene, id: Id, part: Id, name: string): Scene {
  const R = rigOf(s.nodes[id]), p = R?.parts.find((q) => q.node === part), g = s.nodes[part], B = boxOf(s, part, true); if (!R || !p || !g || g.kind !== "group" || !B) return s;
  const hand = /^ha/.test(p.bone) || R.bones.find((b) => b.id === p.bone)?.role === "hand", kind = hand ? "hands" : "feet", sp = (SHEET as Record<string, { name: string; items: { d: string; fill: string }[] }[]>)[kind].find((q) => q.name === name); if (!sp) return s;
  const tag = name.replace(/\W+/g, "").toLowerCase(); if (g.children.some((c) => c.startsWith(part + "_sheet_" + tag + "_") || elOfShape(s.nodes[c]) === tag)) return s;
  const isL = /_L$/.test(g.name ?? ""), mirror = isL && (hand || name === "Front" || name === "Back" || name === "Sole"), jx = affInv(partBind(R, p))[4], O = ORIG[kind], k = (B.x1 - B.x0) / (O.x1 - O.x0), bx0 = isL && !mirror ? 2 * jx - B.x1 : B.x0;
  const f = (x: number, y: number): [number, number] => [bx0 + ((mirror ? O.x0 + O.x1 - x : x) - O.x0) * k, B.y0 + (y - O.y0) * k], nodes = { ...s.nodes }, kids = [...g.children];
  sp.items.forEach((it, i) => { const sid = part + "_sheet_" + tag + "_" + i;
    nodes[sid] = { id: sid, kind: "shape", name: "Sheet " + name + (i ? " " + i : ""), parent: part, visible: false, locked: false, opacity: 1, depth: 1, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, geom: { type: "path", d: toD(mapPaths(parseD(it.d), f)) }, fill: { type: "solid", color: it.fill }, stroke: null, extra: { a3d: {}, a3e: {}, a3only: 1 } } as never;
    kids.push(sid); });
  nodes[part] = { ...g, children: kids } as never; return { ...s, nodes };
}
const ellipseD = (cx: number, cy: number, rx: number, ry: number) => { const k = 0.5523; return `M ${cx - rx} ${cy} C ${cx - rx} ${cy - ry * k} ${cx - rx * k} ${cy - ry} ${cx} ${cy - ry} C ${cx + rx * k} ${cy - ry} ${cx + rx} ${cy - ry * k} ${cx + rx} ${cy} C ${cx + rx} ${cy + ry * k} ${cx + rx * k} ${cy + ry} ${cx} ${cy + ry} C ${cx - rx * k} ${cy + ry} ${cx - rx} ${cy + ry * k} ${cx - rx} ${cy} Z`; };
function boxOf(s: Scene, part: Id, own = false): Box | null {      // own = only the part's own drawing (not the point-only shapes added here)
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const n of shapesOf(s, part)) if (!own || !(n.extra as { a3only?: number } | undefined)?.a3only) for (const p of geomToPaths(n.geom)) for (const v of p.nodes) { x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); }
  return x1 > x0 ? { x0, y0, x1, y1 } : null;
}
// ✎ a drawing of its own at one point (a3only): a new shape inside the part (a group), at position `at` among its children (0 = behind)
// the point-only drawings named so take their row from another bone (a3by: apply360); the seam gets its stroke
const byBone = (s: Scene, part: Id, name: RegExp, bone: string, seam: { stroke: unknown }): Scene => { const g = s.nodes[part]; if (!g || g.kind !== "group") return s; const nodes = { ...s.nodes };
  for (const c of g.children) { const n = nodes[c]; if (!n || !name.test(n.name)) continue; nodes[c] = { ...n, ...(/seam/.test(n.name) ? seam : {}), extra: { ...(n.extra as object), a3by: bone } } as never; } return { ...s, nodes }; };
function addPointShape(s: Scene, part: Id, key: string, d: string, fill: unknown, name: string, at: number): Scene {
  const g = s.nodes[part]; if (!g || g.kind !== "group") return s;
  const id = part + "_a3_" + name.replace(/\W+/g, "").toLowerCase();
  const sh = { id, kind: "shape", name, parent: part, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, geom: { type: "path", d }, fill, extra: { a3d: { [key]: d }, a3e: { [key]: 1 }, a3only: 1 } };
  const kids = [...g.children]; kids.splice(Math.min(at, kids.length), 0, id);
  return { ...s, nodes: { ...s.nodes, [id]: sh as never, [part]: { ...g, children: kids } } };
}
