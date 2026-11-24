// Phase 14K item 4: solo (like Illustrator / After Effects). Soloed layers, groups and characters are shown and everything else is hidden in
// the viewport / preview. The solo list lives in the editor state, never in the project: the saved visibility flags are untouched, so
// un-soloing restores everything. Export ignores solo unless asked.
import { descendants } from "./groups";
import type { Layer, Project } from "./types";

// layers that are never hidden by solo: they are not objects in the picture (the scene's lights, sound, captions) and groups (not drawn themselves)
const ALWAYS = (l: Layer) => l.kind === "light" || l.kind === "audio" || l.kind === "caption" || l.kind === "group";
const hostsOf = (l: Layer): string[] => {
  const o = l as { attach?: { layer: string } | null; parents?: { to?: { layer: string } | null }[] };
  return [o.attach?.layer, ...(o.parents || []).map((q) => q.to?.layer)].filter((x): x is string => !!x);
};

// ids shown while `solo` is active: the soloed layers, everything inside a soloed group, what is attached to a soloed character (faces, held
// objects) and the character something soloed is attached to. Empty set + active = nothing is shown.
export function soloShown(p: Project, solo: string[]): Set<string> {
  const keep = new Set<string>();
  for (const id of solo) {
    const l = p.layers.find((q) => q.id === id);
    if (!l) continue;
    keep.add(id);
    if (l.kind === "group") for (const d of descendants(p, id)) keep.add(d.id);
  }
  // attached objects follow their host (and a soloed attached object keeps its host so it can be drawn)
  for (let more = true; more; ) {
    more = false;
    for (const l of p.layers) {
      const hs = hostsOf(l);
      if (!keep.has(l.id) && hs.some((h) => keep.has(h))) { keep.add(l.id); more = true; }
      if (keep.has(l.id)) for (const h of hs) if (!keep.has(h) && p.layers.some((q) => q.id === h)) { keep.add(h); more = true; }
    }
  }
  return keep;
}
export const soloActive = (solo: string[]) => solo.length > 0;
export const isSoloed = (solo: string[], id: string) => solo.includes(id);
export function soloVisible(p: Project, l: Layer, solo: string[]): boolean {
  if (!solo.length || ALWAYS(l)) return true;
  return soloShown(p, solo).has(l.id);
}
// the project as it is shown: not-soloed layers are hidden (copies; the project itself is not changed). No solo = the same object.
export function applySolo(p: Project, solo: string[]): Project {
  const ids = solo.filter((id) => p.layers.some((l) => l.id === id));
  if (!ids.length) return p;
  const show = soloShown(p, ids);
  return { ...p, layers: p.layers.map((l) => (ALWAYS(l) || show.has(l.id) || !l.visible ? l : { ...l, visible: false })) };
}
export function toggleSolo(solo: string[], id: string): string[] { return solo.includes(id) ? solo.filter((q) => q !== id) : [...solo, id]; }
