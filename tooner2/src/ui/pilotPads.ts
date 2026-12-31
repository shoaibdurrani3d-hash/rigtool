// 🎛 Puppet Stage + 🕹 Motion Pilot together (Cartoon Animator 5.3: "Puppeteering with Motion Pilot"): while a pilot runs, a pressed pad acts
// at the pilot's own frame and is kept with its take. The pilot sets `take`; the stage asks it.
import { replay, type PadOp } from "../core/pads";
import type { Scene } from "../core/types";
export interface PilotTake { at: () => number; base: () => Scene; setBase: (s: Scene) => void; ops: PadOp[] }
export const pilotTake: { now: PilotTake | null } = { now: null };
/** a pad pressed or let go during a pilot take; false = no take runs */
export function padInTake(op: Omit<PadOp, "f">): boolean { const T = pilotTake.now; if (!T) return false; const f = T.at(), L = [...T.ops, { ...op, f }]; T.setBase(replay(T.base(), [L[L.length - 1]], T.ops)); T.ops.push(L[L.length - 1]); return true; }
