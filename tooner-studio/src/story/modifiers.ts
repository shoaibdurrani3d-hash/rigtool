// Story 2.0 modifiers (Phase 10D): a stack of motion modifiers on an object, like Blender's, worked out after the
// physics and added on top of whatever the object does:
//
//   Coin = prop (coin.svg) | modifiers: spin 180 + float 0.1 + squash
//
//   spin N            turns N degrees a second (3D models turn round, pictures turn on screen)
//   float A [P]       bobs up and down A metres every P seconds (2)
//   wobble A [F]      rocks A degrees, F times a second (1.5)
//   pulse A [F]       grows and shrinks by A (0.1 = 10 %), F times a second (1)
//   squash [A]        squashes when it lands or is hit (physics contacts), springs back
//   jiggle [A]        wobbles after each contact, dying away
//   follow Name [D]   follows Name at D metres (1.2), a little behind (lag)
//   look_at Name      a 3D model turns to face Name
//   trail [effect]    leaves a trail of particles (speed dust) where it moves
import type { Animated, Key, Project, PropLayer } from "../engine/types";
import { evalKeys } from "../engine/keys";
import { placementOf } from "../engine/render";
import type { ParticleDef } from "../engine/particles";
import type { StoryDoc } from "./script";

export interface ModCtx { p: Project; doc: StoryDoc; U: number; duration: number; notes: string[]; contacts: { t: number; a: string; b: string; speed: number }[]; fx: (n: string) => ParticleDef | null }

const FPS = 15;
function addTrack(L: { tracks: Record<string, Key<number>[] | undefined> } & { trackAnim?: Record<string, boolean> }, k: string, dur: number, f: (t: number) => number, def = 0, step = 1 / FPS) {
  const old = L.tracks[k] || [], out: Key<number>[] = [];
  for (let t = 0; t <= dur + 1e-6; t += step) out.push({ t: Math.round(t * 1000) / 1000, v: Math.round((evalKeys(old, t, def) + f(t)) * 100) / 100, ease: "linear" });
  L.tracks[k] = out;
  L.trackAnim = { ...(L.trackAnim || {}), [k]: true };
}
// a spring that is kicked at times (contacts) and dies away
const kicks = (times: { t: number; k: number }[], freq: number, damp: number) => (t: number) => times.reduce((s, q) => (t >= q.t ? s + q.k * Math.exp(-(t - q.t) * damp) * Math.sin((t - q.t) * freq * Math.PI * 2) : s), 0);

export function parseModifiers(text: string): { name: string; args: string[] }[] {
  return text.split(/\s*[+,;]\s*/).map((q) => q.trim()).filter(Boolean).map((q) => { const [name, ...args] = q.split(/\s+/); return { name: name.toLowerCase().replace(/-/g, "_"), args }; });
}

export function applyModifiers(c: ModCtx) {
  const { p, doc, U, duration } = c;
  for (const o of doc.objects || []) {
    const spec = o.opts.modifiers || o.opts.modifier || o.opts.mods;
    if (!spec) continue;
    const layers = p.layers.filter((l): l is PropLayer => l.kind === "prop" && l.name.toLowerCase() === o.name.toLowerCase());
    if (!layers.length) { c.notes.push(`modifiers: "${o.name}" is not in the scene`); continue; }
    for (const L of layers) for (const m of parseModifiers(spec)) {
      const a = (i: number, d: number) => { const v = Number(String(m.args[i] ?? "").replace(/[^\d.-]/g, "")); return isFinite(v) && m.args[i] !== undefined ? v : d; };
      const hits = c.contacts.filter((q) => q.a === L.id || q.b === L.id).map((q) => ({ t: q.t, k: Math.min(1, q.speed / (4 * U)) }));
      switch (m.name) {
        case "spin": { const n = a(0, 90); if (L.model) addTrack(L, "ry", duration, (t) => n * t); else addTrack(L, "rot", duration, (t) => n * t); break; }
        case "float": case "bob": case "hover": { const A = a(0, 0.1) * U, P = a(1, 2); addTrack(L, "y", duration, (t) => -A * (0.5 - 0.5 * Math.cos((t * Math.PI * 2) / P)), evalKeys(L.tracks.y, 0, p.groundY)); break; }
        case "wobble": case "rock": { const A = a(0, 8), F = a(1, 1.5); addTrack(L, "rot", duration, (t) => A * Math.sin(t * F * Math.PI * 2)); break; }
        case "pulse": case "breathe": { const A = a(0, 0.1), F = a(1, 1); addTrack(L, "scale", duration, (t) => evalKeys(L.tracks.scale, t, 1) * A * Math.sin(t * F * Math.PI * 2), 1); break; }
        case "squash": {
          const A = a(0, 0.3), sp = kicks(hits.map((q) => ({ ...q, k: q.k * A })), 3, 7);
          addTrack(L, "sx", duration, (t) => Math.max(-0.4, Math.min(0.6, sp(t))), 1); addTrack(L, "sy", duration, (t) => -Math.max(-0.4, Math.min(0.6, sp(t))), 1);
          if (!hits.length) c.notes.push(`squash on "${o.name}": it never lands or gets hit`);
          break;
        }
        case "jiggle": { const A = a(0, 14), sp = kicks(hits, 4, 5); addTrack(L, "rot", duration, (t) => A * sp(t)); break; }
        case "follow": {
          const T = p.layers.find((l) => l.name.toLowerCase() === (m.args[0] || "").toLowerCase() && (l.kind === "character" || l.kind === "rig")) as Animated | undefined;
          if (!T) { c.notes.push(`follow: "${m.args[0]}" not found`); break; }
          const D = a(1, 1.2) * U, lag = 0.35;
          let x = evalKeys(L.tracks.x, 0, 0), z = L.tracks.z?.length ? evalKeys(L.tracks.z, 0, L.z) : L.z;
          const xs: Key<number>[] = [], zs: Key<number>[] = [];
          for (let t = 0; t <= duration + 1e-6; t += 1 / FPS) {
            const q = placementOf(T, p, t), dx = x - q.x, dz = z - q.z, n = Math.hypot(dx, dz) || 1;
            const tx = q.x + (dx / n) * D, tz = q.z + (dz / n) * D, k = 1 - Math.exp(-1 / FPS / lag);
            x += (tx - x) * k; z += (tz - z) * k;
            xs.push({ t: Math.round(t * 1000) / 1000, v: Math.round(x), ease: "linear" }); zs.push({ t: Math.round(t * 1000) / 1000, v: Math.round(z), ease: "linear" });
          }
          L.tracks.x = xs; L.tracks.z = zs; L.trackAnim = { ...(L.trackAnim || {}), x: true, z: true };
          break;
        }
        case "look_at": case "face": {
          const T = p.layers.find((l) => l.name.toLowerCase() === (m.args[0] || "").toLowerCase()) as Animated | undefined;
          if (!T || !L.model) { c.notes.push(`look_at on "${o.name}": needs a 3D model and a character`); break; }
          addTrack(L, "ry", duration, (t) => { const q = placementOf(T, p, t), dx = q.x - evalKeys(L.tracks.x, t, 0), dz = q.z - (L.tracks.z?.length ? evalKeys(L.tracks.z, t, L.z) : L.z); return (Math.atan2(-dz, dx) * 180) / Math.PI; });
          break;
        }
        case "trail": {
          const fx = c.fx(m.args.join(" ") || "speed dust"); if (!fx) { c.notes.push(`trail: effect "${m.args.join(" ")}" not known`); break; }
          p.layers.push({ id: "prop_" + Math.random().toString(36).slice(2, 9), kind: "prop", name: `${fx.name} · ${L.name} trail`, visible: true, items: [], w: 140, h: 140, z: 0, tracks: { x: [{ t: 0, v: 0 }], y: [{ t: 0, v: 0 }], rot: [{ t: 0, v: 0 }], scale: [{ t: 0, v: 1 }], opacity: [{ t: 0, v: 1 }] }, attach: { layer: L.id, joint: "", at: 1, order: "back", scaleWith: false }, fx: { ...fx, angle: 0, spread: 360, speed: fx.speed * 0.2, gravity: 0, wind: 0 }, start: 0, fxMode: "trail", ...(fx.blend !== "normal" ? { blend: fx.blend } : {}) } as PropLayer);
          break;
        }
        default: c.notes.push(`modifier "${m.name}" is not known (spin, float, wobble, pulse, squash, jiggle, follow, look_at, trail)`);
      }
    }
  }
}
