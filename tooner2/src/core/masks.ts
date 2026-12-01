// Masks + bump (owner round 6 phase 4). A mask: another object (shape or group) cuts this object (or every shape in this group) - by its
// alpha (its outline) or its brightness (gradients / textures give soft masks), optionally inverted; the mask object itself is hidden from
// the picture (extra.isMask) but stays editable and animatable. Bump: a height map shades the surface - noise, a texture or other shapes'
// brightness - from a light angle (or the scene's key light / sun). Both live in node.extra so files keep them.
import type { Id, Scene, SceneNode } from "./types";
import { drawOrder } from "./doc";

export interface MaskSpec { id: Id; mode: "alpha" | "luma"; invert: boolean }
export interface BumpSpec { on?: boolean; src: "noise" | "texture" | "shapes"; scale: number; strength: number; angle: number; sun?: boolean; tex?: string; node?: Id }
// a cast shadow for any object (phase 5): laid on the ground from the object's base, optionally only on another object ("falls on")
// kind: soft (blurred, "Softness") or sharp; onto "@below" = the object under its base; lights = shadows from each nearby point / spot / area
// light (far = long and soft, near = short contact shadow), pointing away from the light
export interface CastSpec { on?: boolean; angle?: number; length?: number; opacity?: number; color?: string; blur?: number; sun?: boolean; onto?: Id; kind?: "soft" | "sharp"; lights?: boolean; near?: boolean; far?: boolean; own?: boolean; height?: number; caster?: "shape" | "feet" | "custom"; casterId?: Id; style?: "shape" | "blob" }      // round 9c: caster custom = another (hidden) shape casts for it; style blob = a soft ellipse under it, turned / stretched by the sun      // top view: height = how tall it stands (auto from its size), caster feet = only a small footprint casts (characters)      // near / far: old files only (one shadow per light now); own = its own look instead of the lights' 
export const castOf = (n: SceneNode | undefined) => (n?.extra as { cast?: CastSpec } | undefined)?.cast ?? null;
export const defaultCast = (): CastSpec => ({ on: true, angle: 30, length: 0.8, opacity: 0.45, color: "#0a1420", blur: 6, sun: true });
export const maskOf = (n: SceneNode | undefined) => (n?.extra as { mask?: MaskSpec } | undefined)?.mask ?? null;
export const bumpOf = (n: SceneNode | undefined) => (n?.extra as { bump?: BumpSpec } | undefined)?.bump ?? null;
export const isMaskSrc = (n: SceneNode | undefined) => !!(n?.extra as { isMask?: boolean } | undefined)?.isMask;
export const defaultBump = (): BumpSpec => ({ on: true, src: "noise", scale: 24, strength: 0.6, angle: -45, sun: false });
const withExtra = (n: SceneNode, patch: Record<string, unknown>): SceneNode => {
  const e: Record<string, unknown> = { ...(n.extra ?? {}), ...patch }; for (const k of Object.keys(e)) if (e[k] === undefined) delete e[k];
  const { extra: _x, ...rest } = n; void _x; return (Object.keys(e).length ? { ...rest, extra: e } : rest) as SceneNode;
};
export function setExtra(s: Scene, ids: Id[], patch: Record<string, unknown>): Scene {
  const nodes = { ...s.nodes }; for (const id of ids) if (nodes[id]) nodes[id] = withExtra(nodes[id], patch); return { ...s, nodes };
}
// Make mask: the topmost selected object masks the others (like Illustrator's clipping mask)
export function makeMask(s: Scene, ids: Id[], mode: MaskSpec["mode"] = "alpha", invert = false): { scene: Scene; mask: Id | null } {
  const sel = ids.filter((id) => s.nodes[id]); if (sel.length < 2) return { scene: s, mask: null };
  const order = drawOrder(s).map((n) => n.id), top = (id: Id) => { let best = -1; const walk = (q: Id) => { best = Math.max(best, order.indexOf(q)); const n = s.nodes[q]; if (n?.kind === "group") n.children.forEach(walk); }; walk(id); return best; };
  const mask = [...sel].sort((a, b) => top(b) - top(a))[0], targets = sel.filter((id) => id !== mask);
  let out = setExtra(s, [mask], { isMask: true });
  out = setExtra(out, targets, { mask: { id: mask, mode, invert } satisfies MaskSpec });
  return { scene: out, mask };
}
// release: the objects lose their mask; a mask object nothing uses any more shows again
export function releaseMask(s: Scene, ids: Id[]): Scene {
  let out = setExtra(s, ids, { mask: undefined });
  const used = new Set(Object.values(out.nodes).map((n) => maskOf(n)?.id).filter(Boolean) as Id[]);
  const orphan = Object.values(out.nodes).filter((n) => isMaskSrc(n) && !used.has(n.id)).map((n) => n.id);
  if (orphan.length) out = setExtra(out, orphan, { isMask: undefined });
  return out;
}
