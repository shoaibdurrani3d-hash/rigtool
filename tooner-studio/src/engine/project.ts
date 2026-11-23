// Project creation and editing helpers (pure functions, used by the store and tests).
import { SR } from "../core/sr";
import { defaultCamera } from "./camera";
import { clipNaturalDur } from "./timeline";
import type { CharacterLayer, Clip, ImageLayer, Project, RigLayer, RigPart } from "./types";
import { autoMap, autoPivots, partsBox, splitGroup } from "../rig/bones";
import type { ImportedArt } from "../rig/svg";

let seq = 0;
export function uid(prefix: string) { seq++; return prefix + "_" + Date.now().toString(36) + "_" + seq.toString(36); }

export function newProject(width = 1920, height = 1080, fps = 30): Project {
  return {
    app: "tooner-studio", version: 1, name: "Untitled", width, height, fps, duration: 10,
    background: "#ffffff", groundY: Math.round(height * 0.85), layers: [], camera: defaultCamera(width, height), customPoses: []
  };
}

export function newCharacter(p: Project, charType = "man", name?: string): CharacterLayer {
  const T = SR.CHAR_TYPES[charType];
  const chars = p.layers.filter((l): l is CharacterLayer => l.kind === "character");
  const n = chars.length;
  const same = chars.filter((c) => c.charType === charType).length;
  // place new characters in the next free spot to the right
  let x = p.width / 2;
  for (const c of chars) x = Math.max(x, (c.x[0]?.v ?? 0) + 280);
  if (x > p.width - 150) x = 200 + (n % 6) * 260;
  return {
    id: uid("char"), kind: "character", name: name || T.label + (same ? " " + (same + 1) : ""), visible: true, charType,
    look: { lineWidth: T.stroke, lineColor: "#141414", headFill: "#ffffff", hose: 0, headScale: 1, shoulderWidth: 0, hipWidth: 0, face: true, autoBlink: true },
    x: [{ t: 0, v: n ? x : p.width / 2 }], z: [{ t: 0, v: 0 }], yaw: [{ t: 0, v: 0 }],
    scale: 1, clips: [], transition: { style: "smooth", strength: 0.5 }
  };
}

export function newImageLayer(p: Project, src: string, w: number, h: number, name = "Background", z = 600): ImageLayer {
  // scale so it covers the frame at its depth with the default camera (parallax-correct)
  const dist = p.camera.base.dist;
  const scale = Math.max(p.width / w, p.height / h) * ((dist + z) / dist) * 1.02;
  return { id: uid("img"), kind: "image", name, visible: true, src, w, h, x: p.width / 2, y: p.height / 2, z, scale, fit: "cover" };
}

export function makeClip(kind: "anim" | "pose", ref: string, start: number, data?: unknown, speed = 1): Clip {
  const dur = kind === "anim" ? clipNaturalDur({ kind, ref, data, speed }) * (SR.ANIMS[ref]?.loop || (data as { loop?: boolean })?.loop ? 2 : 1) : 1;
  return { id: uid("clip"), kind, ref, data, start, dur, speed, blend: 0.25, travel: true };
}

export function projectEnd(p: Project) {
  let end = 0;
  for (const l of p.layers) if (l.kind === "character" || l.kind === "rig") for (const c of l.clips) end = Math.max(end, c.start + c.dur);
  return end;
}

// custom character from imported art: bones from layer names, pivots from shapes,
// scaled to about 60% of the frame height and standing on the ground
export function newRigLayer(p: Project, art: ImportedArt, name: string, view: "front" | "side" = "front"): RigLayer {
  const parts: RigPart[] = art.parts.map((a) => ({ id: uid("part"), name: a.name, visible: true, bone: "TORSO", mode: "rigid", items: a.items }));
  autoMap(parts, view);
  const joints = autoPivots(parts, view);
  const box = partsBox(parts);
  const h = Math.max(1, box.y1 - box.y0);
  const others = p.layers.filter((l) => l.kind === "character" || l.kind === "rig").length;
  return {
    id: uid("rig"), kind: "rig", name, visible: true, art: { width: art.width, height: art.height, view }, parts, joints, bend: 0.35, depth: "flat", facing: "plane", cards3d: true,
    x: [{ t: 0, v: others ? Math.min(p.width - 200, p.width / 2 + others * 300) : p.width / 2 }], z: [{ t: 0, v: 0 }], yaw: [{ t: 0, v: 0 }],
    scale: Math.round(((p.height * 0.6) / h) * 1000) / 1000, clips: [], transition: { style: "smooth", strength: 0.5 }
  };
}
export { splitGroup };
