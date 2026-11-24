// Story: script (+ your voice audio) -> a whole scene (Phase 9). Write or paste the script, pick the
// audio and a background, find the word times (local alignment, or import them), build.
import { lazy, Suspense, useMemo, useState } from "react";
import { usePreviewBuild } from "./previewBuild";
const WorldMap = lazy(() => import("./WorldMap"));
import { pickFile, pickFiles, readAsDataURL, imageSize } from "./bridge";
import { bufferOf, peaksOf } from "./audio";
import { useStore } from "./store";
import { parseScript, dialogue } from "../story/script";
import { align, applyTimings, parseTimings, timeFromText, type AlignResult } from "../story/align";
import { buildStory, type BuildReport, type StoryAssets } from "../story/build";

export const SAMPLE = `TITLE: The Lost Ticket
SIZE: 1920x1080
FPS: 30
CAST: Bob = man (kit) | Ann = woman (kit)
CAPTIONS: karaoke

SHOT wide | dolly-in
Bob (happy) [wave]: Hello there! How are you doing today?

SHOT close-up on Ann | in: dissolve 0.4
Ann (shocked): Oh, hi Bob. I lost my ticket, again.

SHOT two-shot on Bob, Ann | orbit-left | in: whip 0.3
Bob (concerned) [scratch head]: Wait, the roller coaster ticket? That is terrible news.

SHOT medium on Ann | angle: low | in: fade 0.6
Ann (sad) [crying]: Yes. Help me find it, please.
`;
const HELP = `TITLE: name   SIZE: 1920x1080 (or vertical)   FPS: 30
CAST: Bob = man (kit) | Ann = woman (legacy)      types: man, woman, oldman, child · faces: kit, legacy, none
BACKGROUND / AUDIO: chosen with the buttons (or a file name for Tooner Render)
CAPTIONS: karaoke | bold | pop | subtitle | off

SHOT <framing> [on Bob, Ann] | 3s | <move> | in: <transition> 0.4 | angle: low | side: 30
  framing: wide, medium, close-up, extreme close-up, full, two-shot, over the shoulder, establishing
  move: static, dolly in, dolly out, pan left/right, orbit left/right, crane up/down, punch in, shake, handheld
  transition: cut, dissolve, fade, wipe, whip, zoom

Bob (happy) [wave]: What Bob says.        (emotion) and [action] are optional
[Bob: walk]   (Ann: sad)   PAUSE 1.5      action / expression without words, a pause
NARRATOR: He was rich {Bob: grin} once {Bob: flat}.    voice-over (no mouth) · {Who: what} fires on the next word
  what: an expression, an action, "hold wallet", "drop wallet", an effect (Sparks, Tears…)
  {wallet: play} plays a prop's sprite sheet · {sfx: whoosh} plays a sound

PROP: wallet = wallet-open_13x1.png        a picture or sprite sheet ("13x1" in the name = 13 frames)
SFX: whoosh = whoosh.wav     MUSIC: theme.mp3 30%     LIGHT: Noon (Morning, Sunset, Night…)
SET: park = sky: sky.png 4000 | hills: far.png 1500 | deck: platform.png 40    (name: file depth; magenta is cut out)
SHOT … | set: park | light: Sunset | in: punch 0.35      (punch = the camera moves into the new framing)
# a note`;
const store = (k: string, d: string) => { try { return localStorage.getItem(k) || d; } catch { return d; } };

export default function StoryDialog({ onClose }: { onClose: () => void }) {
  const [text, setText] = useState(() => store("tooner.story", SAMPLE));
  const [audio, setAudio] = useState<StoryAssets["audio"] | null>(null);
  const [bg, setBg] = useState<(StoryAssets["background"] & { name: string }) | null>(null);
  const [timing, setTiming] = useState<{ r: AlignResult; how: string } | null>(null);
  const [busy, setBusy] = useState("");
  const [report, setReport] = useState<BuildReport | null>(null);
  const [help, setHelp] = useState(false);
  const [files, setFiles] = useState<Record<string, { src: string; name: string }>>({});
  const [map, setMap] = useState(true);
  const { preview, busy: previewing } = usePreviewBuild(text, files, map);
  const named = useMemo(() => Array.from(new Set(Array.from(text.matchAll(/([^\s|=:,]+\.(?:png|jpe?g|webp|gif|svg|wav|mp3|ogg|m4a|aac|flac))/gi)).map((m) => m[1].replace(/\\/g, "/").split("/").pop()!.toLowerCase()))), [text]);
  const doc = useMemo(() => parseScript(text), [text]);
  const lines = dialogue(doc);
  const save = (v: string) => { setText(v); setTiming(null); try { localStorage.setItem("tooner.story", v); } catch { /* ignore */ } };
  const audios = useStore((s) => s.project.layers.filter((l) => l.kind === "audio"));
  async function useAudio(src: string, name: string) {
    setBusy("Reading the audio…");
    const b = await bufferOf(src);
    setBusy("");
    if (!b) { alert("Could not read this audio (try WAV or MP3)."); return; }
    setAudio({ src, name, dur: b.duration, peaks: peaksOf(b) }); setTiming(null);
  }
  async function findTimes() {
    const al = lines.map((l) => ({ text: l.text, who: l.who }));
    if (!audio) { setTiming({ r: timeFromText(al, 0.3), how: "no audio: an even speaking pace from the text" }); return; }
    setBusy("Finding the words in the audio…");
    await new Promise((r) => setTimeout(r, 20));
    const b = await bufferOf(audio.src);
    if (!b) { setBusy(""); return; }
    const x = new Float32Array(b.length);
    for (let c = 0; c < b.numberOfChannels; c++) { const d = b.getChannelData(c); for (let i = 0; i < d.length; i++) x[i] += d[i] / b.numberOfChannels; }
    const r = align(al, x, b.sampleRate);
    setBusy(""); setTiming({ r, how: "from the audio (" + r.speech.length + " speech parts found)" });
  }
  async function importTimes() {
    const f = await pickFile(".json,.srt,.vtt,.txt,.tsv");
    if (!f) return;
    try { const tm = parseTimings(await f.text()); setTiming({ r: applyTimings(lines.map((l) => ({ text: l.text })), tm), how: "imported from " + f.name + " (" + tm.length + " words)" }); }
    catch (e) { alert("Could not read the timings: " + (e as Error).message); }
  }
  async function build() {
    if (useStore.getState().dirty && !confirm("Build a new scene from the script? Unsaved changes to the current project are replaced (Undo brings them back).")) return;
    setBusy("Building the scene…");
    try {
      const r = await buildStory(doc, timing?.r || null, { audio: audio || undefined, background: bg || undefined, files });
      setReport(r);
    } catch (e) { alert("Could not build: " + (e as Error).message); }
    setBusy("");
  }
  const fmt = (t: number) => t.toFixed(2);
  return (
    <div className="story-dlg" onMouseDown={(e) => e.stopPropagation()}>
      <header><h3>📜 Story → scene</h3>
        <button className={"story-map-btn" + (map ? " on" : "")} onClick={() => setMap(!map)} title="A live world map of the story: where everyone and everything is, the camera, lights, paths, collisions">🗺 Map</button>
        <button onClick={() => setHelp(!help)}>{help ? "Hide" : "Script"} help</button>
        <button onClick={async () => { const f = await pickFile(".txt,.md,.fountain,.tscript"); if (f) save(await f.text()); }}>Open script…</button>
        <button onClick={() => { if (confirm("Replace the script with the example?")) save(SAMPLE); }}>Example</button>
        <button onClick={onClose}>Close</button>
      </header>
      <div className="story-body">
        <textarea className="script" spellCheck={false} value={text} onChange={(e) => save(e.target.value)} />
        {map && <div className="story-map"><Suspense fallback={null}><WorldMap docked preview={preview} busy={previewing} /></Suspense></div>}
        <div className="story-side">
          {help && <div className="story-help">{HELP}</div>}
          <div><b>{doc.title}</b> · {doc.cast.length} cast · {doc.shots.length} shots · {lines.length} lines · captions {doc.captions}</div>
          {doc.errors.length > 0 ? <div className="errs">{doc.errors.slice(0, 8).map((e, i) => <div key={i}>Line {e.line}: {e.msg}</div>)}</div> : <div className="ok">Script OK</div>}
          <h5>Voice audio</h5>
          <div className="row">
            <button className="story-audio" onClick={async () => { const f = await pickFile("audio/*,.wav,.mp3,.ogg,.m4a"); if (f) await useAudio(await readAsDataURL(f), f.name.replace(/\.[^.]+$/, "")); }}>Choose audio…</button>
            {audios.map((a) => a.kind === "audio" && <button key={a.id} onClick={() => useAudio(a.src, a.name)}>Use “{a.name}”</button>)}
            {audio && <span>{audio.name} · {audio.dur.toFixed(1)} s <button className="mini" onClick={() => { setAudio(null); setTiming(null); }}>×</button></span>}
          </div>
          <h5>Background</h5>
          <div className="row">
            <button onClick={async () => { const f = await pickFile("image/*"); if (!f) return; const src = await readAsDataURL(f); const { w, h } = await imageSize(src); setBg({ src, w, h, name: f.name }); }}>Choose image…</button>
            {bg && <span>{bg.name} <button className="mini" onClick={() => setBg(null)}>×</button></span>}
          </div>
          {named.length > 0 && <><h5>Files the script uses</h5>
            <div className="row"><button className="story-files" onClick={async () => { const fs = await pickFiles("image/*,audio/*,.svg"); const add: typeof files = {}; for (const f of fs) add[f.name.toLowerCase()] = { src: await readAsDataURL(f), name: f.name.replace(/\.[^.]+$/, "") }; setFiles((o) => ({ ...o, ...add })); }}>Add files…</button>
              <span>{named.filter((n) => files[n]).length} / {named.length} added</span></div>
            <div className="hint">{named.map((n) => <span key={n} style={{ color: files[n] ? "#8fe08f" : "#ff8a8a", marginRight: 8 }}>{files[n] ? "✓" : "✗"} {n}</span>)}</div></>}
          <h5>Word times</h5>
          <div className="row">
            <button className="story-times" onClick={findTimes} disabled={!lines.length}>{audio ? "Find word times in the audio" : "Time from the text"}</button>
            <button onClick={importTimes} title="Word timings from another tool: “start end word” lines, SRT / VTT, or JSON (word, start, end)">Import word times…</button>
          </div>
          {timing && <div className="story-lines"><div className="ok">{timing.how}</div>{lines.map((l, i) => {
            const ws = timing.r.words.filter((w) => w.line === i), L = timing.r.lines[i];
            return <div key={i} className="ln"><span className="t">{fmt(L?.t0 || 0)}–{fmt(L?.t1 || 0)}</span><b>{l.who}</b>: {ws.map((w, k) => <span key={k} title={fmt(w.t0) + " s"}>{w.w}<sub>{fmt(w.t0)}</sub> </span>)}</div>;
          })}</div>}
          {!timing && <div className="hint">Without word times the lines are timed from the text at a speaking pace{audio ? " (find them in the audio first for lip sync and captions that match the voice)" : ""}.</div>}
          <div className="row" style={{ marginTop: 6 }}>
            <button className="primary story-build" onClick={build} disabled={!!busy || !doc.shots.length}>Build scene</button>
            {busy && <span>{busy}</span>}
          </div>
          {report && <div className="ok story-report">Built: {report.duration.toFixed(1)} s · {report.shots} shots · {report.lines} lines{report.actions.length ? " · " + report.actions.length + " actions" : ""}
            {report.missing.length > 0 && <div className="errs">{report.missing.map((m, i) => <div key={i}>Not found: {m}</div>)}</div>}</div>}
        </div>
      </div>
    </div>
  );
}
