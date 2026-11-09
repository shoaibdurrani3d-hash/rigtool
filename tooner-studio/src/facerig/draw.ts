// Face rig drawing: controls -> shape keys + procedural moves (lids, jaw, smile,
// brows, pupils, eye styles) -> part adjustments -> the head sphere -> canvas.
import type { FaceRigLayer, FRPart, FRSub, FaceExtra } from "../engine/types";
import type { VPath, P2 } from "../vector/geom";
import { bbox, mapPath, tracePath } from "../vector/geom";
import type { VecItem } from "../rig/svg";
import { drawAppearance, paintStyle, type Appearance } from "../vector/stroke";
import { paintAt } from "../vector/animate";
import { controlValues } from "./controls";
import { trackAt } from "../engine/tracks";
import { drawMark, MARKS } from "../face/marks";
import { extraMotion } from "../face/draw";
import { drawColorEvents } from "../face/colors";

type V = Record<string, number>;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const sm = (e0: number, e1: number, x: number) => { const k = clamp((x - e0) / (e1 - e0), 0, 1); return k * k * (3 - 2 * k); };
const R = 100;

// ------------------------------------------------------------------ sphere
// A head that turns: every point sits on a sphere (or on a flat card in front of
// it, or a blend: flat 0..1), turns with yaw / pitch, and comes back to the screen.
export interface Head3 { on: boolean; flat: number; yaw: number; pitch: number }
export function proj3(h: Head3, x: number, y: number, depth: number): { x: number; y: number; z: number } {
  if (!h.on || (!h.yaw && !h.pitch)) return { x, y, z: R + depth };
  const Rs = R, r2 = x * x + y * y;
  const zs = (r2 < Rs * Rs ? Math.sqrt(Rs * Rs - r2) : 0) + depth;
  const z0 = (R + depth) * (1 - h.flat) + zs * h.flat;
  const cp = Math.cos(h.pitch), sp = Math.sin(h.pitch), cy = Math.cos(h.yaw), syw = Math.sin(h.yaw);
  const y1 = y * cp + z0 * sp, z1 = -y * sp + z0 * cp;            // nod (down = +)
  const x2 = x * cy + z1 * syw, z2 = -x * syw + z1 * cy;          // turn (to screen right = +)
  return { x: x2, y: y1, z: z2 };
}
// how much of a point at (x, y) faces the viewer once turned (fade on the far side)
export function facing(h: Head3, x: number, y: number): number {
  if (!h.on || (!h.yaw && !h.pitch)) return 1;
  const p = proj3(h, x, y, 0);
  return sm(-0.05, 0.3, p.z / R);
}

// ------------------------------------------------------------------ poses
// which poses each control drives (weights 0..1)
function weights(role: string, v: V, s: string): Record<string, number> {
  if (role === "mouth") return { open: v["mouth.open"], wide: Math.max(0, v["mouth.wide"]), narrow: Math.max(0, -v["mouth.wide"]), smile: Math.max(0, v["mouth.smile"]), frown: Math.max(0, -v["mouth.smile"]) };
  if (role === "eye") {
    const closed = v[`eye${s}.blink`], k = 1 - closed;                 // a closing eye takes over the other poses
    return { closed, blink: 0, happy: v[`eye${s}.happy`] * k, squint: v[`eye${s}.squint`] * k * (1 - v[`eye${s}.happy`]), wide: v[`eye${s}.wide`] * k, angry: Math.max(0, v[`eye${s}.lid`]) * k, sad: Math.max(0, -v[`eye${s}.lid`]) * k };
  }
  if (role === "brow") return { raise: Math.max(0, v[`brow${s}.raise`]), up: 0, lower: Math.max(0, -v[`brow${s}.raise`]), angry: Math.max(0, -v[`brow${s}.inner`]), sad: Math.max(0, v[`brow${s}.inner`]) };
  return {};
}
// additive blend of matched outlines: rest + sum(w * (pose - rest))
function blend(s: FRSub, w: Record<string, number>): VecItem[] {
  const act = Object.entries(w).filter(([k, x]) => x > 1e-4 && s.keys[k]);
  if (!act.length) return s.items;
  return s.items.map((it, i) => ({
    ...it,
    paths: it.paths.map((p, j) => {
      const nodes = p.nodes.map((n) => ({ ...n }));
      for (const [k, x] of act) {
        const kp = s.keys[k][i]?.paths[j];
        if (!kp || kp.nodes.length !== nodes.length) continue;
        for (let q = 0; q < nodes.length; q++) { nodes[q].x += (kp.nodes[q].x - p.nodes[q].x) * x; nodes[q].y += (kp.nodes[q].y - p.nodes[q].y) * x; }
      }
      return { closed: p.closed, nodes };
    })
  }));
}
const subOf = (P: FRPart, name: string) => P.sub.find((q) => q.name === name && q.visible !== false);
const pathsOf = (items: VecItem[]) => items.flatMap((i) => i.paths);
const mapItems = (items: VecItem[], f: (x: number, y: number) => P2): VecItem[] => items.map((it) => ({ ...it, paths: it.paths.map((p) => mapPath(p, f)) }));
const firstStroke = (a?: Appearance) => { const s = a?.items.find((i) => i.kind === "stroke"); return s && s.paint.type === "solid" ? s.paint.color : null; };
const firstFill = (a?: Appearance) => { const s = a?.items.find((i) => i.kind === "fill"); return s && s.paint.type === "solid" ? s.paint.color : null; };

// ------------------------------------------------------------------ the frame
export interface RigFrame { parts: { P: FRPart; draw: DrawPiece[]; op: number; front?: boolean }[]; head: VPath[]; headBox: { x0: number; y0: number; x1: number; y1: number }; h3: Head3; tilt: number; anchors: Record<string, P2> }
interface DrawPiece { items: VecItem[]; sub: FRSub; clip?: VPath[]; op?: number; procedural?: (ctx: CanvasRenderingContext2D) => void }
// keyable part properties: part.<id>.x / y / s / r / op on top of the part's own values
const ptv = (L: FaceRigLayer, k: string, t: number, d: number) => (L.tracks[k]?.length ? trackAt(L, k, t) : d);

export function rigFrame(L: FaceRigLayer, t: number, extraYaw = 0): RigFrame {
  const v = controlValues(L, t);
  const h3: Head3 = { on: L.sphere.on, flat: clamp(L.sphere.flat, 0, 1), yaw: (clamp(v["head.turn"] + extraYaw, -110, 110) * Math.PI) / 180, pitch: (v["head.nod"] * Math.PI) / 180 };
  const out: RigFrame["parts"] = [];
  let head: VPath[] = [];
  const anchors: Record<string, P2> = {};
  for (const P of L.parts) {
    if (!P.visible) continue;
    const s = P.side, [ax, ay] = P.anchor, id = "part." + P.id + ".";
    const mx = (P.role === "mouth" ? v["mouth.x"] : 0) + ptv(L, id + "x", t, 0), my = (P.role === "mouth" ? v["mouth.y"] : 0) + ptv(L, id + "y", t, 0);
    const sc = P.scale * ptv(L, id + "s", t, 1), rot = P.rot + ptv(L, id + "r", t, 0);
    const cr = Math.cos((rot * Math.PI) / 180), sr = Math.sin((rot * Math.PI) / 180);
    const adj = (x: number, y: number): P2 => { const X = (x - ax) * sc, Y = (y - ay) * sc; return [ax + P.dx + mx + X * cr - Y * sr, ay + P.dy + my + X * sr + Y * cr]; };
    const mode = P.role === "ear" ? "rim" : P.role === "hair_front" || P.role === "hair_back" || (P.role === "acc" && /hat|cap|hair/i.test(P.name)) ? "shell" : P.role === "head" ? "static" : "surface";
    const pa = adj(ax, ay);
    let toHead: (x: number, y: number) => P2 = (x, y) => [x, y];
    let op = 1, front: boolean | undefined;
    const turned = h3.on && (h3.yaw || h3.pitch);
    if (mode === "surface" && turned) {
      const lim = P.depth > 6 ? Infinity : R * 0.985;
      toHead = (x, y) => { const q = proj3(h3, x, y, P.depth); const r = Math.hypot(q.x, q.y); return r > lim ? [(q.x * lim) / r, (q.y * lim) / r] : [q.x, q.y]; };
      op = facing(h3, pa[0], pa[1]);
    } else if (mode === "rim" && turned) {
      const q = proj3(h3, pa[0], pa[1], 0); const dxr = q.x - pa[0], dyr = q.y - pa[1];
      toHead = (x, y) => [x + dxr, y + dyr]; front = q.z > R * 0.15;
    } else if (mode === "shell" && turned) {
      const q = proj3(h3, 0, pa[1], R * (P.role === "hair_back" ? -0.4 : 0.35)); const k = 1 - 0.12 * Math.abs(Math.sin(h3.yaw));
      const sy = q.y - pa[1];
      toHead = (x, y) => [x * k + q.x * (P.role === "hair_back" ? 0.25 : 0.55), y + sy * 0.4];
    }
    const H = (x: number, y: number): P2 => { const a = adj(x, y); return toHead(a[0], a[1]); };
    anchors[P.role + s] = toHead(pa[0], pa[1]);
    const pieces = piecesFor(P, v, H, s);
    if (P.role === "head") head = pieces.flatMap((q) => pathsOf(q.items).filter((p) => p.closed));
    out.push({ P, draw: pieces, op: op * clamp(ptv(L, id + "op", t, P.opacity ?? 1), 0, 1) * (P.role === "cheek" ? v["cheek.blush"] : 1), front });
  }
  if (!head.length) head = [{ closed: true, nodes: [[0, -R], [R, 0], [0, R], [-R, 0]].map(([x, y], i) => ({ x, y, ix: [-55, 0, 55, 0][i], iy: [0, -55, 0, 55][i], ox: [55, 0, -55, 0][i], oy: [0, 55, 0, -55][i] })) }];
  return { parts: out, head, headBox: bbox(head), h3, tilt: v["head.tilt"], anchors };
}

function piecesFor(P: FRPart, v: V, H: (x: number, y: number) => P2, s: string): DrawPiece[] {
  const w = weights(P.role, v, s);
  const out: DrawPiece[] = [];
  const subOp = (q: FRSub) => q.opacity ?? 1;
  if (P.role === "eye") {
    const swap = Math.round(v["eye.swap"]);
    const white = subOf(P, "white"), shape = white || subOf(P, "main") || P.sub[0];
    const B = bbox(pathsOf(shape?.items || []));
    const ecx = (B.x0 + B.x1) / 2, ecy = (B.y0 + B.y1) / 2, hw = Math.max(2, (B.x1 - B.x0) / 2), hh = Math.max(2, (B.y1 - B.y0) / 2);
    const ink = firstStroke(white?.items[0]?.appearance) || firstFill(subOf(P, "pupil")?.items[0]?.appearance) || firstFill(shape?.items[0]?.appearance) || "#1d1d1d";
    if (swap > 0) { out.push({ items: [], sub: { name: "swap", items: [], keys: {} }, procedural: (ctx) => drawSwap(ctx, swap, H, ecx, ecy, Math.max(hw, hh), ink) }); return out; }
    const shaped = shape ? blend(shape, w) : [];
    const clip = white ? pathsOf(mapItems(shaped, H)).filter((p) => p.closed) : undefined;
    const closed = w.closed || 0;
    for (const q of P.sub) {
      if (q.visible === false) continue;
      if (q === shape) { out.push({ items: mapItems(shaped, H), sub: q, op: subOp(q) }); continue; }
      if ((q.name === "pupil" || q.name === "shine") && white) {
        const pb = bbox(pathsOf(q.items)), pr = Math.max(1, (pb.x1 - pb.x0) / 2), pcx = (pb.x0 + pb.x1) / 2, pcy = (pb.y0 + pb.y1) / 2;
        const lx = v["look.x"] * Math.max(0, hw - pr) * 0.8, ly = v["look.y"] * Math.max(0, hh - pr) * 0.7, k = q.name === "pupil" ? v["pupil.size"] / 100 : 1;
        out.push({ items: mapItems(blend(q, w), (x, y) => H(pcx + (x - pcx) * k + lx, pcy + (y - pcy) * k + ly)), sub: q, clip, op: subOp(q) * (1 - sm(0.85, 1, closed)) });
        continue;
      }
      out.push({ items: mapItems(blend(q, w), H), sub: q, clip: q.name === "lid_top" || q.name === "lid_bottom" ? clip : undefined, op: subOp(q) });
    }
    // the white draws first, then pupil / shine, then lids and lashes
    const rank = (d: DrawPiece) => (d.sub === shape ? 0 : d.sub.name === "pupil" ? 1 : d.sub.name === "shine" ? 2 : 3);
    return out.sort((a, b) => rank(a) - rank(b));
  }
  if (P.role === "mouth") {
    const ref = subOf(P, "inner") || subOf(P, "main") || subOf(P, "line") || P.sub[0];
    const B = bbox(pathsOf(ref?.items || [])), cx = (B.x0 + B.x1) / 2, hw = Math.max(4, (B.x1 - B.x0) / 2);
    const skew = v["mouth.skew"];
    // smirk: one corner up (dense outlines, so a simple per-point lift stays smooth)
    const K = (x: number, y: number): P2 => { if (!skew) return H(x, y); const u = clamp((x - cx) / hw, -1.2, 1.2); return H(x, y - skew * hw * 0.3 * Math.max(0, u * Math.sign(skew)) ** 2 + Math.abs(skew) * hw * 0.05 * Math.max(0, -u * Math.sign(skew)) ** 2); };
    const inner = subOf(P, "inner");
    const innerItems = inner ? mapItems(blend(inner, w), K) : null;
    const clip = innerItems ? pathsOf(innerItems).filter((p) => p.closed) : undefined;
    for (const q of P.sub) {
      if (q.visible === false) continue;
      if (q === inner) { out.push({ items: innerItems!, sub: q, op: subOp(q) }); continue; }
      const op = q.name === "tongue" ? v["mouth.tongue"] : q.name.startsWith("teeth") ? v["mouth.teeth"] : 1;
      out.push({ items: mapItems(blend(q, w), K), sub: q, clip: q.name.startsWith("teeth") || q.name === "tongue" ? clip : undefined, op: op * subOp(q) });
    }
    const rank = (d: DrawPiece) => (d.sub === inner ? 0 : d.sub.name === "line" ? 3 : d.sub.name.startsWith("teeth") || d.sub.name === "tongue" ? 1 : 2);
    return out.sort((a, b) => rank(a) - rank(b));
  }
  if (P.role === "brow") {
    const all = pathsOf(P.sub.flatMap((q) => q.items)), b = bbox(all), span = Math.max(1, b.x1 - b.x0), innerIsRight = P.anchor[0] < 0;
    const outer = v[`brow${s}.outer`];
    for (const q of P.sub) {
      if (q.visible === false) continue;
      out.push({ items: mapItems(blend(q, w), (x, y) => { let u = (x - b.x0) / span; if (innerIsRight) u = 1 - u; return H(x, y - outer * span * 0.22 * clamp(u, 0, 1)); }), sub: q, op: subOp(q) });
    }
    return out;
  }
  for (const q of P.sub) { if (q.visible === false) continue; out.push({ items: mapItems(blend(q, w), H), sub: q, op: subOp(q) }); }
  return out;
}

function drawSwap(ctx: CanvasRenderingContext2D, k: number, H: (x: number, y: number) => P2, cx: number, cy: number, S: number, ink: string) {
  const path = (pts: [number, number][], close = false) => { ctx.beginPath(); pts.forEach(([x, y], i) => { const p = H(cx + x * S, cy + y * S); if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); }); if (close) ctx.closePath(); };
  const arc = (r: number, a0: number, a1: number, ox = 0, oy = 0, n = 18) => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / n; return [ox + Math.cos(a) * r, oy + Math.sin(a) * r] as [number, number]; });
  ctx.save(); ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.strokeStyle = ink; ctx.fillStyle = ink; ctx.lineWidth = Math.max(2.5, S * 0.22);
  if (k === 1) { path(arc(0.75, Math.PI * 1.1, Math.PI * 1.9, 0, 0.35)); ctx.stroke(); }                    // ^
  else if (k === 2) { path([[-0.85, 0.1], [0.85, 0.1]]); ctx.stroke(); }                                    // –
  else if (k === 3) { ctx.fillStyle = "#ff3b6b"; path(Array.from({ length: 33 }, (_, i) => { const a = (i / 32) * Math.PI * 2, x = 16 * Math.sin(a) ** 3, y = -(13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)); return [x / 17, y / 17] as [number, number]; }), true); ctx.fill(); }
  else if (k === 4) { path(Array.from({ length: 60 }, (_, i) => { const a = i * 0.32, r = 0.06 + i * 0.015; return [Math.cos(a) * r, Math.sin(a) * r] as [number, number]; })); ctx.lineWidth = Math.max(1.8, S * 0.14); ctx.stroke(); }
  else if (k === 5) { ctx.fillStyle = "#ffc93c"; path(Array.from({ length: 10 }, (_, i) => { const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 0.4 : 0.95; return [Math.cos(a) * r, Math.sin(a) * r] as [number, number]; }), true); ctx.fill(); ctx.lineWidth = Math.max(1.5, S * 0.08); ctx.stroke(); }
  else if (k === 6) { path([[-0.6, -0.6], [0.6, 0.6]]); ctx.stroke(); path([[0.6, -0.6], [-0.6, 0.6]]); ctx.stroke(); }
  else if (k === 7) { path(arc(0.22, 0, Math.PI * 2), true); ctx.fill(); }
  else if (k === 8) { path(arc(0.7, 0, Math.PI * 2), true); ctx.lineWidth = Math.max(2, S * 0.14); ctx.stroke(); path(arc(0.2, 0, Math.PI * 2), true); ctx.fill(); }
  ctx.restore();
}

// ------------------------------------------------------------------ drawing
function withOverrides(it: VecItem, s: FRSub): Appearance {
  if (!s.fill && !s.stroke && !s.width) return it.appearance;
  return { items: it.appearance.items.map((a) => {
    if (a.kind === "fill" && s.fill) return { ...a, paint: { type: "solid", color: s.fill } };
    if (a.kind === "stroke") return { ...a, ...(s.stroke ? { paint: { type: "solid" as const, color: s.stroke } } : {}), ...(s.width ? { width: s.width } : {}) };
    return a;
  }) };
}
function drawPiece(ctx: CanvasRenderingContext2D, d: DrawPiece) {
  if ((d.op ?? 1) <= 0.003) return;
  ctx.save();
  if (d.op !== undefined) ctx.globalAlpha *= d.op;
  if (d.clip?.length) { ctx.beginPath(); for (const p of d.clip) tracePath(ctx, p); ctx.clip(); }
  for (const it of d.items) drawAppearance(ctx, it.paths, withOverrides(it, d.sub), { scale: 1 });
  if (d.procedural) d.procedural(ctx);
  ctx.restore();
}

// draw the rig in face units (the caller has placed the canvas at the head)
export function drawFaceRig(ctx: CanvasRenderingContext2D, L: FaceRigLayer, t: number, extraYaw = 0): RigFrame {
  const fr = rigFrame(L, t, extraYaw);
  ctx.save();
  ctx.rotate((fr.tilt * Math.PI) / 180);
  // skin colour (for procedural lids)
  const headPart = fr.parts.find((q) => q.P.role === "head");
  const headSub = headPart?.P.sub[0];
  const skin = L.skin ? paintAt(L.skin, L.skinKeys, t) : null;
  const skinCol = skin && skin.type === "solid" ? skin.color : headSub?.fill || firstFill(headSub?.items[0]?.appearance) || "#f2d0b0";
  (ctx as unknown as { __skin?: string }).__skin = skinCol;
  const layer = (p: (typeof fr.parts)[number]) => { ctx.save(); ctx.globalAlpha *= p.op; for (const d of p.draw) drawPiece(ctx, d); ctx.restore(); };
  for (const p of fr.parts) if (p.P.role === "hair_back") layer(p);
  for (const p of fr.parts) if (p.P.role === "ear" && !p.front) layer(p);
  if (headPart) {
    for (const d of headPart.draw) {
      if (skin) { ctx.save(); for (const it of d.items) { ctx.beginPath(); for (const q of it.paths) tracePath(ctx, q); ctx.fillStyle = paintStyle(ctx, skin, fr.headBox); ctx.fill(); } ctx.restore(); drawPiece(ctx, { ...d, items: d.items.map((it) => ({ ...it, appearance: { items: it.appearance.items.filter((a) => a.kind === "stroke") } })) }); }
      else drawPiece(ctx, d);
    }
  }
  drawColorEvents(ctx, L as never, t, fr.head, fr.headBox);
  drawShade(ctx, L, t, fr);
  for (const p of fr.parts) if (p.P.role === "ear" && p.front) layer(p);
  for (const role of ["cheek", "eye", "brow", "nose", "mouth", "acc", "hair_front"]) for (const p of fr.parts) if (p.P.role === role) layer(p);
  for (const e of L.extras) drawRigMark(ctx, L, e, t, fr);
  ctx.restore();
  delete (ctx as unknown as { __skin?: string }).__skin;
  return fr;
}
// marks around the head (the emotion panel's), riding the sphere
const LEGACY = 100 / 88;
function drawRigMark(ctx: CanvasRenderingContext2D, L: FaceRigLayer, e: FaceExtra, t: number, fr: RigFrame) {
  if (e.kind !== "mark" || e.name === "shade_top") return;
  const mo = extraMotion(e, t);
  if (!mo || mo.k <= 0.001) return;
  const A = fr.anchors, lg = (p?: P2): P2 | undefined => (p ? [200 + p[0] / LEGACY, 205 + p[1] / LEGACY] : undefined);
  const a = MARKS[e.name]?.anchor({ eyeL: lg(A.eyeL)!, eyeR: lg(A.eyeR)!, mouth: lg(A.mouth)!, browL: lg(A.browL)!, browR: lg(A.browR)! } as Record<string, P2>) || [0, 0];
  let x = a[0] * LEGACY + e.x, y = a[1] * LEGACY + e.y, op = 1, sx = 1;
  if (fr.h3.on && (fr.h3.yaw || fr.h3.pitch)) {
    if (x * x + y * y < R * R) { const q = proj3(fr.h3, x, y, 0); op = sm(-0.05, 0.3, q.z / R); sx = Math.max(0.2, Math.cos(fr.h3.yaw)); x = q.x; y = q.y; }
    else { x += R * Math.sin(fr.h3.yaw) * 0.6; }
  }
  if (op <= 0.01) return;
  ctx.save();
  ctx.translate(x + mo.dx, y + mo.dy);
  ctx.scale(sx, 1);
  ctx.rotate(((e.rot + mo.rot) * Math.PI) / 180);
  ctx.scale(e.scale * mo.k * LEGACY * (e.mirror ? -1 : 1), e.scale * mo.k * LEGACY);
  ctx.globalAlpha *= mo.op * op;
  drawMark(ctx, e.name, e.style || "flat", e.color);
  ctx.restore();
  void L;
}
function drawShade(ctx: CanvasRenderingContext2D, L: FaceRigLayer, t: number, fr: RigFrame) {
  for (const e of L.extras) {
    if (e.kind !== "mark" || e.name !== "shade_top") continue;
    const mo = extraMotion(e, t);
    if (!mo || mo.op <= 0.01) continue;
    const ey = Math.min(fr.anchors.eyeL?.[1] ?? -10, fr.anchors.eyeR?.[1] ?? -10) + 12, col = e.color || MARKS.shade_top.color, bb = fr.headBox;
    ctx.save(); ctx.beginPath(); for (const q of fr.head) tracePath(ctx, q); ctx.clip();
    ctx.globalAlpha *= mo.op * Math.min(1, mo.k);
    const g = ctx.createLinearGradient(0, bb.y0, 0, ey);
    g.addColorStop(0, col); g.addColorStop(0.55, col + "dd"); g.addColorStop(1, col + "00");
    ctx.fillStyle = g; ctx.globalCompositeOperation = "multiply"; ctx.fillRect(bb.x0 - 2, bb.y0 - 2, bb.x1 - bb.x0 + 4, ey - bb.y0 + 2);
    ctx.restore();
  }
}
// a simple outline for picking the face in the viewport (screen space)
export function rigHitPath(x: number, y: number, s: number): VPath {
  const r = 105 * s;
  return { closed: true, nodes: [[0, -1], [1, 0], [0, 1], [-1, 0]].map(([a, b]) => ({ x: x + a * r, y: y + b * r, ix: 0, iy: 0, ox: 0, oy: 0 })) };
}
