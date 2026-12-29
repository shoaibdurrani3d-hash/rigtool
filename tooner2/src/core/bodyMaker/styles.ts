// 🧍 Body Creator (owner 2026-12-29: "make the character body creator with a good bone system like Cartoon Animator has"; "when creating body
// you don't need to have head on it"; "choose the style first will open the panel with only its settings and sliders"): the styles.
// A style = its own proportions + its own list of sliders. Every style ends in the same measures (Meas), so the same bones, sheets and
// drawing code serve them all. Character units: the whole person with a head is 300 high, the ground is y = 0, up is minus.
import type { Edits } from "./edit";
export type StyleId = "stick" | "manga" | "shapes" | "comic" | "real";
export type Top = "tee" | "long" | "shirt" | "tank";
export type Bottom = "trousers" | "shorts" | "skirt";
export type Shoe = "sneaker" | "boot" | "flat" | "sandal" | "bare";
/** a pattern on a piece: c = its colour, s = how big (1 = normal) */
export interface Pat { k: "stripes" | "vstripes" | "grid" | "checker" | "dots" | "hatch"; c: string; s?: number }
/** a second piece over the top: jacket, vest, coat, robe... len = how far below the hips (of the leg, 0 = ends at the hip); front: open, closed or crossed */
export interface Over { len: number; sleeve: number; wide?: number; front: "open" | "closed" | "cross"; collar: "none" | "lapel" | "stand" | "hood" | "fur" | "band"; buttons?: boolean; bands?: boolean }
export type Bit = "tie" | "bow" | "scarf" | "sash" | "apron" | "braces" | "necklace" | "shawl" | "pocket" | "pouch" | "zip" | "yoke" | "border" | "number" | "gloves" | "socks" | "bib";
/** the clothes beyond top / bottom / shoes: every value is one piece or one measure of a piece, all of them fit any body */
export interface Wear {
  sleeve?: number; sleeveW?: number;      // sleeve length (of the arm) and how wide it ends (1 = close)
  neck?: "round" | "v" | "square" | "high"; hood?: boolean; crop?: number;      // crop = how much of the belly is bare
  legLen?: number; cut?: "slim" | "straight" | "wide" | "balloon" | "flare";      // trouser length (of the leg) and cut
  tail?: { len: number; flare: number; slit?: boolean };      // the top goes on below the hips, over the trousers (kameez, tunic, thobe, coat)
  over?: Over; bits?: Bit[]; pat?: { top?: Pat; bottom?: Pat; over?: Pat };
}
export interface BodyCols { skin: string; top: string; bottom: string; shoe: string; trim: string; ink: string; over?: string; acc?: string; acc2?: string; glove?: string; sock?: string }
/** how the hands are drawn: natural = 4 fingers; round = 3 fat round fingers; point = 3 slim pointed ones; block = square ends; mitt = 3 short fingers, one lump */
export type HandKind = "natural" | "round" | "point" | "block" | "mitt";
/** how the feet are drawn: shoe = a normal shoe seen from the front; loaf = a big round shoe, toes out; point = a small pointed one, toes out; block = square boots; oval = a flat oval, toes out */
export type FootKind = "shoe" | "loaf" | "point" | "block" | "oval";
export const HAND_KINDS: [HandKind, string][] = [["natural", "Natural"], ["round", "Round, 3 fingers"], ["point", "Pointed, 3 fingers"], ["block", "Square"], ["mitt", "Mitten"]];
export const FOOT_KINDS: [FootKind, string][] = [["shoe", "Shoe"], ["loaf", "Round loaf"], ["point", "Pointed"], ["block", "Square"], ["oval", "Flat oval"]];
export interface BodySpec { v: 1; style: StyleId; model?: string; hk?: HandKind; fk?: FootKind; sl: Record<string, number>; col: BodyCols; top: Top; bottom: Bottom; shoe: Shoe; tuck?: boolean; wear?: Wear; join?: boolean; hand: number; name?: string; ed?: Edits }

/** the measures of a body (character units; w = half widths) */
export interface Meas {
  headH: number; headW: number; neckL: number; neckW: number; torso: number; leg: number; sh: number; slope: number; chest: number; waist: number; hip: number; belly: number;
  arm: number; armW: [number, number, number]; legW: [number, number, number]; muscle: number; calf: number; hand: number; finger: number; tip: number; foot: number; footH: number;
  corner: number; line: number; plain: boolean; dots: number; shape: number;
  legX: number; hemW: number; skL: number; skF: number; seat: number;      // legX = half the distance of the legs (0 = from the hips); hemW = how far the shirt's bottom edge stands out over the hips (x); skirt length (of the leg) and flare; seat = how deep the seat hangs (x)
}
const M = (o: Partial<Meas>): Meas => ({ headH: 60, headW: 60, neckL: 9, neckW: 8, torso: 84, leg: 140, sh: 34, slope: 5, chest: 28, waist: 22, hip: 22, belly: 0, arm: 92, armW: [10, 8, 6], legW: [13, 10, 7], muscle: 0, calf: 0, hand: 0.3, finger: 1, tip: 0.2, foot: 26, footH: 11, corner: 0, line: 1.6, plain: false, dots: 0, shape: 0, legX: 0, hemW: 1, skL: 0.36, skF: 1.28, seat: 1, ...o });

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
  skL: { k: "skL", l: "Skirt length", grp: "Body", tip: "Mini to long (for a skirt or dress)", f: (m, t) => { m.skL *= x(t, 0.6, 2.35); } },
  skF: { k: "skF", l: "Skirt width", grp: "Body", tip: "Pencil skirt to a wide one", f: (m, t) => { m.skF *= x(t, 0.72, 1.7); } },
  hemW: { k: "hemW", l: "Shirt hem", grp: "Body", tip: "The bottom edge of the shirt: close to the hips, or standing out", f: (m, t) => { m.hemW *= x(t, 0.85, 1.45); } },
  legX: { k: "legX", l: "Legs apart", grp: "Arms and legs", tip: "Legs close together, or far apart", f: (m, t) => { const w = m.legX || Math.max(m.legW[0] * 0.5, m.hip - m.legW[0]); m.legX = w * x(t, 0.45, 1.7); } },
  dots: { k: "dots", l: "Joint dots", grp: "Line", tip: "A round dot on elbows, knees, shoulders and hips", zero: true, f: (m, t) => { m.dots = Math.max(0, t); } },
};
/** a model = a body type of a style: its own proportions, hands, feet and clothes; every slider works from there */
export interface Model { id: string; n: string; note: string; m: Partial<Meas>; spec?: Partial<Omit<BodySpec, "v" | "style" | "sl" | "col">> & { col?: Partial<BodyCols> } }
export interface StyleDef { models: Model[]; id: StyleId; name: string; note: string; base: () => Meas; sliders: string[]; spec: Omit<BodySpec, "v" | "style" | "sl">; clothes: boolean }
const col = (skin: string, top: string, bottom: string, shoe: string, trim: string, ink: string): BodyCols => ({ skin, top, bottom, shoe, trim, ink });
export const STYLES: StyleDef[] = [
  { id: "comic", models: [
      { id: "hero", n: "Hero", note: "Wide shoulders, small waist", m: {} },
      { id: "plain", n: "Plain", note: "An everyday person", m: { sh: 32, chest: 26, waist: 21.5, hip: 20, armW: [10, 7.8, 6.2], legW: [13, 10, 7.4], muscle: 0.05, torso: 84 } },
      { id: "heroine", n: "Heroine", note: "Strong legs, small waist", m: { headH: 66, neckW: 7.4, sh: 29, chest: 23, waist: 15.5, hip: 23, leg: 136, armW: [8.6, 6.6, 5], legW: [15, 10, 6], muscle: 0.2, calf: 0.4, hand: 0.3, foot: 32, footH: 13 }, spec: { top: "tank" } },
      { id: "brute", n: "Brute", note: "A mountain: huge chest and arms, short legs", m: { sh: 58, chest: 47, waist: 33, hip: 25, torso: 98, leg: 100, neckW: 16, neckL: 3, armW: [19, 14, 12], arm: 104, legW: [17, 13, 10], muscle: 0.7, hand: 0.52, foot: 44, footH: 18 }, spec: { hk: "block", fk: "block", shoe: "boot" } },
    ], name: "Comic", note: "Thick line, wide shoulders, sharp corners", clothes: true, sliders: ["sh", "v", "chest", "waist", "torso", "neck", "neckW", "slope", "belly", "arm", "armW", "fore", "muscle", "leg", "legW", "taper", "legX", "skL", "skF", "hand", "finger", "foot", "corner", "line"],
    base: () => M({ headH: 72, headW: 62, neckL: 7, neckW: 11, torso: 82, leg: 126, sh: 39, slope: 5, chest: 31, waist: 20, hip: 19, arm: 90, armW: [12.5, 9.2, 7.2], legW: [14.5, 11, 8], muscle: 0.35, calf: 0.25, hand: 0.36, foot: 38, footH: 15.5, corner: 0.55, line: 2.6 }),
    spec: { col: col("#eab08a", "#c8343a", "#2b2d38", "#f1efe9", "#f4c542", "#15141a"), top: "tee", bottom: "trousers", shoe: "sneaker", hand: 0 } },
  { id: "manga", models: [
      { id: "boy", n: "Boy", note: "Slim, long legs", m: {} },
      { id: "girl", n: "Girl", note: "Narrow shoulders, small waist", m: { sh: 21, chest: 17, waist: 12, hip: 19, neckW: 4.8, armW: [6, 4.8, 3.6], legW: [12.4, 8, 4.8], calf: 0.25, hand: 0.2, foot: 26 }, spec: { bottom: "skirt" } },
      { id: "chibi", n: "Chibi", note: "Two heads high: tiny body, stub hands", m: { headH: 150, headW: 130, neckL: 2, neckW: 5, torso: 58, leg: 62, sh: 18, chest: 16, waist: 16, hip: 17, slope: 5, arm: 54, armW: [6.4, 5.4, 4.2], legW: [9, 7.6, 6], hand: 0.2, tip: 0.2, foot: 22, footH: 10, line: 1.5 }, spec: { hk: "mitt", fk: "loaf" } },
      { id: "tall", n: "Tall", note: "Wide shoulders, very long", m: { headH: 42, sh: 31, chest: 24, waist: 17, hip: 18, torso: 86, leg: 160, armW: [8.6, 6.8, 5] } },
    ], name: "Manga", note: "Long legs, slim body, thin line", clothes: true, sliders: ["leg", "sh", "chest", "waist", "hip", "torso", "neck", "slope", "arm", "armW", "legW", "taper", "legX", "skL", "skF", "hand", "finger", "foot", "line"],
    base: () => M({ headH: 52, headW: 48, neckL: 10, neckW: 5.8, torso: 82, leg: 148, sh: 26, slope: 6.5, chest: 19.5, waist: 15, hip: 17.5, arm: 100, armW: [7.6, 5.9, 4.4], legW: [12, 8.6, 5.8], hand: 0.23, finger: 1.12, tip: 0.8, foot: 30, footH: 11, line: 1.2 }),
    spec: { col: col("#f7d2b4", "#f5f5f8", "#2d3556", "#4a3028", "#b8323f", "#2a2430"), top: "shirt", bottom: "trousers", shoe: "flat", tuck: true, hand: 0 } },
  { id: "shapes", models: [
      { id: "block", n: "Classic", note: "One even block, thin limbs", m: {} },
      { id: "wedge", n: "Wedge", note: "A triangle on its tip: wide square shoulders, no hips, big forearms, square boots", m: { headH: 58, headW: 50, torso: 86, leg: 142, sh: 41, slope: 1, chest: 32, waist: 17, hip: 16.5, arm: 100, armW: [8.6, 7.6, 7.4], legW: [10.5, 9, 7.6], hand: 0.36, corner: 0.95, foot: 34, footH: 16, neckW: 10, neckL: 8, line: 1.7 }, spec: { hk: "block", fk: "block", shoe: "boot", top: "tee", col: { skin: "#e3a878", top: "#5b6b86", bottom: "#26282f", shoe: "#4b3527" } } },
      { id: "vase", n: "Vase", note: "An hourglass on long legs that end in a point; small pointed hands and feet", m: { headH: 58, headW: 54, neckL: 13, neckW: 4.6, torso: 72, leg: 154, sh: 21, slope: 4, chest: 17.5, waist: 10, hip: 19.5, arm: 92, armW: [4.9, 4.2, 3.4], legW: [11.6, 7.4, 3.6], calf: 0.3, hand: 0.26, tip: 1, finger: 1.05, foot: 24, footH: 10, corner: 0.3, line: 1.5, skL: 0.3, skF: 1.24 }, spec: { hk: "point", fk: "point", shoe: "flat", top: "tee", bottom: "skirt", tuck: true, col: { skin: "#c98a5f", top: "#d8b9a0", bottom: "#23242b", shoe: "#23242b" } } },
      { id: "strong", n: "Big vase", note: "Wide hips and full legs that end thin, small waist", m: { headH: 54, headW: 52, neckL: 9, neckW: 7, torso: 80, leg: 142, sh: 32, slope: 8, chest: 28, waist: 19, hip: 36, arm: 92, armW: [11, 8.4, 5.4], legW: [19.5, 12, 5.4], calf: 0.55, hand: 0.31, tip: 0.6, foot: 27, footH: 11, corner: 0.1, line: 1.7, seat: 0.9 }, spec: { hk: "point", fk: "point", shoe: "flat", top: "tank", bottom: "shorts", col: { skin: "#8a5533", top: "#b8323f", bottom: "#b8323f", shoe: "#b8323f" } } },
      { id: "barrel", n: "Barrel", note: "A huge round-cornered barrel on two tiny legs; fat round fingers", m: { headH: 78, headW: 84, neckL: 4, neckW: 15, torso: 142, leg: 46, sh: 56, slope: 5, chest: 60, waist: 69, hip: 40, arm: 104, armW: [14.5, 12, 9], legW: [13, 11, 11], hand: 0.5, finger: 0.9, foot: 26, footH: 9, corner: 0.05, line: 2.4, hemW: 1.62, legX: 15, seat: 0.8 }, spec: { hk: "round", fk: "point", shoe: "flat", top: "shirt", col: { skin: "#f2b48c", top: "#a3161f", bottom: "#6d6236", shoe: "#3a3a3f", trim: "#f0d58a" } } },
      { id: "pear", n: "Pear", note: "Narrow shoulders that grow into wide hips; thin ankles", m: { headH: 74, headW: 64, neckL: 15, neckW: 5.6, torso: 92, leg: 112, sh: 24, slope: 9, chest: 21, waist: 19, hip: 33, arm: 88, armW: [6, 4.8, 3.8], legW: [12, 8, 3.8], calf: 0.35, hand: 0.27, tip: 0.8, foot: 25, footH: 10, corner: 0.1, line: 2, skL: 0.62, skF: 0.86, legX: 9 }, spec: { hk: "point", fk: "point", shoe: "flat", top: "long", bottom: "skirt", tuck: true, col: { skin: "#eeb08e", top: "#2f7d5a", bottom: "#2f7d5a", shoe: "#1f5a40", trim: "#f0e08a" } } },
      { id: "box", n: "Box", note: "A wide box with short thin limbs and big round shoes", m: { headH: 104, headW: 98, neckL: 3, neckW: 16, torso: 88, leg: 62, sh: 48, slope: 3, chest: 46, waist: 46, hip: 45, arm: 74, armW: [7.4, 5.4, 4.6], legW: [15, 7, 4.8], hand: 0.4, foot: 38, footH: 16, corner: 0.6, line: 2.4, legX: 26 }, spec: { hk: "round", fk: "loaf", shoe: "sneaker", top: "tee", bottom: "shorts", col: { skin: "#e6bda6", top: "#2fc09a", bottom: "#8a7d5e", shoe: "#8c8c90" } } },
      { id: "noodle", n: "Noodle", note: "Tall and narrow, arms and legs like tubes, long hanging hands, long flat shoes", m: { headH: 74, headW: 48, neckL: 12, neckW: 7, torso: 82, leg: 128, sh: 25, slope: 3, chest: 21, waist: 20, hip: 18.5, arm: 116, armW: [6.2, 5.8, 5.4], legW: [8.6, 8.2, 8], hand: 0.44, finger: 1.2, tip: 0.35, foot: 40, footH: 11, corner: 0.25, line: 1.9, hemW: 1.1 }, spec: { hk: "natural", fk: "oval", shoe: "flat", top: "shirt", col: { skin: "#eab58c", top: "#2b8291", bottom: "#eee3c8", shoe: "#7a3a26" } } },
      { id: "bell", n: "Bell legs", note: "Small chest, thin arms with big hands, trousers that get wide at the bottom", m: { headH: 88, headW: 72, neckL: 10, neckW: 5.2, torso: 70, leg: 116, sh: 31, slope: 5, chest: 24, waist: 21, hip: 20.5, arm: 84, armW: [6.2, 4.8, 4.4], legW: [12, 10.5, 15.5], hand: 0.43, foot: 44, footH: 15, corner: 0.2, line: 2.3, legX: 13 }, spec: { hk: "round", fk: "loaf", shoe: "sneaker", top: "tee", tuck: true, col: { skin: "#7f4c2c", top: "#66707e", bottom: "#2d2e31", shoe: "#c9ccd0" } } },
      { id: "bean", n: "Little one", note: "A tiny body under a big head: small bean, stick legs, small boots", m: { headH: 142, headW: 128, neckL: 5, neckW: 5.4, torso: 58, leg: 66, sh: 19, slope: 4, chest: 17, waist: 17, hip: 16.5, arm: 58, armW: [4.7, 4.2, 3.8], legW: [6.2, 5.4, 4.8], hand: 0.27, foot: 24, footH: 12, corner: 0.05, line: 2, hemW: 1.12 }, spec: { hk: "mitt", fk: "loaf", shoe: "sneaker", top: "tee", col: { skin: "#eab58c", top: "#58a37e", bottom: "#3a3f4c", shoe: "#f0ece2" } } },
    ], name: "Shapes", note: "Bold shapes: wedge, pear, barrel, box, noodle", clothes: true, sliders: ["shape", "torso", "sh", "chest", "waist", "hip", "belly", "hemW", "slope", "neck", "neckW", "skL", "skF", "arm", "armW", "fore", "leg", "legW", "taper", "legX", "hand", "finger", "foot", "corner", "line"],
    base: () => M({ headH: 80, headW: 66, neckL: 12, neckW: 8, torso: 96, leg: 104, sh: 35, slope: 2.5, chest: 33, waist: 29, hip: 26, arm: 92, armW: [6.6, 5.8, 5.2], legW: [8.6, 7.4, 6.2], hand: 0.35, finger: 0.95, foot: 40, footH: 14, corner: 0.35, line: 1.8 }),
    spec: { col: col("#7c4b2d", "#e8b23a", "#3d5a4c", "#3a2a22", "#f7f1e3", "#2b1a14"), top: "tee", bottom: "trousers", shoe: "boot", hand: 0 } },
  { id: "real", models: [
      { id: "man", n: "Man", note: "Average man", m: {} },
      { id: "woman", n: "Woman", note: "Average woman", m: { headH: 43, neckW: 5.8, sh: 26, chest: 20.5, waist: 16, hip: 23, armW: [7.8, 6, 4.2], legW: [14.6, 9.4, 5.8], hand: 0.24, foot: 29 } },
      { id: "heavy", n: "Heavy", note: "A big belly", m: { sh: 35, chest: 32, waist: 35, hip: 29, neckW: 10, belly: 8, armW: [12.5, 9.6, 6.6], legW: [18.5, 13, 8.6] } },
      { id: "child", n: "Child", note: "Short legs, bigger head", m: { headH: 66, headW: 56, neckL: 5, neckW: 5, torso: 82, leg: 116, sh: 23, chest: 18, waist: 17.5, hip: 17.5, arm: 84, armW: [7, 5.6, 4.2], legW: [11, 8, 5.6], hand: 0.23, foot: 28 } },
    ], name: "Realistic", note: "Natural proportions", clothes: true, sliders: ["weight", "muscle", "sh", "chest", "waist", "hip", "belly", "torso", "neck", "neckW", "slope", "arm", "armW", "leg", "legW", "taper", "legX", "skL", "skF", "hand", "foot", "line"],
    base: () => M({ headH: 45, headW: 36, neckL: 9.5, neckW: 7, torso: 90, leg: 148, sh: 31, slope: 6.5, chest: 23, waist: 19.5, hip: 20, arm: 100, armW: [9.4, 7.4, 5.2], legW: [13.8, 9.8, 6.8], muscle: 0.12, calf: 0.35, hand: 0.27, finger: 1.02, tip: 0.35, foot: 33, footH: 12, line: 1.1 }),
    spec: { col: col("#c98d63", "#456080", "#5e5344", "#2f2b2b", "#e9e2d2", "#38241a"), top: "tee", bottom: "trousers", shoe: "sneaker", hand: 0 } },
  { id: "stick", models: [
      { id: "classic", n: "Classic", note: "The school-book stickman", m: {} },
      { id: "long", n: "Long", note: "Long legs, small head", m: { headH: 50, leg: 150, torso: 84, arm: 104 } },
      { id: "small", n: "Small", note: "A big head on a small body", m: { headH: 120, headW: 110, leg: 84, torso: 62, arm: 66 } },
    ], name: "Stickman", note: "Lines only, very quick to animate", clothes: false, sliders: ["thick", "torso", "sh", "neck", "arm", "leg", "hand", "foot", "dots"],
    base: () => M({ headH: 68, headW: 68, neckL: 10, neckW: 3.6, torso: 82, leg: 128, sh: 16, slope: 7, chest: 3.8, waist: 3.8, hip: 7, arm: 92, armW: [3.6, 3.6, 3.6], legW: [4, 4, 4], hand: 0.2, finger: 0.9, foot: 22, footH: 7, line: 0, plain: true }),
    spec: { col: col("#17181d", "#17181d", "#17181d", "#17181d", "#17181d", "#17181d"), top: "tee", bottom: "trousers", shoe: "flat", hand: 0 } },
];
export const styleOf = (id: StyleId): StyleDef => STYLES.find((q) => q.id === id) ?? STYLES[0];
export const slidersOf = (id: StyleId): Slider[] => styleOf(id).sliders.map((k) => S[k]);
/** where a slider stands when the style opens (0 .. 100) */
export const slider0 = (q: Slider): number => (q.zero ? 0 : 50);
export const modelOf = (s: Pick<BodySpec, "style" | "model">): Model => { const L = styleOf(s.style).models; return L.find((q) => q.id === s.model) ?? L[0]; };
export function newSpec(id: StyleId, model?: string): BodySpec { const d = styleOf(id), q = modelOf({ style: id, model }), o = structuredClone(q.spec ?? {}); return { v: 1, style: id, model: q.id, sl: {}, ...structuredClone(d.spec), ...o, col: { ...d.spec.col, ...o.col } }; }
export function measure(s: BodySpec): Meas {
  const m = { ...styleOf(s.style).base(), ...modelOf(s).m }; m.armW = [...m.armW]; m.legW = [...m.legW];
  for (const q of slidersOf(s.style)) { const v = s.sl[q.k]; if (v === undefined || v === slider0(q)) continue; q.f(m, q.zero ? v / 100 : (Math.max(0, Math.min(100, v)) - 50) / 50); }
  if (m.belly) m.waist = Math.max(m.waist, m.waist + m.belly * 0.7);
  return m;
}
/** a random body that still belongs to its style */
export function randomSpec(id: StyleId, r: () => number = Math.random): BodySpec {
  const pick = <T,>(a: T[]): T => a[Math.floor(r() * a.length) % a.length], s = newSpec(id, pick(styleOf(id).models).id); for (const q of slidersOf(id)) { if (q.k === "line" || q.k === "dots") continue; const g = (r() + r() + r()) / 3; s.sl[q.k] = q.zero ? (r() < 0.65 ? 0 : Math.round(r() * 60)) : Math.round(24 + g * 52); }
  if (styleOf(id).clothes) { s.top = pick<Top>(["tee", "tee", "long", "shirt", "tank"]); s.bottom = pick<Bottom>(["trousers", "trousers", "shorts", "skirt"]); s.shoe = pick<Shoe>(["sneaker", "boot", "flat"]); s.tuck = r() < 0.35;
    s.col = { ...s.col, skin: pick(["#f7d2b4", "#eab08a", "#d99a6c", "#b87748", "#8a5533", "#5c3822"]), top: pick(["#c8343a", "#2f6fb0", "#e8b23a", "#3f8f5f", "#f3f1ea", "#7a4ea3", "#e2703a", "#30343f"]), bottom: pick(["#2b2d38", "#3b5a8a", "#6b5a45", "#3d5a4c", "#8a8f98", "#5a2f3a"]), shoe: pick(["#f1efe9", "#2f2b2b", "#7a4a2c", "#b8323f"]) }; }
  return s;
}
