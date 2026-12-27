// Animate mode's 🤸 Motion Key Editor (P) on ANY character (Cartoon Animator: one Motion Key Editor for every character). A rigged character
// (made in Character mode / the builder) is posed with its own bones (ui/boneTool: hand / foot = IK, other bones turn, hips = move; every
// change is a key at the playhead - mkeState.open); an object with free bones keeps the free-bone pose tool (ui/boneEditor). The tool decides
// on every press by what is under the pointer; the left panel shows RigPoseCard for a rigged character.
import { useEffect } from "react";
import { useApp } from "./store";
import { boneLines, boneTool } from "./boneTool";
import { bonePoseTool, fbMod, fbTarget } from "./boneEditor";
import { hitTest } from "./hit";
import { charOf, rigOf } from "../core/rig";
import { mkeChar } from "./rigKeyEditor";
import { layoutOf, wm } from "./editorWindows";
import { GuideButton } from "./guideView";
import type { Ptr, ToolHandler } from "./tools";
import type { Id } from "../core/types";

const S = () => useApp.getState();
// the rigged character a press (or, with no press, the selection) is about; null = an object with free bones / nothing
export function rigFor(p?: Ptr): Id | null {
  const sc = S().doc.scene;
  if (!p) return mkeChar(sc);
  const h = hitTest(sc, p.wx, p.wy, 4 / p.zoom);
  if (h) {
    const t = fbTarget(sc); if (t && fbMod(sc, t)) for (let n = sc.nodes[h]; n; n = n.parent ? sc.nodes[n.parent] : (undefined as never)) if (n.id === t) return null;      // the picked part has its own free bones (hair, a tail)
    return charOf(sc, h)?.id ?? null;
  }
  const cur = mkeChar(sc); if (cur) return cur;
  let best: Id | null = null, bd = 10 / p.zoom;      // nothing picked: a bone handle of any character on the canvas
  for (const n of Object.values(sc.nodes)) if (rigOf(n) && n.visible) for (const L of boneLines(sc, n.id)) { const d = Math.hypot(L.t[0] - p.wx, L.t[1] - p.wy); if (d < bd) { bd = d; best = n.id; } }
  return best;
}
export function poseAnyTool(): ToolHandler {
  const rig = boneTool("pose")(), free = bonePoseTool(); let cur: ToolHandler = free;
  const idle = () => (rigFor() ? rig : free);
  return {
    down(p) { const c = rigFor(p), sc = S().doc.scene; if (c && !S().selection.some((id) => charOf(sc, id)?.id === c)) S().select([c]); cur = c ? rig : free; cur.down(p); },
    move(p, samples) { (cur.busy() ? cur : idle()).move(p, samples); },
    up(p) { cur.up(p); },
    key(e) { return (cur.busy() ? cur : idle()).key?.(e) ?? false; },
    overlay(x, px) { const r = rigFor(); if (r || !S().selection.length) rig.overlay(x, px); if (!r) free.overlay(x, px); },
    busy: () => cur.busy(),
    hovers: () => !!(rig.hovers?.() || free.hovers?.()),
    cancel() { rig.cancel(); free.cancel(); },
    finish: () => (cur.busy() ? cur : idle()).finish?.() ?? false,
    hint: () => (cur.busy() ? cur : idle()).hint?.() ?? null,
    spaceDown: (p) => idle().spaceDown?.(p) ?? false,
    context: (p, cx, cy) => idle().context?.(p, cx, cy) ?? false,
    dropFiles: (files, p) => free.dropFiles?.(files, p) ?? false,
  };
}
// the left panel while a rigged character is posed in Animate mode: what a drag does + its editor windows (the 2D Motion Key Editor opens
// beside the canvas the first time)
let opened = false;
export function RigPoseCard({ id }: { id: Id }) {
  const name = useApp((s) => s.doc.scene.nodes[id]?.name ?? ""), frame = useApp((s) => s.frame);
  useEffect(() => { if (opened) return; opened = true; try { if (!layoutOf("animate").wins.mke?.open) wm.open("mke"); } catch { /* */ } if (!S().timeline) useApp.setState({ timeline: true }); }, []);      // the first time: its window + the timeline (the keys show there)
  const win = (w: string, label: string) => <button data-rp={w} onClick={() => wm.open(w)}>{label}</button>;
  return <div className="bone-panel mk rig-pose" data-rigpose={id}>
    <h4><GuideButton id="an-posechar" />🤸 Motion Key Editor<span className="dim"> · {name}</span></h4>
    <p className="dim">Drag on the canvas: a <b>hand or foot</b> pulls its arm / leg, any <b>other bone</b> turns, the <b>hips</b> move the body. Every change is a key at frame {frame}. Ctrl + click a hand / foot = lock it there.</p>
    <div className="col">
      {win("mke", "🤸 2D Motion Key Editor (Shift+K) - locks, exact values, Set Key")}
      {win("spr", "🖐 Sprite Editor - switch a hand / foot drawing")}
      {win("hpose", "✋ Hand Pose Editor - fingers")}
      {win("lay", "⧉ Layer Editor (Alt+L) - which part is in front")}
      {win("mclip", "🎞 Motion clip - the picked clip's speed, loop, blend")}
    </div>
    <p className="dim">Ready-made poses and animations: Character › Pose. The face: 😀 Face Key Editor (Ctrl+K), 🎯 Head Turn (H), 👄 Voice &amp; Lips.</p>
  </div>;
}
