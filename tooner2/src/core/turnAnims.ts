// Turn animations (owner 2026-12-24: "smooth transitions or with some animation presets, but not like a flopy jumping poses"): the whole body
// turning, as ordinary keys from the playhead: the view, the head a little ahead of the body (as people turn), a small dip of the hips. Every key
// eases in and out, and the drawings run on one smooth curve between the drawn angles (core/rig.ts curveAt), so nothing jumps.
import { easeKeys, setKey, valueAt } from "./anim";
import { rigHeight, rigOf } from "./rig";
import type { Id, Scene } from "./types";
export interface TurnAnim { id: string; label: string; hint: string; len: number; view: [number, number][]; head?: [number, number][]; dip?: [number, number][] }      // [part of the length 0..1, degrees]; dip in body heights
export const TURN_ANIMS: TurnAnim[] = [
  { id: "smooth", label: "Smooth turn", hint: "Half round, even and soft", len: 30, view: [[0, 0], [1, 180]] },
  { id: "headfirst", label: "Head first", hint: "The head looks round first, the body follows", len: 32, view: [[0, 0], [0.14, 0], [1, 180]], head: [[0, 0], [0.3, 38], [0.62, 26], [1, 0]], dip: [[0, 0], [0.55, 0.012], [1, 0]] },
  { id: "antic", label: "With wind-up", hint: "A small move back, then round, and it settles", len: 36, view: [[0, 0], [0.2, -14], [0.8, 188], [1, 180]], head: [[0, 0], [0.2, -8], [0.5, 22], [1, 0]], dip: [[0, 0], [0.2, 0.02], [0.8, 0], [1, 0]] },
  { id: "quarter", label: "Quarter turn", hint: "Front to side", len: 18, view: [[0, 0], [1, 90]], head: [[0, 0], [0.4, 18], [1, 0]] },
  { id: "lookback", label: "Look back", hint: "Over the shoulder and back again", len: 60, view: [[0, 0], [0.3, 50], [0.65, 50], [1, 0]], head: [[0, 0], [0.28, 50], [0.68, 50], [1, 0]] },
  { id: "spin", label: "Slow full turn", hint: "Once round, like a turntable", len: 96, view: [[0, 0], [1, 360]] },
  { id: "show", label: "Show all sides", hint: "Stops for a moment at the side, back and side", len: 144, view: [[0, 0], [0.14, 90], [0.24, 90], [0.4, 180], [0.52, 180], [0.68, 270], [0.78, 270], [0.94, 360], [1, 360]] },
];
export function keyTurnAnim(s: Scene, id: Id, a: TurnAnim, f0: number, len = a.len, dir: 1 | -1 = 1): Scene {
  const r = rigOf(s.nodes[id]); if (!r) return s; const now = (p: string, d: number) => { const t = s.anim?.tracks[id]?.[p]; return t?.length ? Number(valueAt(t, f0)) : d; }, H = rigHeight(r), hb = r.bones.find((b) => b.role === "head")?.id, fr = (t: number) => Math.round(f0 + t * len);
  let out = s; const put = (p: string, base: number, l: [number, number][], k: number) => { for (const [t, v] of l) out = setKey(out, id, p, fr(t), Math.round((base + v * k) * 1000) / 1000); out = easeKeys(out, l.map(([t]) => ({ id, p, f: fr(t) })), "ease"); };
  put("rig.view", now("rig.view", r.view), a.view, dir); if (a.head && hb) put("rig.v." + hb, now("rig.v." + hb, r.vo?.[hb] ?? 0), a.head, dir); if (a.dip) put("rig.root.y", now("rig.root.y", r.root?.y ?? 0), a.dip, H);
  if (out.anim && out.anim.frames < fr(1)) out = { ...out, anim: { ...out.anim, frames: fr(1) } }; return out;
}
