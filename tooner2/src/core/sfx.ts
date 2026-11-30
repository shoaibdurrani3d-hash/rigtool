// Sound effects made in the app (owner round 7 phase 7d): no files, no licences - each one is synthesised from noise / oscillators /
// envelopes / simple filters, the same every time (seeded noise). Used by the timeline's sound clips and by Text Motion / card sounds.
export const SFX: { id: string; label: string }[] = [
  { id: "whoosh", label: "Whoosh" }, { id: "swoosh", label: "Swoosh (fast)" }, { id: "pop", label: "Pop" }, { id: "click", label: "Click / tick" }, { id: "type", label: "Typewriter key" },
  { id: "stamp", label: "Stamp thud" }, { id: "paper", label: "Paper flip" }, { id: "scribble", label: "Pen scribble" }, { id: "impact", label: "Impact / boom" }, { id: "riser", label: "Riser" },
  { id: "heartbeat", label: "Heartbeat" }, { id: "ding", label: "Ding" }, { id: "glitch", label: "Glitch" }, { id: "scratch", label: "Record scratch" }, { id: "drum", label: "Drum hit" }, { id: "sparkle", label: "Sparkle" },
];
export const SR = 48000;
// seeded white noise
function noiseGen(seed: number) { let s = (seed * 2654435761) >>> 0 || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) / 4294967296) * 2 - 1; }; }
// a two-pole state-variable filter (lowpass / bandpass / highpass), cutoff can change per sample
function svf() { let lo = 0, bp = 0; return (x: number, fc: number, q: number, sr: number, mode: "lp" | "bp" | "hp") => { const f = 2 * Math.sin((Math.PI * Math.min(fc, sr * 0.45)) / sr), hp = x - lo - q * bp; bp += f * hp; lo += f * bp; return mode === "lp" ? lo : mode === "bp" ? bp : hp; }; }
const env = (t: number, a: number, d: number) => (t < a ? t / a : Math.exp(-(t - a) / d));
// the effect as mono samples (-1..1) at sample rate sr; pitch = speed / pitch multiplier
export function synth(id: string, sr = SR, pitch = 1): Float32Array {
  const L = (sec: number) => new Float32Array(Math.max(1, Math.round((sec * sr) / pitch)));
  const n = noiseGen(id.length * 97 + id.charCodeAt(0)), f = svf(), f2 = svf();
  let out: Float32Array;
  const each = (o: Float32Array, fn: (t: number, i: number) => number) => { for (let i = 0; i < o.length; i++) o[i] = fn((i / sr) * pitch, i); return o; };
  switch (id) {
    case "whoosh": out = each(L(0.7), (t) => { const u = t / 0.7, a = Math.sin(Math.PI * u) ** 2; return f(n(), 300 + 2600 * Math.sin(Math.PI * u), 0.5, sr, "bp") * a * 1.6; }); break;
    case "swoosh": out = each(L(0.3), (t) => { const u = t / 0.3, a = Math.sin(Math.PI * u) ** 1.5; return f(n(), 800 + 5000 * u, 0.4, sr, "bp") * a * 1.8; }); break;
    case "pop": { let ph = 0; out = each(L(0.14), (t) => { const fr = 900 * Math.exp(-t * 30) + 180; ph += (2 * Math.PI * fr) / sr * pitch; return Math.sin(ph) * env(t, 0.002, 0.04); }); break; }
    case "click": out = each(L(0.03), (t) => f(n(), 4000, 0.3, sr, "hp") * env(t, 0.0005, 0.006) * 1.5); break;
    case "type": { let ph = 0; out = each(L(0.09), (t) => { ph += (2 * Math.PI * 180) / sr * pitch; return f(n(), 3200, 0.4, sr, "bp") * env(t, 0.0005, 0.008) * 1.6 + Math.sin(ph) * env(t, 0.001, 0.02) * 0.5; }); break; }
    case "stamp": { let ph = 0; out = each(L(0.35), (t) => { const fr = 110 * Math.exp(-t * 8) + 40; ph += (2 * Math.PI * fr) / sr * pitch; return Math.sin(ph) * env(t, 0.002, 0.08) * 0.9 + f(n(), 900, 0.6, sr, "lp") * env(t, 0.001, 0.03) * 0.9; }); break; }
    case "paper": out = each(L(0.4), (t) => { const crack = n() > 0.93 ? 1 : 0.25; return f(n() * crack, 2500 + 1500 * Math.sin(t * 40), 0.5, sr, "bp") * Math.sin(Math.PI * (t / 0.4)) * 1.6; }); break;
    case "scribble": out = each(L(0.6), (t) => { const wob = 0.5 + 0.5 * Math.sin(t * 2 * Math.PI * 9) * Math.sin(t * 2 * Math.PI * 2.3); return f(n(), 1800 + 900 * wob, 0.3, sr, "bp") * wob * Math.min(1, t * 20, (0.6 - t) * 20) * 1.4; }); break;
    case "impact": { let ph = 0; out = each(L(1.1), (t) => { const fr = 70 * Math.exp(-t * 3) + 32; ph += (2 * Math.PI * fr) / sr * pitch; return Math.tanh((Math.sin(ph) * env(t, 0.003, 0.35) * 1.4 + f(n(), 1200 * Math.exp(-t * 4) + 100, 0.5, sr, "lp") * env(t, 0.001, 0.15)) * 1.5); }); break; }
    case "riser": { let ph = 0; out = each(L(1.6), (t) => { const u = t / 1.6, fr = 200 + 1400 * u * u; ph += (2 * Math.PI * fr) / sr * pitch; return (Math.sin(ph) * 0.35 + f(n(), 500 + 6000 * u, 0.4, sr, "bp") * 0.9) * u * u * Math.min(1, (1.6 - t) * 30); }); break; }
    case "heartbeat": { let ph = 0; out = each(L(0.75), (t) => { ph += (2 * Math.PI * 55) / sr * pitch; const b = Math.exp(-(((t - 0.05) / 0.035) ** 2)) + 0.8 * Math.exp(-(((t - 0.3) / 0.04) ** 2)); return Math.sin(ph) * b; }); break; }
    case "ding": out = each(L(1.4), (t) => (Math.sin(2 * Math.PI * 1318 * t) + 0.5 * Math.sin(2 * Math.PI * 2636 * t) * Math.exp(-t * 3) + 0.25 * Math.sin(2 * Math.PI * 3954 * t) * Math.exp(-t * 6)) * env(t, 0.002, 0.45) * 0.5); break;
    case "glitch": out = each(L(0.35), (t) => { const seg = Math.floor(t * 40), on = (seg * 7919) % 5 < 3 ? 1 : 0, fr = [220, 880, 330, 1760, 440][seg % 5]; return (Math.sign(Math.sin(2 * Math.PI * fr * t)) * 0.4 + n() * 0.15) * on * 0.8; }); break;
    case "scratch": { let ph = 0; out = each(L(0.5), (t) => { const sp = Math.sin(t * 2 * Math.PI * 4) * 2; ph += sp * 0.05; return f(n(), 800 + 1500 * Math.abs(sp), 0.3, sr, "bp") * Math.abs(Math.sin(ph * 6)) * 1.5 * Math.min(1, (0.5 - t) * 20); }); break; }
    case "drum": { let ph = 0; out = each(L(0.5), (t) => { const fr = 160 * Math.exp(-t * 20) + 50; ph += (2 * Math.PI * fr) / sr * pitch; return Math.sin(ph) * env(t, 0.001, 0.12) + f2(n(), 6000, 0.5, sr, "hp") * env(t, 0.001, 0.02) * 0.4; }); break; }
    case "sparkle": out = each(L(0.9), (t) => { let s = 0; for (let k = 0; k < 6; k++) { const t0 = k * 0.12, fr = 2000 + k * 523; if (t > t0) s += Math.sin(2 * Math.PI * fr * (t - t0)) * Math.exp(-(t - t0) * 9); } return s * 0.25; }); break;
    default: out = L(0.05);
  }
  let peak = 0; for (let i = 0; i < out.length; i++) peak = Math.max(peak, Math.abs(out[i]));
  if (peak > 0.95) for (let i = 0; i < out.length; i++) out[i] *= 0.95 / peak;      // never clip
  return out;
}
const cache = new Map<string, Float32Array>();
export function sfxSamples(id: string, sr = SR, pitch = 1): Float32Array { const k = id + "|" + sr + "|" + pitch; let v = cache.get(k); if (!v) { v = synth(id, sr, pitch); cache.set(k, v); } return v; }
