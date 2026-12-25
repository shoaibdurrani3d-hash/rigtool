// 3D-A edits on the scene (the 360 Angle Creator window and its canvas tool use these; every one returns a new scene)
import type { Geom, Id, Scene, SceneNode } from "../../src/core/types";
import { affApply, geomBox } from "../../src/core/geom";
import { geomToPaths, mapPaths, toD } from "../../src/core/paths";
import { applyRigs, boneFacing, nearestSlot, poseBones, rigOf, setRig, viewSide, withPins, viewRig, type Rig } from "../../src/core/rig";
import { adoptStrokes } from "../../src/core/charViews";
import { resampleDv, type HGrid, type HXf } from "../../src/core/head360";
import { akey, aparse, averageOf, colsOf, dOf, gridOfPad, mirrorDv, mirrorXf, morphD, newPad, rowOf, rowsOf, setPoint, zone, type A3Ed, type ALayout, type AMethod, type APad, type APoint, type ShapeA3 } from "../../src/core/angle360";
import { isSpriteSlot } from "../../src/core/sprites";

type Shape = SceneNode & { kind: "shape" };
type SEx = ShapeA3 & { a3e?: Record<string, 1>; a3g?: { geom: Geom; d: string; vis?: boolean }; views?: unknown };
export const padOf = (s: Scene, charId: Id, partId: Id): APad | null => rigOf(s.nodes[charId])?.a360?.[partId] ?? null;
export const partsOf = (s: Scene, charId: Id): Id[] => rigOf(s.nodes[charId])?.parts.map((p) => p.node).filter((q) => s.nodes[q]) ?? [];
export function shapesOf(s: Scene, id: Id): Shape[] { const out: Shape[] = []; const w = (q: Id, d: number) => { const n = s.nodes[q]; if (!n || d > 12) return; if (n.kind === "shape") { if (!isSpriteSlot(n)) out.push(n); } else if (n.kind === "group") n.children.forEach((c) => w(c, d + 1)); }; w(id, 0); return out; }
const putShape = (s: Scene, n: SceneNode): Scene => ({ ...s, nodes: { ...s.nodes, [n.id]: n } });
// a shape's own drawing (not what the pass put on it)
export const ownGeom = (n: Shape): Geom => { const g = (n.extra as SEx | undefined)?.a3g; return g && dOf(n.geom) === g.d ? g.geom : n.geom; };

// ---- the pad ----
export function setPad(s: Scene, charId: Id, partId: Id, f: (p: APad) => APad | null): Scene {
  return setRig(s, charId, (r) => { const cur = r.a360?.[partId] ?? newPad(), nx = f(cur), all = { ...(r.a360 ?? {}) }; if (nx) all[partId] = nx; else delete all[partId]; return { ...r, a360: Object.keys(all).length ? all : undefined }; });
}
export const ensurePad = (s: Scene, charId: Id, partId: Id): Scene => (padOf(s, charId, partId) ? s : setPad(s, charId, partId, (p) => p));
export const setLayout = (s: Scene, charId: Id, partId: Id, l: ALayout): Scene => setPad(s, charId, partId, (p) => ({ ...p, layout: l }));
export const setMethod = (s: Scene, charId: Id, partId: Id, m: AMethod, key: string | null): Scene => setPad(s, charId, partId, (p) => (key ? setPoint(p, key, (q) => ({ ...q, m })) : { ...p, method: m, pts: Object.fromEntries(Object.entries(p.pts).map(([k, q]) => { const { m: _m, ...rest } = q; void _m; return [k, rest]; })) }));
export const setXf = (s: Scene, charId: Id, partId: Id, key: string, xf: HXf | null): Scene => setPad(s, charId, partId, (p) => setPoint(p, key, (q) => { if (!xf) { const { xf: _x, ...rest } = q; void _x; return rest; } return { ...q, xf }; }));
export const setDv = (s: Scene, charId: Id, partId: Id, key: string, dv: number[] | null): Scene => setPad(s, charId, partId, (p) => setPoint(p, key, (q) => { if (!dv) { const { dv: _d, ...rest } = q; void _d; return rest; } return { ...q, dv }; }));
export const setWeight = (s: Scene, charId: Id, partId: Id, key: string, w: number): Scene => setPad(s, charId, partId, (p) => setPoint(p, key, (q) => ({ ...q, w })));
export const setLay = (s: Scene, charId: Id, partId: Id, key: string, lay: APoint["lay"] | null): Scene => setPad(s, charId, partId, (p) => setPoint(p, key, (q) => { if (!lay) { const { lay: _l, ...rest } = q; void _l; return rest; } return { ...q, lay }; }));
export const setRowBy = (s: Scene, charId: Id, partId: Id, bone: string | null): Scene => setPad(s, charId, partId, (p) => { const { rowBy: _r, ...rest } = p; void _r; return bone ? { ...rest, rowBy: bone } : rest; });
export const setMask = (s: Scene, charId: Id, partId: Id, mask: APad["mask"] | null): Scene => setPad(s, charId, partId, (p) => { if (!mask) { const { mask: _m, ...rest } = p; void _m; return rest; } return { ...p, mask }; });
export function setGrid(s: Scene, charId: Id, partId: Id, g: HGrid): Scene {      // changing the lattice kind keeps every point's shape
  return setPad(s, charId, partId, (p) => { const from = gridOfPad(p); if (from === g) return p; return { ...p, grid: g, pts: Object.fromEntries(Object.entries(p.pts).map(([k, q]) => [k, q.dv ? { ...q, dv: resampleDv(from, q.dv, g) } : q])) }; });
}
// the point being edited (null = none): the part shows exactly that point and the camera turns to its column
export function setEd(s: Scene, charId: Id, ed: A3Ed | null): Scene {
  return setRig(s, charId, (r) => { const { a3ed: _e, ...rest } = r; void _e; if (!ed) return rest as Rig; const [c] = aparse(ed.key), keep = viewSide(r.view).mirror ? 360 - c : c; return { ...rest, a3ed: ed, view: Math.abs(viewSide(r.view).a - c) < 1e-6 ? r.view : keep } as Rig; });
}
// a point's drawings on every shape of the part (a3d / a3e) + its pad settings, removed
export function clearPoint(s: Scene, charId: Id, partId: Id, key: string): Scene {
  let out = setPad(s, charId, partId, (p) => { const pts = { ...p.pts }; delete pts[key]; return { ...p, pts }; });
  for (const n of shapesOf(out, partId)) { const ex = n.extra as SEx | undefined; if (!ex?.a3d || !(key in ex.a3d)) continue; const a3d = { ...ex.a3d }; delete a3d[key]; const a3e = { ...(ex.a3e ?? {}) }; delete a3e[key]; out = putShape(out, { ...n, extra: { ...ex, a3d, a3e } as never }); }
  return out;
}
export const resetPoint = (s: Scene, charId: Id, partId: Id, key: string): Scene => setPad(s, charId, partId, (p) => setPoint(p, key, (q) => { const { xf: _x, dv: _d, ...rest } = q; void _x; void _d; return rest; }));
// back to the drawing it had before the pen (Generate's / the auto drawing): its outline at that point removed
export function revertDrawing(s: Scene, charId: Id, partId: Id, key: string): Scene {
  let out = s;
  for (const n of shapesOf(out, partId)) { const ex = n.extra as SEx | undefined; if (!ex?.a3e?.[key]) continue; const a3d = { ...(ex.a3d ?? {}) }; delete a3d[key]; const a3e = { ...ex.a3e }; delete a3e[key]; out = putShape(out, { ...n, extra: { ...ex, a3d, a3e } as never }); }
  return out;
}
// the whole pad gone: every shape back to its own drawing
export function discardPad(s: Scene, charId: Id, partId: Id): Scene {
  let out = setRig(setPad(s, charId, partId, () => null), charId, (r) => (r.a3ed?.part === partId ? ((({ a3ed: _e, ...q }) => q)(r) as Rig) : r));
  for (const n of shapesOf(out, partId)) { const ex = n.extra as SEx | undefined; if (!ex?.a3d && !ex?.a3g) continue; const { a3d: _a, a3e: _b, a3g: _g, a3only: _o, ...rest } = ex as SEx & Record<string, unknown>; void _a; void _b; void _o; out = putShape(out, { ...n, geom: _g && dOf(n.geom) === _g.d ? _g.geom : n.geom, visible: _g?.vis ?? n.visible, extra: (Object.keys(rest).length ? rest : undefined) as never }); }
  return out;
}

// ---- what a point holds (for the thumbnails / status) ----
export type PtState = "edited" | "gen" | "drawn" | "auto";
export function pointState(s: Scene, charId: Id, partId: Id, key: string): PtState {
  const shapes = shapesOf(s, partId); if (shapes.some((n) => (n.extra as SEx | undefined)?.a3e?.[key])) return "edited";
  const pad = padOf(s, charId, partId), p = pad?.pts[key]; if (p?.xf || p?.dv) return "edited";
  if (shapes.some((n) => (n.extra as SEx | undefined)?.a3d && key in (n.extra as SEx).a3d!)) return p?.gen ? "gen" : "drawn";
  return "auto";
}
// the part's shapes as drawn at a point, in the part's own space ([d, fill, stroke]; null d = the shape's own drawing)
export function pointShapes(s: Scene, partId: Id, key: string): { d: string; fill: unknown; stroke: unknown; M: [number, number, number, number, number, number] }[] {
  const out: { d: string; fill: unknown; stroke: unknown; M: [number, number, number, number, number, number] }[] = [];
  const w = (q: Id, M: [number, number, number, number, number, number], d: number, top: boolean) => {
    const n = s.nodes[q]; if (!n || d > 12) return; const t = n.t, c = Math.cos((t.rot * Math.PI) / 180), sn = Math.sin((t.rot * Math.PI) / 180);
    const L: [number, number, number, number, number, number] = top ? [1, 0, 0, 1, 0, 0] : [c * t.sx, sn * t.sx, -sn * t.sy, c * t.sy, t.x, t.y], N: typeof M = [M[0] * L[0] + M[2] * L[1], M[1] * L[0] + M[3] * L[1], M[0] * L[2] + M[2] * L[3], M[1] * L[2] + M[3] * L[3], M[0] * L[4] + M[2] * L[5] + M[4], M[1] * L[4] + M[3] * L[5] + M[5]];
    if (n.kind === "group") { n.children.forEach((k) => w(k, N, d + 1, false)); return; } if (n.kind !== "shape" || isSpriteSlot(n)) return;
    const ex = n.extra as SEx | undefined, own = ex?.a3d?.[key]; if (own === "" || (own === undefined && ex?.a3only)) return;
    out.push({ d: own ?? dOf(ownGeom(n)), fill: n.fill, stroke: n.stroke, M: N });
  };
  w(partId, [1, 0, 0, 1, 0, 0], 0, true); return out;
}

// ---- ⚡ Generate: every point's first drawing = what the character shows at that column (its views / auto turn), each row the same ----
export function generate(s: Scene, charId: Id, partIds: Id[]): Scene {
  const r0 = rigOf(s.nodes[charId]); if (!r0) return s;
  let out = s; for (const pid of partIds) out = ensurePad(out, charId, pid);
  const bare = setRig(out, charId, (r) => ({ ...r, a360: undefined, a3ed: undefined, pose: {}, fw: {}, z: {}, vo: {}, pins: undefined, root: undefined }));
  const pads = rigOf(out.nodes[charId])!.a360!, cols = [...new Set(partIds.flatMap((p) => colsOf(pads[p].layout)))];
  const at = new Map<number, Scene>(); for (const c of cols) at.set(c, applyRigs(setRig(bare, charId, (r) => ({ ...r, view: c }))));
  for (const pid of partIds) {
    const pad = pads[pid], keys: string[] = [];
    for (const n of shapesOf(out, pid)) {
      const ex = (out.nodes[n.id].extra ?? {}) as SEx, a3d = { ...(ex.a3d ?? {}) };
      for (const c of colsOf(pad.layout)) { const g = at.get(c)!.nodes[n.id] as Shape | undefined; if (!g) continue; const d = g.visible ? dOf((g.extra as { skin0?: Geom } | undefined)?.skin0 ?? g.geom) : "";  /* a bending part: its drawing before the bend */ for (const r of rowsOf(pad.layout)) { const k = akey(c, r); if (ex.a3e?.[k]) continue; a3d[k] = d; keys.push(k); } }
      out = putShape(out, { ...out.nodes[n.id], extra: { ...ex, a3d } as never });
    }
    out = setPad(out, charId, pid, (p) => { let q = p; for (const k of new Set(keys)) q = setPoint(q, k, (x) => ({ ...x, gen: 1 })); return q; });
  }
  return out;
}

// ---- ⧉ Copy / 📋 Paste a point (its settings + every shape's drawing there) ----
export interface PtClip { part: Id; pt: APoint; shapes: Record<Id, string> }
export function copyPoint(s: Scene, charId: Id, partId: Id, key: string): PtClip { const pad = padOf(s, charId, partId); return { part: partId, pt: pad?.pts[key] ?? {}, shapes: Object.fromEntries(shapesOf(s, partId).map((n) => [n.id, (n.extra as SEx | undefined)?.a3d?.[key]]).filter(([, d]) => d !== undefined)) as Record<Id, string> }; }
export function pastePoint(s: Scene, charId: Id, partId: Id, key: string, c: PtClip): Scene {
  let out = setPad(s, charId, partId, (p) => setPoint(p, key, () => ({ ...c.pt })));
  const mine = shapesOf(out, partId), theirs = c.part === partId ? null : shapesOf(s, c.part).map((n) => n.id);
  mine.forEach((n, i) => { const src = theirs ? theirs[i] : n.id, d = src ? c.shapes[src] : undefined; if (d === undefined) return; const ex = (n.extra ?? {}) as SEx; out = putShape(out, { ...n, extra: { ...ex, a3d: { ...(ex.a3d ?? {}), [key]: d }, a3e: { ...(ex.a3e ?? {}), [key]: 1 } } as never }); });
  return out;
}
// ≈ Average: the point = the mix of its two neighbours (the columns either side on its row, else the rows above / below)
export function averagePoint(s: Scene, charId: Id, partId: Id, key: string): Scene {
  const pad = padOf(s, charId, partId); if (!pad) return s; const [c, r] = aparse(key), C = colsOf(pad.layout), R = rowsOf(pad.layout), ci = C.indexOf(c), ri = R.indexOf(r);
  const pair: [string, string] | null = ci > 0 && ci < C.length - 1 ? [akey(C[ci - 1], r), akey(C[ci + 1], r)] : ri > 0 && ri < R.length - 1 ? [akey(c, R[ri - 1]), akey(c, R[ri + 1])] : null; if (!pair) return s;
  let out = setPad(s, charId, partId, (p) => setPoint(p, key, (q) => ({ ...q, ...averageOf(p.pts[pair[0]], p.pts[pair[1]]) })));
  for (const n of shapesOf(out, partId)) { const ex = (n.extra ?? {}) as SEx, a = ex.a3d?.[pair[0]], b = ex.a3d?.[pair[1]]; if (a === undefined || b === undefined) continue; out = putShape(out, { ...n, extra: { ...ex, a3d: { ...(ex.a3d ?? {}), [key]: morphD(a, b, 0.5) }, a3e: { ...(ex.a3e ?? {}), [key]: 1 } } as never }); }
  return out;
}

// ---- ⇋ Mirror a part's pad onto its twin (Foot R -> Foot L): Transform / lattice flipped, the drawings flipped onto the twin's own ----
export function twinPart(s: Scene, charId: Id, partId: Id): Id | null {
  const r = rigOf(s.nodes[charId]); if (!r) return null; const p = r.parts.find((q) => q.node === partId), b = p && r.bones.find((q) => q.id === p.bone); if (!b || b.side === "C") return null;
  const tb = r.bones.find((q) => q.role === b.role && q.side !== b.side && q.side !== "C" && q.id.replace(/[LR]$/, "") === b.id.replace(/[LR]$/, "")) ?? r.bones.find((q) => q.role === b.role && q.side !== b.side && q.side !== "C");
  return tb ? r.parts.find((q) => q.bone === tb.id && s.nodes[q.node])?.node ?? null : null;
}
const boxOfD = (d: string) => geomBox({ type: "path", d } as Geom);
export function mirrorPart(s: Scene, charId: Id, from: Id, to: Id): Scene {
  const pad = padOf(s, charId, from); if (!pad) return s; const g = gridOfPad(pad);
  let out = setPad(s, charId, to, () => ({ ...pad, mask: undefined, pts: Object.fromEntries(Object.entries(pad.pts).map(([k, q]) => [k, { ...q, xf: mirrorXf(q.xf), dv: mirrorDv(g, q.dv), lay: undefined }])) }));
  const A = shapesOf(out, from), B = shapesOf(out, to);
  A.forEach((a, i) => {
    const b = B[i]; if (!b) return; const ea = (a.extra ?? {}) as SEx; if (!ea.a3d) return;
    const ba = boxOfD(dOf(ownGeom(a))), bb = boxOfD(dOf(ownGeom(b))), cxa = (ba.x0 + ba.x1) / 2, cxb = (bb.x0 + bb.x1) / 2, dy = (bb.y0 + bb.y1) / 2 - (ba.y0 + ba.y1) / 2;      // flipped round the shapes' own middles
    const flip = (d: string) => (d ? toD(mapPaths(geomToPaths({ type: "path", d } as Geom), (x, y) => [cxb - (x - cxa), y + dy], 1)) : d);
    const eb = (b.extra ?? {}) as SEx; out = putShape(out, { ...out.nodes[b.id], extra: { ...eb, a3d: Object.fromEntries(Object.entries(ea.a3d).map(([k, d]) => [k, flip(d)])), a3e: { ...(ea.a3e ?? {}) }, ...(ea.a3only ? { a3only: 1 } : {}) } as never });
  });
  return out;
}

// ---- ✎ Draw: new strokes go into the part, drawn only at this point (a Sprite drawing of its own) ----
export function drawInto(s: Scene, charId: Id, partId: Id, key: string, strokes: Id[]): Scene {
  const r = rigOf(s.nodes[charId]); if (!r || !strokes.length) return s;
  const res = adoptStrokes(s, charId, partId, strokes, nearestSlot(viewSide(r.view).a)); let out = res.scene;
  for (const id of strokes) { const n = out.nodes[id] as Shape | undefined; if (!n || n.kind !== "shape") continue; const { views: _v, ...ex } = (n.extra ?? {}) as SEx & Record<string, unknown>; void _v; out = putShape(out, { ...n, extra: { ...ex, a3d: { [key]: dOf(n.geom) }, a3e: { [key]: 1 }, a3only: 1 } as never }); }
  return ensurePad(out, charId, res.part ?? partId);
}

// ---- which test poses use a point (the part's nearest point there) ----
export function nearestPoint(pad: APad, col: number, row: number): string { return zone({ ...pad, pts: {} }, col, row, () => true) ?? akey(0, 0); }
export function placeOf(r: Rig, partId: Id): [number, number] | null {
  const p = r.parts.find((q) => q.node === partId); if (!p) return null; const { a } = viewSide(r.view), F = boneFacing(withPins(viewRig(r), a), a), f = F.get(p.bone), rb = r.a360?.[partId]?.rowBy, fr = (rb && F.get(rb)) || f; return f && fr ? [f.a, rowOf(fr.tow)] : null;
}
export { poseBones, affApply };

// ---- ⤓ Save profile / ⤒ Load: every pad + every point drawing, by bone and shape order (so it loads onto the same character again, or one made from it) ----
export interface A3Profile { kind: "tooner-a360"; v: 1; parts: Record<string, { pad: APad; shapes: { a3d?: Record<string, string>; a3e?: Record<string, 1>; a3only?: 1 }[] }> }
export function exportProfile(s: Scene, charId: Id): A3Profile {
  const r = rigOf(s.nodes[charId]), parts: A3Profile["parts"] = {};
  for (const p of r?.parts ?? []) { const pad = r!.a360?.[p.node]; if (!pad) continue; const boneOf = (node: Id) => r!.parts.find((x) => x.node === node)?.bone; parts[p.bone] = { pad: { ...pad, mask: pad.mask && boneOf(pad.mask.by) ? { ...pad.mask, by: "bone:" + boneOf(pad.mask.by) } : undefined, pts: Object.fromEntries(Object.entries(pad.pts).map(([k, q]) => [k, { ...q, lay: q.lay && boneOf(q.lay.part) ? { ...q.lay, part: "bone:" + boneOf(q.lay.part) } : undefined }])) }, /* other parts by their bone (ids differ between characters) */ shapes: shapesOf(s, p.node).map((n) => { const ex = (n.extra ?? {}) as SEx; return { ...(ex.a3d ? { a3d: ex.a3d } : {}), ...(ex.a3e ? { a3e: ex.a3e } : {}), ...(ex.a3only ? { a3only: 1 as const } : {}) }; }) }; }
  return { kind: "tooner-a360", v: 1, parts };
}
export function importProfile(s: Scene, charId: Id, prof: A3Profile): { scene: Scene; n: number } {
  const r = rigOf(s.nodes[charId]); if (!r || prof?.kind !== "tooner-a360") return { scene: s, n: 0 }; let out = s, n = 0;
  for (const [bone, q] of Object.entries(prof.parts ?? {})) {
    const p = r.parts.find((x) => x.bone === bone && s.nodes[x.node]); if (!p) continue; n++;
    const nodeOf = (ref: string) => (ref.startsWith("bone:") ? r.parts.find((x) => x.bone === ref.slice(5) && s.nodes[x.node])?.node : ref);
    const pts = Object.fromEntries(Object.entries(q.pad.pts).map(([k, pt]) => { const lp = pt.lay && nodeOf(pt.lay.part); return [k, { ...pt, lay: pt.lay && lp ? { ...pt.lay, part: lp } : undefined }]; }));
    const mb = q.pad.mask && nodeOf(q.pad.mask.by);
    out = setPad(out, charId, p.node, () => ({ ...q.pad, pts, mask: q.pad.mask && mb ? { ...q.pad.mask, by: mb } : undefined }));
    shapesOf(out, p.node).forEach((sh, i) => { const src = q.shapes[i]; if (!src) return; const { a3d: _a, a3e: _e, a3only: _o, a3g: _g, ...ex } = (sh.extra ?? {}) as SEx & Record<string, unknown>; void _a; void _e; void _o; void _g; out = putShape(out, { ...out.nodes[sh.id], extra: { ...ex, ...src } as never }); });
  }
  return { scene: out, n };
}
