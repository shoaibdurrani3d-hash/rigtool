// Typed access to the shared StickRig engine (poses, animations, solver).
// @ts-ignore - generated plain JS module
import SRjs from "./sr.generated.js";

export type Vec2 = [number, number];
export interface Pose {
  id?: string; n?: string; cat?: string; g?: string;
  v?: "s" | "f"; b?: number; s?: number; h?: number;
  a?: number[]; l?: number[]; f?: number[]; fe?: string;
  x?: number; lift?: number; sq?: number[]; ng?: boolean;
  t?: number; m?: number; o?: number; br?: number; e?: number; hg?: number[];
  fv?: number; // front-facing weight (0 side ... 1 front), Tooner extension
  [k: string]: unknown;
}
export interface Anim {
  id: string; n: string; cat?: string; len: number; loop?: boolean;
  keys: [number, Pose][]; mouth?: [number, number][];
  travel?: { steps?: number; key?: number; factor?: number; px?: number };
  style?: string;
}
export interface CharType {
  label: string; headR: number; neck: number; spine: number; ua: number; la: number;
  ul: number; ll: number; foot: number; stroke: number; headW: number; round: number; hunch: number;
  acc: Record<string, number>;
}
export interface Solved {
  hip: Vec2; b: number; s: number; h: number; a: number[]; l: number[]; foot: number[]; sq: number[];
  face: { t: number; m: number; o: number; br: number; e: number };
  pts: Record<string, Vec2>; v: string; hg?: number[];
}

interface SRApi {
  VERSION: string;
  CHAR_TYPES: Record<string, CharType>;
  CHAR_ORDER: string[];
  POSE_CATS: { name: string; poses: Pose[] }[];
  ANIM_CATS: { name: string; anims: Anim[] }[];
  POSES: Record<string, Pose>;
  ANIMS: Record<string, Anim>;
  TRANSITIONS: string[];
  norm(p: Pose): Required<Pose>;
  solve(p: Pose, P: CharType, opt?: Record<string, number>): Solved;
  lerpPose(a: Pose, b: Pose, w: number): Pose;
  samplePose(an: Anim, f: number): Pose;
  sampleMouth(an: Anim, f: number): number | null;
  ease(u: number, style: number, strength: number, bounces: number): number;
  swap(p: Pose): Pose; flip(p: Pose): Pose;
  search<T>(list: T[], q: string): T[];
  allPoses(custom?: Pose[]): Pose[];
  allAnims(custom?: Anim[]): Anim[];
  layerAnims(base: Anim, over: Anim, part: string, w: number): Anim;
  mixAnims(a: Anim, b: Anim, w: number): Anim;
  modifyAnim(an: Anim, mods: Record<string, number>): Anim;
  clone<T>(o: T): T;
  FPS_BASE: number;
  HAND_GEO: { palm: [[number, number], [number, number]]; fingers: [number, number][][]; creases?: [number, number][][] }[];
  FOOT_GEO: ({ ellipse?: [[number, number], [number, number]]; outline?: (number | string)[][]; lines?: [number, number][][]; skin?: boolean } | null)[];
  smooth(pts: (number | string)[][], closed: boolean, scale: number): { v: [number, number][]; i: [number, number][]; o: [number, number][]; closed: boolean };
  HAND_STYLES: string[]; HAND_POSES: string[]; FOOT_STYLES: string[]; BODY_STYLES: string[];
}
export const SR = SRjs as unknown as SRApi;

// Tooner additions to the pose library
{
  const extra: Pose[] = [
    // both hands out in front at belly height, a body's width apart: holding a wallet, a box, a sign low
    { id: "holdfront", n: "Holding in Front (both hands)", v: "f", a: [75, -113, -75, 113], l: [9, 0, -9, 0], m: 40, g: "hold carry wallet box both hands" },
    { id: "holdfrontup", n: "Holding Up in Front (both hands)", v: "f", a: [80, -140, -80, 140], l: [9, 0, -9, 0], m: 50, g: "hold show present both hands" },
  ];
  const cat = SR.POSE_CATS.find((c) => /hold|prop|object|everyday/i.test(c.name)) || SR.POSE_CATS[0];
  for (const p of extra) if (!SR.POSES[p.id!]) { p.cat = cat.name; cat.poses.push(p); SR.POSES[p.id!] = p; }
}
