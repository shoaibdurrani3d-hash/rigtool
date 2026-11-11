// Script + word timing -> a scene (Phase 9): the cast with faces, background, audio, idle and action
// clips, expressions, lip sync from the word times, captions and shots (camera framing, moves,
// transitions). Runs in the app (Story dialog) and in Tooner Render (command line).
import { SR } from "../core/sr";
import { makeClip, newProject } from "../engine/project";
import { applyShots, newShot } from "../engine/shots";
import { newCaptionStyle, type CaptionCue } from "../engine/captions";
import type { ShotAngle, ShotFraming, ShotMove, TransKind } from "../engine/transitions";
import type { CaptionLayer, CharacterLayer, FaceKey, FaceKitLayer, FaceLayer, Project } from "../engine/types";
import { useStore } from "../ui/store";
import { loadFace } from "../face/loader";
import { dialogue, type StoryDoc } from "./script";
import { timeFromText, type AlignResult, type AlignWord } from "./align";
import { mouthMap, textToShapes, type Shape } from "../facekit/lipsync";
import { applyExpression, expressionNames, setPose } from "../facekit/ops";
import { applyRecipe } from "../face/ops";
import { RECIPES } from "../face/packdata";
import { SHAPE_VIS } from "../face/lipsync";

export interface StoryAssets { audio?: { src: string; name: string; dur: number; peaks: number[] }; background?: { src: string; w: number; h: number } }
export interface BuildReport { duration: number; shots: number; lines: number; actions: string[]; missing: string[] }

const SYN: Record<string, string> = { smile: "happy", joy: "happy", glad: "happy", surprised: "shocked", surprise: "shocked", shock: "shocked", mad: "angry", furious: "rage", afraid: "scared", fear: "scared", frightened: "scared", cry: "crying", sob: "crying", laugh: "laughing", worried: "concerned", worry: "concerned", neutral: "calm", normal: "calm", embarrassed: "shame", shy: "shame", proud: "confident", thinking: "pensive", think: "pensive", unsure: "confused", disgust: "disgusted", love: "flirty", sleepy: "tired" };
const emo = (e: string) => { const k = e.toLowerCase().trim(); return SYN[k] || k; };
// "wave" -> the animation (or pose) whose id / name fits best
export function findAction(name: string): { kind: "anim" | "pose"; ref: string } | null {
  const q = name.toLowerCase().replace(/[^a-z0-9 ]/g, "").trim(), qs = q.replace(/\s+/g, "");
  if (!q) return null;
  const A = Object.entries(SR.ANIMS) as [string, { n?: string }][];
  const exact = A.find(([k, v]) => k === qs || (v.n || "").toLowerCase() === q);
  if (exact) return { kind: "anim", ref: exact[0] };
  const part = A.find(([k, v]) => k.startsWith(qs) || (v.n || "").toLowerCase().startsWith(q)) || A.find(([k, v]) => k.includes(qs) || (v.n || "").toLowerCase().includes(q));
  if (part) return { kind: "anim", ref: part[0] };
  const P = Object.keys(SR.POSES).find((k) => k === qs) || Object.keys(SR.POSES).find((k) => k.includes(qs));
  return P ? { kind: "pose", ref: P } : null;
}
// mouth shapes from timed words: each word's shapes share its time; a rest in the gaps
export function lipCues(words: AlignWord[]): { t: number; shape: Shape }[] {
  const out: { t: number; shape: Shape }[] = [];
  words.forEach((w, i) => {
    const sh = textToShapes(w.w).filter((s) => !s.pause).map((s) => s.shape);
    const list = sh.length ? sh : (["AEI"] as Shape[]);
    const d = Math.max(0.03, w.t1 - w.t0) / list.length;
    list.forEach((s, k) => { if (!out.length || out[out.length - 1].shape !== s || k === 0) out.push({ t: w.t0 + k * d, shape: s }); });
    const next = words[i + 1];
    if (!next || next.t0 - w.t1 > 0.12) out.push({ t: w.t1, shape: "REST" });
  });
  return out;
}
export async function buildStory(doc: StoryDoc, timing: AlignResult | null, assets: StoryAssets = {}): Promise<BuildReport> {
  const st = useStore.getState();
  const [W, H] = doc.size || [1920, 1080], fps = doc.fps || 30;
  const p0 = newProject(W, H, fps); p0.name = doc.title;
  st.load(p0); st.setTime(0);
  if (doc.cast.some((c) => c.face !== "none")) await loadFace();
  const report: BuildReport = { duration: 0, shots: 0, lines: 0, actions: [], missing: [] };
  if (assets.background) st.addImage(assets.background.src, assets.background.w, assets.background.h, "Background");
  // cast, spread across the stage
  const ids: Record<string, string> = {}, faceOf: Record<string, string> = {};
  for (const [i, c] of doc.cast.entries()) {
    const type = SR.CHAR_TYPES[c.type] ? c.type : /woman|girl|female|lady/.test(c.type) ? "woman" : /old|grand/.test(c.type) ? "oldman" : /child|kid|boy/.test(c.type) ? "child" : "man";
    if (type !== c.type) report.missing.push(`cast type "${c.type}" → ${type}`);
    useStore.getState().addCharacter(type);
    const id = useStore.getState().selection!;
    ids[c.name.toLowerCase()] = id;
    useStore.getState().updateLayer(id, (l) => { const C = l as CharacterLayer; C.name = c.name; C.x = [{ t: 0, v: Math.round((W * (i + 1)) / (doc.cast.length + 1)) }]; });
    if (c.face === "kit") { await useStore.getState().addFaceKit(null, null, id); faceOf[id] = useStore.getState().selection!; }
    else if (c.face === "legacy") { useStore.getState().addFaceNow("", id); faceOf[id] = useStore.getState().selection!; }   // (faces are loaded above)
  }
  // when each line is said: the aligned audio, or the text at a speaking pace
  const lines = dialogue(doc);
  const T = timing && timing.words.length ? timing : null;
  const lineTime: { t0: number; t1: number; words: AlignWord[] }[] = [];
  const shotSpan: { t0: number; t1: number }[] = [];
  let cursor = 0.3, li = 0;
  const events: { who: string; t: number; t1: number; action?: string; emotion?: string }[] = [];
  for (const s of doc.shots) {
    const s0 = shotSpan.length ? shotSpan[shotSpan.length - 1].t1 : 0;
    if (!T) cursor = Math.max(cursor, s0 + 0.25);
    let lastEnd = s0;
    for (const it of s.items) {
      if (it.kind === "pause") { cursor += it.dur; lastEnd = Math.max(lastEnd, cursor); continue; }
      if (it.kind === "action") { events.push({ who: it.who, t: Math.max(s0, T ? lastEnd : cursor), t1: Math.max(s0, T ? lastEnd : cursor) + 1.5, action: it.action, emotion: it.emotion }); continue; }
      let span: { t0: number; t1: number; words: AlignWord[] };
      if (T) { const ws = T.words.filter((w) => w.line === li); span = { t0: T.lines[li].t0, t1: T.lines[li].t1, words: ws }; }
      else { const R = timeFromText([{ text: it.text }], cursor); span = { t0: R.lines[0].t0, t1: R.lines[0].t1, words: R.words.map((w) => ({ ...w, line: li })) }; cursor = span.t1 + 0.45; }
      lineTime.push(span); li++;
      events.push({ who: it.who, t: span.t0, t1: span.t1, action: it.action, emotion: it.emotion });
      lastEnd = Math.max(lastEnd, span.t1);
    }
    const t1 = Math.max(s0 + (s.dur || 0), lastEnd + 0.4, s0 + 0.5);
    shotSpan.push({ t0: s0, t1 });
    if (!T) cursor = Math.max(cursor, t1);
  }
  // with audio the next shot starts just before its first line
  if (T) for (let i = 0; i < doc.shots.length - 1; i++) {
    const firstNext = doc.shots[i + 1].items.find((q) => q.kind === "line");
    if (!firstNext) continue;
    const idx = lines.indexOf(firstNext as (typeof lines)[number]);
    const start = Math.max(shotSpan[i].t0 + 0.3, lineTime[idx].t0 - 0.2);
    shotSpan[i].t1 = start; shotSpan[i + 1].t0 = start;
    if (shotSpan[i + 1].t1 < start + 0.5) shotSpan[i + 1].t1 = start + 0.5;
  }
  const total = Math.max(shotSpan.length ? shotSpan[shotSpan.length - 1].t1 : 1, assets.audio ? assets.audio.dur : 0, lineTime.length ? lineTime[lineTime.length - 1].t1 + 0.5 : 1);
  report.duration = total; report.lines = lineTime.length;
  if (assets.audio) { useStore.getState().setTime(0); useStore.getState().addAudio(assets.audio.src, assets.audio.name, assets.audio.dur, assets.audio.peaks); }
  useStore.getState().commit((p: Project) => {
    p.duration = Math.ceil(total);
    // body: actions where asked, idle in between
    const idle = SR.ANIMS.idle ? "idle" : Object.keys(SR.ANIMS)[0];
    for (const c of doc.cast) {
      const id = ids[c.name.toLowerCase()], L = p.layers.find((l) => l.id === id) as CharacterLayer | undefined;
      if (!L) continue;
      const acts = events.filter((e) => e.who.toLowerCase() === c.name.toLowerCase() && e.action).map((e) => ({ e, a: findAction(e.action!) }));
      const clips = [];
      let at = 0;
      for (const { e, a } of acts.sort((x, y) => x.e.t - y.e.t)) {
        if (!a) { report.missing.push(`action "${e.action}"`); continue; }
        const t0 = Math.max(at, e.t);
        if (t0 > at + 0.05) { const cI = makeClip("anim", idle, at); cI.dur = t0 - at; clips.push(cI); }
        const cl = makeClip(a.kind, a.ref, t0);
        if (a.kind === "pose") cl.dur = Math.max(0.8, e.t1 - e.t);
        clips.push(cl); report.actions.push(c.name + ": " + e.action + " → " + a.ref);
        at = t0 + cl.dur;
      }
      if (at < total) { const cI = makeClip("anim", idle, at); cI.dur = total - at; clips.push(cI); }
      L.clips = clips;
    }
    // faces: expressions and lip sync
    for (const c of doc.cast) {
      const id = ids[c.name.toLowerCase()], fid = faceOf[id], F = p.layers.find((l) => l.id === fid);
      if (!F) continue;
      for (const e of events.filter((q) => q.who.toLowerCase() === c.name.toLowerCase() && q.emotion)) {
        const want = emo(e.emotion!), hold = Math.max(6, Math.round((e.t1 - e.t) * fps));
        if (F.kind === "facekit") {
          const nm = expressionNames(F).find((n) => n.toLowerCase() === want) || expressionNames(F).find((n) => n.toLowerCase().startsWith(want));
          if (nm) applyExpression(F, nm, e.t, { ease: "smooth", frames: 5, hold, back: true }, fps); else report.missing.push(`expression "${e.emotion}"`);
        } else if (F.kind === "face") {
          const r = (RECIPES as { n: string }[]).find((q) => q.n.toLowerCase() === want) || (RECIPES as { n: string }[]).find((q) => q.n.toLowerCase().includes(want));
          if (r) applyRecipe(F, r as Record<string, unknown>, e.t, { style: 3, dur: 5, amt: 0, cyc: 0 }, { hold }); else report.missing.push(`expression "${e.emotion}"`);
        }
      }
      const mine = lines.map((ln, i) => ({ ln, i })).filter((q) => q.ln.who.toLowerCase() === c.name.toLowerCase());
      for (const { i } of mine) {
        const cues = lipCues(lineTime[i].words);
        if (!cues.length) continue;
        const a = cues[0].t - 1e-4, b = cues[cues.length - 1].t + 1e-4;
        if (F.kind === "facekit") {
          const mouth = F.parts.find((q) => q.kind === "mouth");
          if (!mouth) continue;
          const map = mouthMap(F, mouth), src = "lip" + i + Date.now().toString(36);
          F.poseKeys[mouth.id] = (F.poseKeys[mouth.id] || []).filter((k) => k.t < a || k.t > b);
          for (const q of cues) setPose(F as FaceKitLayer, [mouth.id], map[q.shape], q.t, { ease: "smooth", frames: 2 }, src, fps);
          F.exprs = [...(F.exprs || []), { id: src, name: "Lip sync: " + lines[i].text.slice(0, 16), t: cues[0].t }];
        } else if (F.kind === "face") {
          const src = "lip" + i + Date.now().toString(36);
          (F as FaceLayer).feat.mouth = (F as FaceLayer).feat.mouth.filter((k) => k.t < a || k.t > b);
          for (const q of cues) (F as FaceLayer).feat.mouth.push({ t: q.t, v: SHAPE_VIS[q.shape], style: 3, dur: 2, amt: 0, cyc: 0, src } as FaceKey);
          (F as FaceLayer).feat.mouth.sort((x, y) => x.t - y.t);
          F.exprs = [...(F.exprs || []), { id: src, name: "Lip sync: " + lines[i].text.slice(0, 16), t: cues[0].t }];
        }
      }
    }
    // captions
    if (doc.captions !== "off" && lineTime.length) {
      const preset = (["subtitle", "karaoke", "pop", "bold"].includes(doc.captions) ? doc.captions : "karaoke") as "karaoke";
      const cues: CaptionCue[] = lines.map((ln, i) => ({ id: "cue" + i, t0: lineTime[i].t0, t1: Math.max(lineTime[i].t1 + 0.25, lineTime[i].t0 + 0.6), text: ln.text, who: ln.who, words: lineTime[i].words.map((w) => ({ w: w.w, t0: w.t0, t1: w.t1 })) }));
      for (let i = 0; i < cues.length - 1; i++) cues[i].t1 = Math.min(cues[i].t1, cues[i + 1].t0);
      const C: CaptionLayer = { id: "cap_" + Date.now().toString(36), kind: "caption", name: "Captions", visible: true, cues, style: newCaptionStyle(preset) };
      p.layers.push(C);
    }
    // shots -> camera
    p.shots = doc.shots.map((s, i) => newShot(p, shotSpan[i].t0, shotSpan[i].t1, {
      name: "Shot " + (i + 1), framing: s.framing as ShotFraming, move: s.move as ShotMove, angle: s.angle as ShotAngle, side: s.side, amount: s.amount,
      targets: s.on.map((n) => ids[n.toLowerCase()]).filter(Boolean), in: { kind: (i === 0 ? "cut" : s.trans.kind) as TransKind, dur: i === 0 ? 0 : s.trans.dur }
    }));
    report.shots = p.shots.length;
    applyShots(p);
  });
  useStore.getState().select(null); useStore.getState().setTime(0);
  return report;
}
