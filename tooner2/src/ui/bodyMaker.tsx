// 🧍 Body Creator window (Character › Create): the builder page (docs/prototypes/dexter/builder) in its Body mode. The app draws the body
// from the style, the body type and the sliders (core/bodyMaker); the page has all its tools for the front drawing (move, curvature,
// points, smooth, pen, freehand, FFD, gradient, shades) and test views; ✔ puts the body on the canvas with its bones. No head here: the
// head has its own creator and joins at the neck.
import { useEffect, useRef, useState } from "react";
import { create } from "zustand";
import { rigOf } from "../core/rig";
import { addBody, applyBody, bodyOf } from "../core/bodyMaker/scene";
import { bodyHost, type BodyHost } from "../core/bodyMaker/host";
import { newSpec, styleOf, type BodySpec } from "../core/bodyMaker/styles";
import type { Id } from "../core/types";
import { GuideButton } from "./guideView";
import { useApp } from "./store";
import { viewOnChars } from "./actions";

const S = () => useApp.getState();
const useBM = create<{ open: boolean; id: Id | null; spot: () => [number, number]; then?: (id: Id) => void; at?: string }>(() => ({ open: false, id: null, spot: () => [0, 0] }));
/** opens the Body Creator; id = a body to change (else a new one at `spot`); then = what "＋ Head" does with it; at = the page it opens on */
export const openBodyMaker = (spot: () => [number, number], id: Id | null = null, then?: (id: Id) => void, at?: "pcloth") => useBM.setState({ open: true, id, spot, then, at });
const close = () => useBM.setState({ open: false, id: null });
interface Page extends Window { __tn?: { body: { open(h: BodyHost, s: BodySpec, at?: string): void; get(): BodySpec; changed(): boolean } } }
export function BodyMakerWindow() { const open = useBM((q) => q.open); return open ? <Win /> : null; }

function Win() {
  const id = useBM((q) => q.id), fr = useRef<HTMLIFrameElement>(null), [html, setHtml] = useState(""), [msg, setMsg] = useState(""), [ready, setReady] = useState(false), [sure, setSure] = useState(false), had = useRef(id ? bodyOf(S().doc.scene, id) : null).current;
  useEffect(() => { let on = true; import("../../docs/prototypes/dexter/character-builder.html?raw").then((m) => { if (on) setHtml(m.default); }, (e) => { if (on) setMsg("⚠ " + String(e)); }); return () => { on = false; }; }, []);
  const page = () => (fr.current?.contentWindow as Page | null)?.__tn?.body;
  const loaded = () => { try { const b = page(); if (!b) throw new Error("the page did not start"); b.open(bodyHost, structuredClone(had ?? newSpec("shapes")), useBM.getState().at); setReady(true); setMsg(had && id ? `You are changing "${S().doc.scene.nodes[id]?.name}"` : "Style and body type first, then the sliders, then draw on it"); } catch (e) { console.error(e); setMsg("⚠ " + ((e as Error)?.message || String(e))); } };
  const put = (then?: (id: Id) => void, fresh = false) => { const b = page(); if (!b || !ready) return;
    try { const spec = b.get(), sc = S().doc.scene;
      if (!fresh && id && rigOf(sc.nodes[id])) { S().setScene(applyBody(sc, id, spec), "Change the body"); S().select([id]); S().say("The body is changed: its place, pose, keys and head stayed"); close(); then?.(id); }
      else { const [x, y] = useBM.getState().spot(), r = addBody(sc, { ...spec, name: spec.name || styleOf(spec.style).name + " body" }, x, y); S().setScene(r.scene, "Add a body"); S().select([r.id]); viewOnChars(); S().say("The body is on the canvas: pose it in step 5 Rig, move it in step 6 3D Motion"); close(); then?.(r.id); }
    } catch (e) { console.error(e); setMsg("⚠ " + ((e as Error)?.message || String(e))); } };
  const quit = () => { let ch = false; try { ch = !!page()?.changed(); } catch { /* close anyway */ } if (ch && !sure) { setSure(true); setMsg("These changes are not on the canvas yet: press ✕ again to close without them"); return; } close(); };
  return <div className="cmp-win dex-win" data-bodymaker="1">
    <header><GuideButton id="ch-bodymaker" /><b>🧍 Body Creator</b><span className="cmp-msg" data-bm-msg>{msg}</span>
      {had ? <><button className="pri" data-bm="apply" disabled={!ready} onClick={() => put()} title="Changes the same character: place, pose, keys, motions and head stay">✔ Change this body</button><button data-bm="new" disabled={!ready} onClick={() => put(undefined, true)} title="A second character; the first stays as it is">➕ Add as new</button></>
        : <><button className="pri" data-bm="apply" disabled={!ready} onClick={() => put()} title="Onto the canvas with its bones, hand and foot sheets">✔ Put on the canvas</button><button data-bm="head" disabled={!ready} onClick={() => put(useBM.getState().then)} title="Puts the body on the canvas and opens the Face Creator for its head">✔ and add a head</button></>}
      <button data-bm="close" onClick={quit} title="Close">✕</button></header>
    {!ready ? <div className="dex-wait"><div className="t2-loading"><i />Opening the Body Creator…</div></div> : null}
    {html ? <iframe ref={fr} title="Body Creator" srcDoc={html} onLoad={loaded} /> : null}
  </div>;
}
