// Captions editor (Properties, for the Captions group): the words (pasted script with [emotion] tags and *emphasis*, or an SRT / VTT file),
// lined up to a voice clip or spaced from the playhead; style (karaoke / punch / subtitle), look; click words to pick them out or tag an
// emotion; names that bring name cards; emotion effects (sound, shake, flash).
import { useState } from "react";
import { EMOS, captionsOf, emphOf, pages, parseScript, parseSubtitles, setCaptions, spaceEvenly, speechRegions, spread, type CaptionSpec, type CWord, type Emo } from "../core/captions";
import { audioOf } from "../core/audio";
import { FONTS } from "../core/fonts";
import { decodeAsset } from "../render/audioDecode";
import type { Id } from "../core/types";
import { useApp } from "./store";

const S = () => useApp.getState();
export function CaptionEditor({ id }: { id: Id }) {
  const sc = useApp((s) => s.doc.scene), spec = captionsOf(sc.nodes[id]), [brush, setBrush] = useState<"emph" | Emo | "clear">("emph"), [busy, setBusy] = useState("");
  if (!spec) return null;
  const fps = sc.anim?.fps ?? 24, put = (p: Partial<CaptionSpec>, label: string, key?: string) => S().setScene(setCaptions(S().doc.scene, p).scene, "Captions: " + label, key ? "cap:" + key : null);
  const voices = audioOf(sc).clips.filter((c) => c.kind === "file");
  const lineUp = async (words: CWord[]) => {      // to the chosen voice clip (where speech is) or evenly from the playhead
    const v = voices.find((c) => c.id === spec.voice);
    if (v && v.asset) { const a = audioOf(S().doc.scene).assets?.[v.asset]; setBusy("Listening for speech…"); const pcm = a ? await decodeAsset(v.asset, a.data) : null; setBusy("");
      if (pcm) { const off = v.at / fps - v.trim, R = speechRegions(pcm.ch[0], pcm.sr).filter((r) => r.e > v.trim && (v.len === undefined || r.s < v.trim + v.len)).map((r) => ({ s: Math.max(r.s, v.trim) + off, e: r.e + off }));
        if (R.length) { spread(words, R); return words; } } }
    return spaceEvenly(words, S().frame / fps);
  };
  const fromScript = async () => { const w = parseScript(spec.script); if (!w.length) { S().say("Paste the script first"); return; } put({ words: await lineUp(w) }, "words from the script"); };
  const fromFile = (f?: File) => { if (!f) return; const r = new FileReader(); r.onload = () => { const w = parseSubtitles(String(r.result)); if (!w.length) { S().say("No subtitle lines found in that file"); return; } put({ words: w, script: w.map((q) => q.w).join(" ") }, "words from " + f.name); }; r.readAsText(f); };
  const hit = (i: number) => { const ws = spec.words.map((w) => ({ ...w })), w = ws[i];
    if (brush === "emph") w.emph = !emphOf(spec, i); else if (brush === "clear") { delete w.emo; delete w.emph; } else w.emo = w.emo === brush ? undefined : brush;
    put({ words: ws }, "word"); };
  const dur = spec.words.length ? spec.words[spec.words.length - 1].t1 - spec.words[0].t0 : 0;
  return <div className="cap-editor">
    <h5>CC Captions</h5>
    <h6>Words</h6>
    <textarea className="cap-script" rows={4} placeholder={"Paste the script. [angry] tags an emotion until the end of the sentence, *word* is always picked out.\nExample: Zeus had [angry] one rule. Gods can't fight *gods*!"} value={spec.script} onChange={(e) => put({ script: e.target.value }, "script", "script")} />
    <label className="prop"><span>Line up to</span><select className="cap-voice" value={spec.voice ?? ""} onChange={(e) => put({ voice: e.target.value || null }, "voice")}><option value="">nothing (from the playhead)</option>{voices.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
    <div className="row"><button className="primary cap-make" onClick={() => void fromScript()}>Make captions from the script</button>
      <label className="mini cap-srt" title="Import subtitles with their times">⤓ SRT / VTT<input type="file" accept=".srt,.vtt,text/vtt" style={{ display: "none" }} onChange={(e) => fromFile(e.target.files?.[0])} /></label></div>
    {spec.words.length ? <button className="mini cap-reline" onClick={() => void lineUp(spec.words.map((w) => ({ ...w }))).then((w) => put({ words: w }, "line up again"))}>⟳ Line up again</button> : null}
    {busy ? <p className="dim">{busy}</p> : null}
    <p className="dim cap-info">{spec.words.length} words · {pages(spec).length} captions · {dur.toFixed(1)} s{spec.words.length ? ` · from ${(spec.words[0].t0).toFixed(2)} s` : ""}</p>
    <h6>Style</h6>
    <div className="row seg cap-style">{(["karaoke", "punch", "subtitle"] as const).map((q) => <button key={q} data-v={q} className={spec.style === q ? "on" : ""} onClick={() => put({ style: q, maxWords: q === "punch" ? 2 : 6 }, "style")}>{q === "karaoke" ? "Karaoke" : q === "punch" ? "Punch (1-3 words)" : "Subtitle"}</button>)}</div>
    <label className="prop"><span>Words per caption</span><input type="number" className="cap-max" min={1} max={14} value={spec.maxWords} onChange={(e) => put({ maxWords: Math.max(1, Math.min(14, +e.target.value || 1)) }, "words per caption", "max")} /></label>
    <div className="row seg cap-pos">{(["top", "middle", "bottom"] as const).map((q) => <button key={q} className={spec.pos === q ? "on" : ""} onClick={() => put({ pos: q }, "position")}>{q}</button>)}</div>
    <label className="prop"><span>Font</span><select value={spec.font} onChange={(e) => put({ font: e.target.value }, "font")}>{FONTS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}</select></label>
    <label className="prop"><span>Size</span><input type="number" min={12} max={300} value={spec.size} onChange={(e) => put({ size: Math.max(12, +e.target.value || 12) }, "size", "size")} /></label>
    <div className="row cap-colors"><label title="Text">A <input type="color" value={spec.color} onChange={(e) => put({ color: e.target.value }, "colour", "c1")} /></label><label title="Karaoke: the word being said">said <input type="color" className="cap-hi" value={spec.hi} onChange={(e) => put({ hi: e.target.value }, "highlight", "c2")} /></label><label title="Picked-out words">picked <input type="color" value={spec.accent} onChange={(e) => put({ accent: e.target.value }, "accent", "c3")} /></label></div>
    <label className="prop chk"><input type="checkbox" checked={spec.plate} onChange={(e) => put({ plate: e.target.checked }, "box")} /><span>Dark box behind</span></label>
    <label className="prop chk"><input type="checkbox" checked={spec.outline} onChange={(e) => put({ outline: e.target.checked }, "outline")} /><span>Outline</span></label>
    <h6>Pick out words / emotions</h6>
    <label className="prop chk"><input type="checkbox" className="cap-autonames" checked={spec.autoNames} onChange={(e) => put({ autoNames: e.target.checked }, "auto names")} /><span>Names (capital words)</span></label>
    <label className="prop chk"><input type="checkbox" checked={spec.autoNumbers} onChange={(e) => put({ autoNumbers: e.target.checked }, "auto numbers")} /><span>Numbers and dates</span></label>
    <label className="prop"><span>Click words to</span><select className="cap-brush" value={brush} onChange={(e) => setBrush(e.target.value as typeof brush)}><option value="emph">pick out / not</option>{EMOS.map((q) => <option key={q.v} value={q.v}>tag: {q.label}</option>)}<option value="clear">clear</option></select></label>
    <div className="cap-words">{spec.words.slice(0, 600).map((w, i) => { const E = EMOS.find((q) => q.v === w.emo); return <button key={i} className={"cap-w" + (emphOf(spec, i) ? " emph" : "")} data-i={i} title={`${w.t0.toFixed(2)} s${w.emo ? " · " + w.emo : ""}`} style={E ? { borderColor: E.color, boxShadow: `inset 0 -3px 0 ${E.color}` } : undefined} onClick={() => hit(i)}>{w.w}</button>; })}{spec.words.length > 600 ? <span className="dim">… {spec.words.length - 600} more</span> : null}</div>
    <h6>Names (name cards)</h6>
    {spec.names.map((n, i) => <div key={i} className="row cap-name"><input className="cn-name" placeholder="Name" value={n.name} onChange={(e) => put({ names: spec.names.map((q, k) => (k === i ? { ...q, name: e.target.value } : q)) }, "name", "n" + i)} /><input className="cn-title" placeholder="who they are" value={n.title} onChange={(e) => put({ names: spec.names.map((q, k) => (k === i ? { ...q, title: e.target.value } : q)) }, "name title", "t" + i)} /><button className="mini" onClick={() => put({ names: spec.names.filter((_, k) => k !== i) }, "remove name")}>×</button></div>)}
    <button className="mini cap-add-name" onClick={() => put({ names: [...spec.names, { name: "", title: "" }] }, "add name")}>+ name</button>
    <p className="dim">When a name is said, its card slides in (lower left) with a swoosh.</p>
    <h6>Emotion effects</h6>
    <div className="row"><label className="prop chk"><input type="checkbox" checked={spec.fx.sound} onChange={(e) => put({ fx: { ...spec.fx, sound: e.target.checked } }, "emotion sounds")} /><span>Sound</span></label><label className="prop chk"><input type="checkbox" checked={spec.fx.shake} onChange={(e) => put({ fx: { ...spec.fx, shake: e.target.checked } }, "shake")} /><span>Shake</span></label><label className="prop chk"><input type="checkbox" checked={spec.fx.flash} onChange={(e) => put({ fx: { ...spec.fx, flash: e.target.checked } }, "flash")} /><span>Flash</span></label></div>
    <label className="prop"><span>Strength</span><input type="number" min={0} max={3} step={0.1} value={spec.fx.strength} onChange={(e) => put({ fx: { ...spec.fx, strength: Math.max(0, +e.target.value) } }, "strength", "str")} /></label>
  </div>;
}
