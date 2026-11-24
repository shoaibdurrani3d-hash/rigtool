// Rig Builder: bones per part, pivots, art view and how the custom character moves.
import { FACING_LABEL, type Facing } from "../engine/facing";
import { evalKeys } from "../engine/keys";
import LifeBox from "./LifeBox";
import { ColorPick } from "./ColorPick";
import type { Ease, RigLayer, RigPart } from "../engine/types";
import { TrackNum } from "./PartCard";
import { uid } from "../engine/project";
import { autoMap, autoPivots, BONE, BONES, otherSide } from "../rig/bones";
import { artBox, autoBind, autoBindUnbound, bindNearest, bindReport, bindTorsoPart, humanoidFromJoints, isHumanoid, templateBones, TEMPLATES } from "../rig/skeleton";
import { artFromFile } from "../rig/importArt";
import { bridge, pickFile } from "./bridge";
import { AnimModePanel, Check, ClipPanel, EASES, Num, placeAnim } from "./controls";
import { usePanelStore, useStore } from "./store";
import { isPosed } from "../engine/timeline";
import { useState } from "react";
import { AppearanceEditor } from "./AppearanceEditor";
import { PROFILES, type AppearanceItem, type StrokeStyle } from "../vector/stroke";
import type { VecItem } from "../rig/svg";
import { angleName, autoDepth, editView, generateView, VIEW_ANGLES } from "../rig/views";
import { viewAngle } from "../rig/rigpose";
import { HAND_POSE_NAMES, SHAPE_ADJ0, shapesFromParts, type ShapeAdjust, type ShapeSet } from "../engine/handshapes";
import { importSvg } from "../rig/svg";

export async function pickArt(): Promise<{ name: string; data: ArrayBuffer } | null> {
  if (bridge) return bridge.importArt();
  const f = await pickFile(".svg,.psd,.png,.jpg,.jpeg,.webp");
  return f ? { name: f.name, data: await f.arrayBuffer() } : null;
}
// File > import character art: a new rig (or more parts for the selected rig)
export async function importArtFlow(addTo?: string) {
  const f = await pickArt();
  if (!f) return;
  try {
    const art = await artFromFile(f.name, f.data);
    if (!art.parts.length) throw new Error("no drawable parts found");
    const s = useStore.getState();
    if (addTo) {
      s.updateLayer(addTo, (l) => {
        const r = l as RigLayer;
        const parts = art.parts.map((a) => ({ id: uid("part"), name: a.name, visible: true, bone: "TORSO", mode: "rigid" as const, items: a.items }));
        autoMap(parts, r.art.view);
        r.parts.push(...parts);
      });
    } else s.addRig(art, f.name.replace(/\.[^.]+$/, "").replace(/^art$/, "My Character"), "front");
    if (art.warnings.length) setTimeout(() => alert(art.warnings.join("\n")), 50);
  } catch (e) { alert("Could not import art: " + (e as Error).message); }
}

export default function RigPanel({ L }: { L: RigLayer }) {
  const s = usePanelStore();
  const t = s.time;
  const upd = (fn: (l: RigLayer) => void) => s.updateLayer(L.id, (l) => fn(l as RigLayer));
  const editing = s.rigEdit === L.id;
  const yaw = evalKeys(L.yaw, t, 0);
  const move = (i: number, d: number) => upd((l) => { const j = i + d; if (j < 0 || j >= l.parts.length) return; const [p] = l.parts.splice(i, 1); l.parts.splice(j, 0, p); });
  return (
    <>
      <h4>{L.name} <small>custom rig · {L.parts.length} parts</small></h4>
      <div className="prop"><span className="lbl">Name</span><input value={L.name} onChange={(e) => upd((l) => { l.name = e.target.value; })} /></div>
      <LifeBox L={L} />

      <h5>Rig builder</h5>
      <div className="presets">
        <button className={editing ? "on" : ""} onClick={() => s.setRigEdit(editing ? null : L.id)} title="Show the art as drawn and drag the pivots">{editing ? "✓ Done editing pivots" : "✥ Edit pivots"}</button>
        <button onClick={() => { s.setRigEdit(L.id); s.setTool("direct"); if (!s.rigPart && L.parts[0]) s.setRigPart(L.parts[0].id); }} title="Edit the art of this rigged character: pick a part in the list, then drag its points / handles (Direct Select). Binding to the bones is kept.">✎ Edit art</button>
        <button onClick={() => upd((l) => { autoMap(l.parts, l.art.view); })} title="Assign bones from layer names">Auto map bones</button>
        <button onClick={() => upd((l) => { l.joints = autoPivots(l.parts, l.art.view); })} title="Place pivots from the shapes of the parts">Auto pivots</button>
        <button onClick={() => upd((l) => {
          for (const p of l.parts) if (BONE[p.bone]?.side) p.bone = otherSide(p.bone);
          const J = { ...l.joints };
          for (const k of Object.keys(J)) if (/[RL]$/.test(k)) { const o = k.slice(0, -1) + (k.endsWith("R") ? "L" : "R"); if (l.joints[o]) J[k] = l.joints[o]; }
          l.joints = J;
        })} title="Swap left and right">Swap L/R</button>
        <button onClick={() => importArtFlow(L.id)} title="Import more parts (SVG, PSD or PNG) into this rig">+ Add art</button>
      </div>
      <SkeletonPanel L={L} />
      {!L.skeleton && <ViewsPanel L={L} />}
      <div className="prop"><span className="lbl">Movement</span>
        <div className="seg">
          <button className={L.depth !== "3d" ? "on" : ""} onClick={() => upd((l) => { l.depth = "flat"; })} title="Limbs swing in the picture plane (classic 2D cut-out)">Flat 2D</button>
          <button className={L.depth === "3d" ? "on" : ""} onClick={() => upd((l) => { l.depth = "3d"; })} title="The body turns in 3D: width and limb layering follow the facing">3D turn</button>
        </div>
      </div>
      <Num label="Arm spacing" value={L.spacing?.arms || 0} min={-200} max={300} onChange={(v) => upd((l) => { l.spacing = { arms: v, legs: l.spacing?.legs || 0 }; })} />
      <Num label="Leg spacing" value={L.spacing?.legs || 0} min={-150} max={300} onChange={(v) => upd((l) => { l.spacing = { arms: l.spacing?.arms || 0, legs: v }; })} />
      <Num label="Limb bend" value={L.bend} min={0} max={1} step={0.05} onChange={(v) => upd((l) => { l.bend = v; })} />
      <div className="hint">{editing ? "Drag the dots to move pivots. Bones show as lines; the art stays as drawn while editing." : isPosed(L) ? "Add more poses and animations from the library." : "Click any pose or animation in the library to move this character."}</div>

      <h5>Parts (bottom → top)</h5>
      <div className="prop"><span className="lbl">Parts face</span>
        <select value={L.facing ?? "plane"} onChange={(e) => upd((l) => { (l as RigLayer).facing = e.target.value as Facing; })} title="What every part faces when the camera orbits or the character turns">
          {(Object.keys(FACING_LABEL) as Facing[]).map((k) => <option key={k} value={k}>{FACING_LABEL[k]}</option>)}
        </select></div>
      {L.skeleton?.bones.length ? <div className="prop cards3d-sw"><span className="lbl">Render</span>
        <select value={L.cards3d ? (L.volume3d ? "vol" : "3d") : "2d"} onChange={(e) => upd((l) => { const v = e.target.value; (l as RigLayer).cards3d = v !== "2d" || undefined; (l as RigLayer).volume3d = v === "vol" || undefined; })} title="Flat 2D: the art is stretched between the joints (old look). 3D cards: every part is a real flat card turning in 3D with the view (thin from the side). 3D volume: every part is a slab with a back and side walls, bent in 3D along its bones, in one depth buffer">
          <option value="2d">Flat 2D</option><option value="3d">3D cards</option><option value="vol">3D volume</option>
        </select>
        <button title="Set every skeleton character in the project to this render mode" onClick={() => s.commit((p) => { for (const q of p.layers) if (q.kind === "rig" && q.skeleton?.bones.length) { q.cards3d = L.cards3d ? true : undefined; q.volume3d = L.cards3d && L.volume3d ? true : undefined; } })}>All characters</button></div> : null}
      <label className="prop turn3d-sw" title="Off (default): the face is stuck to the head. On: the face and the paper-doll body turn with the character's facing and the camera">
        <input type="checkbox" checked={!!L.turn3d} onChange={(e) => upd((l) => { (l as RigLayer).turn3d = e.target.checked || undefined; })} /> Turn with facing (3D turn)</label>
      <div className="rig-parts">
        {L.parts.map((p, i) => (
          <div key={p.id} className={"rig-part" + (s.rigPart === p.id ? " sel" : "")} onClick={() => s.setRigPart(s.rigPart === p.id ? null : p.id)}>
            <input type="checkbox" onClick={(e) => e.stopPropagation()} checked={p.visible !== false} onChange={(e) => upd((l) => { l.parts[i].visible = e.target.checked; })} title="Visible" />
            <span className="nm" title={p.name}>{p.name}</span>
            <select onClick={(e) => e.stopPropagation()} value={p.bone} onChange={(e) => upd((l) => { const b = e.target.value; l.parts[i].bone = b; l.parts[i].mode = BONE[b]?.chain ? "bend" : "rigid"; })}>
              {L.skeleton ? L.skeleton.bones.map((b) => <option key={b.id} value={b.id}>{b.name}</option>) : BONES.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
            </select>
            {(L.skeleton ? L.skeleton.bones.filter((b) => b.parent === p.bone).length === 1 : BONE[p.bone]?.chain) && (
              <select onClick={(e) => e.stopPropagation()} value={p.mode} onChange={(e) => upd((l) => { l.parts[i].mode = e.target.value as "rigid" | "bend"; })} title="Bend: the art curves through the elbow/knee">
                <option value="bend">bend</option><option value="rigid">rigid</option>
              </select>
            )}
            <select onClick={(e) => e.stopPropagation()} value={p.facing || ""} onChange={(e) => upd((l) => { const v = e.target.value as "camera" | "flat" | "body" | ""; if (v) l.parts[i].facing = v; else delete l.parts[i].facing; })} title="This part's own facing (overrides the character's Parts face)">
              <option value="">Like the rig</option><option value="camera">Face the camera</option><option value="flat">Stay flat</option><option value="body">Follow body</option>
            </select>
            <select onClick={(e) => e.stopPropagation()} value={p.zside || ""} onChange={(e) => upd((l) => { const v = e.target.value; if (v) l.parts[i].zside = v as "front" | "back"; else delete l.parts[i].zside; })} title="Depth when seen from the side: automatic = the far-side arm / leg goes behind the body">
              <option value="">Depth: auto</option><option value="front">Always in front</option><option value="back">Always behind</option>
            </select>
            {L.volume3d && L.cards3d ? <input className="thick-in" type="number" min={0} max={200} step={1} placeholder="auto" style={{ width: 52 }} onClick={(e) => e.stopPropagation()} value={p.thick ?? ""} onChange={(e) => upd((l) => { const v = e.target.value; if (v === "") delete l.parts[i].thick; else l.parts[i].thick = Math.max(0, Math.min(200, Number(v))); })} title="3D volume: how deep this part is, in art units (empty = automatic from its size)" /> : null}
            <button className="mini" onClick={(e) => { e.stopPropagation(); move(i, -1); }} title="Move down">▾</button>
            <button className="mini" onClick={(e) => { e.stopPropagation(); move(i, 1); }} title="Move up">▴</button>
          </div>
        ))}
      </div>

      <h5>Lighting per part</h5>
      <div className="light-parts">
        {L.parts.map((p, i) => (
          <div key={p.id} className="light-row">
            <span className="nm" title={p.name}>{p.name}</span>
            <label title="This part throws a shadow on the ground"><input type="checkbox" checked={!p.noCast} onChange={(e) => upd((l) => { l.parts[i].noCast = !e.target.checked; })} />casts</label>
            <label title="Light and shading fall on this part (off = drawn as it is)"><input type="checkbox" checked={!p.noLight} onChange={(e) => upd((l) => { l.parts[i].noLight = !e.target.checked; })} />lit</label>
          </div>
        ))}
      </div>

      <h5>Hands & feet</h5>
      <ShapeSetPicker kind="hand" value={L.handSet} onChange={(v) => upd((l) => { l.handSet = v; })} />
      {L.handSet && (["R", "L"] as const).map((sd, k) => (
        <div key={sd} className="prop"><span className="lbl">Hand pose {sd}</span>
          <select value={L.handPose ? L.handPose[k] : -1} onChange={(e) => upd((l) => { const hp: [number, number] = l.handPose ? [...l.handPose] as [number, number] : [-1, -1]; hp[k] = Number(e.target.value); l.handPose = hp; })}>
            <option value={-1}>From the pose</option>{HAND_POSE_NAMES.map((h, i) => <option key={h} value={i}>{h}</option>)}
          </select></div>
      ))}
      <ShapeSetPicker kind="foot" value={L.footSet} onChange={(v) => upd((l) => { l.footSet = v; })} />
      <div className="hint">A shape set replaces the parts assigned to Hand R/L (or Foot R/L) while animating; poses pick the matching gesture by name.</div>
      <PartEditor L={L} />
      <RigStyle L={L} />

      <h5>Placement</h5>
      <Num label="X" value={evalKeys(L.x, t, 960)} min={-1000} max={3000} onChange={(v) => s.keyCharacter(L.id, "x", v)} anim={placeAnim(L, "x")} />
      <Num label="Depth (Z)" value={evalKeys(L.z, t, 0)} min={-1500} max={3000} onChange={(v) => s.keyCharacter(L.id, "z", v)} anim={placeAnim(L, "z")} />
      <Num label="Facing°" value={yaw} min={-180} max={360} onChange={(v) => s.keyCharacter(L.id, "yaw", v)} anim={placeAnim(L, "yaw")} />
      <div className="presets">
        {(L.depth === "3d" ? [["Right", 0], ["¾ Right", 45], ["Camera", 90], ["¾ Left", 135], ["Left", 180], ["Away", 270]] : [["Right", 0], ["Left", 180]]).map(([n, v]) => (
          <button key={n} onClick={() => s.keyCharacter(L.id, "yaw", v as number)}>{n}</button>
        ))}
      </div>
      <Num label="Scale" value={L.scale} min={0.05} max={4} step={0.01} onChange={(v) => upd((l) => { l.scale = v; })} />
      <Check label="Visible" value={L.visible} onChange={(v) => upd((l) => { l.visible = v; })} />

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

// strokes & fills of the selected part (Illustrator-style appearance per shape)
function PartEditor({ L }: { L: RigLayer }) {
  const s = usePanelStore();
  const [item, setItem] = useState(0);
  const pi = L.parts.findIndex((p) => p.id === s.rigPart);
  if (pi < 0) return <div className="hint">Click a part (in the list, or on the art while editing) to edit its strokes, fills and points.</div>;
  const part = L.parts[pi];
  const vec = part.items.map((it, i) => ({ it, i })).filter((x) => x.it.kind === "vector");
  if (!vec.length) return <div className="hint">{part.name} is a bitmap: re-export it as SVG to edit strokes and points.</div>;
  const cur = vec[Math.min(item, vec.length - 1)];
  const it = cur.it as VecItem;
  const sw = (a: AppearanceItem[]) => { const x = a.find((q) => q.kind === "fill" && q.on) || a[0]; return x && x.paint.type === "solid" ? x.paint.color : "#888"; };
  return (
    <div className="part-editor">
      <h5>Edit part: {part.name}</h5>
      <Num label="Depth (2.5D)" value={part.depth || 0} min={-300} max={300} onChange={(v) => s.updateLayer(L.id, (l) => { (l as RigLayer).parts[pi].depth = v; })} />
      <div className="prop"><span className="lbl">Shape</span>
        <select value={Math.min(item, vec.length - 1)} onChange={(e) => setItem(Number(e.target.value))}>
          {vec.map((x, k) => <option key={k} value={k}>{"Shape " + (k + 1) + " · " + (x.it as VecItem).appearance.items.map((a) => a.kind).join(" + ") + " " + sw((x.it as VecItem).appearance.items)}</option>)}
        </select>
      </div>
      <AppearanceEditor items={it.appearance.items} active={s.activeItem} setActive={s.setActiveItem}
        onChange={(items) => s.updateLayer(L.id, (l) => { const r = l as RigLayer; (r.parts[pi].items[cur.i] as VecItem).appearance.items = items; })} />
      <div className="presets">
        <button onClick={() => { s.setShapeEdit(null); s.setRigEdit(L.id); s.setTool("direct"); }} title="Edit this part's points with Direct Select">✎ Edit points</button>
      </div>
      <ShapeKeys L={L} pi={pi} />
    </div>
  );
}

// whole-character line styling, like the premade characters' quick looks
function RigStyle({ L }: { L: RigLayer }) {
  const s = usePanelStore();
  const scope = s.rigPart ? L.parts.filter((p) => p.id === s.rigPart) : L.parts;
  const eachStroke = (fn: (st: StrokeStyle) => void) => s.updateLayer(L.id, (l) => {
    for (const p of (l as RigLayer).parts) if (!s.rigPart || p.id === s.rigPart) for (const it of p.items) if (it.kind === "vector") for (const a of it.appearance.items) if (a.kind === "stroke") fn(a);
  });
  const strokes = scope.flatMap((p) => p.items.flatMap((it) => (it.kind === "vector" ? it.appearance.items.filter((a): a is StrokeStyle => a.kind === "stroke") : [])));
  const firstColor = strokes.find((q) => q.paint.type === "solid")?.paint;
  return (
    <>
      <h5>Line style {s.rigPart ? "(selected part)" : "(whole character)"}</h5>
      <div className="prop"><span className="lbl">Weight ×</span>
        <div className="seg">{[0.5, 0.75, 1.25, 1.5, 2].map((k) => <button key={k} onClick={() => eachStroke((st) => { st.width = Math.max(0.1, st.width * k); })}>{k}×</button>)}</div>
      </div>
      <div className="prop"><span className="lbl">Profile</span>
        <select value="" onChange={(e) => { const pr = PROFILES.find((q) => q.name === e.target.value); if (pr) eachStroke((st) => { st.widths = pr.pts.map((w) => ({ ...w })); }); }}>
          <option value="">Apply to all strokes…</option>{PROFILES.map((q) => <option key={q.name}>{q.name}</option>)}
        </select>
      </div>
      <div className="prop"><span className="lbl">Line colour</span>
        <ColorPick value={firstColor && firstColor.type === "solid" ? firstColor.color : "#141414"} onChange={(e) => { const c = e.target.value; eachStroke((st) => { st.paint = { type: "solid", color: c }; }); }} />
        <button className="mini" title="Round caps & joins" onClick={() => eachStroke((st) => { st.cap = "round"; st.join = "round"; })}>round</button>
        <button className="mini" title="Calligraphic brush" onClick={() => eachStroke((st) => { st.brush = { type: "calligraphic", angle: 35, roundness: 0.3 }; })}>brush</button>
      </div>
      <div className="hint">{strokes.length} strokes {s.rigPart ? "in this part" : "in the character"}.</div>
    </>
  );
}

// custom hand / foot shapes: SVG with one named group per shape (e.g. "fist", "point",
// "open"), or a single drawing that becomes one shape
export async function importShapeSetFlow(kind: "hand" | "foot"): Promise<string | null> {
  const f = await pickArt();
  if (!f) return null;
  try {
    const base = f.name.replace(/\.[^.]+$/, "").replace(/^art$/, kind === "hand" ? "My hands" : "My feet");
    const isSvg = /\.svg$/i.test(f.name) || new TextDecoder().decode(new Uint8Array(f.data).slice(0, 400)).includes("<svg");
    // SVG: keep each group whole (never split a hand into finger parts)
    const art = isSvg ? importSvg(new TextDecoder().decode(new Uint8Array(f.data))) : await artFromFile(f.name, f.data);
    const shapes = shapesFromParts(art.parts, kind, base);
    if (!shapes.length) throw new Error("nothing to draw in this file");
    const set: ShapeSet = { id: uid("set"), name: base, kind, shapes, adj: { ...SHAPE_ADJ0 } };
    useStore.getState().commit((p) => { p.shapeSets = [...(p.shapeSets || []), set]; });
    return set.id;
  } catch (e) { alert("Could not import shapes: " + (e as Error).message); return null; }
}
export function ShapeSetPicker({ kind, value, onChange }: { kind: "hand" | "foot"; value?: string; onChange: (v: string | undefined) => void }) {
  const sets = useStore((s) => s.project.shapeSets || []).filter((q) => q.kind === kind);
  const cur = sets.find((q) => q.id === value);
  const adj = cur?.adj || SHAPE_ADJ0;
  const setAdj = (patch: Partial<ShapeAdjust>) => useStore.getState().commit((p) => { const q = (p.shapeSets || []).find((x) => x.id === value); if (q) q.adj = { ...(q.adj || SHAPE_ADJ0), ...patch }; });
  const merge = () => useStore.getState().commit((p) => { const q = (p.shapeSets || []).find((x) => x.id === value); if (q) q.shapes = shapesFromParts([{ name: q.name, items: q.shapes.flatMap((sh) => sh.items) }], q.kind, q.name); });
  return (
    <>
      <div className="prop"><span className="lbl">{kind === "hand" ? "Hand shapes" : "Foot shapes"}</span>
        <select value={value || ""} onChange={(e) => onChange(e.target.value || undefined)}>
          <option value="">Built-in</option>{sets.map((q) => <option key={q.id} value={q.id}>{q.name} ({q.shapes.length})</option>)}
        </select>
        <button className="mini" title={"Import " + kind + " shapes from SVG: one named group per shape (fist, open, point…) or a single drawing, " + (kind === "hand" ? "drawn hanging down (wrist at the top)" : "toe pointing right")} onClick={async () => { const id = await importShapeSetFlow(kind); if (id) onChange(id); }}>+ SVG</button>
      </div>
      {cur && (
        <div className="part-editor">
          <Num label="Size" value={adj.scale} min={0.1} max={5} step={0.01} onChange={(v) => setAdj({ scale: v })} />
          <Num label="Along" value={adj.along} min={-1.5} max={1.5} step={0.01} onChange={(v) => setAdj({ along: v })} />
          <Num label="Across" value={adj.across} min={-1.5} max={1.5} step={0.01} onChange={(v) => setAdj({ across: v })} />
          <Num label="Rotate°" value={adj.rot} min={-180} max={180} onChange={(v) => setAdj({ rot: v })} />
          <Check label="Flip" value={adj.flip} onChange={(v) => setAdj({ flip: v })} />
          <div className="hint">{cur.shapes.map((q) => q.name).join(" · ")}{cur.shapes.length > 1 && <> · <button className="mini" onClick={merge} title="Use the whole file as one shape">merge into one</button></>}</div>
        </div>
      )}
    </>
  );
}

// views: one drawing per angle; the app switches between them as the character turns
function ViewsPanel({ L }: { L: RigLayer }) {
  const s = usePanelStore();
  const upd = (fn: (l: RigLayer) => void) => s.updateLayer(L.id, (l) => fn(l as RigLayer));
  const views = L.views || [];
  const used = new Set([viewAngle(L.art), ...views.map((v) => viewAngle(v.art))]);
  const setAngle = (a: number) => upd((l) => { l.art.angle = a; l.art.view = a === 90 ? "side" : "front"; l.joints = autoPivots(l.parts, a === 90 ? "side" : "front"); });
  async function addFromFile() {
    const f = await pickArt();
    if (!f) return;
    try {
      const art = await artFromFile(f.name, f.data);
      const free = VIEW_ANGLES.map((v) => v[0]).find((a) => !used.has(a)) ?? 90;
      const view = free === 90 ? "side" : "front";
      const parts = art.parts.map((a) => ({ id: uid("part"), name: a.name, visible: true, bone: "TORSO", mode: "rigid" as const, items: a.items }));
      autoMap(parts, view);
      const joints = autoPivots(parts, view);
      upd((l) => { l.views = [...(l.views || []), { art: { width: art.width, height: art.height, view, angle: free }, parts, joints }]; editView(l, (l.views || []).length - 1); });
    } catch (e) { alert("Could not import the view: " + (e as Error).message); }
  }
  return (
    <>
      <div className="prop"><span className="lbl">Editing view</span>
        <select value={viewAngle(L.art)} onChange={(e) => setAngle(Number(e.target.value))} title="Which angle this drawing shows">
          {VIEW_ANGLES.map(([a, n]) => <option key={a} value={a}>{n}{a === 90 ? " (facing right)" : ""}</option>)}
        </select>
      </div>
      <div className="views">
        <button className="on" title="This view is being edited">{angleName(viewAngle(L.art))} ✎</button>
        {views.map((v, i) => (
          <span key={i} className="view-chip">
            <button onClick={() => upd((l) => editView(l, i))} title="Edit this view">{angleName(viewAngle(v.art))}</button>
            <button className="mini" title="Remove this view" onClick={() => upd((l) => { l.views = (l.views || []).filter((_, j) => j !== i); })}>×</button>
          </span>
        ))}
      </div>
      <div className="presets">
        <button onClick={addFromFile} title="Import another drawing of this character (same layer names), e.g. side or back view">+ View from SVG/PSD</button>
        {[45, 180, 135].filter((a) => !used.has(a)).map((a) => (
          <button key={a} disabled={!used.has(0)} onClick={() => upd((l) => { const v = generateView(l, a); if (v) { l.views = [...(l.views || []), v]; editView(l, l.views.length - 1); } })}
            title="Make a starting drawing for this angle from the front view, then edit it">Generate {angleName(a)}</button>
        ))}
        <button onClick={() => upd((l) => autoDepth(l))} title="2.5D: give eyes, nose, mouth, hair… a depth so they slide when the head turns (3D turn)">Auto depth</button>
      </div>
      <div className="hint">{views.length ? `${views.length + 1} views: the right one is picked automatically from the facing and camera angle (use 3D turn for ¾ and back views; Flat 2D uses Front and Side).` : "One view: the art turns by stretching and mirroring. Add Side / ¾ / Back drawings (same layer names) for perfect turns."}</div>
    </>
  );
}

// custom skeleton for any creature (or the human rig that plays the library)
function SkeletonPanel({ L }: { L: RigLayer }) {
  const s = usePanelStore();
  const upd = (fn: (l: RigLayer) => void) => s.updateLayer(L.id, (l) => fn(l as RigLayer));
  const [tpl, setTpl] = useState<string>(TEMPLATES[0]);
  const bones = L.skeleton?.bones || [];
  if (!L.skeleton) return (
    <>
      <div className="prop"><span className="lbl">Skeleton</span>
        <select value={tpl} onChange={(e) => setTpl(e.target.value)} title="Skeleton template for animals, birds, fish, tails…">{TEMPLATES.map((k) => <option key={k}>{k}</option>)}</select>
        <button className="mini" onClick={() => upd((l) => {
          const human = tpl === "Humanoid (free)" && l.joints.hip && l.joints.shoulderR;
          l.skeleton = { bones: human ? humanoidFromJoints(l.joints) : templateBones(tpl, artBox(l)) };
          if (human) { const map: Record<string, string> = {}; for (const b of l.skeleton.bones) map[b.name] = b.id;
            const conv: Record<string, string> = { TORSO: "Upper torso", HIPS: "Lower torso", HEAD: "Head", ARM_R_UPPER: "Arm R 1", ARM_R_LOWER: "Arm R 2", HAND_R: "Hand R", ARM_L_UPPER: "Arm L 1", ARM_L_LOWER: "Arm L 2", HAND_L: "Hand L", LEG_R_UPPER: "Leg R 1", LEG_R_LOWER: "Leg R 2", FOOT_R: "Foot R", LEG_L_UPPER: "Leg L 1", LEG_L_LOWER: "Leg L 2", FOOT_L: "Foot L", ARM_R: "Arm R 1", ARM_L: "Arm L 1", LEG_R: "Leg R 1", LEG_L: "Leg L 1" };
            for (const pt of l.parts) { const was = pt.bone, n = conv[was]; pt.bone = n && map[n] ? map[n] : map["Upper torso"]; if (was === "TORSO") bindTorsoPart(pt, l.skeleton.bones.find((b) => b.name === "Lower torso")!, l.skeleton.bones.find((b) => b.name === "Upper torso")!); } }      // 14M: torso art bends at the waist
          else autoBind(l.parts, l.skeleton.bones);
        })} title="Replace the human rig with a free skeleton (bones you can edit, IK / FK / elastic)">Create</button>
      </div>
      <div className="hint">Human rig: plays the 665 poses / 164 animations. Create a custom skeleton for animals, birds, fish, snakes or tails (any creature).</div>
    </>
  );
  return (
    <>
      <div className="hint ok">Custom skeleton · {bones.length} bones. Click a bone on the selected character to pose it (drag = rotate, IK chains reach, the root moves). Edit pivots to move / draw bones.</div>
      {isHumanoid(bones) && (
        <label className="hint" title="Humanoid skeleton: the library poses / animations turn its bones by name (Torso, Neck, Head, Shoulder, Arm 1/2, Hand, Leg 1/2, Foot)">
          <input type="checkbox" checked={L.skeleton!.library !== false} onChange={(e) => upd((l) => { l.skeleton!.library = e.target.checked; })} /> Plays the poses / animations library
        </label>
      )}
      <div className="presets">
        <button className={s.boneTool ? "on" : ""} onClick={() => { s.setRigEdit(L.id); s.setTool("select"); s.setBoneTool(!s.boneTool); }} title="Draw a new bone: drag from its start (near a bone tip to chain it) to its end">✚ Draw bones</button>
        <button onClick={() => upd((l) => autoBind(l.parts, l.skeleton!.bones))} title="Attach every part to its nearest bone">Auto bind parts</button>
        <button onClick={() => { if (confirm("Remove the custom skeleton and go back to the human rig?")) upd((l) => { delete l.skeleton; autoMap(l.parts, l.art.view); }); }}>Use human rig</button>
      </div>
      {(() => {
        const bad = bindReport(L);
        return bad.length ? (
          <div className="bind-issues" style={{ border: "1px solid #c77", borderRadius: 4, padding: 6, margin: "6px 0" }}>
            <b>⚠ {bad.length} part{bad.length > 1 ? "s" : ""} unbound or on the wrong bone</b> (they stay behind or turn about the wrong pivot)
            {bad.map((i) => (
              <div key={i.part} className={"rig-part" + (s.rigPart === i.part ? " sel" : "")} onClick={() => s.setRigPart(i.part)} title="Click to highlight it in the viewport">
                <span className="nm">{i.name}</span> <i>{i.why === "unbound" ? "no bone" : i.why === "wrong" ? "name says another limb / side" : "far from its bone"}</i>
                <select onClick={(e) => e.stopPropagation()} value={i.bone || ""} onChange={(e) => upd((l) => { const q = l.parts.find((x) => x.id === i.part); if (q) { q.bone = e.target.value; q.mode = "rigid"; delete q.chain; } })}>
                  <option value="" disabled>choose a bone…</option>{bones.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
                <button className="mini" onClick={(e) => { e.stopPropagation(); upd((l) => { const q = l.parts.find((x) => x.id === i.part); if (q) bindNearest(q, l.skeleton!.bones); }); }} title="Bind this part to the nearest bone">Bind to nearest</button>
              </div>
            ))}
            <button onClick={() => upd((l) => { autoBindUnbound(l as RigLayer); })} title="Bind every unbound / wrongly bound part to its nearest bone (the others keep their binding)">Auto bind all unbound</button>
          </div>
        ) : null;
      })()}
      <div className="bone-list">
        {bones.map((b) => (
          <div key={b.id} className={"bone-row" + (s.selPart === "bone:" + b.id ? " sel" : "")} onClick={() => s.setSelPart("bone:" + b.id)}>
            <input value={b.name} onClick={(e) => e.stopPropagation()} onChange={(e) => upd((l) => { const q = l.skeleton!.bones.find((x) => x.id === b.id); if (q) q.name = e.target.value; })} />
            <select value={b.parent || ""} onClick={(e) => e.stopPropagation()} onChange={(e) => upd((l) => { const q = l.skeleton!.bones.find((x) => x.id === b.id); if (q) q.parent = e.target.value || null; })} title="Parent bone">
              <option value="">(root)</option>{bones.filter((x) => x.id !== b.id).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
            <button className="mini" title="Delete bone (its children move to its parent)" onClick={(e) => { e.stopPropagation(); upd((l) => { const bs = l.skeleton!.bones; const q = bs.find((x) => x.id === b.id); for (const c of bs) if (c.parent === b.id) c.parent = q?.parent || null; l.skeleton!.bones = bs.filter((x) => x.id !== b.id); for (const pt of l.parts) if (pt.bone === b.id) pt.bone = q?.parent || l.skeleton!.bones[0]?.id || ""; }); }}>×</button>
          </div>
        ))}
      </div>
    </>
  );
}

// shape keys (morph targets) of a part: copy the drawing and edit it, or import a
// second drawing (same layer name) from Illustrator; weights are keyable
function ShapeKeys({ L, pi }: { L: RigLayer; pi: number }) {
  const s = usePanelStore();
  const part = L.parts[pi];
  const keys = part.shapeKeys || [];
  const add = (name: string, items: RigPart["items"]) => s.updateLayer(L.id, (l) => { const q = (l as RigLayer).parts[pi]; q.shapeKeys = [...(q.shapeKeys || []), { id: uid("sk"), name, items: JSON.parse(JSON.stringify(items)) }]; });
  async function fromSvg() {
    const f = await pickArt();
    if (!f) return;
    try {
      const art = await artFromFile(f.name, f.data);
      const match = art.parts.find((q) => q.name.toLowerCase() === part.name.toLowerCase()) || art.parts[0];
      if (!match) throw new Error("no parts in the file");
      add(f.name.replace(/\.[^.]+$/, "").replace(/^art$/, "Shape"), match.items);
    } catch (e) { alert("Could not import the shape: " + (e as Error).message); }
  }
  return (
    <>
      <h5>Shape keys (morph)</h5>
      {keys.map((k) => {
        const editing = s.shapeEdit?.part === part.id && s.shapeEdit.key === k.id;
        return (
          <div key={k.id} className="shapekey">
            <TrackNum L={L} k={"shape." + part.id + "." + k.id} min={0} max={1} step={0.01} label={k.name} />
            <div className="presets">
              <button className={editing ? "on" : ""} onClick={() => { if (editing) s.setShapeEdit(null); else { s.setShapeEdit({ part: part.id, key: k.id }); s.setRigEdit(L.id); s.setRigPart(part.id); s.setTool("direct"); } }} title="Edit this shape's points (Direct Select) — the art shows the shape while editing">{editing ? "✓ Done" : "✎ Edit shape"}</button>
              <button onClick={() => s.updateLayer(L.id, (l) => { const q = (l as RigLayer).parts[pi]; q.shapeKeys = (q.shapeKeys || []).filter((x) => x.id !== k.id); })}>Delete</button>
            </div>
          </div>
        );
      })}
      <div className="presets">
        <button onClick={() => add("Shape " + (keys.length + 1), part.items)} title="Copy the current drawing as a new shape, then edit its points (e.g. a flexed arm)">+ Copy as shape</button>
        <button onClick={fromSvg} title="Import a second drawing of this part from Illustrator (same layer name); point counts are matched automatically">+ From SVG</button>
      </div>
      <div className="hint">Animate the shape slider (⏱) to morph: flexed muscles, puffed cheeks, squash…</div>
    </>
  );
}
