// F5: the 👄 Lips window (Animate; Cartoon Animator's Voice Clip / Lips tracks + Create Script): the character's voice (a clip on the Audio
// voice track, or 📂 Import a voice file) = its Voice row; 🗣 Lip-sync from the voice writes the Lips keys from the sound, 👄 Lips from
// text from typed words; the mouth shapes (None + the 12 lip-sync drawings, with the mouth's own pictures) key the Lips row at the
// playhead; ◀ ▶ step through the keys, ✕ Delete key, Clear the voice's lips. Double-click the Lips row on the timeline = this window there.
import { useState } from "react";
import type { Id } from "../core/types";
import { useApp } from "./store";
import { audioEvents, audioOf, durationOf, mixEvents, newClipId, sfxPCM, type AudioClip } from "../core/audio";
import { decodeAsset, decoded } from "../render/audioDecode";
import { visemesFromAudio } from "../core/face";
import { fxOf, featureLayer } from "../core/faceSetup";
import { clearLips, keyLip, linkVoice, lipAt, lipIndex, lipKeyAt, lipKeys, lipStrength, LIP_HINT, LIP_STR_MAX, LIPS, lipsFromNames, removeLip, setLipStrength, setLipStrengths, strengthsFromLoudness, textToVisemes, voiceOf } from "../core/lips";
import { thumbOf } from "./layerManager";
import { faceChar } from "./faceKeys";
import { VoiceMakers } from "./voiceTools";      // F9: 🎙 Record voice + 🗣 Text to speech

const S = () => useApp.getState();
// (then the playhead's pose again: the mouth shows the Lips key just made)
const edit = (f: (s: import("../core/types").Scene) => import("../core/types").Scene, label: string) => { const s0 = S().doc.scene, s1 = f(s0); if (s1 !== s0) { S().setScene(s1, label); S().setFrame(S().frame); } };
// the samples of one voice clip (mono, 16 kHz) and its start / length in frames
async function clipSamples(c: AudioClip): Promise<{ L: Float32Array; sr: number; at: number; frames: number } | null> {
  const s0 = S().doc.scene, A = audioOf(s0), fps = s0.anim?.fps ?? 24;
  if (c.kind === "file" && c.asset && A.assets?.[c.asset]) await decodeAsset(c.asset, A.assets[c.asset].data);
  const pcm = c.kind === "file" ? (c.asset ? decoded(c.asset) : null) : sfxPCM("sfx:" + c.sfx); if (!pcm) return null;
  const len = Math.max(0.05, Math.min(durationOf(pcm) - c.trim, c.len ?? Infinity)), ev = audioEvents({ ...s0, audio: { ...A, mute: {}, clips: [{ ...c, mute: false }] } }).filter((e) => e.clip === c.id);
  const sr = 16000, [L] = mixEvents(ev, (k) => (k.startsWith("file:") ? decoded(k.slice(5)) : sfxPCM(k)), c.at / fps, len, sr);
  return { L, sr, at: c.at, frames: Math.ceil(len * fps) };
}
export async function lipSyncVoice(charId: Id, clipId: string): Promise<boolean> {
  const c = audioOf(S().doc.scene).clips.find((q) => q.id === clipId); if (!c) return false;
  const v = await clipSamples(c); if (!v) { S().say("The voice clip could not be read"); return false; }
  const names = visemesFromAudio(v.L, v.sr, S().doc.scene.anim?.fps ?? 24).slice(0, v.frames);
  edit((s) => linkVoice(lipsFromNames(s, charId, names, v.at), charId, { clip: c.id, at: c.at, len: names.length }), "Lip-sync from the voice: " + c.name);
  S().say(`🗣 Lips keyed from "${c.name}": frames ${v.at} - ${v.at + names.length} (fix single shapes on the 👄 Lips row)`); return true;
}

export function LipsPanel() {
  const sc = useApp((s) => s.doc.scene), f = useApp((s) => s.frame), charId = faceChar(sc), [text, setText] = useState("Hello! How are you today?"), [speed, setSpeed] = useState(3), [busy, setBusy] = useState(false);
  if (!charId) return <div className="fk"><p className="dim">Select a character whose head is made of your own layers (▶ Examples › 18 / 19).</p></div>;
  const fx = fxOf(sc, charId); if (!fx) return <div className="fk"><p className="ced-p">The face has no expressions yet: Character › Face › 🙂 Facial Animation Setup (one click).</p></div>;
  const voices = audioOf(sc).clips.filter((c) => c.track === "voice"), link = voiceOf(sc, charId), cur = lipAt(sc, charId, f), keys = lipKeys(sc, charId), atKey = keys.some((k) => k.f === f);
  const mouth = featureLayer(sc, charId, "mouth"), mn = mouth ? sc.nodes[mouth.id] : undefined, el = (nm: string) => (mn?.kind === "group" ? mn.children.find((c) => sc.nodes[c]?.name === nm) : undefined);
  const importVoice = (file?: File) => { if (!file) return; const r = new FileReader(); r.onload = () => { const s0 = S().doc.scene, A0 = audioOf(s0), aid = "a" + Date.now().toString(36), data = String(r.result);
    const c: AudioClip = { id: newClipId(), name: file.name.replace(/\.[^.]+$/, ""), kind: "file", asset: aid, track: "voice", at: S().frame, vol: 1, fadeIn: 0, fadeOut: 0, trim: 0 };
    S().setScene(linkVoice({ ...s0, audio: { ...A0, assets: { ...(A0.assets ?? {}), [aid]: { name: file.name, data } }, clips: [...A0.clips, c] } }, charId, { clip: c.id, at: c.at, len: 0 }), "Import voice"); void decodeAsset(aid, data); }; r.readAsDataURL(file); };
  const go = (k: number) => { const fs = keys.map((q) => q.f).sort((a, b) => a - b), t = k < 0 ? [...fs].reverse().find((q) => q < f) : fs.find((q) => q > f); if (t !== undefined) S().setFrame(t); };
  return <div className="fk lips" data-lips-char={charId}>
    <div className="fk-frame dim">Lips key at frame <b>{f}</b>: <b className="lips-cur">{LIPS[cur]}</b> {atKey ? "(a key here)" : "(held)"}</div>
    <div className="fp-h">🗣 Voice</div>
    <label className="h3-q"><span>Voice clip</span><select data-lips="voice" value={link?.clip ?? ""} onChange={(e) => { const c = voices.find((q) => q.id === e.target.value); edit((s) => linkVoice(s, charId, c ? { clip: c.id, at: c.at, len: link?.clip === c.id ? link.len : 0 } : null), c ? "Voice: " + c.name : "No voice"); }}>
      <option value="">— none —</option>{voices.map((c) => <option key={c.id} value={c.id}>{c.name} (frame {c.at})</option>)}</select></label>
    <div className="row wrap"><label className="mini lips-imp">📂 Import voice…<input type="file" accept="audio/*" data-lips="import" style={{ display: "none" }} onChange={(e) => { importVoice(e.target.files?.[0]); e.target.value = ""; }} /></label>
      <button className="mini" data-lipsb="sync" disabled={!link || busy} title="The voice's sounds pick the mouth shapes (keys on the Lips row; the keys there before in its range are replaced)" onClick={async () => { setBusy(true); try { await lipSyncVoice(charId, link!.clip); } finally { setBusy(false); } }}>🗣 Lip-sync from the voice</button></div>
    <VoiceMakers charId={charId} />
    <div className="fp-h">✍ Lips from text</div>
    <textarea className="lips-text" data-lips="text" rows={2} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />
    <label className="h3-q"><span>Frames per sound</span><input type="range" min={1} max={8} value={speed} data-lips="speed" onChange={(e) => setSpeed(+e.target.value)} /><b>{speed}</b></label>
    <button className="mini" data-lipsb="text" onClick={() => { const names = textToVisemes(text, speed); edit((s) => lipsFromNames(s, charId, names, f), "Lips from text"); S().say(`👄 ${names.length} frames of lips from frame ${f}`); }}>👄 Lips from text (from the playhead)</button>
    <div className="fp-h">👄 Mouth shapes <span className="dim">click = a key at the playhead</span></div>
    <div className="lips-grid">{LIPS.map((nm, i) => { const c = el(nm); return <button key={nm} data-lip={nm} className={"lips-btn" + (i === cur ? " on" : "")} title={LIP_HINT[nm]} onClick={() => edit((s) => keyLip(s, charId, f, i, atKey ? lipStrength(Number(keys.find((q) => q.f === f)!.v)) : 100), "Lips: " + nm)}>
      {c ? <img alt="" src={thumbOf(sc, c)} /> : <span className="lips-none">{i ? "👄" : "—"}</span>}<i>{nm === "CDGKNRSTXYZ" ? "CDGK…" : nm}</i></button>; })}</div>
    <LipStrength charId={charId} />
    <div className="row wrap"><button className="mini" data-lipsb="prev" onClick={() => go(-1)}>◀ key</button><button className="mini" data-lipsb="next" onClick={() => go(1)}>key ▶</button>
      <button className="mini" data-lipsb="del" disabled={!atKey} onClick={() => edit((s) => removeLip(s, charId, f), "Lips: delete key")}>✕ Delete key</button>
      <button className="mini" data-lipsb="clear" disabled={!link?.len} title="Every Lips key in the voice clip's range" onClick={() => edit((s) => clearLips(s, charId, link!.at, link!.at + link!.len), "Lips: clear the voice's lips")}>Clear the voice's lips</button></div>
    <p className="dim">{fx.mode.mouth === "sprite" ? "Sprite Mode: each shape is the mouth's own drawing (name the mouth's drawings like the shapes: AEI, O, BMP...)." : "Smooth Mode: each shape is made from the mouth's smooth expressions (Open, Wide, Pucker...)."} Double-click the 👄 Lips row on the timeline to come here at that frame.</p>
  </div>;
}

// F10: the strength of the Lips key that shows at the playhead (0-200 %: a soft "mm" ... a wide shout on the same shape), all the voice's
// keys at once, or from the voice's loudness (loud syllables open wider). One undo step per change (a slider drag = one step).
let dragBase: import("../core/types").Scene | null = null;
function LipStrength({ charId }: { charId: Id }) {
  const sc = useApp((s) => s.doc.scene), f = useApp((s) => s.frame), k = lipKeyAt(sc, charId, f), i = k ? lipIndex(Number(k.v)) : 0, pct = k ? lipStrength(Number(k.v)) : 100, link = voiceOf(sc, charId), [busy, setBusy] = useState(false);
  const set = (v: number, live = false) => { if (!k || !i) return; const base = live ? (dragBase ??= S().doc.scene) : S().doc.scene, s1 = setLipStrength(base, charId, k.f, v);
    if (live) { S().preview(s1); S().setFrame(S().frame); } else { S().setScene(s1, `Lips: strength ${v} %`); S().setFrame(S().frame); } };
  const end = () => { if (!dragBase) return; const b = dragBase; dragBase = null; S().commitFrom(b, `Lips: strength ${pct} %`); S().setFrame(S().frame); };
  const loud = async () => { if (!link) return; const c = audioOf(S().doc.scene).clips.find((q) => q.id === link.clip); if (!c) return; setBusy(true);
    try { const v = await clipSamples(c); if (!v) { S().say("The voice clip could not be read"); return; } const fps = S().doc.scene.anim?.fps ?? 24, per = v.sr / fps, rms: number[] = [];
      for (let q = 0; q < v.frames; q++) { let e = 0; const a = Math.floor(q * per), b = Math.min(v.L.length, Math.floor((q + 1) * per)); for (let j = a; j < b; j++) e += v.L[j] * v.L[j]; rms.push(Math.sqrt(e / Math.max(1, b - a))); }
      edit((s) => strengthsFromLoudness(s, charId, v.at, rms), "Lips: strength from the voice's loudness"); S().say("🔊 Each Lips key's strength now follows how loud the voice is there (55 - 140 %)"); }
    finally { setBusy(false); } };
  return <div className="lips-str">
    <div className="fp-h">💪 Strength <span className="dim">{k && i ? `the ${LIPS[i] === "CDGKNRSTXYZ" ? "CDGK…" : LIPS[i]} key at frame ${k.f}` : "no mouth shape here"}</span></div>
    <label className="h3-q"><span>Strength</span><input type="range" min={0} max={LIP_STR_MAX} step={5} value={pct} disabled={!k || !i} data-lips="str"
      onChange={(e) => set(+e.target.value, true)} onPointerUp={end} onKeyUp={end} onBlur={end} /><b className="lips-strv">{pct} %</b></label>
    <div className="row wrap lips-strp">{[25, 50, 75, 100, 150, 200].map((v) => <button key={v} className={"mini" + (v === pct && k && i ? " on" : "")} data-lipstr={v} disabled={!k || !i} onClick={() => set(v)}>{v}</button>)}</div>
    <div className="row wrap"><button className="mini" data-lipsb="strall" disabled={!link?.len || !k || !i} title="Every Lips key in the voice clip's range gets this strength" onClick={() => edit((s) => setLipStrengths(s, charId, link!.at, link!.at + link!.len, pct), `Lips: all the voice's keys ${pct} %`)}>All the voice's keys → {pct} %</button>
      <button className="mini" data-lipsb="strloud" disabled={!link?.len || busy} title="Each key's strength from how loud the voice is over its frames: quiet = small (55 %), loud = wide (140 %)" onClick={() => void loud()}>{busy ? "…" : "🔊 From the voice's loudness"}</button></div>
  </div>;
}
