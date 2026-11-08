// Rig Builder: bones per part, pivots, art view and how the custom character moves.
import { evalKeys } from "../engine/keys";
import type { Ease, RigLayer } from "../engine/types";
import { uid } from "../engine/project";
import { autoMap, autoPivots, BONE, BONES, otherSide } from "../rig/bones";
import { artFromFile } from "../rig/importArt";
import { bridge, pickFile } from "./bridge";
import { Check, ClipPanel, EASES, Num } from "./controls";
import { useStore } from "./store";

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
      <div className="prop"><span className="lbl">Art drawn</span>
        <div className="seg">
          {(["front", "side"] as const).map((v) => <button key={v} className={L.art.view === v ? "on" : ""} onClick={() => upd((l) => { l.art.view = v; l.joints = autoPivots(l.parts, v); })}>{v === "front" ? "Front view" : "Side view (facing right)"}</button>)}
        </div>
      </div>
      <div className="prop"><span className="lbl">Movement</span>
        <div className="seg">
          <button className={L.depth !== "3d" ? "on" : ""} onClick={() => upd((l) => { l.depth = "flat"; })} title="Limbs swing in the picture plane (classic 2D cut-out)">Flat 2D</button>
          <button className={L.depth === "3d" ? "on" : ""} onClick={() => upd((l) => { l.depth = "3d"; })} title="The body turns in 3D: width and limb layering follow the facing">3D turn</button>
        </div>
      </div>
      <Num label="Limb bend" value={L.bend} min={0} max={1} step={0.05} onChange={(v) => upd((l) => { l.bend = v; })} />
      <div className="hint">{editing ? "Drag the dots to move pivots. Bones show as lines; the art stays as drawn while editing." : L.clips.length ? "Add more poses and animations from the library." : "Click any pose or animation in the library to move this character."}</div>

      <h5>Parts (bottom → top)</h5>
      <div className="rig-parts">
        {L.parts.map((p, i) => (
          <div key={p.id} className="rig-part">
            <input type="checkbox" checked={p.visible !== false} onChange={(e) => upd((l) => { l.parts[i].visible = e.target.checked; })} title="Visible" />
            <span className="nm" title={p.name}>{p.name}</span>
            <select value={p.bone} onChange={(e) => upd((l) => { const b = e.target.value; l.parts[i].bone = b; l.parts[i].mode = BONE[b]?.chain ? "bend" : "rigid"; })}>
              {BONES.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
            </select>
            {BONE[p.bone]?.chain && (
              <select value={p.mode} onChange={(e) => upd((l) => { l.parts[i].mode = e.target.value as "rigid" | "bend"; })} title="Bend: the art curves through the elbow/knee">
                <option value="bend">bend</option><option value="rigid">rigid</option>
              </select>
            )}
            <button className="mini" onClick={() => move(i, -1)} title="Move down">▾</button>
            <button className="mini" onClick={() => move(i, 1)} title="Move up">▴</button>
          </div>
        ))}
      </div>

      <h5>Placement</h5>
      <Num label="X" value={evalKeys(L.x, t, 960)} min={-1000} max={3000} onChange={(v) => s.keyCharacter(L.id, "x", v)} keyed={L.x.length > 1} onKey={() => s.keyCharacter(L.id, "x", evalKeys(L.x, t, 960))} />
      <Num label="Depth (Z)" value={evalKeys(L.z, t, 0)} min={-1500} max={3000} onChange={(v) => s.keyCharacter(L.id, "z", v)} keyed={L.z.length > 1} onKey={() => s.keyCharacter(L.id, "z", evalKeys(L.z, t, 0))} />
      <Num label="Facing°" value={yaw} min={-180} max={360} onChange={(v) => s.keyCharacter(L.id, "yaw", v)} keyed={L.yaw.length > 1} onKey={() => s.keyCharacter(L.id, "yaw", yaw)} />
      <div className="presets">
        {(L.depth === "3d" ? [["Right", 0], ["¾ Right", 45], ["Camera", 90], ["¾ Left", 135], ["Left", 180], ["Away", 270]] : [["Right", 0], ["Left", 180]]).map(([n, v]) => (
          <button key={n} onClick={() => s.keyCharacter(L.id, "yaw", v as number)}>{n}</button>
        ))}
      </div>
      <Num label="Scale" value={L.scale} min={0.05} max={4} step={0.01} onChange={(v) => upd((l) => { l.scale = v; })} />
      <Check label="Visible" value={L.visible} onChange={(v) => upd((l) => { l.visible = v; })} />

      <h5>Transitions between clips</h5>
      <div className="prop"><span className="lbl">Style</span>
        <select value={L.transition.style} onChange={(e) => upd((l) => { l.transition.style = e.target.value as Ease; })}>{EASES.map((x) => <option key={x}>{x}</option>)}</select>
      </div>
      <Num label="Strength" value={L.transition.strength} min={0} max={1} step={0.05} onChange={(v) => upd((l) => { l.transition.strength = v; })} />
      <ClipPanel L={L} />
    </>
  );
}
