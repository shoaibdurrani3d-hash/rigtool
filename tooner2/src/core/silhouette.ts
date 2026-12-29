// The outside line of a folded limb (owner 2026-12-30: torn lines at knees and cuffs in a run seen from the front): a limb is one drawing, so
// when its lower half folds in front of or behind its upper half, its own outline crosses itself and the crossing bits show as marks inside
// the limb. Here the outline is walked round on the outside only: one clean line round both halves, whatever lies inside is left out.
import type { SubPath } from "./paths";
type V = [number, number];
/** a path as a list of points (curves cut into `cut` pieces) */
export function flat(sp: SubPath, cut = 3): V[] {
  const n = sp.nodes, out: V[] = [], m = sp.closed ? n.length : n.length - 1; if (!n.length) return out; out.push([n[0].x, n[0].y]);
  for (let i = 0; i < m; i++) { const a = n[i], b = n[(i + 1) % n.length], x1 = a.x + a.ox, y1 = a.y + a.oy, x2 = b.x + b.ix, y2 = b.y + b.iy, k = a.ox || a.oy || b.ix || b.iy ? cut : 1;
    for (let j = 1; j <= k; j++) { if (sp.closed && i === m - 1 && j === k) break; const t = j / k, u = 1 - t; out.push(k === 1 ? [b.x, b.y] : [u * u * u * a.x + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * b.x, u * u * u * a.y + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * b.y]); } }
  return out;
}
export function inside(P: V[], x: number, y: number): boolean { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if (P[i][1] > y !== P[j][1] > y && x < ((P[j][0] - P[i][0]) * (y - P[i][1])) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; }
/** the outside of a closed outline that crosses itself; open = the outline has no line from its last point back to its first (that stretch stays
 *  undrawn: the open top of a bare arm). null = it does not cross itself (or it can't be walked): keep the outline as it is */
export function outside(P0: V[], open = false): V[] | null {
  const n = P0.length; if (n < 4 || n > 1200) return null;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (const [x, y] of P0) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const e = Math.max(x1 - x0, y1 - y0) * 2e-5; if (!(e > 0)) return null;
  const P: V[] = P0.map(([x, y], i) => [x + e * Math.sin(i * 12.9898), y + e * Math.sin(i * 78.233 + 1)]);      // (a hair off: no two lines lie exactly on each other)
  const N: V[] = P.slice(), on: { t: number; k: number }[][] = P.map(() => []); let cross = 0;
  for (let i = 0; i < n; i++) { const a = P[i], b = P[(i + 1) % n], ax0 = Math.min(a[0], b[0]), ax1 = Math.max(a[0], b[0]), ay0 = Math.min(a[1], b[1]), ay1 = Math.max(a[1], b[1]), rx = b[0] - a[0], ry = b[1] - a[1];
    for (let j = i + 2; j < n; j++) { if (i === 0 && j === n - 1) continue; const c = P[j], d = P[(j + 1) % n]; if (Math.max(c[0], d[0]) < ax0 || Math.min(c[0], d[0]) > ax1 || Math.max(c[1], d[1]) < ay0 || Math.min(c[1], d[1]) > ay1) continue;
      const sx = d[0] - c[0], sy = d[1] - c[1], D = rx * sy - ry * sx; if (Math.abs(D) < 1e-18) continue; const t = ((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / D, u = ((c[0] - a[0]) * ry - (c[1] - a[1]) * rx) / D; if (t <= 0 || t >= 1 || u <= 0 || u >= 1) continue;
      const k = N.length; N.push([a[0] + rx * t, a[1] + ry * t]); on[i].push({ t, k }); on[j].push({ t: u, k }); cross++; } }
  if (!cross) return null;
  const adj: { to: number; cut: boolean }[][] = N.map(() => []);
  for (let i = 0; i < n; i++) { const L = [i, ...on[i].sort((a, b) => a.t - b.t).map((q) => q.k), (i + 1) % n], cut = open && i === n - 1; for (let j = 1; j < L.length; j++) { adj[L[j - 1]].push({ to: L[j], cut }); adj[L[j]].push({ to: L[j - 1], cut }); } }
  let s = 0; for (let i = 1; i < n; i++) if (P[i][0] < P[s][0]) s = i;
  const TAU = Math.PI * 2, out: { p: V; cut: boolean }[] = []; let at = s, back = Math.PI, first = -1;
  for (let step = 0; step < 4 * N.length; step++) {
    let best = -1, ba = Infinity, bc = false; for (const q of adj[at]) { const an = Math.atan2(N[q.to][1] - N[at][1], N[q.to][0] - N[at][0]); let d = (an - back) % TAU; if (d <= 1e-12) d += TAU; if (d < ba) { ba = d; best = q.to; bc = q.cut; } }
    if (best < 0) return null; if (step === 0) first = best; else if (at === s && best === first) {
      if (!open) return out.map((q) => q.p); const c = out.findIndex((q) => q.cut); if (c < 0) return [...out.map((q) => q.p), out[0].p];
      let z = c; while (out[(z + 1) % out.length].cut && z - c < out.length) z++; const r: V[] = []; for (let i = 1; i <= out.length - (z - c); i++) r.push(out[(z + i) % out.length].p); return r; }
    out.push({ p: N[at], cut: bc }); back = Math.atan2(N[at][1] - N[best][1], N[at][0] - N[best][0]); at = best;
  }
  return null;
}
export const lineD = (P: V[], closed: boolean): string => (P.length ? "M" + P.map(([x, y]) => +x.toFixed(3) + " " + +y.toFixed(3)).join("L") + (closed ? "Z" : "") : "");
