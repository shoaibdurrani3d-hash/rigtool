// ● Recorded motions (owner 2026-12-30: "why are you not able to create a good animation setup"): real people, captured. The library of
// typed poses joined by straight lines had no weight and no timing of its own; these have. Carnegie Mellon University's motion capture
// database (mocap.cs.cmu.edu, funded by NSF EIA-0196217) and the 100STYLE dataset (Ian Mason, CC BY 4.0), cut, looped and made small by
// scripts/recorded/. Ids rec_k_*: not recorded but made by an animator for cartoon characters (KayKit Character Animations, Kay Lousberg, CC0;
// scripts/recorded/kay.cjs). Loaded the first time the 3D motions open.
import type { BvhClip } from "./motion3d";
export interface RecClip extends BvhClip { cat: string; around?: boolean }
interface Raw { joints: string[]; unit: number; clips: { id: string; n: string; c: string; h: string; f: number; l?: 1; s?: 1; a?: string; j: string[] }[] }
let all: RecClip[] | null = null, wait: Promise<RecClip[]> | null = null;
const decode = (t: string, unit: number): number[] => { const v = t.split(",").map(Number), o = new Array<number>(v.length), p = [0, 0, 0]; for (let i = 0; i < v.length; i++) { p[i % 3] += v[i]; o[i] = p[i % 3] * unit; } return o; };
const sums = (t: string): number[] => { let v = 0; return t.split(",").map((q) => (v += +q)); };
export const unpackRecorded = (raw: Raw): RecClip[] => raw.clips.map((c) => ({ id: "rec_" + c.id, name: c.n, cat: c.c, hands: c.h, n: c.f, ...(c.l ? { loop: 1 as const } : {}), ...(c.s ? { post: { neck: 23, head: 19 } } : {}), ...(c.a ? { look: sums(c.a) } : {}), j: new Proxy({} as Record<string, number[]>, lazy(raw, c.j)) }));
// (a clip's joints are read out the first time it is used)
function lazy(raw: Raw, packed: string[]): ProxyHandler<Record<string, number[]>> { const got: Record<string, number[]> = {}; const get = (k: string) => { const i = raw.joints.indexOf(k); return i < 0 ? undefined : (got[k] ??= decode(packed[i], raw.unit)); };
  return { get: (_, k) => (typeof k === "string" ? get(k) : undefined), has: (_, k) => raw.joints.includes(String(k)), ownKeys: () => raw.joints, getOwnPropertyDescriptor: (_, k) => (raw.joints.includes(String(k)) ? { enumerable: true, configurable: true, writable: true, value: get(String(k)) } : undefined) }; }
export async function loadRecorded(): Promise<RecClip[]> { if (all) return all; return (wait ??= import("../data/recorded.json").then((m) => (all = unpackRecorded((m.default ?? m) as unknown as Raw)))); }
/** made by an animator, not recorded */
export const isToon = (c: { id: string }): boolean => c.id.startsWith("rec_k_");
export const recordedNow = (): RecClip[] => all ?? [];
export const recordedOf = (id: string): RecClip | null => all?.find((c) => c.id === id) ?? big.get(id) ?? null;
const big = new Map<string, RecClip>();
/** a motion of the 📚 big library that was read in (core/bigLib.ts) */
export const putRecorded = (c: RecClip): RecClip => { const was = big.get(c.id); if (was) return was; big.set(c.id, c); return c; };
/** a little stick picture of a recorded motion at its liveliest frame, seen from 3/4 */
export function recordedThumb(c: RecClip): string {
  const hit = THUMB.get(c.id); if (hit) return hit; const J = (k: string, f: number) => c.j[k].slice(f * 3, f * 3 + 3);
  let f = 0, best = -1; for (let i = 0; i < c.n; i += 2) { const h = J("hips", i), s = ["wR", "wL", "aR", "aL"].reduce((a, k) => { const p = J(k, i); return a + Math.hypot(p[0] - h[0], p[2] - h[2]) + 0.35 * Math.max(0, p[1] - h[1]); }, 0); if (s > best) { best = s; f = i; } }
  const R = J("hR", 0), L = J("hL", 0), yaw = Math.atan2(R[2] - L[2], R[0] - L[0]), h = J("hips", f), a = yaw + Math.PI / 4 + Math.PI, P = (k: string) => { const p = J(k, f), x = p[0] - h[0], z = p[2] - h[2]; return [x * Math.cos(a) + z * Math.sin(a), -p[1]]; };
  const seg = (ks: string[], col: string) => `<polyline points="${ks.map((k) => P(k).map((v) => v.toFixed(1)).join(",")).join(" ")}" fill="none" stroke="${col}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>`, hd = P("head"), tp = P("top"), all2 = ["wR", "wL", "aR", "aL", "tR2", "tL2", "top", "hips"].map(P), x0 = Math.min(...all2.map((p) => p[0])), x1 = Math.max(...all2.map((p) => p[0])), y0 = Math.min(...all2.map((p) => p[1])) - 12, y1 = Math.max(...all2.map((p) => p[1])), W = Math.max(x1 - x0 + 30, ((y1 - y0 + 24) * 60) / 66), H = (W * 66) / 60;
  const t = "data:image/svg+xml;utf8," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${(x0 + x1) / 2 - W / 2} ${(y0 + y1) / 2 - H / 2} ${W} ${H}"><rect x="-999" y="-999" width="2999" height="2999" fill="#fff"/>${seg(["sL", "eL", "wL"], "#959595")}${seg(["hL", "kL", "aL", "tL2"], "#959595")}${seg(["hips", "chest", "neck", "head"], "#242424")}${seg(["hR", "kR", "aR", "tR2"], "#242424")}${seg(["sR", "eR", "wR"], "#242424")}<circle cx="${(hd[0] + tp[0]) / 2}" cy="${(hd[1] + tp[1]) / 2 - 3}" r="13" fill="#dfdfdf" stroke="#242424" stroke-width="5"/></svg>`);
  THUMB.set(c.id, t); return t;
}
const THUMB = new Map<string, string>();
