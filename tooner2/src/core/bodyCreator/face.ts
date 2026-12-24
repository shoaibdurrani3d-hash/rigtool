// Character Creator C6: the head comes from the Face Creator. A body keeps only the face settings that differ from the Face Creator's defaults;
// the skin is the body's own, so the face, arms and legs always match.
import { engine, type FaceParams } from "../faceCreator";
import type { StandIn } from "./standin";
import type { BodyParams } from "./params";
/** the full Face Creator settings of a body (null = a plain head: a body with an empty face) */
export const fullFace = (P: BodyParams): FaceParams | null => (P.face && Object.keys(P.face).length ? { ...engine().defaults(), kind: "human", ...JSON.parse(JSON.stringify(P.face)), skin: P.skin } : null);
/** a face made in the Face Creator, put into the body: its changed settings, and its skin on the whole body */
export function setFace(P: BodyParams, F: FaceParams): BodyParams {
  const D = engine().defaults() as Record<string, unknown>; P.face = JSON.parse(JSON.stringify(Object.fromEntries(Object.entries(F).filter(([k, v]) => k === "hairCol" || (k !== "skin" && JSON.stringify(v) !== JSON.stringify(D[k]))))));
  if (typeof F.skin === "string" && /^#[0-9a-f]{6}/i.test(F.skin)) P.skin = F.skin.slice(0, 7); return P;
}
/** where the face goes: the chin on the body's chin, as wide as the body's head allows (a face with hair is taller than its width) */
export function headSpot(S: StandIn): { x: number; chin: number; w: number } { const w = 2 * Math.max(...S.head.lv.map((l) => l.hw)), h = S.chin - S.top; return { x: 0, chin: S.chin, w: Math.min(w, h * 0.86) }; }
