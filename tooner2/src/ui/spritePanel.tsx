// Hand / foot sprite slider (owner 2026-12-07, Cartoon Animator's sprite switch): Character mode > Pose > Hands & feet (SpriteCard: the
// slider, the sprites as thumbnails, load the hand library, import an SVG sheet, add the drawing, Turn / Flip / Size). The slider is keyable (◆): sprite keys switch, they never blend.
import { useRef, type ReactNode } from "react";
import type { Id } from "../core/types";
import { setRig, type Rig } from "../core/rig";
import { handLibrary, ownSprite, setSprites, spriteOf, spriteSetOf, spritesFromSvg, type Sprite, type SpriteRef, type SpriteSet } from "../core/sprites";
import { partGroup } from "../core/charViews";
import { useApp } from "./store";

const S = () => useApp.getState();
type KeyFn = (id: Id, p: string, label: string) => ReactNode;      // the mode's ◆ key button (character.tsx KeyBtn)
export const spriteRole = (rig: Rig, partId: Id): "hand" | "foot" | null => { const p = rig.parts.find((q) => q.node === partId), r = rig.bones.find((b) => b.id === p?.bone)?.role; return r === "hand" || r === "foot" ? r : null; };
const label = (role: string | null) => (role === "foot" ? "Foot" : role === "hand" ? "Hand" : "Sprite");
function Thumb({ sp, on, onClick, n, name }: { sp: Sprite | null; on: boolean; onClick: () => void; n: number; name?: string }) {
  const b = sp?.box, pad = b ? Math.max(b.x1 - b.x0, b.y1 - b.y0) * 0.06 : 0;
  return <button className={"spr-thumb" + (on ? " on" : "")} data-spr={n} onClick={onClick} title={n === 0 ? "0 · its own drawing" : `${n} · ${sp?.name ?? ""}`}>
    {sp && b ? <svg viewBox={`${b.x0 - pad} ${b.y0 - pad} ${b.x1 - b.x0 + 2 * pad} ${b.y1 - b.y0 + 2 * pad}`}>{sp.items.map((it, i) => <path key={i} d={it.d} fill={it.fill && it.fill.type === "solid" ? it.fill.color : "#bbb"} fillRule={it.evenodd ? "evenodd" : undefined} opacity={it.opacity ?? 1} />)}</svg> : <span>{name ?? "own"}</span>}
    <em>{n}</em></button>;
}
const setIdx = (id: Id, partId: Id, v: number) => S().setScene(setRig(S().doc.scene, id, (r) => ({ ...r, sprite: { ...(r.sprite ?? {}), [partId]: v } })), "Sprite " + v, "rig-p:" + id + partId);
// the slider (Pose mode, and on top of the card)
export function SpriteSlider({ id, rig, partId, short, keyBtn }: { id: Id; rig: Rig; partId: Id; short?: boolean; keyBtn?: KeyFn }) {
  const sc = useApp((s) => s.doc.scene), set = spriteSetOf(sc.nodes[partId]), n = set?.list.length ?? 0, raw = rig.sprite?.[partId] ?? 0, v = Math.min(n, set?.morph ? raw : Math.round(raw)), role = spriteRole(rig, partId);
  if (!n) return null;
  const go = (x: number) => setIdx(id, partId, Math.max(0, Math.min(n, x)));
  return <div className="prop slider spr-slider" data-k="sprite" title={`${label(role)} sprite: 0 = its own drawing, 1-${n} = its sprites (${set?.morph ? "Morph is on: keys blend from drawing to drawing" : "keys switch"})`}>
    {short ? null : <span>{`${label(role)} · ${sc.nodes[partId]?.name}`}</span>}
    <button className="mini spr-prev" onClick={() => go(Math.ceil(v) - 1)} disabled={v <= 0}>◀</button>
    <input type="range" className="spr-range" min={0} max={n} step={set?.morph ? 0.05 : 1} value={v} onChange={(e) => go(+e.target.value)} />
    <button className="mini spr-next" onClick={() => go(Math.floor(v) + 1)} disabled={v >= n}>▶</button>
    <code className="spr-val">{set?.morph ? v.toFixed(1) : v}/{n}</code>{keyBtn?.(id, "rig.p." + partId, `${sc.nodes[partId]?.name} sprite`)}
  </div>;
}
// the card (Edit mode, the selected part)
export function SpriteCard({ id, rig, partId, keyBtn }: { id: Id; rig: Rig; partId: Id; keyBtn?: KeyFn }) {
  const sc = useApp((s) => s.doc.scene), file = useRef<HTMLInputElement>(null), role = spriteRole(rig, partId), flipped = (rig.flip?.[partId] ?? 0) >= 0.5, set = spriteSetOf(sc.nodes[partId]), list = set?.list ?? [], v = Math.min(list.length, Math.round(rig.sprite?.[partId] ?? 0));
  const edit = (f: (q: SpriteSet) => SpriteSet | null, lbl: string, idx?: number) => {
    let s = S().doc.scene, pid = partId; if (s.nodes[pid]?.kind === "shape") { const w = partGroup(s, id, pid); s = w.scene; pid = w.part; }      // sprites live in a group part
    s = setSprites(s, pid, f); if (idx !== undefined) s = setRig(s, id, (r) => ({ ...r, sprite: { ...(r.sprite ?? {}), [pid]: idx } })); else s = setRig(s, id, (r) => r);
    S().setScene(s, lbl); if (pid !== partId) S().select([pid]);
  };
  const addRefs = (refs: SpriteRef[], lbl: string) => { edit((q) => ({ ...q, list: [...q.list, ...refs], flip: q.list.length ? q.flip : rig.bones.find((b) => b.id === rig.parts.find((p) => p.node === partId)?.bone)?.side === "L" }), lbl, list.length + 1); S().say(`${refs.length} sprite${refs.length > 1 ? "s" : ""} added - the slider switches between them (0 = its own drawing); ◆ keys them on the timeline`); };
  const hasLib = list.some((q) => "lib" in q);
  const importSheet = async (f: File | undefined) => { if (!f) return; try { const sp = spritesFromSvg(await f.text(), f.name.replace(/\.[^.]+$/, "")); if (!sp.length) throw new Error("no shapes"); addRefs(sp.map((own) => ({ own })), "Import sprites"); } catch (e) { S().say("Could not read the sprites: " + (e as Error).message); } };
  const addOwn = () => { const sp = ownSprite(S().doc.scene, partId, `${sc.nodes[partId]?.name} drawing ${list.filter((q) => "own" in q && q.own.local).length + 1}`); if (!sp) { S().say("This part has no shapes to save"); return; } addRefs([{ own: sp }], "Add drawing as sprite"); };
  const remove = () => { if (v <= 0) return; edit((q) => ({ ...q, list: q.list.filter((_, i) => i !== v - 1) }), "Remove sprite", Math.min(v, list.length - 1)); };
  const opt = (p: Partial<SpriteSet>, lbl: string) => edit((q) => ({ ...q, ...p }), lbl);
  return <div className="spr-card">
    <div className="prop spr-fliprow" title="Mirror the hand / foot left <-> right about its joint - its drawing, its sprites and its own view drawings (◆ keys it: a shoe pointing the wrong way in one shot)">
      <span>Flip</span><button className={"mini spr-flipbtn" + (flipped ? " on" : "")} onClick={() => S().setScene(setRig(S().doc.scene, id, (r) => ({ ...r, flip: { ...(r.flip ?? {}), [partId]: flipped ? 0 : 1 } })), flipped ? "Unflip " + (sc.nodes[partId]?.name ?? "") : "Flip " + (sc.nodes[partId]?.name ?? ""))}>⇋ {flipped ? "Flipped" : "Normal"}</button>
      {keyBtn?.(id, "rig.x." + partId, `${sc.nodes[partId]?.name} flip`)}
    </div>
    <SpriteSlider id={id} rig={rig} partId={partId} short keyBtn={keyBtn} />
    {list.length > 1 ? <label className="prop chk spr-morph" title="On: between two drawings the hand / foot morphs, and keys blend. Off: it switches from drawing to drawing"><input type="checkbox" checked={!!set?.morph} onChange={(e) => edit((q) => ({ ...q, morph: e.target.checked || undefined }), e.target.checked ? "Sprite morph on" : "Sprite morph off")} /><span>Morph in between</span></label> : null}
    {list.length ? <div className="spr-grid">{[null, ...list].map((r, i) => <Thumb key={i} n={i} sp={r ? spriteOf(r) : null} name={r && "sheet" in r ? r.sheet : undefined} on={i === v} onClick={() => setIdx(id, partId, i)} />)}</div>
      : <p className="dim spr-hint">{role === "hand" ? "Give this hand the hand library (54 hands) or your own sprites: the slider then switches it like Cartoon Animator's sprite switch." : "No sprites yet: import an SVG sheet (one group = one sprite), or draw / reshape it (Views studio, Edit points) and add the drawing as a sprite."}</p>}
    <div className="ced-btns spr-btns">
      {role === "hand" && !hasLib ? <button className="mini spr-lib" onClick={() => addRefs(handLibrary().map((_, i) => ({ lib: "hands" as const, i })), "Hand library")} title="The 54 hands of the hand sheet">✋ Hand library (54)</button> : null}
      <button className="mini spr-import" onClick={() => file.current?.click()} title="An SVG sprite sheet: each top-level group is one sprite, read row by row">⤓ Import sheet (SVG)…</button>
      <input ref={file} type="file" accept=".svg,image/svg+xml" style={{ display: "none" }} onChange={(e) => { void importSheet(e.target.files?.[0]); e.target.value = ""; }} />
      <button className="mini spr-own" onClick={addOwn} title="Save the part's drawing as it is now as a sprite (draw / reshape it first, e.g. in the Views studio)">＋ Add current drawing</button>
      {v > 0 ? <button className="mini spr-del" onClick={remove} title="Remove the shown sprite from the list">✕ Remove {v}</button> : null}
    </div>
    {list.some((q) => !("own" in q && q.own.local)) ? <div className="spr-fit">
      <label className="prop slider"><span>Turn</span><input type="range" className="spr-rot" min={-180} max={180} step={1} value={set?.rot ?? 0} onChange={(e) => opt({ rot: +e.target.value }, "Sprite turn")} /><code>{set?.rot ?? 0}°</code></label>
      <label className="prop slider"><span>Size</span><input type="range" className="spr-size" min={0.3} max={2.5} step={0.01} value={set?.size ?? 1} onChange={(e) => opt({ size: +e.target.value }, "Sprite size")} /><code>{Math.round((set?.size ?? 1) * 100)}%</code></label>
    </div> : null}
  </div>;
}
