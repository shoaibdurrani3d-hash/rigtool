// a top-level layer's depth = the average depth of the visible shapes in it (cast shadows left out); used by the Depth view and FX layers
import type { Id, Scene, SceneNode, ShapeNode } from "./types";
import { subtree } from "./doc";
export const shapesOf = (sc: Scene, id: Id): ShapeNode[] => subtree(sc, id, []).map((i) => sc.nodes[i]).filter((n): n is ShapeNode => n?.kind === "shape" && n.visible && !n.name.endsWith("cast shadow"));
export const layerDepth = (sc: Scene, id: Id) => { const sh = shapesOf(sc, id); return sh.length ? sh.reduce((a, n) => a + n.depth, 0) / sh.length : (sc.nodes[id] as SceneNode | undefined)?.depth ?? 1; };
