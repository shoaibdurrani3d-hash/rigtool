// Draws a project frame to a 2D canvas through the 3D camera.
import { SR } from "../core/sr";
import { ambientAt, pathProgress, type Ambient } from "./ambient";
import { parallaxFor, parallaxRect } from "./parallax";
import { cameraStateAt, camScene, dot, makeProjector, type Projected, type Projector, type V3 } from "./camera";
import { evalKeys } from "./keys";
import { frontWeight, solve3D, type Skeleton3D } from "./skeleton3d";
import { isPosed, lifeTorsoScale, poseAt, travelAt } from "./timeline";
import { faceWobbleAt, hostHeadWobble } from "./wobble";
import type { Animated, CharacterLayer, FaceKitLayer, ImageLayer, Key, Project, RigLayer, RigPart, ShapeLayer, SkBone } from "./types";
import { hiddenByGroup } from "./groups";
import { bleedPaths, frameInLayer, lookRuns, shapeAt } from "./vectorLayers";
import { litGroupOf, litMembers, shapeLightAnchor, shapeLightRole, shapeLighting } from "./vectorLight";
import { swapsFor } from "./faceSwap";
import { drawTransition, transitionAt } from "./transitions";
import { drawCaptions } from "./captions";
import { buffer, canLight, castShadow, drawLightGlows, lightBuffer, lightRigAt, resetBuffers, tintScene, type LightRig, type LitAnchor } from "./lighting";
import { partFacing } from "./facing";
import { boneFrames, boneWarp, applyM2, proj, app3, type Ch3, type M2, type F3 } from "./bone3d";
import { depthOrder, drawProjected, itemBox, runBox, runTexture, type CardInfo } from "./cards3d";
import { contourOf, drawVolume, volumeNewFrame, volumeSupported, volumeTexture, type VLayer, type VPartIn } from "./volume3d";
import { affApply, affMul, affScale, asView, bendMapper, chooseView, groundOf, mapPathFn, poseRig, restAffine, rigMetrics, rigSkeleton, subdivide, viewAngle, type Aff, type PosedPart } from "../rig/rigpose";
import { boneMap, canonName, chainCurve, chainFrom, fk, lifeDrive } from "../rig/skeleton";
import { itemPoints } from "../rig/bones";
import { drawShapeDef, shapeFor } from "./handshapes";
import { trackAt } from "./tracks";
import { faceMod, loadFace } from "../face/loader";
import { FACE_PARTS, KIT_PLACE, toComp } from "./kitPlace";
import { apply3D, has3D, PREMADE_NAMES } from "./pose3d";
import { activeAttach, drawProp, propFrame, propWorld } from "./props";
import type { Appearance } from "../vector/stroke";
import type { PartItem } from "../rig/svg";
import { appearanceAt, bulgeGain, bulgeWidths, itemAt, paintAt } from "../vector/animate";
import { autoFlexAmount, bendAngle, bendSide, flexWarp, flexWidths, morphItems } from "../vector/muscle";
import type { StrokeStyle } from "../vector/stroke";
import { drawFoot, drawHand, drawPart, limbVPath, partStrokes, torsoPath } from "./charart";
import { drawAppearance, paintStyle } from "../vector/stroke";
import { ellipsePath, flatten, liveCorners, mapPath, pointAt, type Flat, type VPath } from "../vector/geom";

export interface RenderOpts { gpu?: boolean; cam?: Projector; noCast?: boolean; noLights?: boolean; camT?: number; noCaptions?: boolean; noTransition?: boolean; selection?: string | null; guides?: boolean; transparent?: boolean; rigEdit?: string | null; shapeEdit?: { part: string; key: string } | null }
export interface CharHit { id: string; head: Projected; joints: Record<string, Projected>; ground: Projected | null; shape?: VPath[]; kind?: "character" | "shape" | "image" | "rig"; box?: [number, number, number, number] }

const imgCache = new Map<string, HTMLImageElement>();
export function getImage(src: string): HTMLImageElement | null {
  if (typeof Image === "undefined") return null;
  let im = imgCache.get(src);
  if (!im) { im = new Image(); im.src = src; imgCache.set(src, im); }
  return im.complete && im.naturalWidth ? im : null;
}
// 3D models (three.js) load only when a project has one
let MM: typeof import("./models") | null = null, mmPending: Promise<void> | null = null;
let ST: typeof import("./stage") | null = null;
const modelWaiters = new Set<() => void>();
export function onModelsReady(f: () => void) { modelWaiters.add(f); return () => { modelWaiters.delete(f); }; }
// the editor draws 3D sets lighter while something is being dragged or played (exports: always full)
let modelQ = 1;
export function setModelQuality(q: number) { modelQ = q; MM?.setQuality(q); }
function modelsMod(): Promise<void> { if (!mmPending) mmPending = Promise.all([import("./models"), import("./stage")]).then(([m, st]) => { MM = m; ST = st; m.setQuality(modelQ); m.onModelLoaded(() => { for (const f of modelWaiters) f(); }); for (const f of modelWaiters) f(); }); return mmPending; }
export function imagesReady(p: Project): Promise<void> {
  const models = p.layers.filter((l): l is import("./types").PropLayer => l.kind === "prop" && !!l.model).map((l) => l.model!.src);
  const mp = models.length ? modelsMod().then(() => Promise.all(models.map((s) => MM!.loadModel(s)))).then(() => undefined) : Promise.resolve();
  const srcs: string[] = [];
  for (const l of p.layers) {
    if (l.kind === "image") srcs.push(l.src);
    if (l.kind === "rig") for (const pt of l.parts) for (const it of pt.items) if (it.kind === "image") srcs.push(it.src);
    if (l.kind === "prop") for (const it of l.items) if (it.kind === "image") srcs.push(it.src);
  }
  const list = srcs.map((src) => {
    getImage(src);
    const im = imgCache.get(src);
    return im && !im.complete ? new Promise<void>((r) => { im.onload = () => r(); im.onerror = () => r(); }) : Promise.resolve();
  });
  return Promise.all([...list, mp]).then(() => undefined);
}

export function charTypeOf(layer: Animated) {
  return layer.kind === "rig" ? rigMetrics(layer).P : SR.CHAR_TYPES[layer.charType];
}
export function placementOf(layer: Animated, project: Project, t: number) {
  const P = charTypeOf(layer);
  const yaw = evalKeys(layer.yaw, t, 0);
  const d = travelAt(layer, P, t) * layer.scale;
  const yr = (yaw * Math.PI) / 180;
  return {
    x: evalKeys(layer.x, t, project.width / 2) + Math.cos(yr) * d,
    y: layer.gy?.length ? evalKeys(layer.gy, t, project.groundY) : project.groundY,      // on a 3D set's terrain (11A)
    z: evalKeys(layer.z, t, 0) - Math.sin(yr) * d,
    yaw, scale: layer.scale,
    // 14I (shot packs): a rig can key its size and mirror (tracks root.scale = factor on `scale`, root.flip > 0.5 = mirrored); absent = as before
    ...(layer.kind === "rig" && layer.tracks && (layer.tracks["root.scale"]?.length || layer.tracks["root.flip"]?.length)
      ? { scale: layer.scale * evalKeys(layer.tracks["root.scale"], t, 1), flip: evalKeys(layer.tracks["root.flip"], t, 0) > 0.5 } : {})
  };
}

// one solve per character per frame: while a frame is drawn, the body, the face on
// its head and objects in its hands all share the same skeleton
let SK_FRAME: Map<CharacterLayer, Skeleton3D> | null = null;
export function skeletonAt(layer: CharacterLayer, project: Project, t: number): Skeleton3D {
  if (!SK_FRAME) return solveSkeleton(layer, project, t);
  let sk = SK_FRAME.get(layer);
  if (!sk) { sk = solveSkeleton(layer, project, t); SK_FRAME.set(layer, sk); }
  return sk;
}
function solveSkeleton(layer: CharacterLayer, project: Project, t: number): Skeleton3D {
  const P = SR.CHAR_TYPES[layer.charType];
  const pose = poseAt(layer, t);
  const sk = solve3D(pose, P, placementOf(layer, project, t), {
    headScale: layer.look.headScale, stroke: layer.look.lineWidth,
    shoulderWidth: layer.look.shoulderWidth, hipWidth: layer.look.hipWidth
  });
  // true 3D posing (open / close, twists, lengths) on top of the library pose
  const wf = frontWeight(pose);
  if (has3D(layer.tracks)) {
    const ph: V3 = [(1 - wf) * sk.forward[0] + wf * sk.left[0], 0, (1 - wf) * sk.forward[2] + wf * sk.left[2]];
    apply3D(sk.j, ph, PREMADE_NAMES, (k) => trackAt(layer, k, t), layer.scale);
  }
  // authored head turn on top of the 3D facing (side poses are authored at 60)
  (sk as Skeleton3D & { tExtra: number }).tExtra = ((sk.face.t || 0) - 60 * (1 - wf)) / 100;
  return sk;
}

function drawFace(ctx: CanvasRenderingContext2D, R: number, tn: number, f: Skeleton3D["face"], blink: boolean, color: string, lw: number) {
  const sp = 0.34 * R * (1 - Math.abs(tn) * 0.4), cx = tn * R * 0.42;
  let e = Math.max(0, Math.min(100, f.e || 0));
  if (blink) e = 100;
  ctx.fillStyle = color; ctx.strokeStyle = color;
  ctx.lineWidth = lw * 0.6; ctx.lineCap = "round"; ctx.lineJoin = "round";
  // eyes
  const eh = Math.max(0.03 * R, 0.26 * R * (1 - e / 100));
  for (const sg of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(sg * sp + cx, -0.08 * R, 0.085 * R, eh / 2, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // brows (angry / surprised / sad)
  const br = (f.br || 0) / 100, md = (f.m || 0) / 100;
  if (Math.abs(br) > 0.05 || md < -0.3) {
    const y = -0.4 * R - Math.max(0, br) * 0.12 * R, ang = Math.max(0, -br) * 0.14 * R, sad = Math.max(0, -md) * 0.1 * R;
    for (const sg of [-1, 1]) {
      const ex = sg * sp + cx;
      ctx.beginPath(); ctx.moveTo(ex + sg * 0.14 * R, y); ctx.lineTo(ex - sg * 0.14 * R, y + ang - sad); ctx.stroke();
    }
  }
  // mouth
  const o = Math.min(100, f.o || 0) / 100, mw = 0.28 * R * (1 - Math.abs(tn) * 0.3);
  if (o < 0.15) {
    const k = md * 0.3 * R, y = 0.38 * R;
    ctx.beginPath();
    ctx.moveTo(cx - mw, y - k * 0.3);
    ctx.bezierCurveTo(cx - mw + mw * 0.6, y - k * 0.3 + k, cx + mw - mw * 0.6, y - k * 0.3 + k, cx + mw, y - k * 0.3);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.ellipse(cx, 0.4 * R + md * 0.04 * R, mw * 0.65, 0.25 * R * o, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawCharacter(ctx: CanvasRenderingContext2D, layer: CharacterLayer, project: Project, t: number, cam: Projector, opts: RenderOpts, hits?: CharHit[], onHead?: () => void) {
  const sk = skeletonAt(layer, project, t);
  const J: Record<string, Projected> = {};
  for (const k of Object.keys(sk.j)) { const p = cam.project(sk.j[k]); if (!p) return; J[k] = p; }
  const look = layer.look;
  const sHip = J.hip.s;
  const unitScale = layer.scale * sHip;          // character units -> screen px
  const lw = look.lineWidth * unitScale;
  const parts = partStrokes(look);
  const P = SR.CHAR_TYPES[layer.charType];
  const handSet = look.handSet ? project.shapeSets?.find((q) => q.id === look.handSet) : undefined;
  const footSet = look.footSet ? project.shapeSets?.find((q) => q.id === look.footSet) : undefined;
  const footOn = (look.footStyle || 0) > 0 || !!footSet;
  ctx.save();
  ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.strokeStyle = look.lineColor; ctx.lineWidth = lw;
  const nearR = (J.elbowR.depth + J.kneeR.depth) <= (J.elbowL.depth + J.kneeL.depth);
  const hg = sk.hg || [0, 0];
  const handUnit = P.headR * 0.8 * unitScale, footUnit = P.foot * 1.7 * unitScale;
  const withBulge = (list: StrokeStyle[], k: string) => {
    const a = trackAt(layer, "bulge." + k, t);
    const sz = trackAt(layer, "size." + k, t);
    const at = list.map((st) => { const q = itemAt(st, t); return sz !== 1 ? { ...q, width: q.width * sz } : q; });
    return a > 0 ? at.map((st) => ({ ...st, widths: bulgeWidths(st.widths, 0.24, 0.12, a) })) : at;
  };
  const tag = (nm: string, f: () => void) => Object.assign(f, { nm });
  const arm = (s: "R" | "L") => tag("arm" + s, () => {
    // flex: one-sided bicep on the inside of the bend (keyable, or automatic from the elbow)
    const C = J.chest, E = J["elbow" + s], Hd = J["hand" + s];
    const flex = Math.min(1.5, trackAt(layer, "flex.arm" + s, t) + (layer.autoFlex ? autoFlexAmount(bendAngle(C, E, Hd)) : 0));
    let strokes = withBulge(parts.arms, "arm" + s);
    if (flex > 0) {
      const up = Math.hypot(E.x - C.x, E.y - C.y), lo = Math.hypot(Hd.x - E.x, Hd.y - E.y);
      strokes = strokes.map((st) => ({ ...st, widths: flexWidths(st.widths, flex, bendSide(C, E, Hd) > 0, up / Math.max(1e-6, up + lo)) }));
    }
    drawPart(ctx, [limbVPath([C, E, Hd], look.hose)], strokes, unitScale);
    const fixed = look.handPose ? look.handPose[s === "R" ? 0 : 1] : -1;
    drawHand(ctx, look, J["elbow" + s], J["hand" + s], handUnit, fixed >= 0 ? fixed : s === "R" ? hg[0] : hg[1], s === "L", lw, handSet, getImage);
  });
  const leg = (s: "R" | "L") => tag("leg" + s, () => {
    drawPart(ctx, [limbVPath([J.hip, J["knee" + s], J["ankle" + s]], look.hose, footOn || (look.footStyle || 0) === 6 ? null : J["toe" + s])], withBulge(parts.legs, "leg" + s), unitScale);
    if (footOn) drawFoot(ctx, look, J["ankle" + s], J["toe" + s], footUnit, lw, footSet, getImage);
  });
  const body = () => {
    drawPart(ctx, [{ closed: false, nodes: [J.hip, J.chest, J.neckTop].map((q) => ({ x: q.x, y: q.y, ix: 0, iy: 0, ox: 0, oy: 0 })) }], parts.body, unitScale);
    const tp = torsoPath(J.hip, J.chest, look.bodyStyle || 0);
    if (tp) {
      ctx.save();
      drawAppearance(ctx, [tp], { items: [{ kind: "fill", on: true, paint: paintAt(look.bodyPaint || { type: "solid", color: look.bodyFill || "#ffffff" }, look.bodyPaintKeys, t), opacity: 1, rule: "nonzero" }, ...parts.body] }, { scale: unitScale });
      ctx.restore();
    }
  };
  const head = () => {
    const H = J.headC, R = sk.headR * H.s * trackAt(layer, "scale.HEAD", t);
    const ang = Math.atan2(H.y - J.neckTop.y, H.x - J.neckTop.x) + Math.PI / 2;
    ctx.save();
    ctx.translate(H.x, H.y); ctx.rotate(ang);
    const hp = ellipsePath(0, 0, R, R);
    ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2);
    ctx.fillStyle = paintStyle(ctx, paintAt(look.headPaint || { type: "solid", color: look.headFill }, look.headPaintKeys, t), { x0: -R, y0: -R, x1: R, y1: R }); ctx.fill();
    drawPart(ctx, [hp], parts.head, unitScale);
    if (look.face && !project.layers.some((f) => (f.kind === "face" || f.kind === "facerig" || f.kind === "facekit") && f.visible && f.attach?.layer === layer.id)) {
      const toCam: V3 = [-cam.forward[0], -cam.forward[1], -cam.forward[2]];
      const facing = dot(sk.forward, toCam);
      if (facing > -0.35) {
        const side = dot(sk.forward, cam.right);
        const tExtra = (sk as Skeleton3D & { tExtra?: number }).tExtra || 0;
        const tn = Math.max(-1, Math.min(1, side * 0.85 + tExtra));
        const blink = look.autoBlink && ((t + 1.3) % 3.6) < 0.1;
        drawFace(ctx, R, tn, sk.face, blink, look.lineColor, lw);
      }
    }
    ctx.restore();
    // faces on this head are drawn right here: over the head, under an arm that is in front of it
    if (onHead) { ctx.save(); onHead(); ctx.restore(); }
  };
  // each arm goes in front of or behind the body and head by where it really is (its hand and
  // elbow against the chest and head), not just by which side faces the camera: a hand raised
  // in front of the face is never cut off by the head
  const armFront = (sd: "R" | "L") => {
    const a = (J["hand" + sd].depth + J["elbow" + sd].depth) / 2, b = (J.chest.depth + J.headC.depth) / 2;
    return Math.abs(a - b) < 3 ? (sd === "R") === nearR : a < b;
  };
  const backArms = (["L", "R"] as const).filter((q) => !armFront(q)).map(arm), frontArms = (["L", "R"] as const).filter(armFront).sort((a, b) => J["hand" + b].depth - J["hand" + a].depth).map(arm);
  const order = nearR ? [...backArms, leg("L"), body, head, leg("R"), ...frontArms] : [...backArms, leg("R"), body, head, leg("L"), ...frontArms];
  for (const f of order) withMode(ctx, (f as { nm?: string }).nm || (f === body ? "body" : "head"), f);
  const ground = cam.project([sk.j.hip[0], placementOf(layer, project, t).y, sk.j.hip[2]]);
  if (opts.guides && opts.selection === layer.id && ground) {
    ctx.strokeStyle = "#ff4d6a"; ctx.lineWidth = 2; ctx.setLineDash([6, 4]);
    // the move ring sits a little under the feet (click it to move the character, not a leg)
    ctx.beginPath(); ctx.ellipse(ground.x, ground.y + RING_DROP * ground.s * layer.scale, 70 * ground.s * layer.scale, 14 * ground.s * layer.scale, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.restore();
  if (hits) hits.push({ id: layer.id, head: J.headC, joints: J, ground, kind: "character" });
}

// a picture in the scene: a wall standing on the grid (turned by yaw) or lying flat on the ground.
// Drawn as a small mesh so it keeps true perspective when the camera orbits.
function drawImage(ctx: CanvasRenderingContext2D, l: ImageLayer, cam: Projector, base: DOMMatrix, groundY = 0, t = 0) {
  const im = getImage(l.src);
  if (!im) return;
  const am = ambientAt(l.ambient, t);
  const w = l.w * l.scale, h = l.h * l.scale, ya = ((l.yaw || 0) * Math.PI) / 180, co = Math.cos(ya), si = Math.sin(ya);
  const ox = am.swing;   // drift on a placed picture: sways to and fro along the grid
  const lean = (v: number) => am.bend * h * (1 - v) * (1 - v);   // mesh bend: the top leans, the base stays
  const world = (u: number, v: number): V3 => l.plane === "floor" ? [l.x + ox + (u - 0.5) * w * co - (0.5 - v) * h * si, groundY, l.z + (u - 0.5) * w * si + (0.5 - v) * h * co] : [l.x + ox + lean(v) * co + (u - 0.5) * w * co, l.y + (v - 0.5) * h, l.z + lean(v) * si + (u - 0.5) * w * si];
  const N = 10, G: (Projected | null)[][] = [];
  for (let j = 0; j <= N; j++) { G.push([]); for (let i = 0; i <= N; i++) { const q = cam.project(world(i / N, j / N)); G[j].push(q && q.depth > 1 ? q : null); } }
  ctx.save();
  ctx.setTransform(base);
  if (am.rot || am.scale !== 1) {   // sway / pulse around the bottom centre of the picture
    const pv = cam.project(world(0.5, 1));
    if (pv) { ctx.translate(pv.x, pv.y); ctx.rotate((am.rot * Math.PI) / 180); ctx.scale(am.scale, am.scale); ctx.translate(-pv.x, -pv.y); }
  }
  const tri = (s0: number[], s1: number[], s2: number[], d0: Projected, d1: Projected, d2: Projected) => {
    // affine map of the source triangle (image px) onto the screen triangle
    const den = (s1[0] - s0[0]) * (s2[1] - s0[1]) - (s2[0] - s0[0]) * (s1[1] - s0[1]);
    if (Math.abs(den) < 1e-9) return;
    const a = ((d1.x - d0.x) * (s2[1] - s0[1]) - (d2.x - d0.x) * (s1[1] - s0[1])) / den, c = ((d2.x - d0.x) * (s1[0] - s0[0]) - (d1.x - d0.x) * (s2[0] - s0[0])) / den;
    const b = ((d1.y - d0.y) * (s2[1] - s0[1]) - (d2.y - d0.y) * (s1[1] - s0[1])) / den, d = ((d2.y - d0.y) * (s1[0] - s0[0]) - (d1.y - d0.y) * (s2[0] - s0[0])) / den;
    const cx = (d0.x + d1.x + d2.x) / 3, cy = (d0.y + d1.y + d2.y) / 3, g = (p: Projected) => [p.x + (p.x - cx) * 0.03 + Math.sign(p.x - cx) * 0.6, p.y + (p.y - cy) * 0.03 + Math.sign(p.y - cy) * 0.6];   // a hair bigger: no seams
    ctx.save();
    ctx.beginPath(); const [g0, g1, g2] = [g(d0), g(d1), g(d2)]; ctx.moveTo(g0[0], g0[1]); ctx.lineTo(g1[0], g1[1]); ctx.lineTo(g2[0], g2[1]); ctx.closePath(); ctx.clip();
    ctx.transform(a, b, c, d, d0.x - a * s0[0] - c * s0[1], d0.y - b * s0[0] - d * s0[1]);
    const x0 = Math.min(s0[0], s1[0], s2[0]) - 1, y0 = Math.min(s0[1], s1[1], s2[1]) - 1, x1 = Math.max(s0[0], s1[0], s2[0]) + 1, y1 = Math.max(s0[1], s1[1], s2[1]) + 1;
    const sx = Math.max(0, x0), sy = Math.max(0, y0), sw = Math.min(l.w, x1) - sx, sh = Math.min(l.h, y1) - sy;
    if (sw > 0 && sh > 0) ctx.drawImage(im, sx, sy, sw, sh, sx, sy, sw, sh);
    ctx.restore();
  };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const p00 = G[j][i], p10 = G[j][i + 1], p01 = G[j + 1][i], p11 = G[j + 1][i + 1];
    if (!p00 || !p10 || !p01 || !p11) continue;
    const u0 = (i / N) * l.w, u1 = ((i + 1) / N) * l.w, v0 = (j / N) * l.h, v1 = ((j + 1) / N) * l.h;
    tri([u0, v0], [u1, v0], [u0, v1], p00, p10, p01);
    tri([u1, v0], [u1, v1], [u0, v1], p10, p11, p01);
  }
  ctx.restore();
}

// shape layer: a flat 2D layer. Its centre is projected through the camera (so yaw / pitch / dolly parallax-shift it by its
// depth), the drawing itself is only scaled by the perspective factor and turned by the layer's rotation and the camera's ROLL:
// a tilted camera never shears or squashes it (After Effects 2D layer behaviour). Never culled: nothing is dropped while any part may show.
export function shapeScreenPaths(l: ShapeLayer, cam: Projector): { paths: VPath[]; s: number } | null {
  const c = cam.project([l.x, l.y, l.z]);
  if (!c) return null;
  const r = (l.rotation * Math.PI) / 180, cr = Math.cos(r), sr = Math.sin(r), rc = cam.roll || 0, kc = Math.cos(rc), ks = Math.sin(rc), k = c.s * l.scale;
  const paths = l.paths.map((p) => mapPath(p, (x, y) => {
    const wx = (x * cr - y * sr) * k, wy = (x * sr + y * cr) * k;
    return [c.x + wx * kc + wy * ks, c.y + wy * kc - wx * ks];
  }));
  return { paths, s: k };
}
// the layers' drawing on screen (comp px): the box of their outlines, widened by half the stroke so lines are inside it
function unionBox(Ls: ShapeLayer[], cam: Projector): [number, number, number, number] | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const l of Ls) {
    const sp = shapeScreenPaths(l, cam);
    if (!sp) continue;
    for (const p of sp.paths) for (const n of p.nodes) { x0 = Math.min(x0, n.x, n.x + n.ix, n.x + n.ox); y0 = Math.min(y0, n.y, n.y + n.iy, n.y + n.oy); x1 = Math.max(x1, n.x, n.x + n.ix, n.x + n.ox); y1 = Math.max(y1, n.y, n.y + n.iy, n.y + n.oy); }
  }
  return x1 > x0 && y1 > y0 ? [x0, y0, x1, y1] : null;
}
// 14M (speed): a lit vector layer that did not change since the last frame (same art, place, camera, lights) is drawn from a cached copy
// (its lit buffer + cast shadow) instead of being shaded again: dragging a bone or playing a clip no longer re-lights the 20 layers behind it.
const LIT_CACHE = new Map<string, { buf: HTMLCanvasElement; x0: number; y0: number; sh?: { c: HTMLCanvasElement; x: number; y: number } }>();
let LIT_FRAME = "";
export const litCacheSize = () => LIT_CACHE.size;
function shapeSig(e: ShapeLayer, t: number): string {
  let g = 0, n = 0;
  for (const p of e.paths) { g += p.closed ? 7 : 3; for (const q of p.nodes) { n++; g += q.x * 1.31 + q.y * 0.73 + q.ix * 0.31 + q.iy * 0.17 + q.ox * 0.13 + q.oy * 0.11 + (q.r || 0) * 0.7; } }
  const looks = JSON.stringify(e.looks || e.appearance), anim = looks.includes("paintKeys") || looks.includes("widthKeys");
  return [e.id, e.x, e.y, e.z, e.rotation, e.scale, e.opacity ?? 1, e.noCast ? 1 : 0, e.lightOne === false ? 0 : 1, e.paths.length, n, g.toFixed(3), looks, (e.pathLook || []).join(","), anim ? t : 0].join("|");
}
function shapeSp(l: ShapeLayer, cam: Projector) { return shapeScreenPaths(l.paths.some((q) => q.nodes.some((n) => n.r)) ? { ...l, paths: l.paths.map(liveCorners) } : l, cam); }
function drawShape(ctx: CanvasRenderingContext2D, l: ShapeLayer, cam: Projector, t: number, hits?: CharHit[]) {
  const sp = shapeSp(l, cam);
  if (!sp) return;
  const op = l.opacity ?? 1;
  if (op <= 0) return;
  if (op < 1) { ctx.save(); ctx.globalAlpha *= op; }
  if (l.looks?.length) {
    // 14E: an imported SVG layer: every path with its own fills / strokes, in drawing order (like a rig part's items)
    let i = 0;
    for (const run of lookRuns(l, l.paths)) { const n = run.paths.length; drawAppearance(ctx, sp.paths.slice(i, i + n), appearanceAt(l.looks[run.look], t), { scale: sp.s }); i += n; }
  } else drawAppearance(ctx, sp.paths, appearanceAt(l.appearance, t), { scale: sp.s });
  if (op < 1) ctx.restore();
  if (hits) hits.push({ id: l.id, head: { x: 0, y: 0, s: sp.s, depth: 0 }, joints: {}, ground: null, shape: sp.paths, kind: "shape" });
}

// 14N: a front-drawn custom skeleton (shot packs, "Rig my art") has no real 3D; it turns like a paper doll.
// dollTurn = how far the whole character is turned from the camera, deg (the layer's yaw channel minus the camera's own yaw; 0 = as drawn, + = to screen right).
export function dollTurn(l: RigLayer, place: { yaw: number }, cam: Projector, withCamera = true): number {
  if (!l.turn3d || l.cards3d || !l.skeleton?.bones.length || l.art.view !== "front") return 0;      // 14O: off unless the character's "Turn with facing (3D turn)" switch is on
  // the body already follows an orbiting camera through its plane (restAffine); only the face needs the camera's share (withCamera)
  const camYaw = withCamera ? (Math.atan2(cam.forward[0], cam.forward[2]) * 180) / Math.PI : 0;
  const v = place.yaw - (Number.isFinite(camYaw) ? camYaw : 0);
  return ((((v + 180) % 360) + 360) % 360) - 180;
}
// 14O: full 3D channels on every bone (tracks "mx.<id>" "my.<id>" "mz.<id>" = move X / Y / Z in art units, "rx.<id>" "ry.<id>" = turn about the horizontal / vertical axis in degrees;
// the turn about the view axis is the old "rot.<id>"). The joints (pivot + tail, whole chain) are turned / moved in 3D about their pivots and projected (engine/bone3d.ts): the art of every part is warped
// from its rest joint segment to the projected segment (foreshortened ALONG the bone, small width change, never a sliver) and children stay on their parent's projected joint.
// mz also z-orders the parts. All channels 0 = every part exactly as before. `turn` is the character's 3D turn (turn3d switch only) = ry on the root bone.
function bone3D(l: RigLayer, parts: PosedPart[], bones: SkBone[], P: Record<string, { head: [number, number]; tail: [number, number]; rot: number }>, Ra: ReturnType<typeof restAffine> & object, t: number, turn: number, J?: Record<string, Projected>): PosedPart[] {
  const tr = l.tracks || {};
  const any = turn !== 0 || Object.keys(tr).some((k) => /^(mx|my|mz|rx|ry)\./.test(k) && tr[k]?.length);
  if (!any) return parts;
  const root = bones.find((b) => !b.parent) || bones[0];
  const chOf = (id: string): Ch3 => ({ rx: trackAt(l, "rx." + id, t), ry: trackAt(l, "ry." + id, t) + (turn && id === root.id ? turn : 0), mx: trackAt(l, "mx." + id, t), my: trackAt(l, "my." + id, t), mz: trackAt(l, "mz." + id, t) });
  const F = boneFrames(bones, P, chOf), det = Ra[0] * Ra[3] - Ra[1] * Ra[2];
  if (!Number.isFinite(det) || Math.abs(det) < 1e-12) return parts;
  const RaI: Aff = [Ra[3] / det, -Ra[1] / det, -Ra[2] / det, Ra[0] / det, (Ra[2] * Ra[5] - Ra[3] * Ra[4]) / det, (Ra[1] * Ra[4] - Ra[0] * Ra[5]) / det];
  const G: Record<string, M2 | null> = {};
  for (const b of bones) G[b.id] = boneWarp(F[b.id], P[b.id]);
  if (J) for (const b of bones) if (!F[b.id].id) {            // the joints (hits, gizmos, face parts) follow the projected skeleton
    const h = affApply(Ra, ...proj(F[b.id], P[b.id].head)), tl = affApply(Ra, ...proj(F[b.id], P[b.id].tail));
    J["h:" + b.id] = { ...J["h:" + b.id], x: h[0], y: h[1] }; J["t:" + b.id] = { ...J["t:" + b.id], x: tl[0], y: tl[1] };
  }
  const zOf = (id: string) => { let z = 0, b = bones.find((q) => q.id === id), n = 0; while (b && n++ < 64) { z += trackAt(l, "mz." + b.id, t); b = bones.find((q) => q.id === b!.parent); } return z; };
  const zs = new Map<PosedPart, number>();
  const out = parts.map((pp) => {
    const b = bones.find((q) => q.id === pp.part.bone) || root, z = zOf(b.id);
    if (pp.map) {                                                                  // a bend part: every point follows the nearest bone of its chain
      const own = pp.part.chain ? pp.part.chain.map((id) => bones.find((q) => q.id === id)).filter((q): q is NonNullable<typeof q> => !!q) : [];
      const ch = own.length >= 2 ? own : chainFrom(bones, b.id);
      if (ch.every((q) => !G[q.id])) { zs.set(pp, z); return pp; }
      const old = pp.map, map = (x: number, y: number) => {
        const q = old(x, y), a = affApply(RaI, q[0], q[1]);
        let best = ch[0], bd = Infinity;
        for (const c of ch) { const h = P[c.id].head, e = P[c.id].tail, dx = e[0] - h[0], dy = e[1] - h[1], L2 = dx * dx + dy * dy || 1, u = Math.max(0, Math.min(1, ((a[0] - h[0]) * dx + (a[1] - h[1]) * dy) / L2)), d = Math.hypot(a[0] - h[0] - u * dx, a[1] - h[1] - u * dy); if (d < bd) { bd = d; best = c; } }
        const g = G[best.id]; if (!g) return q;
        const n = applyM2(g, a[0], a[1]); return affApply(Ra, n[0], n[1]);
      };
      const np: PosedPart = { part: pp.part, aff: pp.aff, map, scale: pp.scale }; zs.set(np, z); return np;
    }
    const g = G[b.id];
    if (!g) { zs.set(pp, z); return pp; }
    const aff = affMul(Ra, affMul(g as Aff, affMul(RaI, pp.aff)));
    const np: PosedPart = { part: pp.part, aff, scale: affScale(aff) }; zs.set(np, z); return np;
  });
  return out.some((q) => (zs.get(q) || 0) !== 0) ? out.map((q, i) => ({ q, i })).sort((a, b) => (zs.get(a.q) || 0) - (zs.get(b.q) || 0) || a.i - b.i).map((x) => x.q) : out;
}
// custom rig: art posed by the library (or shown as drawn while it has no clips / is being rigged)
export function rigPosed(l: RigLayer, project: Project, t: number, cam: Projector, rest: boolean): { parts: PosedPart[]; J: Record<string, Projected> } | null {
  const place = placementOf(l, project, t);
  if (l.skeleton?.bones.length) return customPosed(l, place, t, cam, rest, rest ? 0 : bodyYaw(l, project, t, cam), rest ? 0 : dollTurn(l, place, cam, false));
  if (rest) {
    const aff = restAffine(l, place, cam);
    if (!aff) return null;
    const J: Record<string, Projected> = {};
    const s = affScale(aff);
    for (const k of Object.keys(l.joints)) { const [x, y] = affApply(aff, l.joints[k][0], l.joints[k][1]); J[k] = { x, y, s, depth: 0 }; }
    return { parts: l.parts.filter((p) => p.visible !== false).map((part) => ({ part, aff, scale: s })), J };
  }
  const sk = rigSkeleton(l, poseAt(l, t), place, l.depth !== "3d", (k) => trackAt(l, k, t), l.tracks);
  // pick the drawing for this angle (front / ¾ / side / ¾ back / back)
  let va: number;
  if (sk.flat) va = sk.wf > 0.5 ? 0 : 90;
  else {
    const c: V3 = [-cam.forward[0], 0, -cam.forward[2]];
    va = (Math.atan2(dot(sk.left, c), dot(sk.forward, c)) * 180) / Math.PI;
  }
  const breathe = lifeTorsoScale(l, t), hw = hostHeadWobble(project, l.id, t);
  const view = asView(l, chooseView(l, va));
  const scaleOf = (b: string) => {
    const v = trackAt(l, "scale." + b, t) * (b === "TORSO" ? breathe : 1);
    return b === "HEAD" && hw ? [v * hw[0], v * hw[1]] as [number, number] : v;
  };
  const base = poseRig(view, sk, cam, false, scaleOf);
  if (!base) return base;
  const modes = base.parts.map((q) => partFacing(l, q.part));
  if (modes.every((m) => m === "camera")) return base;
  // 14H: parts that stay in the character's plane: posed in plane coordinates (world px, no camera), then put on the screen
  // with the plane's own affine, so they share one transform and keep their places whatever the camera does
  const o: V3 = [place.x, place.y, place.z];
  const unit = (v: V3): V3 => { const n = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / n, v[1] / n, v[2] / n]; };
  const va0 = (viewAngle(view.art) * Math.PI) / 180, ca = Math.cos(va0), sa = Math.sin(va0);
  const U: Record<"plane" | "body", V3> = {
    plane: sk.flat ? unit(sk.left) : [Math.cos((place.yaw * Math.PI) / 180), 0, -Math.sin((place.yaw * Math.PI) / 180)],
    body: unit([ca * sk.left[0] + sa * sk.forward[0], ca * sk.left[1] + sa * sk.forward[1], ca * sk.left[2] + sa * sk.forward[2]])
  };
  const os = cam.project(o);
  if (!os) return base;
  const run = (u: V3) => {
    const pu = cam.project([o[0] + u[0] * 100, o[1] + u[1] * 100, o[2] + u[2] * 100]), pv = cam.project([o[0], o[1] + 100, o[2]]);
    if (!pu || !pv) return null;
    const C: Aff = [(pu.x - os.x) / 100, (pu.y - os.y) / 100, (pv.x - os.x) / 100, (pv.y - os.y) / 100, os.x, os.y];
    const flatCam: Projector = { ...cam, right: u, down: [0, 1, 0], focal: 1, cx: 0, cy: 0, roll: 0, project: (q: V3) => { const r = cam.project(q); return r ? { x: dot([q[0] - o[0], q[1] - o[1], q[2] - o[2]], u), y: q[1] - o[1], s: 1, depth: r.depth } : null; } };
    const pr = poseRig(view, sk, flatCam, false, scaleOf);
    if (!pr) return null;
    const J: Record<string, Projected> = {};
    for (const k of Object.keys(pr.J)) { const q = affApply(C, pr.J[k].x, pr.J[k].y); J[k] = { x: q[0], y: q[1], s: pr.J[k].s * affScale(C), depth: base.J[k]?.depth ?? pr.J[k].depth }; }
    const parts = new Map<RigPart, PosedPart>();
    for (const pp of pr.parts) {
      const map = pp.map && ((x: number, y: number) => { const q = pp.map!(x, y); return affApply(C, q[0], q[1]); });
      const aff = affMul(C, pp.aff);
      parts.set(pp.part, { part: pp.part, aff, map, scale: affScale(aff) });
    }
    return { parts, J };
  };
  const runs: Partial<Record<"plane" | "body", ReturnType<typeof run>>> = {};
  const get = (m: "plane" | "body") => (runs[m] ??= run(U[m]));
  const parts = base.parts.map((bp, i) => { const m = modes[i]; if (m === "camera") return bp; return get(m)?.parts.get(bp.part) || bp; });
  const lm = l.facing ?? "camera", Jm = lm === "camera" ? null : get(lm);
  return { parts, J: Jm ? Jm.J : base.J };
}
// 14H: a custom-skeleton part that faces the camera: the character's squashed / skewed plane is replaced by a plain
// turn + scale (no foreshortening), pivoting on the part's own head so it stays where it is
export function billboardAff(Ra: Aff, aff: Aff, bm: Aff, pivot: [number, number]): Aff {
  const sc = affScale(Ra) || 1, th = Math.atan2(Ra[1], Ra[0]), sg = Ra[0] * Ra[3] - Ra[1] * Ra[2] < 0 ? -1 : 1, c = Math.cos(th) * sc, s2 = Math.sin(th) * sc;
  const Rc: Aff = [c, s2, -s2 * sg, c * sg, 0, 0], a2 = affMul(Rc, bm), want = affApply(aff, pivot[0], pivot[1]), got = affApply(a2, pivot[0], pivot[1]);
  return [a2[0], a2[1], a2[2], a2[3], a2[4] + want[0] - got[0], a2[5] + want[1] - got[1]];
}
// 14P: "3D cards": the parts of a skeleton are flat cards on their bones' FULL 3D frames (boneFrames: rx ry mx my mz + the FK pose), turned by the layer's yaw about the vertical
// axis through the character's feet and put in the world at the placement; every vertex goes through the real perspective camera. Art units -> world: 1 art unit = `scale` world px.
// Front-drawn art faces the camera at yaw 0 (+yaw = to screen right, like dollTurn); side-drawn art walks along +x at yaw 0 (the card turns by -yaw, as the walk direction does).
function cardsPosed(l: RigLayer, place: ReturnType<typeof placementOf>, t: number, cam: Projector, yaw: number): { parts: PosedPart[]; J: Record<string, Projected> } | null {
  const bones = l.skeleton!.bones, P = fk(l, t), D = Math.PI / 180;
  const chOf = (id: string): Ch3 => ({ rx: trackAt(l, "rx." + id, t), ry: trackAt(l, "ry." + id, t), mx: trackAt(l, "mx." + id, t), my: trackAt(l, "my." + id, t), mz: trackAt(l, "mz." + id, t) });
  const F = boneFrames(bones, P, chOf);
  const k = place.scale ?? l.scale, fl = (place as { flip?: boolean }).flip ? -1 : 1, ax0 = l.joints.hip[0], ay0 = groundOf(l.parts, l.joints.ankleR[1]);
  const ang = (l.art.view === "side" ? -1 : 1) * place.yaw * D, cy = Math.cos(ang), sy = Math.sin(ang);
  const W = (Fr: F3, qx: number, qy: number, qz = 0): V3 => {
    const v = app3(Fr.L, [qx, qy, qz]), X = v[0] + Fr.t[0] - ax0, Y = v[1] + Fr.t[1] - ay0, Z = v[2] + Fr.t[2];
    return [place.x + fl * k * (cy * X + sy * Z), place.y + k * Y, place.z - k * (-sy * X + cy * Z)];
  };
  const J: Record<string, Projected> = {};
  for (const b of bones) for (const [key, q] of [["h:", P[b.id].head], ["t:", P[b.id].tail]] as const) { const p = cam.project(W(F[b.id], q[0], q[1])); if (p) J[key + b.id] = { x: p.x, y: p.y, s: p.s * k, depth: p.depth }; }
  const breathe = lifeTorsoScale(l, t), chestBone = breathe !== 1 ? lifeDrive(l, t)?.chest ?? null : null;
  const out: { pp: PosedPart; card: CardInfo }[] = [];
  let y0 = Infinity, y1 = -Infinity;
  for (const part of l.parts) {
    if (part.visible === false) continue;
    const b = bones.find((q) => q.id === part.bone) || bones.find((q) => !q.parent) || bones[0];
    const own = part.mode === "bend" && part.chain ? part.chain.map((id) => bones.find((q) => q.id === id)).filter((q): q is NonNullable<typeof q> => !!q) : [];
    const ch = part.mode === "bend" ? (own.length >= 2 ? own : chainFrom(bones, b.id)) : [b];
    let posed: (x: number, y: number) => [number, number], frame: (q: [number, number]) => F3, skin: (q: [number, number]) => { F: F3; w: number }[];
    if (ch.length >= 2) {
      const bm = bendMapper([ch[0].head, ...ch.map((q) => q.tail)], chainCurve([P[ch[0].id].head, ...ch.map((q) => P[q.id].tail)]), 1);
      posed = (x, y) => bm(x, y) as [number, number];
      frame = (q) => {
        let best = ch[0], bd = Infinity;
        for (const c of ch) { const h = P[c.id].head, e = P[c.id].tail, dx = e[0] - h[0], dy = e[1] - h[1], L2 = dx * dx + dy * dy || 1, u = Math.max(0, Math.min(1, ((q[0] - h[0]) * dx + (q[1] - h[1]) * dy) / L2)), d = Math.hypot(q[0] - h[0] - u * dx, q[1] - h[1] - u * dy); if (d < bd) { bd = d; best = c; } }
        return F[best.id];
      };
      // 14Q: skin weights along the chain: the position along the bones (s = bone index + 0..1) blends the two bones' 3D frames around each joint (smooth in depth too)
      skin = (q) => {
        let bi = 0, bu = 0, bd = Infinity;
        ch.forEach((c, i) => { const h = P[c.id].head, e = P[c.id].tail, dx = e[0] - h[0], dy = e[1] - h[1], L2 = dx * dx + dy * dy || 1, u = Math.max(0, Math.min(1, ((q[0] - h[0]) * dx + (q[1] - h[1]) * dy) / L2)), d = Math.hypot(q[0] - h[0] - u * dx, q[1] - h[1] - u * dy); if (d < bd) { bd = d; bi = i; bu = u; } });
        const sp = bi + bu, jn = Math.round(sp), BW = 0.35;
        if (jn <= 0 || jn >= ch.length || Math.abs(sp - jn) >= BW) return [{ F: F[ch[jn <= 0 ? 0 : jn >= ch.length ? ch.length - 1 : sp < jn ? jn - 1 : jn].id], w: 1 }];
        const tt = (sp - jn + BW) / (2 * BW), e = tt * tt * (3 - 2 * tt);
        return [{ F: F[ch[jn - 1].id], w: 1 - e }, { F: F[ch[jn].id], w: e }];
      };
    } else {
      let m = boneMap(b, P[b.id]);
      if (breathe !== 1 && b.id === chestBone) { const h = P[b.id].head; m = affMul([breathe, 0, 0, breathe, h[0] * (1 - breathe), h[1] * (1 - breathe)], m) as typeof m; }
      posed = (x, y) => affApply(m as Aff, x, y);
      const Fr = F[b.id];
      frame = () => Fr;
      skin = () => [{ F: Fr, w: 1 }];
    }
    const P3 = (x: number, y: number): [number, number, number] | null => { const q = posed(x, y), p = cam.project(W(frame(q), q[0], q[1])); return p ? [p.x, p.y, p.depth] : null; };
    let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
    for (const it of part.items) { const B = itemBox(it); if (B) { bx0 = Math.min(bx0, B.x0); by0 = Math.min(by0, B.y0); bx1 = Math.max(bx1, B.x1); by1 = Math.max(by1, B.y1); } }
    if (!(bx1 >= bx0)) { bx0 = by0 = bx1 = by1 = 0; }
    y0 = Math.min(y0, by0); y1 = Math.max(y1, by1);
    const cx = (bx0 + bx1) / 2, cyy = (by0 + by1) / 2, q0 = P3(cx, cyy), q1 = P3(cx + 1, cyy), q2 = P3(cx, cyy + 1);
    if (!q0 || !q1 || !q2) continue;
    const a: Aff = [q1[0] - q0[0], q1[1] - q0[1], q2[0] - q0[0], q2[1] - q0[1], q0[0] - (q1[0] - q0[0]) * cx - (q2[0] - q0[0]) * cyy, q0[1] - (q1[1] - q0[1]) * cx - (q2[1] - q0[1]) * cyy];
    const det = a[0] * a[3] - a[1] * a[2];
    const card: CardInfo = { P3, back: det * fl < 0, depth: q0[2], box: null, n: 0 };
    if (l.volume3d) {
      // 14Q: a vertex of the part's volume: art (x, y) + local z (+ toward the viewer) -> posed -> blended bone frames -> world -> the real camera
      card.V = (x, y, z) => {
        const q = posed(x, y), sk = skin(q);
        let X = 0, Y = 0, Z = 0;
        for (const { F: Fr, w } of sk) { const p = W(Fr, q[0], q[1], z); X += w * p[0]; Y += w * p[1]; Z += w * p[2]; }
        const p = cam.project([X, Y, Z]);
        return p ? [p.x, p.y, p.depth] : null;
      };
      card.bend = ch.length >= 2; card.flip = fl;
      card.zi = out.length;
      card.thick = part.thick ?? Math.max(5, Math.min(36, 0.3 * Math.min(bx1 - bx0, by1 - by0)));
    }
    const map = (x: number, y: number): [number, number] => { const r = P3(x, y); return r ? [r[0], r[1]] : [-1e6, -1e6]; };
    out.push({ pp: { part, aff: a, map, scale: affScale(a), card }, card });
  }
  if (l.volume3d) return { parts: out.map((o) => o.pp), J };      // 14Q: the z-buffer orders the parts: list order only breaks ties (card.zi)
  const Q = 0.25 * Math.max(1, y1 - y0) * k;      // depths closer than this keep the 2D order (14N far-limb rules + drawing order); only a real depth gap (mz, a limb turned toward / away) reorders
  // which way the card plane faces as seen from the camera (0 = at the camera, + = to screen right): the 14N far-limb rule's yaw, from the real 3D turn (layer yaw + view orbit)
  const nw: V3 = [fl * sy, 0, -cy], eff = (Math.atan2(dot(nw, cam.right), -dot(nw, cam.forward)) * 180) / Math.PI;
  const ordered = limbOrder(out.map((o) => o.pp), bones, Number.isFinite(eff) ? eff : yaw);
  return { parts: depthOrder(ordered, (q) => q.card!.depth, (q) => q.card!.back, Q), J };
}
// custom skeleton: FK / IK / elastic in art space, then the art-as-drawn placement
// 14N: which way the character stands (deg, 0 = at the camera, +90 = facing screen right); only a posed humanoid skeleton is turned from the front
export function bodyYaw(l: RigLayer, project: Project, t: number, cam: Projector): number {
  if (!l.skeleton || !isPosed(l) || !l.skeleton.bones.some((b) => /^(arm|leg)\b/i.test(canonName(b.name) || ""))) return 0;
  const y = facingYaw(l, project, t, cam) * (trackAt(l, "root.flip", t) > 0.5 ? -1 : 1);   // a mirrored character (shot packs: root.flip) faces the other way
  return Number.isFinite(y) ? y : 0;
}
// 14N limb depth: seen from the side or 3/4 the far-side arm and leg go BEHIND the body (and behind the near limbs), the near ones stay in front.
// Facing screen right the character's right side is the near one (R = screen-left only in the front view). Part.zside overrides. Front / back views: unchanged.
export function limbOrder<T extends { part: RigPart }>(pp: T[], bones: SkBone[], yaw: number): T[] {
  const side = (p: RigPart) => { const c = canonName(bones.find((b) => b.id === p.bone)?.name || ""); const m = c && /^(arm|hand|shoulder|leg|foot) ([rl])\b/i.exec(c); return m ? (m[2].toUpperCase() as "R" | "L") : null; };
  const sideView = Math.abs(Math.sin((yaw * Math.PI) / 180)) >= 0.3, near = Math.sin((yaw * Math.PI) / 180) > 0 ? "R" : "L";
  const far = (q: T) => (q.part.zside ? q.part.zside === "back" : sideView && side(q.part) !== null && side(q.part) !== near);
  if (!pp.some((q) => q.part.zside) && !sideView) return pp;
  const back = pp.filter((q) => far(q) && (q.part.zside === "back" || side(q.part) !== null)), rest = pp.filter((q) => !back.includes(q));
  return back.length ? [...back, ...rest] : pp;
}
function customPosed(l: RigLayer, place: ReturnType<typeof placementOf>, t: number, cam: Projector, rest: boolean, yaw = 0, turn = 0): { parts: PosedPart[]; J: Record<string, Projected> } | null {
  if (l.cards3d && !rest) return cardsPosed(l, place, t, cam, yaw);
  const Ra = restAffine(l, place, cam);
  if (!Ra) return null;
  const bones = l.skeleton!.bones;
  const P = rest ? Object.fromEntries(bones.map((b) => [b.id, { head: b.head, tail: b.tail, rot: 0 }])) : fk(l, t);
  const s = affScale(Ra), J: Record<string, Projected> = {};
  for (const b of bones) {
    const h = affApply(Ra, P[b.id].head[0], P[b.id].head[1]), tl = affApply(Ra, P[b.id].tail[0], P[b.id].tail[1]);
    J["h:" + b.id] = { x: h[0], y: h[1], s, depth: 0 }; J["t:" + b.id] = { x: tl[0], y: tl[1], s, depth: 0 };
  }
  const parts: PosedPart[] = [];
  const breathe = !rest ? lifeTorsoScale(l, t) : 1, chestBone = breathe !== 1 ? lifeDrive(l, t)?.chest ?? null : null;
  for (const part of l.parts) {
    if (part.visible === false) continue;
    const b = bones.find((q) => q.id === part.bone) || bones.find((q) => !q.parent) || bones[0];
    const own = part.mode === "bend" && part.chain ? part.chain.map((id) => bones.find((q) => q.id === id)).filter((q): q is NonNullable<typeof q> => !!q) : [];
    const ch = part.mode === "bend" ? (own.length >= 2 ? own : chainFrom(bones, b.id)) : [b];
    if (!rest && ch.length >= 2) {
      const restPts: [number, number][] = [ch[0].head, ...ch.map((q) => q.tail)], posed: [number, number][] = [P[ch[0].id].head, ...ch.map((q) => P[q.id].tail)];
      const bm = bendMapper(restPts, chainCurve(posed), 1);
      const map = (x: number, y: number) => { const q = bm(x, y); return affApply(Ra, q[0], q[1]); };
      parts.push({ part, aff: affMul(Ra, boneMap(b, P[b.id])), map, scale: s });
    } else {
      let aff = rest ? Ra : affMul(Ra, boneMap(b, P[b.id]));
      // 14J: idle breathing: the chest bone's part rises and swells a little about the bone's head (every skeleton)
      if (!rest && breathe !== 1 && b.id === chestBone) { const h = P[b.id].head; aff = affMul(Ra, affMul([breathe, 0, 0, breathe, h[0] * (1 - breathe), h[1] * (1 - breathe)], boneMap(b, P[b.id]))); }
      if (!rest && partFacing(l, part) === "camera") aff = billboardAff(Ra, aff, boneMap(b, P[b.id]), b.head);
      parts.push({ part, aff, scale: affScale(aff) });
    }
  }
  return { parts: rest ? parts : limbOrder(bone3D(l, parts, bones, P, Ra, t, turn, J), bones, yaw), J };
}

// 14Q: "3D volume": every part's runs of art become textures (like the 14P cards) on slabs (volume3d.ts); one z-buffer for the whole character; the face kit is a decal on the head's front.
// Not applied here (as for cards): hand / foot shape sets, flex. Held objects ("between") come after the whole body. Returns false = no GL, draw the cards instead.
function drawRigVolume(ctx: CanvasRenderingContext2D, l: RigLayer, t: number, pr: NonNullable<ReturnType<typeof rigPosed>>, base: DOMMatrix, onHead?: (c?: CanvasRenderingContext2D) => void): [number, number, number, number] | null {
  const SS = 1, bs = (Math.hypot(base.a, base.b) || 1) * SS;
  volumeNewFrame();
  const parts: VPartIn[] = [];
  const headPart = rigHeadPart(l);
  for (const pp of pr.parts) {
    const card = pp.card;
    if (!card?.V) continue;
    const pm = PART_MODE ? PART_MODE(pp.part.id) : "draw";
    if (pm === "skip") continue;
    const bone = pp.part.bone, bm = /^(ARM|LEG)_([RL])(_UPPER)?$/.exec(bone);
    const bAmt = bm ? trackAt(l, "bulge." + (bm[1] === "ARM" ? "arm" : "leg") + bm[2], t) : 0;
    let warp: ((x: number, y: number) => [number, number]) | undefined;
    if (bAmt > 0) {
      const J0 = l.joints[bm![1] === "ARM" ? "shoulder" + bm![2] : "hip" + bm![2]], J1 = l.joints[bm![1] === "ARM" ? "elbow" + bm![2] : "knee" + bm![2]];
      const L0 = Math.hypot(J1[0] - J0[0], J1[1] - J0[1]) || 1, ux = (J1[0] - J0[0]) / L0, uy = (J1[1] - J0[1]) / L0;
      warp = (x, y) => { const px = x - J0[0], py = y - J0[1], a = px * ux + py * uy, b = -px * uy + py * ux, g = bulgeGain(a / L0, bAmt); return [J0[0] + ux * a - uy * b * g, J0[1] + uy * a + ux * b * g]; };
    }
    const u0 = bm && !bm[3] ? 0.25 : 0.5;
    const items = pp.part.shapeKeys?.length ? morphItems(pp.part.items, pp.part.shapeKeys.map((k) => ({ items: k.items, w: trackAt(l, "shape." + pp.part.id + "." + k.id, t) }))) : pp.part.items;
    const layers: VLayer[] = [];
    const grid = (wArt: number, hArt: number) => (card.bend ? { nx: Math.max(1, Math.min(14, Math.ceil(wArt / 12))), ny: Math.max(1, Math.min(28, Math.ceil(hArt / 8))) } : { nx: 1, ny: 1 });
    let run: (PartItem & { kind: "vector" })[] = [];
    const flush = () => {
      if (!run.length) return;
      const rb = runBox(run), cur = run; run = [];
      if (!rb) return;
      const cx = (rb.x0 + rb.x1) / 2, cy = (rb.y0 + rb.y1) / 2, q0 = card.P3(cx, cy), q1 = card.P3(cx + 1, cy), q2 = card.P3(cx, cy + 1);
      if (!q0 || !q1 || !q2) return;
      const ov = bAmt > 0 ? cur.map((it) => ({ items: appearanceAt(it.appearance, t).items.map((a) => (a.kind === "stroke" ? { ...a, widths: bulgeWidths(a.widths, u0, 0.14, bAmt) } : a)) }) as Appearance) : undefined;
      const tex = runTexture(cur, Math.max(Math.hypot(q1[0] - q0[0], q1[1] - q0[1]), Math.hypot(q2[0] - q0[0], q2[1] - q0[1])) * bs, t, !!pp.part.shapeKeys?.length || bAmt > 0, warp, ov);
      if (!tex) return;
      const vol = !tex.occ, gt = volumeTexture(tex, tex.cv, vol);
      if (!gt) return;
      layers.push({ tex: gt, w: tex.cv.width, h: tex.cv.height, art: (u, v) => [tex.x0 + u / tex.k, tex.y0 + v / tex.k], contour: contourOf(tex, tex.cv, tex.cv.width, tex.cv.height, vol), ...grid(tex.cv.width / tex.k, tex.cv.height / tex.k) });
    };
    for (const it of items) {
      if (it.kind === "vector") { run.push(it); continue; }
      flush();
      const im = getImage(it.src);
      if (!im) continue;
      const ia = im as unknown as { naturalWidth?: number; naturalHeight?: number; width?: number; height?: number }, nw = ia.naturalWidth || ia.width || it.w, nh = ia.naturalHeight || ia.height || it.h, m = it.m;
      const gt = volumeTexture(im, im as unknown as TexImageSource, false);
      if (!gt) continue;
      layers.push({ tex: gt, w: nw, h: nh, art: (u, v) => { const x = (u * it.w) / nw, y = (v * it.h) / nh; return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]; }, contour: contourOf(im, im as unknown as CanvasImageSource, nw, nh, false), ...grid(it.w, it.h) });
    }
    flush();
    if (layers.length) parts.push({ layers, V: card.V, thick: card.thick ?? 8, z0: (card.zi ?? 0) * 0.4, erase: pm === "erase", head: pp.part === headPart, flip: card.flip ?? 1 });
  }
  if (!parts.length) return null;
  // the face kit (and anything else drawn "with the head") into a screen-sized scratch canvas, then a decal on the head's front surface
  let kit: HTMLCanvasElement | null = null;
  const headCard = headPart ? pr.parts.find((q) => q.part === headPart)?.card : undefined;
  const hm = PART_MODE ? PART_MODE(l.parts.find((q) => q === headPart)?.id || "head") : "draw";
  if (onHead && headCard && !headCard.back && hm === "draw") {
    kit = VKIT || (VKIT = document.createElement("canvas"));
    if (kit.width !== ctx.canvas.width || kit.height !== ctx.canvas.height) { kit.width = ctx.canvas.width; kit.height = ctx.canvas.height; }
    const kx = kit.getContext("2d")!; kx.setTransform(1, 0, 0, 1, 0, 0); kx.clearRect(0, 0, kit.width, kit.height); kx.setTransform(ctx.getTransform());
    onHead(kx);
  }
  return drawVolume(ctx, base, parts, kit, SS).box;
}
let VKIT: HTMLCanvasElement | null = null;

function drawRig(ctx: CanvasRenderingContext2D, l: RigLayer, project: Project, t: number, cam: Projector, opts: RenderOpts, base: DOMMatrix, hits?: CharHit[], onHead?: (c?: CanvasRenderingContext2D) => void, onMid?: () => void) {
  const rest = (!isPosed(l) && !l.skeleton?.bones.length) || opts.rigEdit === l.id;
  const pr = rigPosed(l, project, t, cam, rest);
  if (!pr) return;
  if (l.volume3d && !rest && pr.parts.some((q) => q.card?.V) && volumeSupported()) {      // 14Q: "3D volume"
    const vb = drawRigVolume(ctx, l, t, pr, base, onHead);
    if (vb) { if (onMid) { ctx.save(); withMode(ctx, "held", onMid); ctx.restore(); } rigTail(ctx, l, project, t, cam, opts, pr, hits, vb); return; }
  }
  const M = rigMetrics(l);
  const maxLen = Math.max(2, Math.min(M.P.ua, M.P.ul) / 6);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const grow = (paths: VPath[]) => { for (const p of paths) for (const n of p.nodes) { x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y); x1 = Math.max(x1, n.x); y1 = Math.max(y1, n.y); } };
  // custom hand / foot shape sets replace the rig's own hand / foot parts while animating
  const handSet = !rest && l.handSet ? project.shapeSets?.find((q) => q.id === l.handSet) : undefined;
  const footSet = !rest && l.footSet ? project.shapeSets?.find((q) => q.id === l.footSet) : undefined;
  const hg = handSet ? poseAt(l, t).hg || [0, 0] : [0, 0];
  let headDone = !onHead, seenHead = false;
  const lastHead = pr.parts.reduce((k, q, i) => (q.part.bone === "HEAD" ? i : k), -1);
  // held objects ("between"): after the body, before the arms that come after it
  const lastBody = pr.parts.reduce((k, q, i) => (/^(TORSO|HIPS|CHEST|SPINE)/.test(q.part.bone) ? i : k), -1);
  let midAt = pr.parts.findIndex((q, i) => i > lastBody && /^(ARM|HAND|FOREARM)/.test(q.part.bone));
  if (midAt < 0) midAt = pr.parts.length;
  let midDone = !onMid;
  const headName = pr.parts[lastHead]?.part.id || "head";      // a face on the head goes with the head part
  for (const [pi, pp] of pr.parts.entries()) {
    if (!midDone && pi >= midAt) { midDone = true; ctx.save(); withMode(ctx, "held", onMid!); ctx.restore(); }
    if (!headDone && seenHead && pi > lastHead) { headDone = true; ctx.save(); withMode(ctx, headName, onHead!); ctx.restore(); }
    if (pp.part.bone === "HEAD") seenHead = true;
    const pm = PART_MODE ? PART_MODE(pp.part.id) : "draw";
    if (pm === "skip") continue;
    ctx.save(); if (pm === "erase") ctx.globalCompositeOperation = "destination-out";
    try {
    const bone = pp.part.bone, sd = bone.slice(-1);
    if (handSet && /^HAND_[RL]$/.test(bone)) {
      const fixed = l.handPose ? l.handPose[sd === "R" ? 0 : 1] : -1;
      const sh = shapeFor(handSet, fixed >= 0 ? fixed : hg[sd === "R" ? 0 : 1]);
      if (sh) drawShapeDef(ctx, sh, pr.J["wrist" + sd], pr.J["hand" + sd], sd === "L", handSet.adj, getImage);
      continue;
    }
    if (footSet && /^FOOT_[RL]$/.test(bone)) {
      const sh = shapeFor(footSet, 0), A = pr.J["ankle" + sd], B = pr.J["toe" + sd];
      if (sh) drawShapeDef(ctx, sh, A, [A.x + (B.x - A.x) * 1.4, A.y + (B.y - A.y) * 1.4], B.x < A.x, footSet.adj, getImage);
      continue;
    }
    // muscle bulge on upper arms / thighs (filled art swells around the bone, strokes get wider)
    const bm = /^(ARM|LEG)_([RL])(_UPPER)?$/.exec(bone);
    const bAmt = bm && !rest ? trackAt(l, "bulge." + (bm[1] === "ARM" ? "arm" : "leg") + bm[2], t) : 0;
    let warp: ((x: number, y: number) => [number, number]) | null = null;
    if (bAmt > 0) {
      const J0 = l.joints[bm![1] === "ARM" ? "shoulder" + bm![2] : "hip" + bm![2]], J1 = l.joints[bm![1] === "ARM" ? "elbow" + bm![2] : "knee" + bm![2]];
      const L0 = Math.hypot(J1[0] - J0[0], J1[1] - J0[1]) || 1, ux = (J1[0] - J0[0]) / L0, uy = (J1[1] - J0[1]) / L0;
      warp = (x, y) => {
        const px = x - J0[0], py = y - J0[1], a = px * ux + py * uy, b = -px * uy + py * ux, g = bulgeGain(a / L0, bAmt);
        return [J0[0] + ux * a - uy * b * g, J0[1] + uy * a + ux * b * g];
      };
    }
    const u0 = bm && !bm[3] ? 0.25 : 0.5;
    // flex (muscle look) on arm parts: screen-space swell inside the bend + one-sided stroke widths
    const am = /^(ARM)_([RL])(_UPPER|_LOWER)?$/.exec(bone);
    let flex = 0, fw: ((x: number, y: number) => [number, number]) | null = null;
    const S = am && pr.J["shoulder" + am[2]], E = am && pr.J["elbow" + am[2]], W = am && pr.J["wrist" + am[2]];
    if (am && !rest && S && E && W) {
      flex = Math.min(1.5, trackAt(l, "flex.arm" + am[2], t) + (l.autoFlex ? autoFlexAmount(bendAngle(S, E, W)) : 0));
      if (flex > 0) fw = flexWarp(S, E, W, flex);
    }
    const upperFrac = am ? (am[3] === "_UPPER" ? 0.95 : am[3] === "_LOWER" ? 0.05 : 0.5) : 0.5;
    // shape keys (morph targets), or the key being edited
    const edit = opts.shapeEdit && opts.shapeEdit.part === pp.part.id ? opts.shapeEdit.key : null;
    const items = pp.part.shapeKeys?.length
      ? (edit ? (pp.part.shapeKeys.find((k) => k.id === edit)?.items || pp.part.items) : morphItems(pp.part.items, pp.part.shapeKeys.map((k) => ({ items: k.items, w: rest ? 0 : trackAt(l, "shape." + pp.part.id + "." + k.id, t) }))))
      : pp.part.items;
    if (pp.card) {                                         // 14P: a flat card in 3D, drawn through the perspective camera (cards3d.ts): one texture + grid per run of vector items
      const P3 = pp.card.P3, bs = Math.hypot(base.a, base.b) || 1;
      let run: (PartItem & { kind: "vector" })[] = [];
      const grow3 = (r: { box: [number, number, number, number] | null }) => { if (hits && r.box) { x0 = Math.min(x0, r.box[0]); y0 = Math.min(y0, r.box[1]); x1 = Math.max(x1, r.box[2]); y1 = Math.max(y1, r.box[3]); } };
      const flush = () => {
        if (!run.length) return;
        const rb = runBox(run), cur = run; run = [];
        if (!rb) return;
        const cx = (rb.x0 + rb.x1) / 2, cy = (rb.y0 + rb.y1) / 2, q0 = P3(cx, cy), q1 = P3(cx + 1, cy), q2 = P3(cx, cy + 1);
        if (!q0 || !q1 || !q2) return;
        const ov = bAmt > 0 ? cur.map((it) => ({ items: appearanceAt(it.appearance, t).items.map((a) => (a.kind === "stroke" ? { ...a, widths: bulgeWidths(a.widths, u0, 0.14, bAmt) } : a)) }) as Appearance) : undefined;
        const tex = runTexture(cur, Math.max(Math.hypot(q1[0] - q0[0], q1[1] - q0[1]), Math.hypot(q2[0] - q0[0], q2[1] - q0[1])) * bs, t, !!pp.part.shapeKeys?.length || bAmt > 0, warp || undefined, ov);
        if (!tex) return;
        grow3(drawProjected(ctx, base, tex.cv, tex.cv.width, tex.cv.height, (u, v) => { const r = P3(tex.x0 + u / tex.k, tex.y0 + v / tex.k); return r ? [r[0], r[1]] : null; }, tex.occ));
      };
      for (const it of items) {
        if (it.kind === "vector") { run.push(it); continue; }
        flush();
        const im = getImage(it.src);
        if (!im) continue;
        const ia = im as unknown as { naturalWidth?: number; naturalHeight?: number; width?: number; height?: number }, nw = ia.naturalWidth || ia.width || it.w, nh = ia.naturalHeight || ia.height || it.h, m = it.m;
        grow3(drawProjected(ctx, base, im, nw, nh, (u, v) => { const x = (u * it.w) / nw, y = (v * it.h) / nh, r = P3(m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]); return r ? [r[0], r[1]] : null; }));
      }
      flush();
      continue;
    }
    for (const it of items) {
      if (it.kind === "vector") {
        const f0 = pp.map ? pp.map : (x: number, y: number) => affApply(pp.aff, x, y);
        const f = fw ? (x: number, y: number) => { const q = f0(x, y); return fw!(q[0], q[1]); } : f0;
        const g = warp ? (x: number, y: number) => { const q = warp!(x, y); return f(q[0], q[1]); } : f;
        const paths = pp.map || warp || fw ? it.paths.map((p) => mapPathFn(subdivide(p, maxLen), g)) : it.paths.map((p) => mapPathFn(p, g));
        let ap = appearanceAt(it.appearance, t);
        if (bAmt > 0) ap = { items: ap.items.map((a) => (a.kind === "stroke" ? { ...a, widths: bulgeWidths(a.widths, u0, 0.14, bAmt) } : a)) };
        if (flex > 0 && paths[0] && paths[0].nodes.length > 1 && !paths[0].closed) {
          // which side of this stroke is inside the bend
          const fl = flatten(paths[0], 2).pts, a = fl[0], mI = fl[Math.floor(fl.length / 2)], c = fl[fl.length - 1];
          const left = bendSide(a, mI, c) > 0;
          ap = { items: ap.items.map((q) => (q.kind === "stroke" ? { ...q, widths: flexWidths(q.widths, flex, left, upperFrac) } : q)) };
        }
        drawAppearance(ctx, paths, ap, { scale: pp.scale });
        if (hits) grow(paths);
      } else {
        const im = getImage(it.src);
        if (!im) continue;
        const m = affMul(pp.aff, it.m);
        ctx.save();
        ctx.setTransform(base); ctx.transform(m[0], m[1], m[2], m[3], m[4], m[5]);
        ctx.drawImage(im, 0, 0, it.w, it.h);
        ctx.restore();
        if (hits) for (const [x, y] of [[0, 0], [it.w, 0], [0, it.h], [it.w, it.h]]) { const q = affApply(m, x, y); x0 = Math.min(x0, q[0]); y0 = Math.min(y0, q[1]); x1 = Math.max(x1, q[0]); y1 = Math.max(y1, q[1]); }
      }
    }
    } finally { ctx.restore(); }
  }
  if (!headDone) { ctx.save(); withMode(ctx, headName, onHead!); ctx.restore(); }
  if (!midDone) { ctx.save(); withMode(ctx, "held", onMid!); ctx.restore(); }
  rigTail(ctx, l, project, t, cam, opts, pr, hits, [x0, y0, x1, y1]);
}
function rigTail(ctx: CanvasRenderingContext2D, l: RigLayer, project: Project, t: number, cam: Projector, opts: RenderOpts, pr: NonNullable<ReturnType<typeof rigPosed>>, hits: CharHit[] | undefined, [x0, y0, x1, y1]: [number, number, number, number]) {
  const place = placementOf(l, project, t);
  const ground = cam.project([place.x, place.y, place.z]);
  if (opts.guides && opts.selection === l.id && ground && opts.rigEdit !== l.id) {
    ctx.save();
    ctx.strokeStyle = "#ff4d6a"; ctx.lineWidth = 2; ctx.setLineDash([6, 4]);
    ctx.beginPath(); ctx.ellipse(ground.x, ground.y, Math.max(30, (x1 - x0) / 2), 14 * ground.s * Math.max(0.3, l.scale), 0, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }
  if (hits) hits.push({ id: l.id, head: pr.J.headTop, joints: pr.J, ground, kind: "rig", box: [x0, y0, x1, y1] });
}

// which way a character's face points, seen from the camera (0 = at the camera,
// +90 = to screen right): face rigs turn with it
// 14O: what the FACE follows: 0 (stuck to the head) unless the character's "Turn with facing (3D turn)" switch is on
export function hostYaw(h: Animated, project: Project, t: number, cam: Projector): number {
  if (h.kind === "rig" && h.cards3d && h.skeleton?.bones.length) return 0;      // 14P: the face is on the head CARD, which already turns in 3D: no second (paper-doll) turn
  return h.turn3d ? facingYaw(h, project, t, cam) : 0;
}
// the way the body faces (limb depth order uses it, with or without the switch)
function facingYaw(h: Animated, project: Project, t: number, cam: Projector): number {
  let f: V3;
  if (h.kind === "character") f = skeletonAt(h, project, t).forward;
  else {
    const sk = rigSkeleton(h, poseAt(h, t), placementOf(h, project, t), h.depth !== "3d", (k) => trackAt(h, k, t), h.tracks);
    if (sk.flat && sk.wf > 0.5) return h.skeleton?.bones.length ? dollTurn(h, placementOf(h, project, t), cam) : 0;      // a flat rig drawn from the front (a front pose) shows its face, not its profile; 14N: unless it is turned (a paper doll turn)
    f = sk.forward;
  }
  const x = f[0] * cam.right[0] + f[1] * cam.right[1] + f[2] * cam.right[2];
  const z = -(f[0] * cam.forward[0] + f[1] * cam.forward[1] + f[2] * cam.forward[2]);
  return (Math.atan2(x, z) * 180) / Math.PI;
}
// a character's head on screen (for faces that sit on it)
function headOf(h: Animated, project: Project, t: number, cam: Projector): { x: number; y: number; r: number; rot: number; depth: number } | null {
  if (h.kind === "character") {
    const sk = skeletonAt(h, project, t), H = cam.project(sk.j.headC), N = cam.project(sk.j.neckTop);
    if (!H || !N) return null;
    return { x: H.x, y: H.y, r: sk.headR * H.s * trackAt(h, "scale.HEAD", t), rot: Math.atan2(H.y - N.y, H.x - N.x) + Math.PI / 2, depth: H.depth };
  }
  if (h.kind === "rig" && !h.skeleton?.bones.length) {
    const sk = rigSkeleton(h, poseAt(h, t), placementOf(h, project, t), h.depth !== "3d", (k) => trackAt(h, k, t), h.tracks);
    const N = cam.project(sk.j.neck), T = cam.project(sk.j.headTop);
    if (!N || !T) return null;
    return { x: (N.x + T.x) / 2, y: (N.y + T.y) / 2, r: Math.hypot(T.x - N.x, T.y - N.y) / 2, rot: Math.atan2(T.y - N.y, T.x - N.x) + Math.PI / 2, depth: N.depth };
  }
  return null;
}
// 14G: the head ART of a rig (the part named head / face / skull), where it is posed: its centre, turn and width on screen.
// A face kit sits on this (the head's own bounding box), not on a neck-to-head-top guess.
const HEAD_NAME = /^(head|face|skull)\b/i;
const headBoxCache = new WeakMap<object, { cx: number; cy: number; w: number; h: number }>();
// 14H: a custom skeleton's head bone, whatever it is called ("Head", "HEAD", " head ", "Head 1"): the bone named head, else the first containing "head"
export function skeletonHeadBone(h: RigLayer) {
  const bs = h.skeleton?.bones || [];
  return bs.find((b) => /^head$/i.test(b.name.trim())) || bs.find((b) => /head/i.test(b.name)) || null;
}
export const rigHeadPart = (h: RigLayer) => {
  const named = h.parts.find((q) => q.visible !== false && HEAD_NAME.test(q.name.replace(/[_-]/g, " ")));
  if (named) return named;
  const hb = skeletonHeadBone(h);          // head art not named "head": the part bound to the head bone
  return hb ? h.parts.find((q) => q.visible !== false && q.bone === hb.id) : undefined;
};
export const rigHasHeadArt = (h: Animated) => h.kind === "rig" && !!rigHeadPart(h);
type HeadFrame = { x: number; y: number; r: number; rot: number; depth: number; m?: [number, number, number, number]; w?: number; back?: boolean };
function rigHeadFrame(h: RigLayer, project: Project, t: number, cam: Projector): HeadFrame | null {
  const part = rigHeadPart(h);
  if (!part) {
    // a custom skeleton with a head bone but no art on it: sit on the bone (its middle, half its length as the radius)
    const hb = skeletonHeadBone(h), pr0 = hb && rigPosed(h, project, t, cam, false), A = pr0 && hb ? pr0.J["h:" + hb.id] : null, B = pr0 && hb ? pr0.J["t:" + hb.id] : null;
    if (!A || !B) return null;
    return { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2, r: Math.max(1, Math.hypot(B.x - A.x, B.y - A.y) / 2), rot: Math.atan2(B.y - A.y, B.x - A.x) + Math.PI / 2, depth: A.depth };
  }
  const pr = rigPosed(h, project, t, cam, !isPosed(h) && !h.skeleton?.bones.length);
  const pp = pr && pr.parts.find((q) => q.part === part);
  if (!pr || !pp) return null;
  let B = headBoxCache.get(part.items);
  if (!B) {
    const pts = itemPoints(part.items);
    if (!pts.length) return null;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    B = { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 };
    headBoxCache.set(part.items, B);
  }
  const c = pp.map ? pp.map(B.cx, B.cy) : affApply(pp.aff, B.cx, B.cy);
  // a bend part's local 2x2 (14O): measured from its own map around the box centre, so the face follows a bent head like a rigid one
  const a: Aff = pp.map ? (() => { const q1 = pp.map!(B.cx + 1, B.cy), q2 = pp.map!(B.cx, B.cy + 1); return [q1[0] - c[0], q1[1] - c[1], q2[0] - c[0], q2[1] - c[1], c[0], c[1]] as Aff; })() : pp.aff;
  const up: [number, number] = [-a[2], -a[3]];                        // where the art's "up" points on screen
  const wpx = Math.hypot(a[0], a[1]) * B.w;
  const J0 = Object.values(pr.J)[0];
  // 14O: the head art's own 2x2 (position, turn, scale, flip, camera projection of its layer) so the face kit is drawn rigidly with it
  return { x: c[0], y: c[1], r: wpx / 2, rot: Math.atan2(up[0], -up[1]), depth: pr.J.neck?.depth ?? J0?.depth ?? 0, m: [a[0], a[1], a[2], a[3]], w: B.w, back: pp.card?.back };
}
// where a face kit sits: on its host's head (a rig: the head art's box; a character: its head circle) or free in the scene
export function kitHeadOf(host: Animated, project: Project, t: number, cam: Projector) {
  return (host.kind === "rig" ? rigHeadFrame(host, project, t, cam) : null) || headOf(host, project, t, cam);
}
export function kitPlaceOf(l: FaceKitLayer, project: Project, t: number, cam: Projector): { x: number; y: number; s: number; rot: number; depth: number; m?: [number, number, number, number]; back?: boolean } | null {
  const host = l.attach ? project.layers.find((q) => q.id === l.attach!.layer) as Animated | undefined : undefined;
  if (host && (host.kind === "character" || host.kind === "rig")) {
    const h = kitHeadOf(host, project, t, cam);
    if (h) {
      const hm = (h as HeadFrame).m, hw = (h as HeadFrame).w, k = hm && hw ? (hw / 2 / Math.max(1, l.radius)) * l.scale : 0;
      return { x: h.x, y: h.y, s: (h.r / Math.max(1, l.radius)) * l.scale, rot: h.rot, depth: h.depth - 0.01, m: hm && k ? [hm[0] * k, hm[1] * k, hm[2] * k, hm[3] * k] : undefined, back: (h as HeadFrame).back };
    }
  }
  const c = cam.project([l.x, l.y, l.z]);
  return c ? { x: c.x, y: c.y, s: c.s * l.scale, rot: 0, depth: c.depth } : null;
}
function faceHitPath(p: { x: number; y: number; s: number }): VPath {
  const r = 85 * p.s;
  return { closed: true, nodes: [[0, -1], [1, 0], [0, 1], [-1, 0]].map(([a, b]) => ({ x: p.x + a * r, y: p.y + b * r, ix: 0, iy: 0, ox: 0, oy: 0 })) };
}

export const RING_DROP = 26;                       // how far below the feet the selection ring sits (scaled)
// Renders one frame. Returns character hit info for viewport picking.
// the 3D object (not a set) under a canvas pixel of the last GPU frame
export const pickModelAt = (x: number, y: number, cw: number, ch: number): string | null => (ST ? ST.pickModel(x, y, cw, ch) : null);
export const modelCornersOf = (layer: string): V3[] | null => (ST ? ST.modelCorners(layer) : null);
export function renderFrame(ctx: CanvasRenderingContext2D, project: Project, t: number, opts: RenderOpts = {}): CharHit[] {
  MM?.newFrame();                       // 3D sets: one render (picture + depth) per frame, reused by the cover passes
  SK_FRAME = new Map();
  try {
    let hits: CharHit[];
    const tr = !opts.noTransition && canLight() ? transitionAt(project.shots, t) : null;
    if (tr) {
      // a transition between two shots: the frame with the outgoing camera and with the incoming one, mixed
      const W = ctx.canvas.width, H = ctx.canvas.height, base = ctx.getTransform();
      const A = transBuf(0, W, H), B = transBuf(1, W, H), a = A.getContext("2d")!, b = B.getContext("2d")!;
      a.setTransform(base); renderFrameInner(a, project, t, { ...opts, camT: tr.T - 1e-3 });
      b.setTransform(base); hits = renderFrameInner(b, project, t, { ...opts, camT: tr.T + 1e-4 });
      ctx.clearRect(0, 0, project.width, project.height);
      drawTransition(ctx, A, B, W, H, tr.kind, tr.u);
    } else hits = renderFrameInner(ctx, project, t, opts);
    if (!opts.noCaptions && project.layers.some((l) => l.kind === "caption")) { const m = ctx.getTransform(); drawCaptions(ctx, project, t); ctx.setTransform(m); }
    return hits;
  } finally { SK_FRAME = null; }
}
const TRANS: HTMLCanvasElement[] = [];
function transBuf(i: number, w: number, h: number) {
  let c = TRANS[i];
  if (!c) { c = document.createElement("canvas"); TRANS[i] = c; }
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } else { const x = c.getContext("2d")!; x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, w, h); }
  return c;
}
// per-part draw mode for the light passes: a part skipped (not casting a shadow) or erased (to find the
// visible pixels of the parts that do not take light). null = draw everything.
type PartMode = "draw" | "skip" | "erase";
let NO_CAST = false;
let PART_MODE: ((name: string) => PartMode) | null = null;
function withMode(ctx: CanvasRenderingContext2D, name: string, f: () => void) {
  const m = PART_MODE ? PART_MODE(name) : "draw";
  if (m === "skip") return;
  if (m === "draw") { f(); return; }
  ctx.save(); ctx.globalCompositeOperation = "destination-out"; f(); ctx.restore();
}
// is a character in the scene at t (a story's shots bring characters in and out)
export const isShown = (l: { show?: Key<number>[] }, t: number) => !l.show?.length || evalKeys(l.show, t, 1) >= 0.5;
// a character's head in world space (a camera can follow it)
export function headWorld(h: Animated, project: Project, t: number): V3 | null {
  if (h.kind === "character") return skeletonAt(h, project, t).j.headC as V3;
  if (h.kind === "rig" && !h.skeleton?.bones.length) {
    const sk = rigSkeleton(h, poseAt(h, t), placementOf(h, project, t), h.depth !== "3d", (k) => trackAt(h, k, t), h.tracks);
    const N = sk.j.neck as V3, T = sk.j.headTop as V3;
    return [(N[0] + T[0]) / 2, (N[1] + T[1]) / 2, (N[2] + T[2]) / 2];
  }
  const pl = placementOf(h, project, t);
  return [pl.x, pl.y, pl.z];
}
// a hand in world space ("R" / "L"), or between both hands
export function handWorld(h: Animated, project: Project, t: number, side: "R" | "L" | "both"): V3 | null {
  let J: Record<string, number[]>;
  if (h.kind === "character") J = skeletonAt(h, project, t).j as unknown as Record<string, number[]>;
  else if (h.kind === "rig" && !h.skeleton?.bones.length) J = rigSkeleton(h, poseAt(h, t), placementOf(h, project, t), h.depth !== "3d", (k) => trackAt(h, k, t), h.tracks).j as unknown as Record<string, number[]>;
  else return null;
  const g = (k: string) => (J["hand" + k] || J["wrist" + k]) as V3 | undefined;
  if (side === "both") { const a = g("R"), b = g("L"); return a && b ? [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2] : null; }
  return g(side) || null;
}
// any joint of a character in the world (the first of the names it has): neck, chest, hips, a hand, a foot…
export function jointWorld(h: Animated, project: Project, t: number, names: string[]): V3 | null {
  let J: Record<string, number[]>;
  if (h.kind === "character") J = skeletonAt(h, project, t).j as unknown as Record<string, number[]>;
  else if (h.kind === "rig" && !h.skeleton?.bones.length) J = rigSkeleton(h, poseAt(h, t), placementOf(h, project, t), h.depth !== "3d", (k) => trackAt(h, k, t), h.tracks).j as unknown as Record<string, number[]>;
  else return null;
  // rigs name the head by its top and the neck: its middle is between them
  if (!J.headC && J.headTop && J.neck) J = { ...J, headC: [(J.headTop[0] + J.neck[0]) / 2, (J.headTop[1] + J.neck[1]) / 2, (J.headTop[2] + J.neck[2]) / 2] };
  if (!J.neckTop && J.neck) J = { ...J, neckTop: J.neck };
  for (const n of names) if (J[n]) return J[n] as V3;
  return null;
}
// what the camera path needs from this project: the path shape in world space, and followed heads
export function syncCameraScene(project: Project) {
  camScene.paths.clear();
  for (const P of project.camera.paths || []) {
    const L = project.layers.find((l) => l.id === P.layer);
    if (L && L.kind === "shape" && L.paths[0]) {
      const r = (L.rotation * Math.PI) / 180, cr = Math.cos(r), sr = Math.sin(r);
      const w = mapPath(L.paths[0], (x, y) => [L.x + (x * cr - y * sr) * L.scale, L.y + (x * sr + y * cr) * L.scale]);
      camScene.paths.set(L.id, { flat: flatten(w, 1), z: L.z });
    }
  }
  camScene.follow = (id, tt) => { const h = project.layers.find((l) => l.id === id); return h && (h.kind === "character" || h.kind === "rig") ? headWorld(h as Animated, project, tt) : null; };
}
// depth of field: blur (frame px) for something at this depth; 0 = sharp
export function dofBlur(cs: { fstop?: number; focus?: number; dist: number }, depth: number, H: number): number {
  const f = cs.fstop || 0;
  if (f <= 0 || !isFinite(depth) || depth <= 0 || depth > 1e7) return 0;
  const focus = cs.focus && cs.focus > 0 ? cs.focus : cs.dist;
  const b = (H / 100) * (4 / f) * Math.abs(depth - focus) / depth;
  return Math.min(b, H * 0.03);
}
function renderFrameInner(ctx: CanvasRenderingContext2D, project: Project, t: number, opts: RenderOpts): CharHit[] {
  const W = project.width, H = project.height;
  const base = ctx.getTransform();
  ctx.clearRect(0, 0, W, H);
  if (!opts.transparent && project.background) { ctx.fillStyle = project.background; ctx.fillRect(0, 0, W, H); }
  syncCameraScene(project);
  const cs = cameraStateAt(project.camera, opts.camT ?? t);
  const cam = opts.cam ?? makeProjector(cs, W, H);
  NO_CAST = !!opts.noCast;
  facePartsPass(project, t, cam);
  // host = the character a face / held object belongs to: it sorts next to that character
  // (not by its own point, which flips in front of / behind the body for a few frames)
  const litDone = new Set<string>();      // 14M: groups already drawn as one lit object this frame
  const items: { depth: number; model?: import("./stage").ModelPlace; plane?: import("./stage").CardPlane; draw: (c: CanvasRenderingContext2D) => void; env?: (c: CanvasRenderingContext2D, far: number) => void; host?: string; front?: boolean; face?: boolean; mid?: boolean; who?: Animated; lit?: { A: LitAnchor | null; mode: "full" | "tint" | "scene"; cast?: boolean; box?: [number, number, number, number]; form?: boolean }; ckey?: string; hit?: () => void }[] = [];
  const charH = (l: Animated) => { const P = charTypeOf(l); return ((P?.ul || 60) + (P?.ll || 60) + (P?.spine || 60) + (P?.neck || 10) + (P?.headR || 30) * 2) * (l.scale || 1); };
  const hostDepth: Record<string, number> = {};
  const hostFoot: Record<string, V3> = {};
  const heads: Record<string, ((c: CanvasRenderingContext2D) => void)[]> = {};     // faces drawn with their character's head
  const mids: Record<string, ((c: CanvasRenderingContext2D) => void)[]> = {};      // objects held between the body and the arms
  const rigHost = new Set(project.layers.filter((q) => q.kind === "rig" && q.visible && !q.skeleton?.bones.length).map((q) => q.id));
  const backs: { depth: number; draw: (c: CanvasRenderingContext2D) => void }[] = [];   // screen-fixed backgrounds: far (small depth) first, so parallax layers stack by depth
  const hits: CharHit[] = [];
  // 14B: ambient motion on any layer: the layer is drawn through a transform about its pivot (sway / bend turn it,
  // pulse scales it, flicker / twinkle fade it, a path carries it). Draw code sets its own transform from `base`, so the
  // transform is folded into every setTransform while it draws.
  const pathFlats = new Map<string, { flat: Flat; z: number } | null>();
  const pathOf = (id: string) => {
    if (!pathFlats.has(id)) {
      const L = project.layers.find((q) => q.id === id);
      if (L && L.kind === "shape" && L.paths[0]) {
        const r = (L.rotation * Math.PI) / 180, cr = Math.cos(r), sr = Math.sin(r);
        pathFlats.set(id, { flat: flatten(mapPath(L.paths[0], (x, y) => [L.x + (x * cr - y * sr) * L.scale, L.y + (x * sr + y * cr) * L.scale]), 1), z: L.z });
      } else pathFlats.set(id, null);
    }
    return pathFlats.get(id)!;
  };
  const amb = (l: { kind: string; ambient?: Ambient }, pivot: V3, draw: (c: CanvasRenderingContext2D) => void) => {
    const a = l.ambient;
    if (!a) return draw;
    const own = l.kind === "image";       // pictures turn / scale / bend / drift themselves; here they only get faded and carried along a path
    return (ctx: CanvasRenderingContext2D) => {
      const am = ambientAt(a, t), P = cam.project(pivot);
      if (!P) { draw(ctx); return; }
      let ox = 0, oy = 0, rot = own ? 0 : am.rot + (am.bend ? Math.atan(am.bend) * (180 / Math.PI) * 0.6 : 0);
      const sc = own ? 1 : am.scale;
      if (a.kind === "path" && a.path) {
        const G = pathOf(a.path);
        if (G && G.flat.length > 0) {
          const q = pointAt(G.flat, pathProgress(a, t)), Q = cam.project([q.x, q.y, G.z]);
          if (Q) { ox = Q.x - P.x; oy = Q.y - P.y; if (a.follow) rot += (Math.atan2(q.ty, q.tx) * 180) / Math.PI; }
        }
      }
      if (!ox && !oy && !rot && sc === 1 && am.alpha === 1) { draw(ctx); return; }
      const T = new DOMMatrix().translate(P.x + ox, P.y + oy).rotate(rot).scale(sc).translate(-P.x, -P.y);
      const run = (c: CanvasRenderingContext2D) => {
        const set = c.setTransform.bind(c);
        c.save();
        c.setTransform = ((...args: unknown[]) => { const q = args.length === 1 ? (args[0] as DOMMatrix) : new DOMMatrix(args as number[]); set(new DOMMatrix([q.a, q.b, q.c, q.d, q.e, q.f]).multiply(T)); }) as typeof c.setTransform;
        c.transform(T.a, T.b, T.c, T.d, T.e, T.f);
        try { draw(c); } finally { c.setTransform = set as typeof c.setTransform; c.restore(); }
      };
      if (am.alpha < 1 && typeof document !== "undefined") {
        // fade the whole layer as one picture (overlapping parts / mesh seams must not show through each other)
        const oc = document.createElement("canvas"); oc.width = ctx.canvas.width; oc.height = ctx.canvas.height;
        const o = oc.getContext("2d")!; o.setTransform(ctx.getTransform()); run(o);
        ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha *= am.alpha; ctx.drawImage(oc, 0, 0); ctx.restore();
      } else run(ctx);
    };
  };
  const hostById = new Map(project.layers.filter((q): q is Animated => q.kind === "character" || q.kind === "rig").map((q) => [q.id, q]));
  for (const l of project.layers) {
    if (!l.visible || l.kind === "audio" || l.kind === "light" || l.kind === "caption" || l.kind === "group" || hiddenByGroup(project, l)) continue;
    if (l.kind === "shape" && (l.guide || project.camera.paths?.some((q) => q.layer === l.id)) && !opts.guides) continue;   // a camera path is a guide
    if ((l.kind === "character" || l.kind === "rig") && !isShown(l, t)) continue;            // not in this shot
    if (l.kind === "prop" && l.helper) continue;                                              // colliders / force fields: editor only
    if (l.kind === "prop") { const a = activeAttach(l, t), h = a && hostById.get(a.layer); if (h && !isShown(h, t)) continue; }
    if ("attach" in l && l.attach && (l.kind === "facekit" || l.kind === "face" || l.kind === "facerig")) { const h = hostById.get(l.attach.layer); if (h && !isShown(h, t)) continue; }
    if (l.kind === "image" && ((l.t0 !== undefined && t < l.t0) || (l.t1 !== undefined && t >= l.t1))) continue;
    if (l.kind === "face") {
      const FM = faceMod();
      if (!FM) { void loadFace(); continue; }          // drawn once the packs have loaded
      const { facePlace, drawFace: drawFaceLayer } = FM;
      const place = facePlace(l, project, t, cam, (h) => headOf(h, project, t, cam));
      const fhost = l.attach ? project.layers.find((q) => q.id === l.attach!.layer) as Animated | undefined : undefined;
      if (place && fhost && (fhost.kind === "character" || fhost.kind === "rig") && (l.autoTurn ?? true)) place.turn = hostYaw(fhost, project, t, cam);
      if (place) items.push({ depth: place.depth, host: l.attach?.layer, front: true, face: true, lit: { A: null, mode: "tint" }, draw: (ctx: CanvasRenderingContext2D) => { drawFaceLayer(ctx, l, project, t, place, base); if (hits) hits.push({ id: l.id, head: { x: place.x, y: place.y, s: place.s, depth: place.depth }, joints: { head: { x: place.x, y: place.y, s: place.s, depth: 0 } }, ground: null, shape: [faceHitPath(place)], kind: "shape" }); } });
      continue;
    }
    if (l.kind === "facekit") {
      const FM = faceMod();
      if (!FM) { void loadFace(); continue; }
      const host = l.attach ? project.layers.find((q) => q.id === l.attach!.layer) as Animated | undefined : undefined;
      let kturn = 0;                                       // the face turns with the character (sphere)
      if (host && (host.kind === "character" || host.kind === "rig") && (l.sphere?.auto ?? true)) { kturn = hostYaw(host, project, t, cam); }
      const place0 = Math.abs(kturn) > 100 && host?.kind === "rig" ? null : kitPlaceOf(l, project, t, cam), place = place0 && place0.back ? null : place0;      // 14P: the back of a head card shows no face      // 14N: the back of a turned head shows no face
      const noHead = !!host && rigHasHeadArt(host);        // the rig draws its own head: the kit's head circle is only a size guide
      if (place) {
        const P = place;
        const fRot = (trackAt(l, "fk.face.rot", t) * Math.PI) / 180, fSx = trackAt(l, "fk.face.sx", t), fSy = trackAt(l, "fk.face.sy", t);   // the whole face layer: rotation, squash / stretch
        KIT_PLACE.set(l.id, { x: P.x, y: P.y, s: P.s, rot: P.rot + fRot, turn: kturn });
        items.push({ depth: P.depth, host: l.attach?.layer, front: true, face: true, lit: { A: null, mode: "tint" }, draw: (ctx: CanvasRenderingContext2D) => {
          ctx.save(); ctx.setTransform(base); ctx.translate(P.x, P.y);
          if (P.m) { ctx.transform(P.m[0], P.m[1], P.m[2], P.m[3], 0, 0); ctx.rotate(fRot); ctx.scale(fSx, fSy); } else { ctx.rotate(P.rot + fRot); ctx.scale(P.s * fSx, P.s * fSy); }      // 14O: with the head art's own matrix when it has one
          // wobble on expression changes: stretches about the neck (the bottom of the face), like the head
          const [wx, wy] = faceWobbleAt(l, t), Rn = l.radius;
          if (wx !== 1 || wy !== 1) { ctx.translate(0, Rn); ctx.scale(wx, wy); ctx.translate(0, -Rn); }
          const warp = { bulge: trackAt(l, "fk.face.bulge", t), taper: trackAt(l, "fk.face.taper", t), bend: trackAt(l, "fk.face.bend", t) };
          const W = (F: ReturnType<typeof FM.kitFrame>) => FM.warpFrame(F, Rn, warp);
          const sw = swapsFor(project, l.id, t);
          if (sw) {
            // the face without expressions / blinks: what a shape used as a part is fitted to
            const calm = { ...l, poseKeys: {}, blinks: [], blink: { ...l.blink, auto: false }, tracks: Object.fromEntries(Object.entries(l.tracks).filter(([k]) => !/\.close$|^fk\.x\./.test(k))) };
            FM.drawKit(ctx, W(FM.kitFrame(l, t, project.fps, { turn: kturn })), { swaps: sw, rest: W(FM.kitFrame(calm, t, project.fps, { turn: kturn })), t }, noHead);
          } else FM.drawKit(ctx, W(FM.kitFrame(l, t, project.fps, { turn: kturn })), undefined, noHead);
          ctx.restore();
          if (hits) hits.push({ id: l.id, head: { x: P.x, y: P.y, s: P.s, depth: P.depth }, joints: { head: { x: P.x, y: P.y, s: P.s, depth: 0 } }, ground: null, shape: [FM.kitHitPath(P.x, P.y, P.s, l.radius)], kind: "shape" });
        } });
      }
      continue;
    }
    if (l.kind === "facerig") {
      const FM = faceMod();
      if (!FM) { void loadFace(); continue; }
      let place: { x: number; y: number; s: number; rot: number; depth: number } | null = null, yaw = 0;
      const host = l.attach ? project.layers.find((q) => q.id === l.attach!.layer) as Animated | undefined : undefined;
      if (host && (host.kind === "character" || host.kind === "rig")) {
        const h = headOf(host, project, t, cam);
        if (h) place = { x: h.x, y: h.y, s: (h.r / 100) * l.scale, rot: h.rot, depth: h.depth - 0.01 };
        if (l.autoTurn) yaw = hostYaw(host, project, t, cam);
      }
      if (!place) { const c = cam.project([l.x, l.y, l.z]); place = c ? { x: c.x, y: c.y, s: c.s * l.scale, rot: 0, depth: c.depth } : null; }
      if (place) {
        const P = place;
        items.push({ depth: P.depth, host: l.attach?.layer, front: true, face: true, lit: { A: null, mode: "tint" }, draw: (ctx: CanvasRenderingContext2D) => {
          ctx.save(); ctx.setTransform(base); ctx.translate(P.x, P.y); ctx.rotate(P.rot); ctx.scale(P.s, P.s);
          FM.drawFaceRig(ctx, l, t, yaw);
          ctx.restore();
          if (hits) hits.push({ id: l.id, head: { x: P.x, y: P.y, s: P.s, depth: P.depth }, joints: { head: { x: P.x, y: P.y, s: P.s, depth: 0 } }, ground: null, shape: [FM.rigHitPath(P.x, P.y, P.s)], kind: "shape" });
        } });
      }
      continue;
    }
    if (l.kind === "prop" && l.cloth) {
      // cloth (10E): the simulated chain as a ribbon facing the camera, next to its host (behind for a cape)
      const C = l.cloth, fi = Math.max(0, Math.min(C.frames.length - 1, Math.round((t - C.t0) * C.fps)));
      const fr = C.frames[fi]; if (!fr) continue;
      const pts: Projected[] = [];
      for (let i = 0; i + 2 < fr.length; i += 3) { const q = cam.project([fr[i], fr[i + 1], fr[i + 2]]); if (q) pts.push(q); }
      if (pts.length < 2) continue;
      const att = l.attach, hd = att ? hostDepth[att.layer] : undefined;
      const depth = hd !== undefined ? hd + (att!.order === "back" ? 2 : att!.order === "front" ? -2 : 0.5) : pts[0].depth;
      items.push({ depth, host: att?.layer, front: att?.order === "front" ? true : att?.order === "back" ? false : undefined, lit: { A: null, mode: "tint" }, draw: (ctx: CanvasRenderingContext2D) => {
        const L2: [number, number][] = [], R2: [number, number][] = [];
        pts.forEach((q, i) => {
          const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dx = b.x - a.x, dy = b.y - a.y, dl = Math.hypot(dx, dy) || 1;
          const u = i / (pts.length - 1), w = (C.width * q.s * (1 - (1 - C.taper) * u) * (C.kind === "cape" ? 1 + 0.6 * u : 1)) / 2;
          L2.push([q.x - (dy / dl) * w, q.y + (dx / dl) * w]); R2.push([q.x + (dy / dl) * w, q.y - (dx / dl) * w]);
        });
        ctx.save(); ctx.setTransform(base);
        ctx.beginPath(); L2.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); for (let i = R2.length - 1; i >= 0; i--) ctx.lineTo(R2[i][0], R2[i][1]); ctx.closePath();
        ctx.fillStyle = C.color; ctx.fill();
        // folds: a darker line down the middle, an outline in the art's style
        ctx.strokeStyle = "rgba(0,0,0,0.18)"; ctx.lineWidth = Math.max(1, pts[0].s * 3); ctx.beginPath(); pts.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y))); ctx.stroke();
        ctx.strokeStyle = C.outline; ctx.lineWidth = Math.max(1.5, pts[0].s * 5); ctx.lineJoin = "round";
        ctx.beginPath(); L2.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); for (let i = R2.length - 1; i >= 0; i--) ctx.lineTo(R2[i][0], R2[i][1]); ctx.closePath(); ctx.stroke();
        ctx.restore();
      } });
      continue;
    }
    if (l.kind === "prop" && l.model) {
      // a 3D model: its base point (free: x / y / z; held: the joint), drawn already lit by three.js
      const att = activeAttach(l, t), hostL = att ? project.layers.find((q) => q.id === att.layer) as Animated | undefined : undefined;
      const Wp = propWorld(project, l, t, cam);
      if (!Wp) continue;
      const at = Wp.pos;
      const c = cam.project(at), op = l.tracks.opacity?.length ? trackAt(l, "opacity", t) : 1;
      // (a set surrounds the camera: its anchor can be behind it and the set still fills the view)
      if ((!c && !l.model.env) || op <= 0.01) continue;
      const M = l.model, sc = l.tracks.scale?.length ? trackAt(l, "scale", t) : 1;
      // a set clears only what blocks the lens (within ~1.5 m of the camera); M.clear: 0 = keep everything
      const clearPx = M.clear !== undefined ? M.clear * (project.units || 180) : M.env ? 1.5 * (project.units || 180) : 0;
      // the characters: the set keeps the lines from the camera to them clear of foreground clutter
      const targets: V3[] = M.env && M.clear !== 0 ? project.layers.filter((q): q is Animated => (q.kind === "character" || q.kind === "rig") && q.visible).map((q) => { const pl = placementOf(q, project, t); return [pl.x, pl.y - 1.1 * (project.units || 180), pl.z] as V3; }) : [];
      const paint = (ctx: CanvasRenderingContext2D, far?: number) => {
        if (!MM) { void modelsMod(); return; }
        ctx.save(); ctx.globalAlpha = op;
        MM.drawModel(ctx, M.src, at, M.size * sc, { yaw: trackAt(l, "ry", t), pitch: trackAt(l, "rx", t), roll: Wp.rot }, cam, W, H, canLight() ? lightRigAt(project, t) : null, M.anchor, !!M.env, clearPx, far, targets, M.piece, [l.tracks.sx?.length ? trackAt(l, "sx", t) : 1, l.tracks.sy?.length ? trackAt(l, "sy", t) : 1]);
        ctx.restore();
      };
      // a set: drawn behind everything, and again in front of each character / object for the parts nearer the camera
      const model = { layer: l.id, src: M.src, at, size: M.size * sc, rot: { yaw: trackAt(l, "ry", t), pitch: trackAt(l, "rx", t), roll: Wp.rot }, anchor: M.anchor, piece: M.piece, env: !!M.env, clear: clearPx, targets, opacity: op,
        squash: [l.tracks.sx?.length ? trackAt(l, "sx", t) : 1, l.tracks.sy?.length ? trackAt(l, "sy", t) : 1] as [number, number] };
      items.push({ depth: M.env ? 2e8 : att && hostL && hostDepth[hostL.id] !== undefined ? hostDepth[hostL.id] - 1e-3 : c ? c.depth : 1e9, host: att?.layer, model, draw: (ctx) => paint(ctx), ...(M.env && M.occlude !== false ? { env: (ctx: CanvasRenderingContext2D, far: number) => paint(ctx, far) } : {}) });
      continue;
    }
    if (l.kind === "prop") {
      const f = propFrame(project, l, t, cam);
      const att = activeAttach(l, t);
      const sc = trackAt(l, "scale", t) || 1, ph = Math.max(10, l.h * sc);
      const hostL = att ? project.layers.find((q) => q.id === att.layer) as Animated | undefined : undefined;
      const hp = hostL && (hostL.kind === "character" || hostL.kind === "rig") ? placementOf(hostL, project, t) : null;
      const pA: LitAnchor = hp ? { foot: [hp.x, hp.y, hp.z], size: charH(hostL!) * 0.4, s: 1 } : { foot: [trackAt(l, "x", t), trackAt(l, "y", t) + ph / 2, trackAt(l, "z", t)], size: ph, s: 1 };
      const plain = !!l.fx || !!l.unlit || (l.blend && l.blend !== "normal");
      items.push({ depth: f ? f.depth : 1e9, host: att?.layer, plane: { kind: "screen", at: [trackAt(l, "x", t), trackAt(l, "y", t), trackAt(l, "z", t)] }, mid: att?.order === "between", front: f ? undefined : true, lit: plain ? undefined : { A: pA, mode: "full" }, draw: att ? (ctx: CanvasRenderingContext2D) => { const q = drawProp(ctx, project, l, t, cam, base, getImage, f); if (q && hits) hits.push({ id: l.id, head: { x: 0, y: 0, s: 1, depth: 0 }, joints: {}, ground: null, shape: [q], kind: "shape" }); } : amb(l, [trackAt(l, "x", t), trackAt(l, "y", t) + ph / 2, trackAt(l, "z", t)], (ctx: CanvasRenderingContext2D) => { const q = drawProp(ctx, project, l, t, cam, base, getImage, f); if (q && hits) hits.push({ id: l.id, head: { x: 0, y: 0, s: 1, depth: 0 }, joints: {}, ground: null, shape: [q], kind: "shape" }); }) });
      continue;
    }
    if (l.kind === "image" && l.fit === "cover") {
      // a background: fills the frame, always behind everything; follows the camera by its parallax Depth (none = ignores it)
      backs.push({ depth: l.depth || 0, draw: (ctx: CanvasRenderingContext2D) => { const im = getImage(l.src); if (!im) return; const r = parallaxRect(l.w, l.h, W, H, parallaxFor(l.depth, cs, W, H), l.overscan), am = ambientAt(l.ambient, t);
        ctx.save(); ctx.setTransform(base); ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip(); ctx.globalAlpha *= am.alpha;
        // sway / pulse turn and scale around the frame's bottom centre (the "ground")
        if (am.rot || am.scale !== 1) { ctx.translate(W / 2, H); ctx.rotate((am.rot * Math.PI) / 180); ctx.scale(am.scale, am.scale); ctx.translate(-W / 2, -H); }
        if (am.bend) { const N = 32; for (let i = 0; i < N; i++) { const v = (i + 0.5) / N, sy = (i / N) * l.h, sh = l.h / N, dy = r.y + (i / N) * r.h; ctx.drawImage(im, 0, sy, l.w, Math.min(l.h - sy, sh + 1), r.x + am.bend * r.h * (1 - v) * (1 - v), dy, r.w, r.h / N + 1); } }   // mesh bend: strips lean more toward the top
        else if (am.dx) { const w = r.w; let x = r.x + (am.dx % w); if (x > 0) x -= w; for (; x < W; x += w) ctx.drawImage(im, x, r.y, r.w, r.h); }   // drift loops: the picture tiles
        else ctx.drawImage(im, r.x, r.y, r.w, r.h);
        ctx.restore(); } });
      continue;
    }
    if (l.kind === "image") {
      // depth measured at the ground (like a character's feet): a tilted camera must not bring a tall backdrop in front
      const c = cam.project([l.x, project.groundY ?? l.y, l.z]);
      items.push({ depth: l.plane === "floor" ? 1e8 : c ? c.depth : 1e9, plane: l.plane === "floor" ? { kind: "floor", y: project.groundY ?? l.y } : { kind: "stand", foot: [l.x, project.groundY ?? l.y, l.z] }, lit: { A: null, mode: "scene" }, draw: amb(l, [l.x, project.groundY ?? l.y, l.z], (ctx: CanvasRenderingContext2D) => drawImage(ctx, l, cam, base, project.groundY, t)) });
    } else if (l.kind === "shape") {
      if (l.feature && project.layers.some((q) => q.id === l.feature!.layer && q.visible && (q.kind === "facekit" || q.kind === "face"))) continue;   // drawn as part of that face
      let E = shapeAt(l, project, t);   // 14E: keyframes, parallax depth, shape keys (unchanged layer when it has none)
      if (E.bleed) { const fr = frameInLayer(E, cam, W, H); if (fr) E = bleedPaths(E, fr); }   // 14F: backdrop rectangles always cover the view
      const c = cam.project([E.x, E.y, E.z]);
      // 14M: "Light as one object": the object layers of a group are drawn on ONE buffer and lit once (one shade across the group's box, one cast shadow);
      // a single object layer gets the same whole-shape shade over its own box
      const objectRole = !!E.looks?.length && shapeLightRole(E) === "object";
      const LG = objectRole ? litGroupOf(project, l) : null;
      if (LG) {
        if (litDone.has(LG.id)) continue;
        litDone.add(LG.id);
        const objs = (m: ShapeLayer) => { const q = shapeAt(m, project, t); return shapeLightRole(q) === "object"; };
        const mem = litMembers(project, LG, objs).filter((m) => !hiddenByGroup(project, m) && !(m.feature && project.layers.some((q) => q.id === m.feature!.layer && q.visible && (q.kind === "facekit" || q.kind === "face"))));
        const Es = mem.map((m) => { let e = shapeAt(m, project, t); if (e.bleed) { const fr = frameInLayer(e, cam, W, H); if (fr) e = bleedPaths(e, fr); } return e; });
        const box = unionBox(Es, cam);
        const As = Es.map((e) => shapeLightAnchor(e)), bottom = As.reduce((a, b) => (b.foot[1] > a.foot[1] ? b : a), As[0]);
        const top = Math.min(...As.map((a) => a.foot[1] - a.size)), A: LitAnchor = { foot: [As.reduce((q, a) => q + a.foot[0], 0) / As.length, bottom.foot[1], bottom.foot[2]], size: Math.max(1, bottom.foot[1] - top), s: 1, full: true };
        const depths = Es.map((e) => { const q = cam.project([e.x, e.y, e.z]); return q ? q.depth : 1e9; });
        items.push({ ckey: Es.some((e) => e.ambient) ? undefined : "g:" + Es.map((e) => shapeSig(e, t)).join("#"), hit: () => { if (hits) for (const e of Es) { const sp = shapeSp(e, cam); if (sp && (e.opacity ?? 1) > 0) hits.push({ id: e.id, head: { x: 0, y: 0, s: sp.s, depth: 0 }, joints: {}, ground: null, shape: sp.paths, kind: "shape" }); } }, depth: Math.min(...depths) - 0.001, plane: { kind: "screen", at: [Es[0].x, Es[0].y, Es[0].z] }, lit: { A, mode: "full", cast: Es.some((e) => !e.noCast), box: box || undefined, form: true }, draw: (ctx: CanvasRenderingContext2D) => { for (const e of Es) amb(e, [e.x, e.y, e.z], (cx: CanvasRenderingContext2D) => drawShape(cx, e, cam, t, hits))(ctx); } });
        continue;
      }
      const oneBox = objectRole ? unionBox([E], cam) : null;
      const lit0 = E.looks?.length ? shapeLighting(E) : E.unlit ? undefined : { A: null, mode: "tint" as const };
      items.push({ ckey: E.looks?.length && !E.ambient && lit0 && oneBox ? "s:" + shapeSig(E, t) : undefined, hit: () => { const sp = shapeSp(E, cam); if (hits && sp && (E.opacity ?? 1) > 0) hits.push({ id: E.id, head: { x: 0, y: 0, s: sp.s, depth: 0 }, joints: {}, ground: null, shape: sp.paths, kind: "shape" }); }, depth: c ? c.depth - 0.001 : 1e9, plane: { kind: "screen", at: [E.x, E.y, E.z] }, lit: lit0 && oneBox ? { ...lit0, box: oneBox, form: E.lightOne !== false } : lit0, draw: amb(E, [E.x, E.y, E.z], (ctx: CanvasRenderingContext2D) => drawShape(ctx, E, cam, t, hits)) });
    } else if (l.kind === "rig") {
      const pl = placementOf(l, project, t);
      const c = cam.project([pl.x, pl.y, pl.z]);
      if (c) hostDepth[l.id] = c.depth;
      hostFoot[l.id] = [pl.x, pl.y, pl.z];
      items.push({ depth: c ? c.depth : 1e9, who: l, plane: { kind: "stand", foot: [pl.x, pl.y, pl.z] }, lit: { A: { foot: [pl.x, pl.y, pl.z], size: charH(l), s: 1 }, mode: "full", cast: true }, draw: amb(l, [pl.x, pl.y, pl.z], (ctx: CanvasRenderingContext2D) => drawRig(ctx, l, project, t, cam, opts, base, hits, heads[l.id] ? (cc?: CanvasRenderingContext2D) => { for (const f of heads[l.id]) f(cc || ctx); } : undefined, mids[l.id] ? () => { for (const f of mids[l.id]) f(ctx); } : undefined)) });
    } else {
      const pl = placementOf(l, project, t);
      const c = cam.project([pl.x, pl.y, pl.z]);
      if (c) hostDepth[l.id] = c.depth;
      hostFoot[l.id] = [pl.x, pl.y, pl.z];
      items.push({ depth: c ? c.depth : 1e9, who: l, plane: { kind: "stand", foot: [pl.x, pl.y, pl.z] }, lit: { A: { foot: [pl.x, pl.y, pl.z], size: charH(l), s: 1 }, mode: "full", cast: true }, draw: amb(l, [pl.x, pl.y, pl.z], (ctx: CanvasRenderingContext2D) => drawCharacter(ctx, l, project, t, cam, opts, hits, heads[l.id] ? () => { for (const f of heads[l.id]) f(ctx); } : undefined)) });
    }
  }
  // a face on a character is part of its head: drawn in the character's own order (arms in front cover it)
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i];
    if (it.face && it.host && hostDepth[it.host] !== undefined) { (heads[it.host] = heads[it.host] || []).unshift(it.draw); items.splice(i, 1); }
    else if (it.mid && it.host && rigHost.has(it.host)) { (mids[it.host] = mids[it.host] || []).unshift(it.draw); items.splice(i, 1); }
  }
  for (const it of items) {
    const hd = it.host !== undefined ? hostDepth[it.host] : undefined;
    if (hd === undefined) continue;
    const front = it.front ?? it.depth <= hd + 12;                    // a held object goes behind only when its hand clearly is
    it.depth = hd + (front ? -1e-3 : 1e-3);
  }
  items.sort((a, b) => b.depth - a.depth);
  backs.sort((a, b) => a.depth - b.depth);                       // stable: equal depths keep their layer order
  for (const b of backs) b.draw(ctx);
  // 12A: with 3D models in the frame, one GPU scene: models as scene objects, everything else as cards at its depth
  const flatRigs = items.filter((q) => q.who?.kind === "rig" && q.who.depth !== "3d").map((q) => q.who as RigLayer);
  const angled = Math.abs(cam.forward[0]) > 0.02 || Math.abs(cam.forward[1]) > 0.35;      // the camera turned off the comp's front
  if (opts.gpu !== false && ST && MM && !opts.cam && (items.some((q) => q.model) || (flatRigs.length && angled) || opts.gpu === true) && ST.stageOK()) {
    const rig = !opts.noLights && canLight() ? lightRigAt(project, t) : null;
    if (rig && !opts.transparent) tintScene(ctx, rig);
    const zoomF = Math.hypot(base.a, base.b) || 1;
    const blurOf = (it: { depth: number }) => (canLight() ? dofBlur(cs, it.depth, H) * zoomF : 0);
    let reach = 4000;
    for (const it of items) if (it.model) reach = Math.max(reach, Math.hypot(cam.pos[0] - it.model.at[0], cam.pos[1] - it.model.at[1], cam.pos[2] - it.model.at[2]) + it.model.size * 1.6);
    const env = items.find((q) => q.model?.env)?.model;
    const castCards = !!(rig?.key?.cast && rig.key.castOp > 0.01 && flatRigs.length);
    const firstFoot = flatRigs.length ? placementOf(flatRigs[0], project, t) : null;
    ST.beginFrame({ cam, W, H, base, cw: ctx.canvas.width, ch: ctx.canvas.height, quality: MM.getQuality(), rig, shadows: !!env, reach, focus: env?.at ?? (firstFoot ? [firstFoot.x, firstFoot.y, firstFoot.z] : undefined), ground: env ? undefined : project.groundY });
    let order = 0;
    resetBuffers();
    const carded = new Set(flatRigs.map((q) => q.id));
    for (const it of items) {
      if (it.model) { ST.addModel({ ...it.model, highlight: !!opts.guides && opts.selection === it.model.layer }); continue; }
      if (it.host && carded.has(it.host) && it.who?.id !== it.host) continue;          // drawn on its character's card
      if (it.who && carded.has(it.who.id)) { worldCard(it.who as RigLayer, project, t, cam, base, opts, order++, castCards && rig?.key ? { dir: rig.key.dir, ground: placementOf(it.who, project, t).y, color: rig.key.shadow, opacity: Math.min(1, rig.key.castOp * Math.min(1, rig.key.strength)) } : null, hits, ctx.canvas.width, ctx.canvas.height); continue; }
      const mark = resetBuffers.mark();
      const L = layerOf(it, ctx, base, cam, it.lit ? rig : null, blurOf);
      if (L) {
        // where it stands: its own foot, its host's (held things, faces, cloth), or its point in the air
        const plane = it.host && hostFoot[it.host] ? { kind: "stand" as const, foot: hostFoot[it.host] } : it.plane || { kind: "screen" as const, at: [cam.pos[0] + cam.forward[0] * it.depth, cam.pos[1] + cam.forward[1] * it.depth, cam.pos[2] + cam.forward[2] * it.depth] as V3 };
        if (L.shadow && plane.kind === "stand") {
          const m = { x0: 0, y0: 0, x1: 0, y1: 0 };
          L.shadow(null, 0, 0, m);
          const sx = Math.max(0, Math.floor(m.x0)), sy = Math.max(0, Math.floor(m.y0)), sw = Math.min(ctx.canvas.width, Math.ceil(m.x1)) - sx, sh = Math.min(ctx.canvas.height, Math.ceil(m.y1)) - sy;
          if (sw > 2 && sh > 2) { const c = ST.cardCanvas(sw, sh); L.shadow(c.getContext("2d")!, sx, sy); ST.addCard(sx, sy, sw, sh, { kind: "floor", y: plane.foot[1] }, order++); }
        }
        const c = ST.cardCanvas(L.bw, L.bh), x = c.getContext("2d")!;
        if (L.blur >= 0.4) x.filter = `blur(${L.blur.toFixed(1)}px)`;
        x.drawImage(L.buf, 0, 0); x.filter = "none";
        ST.addCard(L.x0, L.y0, L.bw, L.bh, plane, order++);
      }
      resetBuffers.release(mark);
    }
    ST.endFrame(ctx);
    return finishFrame(ctx, project, t, cam, base, rig, opts, hits);
  }
  // 2D in a 3D world: after each character or object, the parts of each 3D
  // set nearer the camera than it are drawn again over it, so a car or a tree in front covers it
  const envs = items.filter((q) => q.env);
  const occlude = (i: number, c: CanvasRenderingContext2D) => {
    if (!envs.length) return;
    const it = items[i];
    if (it.env || it.depth >= 1e8 || it.depth <= 0) return;
    const nx = items[i + 1];
    if (nx && !nx.env && nx.depth > 0 && nx.depth < 1e8 && Math.abs(nx.depth - it.depth) < 1 && nx.host === it.host) return;   // exactly the same depth (parts of one thing): one pass
    for (const e of envs) e.env!(c, it.depth);
  };
  const rig = !opts.noLights && canLight() ? lightRigAt(project, t) : null;
  { const fk = JSON.stringify([cs, rig, W, H, base.a, base.b, base.c, base.d, base.e, base.f, ctx.canvas.width, ctx.canvas.height, !!opts.noCast, !!opts.transparent]); if (fk !== LIT_FRAME) { LIT_CACHE.clear(); LIT_FRAME = fk; } }
  const zoomF = Math.hypot(base.a, base.b) || 1;
  const blurOf = (it: { depth: number }) => (canLight() ? dofBlur(cs, it.depth, H) * zoomF : 0);
  if (!rig) {
    resetBuffers();
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const b = blurOf(it);
      if (b < 0.4) { it.draw(ctx); occlude(i, ctx); continue; }
      // out of focus: drawn on its own buffer, then blurred onto the frame
      const mark = resetBuffers.mark(), buf = buffer(ctx.canvas.width, ctx.canvas.height), bx = buf.getContext("2d")!;
      bx.setTransform(base); it.draw(bx);
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.filter = `blur(${b.toFixed(1)}px)`; ctx.drawImage(buf, 0, 0); ctx.restore();
      resetBuffers.release(mark);
      occlude(i, ctx);
    }
    return hits;
  }
  // lit: each layer on its own buffer (same pixels as the canvas), shadow under it, then shaded
  resetBuffers();
  if (!opts.transparent) tintScene(ctx, rig);          // (multiply would paint a transparent frame)
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (!it.lit) { it.draw(ctx); occlude(i, ctx); continue; }
    const ck = it.ckey && !it.model && blurOf(it) < 0.4 ? it.ckey : null, hit = ck ? LIT_CACHE.get(ck) : undefined;
    if (hit) {          // unchanged since the last frame: the cached shadow + lit picture
      it.hit?.();
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
      if (hit.sh) ctx.drawImage(hit.sh.c, hit.sh.x, hit.sh.y);
      ctx.drawImage(hit.buf, hit.x0, hit.y0); ctx.restore();
      occlude(i, ctx);
      continue;
    }
    const mark = resetBuffers.mark();
    const L = layerOf(it, ctx, base, cam, rig, blurOf);
    if (L) {
      L.shadow?.(ctx, 0, 0);
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); if (L.blur >= 0.4) ctx.filter = `blur(${L.blur.toFixed(1)}px)`; ctx.drawImage(L.buf, L.x0, L.y0); ctx.restore();
      if (ck && L.blur < 0.4 && LIT_CACHE.size < 64) {
        const own = document.createElement("canvas"); own.width = L.bw; own.height = L.bh; own.getContext("2d")!.drawImage(L.buf, 0, 0);
        let sh: { c: HTMLCanvasElement; x: number; y: number } | undefined;
        if (L.shadow) {
          const m = { x0: 0, y0: 0, x1: 0, y1: 0 }; L.shadow(null, 0, 0, m);
          const sx = Math.max(0, Math.floor(m.x0)), sy = Math.max(0, Math.floor(m.y0)), sw = Math.min(ctx.canvas.width, Math.ceil(m.x1)) - sx, sh2 = Math.min(ctx.canvas.height, Math.ceil(m.y1)) - sy;
          if (sw > 2 && sh2 > 2) { const c2 = document.createElement("canvas"); c2.width = sw; c2.height = sh2; L.shadow(c2.getContext("2d")!, sx, sy); sh = { c: c2, x: sx, y: sy }; }
        }
        LIT_CACHE.set(ck, { buf: own, x0: L.x0, y0: L.y0, sh });
      }
    }
    resetBuffers.release(mark);
    occlude(i, ctx);
  }
  return finishFrame(ctx, project, t, cam, base, rig, opts, hits);
}
function finishFrame(ctx: CanvasRenderingContext2D, project: Project, t: number, cam: Projector, base: DOMMatrix, rig: LightRig | null, opts: RenderOpts, hits: CharHit[]): CharHit[] {
  if (rig && !opts.cam) { ctx.save(); ctx.setTransform(base); drawLightGlows(ctx, rig, cam); ctx.restore(); }
  if (opts.guides) for (const l of project.layers) {
    // lamps show where they are while editing (click to select)
    if (l.kind !== "light" || l.type !== "point" || !l.visible) continue;
    const pp = cam.project([trackAt(l, "x", t), trackAt(l, "y", t) + project.groundY, trackAt(l, "z", t)]);
    if (!pp) continue;
    ctx.save(); ctx.setTransform(base);
    ctx.beginPath(); ctx.arc(pp.x, pp.y, 11, 0, Math.PI * 2); ctx.fillStyle = l.color; ctx.fill();
    ctx.lineWidth = opts.selection === l.id ? 3 : 1.5; ctx.strokeStyle = opts.selection === l.id ? "#4fc3ff" : "#222"; ctx.stroke();
    ctx.restore();
    hits.push({ id: l.id, head: { ...pp, depth: 0 }, joints: { head: pp }, ground: null, shape: [faceHitPath({ x: pp.x, y: pp.y, s: 0.16 })], kind: "shape" });
  }
  return hits;
}

// a flat rig as a paper cut-out in the world (12A): drawn from straight in front of its facing (with its face, what
// it holds, its light) onto a card standing on its pose plane; the scene camera sees that card from wherever it is
function worldCard(l: RigLayer, project: Project, t: number, cam: Projector, base: DOMMatrix, opts: RenderOpts, order: number, cast: import("./stage").CardShadow | null, hits: CharHit[], cw: number, ch: number) {
  const pl = placementOf(l, project, t), foot: V3 = [pl.x, pl.y, pl.z];
  const fc = cam.project(foot);
  if (!fc) return;
  // its own camera: level, looking along its facing, as far away as the scene camera (same detail on screen)
  const y = (pl.yaw * Math.PI) / 180;
  const right: V3 = [Math.cos(y), 0, -Math.sin(y)], down: V3 = [0, 1, 0], forward: V3 = [Math.sin(y), 0, Math.cos(y)];
  const zoom = Math.hypot(base.a, base.b) || 1, dist = Math.max(200, fc.depth);
  // detail: a little finer than the screen (smooth edges); a character filling the frame keeps all of itself in the
  // card (less detail per pixel, never cropped)
  const P = charTypeOf(l), tall = ((P?.ul || 60) + (P?.ll || 60) + (P?.spine || 60) + (P?.neck || 10) + (P?.headR || 30) * 2) * (l.scale || 1);
  const focal = cam.focal * zoom * 1.5, k = focal / dist;
  const hh = tall * k, span = Math.max(32, hh * 2.4);
  // the card: the whole character, or (a close-up) only what the camera sees of it, so it never has to shrink
  let u0 = 0, v0 = 0, u1 = span, v1 = span;
  {
    const ccx = cam.cx ?? project.width / 2, ccy = cam.cy ?? project.height / 2, inv = base.inverse(), n = forward, pts: [number, number][] = [];
    for (const [px, py] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const q = inv.transformPoint(new DOMPoint(px * cw, py * ch));
      const dx = (q.x - ccx) / cam.focal, dy = (q.y - ccy) / cam.focal;
      const dir: V3 = [cam.forward[0] + cam.right[0] * dx + cam.down[0] * dy, cam.forward[1] + cam.right[1] * dx + cam.down[1] * dy, cam.forward[2] + cam.right[2] * dx + cam.down[2] * dy];
      const den = dot(dir, n);
      if (Math.abs(den) < 1e-4) { pts.length = 0; break; }
      const tt = dot([foot[0] - cam.pos[0], foot[1] - cam.pos[1], foot[2] - cam.pos[2]], n) / den;
      if (tt <= 0) { pts.length = 0; break; }
      const P2: V3 = [cam.pos[0] + dir[0] * tt, cam.pos[1] + dir[1] * tt, cam.pos[2] + dir[2] * tt];
      pts.push([span / 2 + dot([P2[0] - foot[0], 0, P2[2] - foot[2]], right) * k, span * 0.7 + (P2[1] - foot[1]) * k]);
    }
    if (pts.length === 4) {
      const m = span * 0.04;
      u0 = Math.max(0, Math.floor(Math.min(...pts.map((q) => q[0])) - m)); u1 = Math.min(span, Math.ceil(Math.max(...pts.map((q) => q[0])) + m));
      v0 = Math.max(0, Math.floor(Math.min(...pts.map((q) => q[1])) - m)); v1 = Math.min(span, Math.ceil(Math.max(...pts.map((q) => q[1])) + m));
      if (u1 - u0 < 8 || v1 - v0 < 8) return;                  // nothing of it in view
    }
  }
  const w = Math.ceil(u1 - u0), h = Math.ceil(v1 - v0), cx = span / 2 - u0, cy = span * 0.7 - v0;
  const pos: V3 = [foot[0] - forward[0] * dist, foot[1], foot[2] - forward[2] * dist];
  const home: Projector = { pos, forward, right, down, focal, cx, cy, project(q: V3) {
    const d: V3 = [q[0] - pos[0], q[1] - pos[1], q[2] - pos[2]], zc = dot(d, forward);
    if (zc < 1) return null;
    const s = focal / zc;
    return { x: cx + dot(d, right) * s, y: cy + dot(d, down) * s, s, depth: zc };
  } };
  // its layers: the rig, what is attached to it (faces, held 2D objects, cloth), and the lights
  const mine = (q: Project["layers"][number]) => q.id === l.id || q.kind === "light" || (q.kind !== "prop" || !q.model) && (("attach" in q && (q as { attach?: { layer: string } | null }).attach?.layer === l.id) || (q.kind === "prop" && activeAttach(q, t)?.layer === l.id));
  const sub = { ...project, width: w, height: h, background: "", layers: project.layers.filter(mine) } as Project;
  const c = ST!.worldCardCanvas(w, h), x = c.getContext("2d")!;
  x.setTransform(1, 0, 0, 1, 0, 0);
  const sh = renderFrameInner(x, sub, t, { ...opts, cam: home, gpu: false, transparent: true, noCaptions: true, noTransition: true, noCast: true, guides: false });
  NO_CAST = false;
  // the canvas' corners on the pose plane
  const at = (u: number, v: number): V3 => [foot[0] + right[0] * (u - cx) / k, foot[1] + (v - cy) / k, foot[2] + right[2] * (u - cx) / k];
  ST!.addWorldCard([at(0, 0), at(w, 0), at(0, h), at(w, h)], order, cast);
  // what the editor picks: the card's points seen by the scene camera (canvas comp px)
  const map = (q: { x: number; y: number; s: number; depth: number }) => { const r = cam.project(at(q.x, q.y)); return r ? { ...r } : { ...q, x: -1e6, y: -1e6 }; };
  for (const H of sh) {
    const box = H.box ? (() => { const a = map({ x: H.box![0], y: H.box![1], s: 1, depth: 0 }), b = map({ x: H.box![2], y: H.box![3], s: 1, depth: 0 }), c2 = map({ x: H.box![0], y: H.box![3], s: 1, depth: 0 }), d = map({ x: H.box![2], y: H.box![1], s: 1, depth: 0 }); return [Math.min(a.x, b.x, c2.x, d.x), Math.min(a.y, b.y, c2.y, d.y), Math.max(a.x, b.x, c2.x, d.x), Math.max(a.y, b.y, c2.y, d.y)] as [number, number, number, number]; })() : undefined;
    hits.push({ ...H, head: map(H.head), joints: Object.fromEntries(Object.entries(H.joints).map(([n, q]) => [n, map(q)])), ground: H.ground ? map(H.ground) : null, box,
      shape: H.shape?.map((pth) => ({ ...pth, nodes: pth.nodes.map((n) => { const a = map({ x: n.x, y: n.y, s: 1, depth: 0 }), i = map({ x: n.x + n.ix, y: n.y + n.iy, s: 1, depth: 0 }), o = map({ x: n.x + n.ox, y: n.y + n.oy, s: 1, depth: 0 }); return { ...n, x: a.x, y: a.y, ix: i.x - a.x, iy: i.y - a.y, ox: o.x - a.x, oy: o.y - a.y }; }) })) });
  }
}

// one thing in the frame on its own buffer: the area around it (a character is a small part of the frame), lit and
// shaded, its shadow ready to cast; x0 / y0: where the buffer sits on the canvas (px)
interface Layer { buf: HTMLCanvasElement; x0: number; y0: number; bw: number; bh: number; blur: number; shadow?: (dst: CanvasRenderingContext2D | null, ox: number, oy: number, measure?: { x0: number; y0: number; x1: number; y1: number }) => void }
type LayerItem = { depth: number; draw: (c: CanvasRenderingContext2D) => void; who?: Animated; lit?: { A: LitAnchor | null; mode: "full" | "tint" | "scene"; cast?: boolean; box?: [number, number, number, number]; form?: boolean } };
function layerOf(it: LayerItem, ctx: CanvasRenderingContext2D, base: DOMMatrix, cam: Projector, rig: LightRig | null, blurOf?: (it: { depth: number }) => number): Layer | null {
  const cw = ctx.canvas.width, chh = ctx.canvas.height, zoom = Math.hypot(base.a, base.b) || 1;
  if (!it.lit) it = { ...it, lit: { A: null, mode: "tint" } };
  if (!it.lit) return null;
  const A = it.lit.A ? { ...it.lit.A } : null;
  if (A) { const pr = cam.project(A.foot); if (pr) A.s = A.s * pr.s; }
  // the area around it only (its buffers, shading, rim and shadow): a character is a small part of the frame
  let x0 = 0, y0 = 0, bw = cw, bh = chh;
  if (A && !A.full) {
    const F = cam.project(A.foot), T = cam.project([A.foot[0], A.foot[1] - A.size, A.foot[2]]);
    if (F && T) {
      const P = (q: { x: number; y: number }) => [base.a * q.x + base.c * q.y + base.e, base.b * q.x + base.d * q.y + base.f];
      const [fx, fy] = P(F), [tx, ty] = P(T), hh = Math.max(8, Math.hypot(tx - fx, ty - fy));
      const l = Math.floor(Math.max(0, Math.min(fx, tx) - hh * 0.95)), r = Math.ceil(Math.min(cw, Math.max(fx, tx) + hh * 0.95));
      const tp = Math.floor(Math.max(0, Math.min(fy, ty) - hh * 0.45)), bt = Math.ceil(Math.min(chh, Math.max(fy, ty) + hh * 0.3));
      if (r - l > 4 && bt - tp > 4) { x0 = l; y0 = tp; bw = r - l; bh = bt - tp; }
      else return null;      // off screen
    }
  }
  // 14M (speed): a vector object (A.full) with a known box lives on a buffer the size of its box (+ stroke / band margin), not of the whole frame:
  // every lighting pass (shade, rim, shadow, multiply) was running over the full canvas for each of 20 layers
  if (A && A.full && it.lit.box && it.lit.mode === "full") {
    const B = it.lit.box, P = (X: number, Y: number): [number, number] => [base.a * X + base.c * Y + base.e, base.b * X + base.d * Y + base.f];
    const cs = [P(B[0], B[1]), P(B[2], B[1]), P(B[0], B[3]), P(B[2], B[3])], pad = 30 * zoom + 0.06 * Math.hypot(B[2] - B[0], B[3] - B[1]) * zoom;
    const l = Math.floor(Math.max(0, Math.min(...cs.map((q) => q[0])) - pad)), tp = Math.floor(Math.max(0, Math.min(...cs.map((q) => q[1])) - pad));
    const rr = Math.ceil(Math.min(cw, Math.max(...cs.map((q) => q[0])) + pad)), bt = Math.ceil(Math.min(chh, Math.max(...cs.map((q) => q[1])) + pad));
    if (rr - l < 4 || bt - tp < 4) return null;      // off screen
    x0 = l; y0 = tp; bw = rr - l; bh = bt - tp;
  }
  const crop = new DOMMatrix([1, 0, 0, 1, -x0, -y0]).multiply(base);
  // drawing code sets the frame's own transform (faces, props on the body): shifted by the crop while it draws
  const drawCropped = (x: CanvasRenderingContext2D) => {
    x.setTransform(crop);
    if (!x0 && !y0) { it.draw(x); return; }
    const own = x.setTransform.bind(x), shift = new DOMMatrix([1, 0, 0, 1, -x0, -y0]);
    (x as unknown as { setTransform: (...a: unknown[]) => void }).setTransform = (...a: unknown[]) => {
      const m = a.length >= 6 ? new DOMMatrix(a.slice(0, 6) as number[]) : a[0] instanceof DOMMatrix ? a[0] : DOMMatrix.fromMatrix(a[0] as DOMMatrix2DInit);
      own(shift.multiply(m));
    };
    try { it.draw(x); } finally { delete (x as unknown as { setTransform?: unknown }).setTransform; }
  };
  const buf = buffer(bw, bh), bx = buf.getContext("2d")!;
  drawCropped(bx);
  // parts left out of the light: no shadow from them, and / or drawn unlit over the lit result
  const who = it.who, noCast = who ? (who.kind === "rig" ? who.parts.filter((q) => q.noCast).map((q) => q.id) : who.noCast || []) : [];
  const noLight = who ? (who.kind === "rig" ? who.parts.filter((q) => q.noLight).map((q) => q.id) : who.noLight || []) : [];
  const pass = (mode: (n: string) => PartMode) => { const b = buffer(bw, bh), x = b.getContext("2d")!; PART_MODE = mode; try { drawCropped(x); } finally { PART_MODE = null; } return b; };
  let shadow: Layer["shadow"];
  if (it.lit.cast && A && rig && !NO_CAST) {
    const sb = noCast.length ? pass((n) => (noCast.includes(n) ? "skip" : "draw")) : buffer(bw, bh);
    if (!noCast.length) sb.getContext("2d")!.drawImage(buf, 0, 0);
    shadow = (dst, ox, oy, measure) => castShadow(dst, sb, rig, cam, A, crop, x0 - ox, y0 - oy, measure);
  }
  const unlit = noLight.length ? (() => { const u = buffer(bw, bh), ux = u.getContext("2d")!; ux.drawImage(buf, 0, 0); return u; })() : null;
  if (rig) lightBuffer(buf, rig, cam, A, it.lit.mode, zoom, crop, it.lit.form === false ? undefined : it.lit.box);
  if (unlit) {
    // only where those parts are seen (parts drawn over them still cover them)
    const mask = pass((n) => (noLight.includes(n) ? "draw" : "erase"));
    const ux = unlit.getContext("2d")!; ux.save(); ux.setTransform(1, 0, 0, 1, 0, 0); ux.globalCompositeOperation = "destination-in"; ux.drawImage(mask, 0, 0); ux.restore();
    const bx2 = buf.getContext("2d")!; bx2.save(); bx2.setTransform(1, 0, 0, 1, 0, 0); bx2.drawImage(unlit, 0, 0); bx2.restore();
  }
  return { buf, x0, y0, bw, bh, blur: blurOf ? blurOf(it) : 0, shadow };
}

// where the face parts of faces on characters are this frame (objects attached to "face:eyeL"...)
const usesFaceJoint = (j?: string) => !!j && j.startsWith("face:");
function facePartsPass(project: Project, t: number, cam: Projector) {
  FACE_PARTS.clear();
  if (!project.layers.some((l) => l.kind === "prop" && (usesFaceJoint(l.attach?.joint) || l.parents?.some((q) => usesFaceJoint(q.to?.joint))))) return;
  const FM = faceMod();
  if (!FM) { void loadFace(); return; }
  for (const l of project.layers) {
    if (!l.visible || (l.kind !== "face" && l.kind !== "facekit") || !l.attach) continue;
    const host = project.layers.find((q) => q.id === l.attach!.layer) as Animated | undefined;
    if (!host || (host.kind !== "character" && host.kind !== "rig")) continue;
    const h = l.kind === "facekit" ? kitHeadOf(host, project, t, cam) : headOf(host, project, t, cam);
    if (!h) continue;
    let pts: Record<string, [number, number]>;
    if (l.kind === "facekit") {
      const P = { x: h.x, y: h.y, s: (h.r / Math.max(1, l.radius)) * l.scale, rot: h.rot };
      const fr = FM.kitFrame(l, t, project.fps, { turn: (l.sphere?.auto ?? true) ? hostYaw(host, project, t, cam) : 0 });
      pts = Object.fromEntries(Object.entries(FM.kitAnchors(fr)).map(([k, [x, y]]) => [k, toComp(P, x, y)]));
    } else {
      const place = FM.facePlace(l, project, t, cam, (hh) => headOf(hh, project, t, cam));
      if (!place) continue;
      if (l.autoTurn ?? true) place.turn = hostYaw(host, project, t, cam);
      pts = FM.faceAnchors(l, t, place);
    }
    FACE_PARTS.set(host.id, Object.fromEntries(Object.entries(pts).map(([k, [x, y]]) => [k, { x, y, s: h.r / 50, rot: h.rot, depth: h.depth }])));
  }
}
