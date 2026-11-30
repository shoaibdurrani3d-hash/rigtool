// Card / board / meter editor (Properties, for a selected card): kind gallery, texts, items (checked, note, value, portrait object),
// meter values over time, size, colours and fonts, and timing (in / out / one-by-one stagger / emphasis).
import { CARD_KINDS, cardOf, setCard, switchKind, type CardItem, type CardKind, type CardSpec, type CardTheme, type MeterSpec } from "../core/cards";
import { FONTS } from "../core/fonts";
import { TM_EM, TM_IN, TM_OUT } from "../core/textmotion";
import type { Id } from "../core/types";
import { useApp } from "./store";
import { cardTool_ } from "./textMotionTool";
import { SFX } from "../core/sfx";
import { preview } from "./audioPlayer";

const S = () => useApp.getState();
function N({ label, value, min, max, step = 1, on, cls }: { label: string; value: number; min?: number; max?: number; step?: number; on: (v: number) => void; cls?: string }) {
  return <label className="prop"><span>{label}</span><input type="number" className={cls} min={min} max={max} step={step} value={Math.round(value * 100) / 100} onChange={(e) => { const v = parseFloat(e.target.value); if (Number.isFinite(v)) on(Math.min(max ?? Infinity, Math.max(min ?? -Infinity, v))); }} /></label>;
}
function C({ label, value, on }: { label: string; value: string; on: (v: string) => void }) { return <label className="prop"><span>{label}</span><input type="color" value={value.slice(0, 7)} onChange={(e) => on(e.target.value)} /></label>; }
const HAS_ITEMS: CardKind[] = ["checklist", "cta", "points", "poll", "cork", "stats", "chain", "comment"];
export function CardEditor({ id }: { id: Id }) {
  const sc = useApp((s) => s.doc.scene), spec = cardOf(sc.nodes[id]); if (!spec) return null;
  const put = (p: Partial<CardSpec>, label: string) => S().setScene(setCard(S().doc.scene, id, p), "Card: " + label, "card:" + id + label);
  const th = (p: Partial<CardTheme>, label: string) => put({ theme: { ...spec.theme, ...p } }, label), me = (p: Partial<MeterSpec>, label: string) => put({ meter: { ...spec.meter, ...p } }, label);
  const item = (i: number, p: Partial<CardItem>, label: string) => put({ items: spec.items.map((q, k) => (k === i ? { ...q, ...p } : q)) }, label);
  const k = spec.kind, objs = sc.root.filter((r) => r !== id && !cardOf(sc.nodes[r])).map((r) => sc.nodes[r]).filter(Boolean);
  const metered = k === "meter" || k === "objective", m0 = spec.meter.values[0] ?? { f: 0, v: 0 }, m1 = spec.meter.values[spec.meter.values.length - 1] ?? { f: 24, v: 1 };
  const kindBtn = (v: CardKind) => { cardTool_.kind = v; const next = switchKind(spec, v); S().setScene(setCard(S().doc.scene, id, next), "Card kind: " + v); const g = S().doc.scene.nodes[id]; S().setScene({ ...S().doc.scene, nodes: { ...S().doc.scene.nodes, [id]: { ...g, name: CARD_KINDS.find((q) => q.v === v)?.label ?? g.name } } }, "Card name", null, true); };
  return <div className="card-editor">
    <h5>▦ Card / board</h5>
    {(["Cards", "Boards", "Bars", "Shapes"] as const).map((grp) => <div key={grp}><h6>{grp}</h6><div className="card-kinds">{CARD_KINDS.filter((q) => q.group === grp).map((q) => <button key={q.v} data-kind={q.v} className={k === q.v ? "on" : ""} onClick={() => kindBtn(q.v)}>{q.label}</button>)}</div></div>)}
    <h6>Text</h6>
    {k !== "bubble" && k !== "thought" && k !== "burst" && k !== "torn" && k !== "brush" && k !== "ribbon" && k !== "frame" && k !== "quote" ? <label className="prop"><span>{k === "chapter" ? "Chapter" : k === "datestamp" ? "Stamp" : k === "meter" ? "Label" : "Title"}</span><input className="card-title" value={spec.title} onChange={(e) => put({ title: e.target.value }, "title")} /></label> : null}
    {["parchment", "checklist", "comment", "chapter", "quote", "datestamp", "ribbon", "bubble", "thought", "burst", "torn", "brush", "badge", "frame"].includes(k) ? <textarea className="card-body" rows={2} value={spec.body} onChange={(e) => put({ body: e.target.value }, "body")} /> : null}
    {["parchment", "comment", "chapter", "quote"].includes(k) ? <label className="prop"><span>{k === "parchment" ? "Signature" : k === "quote" ? "Author" : "Small note"}</span><input className="card-note" value={spec.note} onChange={(e) => put({ note: e.target.value }, "note")} /></label> : null}
    {HAS_ITEMS.includes(k) ? <>
      <h6>{k === "comment" ? "Likes" : "Items"}</h6>
      {spec.items.map((it, i) => <div key={i} className="card-item" data-i={i}>
        <input className="ci-text" value={it.text} onChange={(e) => item(i, { text: e.target.value }, "item")} />
        {k === "checklist" || k === "cta" ? <label title="Ticked"><input type="checkbox" className="ci-check" checked={!!it.checked} onChange={(e) => item(i, { checked: e.target.checked }, "tick")} />✓</label> : null}
        {k === "cork" || k === "chain" ? <input className="ci-note" placeholder={k === "chain" ? "arrow label" : "small note"} value={it.note ?? ""} onChange={(e) => item(i, { note: e.target.value }, "item note")} /> : null}
        {k === "stats" || k === "poll" ? <input type="number" className="ci-value" title={k === "poll" ? "Vote % (empty = no bar)" : "Value %"} min={0} max={100} value={it.value === undefined ? "" : Math.round(it.value * 100)} onChange={(e) => item(i, { value: e.target.value === "" ? undefined : Math.max(0, Math.min(100, +e.target.value)) / 100 }, "value")} /> : null}
        {k === "poll" || k === "chain" ? <select className="ci-art" title="Portrait: any object of the scene (or ?)" value={it.art ?? ""} onChange={(e) => item(i, { art: e.target.value || null }, "portrait")}><option value="">?</option>{objs.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}</select> : null}
        {k !== "comment" ? <button className="mini" onClick={() => put({ items: spec.items.filter((_, q) => q !== i) }, "remove item")}>×</button> : null}
      </div>)}
      {k !== "comment" ? <button className="mini card-add-item" onClick={() => put({ items: [...spec.items, { text: "New", ...(k === "checklist" || k === "cta" ? { checked: true } : {}), ...(k === "stats" ? { value: 0.5 } : {}) }] }, "add item")}>+ item</button> : null}
    </> : null}
    {metered || k === "stats" ? <>
      <h6>Meter</h6>
      {metered ? <><div className="row"><N label="Starts at %" cls="mt-v0" value={m0.v * 100} min={0} max={100} on={(v) => me({ values: [{ ...m0, v: v / 100 }, ...spec.meter.values.slice(1)] }, "start")} /><N label="Ends at %" cls="mt-v1" value={m1.v * 100} min={0} max={100} on={(v) => me({ values: [...spec.meter.values.slice(0, -1), { ...m1, v: v / 100 }] }, "end")} /></div>
        <N label="Fill over (frames)" value={m1.f - m0.f} min={1} max={2000} on={(v) => me({ values: [m0, ...spec.meter.values.slice(1, -1), { ...m1, f: m0.f + v }] }, "fill time")} />
        <button className="mini mt-key" title="Add a value at the playhead (the bar goes there next)" onClick={() => { const f = S().frame - spec.anim.at - 4, v = m1.v; me({ values: [...spec.meter.values.filter((q) => q.f !== f), { f, v }].sort((a, b) => a.f - b.f) }, "key"); }}>◆ Key the value at the playhead</button>
        {spec.meter.values.length > 2 ? <p className="dim">{spec.meter.values.map((q) => `${Math.round(q.v * 100)}% @ ${q.f + spec.anim.at + 4}`).join(" → ")}</p> : null}</> : null}
      <C label="Low colour" value={spec.meter.low} on={(v) => me({ low: v }, "low colour")} /><C label="High colour" value={spec.meter.high} on={(v) => me({ high: v }, "high colour")} /><C label="Track" value={spec.meter.track} on={(v) => me({ track: v }, "track")} />
      <label className="prop"><span>Number</span><select className="mt-fmt" value={spec.meter.fmt} onChange={(e) => me({ fmt: e.target.value as MeterSpec["fmt"] }, "number")}><option value="none">none</option><option value="%">percent</option><option value="value">x / max</option></select></label>
      {spec.meter.fmt === "value" ? <N label="Max" value={spec.meter.max} min={1} max={100000} on={(v) => me({ max: v }, "max")} /> : null}
      <N label="Segments" value={spec.meter.segments} min={0} max={40} on={(v) => me({ segments: v }, "segments")} />
    </> : null}
    <h6>Look</h6>
    <div className="row"><N label="Width" value={spec.w} min={60} max={4000} on={(v) => put({ w: v }, "width")} /><N label="Height" value={spec.h} min={40} max={4000} on={(v) => put({ h: v }, "height")} /></div>
    <C label="Paper" value={spec.theme.paper} on={(v) => th({ paper: v }, "paper")} /><C label="Ink" value={spec.theme.ink} on={(v) => th({ ink: v }, "ink")} /><C label="Accent" value={spec.theme.accent} on={(v) => th({ accent: v }, "accent")} />
    <label className="prop chk"><input type="checkbox" checked={!!spec.theme.border} onChange={(e) => th({ border: e.target.checked ? "#b08a4a" : null, borderW: 3 }, "border")} /><span>Border</span></label>
    {spec.theme.border ? <><C label="Border colour" value={spec.theme.border} on={(v) => th({ border: v }, "border colour")} /><N label="Border width" value={spec.theme.borderW} min={0} max={60} on={(v) => th({ borderW: v }, "border width")} /></> : null}
    <N label="Corner" value={spec.theme.corner} min={0} max={200} on={(v) => th({ corner: v }, "corner")} />
    <label className="prop chk"><input type="checkbox" checked={spec.theme.shadow} onChange={(e) => th({ shadow: e.target.checked }, "shadow")} /><span>Shadow</span></label>
    <label className="prop"><span>Title font</span><select value={spec.theme.titleFont} onChange={(e) => th({ titleFont: e.target.value }, "title font")}>{FONTS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}</select></label>
    <label className="prop"><span>Text font</span><select value={spec.theme.bodyFont} onChange={(e) => th({ bodyFont: e.target.value }, "text font")}>{FONTS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}</select></label>
    <h6>Sound</h6>
    {(["sfx", "items"] as const).filter((q) => q === "sfx" || HAS_ITEMS.includes(k)).map((q) => <div key={q} className="row"><label className="prop"><span>{q === "sfx" ? "When it comes in" : "For each item"}</span><select className={"card-sfx-" + q} value={spec.sound?.[q] ?? ""} onChange={(e) => put({ sound: { sfx: null, items: null, vol: 0.7, ...(spec.sound ?? {}), [q]: e.target.value || null } }, "sound")}><option value="">no sound</option>{SFX.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select></label>
      {spec.sound?.[q] ? <button className="mini" title="Listen" onClick={() => preview(S().doc.scene, "sfx:" + spec.sound![q])}>▶</button> : null}</div>)}
    {spec.sound ? <N label="Sound volume %" value={spec.sound.vol * 100} min={0} max={300} on={(v) => put({ sound: { ...spec.sound!, vol: v / 100 } }, "sound volume")} /> : null}
    <h6>Animation</h6>
    <label className="prop"><span>Comes in</span><select className="card-in" value={spec.anim.inP} onChange={(e) => put({ anim: { ...spec.anim, inP: e.target.value } }, "in")}>{Object.entries(TM_IN).filter(([q]) => !["type", "scramble", "count"].includes(q)).map(([q, v]) => <option key={q} value={q}>{v.label}</option>)}</select></label>
    <div className="row"><N label="Starts at frame" cls="card-at" value={spec.anim.at} min={0} max={100000} on={(v) => put({ anim: { ...spec.anim, at: v } }, "start")} /><button className="mini" onClick={() => put({ anim: { ...spec.anim, at: S().frame } }, "start")}>⌖ playhead</button></div>
    <N label="In length" value={spec.anim.inDur} min={0} max={600} on={(v) => put({ anim: { ...spec.anim, inDur: v } }, "in length")} />
    <N label="One by one every (frames)" cls="card-stagger" value={spec.anim.stagger} min={0} max={240} on={(v) => put({ anim: { ...spec.anim, stagger: v } }, "stagger")} />
    <label className="prop"><span>While on</span><select value={spec.anim.emP} onChange={(e) => put({ anim: { ...spec.anim, emP: e.target.value } }, "emphasis")}>{Object.entries(TM_EM).map(([q, v]) => <option key={q} value={q}>{v.label}</option>)}</select></label>
    <label className="prop"><span>Goes out</span><select className="card-out" value={spec.anim.outP} onChange={(e) => put({ anim: { ...spec.anim, outP: e.target.value } }, "out")}>{Object.entries(TM_OUT).map(([q, v]) => <option key={q} value={q}>{v.label}</option>)}</select></label>
    {spec.anim.outP !== "stay" ? <N label="Hold (frames)" cls="card-hold" value={spec.anim.hold} min={0} max={100000} on={(v) => put({ anim: { ...spec.anim, hold: v } }, "hold")} /> : null}
  </div>;
}
