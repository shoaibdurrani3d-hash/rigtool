// 12B: the Outliner — every object in the scene in one tree, like Blender's: characters (with their faces and what
// they hold under them), 3D objects, 2D objects, effects, colliders, force fields, lights, the camera. Click to
// select, the eye to hide / show, + Add (or Shift+A in the viewport) to add colliders, force fields and lights.
import { useEffect, useMemo, useRef, useState } from "react";
import { useStore } from "./store";
import { importSvgLayersFlow } from "./svgLayersFlow";
import { activeAttach } from "../engine/props";
import { FIELD_KINDS, FIELD_LABEL, COLLIDER_SHAPES } from "../engine/helpers";
import type { Layer } from "../engine/types";
import { ancestors, setParent, visibleRowFor } from "../engine/groups";
import { canMerge, canSplit, canSplitShapes } from "../engine/vectorSplit";
import { flattenSelected, mergeSelected, splitSelected } from "./VectorLayerPanel";

type Cat = "char" | "model" | "obj" | "fx" | "collider" | "field" | "light" | "other";
const CATS: { k: Cat; label: string; icon: string }[] = [
  { k: "char", label: "Characters", icon: "🧍" }, { k: "model", label: "3D objects", icon: "🧊" }, { k: "obj", label: "2D objects", icon: "🖼" },
  { k: "fx", label: "Effects", icon: "✨" }, { k: "collider", label: "Colliders", icon: "▣" }, { k: "field", label: "Force fields", icon: "🌀" },
  { k: "light", label: "Lights", icon: "💡" }, { k: "other", label: "Groups, shapes, pictures, sound", icon: "◇" },
];
function catOf(l: Layer): Cat {
  if (l.kind === "character" || l.kind === "rig") return "char";
  if (l.kind === "light") return "light";
  if (l.kind === "prop") { if (l.helper) return l.helper.kind === "collider" ? "collider" : "field"; if (l.model) return "model"; if (l.fx || l.cloth) return "fx"; return "obj"; }
  return "other";
}
// what belongs to a character (shown under it): faces on it, what it holds
function hostOf(l: Layer, t: number): string | null {
  if (l.parent) return l.parent;   // 14K: inside a group
  if (l.kind === "face" || l.kind === "facekit" || l.kind === "facerig") return l.attach?.layer || null;
  if (l.kind === "prop") return activeAttach(l, t)?.layer || null;
  return null;
}
const iconOf = (l: Layer) => (l.kind === "group" ? "▣" : l.kind === "face" || l.kind === "facekit" || l.kind === "facerig" ? "☺" : l.kind === "prop" ? (l.model ? "🧊" : l.fx ? "✨" : "🖼") : l.kind === "caption" ? "💬" : l.kind === "audio" ? "♪" : "•");

export const ADD_MENU: { group: string; items: { label: string; run: () => void }[] }[] = [
  { group: "Collider", items: COLLIDER_SHAPES.map((k) => ({ label: k[0].toUpperCase() + k.slice(1), run: () => useStore.getState().addHelper("collider", k) })) },
  { group: "Force field", items: FIELD_KINDS.map((k) => ({ label: FIELD_LABEL[k], run: () => useStore.getState().addHelper("field", k) })) },
  { group: "Vector", items: [{ label: "SVG as vector layers…", run: () => { void importSvgLayersFlow(); } }] },
  { group: "Light", items: [["Sun", "Noon"], ["Lamp", "Indoor lamp"], ["Ambient", "Ambient only"]].map(([n, p]) => ({ label: n, run: () => useStore.getState().addLight(p) })) },
];
export function AddMenu({ onClose, style }: { onClose: () => void; style?: React.CSSProperties }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const off = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) onClose(); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("mousedown", off); window.addEventListener("keydown", esc);
    return () => { window.removeEventListener("mousedown", off); window.removeEventListener("keydown", esc); };
  }, [onClose]);
  return (
    <div className="add-menu" ref={ref} style={style}>
      {ADD_MENU.map((g) => (
        <div key={g.group} className="add-group">
          <div className="add-head">{g.group}</div>
          {g.items.map((it) => <button key={it.label} className="add-item" onClick={() => { it.run(); onClose(); }}>{it.label}</button>)}
        </div>
      ))}
    </div>
  );
}

export default function Outliner() {
  const solo = useStore((s) => s.solo), project = useStore((s) => s.project), layers = project.layers, selection = useStore((s) => s.selection), multi = useStore((s) => s.multi), time = useStore((s) => s.time);
  const [open, setOpen] = useState<Record<string, boolean>>(() => { try { return JSON.parse(localStorage.getItem("tooner.outliner") || "{}"); } catch { return {}; } });
  const [adding, setAdding] = useState(false);
  const [menu, setMenu] = useState<{ x: number; y: number; id: string } | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [folded, setFolded] = useState(() => { try { return localStorage.getItem("tooner.outliner.fold") === "1"; } catch { return false; } });
  useEffect(() => { try { localStorage.setItem("tooner.outliner", JSON.stringify(open)); localStorage.setItem("tooner.outliner.fold", folded ? "1" : "0"); } catch { /* private */ } }, [open, folded]);
  const tree = useMemo(() => {
    const kids = new Map<string, Layer[]>(), roots: Record<Cat, Layer[]> = { char: [], model: [], obj: [], fx: [], collider: [], field: [], light: [], other: [] };
    const ids = new Set(layers.map((l) => l.id));
    for (const l of layers) { const h = hostOf(l, time); if (h && ids.has(h)) (kids.get(h) || kids.set(h, []).get(h)!).push(l); else roots[catOf(l)].push(l); }
    return { kids, roots };
  }, [layers, time]);
  const st = useStore.getState;
  const bodyRef = useRef<HTMLDivElement>(null);
  useEffect(() => {          // 14K: the selected row scrolls into view (folded group: the group's row)
    if (!selection || selection === "__camera") return;
    bodyRef.current?.querySelector<HTMLElement>('[data-id="' + visibleRowFor(useStore.getState().project, selection) + '"]')?.scrollIntoView({ block: "nearest" });
  }, [selection]);
  const inSelectedGroup = (l: Layer) => ancestors(project, l).some((g) => g.id === selection || multi.includes(g.id));
  const row = (l: Layer, depth: number) => (
    <div key={l.id}>
      <div className={"ol-row" + (selection === l.id || multi.includes(l.id) ? " sel" : "") + (l.visible ? "" : " hidden") + (l.kind === "group" ? " group" : "") + (inSelectedGroup(l) ? " insel" : "")} style={{ paddingLeft: 6 + depth * 14 }} data-id={l.id}
        onClick={(e) => { if ((e.ctrlKey || e.metaKey || e.shiftKey) && st().selection && st().selection !== l.id) st().toggleMulti(l.id); else st().select(l.id); }}
        onDoubleClick={() => { if (l.kind === "group") setRenaming(l.id); else if (l.parent) st().select(l.parent); }}
        onContextMenu={(e) => { e.preventDefault(); if (st().selection !== l.id && !st().multi.includes(l.id)) st().select(l.id); setMenu({ x: e.clientX, y: e.clientY, id: l.id }); }} title={l.kind === "group" ? l.name + " · double-click to rename" : l.parent ? l.name + " · double-click selects its group" : l.name}>
        {l.kind === "group" ? <button className="ol-fold" onClick={(e) => { e.stopPropagation(); st().updateLayer(l.id, (x) => { if (x.kind === "group") x.collapsed = !x.collapsed; }); }} title="Fold / unfold the group">{l.collapsed ? "▸" : "▾"}</button> : null}
        <span className="ol-ico">{l.kind === "character" || l.kind === "rig" ? "🧍" : l.kind === "light" ? "💡" : l.kind === "prop" && l.helper ? (l.helper.kind === "collider" ? "▣" : "🌀") : iconOf(l)}</span>
        {renaming === l.id
          ? <input autoFocus className="rename" defaultValue={l.name} onClick={(e) => e.stopPropagation()} onBlur={(e) => { const v = e.target.value.trim(); if (v) st().updateLayer(l.id, (x) => { x.name = v; }); setRenaming(null); }} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") setRenaming(null); e.stopPropagation(); }} />
          : <span className="ol-name">{l.name}</span>}
        <button className={"ol-solo" + (solo.includes(l.id) ? " on" : "")} title={solo.includes(l.id) ? "Un-solo" : "Solo: show only this (and the other soloed) in the viewport and preview"} onClick={(e) => { e.stopPropagation(); st().toggleSolo(l.id); }}>S</button>
        <button className={"ol-lock" + (l.locked ? " on" : "")} title={l.locked ? "Unlock" : "Lock (cannot be picked in the viewport)"} onClick={(e) => { e.stopPropagation(); st().updateLayer(l.id, (x) => { x.locked = !x.locked; }); }}>{l.locked ? "🔒" : "🔓"}</button>
        <button className="ol-eye" title={l.visible ? "Hide" : "Show"} onClick={(e) => { e.stopPropagation(); st().updateLayer(l.id, (x) => { x.visible = !x.visible; }); }}>{l.visible ? "👁" : "–"}</button>
      </div>
      {!(l.kind === "group" && l.collapsed) && (tree.kids.get(l.id) || []).map((k) => row(k, depth + 1))}
    </div>
  );
  return (
    <div className={"outliner panel" + (folded ? " folded" : "")}>
      <div className="ol-head">
        <button className="ol-fold" onClick={() => setFolded(!folded)} title="Fold / unfold">{folded ? "▸" : "▾"}</button>
        <b>Outliner</b>
        <span className="ol-count">{layers.length}</span>
        {solo.length > 0 && <button className="ol-add solo-off" onClick={() => st().clearSolo()} title="Solo off for all: show every layer again">Solo off ({solo.length})</button>}
        <button className="ol-add" onClick={() => setAdding(!adding)} title="Add a collider, force field or light (Shift+A in the viewport)">+ Add</button>
      </div>
      {adding && <AddMenu onClose={() => setAdding(false)} />}
      {menu && (() => {
        const L = layers.find((q) => q.id === menu.id), ids = [selection || "", ...multi].filter(Boolean);
        return L ? (
          <div className="ctx-menu" style={{ left: menu.x, top: menu.y }} onMouseLeave={() => setMenu(null)}>
            <button onClick={() => { st().groupSelected(); setMenu(null); }}>Make group (Ctrl+G)</button>
            {L.kind === "group" && <button onClick={() => { st().ungroupSelected(); setMenu(null); }}>Ungroup (Ctrl+Shift+G)</button>}
            {L.parent && <button onClick={() => { st().select(L.parent!); setMenu(null); }}>Select its group</button>}
            {L.parent && <button onClick={() => { st().commit((p) => { setParent(p, L.id, null); }, "Remove from group"); setMenu(null); }}>Take out of the group</button>}
            <button onClick={() => { setRenaming(L.id); setMenu(null); }}>Rename</button>
            {canSplit(L) && <button onClick={() => { splitSelected(L.id); setMenu(null); }}>Split into parts</button>}
            {canSplitShapes(L) && <button onClick={() => { splitSelected(L.id, "shapes"); setMenu(null); }}>Ungroup SVG into shapes</button>}
            {L.kind === "group" && <button onClick={() => { flattenSelected(L.id); setMenu(null); }}>Flatten group into one layer</button>}
            {canMerge(layers, ids) && <button onClick={() => { mergeSelected(); setMenu(null); }}>Merge into one layer</button>}
          </div>
        ) : null;
      })()}
      {!folded && (
        <div className="ol-body" ref={bodyRef}>
          <div className={"ol-row ol-cam" + (selection === "__camera" ? " sel" : "")} onClick={() => st().select("__camera")} title="The camera: shots and moves are in the Inspector. Select it, then use Edit the camera in the scene to move and aim it with a gizmo">
            <span className="ol-ico">🎥</span><span className="ol-name">Camera</span>
          </div>
          {CATS.map((c) => {
            const list = tree.roots[c.k];
            if (!list.length) return null;
            const isOpen = open[c.k] !== false;
            return (
              <div key={c.k} className="ol-cat" data-cat={c.k}>
                <div className="ol-cat-head" onClick={() => setOpen({ ...open, [c.k]: !isOpen })}>{isOpen ? "▾" : "▸"} {c.icon} {c.label} <span className="ol-count">{list.length}</span></div>
                {isOpen && list.map((l) => row(l, 1))}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
