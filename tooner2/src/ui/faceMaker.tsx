// 🙂 Face editor window: a Face Creator face (every style) on the same screen as the Body Creator and the shapes builder - its tabs, its
// tools on the left, its angle bar. The style's sliders make the face, every shape of it can be changed, ✔ puts it on the character (or
// makes a new one). The 360 Turn page of the Face Creator is one click away (its settings are the same face).
import { useEffect, useRef, useState } from "react";
import { faceHost, faceOfSpec, faceSpec, type FaceSpec } from "../core/faceCreator/host";
import type { FaceParams } from "../core/faceCreator";
import { GuideButton } from "./guideView";

export interface FaceWinProps { P: FaceParams | null; label: string; name?: string; onApply: (P: FaceParams) => void; onNew?: (P: FaceParams) => void; onTurn?: (P: FaceParams) => void; onClose: () => void; what?: "head" | "features"; onWhat?: (w: "head" | "features") => void }
interface Page extends Window { __tn?: { body: { open(h: unknown, s: unknown, at?: string): void; get(): FaceSpec; changed(): boolean } } }
export function FaceMaker({ P, label, name, onApply, onNew, onTurn, onClose, what, onWhat }: FaceWinProps) {
  const fr = useRef<HTMLIFrameElement>(null), [html, setHtml] = useState(""), [msg, setMsg] = useState(""), [ready, setReady] = useState(false), [sure, setSure] = useState(false);
  useEffect(() => { let on = true; import("../../docs/prototypes/dexter/character-builder.html?raw").then((m) => { if (on) setHtml(m.default); }, (e) => { if (on) setMsg("⚠ " + String(e)); }); return () => { on = false; }; }, []);
  const page = () => (fr.current?.contentWindow as Page | null)?.__tn?.body, err = (e: unknown) => { console.error(e); setMsg("⚠ " + ((e as Error)?.message || String(e))); };
  const loaded = () => { try { const b = page(); if (!b) throw new Error("the page did not start"); b.open(faceHost, structuredClone(faceSpec(P))); setReady(true); setMsg(P ? `You are changing the face${name ? ` of "${name}"` : ""}` : "Style first, then a start face or 🎲, then the sliders, then draw on it"); } catch (e) { err(e); } };
  const out = (f: (P: FaceParams) => void) => { const b = page(); if (!b || !ready) return; try { f(faceOfSpec(b.get())); } catch (e) { err(e); } };
  const quit = () => { let ch = false; try { ch = !!page()?.changed(); } catch { /* close anyway */ } if (ch && !sure) { setSure(true); setMsg("These changes are not on the canvas yet: press ✕ again to close without them"); return; } onClose(); };
  return <div className="cmp-win dex-win" data-facemaker="1">
    <header><GuideButton id="ch-facecreator" /><b>🙂 Face Creator</b><span className="cmp-msg" data-fm-msg>{msg}</span>
      {what && onWhat ? <select data-fm="what" value={what} onChange={(e) => onWhat(e.target.value as "head" | "features")} title="Whole head, or only the features on an object"><option value="head">Whole head</option><option value="features">Face only</option></select> : null}
      <button className="pri" data-fm="apply" disabled={!ready} onClick={() => out(onApply)}>{label}</button>
      {onNew ? <button data-fm="new" disabled={!ready} onClick={() => out(onNew)} title="A new character with this face">➕ New character</button> : null}
      {onTurn ? <button data-fm="turn" disabled={!ready} onClick={() => out(onTurn)} title="How the head turns: angle points, order, clipping">🔄 360 Turn</button> : null}
      <button data-fm="close" onClick={quit} title="Close">✕</button></header>
    {!ready ? <div className="dex-wait"><div className="t2-loading"><i />Opening the Face Creator…</div></div> : null}
    {html ? <iframe ref={fr} title="Face Creator" srcDoc={html} onLoad={loaded} /> : null}
  </div>;
}
