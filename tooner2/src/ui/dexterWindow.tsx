// 🎭 Dexter style (Character › Characters › Dexter style): the Dexter Character Builder (docs/prototypes/dexter, one page of its own) opened
// inside Tooner. ✔ puts what it shows onto the canvas as a rigged character (core/dexter/toRig.ts); the builder's file stays on the character,
// so ✎ opens it again and ✔ changes the same character (its place, poses, keys and motions stay).
import { useEffect, useRef, useState } from "react";
import { create } from "zustand";
import { addDexChar, applyDexChar, dexOf, dexTurn, setDexTurn, type DexData } from "../core/dexter/toRig";
import { charOf, rigOf, setRig } from "../core/rig";
import type { Id } from "../core/types";
import { GuideButton } from "./guideView";
import { useApp } from "./store";

const useDex = create<{ open: boolean; id: Id | null; spot: () => [number, number] }>(() => ({ open: false, id: null, spot: () => [0, 0] }));
/** opens the builder; id = a Dexter character to change (else a new one, put at `spot`) */
export const openDexter = (spot: () => [number, number], id: Id | null = null) => useDex.setState({ open: true, id, spot });
const close = () => useDex.setState({ open: false, id: null });
const S = () => useApp.getState();
interface BuilderWin extends Window { __tn?: { get(): DexData; set(d: unknown): void } }

export function DexterWindow() { const open = useDex((q) => q.open); return open ? <Win /> : null; }
function Win() {
  const id = useDex((q) => q.id), [html, setHtml] = useState(""), [msg, setMsg] = useState("Opening the builder…"), [ready, setReady] = useState(false), [busy, setBusy] = useState(false), fr = useRef<HTMLIFrameElement>(null), first = useRef("");
  useEffect(() => { let on = true; import("../../docs/prototypes/dexter/character-builder.html?raw").then((m) => { if (on) setHtml(m.default); }, (e) => { if (on) setMsg("⚠ " + String(e)); }); return () => { on = false; }; }, []);
  const tn = () => (fr.current?.contentWindow as BuilderWin | null)?.__tn;
  const loaded = () => { const b = tn(); if (!b) { setMsg("⚠ The builder did not start"); return; }
    try { const st = id ? dexOf(S().doc.scene, id) : null; if (st) b.set(st); first.current = JSON.stringify(b.get().state); setReady(true); setMsg(id ? `You are changing "${S().doc.scene.nodes[id]?.name}"` : "Make the face and the body, then press ✔ Put into Tooner"); } catch (e) { setReady(true); setMsg("⚠ " + ((e as Error)?.message || String(e))); } };
  const put = (fresh: boolean) => { const b = tn(); if (!b || busy) return; setBusy(true); setMsg("Making the character…");
    setTimeout(() => { try { const D = b.get(), sc = S().doc.scene, same = !fresh && id && rigOf(sc.nodes[id]);
      if (same) { S().setScene(applyDexChar(sc, id, D), "Change the Dexter character"); S().select([id]); S().say("The character is changed: its place, poses and keys stayed"); }
      else { const [x, y] = useDex.getState().spot(), r = addDexChar(sc, D, x, y); S().setScene(r.scene, "Add a Dexter character"); S().select([r.id]); S().say("The character is on the canvas: turn it in the Turn card, or with the head pad"); }
      close(); } catch (e) { console.error(e); setBusy(false); setMsg("⚠ " + ((e as Error)?.message || String(e))); } }, 30); };
  const [sure, setSure] = useState(false), quit = () => { let ch = false; try { ch = !!first.current && JSON.stringify(tn()?.get().state) !== first.current; } catch { /* close anyway */ } if (ch && !sure) { setSure(true); setMsg("This character is not on the canvas yet: press ✕ again to close without it"); return; } close(); };
  return <div className="cmp-win dex-win" data-dexter="1">
    <header><GuideButton id="ch-dexter" /><b>🎭 Dexter style</b><span className="cmp-msg" data-dex-msg>{msg}</span>
      {id ? <><button className="pri" data-dex="apply" disabled={!ready || busy} onClick={() => put(false)} title="Changes the same character: its place, poses, keys and motions stay">✔ Change this character</button><button data-dex="new" disabled={!ready || busy} onClick={() => put(true)} title="A second character; the first stays as it is">➕ Add as new</button></>
        : <button className="pri" data-dex="apply" disabled={!ready || busy} onClick={() => put(true)} title="Onto the canvas as a rigged character: 360 turn, bones, expressions, lip-sync, 14 hands">✔ Put into Tooner</button>}
      <button data-dex="close" onClick={quit} title="Close">✕</button></header>
    {html ? <iframe ref={fr} title="Dexter Character Builder" srcDoc={html} onLoad={loaded} /> : null}
  </div>;
}

/** in the Turn card of a Dexter character: how its head turns, where it looks, and the way back to the builder */
export function DexterTurn({ id, spot }: { id: Id; spot: () => [number, number] }) {
  const sc = useApp((s) => s.doc.scene), st = dexOf(sc, id), hl = rigOf(sc.nodes[id])?.hl ?? 0; if (!st) return null; const way = dexTurn(sc, id);
  const look = (v: number, t: string) => <button className={"mini" + (Math.abs(hl - v) < 1 ? " on" : "")} data-dex-look={v} title={t} onClick={() => S().setScene(setRig(S().doc.scene, id, (r) => ({ ...r, hl: v })), "Where the head looks")}>{v < 0 ? "◀ Left" : v > 0 ? "Right ▶" : "Front"}</button>;
  return <div className="dex-turn"><h5><GuideButton id="ch-dexter" />Dexter style</h5>
    <div className="prop"><span>Head turn</span><div className="seg">
      <button className={"mini" + (way === "ball" ? " on" : "")} data-dex-turn="ball" title="Tooner's 360 head: eyes, brows, nose and mouth slide round the head like on a ball" onClick={() => S().setScene(setDexTurn(S().doc.scene, id, "ball"), "Head turn: Tooner 360")}>Tooner 360</button>
      <button className={"mini" + (way === "smooth" ? " on" : "")} data-dex-turn="smooth" title="Every point goes straight from one drawn angle to the next, as in the builder" onClick={() => S().setScene(setDexTurn(S().doc.scene, id, "smooth"), "Head turn: drawing to drawing")}>Drawing to drawing</button></div></div>
    <div className="prop"><span>Head looks</span><div className="seg">{look(-45, "While the body faces you, the head looks to the left (the Dexter look)")}{look(0, "The head faces you too")}{look(45, "While the body faces you, the head looks to the right")}</div></div>
    <button data-dex-edit="1" onClick={() => openDexter(spot, id)} title="Opens the builder with this character; ✔ changes the same character">✎ Change it in the Dexter builder</button></div>;
}
/** the Dexter character that is picked now, or null */
export const pickedDexter = (): Id | null => { const s = S(); for (const q of s.selection) { const c = charOf(s.doc.scene, q); if (c && dexOf(s.doc.scene, c.id)) return c.id; } return null; };
