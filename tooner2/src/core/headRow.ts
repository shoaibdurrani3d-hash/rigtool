// 🎥 The head of a 3D motion on its own row (owner 2026-12-31: "is this how Cartoon Animator controls the face?" Its manual, Import 3D Motion
// Panel: "Facial animation will be saved on the Facial Clip track, including the head movements on the Head sub-track. Body animation will be
// saved on the Motion track"). The motion clip keeps the head's turn, so both move together; the Facial Clip row shows it as a bar of its own:
// off, weaker, stronger, or cut loose into a facial clip that is moved, looped, blended and deleted without the body.
import type { Id, Scene } from "./types";
import { clipValue, mclipsOf, mend, putMClips, type MClip } from "./motionClips";
import { addFClip, clipFromFrames, type FClip } from "./faceClips";
import { rigOf } from "./rig";
const headKey = (c: MClip): string | null => Object.keys(c.keys).find((p) => p.startsWith("rig.v.") && c.keys[p].some((k) => Math.abs(Number(k.v)) > 0.5)) ?? null;
/** the motion clips of a character whose head turns by itself */
export const headClips = (s: Scene, char: Id): MClip[] => (rigOf(s.nodes[char])?.h360 ? mclipsOf(s, char).filter((c) => !!headKey(c)) : []);
export const headStrength = (c: MClip): number => c.o?.head ?? 1;
export const setHeadStrength = (s: Scene, id: string, v: number): Scene => putMClips(s, mclipsOf(s).map((c) => { if (c.id !== id || !c.o) return c; const { head: _h, ...o } = c.o; void _h; return { ...c, o: Math.abs(v - 1) < 1e-6 ? o : { ...o, head: v } }; }));
/** ✂ the head's turn becomes a facial clip of its own (the same place, the same movement); the body's clip lets the head go */
export function headToClip(s: Scene, id: string): { scene: Scene; clip: FClip } | null {
  const c = mclipsOf(s).find((q) => q.id === id), p = c && headKey(c); if (!c || !p || !c.o) return null; const full = headStrength(c) ? c : { ...c, o: { ...c.o, head: 1 } };      // (off in the body's motion: its recorded look can still be taken out as a clip)
  const frames = Array.from({ length: mend(c) - c.at }, (_, i) => ({ "rig.hx": clipValue(full, p, c.at + i, 0) / 90 })), clip = clipFromFrames(c.char, "Head · " + c.name, c.at, frames); clip.blendIn = Math.min(4, clip.len); clip.blendOut = Math.min(4, clip.len);
  return { scene: addFClip(setHeadStrength(s, id, 0), clip), clip };
}
