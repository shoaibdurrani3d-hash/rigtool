// K5: where your presets are kept. Desktop app: one JSON file per preset in the app's own data folder (<app data>/presets/<kind>/<id>.json
// - the backup; it survives reinstalling). Browser: localStorage (t2.presets.<kind>). The lists kept before K5 (brush presets, my light
// setups, FFD "Mine", my poses) move in once. Export = a copy of a preset anywhere; Import reads presets back (one file or several).
import { create } from "zustand";
import { isDesktop, openTexts, saveText } from "../platform";
import { fileNameOf, fromLegacy, makePreset, parsePresets, presetId, type Preset, type PresetKind } from "../core/presets";

type Lists = Partial<Record<PresetKind, Preset[]>>;
export const usePresets = create<{ lists: Lists }>(() => ({ lists: {} }));
const LS = (k: PresetKind) => "t2.presets." + k;
const LEGACY: Partial<Record<PresetKind, string>> = { brush: "t2.brushPresets", light: "t2.mysetups", ffd: "t2.ffdMine", pose: "t2.myPoses" };
const lsGet = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k: string, v: string) => { try { localStorage.setItem(k, v); return true; } catch { return false; } };
const loading = new Set<PresetKind>();
const set = (kind: PresetKind, list: Preset[]) => usePresets.setState((s) => ({ lists: { ...s.lists, [kind]: list } }));
async function dirOf(kind: PresetKind): Promise<string> {
  const { appDataDir, join } = await import("@tauri-apps/api/path"), fs = await import("@tauri-apps/plugin-fs"), d = await join(await appDataDir(), "presets", kind);
  if (!(await fs.exists(d))) await fs.mkdir(d, { recursive: true }); return d;
}
async function writeFile(p: Preset) { const { join } = await import("@tauri-apps/api/path"), fs = await import("@tauri-apps/plugin-fs"), f = await join(await dirOf(p.kind), p.id + ".json"); await fs.writeTextFile(f + ".tmp", JSON.stringify(p)); await fs.rename(f + ".tmp", f); }
const legacy = (kind: PresetKind): Preset[] => { const k = LEGACY[kind]; if (!k || lsGet("t2.presets.moved." + kind)) return []; const raw = lsGet(k); if (!raw) return []; try { return fromLegacy(kind, JSON.parse(raw)); } catch { return []; } };
// the list now (loads it the first time: at once in a browser, a moment later in the desktop app)
export function presetsOf<T = unknown>(kind: PresetKind): Preset<T>[] {
  const have = usePresets.getState().lists[kind]; if (have) return have as Preset<T>[];
  if (!isDesktop()) { let list = parsePresets(lsGet(LS(kind)) || "[]", kind); const old = legacy(kind); if (old.length) { list = [...list, ...old]; lsSet(LS(kind), JSON.stringify(list)); } lsSet("t2.presets.moved." + kind, "1"); set(kind, list); return list as Preset<T>[]; }
  if (!loading.has(kind)) { loading.add(kind); void (async () => {
    const fs = await import("@tauri-apps/plugin-fs"), { join } = await import("@tauri-apps/api/path"), d = await dirOf(kind), out: Preset[] = [];
    for (const e of await fs.readDir(d)) if (e.name?.endsWith(".json")) { try { out.push(...parsePresets(await fs.readTextFile(await join(d, e.name)), kind)); } catch { /* a broken file: skipped */ } }
    const old = legacy(kind); for (const p of old) await writeFile(p); lsSet("t2.presets.moved." + kind, "1");
    set(kind, [...out, ...old].sort((a, b) => a.created - b.created)); loading.delete(kind);
  })(); }
  return [];
}
export const usePresetList = <T = unknown>(kind: PresetKind): Preset<T>[] => { const l = usePresets((s) => s.lists[kind]); return (l ?? presetsOf(kind)) as Preset<T>[]; };
async function persist(kind: PresetKind, list: Preset[], changed: Preset | null, removed?: Preset) {
  set(kind, list);
  if (isDesktop()) { if (changed) await writeFile(changed); if (removed) { try { const { join } = await import("@tauri-apps/api/path"), fs = await import("@tauri-apps/plugin-fs"); await fs.remove(await join(await dirOf(kind), removed.id + ".json")); } catch { /* gone */ } } }
  else if (!lsSet(LS(kind), JSON.stringify(list))) throw new Error("This browser's storage is full - export your presets as files");
}
// save (the same name again = replaced, so "Save" twice does not make doubles)
export async function savePreset<T>(kind: PresetKind, name: string, data: T): Promise<Preset<T>> {
  const list = presetsOf(kind), old = list.find((p) => p.name === name.trim()), p = makePreset(kind, name, data, old?.id);
  await persist(kind, [...list.filter((q) => q.id !== p.id), p], p); return p;
}
export async function deletePreset(kind: PresetKind, id: string) { const list = presetsOf(kind), p = list.find((q) => q.id === id); if (p) await persist(kind, list.filter((q) => q.id !== id), null, p); }
export async function renamePreset(kind: PresetKind, id: string, name: string) { const list = presetsOf(kind), p = list.find((q) => q.id === id); if (!p || !name.trim()) return; const q = { ...p, name: name.trim() }; await persist(kind, list.map((x) => (x.id === id ? q : x)), q); }
export const exportPreset = (p: Preset) => saveText(fileNameOf(p), JSON.stringify(p, null, 1));
export const exportAll = (kind: PresetKind) => saveText(`my ${kind} presets.t2preset.json`, JSON.stringify({ presets: presetsOf(kind) }, null, 1));
// read preset files (one or more; a file may hold several): those of this kind join the list (new ids for ones already here)
export async function importPresets(kind: PresetKind): Promise<number> {
  const files = await openTexts(true); let list = presetsOf(kind), n = 0;
  for (const f of files) for (const p0 of parsePresets(f.text, kind)) { const p = list.some((q) => q.id === p0.id) ? { ...p0, id: presetId(kind) } : p0; list = [...list, p]; await persist(kind, list, p); n++; }
  return n;
}
