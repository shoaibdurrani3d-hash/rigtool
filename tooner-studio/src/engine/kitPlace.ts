// where each face kit was drawn in the last frame (comp px): the viewport uses it to
// edit points on the face (face units <-> canvas)
export interface KitPlace { x: number; y: number; s: number; rot: number; turn?: number }
export const KIT_PLACE = new Map<string, KitPlace>();
export const toComp = (P: KitPlace, x: number, y: number): [number, number] => { const c = Math.cos(P.rot), s = Math.sin(P.rot); return [P.x + (x * c - y * s) * P.s, P.y + (x * s + y * c) * P.s]; };
export const toFace = (P: KitPlace, X: number, Y: number): [number, number] => { const c = Math.cos(P.rot), s = Math.sin(P.rot), x = (X - P.x) / P.s, y = (Y - P.y) / P.s; return [x * c + y * s, -x * s + y * c]; };

// where each face part of the face on a character is this frame (comp px), by host id:
// objects / effects attached to "face:eyeL", "face:mouth"... follow it
export interface FacePart { x: number; y: number; s: number; rot: number; depth: number }
export const FACE_PARTS = new Map<string, Record<string, FacePart>>();
export const FACE_JOINTS: { key: string; label: string }[] = [
  { key: "face:eyeL", label: "Face · left eye" }, { key: "face:eyeR", label: "Face · right eye" }, { key: "face:eyes", label: "Face · both eyes (makes a copy)" },
  { key: "face:browL", label: "Face · left brow" }, { key: "face:browR", label: "Face · right brow" }, { key: "face:mouth", label: "Face · mouth" }, { key: "face:nose", label: "Face · nose" }, { key: "face:centre", label: "Face · centre" }
];
