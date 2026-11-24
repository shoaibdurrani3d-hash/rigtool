// Everything the app needs from the face module at run time, loaded on demand.
export { drawFace, facePlace, faceAnchors } from "./draw";
export { slotState } from "./face";
export { setFeature, exprSpan, removeExpr, moveExpr } from "./ops";
export { drawFaceRig, rigHitPath } from "../facerig/draw";
export { newFaceRig } from "../facerig/new";
export { exprSpan as rigExprSpan, removeExpr as rigRemoveExpr, moveExpr as rigMoveExpr } from "../facerig/controls";
export { kitFrame, drawKit, kitHitPath, kitAnchors, warpFrame } from "../facekit/kit";
export { newFaceKit } from "../facekit/new";
export { exprSpan as kitExprSpan, removeExpr as kitRemoveExpr, moveExpr as kitMoveExpr } from "../facekit/ops";
export { editPoints, pathOffsetAt, setPathKey } from "../facekit/ops";
export { mApply, mInv } from "../facekit/kit";
export { trimExpr as kitTrimExpr, bakeExpr as kitBakeExpr } from "../facekit/ops";
