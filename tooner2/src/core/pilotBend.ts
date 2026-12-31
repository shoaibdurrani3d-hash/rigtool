// 🐛 Motion Pilot: the body bends along the way it came (a caterpillar, a snake, the long tail of a phoenix; owner 2026-12-31: the two
// videos of the Motion Pilot page). With Turn on, the front of the drawing goes with the mouse and what is behind it follows the same
// curve. It is one FFD layer on the object: any art bends, nothing has to be cut in pieces. Pure: the recorded turns -> lattice points.

export interface BendOpts { neck: number; rip: number; ripN: number; hump: boolean }      // neck = % of the length, from the front, that stays stiff; rip = the crawl wave's height in % of the length; ripN = how many waves; hump = up only (a caterpillar), else both ways (a snake, a fish)
export type BBox = { x0: number; y0: number; x1: number; y1: number };
export interface Bend { box: BBox; nx: number; ny: number; f: [number, number]; n: [number, number]; front: number; len: number; half: number; d: number[]; h: number[]; h0: number }
const R = Math.PI / 180, wrap = (a: number) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
// the lattice of a drawing that points to fwd (0 up, 90 right, 180 down, 270 left): fine along its length, three rows across, the same room on both sides of its middle line
export function bendOf(b: BBox, fwd: number, head: number, waves: number): Bend {
  const a = (fwd - 90) * R, f: [number, number] = [Math.cos(a), Math.sin(a)], n: [number, number] = [-f[1], f[0]], fine = Math.max(13, Math.min(33, Math.round(waves * 8) + 9)), hx = Math.abs(f[0]) > 0.92, hy = Math.abs(f[1]) > 0.92;
  const X = Math.max(Math.abs(b.x0), Math.abs(b.x1)), Y = Math.max(Math.abs(b.y0), Math.abs(b.y1)), box = hx ? { ...b, y0: -Y, y1: Y } : hy ? { ...b, x0: -X, x1: X } : b;
  const us = [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]].map(([x, y]) => x * f[0] + y * f[1]), front = Math.max(...us);
  return { box, nx: hx ? fine : hy ? 3 : 13, ny: hx ? 3 : hy ? fine : 13, f, n, front, len: Math.max(1, front - Math.min(...us)), half: hx ? Y : hy ? X : Math.max(X, Y), d: [0], h: [head], h0: head };
}
/** one frame: how far it went, where it points now */
export function bendPush(B: Bend, step: number, head: number) { const k = B.d.length - 1; if (step < 1e-6) { B.h[k] = head; return; } B.d.push(B.d[k] + step); B.h.push(head); }
// the heading it had a distance ago
function headAt(B: Bend, ago: number): number {
  const D = B.d[B.d.length - 1] - ago; if (D <= 0) return B.h0; let a = 0, b = B.d.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (B.d[m] <= D) a = m; else b = m; }
  const w = (D - B.d[a]) / Math.max(1e-9, B.d[b] - B.d[a]); return B.h[a] + (B.h[b] - B.h[a]) * w;
}
/** the lattice's point moves (box units). size = its size now (a unit of the drawing on the way), flip = mirrored */
export function bendPts(B: Bend, o: BendOpts, size: number, flip = false): number[] {
  const u0 = B.front - (B.len * Math.max(0, Math.min(90, o.neck))) / 100, tail = Math.max(1e-6, u0 - (B.front - B.len)), N = 60, ds = tail / N, now = B.h[B.h.length - 1], k = Math.max(1e-6, size), way = B.d[B.d.length - 1] / k;
  const most = Math.max(2.8 / tail, 0.7 / Math.max(1, B.half)) * ds, amp = (o.rip / 100) * B.len, q = (2 * Math.PI * Math.max(0.25, o.ripN)) / tail;
  // the middle line from the neck back: every piece points where the front pointed when it was there
  const P: [number, number][] = [[0, 0]], T: number[] = [0]; let t = 0;
  for (let i = 1; i <= N; i++) { let w = (headAt(B, i * ds * k) - now) * R; if (flip) w = -w; const e = Math.max(-most, Math.min(most, w - t)); t += e; const c = Math.cos(t), s = Math.sin(t), [x, y] = P[i - 1]; P.push([x - c * ds, y - s * ds]); T.push(t); }      // in (along, across)
  if (amp > 0) { const off = (s: number) => amp * Math.min(1, s / (tail * 0.3)) * (o.hump ? -0.5 * (1 - Math.cos(q * (s + way * 0.6))) : Math.sin(q * (way - s)));      // the snake's wave stands on the ground and the body slides through it; the caterpillar's humps run to the front
    const Q = P.map(([x, y], i): [number, number] => { const a = off(i * ds); return [x - Math.sin(T[i]) * a, y + Math.cos(T[i]) * a]; }); for (let i = 0; i <= N; i++) { const a = Q[Math.max(0, i - 1)], b = Q[Math.min(N, i + 1)]; T[i] += Math.max(-1, Math.min(1, wrap(Math.atan2(a[1] - b[1], a[0] - b[0]) - T[i]))) * Math.min(1, i / 6); P[i] = Q[i]; } }
  const W = B.box.x1 - B.box.x0 || 1, H = B.box.y1 - B.box.y0 || 1, out: number[] = [];
  for (let j = 0; j < B.ny; j++) for (let i = 0; i < B.nx; i++) {
    const x = B.box.x0 + (W * i) / (B.nx - 1), y = B.box.y0 + (H * j) / (B.ny - 1), u = x * B.f[0] + y * B.f[1], v = x * B.n[0] + y * B.n[1], s = u0 - u; if (s <= 0) { out.push(0, 0); continue; }
    const g = Math.min(N, s / ds), a = Math.min(N - 1, Math.floor(g)), w = g - a, px = P[a][0] + (P[a + 1][0] - P[a][0]) * w, py = P[a][1] + (P[a + 1][1] - P[a][1]) * w, an = T[a] + (T[a + 1] - T[a]) * w, U = u0 + px - Math.sin(an) * v, V = py + Math.cos(an) * v;
    out.push((U * B.f[0] + V * B.n[0] - x) / W, (U * B.f[1] + V * B.n[1] - y) / H);
  }
  return out.map((z) => Math.round(z * 1e4) / 1e4);
}
