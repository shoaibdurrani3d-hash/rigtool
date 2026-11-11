// Face Kit on the canvas: hover / pick a whole part, outlines, the points of one layer or a
// whole part (Bezier anchors + handles), and the ground grid for orbiting.
import type { FaceKitLayer, Project } from "../engine/types";
import { faceMod } from "../face/loader";
import { KIT_PLACE, toComp, toFace, type KitPlace } from "../engine/kitPlace";
import { traceB, flatB, type Bez } from "../facekit/bez";
import { cameraStateAt, makeProjector } from "../engine/camera";

type FM = NonNullable<ReturnType<typeof faceMod>>;
type Frame = ReturnType<FM["kitFrame"]>;
type Draw = Frame["parts"][number]["draws"][number];
type P2 = [number, number];

// one frame per kit layer, reused while the project / time / turn stay the same
const cache = new Map<string, { p: Project; t: number; turn: number; F: Frame }>();
export function kitFrameOf(P: Project, L: FaceKitLayer, t: number): Frame | null {
  const FM = faceMod();
  if (!FM) return null;
  const turn = KIT_PLACE.get(L.id)?.turn || 0;
  const c = cache.get(L.id);
  if (c && c.p === P && c.t === t && c.turn === turn) return c.F;
  const F = FM.kitFrame(L, t, P.fps, { turn });
  cache.set(L.id, { p: P, t, turn, F });
  return F;
}
let hc: CanvasRenderingContext2D | null = null;
const hctx = () => hc || (hc = document.createElement("canvas").getContext("2d")!);
const path = (b: Bez) => { const q = new Path2D(); traceB(q, b); return q; };
function bb(b: Bez) { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const p of [b.start, ...b.segs.flat()]) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); } return { x0, y0, x1, y1 }; }
// a layer is "showing" unless it sits completely outside the shape that clips it (a parked lid)
function showing(d: Draw, draws: Draw[], depth = 0): boolean {
  const c = d.layer.clip, t = c ? draws.find((q) => q.layer.role === c) : undefined;
  if (!t || depth > 5) return true;
  return overlapArea(baseBox(d), baseBox(t)) > 0.04 && showing(t, draws, depth + 1);     // a parked lid (and the shadow on it) is hidden
}
// the layer's own outline (before the lid padding) where it is drawn
function baseBox(d: Draw) { const f = flatB(d.base), m = d.mat; let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (let i = 0; i < f.length; i += 2) { const x = m[0] * f[i] + m[2] * f[i + 1] + m[4], y = m[1] * f[i] + m[3] * f[i + 1] + m[5]; x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } return { x0, y0, x1, y1 }; }
const overlapArea = (A: { x0: number; y0: number; x1: number; y1: number }, B: { x0: number; y0: number; x1: number; y1: number }) => { const w = Math.min(A.x1, B.x1) - Math.max(A.x0, B.x0), h = Math.min(A.y1, B.y1) - Math.max(A.y0, B.y0); return w > 0 && h > 0 ? (w * h) / Math.max(1e-6, (A.x1 - A.x0) * (A.y1 - A.y0)) : 0; };

// ---- which part is under the mouse (comp px)
export function kitPartAt(P: Project, t: number, x: number, y: number, sc: number, scope?: { layer: string; part: string } | null): { layer: string; part: string; role?: string } | null {
  const ctx = hctx();
  for (let i = P.layers.length - 1; i >= 0; i--) {
    const L = P.layers[i];
    if (L.kind !== "facekit" || !L.visible || (scope && scope.layer !== L.id)) continue;
    const place = KIT_PLACE.get(L.id), F = place && kitFrameOf(P, L, t);
    if (!place || !F) continue;
    const [fx, fy] = toFace(place, x, y), tol = 7 / (sc * place.s);
    const order = ["mouth", "nose", "brow", "eye", "other"];
    const parts = F.parts.filter((q) => (scope ? q.part.id === scope.part : q.part.kind !== "head")).sort((a, b) => order.indexOf(a.part.kind) - order.indexOf(b.part.kind));
    for (const fp of parts) {
      for (const d of scope ? fp.draws.slice().reverse() : fp.draws) {      // inside a part: the top layer first
        if (!showing(d, fp.draws)) continue;
        const q = path(d.shape);
        ctx.lineWidth = Math.max(d.style.width || 0, 0) + tol * 2;
        const inFill = !!d.style.fill && ctx.isPointInPath(q, fx, fy);
        if (inFill || ctx.isPointInStroke(q, fx, fy)) {
          // inside its clip too
          let c = d.layer.clip, ok = true, g = 0;
          while (c && g++ < 5) { const tg = fp.draws.find((z) => z.layer.role === c); if (!tg) break; if (!ctx.isPointInPath(path(tg.shape), fx, fy)) { ok = false; break; } c = tg.layer.clip; }
          if (ok) return scope ? { layer: L.id, part: fp.part.id, role: d.layer.role } : { layer: L.id, part: fp.part.id };
        }
      }
    }
  }
  return null;
}
// the outline of a part (hover: thin yellow; selected: thick yellow + box)
export function drawPartOutline(ctx: CanvasRenderingContext2D, P: Project, t: number, sel: { layer: string; part: string; role?: string }, sc: number, strong: boolean, faint = false) {
  const L = P.layers.find((l) => l.id === sel.layer);
  const place = KIT_PLACE.get(sel.layer);
  if (!L || L.kind !== "facekit" || !place) return null;
  const fp = kitFrameOf(P, L, t)?.parts.find((q) => q.part.id === sel.part);
  if (!fp) return null;
  ctx.save();
  ctx.translate(place.x, place.y); ctx.rotate(place.rot); ctx.scale(place.s, place.s);
  const k = sc * place.s;
  ctx.strokeStyle = faint ? "rgba(255,211,77,0.45)" : "#ffd34d"; ctx.lineWidth = (strong ? 2.4 : 1.6) / k; ctx.setLineDash(strong ? [] : [4 / k, 3 / k]);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const d of fp.draws) {
    if (sel.role ? d.layer.role !== sel.role : !showing(d, fp.draws)) continue;
    // an outline inside a mask (lids in the eyeball) is clipped to it, like the drawing
    ctx.save();
    let c = d.layer.clip, g = 0;
    while (c && g++ < 5) { const t = fp.draws.find((q) => q.layer.role === c); if (!t) break; ctx.beginPath(); traceB(ctx, t.shape); ctx.clip(); c = t.layer.clip; }
    ctx.beginPath(); traceB(ctx, d.shape); ctx.stroke();
    ctx.restore();
    if (d.layer.clip && !sel.role) continue;
    const B = bb(d.shape); x0 = Math.min(x0, B.x0); y0 = Math.min(y0, B.y0); x1 = Math.max(x1, B.x1); y1 = Math.max(y1, B.y1);
  }
  if (strong && x0 < Infinity) { ctx.setLineDash([3 / k, 3 / k]); ctx.lineWidth = 1 / k; const m = 4 / k; ctx.strokeRect(x0 - m, y0 - m, x1 - x0 + 2 * m, y1 - y0 + 2 * m); }
  ctx.restore();
  if (x0 === Infinity) return null;
  const c = toComp(place, (x0 + x1) / 2, (y0 + y1) / 2), top = toComp(place, (x0 + x1) / 2, y0);
  const ln = sel.role ? fp.draws.find((d) => d.layer.role === sel.role)?.layer.name : "";
  // handles for the mouse: corners scale, side / bottom scale one way, the knob above rotates
  const m = 4 / k, X0 = x0 - m, Y0 = y0 - m, X1 = x1 + m, Y1 = y1 + m, C = (x: number, y: number) => toComp(place, x, y);
  const handles = strong ? [
    { kind: "s", axis: "", p: C(X0, Y0) }, { kind: "s", axis: "", p: C(X1, Y0) }, { kind: "s", axis: "", p: C(X1, Y1) }, { kind: "s", axis: "", p: C(X0, Y1) },
    { kind: "s", axis: "x", p: C(X1, (Y0 + Y1) / 2) }, { kind: "s", axis: "x", p: C(X0, (Y0 + Y1) / 2) }, { kind: "s", axis: "y", p: C((X0 + X1) / 2, Y1) },
    { kind: "r", axis: "", p: C((X0 + X1) / 2, Y0 - 22 / k) }
  ] : [];
  return { cx: c[0], cy: c[1], top, name: fp.part.name + (ln ? " › " + ln : ""), handles };
}
// centre of a part in comp px (for R / S)
export function partCenter(P: Project, t: number, sel: { layer: string; part: string; role?: string }): P2 | null {
  const L = P.layers.find((l) => l.id === sel.layer), place = KIT_PLACE.get(sel.layer);
  if (!L || L.kind !== "facekit" || !place) return null;
  const fp = kitFrameOf(P, L, t)?.parts.find((q) => q.part.id === sel.part);
  if (!fp || !fp.draws.length) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const d of fp.draws) { if (sel.role && d.layer.role !== sel.role) continue; const B = baseBox(d); x0 = Math.min(x0, B.x0); y0 = Math.min(y0, B.y0); x1 = Math.max(x1, B.x1); y1 = Math.max(y1, B.y1); }
  return toComp(place, (x0 + x1) / 2, (y0 + y1) / 2);
}
// comp-px delta -> face units (for G)
export function compToFaceDelta(place: KitPlace, dx: number, dy: number): P2 { const c = Math.cos(place.rot), s = Math.sin(place.rot); return [(dx * c + dy * s) / place.s, (-dx * s + dy * c) / place.s]; }

// ---- point editing: one layer, or every showing layer of a part (role "*")
export interface EditEntry { d: Draw; place: KitPlace; toC: (q: P2) => P2; pts: ReturnType<FM["editPoints"]>; shown: (i: number) => P2; L: FaceKitLayer; frame: Draw[] }
export function kitEntries(P: Project, t: number, ke: { layer: string; part: string; role: string }): EditEntry[] {
  const FM = faceMod();
  const L = P.layers.find((l) => l.id === ke.layer), place = KIT_PLACE.get(ke.layer);
  if (!FM || !L || L.kind !== "facekit" || !place) return [];
  const fp = kitFrameOf(P, L, t)?.parts.find((q) => q.part.id === ke.part);
  if (!fp) return [];
  return fp.draws.filter((d) => (ke.role === "*" ? showing(d, fp.draws) : d.layer.role === ke.role)).map((d) => {
    const base = flatB(d.base), disp = d.disp;
    const shown = (i: number): P2 => [base[i] + (disp?.[i] || 0), base[i + 1] + (disp?.[i + 1] || 0)];
    const toC = (q: P2): P2 => { const f = FM.mApply(d.mat, q); return toComp(place, f[0], f[1]); };
    const pts = FM.editPoints(d.base).map((q) => ({ ...q, p: shown(q.at), anchor: q.anchorAt !== undefined ? shown(q.anchorAt) : q.anchor, layer: d.layer.role }));
    return { d, place, toC, pts, shown, L, frame: fp.draws };
  });
}
export function pickEditPoint(E: EditEntry[], x: number, y: number, tol: number, sel: { role: string; at: number } | null = null, all = false): { e: EditEntry; pt: EditEntry["pts"][number] } | null {
  const S = shownPoints(E, sel, all);
  for (const kind of ["h", "a"] as const) for (const { e, pts } of S) for (const pt of pts) {
    if (pt.kind !== kind) continue;
    if (kind === "h" && pt.anchor && Math.hypot(pt.anchor[0] - pt.p[0], pt.anchor[1] - pt.p[1]) < 1e-3) continue;   // hidden (on its anchor)
    const c = e.toC(pt.p);
    if (Math.hypot(c[0] - x, c[1] - y) < tol) return { e, pt };
  }
  return null;
}
// a point is shown if it sits inside what clips its layer (a lid's padded corners are hidden)
function visibleAt(e: EditEntry, p: P2, frame: Draw[]): boolean {
  let c = e.d.layer.clip, g = 0;
  while (c && g++ < 5) { const t = frame.find((q) => q.layer.role === c); if (!t) break; const B = baseBox(t), m = (B.x1 - B.x0) * 0.12, f = applyM(e.d.mat, p); if (f[0] < B.x0 - m || f[0] > B.x1 + m || f[1] < B.y0 - m || f[1] > B.y1 + m) return false; c = t.layer.clip; }
  return true;
}
const applyM = (m: number[], p: P2): P2 => [m[0] * p[0] + m[2] * p[1] + m[4], m[1] * p[0] + m[3] * p[1] + m[5]];
// only the points worth showing: inside the clip, handles of the selected point only
export function shownPoints(E: EditEntry[], sel: { role: string; at: number } | null, all = false) {
  return E.map((e) => {
    const frame = e.frame;
    const selAnchor = sel && sel.role === e.d.layer.role ? (e.pts.find((q) => q.at === sel.at)?.kind === "h" ? e.pts.find((q) => q.at === sel.at)!.anchorAt : sel.at) : undefined;
    return { e, pts: e.pts.filter((q) => all || (q.kind === "a" ? visibleAt(e, q.p, frame) || (sel?.role === e.d.layer.role && sel.at === q.at) : q.anchorAt === selAnchor)) };
  });
}
export function drawEditPoints(ctx: CanvasRenderingContext2D, E: EditEntry[], sc: number, sel: { role: string; at: number } | null, all = false) {
  const S = shownPoints(E, sel, all);
  (window as unknown as { __toonerKitPts?: unknown }).__toonerKitPts = S.flatMap(({ e, pts }) => pts.map((q) => ({ kind: q.kind, at: q.at, role: e.d.layer.role, c: e.toC(q.p) })));   // read by the e2e tests
  ctx.save();
  for (const { e, pts } of S) {
    // the layer's line, so it is clear which shape the points belong to
    ctx.strokeStyle = "#1e6cff88"; ctx.lineWidth = 1 / sc; ctx.beginPath();
    const q = e.d.shape; ctx.moveTo(...comp(e, q.start)); for (const s of q.segs) { const a = e.place, f = (p: P2) => toComp(a, p[0], p[1]); const [c1, c2, p] = [f(s[0]), f(s[1]), f(s[2])]; ctx.bezierCurveTo(c1[0], c1[1], c2[0], c2[1], p[0], p[1]); } if (q.closed) ctx.closePath(); ctx.stroke();
    for (const pt of pts) if (pt.kind === "h" && pt.anchor) {
      const a = e.toC(pt.anchor), h = e.toC(pt.p);
      if (Math.hypot(a[0] - h[0], a[1] - h[1]) < 0.5) continue;
      ctx.strokeStyle = "#7fb8ff"; ctx.lineWidth = 1 / sc; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(h[0], h[1]); ctx.stroke();
      ctx.fillStyle = sel && sel.role === e.d.layer.role && sel.at === pt.at ? "#ffd34d" : "#7fb8ff";
      ctx.beginPath(); ctx.arc(h[0], h[1], 3.2 / sc, 0, Math.PI * 2); ctx.fill();
    }
    for (const pt of pts) if (pt.kind === "a") {
      const a = e.toC(pt.p), r = 4.5 / sc;
      ctx.fillStyle = sel && sel.role === e.d.layer.role && sel.at === pt.at ? "#ffd34d" : "#ffffff"; ctx.strokeStyle = "#1e6cff"; ctx.lineWidth = 1.5 / sc;
      ctx.fillRect(a[0] - r, a[1] - r, r * 2, r * 2); ctx.strokeRect(a[0] - r, a[1] - r, r * 2, r * 2);
    }
  }
  ctx.restore();
}
const comp = (e: EditEntry, p: P2): P2 => toComp(e.place, p[0], p[1]);

// ---- Bezier behaviour (Illustrator): an anchor carries its handles; a smooth point keeps
// its two handles in line (Alt breaks them); Alt+click a handle pulls it in (no curve on
// that side); Alt+click an anchor toggles corner <-> smooth
export interface PtDrag { e: EditEntry; pt: EditEntry["pts"][number]; b0: number[]; smooth: boolean }
export function startPtDrag(e: EditEntry, pt: EditEntry["pts"][number]): PtDrag {
  const b0 = flatB(e.d.base);
  let smooth = false;
  if (pt.kind === "h" && pt.opp !== undefined && pt.anchorAt !== undefined) {
    const A: P2 = [b0[pt.anchorAt], b0[pt.anchorAt + 1]], H: P2 = [b0[pt.at] - A[0], b0[pt.at + 1] - A[1]], O: P2 = [b0[pt.opp] - A[0], b0[pt.opp + 1] - A[1]];
    const lh = Math.hypot(...H), lo = Math.hypot(...O);
    smooth = lh > 1e-3 && lo > 1e-3 && (H[0] * O[0] + H[1] * O[1]) / (lh * lo) < -0.985;     // within ~10 degrees of a straight line
  }
  return { e, pt, b0, smooth };
}
// target base positions -> new offsets (only the listed indices change)
export function dragTargets(D: PtDrag, dx: number, dy: number, alt: boolean): Record<number, P2> {
  const { pt, b0 } = D, out: Record<number, P2> = {};
  if (pt.kind === "a") { for (const i of pt.moves) out[i] = [b0[i] + dx, b0[i + 1] + dy]; return out; }
  const H: P2 = [b0[pt.at] + dx, b0[pt.at + 1] + dy];
  out[pt.at] = H;
  if (D.smooth && !alt && pt.opp !== undefined && pt.anchorAt !== undefined) {
    const A: P2 = [b0[pt.anchorAt], b0[pt.anchorAt + 1]], lo = Math.hypot(b0[pt.opp] - A[0], b0[pt.opp + 1] - A[1]);
    const v: P2 = [H[0] - A[0], H[1] - A[1]], lv = Math.hypot(...v) || 1;
    out[pt.opp] = [A[0] - (v[0] / lv) * lo, A[1] - (v[1] / lv) * lo];
  }
  return out;
}
export function altClickTargets(e: EditEntry, pt: EditEntry["pts"][number]): Record<number, P2> {
  const b0 = flatB(e.d.base), out: Record<number, P2> = {};
  const at = (i: number): P2 => [b0[i], b0[i + 1]];
  if (pt.kind === "h" && pt.anchorAt !== undefined) { out[pt.at] = at(pt.anchorAt); return out; }
  // anchor: its handles
  const hs = e.pts.filter((q) => q.kind === "h" && q.anchorAt === pt.at);
  const hasCurve = hs.some((h) => Math.hypot(b0[h.at] - b0[pt.at], b0[h.at + 1] - b0[pt.at + 1]) > 0.5);
  if (hasCurve) { for (const h of hs) out[h.at] = at(pt.at); return out; }
  // corner -> smooth: handles along the line from the previous to the next point, 1/3 of the way
  const anchors = e.pts.filter((q) => q.kind === "a"), j = anchors.findIndex((q) => q.at === pt.at), n = anchors.length, closed = e.d.base.closed;
  const prev = j > 0 ? anchors[j - 1] : closed ? anchors[n - 1] : null, next = j < n - 1 ? anchors[j + 1] : closed ? anchors[0] : null;
  const A = at(pt.at), Pp = prev ? at(prev.at) : A, Nn = next ? at(next.at) : A;
  const v: P2 = [Nn[0] - Pp[0], Nn[1] - Pp[1]], lv = Math.hypot(...v) || 1, u: P2 = [v[0] / lv, v[1] / lv];
  for (const h of hs) {
    const toNext = e.pts.indexOf(h) >= 0 && h.at === (pt.at === 0 ? 2 : pt.at + 2);       // the handle leaving this anchor
    const far = toNext ? Math.hypot(Nn[0] - A[0], Nn[1] - A[1]) : Math.hypot(Pp[0] - A[0], Pp[1] - A[1]);
    const s = (toNext ? 1 : -1) * far / 3;
    out[h.at] = [A[0] + u[0] * s, A[1] + u[1] * s];
  }
  return out;
}

// ---- ground grid (3D): where the characters walk, seen through the camera
export function drawGrid3d(ctx: CanvasRenderingContext2D, P: Project, t: number, sc: number) {
  const cam = makeProjector(cameraStateAt(P.camera, t), P.width, P.height);
  const gy = P.groundY, step = 100, X0 = -P.width, X1 = P.width * 2, Z0 = -2000, Z1 = 2000;
  ctx.save();
  ctx.beginPath(); ctx.rect(0, 0, P.width, P.height); ctx.clip();
  ctx.lineWidth = 1 / sc;
  const line = (a: [number, number, number], b: [number, number, number], col: string) => {
    ctx.strokeStyle = col; ctx.beginPath();
    let pen = false;
    for (let i = 0; i <= 24; i++) {
      const u = i / 24, q = cam.project([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u]);
      if (!q || q.depth <= 120) { pen = false; continue; }                  // skip what is right at (or behind) the camera
      if (pen) ctx.lineTo(q.x, q.y); else { ctx.moveTo(q.x, q.y); pen = true; }
    }
    ctx.stroke();
  };
  for (let x = X0; x <= X1; x += step) line([x, gy, Z0], [x, gy, Z1], Math.abs(x - P.width / 2) < 1 ? "rgba(80,140,255,0.8)" : "rgba(120,170,255,0.22)");
  for (let z = Z0; z <= Z1; z += step) line([X0, gy, z], [X1, gy, z], z === 0 ? "rgba(255,90,90,0.8)" : "rgba(120,170,255,0.22)");
  ctx.restore();
}
