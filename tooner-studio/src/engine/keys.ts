// Keyframe evaluation with the shared transition curves.
import { SR } from "../core/sr";
import type { Ease, Key } from "./types";

const STYLE: Record<Ease, number> = { linear: 0, smooth: 1, snappy: 2, overshoot: 3, bouncy: 4, elastic: 5, anticipate: 6, hold: 0 };

export function easeU(ease: Ease | undefined, u: number, strength = 0.5, bounces = 2): number {
  if (ease === "hold") return u >= 1 ? 1 : 0;      // instant: keep the value until the next key
  const st = STYLE[ease || "smooth"];
  if (!st) return u;
  return SR.ease(u, st, strength, bounces);
}

export function evalKeys(keys: Key<number>[] | undefined, t: number, def: number): number {
  if (!keys || !keys.length) return def;
  if (t <= keys[0].t) return keys[0].v;
  const last = keys[keys.length - 1];
  if (t >= last.t) return last.v;
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i], b = keys[i + 1];
    if (t >= a.t && t <= b.t) {
      const u = (t - a.t) / Math.max(1e-6, b.t - a.t);
      return a.v + (b.v - a.v) * easeU(a.ease, u);
    }
  }
  return last.v;
}

// insert or replace a key at time t (keys stay sorted)
export function setKey(keys: Key<number>[], t: number, v: number, ease: Ease = "smooth"): Key<number>[] {
  const out = keys.filter((k) => Math.abs(k.t - t) > 1e-4);
  out.push({ t, v, ease });
  out.sort((a, b) => a.t - b.t);
  return out;
}
