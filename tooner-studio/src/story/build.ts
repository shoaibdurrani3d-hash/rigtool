// Script + word timing -> a scene (Phase 9): the cast with faces, background, audio, idle and action
// clips, expressions, lip sync from the word times, captions and shots (camera framing, moves,
// transitions). Runs in the app (Story dialog) and in Tooner Render (command line).
import { groundOf, standOnGround } from "./terrain";
import { SR } from "../core/sr";
import { makeClip, newProject } from "../engine/project";
import { applyShots, newShot } from "../engine/shots";
import { DEFAULT_LIFE } from "../engine/timeline";
import { applyLens, facingYaw, fxFor, objectPositions, placeCast, resolve, shotLights, type B2 } from "./build2";
import { applyFeature, applyMix, gaze, modifier, parseWalk, posture, turnTo, walkSpeed, type Mix, type Walk } from "./behave";
import { applyModifiers } from "./modifiers";
import { applyElastic, parseElastic } from "./elastic";
import { clothLayer } from "./cloth";
import { runPhysics, type EnvColl, type ObjOp, type Release } from "./phys";
import { attachFor, carryWeight, catchGesture, catchPoint, fall, fly, handAt, parseHandOp, pickGesture, reach, throwGesture, type Hand, type HandOp } from "./hands";
import { parseRule, runRules, type Fact, type Rule, type RuleCtx } from "./rules";
import { colorWord } from "./script2";
import { expressionMix, strongest } from "./script2";
import { cameraStateAt, fovFromLens, makeProjector } from "../engine/camera";
import type { ParticleDef } from "../engine/particles";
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
import { charTypeOf, headWorld, jointWorld } from "../engine/render";
import { itemPoints } from "../rig/bones";
import { rigMetrics } from "../rig/rigpose";
import { newShapeLayer } from "../engine/shapes";
import type { VPath } from "../vector/geom";
import type { Animated, Ease, Key, RigLayer, LightLayer } from "../engine/types";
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
export interface BuildReport { contacts?: string[]; duration: number; shots: number; lines: number; actions: string[]; missing: string[]; notes?: string[]; rules?: string[]; notYet?: string[]; shotTimes?: { t0: number; t1: number; label?: string }[] }
// a free object's position from t on (keys before stay, so its place before the hand-off stays)
const putFree = (list: Key<number>[] | undefined, t: number, v: number): Key<number>[] => { const out = (list || []).filter((k) => k.t < t - 1e-4); if (!out.length && list?.length) out.push({ ...list[0], t: 0, ease: "hold" }); out.push({ t, v: Math.round(v * 100) / 100, ease: "linear" }); return out.sort((a, b) => a.t - b.t); };
// Story 2 behaviour words that are layered modifiers (built in Phase 10B), not actions of their own
const MODIFIER = /^(slight[_ ]?)?(sway|swaying|breathe|breathing|blink|blinks|micro[_ ]?blinks?|lean[_ ]?(forward|back(ward)?)?.*|look[_ ]?(at|down|up|around|away).*|gaze.*|head[_ ]?turn.*|occasional[_ ]?.*|slow[_ ]?head[_ ]?turn.*|shocked[_ ]?hold|hold[_ ]?still|nod.*)$/i;

const SYN: Record<string, string> = { flat: "bored", unimpressed: "bored", deadpan: "bored", meh: "bored", grin: "happy", proud: "confident", smile: "happy", joy: "happy", glad: "happy", surprised: "shocked", surprise: "shocked", shock: "shocked", mad: "angry", furious: "rage", afraid: "scared", fear: "scared", frightened: "scared", cry: "crying", sob: "crying", laugh: "laughing", worried: "concerned", worry: "concerned", neutral: "calm", normal: "calm", embarrassed: "shame", shy: "shame", thinking: "pensive", think: "pensive", unsure: "confused", disgust: "disgusted", love: "flirty", sleepy: "tired" };
const emo = (e: string) => { const k = e.toLowerCase().trim(); return SYN[k] || k; };
// "wave" -> the animation (or pose) whose id / name fits best
// words the library calls by another name
const ACTION_SYN: Record<string, string> = { standing: "relaxed", stand: "relaxed", "standing relaxed": "relaxed", "relaxed standing": "relaxed", "standing tense": "nervous", tense: "nervous", "standing hunched": "sad", hunched: "sad", "standing neutral": "anatomical", neutral: "anatomical", "scratch head": "scratch", "head scratch": "scratch", "hands on hips": "akimbo", "arms crossed": "armscrossed", "cross arms": "armscrossed" };
export function findAction(name: string): { kind: "anim" | "pose"; ref: string } | null {
  const q0 = name.toLowerCase().replace(/[_-]+/g, " ").replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim();
  const q = ACTION_SYN[q0] || q0, qs = q.replace(/\s+/g, "");
  if (!q) return null;
  const stem = (w: string) => w.replace(/(ing|ed|s)$/, "").replace(/(.)\1$/, "$1");          // sitting -> sit, legged -> leg
  const words = q.split(" ").filter((w) => w.length > 2).map(stem);
  const A = Object.entries(SR.ANIMS) as [string, { n?: string }][];
  const exact = A.find(([k, v]) => k === qs || (v.n || "").toLowerCase() === q);
  if (exact) return { kind: "anim", ref: exact[0] };
  const part = A.find(([k, v]) => k.startsWith(qs) || (v.n || "").toLowerCase().startsWith(q)) || A.find(([k, v]) => k.includes(qs) || (v.n || "").toLowerCase().includes(q));
  if (part) return { kind: "anim", ref: part[0] };
  const nk = (k: string) => k.toLowerCase().replace(/[^a-z0-9]/g, "");
  const P = Object.keys(SR.POSES).find((k) => nk(k) === qs) || Object.keys(SR.POSES).find((k) => nk(k).includes(qs));
  if (P) return { kind: "pose", ref: P };
  // every word of the name somewhere in a library name, in any order ("standing relaxed" = "Relaxed Standing")
  const hasAll = (n: string) => { const t = n.toLowerCase(); return words.length > 0 && words.every((w) => t.includes(w)); };
  const A2 = A.find(([k, v]) => hasAll(k + " " + (v.n || "")));
  if (A2) return { kind: "anim", ref: A2[0] };
  const P2 = Object.entries(SR.POSES).find(([k, v]) => hasAll(k + " " + ((v as { n?: string }).n || "")));
  return P2 ? { kind: "pose", ref: P2[0] } : null;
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
  const ids: Record<string, string> = {}, faceOf: Record<string, string> = {}, styleNotes: string[] = [];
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
        // a real height in a 3D set (12C): head to toe in metres (given, or 1.25 m for a cartoon character), so doors,
        // windows and furniture fit them; painted backgrounds keep the old frame-relative size
        const has3D = (doc.objects || []).some((o) => o.kind === "set" && /\.(glb|gltf)$/i.test(o.file || "")) || (doc.objects || []).some((o) => /\.(glb|gltf)$/i.test(o.file || ""));
        if (c.height || has3D) {
          // its drawn height (art top to the soles) in the world at its current scale
          const P0 = useStore.getState().project, R0 = P0.layers.find((l) => l.id === id) as RigLayer;
          let top = Infinity; for (const pt of R0.parts) if (pt.visible !== false) for (const q of itemPoints(pt.items)) top = Math.min(top, q[1]);
          const artTall = isFinite(top) ? rigMetrics(R0).groundArt - top : 0, want = (c.height || 1.25) * (doc.units || P0.units || 180);
          if (artTall > 1) useStore.getState().updateLayer(id, (l) => { const R = l as RigLayer; R.scale = Math.round((want / artTall) * 1000) / 1000; });   // (world px per art unit)
        }
        if (c.face === "kit") { await useStore.getState().addFaceKit(null, null, id); faceOf[id] = useStore.getState().selection!; addWobble(faceOf[id]); for (const st of (c.opts || []).filter((o) => !/^(still|life)$/.test(o))) useStore.getState().updateLayer(faceOf[id], (l) => { if (!styleFaceKit(l as FaceKitLayer, st)) styleNotes.push(`${c.name}: face style "${st}" is not one there is (kiwi)`); }); }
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
    if (c.face === "kit") { await useStore.getState().addFaceKit(null, null, id); faceOf[id] = useStore.getState().selection!; addWobble(faceOf[id]); for (const st of (c.opts || []).filter((o) => !/^(still|life)$/.test(o))) useStore.getState().updateLayer(faceOf[id], (l) => { if (!styleFaceKit(l as FaceKitLayer, st)) styleNotes.push(`${c.name}: face style "${st}" is not one there is (kiwi)`); }); }
    else if (c.face === "legacy") { useStore.getState().addFaceNow("", id); faceOf[id] = useStore.getState().selection!; }   // (faces are loaded above)
  }
  // when each line is said: the aligned audio, or the text at a speaking pace
  const lines = dialogue(doc);
  const T = timing && timing.words.length ? timing : null;
  const lineTime: { t0: number; t1: number; words: AlignWord[] }[] = [];
  const shotSpan: { t0: number; t1: number }[] = [];
  let cursor = 0.3, li = 0;
  const events: { who: string; t: number; t1: number; action?: string; emotion?: string; cut?: boolean; range?: boolean; mix?: Mix[]; over?: number; ease?: Ease; feature?: string; noTravel?: boolean; walk?: number; pulse?: number }[] = [];
  // Story 2 behaviour (10B): layered modifiers, gaze, turns, walks, blinks
  const mods: { who: string; w: string; t: number; t1: number }[] = [];
  const gazes: { who: string; target: string; mode: "eyes" | "head" | "body"; t: number; t1: number }[] = [];
  const turns: { who: string; target: string; t: number }[] = [];
  const walks: (Walk & { ev: number })[] = [];
  const blinkAt: { who: string; t: number }[] = [];
  const facts: Fact[] = [];             // what happens, for the RULES (10B)
  const handOps: HandOp[] = [];
  const releases: Release[] = [];
  let physContacts: import("./phys").PhysOut["contacts"] = [];
  const repicks: { L: Animated; O: PropLayer; hand: Hand; t: number; heavy: number }[] = [];   // picked up again after a flight (10E)        // objects let go of (thrown at something, dropped): physics flies them (10D)
  const objOps: ObjOp[] = [];            // object events: drive, push, kick, fall (10D)         // holding, picking up, dropping, giving, throwing, putting down (10C)
  const cueEv: { who: string; what: string; t: number; shot: number; t1?: number; cut?: boolean }[] = [];
  const notes: string[] = [], notYet: string[] = [];
  report.notes = notes; report.notYet = notYet;
  notes.push(...styleNotes);
  for (const s of doc.shots) {
    const s0 = shotSpan.length ? shotSpan[shotSpan.length - 1].t1 : 0;
    if (!T) cursor = Math.max(cursor, s0 + 0.25);
    let lastEnd = s0;
    for (const it of s.items) {
      if (it.kind === "pause") { cursor += it.dur; lastEnd = Math.max(lastEnd, cursor); continue; }
      if (it.kind === "timed" && !doc.cast.some((q) => q.name.toLowerCase() === it.who.toLowerCase()) && (doc.objects || []).some((q) => q.name.toLowerCase() === it.who.toLowerCase())) {
        objOps.push({ who: it.who, what: it.what, t: s0 + it.t0, t1: it.t1 !== undefined ? s0 + it.t1 : undefined });
        if (!s.dur) lastEnd = Math.max(lastEnd, s0 + (it.t1 ?? it.t0 + 0.5));
        continue;
      }
      if (it.kind === "timed") {
        // Story 2: at a time in the shot
        cueEv.push({ who: it.who, what: it.what, t: s0 + it.t0, t1: it.t1 !== undefined ? s0 + it.t1 : undefined, shot: doc.shots.indexOf(s), cut: true });
        if (!s.dur) lastEnd = Math.max(lastEnd, s0 + (it.t1 ?? it.t0 + 0.5));
        continue;
      }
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
    if (doc.version === 2 && doc.shots[i].dur) continue;
    const firstNext = doc.shots[i + 1].items.find((q) => q.kind === "line");
    if (!firstNext) continue;
    const idx = lines.indexOf(firstNext as (typeof lines)[number]);
    const start = Math.max(shotSpan[i].t0 + 0.3, lineTime[idx].t0 - 0.2);
    shotSpan[i].t1 = start; shotSpan[i + 1].t0 = start;
    if (shotSpan[i + 1].t1 < start + 0.5) shotSpan[i + 1].t1 = start + 0.5;
  }
  // Story 2: each character's start state (pose, expression) at the shot's start, end state near its end
  doc.shots.forEach((s, i) => {
    const sp = shotSpan[i];
    for (const ch of s.chars || []) {
      if (ch.start?.pose) events.push({ who: ch.name, t: sp.t0, t1: sp.t1, action: ch.start.pose, cut: true, range: true });
      if (ch.start?.expression) { const e = strongest(ch.start.expression); if (e) events.push({ who: ch.name, t: sp.t0, t1: sp.t1, emotion: e, mix: expressionMix(ch.start.expression), over: 0.05 }); }
      if (ch.end?.expression && !/^same$/i.test(ch.end.expression)) { const e = strongest(ch.end.expression); if (e) events.push({ who: ch.name, t: Math.max(sp.t0, sp.t1 - 0.45), t1: sp.t1, emotion: e, mix: expressionMix(ch.end.expression) }); }
      // end position different from the start: walk there at the end of the shot (length from the distance, worked out when placed)
      if (ch.end?.position && !/^same$/i.test(ch.end.position)) { walks.push({ who: ch.name, t0: sp.t1, t1: sp.t1, to: ch.end.position, run: false, src: ch.src, shot: i, ev: events.length, endOfShot: true } as Walk & { ev: number }); events.push({ who: ch.name, t: sp.t1, t1: sp.t1, action: "walk", cut: true, range: true, noTravel: true, walk: walks.length - 1 }); }
      if (ch.end?.pose && !/^same$/i.test(ch.end.pose)) events.push({ who: ch.name, t: Math.max(sp.t0, sp.t1 - 0.7), t1: sp.t1, action: ch.end.pose, cut: true, range: true });
    }
    for (const e of s.events || []) if (!/^(?:at\s+)?[\d.]+\s*s?\s*(?:[-–]\s*[\d.]+\s*s?)?\s*:\s*\w+\s/i.test(e.text) || !doc.cast.some((q) => new RegExp("^(?:at\\s+)?[\\d.]+\\s*s?\\s*(?:[-–]\\s*[\\d.]+\\s*s?)?\\s*:\\s*" + q.name + "\\s", "i").test(e.text))) notYet.push(`line ${e.src}: event "${e.text.split("\n")[0].slice(0, 60)}" (interactions and physics: Phase 10C / 10D)`);
    if (s.post?.length) notYet.push(`shot ${i + 1}: post ${s.post.join(" + ")} (Phase 10E)`);
  });
  report.shotTimes = shotSpan.map((q, i) => ({ ...q, label: doc.shots[i].label }));
  const total = Math.max(shotSpan.length ? shotSpan[shotSpan.length - 1].t1 : 1, assets.audio ? assets.audio.dur : 0, lineTime.length ? lineTime[lineTime.length - 1].t1 + 0.5 : 1);
  report.duration = total; report.lines = lineTime.length;
  // word cues: expressions and actions for the cast, props, sounds and effects
  const castName = (n: string) => doc.cast.find((c) => c.name.toLowerCase() === n.toLowerCase());
  const propNames = new Set(doc.props.map((q) => q.name));
  const emoNames = new Set([...EXPRESSION_NAMES, ...Object.keys(SYN)]);
  const propCues: { kind: "hold" | "play" | "drop" | "fx" | "sfx"; who: string; what: string; t: number }[] = [];
  for (const c of cueEv) {
    let w = c.what.toLowerCase().trim();
    const who = c.who.trim();
    let m: RegExpExecArray | null;
    if (c.cut) {
      // Story 2 behaviour: "expr:" mixes, "(right_hand)" details, layered modifiers
      const t1c = c.t1 ?? c.t + 1.5;
      // expression mixes and changes over time: "-> worried 60, sad 40 over 0.4s (overshoot)"
      if (w.startsWith("expr:") && !w.slice(5).trim().startsWith("->") && !expressionMix(w.slice(5)).every((q) => emoNames.has(q.name.replace(/_/g, " ")) || emoNames.has(emo(q.name.replace(/_/g, " "))))) w = w.slice(5).trim();     // "lean_forward 0.3" is not an expression
      if (w.startsWith("expr:")) {
        const x = w.slice(5), mix = expressionMix(x), over = Number(/over\s+([\d.]+)/.exec(x)?.[1] ?? NaN), ez = /\b(overshoot|bouncy|elastic|snappy|anticipate|linear|smooth)\b/.exec(x)?.[1] as Ease | undefined;
        if (mix.length) events.push({ who, t: c.t, t1: c.t + 99, emotion: strongest(x), mix, over: isFinite(over) ? over : undefined, ease: ez });
        continue;
      }
      // a short expression that returns to what was there: "pulse happy 60 0.8s", "smile 0.8s"
      if ((m = /^(?:pulse\s+)?(.+?)\s+([\d.]+)\s*s$/.exec(w)) && expressionMix(m[1]).length && expressionMix(m[1]).every((q) => emoNames.has(q.name.replace(/_/g, " ")) || emoNames.has(emo(q.name)))) {
        const mix = expressionMix(m[1]).map((q) => ({ ...q, name: emo(q.name.replace(/_/g, " ")) }));
        events.push({ who, t: c.t, t1: c.t + Number(m[2]), emotion: mix[0].name, mix, pulse: Number(m[2]) } as (typeof events)[number]);
        continue;
      }
      // one feature: "eyes: shocked", "mouth -> smile", "brows angry"
      if ((m = /^(eyes?|brows?|mouth|lips)\s*(?:->|:)?\s*([a-z_ ]+?)(?:\s+\d+%?)?$/.exec(w))) { events.push({ who, t: c.t, t1: c.t + 99, emotion: emo(m[2].trim()), feature: m[1] }); continue; }
      // gaze: "gaze Ann", "look_at Bob (head)", "watch Fire", "looks at Ann (eyes)"
      if ((m = /^(?:gaze(?:s)?(?:\s+at)?|look(?:s|ing)?[_ ]at|watch(?:es|ing)?|stare(?:s)?[_ ]at|glance(?:s)?[_ ]at)\s+(\w+)\s*(?:\((eyes|head|body)(?:\s+only)?\))?/.exec(w))) { gazes.push({ who, target: m[1], mode: (m[2] as "eyes" | "head" | "body") || (/glance/.test(w) ? "eyes" : "head"), t: c.t, t1: t1c }); continue; }
      // turning the body: "turn to Ann", "turns_face to Bob", "face Fire"
      if ((m = /^(?:turn(?:s)?(?:[_ ]face)?|face(?:s)?|turn(?:s)?[_ ]around[_ ]to)\s+(?:to(?:ward(?:s)?)?\s+)?(\w+)$/.exec(w))) { turns.push({ who, target: m[1], t: c.t }); continue; }
      // hands (10C): hold / pick up / drop / give / throw / put down an object
      const ho = parseHandOp(who, c.what, c.t);
      if (ho) {
        handOps.push(ho);
        if (ho.kind === "throw") { const a = findAction("throw") || findAction("toss"); if (a) events.push({ who, t: Math.max(0, c.t - 0.45), t1: c.t + 0.4, action: a.ref, cut: true, range: true }); }
        continue;
      }
      // hitting / touching something: "hit Anvil with Hammer", "hammers Anvil", "kick Ball", "touch Ann"
      if ((m = /^(hit|hits|strike|strikes|hammer|hammers|punch|punches|kick|kicks|touch|touches|tap|taps|poke|pokes|knock|knocks)\s+(?:the\s+)?(\w+)(?:\s+with\s+(?:the\s+|a\s+)?(\w+))?$/.exec(w.replace(/\s*\([^)]*\)\s*/g, " ").trim()))) {
        const verb = m[1], soft = /touch|tap|poke/.test(verb);
        const anim = findAction(/kick/.test(verb) ? "kick" : /punch/.test(verb) ? "punch" : soft ? "point" : "hammer") || findAction("punch");
        if (anim) events.push({ who, t: c.t, t1: c.t1 ?? c.t + 0.9, action: anim.ref, cut: true, range: true });
        facts.push({ type: soft ? "touches" : "hits", who, target: m[2], with: m[3], t: c.t + (soft ? 0.25 : 0.32) });
        continue;
      }
      // walking: "walk to Ann", "run from left_of_frame to Car | speed: fast"
      // (notes in brackets are dropped, coordinates "(x, 0, z)" kept)
      const wk = parseWalk(c.what.replace(/\s*\((?!\s*-?[\d.]+\s*,)[^)]*\)\s*/g, " "));
      if (wk) { walks.push({ who, t0: c.t, t1: c.t1 ?? c.t, to: wk.to, from: wk.from, run: wk.run, style: [wk.style, wk.speed].filter(Boolean).join(" "), arrive: wk.arrive, src: 0, shot: c.shot, ev: events.length }); events.push({ who, t: c.t, t1: c.t1 ?? c.t + 2, action: wk.run ? "run" : "walk", cut: true, range: true, noTravel: true, walk: walks.length - 1 }); continue; }
      if (/^(blink|blinks|micro[_ ]?blinks?)$/.test(w)) { blinkAt.push({ who, t: c.t }); if (c.t1) for (let q = c.t + 1.3; q < c.t1; q += 1.6) blinkAt.push({ who, t: q }); continue; }
      w = w.replace(/\s*\([^)]*\)\s*/g, " ").trim();
      if (MODIFIER.test(w) || /^(posture|nod|shake[_ ]head|head[_ ]turn|shiver|tremble)/.test(w)) { mods.push({ who, w, t: c.t, t1: t1c }); continue; }
      if (/^(idle[_ ]talk|talk(ing)?|speak(ing)?|idle[_ ]?chat)$/.test(w)) w = "talk";
      if (/^(idle|stand[_ ]?idle|sit[_ ]?idle|sad[_ ]?idle)$/.test(w)) w = /sit/.test(w) ? "sit" : "idle";
    }
    if (/^sfx$/i.test(who) || /^sfx\s/i.test(w)) propCues.push({ kind: "sfx", who, what: w.replace(/^sfx\s+/, ""), t: c.t });
    else if (propNames.has(who.toLowerCase())) propCues.push({ kind: /drop|hide|away/.test(w) ? "drop" : "play", who: who.toLowerCase(), what: w, t: c.t });
    else if ((m = /^(?:play|open)\s+(.+)$/.exec(w)) && propNames.has(m[1])) propCues.push({ kind: "play", who: m[1], what: w, t: c.t });
    else if ((m = /^(?:hold|holds|take|takes|grab|grabs|show)\s+(.+)$/.exec(w))) propCues.push({ kind: "hold", who, what: m[1].trim(), t: c.t });
    else if ((m = /^(?:drop|hide|puts? away)\s+(.+)$/.exec(w))) propCues.push({ kind: "drop", who, what: m[1].trim(), t: c.t });
    else if (!castName(who)) report.missing.push(`cue {${c.who}: ${c.what}}: "${c.who}" is not in the cast`);
    else if (emoNames.has(w) || emoNames.has(emo(w))) events.push({ who, t: c.t, t1: c.t + 99, emotion: w });
    else if (FX_PRESETS.some((f) => f.name.toLowerCase() === w)) propCues.push({ kind: "fx", who, what: w, t: c.t });
    else events.push({ who, t: c.t, t1: c.t1 ?? c.t + 1.2, action: w, cut: c.cut, range: c.t1 !== undefined });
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
  const modelSrc: Record<string, string> = {};     // 3D models (glTF / GLB) by object name
  for (const P of doc.props) {
    const f = file(P.file); if (!f) continue;
    if (/\.(glb|gltf)$/i.test(P.file)) { modelSrc[P.name] = f.src; continue; }
    const k = await keyOut(f.src), grid = await detectGrid(P.file, k.src);
    propImgs[P.name] = { src: k.src, w: k.w, h: k.h, grid };
  }
  const sounds: Record<string, { src: string; name: string; dur: number; peaks: number[] }> = {};
  const loadSound = async (n: string, f?: { src: string; name: string }) => { if (!f) return; const b = await bufferOf(f.src); if (b) sounds[n] = { src: f.src, name: f.name, dur: b.duration, peaks: peaksOf(b) }; else report.missing.push(`sound "${f.name}" could not be read`); };
  for (const q of doc.sfx) await loadSound(q.name, file(q.file));
  if (doc.music) await loadSound("__music", file(doc.music.file));
  if (assets.audio) { useStore.getState().setTime(0); useStore.getState().addAudio(assets.audio.src, assets.audio.name, assets.audio.dur, assets.audio.peaks); }
  // 3D models' collision boxes (sets: every mesh; props: the whole model), worked out before the scene is built
  let MMmod: typeof import("../engine/models") | null = null;
  const envColl: EnvColl[] = [], modelBoxes: Record<string, { all: { min: [number, number, number]; max: [number, number, number] }; size: number }> = {};
  const setFiles = (doc.objects || []).filter((o) => o.kind === "set" && o.file && /\.(glb|gltf)$/i.test(o.file));
  if (doc.version === 2 && (setFiles.length || Object.keys(modelSrc).length)) {
    try {
      const MM = await import("../engine/models"); MMmod = MM;
      for (const o of setFiles) {
        const f = file(o.file!); if (!f) continue;
        await MM.loadModel(f.src);
        const mb = MM.meshBoxes(f.src), mu = MM.modelUnits(f.src);
        if (!mb || !mu || /off|no|none/i.test(o.opts.collider || "")) continue;
        const sp = (o.opts.spot || o.opts.center || "").split(/[\s,]+/).filter(Boolean).map(Number);
        const ax = sp.length >= 2 ? sp[0] : 0, az = sp.length >= 2 ? sp[sp.length - 1] : 0;
        // (the terrain itself, the ground and hills, is a surface (11A), not boxes: only rocks, trees, houses are)
        const tm = MM.terrainMeshes(f.src), allB = MM.meshBoxes(f.src, false)!;
        envColl.push({ name: o.name, boxes: allB.boxes.filter((_, i) => !tm.has(i)), ground: sp.length >= 3 ? sp[1] : MM.groundAt(f.src, ax, az) ?? 0, units: mu.size });
      }
      for (const src of Object.values(modelSrc)) { await MM.loadModel(src); const mb = MM.meshBoxes(src, false), mu = MM.modelUnits(src); if (mb && mu) modelBoxes[src] = { all: mb.all, size: mu.size }; }
    } catch (e) { notes.push("3D colliders: " + (e as Error).message); }
  }
  useStore.getState().commit((p: Project) => {
    p.duration = Math.ceil(total);
    // Story 2: where everyone stands, faces and who is in each shot, first (walks and gaze start from there)
    const b2: B2 = { doc, p, ids, spans: shotSpan, W, H, note: (q) => notes.push(q) };
    const objPos = objectPositions(b2);
    if (doc.version === 2) placeCast(b2, objPos);
    // 3D sets (CAST: Park = set (park.glb) | size: 50m | spot: 0, 2 | turn: 30): the whole model stands in the world,
    // its spot (a point in the model's own units, on its ground) under the middle of the stage; drawn behind everything
    for (const o of doc.objects || []) {
      if (o.kind !== "set" || !o.file) continue;
      const f = file(o.file); if (!f) continue;
      if (!/\.(glb|gltf)$/i.test(o.file)) { (report.notYet ||= []).push(`set "${o.name}": only glTF / GLB models for now`); continue; }
      const sp = (o.opts.spot || o.opts.center || "").split(/[\s,]+/).filter(Boolean).map(Number);
      const anchor = sp.length >= 2 && sp.every(isFinite) ? { x: sp[0], z: sp[sp.length - 1], ...(sp.length >= 3 ? { y: sp[1] } : {}) } : { x: 0, z: 0 };
      const at = (o.opts.at || "").split(/[\s,]+/).filter(Boolean).map(Number);
      const tr = newPropTracks(W / 2 + (at[0] || 0) * (doc.units || 180), p.groundY);
      tr.ry = [{ t: 0, v: Number(o.opts.turn || o.opts.rot || 0) || 0 }];
      p.layers.unshift({ id: "prop_" + Math.random().toString(36).slice(2, 9), kind: "prop", name: o.name, visible: true, items: [], w: 100, h: 100, z: (at[1] || 0) * (doc.units || 180), tracks: tr,
        model: { src: f.src, size: (o.size || 30) * (doc.units || 180), anchor, env: true, ...(o.opts.clear ? { clear: /off|no/i.test(o.opts.clear) ? 0 : Number(o.opts.clear) || 0.6 } : {}) } } as PropLayer);
      p.background = (o.opts.sky && (colorWord(o.opts.sky) || o.opts.sky)) || "#a8d4ee";
    }
    // where the feet are on a 3D set's terrain (again after walks and hands, below): the cameras frame them there
    if (doc.version === 2) standOnGround(p, groundOf(p, MMmod));
    // walks: from where they are to where they go, as long as the distance takes at their pace
    for (const wk of walks) {
      const L = p.layers.find((l) => l.id === ids[wk.who.toLowerCase()]) as Animated | undefined;
      if (!L) { report.missing.push(`walk: "${wk.who}" is not in the cast`); continue; }
      const sp = shotSpan[wk.shot] || shotSpan[0];
      const at0 = { x: evalKeys(L.x, wk.t0, W / 2), z: evalKeys(L.z, wk.t0, 0) };
      const from = wk.from ? resolve(b2, wk.from, wk.shot, objPos[wk.shot]) || at0 : at0;
      const to = resolve(b2, wk.to, wk.shot, objPos[wk.shot], from);
      if (!to) { notes.push(`${wk.who}: walk to "${wk.to}" not understood`); continue; }
      const dist = Math.hypot(to.x - from.x, to.z - from.z) / (doc.units || 180), v = walkSpeed(wk.run, wk.style);
      let dur = wk.t1 > wk.t0 + 0.05 ? wk.t1 - wk.t0 : Math.max(0.6, dist / v);
      if ((wk as { endOfShot?: boolean }).endOfShot) { dur = Math.min(Math.max(0.6, dist / v), Math.max(0.6, sp.t1 - sp.t0 - 0.3)); wk.t0 = sp.t1 - dur - 0.15; }
      wk.t1 = wk.t0 + dur;
      const e = events[wk.ev]; if (e) { e.t = wk.t0; e.t1 = wk.t1; }
      // position: from -> to (eased start and stop), facing into the path, then the arrival
      L.x = [...(L.x || []).filter((k) => k.t < wk.t0 - 1e-3 || k.t > wk.t1 + 1e-3), { t: wk.t0, v: from.x, ease: "smooth" as Ease }, { t: wk.t1, v: to.x, ease: "hold" as Ease }].sort((a, b) => a.t - b.t);
      L.z = [...(L.z || []).filter((k) => k.t < wk.t0 - 1e-3 || k.t > wk.t1 + 1e-3), { t: wk.t0, v: from.z, ease: "smooth" as Ease }, { t: wk.t1, v: to.z, ease: "hold" as Ease }].sort((a, b) => a.t - b.t);
      const dx = to.x - from.x, dz = to.z - from.z;
      if (Math.hypot(dx, dz) > 1) {
        const yaw0 = evalKeys(L.yaw, wk.t0, L.kind === "character" ? 90 : 0);
        const along = L.kind === "rig" && L.depth !== "3d" ? (dx >= 0 ? 0 : 180) : (Math.atan2(-dz, dx) * 180) / Math.PI;
        turnTo(L, along, wk.t0, 0.25);
        if (L.kind === "character") turnTo(L, yaw0 === along ? 90 : yaw0, wk.t1, 0.35);
        else turnTo(L, yaw0, wk.t1, 0.2);
      }
      facts.push({ type: "arrives", who: wk.who, target: wk.to.replace(/^.*\s(\w+)(\s+[\d.]+m?)?$/, "$1"), t: wk.t1 });
      if (wk.arrive) events.push({ who: wk.who, t: wk.t1, t1: wk.t1 + 1.5, action: wk.arrive, cut: true });
    }
    if (doc.units) p.units = doc.units;
    // layered behaviour (Story 2, 10B): modifiers, turning to face, gaze, blinks
    function applyBehaviour() {
      const layerOf = (n: string) => p.layers.find((l) => l.id === ids[n.toLowerCase()]) as Animated | undefined;
      const shotAt = (t: number) => Math.max(0, shotSpan.findIndex((q) => t >= q.t0 - 1e-6 && t < q.t1));
      const posOf = (n: string, t: number): { x: number; y: number; z: number } | null => {
        const L = layerOf(n);
        if (L) { const T = charTypeOf(L), Hh = ((T?.ul || 60) + (T?.ll || 60) + (T?.spine || 60) + (T?.headR || 30) * 2) * (L.scale || 1); return { x: evalKeys(L.x, t, W / 2), y: (L.gy?.length ? evalKeys(L.gy, t, p.groundY) : p.groundY) - Hh * 0.85, z: evalKeys(L.z, t, 0) }; }
        const o = objPos[shotAt(t)]?.[n.toLowerCase()];
        return o ? { x: o.x, y: p.groundY - 60, z: o.z } : null;
      };
      const sideOf = (L: Animated, t: number) => { const y = evalKeys(L.yaw, t, L.kind === "character" ? 90 : 0); return L.kind === "rig" && L.depth !== "3d" ? (Math.abs(((y % 360) + 360) % 360 - 180) < 90 ? -1 : 1) : Math.cos((y * Math.PI) / 180) >= 0 ? 1 : -1; };
      for (const m of mods) { const L = layerOf(m.who); if (!L) continue; if (!modifier(L, m.w, m.t, m.t1, sideOf(L, m.t))) notes.push(`${m.who}: "${m.w}" at ${m.t.toFixed(2)} s is not a modifier there is`); }
      for (const tn of turns) {
        const L = layerOf(tn.who), me = posOf(tn.who, tn.t), sh = shotAt(tn.t);
        if (!L || !me) continue;
        const y = facingYaw(b2, L, tn.target, sh, objPos[sh], me);
        if (y === null) { notes.push(`${tn.who}: turn to "${tn.target}": nothing by that name`); continue; }
        turnTo(L, y, tn.t);
        facts.push({ type: "turns_face", who: tn.who, target: tn.target, t: tn.t });
      }
      for (const g of gazes) {
        const L = layerOf(g.who), me = posOf(g.who, g.t), to = posOf(g.target, g.t), sh = shotAt(g.t);
        if (!L || !me || !to) { notes.push(`${g.who}: look at "${g.target}": nothing by that name`); continue; }
        const F = p.layers.find((l) => l.id === faceOf[L.id]);
        if (g.mode === "body") { const y = facingYaw(b2, L, g.target, sh, objPos[sh], me); if (y !== null) turnTo(L, y, g.t); }
        gaze(F && F.kind === "facekit" ? F : null, L, g.mode, to.x - me.x, (to.y - me.y) * 0.6, g.t, g.t1);
        facts.push({ type: "looks_at", who: g.who, target: g.target, t: g.t });
      }
      for (const b of blinkAt) { const L = layerOf(b.who), F = L && p.layers.find((l) => l.id === faceOf[L.id]); if (F && F.kind === "facekit") F.blinks = [...(F.blinks || []), { id: "bk" + Math.random().toString(36).slice(2, 7), t: b.t, frames: 6 }]; }
    }
    // objects in hands: parent switches at the contact, the arm reaching, drops and throws flying
    function applyHands() {
      const U = doc.units || 180, gy = p.groundY;
      const layerOf = (n: string) => p.layers.find((l) => l.id === ids[n.toLowerCase()]) as Animated | undefined;
      const shotAt = (t: number) => Math.max(0, shotSpan.findIndex((q) => t >= q.t0 - 1e-6 && t < q.t1));
      const byObj = new Map<string, HandOp[]>();
      for (const o of [...handOps].sort((a, b) => a.t - b.t)) { const k = o.what.toLowerCase(); byObj.set(k, [...(byObj.get(k) || []), o]); }
      for (const [nm, ops] of byObj) {
        const def = (doc.objects || []).find((q) => q.name.toLowerCase() === nm), img = propImgs[nm];
        // anything can be held: a picture / SVG / sprite sheet, a 3D model, a particle effect
        const msrc = modelSrc[nm], fxd = !img && !msrc && def?.kind === "effect" ? fxFor(def.fx || def.name) : null;
        let O = p.layers.find((l): l is PropLayer => l.kind === "prop" && l.name.toLowerCase() === nm && (!!fxd || !l.fx));
        if (!O && !img && !msrc && !fxd) { report.missing.push(`object "${nm}" (no picture, model or effect for it: add it to the CAST with a file)`); continue; }
        const kindOf = msrc ? "model" : fxd ? "fx" : "image";
        const cw = img ? (img.grid ? img.w / img.grid.cols : img.w) : O ? O.w : 100, ch = img ? (img.grid ? img.h / img.grid.rows : img.h) : O ? O.h : 100;
        const scale = kindOf === "image" ? ((def?.size || 0.3) * U) / Math.max(cw, ch) : 1, halfH = kindOf === "image" ? (ch * scale) / 2 : 0;
        if (!O) {
          // not placed in the scene: it appears in the first holder's hand
          const first = ops[0], L = layerOf(first.who);
          if (!L) { report.missing.push(`hands: "${first.who}" is not in the cast`); continue; }
          O = { id: "prop_" + Math.random().toString(36).slice(2, 9), kind: "prop", name: def?.name || nm, visible: true, items: img ? [{ kind: "image", src: img.src, w: img.w, h: img.h, m: [1, 0, 0, 1, 0, 0] }] : [], w: cw, h: ch, z: 0, tracks: newPropTracks(W / 2, gy - halfH), attach: attachFor(L.id, first.hand), billboard: true,
            ...(msrc ? { model: { src: msrc, size: (def?.size || 0.3) * U } } : {}), ...(fxd ? { fx: { ...fxd }, start: 0, ...(fxd.blend !== "normal" ? { blend: fxd.blend } : {}), ...(/trail/i.test(def?.opts.mode || "") ? { fxMode: "trail" } : {}) } : {}) } as PropLayer;
          O.tracks.opacity = [{ t: 0, v: 0, ease: "hold" }, { t: first.t, v: 1, ease: "hold" }];
          p.layers.push(O);
        }
        O.tracks.scale = [{ t: 0, v: Math.round(scale * 1000) / 1000 }];
        // where the hand holds it: grip point (fractions of the picture) and a turn
        const gm = /\(?\s*([\d.]+)\s*,\s*([\d.]+)\s*\)?/.exec(def?.opts.grip || ""), gx = gm ? Number(gm[1]) : 0.5, gyf = gm ? Number(gm[2]) : 0.5;
        if (kindOf === "image") { O.tracks.ox = [{ t: 0, v: Math.round((0.5 - gx) * cw * scale) }]; O.tracks.oy = [{ t: 0, v: Math.round((0.5 - gyf) * ch * scale) }]; }
        else if (kindOf === "model") { const sz = (def?.size || 0.3) * U; O.tracks.ox = [{ t: 0, v: Math.round((0.5 - gx) * sz * 0.6) }]; O.tracks.oy = [{ t: 0, v: Math.round(sz * gyf) }]; }   // a model stands on its base: the hand holds it at the grip height
        if (def?.opts.rot) O.tracks.rot = [{ t: 0, v: Number(/-?[\d.]+/.exec(def.opts.rot)?.[0] || 0) }];
        const parents = (O.parents = O.parents || []);
        let holder: { L: Animated; who: string; hand: Hand } | null = O.attach ? { L: p.layers.find((l) => l.id === O!.attach!.layer) as Animated, who: ops[0].who, hand: ops[0].hand } : null;
        // weight (10D): mass in kg -> 0 (light) .. 1 (as heavy as can be carried), and who carried it when
        const kg = Number(/[\d.]+/.exec(def?.opts.mass || def?.opts.weight || "")?.[0] || 0), heavy = Math.max(0, Math.min(1, (kg - 3) / 37));
        const freeAt = (t: number): [number, number, number] => [evalKeys(O!.tracks.x, t, W / 2), evalKeys(O!.tracks.y, t, gy - halfH), evalKeys(O!.tracks.z, t, O!.z)];
        const posOf = (n: string, t: number): [number, number, number] | null => { const L = layerOf(n); if (L) return handAt(L, p, t, "R") || [evalKeys(L.x, t, W / 2), gy - U, evalKeys(L.z, t, 0)]; const q = objPos[shotAt(t)]?.[n.toLowerCase()]; if (!q) return null; const d2 = (doc.objects || []).find((x) => x.name.toLowerCase() === n.toLowerCase()); return [q.x, gy - (d2?.size || 0.8) * U * 0.9, q.z]; };
        const toFree = (t: number, at: [number, number, number]) => { parents.push({ t, to: null }); O!.tracks.x = putFree(O!.tracks.x, t, at[0]); O!.tracks.y = putFree(O!.tracks.y, t, at[1]); O!.tracks.z = putFree(O!.tracks.z, t, at[2]); };
        for (const op of ops) {
          const L = layerOf(op.who);
          if (!L) { report.missing.push(`hands: "${op.who}" is not in the cast`); continue; }
          // the hand that lets go: the one named, else the one holding it (no surprise swap to the right hand)
          const releasing = op.kind === "drop" || op.kind === "give" || op.kind === "throw" || op.kind === "put";
          const hand: Hand = releasing && !op.handSet && holder && holder.L === L ? holder.hand : op.hand;
          const side = hand === "L" ? "L" : "R";
          // named a different hand than the one holding it: pass it across first
          if (releasing && op.handSet && holder && holder.L === L && holder.hand !== hand) {
            const ts = Math.max(0, op.t - 0.45);
            const mid = handAt(L, p, ts, holder.hand);
            if (mid) reach(L, p, side, mid, ts, 0.3, 0.2);
            parents.push({ t: ts, to: attachFor(L.id, hand) });
            holder = { L, who: op.who, hand };
          }
          const rh0: Hand = op.toHand || "R", rh = rh0, rside = rh === "L" ? "L" : "R";
          if (op.kind === "hold" || op.kind === "pick") {
            if (!holder && !(op === ops[0] && O.attach)) {
              const flown = [...releases].reverse().find((q) => q.O === O && q.until === undefined);
              if (flown) {
                // it was thrown / dropped: its flight ends here, and the reach goes to where physics leaves it (after physics)
                flown.until = op.t;
                repicks.push({ L, O, hand, t: op.t, heavy });
              } else {
                const at = freeAt(op.t);
                if (op.kind === "pick" || parents.length || !O.attach) pickGesture(L, p, hand, at, op.t, heavy);
              }
              parents.push({ t: op.t, to: attachFor(L.id, op.hand) });
            }
            holder = { L, who: op.who, hand: op.hand };
            facts.push({ type: "picks", who: op.who, target: nm, t: op.t });
          } else if (op.kind === "drop") {
            const from = holder ? handAt(holder.L, p, op.t, holder.L === L ? hand : holder.hand) : null;
            if (!from) continue;
            toFree(op.t, from);
            // a real fall (physics): it lands, bounces, rolls, hits what is below it
            releases.push({ O, name: def?.name || nm, t: op.t, from: kindOf === "model" ? [from[0], from[1] - (def?.size || 0.3) * U * 0.5, from[2]] : from, vel: [0, 0, 0], thrower: L.id, spin: 30 });
            facts.push({ type: "drops", who: op.who, target: nm, t: op.t });
            holder = null;
          } else if (op.kind === "give" && op.to) {
            const R = layerOf(op.to);
            if (!R) { report.missing.push(`give: "${op.to}" is not in the cast`); continue; }
            const a = handAt(L, p, op.t, hand) || freeAt(op.t), b = handAt(R, p, op.t, rh) || a, mid: [number, number, number] = [(a[0] + b[0]) / 2, Math.min(a[1], b[1]) - 0.05 * U, (a[2] + b[2]) / 2];
            reach(L, p, side, mid, op.t, 0.5, 0.25); if (rh !== "both") reach(R, p, rside, mid, op.t, 0.4, 0.35);
            parents.push({ t: op.t, to: attachFor(R.id, rh) });
            facts.push({ type: "gives", who: op.who, target: op.to, t: op.t }, { type: "picks", who: op.to, target: nm, t: op.t });
            holder = { L: R, who: op.to, hand: rh };
          } else if (op.kind === "throw" && op.to) {
            const Rc0 = layerOf(op.to);
            const h0 = handAt(L, p, op.t, hand) || freeAt(op.t);
            // the catch (11A): with the hand on the thrower's side (the far one would catch behind the body, out of sight)
            let rh = rh0;
            if (op.on === "catch" && Rc0 && rh0 !== "both") {
              const hr = handAt(Rc0, p, op.t + 0.5, "R"), hl = handAt(Rc0, p, op.t + 0.5, "L");
              if (hr && hl) {
                const near: Hand = Math.hypot(hr[0] - h0[0], hr[2] - h0[2]) <= Math.hypot(hl[0] - h0[0], hl[2] - h0[2]) ? "R" : "L";
                if (near !== rh0) { if (op.toHand) notes.push(`${op.to} catches ${def?.name || nm} with the ${near === "L" ? "left" : "right"} hand (the one on ${op.who}'s side)`); rh = near; }
              }
            }
            const PARTJ: Record<string, string[]> = { head: ["headC", "head"], face: ["headC", "head"], chest: ["chest"], body: ["chest"], belly: ["hip", "chest"], hips: ["hip"], leg: ["kneeR"], legs: ["kneeR"], knee: ["kneeR"], knees: ["kneeR"], shin: ["kneeR", "ankleR"], shins: ["kneeR"], foot: ["ankleR"], feet: ["ankleR"], hand: ["handR"], hands: ["handR"], arm: ["elbowR"], arms: ["elbowR"] };
            const partAim = op.part && Rc0 ? jointWorld(Rc0, p, op.t + 0.5, PARTJ[op.part] || ["chest"]) : null;
            const aim = op.on === "catch" && Rc0 ? catchPoint(Rc0, p, op.t + 0.5, h0, rh) || handAt(Rc0, p, op.t + 0.5, rh) || posOf(op.to, op.t + 0.5) : (partAim as [number, number, number] | null) || posOf(op.to, op.t + 0.5);
            if (aim && hand !== "both") throwGesture(L, p, side, aim, op.t, Math.min(1.5, (def?.size || 0.3) + 0.6));   // wind-up, release, follow-through
            const from = handAt(L, p, op.t, hand) || freeAt(op.t), to = aim;
            if (!to) { notes.push(`throw: "${op.to}" not found`); continue; }
            const dist = Math.hypot(to[0] - from[0], to[2] - from[2], to[1] - from[1]) / U, dur = Math.max(0.35, Math.min(1.4, dist / 6.5));
            toFree(op.t, from);
            const Rc = layerOf(op.to);
            if (!(op.on === "catch" && Rc)) {
              // thrown at something: a real flight (physics) aimed to arrive there; it hits, bounces off, falls
              const g = 9.8 * U, vx = (to[0] - from[0]) / dur, vz = (to[2] - from[2]) / dur, vy = (to[1] - from[1]) / dur - 0.5 * g * dur;
              releases.push({ O, name: def?.name || nm, t: op.t, from, vel: [vx, vy, vz], thrower: L.id });
              facts.push({ type: "throws", who: op.who, target: nm, t: op.t });
              holder = null;
              continue;
            }
            fly(O, from, to, op.t, dur, (0.25 * dist + 0.35) * U, 540);
            if (op.on === "catch" && Rc) {
              catchGesture(Rc, p, rh, to, op.t + dur);
              parents.push({ t: op.t + dur, to: attachFor(Rc.id, rh) });
              holder = { L: Rc, who: op.to, hand: rh };
              facts.push({ type: "catches", who: op.to, target: nm, t: op.t + dur });
            } else {
              facts.push({ type: "hits", who: def?.name || nm, target: op.to, with: def?.name || nm, t: op.t + dur, at: { x: to[0], z: to[2] } });
              fall(O, to, gy - halfH, op.t + dur, U);
              holder = null;
            }
            facts.push({ type: "throws", who: op.who, target: nm, t: op.t });
          } else if (op.kind === "put" && op.on) {
            const q = objPos[shotAt(op.t)]?.[op.on.toLowerCase()] || (() => { const Lr = layerOf(op.on!); return Lr ? { x: evalKeys(Lr.x, op.t, W / 2), z: evalKeys(Lr.z, op.t, 0) } : null; })();
            if (!q) { notes.push(`put: "${op.on}" not found`); continue; }
            const d2 = (doc.objects || []).find((x) => x.name.toLowerCase() === op.on!.toLowerCase()), top = gy - (d2?.size || 0) * U * 0.82 - halfH;
            reach(L, p, side, [q.x, top, q.z], op.t, 0.5, 0.35);
            toFree(op.t, [q.x, top, q.z]);
            facts.push({ type: "drops", who: op.who, target: nm, t: op.t });
            holder = null;
          }
        }
        parents.sort((a, b) => a.t - b.t);
        // heavy things weigh on whoever carries them (from the parent switches: who held it, from when to when)
        if (heavy > 0.05) {
          const spans: { at: import("../engine/types").PropAttach | null; t0: number }[] = [{ at: O.attach || null, t0: 0 }, ...parents.map((q) => ({ at: q.to, t0: q.t }))];
          spans.forEach((sp, i) => {
            const H = sp.at && p.layers.find((l) => l.id === sp.at!.layer && (l.kind === "character" || l.kind === "rig")) as Animated | undefined;
            if (!H || !sp.at) return;
            const t1 = i + 1 < spans.length ? spans[i + 1].t0 : p.duration, side: Hand = sp.at.joint === "hands" ? "both" : sp.at.joint === "handL" ? "L" : "R";
            if (O!.tracks.opacity?.length && evalKeys(O!.tracks.opacity, (sp.t0 + t1) / 2, 1) < 0.5) return;
            carryWeight(H, p, sp.t0 + 0.15, t1, heavy, side);
          });
        }
      }
    }
    // the RULES: facts from everything built, then the rules work out (and do) what follows
    // a rule action that is physics: an object pushed / kicked / falling / breaking, a character knocked back / ragdoll
    function physActOf(a: string, f: Fact): ObjOp | null {
      const m = /^(\w+)\s*:?\s+((?:push(?:ed|es)?|kick(?:ed|s)?|knock(?:ed|s)?(?: back| over| down)?|falls?|fall over|breaks?|shatters?|explodes?|smash(?:es)?|ragdoll|physics\s+.+|launch(?:ed|es)?|stumbles?|flies back)\b.*)$/i.exec(a.trim());
      if (!m) return null;
      const nm = m[1].toLowerCase();
      const isObj = (doc.objects || []).some((o) => o.name.toLowerCase() === nm), isChar = doc.cast.some((c) => c.name.toLowerCase() === nm);
      if (!isObj && !isChar) return null;
      const what = m[2].replace(/^physics\s+/i, "").trim();
      return { who: m[1], what, t: f.t, from: f.at ? [f.at.x, 0, f.at.z] : undefined, by: f.who };
    }
    function runStoryRules(dry?: (op: ObjOp) => void) {
      const rules: Rule[] = [];
      for (const r0 of [...(doc.rules || []), ...doc.shots.flatMap((q) => q.rules || [])]) { const q = parseRule(r0.text, r0.src); if (typeof q === "string") notes.push(`line ${r0.src}: ${q}`); else rules.push(q); }
      if (!rules.length) return;
      const U = doc.units || 180;
      const layerOf = (n: string) => p.layers.find((l) => l.id === ids[n.toLowerCase()]) as Animated | undefined;
      const lightOf = (n: string, t: number) => {
        const k = n.toLowerCase().replace(/[\s_]+/g, "");
        const ls = p.layers.filter((l): l is LightLayer => l.kind === "light" && (l.t0 === undefined || t >= l.t0) && (l.t1 === undefined || t < l.t1));
        return ls.find((l) => l.name.toLowerCase().replace(/[\s_·]+/g, "") === k) || ls.find((l) => l.name.toLowerCase().replace(/[\s_·]+/g, "").endsWith(k))
          || (/^(key|sun|main|light)$/.test(k) ? ls.find((l) => l.type === "sun") : undefined) || (/^(fill|ambient)$/.test(k) ? ls.find((l) => l.type === "sun") : undefined);
      };
      const shotAt = (t: number) => Math.max(0, shotSpan.findIndex((q) => t >= q.t0 - 1e-6 && t < q.t1));
      const posOf = (n: string, t: number) => { const L = layerOf(n); if (L) return { x: evalKeys(L.x, t, W / 2), z: evalKeys(L.z, t, 0) }; return objPos[shotAt(t)]?.[n.toLowerCase()] || null; };
      // facts not gathered on the way: words said, actions starting / ending, props picked / dropped
      lines.forEach((ln, i) => { for (const wd of lineTime[i]?.words || []) facts.push({ type: "says", who: ln.who, word: wd.w.toLowerCase().replace(/[^\p{L}\p{N}' ]/gu, ""), t: wd.t0 }); });
      for (const e of events) if (e.action) { facts.push({ type: "start", who: e.who, action: e.action, t: e.t }); facts.push({ type: "end", who: e.who, action: e.action, t: e.t1 }); }
      for (const q of propCues) if (q.kind === "hold" || q.kind === "drop") facts.push({ type: q.kind === "hold" ? "picks" : "drops", who: q.who, target: q.what, t: q.t });
      for (const f of facts) if ((f.type === "hits" || f.type === "touches") && f.target && !f.at) { const q = posOf(f.target, f.t); if (q) f.at = q; }
      const insertClip = (L: Animated, ref: string, kind: "anim" | "pose", t: number, dur: number) => {
        const out = [];
        for (const cl of L.clips) {
          if (cl.start + cl.dur <= t || cl.start >= t + dur) { out.push(cl); continue; }
          if (cl.start < t) out.push({ ...cl, dur: t - cl.start });
          if (cl.start + cl.dur > t + dur) out.push({ ...makeClip("anim", idle, t + dur), dur: cl.start + cl.dur - (t + dur) });
        }
        out.push({ ...makeClip(kind, ref, t), dur });
        L.clips = out.sort((a, b) => a.start - b.start);
      };
      const ctx: RuleCtx = {
        duration: total,
        isName: (n) => !!(layerOf(n) || objPos[0]?.[n.toLowerCase()] || p.layers.some((l) => l.kind === "light" && l.name.toLowerCase() === n.toLowerCase())),
        near: (a, b, d) => {
          const out: number[] = []; let was = false;
          for (let t = 0; t <= total; t += 1 / 15) { const A = posOf(a, t), B = posOf(b, t); const is = !!A && !!B && Math.hypot(A.x - B.x, A.z - B.z) / U < d; if (is && !was) out.push(Math.round(t * 1000) / 1000); was = is; }
          return out;
        },
        run: (a, t, f) => {
          // physics actions ("Crate: push (2, 1, 0)", "Bob: knocked back", "Vase: breaks", "Bo: ragdoll"): in the dry
          // pass they are collected (the physics runs again with them); in the real pass they are already done
          const pa = physActOf(a, f);
          if (pa) { if (dry) dry({ ...pa, t }); return []; }
          if (dry) return [];
          let m: RegExpExecArray | null;
          // effects: "effect: sparks at contact | burst 40", "effect embers at Fire", "effect sparks at Bob head"
          if ((m = /^effects?\s*:?\s*([\w -]+?)(?:\s+(?:at|on)\s+(\w+)(?:\s+([\w_]+))?)?\s*(?:\|\s*(burst|continuous)\s*(\d+)?(?:\s+([\d.]+)\s*s)?)?$/i.exec(a))) {
            const fx = fxFor(m[1]);
            if (!fx) return `no effect "${m[1]}"`;
            const where = !m[2] || /^contact$/i.test(m[2]) ? f.at || (f.target ? posOf(f.target, t) : null) || (f.who ? posOf(f.who, t) : null) : posOf(m[2], t);
            const who = m[2] && !/^contact$/i.test(m[2]) ? layerOf(m[2]) : undefined, burst = !/continuous/i.test(m[4] || "");
            const def = burst ? { ...fx, burst: Number(m[5] || Math.max(fx.burst || 0, 24)), rate: 0 } : fx;
            const tr = newPropTracks(where ? where.x : W / 2, p.groundY - (f.type === "hits" || f.type === "touches" ? 0.9 * U : 0));
            tr.opacity = [{ t: 0, v: 0, ease: "hold" }, { t, v: 1, ease: "hold" }, { t: t + (burst ? 1.4 : Number(m[6] || 2)), v: 0, ease: "hold" }];
            if (who) { tr.ox = [{ t: 0, v: 0 }]; tr.oy = [{ t: 0, v: 0 }]; }
            const JOINT: Record<string, string> = { head: "head", hand: "handR", right_hand: "handR", left_hand: "handL", hands: "hands", chest: "chest", feet: "footR" };
            p.layers.push({ id: "prop_" + Math.random().toString(36).slice(2, 9), kind: "prop", name: fx.name + " (rule)", visible: true, items: [], w: 140, h: 140, z: where ? where.z : 0, tracks: tr, ...(who ? { attach: { layer: who.id, joint: JOINT[(m[3] || "head").toLowerCase()] || "head", at: 1, order: "front", scaleWith: true } } : {}), fx: { ...def }, start: t, ...(fx.blend !== "normal" ? { blend: fx.blend } : {}) } as PropLayer);
            return [];
          }
          // camera: "camera: shake 0.2 [0.5s]"
          if ((m = /^camera\s*:\s*shake\s*([\d.]+)?(?:\s+([\d.]+)\s*s)?$/i.exec(a))) {
            const A = Number(m[1] || 0.3), peak = A <= 1 ? A * 30 : A, d = Number(m[2] || 0.45), K = p.camera.keys;
            const base = evalKeys(K.shake, t, p.camera.base.shake || 0);
            K.shake = [...(K.shake || []).filter((k) => k.t < t - 1e-3 || k.t > t + d + 1e-3), { t, v: base, ease: "linear" as Ease }, { t: t + 0.03, v: peak, ease: "smooth" as Ease }, { t: t + d, v: base, ease: "hold" as Ease }].sort((x, y) => x.t - y.t);
            return [];
          }
          // sound: "sound: clang"
          if ((m = /^(?:sound|sfx)\s*:\s*(\w+)/i.exec(a))) { const snd = sounds[m[1].toLowerCase()]; if (!snd) return `no sound "${m[1]}" (add it with SFX)`; p.layers.push({ id: "aud_" + Math.random().toString(36).slice(2, 9), kind: "audio", name: snd.name, visible: true, src: snd.src, start: t, offset: 0, dur: snd.dur, srcDur: snd.dur, volume: 0.9, peaks: snd.peaks }); return []; }
          // a light: "Light A: intensity x1.8 over 0.05s, back over 0.4s", "LampA: color red 0.5s", "key: off", "Fire: flicker 1s"
          const tm = /^(?:light\s+)?([\w ]+?)\s*:\s*(.+)$/i.exec(a);
          const L = tm && !layerOf(tm[1]) && lightOf(tm[1], t);
          if (tm && L) {
            const cmd = tm[2].trim().toLowerCase(), base = evalKeys(L.tracks.strength, t, 1);
            const setStrength = (pts: { t: number; v: number }[]) => { L.tracks.strength = [...(L.tracks.strength || [{ t: 0, v: base }]).filter((k) => k.t < pts[0].t - 1e-3 || k.t > pts[pts.length - 1].t + 1e-3), ...pts.map((q) => ({ ...q, ease: "smooth" as Ease }))].sort((x, y) => x.t - y.t); L.trackAnim = { ...(L.trackAnim || {}), strength: true }; };
            if ((m = /^intensity\s+(x|×|\*)?\s*([\d.]+)(?:\s+over\s+([\d.]+)\s*s?)?(?:\s*,?\s*back\s+over\s+([\d.]+)\s*s?)?/.exec(cmd))) {
              const v = m[1] ? base * Number(m[2]) : Number(m[2]), up = Number(m[3] || 0.08), back = m[4] !== undefined ? Number(m[4]) : m[1] ? 0.4 : NaN;
              setStrength([{ t, v: base }, { t: t + up, v }, ...(isFinite(back) ? [{ t: t + up + back, v: base }] : [])]);
              return [];
            }
            if ((m = /^(off|on)(?:\s+over\s+([\d.]+)\s*s?)?/.exec(cmd))) { const d = Number(m[2] || 0.1); setStrength([{ t, v: base }, { t: t + d, v: m[1] === "off" ? 0 : Math.max(base, 1) }]); return []; }
            if ((m = /^flicker(?:\s+([\d.]+)\s*s?)?/.exec(cmd))) { const d = Number(m[1] || 0.8), pts = [{ t, v: base }]; let r0 = 11; for (let q = t + 0.05; q < t + d; q += 0.06) { r0 = (r0 * 16807) % 2147483647; pts.push({ t: q, v: base * (0.3 + (r0 / 2147483647) * 0.9) }); } pts.push({ t: t + d, v: base }); setStrength(pts); return []; }
            if ((m = /^colou?r\s+([#\w]+)(?:\s+([\d.]+)\s*s?)?/.exec(cmd))) {
              const col = colorWord(m[1]); if (!col) return `colour "${m[1]}" not known`;
              const d = Number(m[2] || 0.5), C: LightLayer = JSON.parse(JSON.stringify(L));
              C.id = "light_" + Math.random().toString(36).slice(2, 9); C.name = L.name + " (" + m[1] + ")"; C.color = col; C.t0 = t; C.t1 = t + d;
              p.layers.splice(p.layers.indexOf(L), 0, C);          // in front of it: it leads while it lasts
              return [];
            }
            return `"${tm[2]}" is not something a light does (intensity x1.8 over 0.1s, back over 0.4s · off / on · flicker 1s · color red 0.5s)`;
          }
          // a character: "Ann smiles 0.8s", "Ann: look_at Bob", "Ann: expression happy 60 over 0.3s", "Bob nods", "Ann: wave"
          const cm = /^(\w+)\s*:?\s+(.+)$/.exec(a);
          const C = cm && layerOf(cm[1]);
          if (cm && C) {
            const who = cm[1];
            let what = cm[2].trim().toLowerCase().replace(/^(smiles|laughs|frowns|cries|nods|waves|blinks|winks|shrugs)\b/, (x) => x.replace(/s$/, ""));
            what = what.replace(/^frown\b/, "angry").replace(/^cry\b/, "crying").replace(/^laugh\b/, "laughing");
            const F = p.layers.find((l) => l.id === faceOf[C.id]);
            const out: Fact[] = [];
            let q: RegExpExecArray | null;
            const dur = Number(/([\d.]+)\s*s\s*$/.exec(what)?.[1] ?? NaN);
            const exprPart = what.replace(/^expression\s*(->)?\s*/, "").replace(/\s+over\s+[\d.]+\s*s?.*$/, "").replace(/\s+[\d.]+\s*s$/, "");
            const mix = expressionMix(exprPart).map((x) => ({ ...x, name: emo(x.name.replace(/_/g, " ")) }));
            if (F && F.kind === "facekit" && mix.length && mix.every((x) => emoNames.has(x.name) || emoNames.has(emo(x.name)))) {
              const over = Number(/over\s+([\d.]+)/.exec(what)?.[1] ?? 0.25);
              const prevMix = facts.filter((x) => x.type === "expression" && x.who?.toLowerCase() === who.toLowerCase() && x.t <= t).pop()?.mix || [{ name: "calm", w: 100 }];
              applyMix(F, mix, t, over, motion, fps);
              posture(C, mix, t);
              out.push({ type: "expression", who, mix, t });
              if (isFinite(dur)) { applyMix(F, prevMix, t + dur, 0.3, "smooth", fps); posture(C, prevMix, t + dur); out.push({ type: "expression", who, mix: prevMix, t: t + dur }); }
              return out;
            }
            if ((q = /^(?:look(?:s)?[_ ]at|gaze(?:s)?(?: at)?|watch(?:es)?)\s+(\w+)\s*(?:\((eyes|head|body)\))?/.exec(what))) {
              const me = posOf(who, t), to = posOf(q[1], t);
              if (!me || !to) return `nothing called "${q[1]}"`;
              gaze(F && F.kind === "facekit" ? F : null, C, (q[2] as "eyes" | "head" | "body") || "head", to.x - me.x, 0, t, t + (isFinite(dur) ? dur : 1.5));
              return [{ type: "looks_at", who, target: q[1], t }];
            }
            if ((q = /^(?:turn(?:s)?(?:[_ ]face)?|face(?:s)?)\s+(?:to(?:ward(?:s)?)?\s+)?(\w+)/.exec(what))) {
              const me = posOf(who, t); const y = me && facingYaw(b2, C, q[1], shotAt(t), objPos[shotAt(t)], me);
              if (y === null || y === undefined) return `nothing called "${q[1]}"`;
              turnTo(C, y, t); return [{ type: "turns_face", who, target: q[1], t }];
            }
            if (/^blink/.test(what) && F && F.kind === "facekit") { F.blinks = [...(F.blinks || []), { id: "bk" + Math.random().toString(36).slice(2, 7), t, frames: 6 }]; return []; }
            const sideY = evalKeys(C.yaw, t, C.kind === "character" ? 90 : 0);
            if (modifier(C, what.replace(/\s+[\d.]+\s*s$/, ""), t, t + (isFinite(dur) ? dur : 1), Math.cos((sideY * Math.PI) / 180) >= 0 ? 1 : -1)) return [];
            const act = findAction(what.replace(/\s+[\d.]+\s*s$/, ""));
            if (act) { insertClip(C, act.ref, act.kind, t, isFinite(dur) ? dur : act.kind === "pose" ? 1.2 : 1.5); return [{ type: "start", who, action: act.ref, t }]; }
            return `"${cm[2]}" is not an expression, look, turn, modifier or action`;
          }
          return "not understood (a character, a light, effect:, camera:, sound: or a variable)";
        }
      };
      const res = runRules(rules, facts, ctx);
      if (dry) return;
      notes.push(...res.notes);
      report.rules = res.firings.map((q) => `${q.t.toFixed(2)} s · line ${q.src}: ${q.rule} — because ${q.because} → ${q.did.join("; ")}`);
      p.storyEvents = [...res.firings.map((q) => ({ t: q.t, label: q.rule.replace(/^when\s+/i, ""), x: q.at?.x, z: q.at?.z, kind: "rule" })), ...facts.filter((f) => f.type === "hits" || f.type === "touches").map((f) => ({ t: f.t, label: `${f.who} ${f.type} ${f.target}`, x: f.at?.x, z: f.at?.z, kind: "hit" }))];
    }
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
        let t0 = Math.max(at, e.t);
        if (e.cut && e.t < at - 1e-3 && clips.length) {
          // Story 2: an action at its time cuts the one before it short
          const last = clips[clips.length - 1];
          last.dur = Math.max(0.1, e.t - last.start);
          if (last.dur <= 0.1 + 1e-6 && last.start >= e.t - 0.1) clips.pop();
          t0 = e.t;
        }
        if (t0 > at + 0.05) { const cI = makeClip("anim", idle, at); cI.dur = t0 - at; clips.push(cI); }
        const cl = makeClip(a.kind, a.ref, t0);
        if (a.kind === "pose") cl.dur = Math.max(0.8, e.t1 - e.t);
        else if (e.range) cl.dur = Math.max(0.3, e.t1 - e.t);
        if (e.noTravel) cl.travel = false;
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
      const Lc = p.layers.find((l) => l.id === id) as Animated | undefined;
      const postureOn = doc.version === 2 && !/no posture|posture:?\s*off/.test(doc.style || "");
      const mine0 = events.filter((q) => q.who.toLowerCase() === c.name.toLowerCase() && q.emotion).sort((a, b) => a.t - b.t);
      for (const e of mine0) {
        const want = emo(e.emotion!);
        if (F.kind === "facekit" && doc.version === 2) {
          const ez = e.ease || motion, over = e.over ?? (motion === "smooth" ? 5 : 7) / fps;
          if (e.feature) { if (!applyFeature(F, e.feature, want, e.t, over, ez, fps)) report.missing.push(`${e.feature} "${e.emotion}"`); continue; }
          const mix = (e.mix && e.mix.length ? e.mix : [{ name: want, w: 100 }]).map((q) => ({ ...q, name: emo(q.name.replace(/_/g, " ")) }));
          applyMix(F, mix, e.t, over, ez, fps, (m) => report.missing.push(m));
          if (postureOn && Lc) posture(Lc, mix, e.t);
          facts.push({ type: "expression", who: c.name, mix, t: e.t });
          if (e.pulse) {
            // back to the expression before after the pulse
            const prev = mine0.filter((q) => q.t < e.t - 1e-4 && !q.pulse && !q.feature).pop();
            const back = prev ? (prev.mix && prev.mix.length ? prev.mix : [{ name: emo(prev.emotion!), w: 100 }]).map((q) => ({ ...q, name: emo(q.name.replace(/_/g, " ")) })) : [{ name: "calm", w: 100 }];
            applyMix(F, back, e.t + e.pulse, 0.3, "smooth", fps);
            if (postureOn && Lc) posture(Lc, back, e.t + e.pulse);
            facts.push({ type: "expression", who: c.name, mix: back, t: e.t + e.pulse });
          }
          continue;
        }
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
      name: s.label ? "Shot " + (i + 1) + ": " + s.label : "Shot " + (i + 1), framing: s.framing as ShotFraming, move: s.move as ShotMove, angle: s.angle as ShotAngle, side: s.side,
      amount: s.amount ?? (s.orbit !== undefined && /orbit/.test(s.move) ? s.orbit / 40 : s.speed ? (/slow/.test(s.speed) ? 0.6 : /fast|quick/.test(s.speed) ? 1.6 : 1) : undefined),
      targets: s.on.map((n) => ids[n.toLowerCase()] || p.layers.find((l) => l.kind === "prop" && l.name.toLowerCase() === n.toLowerCase())?.id).filter((q): q is string => !!q), in: { kind: (i === 0 ? "cut" : s.trans.kind) as TransKind, dur: i === 0 ? 0 : s.trans.dur }
    }));
    report.shots = p.shots.length;
    // Story 2 (10B): layered behaviour on top of the actions: modifiers, gaze, turning, blinks
    if (doc.version === 2) applyBehaviour();
    if (doc.version === 2) standOnGround(p, groundOf(p, MMmod));        // (after the walks: the cameras frame where the feet are)
    applyShots(p);
    if (doc.version === 2) applyLens(b2);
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
        const f0 = sh.lens ? fovFromLens(sh.lens, W, H) : p.camera.base.fov || 40, f1 = (2 * Math.atan(Math.tan((f0 * Math.PI) / 360) / sh.zoom) * 180) / Math.PI;
        F.push({ t: t0, v: f0, ease: "hold" }, { t: t0 + span * 0.7, v: f0, ease: "smooth" }, { t: t1 - 0.05, v: Math.round(f1 * 100) / 100, ease: "hold" });
        F.sort((a, b) => a.t - b.t);
      }
      if (sh.dof) {
        const D = (p.camera.keys.fstop = (p.camera.keys.fstop || []).filter((k) => k.t < t0 || k.t > t1));
        D.push({ t: t0, v: sh.dof, ease: "hold" }); D.sort((a, b) => a.t - b.t);
      } else if (doc.shots.some((q) => q.dof)) (p.camera.keys.fstop = p.camera.keys.fstop || []).push({ t: t0, v: 0, ease: "hold" });
    });
    if (p.camera.keys.fstop) p.camera.keys.fstop.sort((a, b) => a.t - b.t);
    // the camera never sinks into a 3D set's terrain (11A): where it would be inside a hill, it rises and looks down
    if (doc.version === 2) {
      const G = groundOf(p, MMmod);
      if (G.real && !(p.camera.paths || []).length) {
        const U0 = doc.units || 180, clear = 0.6 * U0, dur = Math.max(0.5, p.duration);
        const fix: Key<number>[] = [];
        // (inside the ground, or a hill between the camera and what it looks at: it rises and looks down until it is clear)
        const blocked = (cs: ReturnType<typeof cameraStateAt>) => {
          const cam = makeProjector(cs, W, H), tgt = [cs.tx, cs.ty, cs.tz];
          if (cam.pos[1] > G.height(cam.pos[0], cam.pos[2]) - clear) return true;
          for (let k = 1; k < 12; k++) {
            const u = k / 12, x = cam.pos[0] + (tgt[0] - cam.pos[0]) * u, y = cam.pos[1] + (tgt[1] - cam.pos[1]) * u, z = cam.pos[2] + (tgt[2] - cam.pos[2]) * u;
            if (u < 0.85 && y > G.height(x, z) - 0.15 * U0) return true;
          }
          return false;
        };
        for (let t = 0; t <= dur + 1e-6; t += 0.2) {
          const cs = cameraStateAt(p.camera, t);
          let pitch = cs.pitch;
          while (pitch < 70 && blocked({ ...cs, pitch })) pitch += 3;
          fix.push({ t: Math.round(t * 1000) / 1000, v: Math.round(pitch * 10) / 10, ease: "linear" });
        }
        if (fix.some((k, i) => Math.abs(k.v - cameraStateAt(p.camera, k.t).pitch) > 0.5 && i >= 0)) { p.camera.keys.pitch = fix; notes.push("camera: kept above the set's ground"); }
      }
    }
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
    const v2Lights = doc.version === 2 && doc.shots.some((q) => q.lights) && shotLights(b2, objPos, doc.light ? doc.light.replace(/\s+(soft|cel|bands)\s*$/i, "") : undefined);
    if (!v2Lights && (doc.light || doc.shots.some((q) => q.light))) {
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
    // Story 2: objects placed in the scene, and effects on objects / characters
    if (doc.version === 2) {
      const groundY = p.groundY;
      const span = (i: number) => shotSpan[i];
      const fxLayer = (fx: ParticleDef, name: string, at: { x: number; z: number } | null, attachTo: { id: string; joint: string; oy?: number } | null, t0: number, t1?: number) => {
        const tr = newPropTracks(at ? at.x : W / 2, groundY);
        tr.opacity = [{ t: 0, v: 0, ease: "hold" }, { t: t0, v: 1, ease: "hold" }, ...(t1 !== undefined ? [{ t: t1, v: 0, ease: "hold" as const }] : [])];
        if (attachTo) { tr.ox = [{ t: 0, v: 0 }]; tr.oy = [{ t: 0, v: attachTo.oy || 0 }]; }
        p.layers.push({ id: "prop_" + Math.random().toString(36).slice(2, 9), kind: "prop", name, visible: true, items: [], w: 140, h: 140, z: at ? at.z : 0, tracks: tr, ...(attachTo ? { attach: { layer: attachTo.id, joint: attachTo.joint, at: 1, order: "front", scaleWith: true } } : {}), fx: { ...fx }, start: t0, ...(fx.blend !== "normal" ? { blend: fx.blend } : {}) } as PropLayer);
      };
      // effect objects from the CAST (Fire = effect (fire)) burn where they are placed, all the time
      // effect objects (Fire = effect (fire)) burn in the shots that use them: placed (PROPS), named in EFFECTS, or lit by
      for (const o of doc.objects || []) if (o.kind === "effect") {
        const fx = fxFor(o.fx || o.name), nm = o.name.toLowerCase();
        if (!fx) { report.missing.push(`effect "${o.fx || o.name}"`); continue; }
        const uses = doc.shots.map((s) => !!(s.objects?.some((q) => q.name.toLowerCase() === nm) || s.effects?.some((q) => q.at?.toLowerCase() === nm) || s.lights?.practical?.some((q) => q.on.toLowerCase() === nm) || s.chars?.some((ch) => new RegExp("\\b" + nm + "\\b", "i").test((ch.start?.position || "") + " " + (ch.start?.facing || "")))));
        for (let i = 0; i < uses.length; i++) {
          if (!uses[i]) continue;
          let j = i; while (j + 1 < uses.length && uses[j + 1]) j++;
          fxLayer(fx, o.name, objPos[i][nm], null, span(i).t0, j === uses.length - 1 ? undefined : span(j).t1);
          i = j;
        }
      }
      // picture objects placed with PROPS: standing in the scene at their place, from the shot that places them
      const placed = new Set<string>();
      doc.shots.forEach((s, i) => { for (const o of s.objects || []) {
        const nm = o.name.toLowerCase(), img = propImgs[nm], at = objPos[i][nm];
        if (!img || !at || placed.has(nm)) continue;
        placed.add(nm);
        const def = (doc.objects || []).find((q) => q.name.toLowerCase() === nm), meters = def?.size || 1, cw = img.grid ? img.w / img.grid.cols : img.w, chh = img.grid ? img.h / img.grid.rows : img.h;
        const sc = (meters * (doc.units || 180)) / Math.max(cw, chh);
        const tr = newPropTracks(at.x, groundY - (chh * sc) / 2);
        tr.scale = [{ t: 0, v: Math.round(sc * 1000) / 1000 }];
        tr.opacity = [{ t: 0, v: i === 0 ? 1 : 0, ease: "hold" }, { t: span(i).t0, v: 1, ease: "hold" }];
        p.layers.push({ id: "prop_" + Math.random().toString(36).slice(2, 9), kind: "prop", name: o.name, visible: true, items: [{ kind: "image", src: img.src, w: img.w, h: img.h, m: [1, 0, 0, 1, 0, 0] }], w: cw, h: chh, z: at.z, tracks: tr, billboard: true } as PropLayer);
      } });
      // 3D model props placed with PROPS
      doc.shots.forEach((s, i) => { for (const o of s.objects || []) {
        const nm = o.name.toLowerCase(), src = modelSrc[nm], at = objPos[i][nm];
        if (!src || !at || placed.has(nm)) continue;
        placed.add(nm);
        const def = (doc.objects || []).find((q) => q.name.toLowerCase() === nm);
        const tr = newPropTracks(at.x, groundY);
        tr.ry = [{ t: 0, v: Number(def?.opts.rot || def?.opts.turn || 0) || 0 }];
        tr.opacity = [{ t: 0, v: i === 0 ? 1 : 0, ease: "hold" }, { t: span(i).t0, v: 1, ease: "hold" }];
        p.layers.push({ id: "prop_" + Math.random().toString(36).slice(2, 9), kind: "prop", name: o.name, visible: true, items: [], w: 100, h: 100, z: at.z, tracks: tr, model: { src, size: (def?.size || 1) * (doc.units || 180) } } as PropLayer);
      } });
      // EFFECTS: continuous on an object / character for the shot, or a burst at a time (on a body part)
      const JOINT: Record<string, string> = { head: "head", face: "head", hand: "handR", right_hand: "handR", left_hand: "handL", hands: "hands", chest: "chest", body: "chest", hips: "hips", foot: "footR", feet: "footR" };
      doc.shots.forEach((s, i) => { for (const e of s.effects || []) {
        const fx = fxFor(e.what);
        if (!fx) { report.missing.push(`effect "${e.what}" (line ${e.src})`); continue; }
        const sp = span(i), t0 = sp.t0 + (e.t ?? 0), who = e.at ? castName(e.at) : undefined, id = who && ids[who.name.toLowerCase()];
        const at = e.at ? objPos[i][e.at.toLowerCase()] : null;
        if (doc.objects?.some((o) => o.kind === "effect" && e.at && o.name.toLowerCase() === e.at.toLowerCase() && fxFor(o.fx || o.name)?.name === fx.name) && e.mode === "continuous") continue;   // that fire already burns
        const t1 = e.mode === "burst" ? t0 + 1.2 : e.t1 !== undefined ? sp.t0 + e.t1 : sp.t1;
        // "top" / "head_top": from the top of the head (steam out of an angry head), not the face
        const top = /^(top|head[_ ]?top|top[_ ]of[_ ]head)$/i.test(e.part || "");
        if (id) fxLayer(e.mode === "burst" ? { ...fx, burst: Math.max(fx.burst || 0, 24), rate: 0 } as ParticleDef : fx, fx.name + " · " + who!.name, null, { id, joint: top ? "head" : JOINT[(e.part || "head").toLowerCase()] || "head", oy: top ? 0.3 * (doc.units || 180) * ((who as { height?: number }).height || 1.25) / 1.25 : 0 }, t0, t1);
        else fxLayer(e.mode === "burst" ? { ...fx, burst: Math.max(fx.burst || 0, 24), rate: 0 } as ParticleDef : fx, fx.name + (e.at ? " · " + e.at : ""), at || { x: W / 2, z: 0 }, null, t0, t1);
      } });
    }
    // Story 2 (10C): hands
    if (doc.version === 2 && handOps.length) applyHands();
    // the ground (11A): a 3D set's real terrain under everyone's feet (and under falling, bouncing, draping things)
    const ground = groundOf(p, MMmod);
    standOnGround(p, ground);
    if (ground.real) { const U0 = doc.units || 180, hs: number[] = []; for (let i = -8; i <= 8; i += 2) for (let k = -8; k <= 8; k += 2) hs.push(ground.height(W / 2 + i * U0, k * U0)); const hi = hs.indexOf(Math.min(...hs)); notes.push(`ground: the set's terrain (${((p.groundY - Math.min(...hs)) / U0).toFixed(1)} m highest at (${-8 + 2 * Math.floor(hi / 9)}, 0, ${-8 + 2 * (hi % 9)}), ${((p.groundY - Math.max(...hs)) / U0).toFixed(1)} m lowest within 8 m)`); }
    // physics (10D): thrown / dropped objects, dynamic props, driven vehicles, the set's trees and rocks, characters
    const ruleTexts = [...(doc.rules || []), ...doc.shots.flatMap((q) => q.rules || [])].map((r) => r.text).join("\n");
    const rulesMove = doc.version === 2 && /:\s*(?:\w+\s*:\s*)?(?:push|kick|knock|falls?\b|breaks?|shatters?|explodes?|ragdoll|physics|launch|stumbles?)/i.test(ruleTexts);
    if (doc.version === 2 && (releases.length || objOps.length || rulesMove || (doc.objects || []).some((o) => /dynamic|rigid/i.test(o.opts.physics || "")))) {
      const nFacts = facts.length, nNotes = notes.length, before = rulesMove ? JSON.stringify(p.layers) : "";
      const sim = (ops: ObjOp[]) => runPhysics({ p, doc, U: doc.units || 180, gy: p.groundY, duration: p.duration, releases, ops, env: envColl, modelBox: (src) => modelBoxes[src] || null, facts, notes, missing: report.missing, fx: (n) => fxFor(n), pieces: (src, n, seed) => MMmod?.fracture(src, n, seed) || null, ground });
      let ph = sim(objOps);
      // rules that move things: a dry pass of the rules over what happened collects their physics, then the
      // physics runs again from the start with it (twice at most, for a chain: a push that knocks something over)
      const moved: ObjOp[] = [];
      for (let pass = 0; rulesMove && pass < 2; pass++) {
        const extra: ObjOp[] = [];
        runStoryRules((op) => extra.push(op));
        const fresh = extra.filter((q) => !objOps.some((o) => o.who === q.who && o.what === q.what && Math.abs(o.t - q.t) < 1e-3));
        if (!fresh.length) break;
        objOps.push(...fresh);
        p.layers = JSON.parse(before); facts.length = nFacts; notes.length = nNotes;
        // what points at layers points at the restored ones
        const re = <T extends { id: string }>(x: T) => (p.layers.find((l) => l.id === x.id) as unknown as T) || x;
        for (const r of releases) r.O = re(r.O);
        for (const r of repicks) { r.O = re(r.O); r.L = re(r.L); }
        moved.push(...fresh);
        ph = sim(objOps);
      }
      if (moved.length) notes.push(`rules move things: ${moved.map((q) => `${q.who} ${q.what} at ${q.t.toFixed(2)} s`).join(", ")}`);
      if (ph.contacts.length) notes.push(`physics: ${ph.bodies} bodies, ${ph.contacts.length} contacts`);
      physContacts = ph.contacts;
    }
    // picked up again after a flight: the reach goes to where physics left it
    for (const r of repicks) {
      const O = r.O, at: [number, number, number] = [evalKeys(O.tracks.x, r.t, 0), evalKeys(O.tracks.y, r.t, p.groundY), O.tracks.z?.length ? evalKeys(O.tracks.z, r.t, O.z) : O.z];
      pickGesture(r.L, p, r.hand, at, r.t, r.heavy);
    }
    // objects riding on objects (10D): "Flames = effect (fire) | on: Fireball | mode: trail" (or lock), a model or a
    // picture "on:" something follows its position and turn; an offset with "at: (x, y, z)" in metres
    if (doc.version === 2) for (const o of doc.objects || []) {
      const on = o.opts.on || o.opts.attached_to || o.opts.attach; if (!on || o.kind === "cloth") continue;
      const host = p.layers.find((l) => l.kind === "prop" && l.name.toLowerCase() === on.toLowerCase() && !l.name.endsWith("(rule)"))
        || p.layers.find((l) => (l.kind === "character" || l.kind === "rig") && l.name.toLowerCase() === on.split(/\s+/)[0].toLowerCase());
      if (!host) { report.missing.push(`"${o.name}" rides on "${on}", which is not in the scene`); continue; }
      const U = doc.units || 180, offs = (o.opts.offset || "").match(/-?[\d.]+/g)?.map(Number) || [];
      const tr = newPropTracks(0, 0); tr.ox = [{ t: 0, v: (offs[0] || 0) * U }]; tr.oy = [{ t: 0, v: -(offs[1] || 0) * U }]; tr.oz = [{ t: 0, v: (offs[2] || 0) * U }];
      const attach = host.kind === "prop" ? { layer: host.id, joint: "", at: 1, order: "front" as const, scaleWith: false } : { layer: host.id, joint: (/\b(head|chest|hip|handL|handR)\b/i.exec(on)?.[1] || "chest"), at: 1, order: "front" as const, scaleWith: true };
      const existing = p.layers.find((l): l is PropLayer => l.kind === "prop" && l.name.toLowerCase() === o.name.toLowerCase());
      if (existing) { existing.attach = attach; existing.tracks = { ...existing.tracks, ...tr }; if (existing.fx && /trail/i.test(o.opts.mode || "")) existing.fxMode = "trail"; continue; }
      if (o.kind === "effect") {
        const fx = fxFor(o.fx || o.name);
        if (!fx) { report.missing.push(`effect "${o.fx || o.name}"`); continue; }
        p.layers.push({ id: "prop_" + Math.random().toString(36).slice(2, 9), kind: "prop", name: o.name, visible: true, items: [], w: 140, h: 140, z: 0, tracks: tr, attach, fx: { ...fx, ...(o.size ? { area: fx.area * o.size, size0: fx.size0 * o.size, size1: fx.size1 * o.size } : {}) }, start: 0, ...(fx.blend !== "normal" ? { blend: fx.blend } : {}), ...(/trail/i.test(o.opts.mode || "") ? { fxMode: "trail" } : {}) } as PropLayer);
      } else if (modelSrc[o.name.toLowerCase()]) {
        p.layers.push({ id: "prop_" + Math.random().toString(36).slice(2, 9), kind: "prop", name: o.name, visible: true, items: [], w: 100, h: 100, z: 0, tracks: tr, attach, model: { src: modelSrc[o.name.toLowerCase()], size: (o.size || 0.3) * U } } as PropLayer);
      } else {
        const img = propImgs[o.name.toLowerCase()]; if (!img) { report.missing.push(`object "${o.name}" (no picture, model or effect)`); continue; }
        const cw = img.grid ? img.w / img.grid.cols : img.w, chh = img.grid ? img.h / img.grid.rows : img.h;
        tr.scale = [{ t: 0, v: Math.round((((o.size || 0.3) * U) / Math.max(cw, chh)) * 1000) / 1000 }];
        p.layers.push({ id: "prop_" + Math.random().toString(36).slice(2, 9), kind: "prop", name: o.name, visible: true, items: [{ kind: "image", src: img.src, w: img.w, h: img.h, m: [1, 0, 0, 1, 0, 0] }], w: cw, h: chh, z: 0, tracks: tr, attach, billboard: true } as PropLayer);
      }
    }
    // Story 2 (10B): named lights from the CAST (LampA = light (point) | at: Anvil | color: warm | intensity: 0.8 | radius: 3m)
    if (doc.version === 2) for (const o of (doc.objects || []).filter((q) => q.kind === "light")) {
      const sun = /sun|key|direction/i.test(o.fx || "") || /^sun$/i.test(o.opts._ || "");
      const L = newLightLayer(sun ? "Noon" : "Indoor lamp", "light_" + Math.random().toString(36).slice(2, 9));
      L.name = o.name;
      const U = doc.units || 180, at = o.opts.at ? resolve(b2, o.opts.at, 0, objPos[0]) : null;
      if (at) { L.tracks.x = [{ t: 0, v: at.x }]; L.tracks.z = [{ t: 0, v: at.z }]; L.tracks.y = [{ t: 0, v: -(Number(/[\d.]+/.exec(o.opts.height || "")?.[0]) || 1.2) * U }]; }
      const col = colorWord(o.opts.color); if (col) L.color = col;
      const inten = Number(o.opts.intensity); if (isFinite(inten) && o.opts.intensity) L.tracks.strength = [{ t: 0, v: inten }];
      const rad = Number(/[\d.]+/.exec(o.opts.radius || "")?.[0]); if (isFinite(rad) && o.opts.radius) L.tracks.radius = [{ t: 0, v: rad * U }];
      if (/off/i.test(o.opts.state || "")) L.tracks.strength = [{ t: 0, v: 0 }];
      p.layers.push(L);
    }
    // Story 2 (10B): RULES
    // elastic joints (10E): springy follow-through on every joint, worked out on the finished motion
    if (doc.version === 2) {
      const all = /\b(elastic|springy|bouncy|stiff)\b(\s+[\d.]+)?/i.exec(doc.motion || "")?.[0];
      for (const c of doc.cast) {
        const e = parseElastic(c.joints) || (c.joints ? null : parseElastic(all));
        const L = p.layers.find((l) => l.id === ids[c.name.toLowerCase()]) as Animated | undefined;
        if (e && L) applyElastic(L, e, 0, p.duration, fps);
      }
    }
    // cloth (10E): scarves, capes, tails hanging from a joint, simulated on the finished motion
    if (doc.version === 2) for (const o of doc.objects || []) {
      if (o.kind !== "cloth") continue;
      const on = (o.opts.on || o.opts.attached_to || "").trim(), [whoName, ...jw] = on.split(/\s+/);
      const H = p.layers.find((l) => l.id === ids[(whoName || "").toLowerCase()]) as Animated | undefined;
      if (!H) { report.missing.push(`cloth "${o.name}" hangs on "${on}" (a character and a body part: Rusty neck)`); continue; }
      const U2 = doc.units || 180, m = (v: string | undefined, d: number) => { const q = /([\d.]+)\s*(m|cm)?/.exec(v || ""); return q ? Number(q[1]) * (q[2] === "cm" ? 0.01 : 1) : d; };
      const cape = o.opts.cloth_kind === "cape";
      const col = colorWord(o.opts.color || "") || o.opts.color || (cape ? "#3a6fd8" : "#d8403a");
      p.layers.push(clothLayer(p, o.name, { host: H, joint: jw.join("_") || (cape ? "back" : "neck"), length: m(o.opts.length, cape ? 1 : 0.7) * U2, width: m(o.opts.width, cape ? 0.5 : 0.14) * U2, segments: Number(o.opts.segments || 10),
        stiffness: Number(o.opts.stiffness ?? 0.5), wind: Number(o.opts.wind ?? 0.3), drag: Number(o.opts.drag ?? 0.02), color: col, outline: colorWord(o.opts.outline || "") || o.opts.outline || "#3b2a22",
        side: /front/i.test(o.opts.side || "") ? "front" : /back/i.test(o.opts.side || "") || cape ? "back" : "auto", taper: Number(o.opts.taper ?? (cape ? 1 : 0.7)), kind: cape ? "cape" : "strip", groundAt: ground.real ? ground.height : undefined }, p.duration, U2, fps));
    }
    // modifiers (10D): spin, float, wobble, pulse, squash, jiggle, follow, look_at, trail — on top of everything else
    if (doc.version === 2 && (doc.objects || []).some((o) => o.opts.modifiers || o.opts.modifier || o.opts.mods)) applyModifiers({ p, doc, U: doc.units || 180, duration: p.duration, notes, contacts: physContacts, fx: (n) => fxFor(n) });
    if (doc.version === 2) runStoryRules();
    // collisions on the world map even without rules
    if (physContacts.length && !(p.storyEvents || []).some((e) => e.kind === "hit")) p.storyEvents = [...(p.storyEvents || []), ...facts.filter((f) => f.type === "hits" || f.type === "touches").map((f) => ({ t: f.t, label: `${f.who} ${f.type} ${f.target}`, x: f.at?.x, z: f.at?.z, kind: "hit" as const }))];
    report.contacts = physContacts.filter((q) => q.bName !== "ground" || q.speed > 2 * (doc.units || 180)).slice(0, 60).map((q) => `${q.t.toFixed(2)} s: ${q.aName} → ${q.bName} (${((q.speed) / (doc.units || 180)).toFixed(1)} m/s)`);
    // music and sound effects
    const audioLayer = (snd: { src: string; name: string; dur: number; peaks: number[] }, start: number, volume: number): AudioLayer => ({ id: "aud_" + Math.random().toString(36).slice(2, 9), kind: "audio", name: snd.name, visible: true, src: snd.src, start, offset: 0, dur: Math.min(snd.dur, Math.max(0.1, total - start + 0.5)), srcDur: snd.dur, volume, peaks: snd.peaks });
    if (sounds.__music) p.layers.push(audioLayer(sounds.__music, 0, doc.music!.volume));
    for (const q of propCues.filter((c) => c.kind === "sfx")) { const snd = sounds[q.what]; if (snd) p.layers.push(audioLayer(snd, q.t, 0.9)); else report.missing.push(`sound "${q.what}"`); }
  });
  useStore.getState().select(null); useStore.getState().setTime(0);
  return report;
}
