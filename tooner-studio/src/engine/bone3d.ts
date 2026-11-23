// 14O: REAL 3D bone channels. Each bone's joints (its pivot = head, and its tail, whole chain) are rotated / moved in 3D about their pivots and projected
// to the 2D view; the art of a part is warped from its rest joint segment to the projected joint segment (foreshortened ALONG the bone, only a small
// change across it, never thinner than MIN_LEN along the bone), so children always stay on their parent's projected joint and nothing collapses to a sliver.
// Work happens in the posed art space (after FK, before the placement affine). x right, y down, z toward the viewer; channels in degrees / art units.
export const MIN_LEN = 0.35;          // the art is never shorter than 35 % of its bone
export const MIN_W = 0.8;             // ... nor narrower than 80 % of its width
export interface Ch3 { rx: number; ry: number; mx: number; my: number; mz: number }
export interface F3 { L: number[]; t: [number, number, number]; id: boolean }     // row-major 3x3 + translation; id = no channel anywhere above (exactly the identity)
type Seg = { head: [number, number]; tail: [number, number] };
const DEG = Math.PI / 180;
const mul3 = (a: number[], b: number[]) => { const o = new Array(9).fill(0); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) o[i * 3 + j] += a[i * 3 + k] * b[k * 3 + j]; return o; };
export const app3 = (L: number[], p: [number, number, number]): [number, number, number] => [L[0] * p[0] + L[1] * p[1] + L[2] * p[2], L[3] * p[0] + L[4] * p[1] + L[5] * p[2], L[6] * p[0] + L[7] * p[1] + L[8] * p[2]];
export const rot3 = (rx: number, ry: number) => {
  const a = rx * DEG, b = ry * DEG, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
  const RX = [1, 0, 0, 0, ca, -sa, 0, sa, ca], RY = [cb, 0, sb, 0, 1, 0, -sb, 0, cb];
  return mul3(RY, RX);
};
export const hasCh = (c: Ch3) => !!(c.rx || c.ry || c.mx || c.my || c.mz);
// F_b = F_parent o Move(m) o Rot(about the bone's head); bones must come with parents before children (any order is handled)
export function boneFrames(bones: { id: string; parent?: string | null }[], P: Record<string, Seg>, ch: (id: string) => Ch3): Record<string, F3> {
  const out: Record<string, F3> = {}, byId = new Map(bones.map((b) => [b.id, b]));
  const get = (id: string, depth = 0): F3 => {
    if (out[id]) return out[id];
    const b = byId.get(id)!, par = b.parent && byId.has(b.parent) && depth < 64 ? get(b.parent, depth + 1) : null;
    const c = ch(id), me = hasCh(c);
    if (!par && !me) return (out[id] = { L: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [0, 0, 0], id: true });
    const Lp = par ? par.L : [1, 0, 0, 0, 1, 0, 0, 0, 1], tp = par ? par.t : ([0, 0, 0] as [number, number, number]);
    if (!me) return (out[id] = { L: Lp, t: tp, id: !!par?.id });
    const R = rot3(c.rx, c.ry), H = P[id].head, Hv: [number, number, number] = [H[0], H[1], 0], RH = app3(R, Hv);
    const inner: [number, number, number] = [c.mx + H[0] - RH[0], c.my + H[1] - RH[1], c.mz - RH[2]], Lt = app3(Lp, inner);
    return (out[id] = { L: mul3(Lp, R), t: [Lt[0] + tp[0], Lt[1] + tp[1], Lt[2] + tp[2]], id: false });
  };
  for (const b of bones) get(b.id);
  return out;
}
export const proj = (F: F3, p: [number, number]): [number, number] => { const q = app3(F.L, [p[0], p[1], 0]); return [q[0] + F.t[0], q[1] + F.t[1]]; };
export const projZ = (F: F3, p: [number, number]): number => app3(F.L, [p[0], p[1], 0])[2] + F.t[2];
// art-space map for the art of one bone: [a b c d e f] with x' = a x + c y + e, y' = b x + d y + f
export type M2 = [number, number, number, number, number, number];
export function boneWarp(F: F3, seg: Seg): M2 | null {
  if (F.id) return null;
  const [hx, hy] = seg.head, [tx, ty] = seg.tail, dx = tx - hx, dy = ty - hy, L = Math.hypot(dx, dy);
  const H2 = proj(F, seg.head), T2 = proj(F, seg.tail);
  if (L < 1e-6) return [1, 0, 0, 1, H2[0] - hx, H2[1] - hy];                               // a pivot with no length: just carried along
  const ux = dx / L, uy = dy / L, nx = -uy, ny = ux;
  let vx = T2[0] - H2[0], vy = T2[1] - H2[1], len = Math.hypot(vx, vy);
  if (len < 1e-6) { vx = ux * L * MIN_LEN; vy = uy * L * MIN_LEN; len = L * MIN_LEN; }     // pointing at the viewer: keep the drawn direction
  const dirx = vx / len, diry = vy / len, along = Math.max(len, L * MIN_LEN) / L;
  const mn = app3(F.L, [nx, ny, 0]), wReal = Math.hypot(mn[0], mn[1]), w = MIN_W + (1 - MIN_W) * Math.min(1, wReal);   // across the bone: a small change only
  const pnx = -diry, pny = dirx;
  // G(a) = H2 + along * dir * ((a - H) . u) + w * pn * ((a - H) . n)
  const m00 = along * dirx * ux + w * pnx * nx, m01 = along * dirx * uy + w * pnx * ny, m10 = along * diry * ux + w * pny * nx, m11 = along * diry * uy + w * pny * ny;
  return [m00, m10, m01, m11, H2[0] - (m00 * hx + m01 * hy), H2[1] - (m10 * hx + m11 * hy)];
}
export const applyM2 = (m: M2, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
