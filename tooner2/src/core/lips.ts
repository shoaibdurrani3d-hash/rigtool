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
import { VISEMES, type FaceFx } from "./faceSetup";

export const LIP_P = "rig.lip";
export const LIPS = ["None", ...VISEMES];      // index = the key's value
export const LIP_HINT: Record<string, string> = { None: "rest (the mouth as drawn)", AEI: "A, E, I - open", L: "L - tongue up", QW: "Q, W - round small", TH: "TH - tongue out", N: "N - nearly closed", CDGKNRSTXYZ: "C D G K R S T X Y Z - teeth", BMP: "B, M, P - closed", FV: "F, V - lip under the teeth", EE: "EE - wide", O: "O - round", U: "U, OO - pucker", CHJSH: "CH, J, SH - pushed out" };
// Smooth Mode: each viseme as a mix of the mouth's smooth expressions
const LIP_SMOOTH: Record<string, Record<string, number>> = {
  AEI: { Open: 0.8 }, L: { Open: 0.45 }, QW: { Pucker: 0.75, Open: 0.15 }, TH: { Open: 0.3 }, N: { Open: 0.2 }, CDGKNRSTXYZ: { Wide: 0.4, Open: 0.2 },
  BMP: { Narrow: 0.35 }, FV: { Narrow: 0.5 }, EE: { Wide: 0.7, Open: 0.25 }, O: { Surprise: 0.8 }, U: { Pucker: 1 }, CHJSH: { Pucker: 0.45, Wide: 0.3 },
};
// the expression strengths with the mouth shape on top (the head pass uses this)
export function withLip(fx: FaceFx, fv: Record<string, number>, lip: number): Record<string, number> {
  const name = LIPS[Math.round(lip)]; if (!name || name === "None") return fv;
  if (fx.mode.mouth === "sprite" && fx.exp.mouth?.[name]) return { ...fv, [`mouth.${name}`]: 1.01 };      // (just above 1: its drawing wins over a held expression's)
  const out = { ...fv }; for (const [e, w] of Object.entries(LIP_SMOOTH[name] ?? {})) if (fx.exp.mouth?.[e]) out[`mouth.${e}`] = Math.min(1.5, (out[`mouth.${e}`] ?? 0) + w);
  return out;
}
export const lipKeys = (s: Scene, id: Id) => s.anim?.tracks[id]?.[LIP_P] ?? [];
export const lipAt = (s: Scene, id: Id, f: number): number => { const k = lipKeys(s, id); return k.length ? Math.round(Number(valueAt(k, f) ?? 0)) : 0; };
// a Lips key at f (the shape's index; hold)
export const keyLip = (s: Scene, id: Id, f: number, i: number) => setKey(s, id, LIP_P, Math.max(0, Math.round(f)), Math.max(0, Math.min(LIPS.length - 1, Math.round(i))));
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
