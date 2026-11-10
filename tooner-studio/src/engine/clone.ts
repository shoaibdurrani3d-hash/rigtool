// Fast project copy for edits and undo. Plain data only. Strings are immutable,
// so they are shared (image / audio data URLs are not copied), and big read-only
// number arrays (audio waveform peaks) are shared too. Much cheaper than
// structuredClone on every drag move, and the undo history stays small.
// face kit pose shapes ("poses") are never changed in place (a new object replaces them), so
// they are shared too: copies stay cheap with many expressions and the matched-shape cache holds
const SHARED_KEYS = new Set(["peaks", "poses"]);
export function fastClone<T>(o: T): T {
  return cl(o) as T;
}
function cl(v: unknown): unknown {
  if (v === null || typeof v !== "object") return v;
  if (Array.isArray(v)) {
    const n = v.length, out = new Array(n);
    for (let i = 0; i < n; i++) { const x = v[i]; out[i] = x === null || typeof x !== "object" ? x : cl(x); }
    return out;
  }
  if (ArrayBuffer.isView(v)) return v;                  // typed arrays: treated as read-only
  const out: Record<string, unknown> = {};
  for (const k in v as Record<string, unknown>) {
    const x = (v as Record<string, unknown>)[k];
    out[k] = x === null || typeof x !== "object" || SHARED_KEYS.has(k) ? x : cl(x);
  }
  return out;
}
