// V4 body views (owner 2026-12-05, TOONER2_FEATURE_PLAN.md section 9 "V4 plan"): every part of a character can be moved / scaled /
// turned / hidden per VIEW = turn (0, 45 ... 315) x row (-1 down, 0 level, 1 up). The character's turn is rig.view, its up / down
// rig.pitch (-1 .. 1, keyable). Views that were not set blend from their neighbours: per row along the turn (front-level is the base =
// no change; a left view not set uses its right twin mirrored), the up / down rows add their difference to level, by the pitch.
// Pure maths (rig.ts applies it after the bones place the parts; the head keeps its own rig and view).
import type { Id } from "./types";
import type { Aff } from "./geom";

export interface VOff { x?: number; y?: number; s?: number; sy?: number; r?: number; h?: number }      // move (character units), scale (1 = as drawn; sy = its height on its own, else as s), turn (deg), hide (1)
export type ViewTable = Record<string, Record<Id, VOff>>;      // "turn:row" -> part -> offset
export const TURNS = [0, 45, 90, 135, 180, 225, 270, 315];
export const vkey = (turn: number, row: number) => `${((Math.round(turn / 45) * 45) % 360 + 360) % 360}:${row}`;
export const parseKey = (k: string): [number, number] => { const [a, b] = k.split(":").map(Number); return [a, b]; };
const norm = (v: number) => ((v % 360) + 360) % 360;
export const mirrorTurn = (t: number) => (360 - t) % 360;
export const isSet = (o: VOff | undefined) => !!o && ((o.x ?? 0) !== 0 || (o.y ?? 0) !== 0 || (o.s ?? 1) !== 1 || (o.sy ?? o.s ?? 1) !== 1 || (o.r ?? 0) !== 0 || (o.h ?? 0) !== 0);
export type Full = { x: number; y: number; s: number; sy: number; r: number; h: number };
const ZERO: Full = { x: 0, y: 0, s: 1, sy: 1, r: 0, h: 0 };
const full = (o: VOff): Full => ({ x: o.x ?? 0, y: o.y ?? 0, s: o.s ?? 1, sy: o.sy ?? o.s ?? 1, r: o.r ?? 0, h: o.h ?? 0 });
const mir = (o: Full): Full => ({ ...o, x: -o.x, r: -o.r });
const lerp = (a: Full, b: Full, u: number): Full => ({ x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, s: a.s + (b.s - a.s) * u, sy: a.sy + (b.sy - a.sy) * u, r: a.r + (b.r - a.r) * u, h: a.h + (b.h - a.h) * u });
const sub = (a: Full, b: Full): Full => ({ x: a.x - b.x, y: a.y - b.y, s: a.s - b.s, sy: a.sy - b.sy, r: a.r - b.r, h: a.h - b.h });
const add = (a: Full, b: Full, k: number): Full => ({ x: a.x + b.x * k, y: a.y + b.y * k, s: a.s + b.s * k, sy: a.sy + b.sy * k, r: a.r + b.r * k, h: a.h + b.h * k });
// one row's set views of a part (left ones not set: their right twin mirrored)
function rowPoints(vt: ViewTable | undefined, part: Id, row: number): Map<number, Full> {
  const own = new Map<number, Full>();
  for (const t of TURNS) { const o = vt?.[`${t}:${row}`]?.[part]; if (o && isSet(o)) own.set(t, full(o)); }
  const out = new Map(own);
  for (const t of TURNS) if (!out.has(t)) { const m = own.get(mirrorTurn(t)); if (m && t !== mirrorTurn(t)) out.set(t, mir(m)); }
  return out;
}
// a value along the turn from the set points: between the nearest set turn before and after (round the circle)
function along(pts: Map<number, Full>, view: number): Full | null {
  if (!pts.size) return null;
  const v = norm(view), ts = [...pts.keys()].sort((a, b) => a - b);
  if (ts.length === 1) return pts.get(ts[0])!;
  let lo = ts[ts.length - 1], hi = ts[0];
  for (const t of ts) { if (t <= v) lo = t; }
  for (const t of [...ts].reverse()) { if (t >= v) hi = t; }
  if (lo === hi) return pts.get(lo)!;
  const span = norm(hi - lo) || 360, u = norm(v - lo) / span;
  return lerp(pts.get(lo)!, pts.get(hi)!, u);
}
// the offset of a part at a turn + up / down
export function offsetAt(vt: ViewTable | undefined, part: Id, view: number, pitch = 0): Full {
  if (!vt) return ZERO;
  const lv = rowPoints(vt, part, 0); if (!lv.has(0)) lv.set(0, ZERO);      // front-level = the base
  const level = along(lv, view) ?? ZERO, p = Math.max(-1, Math.min(1, pitch));
  if (Math.abs(p) < 1e-6) return level;
  const row = p > 0 ? 1 : -1, rp = rowPoints(vt, part, row); if (!rp.size) return level;
  const lvAt = (t: number) => along(lv, t) ?? ZERO, deltas = new Map([...rp].map(([t, o]) => [t, sub(o, lvAt(t))]));
  return add(level, along(deltas, view)!, Math.abs(p));
}
// the matrix that moves / scales / turns a part round its pivot (its bone's joint), in character space
export function offsetAff(o: Full, px: number, py: number): Aff {
  const a = (o.r * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), A = c * o.s, B = s * o.s, C = -s * o.sy, D = c * o.sy;
  return [A, B, C, D, px + o.x - (A * px + C * py), py + o.y - (B * px + D * py)];
}
// edits (the Character Editor's step 6)
export function setOff(vt: ViewTable | undefined, key: string, part: Id, patch: VOff): ViewTable {
  const cur = { ...(vt?.[key]?.[part] ?? {}), ...patch }, row = { ...(vt?.[key] ?? {}) };
  if (isSet(cur)) row[part] = cur; else delete row[part];
  const out = { ...(vt ?? {}) }; if (Object.keys(row).length) out[key] = row; else delete out[key];
  return out;
}
export function resetOff(vt: ViewTable | undefined, key: string, part: Id): ViewTable { return setOff(vt, key, part, { x: 0, y: 0, s: 1, sy: 1, r: 0, h: 0 }); }
// this view's settings onto the mirror view (left <-> right), every part
export function mirrorView(vt: ViewTable | undefined, key: string): ViewTable {
  const [t, row] = parseKey(key), mk = `${mirrorTurn(t)}:${row}`; if (mk === key) return vt ?? {};
  const src = vt?.[key] ?? {}, out = { ...(vt ?? {}) }, dst: Record<Id, VOff> = {};
  for (const [part, o] of Object.entries(src)) { const f = mir(full(o)); dst[part] = f; }
  if (Object.keys(dst).length) out[mk] = dst; else delete out[mk];
  return out;
}
// this view's settings onto the views next to it (turn +- 45, same row), every part
export function copyToNeighbours(vt: ViewTable | undefined, key: string): ViewTable {
  const [t, row] = parseKey(key), out = { ...(vt ?? {}) }, src = vt?.[key] ?? {};
  for (const n of [norm(t - 45), norm(t + 45)]) { const k = `${n}:${row}`; if (Object.keys(src).length) out[k] = JSON.parse(JSON.stringify(src)); else delete out[k]; }
  return out;
}
// which views have their own settings (for the widget's blue dots)
export const setKeys = (vt: ViewTable | undefined): Set<string> => new Set(Object.entries(vt ?? {}).filter(([, r]) => Object.values(r).some(isSet)).map(([k]) => k));
