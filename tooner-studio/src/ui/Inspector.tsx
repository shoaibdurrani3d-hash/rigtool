import { lazy, Suspense, useState } from "react";
import { CaptionPanel, ShotPanel, ShotsBox } from "./StoryPanels";
import { liveCorners } from "../vector/geom";
import { newPropTracks } from "../engine/props";
import { SWAP_FX, SWAP_TARGETS, type ShapeFeature, type SwapFx, type SwapTarget } from "../engine/faceSwap";
import LightPanel from "./LightPanel";
import { SR } from "../core/sr";
import { cameraStateAt, focalFor, fovFromLens, lensFromFov } from "../engine/camera";
import { evalKeys } from "../engine/keys";
import type { AudioLayer, CameraState, CharacterLayer, Ease, ImageLayer, PartName, PropAttach, PropLayer, RigLayer, ShapeLayer } from "../engine/types";
import { attachBones } from "../engine/props";
import { TrackNum } from "./PartCard";
import { partStrokes, PARTS } from "../engine/charart";
import { mergeShapes } from "../engine/shapes";
import { lookRuns } from "../engine/vectorLayers";
import { GroupPanel, InGroupBar, LookEditor, PartsBox, ShapeChannels, ShapeKeysBox } from "./VectorLayerPanel";
import { newStroke, type AppearanceItem, type StrokeStyle } from "../vector/stroke";
import type { BoolOp } from "../vector/boolean";
import { AnimPaint, AppearanceEditor } from "./AppearanceEditor";
import { usePanelStore } from "./store";
import { AnimModePanel, Check, ClipPanel, Color, EASES, KeyPanel, Num, placeAnim } from "./controls";
import RigPanel, { ShapeSetPicker } from "./RigPanel";
import { BakePanel, PhysicsPanel } from "./PhysicsPanel";
import HelperPanel from "./HelperPanel";
const FacePanel = lazy(() => import("./FacePanel"));
const FaceRigPanel = lazy(() => import("./FaceRigPanel"));
import FxPanel from "./FxPanel";
import LifeBox from "./LifeBox";
import { PanelGuard } from "./PanelGuard";
import { FOOT_STYLE_NAMES, HAND_POSE_NAMES } from "../engine/handshapes";
import { AMBIENT_KINDS, type Ambient } from "../engine/ambient";
import { stackItems } from "../engine/arrange";
const AutoSplitDialog = lazy(() => import("./AutoSplitDialog"));
const CutoutDialog = lazy(() => import("./CutoutDialog"));
const FaceKitPanel = lazy(() => import("./FaceKitPanel"));


function CharacterPanel({ L }: { L: CharacterLayer }) {
  const s = usePanelStore();
  const t = s.time;
  const upd = (fn: (l: CharacterLayer) => void) => s.updateLayer(L.id, (l) => fn(l as CharacterLayer));
  const look = L.look;
  const yaw = evalKeys(L.yaw, t, 0);
  return (
    <>
      <h4>{L.name} <small>{SR.CHAR_TYPES[L.charType]?.label}</small></h4>
      <div className="prop"><span className="lbl">Name</span><input value={L.name} onChange={(e) => upd((l) => { l.name = e.target.value; })} /></div>
      <LifeBox L={L} />
      <h5>Lighting per part</h5>
      <div className="light-parts">
        {(["head", "body", "armR", "armL", "legR", "legL"] as const).map((nm) => (
          <div key={nm} className="light-row">
            <span className="nm">{{ head: "Head", body: "Body", armR: "Right arm", armL: "Left arm", legR: "Right leg", legL: "Left leg" }[nm]}</span>
            <label><input type="checkbox" checked={!L.noCast?.includes(nm)} onChange={(e) => upd((l) => { l.noCast = e.target.checked ? (l.noCast || []).filter((q) => q !== nm) : [...(l.noCast || []), nm]; })} />casts</label>
            <label><input type="checkbox" checked={!L.noLight?.includes(nm)} onChange={(e) => upd((l) => { l.noLight = e.target.checked ? (l.noLight || []).filter((q) => q !== nm) : [...(l.noLight || []), nm]; })} />lit</label>
          </div>
        ))}
      </div>
      <h5>Placement & 3D facing</h5>
      <Num label="X" value={evalKeys(L.x, t, 960)} min={-1000} max={3000} onChange={(v) => s.keyCharacter(L.id, "x", v)} anim={placeAnim(L, "x")} />
      <Num label="Depth (Z)" value={evalKeys(L.z, t, 0)} min={-1500} max={3000} onChange={(v) => s.keyCharacter(L.id, "z", v)} anim={placeAnim(L, "z")} />
      <Num label="Facing°" value={yaw} min={-180} max={360} onChange={(v) => s.keyCharacter(L.id, "yaw", v)} anim={placeAnim(L, "yaw")} />
      <div className="presets">
        {[["Right", 0], ["¾ Right", 45], ["Camera", 90], ["¾ Left", 135], ["Left", 180], ["Away", 270]].map(([n, v]) => (
          <button key={n} onClick={() => s.keyCharacter(L.id, "yaw", v as number)}>{n}</button>
        ))}
      </div>
      <Num label="Scale" value={L.scale} min={0.2} max={3} step={0.01} onChange={(v) => upd((l) => { l.scale = v; })} />
      <h5>Look</h5>
      <Num label="Line width" value={look.lineWidth} min={1} max={40} step={0.5} onChange={(v) => upd((l) => {
        const ps = partStrokes(l.look);
        for (const k of PARTS) if (ps[k][0] && Math.abs(ps[k][0].width - l.look.lineWidth) < 1e-6) ps[k][0].width = v;
        l.look.parts = ps; l.look.lineWidth = v;
      })} />
      <Color label="Line colour" value={look.lineColor} onChange={(v) => upd((l) => {
        // recolour every part's first stroke too
        const ps = partStrokes(l.look);
        for (const k of PARTS) if (ps[k][0] && ps[k][0].paint.type === "solid" && ps[k][0].paint.color === l.look.lineColor) ps[k][0].paint = { type: "solid", color: v };
        l.look.parts = ps; l.look.lineColor = v;
      })} />
      <h5>Head fill</h5>
      <AnimPaint paint={look.headPaint || { type: "solid", color: look.headFill }} keys={look.headPaintKeys} onChange={(pp, k) => upd((l) => { l.look.headPaint = pp; l.look.headPaintKeys = k; if (pp.type === "solid") l.look.headFill = pp.color; })} />
      <div className="hint">Gradient tool (G): drag on the head or body to place the gradient.</div>
      <Num label="Rubber hose" value={look.hose} min={0} max={1} step={0.05} onChange={(v) => upd((l) => { l.look.hose = v; })} />
      <Num label="Head size" value={look.headScale} min={0.5} max={2} step={0.05} onChange={(v) => upd((l) => { l.look.headScale = v; })} />
      <Num label="Shoulder width" value={look.shoulderWidth} min={0} max={60} onChange={(v) => upd((l) => { l.look.shoulderWidth = v; })} />
      <Num label="Hip width" value={look.hipWidth} min={0} max={40} onChange={(v) => upd((l) => { l.look.hipWidth = v; })} />
      <Check label="Face" value={look.face} onChange={(v) => upd((l) => { l.look.face = v; })} />
      <CharacterStrokes L={L} />
      <Check label="Auto blink" value={look.autoBlink} onChange={(v) => upd((l) => { l.look.autoBlink = v; })} />
      <AnimModePanel L={L} />
      <h5>Transitions between clips</h5>
      <div className="prop"><span className="lbl">Style</span>
        <select value={L.transition.style} onChange={(e) => upd((l) => { l.transition.style = e.target.value as Ease; })}>{EASES.map((x) => <option key={x}>{x}</option>)}</select>
      </div>
      <Num label="Strength" value={L.transition.strength} min={0} max={1} step={0.05} onChange={(v) => upd((l) => { l.transition.strength = v; })} />
      <ClipPanel L={L} />
    </>
  );
}

const HAND_STYLES = ["None (line end)", "Dot", "Cartoon Glove", "Solid Hand"];
const FOOT_STYLES = FOOT_STYLE_NAMES;
// quick looks for all body parts at once
function looks(color: string, w: number): Record<string, () => StrokeStyle[]> {
  return {
    "Clean line": () => [newStroke(color, w)],
    "Ink taper": () => [newStroke(color, w * 1.3, { widths: [{ u: 0, l: 1, r: 1 }, { u: 0.55, l: 0.8, r: 0.8 }, { u: 1, l: 0.35, r: 0.35 }] })],
    "Sticker outline": () => [newStroke(color, w * 2.1), newStroke("#ffffff", w * 0.9)],
    "Calligraphic": () => [newStroke(color, w * 1.6, { brush: { type: "calligraphic", angle: 35, roundness: 0.28 } })],
    "Sketchy double": () => [newStroke(color, w * 0.55, { opacity: 0.85 }), newStroke(color, w * 0.45, { opacity: 0.6, dash: [40, 6], dashOffset: 7 })],
    "Neon": () => [newStroke("#ff3dbb", w * 2.6, { opacity: 0.35 }), newStroke("#ffffff", w * 0.7)],
    "Dashed": () => [newStroke(color, w, { dash: [14, 9], cap: "round" })]
  };
}

function CharacterStrokes({ L }: { L: CharacterLayer }) {
  const s = usePanelStore();
  const [part, setPart] = useState<PartName | "all">("all");
  const [active, setActive] = useState(-1);
  const look = L.look;
  const ps = partStrokes(look);
  const upd = (fn: (l: CharacterLayer) => void) => s.updateLayer(L.id, (l) => fn(l as CharacterLayer));
  const items = (part === "all" ? ps.arms : ps[part]) as AppearanceItem[];
  const setItems = (it: AppearanceItem[]) => upd((l) => {
    const cur = partStrokes(l.look);
    const st = it as StrokeStyle[];
    if (part === "all") for (const k of PARTS) cur[k] = JSON.parse(JSON.stringify(st));
    else cur[part] = st;
    l.look.parts = cur;
  });
  const lk = looks(look.lineColor, look.lineWidth);
  return (
    <>
      <h5>Strokes (Illustrator-style)</h5>
      <div className="prop"><span className="lbl">Quick look</span>
        <select value="" onChange={(e) => { const f = lk[e.target.value]; if (f) upd((l) => { const cur = partStrokes(l.look); for (const k of PARTS) if (part === "all" || part === k) cur[k] = f(); l.look.parts = cur; }); }}>
          <option value="">Choose…</option>{Object.keys(lk).map((k) => <option key={k}>{k}</option>)}
        </select></div>
      <div className="seg wide">
        {(["all", ...PARTS] as const).map((p) => <button key={p} className={part === p ? "on" : ""} onClick={() => { setPart(p); setActive(-1); }}>{p === "all" ? "All parts" : p[0].toUpperCase() + p.slice(1)}</button>)}
      </div>
      <AppearanceEditor items={items} onChange={setItems} active={active} setActive={setActive} allowFill={false} />
      <h5>Body, hands & feet</h5>
      <Num label="Body style" value={look.bodyStyle || 0} min={0} max={3} step={0.05} onChange={(v) => upd((l) => { l.look.bodyStyle = v; })} />
      <div className="hint">0 Stick · 1 Bean · 2 Box · 3 Muscular (in-between values morph)</div>
      <AnimPaint label="Body anim" paint={look.bodyPaint || { type: "solid", color: look.bodyFill || "#ffffff" }} keys={look.bodyPaintKeys} onChange={(pp, k) => upd((l) => { l.look.bodyPaint = pp; l.look.bodyPaintKeys = k; if (pp.type === "solid") l.look.bodyFill = pp.color; })} />
      <div className="prop"><span className="lbl">Hands</span><select value={look.handStyle || 0} onChange={(e) => upd((l) => { l.look.handStyle = Number(e.target.value); })}>{HAND_STYLES.map((h, i) => <option key={h} value={i}>{h}</option>)}</select></div>
      {(look.handStyle || 0) === 2 && <Color label="Glove colour" value={look.handFill || "#ffffff"} onChange={(v) => upd((l) => { l.look.handFill = v; })} />}
      <div className="prop"><span className="lbl">Feet</span><select value={look.footStyle || 0} onChange={(e) => upd((l) => { l.look.footStyle = Number(e.target.value); })}>{FOOT_STYLES.map((h, i) => <option key={h} value={i}>{h}</option>)}</select></div>
      {![0, 4, 6, 7].includes(look.footStyle || 0) && <Color label="Shoe colour" value={look.shoeColor || look.lineColor} onChange={(v) => upd((l) => { l.look.shoeColor = v; })} />}
      {(["R", "L"] as const).map((sd, k) => (
        <div key={sd} className="prop"><span className="lbl">Hand pose {sd}</span>
          <select value={look.handPose ? look.handPose[k] : -1} onChange={(e) => upd((l) => { const hp: [number, number] = l.look.handPose ? [...l.look.handPose] as [number, number] : [-1, -1]; hp[k] = Number(e.target.value); l.look.handPose = hp; })}>
            <option value={-1}>From the pose</option>{HAND_POSE_NAMES.map((h, i) => <option key={h} value={i}>{h}</option>)}
          </select></div>
      ))}
      <ShapeSetPicker kind="hand" value={look.handSet} onChange={(v) => upd((l) => { l.look.handSet = v; })} />
      <ShapeSetPicker kind="foot" value={look.footSet} onChange={(v) => upd((l) => { l.look.footSet = v; })} />
      <div className="hint">Hand gestures come from the poses (point, fist, thumbs up, peace…) unless fixed above.</div>
    </>
  );
}

// use this shape as a face part: pick the face and the part; optional keyed swaps with an effect
function FacePartFrom({ L }: { L: ShapeLayer }) {
  const s = usePanelStore();
  const faces = s.project.layers.filter((l) => l.kind === "facekit" || l.kind === "face");
  const host = (id?: string | null) => s.project.layers.find((q) => q.id === id)?.name;
  const f = L.feature;
  const upd = (fn: (x: ShapeFeature) => void) => s.updateLayer(L.id, (l) => { const S = l as ShapeLayer; if (S.feature) { S.feature = { ...S.feature }; fn(S.feature); } });
  const swaps = (f?.swaps || []).slice().sort((a, b) => a.t - b.t);
  const fps = s.project.fps;
  const addSwap = (on: boolean) => upd((x) => { x.keyed = true; x.swaps = [...(x.swaps || []).filter((k) => Math.abs(k.t - s.time) > 1e-4), { t: s.time, on, fx: swapFx }].sort((a, b) => a.t - b.t); });
  const [swapFx, setSwapFx] = useState<SwapFx>("pop");
  return (
    <>
      <h5>Use as a face part</h5>
      <div className="prop"><span className="lbl">Replace on</span>
        <select className="feat-face" value={f?.layer || ""} onChange={(e) => s.updateLayer(L.id, (l) => { const S = l as ShapeLayer; S.feature = e.target.value ? { part: "eyes", ...(S.feature || {}), layer: e.target.value } : undefined; })}>
          <option value="">Nothing (a normal shape)</option>
          {faces.map((q) => <option key={q.id} value={q.id}>{q.name}{q.kind === "face" || q.kind === "facekit" ? (q.attach ? " (on " + (host(q.attach.layer) || "?") + ")" : "") : ""}</option>)}
        </select>
      </div>
      {f && <>
        <div className="prop"><span className="lbl">Part</span>
          <select className="feat-part" value={f.part} onChange={(e) => upd((x) => { x.part = e.target.value as SwapTarget; })}>{SWAP_TARGETS.map((q) => <option key={q.v} value={q.v}>{q.label}</option>)}</select>
        </div>
        <Num label="Size" value={f.size ?? 1} min={0.2} max={3} step={0.01} onChange={(v) => upd((x) => { x.size = v; })} />
        <Check label="Mirror on the right side" value={f.mirror !== false} onChange={(v) => upd((x) => { x.mirror = v; })} />
        <div className="hint">It works as that part: size, spacing, turn, blinks and expressions move and stretch it. Delete this shape (or choose "Nothing") to bring the original back.</div>
        <h5>Swap over time (keyed)</h5>
        <Check label="Switch between the original and this shape with keys" value={!!f.keyed} onChange={(v) => upd((x) => { x.keyed = v; })} />
        {f.keyed && <>
          <div className="prop"><span className="lbl">Effect</span><select value={swapFx} onChange={(e) => setSwapFx(e.target.value as SwapFx)}>{SWAP_FX.map((q) => <option key={q.v} value={q.v}>{q.label}</option>)}</select></div>
          <Num label="Change time (s)" value={f.dur ?? 0.3} min={0.02} max={2} step={0.01} onChange={(v) => upd((x) => { x.dur = v; })} />
          <div className="presets"><button className="swap-on" onClick={() => addSwap(true)}>Shape on at playhead</button><button className="swap-off" onClick={() => addSwap(false)}>Original at playhead</button></div>
          {swaps.map((k, i) => <div key={i} className="prop swapkey"><span className="lbl">f {Math.round(k.t * fps)}</span><span style={{ flex: 1 }}>{k.on ? "→ shape" : "→ original"}</span>
            <select value={k.fx} onChange={(e) => upd((x) => { x.swaps = (x.swaps || []).map((q) => (Math.abs(q.t - k.t) < 1e-6 ? { ...q, fx: e.target.value as SwapFx } : q)); })}>{SWAP_FX.map((q) => <option key={q.v} value={q.v}>{q.label}</option>)}</select>
            <button className="mini" title="Go there" onClick={() => s.setTime(k.t)}>⏵</button>
            <button className="mini" title="Remove" onClick={() => upd((x) => { x.swaps = (x.swaps || []).filter((q) => Math.abs(q.t - k.t) > 1e-6); })}>×</button></div>)}
          {!swaps.length && <div className="hint">No keys yet: the original shows. Add "Shape on" and "Original" keys for crazy part swaps.</div>}
        </>}
      </>}
    </>
  );
}
function ShapePanel({ L }: { L: ShapeLayer }) {
  const s = usePanelStore();
  const upd = (fn: (l: ShapeLayer) => void) => s.updateLayer(L.id, (l) => fn(l as ShapeLayer));
  const others = s.multi.map((id) => s.project.layers.find((l) => l.id === id)).filter((l): l is ShapeLayer => !!l && l.kind === "shape");
  function boolean(op: BoolOp) {
    const ids = [L.id, ...others.map((o) => o.id)];
    const ordered = s.project.layers.filter((l): l is ShapeLayer => l.kind === "shape" && ids.includes(l.id));   // bottom -> top
    const merged = mergeShapes(op, ordered);
    let newId = "";
    s.commit((p) => {
      const at = p.layers.findIndex((l) => l.id === ordered[0].id);
      p.layers = p.layers.filter((l) => !ids.includes(l.id));
      p.layers.splice(Math.max(0, Math.min(at, p.layers.length)), 0, merged);
      newId = merged.id;
    });
    s.select(newId);
  }
  return (
    <>
      <h4>{L.name} <small>shape</small></h4>
      <div className="prop"><span className="lbl">Name</span><input value={L.name} onChange={(e) => upd((l) => { l.name = e.target.value; })} /></div>
      <ShapeChannels L={L} />
      <CameraPathBox L={L} />
      {(() => {
        const keys = s.nodeSel.length ? s.nodeSel : L.paths.flatMap((q, pi) => q.nodes.map((_, ni) => pi + ":" + ni));
        const first = keys.map((k) => k.split(":").map(Number)).map(([pi, ni]) => L.paths[pi]?.nodes[ni]?.r || 0);
        return <Num label={s.nodeSel.length ? "Corner radius (" + s.nodeSel.length + " pts)" : "Corner radius (all)"} value={first.length ? Math.max(...first) : 0} min={0} max={200} step={0.5}
          onChange={(v) => upd((l) => { for (const k of keys) { const [pi, ni] = k.split(":").map(Number); const n = l.paths[pi]?.nodes[ni]; if (n) n.r = v; } })} />;
      })()}
      <div className="presets"><button className="to-object" title="Make this shape an object: it can then follow a hand, the head, an eye, the mouth… (Attach in its settings)" onClick={() => {
        let id = "";
        s.commit((p) => {
          const i = p.layers.findIndex((l) => l.id === L.id);
          let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
          for (const q of L.paths) for (const n of q.nodes) { x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y); x1 = Math.max(x1, n.x); y1 = Math.max(y1, n.y); }
          const pad = 12, w = Math.max(4, x1 - x0) + pad * 2, h = Math.max(4, y1 - y0) + pad * 2, dx = pad - x0, dy = pad - y0;
          const paths = L.paths.map(liveCorners).map((q) => ({ ...q, nodes: q.nodes.map((n) => ({ ...n, x: n.x + dx, y: n.y + dy })) }));
          const tr = newPropTracks(L.x + (x0 + x1) / 2 * L.scale, L.y + (y0 + y1) / 2 * L.scale);
          tr.scale = [{ t: 0, v: L.scale }]; tr.rot = [{ t: 0, v: L.rotation }]; tr.z = [{ t: 0, v: L.z }];
          id = "prop_" + Date.now().toString(36);
          // 14E: an SVG layer keeps each shape's own look
          const items = L.looks?.length ? (() => { let k = 0; return lookRuns(L, paths).map((r) => ({ kind: "vector" as const, paths: paths.slice(k, (k += r.paths.length)), appearance: JSON.parse(JSON.stringify(L.looks![r.look])) })); })() : [{ kind: "vector" as const, paths, appearance: JSON.parse(JSON.stringify(L.appearance)) }];
          p.layers.splice(i, 1, { id, kind: "prop", name: L.name, visible: true, items, w, h, z: L.z, tracks: tr, attach: null });
        });
        s.select(id);
      }}>Turn into an object (attach to body / face parts)</button></div>
      <FacePartFrom L={L} />
      <h5>Pathfinder</h5>
      {others.length ? (
        <div className="presets">
          <button onClick={() => boolean("unite")}>Unite</button>
          <button onClick={() => boolean("subtract")}>Minus Front</button>
          <button onClick={() => boolean("intersect")}>Intersect</button>
          <button onClick={() => boolean("exclude")}>Exclude</button>
        </div>
      ) : <div className="hint">Shift+click other shapes (Select tool) to unite, subtract, intersect or exclude.</div>}
      {L.looks?.length ? <LookEditor L={L} /> : <>
        <h5>Appearance</h5>
        <AppearanceEditor items={L.appearance.items} onChange={(it) => upd((l) => { l.appearance.items = it; })} active={s.activeItem} setActive={s.setActiveItem} />
      </>}
      <PartsBox L={L} />
      <ShapeKeysBox L={L} />
    </>
  );
}

function PropPanel({ L }: { L: PropLayer }) {
  const s = usePanelStore();
  const upd = (fn: (l: PropLayer) => void) => s.updateLayer(L.id, (l) => fn(l as PropLayer));
  const hosts = s.project.layers.filter((l) => l.kind === "character" || l.kind === "rig");
  const [keep, setKeep] = useState(true);
  const [swTo, setSwTo] = useState(""), [swBlend, setSwBlend] = useState(0.15);
  const tn = (k: string, label: string, min: number, max: number, step = 1) => <TrackNum L={L as never} k={k} label={label} min={min} max={max} step={step} />;
  const A = L.attach || null;
  const host = A ? hosts.find((h) => h.id === A.layer) : undefined;
  const bones = host ? attachBones(host) : [];
  const setAttach = (to: PropAttach | null) => s.attachProp(L.id, to, keep ? "keep" : "snap");
  const setOpt = (patch: Partial<PropAttach>) => upd((l) => { if (l.attach) l.attach = { ...l.attach, ...patch }; });
  const targets = [{ v: "", label: "Nothing (free)" }, ...hosts.flatMap((h) => attachBones(h).map((b) => ({ v: h.id + "|" + b.key, label: h.name + ": " + b.label })))];
  const switches = (L.parents || []).filter((q) => q.t > -1e8);
  const fps = s.project.fps;
  return (
    <>
      <h4>{L.name} <small>object</small></h4>
      <div className="prop"><span className="lbl">Name</span><input value={L.name} onChange={(e) => upd((l) => { l.name = e.target.value; })} /></div>
      {!L.fx && !L.model && <div className="prop"><label title="Off: drawn exactly as the picture is (cut-out pieces). On: shaded by the scene's lights like a character."><input type="checkbox" checked={!L.unlit} onChange={(e) => upd((l) => { l.unlit = !e.target.checked; })} /> Lit by the scene's lights</label></div>}
      {L.billboard === false && !L.fx && !L.model && <div className="hint">A flat card standing in the scene. Position, Facing°, Rotate Z° and Scale are keyframes (◆ on the timeline). In the Map it shows as a line with a yellow handle: drag the handle to turn it (Shift = steps of 15°), drag the line to move it.</div>}
      <FxPanel L={L} />
      <h5>Attach</h5>
      <div className="prop"><span className="lbl">Follow</span>
        <select value={A ? A.layer : ""} onChange={(e) => { const h = hosts.find((q) => q.id === e.target.value); setAttach(h ? { layer: h.id, joint: attachBones(h)[0]?.key || "handR", at: 1, order: "auto", follow: { rot: "2d", scale: false } } : null); }}>
          <option value="">Nothing (free)</option>
          {hosts.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
        </select>
      </div>
      {A && (
        <>
          <div className="prop"><span className="lbl">Bone</span>
            <select value={A.joint} onChange={(e) => {
              const j = e.target.value;
              if (j !== "face:eyes") { setAttach({ ...A, joint: j, comp: undefined }); return; }
              // both eyes: this one on the left eye, a mirrored copy on the right eye
              s.commit((p) => {
                const i = p.layers.findIndex((l) => l.id === L.id), P = p.layers[i] as PropLayer;
                if (!P || !P.attach) return;
                P.attach = { ...P.attach, joint: "face:eyeL", comp: undefined };
                const c = JSON.parse(JSON.stringify(P)) as PropLayer;
                c.id = "prop_" + Date.now().toString(36); c.name = P.name.replace(/ \(right eye\)$/, "") + " (right eye)";
                c.attach = { ...P.attach, joint: "face:eyeR" };
                if (c.tracks.ox) c.tracks.ox = c.tracks.ox.map((k) => ({ ...k, v: -k.v }));
                if (c.tracks.rot) c.tracks.rot = c.tracks.rot.map((k) => ({ ...k, v: -k.v }));
                if (c.fx) c.fx = { ...c.fx, angle: 180 - c.fx.angle, wind: -(c.fx.wind || 0) };
                p.layers.splice(i + 1, 0, c);
              });
            }}>
              {bones.map((b) => <option key={b.key} value={b.key}>{b.label}</option>)}
            </select>
          </div>
          <Num label="Along bone" value={A.at ?? 1} min={0} max={1} step={0.01} onChange={(v) => setOpt({ at: v })} />
          <div className="prop"><span className="lbl">Draw order</span>
            <select value={A.order || "auto"} onChange={(e) => setOpt({ order: e.target.value as PropAttach["order"] })}>
              <option value="auto">Auto (behind the body when the bone is)</option><option value="front">Always in front</option><option value="back">Always behind</option><option value="between">Held: in front of the body, behind the arms</option>
            </select>
          </div>
          <div className="prop"><span className="lbl">Rotation</span>
            <select value={A.follow?.rot || "3d"} title="How it turns with the bone" onChange={(e) => setOpt({ follow: { scale: A.follow ? !!A.follow.scale : !!A.scaleWith, rot: e.target.value as "3d" | "2d" | "none" } })}>
              <option value="2d">Turns with the bone, stays flat (2D)</option><option value="3d">Turns with the bone in 3D</option><option value="none">Position only (stays upright)</option>
            </select>
          </div>
          <Check label="Scale with the character" value={A.follow ? !!A.follow.scale : !!A.scaleWith} onChange={(v) => setOpt({ follow: { rot: A.follow?.rot || "3d", scale: v } })} />
        </>
      )}
      <Check label={A ? "Keep it in place when changing bone" : "Keep it in place when attaching"} value={keep} onChange={setKeep} />
      <Check label="Always face the camera" value={L.billboard ?? !A} onChange={(v) => upd((l) => { l.billboard = v; })} />
      <div className="hint">{A ? "Offsets and rotations are in the bone's own space (Y along the bone, X across, Z out of it), so the object turns with the hand in 3D." : "Attach it to any bone: hold it in a hand, wear it on the head, strap it to a leg."}</div>
      <h5>Position</h5>
      {A ? <>{tn("ox", "Offset X", -600, 600)}{tn("oy", "Offset Y", -600, 600)}{tn("oz", "Offset Z", -600, 600)}</>
        : <>{tn("x", "X", -1000, 3000)}{tn("y", "Y", -1000, 2000)}{tn("z", "Z (depth)", -1500, 3000)}</>}
      <h5>Rotation</h5>
      <div className="prop"><span className="lbl">Facing</span><div className="seg">{([["Right", -90], ["¾ R", -45], ["Camera", 0], ["¾ L", 45], ["Left", 90], ["Away", 180]] as const).map(([n, v]) => <button key={n} title={"Turn the object to face " + n.toLowerCase() + " (Rotate Y " + v + "°, keyed if animated)"} onClick={() => s.setTrackValue(L.id, "ry", v)}>{n}</button>)}</div></div>
      {tn("ry", "Facing°", -180, 180)}{tn("rx", "Rotate X°", -180, 180)}{tn("rot", "Rotate Z°", -360, 360)}
      <h5>Look</h5>
      {tn("scale", "Scale", 0.02, 12, 0.01)}
      {tn("opacity", "Opacity", 0, 1, 0.01)}
      <h5>Hand-offs</h5>
      <div className="prop"><span className="lbl">From playhead</span>
        <select value={swTo} onChange={(e) => setSwTo(e.target.value)}>{targets.map((q) => <option key={q.v} value={q.v}>{q.label}</option>)}</select>
        <button className="mini" onClick={() => { const [layer, joint] = swTo.split("|"); s.switchPropParent(L.id, swTo ? { layer, joint, at: 1, order: "auto", follow: A?.follow || { rot: "2d", scale: false }, blend: swBlend } : null); }} title="From this frame on, follow another bone (or stay put) without a jump: pass a ball from hand to hand, put a cup down">Switch</button>
      </div>
      <Num label="Blend (s)" value={swBlend} min={0} max={1} step={0.05} onChange={setSwBlend} />
      {switches.length > 0 && <div className="facelist">{switches.map((q) => {
        const h = q.to && hosts.find((x) => x.id === q.to!.layer);
        const lbl = h ? h.name + ": " + (attachBones(h).find((b) => b.key === q.to!.joint)?.label || q.to!.joint) : "Nothing (stays put)";
        return <div key={q.t}><span>f {Math.round(q.t * fps)} → {lbl}</span><button className="mini" onClick={() => upd((l) => { l.parents = (l.parents || []).filter((x) => x.t !== q.t); })}>×</button></div>;
      })}</div>}
    </>
  );
}

function AudioPanel({ L }: { L: AudioLayer }) {
  const s = usePanelStore();
  const upd = (fn: (l: AudioLayer) => void) => s.updateLayer(L.id, (l) => fn(l as AudioLayer));
  return (
    <>
      <h4>{L.name} <small>audio · {L.srcDur.toFixed(1)}s</small></h4>
      <div className="prop"><span className="lbl">Name</span><input value={L.name} onChange={(e) => upd((l) => { l.name = e.target.value; })} /></div>
      <Num label="Volume" value={L.volume} min={0} max={2} step={0.05} onChange={(v) => upd((l) => { l.volume = v; })} />
      <Num label="Start (s)" value={L.start} min={0} max={Math.max(30, L.start + 10)} step={1 / s.project.fps} onChange={(v) => upd((l) => { l.start = Math.max(0, v); })} />
      <Num label="In point (s)" value={L.offset} min={0} max={L.srcDur} step={0.01} onChange={(v) => upd((l) => { l.offset = Math.max(0, Math.min(l.srcDur - 0.05, v)); l.dur = Math.min(l.dur, l.srcDur - l.offset); })} />
      <Num label="Length (s)" value={L.dur} min={0.05} max={L.srcDur - L.offset} step={0.01} onChange={(v) => upd((l) => { l.dur = Math.max(0.05, Math.min(l.srcDur - l.offset, v)); })} />
      <Check label="Mute" value={!L.visible} onChange={(v) => upd((l) => { l.visible = !v; })} />
      <div className="hint">Plays with the timeline (Space) and scrubs while you drag the playhead. Exported with MP4, MOV and WebM.</div>
    </>
  );
}

function AmbientEditor({ value, onChange, isImage }: { value?: Ambient; onChange: (a: Ambient | undefined) => void; isImage?: boolean }) {
  const st = usePanelStore();
  const K = value && AMBIENT_KINDS.find((k) => k.kind === value.kind);
  const shapes = st.project.layers.filter((l) => l.kind === "shape") as ShapeLayer[];
  const kinds = AMBIENT_KINDS.filter((k) => isImage !== false || k.kind !== "drift");   // drift = pictures only
  return (
    <>
      <div className="prop"><span className="lbl">Ambient motion</span>
        <select value={value?.kind || ""} onChange={(e) => { const k = AMBIENT_KINDS.find((q) => q.kind === e.target.value); onChange(k ? { ...(k.kind === "path" ? { path: value?.path, back: value?.back, follow: value?.follow } : {}), kind: k.kind, amount: k.kind === "path" ? 1 : k.amount[1] / 2, speed: k.speed, phase: value?.phase } : undefined); }}>
          <option value="">None</option>{kinds.map((k) => <option key={k.kind} value={k.kind}>{k.label}</option>)}
        </select></div>
      {value && K && <>
        {value.kind !== "path" && <Num label="Amount" value={value.amount} min={K.amount[0]} max={K.amount[1]} step={K.amount[2]} onChange={(v) => onChange({ ...value, amount: v })} />}
        {value.kind === "path" && <>
          <div className="prop"><span className="lbl">Path (a Shape layer)</span>
            <select value={value.path || ""} onChange={(e) => { const id = e.target.value; if (id) st.updateLayer(id, (l) => { (l as ShapeLayer).guide = true; }); onChange({ ...value, path: id || undefined }); }}>
              <option value="">Pick a drawn path…</option>{shapes.map((q) => <option key={q.id} value={q.id}>{q.name}</option>)}
            </select></div>
          {!shapes.length && <div className="hint">Draw a line with the Pen tool first; it becomes the path (and is hidden from renders).</div>}
          <div className="prop"><label><input type="checkbox" checked={!!value.back} onChange={(e) => onChange({ ...value, back: e.target.checked })} /> There and back (instead of restarting)</label></div>
          <div className="prop"><label><input type="checkbox" checked={!!value.follow} onChange={(e) => onChange({ ...value, follow: e.target.checked })} /> Turn to face the way it goes</label></div>
        </>}
        <Num label={value.kind === "path" ? "Speed (laps / s)" : "Speed (cycles / s)"} value={value.speed} min={0.02} max={8} step={0.02} onChange={(v) => onChange({ ...value, speed: v })} />
        <Num label="Offset (0–1, so layers don't move together)" value={value.phase || 0} min={0} max={1} step={0.01} onChange={(v) => onChange({ ...value, phase: v })} />
        <div className="hint">{K.hint} Loops forever, no keyframes.</div>
      </>}
    </>
  );
}

// what is in front and what is behind: the stack, nearest first, with buttons to move the selected one
function StackPanel({ selId }: { selId: string }) {
  const s = usePanelStore();
  const items = stackItems(s.project, s.time), me = items.find((q) => q.id === selId);
  if (!me) return null;
  const btn = (label: string, action: "front" | "forward" | "backward" | "back", title: string) => <button disabled={!me.movable} title={title} onClick={() => s.arrangeLayer(selId, action)}>{label}</button>;
  return (
    <>
      <h4>Arrange <small>what is in front</small></h4>
      <div className="presets">
        {btn("⇈ Front", "front", "Bring to front (Ctrl+Shift+])")}{btn("↑ Forward", "forward", "One step toward the front (Ctrl+])")}
        {btn("↓ Backward", "backward", "One step toward the back (Ctrl+[)")}{btn("⇊ Back", "back", "Send to back (Ctrl+Shift+[)")}
      </div>
      <div className="hint">Top of the list = in front. Moving a layer changes only what covers what: it keeps its place and size on screen. Characters are listed so you can see where an object sits relative to them.</div>
      <div className="stack">
        {items.map((q) => <div key={q.id} className={"stackrow" + (q.id === selId ? " on" : "")} onClick={() => s.select(q.id)}>
          <span className="nm">{q.name}</span><span className="kind">{q.kind}</span>
          {q.movable && <><button title="Toward the front" onClick={(e) => { e.stopPropagation(); s.arrangeLayer(q.id, "forward"); }}>▲</button><button title="Toward the back" onClick={(e) => { e.stopPropagation(); s.arrangeLayer(q.id, "backward"); }}>▼</button></>}
        </div>)}
      </div>
    </>
  );
}

function AmbientSection({ L }: { L: CharacterLayer | RigLayer | PropLayer | ShapeLayer }) {
  const s = usePanelStore();
  return <><h4>Ambient motion</h4><AmbientEditor isImage={false} value={L.ambient} onChange={(a) => s.updateLayer(L.id, (l) => { (l as { ambient?: Ambient }).ambient = a; })} /></>;
}

function ImagePanel({ L }: { L: ImageLayer }) {
  const s = usePanelStore();
  const upd = (fn: (l: ImageLayer) => void) => s.updateLayer(L.id, (l) => fn(l as ImageLayer));
  const [cutting, setCutting] = useState(false), [autoSplitting, setAutoSplitting] = useState(false);
  return (
    <>
      <h4>{L.name} <small>image</small></h4>
      <div className="presets"><button onClick={() => setCutting(true)} title="Draw around a tree, a hut… it becomes its own layer and the hole behind it is filled">✂ Cut out a part…</button> <button onClick={() => setAutoSplitting(true)} title="The AI (offline, on your graphics card) splits the picture into depth layers: sky, hills, trees…">✨ Auto split…</button></div>
      {autoSplitting && <Suspense fallback={null}><AutoSplitDialog layerId={L.id} onClose={() => setAutoSplitting(false)} /></Suspense>}
      {cutting && <Suspense fallback={null}><CutoutDialog layerId={L.id} onClose={() => setCutting(false)} /></Suspense>}
      <div className="prop"><span className="lbl">Placement</span>
        <select value={L.fit === "cover" ? "screen" : L.plane === "floor" ? "floor" : "wall"} onChange={(e) => upd((l) => { const v = e.target.value; l.fit = v === "screen" ? "cover" : "free"; l.plane = v === "floor" ? "floor" : "wall"; })}>
          <option value="screen">Fixed to the screen (ignores the camera)</option><option value="wall">Wall in the scene (locked to the grid)</option><option value="floor">Floor (lies on the grid)</option>
        </select></div>
      <AmbientEditor isImage value={L.ambient} onChange={(a) => upd((l) => { l.ambient = a; })} />
      {L.fit === "cover" ? <>
        <Num label="Parallax depth (0 sky … 1 ground … 1.3 foreground)" value={L.depth ?? 0} min={0} max={2} step={0.01} onChange={(v) => upd((l) => { l.depth = v || undefined; if (v && !l.overscan) l.overscan = 1.15; })} />
        <Num label="Extra size (room to move)" value={L.overscan ?? 1} min={1} max={2} step={0.01} onChange={(v) => upd((l) => { l.overscan = v; })} />
        <div className="hint">Fills the frame and is always behind everything. With a Parallax depth above 0, camera pans and zooms move it: far layers slowly, near layers fast. Depth 0 ignores the camera. Use Wall or Floor if it should move with the grid when the camera orbits.</div></> : <>
      <div className="presets">
        {L.plane !== "floor" && <button onClick={() => upd((l) => { l.y = s.project.groundY - (l.h * l.scale) / 2; })} title="Put its bottom edge on the ground line">Stand on the ground</button>}
        <button onClick={() => upd((l) => { l.x = s.project.width / 2; if (l.plane === "floor") l.z = 0; })} title="Centre it on the grid">Centre on the grid</button>
      </div>
      <Num label="Turn° (around the grid)" value={L.yaw || 0} min={-180} max={180} step={1} onChange={(v) => upd((l) => { l.yaw = v; })} />
      <Num label="Depth (Z)" value={L.z} min={-500} max={5000} onChange={(v) => upd((l) => { l.z = v; })} />
      <Num label="Scale" value={L.scale} min={0.05} max={10} step={0.01} onChange={(v) => upd((l) => { l.scale = v; })} />
      <Num label="X" value={L.x} min={-2000} max={4000} onChange={(v) => upd((l) => { l.x = v; })} />
      {L.plane !== "floor" && <Num label="Y" value={L.y} min={-2000} max={4000} onChange={(v) => upd((l) => { l.y = v; })} />}
      <div className="hint">Locked to the grid: it keeps its place in the 3D scene and shows true perspective when the camera orbits. Deeper (Z) = further back.</div>
    </>}
    </>
  );
}

// a pen path as the camera's route
function CameraPathBox({ L }: { L: ShapeLayer }) {
  const s = usePanelStore();
  const P = s.project.camera.paths?.find((q) => q.layer === L.id), on = !!P;
  const setP = (fn: (q: import("../engine/types").CameraPath) => void) => s.commit((q) => { const c = q.camera.paths?.find((x) => x.layer === L.id); if (c) fn(c); });
  const chars = s.project.layers.filter((l) => l.kind === "character" || l.kind === "rig");
  function use(mode: "target" | "free") {
    const t = s.time, dur = Math.max(1, s.project.duration - t);
    s.commit((q) => {
      const head = chars[0];
      q.camera.paths = [...(q.camera.paths || []).filter((x) => x.layer !== L.id), { layer: L.id, mode, follow: mode === "target" && head ? head.id : null, bank: 0 }];
      q.camera.keys.along = [{ t, v: 0, ease: "smooth" }, { t: t + dur, v: 1, ease: "smooth" }];
      const sl = q.layers.find((l) => l.id === L.id) as ShapeLayer; if (sl) sl.guide = true;
    });
  }
  return (
    <>
      <h4>Camera path</h4>
      {!on && <div className="presets">
        <button onClick={() => use("target")} title="The camera flies along this path and keeps looking at the target (a character's head)">Camera path: Target</button>
        <button onClick={() => use("free")} title="The camera flies along this path looking straight ahead: the path is where the frame centre travels">Camera path: Free</button>
      </div>}
      {on && P && <>
        <div className="prop"><span className="lbl">Mode</span><select value={P.mode} onChange={(e) => setP((c) => { c.mode = e.target.value as "target" | "free"; })}><option value="target">Target (looks at a point)</option><option value="free">Free (looks ahead)</option></select></div>
        {P.mode === "target" && <div className="prop"><span className="lbl">Look at</span><select value={P.follow || ""} onChange={(e) => setP((c) => { c.follow = e.target.value || null; })}>
          <option value="">Target point (Target X / Y / Z)</option>{chars.map((c) => <option key={c.id} value={c.id}>{c.name}'s head</option>)}</select></div>}
        <Num label="Used from (s)" value={P.t0 ?? 0} min={0} max={s.project.duration} step={0.05} onChange={(v) => setP((c) => { c.t0 = v; })} />
        <Num label="Used until (s)" value={P.t1 ?? s.project.duration} min={0} max={s.project.duration} step={0.05} onChange={(v) => setP((c) => { c.t1 = v; })} />
        <Num label="Blend in (s)" value={P.blendIn || 0} min={0} max={3} step={0.05} onChange={(v) => setP((c) => { c.blendIn = v; })} />
        <Num label="Bank (lean in turns)" value={P.bank || 0} min={-3} max={3} step={0.1} onChange={(v) => setP((c) => { c.bank = v; })} />
        <div className="presets">
          <button onClick={() => s.commit((q) => { const sl = q.layers.find((l) => l.id === L.id) as ShapeLayer; if (sl) sl.guide = !sl.guide; })}>{L.guide ? "Show in render" : "Hide in render"}</button>
          <button onClick={() => s.commit((q) => { q.camera.paths = (q.camera.paths || []).filter((x) => x.layer !== L.id); if (!q.camera.paths.length) delete q.camera.keys.along; const sl = q.layers.find((l) => l.id === L.id) as ShapeLayer; if (sl) sl.guide = false; })}>Stop using as camera path</button>
        </div>
        <div className="hint">"Along path" (0 = start, 1 = end) is keyed on the camera: change its keys in the timeline to set the speed. Distance = how far in front of the path the camera flies.</div>
      </>}
    </>
  );
}

function ProjectPanel() {
  const s = usePanelStore();
  const p = s.project;
  const cs = cameraStateAt(p.camera, s.time);
  const camNum = (label: string, k: keyof CameraState, min: number, max: number, step = 1) => (
    <Num label={label} value={cs[k] ?? 0} min={min} max={max} step={step} onChange={(v) => s.setCameraBase({ [k]: v })}
      anim={{ on: !!p.camera.keys[k]?.length, atKey: !!p.camera.keys[k]?.some((q) => Math.abs(q.t - s.time) < 1e-3), toggle: () => s.toggleCamAnim(k), toggleKey: () => s.toggleCamKeyAt(k) }} />
  );
  function preset(kind: string) {
    const t = s.time, b = cameraStateAt(p.camera, t);
    s.commit((q) => {
      const K = q.camera.keys;
      const add = (k: keyof CameraState, list: [number, number][]) => { K[k] = list.map(([dt, v]) => ({ t: t + dt, v, ease: "smooth" as Ease })); };
      if (kind === "orbit") add("yaw", [[0, b.yaw], [4, b.yaw + 360]]);
      if (kind === "swing") add("yaw", [[0, b.yaw - 25], [3, b.yaw + 25]]);
      if (kind === "dolly") add("dist", [[0, b.dist], [2, b.dist * 0.55]]);
      if (kind === "pullback") add("dist", [[0, b.dist * 0.55], [2, b.dist]]);
      if (kind === "crane") { add("pitch", [[0, b.pitch], [3, b.pitch + 25]]); add("ty", [[0, b.ty], [3, b.ty - 120]]); }
      if (kind === "clear") { const sh = cameraStateAt({ ...q.camera, base: { ...q.camera.base, shake: 0 }, keys: { ...q.camera.keys, shake: undefined } }, t); q.camera.base = { ...sh, shake: q.camera.base.shake ?? q.camera.shake ?? 0 }; q.camera.keys = {}; }
      if (kind === "hit") { add("shake", [[0, 0], [0.05, 18], [0.6, 0]]); K.shake![0].ease = "linear"; }
    });
  }
  return (
    <>
      <h4>Project</h4>
      <div className="prop"><span className="lbl">Name</span><input value={p.name} onChange={(e) => s.commit((q) => { q.name = e.target.value; })} /></div>
      <div className="prop"><span className="lbl">Size</span>
        <select value={p.width + "x" + p.height} onChange={(e) => { const [w, h] = e.target.value.split("x").map(Number); s.commit((q) => { q.width = w; q.height = h; q.groundY = Math.round(h * 0.85); q.camera.base.tx = w / 2; q.camera.base.ty = h / 2; q.camera.base.dist = focalFor(q.camera.base.fov, h); }); }}>
          <option value="1920x1080">1920×1080 (YouTube)</option><option value="2560x1440">2560×1440 (1440p)</option><option value="3840x2160">3840×2160 (4K)</option>
          <option value="1080x1920">1080×1920 (Shorts)</option><option value="1080x1080">1080×1080 (Square)</option><option value="1280x720">1280×720</option>
        </select></div>
      <div className="prop"><span className="lbl">FPS</span><select value={p.fps} onChange={(e) => s.commit((q) => { q.fps = Number(e.target.value); })}>{[24, 25, 30, 60].map((f) => <option key={f}>{f}</option>)}</select></div>
      <Num label="Duration (s)" value={p.duration} min={1} max={300} step={0.5} onChange={(v) => s.commit((q) => { q.duration = v; })} />
      <Color label="Background" value={p.background} onChange={(v) => s.commit((q) => { q.background = v; })} />
      <Check label="Transparent background" value={!p.background} onChange={(v) => s.commit((q) => { q.background = v ? "" : "#ffffff"; })} />
      <Num label="Ground line" value={p.groundY} min={0} max={p.height} onChange={(v) => s.commit((q) => { q.groundY = v; })} />
      <ShotsBox />
      <h4>3D Camera</h4>
      <div className="presets">
        <button onClick={() => s.editCameraInScene()} title="Pull the view back so you can see the camera, select it, and move / turn it with a gizmo (G = move, R = turn). Back to camera (C) returns to the shot.">🎥 Edit the camera in the scene</button>
        <button onClick={() => s.keyAllCamera()} title="Keyframe every camera channel at the playhead (I)">◆ Key camera (I)</button>
        <button className={s.autoKey ? "on" : ""} onClick={() => s.setAutoKey(!s.autoKey)} title="Auto-key: any change to the camera at the playhead is recorded as a keyframe, so you just move the playhead, move the camera, and it animates">⏺ Auto-key {s.autoKey ? "ON" : "off"}</button>
      </div>
      {camNum("Orbit°", "yaw", -180, 180)}
      {camNum("Tilt°", "pitch", -80, 80)}
      {camNum("Roll°", "roll", -45, 45)}
      {camNum("Distance", "dist", 200, 6000)}
      {camNum("Field of view", "fov", 10, 100)}
      <Num label="Lens (mm)" value={Math.round(lensFromFov(cs.fov, p.width, p.height) * 10) / 10} min={8} max={300} step={1} onChange={(v) => s.setCameraBase({ fov: Math.round(fovFromLens(v, p.width, p.height) * 100) / 100 })} />
      {camNum("Shift X", "shiftX", -1, 1, 0.01)}
      {camNum("Shift Y", "shiftY", -1, 1, 0.01)}
      {camNum("Target X", "tx", -1000, 3000)}
      {camNum("Target Y", "ty", -1000, 2000)}
      {camNum("Target Z", "tz", -2000, 3000)}
      {camNum("Shake", "shake", 0, 40, 0.5)}
      {camNum("Shake speed", "shakeSpeed", 0.1, 4, 0.05)}
      <h4>Depth of field</h4>
      {camNum("F-stop (0 = off)", "fstop", 0, 22, 0.1)}
      {camNum("Focus distance (0 = target)", "focus", 0, 10000, 10)}
      <div className="hint">Lower f-stop = more blur away from the focus. Focus 0 keeps the target (or the followed head) sharp.</div>
      <h4>Camera path</h4>
      {p.camera.paths?.length ? <>
        <div className="hint">Following {p.camera.paths.map((c) => `"${p.layers.find((l) => l.id === c.layer)?.name || "missing path"}" (${c.mode})`).join(", ")}. Select a path for its options.</div>
        {camNum("Along path", "along", 0, 1, 0.001)}
      </> : <div className="hint">Draw a path with the pen tool, select it, and choose "Camera path: Target" or "Free".</div>}
      <div className="presets">
        <button onClick={() => preset("orbit")}>Orbit 360°</button>
        <button onClick={() => preset("swing")}>Swing</button>
        <button onClick={() => preset("dolly")}>Dolly In</button>
        <button onClick={() => preset("pullback")}>Pull Back</button>
        <button onClick={() => preset("crane")}>Crane Up</button>
        <button onClick={() => preset("hit")} title="A shake that hits and fades out (keyed), for impacts">Impact Shake</button>
        <button onClick={() => preset("clear")} title="Remove all camera keyframes (keeps the current framing)">Clear Moves</button>
        <button onClick={() => s.resetCamera()} title="Remove all camera animation and go back to the default framing">Reset Camera</button>
      </div>
      <div className="hint">Presets start at the playhead. Press C for camera mode to orbit/pan/dolly in the viewport.</div>
      <h5>Physics</h5>
      <BakePanel />
    </>
  );
}

export default function Inspector() {
  const ps = usePanelStore();       // follows the playhead at panel rate, not every frame
  const layer = ps.project.layers.find((l) => l.id === ps.selection);
  return (
    <div className="inspector panel">
      <PanelGuard resetKey={(layer?.id || "none") + ":" + ps.kitTab + ":" + (ps.selectedClip || "")}>
      <KeyPanel />
      {layer && layer.kind === "character" && <CharacterPanel L={layer} />}
      {layer && layer.kind === "rig" && <RigPanel L={layer} />}
      {layer && layer.kind === "image" && <ImagePanel L={layer} />}
      {layer && layer.kind === "audio" && <AudioPanel L={layer} />}
      {layer && layer.kind === "prop" && layer.helper && <HelperPanel L={layer} />}
      {layer && layer.kind === "prop" && !layer.helper && <PropPanel L={layer} />}
      {layer && layer.kind === "facekit" && <Suspense fallback={<div className="hint">Loading the face tools…</div>}><FaceKitPanel L={layer} /></Suspense>}
      {layer && layer.kind === "facerig" && <Suspense fallback={<div className="hint">Loading the face tools…</div>}><FaceRigPanel L={layer} /></Suspense>}
      {layer && layer.kind === "face" && <Suspense fallback={<div className="hint">Loading the face tools…</div>}><FacePanel F={layer} /></Suspense>}
      {layer && layer.parent && <InGroupBar L={layer} />}
      {layer && layer.kind === "group" && <GroupPanel G={layer} />}
      {layer && layer.kind === "shape" && <ShapePanel L={layer} />}
      {layer && (layer.kind === "character" || layer.kind === "rig" || (layer.kind === "prop" && !layer.helper && !layer.model) || layer.kind === "shape") && <AmbientSection L={layer} />}
      {layer && ((layer.kind === "prop" && !layer.helper) || layer.kind === "image") && <StackPanel selId={layer.id} />}
      {layer && ((layer.kind === "prop" && !layer.helper) || layer.kind === "character" || layer.kind === "rig") && <PhysicsPanel key={"ph" + layer.id} L={layer} />}
      {layer && layer.kind === "light" && <LightPanel L={layer} />}
      {layer && layer.kind === "caption" && <CaptionPanel L={layer} />}
      {!layer && ps.selectedClip?.startsWith("shot:") && <ShotPanel id={ps.selectedClip.slice(5)} />}
      {!layer && !ps.selectedClip?.startsWith("shot:") && <ProjectPanel />}
      </PanelGuard>
    </div>
  );
}
