// Shared 8-mouth lip sync timing controls (face kit and legacy face): speed, blend, pauses,
// fit to a length / an audio layer, and frames per mouth shape. Remembered between sessions.
import { useState } from "react";
import { DEFAULT_TIMING, SHAPES, SHAPE_LABEL, type LipTiming, type Shape } from "../facekit/lipsync";
import { Num } from "./controls";
import { usePanelStore } from "./store";

export function useLipTiming(): [LipTiming, (n: LipTiming) => void] {
  const [T, setT] = useState<LipTiming>(() => { try { return { ...DEFAULT_TIMING, ...JSON.parse(localStorage.getItem("tooner.lipTiming") || "{}") }; } catch { return DEFAULT_TIMING; } });
  return [T, (n) => { setT(n); try { localStorage.setItem("tooner.lipTiming", JSON.stringify(n)); } catch { /* ignore */ } }];
}
export function LipTimingControls({ T, saveT, fit, setFit, pick }: { T: LipTiming; saveT: (n: LipTiming) => void; fit: number; setFit: (v: number) => void; pick?: (sh: Shape) => React.ReactNode }) {
  const s = usePanelStore();
  const audios = s.project.layers.filter((l) => l.kind === "audio");
  return (
    <>
      <h5>Timing</h5>
      <Num label="Speed ×" value={T.speed} min={0.25} max={3} step={0.05} onChange={(v) => saveT({ ...T, speed: v })} />
      <Num label="Blend (frames)" value={T.blend} min={0} max={8} step={1} onChange={(v) => saveT({ ...T, blend: v })} />
      <Num label="Word gap (fr)" value={T.wordGap} min={0} max={12} step={1} onChange={(v) => saveT({ ...T, wordGap: v })} />
      <Num label="Comma pause (fr)" value={T.comma} min={0} max={30} step={1} onChange={(v) => saveT({ ...T, comma: v })} />
      <Num label="Full stop (fr)" value={T.stop} min={0} max={48} step={1} onChange={(v) => saveT({ ...T, stop: v })} />
      <div className="prop"><span className="lbl">Fit to (s)</span><input type="number" className="num" value={fit} min={0} step={0.1} onChange={(e) => setFit(Number(e.target.value))} title="0 = natural length" />
        {audios.length > 0 && <select value="" onChange={(e) => { const a = audios.find((q) => q.id === e.target.value); if (a && a.kind === "audio") setFit(Math.round(a.dur * 100) / 100); }}><option value="">match audio…</option>{audios.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>}
      </div>
      <h5>Mouth shapes (frames on screen{pick ? " · which mouth" : ""})</h5>
      <table className="liptable"><tbody>{SHAPES.map((sh) => (
        <tr key={sh}><td title={SHAPE_LABEL[sh]}>{SHAPE_LABEL[sh].length > 14 ? sh : SHAPE_LABEL[sh]}</td>
          <td><input type="number" className="num tiny" value={T.hold[sh]} min={1} max={30} onChange={(e) => saveT({ ...T, hold: { ...T.hold, [sh]: Number(e.target.value) } })} /></td>
          {pick && <td>{pick(sh)}</td>}</tr>))}
      </tbody></table>
    </>
  );
}
