// The face packs are ~100 KB of drawings: load them the first time a face is
// added or a project with a face is drawn, not at start-up.
type FaceMod = typeof import("./bundle");
let mod: FaceMod | null = null;
let pending: Promise<FaceMod> | null = null;
const waiting = new Set<() => void>();
export const faceMod = () => mod;
export function loadFace(): Promise<FaceMod> {
  if (mod) return Promise.resolve(mod);
  if (!pending) pending = import("./bundle").then((m) => { mod = m; for (const f of waiting) f(); return m; });
  return pending;
}
// called once the module is ready (the viewport redraws)
export function onFaceLoaded(f: () => void) { waiting.add(f); return () => { waiting.delete(f); }; }
