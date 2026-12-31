// 😀 Expression editor: the Face Creator's own screen (sliders, start pictures, drawing tools) for the features of the picked character's face.
// ✔ saves it under its name: on the character, in your library (for every other character) and shows it at the playhead as a key.
import { useEffect, useMemo, useRef, useState } from "react";
import { create } from "zustand";
import type { Id } from "../core/types";
import { faceOfSpec, faceSpec, type FaceSpec } from "../core/faceCreator/host";
import { exprHost, exprPic } from "../core/faceCreator/exprHost";
import { applyOwn, exprOf, faceP, freeName, MINE, ownList, removeExp, type OwnExp } from "../core/faceExpr";
import { ownP } from "../core/faceDraw";
import type { FaceParams } from "../core/faceCreator";
import { sliders } from "../core/faceKeys";
import { MixMaker } from "./exprMix";
import { GuideButton } from "./guideView";
import { presetsOf, savePreset } from "./presetStore";
import { useApp } from "./store";
import { useFKE } from "./faceKeys";
import { wm } from "./editorWindows";

const S = () => useApp.getState();
export const useExprMaker = create<{ char: Id | null; edit?: OwnExp; start?: FaceParams }>(() => ({ char: null }));
/** edit = go on with this expression; start = begin with these settings */
export function openExprMaker(char: Id | null, edit?: OwnExp, start?: FaceParams) {
  if (!char || (!faceP(S().doc.scene, char) && !sliders(S().doc.scene, char).length)) { S().say(char ? "This head has no expressions yet: Character › Face sets them up" : "Pick a character first"); return; }
  useExprMaker.setState({ char, edit, start });
}
const close = () => useExprMaker.setState({ char: null, edit: undefined, start: undefined });
interface Page extends Window { __tn?: { body: { open(h: unknown, s: unknown, at?: string): void; get(): FaceSpec; changed(): boolean } } }
export function ExprMakerWindow() { const { char, edit } = useExprMaker(); return !char ? null : faceP(S().doc.scene, char) && !edit?.mix ? <Maker key={char} char={char} /> : <MixMaker key={char} char={char} edit={edit} close={close} />; }
function Maker({ char }: { char: Id }) {
  const { edit, start } = useExprMaker.getState(), fr = useRef<HTMLIFrameElement>(null), [html, setHtml] = useState(""), [msg, setMsg] = useState(""), [ready, setReady] = useState(false), [sure, setSure] = useState(false), [name, setName] = useState(edit?.n ?? "");
  const own = useMemo(() => faceP(S().doc.scene, char)!, [char]), P0 = useMemo(() => faceOfSpec(faceSpec(own)), [own]), frame = S().frame, who = S().doc.scene.nodes[char]?.name ?? "the character";
  useEffect(() => { let on = true; import("../../docs/prototypes/dexter/character-builder.html?raw").then((m) => { if (on) setHtml(m.default); }, (e) => { if (on) setMsg("⚠ " + String(e)); }); return () => { on = false; }; }, []);
  const page = () => (fr.current?.contentWindow as Page | null)?.__tn?.body, err = (e: unknown) => { console.error(e); setMsg("⚠ " + ((e as Error)?.message || String(e))); };
  const loaded = () => { try { const b = page(); if (!b) throw new Error("the page did not start"); const sc = S().doc.scene, mine = ownList(sc, char).filter((o) => !o.mix).map((o) => ({ n: o.n, P: ownP(P0, o), pic: exprPic(own, o) })), P = edit ? ownP(P0, edit) : start ?? P0; b.open(exprHost(sc, char, P0, mine), structuredClone(faceSpec(P)), edit || start ? "feyes" : "xstart"); setReady(true); setMsg(edit ? `You are changing "${edit.n}"` : "Pick a start, move the sliders, give it a name, save"); } catch (e) { err(e); } };
  const save = (asNew: boolean) => { const b = page(); if (!b || !ready) return; try {
    const P = faceOfSpec(b.get()), o0 = exprOf("x", P0, P); if (!Object.keys(o0.p).length) { setMsg("Nothing is changed yet: move a slider first"); return; }
    let s = S().doc.scene; const keep = edit && !asNew ? edit.n : undefined, n = freeName(s, char, name || `Expression ${ownList(s, char).length + 1}`, keep), o = { ...o0, n }; if (keep && keep !== n) s = removeExp(s, char, keep);
    s = applyOwn(s, char, frame, o); S().setScene(s, `Expression "${n}" at ${frame}`, null, true); void savePreset<OwnExp>("fexpr", n, o).catch((e) => S().say(String((e as Error).message ?? e)));
    useFKE.getState().set({ tab: "template", style: MINE, tpl: n, k: 100 }); if (S().mode === "animate") wm.open("fke", false); S().say(`"${n}" is saved: Face Key Editor › Template › ${MINE}. It is on ${who} at frame ${frame}`); close();
  } catch (e) { err(e); } };
  const quit = () => { let ch = false; try { ch = !!page()?.changed(); } catch { /* close anyway */ } if (ch && !sure) { setSure(true); setMsg("Not saved yet: press ✕ again to close without it"); return; } close(); };
  return <div className="cmp-win dex-win" data-exprmaker="1">
    <header><GuideButton id="an-expr" /><b>😀 Expression editor</b><span className="cmp-msg" data-xm-msg>{msg}</span>
      <input className="xm-name" data-xm="name" value={name} maxLength={40} placeholder="Name: Grin, Shocked…" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") save(false); }} />
      <button className="pri" data-xm="save" disabled={!ready} onClick={() => save(false)} title="Saved in the Face Key Editor and shown on the character at this frame">✔ Save, show at frame {frame}</button>
      {edit ? <button data-xm="new" disabled={!ready} onClick={() => save(true)} title="The old one stays, this is a new one">＋ Save as a new one</button> : null}
      <button data-xm="close" onClick={quit} title="Close">✕</button></header>
    {!ready ? <div className="dex-wait"><div className="t2-loading"><i />Opening the Expression editor…</div></div> : null}
    {html ? <iframe ref={fr} title="Expression editor" srcDoc={html} onLoad={loaded} /> : null}
  </div>;
}
/** this character's own first, then the ones from your library it does not have yet */
export function myExprs(char: Id): { o: OwnExp; here: boolean; id?: string }[] { const own = ownList(S().doc.scene, char), lib = presetsOf<OwnExp>("fexpr"); return [...own.map((o) => ({ o, here: true, id: lib.find((q) => q.name === o.n)?.id })), ...lib.filter((q) => (q.data?.mix || (q.data?.p && faceP(S().doc.scene, char))) && !own.some((o) => o.n === q.name)).map((q) => ({ o: { ...q.data, n: q.name }, here: false, id: q.id }))]; }
