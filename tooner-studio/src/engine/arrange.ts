// Stacking order: which layer is in FRONT and which goes BEHIND. Objects are drawn by their distance from the camera, so to put one in
// front of another it is moved nearer along the camera's line of sight and scaled to match: it stays exactly where it is, and as big as it
// is, on screen; only what covers what changes (and, with a camera move, the perspective).
import { cameraStateAt, makeProjector } from "./camera";
import { placementOf } from "./render";
import { propFrame } from "./props";
import { setTrack, trackAt } from "./tracks";
import type { Animated, ImageLayer, Layer, Project } from "./types";

export type ArrangeAction = "front" | "forward" | "backward" | "back";
export interface StackItem { id: string; name: string; kind: string; depth: number; movable: boolean }
const FAR = 1e8;                   // screen-fixed backgrounds are behind everything; among themselves, a lower parallax depth is further back
const GAP = 12;                    // world units left between neighbours so they never tie

export function stackItems(p: Project, t: number): StackItem[] {
  const cam = makeProjector(cameraStateAt(p.camera, t), p.width, p.height), out: StackItem[] = [];
  for (const l of p.layers) {
    if (!l.visible) continue;
    if (l.kind === "prop") {
      if (l.helper) continue;
      const f = propFrame(p, l, t, cam); if (!f) continue;
      out.push({ id: l.id, name: l.name, kind: "object", depth: f.depth, movable: !l.attach && !l.model });
    } else if (l.kind === "image") {
      if (l.fit === "cover") out.push({ id: l.id, name: l.name, kind: "background", depth: FAR - (l.depth || 0) * 1000, movable: true });
      else { const c = cam.project([l.x, p.groundY ?? l.y, l.z]); if (c) out.push({ id: l.id, name: l.name, kind: "picture", depth: c.depth, movable: true }); }
    } else if (l.kind === "character" || l.kind === "rig") {
      const pl = placementOf(l as Animated, p, t), c = cam.project([pl.x, pl.y, pl.z]);
      if (c) out.push({ id: l.id, name: l.name, kind: "character", depth: c.depth, movable: false });
    }
  }
  return out.sort((a, b) => a.depth - b.depth);                     // nearest (front) first
}

// move the point `P` along the line from the camera so it is `zNew` away along the view direction (it was `zOld`): same place on screen
function along(cam: ReturnType<typeof makeProjector>, P: [number, number, number], zOld: number, zNew: number): { P: [number, number, number]; k: number } {
  const k = zNew / zOld;
  return { P: [cam.pos[0] + (P[0] - cam.pos[0]) * k, cam.pos[1] + (P[1] - cam.pos[1]) * k, cam.pos[2] + (P[2] - cam.pos[2]) * k], k };
}

// returns true if something moved
export function arrange(p: Project, id: string, action: ArrangeAction, t: number): boolean {
  const list = stackItems(p, t), i = list.findIndex((q) => q.id === id);
  if (i < 0 || !list[i].movable) return false;
  const me = list[i], others = list.filter((q) => q.id !== id);
  let target: number | null = null;
  if (me.kind === "background") {                                   // screen-fixed backgrounds: order by parallax depth
    const bgs = others.filter((q) => q.kind === "background");
    const cur = (l: Layer) => (l.kind === "image" ? l.depth || 0 : 0), L = p.layers.find((l) => l.id === id) as ImageLayer;
    const ds = bgs.map((q) => cur(p.layers.find((l) => l.id === q.id)!)).sort((a, b) => a - b);        // far -> near
    const mine = cur(L);
    if (action === "front") L.depth = (ds.length ? ds[ds.length - 1] : mine) + 0.02;
    else if (action === "back") L.depth = Math.max(0, (ds.length ? ds[0] : mine) - 0.02);
    else if (action === "forward") { const nx = ds.find((d) => d >= mine - 1e-9 && d > mine); if (nx === undefined) return false; L.depth = nx + 0.005; }
    else { const pv = [...ds].reverse().find((d) => d < mine); if (pv === undefined) return false; L.depth = Math.max(0, pv - 0.005); }
    L.depth = Math.round(L.depth * 1000) / 1000;
    return true;
  }
  const real = others.filter((q) => q.kind !== "background");       // what an object can be in front of / behind
  if (action === "front") { if (!real.length || real[0].depth > me.depth) return false; target = Math.max(20, real[0].depth - GAP); }          // already in front of everything
  else if (action === "back") { if (!real.length || real[real.length - 1].depth < me.depth) return false; target = real[real.length - 1].depth + GAP; }
  else if (action === "forward") { const nx = [...real].reverse().find((q) => q.depth < me.depth); if (!nx) return false; target = Math.max(20, nx.depth - GAP / 2); }
  else { const pv = real.find((q) => q.depth > me.depth); if (!pv) return false; target = pv.depth + GAP / 2; }
  if (target === null || Math.abs(target - me.depth) < 1e-6) return false;
  const cam = makeProjector(cameraStateAt(p.camera, t), p.width, p.height), L = p.layers.find((l) => l.id === id)!;
  if (L.kind === "prop") {
    const P: [number, number, number] = [trackAt(L, "x", t), trackAt(L, "y", t), L.tracks.z?.length ? trackAt(L, "z", t) : L.z], m = along(cam, P, me.depth, target);
    setTrack(L, "x", t, m.P[0]); setTrack(L, "y", t, m.P[1]); setTrack(L, "z", t, m.P[2]);
    setTrack(L, "scale", t, (L.tracks.scale?.length ? trackAt(L, "scale", t) : 1) * m.k);
  } else if (L.kind === "image") {
    const P: [number, number, number] = [L.x, p.groundY ?? L.y, L.z], m = along(cam, P, me.depth, target), dy = m.P[1] - P[1];
    L.x = m.P[0]; L.z = m.P[2]; L.y = L.y + dy; L.scale *= m.k;
  }
  return true;
}
