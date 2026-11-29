// Free transform options: the mode of the box handles, and Warp (style, bend, horizontal / vertical, apply to the selection).
import { useState } from "react";
import { WARPS } from "../core/paths";
import { useApp } from "./store";
import { warpSelection, xform, type XMode } from "./transformTool";

export function TransformPanel() {
  const [, tick] = useState(0), up = () => { tick((v) => v + 1); (window as unknown as { __t2overlay?: () => void }).__t2overlay?.(); };
  const modes: [XMode, string][] = [["free", "Free"], ["scale", "Scale"], ["rotate", "Rotate"], ["skew", "Skew"], ["distort", "Distort"], ["perspective", "Perspective"], ["warp", "Warp"]];
  return <div className="xform">
    <div className="dim">Free transform (Q): what the box handles do</div>
    <div className="seg xmode wrap">{modes.map(([m, l]) => <button key={m} data-v={m} className={xform.mode === m ? "on" : ""} onClick={() => { xform.mode = m; up(); }}>{l}</button>)}</div>
    {xform.mode === "warp" ? <>
      <label className="prop"><span>Warp</span><select className="warp-style" value={xform.warp} onChange={(e) => { xform.warp = e.target.value as typeof xform.warp; up(); }}>{WARPS.map((w) => <option key={w} value={w}>{w}</option>)}</select></label>
      <label className="prop slider"><span>Bend</span><input type="range" className="warp-bend" min={-1} max={1} step={0.01} value={xform.bend} onChange={(e) => { xform.bend = +e.target.value; up(); }} /><code>{xform.bend.toFixed(2)}</code></label>
      <label className="prop slider" title="How many pieces each segment is cut into before warping: more = smoother curves, more points"><span>Detail</span><input type="range" className="warp-detail" min={1} max={32} step={1} value={xform.detail} onChange={(e) => { xform.detail = +e.target.value; up(); }} /><code>{xform.detail}</code></label>
      <label className="prop chk"><input type="checkbox" checked={xform.vertical} onChange={(e) => { xform.vertical = e.target.checked; up(); }} /><span>Vertical</span></label>
      <button className="warp-apply" onClick={() => { const s = useApp.getState(); if (!s.selection.length) { s.say("Select shapes to warp"); return; } const r = warpSelection(s.doc.scene, s.selection); s.setScene(r.scene, "Warp " + xform.warp); if (r.sel) s.select(r.sel); }}>Apply warp to the selection</button>
      <p className="dim">Or drag the yellow dot above the box to bend live.</p>
    </> : null}
    <p className="dim">Move / scale / rotate keep a shape as it is; skew, distort, perspective and warp turn it into a path you can keep editing with Edit points (D). Generated items take move / scale / rotate; bake a generator to distort its items.</p>
  </div>;
}
