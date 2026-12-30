// ✨ Smoother (owner 2026-12-31: "add some smoother that we can use before rendering the video, characters have very distorted shapes after
// animations"): one card for the shapes, the lines and the motion of the characters. In Animate as a window, in Export above the button.
import type { Id, Scene } from "../core/types";
import { rigOf, setRig, type Smooth } from "../core/rig";
import { useApp } from "./store";
import { GuideButton } from "./guideView";

const S = () => useApp.getState();
const chars = (s: Scene): Id[] => Object.keys(s.nodes).filter((id) => { const r = rigOf(s.nodes[id]); return !!r?.bones.length && r.parts.length > 0; });
export const SMOOTH0: Required<Smooth> = { shape: true, line: true, fold: 1, round: 0.4, motion: 0 };
const PRE: [string, string, Partial<Smooth>][] = [["Crisp", "Clean shapes, the motion as it is", {}], ["Soft", "Rounder elbows and knees, the motion a little calmer", { round: 0.7, motion: 0.25, fold: 0.7 }], ["Very soft", "Soft cartoon limbs without fold lines, a calm motion", { round: 1, motion: 0.6, fold: 0 }]];
const set = (ids: Id[], q: Partial<Smooth>, label: string, key?: string) => { let s = S().doc.scene; for (const id of ids) s = setRig(s, id, (r) => ({ ...r, smooth: { ...(r.smooth ?? {}), ...q } })); S().setScene(s, label, key ?? null); };
export function SmootherCard({ all }: { all?: boolean }) {
  const s = useApp((q) => q.doc.scene), sel = useApp((q) => q.selection), every = chars(s), up = (id: Id): Id | null => { let c: Id | null = id; while (c) { if (rigOf(s.nodes[c])?.bones.length) return c; c = s.nodes[c]?.parent ?? null; } return null; }, mine = [...new Set(sel.map(up).filter((q): q is Id => !!q))], ids = all || !mine.length ? every : mine;
  if (!every.length) return <div className="ced-card sm-card"><h4><GuideButton id="smoother" />✨ Smoother</h4><p className="dim">There is no character here yet.</p></div>;
  const v = { ...SMOOTH0, ...(rigOf(s.nodes[ids[0]])?.smooth ?? {}) }, who = ids.length === every.length && every.length > 1 ? `All ${every.length} characters` : ids.map((i) => s.nodes[i].name).join(", ");
  const R = (k: "round" | "fold" | "motion", name: string, title: string) => <label className="prop" title={title}><span onDoubleClick={() => set(ids, { [k]: SMOOTH0[k] }, name)}>{name}</span><input type="range" min={0} max={100} data-sm={k} value={Math.round((v[k] as number) * 100)} disabled={k !== "motion" && !v.shape} onChange={(e) => set(ids, { [k]: +e.target.value / 100 }, name, "smooth." + k)} /><em>{Math.round((v[k] as number) * 100)}</em></label>;
  return <div className="ced-card sm-card" data-smoother><h4><GuideButton id="smoother" />✨ Smoother <span className="ced-h-note">{who}</span></h4>
    <div className="ced-seg">{PRE.map(([n, t, q]) => { const w = { ...SMOOTH0, ...q }, on = (Object.keys(w) as (keyof Smooth)[]).every((k) => w[k] === v[k]); return <button key={n} data-smpre={n} title={t} className={on ? "on" : ""} onClick={() => set(ids, w, "Smoother: " + n)}>{n}</button>; })}</div>
    <label className="chk" title="Bent arms and legs get a new, clean outline in every frame: no torn lines, no black stubs in the elbow"><input type="checkbox" data-sm="shape" checked={v.shape} onChange={(e) => set(ids, { shape: e.target.checked }, "Clean limbs")} /> Clean arms and legs</label>
    <label className="chk" title="A part that points at you or away from you keeps lines as thick as the others"><input type="checkbox" data-sm="line" checked={v.line} onChange={(e) => set(ids, { line: e.target.checked }, "Even lines")} /> Lines equally thick</label>
    {R("round", "Round elbows", "How round the inside of a bent elbow or knee is")}{R("fold", "Fold line", "The line where a forearm lies on its own upper arm: 0 = none")}{R("motion", "Calm motion", "Evens the movement out: 0 = as it is, 100 = very soft. Fast punches get softer too")}
  </div>;
}
export const SmootherPanel = () => <SmootherCard />;
