// owner 2026-12-10: "need to have option to delete copy and move bone data in timeline, so I can easily copy from one bone to another and
// make new changes". A bone's keys are the free-bones modifier's tracks p.r_<bone> (turn), p.s_ (length), p.x_ / p.y_ (move). Copied keys
// paste back where they came from, or onto ANOTHER bone (of this rig or another character): one bone -> the bone picked; a chain (an arm:
// upper, fore, hand) -> the bone picked and the bones below it, in the same order (parents first).
import type { Id, Scene } from "./types";
import { MODK, putKey, newAnim, type KeyClip } from "./anim";
import { boneOrder, fbDef } from "./freeBones";

export const boneOfKey = (p: string): { ch: string; bone: string } | null => { const m = /^p\.([rsxy])_(.+)$/.exec(p); return m ? { ch: m[1], bone: m[2] } : null; };
const modOf = (s: Scene, trackId: Id) => (s.mods ?? []).find((m) => MODK + m.id === trackId && m.type === "bones");
// every key of these bones (all their channels)
export function boneKeySel(s: Scene, modId: string, bones: string[]): { id: Id; p: string; f: number }[] {
  const id = MODK + modId, tr = s.anim?.tracks[id] ?? {}, want = new Set(bones), out: { id: Id; p: string; f: number }[] = [];
  for (const p in tr) { const b = boneOfKey(p); if (b && want.has(b.bone)) for (const k of tr[p]) out.push({ id, p, f: k.f }); }
  return out;
}
export const isBoneClip = (clip: KeyClip[]) => clip.length > 0 && clip.every((c) => c.id.startsWith(MODK) && !!boneOfKey(c.p));
// the bones a clip holds, parents first (in the rig they came from)
export function clipBones(s: Scene, clip: KeyClip[]): string[] {
  const ids = [...new Set(clip.map((c) => boneOfKey(c.p)?.bone).filter(Boolean) as string[])], m = modOf(s, clip[0]?.id ?? "");
  return m ? boneOrder(fbDef(m.p).bones).map((b) => b.id).filter((id) => ids.includes(id)).concat(ids.filter((id) => !fbDef(m.p).bones.some((b) => b.id === id))) : ids;
}
// paste a clip of bone keys at frame f onto bone `to` of modifier `modId` (and the bones below it for a chain)
export function pasteBoneKeys(s: Scene, clip: KeyClip[], f: number, modId: string, to: string): { scene: Scene; keys: { id: Id; p: string; f: number }[]; map: [string, string][] } {
  const tm = (s.mods ?? []).find((m) => m.id === modId); if (!tm || !isBoneClip(clip)) return { scene: s, keys: [], map: [] };
  const src = clipBones(s, clip), tb = boneOrder(fbDef(tm.p).bones), under = new Set([to]); for (const b of tb) if (b.par && under.has(b.par)) under.add(b.id);
  const dst = tb.filter((b) => under.has(b.id)).map((b) => b.id), map = new Map<string, string>(); src.forEach((id, i) => { if (dst[i]) map.set(id, dst[i]); });
  let out = s.anim ? s : { ...s, anim: newAnim() }; const keys: { id: Id; p: string; f: number }[] = [], id = MODK + modId;
  for (const c of clip) { const b = boneOfKey(c.p)!, t = map.get(b.bone); if (!t) continue; const p = `p.${b.ch}_${t}`, at = Math.max(0, f + c.df); out = putKey(out, id, p, { ...c.key, f: at }); keys.push({ id, p, f: at }); }
  return { scene: out, keys, map: [...map] };
}
