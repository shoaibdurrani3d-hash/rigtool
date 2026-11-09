// Face rig drawing: controls -> shape keys + procedural moves (lids, jaw, smile,
// brows, pupils, eye styles) -> part adjustments -> the head sphere -> canvas.
import type { FaceRigLayer, FRPart, FRSub, FaceExtra } from "../engine/types";
import type { VPath, P2 } from "../vector/geom";
import { bbox, mapPath, tracePath } from "../vector/geom";
import type { VecItem } from "../rig/svg";
import { drawAppearance, paintStyle, type Appearance } from "../vector/stroke";
import { morphPath } from "../vector/muscle";
import { paintAt } from "../vector/animate";
import { controlValues } from "./controls";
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

// ------------------------------------------------------------------ shape keys
const KEYMAP: Record<string, (v: V, side: string) => Record<string, number>> = {
  mouth: (v) => ({ open: v["mouth.open"], wide: Math.max(0, v["mouth.wide"]), narrow: Math.max(0, -v["mouth.wide"]), smile: Math.max(0, v["mouth.smile"]), frown: Math.max(0, -v["mouth.smile"]), smirk: Math.abs(v["mouth.skew"]) }),
  eye: (v, s) => ({ blink: v[`eye${s}.blink`], closed: v[`eye${s}.blink`], squint: v[`eye${s}.squint`], wide: v[`eye${s}.wide`], angry: Math.max(0, v[`eye${s}.lid`]), sad: Math.max(0, -v[`eye${s}.lid`]) }),
  brow: (v, s) => ({ raise: Math.max(0, v[`brow${s}.raise`]), up: Math.max(0, v[`brow${s}.raise`]), lower: Math.max(0, -v[`brow${s}.raise`]), down: Math.max(0, -v[`brow${s}.raise`]), angry: Math.max(0, -v[`brow${s}.inner`]), sad: Math.max(0, v[`brow${s}.inner`]), worried: Math.max(0, v[`brow${s}.inner`]), outer: Math.max(0, v[`brow${s}.outer`]) })
};
function blendKeys(s: FRSub, w: Record<string, number>): VecItem[] {
  const act = Object.entries(w).filter(([k, x]) => x > 1e-4 && s.keys[k]);
  if (!act.length) return s.items;
  return s.items.map((it, i) => ({
    ...it,
    paths: it.paths.map((p, j) => {
      let q = p;
      for (const [k, x] of act) {
        const kp = s.keys[k][i]?.paths[j];
        if (!kp) continue;
        // additive: base + x * (key - base)
        const m = morphPath(p, kp, 1);
        q = { closed: q.closed, nodes: q.nodes.map((n, ni) => { const b = p.nodes[ni], d = m.nodes[ni]; if (!b || !d) return n; return { ...n, x: n.x + (d.x - b.x) * x, y: n.y + (d.y - b.y) * x, ix: n.ix + (d.ix - b.ix) * x, iy: n.iy + (d.iy - b.iy) * x, ox: n.ox + (d.ox - b.ox) * x, oy: n.oy + (d.oy - b.oy) * x }; }) };
      }
      return q;
    })
  }));
}
const hasKey = (s: FRSub, ...names: string[]) => names.some((n) => !!s.keys[n]);
const subOf = (P: FRPart, name: string) => P.sub.find((q) => q.name === name && q.visible !== false);
const pathsOf = (items: VecItem[]) => items.flatMap((i) => i.paths);
const mapItems = (items: VecItem[], f: (x: number, y: number) => P2): VecItem[] => items.map((it) => ({ ...it, paths: it.paths.map((p) => mapPath(p, f)) }));
// per-node map that knows which node it is (for mouths: top / bottom chain)
function mapNodes(p: VPath, f: (x: number, y: number, i: number) => P2): VPath {
  return { closed: p.closed, nodes: p.nodes.map((n, i) => { const a = f(n.x, n.y, i), ii = f(n.x + n.ix, n.y + n.iy, i), o = f(n.x + n.ox, n.y + n.oy, i); return { ...n, x: a[0], y: a[1], ix: ii[0] - a[0], iy: ii[1] - a[1], ox: o[0] - a[0], oy: o[1] - a[1] }; }) };
}
// which nodes of a closed mouth shape belong to the lower lip (the chain from the
// rightmost corner back to the leftmost, or the lower of the two chains)
function bottomChain(p: VPath): boolean[] {
  const n = p.nodes.length, out = new Array(n).fill(false);
  if (!p.closed || n < 3) return out;
  let L = 0, Rr = 0;
  p.nodes.forEach((q, i) => { if (q.x < p.nodes[L].x) L = i; if (q.x > p.nodes[Rr].x) Rr = i; });
  const a: number[] = [], b: number[] = [];
  for (let i = (L + 1) % n; i !== Rr; i = (i + 1) % n) a.push(i);
  for (let i = (Rr + 1) % n; i !== L; i = (i + 1) % n) b.push(i);
  const my = (ix: number[]) => ix.length ? ix.reduce((s, i) => s + p.nodes[i].y, 0) / ix.length : 0;
  const low = my(a) > my(b) + 1e-6 ? a : my(b) > my(a) + 1e-6 ? b : b;   // tie: the chain after the right corner
  for (const i of low) out[i] = true;
  return out;
}

// ------------------------------------------------------------------ the frame
export interface RigFrame { parts: { P: FRPart; draw: DrawPiece[]; op: number; front?: boolean }[]; head: VPath[]; headBox: { x0: number; y0: number; x1: number; y1: number }; h3: Head3; tilt: number; anchors: Record<string, P2> }
interface DrawPiece { items: VecItem[]; sub: FRSub; clip?: VPath[]; op?: number; procedural?: (ctx: CanvasRenderingContext2D) => void }

export function rigFrame(L: FaceRigLayer, t: number, extraYaw = 0): RigFrame {
  const v = controlValues(L, t);
  const h3: Head3 = { on: L.sphere.on, flat: clamp(L.sphere.flat, 0, 1), yaw: ((v["head.turn"] + extraYaw) * Math.PI) / 180, pitch: (v["head.nod"] * Math.PI) / 180 };
  const out: RigFrame["parts"] = [];
  let head: VPath[] = [];
  const anchors: Record<string, P2> = {};
  for (const P of L.parts) {
    if (!P.visible) continue;
    const s = P.side, [ax, ay] = P.anchor;
    // part adjustment (and the mouth's own move control) about its anchor
    const mx = P.role === "mouth" ? v["mouth.x"] : 0, my = P.role === "mouth" ? v["mouth.y"] : 0;
    const cr = Math.cos((P.rot * Math.PI) / 180), sr = Math.sin((P.rot * Math.PI) / 180);
    const adj = (x: number, y: number): P2 => { const X = (x - ax) * P.scale, Y = (y - ay) * P.scale; return [ax + P.dx + mx + X * cr - Y * sr, ay + P.dy + my + X * sr + Y * cr]; };
    // head-space mapping of a point (surface parts ride the sphere)
    const mode = P.role === "ear" ? "rim" : P.role === "hair_front" || P.role === "hair_back" || (P.role === "acc" && /hat|cap|hair/i.test(P.name)) ? "shell" : P.role === "head" ? "static" : "surface";
    const pa = adj(ax, ay);
    let toHead: (x: number, y: number) => P2 = (x, y) => [x, y];
    let op = 1, front: boolean | undefined;
    if (mode === "surface") {
      // features stay inside the head outline (only parts that stand off it, like a nose, poke out)
      const lim = P.depth > 6 ? Infinity : R * 0.985;
      toHead = (x, y) => { const q = proj3(h3, x, y, P.depth); if (!h3.on || (!h3.yaw && !h3.pitch)) return [q.x, q.y]; const r = Math.hypot(q.x, q.y); return r > lim ? [(q.x * lim) / r, (q.y * lim) / r] : [q.x, q.y]; };
      op = facing(h3, pa[0], pa[1]);
    }
    else if (mode === "rim" && h3.on) {
      const q = proj3(h3, pa[0], pa[1], 0); const dxr = q.x - pa[0], dyr = q.y - pa[1];
      toHead = (x, y) => [x + dxr, y + dyr]; front = q.z > R * 0.15;
    } else if (mode === "shell" && h3.on) {
      const q = proj3(h3, 0, pa[1], R * (P.role === "hair_back" ? -0.4 : 0.35)); const k = 1 - 0.12 * Math.abs(Math.sin(h3.yaw));
      const sx = q.x, sy = q.y - pa[1];
      toHead = (x, y) => [x * k + sx * (P.role === "hair_back" ? 0.25 : 0.55), y + sy * 0.4];
    }
    const H = (x: number, y: number): P2 => { const a = adj(x, y); return toHead(a[0], a[1]); };
    anchors[P.role + s] = toHead(pa[0], pa[1]);
    const pieces = piecesFor(P, v, H);
    if (P.role === "head") head = pieces.flatMap((q) => pathsOf(q.items).filter((p) => p.closed));
    out.push({ P, draw: pieces, op: op * (P.role === "cheek" ? v["cheek.blush"] : 1), front });
  }
  if (!head.length) head = [{ closed: true, nodes: [[0, -R], [R, 0], [0, R], [-R, 0]].map(([x, y], i) => ({ x, y, ix: [-55, 0, 55, 0][i], iy: [0, -55, 0, 55][i], ox: [55, 0, -55, 0][i], oy: [0, 55, 0, -55][i] })) }];
  return { parts: out, head, headBox: bbox(head), h3, tilt: v["head.tilt"], anchors };
}

// one part's pieces at these control values (already mapped to head space by H)
function piecesFor(P: FRPart, v: V, H: (x: number, y: number) => P2): DrawPiece[] {
  const s = P.side;
  const w = KEYMAP[P.role]?.(v, s) || {};
  const morph = (q: FRSub) => blendKeys(q, w);
  const out: DrawPiece[] = [];
  if (P.role === "brow") {
    // raise / inner / outer bend the brow along its length (inner end = toward the nose)
    const all = pathsOf(P.sub.flatMap((q) => q.items)), b = bbox(all), x0 = b.x0, x1 = b.x1, span = Math.max(1, x1 - x0);
    const innerIsRight = P.anchor[0] < 0;
    const raise = v[`brow${s}.raise`], inner = v[`brow${s}.inner`], outer = v[`brow${s}.outer`];
    for (const q of P.sub) {
      if (q.visible === false) continue;
      const items = morph(q);
      const f = (x: number, y: number): P2 => {
        let u = (x - x0) / span; if (innerIsRight) u = 1 - u;          // 0 inner .. 1 outer
        const dy = -(hasKey(q, "raise", "up", "lower", "down") ? 0 : raise * 14) - (hasKey(q, "angry", "sad", "worried") ? 0 : inner * 14 * Math.pow(1 - u, 1.3)) - (hasKey(q, "outer") ? 0 : outer * 11 * Math.pow(u, 1.3));
        return H(x, y + dy);
      };
      out.push({ items: mapItems(items, f), sub: q });
    }
    return out;
  }
  if (P.role === "mouth") return mouthPieces(P, v, w, H);
  if (P.role === "eye") return eyePieces(P, v, w, H);
  for (const q of P.sub) { if (q.visible === false) continue; out.push({ items: mapItems(morph(q), H), sub: q }); }
  return out;
}

function mouthPieces(P: FRPart, v: V, w: Record<string, number>, H: (x: number, y: number) => P2): DrawPiece[] {
  const ref = subOf(P, "inner") || subOf(P, "main") || subOf(P, "line") || P.sub[0];
  if (!ref) return [];
  const rb = bbox(pathsOf(ref.items)), cx = (rb.x0 + rb.x1) / 2, hw = Math.max(4, (rb.x1 - rb.x0) / 2);
  const open = v["mouth.open"], wide = v["mouth.wide"], smile = v["mouth.smile"], skew = v["mouth.skew"];
  const ws = wide >= 0 ? 1 + 0.32 * wide : 1 + 0.45 * wide;
  const Hd = hw * 1.15 * (1 - 0.3 * wide);
  const prof = (u: number) => Math.pow(Math.max(0, 1 - u * u), 0.6);
  const def = (q: FRSub, x: number, y: number, bottom: boolean, top: boolean): P2 => {
    const u = clamp((x - cx) / hw, -1.4, 1.4);
    const k = (c: string) => !hasKey(q, c);
    let X = k("wide") && k("narrow") ? cx + (x - cx) * ws : x;
    let Y = y;
    if (k("smile") && k("frown")) Y += -smile * hw * 0.3 * (u * u - 0.3);
    if (k("smirk")) Y += -skew * hw * 0.32 * Math.max(0, u * Math.sign(skew)) ** 2 + Math.abs(skew) * hw * 0.06 * Math.max(0, -u * Math.sign(skew)) ** 2;
    if (bottom && k("open")) Y += open * Hd * prof(u);
    if (top && wide < 0 && k("open")) Y -= open * Hd * 0.25 * -wide * prof(u);
    if (bottom && wide < 0 && open > 0) X = cx + (X - cx) * (1 - 0.15 * -wide * open);
    return H(X, Y);
  };
  const out: DrawPiece[] = [];
  const innerSub = subOf(P, "inner");
  let innerClip: VPath[] | undefined;
  const shape = (q: FRSub, kind: "lens" | "top" | "bottom") => {
    const items = blendKeys(q, w);
    return items.map((it) => ({ ...it, paths: it.paths.map((p) => {
      const bot = kind === "lens" ? bottomChain(p) : null;
      return mapNodes(p, (x, y, i) => def(q, x, y, kind === "bottom" || (!!bot && bot[i]), kind === "top" || (!!bot && !bot[i])));
    }) }));
  };
  // a mouth drawn only as a line opens procedurally: the line is the upper lip, a
  // dark shape drops under it
  const line = subOf(P, "line") || (!innerSub ? subOf(P, "main") : undefined);
  if (!innerSub && line && open > 0.02) {
    const lp = pathsOf(blendKeys(line, w)).find((p) => p.nodes.length >= 2);
    if (lp) {
      const top = mapNodes(lp, (x, y) => def(line, x, y, false, true));
      const bot = mapNodes(lp, (x, y) => def(line, x, y, true, false));
      const rev = bot.nodes.slice().reverse().map((n) => ({ ...n, ix: n.ox, iy: n.oy, ox: n.ix, oy: n.iy }));
      const closed: VPath = { closed: true, nodes: [...top.nodes, ...rev] };
      const strokeCol = firstStroke(line.items[0]?.appearance) || "#3a1f1a";
      const fill = P.sub.find((q) => q.name === "inner")?.fill || "#5c1e2a";
      out.push({ items: [{ kind: "vector", paths: [closed], appearance: { items: [{ kind: "fill", on: true, paint: { type: "solid", color: fill }, opacity: 1, rule: "nonzero" }] } } as VecItem], sub: { name: "inner_auto", items: [], keys: {} } });
      innerClip = [closed];
      void strokeCol;
    }
  }
  const order = (q: FRSub) => (q.name === "inner" || q.name === "main" ? 0 : 1);
  for (const q of P.sub.slice().sort((a, b) => order(a) - order(b))) {
    if (q.visible === false) continue;
    if (q.name === "inner" || (q.name === "main" && !innerSub && q !== line) ) { const items = shape(q, "lens"); innerClip = pathsOf(items).filter((p) => p.closed); out.push({ items, sub: q }); continue; }
    if (q.name === "teeth_top") { out.push({ items: shape(q, "top"), sub: q, clip: innerClip, op: v["mouth.teeth"] }); continue; }
    if (q.name === "teeth_bottom" || q.name === "tongue") { out.push({ items: shape(q, "bottom"), sub: q, clip: innerClip, op: q.name === "tongue" ? v["mouth.tongue"] : v["mouth.teeth"] }); continue; }
    if (q === line || q.name === "line") { out.push({ items: shape(q, "top"), sub: q }); continue; }
    out.push({ items: shape(q, "lens"), sub: q });
  }
  // the inner shape first, then teeth / tongue, then the lip line on top
  const rank = (d: DrawPiece) => d.sub.name === "inner_auto" || d.sub.name === "inner" ? 0 : d.sub.name === "line" || d.sub === line ? 2 : 1;
  return out.sort((a, b) => rank(a) - rank(b));
}
const firstStroke = (a?: Appearance) => { const s = a?.items.find((i) => i.kind === "stroke"); return s && s.paint.type === "solid" ? s.paint.color : null; };
const firstFill = (a?: Appearance) => { const s = a?.items.find((i) => i.kind === "fill"); return s && s.paint.type === "solid" ? s.paint.color : null; };

function eyePieces(P: FRPart, v: V, w: Record<string, number>, H: (x: number, y: number) => P2): DrawPiece[] {
  const s = P.side, out: DrawPiece[] = [];
  const blink = v[`eye${s}.blink`], squint = v[`eye${s}.squint`], wide = v[`eye${s}.wide`], lid = v[`eye${s}.lid`];
  const swap = Math.round(v["eye.swap"]);
  const white = subOf(P, "white");
  const box = bbox(pathsOf((white || subOf(P, "main") || P.sub[0])?.items || []));
  const ecx = (box.x0 + box.x1) / 2, ecy = (box.y0 + box.y1) / 2, hw = Math.max(2, (box.x1 - box.x0) / 2), hh = Math.max(2, (box.y1 - box.y0) / 2);
  const ink = firstStroke(white?.items[0]?.appearance) || firstFill(subOf(P, "pupil")?.items[0]?.appearance) || firstFill(subOf(P, "main")?.items[0]?.appearance) || "#1d1d1d";
  if (swap > 0) {
    // a drawn eye style replaces the eye (happy arcs, hearts, spirals...)
    const S = Math.max(hw, hh);
    out.push({ items: [], sub: { name: "swap", items: [], keys: {} }, procedural: (ctx) => drawSwap(ctx, swap, H, ecx, ecy, S, ink) });
    return out;
  }
  // the white opens wider / narrows
  const sy = 1 + (hasKey(white || P.sub[0], "wide") ? 0 : 0.16 * wide) - (white && !hasKey(white, "squint") ? 0.06 * squint : 0);
  const E = (x: number, y: number): P2 => H(x, ecy + (y - ecy) * sy);
  const look = (q: FRSub) => {
    const pb = bbox(pathsOf(q.items)), pr = Math.max(1, (pb.x1 - pb.x0) / 2);
    const lx = v["look.x"] * Math.max(0, hw - pr) * 0.8, ly = v["look.y"] * Math.max(0, hh - pr) * 0.7;
    const k = q.name === "pupil" ? v["pupil.size"] / 100 : 1, pcx = (pb.x0 + pb.x1) / 2, pcy = (pb.y0 + pb.y1) / 2;
    return (x: number, y: number): P2 => E(pcx + (x - pcx) * k + lx, pcy + (y - pcy) * k + ly);
  };
  if (!white) {
    // dot / line eyes: blink squashes, fully closed becomes a line
    for (const q of P.sub) {
      if (q.visible === false) continue;
      const items = blendKeys(q, w), sq = hasKey(q, "blink", "closed") ? 1 : Math.max(0.12, 1 - blink * 0.92) * (1 - 0.35 * squint);
      if (blink > 0.88 && !hasKey(q, "blink", "closed")) {
        const S = Math.max(hw, hh);
        out.push({ items: [], sub: q, procedural: (ctx) => { ctx.save(); ctx.strokeStyle = firstFill(q.items[0]?.appearance) || ink; ctx.lineWidth = Math.max(2, S * 0.4); ctx.lineCap = "round"; const a = H(ecx - S * 1.1, ecy), b = H(ecx + S * 1.1, ecy); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); ctx.restore(); } });
        continue;
      }
      out.push({ items: mapItems(items, (x, y) => { const p = look(q)(x, ecy + (y - ecy) * sq); return p; }), sub: q });
    }
    return out;
  }
  const wItems = mapItems(blendKeys(white, w), E);
  const clip = pathsOf(wItems).filter((p) => p.closed);
  const closedness = sm(0.86, 1, blink);
  out.push({ items: wItems, sub: white, op: 1 - closedness });       // a closed eye is just its lid line
  for (const q of P.sub) {
    if (q.visible === false || q === white) continue;
    if (q.name === "pupil" || q.name === "shine") { out.push({ items: mapItems(blendKeys(q, w), look(q)), sub: q, clip, op: 1 - closedness }); continue; }
    if (q.name === "lid_top" || q.name === "lid_bottom" || q.name === "lash") { out.push({ items: mapItems(blendKeys(q, w), E), sub: q, clip: q.name === "lash" ? undefined : clip }); continue; }
    out.push({ items: mapItems(blendKeys(q, w), E), sub: q, clip });
  }
  // procedural lids (when the set has no lid drawings with blink keys)
  const lidTop = subOf(P, "lid_top"), hasLid = !!lidTop && hasKey(lidTop, "blink", "closed");
  if (!hasLid) {
    const skin = P.sub.find((q) => q.name === "white")?.fill ? null : null;
    const innerIsRight = P.anchor[0] < 0, sg = innerIsRight ? 1 : -1;
    const top = box.y0, h = box.y1 - box.y0;
    const bEff = clamp(blink + Math.abs(lid) * 0.22, 0, 1);
    const edge = (x: number) => top + h * bEff + lid * sg * 0.3 * h * ((x - ecx) / hw) * (1 - blink);
    const low = (x: number) => box.y1 - h * (squint * 0.42 + Math.max(0, -lid) * 0.05) + (lid > 0 ? 0 : 0) * x;
    const wStroke = white.items[0]?.appearance.items.find((i) => i.kind === "stroke");
    const lw = wStroke && wStroke.kind === "stroke" ? wStroke.width : 3;
    out.push({ items: [], sub: { name: "lids", items: [], keys: {}, ...(skin ? { fill: skin } : {}) }, clip, procedural: (ctx) => {
      const col = (ctx as unknown as { __skin?: string }).__skin || "#f2d0b0";
      const N = 14, x0 = box.x0 - 4, x1 = box.x1 + 4;
      ctx.save();
      const ga = ctx.globalAlpha;
      if (bEff > 0.005) {
        ctx.beginPath();
        let p = E(x0, top - 6); ctx.moveTo(p[0], p[1]);
        p = E(x1, top - 6); ctx.lineTo(p[0], p[1]);
        for (let i = N; i >= 0; i--) { const x = x0 + ((x1 - x0) * i) / N; p = E(x, edge(x)); ctx.lineTo(p[0], p[1]); }
        ctx.closePath(); ctx.fillStyle = col; ctx.fill();
        if (closedness < 0.99) { ctx.beginPath(); for (let i = 0; i <= N; i++) { const x = x0 + ((x1 - x0) * i) / N; p = E(x, edge(x)); if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); } ctx.strokeStyle = ink; ctx.lineWidth = lw * 1.1; ctx.globalAlpha *= Math.min(1, bEff * 6) * (1 - closedness); ctx.stroke(); }
      }
      if (squint > 0.005) {
        ctx.globalAlpha = ga;
        ctx.beginPath();
        let p = E(x0, box.y1 + 6); ctx.moveTo(p[0], p[1]);
        p = E(x1, box.y1 + 6); ctx.lineTo(p[0], p[1]);
        for (let i = N; i >= 0; i--) { const x = x0 + ((x1 - x0) * i) / N, u = (x - ecx) / hw; p = E(x, low(x) + h * squint * 0.12 * u * u); ctx.lineTo(p[0], p[1]); }
        ctx.closePath(); ctx.fillStyle = col; ctx.fill();
        if (squint > 0.05 && closedness < 0.99) { ctx.beginPath(); for (let i = 0; i <= N; i++) { const x = x0 + ((x1 - x0) * i) / N, u = (x - ecx) / hw; p = E(x, low(x) + h * squint * 0.12 * u * u); if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); } ctx.strokeStyle = ink; ctx.lineWidth = lw * 0.8; ctx.globalAlpha = ga * Math.min(1, squint * 4) * (1 - closedness); ctx.stroke(); }
      }
      ctx.restore();
    } });
  }
  // fully closed: a lid line
  if (closedness > 0.01) out.push({ items: [], sub: { name: "closed", items: [], keys: {} }, procedural: (ctx) => {
    ctx.save(); ctx.globalAlpha *= closedness; ctx.strokeStyle = ink; ctx.lineCap = "round";
    const wStroke = white.items[0]?.appearance.items.find((i) => i.kind === "stroke");
    ctx.lineWidth = Math.max(2.5, (wStroke && wStroke.kind === "stroke" ? wStroke.width : 3) * 1.2);
    ctx.beginPath();
    for (let i = 0; i <= 16; i++) { const u = -1 + i / 8, x = ecx + u * hw, y = ecy + hh * 0.35 + hh * 0.25 * (1 - u * u) * (lid > 0 ? -0.3 : 1); const p = H(x, y); if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); }
    ctx.stroke(); ctx.restore();
  } });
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
