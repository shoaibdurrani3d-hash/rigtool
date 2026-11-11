// Draws a face layer: placed freely in the scene or on a character's head.
import { applyLook, boxOfPaths, drawSwapShape, swapsFor } from "../engine/faceSwap";
import type { Projector } from "../engine/camera";
import type { Animated, FaceExtra, FaceLayer, Project } from "../engine/types";
import { tracePath, type VPath } from "../vector/geom";
import { paintStyle } from "../vector/stroke";
import { paintAt } from "../vector/animate";
import { faceLib, type Group } from "./lib";
import { anchors, curvedPath, curve, featureGeo, headXform, overlayAt, PUPIL_R, SLOTS, slotXform, staticXform, turnPieces, tv, warpX, type FamGeo } from "./face";
import { CENTRE, EPOS } from "./packdata";
import { drawMark, MARKS } from "./marks";
import { drawColorEvents } from "./colors";

export interface FacePlace { x: number; y: number; s: number; rot: number; depth: number; turn?: number }   // turn: extra degrees from the character + camera
// where the face sits on screen (pack units -> px)
export function facePlace(F: FaceLayer, p: Project, t: number, cam: Projector, headOf: (l: Animated) => { x: number; y: number; r: number; rot: number; depth: number } | null): FacePlace | null {
  if (F.attach) {
    const host = p.layers.find((l) => l.id === F.attach!.layer) as Animated | undefined;
    const h = host && (host.kind === "character" || host.kind === "rig") ? headOf(host) : null;
    if (h) return { x: h.x, y: h.y, s: (h.r / 80) * F.scale, rot: h.rot, depth: h.depth - 0.01 };
  }
  const c = cam.project([F.x, F.y, F.z]);
  return c ? { x: c.x, y: c.y, s: c.s * F.scale, rot: 0, depth: c.depth } : null;
}

const fillOf = (F: FaceLayer, type: string, role: string, def: string | null) => F.colors[type + ":" + role + ":fill"] ?? def;
const strokeOf = (F: FaceLayer, type: string, role: string, def: string | null) => F.colors[type + ":" + role + ":stroke"] ?? def;
function pathOf(ctx: CanvasRenderingContext2D, paths: VPath[]) { ctx.beginPath(); for (const q of paths) tracePath(ctx, q); }
function paintParts(ctx: CanvasRenderingContext2D, F: FaceLayer, type: string, g: Group, warp?: (x: number) => number) {
  for (const part of g.parts) {
    const paths = warp ? part.contours.map((c) => ({ closed: c.closed, nodes: c.nodes.map((n) => { const x = warp(n.x); return { ...n, x, ix: warp(n.x + n.ix) - x, ox: warp(n.x + n.ox) - x }; }) })) : part.contours;
    pathOf(ctx, paths);
    const fl = fillOf(F, type, part.role, part.fill), st = strokeOf(F, type, part.role, part.stroke);
    if (fl) { ctx.fillStyle = fl; ctx.fill("nonzero"); }
    if (st && part.sw > 0) { ctx.strokeStyle = st; ctx.lineWidth = part.sw; ctx.stroke(); }
  }
}
function drawFam(ctx: CanvasRenderingContext2D, F: FaceLayer, type: string, g: FamGeo, c: VPath, doFill = true, doStroke = true) {
  if (g.used <= 0.001) return;
  pathOf(ctx, [c]);
  const fl = fillOf(F, type, g.def.role, g.fill), st = strokeOf(F, type, g.def.role, g.stroke);
  if (doFill && fl && c.closed) { ctx.fillStyle = fl; ctx.fill(); }
  if (doStroke && st && g.sw > 0.05) { ctx.strokeStyle = st; ctx.lineWidth = g.sw; ctx.stroke(); }
}
const shift = (c: VPath, dx: number, dy: number, sx = 1, sy = 1, cx = 0, cy = 0): VPath => ({ closed: c.closed, nodes: c.nodes.map((n) => ({ ...n, x: cx + (n.x - cx) * sx + dx, y: cy + (n.y - cy) * sy + dy, ix: n.ix * sx, iy: n.iy * sy, ox: n.ox * sx, oy: n.oy * sy })) });

export const wrap180 = (a: number) => ((((a + 180) % 360) + 360) % 360) - 180;
// the face's turn all the way round: features slide to the side, then fade out on the back of the head
export function faceTurn(F: FaceLayer, t: number, extra = 0): { F: FaceLayer; op: number } {
  const raw = tv(F, "turn", t) + extra, w = wrap180(raw);
  const op = Math.max(0, Math.min(1, (Math.cos((w * Math.PI) / 180) + 0.12) / 0.3));
  if (!extra && Math.abs(raw) <= 90) return { F, op: 1 };
  return { F: { ...F, tracks: { ...F.tracks, turn: [{ t: 0, v: Math.max(-90, Math.min(90, w)) }] } }, op };
}
// screen points of the face parts (for objects attached to an eye / the mouth...)
export function faceAnchors(F0: FaceLayer, t: number, place: FacePlace): Record<string, [number, number]> {
  const { F } = faceTurn(F0, t, place.turn || 0);
  const ov = overlayAt(F, t), hx = headXform(F, t, ov);
  const a = place.rot + (hx.rot * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  const map = (x: number, y: number): [number, number] => { const u = (x - CENTRE[0] + hx.dx) * place.s * hx.sx, v = (y - CENTRE[1] + hx.dy) * place.s * hx.sy; return [place.x + u * c - v * s, place.y + u * s + v * c]; };
  const out: Record<string, [number, number]> = { centre: map(CENTRE[0], CENTRE[1]) };
  for (const sl of SLOTS) { const xf = slotXform(F, sl, t, ov); out[sl] = map(xf.x, xf.y); }
  const m = out.mouth, eL = out.eyeL, eR = out.eyeR;
  out.nose = [(eL[0] + eR[0]) / 2 * 0.5 + m[0] * 0.5, (eL[1] + eR[1]) / 2 * 0.5 + m[1] * 0.5];
  return out;
}
export function drawFace(ctx: CanvasRenderingContext2D, F0: FaceLayer, p: Project, t: number, place: FacePlace, base: DOMMatrix) {
  const { F, op: featOp } = faceTurn(F0, t, place.turn || 0);
  const swaps = swapsFor(p, F0.id, t);
  const L = faceLib(), ch = L.chars[F.char], fps = p.fps;
  const ov = overlayAt(F, t), hx = headXform(F, t, ov), th = Math.max(-90, Math.min(90, tv(F, "turn", t)));
  ctx.save();
  ctx.setTransform(base);
  ctx.translate(place.x, place.y);
  ctx.rotate(place.rot + (hx.rot * Math.PI) / 180);
  ctx.scale(place.s * hx.sx, place.s * hx.sy);
  ctx.translate(-CENTRE[0] + hx.dx, -CENTRE[1] + hx.dy);
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  const slot = (name: string) => ch?.slots[name];
  const stat = (name: string) => {
    const g = slot(name);
    if (!g) return;
    const x = staticXform(F, name, t);
    ctx.save();
    if (x.warp) paintParts(ctx, F, name, g, (xx) => warpX(xx, x.warp!, th));
    else { ctx.translate(CENTRE[0] + x.dx, 0); ctx.scale(x.sx, 1); ctx.translate(-CENTRE[0], 0); paintParts(ctx, F, name, g); }
    ctx.restore();
  };
  const tp = turnPieces(F, t);
  const skinPart = slot("head")?.parts.find((q) => q.fill);
  const skinCol = skinPart?.fill || "#f4eddd";
  const ear = (front: boolean) => {
    for (const e of tp.ears.filter((q) => q.front === front)) {
      if (e.op <= 0.01) continue;
      ctx.save(); ctx.globalAlpha *= e.op; ctx.translate(e.x, CENTRE[1]); ctx.scale(e.sx, 1);
      ctx.beginPath(); ctx.ellipse(0, 8, 9, 15, 0, 0, Math.PI * 2);
      ctx.fillStyle = skinCol; ctx.fill(); ctx.strokeStyle = "#1a1a1a"; ctx.lineWidth = 5; ctx.stroke();
      ctx.restore();
    }
  };
  stat("hairBack");
  ear(false);
  // head with the (animated) skin paint + colour events
  const head = slot("head");
  if (head) {
    for (const part of head.parts) {
      pathOf(ctx, part.contours);
      if (part === skinPart) {
        const paint = paintAt(F.skin || { type: "solid", color: F.colors["head:skin:fill"] ?? skinCol }, F.skinKeys, t);
        const bb = bboxOf(part.contours);
        ctx.fillStyle = paintStyle(ctx, paint, bb); ctx.fill();
        drawColorEvents(ctx, F, t, part.contours, bb);
        drawShades(ctx, F, t, part.contours, bb);
        pathOf(ctx, part.contours);
      } else if (part.fill) { ctx.fillStyle = fillOf(F, "head", part.role, part.fill)!; ctx.fill(); }
      if (part.stroke && part.sw) { ctx.strokeStyle = strokeOf(F, "head", part.role, part.stroke)!; ctx.lineWidth = part.sw; ctx.stroke(); }
    }
  }
  else if (F.skin || F.skinKeys?.length || F.colors["head:skin:fill"] || F.colorEvents?.length) {
    // a face on a character's own head (no head drawing): the skin colour goes on that head
    const r = 80 / Math.max(0.05, (F.scale || 1) * Math.max(Math.abs(hx.sx), 0.05)) - 3, cc: VPath = { closed: true, nodes: [[0, -1], [1, 0], [0, 1], [-1, 0]].map(([a, b]) => ({ x: CENTRE[0] + a * r, y: CENTRE[1] + b * r, ix: b * r * 0.5523, iy: -a * r * 0.5523, ox: -b * r * 0.5523, oy: a * r * 0.5523 })) };
    const bb = bboxOf([cc]);
    pathOf(ctx, [cc]);
    if (F.skin || F.skinKeys?.length || F.colors["head:skin:fill"]) { ctx.fillStyle = paintStyle(ctx, paintAt(F.skin || { type: "solid", color: F.colors["head:skin:fill"]! }, F.skinKeys, t), bb); ctx.fill(); }
    drawColorEvents(ctx, F, t, [cc], bb);
    drawShades(ctx, F, t, [cc], bb);
  }
  const alpha0 = ctx.globalAlpha;
  ctx.globalAlpha = alpha0 * featOp;
  ear(true);
  stat("beard");
  // features
  for (const s of SLOTS) {
    if (s === "mouth") {
      // nose sits above the mouth
      if (tp.noseOp > 0.01) {
        ctx.save(); ctx.globalAlpha *= tp.noseOp;
        ctx.beginPath(); tp.noseFill.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); ctx.closePath(); ctx.fillStyle = skinCol; ctx.fill();
        ctx.beginPath(); tp.nose.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); ctx.strokeStyle = "#1a1a1a"; ctx.lineWidth = 4; ctx.stroke();
        ctx.restore();
      }
    }
    const type = s.startsWith("eye") ? "eye" : s.startsWith("brow") ? "brow" : "mouth";
    const geo = featureGeo(F, s, t, fps, ov), xf = slotXform(F, s, t, ov);
    if (xf.op <= 0.01) continue;
    ctx.save();
    ctx.globalAlpha *= xf.op;
    ctx.translate(xf.x, xf.y); ctx.rotate((xf.rot * Math.PI) / 180); ctx.scale(xf.sx, xf.sy);
    // a shape used as this part (8.1): fitted to the part at rest, stretched as the part changes
    const W = swaps?.[s];
    const curB = W ? boxOfPaths(geo.filter((g) => g.used > 0.01).map((g) => g.c)) : null;
    if (W && curB) { ctx.save(); applyLook(ctx, curB, W.orig); }
    if (type === "brow" && F.opts.browThick) ctx.lineWidth = 1;
    if (type === "eye") {
      const white = geo.find((g) => g.def.key === "white#0c");
      const px = (tv(F, "pupilX", t) + ov.pupil[0]) * PUPIL_R * (s === "eyeR" ? -1 : 1), py = (tv(F, "pupilY", t) + ov.pupil[1]) * PUPIL_R;
      const psx = tv(F, "pupilSX", t, 100) / 100, psy = tv(F, "pupilSY", t, 100) / 100;
      for (const g of geo) {
        const inner = g.def.role === "pupil" || g.def.role === "shine";
        if (inner && white && white.used > 0.01) {
          ctx.save(); pathOf(ctx, [white.c]); ctx.clip();
          drawFam(ctx, F, type, g, shift(g.c, px, py, psx, psy));
          ctx.restore();
        } else if (g === white) drawFam(ctx, F, type, g, g.c, true, false);
        else drawFam(ctx, F, type, g, g.c);
      }
      if (white) drawFam(ctx, F, type, white, white.c, false, true);
    } else if (type === "mouth") {
      const amt = tv(F, "mouthCurve", t);
      let hw = 30;
      const line = geo.find((g) => g.def.key === "line#0o");
      if (line && line.used > 0.01) { const b = bboxOf([line.c]); hw = Math.max(8, (b.x1 - b.x0) / 2); }
      const inner = geo.find((g) => g.def.key === "inner#0c");
      for (const g of geo) {
        const c = curvedPath(g.c, amt, hw);
        if ((g.def.role === "teeth" || g.def.role === "tongue") && inner && inner.used > 0.01) {
          ctx.save(); pathOf(ctx, [curvedPath(inner.c, amt, hw)]); ctx.clip(); drawFam(ctx, F, type, g, c); ctx.restore();
        } else drawFam(ctx, F, type, g, c);
      }
    } else {
      const k = F.opts.browThick ? 1 / Math.max(0.2, tv(F, "browSize", t, 100) / 100) : 1;
      for (const g of geo) drawFam(ctx, F, type, { ...g, sw: g.sw * k }, g.c);
    }
    if (W && curB) {
      ctx.restore();
      const restB = boxOfPaths(featureGeo({ ...F, feat: { ...F.feat, [s]: [] } }, s, t, fps, ov).filter((g) => g.used > 0.01).map((g) => g.c)) || curB;
      drawSwapShape(ctx, W, restB, curB, false, t);
    }
    ctx.restore();
  }
  stat("mustache");
  stat("glasses");
  ctx.globalAlpha = alpha0;                                  // hair and hats stay seen from behind
  stat("hairFront");
  stat("hat");
  ctx.globalAlpha = alpha0 * featOp;
  for (const e of F.extras) drawExtra(ctx, F, e, t, fps);   // marks sit over hair and hats
  ctx.restore();
}
function bboxOf(paths: VPath[]) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const q of paths) for (const n of q.nodes) { x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y); x1 = Math.max(x1, n.x); y1 = Math.max(y1, n.y); }
  return { x0, y0, x1, y1 };
}

// ------------------------------------------------------------ extras
// pop in / out and built-in motions
export function extraMotion(e: FaceExtra, t: number): { k: number; dx: number; dy: number; rot: number; op: number } | null {
  if (t < e.t0 || t > e.t1) return null;
  const a = t - e.t0, b = e.t1 - t, pin = Math.min(1, a / 0.22), pout = Math.min(1, b / 0.15);
  let k = curve(0, 25, 1, pin) * Math.max(0, pout), dx = 0, dy = 0, rot = 0, op = 1;
  const m = e.motion || "none", w = 2 * Math.PI;
  if (m === "pulse") k *= 1 + 0.12 * Math.sin(w * 2 * a);
  else if (m === "float") dy = -6 * Math.sin(w * 0.8 * a) - a * 4;
  else if (m === "shake") { dx = 3 * Math.sin(w * 9 * a); rot = 4 * Math.sin(w * 7 * a); }
  else if (m === "spin") rot = a * 220;
  else if (m === "wobble") rot = 10 * Math.sin(w * 1.6 * a);
  else if (m === "drip") { dy = (a * 30) % 40; op = 1 - ((a * 30) % 40) / 40; }
  else if (m === "throb") k *= 1 + 0.2 * Math.max(0, Math.sin(w * 2.5 * a));
  else if (m === "bounce") dy = -Math.abs(Math.sin(w * 1.5 * a)) * 8;
  else if (m === "flicker") op = 0.55 + 0.45 * Math.abs(Math.sin(w * 6 * a) * Math.sin(w * 2.3 * a + 1));
  return { k, dx, dy, rot, op };
}
// anime "shadow over the eyes": a soft gradient on the skin from the top of the
// head down past the eyes (drawn under the features, clipped to the head)
function drawShades(ctx: CanvasRenderingContext2D, F: FaceLayer, t: number, head: VPath[], bb: { x0: number; y0: number; x1: number; y1: number }) {
  for (const e of F.extras) {
    if (e.kind !== "mark" || e.name !== "shade_top") continue;
    const mo = extraMotion(e, t);
    if (!mo || mo.op <= 0.01) continue;
    const y1 = CENTRE[1] + (MARKS.shade_top.anchor(anchors(F))[1] + 26 + e.y) * e.scale;
    const col = e.color || MARKS.shade_top.color;
    ctx.save();
    pathOf(ctx, head); ctx.clip();
    ctx.globalAlpha *= mo.op * Math.min(1, mo.k);
    const g = ctx.createLinearGradient(0, bb.y0, 0, y1);
    g.addColorStop(0, col); g.addColorStop(0.55, col + "dd"); g.addColorStop(1, col + "00");
    ctx.fillStyle = g; ctx.globalCompositeOperation = "multiply";
    ctx.fillRect(bb.x0 - 2, bb.y0 - 2, bb.x1 - bb.x0 + 4, y1 - bb.y0 + 2);
    ctx.restore();
  }
}
function drawExtra(ctx: CanvasRenderingContext2D, F: FaceLayer, e: FaceExtra, t: number, fps: number) {
  if (e.kind === "mark" && e.name === "shade_top") return;
  const mo = extraMotion(e, t);
  if (!mo || mo.k <= 0.001) return;
  void fps;
  const anchor = e.kind === "pack" ? ((EPOS as Record<string, [number, number]>)[e.name] || [0, 0]) : (MARKS[e.name]?.anchor(anchors(F)) || [0, 0]);
  // ride the head's surface when it turns: slide around the sphere, narrow at the
  // edge and fade out on the far side (marks off the head just slide)
  let x = anchor[0] + e.x, sx = 1, fade = 1;
  const th = Math.max(-90, Math.min(90, tv(F, "turn", t)));
  if (th) {
    const R = 96, a = (th * Math.PI) / 180;
    if (Math.abs(x) < R) {
      const p0 = Math.asin(x / R), c1 = Math.cos(p0 + a);
      x = R * Math.sin(p0 + a);
      sx = Math.max(0.15, c1 / Math.max(0.2, Math.cos(p0)));
      fade = Math.max(0, Math.min(1, c1 / 0.25));
    } else x += R * Math.sin(a) * 0.6;
  }
  if (fade <= 0.01) return;
  ctx.save();
  ctx.translate(CENTRE[0] + x + mo.dx, CENTRE[1] + anchor[1] + e.y + mo.dy);
  ctx.scale(sx, 1);
  ctx.rotate(((e.rot + mo.rot) * Math.PI) / 180);
  ctx.scale(e.scale * mo.k * (e.mirror ? -1 : 1), e.scale * mo.k);
  ctx.globalAlpha *= mo.op * fade;
  if (e.kind === "pack") {
    const v = faceLib().types.extra.variants[e.name];
    if (v) for (const [key, look] of Object.entries(v.fam)) {
      void key;
      pathOf(ctx, [look.c]);
      const fl = e.color && look.fill && look.fill.toLowerCase() !== "#ffffff" && look.fill.toLowerCase() !== "#1a1a1a" ? e.color : look.fill;
      if (fl && look.c.closed) { ctx.fillStyle = fl; ctx.fill(); }
      if (look.stroke && look.sw > 0) { ctx.strokeStyle = look.stroke; ctx.lineWidth = look.sw; ctx.stroke(); }
    }
  } else drawMark(ctx, e.name, e.style || "flat", e.color);
  ctx.restore();
}
