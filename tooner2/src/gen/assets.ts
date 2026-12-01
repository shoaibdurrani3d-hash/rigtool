// The nature library. Each builder makes ONE item (a tree, a rock, a grass clump...) as a few flat-shaded parts in the item's own units:
// origin = where it touches the ground, up = -y. Light comes from the upper left, so every item has a shadow tone, a body tone and a lit tone
// (toon shading). Layer assets (sky, mountains, hills) are built for a whole area: origin = the area's bottom-left corner.
import type { AssetId, Blend, Geom, Glow, Motion, Paint, Stroke } from "../core/types";
import { blobD, circleD, dOfNodes, P, polyD, shade, type Ball, type V } from "./field";
import { fitPath } from "../core/fit";
import { clamp, fbm1, lerp, pick, range, type R } from "./rand";
import { brickPath, dirtPath, road } from "./band";

export interface Part { obj?: string; name: string; geom?: Geom; d?: string; fill: Paint | null; stroke?: Stroke | null; opacity?: number; glow?: Glow; blend?: Blend; move?: boolean; x?: number; y?: number; s?: number; sil?: boolean; blur?: number; layer?: string; motion?: Motion[]; sy?: number; water?: import("../core/types").WaterFx }      // motion = this part's own motion (else the generator's)      // sil = part of the silhouette (cast shadow)
export interface Item { parts: Part[]; h: number }      // h = height (sway: the bend reaches its full amount at the top)
export interface BuildCtx { size: number; w: number; h: number; colors: string[]; opts: Record<string, number | string | boolean>; layer: number; layers: number; variation?: number; poly?: [number, number][] }      // poly = layer drawn into a shape (path fill), in the item's coordinates
export interface AssetMeta {
  id: AssetId; label: string; kind: "item" | "layer"; size: number; colors: string[]; density: number; motion: Motion | null;
  flip?: boolean; flat?: boolean; depth?: number; even?: boolean; build: (r: R, c: BuildCtx) => Item;
  chunk?: { w: number; s: number; density: number };
  band?: boolean;      // drawn along a Path scatter line as a band (road, dirt path, bricks): thin far away, wide near      // layers used as items (Place-brush / path scatter / symbol tools): one peak / mound / pond / block of towers; w = width : height, s = size vs the layer
}
// a layer built as one piece (chunk): heights fade to the ground at both ends (sin window over 0..W)
const taper = (x: number, W: number) => Math.pow(Math.max(0, Math.sin((Math.PI * Math.min(W, Math.max(0, x))) / Math.max(1, W))), 0.7);
const isChunk = (c: BuildCtx) => c.opts.chunk === true;

const LX = -0.6, LY = -0.8;      // light direction (toward the upper left)
const lin = (x0: number, y0: number, x1: number, y1: number, ...c: string[]): Paint => ({ type: "linear", x0, y0, x1, y1, stops: c.map((color, i) => ({ at: i / Math.max(1, c.length - 1), color })) });
const rad = (cx: number, cy: number, r: number, ...c: string[]): Paint => ({ type: "radial", cx, cy, r, stops: c.map((color, i) => ({ at: i / Math.max(1, c.length - 1), color })) });
const solid = (color: string): Paint => ({ type: "solid", color });
const col = (c: string[], i: number, d = "#808080") => c[i] ?? c[c.length - 1] ?? d;

// ---- trees ------------------------------------------------------------------------------------------------
function pine(r: R, c: BuildCtx): Item {
  const H = c.size, n = Math.round(range(r, 4, 6.4)), bw = H * range(r, 0.2, 0.27), tH = H * range(r, 0.07, 0.11), tw = H * 0.032, step = (H - tH) / (n + 0.55);
  const apex: V = [range(r, -0.01, 0.01) * H, -H], baseY = -tH + step * 0.1;
  // one side, top to bottom: for every tier a droopy branch edge (-> tip) and a short underside (tip -> notch); the last notch meets the trunk
  type Seg = { a: V; c: V; b: V };
  const side = (s: number): Seg[] => {
    const out: Seg[] = []; let prev = apex;
    for (let k = n - 1; k >= 0; k--) {
      const yb = -(tH + k * step) + range(r, -0.05, 0.05) * step, hw = bw * (1 - k / (n + 0.25)) * range(r, 0.88, 1.12);
      const tip: V = [s * hw, yb + step * range(r, 0.05, 0.22)], notch: V = k > 0 ? [s * hw * range(r, 0.38, 0.5), yb - step * 0.04] : [s * tw * 1.2, baseY];
      out.push({ a: prev, c: [(prev[0] + tip[0]) / 2, (prev[1] + tip[1]) / 2 + step * 0.16], b: tip });
      out.push({ a: tip, c: [lerp(tip[0], notch[0], 0.6), Math.max(tip[1], notch[1]) + step * 0.05], b: notch });
      prev = notch;
    }
    return out;
  };
  const L = side(-1), Rs = side(1);
  const fwd = (q: Seg[]) => q.map((g) => ` Q ${P(g.c[0], g.c[1])} ${P(g.b[0], g.b[1])}`).join("");
  const back = (q: Seg[]) => [...q].reverse().map((g) => ` Q ${P(g.c[0], g.c[1])} ${P(g.a[0], g.a[1])}`).join("");
  const start = `M ${P(apex[0], apex[1])}`;
  const body = `${start}${fwd(L)} L ${P(Rs[Rs.length - 1].b[0], baseY)}${back(Rs)} Z`;
  const half = `${start}${fwd(L)} L ${P(H * 0.012, baseY)} Q ${P(-H * 0.025, -H * 0.5)} ${P(apex[0], apex[1])} Z`;
  // lit slivers along the top edge of every branch (left side; both sides in white with snow)
  const sliver = (g: Seg, th: number) => { const a: V = [lerp(g.a[0], g.b[0], 0.15), lerp(g.a[1], g.b[1], 0.15)], m: V = [(a[0] + g.b[0]) / 2, (a[1] + g.b[1]) / 2 + step * 0.1]; return ` M ${P(a[0], a[1])} Q ${P(m[0], m[1] - th)} ${P(g.b[0], g.b[1])} Q ${P(m[0], m[1] + th * 0.6)} ${P(a[0], a[1] + th)} Z`; };
  const edges = (q: Seg[]) => q.filter((_, i) => i % 2 === 0);
  const hi = edges(L).map((g) => sliver(g, step * 0.14)).join("").trim();
  const parts: Part[] = [{ sil: true, name: "trunk", d: polyD([[-tw, 0], [-tw * 0.8, -tH * 1.8], [tw * 0.8, -tH * 1.8], [tw, 0]]), fill: lin(-tw, 0, tw, 0, col(c.colors, 4, "#8a6040"), col(c.colors, 3, "#5a3a26")) },
    { sil: true, name: "body", d: body, fill: lin(0, -H, 0, 0, col(c.colors, 1), col(c.colors, 0)) },
    { name: "lit side", d: half, fill: lin(0, -H, 0, 0, col(c.colors, 2), col(c.colors, 1)) },
    { name: "highlights", d: hi, fill: solid(col(c.colors, 2)), opacity: 0.85 }];
  if (c.opts.snow) parts.push({ name: "snow", d: [...edges(L), ...edges(Rs)].map((g) => sliver(g, step * 0.22)).join("").trim(), fill: solid("#eef4ff") });
  return { parts, h: H };
}

function roundtree(r: R, c: BuildCtx): Item {
  const H = c.size, tH = H * range(r, 0.3, 0.42), cw = H * range(r, 0.3, 0.4), ch = (H - tH) * 0.55, cy = -H + ch, tw = H * range(r, 0.035, 0.05);
  const balls: Ball[] = [[0, cy, cw * 0.62]];
  const nb = Math.round(range(r, 6, 10));
  for (let i = 0; i < nb; i++) { const a = Math.PI * (1.05 + (0.9 * i) / (nb - 1)) + range(r, -0.15, 0.15); balls.push([Math.cos(a) * cw * range(r, 0.55, 0.75), cy + Math.sin(a) * ch * range(r, 0.55, 0.8), cw * range(r, 0.3, 0.46)]); }
  for (let i = 0; i < 3; i++) { const a = Math.PI * (0.2 + 0.3 * i) + range(r, -0.1, 0.1); balls.push([Math.cos(a) * cw * 0.6, cy + Math.sin(a) * ch * 0.5, cw * range(r, 0.28, 0.38)]); }
  const lit = balls.filter(([x, y]) => x * LX + (y - cy) * LY > -cw * 0.15);
  const top = cy + ch * 0.35;
  const trunk = `M ${P(-tw * 1.7, 0)} C ${P(-tw * 1.05, -tH * 0.12)} ${P(-tw, -tH * 0.4)} ${P(-tw * 0.85, top)} L ${P(tw * 0.85, top)} C ${P(tw, -tH * 0.4)} ${P(tw * 1.05, -tH * 0.12)} ${P(tw * 1.7, 0)} Z`
    + ` M ${P(-tw * 0.4, -tH * 0.85)} Q ${P(-cw * 0.35, -tH - ch * 0.2)} ${P(-cw * 0.5, cy)} L ${P(-cw * 0.42, cy + ch * 0.05)} Q ${P(-cw * 0.25, -tH - ch * 0.05)} ${P(tw * 0.3, -tH * 0.95)} Z`;
  return { h: H, parts: [{ sil: true, name: "trunk", d: trunk, fill: lin(-tw, 0, tw * 1.5, 0, col(c.colors, 4, "#8a6040"), col(c.colors, 3, "#5a3a26")) },
    { sil: true, name: "crown shadow", d: blobD(balls), fill: solid(col(c.colors, 0)) },
    { name: "crown", d: blobD(shade(balls, 0.86, LX, LY)), fill: lin(0, cy - ch, 0, cy + ch, col(c.colors, 1), col(c.colors, 0)) },
    { name: "crown light", d: blobD(shade(lit, 0.58, LX, LY)), fill: solid(col(c.colors, 2)) }] };
}

function bush(r: R, c: BuildCtx): Item {
  const H = c.size, W = H * range(r, 0.65, 0.95), balls: Ball[] = [], nb = Math.round(range(r, 5, 8));
  for (let i = 0; i < nb; i++) { const t = i / (nb - 1), x = (t - 0.5) * 2 * W * 0.7, hump = Math.sin(t * Math.PI); balls.push([x + range(r, -0.08, 0.08) * W, -H * (0.25 + 0.3 * hump) + range(r, -0.06, 0.06) * H, H * (0.24 + 0.2 * hump) * range(r, 0.85, 1.15)]); }
  const lit = balls.filter(([x, y]) => x * LX + (y + H * 0.4) * LY > -H * 0.1);
  const parts: Part[] = [{ sil: true, name: "shadow", d: blobD(balls, { flatBottom: 0 }), fill: solid(col(c.colors, 0)) },
    { name: "body", d: blobD(shade(balls, 0.84, LX, LY), { flatBottom: -H * 0.06 }), fill: lin(0, -H, 0, 0, col(c.colors, 1), col(c.colors, 0)) },
    { name: "light", d: blobD(shade(lit, 0.55, LX, LY)), fill: solid(col(c.colors, 2)) }];
  if (c.opts.berries ?? r() < 0.45) {
    let d = ""; const nbr = Math.round(range(r, 5, 11));
    for (let i = 0; i < nbr; i++) { const b = pick(r, balls), a = r() * Math.PI * 2, q = r() * 0.7 * b[2]; d += " " + circleD(b[0] + Math.cos(a) * q, Math.min(-H * 0.12, b[1] + Math.sin(a) * q), H * range(r, 0.028, 0.045)); }
    parts.push({ name: "berries", d: d.trim(), fill: solid(col(c.colors, 3, "#e8506a")) });
  }
  return { parts, h: H };
}

function cactus(r: R, c: BuildCtx): Item {
  const H = c.size, bw = H * range(r, 0.085, 0.11);
  const cap = (x0: number, y0: number, x1: number, y1: number) => { const rr = Math.min(x1 - x0, y1 - y0) / 2, k = 0.5523 * rr; return `M ${P(x0 + rr, y0)} L ${P(x1 - rr, y0)} C ${P(x1 - rr + k, y0)} ${P(x1, y0 + rr - k)} ${P(x1, y0 + rr)} L ${P(x1, y1 - rr)} C ${P(x1, y1 - rr + k)} ${P(x1 - rr + k, y1)} ${P(x1 - rr, y1)} L ${P(x0 + rr, y1)} C ${P(x0 + rr - k, y1)} ${P(x0, y1 - rr + k)} ${P(x0, y1 - rr)} L ${P(x0, y0 + rr)} C ${P(x0, y0 + rr - k)} ${P(x0 + rr - k, y0)} ${P(x0 + rr, y0)} Z`; };
  const segs: [number, number, number, number][] = [[-bw, -H, bw, bw]];
  const arms = Math.round(range(r, 1, 2.6));
  for (let i = 0; i < arms; i++) {
    const s = i === 0 ? -1 : 1, ay = -H * range(r, 0.35, 0.6), aw = bw * 0.72, out = H * range(r, 0.16, 0.24), up = H * range(r, 0.18, 0.3);
    segs.push(s < 0 ? [-out - aw, ay - aw, -bw * 0.5, ay + aw] : [bw * 0.5, ay - aw, out + aw, ay + aw]);
    segs.push(s < 0 ? [-out - aw, ay - up, -out + aw, ay + aw] : [out - aw, ay - up, out + aw, ay + aw]);
  }
  const all = segs.map((q) => cap(...q)).join(" ");
  const lit = segs.map(([x0, y0, x1, y1]) => cap(x0, y0, x0 + (x1 - x0) * 0.62, y1 - (x1 - x0) * 0.1)).join(" ");
  const ribs = segs.filter((q) => q[3] - q[1] > (q[2] - q[0]) * 1.5).map(([x0, y0, x1, y1]) => { const cx = (x0 + x1) / 2, w = (x1 - x0) * 0.06; return cap(cx - w, y0 + (x1 - x0) * 0.35, cx + w, y1 - (x1 - x0) * 0.35); }).join(" ");
  return { h: H, parts: [{ sil: true, name: "shadow", d: all, fill: solid(col(c.colors, 0)) }, { name: "body", d: lit, fill: solid(col(c.colors, 1)) }, { name: "ribs", d: ribs, fill: solid(col(c.colors, 2)), opacity: 0.8 }] };
}

function rock(r: R, c: BuildCtx): Item {
  const H = c.size * range(r, 0.55, 0.85), W = c.size * range(r, 0.55, 0.85), nb = Math.round(range(r, 3, 5)), balls: Ball[] = [];
  for (let i = 0; i < nb; i++) { const t = nb > 1 ? i / (nb - 1) : 0.5, hump = Math.sin(t * Math.PI); balls.push([(t - 0.5) * W * 1.1 + range(r, -0.1, 0.1) * W, -H * (0.3 + 0.25 * hump), H * (0.32 + 0.3 * hump) * range(r, 0.85, 1.15)]); }
  const faceted = c.opts.style === "faceted" || (c.opts.style !== "round" && r() < 0.4), poly = faceted ? W * 0.07 : undefined;
  const lit = balls.filter(([x, y]) => x * LX + (y + H * 0.5) * LY > -H * 0.2);
  const parts: Part[] = [{ sil: true, name: "shadow", d: blobD(balls, { flatBottom: 0, poly }), fill: solid(col(c.colors, 0)) },
    { name: "body", d: blobD(shade(balls, 0.82, LX, LY), { flatBottom: -H * 0.08, poly }), fill: lin(0, -H, 0, 0, col(c.colors, 1), col(c.colors, 0)) },
    { name: "light", d: blobD(shade(lit, 0.5, LX, LY), { poly: poly && poly * 0.7 }), fill: solid(col(c.colors, 2)) }];
  if (c.opts.moss ?? r() < 0.3) parts.push({ name: "moss", d: blobD(shade(lit, 0.45, 0.2, -1)), fill: solid(col(c.colors, 3, "#5f8a4a")), opacity: 0.9 });
  return { parts, h: H };
}

// ---- small plants ------------------------------------------------------------------------------------------
function blades(r: R, n: number, W: number, H: number) {
  let d = "";
  for (let i = 0; i < n; i++) {
    const t = n > 1 ? i / (n - 1) - 0.5 : 0, x = t * W + range(r, -0.08, 0.08) * W, h = H * range(r, 0.5, 1), bw = Math.max(1.5, H * range(r, 0.05, 0.09)), lean = (t * 0.9 + range(r, -0.35, 0.35)) * h * 0.55;
    d += ` M ${P(x - bw, 0)} Q ${P(x - bw * 0.6 + lean * 0.25, -h * 0.55)} ${P(x + lean, -h)} Q ${P(x + bw * 0.5 + lean * 0.4, -h * 0.5)} ${P(x + bw, 0)} Z`;
  }
  return d.trim();
}
function grass(r: R, c: BuildCtx): Item {
  const H = c.size, W = H * range(r, 0.5, 0.9), n = Math.round(range(r, 7, 13));
  return { h: H, parts: [
    { sil: true, name: "back blades", d: blades(r, Math.ceil(n / 2), W * 1.1, H), fill: lin(0, 0, 0, -H, col(c.colors, 0), col(c.colors, 1)) },
    { sil: true, name: "blades", d: blades(r, n, W, H * 0.85), fill: lin(0, 0, 0, -H, col(c.colors, 1), col(c.colors, 2)) }] };
}
function flowers(r: R, c: BuildCtx): Item {
  const H = c.size, n = Math.round(range(r, 1, 3.6)), petalCols = c.colors.slice(3), pc = petalCols.length ? pick(r, petalCols) : "#ff6f91", style = Math.floor(r() * 3);
  let stems = "", leaves = "", petals = "", centres = "";
  for (let i = 0; i < n; i++) {
    const x = (n > 1 ? i / (n - 1) - 0.5 : 0) * H * 0.5 + range(r, -0.05, 0.05) * H, h = H * range(r, 0.6, 1), lean = range(r, -0.2, 0.2) * h, hx = x + lean, hy = -h, sw = Math.max(0.8, H * 0.018), hr = H * range(r, 0.1, 0.15);
    stems += ` M ${P(x - sw, 0)} Q ${P(x + lean * 0.2 - sw, -h * 0.5)} ${P(hx - sw * 0.7, hy)} L ${P(hx + sw * 0.7, hy)} Q ${P(x + lean * 0.2 + sw, -h * 0.5)} ${P(x + sw, 0)} Z`;
    const ly = -h * range(r, 0.2, 0.45), ls = r() < 0.5 ? -1 : 1, lx = x + lean * (ly / hy) * 0.6, ll = H * range(r, 0.16, 0.24);
    leaves += ` M ${P(lx, ly)} Q ${P(lx + ls * ll * 0.5, ly - ll * 0.5)} ${P(lx + ls * ll, ly - ll * 0.25)} Q ${P(lx + ls * ll * 0.5, ly + ll * 0.1)} ${P(lx, ly)} Z`;
    if (style === 2) {      // tulip cup
      petals += ` M ${P(hx - hr, hy - hr * 0.2)} Q ${P(hx - hr * 1.1, hy + hr * 1.1)} ${P(hx, hy + hr * 0.9)} Q ${P(hx + hr * 1.1, hy + hr * 1.1)} ${P(hx + hr, hy - hr * 0.2)} L ${P(hx + hr * 0.5, hy + hr * 0.15)} L ${P(hx, hy - hr * 0.45)} L ${P(hx - hr * 0.5, hy + hr * 0.15)} Z`;
    } else {
      const np = style === 0 ? 5 : 8, rot = r() * Math.PI, pl = hr * (style === 0 ? 1 : 1.15), pw = hr * (style === 0 ? 0.62 : 0.32);
      for (let k = 0; k < np; k++) {
        const a = rot + (k / np) * Math.PI * 2, dx = Math.cos(a), dy = Math.sin(a), px = -dy, py = dx;
        petals += ` M ${P(hx, hy)} C ${P(hx + dx * pl * 0.3 + px * pw, hy + dy * pl * 0.3 + py * pw)} ${P(hx + dx * pl + px * pw * 0.7, hy + dy * pl + py * pw * 0.7)} ${P(hx + dx * pl, hy + dy * pl)} C ${P(hx + dx * pl - px * pw * 0.7, hy + dy * pl - py * pw * 0.7)} ${P(hx + dx * pl * 0.3 - px * pw, hy + dy * pl * 0.3 - py * pw)} ${P(hx, hy)} Z`;
      }
      centres += " " + circleD(hx, hy, hr * 0.32);
    }
  }
  const parts: Part[] = [{ sil: true, name: "stems", d: (stems + leaves).trim(), fill: lin(0, 0, 0, -H, col(c.colors, 0), col(c.colors, 1)) }, { sil: true, name: "petals", d: petals.trim(), fill: solid(pc) }];
  if (centres) parts.push({ name: "centres", d: centres.trim(), fill: solid(col(c.colors, 2, "#ffd24a")) });
  return { parts, h: H };
}

// ---- sky things ------------------------------------------------------------------------------------------
function cloud(r: R, c: BuildCtx): Item {
  const H = c.size * range(r, 0.8, 1.2), W = H * range(r, 1.4, 2.2), nb = Math.round(range(r, 4, 7)), balls: Ball[] = [];
  for (let i = 0; i < nb; i++) { const t = i / (nb - 1), hump = Math.sin(t * Math.PI); balls.push([(t - 0.5) * W, -H * (0.22 + 0.28 * hump), H * (0.22 + 0.24 * hump) * range(r, 0.85, 1.2)]); }
  for (let i = 0; i < 2; i++) balls.push([range(r, -0.3, 0.3) * W, -H * range(r, 0.55, 0.7), H * range(r, 0.26, 0.36)]);
  return { h: H, parts: [
    { name: "shadow", d: blobD(balls, { flatBottom: 0 }), fill: solid(col(c.colors, 0)) },
    { name: "body", d: blobD(shade(balls, 0.86, 0, -1), { flatBottom: -H * 0.08 }), fill: solid(col(c.colors, 1)) },
    { name: "light", d: blobD(shade(balls.filter(([x, y]) => x * LX + (y + H * 0.4) * LY > -H * 0.05), 0.6, LX, LY)), fill: solid(col(c.colors, 2)) }] };
}
function stars(r: R, c: BuildCtx): Item {
  if (r() < 0.14) {
    const R0 = c.size * range(r, 0.9, 1.5);
    return { h: R0, parts: [{ name: "sparkle", geom: { type: "polygon", sides: 4, radius: R0, star: 0.28 }, fill: solid(col(c.colors, 0)), glow: { color: col(c.colors, 1), size: R0 * 1.6, strength: 0.9 } }] };
  }
  const R0 = c.size * range(r, 0.18, 0.42);
  return { h: R0, parts: [{ name: "star", geom: { type: "ellipse", rx: R0, ry: R0 }, fill: solid(col(c.colors, r() < 0.3 ? 1 : 0)) }] };
}
function moon(r: R, c: BuildCtx): Item {
  const R0 = c.size / 2, sun = !!c.opts.sun;
  const parts: Part[] = [
    { name: "halo", geom: { type: "ellipse", rx: R0 * 3.2, ry: R0 * 3.2 }, fill: rad(0, 0, R0 * 3.2, col(c.colors, 2) + "66", col(c.colors, 2) + "00"), blend: "screen", move: false },
    { name: sun ? "sun" : "moon", geom: { type: "ellipse", rx: R0, ry: R0 }, fill: rad(-R0 * 0.3, -R0 * 0.3, R0 * 1.3, col(c.colors, 0), col(c.colors, 1)), glow: { color: col(c.colors, 2), size: R0 * (sun ? 1.2 : 0.7), strength: sun ? 1 : 0.7 } }];
  if (!sun) { let d = ""; for (let i = 0; i < 5; i++) { const a = r() * Math.PI * 2, q = r() * R0 * 0.6; d += " " + circleD(Math.cos(a) * q, Math.sin(a) * q, R0 * range(r, 0.08, 0.2)); } parts.push({ name: "craters", d: d.trim(), fill: solid(col(c.colors, 1)), opacity: 0.45 }); }
  return { parts: parts.map((p) => ({ ...p, y: -R0 })), h: R0 * 2 };
}

// ---- layers (a whole area: origin = bottom-left, w x h) ------------------------------------------------------
const mixHex = (a: string, b: string, t: number) => { const pa = parseInt(a.slice(1, 7), 16), pb = parseInt(b.slice(1, 7), 16); const ch = (s: number) => Math.round(((pa >> s) & 255) * (1 - t) + ((pb >> s) & 255) * t); return "#" + [16, 8, 0].map((s) => ch(s).toString(16).padStart(2, "0")).join(""); };
function sky(r: R, c: BuildCtx): Item {
  const W = c.w, H = c.h, gx = W * range(r, 0.25, 0.75);
  if (isChunk(c)) return { h: H, parts: [      // a patch of sky (a glow behind something, a window of evening light)
    { name: "sky", geom: { type: "ellipse", rx: W / 2, ry: H / 2 }, x: W / 2, y: -H / 2, fill: lin(0, -H / 2, 0, H / 2, col(c.colors, 0), col(c.colors, 1), col(c.colors, 2)), blur: H * 0.06 },
    { name: "horizon glow", geom: { type: "ellipse", rx: H * 0.45, ry: H * 0.45 }, x: gx, y: -H * 0.2, fill: rad(0, 0, H * 0.45, col(c.colors, 3) + "cc", col(c.colors, 3) + "00"), blend: "screen", opacity: 0.8 }] };
  return { h: H, parts: [
    { name: "sky", geom: { type: "rect", w: W + 4, h: H + 4 }, x: W / 2, y: -H / 2, fill: lin(0, -H / 2, 0, H / 2, col(c.colors, 0), col(c.colors, 1), col(c.colors, 2)) },
    { name: "horizon glow", geom: { type: "ellipse", rx: H * 0.75, ry: H * 0.75 }, x: gx, y: 0, fill: rad(0, 0, H * 0.75, col(c.colors, 3) + "cc", col(c.colors, 3) + "55", col(c.colors, 3) + "00"), blend: "screen", opacity: 0.8 }] };
}
// layer k of n: far layers are lighter (toward the haze colour) and taller
function mountains(r: R, c: BuildCtx): Item {
  const W = c.w, k = c.layer, nL = c.layers, far = nL > 1 ? 1 - k / (nL - 1) : 0, H = c.h * (1 - 0.3 * (1 - far) * (nL > 1 ? 1 : 0)), haze = col(c.colors, 2);
  const tone = (x: string) => mixHex(x, haze, 0.55 * far);
  const ch = isChunk(c), ov = ch ? 0 : 40, step = Math.max(4, W / 220), xs: number[] = [], style = c.opts.style;
  for (let x = -ov; x <= W + ov; x += step) xs.push(x);
  const np = style === "fuji" ? 1 : ch ? (r() < 0.45 ? 2 : 1) : Math.max(2, Math.round(W / (H * range(r, 0.9, 1.4)) * (style === "crags" ? 2 : 1))) + 1, peaks: { x: number; h: number; s: number }[] = [];
  if (style === "fuji") peaks.push({ x: W * range(r, 0.4, 0.6), h: H, s: range(r, 0.48, 0.62) * Math.min(1, (H * 2.6) / Math.max(1, W) + 0.35) });      // one wide volcano cone
  else for (let i = 0; i < np; i++) peaks.push(ch ? { x: W * (np === 1 ? range(r, 0.4, 0.6) : i ? range(r, 0.58, 0.72) : range(r, 0.3, 0.45)), h: H * (i ? range(r, 0.55, 0.8) : range(r, 0.85, 1)), s: range(r, 0.9, 1.4) } : { x: (W * (i + range(r, 0.15, 0.85))) / np, h: H * range(r, 0.55, 1), s: range(r, 0.8, 1.5) });
  const seed = Math.floor(r() * 1e4);
  const rough = style === "fuji" ? 0.025 : style === "crags" ? 0.16 : 0.09, sl = style === "crags" ? 1.6 : 1;
  const ys = xs.map((x) => { let y = ch ? 0 : style === "fuji" ? H * 0.06 : H * 0.15; for (const p of peaks) y = Math.max(y, Math.min(style === "fuji" ? H * 0.965 : Infinity, p.h - Math.abs(x - p.x) * p.s * sl)); const v = y + (fbm1(x / (H * (style === "crags" ? 0.06 : 0.12)), seed) - 0.5) * H * rough; return -(ch ? Math.max(0, v * taper(x, W)) : v); });
  const body = polyD([[-ov, 2], ...xs.map((x, i) => [x, ys[i]] as V), [W + ov, 2]]);
  // shadow faces (light from the left): the right flank of every peak, down to a jagged crease
  let sh = "", snow = "", snowSh = "";
  const snowY = -H * (style === "fuji" ? range(r, 0.74, 0.8) : range(r, 0.62, 0.74));
  for (let i = 1; i < xs.length - 1; i++) {
    if (!(ys[i] < ys[i - 1] && ys[i] <= ys[i + 1]) || ys[i] > -H * 0.3) continue;
    let lo = ys[i], j = i;
    while (j < xs.length - 1 && ys[j + 1] < lo + H * 0.04) { j++; lo = Math.max(lo, ys[j]); if (ys[j] > lo) lo = ys[j]; }
    let v = i; for (let q = i; q <= j; q++) if (ys[q] > ys[v]) v = q;
    if (v - i < 3) continue;
    // the face ends a little below the valley; the crease from there back up to the peak is jagged (rock ribs)
    const fall = ys[v] - ys[i], by = Math.min(2, ys[v] + fall * range(r, 0.35, 0.7)), bx = xs[i] + (xs[v] - xs[i]) * range(r, 0.15, 0.4), crease: V[] = [], nC = 5;
    for (let q = nC; q > 0; q--) { const t = q / nC; const cxq = lerp(xs[i], bx, t) + (q % 2 ? 1 : -1) * (xs[v] - xs[i]) * 0.07 * Math.sin(t * Math.PI), ri = ys[Math.max(0, Math.min(ys.length - 1, Math.round((cxq + 40) / step)))]; crease.push([cxq, Math.max(lerp(ys[i], by, t), ri + 1)]); }      // never above the ridge
    sh += " " + polyD([...xs.slice(i, v + 1).map((x, q) => [x, ys[i + q]] as V), [lerp(xs[v], bx, 0.5), Math.min(2, ys[v] + fall * 0.4)], ...crease]);
    if (c.opts.snow !== false && ys[i] < snowY) {      // snow cap: ridge above the snow line, closed by a dripping lower edge
      let a = i, b = i; while (a > 0 && ys[a - 1] < snowY) a--; while (b < xs.length - 1 && ys[b + 1] < snowY) b++;
      const top = xs.slice(a, b + 1).map((x, q) => [x, ys[a + q]] as V), edge: V[] = [], ne = Math.max(3, Math.round((xs[b] - xs[a]) / (H * 0.05)));
      for (let q = ne; q >= 0; q--) { const x = lerp(xs[a], xs[b], q / ne), dip = q % 2 ? H * range(r, 0.04, 0.1) : H * range(r, -0.01, 0.02); edge.push([x, Math.min(2, snowY + dip - Math.abs(x - xs[i]) * 0.05)]); }
      snow += " " + polyD([...top, ...edge]);
      const tr = top.filter((p) => p[0] >= xs[i]), ce = edge.filter((p) => p[0] >= xs[i] && p[0] <= xs[i] + (xs[b] - xs[i]) * 0.5);
      if (tr.length > 1) snowSh += " " + polyD([...tr, ...ce, [xs[i] + (xs[b] - xs[i]) * 0.15, snowY]]);
    }
  }
  const parts: Part[] = [
    { name: "range", d: body, fill: lin(0, -H, 0, 0, tone(col(c.colors, 1)), tone(haze)) },
    { name: "shadow faces", d: sh.trim() || "M 0 0 Z", fill: lin(0, -H, 0, 0, tone(col(c.colors, 0)), tone(mixHex(col(c.colors, 0), haze, 0.6))) }];
  if (snow) parts.push({ name: "snow", d: snow.trim(), fill: solid(tone(col(c.colors, 3, "#f4f7ff"))) });
  if (snowSh) parts.push({ name: "snow shadow", d: snowSh.trim(), fill: solid(tone(col(c.colors, 4, "#b8c6e6"))) });
  return { parts, h: H };
}
function hills(r: R, c: BuildCtx): Item {
  const W = c.w, k = c.layer, nL = c.layers, far = nL > 1 ? 1 - k / (nL - 1) : 0, haze = col(c.colors, 3, "#a9c8e8"), amp = typeof c.opts.amp === "number" ? c.opts.amp : 0.55;
  const H = c.h * (nL > 1 ? lerp(0.7, 1, far) : 1), tone = (x: string) => mixHex(x, haze, 0.5 * far), seed = Math.floor(r() * 1e4), fq = range(r, 0.8, 1.4);
  const n = 28, pts: V[] = [], ch = isChunk(c), ov = ch ? 0 : 60;
  for (let i = 0; i <= n; i++) { const x = -ov + ((W + 2 * ov) * i) / n, y = -H * (1 - amp) - H * amp * fbm1((x / W) * (ch ? 1.2 : 3) * fq, seed, 3); pts.push([x, ch ? Math.min(0, y * taper(x, W)) : y]); }
  const ridge = fitPath(pts, H * 0.01, false), rimPts = pts.map(([x, y], i) => [x, y + H * (0.04 + 0.05 * fbm1(i * 0.7, seed + 5, 2))] as V);
  const top = dOfNodes(ridge, false), rim = fitPath(rimPts, H * 0.01, false).slice().reverse().map((q) => ({ ...q, ix: q.ox, iy: q.oy, ox: q.ix, oy: q.iy }));
  const rimBack = dOfNodes(rim, false).replace(/^M [^C]+/, "");
  return { h: H, parts: [
    { name: "hill", d: `${top} L ${P(W + ov, 4)} L ${P(-ov, 4)} Z`, fill: lin(0, -H, 0, 0, tone(col(c.colors, 1)), tone(col(c.colors, 0))) },
    { name: "rim light", d: `${top} L ${P(rimPts[n][0], rimPts[n][1])}${rimBack ? " " + rimBack : ""} Z`, fill: solid(tone(col(c.colors, 2))), opacity: 0.9 }] };
}

// ---- water (a layer: a box, or a drawn shore shape) --------------------------------------------------------------
// the body mirrors what is behind it (renderer: water fx), a light edge along the shore line, glints that twinkle on the surface
function water(r: R, c: BuildCtx): Item {
  const W = c.w, H = c.h, o = c.opts;
  let poly = c.poly;
  if (!poly && isChunk(c)) {      // a pond: a wobbly oval shore
    const ph = H * 0.42, n = 26, sd = Math.floor(r() * 1e4); poly = [];
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, k = 1 + (fbm1(i * 0.45, sd, 2) - 0.5) * 0.35; poly.push([W / 2 + Math.cos(a) * W / 2 * k, -ph / 2 + Math.sin(a) * ph / 2 * k]); }
  }
  const top = poly ? Math.min(...poly.map((q) => q[1])) : -H, bodyD = poly ? polyD(poly) : polyD([[-40, -H], [W + 40, -H], [W + 40, 2], [-40, 2]]);
  const fx = { reflect: typeof o.reflect === "number" ? o.reflect : 0.6, ripple: typeof o.ripple === "number" ? o.ripple : 6, speed: typeof o.speed === "number" ? o.speed : 1, fade: Math.max(40, (0 - top) * 0.9) };
  const parts: Part[] = [{ name: "water", d: bodyD, fill: lin(0, top, 0, 0, col(c.colors, 0), col(c.colors, 1)), water: fx, move: false }];
  if (poly && o.depth !== false) {      // depth: the shape's middle is deeper (darker), the shallows by the shore lighter - drawn over the reflection, see-through
    const cx = poly.reduce((a, q) => a + q[0], 0) / poly.length, cy = poly.reduce((a, q) => a + q[1], 0) / poly.length, dk = col(c.colors, 1);
    parts.push({ name: "shallows", d: polyD(poly), fill: solid(mixHex(col(c.colors, 0), "#ffffff", 0.25)), opacity: 0.18, move: false });
    [[0.78, 0.22], [0.52, 0.3], [0.28, 0.36]].forEach(([k, op]) => parts.push({ name: "deep water", d: polyD(poly.map(([x, y]) => [cx + (x - cx) * k, cy + (y - cy) * k] as V)), fill: solid(dk), opacity: op, blur: Math.max(2, (Math.max(...poly.map((q) => q[0])) - Math.min(...poly.map((q) => q[0]))) * 0.03), move: false }));
    parts.push({ name: "shore line", d: polyD(poly), fill: null, stroke: { color: col(c.colors, 3, "#ffffff"), width: Math.max(1.5, H * 0.006) }, opacity: 0.6, move: false });
  }
  if (!poly) parts.push({ name: "shore light", d: polyD([[-40, -H], [W + 40, -H], [W + 40, -H + Math.max(2, H * 0.012)], [-40, -H + Math.max(2, H * 0.012)]]), fill: solid(col(c.colors, 3, "#ffffff")), opacity: 0.55, move: false });
  // glints: short light streaks, more and longer near the shore line (far = flatter), each twinkling on its own
  const inside = (x: number, y: number) => { if (!poly) return true; let cc = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) if ((poly[i][1] > y) !== (poly[j][1] > y) && x < ((poly[j][0] - poly[i][0]) * (y - poly[i][1])) / (poly[j][1] - poly[i][1]) + poly[i][0]) cc = !cc; return cc; };
  const x0 = poly ? Math.min(...poly.map((q) => q[0])) : 0, x1 = poly ? Math.max(...poly.map((q) => q[0])) : W, n = Math.round(Math.min(90, ((x1 - x0) * (0 - top)) / 6000) * (typeof o.glints === "number" ? o.glints : 1));
  // flow = "path": the glints run along the drawn shape (a river's banks), "flat" = level streaks (a still lake seen in perspective)
  const flow = poly && o.flow === "path";
  const along = (x: number, y: number) => {      // the direction of the shore near (x, y): the two nearest edges, weighted
    let best = [Infinity, 0], next = [Infinity, 0];
    for (let i = 0; i < poly!.length; i++) {
      const A = poly![i], B = poly![(i + 1) % poly!.length], dx = B[0] - A[0], dy = B[1] - A[1], L2 = dx * dx + dy * dy || 1, u = Math.max(0, Math.min(1, ((x - A[0]) * dx + (y - A[1]) * dy) / L2)), d = Math.hypot(x - A[0] - dx * u, y - A[1] - dy * u);
      let a = Math.atan2(dy, dx); if (a > Math.PI / 2) a -= Math.PI; if (a <= -Math.PI / 2) a += Math.PI;
      if (d < best[0]) { next = best; best = [d, a]; } else if (d < next[0]) next = [d, a];
    }
    const w1 = 1 / (best[0] + 1), w2 = 1 / (next[0] + 1); return Math.atan2(Math.sin(best[1]) * w1 + Math.sin(next[1]) * w2, Math.cos(best[1]) * w1 + Math.cos(next[1]) * w2);
  };
  const capsule = (len: number, th: number, a: number) => { const pts: V[] = [], rr = th / 2, hl = Math.max(0, len / 2 - rr), ca = Math.cos(a), sa = Math.sin(a);
    for (let k = 0; k <= 6; k++) { const q = -Math.PI / 2 + (k / 6) * Math.PI; pts.push([hl + Math.cos(q) * rr, Math.sin(q) * rr]); }
    for (let k = 0; k <= 6; k++) { const q = Math.PI / 2 + (k / 6) * Math.PI; pts.push([-hl + Math.cos(q) * rr, Math.sin(q) * rr]); }
    return polyD(pts.map(([px, py]) => [px * ca - py * sa, px * sa + py * ca] as V)); };
  for (let i = 0; i < n; i++) {
    const t = Math.pow(r(), 1.6), y = top + (0 - top) * (0.04 + 0.92 * t), x = x0 + r() * (x1 - x0);
    if (!inside(x, y)) continue;
    const a = flow ? along(x, y) : 0, len = (14 + r() * 60) * (0.5 + t), th = Math.max(1.2, 2 + t * 3);
    if (!inside(x + Math.cos(a) * 10, y + Math.sin(a) * 10)) continue;
    const look = { fill: solid(col(c.colors, 2, "#ffffff")), opacity: 0.35 + r() * 0.4, move: false, motion: [{ type: "twinkle", amount: 0.8, speed: 0.25 + r() * 0.6 }] as Motion[] };
    parts.push(flow ? { name: "glint", d: capsule(len, th, a), x, y, ...look } : { name: "glint", geom: { type: "rect", w: len, h: th, r: th / 2 }, x, y, ...look });
  }
  return { parts, h: 0 - top };
}

// ---- fire (an item: campfire with logs + stones, or a single flame for torches / candles) ---------------------------
function flameD(r: R, h: number, w: number) {
  const j = () => range(r, -0.08, 0.08) * w, tipX = range(r, -0.15, 0.15) * w;
  return `M ${P(tipX, -h)} C ${P(w * 0.18 + j(), -h * 0.7)} ${P(w * 0.62 + j(), -h * 0.42)} ${P(w * 0.5, -h * 0.16)} C ${P(w * 0.42, 0)} ${P(w * 0.18, h * 0.04)} ${P(0, h * 0.04)} C ${P(-w * 0.18, h * 0.04)} ${P(-w * 0.42, 0)} ${P(-w * 0.5, -h * 0.16)} C ${P(-w * 0.62 + j(), -h * 0.42)} ${P(-w * 0.18 + j(), -h * 0.7)} ${P(tipX, -h)} Z`;
}
function fire(r: R, c: BuildCtx): Item {
  const H = c.size, o = c.opts, st = o.style, camp = !st || st === "campfire" || st === "camp" || st === "bonfire", amt = typeof o.flicker === "number" ? o.flicker : 0.6, fw = H * 0.55, parts: Part[] = [];
  const fl = (phase: number, k: number): Motion[] => [{ type: "flicker", amount: amt * k, speed: 1.6 + r() * 0.8, root: 0, h: H, phase }];
  if (camp) {
    parts.push({ name: "light pool", geom: { type: "ellipse", rx: H * 1.6, ry: H * 1.6 }, sy: 0.27, y: -H * 0.02, fill: rad(0, 0, H * 1.6, col(c.colors, 1) + "aa", col(c.colors, 1) + "44", col(c.colors, 1) + "00"), blend: "screen", opacity: 0.8, move: false, motion: [{ type: "flicker", amount: amt * 0.25, speed: 1.4, root: 0, h: H * 0.4, phase: 0.5 }] });
    if (o.stones !== false) { let d = ""; for (let i = 0; i < 9; i++) { const a = Math.PI * (0.05 + (0.9 * i) / 8), rx = H * range(r, 0.09, 0.13); d += " " + circleD(Math.cos(a) * fw * 1.05, Math.sin(a) * H * 0.12 - rx * 0.3, rx, rx * 0.7); } parts.push({ name: "stones", d: d.trim(), fill: lin(0, -H * 0.15, 0, H * 0.1, col(c.colors, 6, "#8a8f99"), col(c.colors, 7, "#4b505a")), sil: true, move: false }); }
    const log = (a: number, len: number, th: number) => { const ca = Math.cos(a), sa = Math.sin(a), pts: [number, number][] = [[-len / 2, -th / 2], [len / 2, -th / 2], [len / 2, th / 2], [-len / 2, th / 2]]; return polyD(pts.map(([x, y]) => [x * ca - y * sa, x * sa + y * ca - th * 0.6] as [number, number])); };
    const stick = (x0: number, x1: number, y1: number, th: number) => { const dx = x1 - x0, dy = y1, l = Math.hypot(dx, dy) || 1, nx = (-dy / l) * th / 2, ny = (dx / l) * th / 2; return polyD([[x0 + nx, nx * 0 + ny], [x1 + nx, y1 + ny], [x1 - nx, y1 - ny], [x0 - nx, -ny]]); };
    const logs = st === "bonfire" ? [-1, -0.6, -0.2, 0.2, 0.6, 1].map((t, i) => stick(t * fw * 1.15, -t * fw * 0.18 + (i % 2 ? 1 : -1) * fw * 0.05, -H * range(r, 0.5, 0.62), H * 0.085)).concat([log(0.06, fw * 2.3, H * 0.11)]) : [log(0.32, fw * 2.1, H * 0.12), log(-0.3, fw * 2, H * 0.11), log(0.05, fw * 1.6, H * 0.1)];      // bonfire: a teepee of logs leaning together
    parts.push({ name: "logs", d: logs.join(" "), fill: lin(0, -H * 0.2, 0, 0, col(c.colors, 4, "#7a4a2a"), col(c.colors, 5, "#3a2214")), sil: true, move: false });
  }
  let base = camp ? -H * 0.1 : 0;
  if (st === "torch") {      // a torch: wooden pole + iron bowl, the flame on top
    const ph = H * 1.5, pw = H * 0.05; base = -ph;
    parts.push({ name: "pole", d: polyD([[-pw, 0], [-pw * 0.7, -ph], [pw * 0.7, -ph], [pw, 0]]), fill: lin(-pw, 0, pw, 0, col(c.colors, 4, "#7a4a2a"), col(c.colors, 5, "#3a2214")), sil: true, move: false });
    parts.push({ name: "bowl", d: polyD([[-H * 0.22, -ph - H * 0.02], [H * 0.22, -ph - H * 0.02], [H * 0.12, -ph + H * 0.14], [-H * 0.12, -ph + H * 0.14]]), fill: solid(col(c.colors, 7, "#3b3f48")), sil: true, move: false });
  } else if (st === "candle") {      // a candle: wax stick, wick, small calm flame
    const ch2 = H * 1.1, cw = H * 0.16; base = -ch2;
    parts.push({ name: "wax", d: polyD([[-cw, 0], [-cw, -ch2], [-cw * 0.3, -ch2 - H * 0.03], [cw, -ch2], [cw, 0]]), fill: lin(-cw, 0, cw, 0, col(c.colors, 8, "#fff4e0"), col(c.colors, 9, "#e8cfa8")), sil: true, move: false });
    parts.push({ name: "light pool", geom: { type: "ellipse", rx: H * 1.2, ry: H * 1.2 }, sy: 0.3, fill: rad(0, 0, H * 1.2, col(c.colors, 1) + "88", col(c.colors, 1) + "00"), blend: "screen", opacity: 0.7, move: false });
  }
  parts.push({ name: "flame", d: flameD(r, H, fw), y: base, fill: lin(0, -H, 0, 0, col(c.colors, 1), col(c.colors, 0)), glow: { color: col(c.colors, 1), size: H * 0.45, strength: 0.9 }, motion: fl(0, 1) });
  parts.push({ name: "flame mid", d: flameD(r, H * 0.72, fw * 0.66), y: base, fill: lin(0, -H * 0.72, 0, 0, col(c.colors, 2), col(c.colors, 1)), motion: fl(0.33, 1.15) });
  parts.push({ name: "flame core", d: flameD(r, H * 0.42, fw * 0.38), y: base, fill: lin(0, -H * 0.42, 0, 0, col(c.colors, 3), col(c.colors, 2)), motion: fl(0.66, 1.3) });
  const ne = typeof o.embers === "number" ? o.embers : camp ? 7 : 3;
  for (let i = 0; i < ne; i++) parts.push({ name: "ember", geom: { type: "ellipse", rx: H * 0.025, ry: H * 0.025 }, x: range(r, -0.4, 0.4) * fw, y: base - H * 0.6, fill: solid(col(c.colors, 2)), glow: { color: col(c.colors, 1), size: H * 0.06, strength: 1 }, move: false, motion: [{ type: "rise", speed: H * range(r, 0.4, 0.8), height: H * range(r, 1.2, 2), phase: r() }] });
  return { parts, h: H - base };
}

// ---- buildings (Stage 3 part 3): house, apartment block, tower; windows lit at random (glow), a few switch on / off --------
// colours: 0 wall, 1 wall shade, 2 roof, 3 glass (unlit), 4 frames / trim, 5 door, 6 lit window, 7 details (pipes, tanks), 8.. more wall colours (picked per variant)
const rectP = (x0: number, y0: number, x1: number, y1: number): string => polyD([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
interface Win { x: number; y: number; w: number; h: number }
function windowParts(r: R, c: BuildCtx, wins: Win[], lit: number, frames: boolean, mull: boolean, H: number): Part[] {
  let fr = "", glass = "", on = "", blink = "", mu = "";
  for (const w of wins) {
    const f = frames ? Math.max(1, w.w * 0.12) : 0;
    if (frames) fr += " " + rectP(w.x - f, w.y - f, w.x + w.w + f, w.y + w.h + f);
    const isOn = r() < lit, g = rectP(w.x, w.y, w.x + w.w, w.y + w.h);
    if (isOn) { if (r() < 0.12) blink += " " + g; else on += " " + g; } else glass += " " + g;
    if (mull) { const t = Math.max(0.8, w.w * 0.07); mu += " " + rectP(w.x + w.w / 2 - t / 2, w.y, w.x + w.w / 2 + t / 2, w.y + w.h) + " " + rectP(w.x, w.y + w.h * 0.45 - t / 2, w.x + w.w, w.y + w.h * 0.45 + t / 2); }
  }
  const litFill = lin(0, -H, 0, 0, col(c.colors, 6), mixC(col(c.colors, 6), "#ff8a3d", 0.35)), glow = { color: col(c.colors, 6), size: H * 0.025, strength: 0.75 };
  const out: Part[] = [];
  if (fr) out.push({ name: "window frames", d: fr.trim(), fill: solid(col(c.colors, 4)) });
  if (glass) out.push({ name: "windows", d: glass.trim(), fill: lin(0, -H, 0, 0, mixC(col(c.colors, 3), "#ffffff", 0.18), col(c.colors, 3)) });
  if (on) out.push({ name: "lit windows", d: on.trim(), fill: litFill, glow });
  if (blink) out.push({ name: "blinking windows", d: blink.trim(), fill: litFill, glow, move: false, motion: [{ type: "twinkle", amount: 1, speed: 0.05 + r() * 0.08 }] });
  if (mu) out.push({ name: "window bars", d: mu.trim(), fill: solid(col(c.colors, 4)) });
  return out;
}
const mixC = (a: string, b: string, t: number) => { const pa = parseInt(a.slice(1, 7), 16), pb = parseInt(b.slice(1, 7), 16); const ch = (s: number) => Math.round(((pa >> s) & 255) * (1 - t) + ((pb >> s) & 255) * t); return "#" + [16, 8, 0].map((s) => ch(s).toString(16).padStart(2, "0")).join(""); };
const wallColor = (r: R, c: BuildCtx) => { const extra = c.colors.slice(8); return extra.length && r() < 0.75 ? pick(r, extra) : col(c.colors, 0); };
function house(r: R, c: BuildCtx, H: number, lit: number): Part[] {
  const W = H * range(r, 0.95, 1.4), wh = H * range(r, 0.44, 0.58), rh = (H - wh) * range(r, 0.85, 1.05), ov = W * 0.07, wall = wallColor(r, c);
  const kind = pick(r, ["front", "side", "cross"] as const), parts: Part[] = [];
  // chimney (behind the roof)
  const chx = W * range(r, 0.12, 0.3) * (r() < 0.5 ? -1 : 1), chw = W * 0.09;
  parts.push({ name: "chimney", d: rectP(chx - chw / 2, -wh - rh * 0.95, chx + chw / 2, -wh - rh * 0.3) + " " + rectP(chx - chw * 0.65, -wh - rh * 1.02, chx + chw * 0.65, -wh - rh * 0.92), fill: solid(mixC(col(c.colors, 2), "#000000", 0.25)), sil: true });
  parts.push({ name: "walls", d: rectP(-W / 2, -wh, W / 2, 0), fill: lin(-W / 2, 0, W / 2, 0, mixC(wall, "#ffffff", 0.08), wall), sil: true });
  parts.push({ name: "wall shade", d: rectP(W * 0.18, -wh, W / 2, 0), fill: solid(mixC(wall, col(c.colors, 1), 0.55)), opacity: 0.35 });
  parts.push({ name: "eave shadow", d: rectP(-W / 2, -wh, W / 2, -wh + wh * 0.07), fill: solid("#000000"), opacity: 0.18 });
  // roof
  const top = -wh - rh, ey = -wh + ov * 0.25;
  let roofD: string, roofShade: string;
  if (kind === "front") { roofD = polyD([[-W / 2 - ov, ey], [0, top], [W / 2 + ov, ey]]); roofShade = polyD([[0, top], [W / 2 + ov, ey], [W * 0.05, ey]]); }
  else if (kind === "side") { const inset = W * 0.22; roofD = polyD([[-W / 2 - ov, ey], [-W / 2 + inset, top], [W / 2 - inset, top], [W / 2 + ov, ey]]); roofShade = polyD([[-W / 2 - ov, ey], [-W / 2 + inset, top], [W / 2 - inset, top], [W / 2 + ov, ey], [W / 2 + ov, ey - rh * 0.12], [-W / 2 - ov, ey - rh * 0.12]]); }
  else { const inset = W * 0.2, gx = W * range(r, -0.2, 0.2), gw = W * 0.28; roofD = polyD([[-W / 2 - ov, ey], [-W / 2 + inset, top + rh * 0.12], [W / 2 - inset, top + rh * 0.12], [W / 2 + ov, ey]]) + " " + polyD([[gx - gw - ov * 0.5, ey], [gx, top - rh * 0.05], [gx + gw + ov * 0.5, ey]]); roofShade = polyD([[gx, top - rh * 0.05], [gx + gw + ov * 0.5, ey], [gx + gw * 0.1, ey]]); }
  parts.push({ name: "roof", d: roofD, fill: lin(0, top, 0, ey, mixC(col(c.colors, 2), "#ffffff", 0.12), col(c.colors, 2)), sil: true });
  parts.push({ name: "roof shade", d: roofShade, fill: solid(mixC(col(c.colors, 2), "#000000", 0.3)), opacity: kind === "side" ? 0.55 : 0.4 });
  parts.push({ name: "eave", d: kind === "front" ? polyD([[-W / 2 - ov, ey], [0, top], [W / 2 + ov, ey], [W / 2 + ov - ov * 0.6, ey + ov * 0.35], [0, top + ov * 0.7], [-W / 2 - ov + ov * 0.6, ey + ov * 0.35]]) : rectP(-W / 2 - ov, ey - ov * 0.1, W / 2 + ov, ey + ov * 0.3), fill: solid(col(c.colors, 4)) });
  // door + windows
  const floors = wh > H * 0.5 ? 2 : 1, cols = Math.max(2, Math.round(W / (H * 0.3))), cw = W / cols, wins: Win[] = [], doorCol = Math.floor(r() * cols);
  const ww = cw * range(r, 0.42, 0.55), whh = (wh / floors) * range(r, 0.42, 0.55);
  for (let f = 0; f < floors; f++) for (let k = 0; k < cols; k++) {
    if (f === floors - 1 && k === doorCol) continue;
    const cx = -W / 2 + cw * (k + 0.5), fy = -wh + (wh / floors) * (f + 0.5);
    wins.push({ x: cx - ww / 2, y: fy - whh / 2 - (f === floors - 1 ? 0 : 0), w: ww, h: whh });
  }
  if (kind !== "side") { const gx = kind === "front" ? 0 : 0, aw = W * 0.12; wins.push({ x: gx - aw / 2, y: -wh - rh * 0.55, w: aw, h: aw * 0.9 }); }
  const dx = -W / 2 + cw * (doorCol + 0.5), dw = Math.min(cw * 0.5, H * 0.16), dh = Math.min(wh * 0.62, H * 0.3);
  parts.push({ name: "door", d: `M ${P(dx - dw / 2, 0)} L ${P(dx - dw / 2, -dh + dw / 2)} C ${P(dx - dw / 2, -dh - dw * 0.1)} ${P(dx + dw / 2, -dh - dw * 0.1)} ${P(dx + dw / 2, -dh + dw / 2)} L ${P(dx + dw / 2, 0)} Z`, fill: lin(0, -dh, 0, 0, col(c.colors, 5), mixC(col(c.colors, 5), "#000000", 0.3)) });
  parts.push({ name: "step", d: rectP(dx - dw * 0.75, -H * 0.02, dx + dw * 0.75, 0), fill: solid(col(c.colors, 4)) });
  parts.push(...windowParts(r, c, wins, lit, true, true, H));
  return parts;
}
function apartment(r: R, c: BuildCtx, H: number, lit: number): Part[] {
  const W = H * range(r, 0.42, 0.66), floors = Math.max(3, Math.round(range(r, 4, 7))), fh = (H * 0.9) / floors, wall = wallColor(r, c), parts: Part[] = [];
  const shop = r() < 0.55;
  parts.push({ name: "walls", d: rectP(-W / 2, -H * 0.94, W / 2, 0), fill: lin(-W / 2, 0, W / 2, 0, mixC(wall, "#ffffff", 0.1), wall), sil: true });
  parts.push({ name: "wall shade", d: rectP(W * 0.22, -H * 0.94, W / 2, 0), fill: solid(mixC(wall, col(c.colors, 1), 0.6)), opacity: 0.35 });
  parts.push({ name: "cornice", d: rectP(-W / 2 - W * 0.04, -H * 0.97, W / 2 + W * 0.04, -H * 0.93), fill: solid(col(c.colors, 4)), sil: true });
  let bands = ""; for (let f = 1; f < floors; f++) { const y = -f * fh; bands += " " + rectP(-W / 2, y - fh * 0.04, W / 2, y + fh * 0.02); }
  parts.push({ name: "floor bands", d: bands.trim(), fill: solid(mixC(wall, "#000000", 0.18)), opacity: 0.6 });
  const cols = Math.max(2, Math.round(W / (H * 0.12))), cw = W / cols, wins: Win[] = [];
  let balc = "";
  for (let f = shop ? 1 : 0; f < floors; f++) for (let k = 0; k < cols; k++) {
    const cx = -W / 2 + cw * (k + 0.5), y0 = -(f + 1) * fh + fh * 0.22;
    wins.push({ x: cx - cw * 0.28, y: y0, w: cw * 0.56, h: fh * 0.52 });
    if (f > 0 && (k + f) % 3 === 0 && r() < 0.7) { const by = y0 + fh * 0.52; balc += " " + rectP(cx - cw * 0.42, by - fh * 0.16, cx + cw * 0.42, by) ; }
  }
  if (shop) {
    parts.push({ name: "shop window", d: rectP(-W * 0.4, -fh * 0.75, W * 0.4, -fh * 0.08), fill: lin(0, -fh, 0, 0, col(c.colors, 6), mixC(col(c.colors, 6), "#ff8a3d", 0.4)), glow: { color: col(c.colors, 6), size: H * 0.03, strength: lit > 0.2 ? 0.8 : 0.15 } });
    let aw = ""; const n = 7; for (let i = 0; i < n; i++) if (i % 2 === 0) aw += " " + polyD([[-W * 0.45 + (W * 0.9 * i) / n, -fh * 0.95], [-W * 0.45 + (W * 0.9 * (i + 1)) / n, -fh * 0.95], [-W * 0.45 + (W * 0.9 * (i + 1)) / n, -fh * 0.72], [-W * 0.45 + (W * 0.9 * i) / n, -fh * 0.72]]);
    parts.push({ name: "awning", d: polyD([[-W * 0.47, -fh * 0.97], [W * 0.47, -fh * 0.97], [W * 0.5, -fh * 0.7], [-W * 0.5, -fh * 0.7]]), fill: solid(col(c.colors, 2)) });
    parts.push({ name: "awning stripes", d: aw.trim(), fill: solid(mixC(col(c.colors, 2), "#ffffff", 0.6)) });
  }
  parts.push(...windowParts(r, c, wins, lit, true, false, H));
  if (balc) parts.push({ name: "balconies", d: balc.trim(), fill: solid(col(c.colors, 7)), opacity: 0.95 });
  if (c.opts.roof !== false) {
    const bx = W * range(r, -0.25, 0.1), bw = W * 0.3;
    parts.push({ name: "roof box", d: rectP(bx, -H * 1.05, bx + bw, -H * 0.97) + (r() < 0.6 ? " " + rectP(W * 0.25, -H * 1.12, W * 0.27, -H * 0.97) : ""), fill: solid(col(c.colors, 7)), sil: true });
  }
  return parts;
}
function tower(r: R, c: BuildCtx, H: number, lit: number): Part[] {
  const W = H * range(r, 0.26, 0.4), wall = wallColor(r, c), parts: Part[] = [], set = r() < 0.5 ? H * 0.1 : 0;
  parts.push({ name: "walls", d: rectP(-W / 2, -H + set, W / 2, 0) + (set ? " " + rectP(-W * 0.32, -H, W * 0.32, -H + set + 1) : ""), fill: lin(-W / 2, 0, W / 2, 0, mixC(wall, "#ffffff", 0.06), wall), sil: true });
  parts.push({ name: "wall shade", d: rectP(W * 0.2, -H + set, W / 2, 0), fill: solid(mixC(wall, col(c.colors, 1), 0.6)), opacity: 0.4 });
  const cols = Math.max(3, Math.round(W / (H * 0.055))), rows = Math.max(6, Math.round((H - set) / (H * 0.055))), cw = W / cols, rw = (H - set - H * 0.06) / rows, wins: Win[] = [];
  for (let j = 0; j < rows; j++) for (let k = 0; k < cols; k++) wins.push({ x: -W / 2 + cw * (k + 0.22), y: -H + set + H * 0.04 + rw * j + rw * 0.18, w: cw * 0.56, h: rw * 0.6 });
  parts.push(...windowParts(r, c, wins, lit, false, false, H));
  if (c.opts.roof !== false) {
    let d = "";
    const top = -H, tx = W * range(r, -0.3, 0.1);
    if (r() < 0.6) { const tw = W * 0.26, th = H * 0.07, leg = H * 0.04, y = top - leg; d += " " + rectP(tx, y - th, tx + tw, y) + " " + polyD([[tx - tw * 0.08, y - th], [tx + tw / 2, y - th * 1.5], [tx + tw * 1.08, y - th]]) + " " + rectP(tx + tw * 0.1, y, tx + tw * 0.18, top) + " " + rectP(tx + tw * 0.82, y, tx + tw * 0.9, top); }
    if (r() < 0.7) { const ax = W * range(r, 0.05, 0.35); d += " " + rectP(ax, top - H * 0.16, ax + Math.max(1, W * 0.02), top); }
    if (r() < 0.5) { const px = -W * 0.4; d += ` M ${P(px, top)} L ${P(px, top - H * 0.05)} C ${P(px, top - H * 0.08)} ${P(px + W * 0.12, top - H * 0.08)} ${P(px + W * 0.12, top - H * 0.05)} L ${P(px + W * 0.09, top - H * 0.05)} C ${P(px + W * 0.09, top - H * 0.06)} ${P(px + W * 0.03, top - H * 0.06)} ${P(px + W * 0.03, top - H * 0.05)} L ${P(px + W * 0.03, top)} Z`; }
    if (d) parts.push({ name: "roof details", d: d.trim(), fill: solid(col(c.colors, 7)), sil: true });
  }
  return parts;
}
function building(r: R, c: BuildCtx): Item {
  const st = String(c.opts.style ?? "mixed"), lit = typeof c.opts.lit === "number" ? c.opts.lit : 0.45;
  const kind = st === "house" || st === "apartment" || st === "tower" ? st : st === "city" ? pick(r, ["tower", "tower", "apartment"] as const) : st === "town" ? pick(r, ["house", "house", "apartment"] as const) : pick(r, ["house", "apartment", "tower"] as const);
  const H = c.size * (kind === "tower" ? range(r, 1.1, 1.6) : kind === "apartment" ? range(r, 0.75, 1.05) : range(r, 0.42, 0.55));
  const parts = kind === "house" ? house(r, c, H, lit) : kind === "apartment" ? apartment(r, c, H, lit) : tower(r, c, H, lit);
  return { parts, h: H };
}

// ---- skyline (a layer of far city) -----------------------------------------------------------------------------
function skyline(r: R, c: BuildCtx): Item {
  const W = c.w, k = c.layer, nL = c.layers, far = nL > 1 ? 1 - k / (nL - 1) : 0, H = c.h * (nL > 1 ? lerp(0.65, 1, far) : 1), haze = col(c.colors, 2);
  const tone = (x: string) => mixC(x, haze, 0.6 * far);
  const ch = isChunk(c);
  let body = "", win = "", x = ch ? 0 : -40;
  while (x < W + (ch ? -H * 0.05 : 40)) {
    const bw = H * range(r, 0.12, 0.3), bh = H * range(r, 0.35, 1) * (ch ? 0.3 + 0.7 * taper(x + bw / 2, W) : 1), top = -bh;
    body += " " + rectP(x, top, x + bw, 2);
    const t = r();
    if (t < 0.25) body += " " + rectP(x + bw * 0.25, top - bh * 0.08, x + bw * 0.75, top + 1);
    else if (t < 0.38) body += " " + polyD([[x + bw * 0.3, top], [x + bw / 2, top - bh * 0.18], [x + bw * 0.7, top]]);
    else if (t < 0.5) body += " " + rectP(x + bw * 0.48, top - bh * 0.15, x + bw * 0.52, top + 1);
    if (k === nL - 1 || nL === 1) { const cols = Math.max(1, Math.round(bw / (H * 0.035))), rows = Math.max(2, Math.round(bh / (H * 0.05))); for (let j = 1; j < rows; j++) for (let q = 0; q < cols; q++) if (r() < (typeof c.opts.lit === "number" ? c.opts.lit : 0.25)) { const wx = x + (bw * (q + 0.3)) / cols, wy = top + (bh * j) / rows; win += " " + rectP(wx, wy, wx + (bw / cols) * 0.4, wy + H * 0.016); } }
    x += bw * range(r, 0.85, 1.05);
  }
  const parts: Part[] = [{ name: "skyline", d: body.trim(), fill: lin(0, -H, 0, 0, tone(col(c.colors, 1)), tone(col(c.colors, 0))) }];
  if (win) parts.push({ name: "far windows", d: win.trim(), fill: solid(col(c.colors, 3)), opacity: 0.85, glow: { color: col(c.colors, 3), size: H * 0.01, strength: 0.5 } });
  return { parts, h: H };
}

// ---- props: street lamp, bench, fence panel, tent ------------------------------------------------------------------
function lamp(r: R, c: BuildCtx): Item {
  const H = c.size, st = String(c.opts.style ?? pick(r, ["classic", "double", "modern"])), pw = H * 0.025, parts: Part[] = [], lights: [number, number][] = [];
  const metal = col(c.colors, 0), glass = col(c.colors, 2), light = col(c.colors, 3), cone = typeof c.opts.cone === "number" ? c.opts.cone : 0.5;
  let d = polyD([[-pw, 0], [-pw * 0.6, -H * 0.9], [pw * 0.6, -H * 0.9], [pw, 0]]) + " " + rectP(-pw * 2.4, -H * 0.06, pw * 2.4, 0) + " " + rectP(-pw * 1.6, -H * 0.13, pw * 1.6, -H * 0.06);
  let glassD = "";
  const lantern = (x: number, y: number) => { const lw = H * 0.075, lh = H * 0.12; glassD += " " + polyD([[x - lw * 0.75, y - lh], [x + lw * 0.75, y - lh], [x + lw * 0.55, y], [x - lw * 0.55, y]]); d += " " + polyD([[x - lw, y - lh], [x, y - lh * 1.55], [x + lw, y - lh]]) + " " + rectP(x - lw * 0.6, y, x + lw * 0.6, y + lh * 0.12) + " " + rectP(x - lw * 0.08, y - lh * 1.8, x + lw * 0.08, y - lh * 1.5); lights.push([x, y - lh * 0.5]); };
  if (st === "double") { const aw = H * 0.22; d += " " + rectP(-aw, -H * 0.86, aw, -H * 0.84) + ` M ${P(-aw, -H * 0.85)} C ${P(-aw * 0.6, -H * 0.78)} ${P(-aw * 0.3, -H * 0.8)} ${P(0, -H * 0.85)} L ${P(0, -H * 0.83)} C ${P(-aw * 0.3, -H * 0.775)} ${P(-aw * 0.6, -H * 0.765)} ${P(-aw, -H * 0.83)} Z`; lantern(-aw, -H * 0.87); lantern(aw, -H * 0.87); }
  else if (st === "modern") { d += ` M ${P(-pw * 0.6, -H * 0.9)} C ${P(-pw * 0.6, -H * 1.02)} ${P(H * 0.08, -H * 1.04)} ${P(H * 0.2, -H * 1.0)} L ${P(H * 0.2, -H * 0.985)} C ${P(H * 0.08, -H * 1.02)} ${P(pw * 0.6, -H * 1.0)} ${P(pw * 0.6, -H * 0.9)} Z`; glassD = " " + polyD([[H * 0.14, -H * 0.99], [H * 0.27, -H * 0.99], [H * 0.25, -H * 0.965], [H * 0.16, -H * 0.965]]); d += " " + polyD([[H * 0.12, -H * 0.985], [H * 0.2, -H * 1.03], [H * 0.29, -H * 0.985]]); lights.push([H * 0.205, -H * 0.97]); }
  else lantern(0, -H * 0.9);
  for (const [lx, ly] of lights) {
    if (cone > 0) parts.push({ name: "light cone", d: polyD([[lx - H * 0.05, ly], [lx + H * 0.05, ly], [lx + H * 0.4, 0], [lx - H * 0.4, 0]]), fill: lin(0, ly, 0, 0, light + "cc", light + "00"), blend: "screen", opacity: cone, move: false });
    parts.push({ name: "light pool", geom: { type: "ellipse", rx: H * 0.45, ry: H * 0.45 }, sy: 0.22, x: lx, y: 0, fill: rad(0, 0, H * 0.45, light + "99", light + "33", light + "00"), blend: "screen", opacity: 0.6 * Math.min(1, cone * 2), move: false });
  }
  parts.push({ name: "pole", d, fill: lin(-pw * 3, 0, pw * 3, 0, mixC(metal, "#ffffff", 0.18), metal), sil: true });
  parts.push({ name: "lamp glass", d: glassD.trim(), fill: lin(0, -H, 0, -H * 0.8, "#fffbe8", glass), glow: { color: light, size: H * 0.09, strength: 1 } });
  return { parts, h: H };
}
function bench(r: R, c: BuildCtx): Item {
  const H = c.size, W = H * range(r, 1.6, 2.2), wood = col(c.colors, 0), dark = col(c.colors, 1), metal = col(c.colors, 2), sl = H * 0.09;
  const legs = [-W * 0.42, W * 0.42].map((x) => polyD([[x - H * 0.04, 0], [x - H * 0.02, -H * 0.5], [x + H * 0.02, -H * 0.5], [x + H * 0.04, 0]]) + " " + rectP(x - H * 0.03, -H, x + H * 0.03, -H * 0.5) + " " + rectP(x - H * 0.1, -H * 0.58, x + H * 0.04, -H * 0.53)).join(" ");
  const seat = [0, 1].map((i) => rectP(-W / 2, -H * 0.5 - i * sl * 1.15, W / 2, -H * 0.5 - i * sl * 1.15 + sl)).join(" "), back = [0, 1, 2].map((i) => rectP(-W / 2, -H * 0.96 + i * sl * 1.25, W / 2, -H * 0.96 + i * sl * 1.25 + sl)).join(" ");
  return { h: H, parts: [{ name: "legs", d: legs, fill: solid(metal), sil: true },
    { name: "back slats", d: back, fill: lin(0, -H, 0, -H * 0.6, wood, dark), sil: true },
    { name: "seat slats", d: seat, fill: lin(0, -H * 0.65, 0, -H * 0.45, mixC(wood, "#ffffff", 0.15), wood), sil: true }] };
}
function fence(r: R, c: BuildCtx): Item {
  const H = c.size, W = H * 1.2, st = String(c.opts.style ?? "iron"), metal = col(c.colors, 0), parts: Part[] = [];
  if (st === "picket") {
    let d = ""; const n = 7, pw = (W / n) * 0.62;
    for (let i = 0; i < n; i++) { const x = -W / 2 + (W * (i + 0.5)) / n, h = H * range(r, 0.92, 1); d += " " + polyD([[x - pw / 2, 0], [x - pw / 2, -h * 0.88], [x, -h], [x + pw / 2, -h * 0.88], [x + pw / 2, 0]]); }
    parts.push({ name: "rails", d: rectP(-W / 2 - 1, -H * 0.72, W / 2 + 1, -H * 0.64) + " " + rectP(-W / 2 - 1, -H * 0.3, W / 2 + 1, -H * 0.22), fill: solid(mixC(col(c.colors, 1), "#000000", 0.2)), sil: true });
    parts.push({ name: "pickets", d: d.trim(), fill: lin(-W / 2, 0, W / 2, 0, mixC(col(c.colors, 1), "#ffffff", 0.1), col(c.colors, 1)), sil: true });
    return { parts, h: H };
  }
  let d = rectP(-W / 2, -H * 0.86, W / 2, -H * 0.82) + " " + rectP(-W / 2, -H * 0.2, W / 2, -H * 0.16);
  const n = 9, bw = Math.max(1, H * 0.022);
  for (let i = 0; i < n; i++) { const x = -W / 2 + (W * (i + 0.5)) / n; d += " " + rectP(x - bw / 2, -H * 0.9, x + bw / 2, 0) + " " + polyD([[x - bw * 2, -H * 0.9], [x, -H], [x + bw * 2, -H * 0.9]]); }
  d += " " + rectP(-W / 2 - H * 0.04, -H * 1.02, -W / 2 + H * 0.04, 0) + " " + circleD(-W / 2, -H * 1.06, H * 0.05);
  parts.push({ name: "iron fence", d, fill: solid(metal), sil: true });
  return { parts, h: H };
}
function tent(r: R, c: BuildCtx): Item {
  const H = c.size, W = H * range(r, 1.1, 1.4), depth = W * range(r, 0.5, 0.7), lit = c.opts.lit !== false;
  const apex: [number, number] = [-W * 0.15, -H], backApex: [number, number] = [apex[0] + depth, -H * 0.92], fl: [number, number] = [-W * 0.65, 0], fr: [number, number] = [W * 0.35, 0], br: [number, number] = [W * 0.35 + depth, -H * 0.06];
  const parts: Part[] = [
    { name: "side", d: polyD([apex, backApex, br, fr]), fill: lin(apex[0], 0, br[0], 0, col(c.colors, 1), mixC(col(c.colors, 1), "#000000", 0.25)), sil: true },
    { name: "front", d: polyD([apex, fr, fl]), fill: lin(fl[0], 0, fr[0], 0, mixC(col(c.colors, 0), "#ffffff", 0.12), col(c.colors, 0)), sil: true },
    { name: "door", d: polyD([[apex[0], -H * 0.72], [apex[0] + W * 0.2, 0], [apex[0] - W * 0.2, 0]]), fill: lit ? lin(0, -H * 0.7, 0, 0, col(c.colors, 3), mixC(col(c.colors, 3), "#ff8a3d", 0.4)) : solid(col(c.colors, 2)), ...(lit ? { glow: { color: col(c.colors, 3), size: H * 0.12, strength: 0.6 } } : {}) },
    { name: "flaps", d: polyD([[apex[0], -H * 0.74], [apex[0] - W * 0.24, 0], [apex[0] - W * 0.17, 0]]) + " " + polyD([[apex[0], -H * 0.74], [apex[0] + W * 0.24, 0], [apex[0] + W * 0.17, 0]]), fill: solid(mixC(col(c.colors, 0), "#000000", 0.18)) },
    { name: "ropes", d: polyD([[apex[0] - 1, -H * 0.98], [fl[0] - W * 0.25, 0], [fl[0] - W * 0.25 + 1.5, 0], [apex[0] + 0.5, -H * 0.96]]) + " " + polyD([[backApex[0], backApex[1]], [br[0] + W * 0.25, -H * 0.02], [br[0] + W * 0.25 + 1.5, -H * 0.02], [backApex[0] + 1.5, backApex[1]]]), fill: solid(col(c.colors, 4)), opacity: 0.8 },
  ];
  return { parts, h: H };
}

const sway = (strength: number, stiffness: number, flutter: number): Motion => ({ type: "sway", strength, stiffness, flutter });
export const ASSETS: Record<AssetId, AssetMeta> = {
  road: { id: "road", label: "Road", kind: "layer", band: true, size: 300, density: 0, colors: ["#3a3d48", "#f2f2ee", "#f2c230", "#8a8d98", "#2e3038", "#c9c2b8"], motion: null, depth: 1, build: road },
  dirtpath: { id: "dirtpath", label: "Dirt path", kind: "layer", band: true, size: 260, density: 0, colors: ["#a87a4f", "#8a5f3a", "#6f4a2c", "#a8a49c", "#4f3a2a", "#5f9a3e"], motion: null, depth: 1, build: dirtPath },
  bricks: { id: "bricks", label: "Brick path", kind: "layer", band: true, size: 240, density: 0, colors: ["#b05a3a", "#c87050", "#8f4428", "#5a3e30", "#8a7a6a"], motion: null, depth: 1, build: brickPath },
  pine: { id: "pine", label: "Pine", kind: "item", size: 260, density: 0.25, colors: ["#1b4636", "#2c6a45", "#58a35f", "#5a3a26", "#8a6040"], motion: sway(0.5, 0.6, 0.3), build: pine },
  roundtree: { id: "roundtree", label: "Round tree", kind: "item", size: 250, density: 0.2, colors: ["#2b5c33", "#3f8243", "#77bb58", "#5a3a26", "#8a6040"], motion: sway(0.5, 0.5, 0.5), build: roundtree },
  bush: { id: "bush", label: "Bush", kind: "item", size: 80, density: 0.35, colors: ["#2a5a31", "#3f7d3c", "#6eab4f", "#e8506a"], motion: sway(0.35, 0.7, 0.6), build: bush },
  cactus: { id: "cactus", label: "Cactus", kind: "item", size: 170, density: 0.15, colors: ["#2f6b3f", "#4c9150", "#8ccc74"], motion: null, build: cactus },
  rock: { id: "rock", label: "Rock", kind: "item", size: 80, density: 0.12, colors: ["#4b525e", "#737b88", "#a8b0bc", "#5f8a4a"], motion: null, flip: true, build: rock },
  grass: { id: "grass", label: "Grass", kind: "item", size: 42, density: 3, colors: ["#2b6531", "#53a045", "#97d46e"], motion: sway(0.9, 0.3, 0.8), flip: true, build: grass },
  flowers: { id: "flowers", label: "Flowers", kind: "item", size: 52, density: 1, colors: ["#2b6531", "#4f9a44", "#ffd24a", "#ff6f91", "#ffffff", "#9b7bff", "#ff9a3c"], motion: sway(0.8, 0.35, 0.7), flip: true, build: flowers },
  cloud: { id: "cloud", label: "Cloud", kind: "item", size: 90, density: 0.04, colors: ["#b8c7e4", "#e6eef9", "#ffffff"], motion: { type: "drift", speed: 14 }, flat: true, build: cloud },
  stars: { id: "stars", label: "Stars", kind: "item", size: 7, density: 2.5, colors: ["#ffffff", "#fff2c4"], motion: { type: "twinkle", amount: 0.6, speed: 0.4 }, flat: true, depth: 0, flip: true, build: stars },
  moon: { id: "moon", label: "Moon / sun", kind: "item", size: 120, density: 0.01, colors: ["#fffbea", "#e3d8b6", "#ffeeb0"], motion: null, flat: true, depth: 0.04, build: moon },
  sky: { id: "sky", label: "Sky", kind: "layer", size: 1080, density: 0, colors: ["#2f6fd0", "#78b0ea", "#d4ebf8", "#fff1c9"], motion: null, depth: 0, chunk: { w: 1.4, s: 0.3, density: 0.02 }, build: sky },
  mountains: { id: "mountains", label: "Mountains", kind: "layer", size: 420, density: 0, colors: ["#4f6190", "#7d8fbf", "#c6d3ec", "#f6f9ff", "#b4c3e6"], motion: null, chunk: { w: 1.7, s: 0.6, density: 0.03 }, build: mountains },
  hills: { id: "hills", label: "Hills", kind: "layer", size: 260, density: 0, colors: ["#3b7a43", "#5d9e50", "#8cc86a", "#b4d0ea"], motion: null, chunk: { w: 2.2, s: 0.6, density: 0.03 }, build: hills },
  water: { id: "water", label: "Water / lake", kind: "layer", size: 200, density: 0, colors: ["#8cc0e6", "#2f5f9e", "#f2f8ff", "#e8f4ff"], motion: null, chunk: { w: 2.6, s: 0.9, density: 0.02 }, build: water },
  building: { id: "building", label: "Building", kind: "item", size: 320, density: 0.05, colors: ["#f1d9b5", "#8f6c8e", "#b4433b", "#7fb3d9", "#ffffff", "#7a4a3a", "#ffd36a", "#4a3f5c", "#f3c6a8", "#a8d5c9", "#d9b8e8", "#e8a08a", "#f6e3a1"], motion: null, build: building },
  skyline: { id: "skyline", label: "Skyline", kind: "layer", size: 420, density: 0, colors: ["#7f8fb8", "#a3b2d4", "#c6d6ee", "#ffd36a"], motion: null, chunk: { w: 1.4, s: 0.6, density: 0.03 }, build: skyline },
  lamp: { id: "lamp", label: "Street lamp", kind: "item", size: 170, density: 0.03, colors: ["#2c2a3a", "#4a4760", "#ffe6a0", "#ffd27a"], motion: null, build: lamp },
  bench: { id: "bench", label: "Bench", kind: "item", size: 60, density: 0.05, colors: ["#b5653a", "#7a3c22", "#2c2a3a"], motion: null, build: bench },
  fence: { id: "fence", label: "Fence", kind: "item", size: 70, density: 0.3, colors: ["#25233a", "#f4efe6"], motion: null, even: true, build: fence },
  tent: { id: "tent", label: "Tent", kind: "item", size: 150, density: 0.02, colors: ["#f0a35e", "#c46f3c", "#3a2a3a", "#ffd27a", "#d8c8a8"], motion: null, build: tent },
  fire: { id: "fire", label: "Fire", kind: "item", size: 90, density: 0.02, colors: ["#e8401c", "#ff9a2e", "#ffd25a", "#fff6c8", "#7a4a2a", "#3a2214", "#8a8f99", "#4b505a"], motion: null, flat: false, build: fire },
};
export const ASSET_LIST = Object.values(ASSETS);
export { clamp };
