// 😀 Expression editor for the ready people (Zara, Max, Mia ...) and your own drawn heads: their features have expressions already; here they are
// mixed with sliders, live on the character itself, and kept under a name like the ones of the Face Creator (core/faceExpr.ts, OwnExp.mix).
import { useEffect, useMemo, useRef, useState } from "react";
import { targetAt } from "../core/camera";
import { applyOwn, freeName, MINE, ownList, removeExp, type OwnExp } from "../core/faceExpr";
import { FEAT_LABEL, type FFeat } from "../core/faceSetup";
import { showVals, sliders, TEMPLATE_STYLES, templateVals } from "../core/faceKeys";
import type { Id, Scene } from "../core/types";
import { GuideButton } from "./guideView";
import { savePreset } from "./presetStore";
import { useApp } from "./store";
import { useFKE } from "./faceKeys";
import { wm } from "./editorWindows";

const S = () => useApp.getState();
const LIPS = new Set(["AEI", "L", "QW", "TH", "N", "CDGKNRSTXYZ", "BMP", "FV", "EE", "O", "U", "CHJSH"]), PAD = new Set(["Look Left", "Look Right", "Look Up", "Look Down"]);
type Side = "both" | "L" | "R"; const GROUPS: [string, string][] = [["iris", "Where it looks"], ["mouth", "Mouth"], ["eye", "Eyes"], ["brow", "Brows"], ["nose", "Nose"], ["lips", "Lip shapes (talking)"]];
const kind = (f: string) => f.replace(/[LR]$/, ""), side = (f: string) => (/^(eye|iris|brow).*[LR]$/.test(f) ? (f.slice(-1) as "L" | "R") : null);
export function MixMaker({ char, edit, close }: { char: Id; edit?: OwnExp; close: () => void }) {
  const base = useRef<Scene>(S().doc.scene), view = useRef(S().view), frame = S().frame, all = useMemo(() => sliders(base.current, char), [char]), who = base.current.nodes[char]?.name ?? "";
  const from = (v: Record<string, number>, k = 1): Record<string, number> => templateVals(base.current, char, { name: "", v }, k);
  const [vals, setVals] = useState<Record<string, number>>(() => (edit?.mix ? from(edit.mix) : {})), [name, setName] = useState(edit?.n ?? ""), [msg, setMsg] = useState(""), [sd, setSd] = useState<Side>("both"), [open, setOpen] = useState<Record<string, boolean>>({ mouth: true, eye: true, iris: true, brow: true }), [sure, setSure] = useState(false), moved = useRef(false), own = useRef(false), done = useRef(false);
  const show = (v: Record<string, number>) => { own.current = true; S().preview(showVals(base.current, char, { ...Object.fromEntries(all.map((q) => [q.prop, 0])), ...v })); own.current = false; };
  useEffect(() => { useApp.setState({ playing: false }); const t = targetAt(base.current, char), f = t?.face ?? null; if (f) { const h = (f[3] - f[1]) * 1.7, el = document.querySelector(".t2-viewport"), vh = el?.clientHeight ?? 700; S().setView({ zoom: Math.min(16, vh / h), cx: (f[0] + f[2]) / 2 + (vh / 2 / (vh / h)) * 0.35, cy: (f[1] + f[3]) / 2 }); } show(vals);
    const off = useApp.subscribe((s, p) => { if (!own.current && !done.current && (s.doc.scene.root !== p.doc.scene.root || s.frame !== p.frame || s.mode !== p.mode || !s.doc.scene.nodes[char])) { done.current = true; close(); } });
    return () => { off(); if (!done.current) { done.current = true; S().preview(base.current); } S().setView(view.current); }; }, []);
  const put = (v: Record<string, number>) => { const n = Object.fromEntries(Object.entries({ ...vals, ...v }).filter(([, x]) => Math.abs(x) > 1e-3)); moved.current = true; setVals(n); setMsg(""); show(n); };
  const props = (k: string, e: string) => all.filter((q) => kind(q.f) === k && q.e === e && (side(q.f) === null || sd === "both" || side(q.f) === sd)).map((q) => q.prop), get = (k: string, e: string) => Math.max(0, ...props(k, e).map((p) => vals[p] ?? 0));
  const names = (k: string) => [...new Set(all.filter((q) => (k === "lips" ? kind(q.f) === "mouth" && LIPS.has(q.e) : kind(q.f) === k && !(k === "mouth" && LIPS.has(q.e)) && !(k === "iris" && PAD.has(q.e)))).map((q) => q.e))];
  const look = { x: get("iris", "Look Right") - get("iris", "Look Left"), y: get("iris", "Look Up") - get("iris", "Look Down") };
  const lookAt = (e: React.PointerEvent<SVGSVGElement>) => { if (!e.buttons) return; const r = e.currentTarget.getBoundingClientRect(), x = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width - 0.5) * 2.2)), y = Math.max(-1, Math.min(1, (0.5 - (e.clientY - r.top) / r.height) * 2.4)), v: Record<string, number> = {}; for (const [n, k] of [["Look Right", x], ["Look Left", -x], ["Look Up", y], ["Look Down", -y]] as const) for (const p of props("iris", n)) v[p] = Math.max(0, Math.abs(k) < 0.06 ? 0 : k); put(v); };
  const save = (asNew: boolean) => { const mix = Object.fromEntries(Object.entries(vals).filter(([, v]) => v > 0.004).map(([p, v]) => [p.replace(/^rig\.e\./, ""), Math.round(v * 100) / 100])); if (!Object.keys(mix).length) { setMsg("Nothing is set yet: move a slider first"); return; }
    let s = base.current; const keep = edit && !asNew ? edit.n : undefined, n = freeName(s, char, name || `Face ${ownList(s, char).length + 1}`, keep), o: OwnExp = { n, p: {}, b: {}, mix }; if (keep && keep !== n) s = removeExp(s, char, keep);
    done.current = true; S().preview(base.current); S().setScene(applyOwn(s, char, frame, o), `Expression "${n}" at ${frame}`, null, true); void savePreset<OwnExp>("fexpr", n, o).catch((e) => S().say(String((e as Error).message ?? e)));
    useFKE.getState().set({ tab: "template", style: MINE, tpl: n, k: 100 }); if (S().mode === "animate") wm.open("fke", false); S().say(`"${n}" is saved: Face Key Editor › Template › ${MINE}. It is on ${who} at frame ${frame}`); close(); };
  const quit = () => { if (moved.current && !sure) { setSure(true); setMsg("Not saved yet: press ✕ again to close without it"); return; } close(); };
  return <div className="xmix" data-exprmix="1">
    <header><GuideButton id="an-expr" /><b>😀 Expression editor</b><span className="dim">{who}</span><button data-xm="close" title="Close" onClick={quit}>✕</button></header>
    <div className="xmix-save"><input data-xm="name" value={name} maxLength={40} placeholder="Name: Grin, Shocked…" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") save(false); }} /><button className="primary" data-xm="save" onClick={() => save(false)} title="Saved in the Face Key Editor and shown on the character at this frame">✔ Save, show at {frame}</button>{edit ? <button data-xm="new" onClick={() => save(true)}>＋ As a new one</button> : null}</div>
    {msg ? <p className="xmix-msg">{msg}</p> : null}
    <div className="xmix-body"><h5>Start with</h5><div className="pads-list">{Object.values(TEMPLATE_STYLES).flat().filter((t, i, l) => l.findIndex((q) => q.name === t.name) === i).map((t) => <button key={t.name} data-xstart={t.name} onClick={() => { moved.current = true; const v = from(t.v); setVals(v); show(v); }}>{t.name}</button>)}</div>
      <div className="prop"><span>Eyes and brows</span><div className="seg xmix-side">{([["both", "Both"], ["L", "Left"], ["R", "Right"]] as const).map(([k, n]) => <button key={k} className={sd === k ? "on" : ""} onClick={() => setSd(k)}>{n}</button>)}</div></div>
      {GROUPS.map(([k, n]) => { const L = names(k), used = L.filter((e) => get(k === "lips" ? "mouth" : k, e) > 0.004).length, pad = k === "iris" && all.some((q) => kind(q.f) === "iris" && PAD.has(q.e)); if (!L.length && !pad) return null; const o = !!open[k];
        return <section key={k} className={"sec" + (o ? " open" : "")} data-xg={k}><button className="sec-head" onClick={() => setOpen({ ...open, [k]: !o })}><span className="chev">{o ? "▾" : "▸"}</span>{n}{used ? <span className="dim sec-note">{used} set</span> : null}</button>
          {o ? <div className="sec-body">{pad ? <svg className="xmix-look" viewBox="-110 -60 220 120" onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); lookAt(e); }} onPointerMove={lookAt} onDoubleClick={() => put(Object.fromEntries(["Look Left", "Look Right", "Look Up", "Look Down"].flatMap((q) => props("iris", q)).map((p) => [p, 0])))}><title>Drag: where the eyes look. Double-click: straight ahead</title>{[-48, 48].map((x) => <g key={x}><ellipse cx={x} rx="42" ry="30" fill="#f4f4f6" stroke="#444" /><circle cx={x + look.x * 22} cy={-look.y * 14} r="13" fill="#3d7fd6" /><circle cx={x + look.x * 22} cy={-look.y * 14} r="6" fill="#111" /></g>)}</svg> : null}
            {L.map((e) => { const kk = k === "lips" ? "mouth" : k, v = get(kk, e); return <label key={e} className={"prop slider" + (v > 0.004 ? " setv" : "")} data-xs={kk + "." + e}><span>{e.replace(/ L$/, " left").replace(/ R$/, " right")}</span><input type="range" min={0} max={1.3} step={0.01} value={v} onChange={(q) => put(Object.fromEntries(props(kk, e).map((p) => [p, +q.target.value])))} onDoubleClick={() => put(Object.fromEntries(props(kk, e).map((p) => [p, 0])))} /><code>{Math.round(v * 100)}</code></label>; })}</div> : null}</section>; })}
      <button className="mini" data-xm="zero" onClick={() => { moved.current = true; setVals({}); show({}); }}>⊙ Neutral face</button><p className="dim">{all.length} sliders of {[...new Set(all.map((q) => FEAT_LABEL[q.f as FFeat]))].length} features. Double-click a slider = 0.</p></div>
  </div>;
}
