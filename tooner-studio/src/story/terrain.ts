// The ground of a 3D set (11A): its real surface under any point, for everyone who touches the ground — characters
// standing and walking (their feet follow it), bodies falling (ragdolls lie on it), cloth draping on it, thrown and
// dropped objects bouncing on it. Without a 3D set it is the flat ground line.
import type { Animated, Key, Project, PropLayer } from "../engine/types";
import type { V3 } from "../engine/camera";
import { evalKeys } from "../engine/keys";
import { placementOf } from "../engine/render";

export interface Ground { height: (x: number, z: number) => number; normal: (x: number, z: number) => V3; real: boolean; exact?: (x: number, z: number) => number }   // exact: the mesh itself under a point (feet), height: smoothed (physics)

export function groundOf(p: Project, MM: typeof import("../engine/models") | null): Ground {
  const flat: Ground = { height: () => p.groundY, normal: () => [0, -1, 0], real: false };
  const S = p.layers.find((l): l is PropLayer => l.kind === "prop" && !!l.model?.env && l.visible !== false);
  if (!S?.model || !MM) return flat;
  const U = p.units || 180, sc = S.tracks.scale?.length ? evalKeys(S.tracks.scale, 0, 1) : 1;
  const at: V3 = [evalKeys(S.tracks.x, 0, p.width / 2), evalKeys(S.tracks.y, 0, p.groundY), S.tracks.z?.length ? evalKeys(S.tracks.z, 0, S.z) : S.z];
  const T = MM.terrainOf(S.model.src, at, S.model.size * sc, { yaw: evalKeys(S.tracks.ry, 0, 0), pitch: evalKeys(S.tracks.rx, 0, 0), roll: evalKeys(S.tracks.rot, 0, 0) }, S.model.anchor, 0.5 * U);
  if (!T) return flat;
  // (the surface, or the ground line where the set has none; never far below the ground line: holes and water)
  const height = (x: number, z: number) => { const y = T.height(x, z); return y === null ? p.groundY : Math.min(y, p.groundY + 0.5 * U); };
  const rot = { yaw: evalKeys(S.tracks.ry, 0, 0), pitch: evalKeys(S.tracks.rx, 0, 0), roll: evalKeys(S.tracks.rot, 0, 0) };
  const exact = (x: number, z: number) => { const q = MM.surfaceAt(S.model!.src, at, S.model!.size * sc, rot, S.model!.anchor, x, z); return q ? Math.min(q.y, p.groundY + 0.5 * U) : height(x, z); };
  return { height, normal: (x, z) => T.normal(x, z), real: true, exact };
}

// the characters stand on it: a ground-height track (where their feet are) wherever it is not the ground line
export function standOnGround(p: Project, G: Ground, fps = 10) {
  if (!G.real) return;
  const dur = Math.max(0.5, p.duration || 1), n = Math.ceil(dur * fps);
  for (const L of p.layers) {
    if (L.kind !== "character" && L.kind !== "rig") continue;
    const A = L as Animated;
    A.gy = undefined;
    const keys: Key<number>[] = [];
    let off = false;
    for (let i = 0; i <= n; i++) {
      const t = Math.min(dur, i / fps), q = placementOf(A, p, t), y = Math.round((G.exact || G.height)(q.x, q.z) * 10) / 10;
      if (Math.abs(y - p.groundY) > 0.5) off = true;
      if (keys.length && Math.abs(keys[keys.length - 1].v - y) < 0.3 && i < n) continue;
      keys.push({ t: Math.round(t * 1000) / 1000, v: y, ease: "linear" });
    }
    if (off) A.gy = keys;
  }
  // objects standing on the ground line (a crate, a barrel, a rock): on the terrain instead
  for (const L of p.layers) {
    if (L.kind !== "prop" || L.fx || L.model?.env || L.cloth || L.attach || !L.tracks.y?.length) continue;
    const zAt = (t: number) => (L.tracks.z?.length ? evalKeys(L.tracks.z, t, L.z) : L.z);
    L.tracks.y = L.tracks.y.map((k) => (Math.abs(k.v - p.groundY) < 1 ? { ...k, v: Math.round(G.height(evalKeys(L.tracks.x, k.t, 0), zAt(k.t)) * 10) / 10 } : k));
  }
}
