// 🧍 Body Creator (owner 2026-12-29: "make the character body creator with a good bone system like Cartoon Animator has"; "when creating body
// you don't need to have head on it"; "choose the style first will open the panel with only its settings and sliders"): the styles.
// A style = its own proportions + its own list of sliders. Every style ends in the same measures (Meas), so the same bones, sheets and
// drawing code serve them all. Character units: the whole person with a head is 300 high, the ground is y = 0, up is minus.
export type StyleId = "stick" | "manga" | "shapes" | "comic" | "real";
export type Top = "tee" | "long" | "shirt" | "tank";
export type Bottom = "trousers" | "shorts" | "skirt";
export type Shoe = "sneaker" | "boot" | "flat";
export interface BodyCols { skin: string; top: string; bottom: string; shoe: string; trim: string; ink: string }
export interface BodySpec { v: 1; style: StyleId; sl: Record<string, number>; col: BodyCols; top: Top; bottom: Bottom; shoe: Shoe; tuck?: boolean; join?: boolean; hand: number; name?: string }

/** the measures of a body (character units; w = half widths) */
export interface Meas {
  headH: number; headW: number; neckL: number; neckW: number; torso: number; leg: number; sh: number; slope: number; chest: number; waist: number; hip: number; belly: number;
  arm: number; armW: [number, number, number]; legW: [number, number, number]; muscle: number; calf: number; hand: number; finger: number; tip: number; foot: number; footH: number;
  corner: number; line: number; plain: boolean; dots: number; shape: number;
}
const M = (o: Partial<Meas>): Meas => ({ headH: 60, headW: 60, neckL: 9, neckW: 8, torso: 84, leg: 140, sh: 34, slope: 5, chest: 28, waist: 22, hip: 22, belly: 0, arm: 92, armW: [10, 8, 6], legW: [13, 10, 7], muscle: 0, calf: 0, hand: 0.3, finger: 1, tip: 0.2, foot: 26, footH: 11, corner: 0, line: 1.6, plain: false, dots: 0, shape: 0, ...o });

/** a slider: what it is called and what it does to the measures (t = -1 .. 1, 0 = the style as designed) */
export interface Slider { k: string; l: string; grp: "Body" | "Arms and legs" | "Hands and feet" | "Line"; tip: string; f: (m: Meas, t: number) => void; zero?: boolean }
const x = (t: number, lo: number, hi: number) => (t < 0 ? 1 + t * (1 - lo) : 1 + t * (hi - 1));
const S: Record<string, Slider> = {
  torso: { k: "torso", l: "Torso length", grp: "Body", tip: "How long the body is from the neck to the hips", f: (m, t) => { m.torso *= x(t, 0.68, 1.4); } },
  neck: { k: "neck", l: "Neck length", grp: "Body", tip: "From the collar to the chin", f: (m, t) => { m.neckL *= x(t, 0.2, 2.6); } },
  neckW: { k: "neckW", l: "Neck width", grp: "Body", tip: "Thin to bull neck", f: (m, t) => { m.neckW *= x(t, 0.6, 1.7); } },
  sh: { k: "sh", l: "Shoulders", grp: "Body", tip: "Narrow to wide; the arms go along", f: (m, t) => { m.sh *= x(t, 0.68, 1.4); m.chest *= x(t, 0.82, 1.2); } },
  slope: { k: "slope", l: "Shoulder slope", grp: "Body", tip: "Square to sloping shoulders", f: (m, t) => { m.slope *= x(t, 0.05, 2.6); } },
  chest: { k: "chest", l: "Chest", grp: "Body", tip: "Width under the arms", f: (m, t) => { m.chest *= x(t, 0.74, 1.26); } },
  waist: { k: "waist", l: "Waist", grp: "Body", tip: "Thin to wide in the middle", f: (m, t) => { m.waist *= x(t, 0.6, 1.6); } },
  hip: { k: "hip", l: "Hips", grp: "Body", tip: "Width where the legs start", f: (m, t) => { m.hip *= x(t, 0.75, 1.5); } },
  belly: { k: "belly", l: "Belly", grp: "Body", tip: "A round belly; it also shows from the side", zero: true, f: (m, t) => { m.belly = Math.max(0, t) * 17; } },
  v: { k: "v", l: "V shape", grp: "Body", tip: "Straight body to a hero's V: chest wider, waist thinner", f: (m, t) => { m.chest *= 1 + 0.16 * t; m.sh *= 1 + 0.1 * t; m.waist *= 1 - 0.24 * t; } },
  weight: { k: "weight", l: "Weight", grp: "Body", tip: "Slim to heavy: the whole body, arms and legs", f: (m, t) => { const k = x(t, 0.8, 1.55); m.waist *= x(t, 0.78, 1.8); m.hip *= k; m.chest *= x(t, 0.88, 1.32); m.belly += Math.max(0, t) * 10; m.armW = m.armW.map((w) => w * k) as Meas["armW"]; m.legW = m.legW.map((w) => w * x(t, 0.82, 1.45)) as Meas["legW"]; m.neckW *= x(t, 0.9, 1.35); } },
  shape: { k: "shape", l: "Torso shape", grp: "Body", tip: "Triangle standing on its tip, through a block, to a pear", f: (m, t) => { m.shape = t; const c = 1 - 0.3 * t, h = 1 + 0.55 * t; m.sh *= 1 - 0.2 * t; m.chest *= c; m.waist *= 1 + 0.42 * t; m.hip *= t > 0 ? h : 1 + 0.2 * t; } },
  muscle: { k: "muscle", l: "Muscle", grp: "Arms and legs", tip: "Round upper arms, forearms and calves", zero: true, f: (m, t) => { m.muscle = Math.max(0, t); m.armW[0] *= 1 + 0.28 * Math.max(0, t); m.calf = Math.max(m.calf, t * 0.8); } },
  arm: { k: "arm", l: "Arm length", grp: "Arms and legs", tip: "Shoulder to wrist", f: (m, t) => { m.arm *= x(t, 0.7, 1.4); } },
  armW: { k: "armW", l: "Arm width", grp: "Arms and legs", tip: "Thin to thick arms", f: (m, t) => { m.armW = m.armW.map((w) => w * x(t, 0.55, 1.6)) as Meas["armW"]; } },
  fore: { k: "fore", l: "Forearm", grp: "Arms and legs", tip: "Thin wrists to big sailor forearms", f: (m, t) => { m.armW[1] *= x(t, 0.8, 1.35); m.armW[2] *= x(t, 0.62, 1.75); } },
  leg: { k: "leg", l: "Leg length", grp: "Arms and legs", tip: "Hip to ankle", f: (m, t) => { m.leg *= x(t, 0.55, 1.35); } },
  legW: { k: "legW", l: "Leg width", grp: "Arms and legs", tip: "Thin to thick legs", f: (m, t) => { m.legW = m.legW.map((w) => w * x(t, 0.55, 1.5)) as Meas["legW"]; } },
  taper: { k: "taper", l: "Leg taper", grp: "Arms and legs", tip: "Straight pipes to legs that end thin", f: (m, t) => { m.legW[1] *= 1 - 0.14 * t; m.legW[2] *= 1 - 0.42 * t; } },
  hand: { k: "hand", l: "Hand size", grp: "Hands and feet", tip: "All the hands of the sheet", f: (m, t) => { m.hand *= x(t, 0.6, 1.7); } },
  finger: { k: "finger", l: "Finger length", grp: "Hands and feet", tip: "Stubby to long fingers", f: (m, t) => { m.finger *= x(t, 0.7, 1.35); } },
  foot: { k: "foot", l: "Foot size", grp: "Hands and feet", tip: "Length and height of the shoes", f: (m, t) => { m.foot *= x(t, 0.65, 1.6); m.footH *= x(t, 0.8, 1.35); } },
  corner: { k: "corner", l: "Corner sharpness", grp: "Line", tip: "Round to sharp, cut corners", f: (m, t) => { m.corner = Math.max(0, Math.min(1, 0.55 + 0.45 * t)); } },
  line: { k: "line", l: "Line width", grp: "Line", tip: "The outline; all the way down = no outline", f: (m, t) => { m.line = t <= -0.98 ? 0 : m.line * x(t, 0.25, 2.2); } },
  thick: { k: "thick", l: "Limb thickness", grp: "Body", tip: "Every line of the stick body", f: (m, t) => { const k = x(t, 0.45, 2.4); m.armW = m.armW.map((w) => w * k) as Meas["armW"]; m.legW = m.legW.map((w) => w * k) as Meas["legW"]; m.chest *= k; m.waist *= k; m.neckW *= k; } },
  dots: { k: "dots", l: "Joint dots", grp: "Line", tip: "A round dot on elbows, knees, shoulders and hips", zero: true, f: (m, t) => { m.dots = Math.max(0, t); } },
};
export interface StyleDef { id: StyleId; name: string; note: string; base: () => Meas; sliders: string[]; spec: Omit<BodySpec, "v" | "style" | "sl">; clothes: boolean }
const col = (skin: string, top: string, bottom: string, shoe: string, trim: string, ink: string): BodyCols => ({ skin, top, bottom, shoe, trim, ink });
export const STYLES: StyleDef[] = [
  { id: "comic", name: "Comic", note: "Thick line, wide shoulders, sharp corners", clothes: true, sliders: ["sh", "v", "chest", "waist", "torso", "neck", "neckW", "slope", "belly", "arm", "armW", "fore", "muscle", "leg", "legW", "taper", "hand", "finger", "foot", "corner", "line"],
    base: () => M({ headH: 72, headW: 62, neckL: 7, neckW: 11, torso: 82, leg: 126, sh: 39, slope: 5, chest: 31, waist: 20, hip: 19, arm: 90, armW: [12.5, 9.2, 7.2], legW: [14.5, 11, 8], muscle: 0.35, calf: 0.25, hand: 0.36, foot: 38, footH: 15.5, corner: 0.55, line: 2.6 }),
    spec: { col: col("#eab08a", "#c8343a", "#2b2d38", "#f1efe9", "#f4c542", "#15141a"), top: "tee", bottom: "trousers", shoe: "sneaker", hand: 0 } },
  { id: "manga", name: "Manga", note: "Long legs, slim body, thin line", clothes: true, sliders: ["leg", "sh", "chest", "waist", "hip", "torso", "neck", "slope", "arm", "armW", "legW", "taper", "hand", "finger", "foot", "line"],
    base: () => M({ headH: 52, headW: 48, neckL: 10, neckW: 5.8, torso: 82, leg: 148, sh: 26, slope: 6.5, chest: 19.5, waist: 15, hip: 17.5, arm: 100, armW: [7.6, 5.9, 4.4], legW: [12, 8.6, 5.8], hand: 0.23, finger: 1.12, tip: 0.8, foot: 30, footH: 11, line: 1.2 }),
    spec: { col: col("#f7d2b4", "#f5f5f8", "#2d3556", "#4a3028", "#b8323f", "#2a2430"), top: "shirt", bottom: "trousers", shoe: "flat", tuck: true, hand: 0 } },
  { id: "shapes", name: "Shapes", note: "One bold shape for the body, thin limbs", clothes: true, sliders: ["shape", "torso", "chest", "waist", "belly", "neck", "neckW", "arm", "armW", "fore", "leg", "legW", "hand", "finger", "foot", "corner", "line"],
    base: () => M({ headH: 80, headW: 66, neckL: 12, neckW: 8, torso: 96, leg: 104, sh: 35, slope: 2.5, chest: 33, waist: 29, hip: 26, arm: 92, armW: [6.6, 5.8, 5.2], legW: [8.6, 7.4, 6.2], hand: 0.35, finger: 0.95, foot: 40, footH: 14, corner: 0.35, line: 1.8 }),
    spec: { col: col("#7c4b2d", "#e8b23a", "#3d5a4c", "#3a2a22", "#f7f1e3", "#2b1a14"), top: "tee", bottom: "trousers", shoe: "boot", hand: 0 } },
  { id: "real", name: "Realistic", note: "Natural proportions", clothes: true, sliders: ["weight", "muscle", "sh", "chest", "waist", "hip", "belly", "torso", "neck", "neckW", "slope", "arm", "armW", "leg", "legW", "taper", "hand", "foot", "line"],
    base: () => M({ headH: 45, headW: 36, neckL: 9.5, neckW: 7, torso: 90, leg: 148, sh: 31, slope: 6.5, chest: 23, waist: 19.5, hip: 20, arm: 100, armW: [9.4, 7.4, 5.2], legW: [13.8, 9.8, 6.8], muscle: 0.12, calf: 0.35, hand: 0.27, finger: 1.02, tip: 0.35, foot: 33, footH: 12, line: 1.1 }),
    spec: { col: col("#c98d63", "#456080", "#5e5344", "#2f2b2b", "#e9e2d2", "#38241a"), top: "tee", bottom: "trousers", shoe: "sneaker", hand: 0 } },
  { id: "stick", name: "Stickman", note: "Lines only, very quick to animate", clothes: false, sliders: ["thick", "torso", "sh", "neck", "arm", "leg", "hand", "foot", "dots"],
    base: () => M({ headH: 68, headW: 68, neckL: 10, neckW: 3.6, torso: 82, leg: 128, sh: 16, slope: 7, chest: 3.8, waist: 3.8, hip: 7, arm: 92, armW: [3.6, 3.6, 3.6], legW: [4, 4, 4], hand: 0.2, finger: 0.9, foot: 22, footH: 7, line: 0, plain: true }),
    spec: { col: col("#17181d", "#17181d", "#17181d", "#17181d", "#17181d", "#17181d"), top: "tee", bottom: "trousers", shoe: "flat", hand: 0 } },
];
export const styleOf = (id: StyleId): StyleDef => STYLES.find((q) => q.id === id) ?? STYLES[0];
export const slidersOf = (id: StyleId): Slider[] => styleOf(id).sliders.map((k) => S[k]);
/** where a slider stands when the style opens (0 .. 100) */
export const slider0 = (q: Slider): number => (q.zero ? 0 : 50);
export function newSpec(id: StyleId): BodySpec { const d = styleOf(id); return { v: 1, style: id, sl: {}, ...structuredClone(d.spec) }; }
export function measure(s: BodySpec): Meas {
  const m = styleOf(s.style).base(); m.armW = [...m.armW]; m.legW = [...m.legW];
  for (const q of slidersOf(s.style)) { const v = s.sl[q.k]; if (v === undefined || v === slider0(q)) continue; q.f(m, q.zero ? v / 100 : (Math.max(0, Math.min(100, v)) - 50) / 50); }
  if (m.belly) m.waist = Math.max(m.waist, m.waist + m.belly * 0.7);
  return m;
}
/** a random body that still belongs to its style */
export function randomSpec(id: StyleId, r: () => number = Math.random): BodySpec {
  const s = newSpec(id), pick = <T,>(a: T[]): T => a[Math.floor(r() * a.length) % a.length]; for (const q of slidersOf(id)) { if (q.k === "line" || q.k === "dots") continue; const g = (r() + r() + r()) / 3; s.sl[q.k] = q.zero ? (r() < 0.65 ? 0 : Math.round(r() * 60)) : Math.round(12 + g * 76); }
  if (styleOf(id).clothes) { s.top = pick<Top>(["tee", "tee", "long", "shirt", "tank"]); s.bottom = pick<Bottom>(["trousers", "trousers", "shorts", "skirt"]); s.shoe = pick<Shoe>(["sneaker", "boot", "flat"]); s.tuck = r() < 0.35;
    s.col = { ...s.col, skin: pick(["#f7d2b4", "#eab08a", "#d99a6c", "#b87748", "#8a5533", "#5c3822"]), top: pick(["#c8343a", "#2f6fb0", "#e8b23a", "#3f8f5f", "#f3f1ea", "#7a4ea3", "#e2703a", "#30343f"]), bottom: pick(["#2b2d38", "#3b5a8a", "#6b5a45", "#3d5a4c", "#8a8f98", "#5a2f3a"]), shoe: pick(["#f1efe9", "#2f2b2b", "#7a4a2c", "#b8323f"]) }; }
  return s;
}
