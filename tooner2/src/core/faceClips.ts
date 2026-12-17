// F6 (owner 2026-12-13: "continue with the Facial Clip as one clip on the timeline"; Cartoon Animator's Facial Clip master track: the Face
// Puppet's takes are stored as CLIPS holding Head / Face / Eye data; a clip can be moved, looped, sped up / slowed down and broken; "the
// Head, Face and Eye keys within the clip range will be overridden by facial expression keys added later on").
// A facial clip lives in the animation (anim.fclips): its character, its place (at), its length (len, in its own frames), speed, loops and
// its own keys per face value (frames from 0). While it plays it drives those values; a value whose own timeline keys fall inside the
// clip's range is taken by those keys instead (keys added on top of a take win - fix a moment with the Face Key Editor); outside every
// clip a value with no keys of its own is neutral (0). Break = two clips at the playhead; Flatten = the clip written as ordinary keys.
import type { Id, Scene } from "./types";
import { valueAt, type Key } from "./anim";

// blendIn / blendOut = frames it fades in from / out to what is under it (an older clip, the keys, neutral); curve = how (ease = slow-fast-slow)
export interface FClip { id: string; char: Id; name: string; at: number; len: number; speed?: number; loop?: number; keys: Record<string, Key[]>; blendIn?: number; blendOut?: number; curve?: "ease" | "linear" }
export const fclipsOf = (s: Scene, char?: Id): FClip[] => ((s.anim as { fclips?: FClip[] } | undefined)?.fclips ?? []).filter((c) => !char || c.char === char);
const put = (s: Scene, list: FClip[]): Scene => ({ ...s, anim: { ...(s.anim ?? { fps: 24, frames: 120, tracks: {} }), fclips: list } as typeof s.anim });      // a scene with no animation yet: a fresh one (it went blank: anim without tracks)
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
// F7 blending (owner 2026-12-13: "continue with blending one clip into the next"): a clip fades in over its Blend in frames from what is
// under it - an older clip still playing (overlapping clips CROSSFADE over the overlap by themselves), the clip just before it (clips that
// touch: the one before holds its last pose while the next fades in), the value's keys, or neutral - and fades out over its Blend out frames
// to what is under it / after it. Curve: ease (slow-fast-slow) or linear.
const ease = (t: number, c?: "ease" | "linear") => { const u = Math.max(0, Math.min(1, t)); return c === "linear" ? u : u * u * (3 - 2 * u); };
// the fade-in length: its Blend in, or the overlap with an older clip that is still playing when it starts (whichever is longer)
export function fadeIn(clips: FClip[], i: number): number {
  const c = clips[i]; let n = c.blendIn ?? 0;
  for (let j = 0; j < i; j++) { const o = clips[j]; if (o.char === c.char && o.at < c.at && endOf(o) > c.at) n = Math.max(n, Math.min(endOf(o), endOf(c)) - c.at); }
  return Math.min(n, durOf(c));
}
// how much of the clip shows at f (0..1)
export function weightAt(clips: FClip[], i: number, f: number): number {
  const c = clips[i], fi = fadeIn(clips, i), fo = Math.min(c.blendOut ?? 0, durOf(c));
  return (fi > 0 ? ease((f - c.at) / fi, c.curve) : 1) * (fo > 0 ? ease((endOf(c) - 1 - f) / fo, c.curve) : 1);
}
// a clip that a later clip starts right after (within 1 frame) holds its last pose through that clip's fade-in
function holdUntil(clips: FClip[], i: number): number {
  const c = clips[i], e = endOf(c); let h = e;
  clips.forEach((n, j) => { if (j !== i && n.char === c.char && n.at >= e - 1 && n.at <= e + 1) { const fi = fadeIn(clips, j) || (n.blendIn ?? 0); if (fi > 0) h = Math.max(h, n.at + fi); } });
  return h;
}
// the values the character's clips give at timeline frame f (tracks = its own keys: a value keyed inside a clip's range is theirs);
// clips are layered oldest first, each over what is under it by its weight
export function clipVals(clips: FClip[], f: number, tracks: Record<string, Key[]> | undefined): Record<string, number> {
  const out: Record<string, number> = {}, props = new Set(clips.flatMap((c) => Object.keys(c.keys)));
  for (const p of props) {
    const own = tracks?.[p] ?? []; let v = own.length ? Number(valueAt(own, f) ?? 0) : 0, used = false;
    clips.forEach((c, i) => {
      const ks = c.keys[p]; if (!ks?.length || own.some((k) => k.f >= c.at && k.f < endOf(c))) return;      // keys added on top of the take win here
      let lf = localFrame(c, f), w = 1;
      if (lf === null) { if (f >= endOf(c) && f < holdUntil(clips, i)) lf = localFrame(c, endOf(c) - 1); else return; }      // holding its last pose under the next clip's fade-in
      else w = weightAt(clips, i, f);
      v = v + (Number(valueAt(ks, lf!) ?? 0) - v) * w; used = true;
    });
    if (used || !own.length) out[p] = used ? v : 0;      // outside every clip and never keyed: neutral
  }
  return out;
}
// ↔ Blend into the next: the clip that starts next (by time) joins this one and fades in over n frames (overlapping or touching)
export function blendIntoNext(s: Scene, id: string, n: number): Scene {
  const list = fclipsOf(s), c = list.find((q) => q.id === id); if (!c) return s;
  const next = list.filter((q) => q.char === c.char && q.id !== id && q.at > c.at).sort((a, b) => a.at - b.at)[0]; if (!next) return s;
  const at = next.at > endOf(c) ? endOf(c) : next.at;      // a gap: it moves up to touch this one
  return setFClip(s, next.id, { at, blendIn: Math.max(1, Math.round(n)) });
}
// Break at the playhead: two clips (each speed 1, one pass: the loops / speed are baked into the keys)
function baked(c: FClip): Record<string, Key[]> { const keys: Record<string, Key[]> = {}, d = durOf(c); for (const [p, ks] of Object.entries(c.keys)) { const out: Key[] = []; for (let i = 0; i < d; i++) { const lf = localFrame(c, c.at + i); if (lf !== null) out.push({ f: i, v: Number(valueAt(ks, lf) ?? 0), i: "linear", o: "linear" }); } keys[p] = out; } return keys; }
export function breakFClip(s: Scene, id: string, f: number): Scene {
  const c = fclipsOf(s).find((q) => q.id === id); if (!c || f <= c.at || f >= endOf(c)) return s;
  const all = baked(c), cut = f - c.at, d = durOf(c), part = (a: number, b: number): Record<string, Key[]> => Object.fromEntries(Object.entries(all).map(([p, ks]) => [p, ks.filter((k) => k.f >= a && k.f < b).map((k) => ({ ...k, f: k.f - a }))]));
  const A: FClip = { ...c, len: cut, speed: 1, loop: 1, keys: part(0, cut), blendOut: undefined }, B: FClip = { ...c, id: newFClipId(), name: c.name + " (2)", at: f, len: d - cut, speed: 1, loop: 1, keys: part(cut, d), blendIn: undefined };      // (the fade-in stays on the first part, the fade-out on the second)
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
