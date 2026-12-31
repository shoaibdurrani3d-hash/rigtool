// 〰 Rubber and elastic limbs (owner 2026-12-31: "also the bone rubber, elastic options"), in the 🧩 Part window of an arm or a leg.
// Rubber = the elbow becomes one round curve (a rubber hose). Elastic = the arm stretches when it is thrown and springs back. Stretch to
// reach = pulled further than it is long it gets longer (Cartoon Animator: Stretch Bone). Rubber and Elastic are keyed: from any frame on.
import type { Id, Scene } from "../core/types";
import { newAnim } from "../core/anim";
import { rigOf, setRig, type Rig } from "../core/rig";
import { useApp } from "./store";
import { useBones } from "./boneTool";
import { create } from "zustand";

const S = () => useApp.getState();
const useWho = create<{ who: "one" | "pair" | "all" }>(() => ({ who: "one" }));
/** the upper bone of the limb a part belongs to (null = not an arm or a leg) */
export function limbTop(r: Rig, bone: string | undefined): string | null { for (let b = r.bones.find((q) => q.id === bone); b; b = b.parent ? r.bones.find((q) => q.id === b!.parent) : undefined) { if (b.role === "upperArm" || b.role === "thigh") return b.id; if (!["forearm", "hand", "shin", "foot"].includes(b.role)) return null; } return null; }
/** does it bend as one drawing over both bones (a sleeve, a trouser leg)? Else there is nothing to make round */
const bends = (r: Rig, top: string) => r.parts.some((p) => p.skin && [p.bone, ...p.skin.bones].includes(top) && p.skin.bones.length > 0);
export function LimbRow({ char, bone }: { char: Id; bone: string }) {
  const sc = useApp((s) => s.doc.scene), frame = useApp((s) => s.frame), anim = useBones((q) => q.autoKey), { who } = useWho(), r = rigOf(sc.nodes[char]), top = r ? limbTop(r, bone) : null; if (!r || !top) return null;
  const T = r.bones.find((b) => b.id === top)!, arm = T.role === "upperArm", tops = who === "one" ? [top] : r.bones.filter((b) => (who === "all" ? b.role === "upperArm" || b.role === "thigh" : b.role === T.role)).map((b) => b.id), hose = r.hose?.[top] ?? 0, el = r.el?.[top] ?? 0, reach = !!r.reach?.[top], can = bends(r, top);
  const set = (p: { hose?: number; el?: number; reach?: boolean }, label: string, key?: string) => { let s: Scene = S().doc.scene; if (p.el && !s.anim) s = { ...s, anim: newAnim() }; S().setScene(setRig(s, char, (q) => { const o = { ...q }; for (const t of tops) { if (p.hose !== undefined) o.hose = { ...(o.hose ?? {}), [t]: p.hose }; if (p.el !== undefined) o.el = { ...(o.el ?? {}), [t]: p.el }; if (p.reach !== undefined) { const m = { ...(o.reach ?? {}) }; if (p.reach) m[t] = 1; else delete m[t]; o.reach = m; const low = q.bones.find((b) => b.parent === t && (b.role === "forearm" || b.role === "shin"))?.id; if (!p.reach && o.ls && low) o.ls = { ...o.ls, [t]: 1, [low]: 1 }; } } return o; }), label + (anim && p.reach === undefined ? ` at ${frame}` : ""), key ?? null); };
  const L = [["Normal", "As it is drawn: an elbow", { hose: 0, el: 0, reach: false }], ["Rubber", "A rubber hose: no elbow, one round curve; it stretches to where you pull it", { hose: 1, el: 0, reach: true }], ["Elastic", "Stretches when it is thrown, swings past and springs back", { hose: 0.6, el: 1, reach: true }]] as const, now = hose < 0.05 && el < 0.05 ? "Normal" : el >= 0.05 ? "Elastic" : "Rubber";
  const sl = (k: "hose" | "el", n: string, tip: string, v: number, hi: number, off = false) => <label className="prop slider pp-sl" title={tip}><span onDoubleClick={() => set({ [k]: 0 }, n)}>{n}</span><input type="range" data-limb={k} disabled={off} min={0} max={hi} value={Math.round(v * 100)} onChange={(e) => set({ [k]: +e.target.value / 100 }, n, `limb-${k}-${top}-${frame}`)} /><input type="number" className="num" disabled={off} value={Math.round(v * 100)} onChange={(e) => { const x = parseFloat(e.target.value); if (Number.isFinite(x)) set({ [k]: Math.max(0, Math.min(hi, x)) / 100 }, n); }} /></label>;
  return <div className="limb" data-limbrow={top}><h5>〰 Bone of this {arm ? "arm" : "leg"}</h5>
    <div className="ced-seg">{L.map(([n, t, v]) => <button key={n} data-limbkind={n} className={now === n ? "on" : ""} title={t} onClick={() => { set({ hose: can ? v.hose : 0, el: v.el }, `${n} ${arm ? "arm" : "leg"}`); set({ reach: v.reach }, "Stretch to reach", "limb-kind"); if (n === "Elastic") S().say("Elastic: press Space. It shows when the limb moves; it needs a motion or keys"); }}>{n}</button>)}</div>
    {sl("hose", "Rubber", can ? "How round it bends: 0 = an elbow, 100 = a rubber hose" : "This limb is drawn in separate pieces: there is no elbow to make round", hose, 100, !can)}{sl("el", "Elastic", "How much it stretches with its speed and springs back", el, 200)}
    <div className="row"><label className="prop chk" title="Pull the hand further than the arm is long: the arm gets longer (and thinner). Back in reach = its own length"><input type="checkbox" data-limb="reach" checked={reach} onChange={(e) => set({ reach: e.target.checked }, "Stretch to reach")} /><span>Stretch to reach</span></label><span className="spr-gap" /><select data-limb="who" title="Who gets it" value={who} onChange={(e) => useWho.setState({ who: e.target.value as "one" })}><option value="one">Only this {arm ? "arm" : "leg"}</option><option value="pair">Both {arm ? "arms" : "legs"}</option><option value="all">Arms and legs</option></select></div></div>;
}
