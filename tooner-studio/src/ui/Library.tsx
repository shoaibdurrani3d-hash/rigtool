import { useEffect, useMemo, useRef, useState } from "react";
import { importSvgLayersFlow } from "./svgLayersFlow";
import { SR, type Anim, type Pose } from "../core/sr";
import { useStore } from "./store";
import type { Asset } from "../engine/types";
import { FX_PRESETS, drawParticles, type ParticleDef } from "../engine/particles";
import { assetFromFile, assetFromVideo, assetId, loadLibrary, removeAsset, saveAsset, useAssets } from "./assetLib";
import { pickArt } from "./RigPanel";
import { pickFile, readAsDataURL } from "./bridge";
import { bufferOf, peaksOf } from "./audio";

// a still of a particle effect for its tile
function FxThumb({ fx }: { fx: ParticleDef }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!, x = c.getContext("2d")!;
    x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = "#15171b"; x.fillRect(0, 0, c.width, c.height);
    x.translate(c.width / 2, c.height * (fx.gravity > 200 || fx.angle > 0 ? 0.3 : 0.72)); x.scale(0.22, 0.22);
    drawParticles(x, { ...fx, seed: 3 }, fx.burst ? fx.life * 0.35 : Math.max(0.6, fx.life));
  }, [fx]);
  return <canvas ref={ref} width={72} height={80} />;
}
function Objects() {
  const assets = useAssets();
  const addAsset = useStore((s) => s.addAsset);
  const [filter, setFilter] = useState("all");
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState("");
  useEffect(() => { void loadLibrary(); }, []);
  const builtin: Asset[] = useMemo(() => FX_PRESETS.map((fx) => ({ id: "fx:" + fx.name, name: fx.name, kind: "fx" as const, fx, tags: "effect particles" })), []);
  const all = [...assets.slice().reverse(), ...builtin].filter((a) => (filter === "all" || (filter === "fx" ? a.kind === "fx" : filter === "sheet" ? a.kind === "sheet" : a.kind === filter)) && (!q.trim() || (a.name + " " + (a.tags || "")).toLowerCase().includes(q.trim().toLowerCase())));
  async function imp() { const f = await pickArt(); if (!f) return; setBusy("Importing…"); try { await saveAsset(await assetFromFile(f.name, f.data)); } catch (e) { alert("Could not import: " + (e as Error).message); } setBusy(""); }
  async function snd() {
    const f = await pickFile("audio/*,.mp3,.wav,.ogg,.m4a"); if (!f) return; setBusy("Reading the sound…");
    try { const src = await readAsDataURL(f), buf = await bufferOf(src); if (!buf) throw new Error("unreadable audio (try WAV or MP3)"); await saveAsset({ id: assetId(), name: f.name.replace(/\.[^.]+$/, ""), kind: "audio", src, dur: buf.duration, peaks: peaksOf(buf), tags: "sound audio" }); }
    catch (e) { alert("Could not import the sound: " + (e as Error).message); }
    setBusy("");
  }
  async function model() {
    const f = await pickFile(".glb,.gltf,.fbx,.obj"); if (!f) return; setBusy("Saving the model…");
    try { await saveAsset({ id: assetId(), name: f.name.replace(/\.[^.]+$/, ""), kind: "model", src: await readAsDataURL(f), ext: (f.name.split(".").pop() || "").toLowerCase(), tags: "3d model" }); }
    catch (e) { alert("Could not import the model: " + (e as Error).message); }
    setBusy("");
  }
  function use(a: Asset) {
    if (a.kind === "model") { setBusy(`"${a.name}" is kept in your library for the 3D stage (coming next); it can't go in a 2D scene yet.`); setTimeout(() => setBusy(""), 3500); return; }
    addAsset(a);
  }
  async function vid() { const f = await pickFile("video/*,.mp4,.webm,.mov"); if (!f) return; setBusy("Reading the video frames…"); try { await saveAsset(await assetFromVideo(f)); } catch (e) { alert("Could not import the video: " + (e as Error).message); } setBusy(""); }
  return (
    <>
      <div className="presets" style={{ margin: "6px 0" }}><button onClick={imp} title="PNG / JPG / SVG / PSD. A sprite sheet is recognised from its name (fire_8x4.png) or its transparent gaps; set the grid later in the object's settings">+ Image / sheet</button><button onClick={importSvgLayersFlow} title="Each top-level group of the SVG (Illustrator layer) becomes an editable, animatable vector layer in the scene">SVG as vector layers…</button><button onClick={vid} title="A short video clip (explosion, smoke…) becomes an animated effect (up to 64 frames)">+ Video clip</button><button onClick={snd} title="Sound effects and music (MP3, WAV, OGG, M4A): click to add at the playhead">+ Sound</button><button onClick={model} title="3D models (GLB, GLTF, FBX, OBJ), kept for the 3D stage">+ 3D model</button></div>
      <input className="search" placeholder="Search objects and effects…" value={q} onChange={(e) => setQ(e.target.value)} />
      <select value={filter} onChange={(e) => setFilter(e.target.value)}><option value="all">All</option><option value="object">Objects</option><option value="sheet">Sprite sheets / clips</option><option value="fx">Particle effects</option><option value="audio">Sounds</option><option value="model">3D models</option></select>
      <div className="count">{busy || all.length + " items · click to add at the playhead, or drag into the scene"}</div>
      <div className="grid">
        {all.map((a) => (
          <div key={a.id} className={"item asset " + a.kind + (a.id.startsWith("fx:") ? "" : " user")} title={a.name + (a.kind === "sheet" ? " · animated" : a.kind === "fx" ? " · particle effect" : "")} draggable onDragStart={(e) => { e.dataTransfer.setData("application/x-tooner-asset", a.id); e.dataTransfer.effectAllowed = "copy"; DRAG.current = a; }} onClick={() => use(a)}>
            {a.fx ? <FxThumb fx={a.fx} /> : a.thumb ? <img src={a.thumb} width={72} height={80} style={{ objectFit: "contain" }} draggable={false} /> : <div style={{ width: 72, height: 80, display: "grid", placeItems: "center", fontSize: 26 }}>{a.kind === "audio" ? "🔊" : a.kind === "model" ? "🧊" : "📦"}</div>}
            <div className="name">{a.kind === "sheet" ? "▶ " : a.kind === "fx" ? "✨ " : a.kind === "model" ? (a.ext || "3d").toUpperCase() + " · " : ""}{a.name}{a.kind === "audio" && a.dur ? " · " + a.dur.toFixed(1) + "s" : ""}</div>
            {!a.id.startsWith("fx:") && <button className="mini adel" title="Remove from the library" onClick={(e) => { e.stopPropagation(); if (confirm(`Remove "${a.name}" from your library? (Scenes that already use it keep their copy.)`)) void removeAsset(a.id); }}>×</button>}
          </div>
        ))}
      </div>
    </>
  );
}
// new poses / animations face the way the pose before them does (front / side, left / right)
function KeepFacing() {
  const on = useStore((s) => s.keepFacing), set = useStore((s) => s.setKeepFacing);
  return <label className="check keepfacing" title="When you add a pose or animation after another one, it turns to face the same way (front / side amount and left / right) instead of its own facing"><input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} />Keep facing (match the pose before)</label>;
}
// the asset being dragged to the viewport
export const DRAG: { current: Asset | null } = { current: null };

// tiny 2D drawing of a pose for thumbnails
function drawThumb(c: HTMLCanvasElement, pose: Pose) {
  const P = SR.CHAR_TYPES.man;
  const sol = SR.solve(pose, P);
  const ctx = c.getContext("2d")!;
  const W = c.width, H = c.height;
  ctx.clearRect(0, 0, W, H);
  const pts = sol.pts;
  let minX = 1e9, maxX = -1e9, minY = 1e9;
  for (const k of Object.keys(pts)) { minX = Math.min(minX, pts[k][0]); maxX = Math.max(maxX, pts[k][0]); minY = Math.min(minY, pts[k][1]); }
  minY -= P.headR;
  const span = Math.max(maxX - minX + 2 * P.headR, -minY, 10);
  const sc = Math.min((W - 10) / span, (H - 10) / Math.max(-minY, 10));
  const ox = W / 2 - ((minX + maxX) / 2) * sc, oy = H - 5;
  const X = (p: number[]) => [ox + p[0] * sc, oy + p[1] * sc];
  const line = (list: number[][], col: string) => {
    ctx.strokeStyle = col; ctx.lineWidth = Math.max(1.6, 8 * sc); ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.beginPath(); list.forEach((p, i) => { const q = X(p); if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); }); ctx.stroke();
  };
  line([pts.chest, pts.elbowL, pts.handL], "#9aa0aa"); line([pts.hip, pts.kneeL, pts.ankleL, pts.toeL], "#9aa0aa");
  line([pts.hip, pts.chest, pts.neckTop], "#e8e8ea");
  const h = X(pts.headC);
  ctx.beginPath(); ctx.arc(h[0], h[1], P.headR * sc, 0, Math.PI * 2); ctx.fillStyle = "#2a2d34"; ctx.fill(); ctx.lineWidth = Math.max(1.6, 8 * sc); ctx.strokeStyle = "#e8e8ea"; ctx.stroke();
  line([pts.hip, pts.kneeR, pts.ankleR, pts.toeR], "#e8e8ea"); line([pts.chest, pts.elbowR, pts.handR], "#e8e8ea");
}

function Thumb({ pose }: { pose: Pose }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = ref.current!;
    const io = new IntersectionObserver((ents) => { if (ents[0].isIntersecting) { drawThumb(el, pose); io.disconnect(); } });
    io.observe(el);
    return () => io.disconnect();
  }, [pose]);
  return <canvas ref={ref} width={72} height={80} />;
}

type Item = { kind: "pose"; it: Pose } | { kind: "anim"; it: Anim };

export default function Library() {
  const tab = useStore((s) => s.libTab) as "anim" | "pose" | "obj", setTab = useStore((s) => s.setLibTab);
  const [cat, setCat] = useState("All");
  const [q, setQ] = useState("");
  const custom = useStore((s) => s.project.customPoses);
  const addClip = useStore((s) => s.addClip);
  const hasChar = useStore((s) => s.project.layers.some((l) => l.kind === "character" || l.kind === "rig"));

  const cats = tab === "anim" ? SR.ANIM_CATS.map((c) => c.name) : SR.POSE_CATS.map((c) => c.name).concat(custom.length ? ["My Poses"] : []);
  const items: Item[] = useMemo(() => {
    let list: (Pose | Anim)[];
    if (tab === "anim") list = cat === "All" ? SR.allAnims() : (SR.ANIM_CATS.find((c) => c.name === cat)?.anims || []);
    else if (cat === "My Poses") list = custom;
    else list = cat === "All" ? SR.allPoses(custom) : (SR.POSE_CATS.find((c) => c.name === cat)?.poses || []);
    if (q.trim()) list = tab === "anim" ? SR.search<Anim>(SR.allAnims(), q) : SR.search<Pose>(SR.allPoses(custom), q);
    return list.map((it) => (tab === "anim" ? { kind: "anim", it: it as Anim } : { kind: "pose", it: it as Pose }));
  }, [tab, cat, q, custom]);

  function add(x: Item) {
    if (x.kind === "anim") addClip("anim", x.it.id, (x.it as Anim & { custom?: boolean }).custom ? x.it : undefined);
    else addClip("pose", x.it.id || "", x.it.cat === "Custom" ? x.it : undefined);
  }
  const thumbPose = (x: Item): Pose => (x.kind === "pose" ? x.it : x.it.keys[Math.floor(x.it.keys.length / 2)][1]);

  return (
    <div className="library panel">
      <div className="tabs">
        <button className={tab === "anim" ? "on" : ""} onClick={() => { setTab("anim"); setCat("All"); }}>Animations</button>
        <button className={tab === "pose" ? "on" : ""} onClick={() => { setTab("pose"); setCat("All"); }}>Poses</button>
        <button className={tab === "obj" ? "on" : ""} onClick={() => setTab("obj")} title="Your objects, animated sprite sheets / clips and particle effects">Objects</button>
      </div>
      {tab === "obj" ? <Objects /> : <>
      <KeepFacing />
      <input className="search" placeholder={"Search " + (tab === "anim" ? "164 animations" : "665 poses") + "…"} value={q} onChange={(e) => setQ(e.target.value)} />
      <select value={cat} onChange={(e) => setCat(e.target.value)} disabled={!!q.trim()}>
        <option>All</option>
        {cats.map((c) => <option key={c}>{c}</option>)}
      </select>
      <div className="count">{items.length} {items.length === 1 ? "item" : "items"} · click to add at playhead{hasChar ? "" : " (add a character first)"}</div>
      <div className="grid">
        {items.slice(0, 400).map((x) => (
          <div key={x.kind + (x.it.id || x.it.n)} className="item" title={x.it.n + (x.it.cat ? " — " + x.it.cat : "")} onClick={() => add(x)}>
            <Thumb pose={thumbPose(x)} />
            <div className="name">{x.it.n}</div>
          </div>
        ))}
        {items.length > 400 && <div className="more">Showing 400 of {items.length}: refine with search or a category</div>}
      </div>
      </>}
    </div>
  );
}
