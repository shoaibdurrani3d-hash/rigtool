// 🕹 Motion Pilot window (Cartoon Animator 5.2's Motion Pilot; MP-1 2026-12-17, MP-2 2026-12-18: owner "Build MP-2", the panel control
// for control as in his CTA videos - mockup docs/mockups/mockups-mp2.html): puppet the selected character or object with the mouse.
// Sections Transform / Wave / Motion / Flock Settings add up; ⚙ = the Puppet Settings popup; 👁 Preview / ● Record arm it, Space starts
// and stops, Esc / right-click cancels. A recorded take = transform KEYS on the object's own rows + ONE "🕹 Puppet Clip" for the blended
// motion (core/pilot.ts + core/pilotRun.ts). Path Properties show here once the take's keys were converted to a path (core/takePath.ts).
// E6 (2026-12-19, owner "Build E6", mockup docs/mockups/mockups-e6.html): the 🎭 Object | 🌿 Scene switch. 🌿 Scene = the mouse drives the
// scenery (wind gusts, shakes, lights, clouds, physics - core/scenePilot.ts); nothing needs to be selected. Same footer, Space and Esc.
import { create } from "zustand";
import { useEffect, useState } from "react";
import type { Id, Scene, SceneNode } from "../core/types";
import { useApp } from "./store";
import { clientToWorld, worldToClient } from "./viewPos";
import { warpCursor } from "../platform";
import { applyPose, MODK, newAnim, setKey } from "../core/anim";
import { PAXES, PFOLDERS, PILOT_DEFAULT, PILOT_PROFILES, PTWEENS, PUPPET_DEFAULT, sectionOf, upOpts, upSet, type PAx, type PilotOpts, type PIn, type PMKind, type PProfile, type PTween, type PuppetSet } from "../core/pilot";
import { finishSession, fwdOf, FWD, pilotTarget, pivotW, showSession, startSession, stepSession, type PKind, type PSession, type PSource } from "../core/pilotRun";
import { detachPath, followPathKeys, pathModOf, resetPathOffset, takeRange, takeToPath } from "../core/takePath";
import { pathPoint, pathProgress, type Modifier } from "../core/mods";
import { captureOAnim, ELASTIC, PROP_MOTIONS, type OAnim } from "../core/objAnims";
import { dragStart, onDragDrop } from "./dragDrop";
import { worldBox } from "./hit";
import { toLib3D } from "../core/lib3d";
import { K as artK, SAMPLE_SECS, placeArt, sampleOpts } from "../core/pilotArt";
import { ALL_SAMPLES, ARROW } from "../core/pilotArt2";
import { loadRecorded, recordedNow, recordedOf, recordedThumb } from "../core/recorded";
import type { LibAnim } from "../core/motionLib";
import { CLIPS } from "../core/ffdLib";
import { loadLib, loadMine } from "./motion3dPanel";
import { rigOf } from "../core/rig";
import { MINC_ALL, type MyMotion } from "../core/myMotions";
import { myMotionOf } from "./motionClipUI";
import { mclipsOf } from "../core/motionClips";
import { bigClip, bigNow, bigThumb, loadBig } from "../core/bigLib";
import { idleAll, padsOf, replay } from "../core/pads";
import { usePads } from "./padStage";
import { pilotTake } from "./pilotPads";
import { inFilm, keysOnPath, letGo, pathAtFrame, paceAt, setPace, type Pace, pickPath, progressKey, READY_PATHS, routeOf, saveOnPath, shapePath, useReady as readyOn } from "../core/routes";
import { savePreset, usePresetList, deletePreset, presetsOf } from "./presetStore";
import { GuideButton } from "./guideView";
import { hitTest } from "./hit";
import { clickTarget } from "../core/doc";
import { FXP_PROFILES, FX_DST, FX_SRC, fxTake, fxTarget, upFxPilot, type FxDst, type FxPilotOpts, type FxSrc } from "../core/fxPilot";
import { SCENE_DEFAULT, SCENE_PROFILES, cloudGroups, lightTargets, sceneTake, upScene, type SceneOpts, type SIn, type STakeCtx } from "../core/scenePilot";
import type { Ptr, ToolHandler } from "./tools";

type MPState = "" | "armP" | "armR" | "preview" | "rec";
interface MPUI { tryOn: TryOn; mode: "obj" | "scene" | "fx"; xo: FxPilotOpts; xprof: string; so: SceneOpts; sprof: string; o: PilotOpts; set: PuppetSet; prof: string; state: MPState; showSet: boolean; showLib: boolean; showFwd: boolean; pick: boolean; pickPath: boolean; each: boolean; askPath: { path: Id; at: number } | null; drag: "prog" | "off"; lib: LibAnim[]; frames: number; put: (p: Partial<MPUI>) => void }
export type TryOn = "own" | "arrow" | "sel";
export const useMP = create<MPUI>((set) => ({ mode: "obj", xo: upFxPilot(null), xprof: "", so: { ...SCENE_DEFAULT }, sprof: "", o: { ...PILOT_DEFAULT }, set: { ...PUPPET_DEFAULT }, prof: "", state: "", showSet: false, showLib: false, showFwd: false, pick: false, pickPath: false, each: false, tryOn: "own", askPath: null, drag: "prog", lib: [], frames: 0, put: (p) => set(p) }));
const S = () => useApp.getState(), U = () => useMP.getState();
// the flock's boxes on the canvas show as soon as the flock changes (not on the next mouse move)
if (typeof window !== "undefined") useMP.subscribe((s, p) => { if (s.askPath !== p.askPath && !s.askPath) hoverPath = null; if (s.o.members !== p.o.members || s.o.leader !== p.o.leader) (window as unknown as { __t2overlay?: () => void }).__t2overlay?.(); });
// while an object is piloted: the plain arrow as cursor and no boxes over the drawing, so you see the motion and the mouse (css: body.piloting)
if (typeof document !== "undefined") useMP.subscribe((s, p) => { if (s.state !== p.state) document.body.classList.toggle("piloting", s.mode === "obj" && (s.state === "preview" || s.state === "rec")); });
const setO = (p: Partial<PilotOpts>) => { U().put({ o: { ...U().o, ...p }, prof: "" }); keepOn(); };
const setS = (p: Partial<PuppetSet>) => { U().put({ set: { ...U().set, ...p } }); keepOn(); };
// every object keeps its own settings (Cartoon Animator: a copy of an object takes its Motion Pilot settings along; each character of a
// Puppet Stage has its own): the panel writes them on the selected object, and shows them when it is picked again
const PILOT = "pilotSet"; interface Kept { o: PilotOpts; set: PuppetSet; prof?: string; grp?: number }      // grp = objects of one example that go as one flock beside the others (the leaves behind a cyclist)
const keptOf = (n: SceneNode | undefined): Kept | null => { const k = (n?.extra as Record<string, unknown> | undefined)?.[PILOT] as { o: unknown; set: unknown; prof?: string; grp?: number } | undefined; return k ? { o: upOpts(k.o), set: upSet(k.set), prof: k.prof, grp: k.grp } : null; };
function keepOn(id = pilotTarget(S().doc.scene, S().selection[0])?.id) { const s = S().doc.scene, n = id ? s.nodes[id] : undefined; if (!n || running()) return; const u = U(), k = { o: { ...u.o, leader: null, members: [] }, set: u.set, ...(u.prof ? { prof: u.prof } : {}), ...(keptOf(n)?.grp !== undefined ? { grp: keptOf(n)!.grp } : {}) }; if (JSON.stringify((n.extra as Record<string, unknown> | undefined)?.[PILOT]) === JSON.stringify(k)) return;
  useApp.setState((q) => ({ doc: { ...q.doc, scene: { ...q.doc.scene, nodes: { ...q.doc.scene.nodes, [n.id]: { ...n, extra: { ...(n.extra ?? {}), [PILOT]: k } } as SceneNode } } } })); }      // (settings, not a step to undo)
if (typeof window !== "undefined") useApp.subscribe((s, p) => { if (s.selection === p.selection || s.selection[0] === p.selection[0] || U().state) return; const t = pilotTarget(s.doc.scene, s.selection[0]), k = t ? keptOf(s.doc.scene.nodes[t.id]) : null; if (k) { const o = U().o; U().put({ o: { ...k.o, leader: o.leader, members: o.members }, set: k.set, prof: k.prof ?? "" }); } });
const setSO = (p: Partial<SceneOpts>) => U().put({ so: { ...U().so, ...p }, sprof: "" });
let libP: Promise<LibAnim[]> | null = null;
const libReady = () => (libP ??= loadLib().then((c) => { const a = toLib3D(c.lib).anims; U().put({ lib: a }); return a; }));

// the cursor anywhere over the canvas (world units), a click on the canvas
const cur = { x: 0, y: 0, ok: false };
let click = false;
const toWorld = (cx: number, cy: number): [number, number] | null => (document.querySelector(".t2-viewport") ? clientToWorld(cx, cy) : null);
const running = () => U().state === "preview" || U().state === "rec";
if (typeof window !== "undefined") window.addEventListener("pointermove", (e) => { const w = toWorld(e.clientX, e.clientY); if (w) { cur.x = w[0]; cur.y = w[1]; cur.ok = true; } }, { passive: true });

const selTargets = (s: Scene): Id[] => S().selection.map((id) => pilotTarget(s, id)?.id).filter((x, i, a): x is Id => !!x && a.indexOf(x) === i);
// what is piloted: the selection's character / object, or the flock (leader first)
function targetsNow(s: Scene, o: PilotOpts): Id[] {
  const sel = selTargets(s), mem = o.members.filter((m) => s.nodes[m]);
  if (!mem.length) { const L = o.leader && sel.includes(o.leader) ? o.leader : sel[0]; return L ? [L, ...sel.filter((q) => q !== L)] : []; }      // several selected = they all go: the first one picked leads (Cartoon Animator: the leader first, then Ctrl + the others)
  const lead = o.leader && s.nodes[o.leader] ? o.leader : sel[0]; if (!lead) return [];
  return [lead, ...mem.filter((m) => m !== lead)];
}
const kindLabel: Record<PKind, string> = { rig: "character", fb: "free-bone character", obj: "object" };
const oanims = (): OAnim[] => [...ELASTIC, ...PROP_MOTIONS, ...presetsOf<OAnim>("oanim").map((p) => ({ ...p.data, id: p.id, name: p.name, cat: "User Created" }))];
async function sourceOf(o: PilotOpts, of?: Id): Promise<PSource> {
  if (!o.motion || !o.mId) return null;
  if (o.mKind === "ffd") return { kind: "ffd", id: o.mId };
  if (o.mKind === "seq") return { kind: "seq" };
  if (o.mKind === "anim") { const a = oanims().find((q) => q.id === o.mId); return a ? { kind: "anim", anim: a } : null; }
  if (o.mKind === "own") { const s0 = S().doc.scene, id = of ?? targetsNow(s0, o)[0], a = id ? captureOAnim(s0, id, s0.nodes[id].name + " animation") : null; return a ? { kind: "anim", anim: { ...a, id: "own" } } : null; }      // the object's own keys (and its parts')
  if (o.mKind === "rec") { await loadRecorded(); const c = recordedOf(o.mId); return c ? { kind: "lib", src: { kind: "bvh", clip: c }, id: c.id, name: c.name, rec: true } : null; }
  if (o.mKind === "my") { const q = presetsOf<MyMotion>("m3").find((z) => z.id === o.mId); return q ? { kind: "my", m: q.data, id: q.id, name: q.name } : null; }
  if (o.mKind === "clip") { const s0 = S().doc.scene, c = mclipsOf(s0).find((q) => q.id === o.mId); return c ? { kind: "my", m: myMotionOf(s0, c, MINC_ALL).m, id: c.id, name: c.name } : null; }      // a clip of the timeline, as it is now (Collect Clip)
  if (o.mKind === "big" || o.mKind === "bvh") { await loadRecorded(); const c = recordedOf(o.mId) ?? loadMine().find((q) => q.id === o.mId) ?? (await bigClip(o.mId).catch(() => null)); return c ? { kind: "lib", src: { kind: "bvh", clip: c }, id: c.id, name: c.name, rec: true } : null; }
  const a = (await libReady()).find((q) => q.id === o.mId) ?? presetsOf<LibAnim>("anim").filter((q) => q.id === o.mId).map((q) => ({ ...q.data, id: q.id, n: q.name }))[0]; return a ? { kind: "lib", src: { kind: "lib", anim: a }, id: a.id, name: a.n } : null;
}

let raf = 0, sess: PSession[] | null = null, live: Scene | null = null, before: Scene | null = null, f0 = 0, at = 0;
// Cursor Start Position: the cursor starts on the object's pivot (or the view's centre). The desktop app puts the mouse there. A browser cannot,
// so what is missing (join) is taken away while the mouse moves: the object comes under the cursor softly instead of being led from afar
const join = { x: 0, y: 0, len: 1 }; let seenAt = { x: 0, y: 0 };
const led = (x: number, y: number) => ({ x: x - join.x, y: y - join.y });
function unjoin(dx: number, dy: number) { const d = Math.hypot(dx, dy); if (d > 0 && (join.x || join.y)) { const k = Math.exp(-d / (join.len * 0.45 + 40)); join.x *= k; join.y *= k; if (Math.hypot(join.x, join.y) < 0.5) join.x = join.y = 0; } }
// ▶ start piloting (Preview: nothing is kept; Record: the timeline runs from the playhead and every frame is kept)
export async function startPilot(rec: boolean) {
  stopPilot(false); if (U().mode === "scene") { startScene(rec); return; } if (U().mode === "fx") { startFx(rec); return; } const o = U().o, set = U().set, s0 = S().doc.scene, ids = targetsNow(s0, o);
  if (!ids.length) { S().say("🕹 Select a character or an object to pilot (a flock: its leader and followers, then Apply to Selected Objects)"); U().put({ state: "" }); return; }
  // each with its own settings = one session per object; else one for all (the leader's settings)
  const runs: { o: PilotOpts; set: PuppetSet; ids: Id[]; src: PSource }[] = [];
  if (U().each && ids.length > 1) { const of: Record<number, (typeof runs)[number]> = {}; for (const id of ids) { const k = keptOf(s0.nodes[id]), g = k?.grp; if (g !== undefined && of[g]) { of[g].ids.push(id); continue; } const po = k && id !== pilotTarget(s0, S().selection[0])?.id ? k.o : o; runs.push({ o: po, set: k && po === k.o ? k.set : set, ids: [id], src: await sourceOf(po, id) }); if (g !== undefined) of[g] = runs[runs.length - 1]; } }
  else runs.push({ o, set, ids, src: await sourceOf(o) });
  if (runs.some((r) => r.o.motion && r.o.mId && !r.src)) S().say("🕹 The Blend Motion could not be loaded: piloting without it");
  const A = s0.anim ?? newAnim(), fps = A.fps ?? 24; f0 = S().frame; at = f0; click = false; before = s0; const stage = padsOf(s0).length > 0 && !!document.querySelector(".pads");
  let ext: Scene = rec || stage ? { ...s0, anim: { ...A, frames: Math.max(A.frames, f0 + fps * 120) } } : s0; if (stage) ext = idleAll(ext, f0, f0 + fps * 120); const v = S().view, list: PSession[] = [], from: [number, number] = set.start === "center" ? [v.cx, v.cy] : pivotW(ext, ids[0], f0, runs[0].o);
  { const [hx, hy] = worldToClient(...from), box = document.querySelector(".t2-viewport")?.getBoundingClientRect(), inside = !!box && hx > box.left + 2 && hx < box.right - 2 && hy > box.top + 2 && hy < box.bottom - 2; if (inside && (await warpCursor(hx, hy))) { cur.x = from[0]; cur.y = from[1]; cur.ok = true; } }
  if (!cur.ok) { cur.x = from[0]; cur.y = from[1]; } join.x = cur.x - from[0]; join.y = cur.y - from[1]; join.len = Math.hypot(join.x, join.y) || 1; seenAt = { x: cur.x, y: cur.y };
  for (const r of runs) { const q = startSession(ext, r.ids, r.o, r.set, r.src, from, [v.cx, v.cy], f0); ext = q.base; list.push(q); }
  sess = list; live = ext; pilotTake.now = stage ? { at: () => at, base: () => live!, setBase: (q) => { live = q; }, ops: [] } : null; if (stage) usePads.setState({ live: true });
  U().put({ state: rec ? "rec" : "preview", frames: 0, pick: false, pickPath: false });
  const seen = (f: number, base: Scene) => sess!.reduce((q, z) => showSession(z, q, f), base);
  // it moves with the screen (60 times a second), not with the timeline's 24 frames: each screen picture steps the pilot by the time that has
  // gone by; what is recorded is taken on the whole timeline frames in between. The timeline and the panel follow frame by frame
  let last = 0, done = 0, base: Scene | null = null, baseAt = -1;
  const tick = (now: number) => {
    if (!sess || !live) return; raf = requestAnimationFrame(tick); if (!last) { last = now; return; } const ms = now - last; if (ms < 11) return; last = now;      // (a 144 Hz screen: every second picture)
    const go = Math.min(0.25, ms / 1000) * fps, a = seenAt, b = { x: cur.x, y: cur.y }; seenAt = b; const c = click; click = false; let u = 0;
    while (u < go - 1e-6) { const next = Math.floor(done + 1e-6) + 1, step = Math.min(go - u, next - done), whole = done + step > next - 1e-6; u += step; done = whole ? next : done + step; const w = u / go; unjoin(((b.x - a.x) * step) / go, ((b.y - a.y) * step) / go);
      const inp: PIn = { ...led(a.x + (b.x - a.x) * w, a.y + (b.y - a.y) * w), click: c && u - step < 1e-6 }; for (const z of sess) stepSession(z, inp, rec && whole, step); if (whole && (rec || stage)) at++; }
    if (rec && S().frame !== at) { useApp.setState({ frame: at, time: at / fps }); U().put({ frames: at - f0 }); }
    if (rec || stage) { if (baseAt !== at || stage) { base = applyPose(live, at); baseAt = at; } } else base = live;
    S().preview(seen(rec ? at : f0, base!));
  };
  S().preview(live); raf = requestAnimationFrame(tick);
  S().say((rec ? `● Recording from frame ${f0}: move the mouse - Space stops (keeps the take), Esc cancels` : "👁 Previewing: move the mouse - Space or Esc stops (nothing is kept)") + (stage ? ". The pads of the 🎛 Puppet Stage act too" : ""));
}
// ■ stop: keep = a recorded take becomes keys + a Puppet Clip (one undo step); otherwise everything goes back as it was
export function stopPilot(keep: boolean) {
  if (raf) cancelAnimationFrame(raf); raf = 0; if (xT) { stopFx(keep); return; } if (sBase) { stopScene(keep); return; } const s = sess, b = before, st = U().state, ops = pilotTake.now?.ops ?? [], stageOn = !!pilotTake.now; sess = null; live = null; before = null; if (pilotTake.now) usePads.setState({ down: {} }); pilotTake.now = null;
  if (st) U().put({ state: "" });
  if (!s || !b) return;
  if (st === "rec" && keep && s[0].n > 0) {
    const r = s.reduce((q, z) => { const w = finishSession(z, q.scene, f0); return { scene: w.scene, clips: [...q.clips, ...w.clips], keyed: [...q.keyed, ...w.keyed], ffd: [...q.ffd, ...w.ffd] }; }, { scene: b, clips: [] as string[], keyed: [] as Id[], ffd: [] as string[] }), n = s[0].n; if (stageOn) r.scene = idleAll(r.scene, f0, f0 + n); if (ops.length) r.scene = replay(r.scene, ops.map((q) => ({ ...q, held: undefined }))); const cl = r.clips.length + r.ffd.length; useApp.setState({ frame: f0, time: f0 / (r.scene.anim?.fps ?? 24) });      // back at the take's first frame before it is committed (nothing is auto-keyed at its end)
    S().preview(applyPose(r.scene, f0)); S().commitFrom(b, `Motion Pilot: frames ${f0} - ${f0 + n}`); S().setFrame(f0);
    S().say(`🕹 Recorded frames ${f0} - ${f0 + n}: transform keys on ${r.keyed.length > 1 ? r.keyed.length + " objects" : "the object"}'s rows${cl ? ` + ${cl > 1 ? cl + " Puppet Clips" : "one 🕹 Puppet Clip"}` : ""} - ▶ play to watch; right-click a position key › Convert to Path`); return;
  }
  S().preview(b); S().setFrame(f0); if (st === "rec") S().say("🕹 Take cancelled - nothing was recorded");
}
// ---- 🌿 Scene: the performance = cursor + button per frame; the take is worked out from it (live on every frame, kept on Stop) ----
let sBase: Scene | null = null, sExt: Scene | null = null, sFr: SIn[] = [], sDown = false;
const BG = /sky|star|moon|sun|ground|grass|field|meadow|cloud|mountain|hill|water|lake|river|sea|road|path|forest|backdrop|floor|flower/i;
// what is under the cursor for 🧲 (a click drops / shatters it, a drag throws it): what a click selects, not the scenery behind
export function scenePick(s: Scene, x: number, y: number, tol = 6 / S().view.zoom): Id | null {
  const hit = hitTest(s, x, y, tol), top = hit ? clickTarget(s, hit)[0] ?? hit : null, n = top ? s.nodes[top] : null;
  if (!n || n.locked) return null; const g = n.kind === "group" && n.gen ? n : n.parent ? s.nodes[n.parent] : undefined;      // a generator item's shape: its generator says whether it is scenery
  if (g && g.kind === "group" && g.gen && BG.test(String(g.gen.asset))) return null; return n.id;
}
export function sceneBox(s: Scene, id: Id): [number, number, number, number] | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; const eat = (q: Id) => { const n = s.nodes[q]; if (!n || !n.visible) return; if (n.kind === "group") { n.children.forEach(eat); return; } const b = worldBox(s, n); x0 = Math.min(x0, b.x0); y0 = Math.min(y0, b.y0); x1 = Math.max(x1, b.x1); y1 = Math.max(y1, b.y1); };
  eat(id); return x1 > x0 ? [x0, y0, x1, y1] : null;
}
const sCtx = (s: Scene): STakeCtx => ({ pick: (x, y) => scenePick(s, x, y), box: (id, q) => sceneBox(q, id), selection: S().selection.map((id) => clickTarget(s, id)[0] ?? id).filter((x, i, a) => !!s.nodes[x] && a.indexOf(x) === i) });
function startScene(rec: boolean) {
  const s0 = S().doc.scene, A = s0.anim ?? newAnim(), fps = A.fps ?? 24; f0 = S().frame; at = f0; sBase = s0; sFr = []; sDown = false;
  sExt = { ...s0, anim: { ...A, frames: Math.max(A.frames, f0 + fps * 120) } }; const ctx = sCtx(s0), so = U().so;
  U().put({ state: rec ? "rec" : "preview", frames: 0, pick: false });
  let last = 0, acc = 0;
  const tick = (now: number) => {
    if (!sBase || !sExt) return; if (!last) last = now; const dt = Math.min(0.25, (now - last) / 1000); last = now; acc += dt * fps; let stepped = false;
    // the frames since the last screen update get the cursor spread evenly from where it was to where it is (a slow redraw must not turn a
    // swipe or a throw into steps: the speed at the release would be lost)
    const k = Math.floor(acc); if (k > 0) { acc -= k; const p0 = sFr[sFr.length - 1] ?? { x: cur.x, y: cur.y }, dn = sDown || click; click = false;
      for (let j = 1; j <= k; j++) sFr.push({ x: p0.x + ((cur.x - p0.x) * j) / k, y: p0.y + ((cur.y - p0.y) * j) / k, down: dn }); at += k; stepped = true; }
    if (stepped) { useApp.setState({ frame: at, time: at / fps }); S().preview(applyPose(sceneTake(sExt, sFr, so, f0, ctx).scene, at)); U().put({ frames: at - f0 }); }
    raf = requestAnimationFrame(tick);
  };
  S().preview(s0); raf = requestAnimationFrame(tick);
  S().say(rec ? `● Recording the scene from frame ${f0}: swipe = a gust, click = shake / flash / ${so.click === "none" ? "nothing" : so.click}, drag = ${so.drag === "throw" ? "throw" : "a gust"} - Space stops (keeps the take), Esc cancels` : "👁 Previewing the scene: swipe, click, move - Space or Esc stops (nothing is kept)");
}
// ---- ✦ Effect: the mouse plays an effect; every sample becomes keys on it (core/fxPilot.ts), and the particles answer like in the film
let xT: ReturnType<typeof fxTarget> = null;
function startFx(rec: boolean) {
  const s0 = S().doc.scene, T = fxTarget(s0, S().selection[0]); if (!T) { S().say("🕹 Select an effect first (click its ✦ mark, or its row in Layers)"); U().put({ state: "" }); return; }
  const A = s0.anim ?? newAnim(), fps = A.fps ?? 24; f0 = S().frame; at = f0 - 1; sBase = s0; sFr = []; sDown = false; click = false; xT = T; sExt = { ...s0, anim: { ...A, frames: Math.max(A.frames, f0 + fps * 120) } }; U().put({ state: rec ? "rec" : "preview", frames: 0, pick: false }); useApp.setState({ playing: false });
  let last = 0, acc = 1; const o = U().xo;
  const tick = (now: number) => {
    if (!xT || !sExt) return; if (!last) last = now; const dt = Math.min(0.25, (now - last) / 1000); last = now; acc += dt * fps; const k = Math.floor(acc);
    if (k > 0) { acc -= k; const p0 = sFr[sFr.length - 1] ?? { x: cur.x, y: cur.y }, dn = sDown || click; click = false; for (let j = 1; j <= k; j++) sFr.push({ x: p0.x + ((cur.x - p0.x) * j) / k, y: p0.y + ((cur.y - p0.y) * j) / k, down: dn }); at += k; useApp.setState({ frame: at, time: at / fps }); S().preview(applyPose(fxTake(sExt, xT, sFr, o, f0, true), at)); U().put({ frames: at - f0 + 1 }); }
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick); S().say(rec ? `● Recording ${s0.nodes[T.burn ?? T.top].name} from frame ${f0}: move the mouse${o.button === "off" ? "" : ", hold the button = it comes out"} - Space stops (keeps the take), Esc cancels` : "👁 Previewing the effect: Space or Esc stops (nothing is kept)");
}
function stopFx(keep: boolean) {
  const b = sBase!, T = xT!, st = U().state, fr = sFr, n = fr.length; sBase = null; sExt = null; xT = null; sFr = []; sDown = false; if (st) U().put({ state: "" });
  if (st === "rec" && keep && n > 2) { const s1 = fxTake(b, T, fr, U().xo, f0); useApp.setState({ frame: f0, time: f0 / (s1.anim?.fps ?? 24) }); S().preview(applyPose(s1, f0)); S().commitFrom(b, `Motion Pilot effect: frames ${f0} - ${f0 + n - 1}`); S().setFrame(f0); S().say(`✦ Recorded frames ${f0} - ${f0 + n - 1}: keys on ${b.nodes[T.burn ?? T.top].name} - ▶ play to watch; change them on the timeline`); return; }
  S().preview(b); S().setFrame(f0); if (st === "rec") S().say("✦ Take cancelled - nothing was recorded");
}
function stopScene(keep: boolean) {
  const b = sBase!, st = U().state, fr = sFr, n = fr.length; sBase = null; sExt = null; sFr = []; sDown = false; if (st) U().put({ state: "" });
  if (st === "rec" && keep && n > 0) {
    const r = sceneTake(b, fr, U().so, f0, sCtx(b)); useApp.setState({ frame: f0, time: f0 / (r.scene.anim?.fps ?? 24) });
    S().preview(applyPose(r.scene, f0)); S().commitFrom(b, `Scene take: frames ${f0} - ${f0 + n - 1}`); S().setFrame(f0);
    S().say(`🌿 Scene take, frames ${f0} - ${f0 + n - 1}: ${r.done.length ? r.done.join(" · ") : "nothing to keep (swipe, click or move the mouse while it records)"} - ▶ play to watch; the events are on the timeline's 🌿 Scene take row`); return;
  }
  S().preview(b); S().setFrame(f0); if (st === "rec") S().say("🌿 Scene take cancelled - nothing was recorded");
}
if (typeof window !== "undefined") window.addEventListener("pointerup", () => { sDown = false; }, true);

// Space / Esc while the 🕹 tool is on or piloting (capture: before the timeline's Space = play)
if (typeof window !== "undefined") window.addEventListener("keydown", (e) => {
  if (S().tool !== "pilot" && !U().state) return; const t = e.target as HTMLElement | null;
  if (t && ((t.tagName === "INPUT" && !["checkbox", "radio", "range", "button"].includes((t as HTMLInputElement).type)) || t.tagName === "TEXTAREA" || t.tagName === "SELECT")) return;
  const st = U().state;
  if (e.code === "Space") { e.preventDefault(); e.stopImmediatePropagation(); if (e.repeat) return; if (st === "preview" || st === "rec") stopPilot(true); else void startPilot(st === "armR"); return; }
  if (e.key === "Escape" && (st || U().pick || U().pickPath)) { e.preventDefault(); e.stopImmediatePropagation(); if (st) stopPilot(false); U().put({ pick: false, pickPath: false, askPath: null }); }
}, true);

// ---- Convert to Path (the timeline's right-click on a position key; the window's Path Properties) ----
export function convertToPath(id: Id, a?: number, b?: number): boolean {
  const s = S().doc.scene, t = pilotTarget(s, id)?.id ?? id, r = takeToPath(s, t, a, b);
  if (!r) { S().say("⤳ Convert to Path needs position keys that move (record a 🕹 Motion Pilot take with Move on, or key Position X / Y)"); return false; }
  S().setScene(r.scene, "Convert to Path", null, true); S().select([t]);
  S().say(`⤳ "${r.scene.nodes[r.path].name}": the take's position keys are now a path - move its points with ◇ Edit points (D); 🕹 Motion Pilot › Path Properties has Progression, Follow Path and the offsets`); return true;
}
const modP = (mid: string, patch: Modifier["p"], label: string, key?: string) => { const s = S().doc.scene; let next: Scene = { ...s, mods: (s.mods ?? []).map((m) => (m.id === mid ? { ...m, p: { ...m.p, ...patch } } : m)) };
  if (key) for (const k of Object.keys(patch)) next = setKey(next, MODK + mid, "p." + k, S().frame, patch[k] as number);      // offsets are keyed where the playhead is (CTA: Path_Offset keys)
  S().setScene(next, label, "mpp:" + mid + Object.keys(patch).join(), !!key); };

// ⤳ picking a path on the canvas: the line under the mouse and where on it (a start, an end or a point of it is taken when near)
let hoverPath: { path: Id; at: number } | null = null;
const lines = (s: Scene): SceneNode[] => Object.values(s.nodes).filter((n) => n.kind === "shape" && n.visible && n.geom.type === "path" && !n.gi && !(n.parent && rigOf(s.nodes[n.parent] ?? undefined)) && (!!(n.extra as { route?: 1 } | undefined)?.route || !n.fill));
function pathNear(s: Scene, x: number, y: number, tol: number): { path: Id; at: number } | null { let best = tol, r: { path: Id; at: number } | null = null; for (const n of lines(s)) { const u = pathProgress(s, n.id, x, y); if (u === null) continue; const q = pathPoint(s, n.id, u)!, d = Math.hypot(q.x - x, q.y - y); if (d < best) { best = d; const a = pathPoint(s, n.id, 0)!, b = pathPoint(s, n.id, 1)!; r = { path: n.id, at: Math.hypot(a.x - x, a.y - y) < tol * 2 ? 0 : Math.hypot(b.x - x, b.y - y) < tol * 2 ? 1 : Math.round(u * 1000) / 1000 }; } } return r; }
/** the object gets on a path at the playhead; a path that keeps keys asks first (Use path keys / Default) */
function takePath(id: Id, path: Id, at: number, keys?: boolean) { const s = S().doc.scene, f = S().frame, K = keysOnPath(s.nodes[path]); if (K && keys === undefined) { U().put({ askPath: { path, at } }); return; } U().put({ askPath: null });
  const on = !!routeOf(s, id), next = pickPath(s, id, path, f, { at, keys }); S().setScene(applyPose(next, f), on ? "Jump to a path" : "Pick a path", null, true); S().say(`⤳ ${s.nodes[id].name} is on "${s.nodes[path].name}" from frame ${f}${keys ? ", with the keys kept on it" : ". Now go to a later frame and drag Progression to 100"}`); }
let pdrag: { mid: string; base: Scene; x: number; y: number; ox: number; oy: number } | null = null;
export function motionPilotTool(): ToolHandler {
  return {
    down(p: Ptr) {
      if (running()) { click = true; sDown = true; return; }
      const s = S().doc.scene;
      if (U().pick) {      // 🖉 the leader: what a click selects (the whole butterfly, not the wing under the pointer); the old leader follows now
        const hit = hitTest(s, p.wx, p.wy, 6 / p.zoom), top = hit ? clickTarget(s, hit)[0] ?? hit : undefined, t = pilotTarget(s, top);
        if (t) { const o = U().o; setO({ leader: t.id, members: [...o.members, ...(o.leader ? [o.leader] : [])].filter((m, i, a) => m !== t.id && a.indexOf(m) === i) }); S().say(`🕹 Leader Object: ${s.nodes[t.id].name}`); } else S().say("🖉 Nothing there - click the object that leads");
        U().put({ pick: false }); return; }
      if (U().pickPath) { const h = pathNear(s, p.wx, p.wy, 14 / p.zoom), id = pilotTarget(s, S().selection[0])?.id; U().put({ pickPath: false }); if (!h || !id) { S().say("Nothing there: click a path line (a line drawn with the ✒ Pen, or a ready path)"); return; } takePath(id, h.path, h.at); return; }
      if (U().state) return;
      // not piloting: a click selects as the Select tool does (Shift adds / takes out; empty canvas = nothing selected), so the leader and
      // its followers can be picked with the window open. A press ON the selected object that follows a path drags it (Drag mode).
      const hit = hitTest(s, p.wx, p.wy, 6 / p.zoom), top = hit ? clickTarget(s, hit)[0] ?? hit : null, tg = pilotTarget(s, S().selection[0]), m = tg ? pathModOf(s, tg.id) : undefined;
      if (m && tg && top && pilotTarget(s, top)?.id === tg.id && !p.shift) { pdrag = { mid: m.id, base: s, x: p.wx, y: p.wy, ox: Number(m.p.ox ?? 0), oy: Number(m.p.oy ?? 0) }; return; }
      if (top) S().select([top], p.shift ? "toggle" : "set"); else if (!p.shift) S().select([]);
    },
    move(p: Ptr) {
      if (U().pickPath) { const h = pathNear(S().doc.scene, p.wx, p.wy, 14 / p.zoom); if (h?.path !== hoverPath?.path || h?.at !== hoverPath?.at) { hoverPath = h; (window as unknown as { __t2overlay?: () => void }).__t2overlay?.(); } return; }
      if (!pdrag || !p.buttons) return; const m = (pdrag.base.mods ?? []).find((q) => q.id === pdrag!.mid); if (!m) return;
      const patch: Modifier["p"] = U().drag === "prog" ? { progress: Math.round((pathProgress(pdrag.base, String(m.p.path), p.wx - Number(m.p.ox ?? 0), p.wy - Number(m.p.oy ?? 0)) ?? 0) * 1000) / 10 } : { ox: Math.round(pdrag.ox + p.wx - pdrag.x), oy: Math.round(pdrag.oy + p.wy - pdrag.y) };
      let next: Scene = { ...pdrag.base, mods: (pdrag.base.mods ?? []).map((q) => (q.id === m.id ? { ...q, p: { ...q.p, ...patch } } : q)) };
      for (const k of Object.keys(patch)) if (k !== "progress" || pdrag.base.anim?.tracks[MODK + m.id]?.["p.progress"]) next = setKey(next, MODK + m.id, "p." + k, S().frame, patch[k] as number);
      S().preview(next);
    },
    up() { sDown = false; if (!pdrag) return; const b = pdrag.base; pdrag = null; if (S().doc.scene !== b) S().commitFrom(b, U().drag === "prog" ? "Path: progression" : "Path: offset"); },
    overlay(x, px) {      // the flock's leader in a red box (Cartoon Animator's red selection), its followers in thin orange
      const s = S().doc.scene, o = U().o; if (hoverPath && U().pickPath) { const q = pathPoint(s, hoverPath.path, hoverPath.at); if (q) { x.save(); x.lineWidth = 3 * px; x.strokeStyle = "#ffd63c"; x.beginPath(); for (let i = 0; i <= 120; i++) { const z = pathPoint(s, hoverPath.path, i / 120)!; if (i) x.lineTo(z.x, z.y); else x.moveTo(z.x, z.y); } x.stroke(); x.fillStyle = "#ffd63c"; x.beginPath(); x.arc(q.x, q.y, 6 * px, 0, 7); x.fill(); x.restore(); } }
      const all = targetsNow(s, o), mem = all.slice(1); if (!mem.length) return; const lead = all[0];
      const boxOf = (id: Id) => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; const eat = (q: Id) => { const n = s.nodes[q]; if (!n || !n.visible) return; if (n.kind === "group") { n.children.forEach(eat); return; } const b = worldBox(s, n); x0 = Math.min(x0, b.x0); y0 = Math.min(y0, b.y0); x1 = Math.max(x1, b.x1); y1 = Math.max(y1, b.y1); }; eat(id); return x1 > x0 ? [x0, y0, x1 - x0, y1 - y0] : null; };
      x.save(); x.lineWidth = 1.5 * px; x.strokeStyle = "rgba(255,170,60,0.85)"; x.setLineDash([5 * px, 4 * px]);
      for (const m of mem) { const b = boxOf(m); if (b) x.strokeRect(b[0], b[1], b[2], b[3]); }
      if (lead) { const b = boxOf(lead); if (b) { x.setLineDash([]); x.lineWidth = 2.5 * px; x.strokeStyle = "#ff3b3b"; x.strokeRect(b[0] - 3 * px, b[1] - 3 * px, b[2] + 6 * px, b[3] + 6 * px); } }
      x.restore();
    },
    hovers: () => U().o.members.length > 0 || U().pickPath || S().selection.length > 1,
    busy: () => running() || !!pdrag,
    cancel() { if (U().pickPath) U().put({ pickPath: false }); if (pdrag) { S().preview(pdrag.base); pdrag = null; } if (U().state) stopPilot(false); U().put({ pick: false }); },
    finish() { if (!U().state && !U().pick && !U().pickPath) return false; U().put({ pickPath: false }); if (U().state) stopPilot(false); U().put({ pick: false }); return true; },
    hint: () => (U().mode === "fx" && !U().pick ? (U().state === "rec" ? `● Recording the effect (${U().frames} frames) · Press [SPACE] Key to Stop · Esc cancels` : U().state === "preview" ? "👁 Previewing the effect…… Press [SPACE] Key to Stop" : U().state === "armR" ? "● Press [SPACE] Key to Record the effect" : "✦ Effect: Press [SPACE] Key to Preview · ● Record then Space = record keys on the effect") : U().mode === "scene" && !U().pick ? (U().state === "rec" ? `● Recording the scene (${U().frames} frames): swipe = gust · click = shake / flash · drag = throw · Press [SPACE] Key to Stop · Esc cancels` : U().state === "preview" ? "👁 Previewing the scene…… swipe / click / move · Press [SPACE] Key to Stop" : U().state === "armR" ? "● Press [SPACE] Key to Record the scene" : "🌿 Scene: Press [SPACE] Key to Preview · ● Record then Space = record a scene take") : U().pick ? "🖉 Click the object that leads the flock (Esc = cancel)" : U().state === "rec" ? `● Recording (${U().frames} frames): move the mouse · click = the Motion's click trigger · Press [SPACE] Key to Stop · Esc cancels` : U().state === "preview" ? "👁 Previewing…… Press [SPACE] Key to Stop" : U().state === "armR" ? "● Press [SPACE] Key to Record" : "🕹 Motion Pilot: Press [SPACE] Key to Preview · ● Record then Space = record a take"),
  };
}

// ---------------- the window ----------------
const stop = (e: React.KeyboardEvent) => e.stopPropagation();
const num = (v: string, min: number, max: number) => Math.max(min, Math.min(max, +v || 0));
const Chk = ({ k, on, set, children, title, dis }: { k: string; on: boolean; set: (v: boolean) => void; children: React.ReactNode; title?: string; dis?: boolean }) => <label className={"mp-chk" + (dis ? " off" : "")} title={title}><input type="checkbox" data-mp={k} checked={on} disabled={dis} onChange={(e) => set(e.target.checked)} /> {children}</label>;
const Rad = ({ k, on, set, children, dis }: { k: string; on: boolean; set: () => void; children: React.ReactNode; dis?: boolean }) => <label className={"mp-chk" + (dis ? " off" : "")}><input type="radio" data-mp={k} checked={on} disabled={dis} onChange={set} /> {children}</label>;
const Ax = ({ k, v, set, dis, tip }: { tip?: string; k: string; v: PAx; set: (v: PAx) => void; dis?: boolean }) => <select className="mp-ax" data-mp={k} value={v} disabled={dis} title={tip ?? "The mouse direction that drives it (X = right, -X = left, Y = up, -Y = down)"} onChange={(e) => set(e.target.value as PAx)}>{PAXES.map(([id, l]) => <option key={id} value={id}>{l}</option>)}</select>;
// a slider with its number box (and the mouse-direction list beside it)
function SN({ k, label, v, min, max, step, set, ax, setAx, dis, wide, top = max, axT }: { top?: number; axT?: string; k: string; label: string; v: number; min: number; max: number; step: number; set: (v: number) => void; ax?: PAx; setAx?: (v: PAx) => void; dis?: boolean; wide?: boolean }) {
  return <div className={"mp-sn" + (dis ? " off" : "") + (wide ? " wide" : "")}><span>{label}</span><input type="range" data-mp={k + "-s"} min={min} max={max} step={step} value={v} disabled={dis} onChange={(e) => set(+e.target.value)} />
    <input type="number" className="mp-num" data-mp={k} min={min} max={top} step={step} value={v} disabled={dis} onChange={(e) => set(num(e.target.value, min, top))} onKeyDown={stop} />{ax !== undefined && setAx ? <Ax tip={axT} k={k + "Ax"} v={ax} set={setAx} dis={dis} /> : <i className="mp-axgap" />}</div>;
}
// a wave's range: from .. to (🔒 = the same distance both ways)
function FT({ k, label, a, b, min, max, step, set, lock, setLock, dis }: { k: string; label: string; a: number; b: number; min: number; max: number; step: number; set: (a: number, b: number) => void; lock?: boolean; setLock?: (v: boolean) => void; dis?: boolean }) {
  return <div className={"mp-ft" + (dis ? " off" : "")}><span>{label}</span>
    <input type="number" className="mp-num" data-mp={k + "0"} min={min} max={max} step={step} value={a} disabled={dis} onChange={(e) => { const v = num(e.target.value, min, max); set(v, lock ? -v : b); }} onKeyDown={stop} /><i className="mp-bar" />
    <input type="number" className="mp-num" data-mp={k + "1"} min={min} max={max} step={step} value={b} disabled={dis} onChange={(e) => { const v = num(e.target.value, min, max); set(lock ? -v : a, v); }} onKeyDown={stop} />
    {setLock ? <button className={"mini mp-lock" + (lock ? " on" : "")} data-mp={k + "L"} disabled={dis} title="Locked: the same distance both ways (-2 .. 2)" onClick={() => setLock(!lock)}>{lock ? "🔒" : "🔓"}</button> : <i className="mp-lockgap" />}</div>;
}
const Tw = ({ k, v, set, dis }: { k: string; v: PTween; set: (v: PTween) => void; dis?: boolean }) => <select data-mp={k} value={v} disabled={dis} onChange={(e) => set(e.target.value as PTween)}>{PTWEENS.map(([id, l]) => <option key={id} value={id}>{l}</option>)}</select>;
const Int = ({ k, v, min, max, set, dis }: { k: string; v: number; min: number; max: number; set: (v: number) => void; dis?: boolean }) => <input type="number" className="mp-num" data-mp={k} min={min} max={max} value={v} disabled={dis} onChange={(e) => set(Math.round(num(e.target.value, min, max)))} onKeyDown={stop} />;
function Sec({ id, title, children, shut }: { id: string; title: string; children: React.ReactNode; shut?: boolean }) {
  const [open, setOpen] = useState(!shut);
  return <div className="mp-sec" data-mpsec={id}><div className="mp-sh" onClick={() => setOpen(!open)}>{open ? "−" : "+"} {title}</div>{open ? <div className="mp-sb">{children}</div> : null}</div>;
}
// Set Forward Angle: where the drawing points (0 = up, 90 = right, 180 = down, 270 = left)
// the Forward Angle is the object's own (extra.pilotFwd): every profile and every flock member uses it
function setFwd(id: Id, v: number) { const s = S().doc.scene, n = s.nodes[id]; if (!n) return; S().setScene({ ...s, nodes: { ...s.nodes, [id]: { ...n, extra: { ...(n.extra ?? {}), [FWD]: v } } as SceneNode } }, "Set Forward Angle", "fwd:" + id, true); }
function FwdDial({ v, set, close, name }: { v: number; set: (v: number) => void; close: () => void; name: string }) {
  const pickAt = (e: React.PointerEvent<SVGSVGElement>) => { const r = e.currentTarget.getBoundingClientRect(), a = (Math.atan2(e.clientX - r.left - r.width / 2, -(e.clientY - r.top - r.height / 2)) * 180) / Math.PI; set((Math.round(a / 5) * 5 + 360) % 360); };
  const a = (v * Math.PI) / 180;
  return <div className="mp-pop" data-mppop="fwd"><div className="mp-ph">Set Forward Angle <button className="mini" data-mpb="fwdclose" onClick={close}>✕</button></div>
    <p className="dim">Assign the forward angle for this graphic ({name}).</p>
    <div className="mp-dialrow"><svg className="mp-dial" data-mp="fwdDial" viewBox="-62 -54 124 108" onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); pickAt(e); }} onPointerMove={(e) => { if (e.buttons) pickAt(e); }}>
      <circle r="40" /><text x="0" y="-42" textAnchor="middle">0°</text><text x="52" y="3" textAnchor="middle">90°</text><text x="0" y="49" textAnchor="middle">180°</text><text x="-52" y="3" textAnchor="middle">270°</text>
      <line x1="0" y1="0" x2={Math.sin(a) * 34} y2={-Math.cos(a) * 34} /><circle className="tip" cx={Math.sin(a) * 34} cy={-Math.cos(a) * 34} r="5" /></svg>
      <div className="mp-dialside"><Int k="fwd" v={v} min={0} max={359} set={set} /><span className="dim">°</span>
        <div className="row wrap">{[[0, "↑"], [90, "→"], [180, "↓"], [270, "←"]].map(([d, l]) => <button key={d} className={"mini" + (v === d ? " on" : "")} data-mpfwd={d} onClick={() => set(d as number)}>{l}</button>)}</div></div></div>
    <p className="dim">The way the drawing's nose points: 90° = it is drawn facing right (most side views), 270° = facing left, 0° = pointing up (a plane or a bird seen from above).</p></div>;
}
const REAL: Record<string, [string, string]> = { walk: ["rec_Neutral_FW", "Walk"], jump: ["rec_k_Jump_Full_Short", "Cartoon jump"], wave: ["rec_k_Waving", "Cartoon wave"], run: ["rec_09_03", "Run"] };      // a rigged character takes the recorded one
function applyProfile(p: PProfile, kind: PKind | null) { setTimeout(() => keepOn(), 0);
  const u = U(); let o: PilotOpts = { ...u.o, ...p.o };
  if (p.motion) { const m = kind === "obj" && p.motion.objKind ? { kind: p.motion.objKind, id: p.motion.objId!, name: p.motion.objName! } : kind === "rig" && p.motion.kind === "lib" && REAL[p.motion.id] ? { kind: "rec" as PMKind, id: REAL[p.motion.id][0], name: REAL[p.motion.id][1] } : p.motion;
    if (kind === "obj" && m.kind === "lib") { o = { ...o, motion: false, mId: null, mName: "" }; S().say(`🕹 "${p.name}": its ${m.name} motion is for characters - pick an FFD clip, an elastic motion or a picture sequence in Motion`); }
    else o = { ...o, motion: true, mKind: m.kind as PMKind, mId: m.id, mName: m.name }; }
  U().put({ o, set: { ...u.set, ...(p.set ?? {}) }, prof: p.id });
}
// a profile by id (a ready one, or "u:<id>" = yours) onto the panel for an object of this kind
export function applyProfileId(id: string, kind: PKind | null): string | null {
  if (id.startsWith("u:")) { const p = presetsOf<{ o: PilotOpts; set: PuppetSet }>("pilot").find((q) => q.id === id.slice(2)); if (!p) return null; const o = U().o; U().put({ o: { ...upOpts(p.data.o), leader: o.leader, members: o.members }, set: upSet(p.data.set), prof: id }); return p.name; }
  const p = PILOT_PROFILES.find((q) => q.id === id); if (!p) return null; applyProfile(p, kind); return p.name;
}
// drag a profile from 📚 onto any object on the canvas: it is selected, takes the profile, and the 🕹 tool + window are on
const dropTarget = (a: { canvas: boolean; wx: number; wy: number; zoom: number }) => { if (!a.canvas) return null; const s = S().doc.scene, hit = hitTest(s, a.wx, a.wy, 6 / a.zoom), top = hit ? clickTarget(s, hit)[0] ?? hit : undefined; return pilotTarget(s, top); };
if (typeof window !== "undefined") onDragDrop({
  hover: (d, a) => { if (d.kind === "m3" && a.el?.closest("[data-mpdrop]")) return "🕹 Blend Motion: this one"; if (d.kind !== "pprof") return null; const t = dropTarget(a); return t ? `Puppet Profile onto ${S().doc.scene.nodes[t.id].name}` : "Drop it on an object"; },
  drop: (d, a) => { if (d.kind === "m3" && a.el?.closest("[data-mpdrop]")) { void dropMotion(d.ref); return true; } if (d.kind !== "pprof") return false; const t = dropTarget(a); if (!t) { S().say("🕹 Drop a Puppet Profile on an object"); return true; }
    S().select([t.id]); const nm = applyProfileId(d.id, t.kind); S().setTool("pilot"); S().say(`🕹 ${nm}: on ${S().doc.scene.nodes[t.id].name} - 👁 Preview / ● Record, then Space`); return true; },
});
/** a tile of 3D Motion dropped on the Blend Motion field */
async function dropMotion(ref: string) { const my = ref.startsWith("my:"), b = ref.startsWith("bvh:"), id = my ? ref.slice(3) : b ? ref.slice(4) : ref; await loadRecorded();
  if (my) { const p = presetsOf<MyMotion>("m3").find((q) => q.id === id); if (p) setO({ motion: true, mKind: "my", mId: id, mName: p.name }); }
  else if (b) { const mine = loadMine().find((q) => q.id === id), rc = recordedNow().find((q) => q.id === id), big = mine || rc ? null : await bigClip(id).catch(() => null); const c = mine ?? rc ?? big; if (!c) { S().say("This motion could not be read"); return; } setO({ motion: true, mKind: mine ? "bvh" : rc ? "rec" : "big", mId: id, mName: c.name }); }
  else { const a = (await libReady()).find((q) => q.id === id) ?? presetsOf<LibAnim>("anim").filter((q) => q.id === id).map((q) => ({ ...q.data, n: q.name }))[0]; if (a) setO({ motion: true, mKind: "lib", mId: id, mName: a.n }); }
  S().say(`🕹 Blend Motion: ${U().o.mName}. Preview, Space, move the mouse`); }
/** 🕹 a ready example: its drawing is put in the scene and the whole panel is set for it. on = "own" its own drawing; "arrow" the same settings on
 *  a plain arrow, "sel" on what is selected (Cartoon Animator's Samples and Templates) */
export async function trySample(id: string, on: TryOn = U().tryOn) {
  const q = ALL_SAMPLES.find((z) => z.id === id); if (!q) return; const s = S().doc.scene; let ids: Id[] = [], out = s; if (!s.anim) out = { ...s, anim: newAnim() };
  if (on === "sel") { ids = selTargets(s); if (!ids.length) { S().say("🕹 Select the object that shall get these settings first"); return; } }
  else if (on === "arrow") { const m = q.make?.(out), n = m?.ids ?? [""], src = m?.scene ?? out; for (const z of n) { const t = src.nodes[z]?.t ?? { x: s.frame.w / 2, y: s.frame.h / 2 }, r = placeArt(out, ARROW, t.x, t.y, artK(s, n.length > 1 ? 0.5 : 1), 90); out = r.scene; ids.push(r.id); } }
  else if (q.make) { const r = q.make(out); out = r.scene; ids = r.ids; }
  else { const sel = pilotTarget(s, S().selection[0]), who = sel?.kind === "rig" ? sel.id : s.root.find((z) => pilotTarget(s, z)?.kind === "rig"); if (q.scenery) out = q.scenery(out).scene; if (who) ids = [who]; else { const [{ addDexChar }, { makeReady }] = await Promise.all([import("../core/dexter/toRig"), import("./dexReady")]), r = addDexChar(out, await makeReady(3), s.frame.w * (q.px ?? 0.25), s.frame.h * 0.9); out = r.scene; ids = [r.id]; if (q.pk) { const n = out.nodes[r.id]; out = { ...out, nodes: { ...out.nodes, [r.id]: { ...n, t: { ...n.t, sx: n.t.sx * q.pk, sy: n.t.sy * q.pk } } as SceneNode } }; } } if (q.dress) out = q.dress(out, ids[0]); }
  const p = sampleOpts(q, ids), own = on === "sel" ? undefined : q.own; if (own) { const nodes = { ...out.nodes }; ids.forEach((z, i) => { const w = own.ids.includes(i), k: Kept = w ? { o: { ...PILOT_DEFAULT, ...own.o }, set: { ...PUPPET_DEFAULT, ...own.set }, grp: 1 } : { o: { ...p.o, leader: null, members: [] }, set: p.set, grp: 0 }; nodes[z] = { ...nodes[z], extra: { ...(nodes[z].extra ?? {}), [PILOT]: k } } as SceneNode; }); out = { ...out, nodes }; }      // some of them have their own settings
  if (out !== s) S().setScene(out, "Motion Pilot: " + q.name, null, true); S().select([ids[0]]); U().put({ ...p, prof: "", mode: "obj", showLib: false, each: !!own, state: "" }); keepOn(ids[0]); U().put({ state: "armP" }); S().setTool("pilot"); S().say(`🕹 ${q.name}: put the mouse on it and press Space. ${q.note}`);
}
// ---- 🌿 Scene panel (mockup sheet 1) ----
const Sel = <T extends string>({ k, v, set, opts, dis }: { k: string; v: T; set: (v: T) => void; opts: [T, string][]; dis?: boolean }) => <select data-mp={k} value={v} disabled={dis} onChange={(e) => set(e.target.value as T)}>{opts.map(([id, l]) => <option key={id} value={id}>{l}</option>)}</select>;
function pickSceneProf(v: string) {
  if (v.startsWith("u:")) { const p = presetsOf<{ so: SceneOpts }>("scenepilot").find((q) => q.id === v.slice(2)); if (p) U().put({ so: upScene(p.data.so), sprof: v }); return; }
  const p = SCENE_PROFILES.find((q) => q.id === v); if (p) U().put({ so: { ...SCENE_DEFAULT, ...p.o }, sprof: v }); else U().put({ sprof: "" });
}
function ScenePanel() {
  const sc = useApp((s) => s.doc.scene), sel = useApp((s) => s.selection), ui = useMP(), so = ui.so, mine = usePresetList<{ so: SceneOpts }>("scenepilot"), [name, setName] = useState<string | null>(null);
  const lts = lightTargets(sc), clouds = cloudGroups(sc).length, nSel = sel.length;
  return <>
    <div className="mp-row"><span>Scene Profile</span><select data-mp="sprof" value={ui.sprof} onChange={(e) => pickSceneProf(e.target.value)}><option value="">(your settings)</option>
      <optgroup label="Ready">{SCENE_PROFILES.map((p) => <option key={p.id} value={p.id} title={p.note}>{p.name}</option>)}</optgroup>
      {mine.length ? <optgroup label="User Created">{mine.map((p) => <option key={p.id} value={"u:" + p.id}>★ {p.name}</option>)}</optgroup> : null}</select>
      <button className="mini" data-mpb="ssave" title="💾 Save the whole Scene panel as your own Scene Profile (User Created)" onClick={() => setName("")}>💾</button>
      <button className={"mini" + (ui.showLib ? " on" : "")} data-mpb="slib" title="📚 Scene Profiles" onClick={() => U().put({ showLib: !ui.showLib })}>📚</button>
      {ui.sprof.startsWith("u:") ? <button className="mini" data-mpb="sdel" title="Delete this profile" onClick={() => { void deletePreset("scenepilot", ui.sprof.slice(2)); U().put({ sprof: "" }); }}>🗑</button> : null}</div>
    {ui.sprof && !ui.sprof.startsWith("u:") ? <p className="dim mp-tip" data-mp="sprofnote">{SCENE_PROFILES.find((p) => p.id === ui.sprof)?.note}</p> : null}
    {name !== null ? <div className="mp-row"><input autoFocus className="mp-name" placeholder="Profile name" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter" && name.trim()) { void savePreset("scenepilot", name.trim(), { so }).then((p) => U().put({ sprof: "u:" + p.id })); setName(null); } if (e.key === "Escape") setName(null); }} /><button className="mini" onClick={() => setName(null)}>✕</button></div> : null}

    <Sec id="swind" title="🌬 Wind">
      <div className="mp-line"><Chk k="wind" on={so.wind} set={(v) => setSO({ wind: v })}>On</Chk><span className="mp-lab">Blows:</span><Sel k="blows" v={so.blows} dis={!so.wind} set={(v) => setSO({ blows: v })} opts={[["plants", "All plants (Scene wind)"], ["selected", "Selected objects too"]]} /></div>
      {so.wind && so.blows === "selected" && !nSel ? <p className="dim mp-tip">Select the characters / objects the gusts should bend (they get a 🌿 Wind modifier).</p> : null}
      <div className="mp-ind">
        <Rad k="wSwipe" on={so.wMode === "swipe"} dis={!so.wind} set={() => setSO({ wMode: "swipe" })}>Swipe = a gust along the swipe</Rad>
        <Rad k="wSpeed" on={so.wMode === "speed"} dis={!so.wind} set={() => setSO({ wMode: "speed" })}>Mouse speed = strength, direction = left / right</Rad>
        <SN wide k="wStr" label="Strength" v={so.wStr} min={0.1} max={3} step={0.1} dis={!so.wind} set={(v) => setSO({ wStr: v })} />
        <SN wide k="gustW" label="Gust width" v={so.gustW} min={50} max={1500} step={10} dis={!so.wind || so.wMode !== "swipe"} set={(v) => setSO({ gustW: v })} />
        <SN wide k="calm" label="Calm down (f)" v={so.calm} min={4} max={120} step={1} dis={!so.wind || so.wMode !== "swipe"} set={(v) => setSO({ calm: v })} />
      </div>
    </Sec>
    <Sec id="sshake" title="📷 Shake">
      <div className="mp-line"><Chk k="shake" on={so.shake} set={(v) => setSO({ shake: v })}>On</Chk><span className="mp-lab">Shakes:</span><Sel k="shakeOn" v={so.shakeOn} dis={!so.shake} set={(v) => setSO({ shakeOn: v })} opts={[["camera", "Camera"], ["selected", "Selected object"]]} /></div>
      {so.shake && so.shakeOn === "selected" && !nSel ? <p className="dim mp-tip">Select the object to shake (a rattling door, a box).</p> : null}
      <div className="mp-ind">
        <div className={"mp-line" + (so.shake ? "" : " off")}><Chk k="burst" on={so.burst} dis={!so.shake} set={(v) => setSO({ burst: v })}>Click = a burst</Chk><Int k="burstAmt" v={so.burstAmt} min={1} max={200} dis={!so.shake || !so.burst} set={(v) => setSO({ burstAmt: v })} /><Int k="burstLen" v={so.burstLen} min={2} max={120} dis={!so.shake || !so.burst} set={(v) => setSO({ burstLen: v })} /><span className="dim">f</span></div>
        <div className={"mp-line" + (so.shake ? "" : " off")}><Chk k="hold" on={so.hold} dis={!so.shake} set={(v) => setSO({ hold: v })}>Hold = handheld wobble</Chk><Int k="holdAmt" v={so.holdAmt} min={1} max={100} dis={!so.shake || !so.hold} set={(v) => setSO({ holdAmt: v })} /></div>
      </div>
    </Sec>
    <Sec id="slight" title="💡 Light">
      <div className="mp-line"><Chk k="light" on={so.light} set={(v) => setSO({ light: v })}>On</Chk><span className="mp-lab">Light:</span>
        {lts.length ? <Sel k="lightId" v={lts.some((q) => q.id === so.lightId) ? so.lightId : lts[0].id} dis={!so.light} set={(v) => setSO({ lightId: v })} opts={lts.map((q) => [q.id, q.name] as [string, string])} /> : <span className="dim" data-mp="nolight">no light or lamp in this scene</span>}</div>
      <div className="mp-ind">
        <div className={"mp-line" + (so.light ? "" : " off")}><Chk k="near" on={so.near} dis={!so.light} set={(v) => setSO({ near: v })}>Cursor near = brighter</Chk><Int k="range" v={so.range} min={50} max={3000} dis={!so.light || !so.near} set={(v) => setSO({ range: v })} /></div>
        <Chk k="flicker" on={so.flicker} dis={!so.light} set={(v) => setSO({ flicker: v })}>Mouse speed = flicker</Chk>
        <div className={"mp-line" + (so.light ? "" : " off")}><Chk k="flash" on={so.flash} dis={!so.light} set={(v) => setSO({ flash: v })}>Click = flash</Chk><span className="dim">+</span><Int k="flashAmt" v={Math.round(so.flashAmt * 100)} min={10} max={1000} dis={!so.light || !so.flash} set={(v) => setSO({ flashAmt: v / 100 })} /><span className="dim">%</span><Int k="flashLen" v={so.flashLen} min={1} max={60} dis={!so.light || !so.flash} set={(v) => setSO({ flashLen: v })} /><span className="dim">f</span></div>
      </div>
    </Sec>
    <Sec id="ssky" title="☁ Sky">
      <div className="mp-line"><Chk k="sky" on={so.sky} set={(v) => setSO({ sky: v })}>Clouds follow the mouse</Chk></div>
      <div className="mp-ind"><SN wide k="skyLazy" label="Lazy" v={so.skyLazy} min={0} max={100} step={1} dis={!so.sky} set={(v) => setSO({ skyLazy: v })} />
        {!clouds ? <p className="dim" data-mp="noclouds">No clouds in this scene (Environment › Sky › clouds).</p> : null}</div>
    </Sec>
    <Sec id="sphys" title="🧲 Physics">
      <div className="mp-line"><span className="mp-lab w">Click</span><Sel k="click" v={so.click} set={(v) => setSO({ click: v })} opts={[["drop", "Drop it (gravity)"], ["shatter", "Shatter it here"], ["none", "Nothing"]]} /></div>
      <div className="mp-line"><span className="mp-lab w">Drag + let go</span><Sel k="drag" v={so.drag} set={(v) => setSO({ drag: v })} opts={[["throw", "Throw"], ["none", "Nothing (a gust)"]]} /><input type="number" className="mp-num" data-mp="throwK" min={0} max={3} step={0.1} value={so.throwK} disabled={so.drag !== "throw"} onChange={(e) => setSO({ throwK: num(e.target.value, 0, 3) })} onKeyDown={stop} /></div>
      <div className="mp-line"><span className="mp-lab w">Cursor</span><Sel k="cursor" v={so.cursor} set={(v) => setSO({ cursor: v })} opts={[["off", "Off"], ["magnet", "Magnet (pulls)"], ["blower", "Blower (pushes)"]]} /><Int k="radius" v={so.radius} min={20} max={3000} dis={so.cursor === "off"} set={(v) => setSO({ radius: v })} /></div>
      <p className="dim">Click and drag work on the object under the cursor; the cursor pulls / pushes the selected objects (or those with physics already).</p>
    </Sec>
    <div className="mp-sec off" data-mpsec="srain"><div className="mp-sh grey">− 🌧 Rain · 💧 Ripples <span className="mp-tag">needs F1 / F2</span></div></div>
  </>;
}
// the ✦ Effect side of the window (also inside VFX mode's panel)
function FxPilotPanel() {
  const sc = useApp((s) => s.doc.scene), sel = useApp((s) => s.selection), ui = useMP(), o = ui.xo, T = fxTarget(sc, sel[0]), set = (p: Partial<FxPilotOpts>) => U().put({ xo: { ...U().xo, ...p }, xprof: "" }), map = (i: number, p: Partial<FxPilotOpts["maps"][number]>) => set({ maps: o.maps.map((m, j) => (j === i ? { ...m, ...p } : m)) });
  return <div data-mp="fx">
    <div className="mp-who">{T ? <>✦ <b>{sc.nodes[T.burn ?? T.top].name}</b> <span className="dim">({T.list.length} layer{T.list.length > 1 ? "s" : ""}{T.burn ? ", burns away" : ""})</span></> : <span className="dim">Select an effect to pilot (its ✦ mark in VFX mode, or its row in Layers).</span>}</div>
    <div className="mp-row"><span>Ready</span><select data-mp="fxprof" value={ui.xprof} onChange={(e) => { const p = FXP_PROFILES.find((q) => q.id === e.target.value); if (p) U().put({ xo: upFxPilot({ ...o, ...p.o }), xprof: p.id }); }}><option value="">(your settings)</option>{FXP_PROFILES.map((p) => <option key={p.id} value={p.id} title={p.note}>{p.name}</option>)}</select></div>
    {ui.xprof ? <p className="dim mp-tip">{FXP_PROFILES.find((p) => p.id === ui.xprof)?.note}</p> : null}
    <Sec id="fxmove" title="Place and direction"><Chk k="fxfollow" on={o.follow} set={(v) => set({ follow: v })}>Follows the mouse</Chk>{o.follow ? <SN k="fxlazy" label="Lazy" v={o.lazy} min={0} max={98} step={1} set={(v) => set({ lazy: v })} /> : null}
      <div className="mp-row"><span>Points</span><select data-mp="fxaim" value={o.aim} onChange={(e) => set({ aim: e.target.value as FxPilotOpts["aim"] })}><option value="off">as it is</option><option value="cursor">at the mouse</option><option value="move">away from its flight (a tail)</option></select></div></Sec>
    <Sec id="fxbtn" title="Mouse button"><div className="mp-row"><span>It comes out</span><select data-mp="fxbutton" value={o.button} onChange={(e) => set({ button: e.target.value as FxPilotOpts["button"] })}><option value="off">always</option><option value="press">while the button is held</option><option value="release">while it is not held</option></select></div></Sec>
    <Sec id="fxmaps" title="The mouse changes">{o.maps.map((m, i) => <div key={i} className={"mp-fxmap" + (m.on ? "" : " off")}><Chk k={"fxm" + i} on={m.on} set={(v) => map(i, { on: v })}> </Chk><select data-mp={"fxsrc" + i} value={m.src} disabled={!m.on} onChange={(e) => map(i, { src: e.target.value as FxSrc })}>{FX_SRC.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select><span>→</span><select data-mp={"fxdst" + i} value={m.dst} disabled={!m.on} onChange={(e) => map(i, { dst: e.target.value as FxDst })}>{FX_DST.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      <input type="number" className="mp-num" title="At the low end (1 = as the effect is set; for How far it burnt 0 = whole, 1 = gone)" min={0} max={10} step={0.05} value={m.a} disabled={!m.on} onChange={(e) => map(i, { a: num(e.target.value, 0, 10) })} onKeyDown={stop} /><input type="number" className="mp-num" title="At the high end" min={0} max={10} step={0.05} value={m.b} disabled={!m.on} onChange={(e) => map(i, { b: num(e.target.value, 0, 10) })} onKeyDown={stop} /></div>)}<SN k="fxsmooth" label="Smooth" v={o.smooth} min={0} max={99} step={1} set={(v) => set({ smooth: v })} /></Sec>
  </div>;
}
// 📂 every recorded motion, to pick one for Blend Motion (and for a pad of the 🎛 Puppet Stage)
export function AllMotions({ now, pick, close }: { now: string | null; pick: (ref: string) => void; close: () => void }) {
  const [q, setQ] = useState(""), [cat, setCat] = useState(""), [n, setN] = useState(bigNow().length); useEffect(() => { if (!n) Promise.all([loadBig(), loadRecorded()]).then(([l]) => setN(l.length || -1), () => setN(-1)); }, [n]);
  const all = [...recordedNow().map((c) => ({ id: c.id, name: c.name, cat: c.cat, pic: () => recordedThumb(c) })), ...bigNow().map((m) => ({ id: m.id, name: m.name, cat: m.cat, pic: () => bigThumb(m) }))], ql = q.trim().toLowerCase(), L = all.filter((m) => (!cat || m.cat === cat) && (!ql || (m.name + " " + m.cat).toLowerCase().includes(ql)));
  return <div className="mp-pop mp-all" data-mpall={all.length}><div className="mp-ph">📚 All motions · {all.length.toLocaleString("en")} <button className="mini" onClick={close}>✕</button></div>
    <div className="mp-row"><input autoFocus className="mp-name" data-mp="allq" placeholder="Search: run, dance, sneak…" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={stop} /><select data-mp="allcat" value={cat} onChange={(e) => setCat(e.target.value)}><option value="">All kinds</option>{[...new Set(all.map((m) => m.cat))].sort().map((c) => <option key={c}>{c}</option>)}</select></div>
    <div className="mp-allg">{L.slice(0, 48).map((m) => { const src = m.pic(); return <button key={m.id} className={"mp-m" + (now === m.id ? " on" : "")} data-mpm={m.id} title={`${m.name} · ${m.cat}`} onClick={() => pick("bvh:" + m.id)}><img src={src.startsWith("data:") ? src : "data:image/png;base64," + src} alt="" draggable={false} /><span>{m.name}</span></button>; })}</div>
    {L.length > 48 ? <p className="dim">{(L.length - 48).toLocaleString("en")} more: search or pick a kind</p> : !L.length ? <p className="dim">{n > 0 ? "Nothing found" : n < 0 ? "The big library could not be read" : "Loading…"}</p> : null}</div>;
}
export function MotionPilotPanel() {
  const sc = useApp((s) => s.doc.scene), sel = useApp((s) => s.selection), frame = useApp((s) => s.frame), ui = useMP(), o = ui.o, st = ui.set, [name, setName] = useState<string | null>(null);
  const mine = usePresetList<{ o: PilotOpts; set: PuppetSet }>("pilot"), myAnims = usePresetList<OAnim>("oanim"), my3 = usePresetList<MyMotion>("m3"), mineA = usePresetList<LibAnim>("anim");
  const [pick3, setPick3] = useState(false), [recs, setRecs] = useState(recordedNow()); useEffect(() => { void loadRecorded().then((L) => setRecs([...L])); void libReady(); return () => { if (U().state) stopPilot(false); }; }, []);
  const tg = pilotTarget(sc, sel[0]), tn = tg ? sc.nodes[tg.id] : null, ids = targetsNow(sc, o), kind = tg?.kind ?? null, busy = ui.state === "preview" || ui.state === "rec";
  const pickProf = (v: string) => { if (v.startsWith("u:")) { const p = mine.find((q) => q.id === v.slice(2)); if (p) U().put({ o: { ...upOpts(p.data.o), leader: o.leader, members: o.members }, set: upSet(p.data.set), prof: v }); } else { const p = PILOT_PROFILES.find((q) => q.id === v); if (p) applyProfile(p, kind); else U().put({ prof: "" }); } };
  const reset = (sec: "transform" | "wave") => { const d = sectionOf(PILOT_DEFAULT, sec); setO(d); S().say(`🕹 ${sec === "transform" ? "Transform" : "Wave"}: Reset All`); };
  const arm = (r: boolean) => { if (busy) { stopPilot(true); return; } U().put({ state: r ? "armR" : "armP" }); S().setTool("pilot"); S().say(r ? "● Press [SPACE] Key to Record (put the mouse where you want to start)" : "👁 Press [SPACE] Key to Preview"); };
  // Blend Motion: what can be dropped in for this target
  const nKids = tn?.kind === "group" && kind === "obj" ? tn.children.length : 0;
  const groups: [string, { v: string; l: string }[]][] = [];
  if (kind === "rig" && recs.length) for (const cat of [...new Set(recs.map((c) => c.cat))]) groups.push(["● Recorded: " + cat, recs.filter((c) => c.cat === cat).map((c) => ({ v: "rec:" + c.id, l: c.name }))]);
  if (kind === "rig") { const tl = [...new Map(mclipsOf(sc).filter((c) => sc.nodes[c.char]).map((c) => [c.name + c.char, c])).values()]; if (tl.length) groups.push(["On the timeline (as they are now)", tl.map((c) => ({ v: "clip:" + c.id, l: `${c.name} · ${sc.nodes[c.char].name}` }))]);
    if (my3.length) groups.push(["★ My 3D motions", my3.map((p) => ({ v: "my:" + p.id, l: "★ " + p.name }))]); const imp = loadMine(); if (imp.length) groups.push(["Your BVH / FBX files", imp.map((c) => ({ v: "bvh:" + c.id, l: c.name }))]); if (o.mKind === "big" && o.mId) groups.push(["📚 All motions", [{ v: "big:" + o.mId, l: o.mName }]]); }
  if (kind !== "obj" && mineA.length) groups.push(["★ Your animations", mineA.map((p) => ({ v: "lib:" + p.id, l: "★ " + p.name }))]);
  if (kind !== "obj") groups.push(["Character motions", ui.lib.map((a) => ({ v: "lib:" + a.id, l: `${a.n} · ${a.cat}` }))]);
  groups.push(["FFD clips (deform)", CLIPS.map((c) => ({ v: "ffd:" + c.id, l: `${c.name} · ${c.sub}` }))]);
  groups.push(["Elastic motions", ELASTIC.map((a) => ({ v: "anim:" + a.id, l: a.name }))]);
  groups.push(["Prop motions", PROP_MOTIONS.map((a) => ({ v: "anim:" + a.id, l: a.name + (a.kids ? " (its parts named " + Object.keys(a.kids).map((k) => k[0].toUpperCase() + k.slice(1)).join(" / ") + ")" : "") }))]);
  if (tg && captureOAnim(sc, tg.id, "x")) groups.push(["This object", [{ v: "own:own", l: `${tn?.name}'s own animation (its keys and its parts' keys)` }]]);
  if (myAnims.length) groups.push(["User Created", myAnims.map((p) => ({ v: "anim:" + p.id, l: "★ " + p.name }))]);
  if (nKids > 1) groups.push(["Picture sequence", [{ v: "seq:seq", l: `This group's ${nKids} pictures (1 - ${nKids})` }]]);
  const mVal = o.mId ? o.mKind + ":" + o.mId : "", known = groups.some(([, l]) => l.some((q) => q.v === mVal));
  const pickMotion = (v: string) => { const i = v.indexOf(":"), k = v.slice(0, i) as PMKind, id = v.slice(i + 1), l = groups.flatMap(([, q]) => q).find((q) => q.v === v)?.l ?? ""; if (!v) setO({ mId: null, mName: "", motion: false }); else setO({ mKind: k, mId: id, mName: l.replace(/^★ /, "").replace(/ · .*$/, ""), motion: true }); };
  const saveAnim = () => { if (!tg) { S().say("💾 Select the object whose keys to save first"); return; } const a = captureOAnim(sc, tg.id, (tn?.name ?? "Object") + " animation"); if (!a) { S().say("💾 This object has no keys of its own to save (key its opacity, size, turn, position, picture or an FFD layer at two frames or more)"); return; }
    void savePreset("oanim", a.name, a).then((p) => { setO({ mKind: "anim", mId: p.id, mName: p.name, motion: true }); S().say(`💾 "${p.name}" saved (User Created): any object can blend it now`); }); };
  const flock = o.members.filter((m) => sc.nodes[m]), lead = o.leader && sc.nodes[o.leader] ? o.leader : flock.length ? ids[0] ?? null : null;
  const applyFlock = () => { const sl = selTargets(S().doc.scene); if (sl.length < 2) { S().say("🕹 Flock: select the leader and its followers first (Shift+click), then Apply to Selected Objects"); return; } const L = o.leader && sl.includes(o.leader) ? o.leader : sl[0]; setO({ leader: L, members: sl.filter((x) => x !== L) }); S().say(`🕹 Flock of ${sl.length}: ${S().doc.scene.nodes[L].name} leads, ${sl.length - 1} follow - Preview / Record pilots them all`); };
  // Path Properties
  const route = tg ? routeOf(sc, tg.id) : undefined, onPath = route ? pathAtFrame(sc, route, frame) : "", closedLine = !!onPath && sc.nodes[onPath]?.kind === "shape" && /z\s*$/i.test((sc.nodes[onPath] as { geom: { d?: string } }).geom.d ?? ""), line = (how: Parameters<typeof shapePath>[2], label: string) => S().setScene(applyPose(shapePath(S().doc.scene, onPath, how), frame), label, null, true);
  const pm = route ?? (tg ? pathModOf(sc, tg.id) : undefined), canPath = tg && !pm ? takeRange(sc, tg.id) : null, pnum = (k: string, d = 0) => Number(pm?.p[k] ?? d);
  const dis = !o.faceOn, turn = o.faceOn && o.face === "turn", fwdNow = fwdOf(tn ?? undefined) ?? 90;
  const seg = <div className="mp-seg" data-mp="mode"><button className={ui.mode === "obj" ? "on" : ""} data-mpb="modeObj" disabled={busy} onClick={() => U().put({ mode: "obj", showLib: false })}>🎭 Object</button><button className={ui.mode === "scene" ? "on" : ""} data-mpb="modeScene" disabled={busy} onClick={() => U().put({ mode: "scene", showLib: false, showSet: false })}>🌿 Scene</button><button className={ui.mode === "fx" ? "on" : ""} data-mpb="modeFx" disabled={busy} onClick={() => U().put({ mode: "fx", showLib: false, showSet: false })}>✦ Effect</button></div>;
  const scene = ui.mode === "scene", fxm = ui.mode === "fx";
  return <div className="mp" data-mp-target={tg?.id ?? ""} data-mp-state={ui.state} data-mp-mode={ui.mode}>
    {seg}
    {fxm ? <FxPilotPanel /> : scene ? <ScenePanel /> : <>
    <div className="mp-who">{tn ? <>🕹 <b>{tn.name}</b> <span className="dim">({kindLabel[tg!.kind]}{ids.length > 1 ? ` · ${ids.length} go together` : ""})</span></> : <span className="dim">Select a character or any object to pilot.</span>}</div>
    <details className="mp-try" open={!tn}><summary title="Ready things with the whole panel set for them: click one, put the mouse on it and press Space">Examples ({ALL_SAMPLES.length})</summary>
      <div className="mp-seg mp-tryon" data-mp="tryon" title="Whose drawing gets the settings of an example">{([["own", "Its drawing", "The example with its own drawing"], ["arrow", "Plain arrow", "Only the settings, on a plain blue arrow: to see what they do"], ["sel", "Selected object", "The settings on what you have selected: your own drawing"]] as const).map(([v, n, t]) => <button key={v} data-mptryon={v} title={t} className={ui.tryOn === v ? "on" : ""} disabled={busy} onClick={() => U().put({ tryOn: v })}>{n}</button>)}</div>
      {SAMPLE_SECS.map((sec) => <div key={sec}><span className="dim">{sec}</span>{ALL_SAMPLES.filter((q) => q.sec === sec).map((q) => <button key={q.id} className="mini" data-mptry={q.id} title={q.note} disabled={busy} onClick={() => void trySample(q.id)}>{q.icon} {q.name}</button>)}</div>)}</details>
    <div className="mp-row"><span>Puppet Profile</span><select data-mp="prof" value={ui.prof} onChange={(e) => pickProf(e.target.value)}><option value="">(your settings)</option>
      {PFOLDERS.map((f) => <optgroup key={f} label={f}>{PILOT_PROFILES.filter((p) => p.folder === f).map((p) => <option key={p.id} value={p.id} title={p.note}>{p.name}</option>)}</optgroup>)}
      {mine.length ? <optgroup label="User Created">{mine.map((p) => <option key={p.id} value={"u:" + p.id}>★ {p.name}</option>)}</optgroup> : null}</select>
      <button className="mini" data-mpb="save" title="💾 Save the whole panel as your own Puppet Profile (User Created) - the settings, not the take" onClick={() => setName("")}>💾</button>
      {ui.prof.startsWith("u:") ? <button className="mini" data-mpb="delprof" title="Delete this profile" onClick={() => { void deletePreset("pilot", ui.prof.slice(2)); U().put({ prof: "" }); }}>🗑</button> : null}</div>
    {ui.prof && !ui.prof.startsWith("u:") ? <p className="dim mp-tip" data-mp="profnote">{PILOT_PROFILES.find((p) => p.id === ui.prof)?.note} <i>(a ready profile sets its own section; the others stay)</i></p> : null}
    {name !== null ? <div className="mp-row"><input autoFocus className="mp-name" placeholder="Profile name" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter" && name.trim()) { void savePreset("pilot", name.trim(), { o: { ...o, leader: null, members: [] }, set: st }).then((p) => U().put({ prof: "u:" + p.id })); setName(null); } if (e.key === "Escape") setName(null); }} /><button className="mini" onClick={() => setName(null)}>✕</button></div> : null}

    <Sec id="tr" title="Transform">
      <Chk k="move" on={o.move} set={(v) => setO({ move: v })}>Move</Chk>
      <div className="mp-ind">
        <SN k="mx" label="X" v={o.mx} min={0} max={3} top={10} step={0.1} dis={!o.move} set={(v) => setO({ mx: v })} />
        <SN k="my" label="Y" v={o.my} min={0} max={3} top={10} step={0.1} dis={!o.move} set={(v) => setO({ my: v })} />
        <SN k="mz" label="Z" v={o.mz} min={0} max={10} top={30} step={0.1} dis={!o.move} set={(v) => setO({ mz: v })} ax={o.mzAx} setAx={(v) => setO({ mzAx: v })} axT="Move Z: this mouse direction pushes it away, the other way brings it near (Y = up is further, X = right is further)" />
        <div className={"mp-row2" + (o.move ? "" : " off")}><span>Space:</span><select data-mp="space" value={o.space} disabled={!o.move} onChange={(e) => setO({ space: e.target.value as PilotOpts["space"] })}><option value="world">World</option><option value="local">Local</option></select></div>
      </div>
      <Chk k="rot" on={o.rot} set={(v) => setO({ rot: v })} dis={turn} title={turn ? "Turn (Override Rotation) is on: it turns the object itself" : undefined}>Rotate</Chk>
      <div className="mp-ind"><SN k="rr" label="R" v={o.rr} min={0} max={10} step={0.1} dis={!o.rot || turn} set={(v) => setO({ rr: v })} ax={o.rAx} setAx={(v) => setO({ rAx: v })} /></div>
      <Chk k="scale" on={o.scale} set={(v) => setO({ scale: v })}>Scale</Chk>
      <div className="mp-ind">
        <SN k="sw" label="W" v={o.sw} min={0} max={10} step={0.1} dis={!o.scale} set={(v) => setO({ sw: v })} ax={o.swAx} setAx={(v) => setO({ swAx: v })} />
        <SN k="sh" label="H" v={o.sh} min={0} max={10} step={0.1} dis={!o.scale || o.uni} set={(v) => setO({ sh: v })} ax={o.shAx} setAx={(v) => setO({ shAx: v })} />
        <Chk k="uni" on={o.uni} set={(v) => setO({ uni: v })} dis={!o.scale}>Uniform Scale</Chk>
      </div>
      <div className="mp-line"><Chk k="faceOn" on={o.faceOn} set={(v) => setO({ faceOn: v })}>Face Cursor</Chk><button className={"mini" + (ui.showFwd ? " on" : "")} data-mpb="fwd" disabled={dis || !tn} title="Where this object's drawing points (0° up, 90° right, 180° down, 270° left) - kept on the object itself, not in a profile" onClick={() => U().put({ showFwd: !ui.showFwd })}>Set Forward Angle{fwdNow !== 90 ? ` (${fwdNow}°)` : ""}</button></div>
      {ui.showFwd && !dis && tn ? <FwdDial v={fwdNow} name={tn.name} set={(v) => setFwd(tg!.id, v)} close={() => U().put({ showFwd: false })} /> : null}
      <div className="mp-ind">
        <Rad k="faceFlip" on={o.face === "flip"} dis={dis} set={() => setO({ face: "flip" })}>Flip</Rad>
        <Rad k="faceTurn" on={o.face === "turn"} dis={dis} set={() => setO({ face: "turn" })}>Turn (Override Rotation)</Rad>
        <SN wide k="smooth" label="Smoothness" v={o.smooth} min={0} max={20} step={1} dis={!turn} set={(v) => setO({ smooth: v })} />
        <Chk k="bend" on={o.bend} set={(v) => setO({ bend: v })} dis={!turn || (!!tg && tg.kind !== "obj")} title="With Turn: the body follows the curve its front went, down to the tail (a caterpillar, a snake, a long tail). Any drawing bends, in one piece">Body along the way</Chk>
        {turn && o.bend ? <div className="mp-ind" data-mp="bendset"><SN wide k="bNeck" label="Stiff front" v={o.bNeck} min={0} max={90} step={1} set={(v) => setO({ bNeck: v })} />
          <SN wide k="bRip" label="Crawl wave" v={o.bRip} min={0} max={30} step={1} set={(v) => setO({ bRip: v })} />
          <SN wide k="bRipN" label="Waves" v={o.bRipN} min={0.5} max={5} step={0.1} dis={!o.bRip} set={(v) => setO({ bRipN: v })} />
          <div className={"mp-row2" + (o.bRip ? "" : " off")}><span className="long">The wave goes:</span><select data-mp="bHump" value={o.bHump ? "hump" : "side"} disabled={!o.bRip} onChange={(e) => setO({ bHump: e.target.value === "hump" })}><option value="side">Both ways (snake, fish)</option><option value="hump">Humps (caterpillar)</option></select></div></div> : null}
      </div>
      <button className="mini mp-wide" data-mpb="resetTr" onClick={() => reset("transform")}>Reset All</button>
    </Sec>

    <Sec id="wave" title="Wave">
      <Chk k="wm" on={o.wm} set={(v) => setO({ wm: v })}>Move Amplitude</Chk>
      <div className="mp-ind">
        <FT k="wx" label="X" a={o.wx0} b={o.wx1} min={-100} max={100} step={0.1} dis={!o.wm} lock={o.wlx} setLock={(v) => setO({ wlx: v, ...(v ? { wx0: -Math.abs(o.wx1) } : {}) })} set={(a, b) => setO({ wx0: a, wx1: b })} />
        <FT k="wy" label="Y" a={o.wy0} b={o.wy1} min={-100} max={100} step={0.1} dis={!o.wm} lock={o.wly} setLock={(v) => setO({ wly: v, ...(v ? { wy0: -Math.abs(o.wy1) } : {}) })} set={(a, b) => setO({ wy0: a, wy1: b })} />
        <FT k="wz" label="Z" a={o.wz0} b={o.wz1} min={-100} max={100} step={0.1} dis={!o.wm} lock={o.wlz} setLock={(v) => setO({ wlz: v, ...(v ? { wz0: -Math.abs(o.wz1) } : {}) })} set={(a, b) => setO({ wz0: a, wz1: b })} />
        <div className={"mp-row2" + (o.wm ? "" : " off")}><span>Space:</span><select data-mp="wmSpace" value={o.wmSpace} disabled={!o.wm} onChange={(e) => setO({ wmSpace: e.target.value as PilotOpts["space"] })}><option value="world">World</option><option value="local">Local</option></select></div>
        <div className={"mp-row2" + (o.wm ? "" : " off")}><span>Tween:</span><Tw k="wmTween" v={o.wmTween} dis={!o.wm} set={(v) => setO({ wmTween: v })} /></div>
        <div className={"mp-row2" + (o.wm ? "" : " off")}><span className="long">Loop Duration (Frame):</span><Int k="wmLen" v={o.wmLen} min={2} max={600} dis={!o.wm} set={(v) => setO({ wmLen: v })} /></div>
      </div>
      <Chk k="wr" on={o.wr} set={(v) => setO({ wr: v })}>Rotate Amplitude</Chk>
      <div className="mp-ind">
        <FT k="wr" label="Angle" a={o.wr0} b={o.wr1} min={-360} max={360} step={1} dis={!o.wr} lock={o.wlr} setLock={(v) => setO({ wlr: v, ...(v ? { wr0: -Math.abs(o.wr1) } : {}) })} set={(a, b) => setO({ wr0: a, wr1: b })} />
        <div className={"mp-row2" + (o.wr ? "" : " off")}><span>Tween:</span><Tw k="wrTween" v={o.wrTween} dis={!o.wr} set={(v) => setO({ wrTween: v })} /><span className="long2">Loop Duration (Frame):</span><Int k="wrLen" v={o.wrLen} min={2} max={600} dis={!o.wr} set={(v) => setO({ wrLen: v })} /></div>
      </div>
      <Chk k="ws" on={o.ws} set={(v) => setO({ ws: v })}>Scale Amplitude</Chk>
      <div className="mp-ind">
        <FT k="wsw" label="W" a={o.wsw0} b={o.wsw1} min={1} max={1000} step={1} dis={!o.ws} set={(a, b) => setO({ wsw0: a, wsw1: b })} />
        <FT k="wsh" label="H" a={o.wsLock ? o.wsw0 : o.wsh0} b={o.wsLock ? o.wsw1 : o.wsh1} min={1} max={1000} step={1} dis={!o.ws || o.wsLock} set={(a, b) => setO({ wsh0: a, wsh1: b })} />
        <div className={"mp-row2" + (o.ws ? "" : " off")}><Chk k="wsLock" on={o.wsLock} dis={!o.ws} set={(v) => setO({ wsLock: v })}>Lock Ratio</Chk></div>
        <div className={"mp-row2" + (o.ws ? "" : " off")}><span>Tween:</span><Tw k="wsTween" v={o.wsTween} dis={!o.ws} set={(v) => setO({ wsTween: v })} /><span className="long2">Loop Duration (Frame):</span><Int k="wsLen" v={o.wsLen} min={2} max={600} dis={!o.ws} set={(v) => setO({ wsLen: v })} /></div>
      </div>
      <Chk k="wMouse" on={o.wMouse} set={(v) => setO({ wMouse: v })}>Use Mouse Movement</Chk>
      <div className="mp-ind"><p className="dim">Wave motion response is influenced by cursor movement. Faster mouse speed results in more turbulent motion.</p>
        <SN wide k="wSpeed" label="Speed:" v={o.wSpeed} min={1} max={10} step={1} dis={!o.wMouse} set={(v) => setO({ wSpeed: v })} /></div>
      <button className="mini mp-wide" data-mpb="resetWave" onClick={() => reset("wave")}>Reset All</button>
    </Sec>

    <Sec id="motion" title="Motion">
      <Chk k="motion" on={o.motion} set={(v) => setO({ motion: v })}>Blend Motion</Chk>
      <div className="mp-ind">
        <div className="mp-file" data-drop="motion" data-mpdrop="1" title="The list, 📂 = all motions, or drag a 3D motion onto it"><select data-mp="mId" value={known ? mVal : ""} onChange={(e) => pickMotion(e.target.value)}><option value="">(none - pick a motion)</option>
          {groups.map(([g, l]) => <optgroup key={g} label={g}>{l.map((m) => <option key={m.v} value={m.v}>{m.l}</option>)}</optgroup>)}</select>
          {kind === "rig" ? <button className="mini" data-mpb="mfile" title="All motions: 3,000 recorded ones with pictures and a search" onClick={() => setPick3(!pick3)}>📂</button> : null}<button className="mini" data-mpb="msave" title="💾 Save the selected object's own keys (opacity, size, turn, position, picture, FFD layer) as an animation any object can blend (User Created)" onClick={saveAnim}>💾</button>
          <button className="mini" data-mpb="mclear" title="No motion" onClick={() => setO({ mId: null, mName: "", motion: false })}>🗑</button></div>
        {pick3 && kind === "rig" ? <AllMotions now={o.mId} pick={(ref) => { void dropMotion(ref); setPick3(false); }} close={() => setPick3(false)} /> : null}
        {o.mId && !known ? <p className="dim" data-mp="mwrong">"{o.mName}" is not for this {kind ? kindLabel[kind] : "selection"}: pick one from the list.</p> : null}
        <div className="mp-right"><Chk k="inPlace" on={o.inPlace} set={(v) => setO({ inPlace: v })} title="On: the motion stays where it is and the pilot alone moves it. Off: a clicked motion (and an object animation) carries its own travel too">Move in Place</Chk></div>
      </div>
      <Rad k="trigMove" on={o.trig === "move"} set={() => setO({ trig: "move" })}>Use Mouse Movement</Rad>
      <div className="mp-ind"><SN wide k="mSpeed" label="Speed:" v={o.mSpeed} min={1} max={10} top={30} step={1} dis={o.trig !== "move"} set={(v) => setO({ mSpeed: v })} />
        <Chk k="reverse" on={o.reverse} dis={o.trig !== "move"} set={(v) => setO({ reverse: v })} title="Off: it always plays forward. On: forward while the mouse goes the way it faces (or up), backward the other way; a walk that turns round by itself (Flip) walks backward">Reverse Animation</Chk></div>
      <Rad k="trigClick" on={o.trig === "click"} set={() => setO({ trig: "click" })}>Use Mouse Click</Rad>
      <div className="mp-ind"><Rad k="clickPlay" on={o.click === "play"} dis={o.trig !== "click"} set={() => setO({ click: "play" })}>Click to play</Rad><Rad k="clickLoop" on={o.click === "loop"} dis={o.trig !== "click"} set={() => setO({ click: "loop" })}>Click to loop</Rad></div>
    </Sec>

    <Sec id="flock" title="Flock Settings">
      <div className="mp-row"><span className="long">Leader Object:</span><span className="mp-box" data-mp="leader">{lead ? sc.nodes[lead]?.name : <i className="dim">(none)</i>}</span><button className={"mini" + (ui.pick ? " on" : "")} data-mpb="pick" title="Pick the leader: click it on the canvas" onClick={() => { U().put({ pick: !ui.pick }); S().setTool("pilot"); if (!ui.pick) S().say("🖉 Click the object that leads the flock"); }}>🖉</button></div>
      <div className="mp-row"><span className="long">Follow delay type</span><select data-mp="delay" value={o.delay} onChange={(e) => setO({ delay: e.target.value as PilotOpts["delay"] })}><option value="none">None</option><option value="uniform">Uniform</option><option value="random">Random</option></select></div>
      <div className={"mp-row" + (o.delay === "none" ? " off" : "")}><span className="long">Delay Time (Frames):</span>{o.delay === "random" ? <><Int k="delayMin" v={o.delayMin} min={0} max={600} set={(v) => setO({ delayMin: v })} /><span className="mp-tilde">~</span><Int k="delayMax" v={o.delayMax} min={0} max={600} set={(v) => setO({ delayMax: v })} /></> : <Int k="delayF" v={o.delayF} min={0} max={600} dis={o.delay === "none"} set={(v) => setO({ delayF: v })} />}</div>
      <p className="dim">Applying flock settings causes the subsequent objects to mimic the movement of the leader object.</p>
      <Chk k="each" on={ui.each} set={(v) => U().put({ each: v })} title="Off: all do what the leader is set to. On: every object uses the settings you gave it (select it, set the panel; it keeps them)">Each with its own settings</Chk>
      <button className="mini mp-wide" data-mpb="applyFlock" onClick={applyFlock}>Apply to Selected Objects</button>
      {flock.length ? <div className="mp-flock">{flock.map((m) => <span key={m} className="mp-mem" data-mpmem={m}>{sc.nodes[m].name}<button className="mini" title="Take it out of the flock" onClick={() => setO({ members: o.members.filter((q) => q !== m) })}>✕</button></span>)}<button className="mini" data-mpb="clearFlock" onClick={() => setO({ leader: null, members: [] })}>No flock</button></div> : null}
    </Sec>

    {tg && tn ? <Sec id="path" title="Path Properties">
      {ui.askPath ? <div className="mp-pop" data-mpask="1"><div className="mp-ph">"{sc.nodes[ui.askPath.path]?.name}" keeps keys{keysOnPath(sc.nodes[ui.askPath.path])?.from ? ` of ${keysOnPath(sc.nodes[ui.askPath.path])!.from}` : ""}</div><div className="mp-go"><button className="mini" data-mpb="useKeys" title="It goes along the path the same way, from this frame" onClick={() => takePath(tg.id, ui.askPath!.path, 0, true)}>Use the path's keys</button><button className="mini" data-mpb="noKeys" title="It only gets on the path; you key the rest" onClick={() => takePath(tg.id, ui.askPath!.path, ui.askPath!.at, false)}>Only get on it</button><button className="mini" onClick={() => U().put({ askPath: null })}>✕</button></div></div> : null}
      <div className="mp-row"><span>Path:</span><span className="mp-box" data-mp="pathNow">{onPath ? sc.nodes[onPath]?.name : route ? <i className="dim">free here (off its path)</i> : <i className="dim">(none)</i>}</span><button className={"mini" + (ui.pickPath ? " on" : "")} data-mpb="pickPath" title={route ? "Click another path on the canvas: from this frame on it goes there (a jump)" : "Click a path on the canvas: it gets on it at this frame"} onClick={() => { U().put({ pickPath: !ui.pickPath }); S().setTool("pilot"); if (!ui.pickPath) S().say("🖉 Click a path line, near its start"); }}>🖉</button></div>
      <div className="mp-row"><span>New:</span><select data-mp="ready" value="" title="A ready path: it starts where the object is, and the object goes along it" onChange={(e) => { const v = e.target.value; if (!v) return; if (v === "pen") { S().setTool("pen"); S().say("✒ Click the points of the path (drag = a curve), Enter = done. Then select the object and pick the path with 🖉"); return; } const r = readyOn(S().doc.scene, tg.id, v, frame); if (r) { S().setScene(applyPose(r.scene, frame), "Ready path", null, true); S().say(`⤳ "${r.scene.nodes[r.path].name}": press ▶. Its points: ◇ Edit points (D) on the line`); } }}><option value="">a ready path, or draw one…</option><option value="pen">✒ Draw it yourself</option>{READY_PATHS.map((q) => <option key={q.id} value={q.id}>{q.name}</option>)}</select></div>
      {canPath ? <button className="mini mp-wide" data-mpb="toPath" title={`Its position keys (frames ${canPath[0]} - ${canPath[1]}) become a path you can reshape; also: right-click the keys on the timeline`} onClick={() => convertToPath(tg.id)}>⤳ Convert to Path</button> : null}
      {route && !onPath ? <p className="dim">From here it moves by its own keys. 🖉 puts it on a path again.</p> : null}
      {pm && onPath ? <>
        <div className="mp-row"><span>Drag mode:</span><select data-mp="drag" value={ui.drag} title="What dragging the object on the canvas does" onChange={(e) => { U().put({ drag: e.target.value as "prog" | "off" }); S().setTool("pilot"); }}><option value="prog">Progression</option><option value="off">Offset</option></select></div>
        <SN wide k="progress" label="Progression:" v={Math.round(pnum("progress") * 10) / 10} min={0} max={100} top={2000} step={0.1} set={(v) => S().setScene(applyPose(progressKey(S().doc.scene, tg.id, frame, v), frame), "Path: progression", "mpp:" + pm.id + "progress", true)} />
        <p className="dim">A key at frame {frame}. 200 = round twice.</p>
        <div className="mp-row"><span>Speed here:</span><select data-mp="pace" title="Between the two Progression keys round the playhead" value={paceAt(sc, tg.id, frame)} onChange={(e) => S().setScene(applyPose(setPace(S().doc.scene, tg.id, frame, e.target.value as Pace), frame), "Path: speed", null, true)}><option value="even">Even</option><option value="up">Speeds up</option><option value="down">Slows down</option><option value="soft">Soft start and stop</option></select></div>
        <div className="mp-line"><Chk k="orient" on={pm.p.orient !== false && pm.p.orient !== 0} set={(v) => modP(pm.id, { orient: v }, "Follow Path")} title="It turns with the path; beside it: which side of the drawing goes first">Follow Path</Chk><Ax k="oax" v={(pm.p.oax as PAx) ?? "x"} dis={pm.p.orient === false} set={(v) => modP(pm.id, { oax: v }, "Follow Path: forward axis")} tip="Which side of the drawing points along the path" /></div>
        <div className="mp-sub">Offset</div>
        <div className="mp-off"><span>Move:</span>{(["ox", "oy", "oz"] as const).map((k, i) => <label key={k}>{"XYZ"[i]}<input type="number" className="mp-num" data-mp={k} value={pnum(k)} onChange={(e) => modP(pm.id, { [k]: +e.target.value || 0 }, "Path offset", "k")} onKeyDown={stop} /></label>)}</div>
        <div className="mp-off"><span>Rotate:</span><label>R<input type="number" className="mp-num" data-mp="orot" value={pnum("orot")} onChange={(e) => modP(pm.id, { orot: +e.target.value || 0 }, "Path offset", "k")} onKeyDown={stop} /></label></div>
        <div className="mp-off"><span>Scale:</span>{(["osw", "osh"] as const).map((k, i) => <label key={k}>{"WH"[i]}<input type="number" className="mp-num" data-mp={k} min={1} value={pnum(k, 100)} onChange={(e) => modP(pm.id, { [k]: Math.max(1, +e.target.value || 100) }, "Path offset", "k")} onKeyDown={stop} /></label>)}</div>
        <button className="mini mp-wide" data-mpb="resetOff" onClick={() => S().setScene(resetPathOffset(S().doc.scene, pm.id), "Path: Reset offset", null, true)}>Reset offset (R)</button>
        <div className="mp-sub">The line</div>
        <div className="mp-go"><button className="mini" data-mpb="lineSmooth" onClick={() => line("smooth", "Smooth path")}>Smooth</button><button className="mini" data-mpb="lineLinear" onClick={() => line("linear", "Linear path")}>Linear</button><button className="mini" data-mpb="lineClose" title="A closed loop, or open again" onClick={() => line(closedLine ? "open" : "close", closedLine ? "Open the path" : "Close the path")}>{closedLine ? "Open it" : "Close it"}</button><button className="mini" data-mpb="lineBack" title="It runs the other way" onClick={() => line("back", "Turn the path round")}>⇄ Other way</button><button className="mini" data-mpb="linePts" title="Move, add and delete its points; Alt = the handles of a point apart" onClick={() => { S().select([onPath]); S().setTool("direct"); }}>◇ Points</button></div>
        <Chk k="lineShow" on={inFilm(sc.nodes[onPath])} set={(v) => { const s = S().doc.scene, n = s.nodes[onPath]; S().setScene({ ...s, nodes: { ...s.nodes, [onPath]: { ...n, extra: { ...(n.extra ?? {}), routeShow: v ? 1 : undefined } } as SceneNode } }, "Path in the film", null, true); }} title="Off: the line is only a helper and is not exported">Show the line in the film</Chk>
        {pm.p.pk ? <Chk k="keysOn" on={pm.p.keysOn !== false} set={(v) => S().setScene(followPathKeys(S().doc.scene, pm.id, v), "Follow path keys", null, true)} title="On: it passes each point of the path at the frame the take did. Off: one even run from the take's first frame to its last">At the take's own timing</Chk> : null}
        <button className="mini mp-wide" data-mpb="keepKeys" title="Its Progression and Offset keys are kept on the path: another object that picks it can go the same way" onClick={() => { const r = saveOnPath(S().doc.scene, tg.id, frame); if (!r) { S().say("It needs two Progression keys first"); return; } S().setScene(r.scene, "Keep the keys on the path", null, true); S().say(`⤳ "${sc.nodes[r.path].name}" keeps the keys of ${tn.name}. Pick it for another object › Use the path's keys`); }}>Keep these keys on the path</button>
        <button className="mini mp-wide" data-mpb="letgo" title="From this frame on it is off the path and moves by its own keys; before it stays on" onClick={() => { S().setScene(applyPose(letGo(S().doc.scene, tg.id, frame), frame), "Detach from Path", null, true); S().say(`⤳ Off the path from frame ${frame} on`); }}>Detach from Path at frame {frame}</button></> : null}
      {pm ? <button className="mini mp-wide" data-mpb="detach" onClick={() => { S().setScene(detachPath(S().doc.scene, pm.id), "Detach From Path", null, true); S().say("⤳ Off the path in every frame: the object stays where it is, the path stays in the scene"); }}>Take it off the path everywhere</button> : null}
    </Sec> : null}
    </>}

    {ui.showLib && scene ? <div className="mp-pop mp-lib" data-mplib="scene"><div className="mp-ph">📚 Scene Profiles <button className="mini" data-mpb="libclose" onClick={() => U().put({ showLib: false })}>✕</button></div>
      <p className="dim">Click a profile: it sets the whole Scene panel. Then 👁 Preview or ● Record and Space.</p>
      {[["Ready", SCENE_PROFILES.map((p) => ({ id: p.id, name: p.name, note: p.note }))], ["User Created", ui.mode === "scene" ? presetsOf<{ so: SceneOpts }>("scenepilot").map((p) => ({ id: "u:" + p.id, name: "★ " + p.name, note: "your own profile" })) : []]].map(([f, list]) => (list as { id: string; name: string; note: string }[]).length ? <div key={f as string} className="mp-libf"><div className="mp-sub">{f as string}</div><div className="mp-tiles">{(list as { id: string; name: string; note: string }[]).map((p) => <button key={p.id} className={"mini mp-tile" + (ui.sprof === p.id ? " on" : "")} data-mpsprof={p.id} title={p.note} onClick={() => pickSceneProf(p.id)}>{p.name}</button>)}</div></div> : null)}
    </div> : null}
    {ui.showLib && !scene && !fxm ? <div className="mp-pop mp-lib" data-mplib="1"><div className="mp-ph">📚 Puppet Profiles <button className="mini" data-mpb="libclose" onClick={() => U().put({ showLib: false })}>✕</button></div>
      <p className="dim">Click a profile to apply it to the selection, or drag it onto any object on the canvas (it is selected and takes the profile). A ready profile sets its own section; yours (★) the whole panel.</p>
      {[...PFOLDERS, "User Created"].map((f) => { const list: { id: string; name: string; note: string }[] = f === "User Created" ? mine.map((p) => ({ id: "u:" + p.id, name: "★ " + p.name, note: "your own profile" })) : PILOT_PROFILES.filter((p) => p.folder === f); if (!list.length) return null;
        return <div key={f} className="mp-libf"><div className="mp-sub">{f}</div><div className="mp-tiles">{list.map((p) => <button key={p.id} className={"mini mp-tile" + (ui.prof === p.id ? " on" : "")} data-mpprof={p.id} title={p.note + " - drag onto an object"} onPointerDown={(e) => dragStart(e, { kind: "pprof", id: p.id }, p.name, "🕹")} onClick={() => pickProf(p.id)}>{p.name}</button>)}</div></div>; })}
    </div> : null}
    {ui.showSet && !scene && !fxm ? <div className="mp-pop" data-mpset="1"><div className="mp-ph">Puppet Settings <button className="mini" data-mpb="setclose" onClick={() => U().put({ showSet: false })}>✕</button></div>
      <SN wide k="lazy" label="Lazy Mouse:" v={st.lazy} min={0} max={100} step={1} set={(v) => setS({ lazy: v })} />
      <p className="dim">0 = glued to the cursor · 100 = a slow, floaty follow (a spider 5, a snail 60).</p>
      <div className="mp-row"><span className="long">Cursor Start Position:</span></div>
      <div className="mp-ind"><Rad k="startObject" on={st.start === "object"} set={() => setS({ start: "object" })}>Object Pivot</Rad><Rad k="startCenter" on={st.start === "center"} set={() => setS({ start: "center" })}>Viewport Center</Rad></div>
      <Chk k="blend" on={st.blend} set={(v) => setS({ blend: v })} title="Off: the take replaces the motion under it. On: the take is added to it (first the way, then a second take with only Scale or a click motion)">Blend with current motion</Chk>
      <Chk k="opt" on={st.opt} set={(v) => setS({ opt: v })} title="On: the fewest keys that keep the path. Off: a key on every frame">Transform Key Optimization</Chk>
    </div> : null}
    <div className="mp-foot">
      <p className="dim mp-tip" data-mp="status">{ui.state === "rec" ? `● Recording…… ${ui.frames} frames · Press [SPACE] Key to Stop` : ui.state === "preview" ? "Previewing…… Press [SPACE] Key to Stop" : ui.state === "armR" ? "Press [SPACE] Key to Record" : ui.state === "armP" ? "Press [SPACE] Key to Preview" : fxm ? "✦ Preview or Record, then Space starts; move the mouse, hold its button; Space stops. Esc = cancel." : scene ? "🌿 Nothing needs to be selected. Preview or Record, then Space starts; swipe / click / move; Space stops. Esc = cancel." : "Preview or Record, then Space starts; Space again stops. Esc / right-click = cancel."}</p>
      <div className="mp-go"><GuideButton id={fxm ? "vfx-pilot" : scene ? "an-scenepilot" : "an-pilot"} />
        <button disabled={fxm} className={"mini" + (ui.showLib ? " on" : "")} data-mpb="lib" title="Puppet Profiles: click one to apply it to the selection, or drag it onto any object on the canvas" onClick={() => U().put({ showLib: !ui.showLib })}>📚</button>
        <button className={"mini" + (ui.showSet ? " on" : "")} data-mpb="settings" disabled={scene || fxm} title={scene ? "Puppet Settings are for 🎭 Object (☁ Sky has its own Lazy)" : "Puppet Settings"} onClick={() => U().put({ showSet: !ui.showSet })}>⚙</button>
        <button className={"mini mp-btn" + (ui.state === "preview" || ui.state === "armP" ? " on" : "")} data-mpb="preview" onClick={() => arm(false)}>{ui.state === "preview" ? "■ Stop" : "👁 Preview"}</button>
        <button className={"mini mp-btn mp-rec" + (ui.state === "rec" || ui.state === "armR" ? " on" : "")} data-mpb="record" onClick={() => arm(true)}>{ui.state === "rec" ? "■ Stop" : "● Record"}</button></div>
    </div>
  </div>;
}
