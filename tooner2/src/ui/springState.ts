import { create } from "zustand";
import type { Id } from "../core/types";
/** 🌀 Spring · ▦ FFD window: what the next click puts on, and on whom. hit = the shape clicked last on the canvas (a ponytail is drawn in the head
 *  at some angles: a click on it means the hair); pick = pieces chosen in the window instead */
export const useSpr = create<{ whole: boolean; here: boolean; preset: string; b: number; s: number; k: number; off: Record<string, boolean>; hit: Id | null; pick: string[] | null }>(() => ({ whole: true, here: false, preset: "default", b: 50, s: 45, k: 1, off: {}, hit: null, pick: null }));
