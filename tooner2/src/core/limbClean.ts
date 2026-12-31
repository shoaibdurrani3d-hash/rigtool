// ✨ Smooth shapes (owner 2026-12-31: "very distorted shapes after animations"): the outline of a bent limb, made new in every frame. A sleeve or
// a trouser leg is a tube round a centre line. Where the tube bends sharply, its inner edge runs back over itself: that used to be pressed
// together into a short thick line (a black stub in the elbow). Here the outline is walked round on its outside only, the corner it leaves in
// the elbow is rounded, and a limb folded over itself gets ONE fold line, the edge of the half in front, or none.
import type { SubPath } from "./paths";
import { affApply, affInv, type Aff } from "./geom";
import { bendPoint, pastJoint, type BendChain } from "./bend";
import { inside, outside } from "./silhouette";
type V = [number, number];
const d2 = (a: V, b: V) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** a path as many points, each with its place on the drawing at rest; corner = the drawing has a corner there */
interface P { r: V; c: boolean }
function dense(sp: SubPath, step: number): P[] {
  const n = sp.nodes, m = sp.closed ? n.length : n.length - 1, out: P[] = []; if (!n.length) return out;
  const dir = (x: number, y: number, fx: number, fy: number): V => { const l = Math.hypot(x, y); if (l > 1e-6) return [x / l, y / l]; const k = Math.hypot(fx, fy) || 1; return [fx / k, fy / k]; };
  const corner = (i: number): boolean => { if (!sp.closed && (i === 0 || i === n.length - 1)) return true; const a = n[(i + n.length - 1) % n.length], b = n[i], c = n[(i + 1) % n.length], u = dir(-b.ix, -b.iy, b.x - a.x, b.y - a.y), v = dir(b.ox, b.oy, c.x - b.x, c.y - b.y); return u[0] * v[0] + u[1] * v[1] < 0.8; };
  out.push({ r: [n[0].x, n[0].y], c: corner(0) });
  for (let i = 0; i < m; i++) { const a = n[i], b = n[(i + 1) % n.length], x1 = a.x + a.ox, y1 = a.y + a.oy, x2 = b.x + b.ix, y2 = b.y + b.iy, k = Math.max(1, Math.min(60, Math.ceil((Math.hypot(b.x - a.x, b.y - a.y) + Math.hypot(a.ox, a.oy) * 0.3 + Math.hypot(b.ix, b.iy) * 0.3) / step)));
    for (let j = 1; j <= k; j++) { if (sp.closed && i === m - 1 && j === k) break; const t = j / k, u = 1 - t; out.push({ r: [u * u * u * a.x + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * b.x, u * u * u * a.y + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * b.y], c: j === k && corner((i + 1) % n.length) }); } }
  return out;
}
const f3 = (v: number) => +v.toFixed(3);
/** points -> a path of soft curves through them; the corners stay corners */
export function curve(Q: { p: V; c: boolean }[], closed: boolean): string {
  const n = Q.length; if (n < 2) return ""; if (n < 3) return "M" + Q.map((q) => f3(q.p[0]) + " " + f3(q.p[1])).join("L");
  const T = Q.map((q, i): V => { if (q.c || (!closed && (i === 0 || i === n - 1))) return [0, 0]; const a = Q[(i + n - 1) % n].p, b = Q[(i + 1) % n].p; return [(b[0] - a[0]) / 6, (b[1] - a[1]) / 6]; });
  let d = `M${f3(Q[0].p[0])} ${f3(Q[0].p[1])}`; for (let i = 0; i < (closed ? n : n - 1); i++) { const k = (i + 1) % n, a = Q[i].p, b = Q[k].p; d += `C${f3(a[0] + T[i][0])} ${f3(a[1] + T[i][1])} ${f3(b[0] - T[k][0])} ${f3(b[1] - T[k][1])} ${f3(b[0])} ${f3(b[1])}`; }
  return d + (closed ? "Z" : "");
}
// new corners (where the outline met itself) rounded over about r; everything between two corners evened out a little
function even(P0: V[], keep: (p: V) => boolean, r: number, closed: boolean): { p: V; c: boolean }[] {
  let Q = P0.map((p) => ({ p, c: keep(p) })); const step = Math.max(0.35, r / 5), thin: typeof Q = []; for (const q of Q) { const z = thin[thin.length - 1]; if (z && d2(z.p, q.p) < step * 0.5 && !q.c) continue; if (z && !z.c && q.c && d2(z.p, q.p) < step * 0.5) thin.pop(); thin.push(q); } Q = thin;
  // a beak: the line goes out and comes straight back (the inner edge pinched in the bend)
  for (let go = 0; go < 60; go++) { const n = Q.length; let hit = -1, hm = 1.75; for (let i = closed ? 0 : 1; i < (closed ? n : n - 1); i++) { if (Q[i].c) continue; const a = Q[(i + n - 1) % n].p, b = Q[i].p, c = Q[(i + 1) % n].p, t = Math.abs(Math.atan2((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]), (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]))); if (t > hm) { hm = t; hit = i; } } if (hit < 0 || n < 8) break; Q.splice(hit, 1); }
  // the same distance between all points (the corners stay where they are)
  const S: typeof Q = [], n0 = Q.length; for (let i = 0; i < (closed ? n0 : n0 - 1); i++) { const a = Q[i], b = Q[(i + 1) % n0], k = Math.max(1, Math.round(d2(a.p, b.p) / step)); S.push(a); for (let j = 1; j < k; j++) S.push({ p: [a.p[0] + ((b.p[0] - a.p[0]) * j) / k, a.p[1] + ((b.p[1] - a.p[1]) * j) / k], c: false }); } if (!closed) S.push(Q[n0 - 1]);
  const n = S.length, turn = (i: number): number => { const a = S[(i + n - 1) % n].p, b = S[i].p, c = S[(i + 1) % n].p, ux = b[0] - a[0], uy = b[1] - a[1], vx = c[0] - b[0], vy = c[1] - b[1]; return Math.abs(Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy)); };
  // how much each point is evened: everywhere a little, near a sharp new corner a lot, at a corner of the drawing not at all
  const w = S.map(() => 0.35), R = 5; for (let i = closed ? 0 : 1; i < (closed ? n : n - 1); i++) if (!S[i].c && turn(i) > 0.35) for (let k = -R; k <= R; k++) { const j = closed ? (i + k + n) % n : i + k; if (j >= 0 && j < n) w[j] = Math.max(w[j], 1 - Math.abs(k) / (R + 1)); }
  for (let pass = 0; pass < 10; pass++) { const O = S.map((q) => q.p); for (let i = 0; i < n; i++) { if (S[i].c || (!closed && (i === 0 || i === n - 1))) continue; if (pass > 2 && w[i] <= 0.35) continue; const a = O[(i + n - 1) % n], b = O[(i + 1) % n], q = O[i], k = 0.5 * w[i]; S[i] = { p: [q[0] + ((a[0] + b[0]) / 2 - q[0]) * k, q[1] + ((a[1] + b[1]) / 2 - q[1]) * k], c: false }; } }
  const out: typeof S = []; S.forEach((q, i) => { if (q.c || i % 2 === 0 || turn(i) > 0.12 || (!closed && i === n - 1)) out.push(q); }); return out;
}
/** L = the shape's own space -> the character at rest, Lp = -> the character as the part is posed now. line = the shape is a line (it gets the fold line) */
export function cleanLimb(sps: SubPath[], L: Aff, Lp: Aff, chain: BendChain, line: boolean): string | null {
  const Li = affInv(Lp), sc = Math.hypot(L[0], L[1]) || 1, o = Math.floor(chain.c.length / 10) * 10 - 10, len = Math.hypot(chain.c[o + 8] - chain.c[o + 6], chain.c[o + 9] - chain.c[o + 7]), step = (len / 26) / sc; let d = "", did = false;
  for (const sp of sps) {
    const D = dense(sp, step); if (D.length < 3) { d += curve(D.map((q) => ({ p: posed(q.r), c: true })), sp.closed); continue; }
    const past = D.map((q) => { const [x, y] = affApply(L, q.r[0], q.r[1]); return pastJoint(chain, x, y); }), hi = Math.max(...past), lo = Math.min(...past), ring = hi > 0.05 && lo < -0.05 && (sp.closed || past[0] < 0 === past[past.length - 1] < 0);
    const Q = D.map((q) => ({ p: posed(q.r), c: q.c }));
    // the line along one side of the limb only: on the inside of the bend it crosses itself (a small spike in the elbow): cut there and rounded as the shape under it
    if (!ring && !sp.closed && hi > 0.05 && lo < -0.05) { const C = uncross(Q), ux = (chain.c[o + 8] - chain.c[o + 6]) / len, uy = (chain.c[o + 9] - chain.c[o + 7]) / len; let w = 0; D.forEach((q, i) => { if (past[i] < -0.1 || past[i] > 0.25) return; const [x, y] = affApply(L, q.r[0], q.r[1]); w = Math.max(w, 2 * Math.abs(-uy * (x - chain.c[o + 6]) + ux * (y - chain.c[o + 7]))); }); w = Math.max(0.05 * len, w) / sc;
      const cs = Q.filter((q) => q.c).map((q) => q.p), near = 1e-3 * w + 0.02; did = true; d += curve(even(C, (p) => cs.some((q) => Math.abs(q[0] - p[0]) < near && Math.abs(q[1] - p[1]) < near), w * (0.1 + 0.5 * (chain.clean ?? 0.4)), false), false); continue; }
    if (!ring) { d += curve(even2(Q), sp.closed); continue; }
    did = true;
    // how wide the limb is near the joint
    let wa = 0, wb = 0; { const ux = (chain.c[o + 8] - chain.c[o + 6]) / len, uy = (chain.c[o + 9] - chain.c[o + 7]) / len; D.forEach((q, i) => { if (past[i] < -0.1 || past[i] > 0.25) return; const [x, y] = affApply(L, q.r[0], q.r[1]), n = -uy * (x - chain.c[o + 6]) + ux * (y - chain.c[o + 7]); wa = Math.max(wa, n); wb = Math.min(wb, n); }); } const wide = Math.max(0.05 * len, wa - wb) / sc;
    const W = outside(Q.map((q) => q.p), !sp.closed), cs = Q.filter((q) => q.c).map((q) => q.p), near = 1e-3 * wide + 0.02, keep = (p: V) => cs.some((q) => Math.abs(q[0] - p[0]) < near && Math.abs(q[1] - p[1]) < near);
    const bent = hi > 0 && lo < 0, E = W || bent ? even(W ?? Q.map((q) => q.p), keep, wide * (0.1 + 0.5 * (chain.clean ?? 0.4)), sp.closed) : even2(Q); d += curve(E, sp.closed);
    // the fold line: the inner edge of the half in front, where it lies on the other half
    if (line && W && (chain.line ?? 1) > 0.02) { const lower = chain.fold !== -1, zl = chain.z[chain.z.length - 1] / len, zu = chain.z[chain.z.length - 2] / len, poly = E.map((q) => q.p), run: V[][] = [[]]; Q.forEach((q, i) => { const on = lower ? past[i] > zl * 0.9 : past[i] < -zu * 0.9 && past[i] > -1.2; if (on && inside(poly, q.p[0], q.p[1]) && edge(poly, q.p, sp.closed) > 0.05 * wide) run[run.length - 1].push(q.p); else if (run[run.length - 1].length) run.push([]); });
      const best = run.reduce((a, b) => (long(b) > long(a) ? b : a), []); const l = long(best); if (l > 0.55 * wide && best.length > 3 && shown(lower ? o : o - 10) > 0.5) { const J = affApply(Li, ...bendPoint(chain, chain.c[o + 6], chain.c[o + 7])); let B = d2(best[0], J) < d2(best[best.length - 1], J) ? best.slice() : best.slice().reverse();
        // one straight stretch, found from its middle: it ends where the edge turns off (toward the elbow, the cuff, the shoulder)
        { const n = B.length, a = B[Math.floor(n * 0.4)], b = B[Math.min(n - 1, Math.floor(n * 0.85))], m = d2(a, b) || 1, u: V = [(b[0] - a[0]) / m, (b[1] - a[1]) / m], ok = (i: number) => { const p = B[i], q = B[i + 1], k = d2(p, q); return k < 1e-9 || ((q[0] - p[0]) * u[0] + (q[1] - p[1]) * u[1]) / k > 0.86; }; let lo = Math.floor(n * 0.6), hi2 = lo; while (lo > 0 && ok(lo - 1)) lo--; while (hi2 < n - 1 && ok(hi2)) hi2++; B = B.slice(lo, hi2 + 1); }
        let cut = (1 - (chain.line ?? 1)) * long(B) + 0.14 * wide; while (B.length > 3 && cut > 0) { cut -= d2(B[0], B[1]); B.shift(); } if (long(B) > 0.55 * wide) d += curve(even(B, () => false, wide * 0.2, false), false); } }
  }
  return did ? d : null;
  // how much of a bone's length shows (1 = it lies across the picture, 0 = it points at you)
  function shown(k: number): number { const c = chain.c, x = c[k + 8] - c[k + 6], y = c[k + 9] - c[k + 7], m = Math.hypot(x, y) || 1; return Math.hypot(c[k] * x + c[k + 2] * y, c[k + 1] * x + c[k + 3] * y) / m; }
  function posed(r: V): V { const [x, y] = affApply(L, r[0], r[1]), [px, py] = bendPoint(chain, x, y); return affApply(Li, px, py); }
}
/** an open line without the loops where it crosses itself (the biggest first) */
function uncross(Q: { p: V; c: boolean }[]): V[] {
  let P = Q.map((q) => q.p); for (let go = 0; go < 6; go++) {
    let hit: [number, number, V] | null = null; for (let i = 0; i < P.length - 3 && !hit; i++) for (let j = P.length - 2; j > i + 1; j--) { const a = P[i], b = P[i + 1], c = P[j], e = P[j + 1], rx = b[0] - a[0], ry = b[1] - a[1], sx = e[0] - c[0], sy = e[1] - c[1], k = rx * sy - ry * sx; if (Math.abs(k) < 1e-12) continue; const t = ((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / k, u = ((c[0] - a[0]) * ry - (c[1] - a[1]) * rx) / k; if (t < 0 || t > 1 || u < 0 || u > 1) continue; hit = [i, j, [a[0] + rx * t, a[1] + ry * t]]; break; }
    if (!hit) break; P = [...P.slice(0, hit[0] + 1), hit[2], ...P.slice(hit[1] + 1)]; }
  return P;
}
const even2 = (Q: { p: V; c: boolean }[]) => Q.filter((q, i) => q.c || i % 3 === 0 || i === Q.length - 1);
const long = (P: V[]) => { let l = 0; for (let i = 1; i < P.length; i++) l += d2(P[i - 1], P[i]); return l; };
const edge = (P: V[], p: V, closed: boolean): number => { let m = Infinity; for (let i = 0; i < (closed ? P.length : P.length - 1); i++) { const a = P[i], b = P[(i + 1) % P.length], vx = b[0] - a[0], vy = b[1] - a[1], u = Math.max(0, Math.min(1, ((p[0] - a[0]) * vx + (p[1] - a[1]) * vy) / (vx * vx + vy * vy || 1))); m = Math.min(m, Math.hypot(p[0] - a[0] - vx * u, p[1] - a[1] - vy * u)); } return m; };
