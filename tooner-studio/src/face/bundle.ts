// Everything the app needs from the face module at run time, loaded on demand.
export { drawFace, facePlace } from "./draw";
export { slotState } from "./face";
export { setFeature, exprSpan, removeExpr, moveExpr } from "./ops";
export { drawFaceRig, rigHitPath } from "../facerig/draw";
export { newFaceRig } from "../facerig/new";
export { exprSpan as rigExprSpan, removeExpr as rigRemoveExpr, moveExpr as rigMoveExpr } from "../facerig/controls";
