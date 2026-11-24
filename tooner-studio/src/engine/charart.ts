// Character art beyond the skeleton: per-part Illustrator strokes, hands
// (gestures), shoes and the morphing torso. Shared shapes come from the
// StickRig rig (SR.HAND_GEO / SR.FOOT_GEO).
import { SR } from "../core/sr";
import { drawShapeDef, footGeo, handGeo, shapeFor, type ShapeSet } from "./handshapes";
import { node, smoothThrough, type P2, type VPath } from "../vector/geom";
import { drawStroke, newStroke, type StrokeStyle } from "../vector/stroke";
import type { Projected } from "./camera";
import type { CharacterLook, PartName } from "./types";

export const PARTS: PartName[] = ["arms", "legs", "body", "head"];
export function partStrokes(look: CharacterLook): Record<PartName, StrokeStyle[]> {
  if (look.parts) return look.parts;
  const s = () => [newStroke(look.lineColor, look.lineWidth)];
  return { arms: s(), legs: s(), body: s(), head: s() };
}

// screen-space limb path through joints (rubber hose bends the middle joint)
export function limbVPath(pts: Projected[], hose: number, toe?: Projected | null): VPath {
  const [A, B, E] = pts;
  const nodes = [node(A.x, A.y)];
  if (hose > 0) {
    const tx = (E.x - A.x) * 0.3 * hose, ty = (E.y - A.y) * 0.3 * hose;
    nodes.push(node(B.x, B.y, -tx, -ty, tx, ty, true));
  } else nodes.push(node(B.x, B.y));
  nodes.push(node(E.x, E.y));
  if (toe) nodes.push(node(toe.x, toe.y));
  return { closed: false, nodes };
}

export function drawPart(ctx: CanvasRenderingContext2D, paths: VPath[], strokes: StrokeStyle[], scale: number) {
  for (const st of strokes) drawStroke(ctx, paths, st, { scale });
}

// ---------------------------------------------------------------- hands --
export function drawHand(ctx: CanvasRenderingContext2D, look: CharacterLook, elbow: Projected, hand: Projected, unit: number, gesture: number, mirror: boolean, lw: number, set?: ShapeSet, img?: (src: string) => HTMLImageElement | null) {
  if (set) {
    const sh = shapeFor(set, gesture);
    if (!sh) return;
    let dx = hand.x - elbow.x, dy = hand.y - elbow.y; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
    drawShapeDef(ctx, sh, hand, [hand.x + dx * unit * 1.1, hand.y + dy * unit * 1.1], mirror, set.adj, img);
    return;
  }
  const style = look.handStyle || 0;
  if (!style) return;
  const ang = Math.atan2(hand.y - elbow.y, hand.x - elbow.x) - Math.PI / 2;
  ctx.save();
  ctx.translate(hand.x, hand.y); ctx.rotate(ang); ctx.scale(mirror ? -unit : unit, unit);
  const line = lw / unit;
  const ink = look.lineColor, fill = style >= 3 ? look.lineColor : (look.handFill || "#ffffff");
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  if (style === 1) {
    ctx.fillStyle = ink; ctx.beginPath(); ctx.arc(0, 0.2, 0.375, 0, Math.PI * 2); ctx.fill();
    ctx.restore(); return;
  }
  const G = handGeo(gesture);
  const fw = 0.2;
  const fingers = () => { ctx.beginPath(); for (const f of G.fingers) { ctx.moveTo(f[0][0], f[0][1]); for (let i = 1; i < f.length; i++) ctx.lineTo(f[i][0], f[i][1]); } };
  ctx.strokeStyle = ink; ctx.lineWidth = fw + line * 2; fingers(); ctx.stroke();
  ctx.strokeStyle = fill; ctx.lineWidth = fw; fingers(); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(G.palm[1][0], G.palm[1][1], G.palm[0][0] / 2, G.palm[0][1] / 2, 0, 0, Math.PI * 2);
  ctx.fillStyle = fill; ctx.fill(); ctx.strokeStyle = ink; ctx.lineWidth = line; ctx.stroke();
  if (G.creases && style === 2) {
    ctx.lineWidth = line * 0.5; ctx.beginPath();
    for (const c of G.creases) { ctx.moveTo(c[0][0], c[0][1]); ctx.lineTo(c[1][0], c[1][1]); }
    ctx.stroke();
  }
  ctx.restore();
}

// ---------------------------------------------------------------- feet ---
export function drawFoot(ctx: CanvasRenderingContext2D, look: CharacterLook, ankle: Projected, toe: Projected, unit: number, lw: number, set?: ShapeSet, img?: (src: string) => HTMLImageElement | null) {
  const style = look.footStyle || 0;
  let dx = toe.x - ankle.x, dy = toe.y - ankle.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-3) { dx = 1; dy = 0; } else { dx /= len; dy /= len; }
  if (set) {
    const sh = shapeFor(set, style);
    if (sh) drawShapeDef(ctx, sh, ankle, [ankle.x + dx * Math.max(len, unit * 0.35) / 0.6, ankle.y + dy * Math.max(len, unit * 0.35) / 0.6], dx < 0, set.adj, img);
    return;
  }
  const G = footGeo(style);
  if (!G) return;
  // local +y (sole) must point toward the ground
  let nx = -dy, ny = dx;
  if (ny < 0) { nx = -nx; ny = -ny; }
  // foreshortening: a foot pointing at the camera looks shorter
  const fore = Math.max(0.35, Math.min(1, len / (unit * 0.75)));
  ctx.save();
  ctx.transform(dx * unit * fore, dy * unit * fore, nx * unit, ny * unit, ankle.x, ankle.y);
  const line = lw / unit;
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  ctx.beginPath();
  if (G.ellipse) ctx.ellipse(G.ellipse[1][0], G.ellipse[1][1], G.ellipse[0][0] / 2, G.ellipse[0][1] / 2, 0, 0, Math.PI * 2);
  if (G.outline) {
    const sm = SR.smooth(G.outline, true, 1);
    ctx.moveTo(sm.v[0][0], sm.v[0][1]);
    for (let i = 0; i < sm.v.length; i++) {
      const a = sm.v[i], b = sm.v[(i + 1) % sm.v.length], ao = sm.o[i], bi = sm.i[(i + 1) % sm.v.length];
      ctx.bezierCurveTo(a[0] + ao[0], a[1] + ao[1], b[0] + bi[0], b[1] + bi[1], b[0], b[1]);
    }
    ctx.closePath();
  }
  ctx.fillStyle = G.skin ? (look.headFill || "#fff") : (look.shoeColor || look.lineColor);
  ctx.fill(); ctx.strokeStyle = look.lineColor; ctx.lineWidth = line; ctx.stroke();
  if (G.lines) {
    ctx.strokeStyle = look.headFill || "#fff"; ctx.lineWidth = line * 0.5; ctx.beginPath();
    for (const l of G.lines) { ctx.moveTo(l[0][0], l[0][1]); ctx.lineTo(l[1][0], l[1][1]); }
    ctx.stroke();
  }
  ctx.restore();
}

// ---------------------------------------------------------------- torso --
const PR = [[0, 0, 0, 0, 0, 0, 0, 0, 0], [0.17, 0.25, 0.3, 0.32, 0.33, 0.32, 0.3, 0.25, 0.17], [0.25, 0.27, 0.27, 0.27, 0.27, 0.27, 0.27, 0.27, 0.25], [0.16, 0.18, 0.2, 0.24, 0.29, 0.34, 0.38, 0.4, 0.34]];
const CAP = [[0, 0], [0.85, 0.7], [0.12, 0.12], [0.5, 0.45]];
export function torsoPath(hip: Projected, chest: Projected, style: number, widthMul = 1): VPath | null {
  const bs = Math.max(0, Math.min(3, style));
  if (bs < 0.02) return null;
  const i0 = Math.min(2, Math.floor(bs)), fr = bs - i0;
  const dx = chest.x - hip.x, dy = chest.y - hip.y, S = Math.hypot(dx, dy) || 1, tx = dx / S, ty = dy / S, nx = -ty, ny = tx;
  const w = (k: number) => (PR[i0][k] + (PR[i0 + 1][k] - PR[i0][k]) * fr) * S * widthMul;
  const lf: P2[] = [], rt: P2[] = [];
  for (let k = 0; k < 9; k++) {
    const t = k / 8, px = hip.x + dx * t, py = hip.y + dy * t;
    lf.push([px + nx * w(k), py + ny * w(k)]); rt.push([px - nx * w(k), py - ny * w(k)]);
  }
  const cb = CAP[i0][0] + (CAP[i0 + 1][0] - CAP[i0][0]) * fr, ct = CAP[i0][1] + (CAP[i0 + 1][1] - CAP[i0][1]) * fr;
  const bot: P2 = [hip.x - tx * w(0) * cb, hip.y - ty * w(0) * cb], top: P2 = [chest.x + tx * w(8) * ct, chest.y + ty * w(8) * ct];
  const pts = [bot, ...lf, top, ...rt.reverse()];
  return smoothThrough(pts, true);
}
