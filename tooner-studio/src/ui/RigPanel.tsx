// Rig Builder: bones per part, pivots, art view and how the custom character moves.
import { evalKeys } from "../engine/keys";
import type { Ease, RigLayer } from "../engine/types";
import { uid } from "../engine/project";
import { autoMap, autoPivots, BONE, BONES, otherSide } from "../rig/bones";
import { artFromFile } from "../rig/importArt";
import { bridge, pickFile } from "./bridge";
import { AnimModePanel, Check, ClipPanel, EASES, Num, placeAnim } from "./controls";
import { useStore } from "./store";
import { isPosed } from "../engine/timeline";
import { useState } from "react";
import { AppearanceEditor } from "./AppearanceEditor";
import { PROFILES, type AppearanceItem, type StrokeStyle } from "../vector/stroke";
import type { VecItem } from "../rig/svg";
import { angleName, autoDepth, editView, generateView, VIEW_ANGLES } from "../rig/views";
import { viewAngle } from "../rig/rigpose";
import { HAND_POSE_NAMES, shapeAnchors, type ShapeDef, type ShapeSet } from "../engine/handshapes";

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
  const s = useStore();
  const t = s.time;
  const upd = (fn: (l: RigLayer) => void) => s.updateLayer(L.id, (l) => fn(l as RigLayer));
  const editing = s.rigEdit === L.id;
  const yaw = evalKeys(L.yaw, t, 0);
  const move = (i: number, d: number) => upd((l) => { const j = i + d; if (j < 0 || j >= l.parts.length) return; const [p] = l.parts.splice(i, 1); l.parts.splice(j, 0, p); });
  return (
    <>
      <h4>{L.name} <small>custom rig · {L.parts.length} parts</small></h4>
      <div className="prop"><span className="lbl">Name</span><input value={L.name} onChange={(e) => upd((l) => { l.name = e.target.value; })} /></div>

      <h5>Rig builder</h5>
      <div className="presets">
        <button className={editing ? "on" : ""} onClick={() => s.setRigEdit(editing ? null : L.id)} title="Show the art as drawn and drag the pivots">{editing ? "✓ Done editing pivots" : "✥ Edit pivots"}</button>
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
      <ViewsPanel L={L} />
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
      <div className="rig-parts">
        {L.parts.map((p, i) => (
          <div key={p.id} className={"rig-part" + (s.rigPart === p.id ? " sel" : "")} onClick={() => s.setRigPart(s.rigPart === p.id ? null : p.id)}>
            <input type="checkbox" onClick={(e) => e.stopPropagation()} checked={p.visible !== false} onChange={(e) => upd((l) => { l.parts[i].visible = e.target.checked; })} title="Visible" />
            <span className="nm" title={p.name}>{p.name}</span>
            <select onClick={(e) => e.stopPropagation()} value={p.bone} onChange={(e) => upd((l) => { const b = e.target.value; l.parts[i].bone = b; l.parts[i].mode = BONE[b]?.chain ? "bend" : "rigid"; })}>
              {BONES.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
            </select>
            {BONE[p.bone]?.chain && (
              <select onClick={(e) => e.stopPropagation()} value={p.mode} onChange={(e) => upd((l) => { l.parts[i].mode = e.target.value as "rigid" | "bend"; })} title="Bend: the art curves through the elbow/knee">
                <option value="bend">bend</option><option value="rigid">rigid</option>
              </select>
            )}
            <button className="mini" onClick={(e) => { e.stopPropagation(); move(i, -1); }} title="Move down">▾</button>
            <button className="mini" onClick={(e) => { e.stopPropagation(); move(i, 1); }} title="Move up">▴</button>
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
  const s = useStore();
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
        <button onClick={() => { s.setRigEdit(L.id); s.setTool("direct"); }} title="Edit this part's points with Direct Select">✎ Edit points</button>
      </div>
    </div>
  );
}

// whole-character line styling, like the premade characters' quick looks
function RigStyle({ L }: { L: RigLayer }) {
  const s = useStore();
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
        <input type="color" value={firstColor && firstColor.type === "solid" ? firstColor.color : "#141414"} onChange={(e) => { const c = e.target.value; eachStroke((st) => { st.paint = { type: "solid", color: c }; }); }} />
        <button className="mini" title="Round caps & joins" onClick={() => eachStroke((st) => { st.cap = "round"; st.join = "round"; })}>round</button>
        <button className="mini" title="Calligraphic brush" onClick={() => eachStroke((st) => { st.brush = { type: "calligraphic", angle: 35, roundness: 0.3 }; })}>brush</button>
      </div>
      <div className="hint">{strokes.length} strokes {s.rigPart ? "in this part" : "in the character"}.</div>
    </>
  );
}

// custom hand / foot shapes: SVG with one named group per shape (e.g. "fist", "point", "open")
export async function importShapeSetFlow(kind: "hand" | "foot"): Promise<string | null> {
  const f = await pickArt();
  if (!f) return null;
  try {
    const art = await artFromFile(f.name, f.data);
    const shapes: ShapeDef[] = art.parts.filter((p) => p.items.some((i) => i.kind === "vector")).map((p) => ({ name: p.name, items: p.items, ...shapeAnchors(p.items, kind) }));
    if (!shapes.length) throw new Error("no vector groups found");
    const set: ShapeSet = { id: uid("set"), name: f.name.replace(/\.[^.]+$/, "").replace(/^art$/, kind === "hand" ? "My hands" : "My feet"), kind, shapes };
    useStore.getState().commit((p) => { p.shapeSets = [...(p.shapeSets || []), set]; });
    return set.id;
  } catch (e) { alert("Could not import shapes: " + (e as Error).message); return null; }
}
export function ShapeSetPicker({ kind, value, onChange }: { kind: "hand" | "foot"; value?: string; onChange: (v: string | undefined) => void }) {
  const sets = useStore((s) => s.project.shapeSets || []).filter((q) => q.kind === kind);
  const cur = sets.find((q) => q.id === value);
  return (
    <>
      <div className="prop"><span className="lbl">{kind === "hand" ? "Hand shapes" : "Foot shapes"}</span>
        <select value={value || ""} onChange={(e) => onChange(e.target.value || undefined)}>
          <option value="">Built-in</option>{sets.map((q) => <option key={q.id} value={q.id}>{q.name} ({q.shapes.length})</option>)}
        </select>
        <button className="mini" title={"Import " + kind + " shapes from SVG: one named group per shape, " + (kind === "hand" ? "drawn hanging down (wrist at the top)" : "toe pointing right")} onClick={async () => { const id = await importShapeSetFlow(kind); if (id) onChange(id); }}>+ SVG</button>
      </div>
      {cur && <div className="hint">{cur.shapes.map((q) => q.name).join(" · ")}</div>}
    </>
  );
}

// views: one drawing per angle; the app switches between them as the character turns
function ViewsPanel({ L }: { L: RigLayer }) {
  const s = useStore();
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
