// Face Kit paths: real cubic beziers (start point + segments of [c1, c2, end]).
// Few points, exactly as drawn. Poses morph by matching segments one to one
// (subdividing the shorter path, flipping a reversed one, lining up closed shapes)
// and blending control points, so curves stay curves at any size.
export type P = [number, number];
export type Seg = [P, P, P];
export interface Bez { start: P; segs: Seg[]; closed: boolean }

const tokRe = /[MmCcSsLlHhVvQqTtZz]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi;
// any SVG path (M L H V C S Q T Z, absolute / relative) -> one or more beziers
export function parsePath(d: string): Bez[] {
  const toks = d.match(tokRe) || [];
  const out: Bez[] = [];
  let i = 0, cmd = "", cur: P = [0, 0], start: P = [0, 0], lastC: P | null = null, lastQ: P | null = null, b: Bez | null = null;
  const n = () => parseFloat(toks[i++]);
  const line = (p: P) => { b!.segs.push([lerp(cur, p, 1 / 3), lerp(cur, p, 2 / 3), p]); cur = p; };
  while (i < toks.length) {
    if (/^[a-z]$/i.test(toks[i])) cmd = toks[i++];
    const rel = cmd === cmd.toLowerCase(), C = cmd.toUpperCase(), o: P = rel ? cur : [0, 0];
    if (C === "Z") { if (b) { if (dist(cur, start) > 0.05) line(start.slice() as P); else if (b.segs.length) b.segs[b.segs.length - 1][2] = start; b.closed = true; } cur = start; lastC = lastQ = null; continue; }
    if (C === "M") { cur = [o[0] + n(), o[1] + n()]; start = cur; b = { start: cur, segs: [], closed: false }; out.push(b); cmd = rel ? "l" : "L"; lastC = lastQ = null; continue; }
    if (!b) { b = { start: cur, segs: [], closed: false }; out.push(b); }
    if (C === "L") { line([o[0] + n(), o[1] + n()]); lastC = lastQ = null; continue; }
    if (C === "H") { const x = n(); line([rel ? cur[0] + x : x, cur[1]]); lastC = lastQ = null; continue; }
    if (C === "V") { const y = n(); line([cur[0], rel ? cur[1] + y : y]); lastC = lastQ = null; continue; }
    if (C === "C") { const c1: P = [o[0] + n(), o[1] + n()], c2: P = [o[0] + n(), o[1] + n()], p: P = [o[0] + n(), o[1] + n()]; b.segs.push([c1, c2, p]); lastC = c2; lastQ = null; cur = p; continue; }
    if (C === "S") { const c1: P = lastC ? [2 * cur[0] - lastC[0], 2 * cur[1] - lastC[1]] : cur; const c2: P = [o[0] + n(), o[1] + n()], p: P = [o[0] + n(), o[1] + n()]; b.segs.push([c1, c2, p]); lastC = c2; lastQ = null; cur = p; continue; }
    if (C === "Q" || C === "T") {
      const q: P = C === "Q" ? [o[0] + n(), o[1] + n()] : lastQ ? [2 * cur[0] - lastQ[0], 2 * cur[1] - lastQ[1]] : cur;
      const p: P = [o[0] + n(), o[1] + n()];
      b.segs.push([lerp(cur, q, 2 / 3), lerp(p, q, 2 / 3), p]); lastQ = q; lastC = null; cur = p; continue;
    }
    i++;
  }
  return out.filter((q) => q.segs.length);
}
export function ellipseBez(cx: number, cy: number, rx: number, ry: number): Bez {
  const k = 0.5523;
  return { start: [cx, cy - ry], closed: true, segs: [
    [[cx + rx * k, cy - ry], [cx + rx, cy - ry * k], [cx + rx, cy]], [[cx + rx, cy + ry * k], [cx + rx * k, cy + ry], [cx, cy + ry]],
    [[cx - rx * k, cy + ry], [cx - rx, cy + ry * k], [cx - rx, cy]], [[cx - rx, cy - ry * k], [cx - rx * k, cy - ry], [cx, cy - ry]]] };
}
export function polyBez(pts: P[], closed: boolean): Bez {
  const b: Bez = { start: pts[0], segs: [], closed };
  for (let i = 1; i < pts.length + (closed ? 1 : 0); i++) { const a = pts[i - 1], p = pts[i % pts.length]; b.segs.push([lerp(a, p, 1 / 3), lerp(a, p, 2 / 3), p]); }
  return b;
}
export const lerp = (a: P, b: P, t: number): P => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
export const dist = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const mapB = (b: Bez, f: (p: P) => P): Bez => ({ start: f(b.start), closed: b.closed, segs: b.segs.map((s) => s.map(f) as Seg) });
export const moveB = (b: Bez, dx: number, dy: number) => mapB(b, ([x, y]) => [x + dx, y + dy]);
export const affB = (b: Bez, m: number[]) => mapB(b, ([x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]);
export const anchors = (b: Bez): P[] => [b.start, ...b.segs.map((s) => s[2])];
export function bbox(bs: Bez[]) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const b of bs) for (const p of [b.start, ...b.segs.flat()]) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
  return { x0, y0, x1, y1, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 };
}
export function pointAt(p0: P, s: Seg, t: number): P {
  const m = 1 - t;
  return [m * m * m * p0[0] + 3 * m * m * t * s[0][0] + 3 * m * t * t * s[1][0] + t * t * t * s[2][0], m * m * m * p0[1] + 3 * m * m * t * s[0][1] + 3 * m * t * t * s[1][1] + t * t * t * s[2][1]];
}
export function split(p0: P, s: Seg, t = 0.5): [Seg, Seg] {
  const a = lerp(p0, s[0], t), b = lerp(s[0], s[1], t), c = lerp(s[1], s[2], t), d = lerp(a, b, t), e = lerp(b, c, t), m = lerp(d, e, t);
  return [[a, d, m], [e, c, s[2]]];
}
const segLen = (p0: P, s: Seg) => { let l = 0, q = p0; for (let i = 1; i <= 8; i++) { const r = pointAt(p0, s, i / 8); l += dist(q, r); q = r; } return l; };
// split the longest segments until the path has n segments (shape unchanged)
export function subdivideTo(b: Bez, n: number): Bez {
  const segs = b.segs.map((s) => s.map((p) => p.slice() as P) as Seg);
  while (segs.length < n) {
    let bi = 0, bl = -1;
    segs.forEach((s, i) => { const l = segLen(i ? segs[i - 1][2] : b.start, s); if (l > bl) { bl = l; bi = i; } });
    segs.splice(bi, 1, ...split(bi ? segs[bi - 1][2] : b.start, segs[bi]));
  }
  return { start: b.start, closed: b.closed, segs };
}
// every segment split into k equal parts (shape unchanged, same structure for same input structure)
export function subdivEven(b: Bez, k: number): Bez {
  if (k <= 1) return b;
  const segs: Seg[] = [];
  let p0 = b.start;
  for (const s of b.segs) {
    let rest = s, q0 = p0;
    for (let i = k; i > 1; i--) { const [x, y] = split(q0, rest, 1 / i); segs.push(x); q0 = x[2]; rest = y; }
    segs.push(rest); p0 = s[2];
  }
  return { start: b.start, closed: b.closed, segs };
}
export function reverseB(b: Bez): Bez {
  const A = anchors(b), segs: Seg[] = [];
  for (let i = b.segs.length - 1; i >= 0; i--) segs.push([b.segs[i][1], b.segs[i][0], A[i]]);
  return { start: A[A.length - 1], segs, closed: b.closed };
}
// closed: start at segment k instead of 0
function rotateB(b: Bez, k: number): Bez {
  if (!k) return b;
  const n = b.segs.length, A = anchors(b);
  const segs = Array.from({ length: n }, (_, i) => b.segs[(i + k) % n]);
  return { start: A[k % n], segs, closed: true };
}
const area = (b: Bez) => { const A = anchors(b); let s = 0; for (let i = 0; i < A.length; i++) { const p = A[i], q = A[(i + 1) % A.length]; s += p[0] * q[1] - q[0] * p[1]; } return s / 2; };
// make `b` line up with `ref` (same number of segments assumed): direction and start
export function alignTo(ref: Bez, b: Bez): Bez {
  if (!ref.closed || !b.closed) {
    const re = anchors(ref).pop()!, be = anchors(b).pop()!;
    return dist(ref.start, b.start) + dist(re, be) > dist(ref.start, be) + dist(re, b.start) ? reverseB(b) : b;
  }
  let c = b;
  if (Math.sign(area(ref)) !== Math.sign(area(b)) && Math.abs(area(b)) > 1e-6) c = reverseB(b);
  const RA = anchors(ref), n = c.segs.length;
  let best = 0, bs = Infinity;
  for (let k = 0; k < n; k++) { const A = anchors(rotateB(c, k)); let s = 0; for (let i = 0; i < n; i++) s += dist(RA[i], A[i]) ** 2; if (s < bs) { bs = s; best = k; } }
  return rotateB(c, best);
}
// arc-length resampling to n segments, smooth handles (the "quality" options above "your points")
export function resampleB(b: Bez, n: number): Bez {
  const pts: P[] = [], N = 24;
  let p0 = b.start;
  for (const s of b.segs) { for (let i = 0; i < N; i++) pts.push(pointAt(p0, s, i / N)); p0 = s[2]; }
  if (!b.closed) pts.push(p0);
  const cum = [0];
  const m = pts.length + (b.closed ? 1 : 0);
  for (let i = 1; i < m; i++) cum.push(cum[i - 1] + dist(pts[i - 1], pts[i % pts.length]));
  const L = cum[cum.length - 1] || 1;
  const at = (d: number): P => { let j = 1; while (j < cum.length - 1 && cum[j] < d) j++; const w = (d - cum[j - 1]) / ((cum[j] - cum[j - 1]) || 1); return lerp(pts[j - 1], pts[j % pts.length], w); };
  const K = b.closed ? n : n + 1, A: P[] = Array.from({ length: K }, (_, i) => at((i / n) * L));
  const tan = (i: number): P => { const a = b.closed ? A[(i - 1 + K) % K] : A[Math.max(0, i - 1)], c = b.closed ? A[(i + 1) % K] : A[Math.min(K - 1, i + 1)]; return [(c[0] - a[0]) / 6, (c[1] - a[1]) / 6]; };
  const out: Bez = { start: A[0], segs: [], closed: b.closed };
  for (let i = 0; i < n; i++) { const a = A[i], c = A[(i + 1) % K], ta = tan(i), tc = tan((i + 1) % K); out.segs.push([[a[0] + ta[0], a[1] + ta[1]], [c[0] - tc[0], c[1] - tc[1]], c]); }
  return out;
}
// blend matched paths (same segment count)
export function mixB(a: Bez, b: Bez, t: number): Bez {
  if (t <= 0) return a;
  if (t >= 1) return b;
  return { start: lerp(a.start, b.start, t), closed: a.closed, segs: a.segs.map((s, i) => s.map((p, j) => lerp(p, b.segs[i][j], t)) as Seg) };
}
// flat number list (for path keyframes: deltas of every anchor and handle)
export const flatB = (b: Bez): number[] => [b.start, ...b.segs.flat()].flat();
export function addFlat(b: Bez, d: number[] | undefined, k = 1): Bez {
  if (!d || d.length !== 2 + b.segs.length * 6) return b;
  let i = 0;
  const f = (p: P): P => { const r: P = [p[0] + d[i] * k, p[1] + d[i + 1] * k]; i += 2; return r; };
  const start = f(b.start);
  return { start, closed: b.closed, segs: b.segs.map((s) => [f(s[0]), f(s[1]), f(s[2])] as Seg) };
}
export function traceB(ctx: CanvasRenderingContext2D | Path2D, b: Bez) {
  ctx.moveTo(b.start[0], b.start[1]);
  for (const [c1, c2, p] of b.segs) ctx.bezierCurveTo(c1[0], c1[1], c2[0], c2[1], p[0], p[1]);
  if (b.closed) ctx.closePath();
}
export const dOf = (b: Bez) => "M" + b.start.map((v) => +v.toFixed(2)).join(" ") + b.segs.map((s) => "C" + s.flat().map((v) => +v.toFixed(2)).join(" ")).join("") + (b.closed ? "Z" : "");
