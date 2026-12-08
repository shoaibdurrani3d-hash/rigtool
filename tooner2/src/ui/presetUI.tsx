// K5: the "User Created" heading every preset list shares (Import… / Export all), and an item's ⬇ export / ✕ delete.
import { useState } from "react";
import { useApp } from "./store";
import { deletePreset, exportAll, exportPreset, importPresets } from "./presetStore";
import { PRESET_LABEL, USER_CAT, type Preset, type PresetKind } from "../core/presets";

const say = (m: string) => useApp.getState().say(m);
export function UserCreatedHead({ kind, count }: { kind: PresetKind; count: number }) {
  return <div className="uc-head" data-uc={kind}><b>{USER_CAT}</b><em>{count}</em>
    <button className="mini uc-import" title={`Read ${PRESET_LABEL[kind].toLowerCase()} presets from JSON files (.t2preset.json)`} onClick={() => { void importPresets(kind).then((n) => say(n ? `${n} ${PRESET_LABEL[kind].toLowerCase()} preset${n > 1 ? "s" : ""} imported (${USER_CAT})` : "No presets of this kind in that file")).catch((e) => say(String(e))); }}>📂 Import…</button>
    <button className="mini uc-export-all" disabled={!count} title="All of them in one JSON file (a backup)" onClick={() => { void exportAll(kind).then((p) => p && say("Exported: " + p)); }}>⬇ All</button></div>;
}
export function PresetActions({ p }: { p: Preset }) {
  const [sure, setSure] = useState(false);
  return <span className="uc-acts" onClick={(e) => e.stopPropagation()} onContextMenu={(e) => e.stopPropagation()}>
    <i className="uc-export" title="Export this preset (a JSON file)" onClick={() => { void exportPreset(p).then((f) => f && say("Exported: " + f)); }}>⬇</i>
    <i className={"uc-del" + (sure ? " sure" : "")} title={sure ? "Click again to delete" : "Delete"} onClick={() => { if (!sure) { setSure(true); setTimeout(() => setSure(false), 2500); return; } void deletePreset(p.kind, p.id).then(() => say(`"${p.name}" deleted`)); }}>{sure ? "Sure?" : "✕"}</i></span>;
}
