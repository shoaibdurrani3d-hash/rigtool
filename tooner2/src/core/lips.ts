// F5 (owner 2026-12-12: "continue with the Voice / Lips track editing"; Cartoon Animator's Voice Clip master track: Voice (the wave, view
// only) + Lips (lip-sync keys: double-click a cell to add one; keys added later override the clip's within its range)). For a head made
// from your own layers (F1-F3) the Lips track is one keyable rig value, "rig.lip" = the mouth shape (0 = None / rest, 1..12 = the 12
// lip-sync visemes) with hold keys: the mouth snaps to each shape like drawn lip-sync. In Sprite Mode the shape is the mouth's own drawing
// (its viseme expression wins over the other mouth expressions); in Smooth Mode it is made from the mouth's smooth expressions (Open,
// Wide, Pucker...). A voice clip (the Audio voice track) linked to the character = its Voice row; "Lip-sync from the voice" writes the
// Lips keys from the sound (visemesFromAudio), "Lips from text" from typed words (assumed: a letter-based guess, no speech engine).
import type { Id, Scene } from "./types";
import { removeKeys, setKey, valueAt } from "./anim";
import { rigOf, setRig } from "./rig";
import type { FaceFx } from "./faceSetup";
import { VISEMES } from "./visemes";

export const LIP_P = "rig.lip";
export const LIPS = ["None", ...VISEMES];      // index = the key's value
export const LIP_HINT: Record<string, string> = { None: "rest (the mouth as drawn)", AEI: "A, E, I - open", L: "L - tongue up", QW: "Q, W - round small", TH: "TH - tongue out", N: "N - nearly closed", CDGKNRSTXYZ: "C D G K R S T X Y Z - teeth", BMP: "B, M, P - closed", FV: "F, V - lip under the teeth", EE: "EE - wide", O: "O - round", U: "U, OO - pucker", CHJSH: "CH, J, SH - pushed out" };
// Smooth Mode: each viseme as a mix of the mouth's smooth expressions
const LIP_SMOOTH: Record<string, Record<string, number>> = {
  AEI: { Open: 0.8 }, L: { Open: 0.45 }, QW: { Pucker: 0.75, Open: 0.15 }, TH: { Open: 0.3 }, N: { Open: 0.2 }, CDGKNRSTXYZ: { Wide: 0.4, Open: 0.2 },
  BMP: { Narrow: 0.35 }, FV: { Narrow: 0.5 }, EE: { Wide: 0.7, Open: 0.25 }, O: { Surprise: 0.8 }, U: { Pucker: 1 }, CHJSH: { Pucker: 0.45, Wide: 0.3 },
};
// F10 (owner 2026-12-13: "continue with lip key strength"; Cartoon Animator: each Lips key has a strength - a soft "mm" or a wide shout
// on the same shape). Kept in the key's own value: shape index + (strength % - 100) / 1000 (100 % = the plain index, so old keys are
// 100 %; 0 % .. 200 % = index - 0.1 .. + 0.1). The shape is the rounded value, so moving / copying / shifting a key keeps its strength.
export const LIP_STR_MAX = 200;
export const lipIndex = (v: number) => Math.round(v);
export const lipStrength = (v: number) => Math.max(0, Math.min(LIP_STR_MAX, Math.round((v - Math.round(v)) * 1000 + 100)));
export const lipValue = (i: number, pct = 100) => Math.max(0, Math.min(LIPS.length - 1, Math.round(i))) + (Math.max(0, Math.min(LIP_STR_MAX, Math.round(pct))) - 100) / 1000;
// the expression strengths with the mouth shape on top (the head pass uses this): Smooth Mode = the shape's mix × the strength; Sprite
// Mode = the shape's drawing (below 25 % the mouth stays at rest - too small to see a drawing change)
export function withLip(fx: FaceFx, fv: Record<string, number>, lip: number): Record<string, number> {
  const name = LIPS[lipIndex(lip)], w = lipStrength(lip) / 100; if (!name || name === "None") return fv;
  if (fx.exp.mouth?.[name]?.draw) { const out: Record<string, number> = {}; for (const [k, v] of Object.entries(fv)) out[k] = k.startsWith("mouth.") ? v * (/Smile|Frown|Sad|Sneer/.test(k) ? 0.35 : 0) : v; out[`mouth.${name}`] = Math.min(1.4, w); return out; }      // a drawn face: the shape itself, the mood stays in the corners of the mouth
  if (fx.mode.mouth === "sprite" && fx.exp.mouth?.[name]) return w < 0.25 ? fv : { ...fv, [`mouth.${name}`]: 1.01 };      // (just above 1: its drawing wins over a held expression's)
  const out = { ...fv }; for (const [e, k] of Object.entries(LIP_SMOOTH[name] ?? {})) if (fx.exp.mouth?.[e]) out[`mouth.${e}`] = Math.min(1.5, (out[`mouth.${e}`] ?? 0) + k * w);
  return out;
}
// Sprite Mode: the strength sizes the shape's drawing (50 % = smaller and flatter, 150 % = bigger and taller) - a per-frame Transform on
// the mouth layer added to the Face Key Editor's (rig.fk)
export function lipFk(fx: FaceFx, lip: number, fk?: Record<string, number>): Record<string, number> | undefined {
  const name = LIPS[lipIndex(lip)], w = lipStrength(lip) / 100; if (!name || name === "None" || Math.abs(w - 1) < 1e-6 || fx.mode.mouth !== "sprite" || w < 0.25) return fk;
  const L = Object.entries(fx.exp.mouth?.[name]?.layers ?? {}).find(([, q]) => q.spr !== undefined)?.[0]; if (!L) return fk;
  const out = { ...(fk ?? {}) }; out[`k.${L}.sy`] = (out[`k.${L}.sy`] ?? 0) + (w - 1) * 0.55; out[`k.${L}.sx`] = (out[`k.${L}.sx`] ?? 0) + (w - 1) * 0.18;
  return out;
}
export const lipKeys = (s: Scene, id: Id) => s.anim?.tracks[id]?.[LIP_P] ?? [];
export const lipAt = (s: Scene, id: Id, f: number): number => { const k = lipKeys(s, id); return k.length ? lipIndex(Number(valueAt(k, f) ?? 0)) : 0; };
// a Lips key at f (the shape's index; hold)
export const keyLip = (s: Scene, id: Id, f: number, i: number, pct = 100) => setKey(s, id, LIP_P, Math.max(0, Math.round(f)), lipValue(i, pct));
// the key that shows at f (on f, or the last one before it); null = none
export const lipKeyAt = (s: Scene, id: Id, f: number) => [...lipKeys(s, id)].filter((k) => k.f <= f).sort((a, b) => b.f - a.f)[0] ?? null;
// a key's strength (its shape stays); keys between f0 and f1 all at once
export function setLipStrength(s: Scene, id: Id, f: number, pct: number): Scene { const k = lipKeys(s, id).find((q) => q.f === f); return k ? keyLip(s, id, f, lipIndex(Number(k.v)), pct) : s; }
export function setLipStrengths(s: Scene, id: Id, f0: number, f1: number, pct: number | ((f: number, i: number) => number)): Scene {
  let out = s; for (const k of lipKeys(s, id)) if (k.f >= f0 && k.f <= f1) { const i = lipIndex(Number(k.v)); if (i) out = keyLip(out, id, k.f, i, typeof pct === "number" ? pct : pct(k.f, i)); }
  return out;
}
// 🔊 strengths from the voice's loudness: each key's strength follows how loud the voice is over that key's frames (loudest ~ hi %, quiet ~ lo %)
export function strengthsFromLoudness(s: Scene, id: Id, f0: number, rms: number[], lo = 55, hi = 140): Scene {
  const ks = lipKeys(s, id).filter((k) => k.f >= f0 && k.f < f0 + rms.length).sort((a, b) => a.f - b.f), mx = Math.max(1e-6, ...rms); let out = s;
  ks.forEach((k, j) => { const i = lipIndex(Number(k.v)); if (!i) return; const a = k.f - f0, b = Math.max(a + 1, (ks[j + 1]?.f ?? f0 + rms.length) - f0); let e = 0; for (let f = a; f < b; f++) e = Math.max(e, rms[f] ?? 0);
    out = keyLip(out, id, k.f, i, Math.round((lo + (hi - lo) * Math.sqrt(e / mx)) / 5) * 5); });
  return out;
}
export const removeLip = (s: Scene, id: Id, f: number) => removeKeys(s, [{ id, p: LIP_P, f }]);
export function clearLips(s: Scene, id: Id, f0: number, f1: number): Scene { const sel = lipKeys(s, id).filter((k) => k.f >= f0 && k.f <= f1).map((k) => ({ id, p: LIP_P, f: k.f })); return sel.length ? removeKeys(s, sel) : s; }
// one shape name per frame from f0 -> keys where the shape changes (the keys there before are replaced: the newer wins), rest after
export function lipsFromNames(s: Scene, id: Id, names: string[], f0: number): Scene {
  if (!names.length) return s; let out = clearLips(s, id, f0, f0 + names.length), last = -1;
  names.forEach((nm, i) => { const k = Math.max(0, LIPS.indexOf(nm)); if (k !== last) { out = keyLip(out, id, f0 + i, k); last = k; } });
  if (last !== 0) out = keyLip(out, id, f0 + names.length, 0);
  return out;
}
// typed words -> one shape per frame (a letter-based guess: digraphs first, a vowel lasts a little longer, a space = closed lips)
export function textToVisemes(text: string, perSound = 3): string[] {
  const t = text.toLowerCase(), out: string[] = [], put = (v: string, n: number) => { for (let i = 0; i < n; i++) out.push(v); };
  for (let i = 0; i < t.length; i++) {
    const c = t[i], d = t.slice(i, i + 2);
    if (d === "ch" || d === "sh") { put("CHJSH", perSound); i++; continue; }
    if (d === "th") { put("TH", perSound); i++; continue; }
    if (d === "oo" || d === "ou" || d === "ew") { put("U", perSound + 1); i++; continue; }
    if (d === "ee" || d === "ea") { put("EE", perSound + 1); i++; continue; }
    if (d === "qu" || d === "wh") { put("QW", perSound); i++; continue; }
    if ("aei".includes(c)) put("AEI", perSound + 1);
    else if (c === "o") put("O", perSound + 1); else if (c === "u") put("U", perSound + 1); else if (c === "y") put("EE", perSound);
    else if ("mbp".includes(c)) put("BMP", perSound); else if ("fv".includes(c)) put("FV", perSound); else if (c === "l") put("L", perSound);
    else if (c === "w" || c === "q") put("QW", perSound); else if (c === "j") put("CHJSH", perSound); else if (c === "n") put("N", perSound);
    else if (/[cdgkrstxz h]/.test(c) && c !== " ") put("CDGKNRSTXYZ", Math.max(1, perSound - 1));
    else if (c === " " || c === "\n") put("BMP", Math.max(1, perSound - 1));
    else if (/[.,!?;:]/.test(c)) put("None", perSound * 2);
  }
  for (let f = 1; f < out.length - 1; f++) if (out[f - 1] === out[f + 1] && out[f] !== out[f - 1] && out[f] !== "BMP") out[f] = out[f - 1];      // one-frame flickers out
  return out;
}
// the Voice row: the character's linked voice clip (at / len in frames, as when it was lip-synced)
export interface VoiceLink { clip: string; at: number; len: number }
export const voiceOf = (s: Scene, id: Id): VoiceLink | null => (rigOf(s.nodes[id]) as { voice?: VoiceLink } | null)?.voice ?? null;
export const linkVoice = (s: Scene, id: Id, v: VoiceLink | null) => setRig(s, id, (r) => { const q = { ...r } as typeof r & { voice?: VoiceLink }; if (v) q.voice = v; else delete q.voice; return q; });
// a voice clip moved by df frames: the Lips keys of every character linked to it inside its range move along (the master track carries them)
export function shiftLips(s: Scene, clip: string, df: number): Scene {
  if (!df) return s; let out = s;
  for (const n of Object.values(s.nodes)) {
    const v = voiceOf(out, n.id); if (!v || v.clip !== clip) continue;
    const ks = lipKeys(out, n.id), inside = ks.filter((k) => k.f >= v.at && k.f <= v.at + v.len), rest = ks.filter((k) => !(k.f >= v.at && k.f <= v.at + v.len));
    const moved = inside.map((k) => ({ ...k, f: Math.max(0, k.f + df) })), keep = rest.filter((k) => !moved.some((m) => m.f === k.f));
    const tr = { ...(out.anim?.tracks[n.id] ?? {}), [LIP_P]: [...keep, ...moved].sort((a, b) => a.f - b.f) };
    out = linkVoice({ ...out, anim: { ...out.anim!, tracks: { ...out.anim!.tracks, [n.id]: tr } } }, n.id, { ...v, at: Math.max(0, v.at + df) });
  }
  return out;
}
