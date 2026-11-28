// Turntable (Stage 3 round 5): any vector item seen from another side, as clean vector parts.
// ROUND (plants, characters, rocks): the biggest shapes are the body - their outline stays (a little narrower when turned); smaller shapes on
// the body slide around it like on a cylinder and disappear past its edge; shapes that stick out (ears, trunk, hair) stay attached; the back
// shows the body without its front details. BOX (buildings, signs, props): the art is the front of a box turned in perspective, with a shaded
// side wall and the roof's slopes; the back is the plain silhouette.
import type { Item, Part } from "../gen/assets";
import { geomToPaths, mapPaths, parseD, toD, type SubPath } from "../core/paths";

export type TurnMode = "round" | "box";
export const TURN_VIEWS: [string, number][] = [["Front", 0], ["3/4 left", -40], ["Side left", -80], ["3/4 right", 40], ["Back", 180]];
// all the way around, every 45 degrees
export const TURN_AROUND: [string, number][] = [["Front", 0], ["3/4 right", 45], ["Side right", 90], ["Back 3/4 right", 135], ["Back", 180], ["Back 3/4 left", -135], ["Side left", -90], ["3/4 left", -45]];
interface P2 { part: Part; sp: SubPath[]; area: number; box: { x0: number; y0: number; x1: number; y1: number }; body: boolean; attach: boolean }
const shade = (c: string, k: number) => { const m = /^#?([0-9a-f]{6})/i.exec(c); if (!m || !k) return c; const v = parseInt(m[1], 16); return "#" + [16, 8, 0].map((s) => Math.min(255, Math.round(((v >> s) & 255) * (1 - k))).toString(16).padStart(2, "0")).join(""); };
const shadePaint = (p: Part["fill"], k: number): Part["fill"] => !p || !k ? p : p.type === "solid" ? { ...p, color: shade(p.color, k) } : "stops" in p ? { ...p, stops: p.stops.map((s) => ({ ...s, color: shade(s.color, k) })) } : p;
// every part as sub-paths in item coordinates (its x / y / s offsets applied)
function flatten(item: Item): P2[] {
  return item.parts.map((part) => {
    const g = part.geom ?? { type: "path" as const, d: part.d || "M 0 0 Z" }, s = part.s ?? 1, sy = s * (part.sy ?? 1), ox = part.x ?? 0, oy = part.y ?? 0;
    const sp = mapPaths(geomToPaths(g), (x, y) => [ox + x * s, oy + y * sy]);
    let a = 0, x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const q of sp) { const N = q.nodes; for (let i = 0; i < N.length; i++) { const p = N[i], r = N[(i + 1) % N.length]; a += p.x * r.y - r.x * p.y; x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); } }
    return { part, sp, area: Math.abs(a / 2), box: { x0, y0, x1, y1 }, body: false, attach: false };
  });
}
export function autoMode(item: Item): TurnMode {
  const P = flatten(item), big = [...P].sort((a, b) => b.area - a.area)[0]; if (!big) return "round";
  const r = big.area / Math.max(1e-6, (big.box.x1 - big.box.x0) * (big.box.y1 - big.box.y0));
  return r > 0.88 ? "box" : "round";      // the main shape fills its box (a wall, a sign) = boxy
}
const inside = (sp: SubPath[], x: number, y: number) => { let c = false; for (const s of sp) { const P = s.nodes; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i].y > y) !== (P[j].y > y) && x < ((P[j].x - P[i].x) * (y - P[i].y)) / (P[j].y - P[i].y) + P[i].x) c = !c; } return c; };
// the item seen from `deg` (0 = front, -90 = from its left, 180 = back) and `tilt` (degrees: + = seen from above, - = from below)
export function turnItem(item: Item, deg: number, mode: TurnMode = autoMode(item), tilt = 0): Item {
  const a = (((deg + 540) % 360) - 180) * (Math.PI / 180), t = (Math.max(-60, Math.min(75, tilt)) * Math.PI) / 180;
  if (Math.abs(a) < 1e-3 && Math.abs(t) < 1e-3) return item;
  const P = flatten(item); if (!P.length) return item;
  let X0 = Infinity, X1 = -Infinity, Y0 = Infinity, Y1 = -Infinity; for (const p of P) { X0 = Math.min(X0, p.box.x0); X1 = Math.max(X1, p.box.x1); Y0 = Math.min(Y0, p.box.y0); Y1 = Math.max(Y1, p.box.y1); }
  const Aall = (X1 - X0) * (Y1 - Y0) || 1, cx = (X0 + X1) / 2, R = (X1 - X0) / 2 || 1;
  for (const p of P) p.body = p.area > Aall * 0.12;
  const bodies = P.filter((p) => p.body);
  for (const p of P) if (!p.body) { let n = 0, inn = 0; for (const s of p.sp) for (const q of s.nodes) { n++; if (bodies.some((b) => inside(b.sp, q.x, q.y))) inn++; } p.attach = inn < n * 0.8; }
  const out: Part[] = [], c = Math.cos(a), sn = Math.sin(a), back = c < -0.2;
  const part = (p: P2, sp: SubPath[], extra: Partial<Part> = {}): Part => ({ ...p.part, geom: undefined, x: 0, y: 0, s: 1, sy: 1, d: toD(sp), ...extra });
  if (mode === "round") {
    const bodyOut = new Set<Part>();
    for (const p of P) {
      if (p.body || p.attach) {
        if (back && p.attach && p.area < Aall * 0.01) continue;
        const k = 0.82 + 0.18 * Math.abs(c), fl = c < 0 ? -1 : 1;
        const q = part(p, mapPaths(p.sp, (x, y) => [cx + (x - cx) * k * fl, y]), back && p.body ? { fill: shadePaint(p.part.fill, 0.12) } : {}); if (p.body) bodyOut.add(q); out.push(q);
        continue;
      }
      if (back) continue;
      let vis = 0, n = 0;
      const sp = mapPaths(p.sp, (x, y) => { const u = Math.max(-1, Math.min(1, (x - cx) / (R * 1.02))), ph = Math.asin(u) + a; vis += Math.cos(ph); n++; return [cx + R * Math.sin(ph), y]; });
      const mv = vis / Math.max(1, n); if (mv < 0.05) continue;      // round the back: hidden
      out.push(part(p, sp, { opacity: (p.part.opacity ?? 1) * Math.min(1, mv * 3) }));
    }
    if (Math.abs(t) < 1e-3) return { ...item, parts: out };
    // tilted: the round body is seen from above / below - it squashes toward its ground point, details on the front slide down / up a little
    const ky = Math.cos(t), sh = Math.sin(t) * 0.18;
    return { ...item, parts: out.map((q) => { const sp = parseD(q.d || "M 0 0 Z"), b = sp.flatMap((z) => z.nodes), mx = b.length ? b.reduce((m, v) => m + v.x, 0) / b.length : cx, inner = Math.max(0, 1 - Math.abs(mx - cx) / R);
      return { ...q, d: toD(mapPaths(sp, (x, y) => [x, Y1 - (Y1 - y) * ky + (bodyOut.has(q) ? 0 : (Y1 - Y0) * sh * inner)])) }; }) };
  }
  // box: the art = the front face of a box (depth ~ the width), turned with a little perspective
  const big = [...bodies].sort((x, y) => y.area - x.area)[0] ?? P[0], W2 = (big.box.x1 - big.box.x0) / 2, wx = (big.box.x0 + big.box.x1) / 2, base = big.box.y1, top = base - big.box.y0, D = W2 * 1.1, F = W2 * 9;
  const ct = Math.cos(t), st = Math.sin(t);
  const pr = (u: number, y: number, z: number): [number, number] => { const X = u * c + z * sn, Z0 = -u * sn + z * c, Y = y * ct + Z0 * st, Z = Z0 * ct - y * st, k = F / (F + Z); return [wx + X * k, base - Y * k]; };      // turn, then tilt (seen from above: the far side rises)
  const roofs = P.filter((p) => !p.body && p.box.y1 <= big.box.y0 + top * 0.08);
  const sideFill = shadePaint(big.part.fill, 0.3);
  for (const side of [1, -1]) if (side > 0 ? sn > 0.02 : sn < -0.02) out.push({ name: "side wall", d: toD([{ closed: true, nodes: [pr(side * W2, 0, 0), pr(side * W2, 0, D), pr(side * W2, top, D), pr(side * W2, top, 0)].map(([x, y]) => ({ x, y, ix: 0, iy: 0, ox: 0, oy: 0 })) }]), fill: sideFill, sil: true });
  for (const r of roofs) {      // roof slopes: the edges facing up run back over the box
    for (const s of r.sp) { const N = s.nodes; let ar = 0; for (let i = 0; i < N.length; i++) { const p = N[i], q = N[(i + 1) % N.length]; ar += (p.x - wx) * (base - q.y) - (q.x - wx) * (base - p.y); } const ws = ar > 0 ? 1 : -1;
      for (let i = 0; i < N.length; i++) { const A = N[i], B = N[(i + 1) % N.length], ax = A.x - wx, ay = base - A.y, bx = B.x - wx, by = base - B.y, nx = (by - ay) * ws, ny = -(bx - ax) * ws; if (ny <= 0.2 * Math.hypot(nx, ny)) continue;
        out.push({ name: "roof slope", d: toD([{ closed: true, nodes: [pr(ax, ay, 0), pr(bx, by, 0), pr(bx, by, D), pr(ax, ay, D)].map(([x, y]) => ({ x, y, ix: 0, iy: 0, ox: 0, oy: 0 })) }]), fill: shadePaint(r.part.fill, 0.12) }); } }
  }
  if (t > 0.03 && !roofs.length) out.push({ name: "top", d: toD([{ closed: true, nodes: [pr(-W2, top, 0), pr(W2, top, 0), pr(W2, top, D), pr(-W2, top, D)].map(([x, y]) => ({ x, y, ix: 0, iy: 0, ox: 0, oy: 0 })) }]), fill: shadePaint(big.part.fill, -0.12 as number) });      // seen from above: the flat top
  const map = (z: number) => (x: number, y: number) => pr(x - wx, base - y, z);
  if (c > 0.02) for (const p of P) out.push(part(p, mapPaths(p.sp, map(0))));
  else for (const p of P.filter((q) => q.body || roofs.includes(q))) out.unshift(part(p, mapPaths(p.sp, map(D)), { fill: shadePaint(p.part.fill, 0.22) }));
  return { ...item, parts: out };
}
