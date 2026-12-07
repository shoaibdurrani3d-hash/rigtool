// K1: where My characters are kept. Desktop app: one file per character in the app's own data folder (<app data>/characters/
// <id>.t2char.json + index.json with the names and pictures) - it survives reinstalling the app. Browser: localStorage. Export JSON =
// a copy anywhere (backup); Import reads one back.
import { create } from "zustand";
import { isDesktop, openText, saveText } from "../platform";
import { charEntry, parseSavedChar, type CharEntry, type SavedChar } from "../core/myChars";

export const useMyChars = create<{ list: CharEntry[]; loaded: boolean }>(() => ({ list: [], loaded: false }));
const IDX = "t2.myChars", ONE = (id: string) => "t2.myChar." + id;
const ls = { get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k: string, v: string) => { localStorage.setItem(k, v); }, del: (k: string) => { try { localStorage.removeItem(k); } catch { /* */ } } };
let dirP: Promise<string> | null = null;
async function dir(): Promise<string> {
  dirP ??= (async () => { const { appDataDir, join } = await import("@tauri-apps/api/path"), fs = await import("@tauri-apps/plugin-fs"), d = await join(await appDataDir(), "characters"); if (!(await fs.exists(d))) await fs.mkdir(d, { recursive: true }); return d; })();
  return dirP;
}
const fileOf = async (id: string) => { const { join } = await import("@tauri-apps/api/path"); return join(await dir(), id + ".t2char.json"); };
async function writeFile(path: string, text: string) { const fs = await import("@tauri-apps/plugin-fs"); await fs.writeTextFile(path + ".tmp", text); await fs.rename(path + ".tmp", path); }
async function writeIndex(list: CharEntry[]) {
  useMyChars.setState({ list });
  if (isDesktop()) { const { join } = await import("@tauri-apps/api/path"); await writeFile(await join(await dir(), "index.json"), JSON.stringify(list)); }
  else ls.set(IDX, JSON.stringify(list));
}
export async function loadMyChars(): Promise<CharEntry[]> {
  let list: CharEntry[] = [];
  try {
    if (isDesktop()) { const { join } = await import("@tauri-apps/api/path"), fs = await import("@tauri-apps/plugin-fs"), p = await join(await dir(), "index.json"); if (await fs.exists(p)) list = JSON.parse(await fs.readTextFile(p)) as CharEntry[]; }
    else list = JSON.parse(ls.get(IDX) || "[]") as CharEntry[];
  } catch { list = []; }
  useMyChars.setState({ list, loaded: true }); return list;
}
export async function readMyChar(id: string): Promise<SavedChar | null> {
  try { if (isDesktop()) { const fs = await import("@tauri-apps/plugin-fs"); return parseSavedChar(await fs.readTextFile(await fileOf(id))); } return parseSavedChar(ls.get(ONE(id)) || ""); } catch { return null; }
}
// save (a new one or the same id again = replaced); newest first
export async function saveMyChar(c: SavedChar): Promise<void> {
  if (!useMyChars.getState().loaded) await loadMyChars();
  const text = JSON.stringify(c);
  if (isDesktop()) await writeFile(await fileOf(c.id), text);
  else try { ls.set(ONE(c.id), text); } catch { throw new Error("This computer's browser storage is full - export the character as JSON instead"); }
  await writeIndex([charEntry(c), ...useMyChars.getState().list.filter((q) => q.id !== c.id)]);
}
export async function deleteMyChar(id: string): Promise<void> {
  if (isDesktop()) { try { const fs = await import("@tauri-apps/plugin-fs"); await fs.remove(await fileOf(id)); } catch { /* already gone */ } } else ls.del(ONE(id));
  await writeIndex(useMyChars.getState().list.filter((q) => q.id !== id));
}
export async function renameMyChar(id: string, name: string): Promise<void> { const c = await readMyChar(id); if (c && name.trim()) await saveMyChar({ ...c, name: name.trim() }); }
export async function exportMyChar(id: string): Promise<string | null> { const c = await readMyChar(id); return c ? saveText(c.name.replace(/[^\w\- ]+/g, "_") + ".t2char.json", JSON.stringify(c, null, 1)) : null; }
// a .t2char.json from anywhere -> My characters (a new id when that one is here already, so nothing is overwritten)
export async function importMyChar(): Promise<SavedChar | null> {
  const f = await openText(); if (!f) return null; const c = parseSavedChar(f.text); if (!c) throw new Error(`"${f.name}" is not a saved Tooner character`);
  const c2 = useMyChars.getState().list.some((q) => q.id === c.id) ? { ...c, id: c.id + "_" + Date.now().toString(36) } : c; await saveMyChar(c2); return c2;
}
