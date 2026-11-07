// Draws a project frame to a 2D canvas through the 3D camera.
import { SR } from "../core/sr";
import { cameraStateAt, dot, makeProjector, type Projected, type Projector, type V3 } from "./camera";
import { evalKeys } from "./keys";
import { frontWeight, solve3D, type Skeleton3D } from "./skeleton3d";
import { poseAt, travelAt } from "./timeline";
import type { CharacterLayer, ImageLayer, Project } from "./types";

export interface RenderOpts { selection?: string | null; guides?: boolean; transparent?: boolean }
export interface CharHit { id: string; head: Projected; joints: Record<string, Projected>; ground: Projected | null }

const imgCache = new Map<string, HTMLImageElement>();
export function getImage(src: string): HTMLImageElement | null {
  if (typeof Image === "undefined") return null;
  let im = imgCache.get(src);
  if (!im) { im = new Image(); im.src = src; imgCache.set(src, im); }
  return im.complete && im.naturalWidth ? im : null;
}
export function imagesReady(p: Project): Promise<void> {
  const list = p.layers.filter((l): l is ImageLayer => l.kind === "image").map((l) => {
    getImage(l.src);
    const im = imgCache.get(l.src);
    return im && !im.complete ? new Promise<void>((r) => { im.onload = () => r(); im.onerror = () => r(); }) : Promise.resolve();
  });
  return Promise.all(list).then(() => undefined);
}

export function placementOf(layer: CharacterLayer, project: Project, t: number) {
  const P = SR.CHAR_TYPES[layer.charType];
  const yaw = evalKeys(layer.yaw, t, 0);
  const d = travelAt(layer, P, t) * layer.scale;
  const yr = (yaw * Math.PI) / 180;
  return {
    x: evalKeys(layer.x, t, project.width / 2) + Math.cos(yr) * d,
    y: project.groundY,
    z: evalKeys(layer.z, t, 0) - Math.sin(yr) * d,
    yaw, scale: layer.scale
  };
}

export function skeletonAt(layer: CharacterLayer, project: Project, t: number): Skeleton3D {
  const P = SR.CHAR_TYPES[layer.charType];
  const pose = poseAt(layer, t);
  const sk = solve3D(pose, P, placementOf(layer, project, t), {
    headScale: layer.look.headScale, stroke: layer.look.lineWidth,
    shoulderWidth: layer.look.shoulderWidth, hipWidth: layer.look.hipWidth
  });
  // authored head turn on top of the 3D facing (side poses are authored at 60)
  const wf = frontWeight(pose);
  (sk as Skeleton3D & { tExtra: number }).tExtra = ((sk.face.t || 0) - 60 * (1 - wf)) / 100;
  return sk;
}

function limbPath(ctx: CanvasRenderingContext2D, pts: Projected[], hose: number, toe?: Projected | null) {
  const [A, B, E] = pts;
  ctx.beginPath();
  ctx.moveTo(A.x, A.y);
  if (hose > 0) {
    const tx = (E.x - A.x) * 0.3 * hose, ty = (E.y - A.y) * 0.3 * hose;
    ctx.quadraticCurveTo(B.x - tx * 0.5, B.y - ty * 0.5, B.x, B.y);
    ctx.quadraticCurveTo(B.x + tx * 0.5, B.y + ty * 0.5, E.x, E.y);
  } else {
    ctx.lineTo(B.x, B.y);
    ctx.lineTo(E.x, E.y);
  }
  if (toe) ctx.lineTo(toe.x, toe.y);
  ctx.stroke();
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

function drawCharacter(ctx: CanvasRenderingContext2D, layer: CharacterLayer, project: Project, t: number, cam: Projector, opts: RenderOpts, hits?: CharHit[]) {
  const sk = skeletonAt(layer, project, t);
  const J: Record<string, Projected> = {};
  for (const k of Object.keys(sk.j)) { const p = cam.project(sk.j[k]); if (!p) return; J[k] = p; }
  const look = layer.look;
  const sHip = J.hip.s;
  const lw = look.lineWidth * layer.scale * sHip;
  ctx.save();
  ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.strokeStyle = look.lineColor; ctx.lineWidth = lw;
  const nearR = (J.elbowR.depth + J.kneeR.depth) <= (J.elbowL.depth + J.kneeL.depth);
  const arm = (s: "R" | "L") => () => { ctx.lineWidth = lw; ctx.strokeStyle = look.lineColor; limbPath(ctx, [J.chest, J["elbow" + s], J["hand" + s]], look.hose); };
  const leg = (s: "R" | "L") => () => { ctx.lineWidth = lw; ctx.strokeStyle = look.lineColor; limbPath(ctx, [J.hip, J["knee" + s], J["ankle" + s]], look.hose, J["toe" + s]); };
  const body = () => {
    ctx.lineWidth = lw; ctx.strokeStyle = look.lineColor;
    ctx.beginPath(); ctx.moveTo(J.hip.x, J.hip.y); ctx.lineTo(J.chest.x, J.chest.y); ctx.lineTo(J.neckTop.x, J.neckTop.y); ctx.stroke();
  };
  const head = () => {
    const H = J.headC, R = sk.headR * H.s;
    const ang = Math.atan2(H.y - J.neckTop.y, H.x - J.neckTop.x) + Math.PI / 2;
    ctx.save();
    ctx.translate(H.x, H.y); ctx.rotate(ang);
    ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2);
    ctx.fillStyle = look.headFill; ctx.fill(); ctx.lineWidth = lw; ctx.stroke();
    if (look.face) {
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
  };
  const order = nearR ? [arm("L"), leg("L"), body, head, leg("R"), arm("R")] : [arm("R"), leg("R"), body, head, leg("L"), arm("L")];
  for (const f of order) f();
  const ground = cam.project([sk.j.hip[0], project.groundY, sk.j.hip[2]]);
  if (opts.guides && opts.selection === layer.id && ground) {
    ctx.strokeStyle = "#ff4d6a"; ctx.lineWidth = 2; ctx.setLineDash([6, 4]);
    ctx.beginPath(); ctx.ellipse(ground.x, ground.y, 70 * ground.s * layer.scale, 14 * ground.s * layer.scale, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.restore();
  if (hits) hits.push({ id: layer.id, head: J.headC, joints: J, ground });
}

function drawImage(ctx: CanvasRenderingContext2D, l: ImageLayer, cam: Projector, base: DOMMatrix) {
  const im = getImage(l.src);
  if (!im) return;
  const w = l.w * l.scale, h = l.h * l.scale;
  const tl = cam.project([l.x - w / 2, l.y - h / 2, l.z]);
  const tr = cam.project([l.x + w / 2, l.y - h / 2, l.z]);
  const bl = cam.project([l.x - w / 2, l.y + h / 2, l.z]);
  if (!tl || !tr || !bl) return;
  ctx.save();
  // affine through three projected corners (exact for the default camera, close under perspective)
  ctx.setTransform(base);
  ctx.transform((tr.x - tl.x) / l.w, (tr.y - tl.y) / l.w, (bl.x - tl.x) / l.h, (bl.y - tl.y) / l.h, tl.x, tl.y);
  ctx.drawImage(im, 0, 0, l.w, l.h);
  ctx.restore();
}

// Renders one frame. Returns character hit info for viewport picking.
export function renderFrame(ctx: CanvasRenderingContext2D, project: Project, t: number, opts: RenderOpts = {}): CharHit[] {
  const W = project.width, H = project.height;
  const base = ctx.getTransform();
  ctx.clearRect(0, 0, W, H);
  if (!opts.transparent && project.background) { ctx.fillStyle = project.background; ctx.fillRect(0, 0, W, H); }
  const cam = makeProjector(cameraStateAt(project.camera, t), W, H);
  const items: { depth: number; draw: () => void }[] = [];
  const hits: CharHit[] = [];
  for (const l of project.layers) {
    if (!l.visible) continue;
    if (l.kind === "image") {
      const c = cam.project([l.x, l.y, l.z]);
      items.push({ depth: c ? c.depth : 1e9, draw: () => drawImage(ctx, l, cam, base) });
    } else {
      const pl = placementOf(l, project, t);
      const c = cam.project([pl.x, pl.y, pl.z]);
      items.push({ depth: c ? c.depth : 1e9, draw: () => drawCharacter(ctx, l, project, t, cam, opts, hits) });
    }
  }
  items.sort((a, b) => b.depth - a.depth);
  for (const it of items) it.draw();
  return hits;
}
