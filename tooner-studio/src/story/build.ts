// Script + word timing -> a scene (Phase 9): the cast with faces, background, audio, idle and action
// clips, expressions, lip sync from the word times, captions and shots (camera framing, moves,
// transitions). Runs in the app (Story dialog) and in Tooner Render (command line).
import { SR } from "../core/sr";
import { makeClip, newProject } from "../engine/project";
import { applyShots, newShot } from "../engine/shots";
import { DEFAULT_LIFE } from "../engine/timeline";
import { DEFAULT_WOBBLE, type WobbleStyle } from "../engine/wobble";
import { newCaptionStyle, type CaptionCue } from "../engine/captions";
import type { ShotAngle, ShotFraming, ShotMove, TransKind } from "../engine/transitions";
import type { CaptionLayer, CharacterLayer, FaceKey, FaceKitLayer, FaceLayer, Project } from "../engine/types";
import { newLight as newLightLayer } from "../engine/lighting";
import { useStore } from "../ui/store";
import { loadFace } from "../face/loader";
import { dialogue, type StoryDoc } from "./script";
import { timeFromText, type AlignResult, type AlignWord } from "./align";
import { mouthMap, textToShapes, type Shape } from "../facekit/lipsync";
import { applyExpression, expressionNames, setPose } from "../facekit/ops";
import { applyRecipe } from "../face/ops";
import { RECIPES } from "../face/packdata";
import { SHAPE_VIS } from "../face/lipsync";
import { keyOut } from "./key";
import { detectGrid } from "../ui/assetLib";
import { bufferOf, peaksOf } from "../ui/audio";
import { newPropTracks } from "../engine/props";
import { focalFor } from "../engine/camera";
import { evalKeys } from "../engine/keys";
import { EXPRESSION_NAMES } from "../facekit/expressions";
import { FX_PRESETS } from "../engine/particles";
import { LIGHT_PRESETS, applyLightPreset } from "../engine/lighting";
import type { ImageLayer, PropLayer, AudioLayer } from "../engine/types";
import { artFromFile } from "../rig/importArt";
import { charTypeOf, headWorld } from "../engine/render";
import { newShapeLayer } from "../engine/shapes";
import type { VPath } from "../vector/geom";
import type { Animated, Ease, RigLayer, LightLayer } from "../engine/types";
// face styles for a face kit (CAST: Rusty = rusty.svg (kit kiwi))
export function styleFaceKit(K: FaceKitLayer, style: string) {
  if (style !== "kiwi") return false;
  // the reference look: dark "kiwi" ovals with a shine on the character's own white head, a single line mouth, no brows / nose
  const ink = "#231f20", skin = "#fefefd";
  for (const p of K.parts) {
    if (p.kind === "head" || p.kind === "brow" || p.kind === "nose") { p.visible = false; continue; }
    if (p.kind === "eye") for (const l of p.layers) {
      if (l.role === "ball") l.style = { ...l.style, fill: skin, stroke: null };
      else if (l.role === "cornea") { l.style = { ...l.style, fill: ink }; K.tracks["fk." + p.id + "." + l.id + ".sx"] = [{ t: 0, v: 1.35 }]; K.tracks["fk." + p.id + "." + l.id + ".sy"] = [{ t: 0, v: 1.75 }]; }
      else if (l.role === "shine") l.style = { ...l.style, fill: skin };
      else if (l.role === "lid" || l.role === "lower") l.style = { ...l.style, fill: skin, stroke: ink, width: 5 };
      else if (l.role === "lidShadow" || l.role === "lineTop" || l.role === "lineBottom") l.visible = false;
    }
    if (p.kind === "mouth") { p.lips = { style: "line", width: 7, color: ink }; for (const l of p.layers) if (l.role === "lip") l.style = { ...l.style, stroke: ink, width: 6 }; }
  }
  K.tracks["fk.feat.eye.scale"] = [{ t: 0, v: 1.25 }];
  K.tracks["fk.feat.eye.spread"] = [{ t: 0, v: 8 }];
  K.tracks["fk.feat.mouth.y"] = [{ t: 0, v: 34 }];
  K.tracks["fk.feat.eye.y"] = [{ t: 0, v: 38 }];          // under a cap brim
  K.blink = { ...K.blink, auto: true, every: 2.2, random: 0.7 };      // blinks you can see in short shots
  K.sphere = { on: false, flat: 1, auto: false };    // a flat face drawn on the head: it does not slide round with the body's turn
  return true;
}
const dataBytes = (src: string) => { const b = atob(src.slice(src.indexOf(",") + 1)); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u.buffer; };
const base = (f: string) => f.replace(/\\/g, "/").split("/").pop()!.toLowerCase();

export interface StoryAssets {
  audio?: { src: string; name: string; dur: number; peaks: number[] }; background?: { src: string; w: number; h: number };
  files?: Record<string, { src: string; name: string }>;     // files the script names (props, set layers, sounds, music), by file name
}
export interface BuildReport { duration: number; shots: number; lines: number; actions: string[]; missing: string[] }

const SYN: Record<string, string> = { flat: "bored", unimpressed: "bored", deadpan: "bored", meh: "bored", grin: "happy", proud: "confident", smile: "happy", joy: "happy", glad: "happy", surprised: "shocked", surprise: "shocked", shock: "shocked", mad: "angry", furious: "rage", afraid: "scared", fear: "scared", frightened: "scared", cry: "crying", sob: "crying", laugh: "laughing", worried: "concerned", worry: "concerned", neutral: "calm", normal: "calm", embarrassed: "shame", shy: "shame", thinking: "pensive", think: "pensive", unsure: "confused", disgust: "disgusted", love: "flirty", sleepy: "tired" };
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
  const nk = (k: string) => k.toLowerCase().replace(/[^a-z0-9]/g, "");
  const P = Object.keys(SR.POSES).find((k) => nk(k) === qs) || Object.keys(SR.POSES).find((k) => nk(k).includes(qs));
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
  const file = (f: string) => { const q = assets.files?.[base(f)]; if (!q) report.missing.push(`file "${f}"`); return q; };
  if (assets.background) st.addImage(assets.background.src, assets.background.w, assets.background.h, "Background");
  // cast, spread across the stage
  const ids: Record<string, string> = {}, faceOf: Record<string, string> = {};
  const lightStyle = doc.light ? ((/\s(soft|cel|bands)\s*$/i.exec(doc.light)?.[1].toLowerCase() as LightLayer["style"] | undefined) ?? null) : null;
  // MOTION: overshoot wobble 0.15  -> faces stretch and settle on each expression change (style from the motion)
  const wobbleOn = !!doc.motion && /wobble|stretch/.test(doc.motion);
  const wobbleAmt = Number(/(?:wobble|stretch)\s+(\d*\.?\d+)/.exec(doc.motion || "")?.[1] || 0.12);
  const wobbleStyle: WobbleStyle = /elastic/.test(doc.motion || "") ? "elastic" : /bounc/.test(doc.motion || "") ? "bounce" : /anticipat/.test(doc.motion || "") ? "anticipate" : "overshoot";
  const addWobble = (fid: string) => { if (wobbleOn) useStore.getState().updateLayer(fid, (l) => { if (l.kind === "facekit") l.wobble = { ...DEFAULT_WOBBLE, style: wobbleStyle, amount: wobbleAmt }; }); };
  const motion: Ease = doc.motion && /overshoot|bouncy|elastic|snappy/.test(doc.motion) ? (doc.motion.match(/overshoot|bouncy|elastic|snappy/)![0] as Ease) : "smooth";
  for (const [i, c] of doc.cast.entries()) {
    if (/\.(svg|psd|png)$/i.test(c.type)) {
      // your own art: rigged (part names give the bones), rubber-hose limbs, a face kit on its head
      const f = file(c.type);
      if (f) {
        const art = await artFromFile(base(c.type), dataBytes(f.src));
        useStore.getState().addRig(art, c.name, "front");
        const id = useStore.getState().selection!;
        ids[c.name.toLowerCase()] = id;
        useStore.getState().updateLayer(id, (l) => { const R = l as RigLayer; R.bend = 1; R.scale = Math.round(R.scale * (doc.sets.length ? 0.7 : 1) * 1000) / 1000; R.x = [{ t: 0, v: Math.round((W * (i + 1)) / (doc.cast.length + 1)) }]; R.transition = { style: motion, strength: 0.6 }; if (!c.opts?.includes("still")) R.life = { ...DEFAULT_LIFE }; });
        if (c.face === "kit") { await useStore.getState().addFaceKit(null, null, id); faceOf[id] = useStore.getState().selection!; addWobble(faceOf[id]); for (const st of (c.opts || []).filter((o) => !/^(still|life)$/.test(o))) useStore.getState().updateLayer(faceOf[id], (l) => { if (!styleFaceKit(l as FaceKitLayer, st)) report.missing.push(`face style "${st}"`); }); }
        else if (c.face === "legacy") { useStore.getState().addFaceNow("", id); faceOf[id] = useStore.getState().selection!; }
        continue;
      }
      c.type = "man";
    }
    const type = SR.CHAR_TYPES[c.type] ? c.type : /woman|girl|female|lady/.test(c.type) ? "woman" : /old|grand/.test(c.type) ? "oldman" : /child|kid|boy/.test(c.type) ? "child" : "man";
    if (type !== c.type) report.missing.push(`cast type "${c.type}" → ${type}`);
    useStore.getState().addCharacter(type);
    const id = useStore.getState().selection!;
    ids[c.name.toLowerCase()] = id;
    const T0 = SR.CHAR_TYPES[type], h0 = T0.ul + T0.ll + T0.spine + T0.neck + T0.headR * 2;
    const scale = doc.sets.length ? Math.round(((H * 0.42) / h0) * 100) / 100 : 1;          // in a set: big enough for the painted backgrounds
    useStore.getState().updateLayer(id, (l) => { const C = l as CharacterLayer; C.name = c.name; C.scale = scale; C.transition = { style: motion, strength: 0.6 }; if (!c.opts?.includes("still")) C.life = { ...DEFAULT_LIFE }; C.x = [{ t: 0, v: Math.round((W * (i + 1)) / (doc.cast.length + 1)) }]; });
    if (c.face === "kit") { await useStore.getState().addFaceKit(null, null, id); faceOf[id] = useStore.getState().selection!; addWobble(faceOf[id]); for (const st of (c.opts || []).filter((o) => !/^(still|life)$/.test(o))) useStore.getState().updateLayer(faceOf[id], (l) => { if (!styleFaceKit(l as FaceKitLayer, st)) report.missing.push(`face style "${st}"`); }); }
    else if (c.face === "legacy") { useStore.getState().addFaceNow("", id); faceOf[id] = useStore.getState().selection!; }   // (faces are loaded above)
  }
  // when each line is said: the aligned audio, or the text at a speaking pace
  const lines = dialogue(doc);
  const T = timing && timing.words.length ? timing : null;
  const lineTime: { t0: number; t1: number; words: AlignWord[] }[] = [];
  const shotSpan: { t0: number; t1: number }[] = [];
  let cursor = 0.3, li = 0;
  const events: { who: string; t: number; t1: number; action?: string; emotion?: string }[] = [];
  const cueEv: { who: string; what: string; t: number; shot: number }[] = [];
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
      if (it.who !== "Narrator" || it.action || it.emotion) events.push({ who: it.who, t: span.t0, t1: span.t1, action: it.action, emotion: it.emotion });
      for (const c of it.cues || []) cueEv.push({ who: c.who, what: c.what, t: span.words[c.at] ? span.words[c.at].t0 : span.t1, shot: doc.shots.indexOf(s) });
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
  // word cues: expressions and actions for the cast, props, sounds and effects
  const castName = (n: string) => doc.cast.find((c) => c.name.toLowerCase() === n.toLowerCase());
  const propNames = new Set(doc.props.map((q) => q.name));
  const emoNames = new Set([...EXPRESSION_NAMES, ...Object.keys(SYN)]);
  const propCues: { kind: "hold" | "play" | "drop" | "fx" | "sfx"; who: string; what: string; t: number }[] = [];
  for (const c of cueEv) {
    const w = c.what.toLowerCase().trim(), who = c.who.trim();
    let m: RegExpExecArray | null;
    if (/^sfx$/i.test(who) || /^sfx\s/i.test(w)) propCues.push({ kind: "sfx", who, what: w.replace(/^sfx\s+/, ""), t: c.t });
    else if (propNames.has(who.toLowerCase())) propCues.push({ kind: /drop|hide|away/.test(w) ? "drop" : "play", who: who.toLowerCase(), what: w, t: c.t });
    else if ((m = /^(?:play|open)\s+(.+)$/.exec(w)) && propNames.has(m[1])) propCues.push({ kind: "play", who: m[1], what: w, t: c.t });
    else if ((m = /^(?:hold|holds|take|takes|grab|grabs|show)\s+(.+)$/.exec(w))) propCues.push({ kind: "hold", who, what: m[1].trim(), t: c.t });
    else if ((m = /^(?:drop|hide|puts? away)\s+(.+)$/.exec(w))) propCues.push({ kind: "drop", who, what: m[1].trim(), t: c.t });
    else if (!castName(who)) report.missing.push(`cue {${c.who}: ${c.what}}: "${c.who}" is not in the cast`);
    else if (emoNames.has(w) || emoNames.has(emo(w))) events.push({ who, t: c.t, t1: c.t + 99, emotion: w });
    else if (FX_PRESETS.some((f) => f.name.toLowerCase() === w)) propCues.push({ kind: "fx", who, what: w, t: c.t });
    else events.push({ who, t: c.t, t1: c.t + 1.2, action: w });
  }
  // an expression lasts until the next one for that character (or the end)
  // an expression (and a pose) lasts until the next one for that character (or the end)
  for (const e of events) {
    const same = (q: (typeof events)[number]) => q.who.toLowerCase() === e.who.toLowerCase() && q.t > e.t + 1e-6;
    if (e.emotion) { const nx = events.filter((q) => q.emotion && same(q)).sort((a, b) => a.t - b.t)[0]; e.t1 = nx ? nx.t : total; }
    if (e.action && findAction(e.action)?.kind === "pose") { const nx = events.filter((q) => q.action && findAction(q.action) && same(q)).sort((a, b) => a.t - b.t)[0]; e.t1 = nx ? nx.t : total; }
  }
  // set layers, keyed out of their magenta background; prop images; sounds
  const setImgs: Record<string, { name: string; src: string; w: number; h: number; depth: number; y: number }[]> = {};
  for (const S of doc.sets) {
    setImgs[S.name] = [];
    for (const L of S.layers) { const f = file(L.file); if (!f) continue; const k = await keyOut(f.src); setImgs[S.name].push({ name: S.name + " · " + L.name, src: k.src, w: k.w, h: k.h, depth: L.depth, y: L.y || 0 }); }
  }
  const propImgs: Record<string, { src: string; w: number; h: number; grid: { cols: number; rows: number } | null }> = {};
  for (const P of doc.props) {
    const f = file(P.file); if (!f) continue;
    const k = await keyOut(f.src), grid = await detectGrid(P.file, k.src);
    propImgs[P.name] = { src: k.src, w: k.w, h: k.h, grid };
  }
  const sounds: Record<string, { src: string; name: string; dur: number; peaks: number[] }> = {};
  const loadSound = async (n: string, f?: { src: string; name: string }) => { if (!f) return; const b = await bufferOf(f.src); if (b) sounds[n] = { src: f.src, name: f.name, dur: b.duration, peaks: peaksOf(b) }; else report.missing.push(`sound "${f.name}" could not be read`); };
  for (const q of doc.sfx) await loadSound(q.name, file(q.file));
  if (doc.music) await loadSound("__music", file(doc.music.file));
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
        const want = emo(e.emotion!);
        if (F.kind === "facekit") {
          const nm = expressionNames(F).find((n) => n.toLowerCase() === want) || expressionNames(F).find((n) => n.toLowerCase().startsWith(want));
          if (nm) applyExpression(F, nm, e.t, { ease: motion, frames: motion === "smooth" ? 5 : 7 }, fps); else report.missing.push(`expression "${e.emotion}"`);     // it lasts until the next one
        } else if (F.kind === "face") {
          const r = (RECIPES as { n: string }[]).find((q) => q.n.toLowerCase() === want) || (RECIPES as { n: string }[]).find((q) => q.n.toLowerCase().includes(want));
          if (r) applyRecipe(F, r as Record<string, unknown>, e.t, { style: 3, dur: 5, amt: 0, cyc: 0 }); else report.missing.push(`expression "${e.emotion}"`);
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
    // camera paths: "path: bottom-right" = the camera flies in from that side along a curve, looking at the
    // character's head, and settles in front of it; "zoom: 1.3" = the lens zooms at the end; "dof: 2.8" = depth of field
    const DIRS: Record<string, [number, number]> = { "bottom-right": [1, 1], "bottom-left": [-1, 1], "top-right": [1, -1], "top-left": [-1, -1], right: [1, 0.15], left: [-1, 0.15], below: [0.15, 1], bottom: [0.15, 1], above: [0.15, -1], top: [0.15, -1] };
    let pathReach = 0;
    doc.shots.forEach((sh, i) => {
      const { t0, t1 } = shotSpan[i], span = Math.max(0.1, t1 - t0);
      if (sh.path) {
        const d = DIRS[sh.path], who = ids[(sh.on[0] || doc.cast[0]?.name || "").toLowerCase()], host = p.layers.find((l) => l.id === who) as Animated | undefined;
        if (!d || !host) report.missing.push(`camera path "${sh.path}"` + (host ? "" : " (no character to look at)"));
        else {
          // aim: a close-up looks at the face; wider shots at the shot's own framing point (body and props stay in)
          const close = /close/.test(sh.framing);
          const E = close ? (headWorld(host, p, t0) || [W / 2, H / 2, 0]) : [evalKeys(p.camera.keys.tx, t0, p.camera.base.tx), evalKeys(p.camera.keys.ty, t0, p.camera.base.ty), evalKeys(p.camera.keys.tz, t0, p.camera.base.tz)];
          // the swing is an angle seen from the camera (about 28° across, 16° up / down at amount 1), so it reads at any distance
          const dist0 = evalKeys(p.camera.keys.dist, t0, p.camera.base.dist), amt = sh.pathAmount ?? 1;
          const ox = d[0] * dist0 * Math.tan((28 * Math.PI) / 180) * amt, oy = d[1] * dist0 * Math.tan((16 * Math.PI) / 180) * amt;
          pathReach = Math.max(pathReach, Math.hypot(ox, oy) / dist0);
          // from the side, sweeping in so it arrives straight in front of the face
          const path: VPath = { closed: false, nodes: [
            { x: E[0] + ox, y: E[1] + oy, ix: 0, iy: 0, ox: 0, oy: -oy * 0.55, smooth: true },
            { x: E[0], y: E[1], ix: ox * 0.55, iy: 0, ox: 0, oy: 0, smooth: true }] };
          const S = newShapeLayer("Camera path " + (i + 1), 0, 0, E[2], [path]);
          S.guide = true;
          p.layers.push(S);
          // a shot that glides in (in: punch / move) eases from the last camera instead of jumping to the new path's start
          const glideIn = i > 0 && sh.trans.kind === "move" ? Math.max(0.5, sh.trans.dur * 1.6) : 0;
          (p.camera.paths = p.camera.paths || []).push({ layer: S.id, mode: "target", follow: close ? host.id : null, bank: 0, t0, t1, ...(glideIn ? { blendIn: glideIn } : {}) });
          // it arrives at 80% of the shot and holds (the zoom finishes the move); keep it moving to the end
          const A = (p.camera.keys.along = p.camera.keys.along || []);
          A.push({ t: t0, v: 0, ease: "smooth" }, { t: t0 + span * (sh.zoom ? 0.75 : 1) - 1e-3, v: 1, ease: "hold" });
        }
      }
      if (sh.zoom && sh.zoom > 0) {
        const F = (p.camera.keys.fov = (p.camera.keys.fov || []).filter((k) => k.t < t0 || k.t > t1));
        const f0 = p.camera.base.fov || 40, f1 = (2 * Math.atan(Math.tan((f0 * Math.PI) / 360) / sh.zoom) * 180) / Math.PI;
        F.push({ t: t0, v: f0, ease: "hold" }, { t: t0 + span * 0.7, v: f0, ease: "smooth" }, { t: t1 - 0.05, v: Math.round(f1 * 100) / 100, ease: "hold" });
        F.sort((a, b) => a.t - b.t);
      }
      if (sh.dof) {
        const D = (p.camera.keys.fstop = (p.camera.keys.fstop || []).filter((k) => k.t < t0 || k.t > t1));
        D.push({ t: t0, v: sh.dof, ease: "hold" }); D.sort((a, b) => a.t - b.t);
      } else if (doc.shots.some((q) => q.dof)) (p.camera.keys.fstop = p.camera.keys.fstop || []).push({ t: t0, v: 0, ease: "hold" });
    });
    if (p.camera.keys.fstop) p.camera.keys.fstop.sort((a, b) => a.t - b.t);
    // sets: each shot shows its set (the one it names, or the first); layers at their depth, big enough for every shot
    if (doc.sets.length) {
      const fov = p.camera.base.fov || 40, dist0 = focalFor(fov, H);
      let maxDist = dist0;
      for (const k of p.camera.keys.dist || []) maxDist = Math.max(maxDist, k.v);
      const spans: Record<string, [number, number][]> = {};
      doc.shots.forEach((sh, i) => { const nm = sh.set && setImgs[sh.set] ? sh.set : doc.sets[0].name; const L = (spans[nm] = spans[nm] || []); const last = L[L.length - 1]; if (last && Math.abs(last[1] - shotSpan[i].t0) < 1e-3) last[1] = shotSpan[i].t1; else L.push([shotSpan[i].t0, shotSpan[i].t1]); });
      if (doc.shots.some((q) => q.set && !setImgs[q.set])) report.missing.push("a SHOT names a set that is not defined");
      const layers: ImageLayer[] = [];
      for (const [nm, list] of Object.entries(spans)) for (const [a, b] of list) for (const im of [...(setImgs[nm] || [])].sort((x, y) => y.depth - x.depth)) {
        // a camera path swings the view: bigger backdrops, grown about the ground line so the floor stays under the feet
        const grow = 1 + pathReach * 1.4, gy = p.groundY;
        const cover = Math.max(W / im.w, H / im.h) * ((maxDist + im.depth) / dist0) * 1.12 * grow;
        const y0 = H / 2 + (H * 0.12) * (im.depth / Math.max(1, maxDist)) + im.y * ((dist0 + im.depth) / dist0);
        const span = Object.keys(spans).length > 1 || list.length > 1;
        layers.push({ id: "img_" + Math.random().toString(36).slice(2, 9), kind: "image", name: im.name, visible: true, src: im.src, w: im.w, h: im.h, x: W / 2, y: gy + (y0 - gy) * grow, z: im.depth, scale: cover, fit: "free", ...(span ? { t0: a, t1: b } : {}) });
      }
      p.layers.unshift(...layers);
    }
    // props held in a hand (a sprite sheet plays once on its cue and holds its last frame)
    for (const q of propCues.filter((c) => c.kind === "hold")) {
      const img = propImgs[q.what.toLowerCase()], who = castName(q.who), id = who && ids[who.name.toLowerCase()];
      if (!img || !id) { report.missing.push(`prop "${q.what}" for ${q.who}`); continue; }
      const G = img.grid, cw = G ? img.w / G.cols : img.w, ch = G ? img.h / G.rows : img.h;
      const C = p.layers.find((l) => l.id === id) as CharacterLayer | RigLayer, T = charTypeOf(C);
      const tr = newPropTracks(0, 0);
      tr.ox = [{ t: 0, v: 0 }]; tr.oy = [{ t: 0, v: 0 }];
      tr.scale = [{ t: 0, v: 1 }];          // sized by the grip (hand to hand)
      void T;
      // shown once the hands have come to it (the pose change takes a moment), not mid-swing
      const appear = q.t + 0.35;
      tr.opacity = [{ t: 0, v: 0, ease: "hold" }, { t: appear - 0.08, v: 0, ease: "smooth" }, { t: appear, v: 1, ease: "hold" }];
      const drops = propCues.filter((c) => c.kind === "drop" && c.what.toLowerCase() === q.what.toLowerCase() && c.t > q.t).sort((a, b) => a.t - b.t);
      if (drops[0]) tr.opacity.push({ t: drops[0].t, v: 0, ease: "hold" });
      const play = propCues.find((c) => c.kind === "play" && c.who === q.what.toLowerCase());
      const P: PropLayer = { id: "prop_" + Math.random().toString(36).slice(2, 9), kind: "prop", name: q.what, visible: true, items: [{ kind: "image", src: img.src, w: img.w, h: img.h, m: [1, 0, 0, 1, 0, 0] }], w: cw, h: ch, z: 0, tracks: tr,
        attach: { layer: id, joint: "hands", at: 0.5, order: "between", scaleWith: true }, billboard: true,     // held in both hands: in front of the body, the hands over it
        ...(G ? { sheet: { cols: G.cols, rows: G.rows, frames: G.cols * G.rows, fps: 12, loop: false, hold: true }, start: play ? play.t : 1e6 } : {}) };
      p.layers.push(P);
    }
    // effects on a character's head
    for (const q of propCues.filter((c) => c.kind === "fx")) {
      const fx = FX_PRESETS.find((f) => f.name.toLowerCase() === q.what), who = castName(q.who), id = who && ids[who.name.toLowerCase()];
      if (!fx || !id) continue;
      const tr = newPropTracks(0, 0); tr.ox = [{ t: 0, v: 0 }]; tr.oy = [{ t: 0, v: 0 }];
      p.layers.push({ id: "prop_" + Math.random().toString(36).slice(2, 9), kind: "prop", name: fx.name, visible: true, items: [], w: 140, h: 140, z: 0, tracks: tr, attach: { layer: id, joint: "head", at: 1, order: "front", scaleWith: true }, fx: { ...fx }, start: q.t, ...(fx.blend !== "normal" ? { blend: fx.blend } : {}) } as PropLayer);
    }
    // light: the script's preset, then each shot's (keyed, so the day can turn to night)
    if (doc.light || doc.shots.some((q) => q.light)) {
      // LIGHT: Noon soft   (a shadow style after the preset: soft, cel or bands)
      const styleOf = (v: string) => { const m = /^(.*?)\s+(soft|cel|bands)$/i.exec(v.trim()); return m ? { name: m[1], style: m[2].toLowerCase() as LightLayer["style"] } : { name: v.trim(), style: null }; };
      if (doc.light) doc.light = styleOf(doc.light).name;
      const first = LIGHT_PRESETS.find((q) => q.name.toLowerCase() === (doc.light || doc.shots.find((x) => x.light)!.light!).toLowerCase()) || LIGHT_PRESETS[1];
      const L = newLightLayer(first.name);
      if (lightStyle) L.style = lightStyle;
      const keyed = doc.shots.some((q) => q.light);
      if (keyed) { L.trackAnim = Object.fromEntries(Object.keys(L.tracks).map((k) => [k, true])); }
      doc.shots.forEach((sh, i) => { const nm = sh.light || (i === 0 ? first.name : null); if (nm && keyed) { const pr = LIGHT_PRESETS.find((q) => q.name.toLowerCase() === nm.toLowerCase()); if (pr) applyLightPreset(L, pr.name, shotSpan[i].t0); else report.missing.push(`light "${nm}"`); } });
      p.layers.push(L);
    }
    // music and sound effects
    const audioLayer = (snd: { src: string; name: string; dur: number; peaks: number[] }, start: number, volume: number): AudioLayer => ({ id: "aud_" + Math.random().toString(36).slice(2, 9), kind: "audio", name: snd.name, visible: true, src: snd.src, start, offset: 0, dur: Math.min(snd.dur, Math.max(0.1, total - start + 0.5)), srcDur: snd.dur, volume, peaks: snd.peaks });
    if (sounds.__music) p.layers.push(audioLayer(sounds.__music, 0, doc.music!.volume));
    for (const q of propCues.filter((c) => c.kind === "sfx")) { const snd = sounds[q.what]; if (snd) p.layers.push(audioLayer(snd, q.t, 0.9)); else report.missing.push(`sound "${q.what}"`); }
  });
  useStore.getState().select(null); useStore.getState().setTime(0);
  return report;
}
