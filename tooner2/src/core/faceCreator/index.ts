// Face Creator (Character › Face): the approved mockup v3 engine (sliders -> SVG face) as a Tooner module, plus the per-part FFD lattice.
// Human faces only in the main creator; creature settings work only when the face's kind is "creature" (Creature mode, owner 2026-12-21).
import { install as lib } from "./parts/lib";
import { install as core } from "./parts/core";
import { install as eyes } from "./parts/eyes";
import { install as lashes } from "./parts/lashes";
import { install as brows } from "./parts/brows";
import { install as nose } from "./parts/nose";
import { install as mouth } from "./parts/mouth";
import { install as ears } from "./parts/ears";
import { install as hair } from "./parts/hair";
import { install as beard } from "./parts/beard";
import { install as extras } from "./parts/extras";
import { install as shades } from "./parts/shades";
import { install as hairlocks } from "./parts/hairlocks";
import { install as sideView } from "./parts/side";
import { fragBox, latticeUsed, unionBox, warpFrag, type Box, type Lattice } from "./ffdWarp";

export type FaceParams = Record<string, any> & { kind?: "human" | "creature"; ffd?: Record<string, Lattice> };
export interface Ctl { k: string; l?: string; t: "r" | "s" | "c" | "art" | "pad" | "hair" | "lashpad" | "lashdata" | "lippad" | "skinpts" | "shades" | "hairpad"; grp: string; a?: number; b?: number; a0?: number; b0?: number; d: any; lo?: string; hi?: string; h?: string; o?: string[]; sw?: string[]; auto?: number; vis?: (P: FaceParams) => boolean; raw?: number; min?: number; max?: number; step?: number; macro?: number }
export interface SideSpots { a: number; eye: { x: number; sx: number }; brow: { x: number; sx: number }; mouth: { x: number; sx: number }; ear: { x: number; sx: number; hide: boolean } }
export interface Engine {
  S: Ctl[]; BY: Record<string, Ctl>; GROUPS: string[]; ICON: Record<string, string>; HAIR: { n: string; sex: string; lvl: string }[];
  POS: Record<string, string[]>; POS_NAME: Record<string, string>; POS_GROUP: Record<string, string>; BROW_DEFAULT: number[][][];
  CLASSIC: Set<string>; CREATURE_KEYS: string[]; CREATURE_OPTS: Record<string, string[]>;
  defaults(): FaceParams; derive(P: FaceParams): FaceParams;
  render(P: FaceParams, opt?: { id?: string | number; w?: number | string; h?: number | string; vb?: string; layers?: boolean }): { svg: string; G: any; P: FaceParams };
  /** the head from the side / from 3/4 back (parts/side.ts), and where the front's own eye, brow, mouth and ear go there */
  renderSide(P: FaceParams, opt?: { neck?: [number, number]; neckW?: number; neckCol?: string; id?: string | number; w?: number | string; h?: number | string; vb?: string }): { svg: string; G: any; P: FaceParams };
  renderBack34(P: FaceParams, opt?: { neck?: [number, number]; neckW?: number; neckCol?: string; id?: string | number; w?: number | string; h?: number | string; vb?: string }): { svg: string; G: any; P: FaceParams };
  sideSpots(P: FaceParams): SideSpots; back34Spots(P: FaceParams): SideSpots;
  handles(P: FaceParams): { id: string; at: [number, number]; x: [string, number] | null; y: [string, number] | null; tip: string }[];
  gauss(r: () => number): number; adj(hex: string, dl: number, dh?: number, ds?: number): string;
  ffd(P: FaceParams, part: string, body: string): string; lashWidthAt(stops: { t: number; w: number }[], t: number): number; ffdFix?(P: FaceParams, part: string, bodies: string[]): void;
  FFD_BOX: Record<string, Box>; FFD_FIX: Record<string, Box>; WANT_BOX: boolean;
}

let X: Engine | null = null;
export function engine(): Engine {
  if (X) return X;
  const E: any = {};
  for (const inst of [lib, core, eyes, lashes, brows, nose, mouth, ears, hair, hairlocks, beard, extras, shades, sideView]) inst(E);
  E.finalize();
  E.WANT_BOX = false; E.FFD_BOX = {}; E.FFD_FIX = {};
  E.ffdFix = (P: FaceParams, part: string, bodies: string[]) => { if (!latticeUsed(P.ffd?.[part]) && !E.WANT_BOX) return; let b: Box | null = null; for (const s of bodies) if (s) b = unionBox(b, fragBox(s)); if (b) E.FFD_FIX[part] = b; };
  E.ffd = (P: FaceParams, part: string, body: string) => {
    const L = P.ffd?.[part], used = latticeUsed(L);
    if (!used && !E.WANT_BOX) return body;
    const box = E.FFD_FIX[part] ?? fragBox(body); if (!box) return body;
    if (!E.FFD_BOX[part]) E.FFD_BOX[part] = box;
    return used ? warpFrag(body, box, L!) : body;
  };
  X = E as Engine;
  return X;
}

// ---- start faces (only slider values) ------------------------------------------------------------------------------------------------
export const HUMAN_STARTS: { n: string; p: FaceParams }[] = [
  { n: "Simple cartoon", p: { detail: 0.1, shade: "none", noseStyle: "line", lipFill: 0, lipLine: 0, outline: 0.65, lineVar: 0.2, irisStyle: "flat", eyeOpen: 0.75, irisS: 0.55, lowerLine: 0, crease: 0, hairStyle: "short", bangs: 0.55, blush: 0.45, hairCol: "#7a4b2a", earStyle: "simple", shirt: "#d9a03a" } },
  { n: "Chibi", p: { age: 0.04, gender: -0.6, eyeType: "kawaii", eyeSize: 1.45, eyeOpen: 1.05, irisS: 0.55, eyeSpace: 1.1, noseStyle: "dot", mouthW: 0.55, faceW: 1.12, chinW: 0.42, jawSharp: 0, hairStyle: "puff bob", bangs: 0.75, hairVol: 0.7, blush: 0.65, hairCol: "#c86a3a", eyeCol: "#3f7fa0", lipFill: 0.1, shirt: "#e66fae", outline: 0.6, earStyle: "round" } },
  { n: "Manga girl", p: { gender: -0.85, eyeSize: 1.38, eyeOpen: 0.82, irisS: 0.62, irisStyle: "manga", shine: 2, lashes: 0.75, lidLine: 0.85, noseStyle: "line", mouthW: 0.72, chinW: 0.1, chinShape: 0.15, faceW: 0.94, cheekW: 0.95, hairStyle: "long", bangs: 0.8, hairCol: "#2e211b", eyeCol: "#3f7fa0", lipFill: 0.25, lowerLine: 0.2, crease: 0.1, shirt: "#e6e2d8" } },
  { n: "Ghibli kid", p: { age: 0.15, eyeType: "Ghibli", noseStyle: "simple", hairStyle: "short", bangs: 0.8, hairCol: "#2e211b", blush: 0.5, shade: "none", outline: 0.5, lipFill: 0, mouthW: 0.7, earStyle: "simple", shirt: "#4f7a4a" } },
  { n: "Manga boy", p: { gender: 0.45, eyeSize: 1.15, eyeOpen: 0.5, eyeTilt: 0.35, irisS: 0.52, irisStyle: "manga", shine: 1, noseStyle: "line", browThick: 1.3, browTilt: 0.45, browShape: 0.8, hairStyle: "spiky", bangs: 0.85, hairVol: 0.8, hairCol: "#141110", lipFill: 0, chinW: 0.16, chinShape: 0.3, eyeCol: "#8a4fc8", shirt: "#2b2b30" } },
  { n: "Realistic woman", p: { gender: -0.7, detail: 0.95, irisStyle: "realistic", shade: "soft", shadeStr: 0.6, eyeSize: 0.95, lipUp: 0.95, lipLow: 1.05, lipFill: 0.95, noseDetail: 0.95, crease: 0.75, hairStyle: "wavy long", hairDetail: 0.8, bangs: 0.05, hairPart: 0.7, hairCol: "#7a4b2a", lipCol: "#b05a52", skin: "#e2a57e", eyeCol: "#5f7f3a", outline: 0.25, shirt: "#8a2f3a", earring: "drop" } },
  { n: "Realistic man", p: { gender: 0.85, detail: 0.95, shade: "soft", shadeStr: 0.6, irisStyle: "realistic", stubble: 0.55, browThick: 1.4, hairStyle: "undercut", hairPart: -0.5, bangs: 0.3, hairDetail: 0.8, noseL: 1.15, noseW: 1.1, skin: "#c98a5f", hairCol: "#2e211b", jawSharp: 0.75, cheekFull: 0.08, outline: 0.25, eyeCol: "#3b2416", lipFill: 0.6, lipCol: "#a8655a", shirt: "#3a4a64" } },
  { n: "Bun lady", p: { gender: -0.8, hairStyle: "bun", hairVol: 0.5, earStyle: "elf", earSize: 1.2, earOut: 0.5, hooded: 0.45, eyeOpen: 0.4, eyeTilt: 0.2, lidLine: 0.8, browArch: 0.35, browThick: 1.3, browTilt: 0.3, cheekFull: -0.1, cheekW: 1.1, jawW: 0.62, chinW: 0.14, chinL: 1.2, faceL: 1.08, noseL: 1.1, noseW: 1.1, lipUp: 0.9, lipLow: 1.3, corners: 0.1, lipFill: 0.8, skin: "#c99272", hairCol: "#1c1614", lipCol: "#8a4a42", eyeCol: "#2a1c14", shade: "cel 2 tones", detail: 0.85, lineCol: "dark brown", outline: 0.7, lineVar: 0.9, shirt: "#5a5550", facePaint: "nose stripe", earring: "stud" } },
  { n: "Bearded man", p: { gender: 1, beardStyle: "full", beardLen: 0.62, stache: "chevron", stacheSize: 0.75, browThick: 2.0, browTilt: 0.55, browY: -0.35, hooded: 0.5, eyeOpen: 0.38, noseL: 1.22, noseW: 1.2, noseTip: 1.3, hairStyle: "slick back", hairVol: 0.75, faceL: 1.06, jawW: 0.9, hairCol: "#141110", detail: 0.85, shade: "cel 2 tones", skin: "#e2a57e", sideburns: 0.6, eyeCol: "#3b2416", shirt: "#4f7a4a", lineCol: "dark brown", outline: 0.7, lineVar: 0.9, bags: 0.4 } },
  { n: "Grandma", p: { age: 0.95, gender: -0.6, glasses: "round", hairStyle: "bun", hairCol: "#e8e6e0", corners: 0.45, eyeSize: 0.9, detail: 0.7, shade: "soft", lipFill: 0.4, shirt: "#8a2f3a", earring: "stud", necklace: "pearls" } },
  { n: "Heavy man", p: { weight: 1, gender: 0.9, age: 0.55, hairStyle: "buzz", noseStyle: "blob", noseTip: 1.6, noseW: 1.3, eyeSize: 0.82, browThick: 1.9, stubble: 0.45, skin: "#c98a5f", hairCol: "#2e211b", shade: "cel", detail: 0.6, earSize: 1.1, shirt: "#2b2b30", hat: "cap" } },
  { n: "Elf", p: { earStyle: "elf", earSize: 1.3, earOut: 0.65, gender: -0.45, eyeTilt: 0.55, eyeW: 1.1, hairStyle: "blunt bangs", hairCol: "#efd9a8", skin: "#f7d0b2", eyeCol: "#5f7f3a", chinW: 0.12, cheekY: -0.2, irisStyle: "ring", shine: 2, shirt: "#4f7a4a", hat: "crown" } },
  { n: "Kid", p: { age: 0.1, hairStyle: "afro", freckles: 0.75, mouthOpen: 0.55, corners: 0.75, skin: "#7f4c2c", hairCol: "#141110", eyeCol: "#3b2416", blush: 0.3, shine: 2, shirt: "#d9a03a", lipCol: "#8a4a3c", noseStyle: "button" } },
  { n: "Pirate", p: { gender: 0.9, age: 0.6, beardStyle: "long wizard", beardPoint: 0.8, stache: "handlebar", hat: "fedora", hatCol: "#2b2b30", scar: "stitched", earring: "hoop", hairStyle: "long male", hairCol: "#4a3022", skin: "#c98a5f", shade: "cel 2 tones", mouthOpen: 0.4, mouthIn: "detailed", teethMissing: 0.6, teethDirt: 0.8 } },
];
// Creature mode: its own start faces (each = a creature layer on a human face)
export const CREATURE_STARTS: { n: string; p: FaceParams }[] = [
  { n: "Zombie", p: { skin: "#a8b890", sockets: 0.8, spots: 0.7, stitches: "cheek", sclera: "#e8e8c0", eyeCol: "#5a5a3a", pupil: 0.2, mouthOpen: 0.6, mouthIn: "detailed", teethMissing: 0.7, teethDirt: 1, hairStyle: "buzz", cracks: 0.4, shirt: "#5a5550" } },
  { n: "Vampire", p: { skin: "#e8e0ec", eyeCol: "#b0302a", irisGlowOut: 0.8, irisGlowCol: "#ff3a3a", mouthOpen: 0.4, mouthIn: "simple", fangs: 1, hairStyle: "slick back", hairCol: "#141110", lipCol: "#5a1020", blood: 0.5, bloodFrom: "mouth", earStyle: "elf", shirt: "#2b2b30" } },
  { n: "Demon", p: { skin: "#c04030", horns: "devil", eyeCol: "#e8c020", pupilShape: "slit", eyeGlow: 0.7, eyeGlowCol: "#ffb020", sclera: "#141012", mouthOpen: 0.5, mouthIn: "monster", fangs: 0.8, earStyle: "sharp", hairStyle: "bald", shirt: "#2b2b30" } },
  { n: "Ghost", p: { skin: "#d8e8f0", ghost: 0.5, aura: 0.8, auraCol: "#9ad8ff", sockets: 1, socketCol: "#1a2a3a", eyeType: "circle", irisS: 0.3, eyeCol: "#141012", pupil: 0, mouthOpen: 0.8, openRound: 1, mouthIn: "flat", hairStyle: "long", hairCol: "#e8e6e0", shade: "soft", shirt: "#e6e2d8" } },
  { n: "Goblin", p: { skin: "#7fa050", earStyle: "sharp", earSize: 1.6, earOut: 0.8, earPoint: 1, noseL: 1.5, noseTip: 1.6, noseStyle: "detailed", eyeCol: "#e8c020", pupilShape: "slit", mouthOpen: 0.45, mouthIn: "monster", teethSharp: 1, teethCrooked: 0.8, hairStyle: "bald", spots: 0.4, spotCol: "#5a7a30", shirt: "#5a4a30" } },
  { n: "Ghoul", p: { skin: "#8a8f9a", sockets: 1, socketCol: "#101418", veinsFace: 0.7, veinFaceCol: "#3a2a5a", eyeCol: "#d8e0ff", irisGlowOut: 1, irisGlowCol: "#a0c0ff", cracks: 0.6, mouthOpen: 0.7, mouthIn: "monster", teethSharp: 0.8, horns: "small", hornCol: "#2a2420", hairStyle: "long", hairCol: "#2a2a30", shirt: "#2b2b30" } },
];

// ---- randomizers -------------------------------------------------------------------------------------------------------------------
const OFTEN_NONE = ["glasses", "earring", "stache", "beardStyle"];
/** 🎲 Random human face, as in v1: only the classic sliders, each a little either side of its default inside its own range. */
export function randomHuman(r: () => number = Math.random): FaceParams {
  const E = engine(), P = E.defaults();
  for (const s of E.S) {
    if (!E.CLASSIC.has(s.k) || s.k === "caricature") continue;
    if (s.t === "r") { const a = s.a0 ?? s.a!, b = s.b0 ?? s.b!; let v = Math.min(b, Math.max(a, s.d + E.gauss(r) * (b - a) * 0.32)); v = Math.round(v * 100) / 100; P[s.k] = s.step === 1 ? Math.round(v) : v; }
    else if (s.t === "s") { const o = s.o!.filter((x) => !(E.CREATURE_OPTS[s.k] ?? []).includes(x) && x !== "custom"); P[s.k] = OFTEN_NONE.includes(s.k) && r() < 0.7 ? o[0] : o[Math.floor(r() * o.length)]; }
    else if (s.t === "hair") { const sx = P.gender < -0.2 ? "f" : P.gender > 0.2 ? "m" : null, pool = E.HAIR.filter((h) => !sx || h.sex === sx || h.sex === "u"); P.hairStyle = pool[Math.floor(r() * pool.length)].n; }
    else if (s.t === "c" && !s.auto && s.sw) P[s.k] = s.sw[Math.floor(r() * (s.k === "skin" ? 8 : s.k === "hairCol" ? 9 : s.sw.length))];
  }
  if (P.gender < 0.2) { P.beardStyle = "none"; P.stache = "none"; P.stubble = 0; }
  if (P.hairStyle) { const sx = P.gender < -0.2 ? "f" : P.gender > 0.2 ? "m" : null, h = E.HAIR.find((q) => q.n === P.hairStyle); if (sx && h && h.sex !== sx && h.sex !== "u") { const pool = E.HAIR.filter((q) => q.sex === sx || q.sex === "u"); P.hairStyle = pool[Math.floor(r() * pool.length)].n; } }
  return P;
}
const CRE_SKIN = ["#a8b890", "#7fa050", "#c04030", "#8a8f9a", "#d8e8f0", "#e8e0ec", "#6a5a8a", "#3a5a4a", "#b0a080", "#5a7aa0"];
const CRE_EYE = ["#e8c020", "#b0302a", "#5a5a3a", "#d8e0ff", "#30e070", "#ff6a20", "#141012", "#a040e0"];
const CRE_GLOW = ["#ff3a3a", "#ffb020", "#9ad8ff", "#50ff90", "#c070ff"];
/** 🎲 Random creature (Creature mode): keeps the human face, puts a random creature layer on it. */
export function randomCreature(base: FaceParams, r: () => number = Math.random): FaceParams {
  const E = engine(), D = E.defaults(), P: FaceParams = { ...base, kind: "creature" };
  for (const k of E.CREATURE_KEYS) P[k] = D[k];
  const pick = <T,>(l: T[]) => l[Math.floor(r() * l.length)], amt = (lo: number, hi: number) => Math.round((lo + r() * (hi - lo)) * 100) / 100, some = (p: number) => r() < p;
  P.skin = pick(CRE_SKIN); P.eyeCol = pick(CRE_EYE); P.sclera = some(0.35) ? pick(["#141012", "#e8e8c0", "#f0d0d0"]) : P.sclera;
  if (some(0.5)) P.pupilShape = pick(["slit", "slit", "cross", "star"]);
  if (some(0.45)) { P.irisGlowOut = amt(0.4, 1); P.irisGlowCol = pick(CRE_GLOW); }
  if (some(0.3)) { P.eyeGlow = amt(0.3, 0.8); P.eyeGlowCol = pick(CRE_GLOW); }
  if (some(0.6)) { P.mouthOpen = amt(0.35, 0.8); P.mouthIn = pick(["monster", "monster", "detailed", "simple"]); P.teethSharp = some(0.6) ? amt(0.5, 1) : 0; P.fangs = some(0.4) ? amt(0.5, 1) : 0; P.teethMissing = some(0.4) ? amt(0.2, 0.7) : 0; P.teethDirt = some(0.5) ? amt(0.3, 1) : 0; }
  if (some(0.45)) P.sockets = amt(0.4, 1);
  if (some(0.35)) P.veinsFace = amt(0.3, 0.8);
  if (some(0.35)) P.cracks = amt(0.2, 0.7);
  if (some(0.4)) { P.spots = amt(0.3, 0.8); P.spotCol = E.adj(P.skin, -0.18); }
  if (some(0.3)) P.stitches = pick(["forehead", "cheek", "mouth corners", "all over"]);
  if (some(0.3)) { P.blood = amt(0.3, 0.8); P.bloodFrom = pick(["eyes", "mouth", "nose", "forehead"]); }
  if (some(0.4)) { P.horns = pick(["small", "devil", "ram", "long"]); P.hornSize = amt(0.7, 1.3); }
  if (some(0.35)) { P.earStyle = pick(["sharp", "elf"]); P.earSize = amt(1.1, 1.6); }
  if (some(0.15)) { P.ghost = amt(0.3, 0.6); P.aura = amt(0.5, 1); }
  return P;
}
export { latticeZero, latticeUsed, warpPoint, fragBox, warpFrag, type Lattice, type Box } from "./ffdWarp";
