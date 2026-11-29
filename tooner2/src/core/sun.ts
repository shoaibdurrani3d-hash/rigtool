// Sun & time of day (owner round 6 phase 3): one clock for the whole scene. The time (hours, keyable on the track "sun:" "time") sets where
// the sun (or moon) is, its colour temperature (Kelvin, automatic by height + a warmth shift), how bright the scene is, the sky colour, the
// colour grade, the light rays, the key light's direction and colour, and every generator's cast shadow (re-aimed and stretched away from
// the sun, fading when it is low or cloudy). Nothing in the document changes: applySun() gives the scene as it is drawn at that time, so
// keying 6:00 -> 18:00 over the timeline plays a timelapse.
import type { Aff } from "./geom";
import type { Light, Scene } from "./types";

export interface SunTime { on: boolean; time: number; warmth: number; cloud: number; strength: number; horizon: number; dir: 1 | -1; sky: boolean; shadows: boolean }
export const SUNK = "sun:";
export const defaultSun = (): SunTime => ({ on: true, time: 12, warmth: 0, cloud: 0, strength: 1, horizon: 0.62, dir: 1, sky: true, shadows: true });
export const SUN_PROPS: { id: keyof SunTime; label: string; min: number; max: number; step: number }[] = [
  { id: "time", label: "Time of day (h)", min: 0, max: 24, step: 0.05 }, { id: "warmth", label: "Warmth (K shift)", min: -3000, max: 3000, step: 50 },
  { id: "cloud", label: "Clouds / overcast", min: 0, max: 1, step: 0.01 }, { id: "strength", label: "Effect strength", min: 0, max: 1.5, step: 0.01 },
];
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const clock = (h: number) => { const t = ((h % 24) + 24) % 24, hh = Math.floor(t), mm = Math.round((t - hh) * 60); return `${String(mm === 60 ? hh + 1 : hh).padStart(2, "0")}:${String(mm === 60 ? 0 : mm).padStart(2, "0")}`; };

// colour of a black body at K Kelvin (Tanner Helland's fit), 0..1
export function kelvinRGB(K: number): [number, number, number] {
  const t = clamp(K, 1000, 15000) / 100;
  const r = t <= 66 ? 255 : 329.698727446 * Math.pow(t - 60, -0.1332047592);
  const g = t <= 66 ? 99.4708025861 * Math.log(t) - 161.1195681661 : 288.1221695283 * Math.pow(t - 60, -0.0755148492);
  const b = t >= 66 ? 255 : t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  return [clamp(r, 0, 255) / 255, clamp(g, 0, 255) / 255, clamp(b, 0, 255) / 255];
}
const toHex = (c: [number, number, number]) => "#" + c.map((v) => Math.round(clamp(v, 0, 1) * 255).toString(16).padStart(2, "0")).join("");
const hex = (c: string): [number, number, number] => { const m = /^#?([0-9a-f]{6})/i.exec(c.trim()); const v = m ? parseInt(m[1], 16) : 0; return [(v >> 16 & 255) / 255, (v >> 8 & 255) / 255, (v & 255) / 255]; };
const mix = (a: [number, number, number], b: [number, number, number], t: number): [number, number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
// sky colour through the day (hour, colour), wraps at midnight
const SKY: [number, string][] = [[0, "#0a0f26"], [4.5, "#141a3e"], [5.5, "#3a3462"], [6, "#c7766a"], [6.6, "#e8a77c"], [7.5, "#9cc0e2"], [12, "#6fb0ee"], [16.5, "#8fb6dc"], [17.4, "#e8a670"], [18, "#d0645a"], [18.6, "#5a3a6c"], [19.6, "#1c1e48"], [24, "#0a0f26"]];
export function skyAt(h: number): [number, number, number] {
  const t = ((h % 24) + 24) % 24; let i = 1; while (i < SKY.length - 1 && SKY[i][0] < t) i++;
  const a = SKY[i - 1], b = SKY[i], u = (t - a[0]) / (b[0] - a[0] || 1);
  return mix(hex(a[1]), hex(b[1]), u);
}

export interface SunState {
  elev: number; up: boolean; moon: boolean;      // elev: sun height -1..1 (sin of its arc); moon = the moon is the light (night)
  x: number; y: number;                         // where the sun / moon is (world units, frame space)
  K: number; color: string; level: number;      // colour temperature, its colour, light level 0..1
  sky: string; exposure: number; tintAmt: number; sat: number; rays: number; shadowOp: number;
}
export function sunState(sun: SunTime, fw: number, fh: number): SunState {
  const t = ((sun.time % 24) + 24) % 24, elev = Math.sin((Math.PI * (t - 6)) / 12), day = smooth(-0.1, 0.12, elev), cl = clamp(sun.cloud, 0, 1);
  const u = (t - 6) / 12, um = ((t + 6) % 24) / 12, moon = elev < 0, moonElev = Math.max(0, Math.sin(Math.PI * um)) * 0.7;
  const k = moon ? um : u, e = moon ? moonElev : Math.max(0, elev), hz = fh * clamp(sun.horizon, 0.2, 0.95);
  const x = fw * (0.5 + sun.dir * (clamp(k, -0.1, 1.1) - 0.5) * 0.9), y = hz - e * hz * 0.85;
  const Kauto = moon ? 8200 : 1900 + 4600 * Math.pow(clamp(elev * 1.7, 0, 1), 0.75), K = clamp(Kauto - sun.warmth + cl * 900, 1200, 14000);
  const level = (0.16 + 0.04 * moonElev) * (1 - day) + (0.3 + 0.7 * clamp(elev * 2.2, 0, 1)) * day;
  const S = clamp(sun.strength, 0, 1.5), skyC = mix(skyAt(t), [0.55, 0.58, 0.62].map((v) => v * (0.35 + 0.65 * level)) as [number, number, number], cl * 0.75);
  return {
    elev, up: elev > 0, moon, x, y, K, color: toHex(kelvinRGB(K)), level, sky: toHex(skyC),
    exposure: Math.max(-1.7, Math.log2(Math.max(0.05, level))) * 0.85 * S, tintAmt: 0.6 * S * (1 - cl * 0.5), sat: (-0.45 * (1 - day) - 0.3 * cl) * S,
    rays: elev > 0 ? 0.45 * (1 - clamp(elev * 2.5, 0, 1)) * (1 - cl) * S : 0, shadowOp: clamp(elev * 5, 0, 1) * (1 - 0.85 * cl) + (moon ? 0.2 * moonElev : 0),
  };
}
// a generator's cast shadow made with (angle0, length0, flip) re-aimed at the sun: the extra transform in the shadow node's own space
export function shadowAim(st: SunState, wx: number, fw: number, fh: number): { angle: number; length: number } {
  const dx = (wx - st.x) / fw;
  return { angle: (Math.atan2(0.55, dx * 2) * 180) / Math.PI, length: clamp(0.25 + (st.y / fh) * 1.7, 0.25, 2.6) };
}
const shA = (angle: number, length: number, flip: number) => { const a = (angle * Math.PI) / 180, cx = Math.cos(a) * length, sy = Math.sin(a) * 0.5, ky = length * (Math.abs(sy) < 0.08 ? (sy < 0 ? -0.08 : 0.08) : sy); return [flip, 0, -cx, -ky] as const; };      // columns: x -> (flip, 0), y -> (-cx, -ky)
export function shadowXform(a0: number, l0: number, flip: number, a1: number, l1: number): Aff {
  const [A, B, C, D] = shA(a0, l0, flip), det = A * D - C * B || 1e-6, [E, F, G, H] = shA(a1, l1, flip);
  const i00 = D / det, i01 = -C / det, i10 = -B / det, i11 = A / det;      // inverse of [[A C],[B D]]
  // M = A1 * inv(A0); Aff = [m00, m10, m01, m11, 0, 0]
  return [E * i00 + G * i10, F * i00 + H * i10, E * i01 + G * i11, F * i01 + H * i11, 0, 0];
}

// the scene as it is drawn at the sun's time (look, sky, key light); generator shadows are re-aimed by the renderer with shadowAim / shadowXform
export function applySun(s: Scene): { scene: Scene; st: SunState | null } {
  const sun = s.sun; if (!sun || !sun.on) return { scene: s, st: null };
  const fw = s.frame.w, fh = s.frame.h, st = sunState(sun, fw, fh), L = s.look, g = L.grade;
  const tint = kelvinRGB(st.K), m = Math.max(...tint), tn: [number, number, number] = [tint[0] / m, tint[1] / m, tint[2] / m];
  const look = {
    ...L,
    grade: { ...g, exposure: g.exposure + st.exposure, saturation: g.saturation + st.sat, tint: toHex(g.tintAmount > 0 ? mix(hex(g.tint), tn, st.tintAmt) : tn), tintAmount: Math.max(g.tintAmount, st.tintAmt) },
    haze: { ...L.haze, color: toHex(mix(hex(L.haze.color), hex(st.sky), 0.5)) },
    rays: st.rays > L.rays.strength && st.up ? { ...L.rays, x: st.x / fw, y: st.y / fh, color: st.color, strength: st.rays } : L.rays,
  };
  const keyAngle = (Math.atan2(st.y - fh / 2, st.x - fw / 2) * 180) / Math.PI;      // the key light comes FROM the sun / moon
  const lights0 = s.lights ?? [], has = lights0.some((q) => q.type === "sun");
  const virt: Light = { id: "sun~", type: "sun", name: "Sun", on: true, x: 0, y: 0, angle: keyAngle, color: st.color, intensity: st.level, radius: 0, spread: 0, rim: 0.6, halo: 0, link: "all", ids: [] };
  const lights = has ? lights0.map((q) => (q.type === "sun" ? { ...q, angle: keyAngle, color: st.color, intensity: q.intensity * st.level, rim: q.rim * (1 - 0.7 * clamp(sun.cloud, 0, 1)) * (st.up ? 1 : 0.4) } : q)) : [...lights0, virt];
  return { scene: { ...s, look, lights, frame: sun.sky ? { ...s.frame, bg: st.sky } : s.frame }, st };
}
