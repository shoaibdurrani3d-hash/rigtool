// F6 (owner 2026-12-13: "continue with the Facial Clip as one clip on the timeline"; Cartoon Animator's Facial Clip master track: the Face
// Puppet's takes are stored as CLIPS holding Head / Face / Eye data; a clip can be moved, looped, sped up / slowed down and broken; "the
// Head, Face and Eye keys within the clip range will be overridden by facial expression keys added later on").
// A facial clip lives in the animation (anim.fclips): its character, its place (at), its length (len, in its own frames), speed, loops and
// its own keys per face value (frames from 0). While it plays it drives those values; a value whose own timeline keys fall inside the
// clip's range is taken by those keys instead (keys added on top of a take win - fix a moment with the Face Key Editor); outside every
// clip a value with no keys of its own is neutral (0). Break = two clips at the playhead; Flatten = the clip written as ordinary keys.
import type { Id, Scene } from "./types";
import { valueAt, type Key } from "./anim";

export interface FClip { id: string; char: Id; name: string; at: number; len: number; speed?: number; loop?: number; keys: Record<string, Key[]> }
export const fclipsOf = (s: Scene, char?: Id): FClip[] => ((s.anim as { fclips?: FClip[] } | undefined)?.fclips ?? []).filter((c) => !char || c.char === char);
const put = (s: Scene, list: FClip[]): Scene => ({ ...s, anim: { ...s.anim!, fclips: list } as typeof s.anim });
export const durOf = (c: FClip) => Math.max(1, Math.round((c.len * (c.loop ?? 1)) / (c.speed ?? 1)));      // timeline frames it covers
export const endOf = (c: FClip) => c.at + durOf(c);
let seq = 0; export const newFClipId = () => "fc" + Date.now().toString(36) + (seq++).toString(36);
// the clip's own frame at a timeline frame (null = outside it)
export function localFrame(c: FClip, f: number): number | null { if (f < c.at || f >= endOf(c)) return null; const u = (f - c.at) * (c.speed ?? 1); return c.len > 0 ? u % c.len : 0; }
// a take (one map of values per frame from f0) -> a clip (keys thinned: a value that does not change is not repeated)
export function clipFromFrames(char: Id, name: string, f0: number, frames: Record<string, number>[]): FClip {
  const keys: Record<string, Key[]> = {}, props = [...new Set(frames.flatMap((v) => Object.keys(v)))];
  for (const p of props) { const ks: Key[] = []; frames.forEach((v, i) => { const x = v[p]; if (x === undefined) return; const prev = ks[ks.length - 1], next = frames[i + 1]?.[p];
      if (prev && Math.abs(Number(prev.v) - x) < 1e-4 && next !== undefined && Math.abs(next - x) < 1e-4) return; ks.push({ f: i, v: +x.toFixed(4), i: "linear", o: "linear" }); }); keys[p] = ks; }
  return { id: newFClipId(), char, name, at: f0, len: Math.max(1, frames.length), keys };
}
export const addFClip = (s: Scene, c: FClip) => put(s, [...fclipsOf(s), c]);
export const setFClip = (s: Scene, id: string, p: Partial<FClip>) => put(s, fclipsOf(s).map((c) => (c.id === id ? { ...c, ...p } : c)));
export const removeFClip = (s: Scene, id: string) => put(s, fclipsOf(s).filter((c) => c.id !== id));
// the values the character's clips give at timeline frame f (tracks = its own keys: a value keyed inside a clip's range is theirs)
export function clipVals(clips: FClip[], f: number, tracks: Record<string, Key[]> | undefined): Record<string, number> {
  const out: Record<string, number> = {}, props = new Set(clips.flatMap((c) => Object.keys(c.keys)));
  for (const p of props) {
    const own = tracks?.[p] ?? []; let set = false;
    for (let i = clips.length - 1; i >= 0 && !set; i--) {      // the newest clip first
      const c = clips[i], ks = c.keys[p]; if (!ks?.length) continue; const lf = localFrame(c, f); if (lf === null) continue;
      if (own.some((k) => k.f >= c.at && k.f < endOf(c))) { set = true; continue; }      // keys added on top of the take win here
      out[p] = Number(valueAt(ks, lf) ?? 0); set = true;
    }
    if (!set && !own.length) out[p] = 0;      // outside every clip and never keyed: neutral
  }
  return out;
}
// Break at the playhead: two clips (each speed 1, one pass: the loops / speed are baked into the keys)
function baked(c: FClip): Record<string, Key[]> { const keys: Record<string, Key[]> = {}, d = durOf(c); for (const [p, ks] of Object.entries(c.keys)) { const out: Key[] = []; for (let i = 0; i < d; i++) { const lf = localFrame(c, c.at + i); if (lf !== null) out.push({ f: i, v: Number(valueAt(ks, lf) ?? 0), i: "linear", o: "linear" }); } keys[p] = out; } return keys; }
export function breakFClip(s: Scene, id: string, f: number): Scene {
  const c = fclipsOf(s).find((q) => q.id === id); if (!c || f <= c.at || f >= endOf(c)) return s;
  const all = baked(c), cut = f - c.at, d = durOf(c), part = (a: number, b: number): Record<string, Key[]> => Object.fromEntries(Object.entries(all).map(([p, ks]) => [p, ks.filter((k) => k.f >= a && k.f < b).map((k) => ({ ...k, f: k.f - a }))]));
  const A: FClip = { ...c, len: cut, speed: 1, loop: 1, keys: part(0, cut) }, B: FClip = { ...c, id: newFClipId(), name: c.name + " (2)", at: f, len: d - cut, speed: 1, loop: 1, keys: part(cut, d) };
  return put(s, fclipsOf(s).flatMap((q) => (q.id === id ? [A, B] : [q])));
}
// Flatten: the clip's values become ordinary keys on the character's rows (every frame it covers, the keys there before replaced), then it goes
export function flattenFClip(s: Scene, id: string, reduce?: (s: Scene, char: Id, props: string[], f0: number, f1: number) => Scene): Scene {
  const c = fclipsOf(s).find((q) => q.id === id); if (!c) return s;
  const keys = baked(c), tr = { ...(s.anim?.tracks[c.char] ?? {}) }, e = endOf(c);
  for (const [p, ks] of Object.entries(keys)) tr[p] = [...(tr[p] ?? []).filter((k) => k.f < c.at || k.f >= e), ...ks.map((k) => ({ ...k, f: k.f + c.at }))].sort((a, b) => a.f - b.f);
  let out = removeFClip({ ...s, anim: { ...s.anim!, tracks: { ...s.anim!.tracks, [c.char]: tr } } }, id);
  if (reduce) out = reduce(out, c.char, Object.keys(keys), c.at, e - 1);
  return out;
}
