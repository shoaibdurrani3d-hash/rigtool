// G3a: which pose / motion library is used - 2D (each entry as drawn, one view) or 3D (core/lib3d.ts: both angles per bone, right from
// every view). 3D is the default (owner 2026-12-07); the last choice is remembered on this computer. Shared by Pose > Library and the
// 3D Motion sidebar (one setting).
import { create } from "zustand";
import { toLib3D } from "../core/lib3d";
import type { MotionLib } from "../core/motionLib";
export type LibMode = "2d" | "3d";
const KEY = "t2.libMode";
const load = (): LibMode => { try { return localStorage.getItem(KEY) === "2d" ? "2d" : "3d"; } catch { return "3d"; } };
export const useLibMode = create<{ mode: LibMode }>(() => ({ mode: load() }));
export const setLibMode = (mode: LibMode) => { useLibMode.setState({ mode }); try { localStorage.setItem(KEY, mode); } catch { /* */ } };
export const libFor = (lib: MotionLib, mode: LibMode): MotionLib => (mode === "3d" ? toLib3D(lib) : lib);
