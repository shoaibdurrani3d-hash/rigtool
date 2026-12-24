// Character Creator (Character › Body), step C1: the engine core. Sliders -> hidden 3D stand-in -> 2D body in 5 key views
// (0 / 45 / 90 / 135 / 180; the other side is a mirror). Approved mockup: Tooner2_CharacterCreator_v2_mockup.png (owner 2026-12-23).
export * from "./params";
export { buildStandin, type StandIn, type Chain } from "./standin";
export { drawView, type BodyPart, type BodyView } from "./draw";
export { silhouettePts, type Stack, type Level, type V3 } from "./geom3";
export * from "./creator";
export * from "./face";
export { bodyPicture, bodyPictures, pictureBox } from "./picture";
export { addBodyChar, applyBody, bodyBones, bodyParamsOf, bodyRigDef, type BodyPartDef, type BodyRigDef } from "./toRig";
export * from "./edits";
export * from "./sheets";
export { shaped } from "./morph";
export { shoeHull } from "./foot";
export { LIBRARY, type LibPart, type LibRow } from "./library";
