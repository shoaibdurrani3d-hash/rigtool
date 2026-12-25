// The 📖 guide button (top left of a section title) and the guide view: what the feature is, every option, looks you can make with it,
// animation ideas, tips; "Save as PDF" prints just the guide; the list on the left opens any other guide.
import { create } from "zustand";
import { useEffect } from "react";
import { ExView, releaseGuideRenderer, tryEx } from "./guideEx";
import { useApp } from "./store";

export const useGuide = create<{ id: string | null }>(() => ({ id: null }));
// the guide texts (270 KB of them) come in right after the app shows, not before it: the 📖 buttons appear when they are in
type GuidesMod = typeof import("./guides");
let GM: GuidesMod | null = null;
const useGuides = create<{ ok: boolean }>(() => ({ ok: false }));
export const loadGuides = (): Promise<GuidesMod> => (GM ? Promise.resolve(GM) : import("./guides").then((m) => { GM = m; useGuides.setState({ ok: true }); return m; }));
if (typeof window !== "undefined") { const go = () => void loadGuides(), ric = (window as unknown as { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => void }).requestIdleCallback; if (ric) ric(go, { timeout: 1500 }); else setTimeout(go, 400); }
const guideFor = (id: string) => GM?.guideFor(id), guideIds = () => GM?.guideIds() ?? [];
export const openGuide = (id: string) => { void loadGuides().then(() => useGuide.setState({ id })); };
export function GuideButton({ id }: { id: string }) {
  useGuides((q) => q.ok); if (!guideFor(id)) return null;
  return <span role="button" tabIndex={0} className="guide-btn" data-guide={id} title="Guide: what each option does, looks and animations you can make" onClick={(e) => { e.stopPropagation(); e.preventDefault(); openGuide(id); }} onPointerDown={(e) => e.stopPropagation()}>📖</span>;
}
const Try = ({ ex }: { ex: Parameters<typeof tryEx>[0] }) => <button className="guide-try guide-noprint" title="Put these settings on the current brush / the selected object" onClick={() => { const m = tryEx(ex); useApp.getState().say(m); if (!/^Select/.test(m)) useGuide.setState({ id: null }); }}>▶ Try it</button>;
export function GuideHost() {
  const id = useGuide((q) => q.id); useGuides((q) => q.ok);
  useEffect(() => { if (!id) releaseGuideRenderer(); }, [id]);
  if (!id) return null;
  const g = guideFor(id); if (!g) return null;
  return <div className="guide-bg" onPointerDown={(e) => { if (e.target === e.currentTarget) useGuide.setState({ id: null }); }}>
    <div className="guide-win" data-guide-open={id}>
      <div className="guide-list guide-noprint">{guideIds().map((k) => <button key={k} className={guideFor(k) === g ? "on" : ""} onClick={() => openGuide(k)}>{guideFor(k)!.title}</button>)}</div>
      <div className="guide-doc">
        <div className="guide-hd"><h2>📖 {g.title}</h2><span className="guide-noprint"><button className="guide-pdf" onClick={() => window.print()} title="Print, or choose 'Save as PDF'">🖨 Save as PDF</button><button className="guide-x" onClick={() => useGuide.setState({ id: null })}>✕</button></span></div>
        <p className="guide-intro">{g.intro}</p>
        <h3>Options</h3>
        <table className="guide-opts"><tbody>{g.options.map(([k, v, ex]) => <tr key={k}><th>{k}</th><td>{v}{ex ? <ExView ex={ex} /> : null}</td></tr>)}</tbody></table>
        {g.looks?.length ? <><h3>Looks you can make</h3><div className="guide-cards">{g.looks.map(([k, v, ex]) => <div key={k} className={"guide-card" + (ex ? " has-ex" : "")}>{ex ? <ExView ex={ex} big /> : null}<b>{k}</b><p>{v}</p>{ex ? <Try ex={ex} /> : null}</div>)}</div></> : null}
        {g.anim?.length ? <><h3>Animation ideas</h3><div className="guide-cards">{g.anim.map(([k, v, ex]) => <div key={k} className={"guide-card anim" + (ex ? " has-ex" : "")}>{ex ? <ExView ex={ex} big /> : null}<b>{k}</b><p>{v}</p>{ex ? <Try ex={ex} /> : null}</div>)}</div></> : null}
        {g.tips?.length ? <><h3>Tips</h3><ul className="guide-tips">{g.tips.map((t) => <li key={t}>{t}</li>)}</ul></> : null}
      </div>
    </div>
  </div>;
}
