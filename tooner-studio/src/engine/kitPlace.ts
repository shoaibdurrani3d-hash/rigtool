// where each face kit was drawn in the last frame (comp px): the viewport uses it to
// edit points on the face (face units <-> canvas)
export interface KitPlace { x: number; y: number; s: number; rot: number; turn?: number }
export const KIT_PLACE = new Map<string, KitPlace>();
export const toComp = (P: KitPlace, x: number, y: number): [number, number] => { const c = Math.cos(P.rot), s = Math.sin(P.rot); return [P.x + (x * c - y * s) * P.s, P.y + (x * s + y * c) * P.s]; };
export const toFace = (P: KitPlace, X: number, Y: number): [number, number] => { const c = Math.cos(P.rot), s = Math.sin(P.rot), x = (X - P.x) / P.s, y = (Y - P.y) / P.s; return [x * c + y * s, -x * s + y * c]; };
