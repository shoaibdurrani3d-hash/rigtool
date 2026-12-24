// 🧩 My parts (core/composer.ts): drawn parts saved from any character. Desktop app: one file per part in the app's own data folder
// (<app data>/characters/part_<id>.t2part.json + parts.json with the names and pictures); browser: localStorage. Export / Import = a file.
import { create } from "zustand";
import { isDesktop, openText, saveText } from "../platform";
import { parsePart, type PartSlot, type SavedPart } from "../core/composer";

export interface PartEntry { id: string; name: string; slot: PartSlot; tab?: string; created: number; thumb: string }
export const useMyParts = create<{ list: PartEntry[]; loaded: boolean }>(() => ({ list: [], loaded: false }));
const IDX = "t2.myParts", ONE = (id: string) => "t2.myPart." + id;
const entry = (p: SavedPart): PartEntry => ({ id: p.id, name: p.name, slot: p.slot, tab: p.tab, created: p.created, thumb: p.thumb });
async function file(name: string): Promise<string> { const { appDataDir, join } = await import("@tauri-apps/api/path"), fs = await import("@tauri-apps/plugin-fs"), d = await join(await appDataDir(), "characters"); if (!(await fs.exists(d))) await fs.mkdir(d, { recursive: true }); return join(d, name); }
const fileOf = (id: string) => file(`part_${id.replace(/[^\w-]/g, "_")}.t2part.json`);
async function write(path: string, text: string) { const fs = await import("@tauri-apps/plugin-fs"); await fs.writeTextFile(path + ".tmp", text); await fs.rename(path + ".tmp", path); }
async function writeIndex(list: PartEntry[]) { if (isDesktop()) await write(await file("parts.json"), JSON.stringify(list)); else localStorage.setItem(IDX, JSON.stringify(list)); useMyParts.setState({ list }); }
export async function loadMyParts(): Promise<void> {
  let list: PartEntry[] = [];
  try { if (isDesktop()) { const fs = await import("@tauri-apps/plugin-fs"), p = await file("parts.json"); if (await fs.exists(p)) list = JSON.parse(await fs.readTextFile(p)) as PartEntry[]; } else list = JSON.parse(localStorage.getItem(IDX) || "[]") as PartEntry[]; } catch { list = []; }
  useMyParts.setState({ list, loaded: true });
}
export async function readMyPart(id: string): Promise<SavedPart | null> { try { if (isDesktop()) { const fs = await import("@tauri-apps/plugin-fs"); return parsePart(await fs.readTextFile(await fileOf(id))); } return parsePart(localStorage.getItem(ONE(id)) || ""); } catch { return null; } }
export async function saveMyPart(p: SavedPart): Promise<void> {
  if (!useMyParts.getState().loaded) await loadMyParts();
  const list = [entry(p), ...useMyParts.getState().list.filter((q) => q.id !== p.id)];
  if (isDesktop()) { await write(await fileOf(p.id), JSON.stringify(p)); await writeIndex(list); return; }
  try { localStorage.setItem(ONE(p.id), JSON.stringify(p)); await writeIndex(list); } catch { localStorage.removeItem(ONE(p.id)); throw new Error("This computer's browser storage is full - delete a part first"); }
}
export async function deleteMyPart(id: string): Promise<void> {
  if (isDesktop()) { try { const fs = await import("@tauri-apps/plugin-fs"); await fs.remove(await fileOf(id)); } catch { /* already gone */ } } else localStorage.removeItem(ONE(id));
  await writeIndex(useMyParts.getState().list.filter((q) => q.id !== id));
}
export async function exportMyPart(id: string): Promise<string | null> { const p = await readMyPart(id); return p ? saveText(p.name.replace(/[^\w\- ]+/g, "_") + ".t2part.json", JSON.stringify(p)) : null; }
export async function importMyPart(): Promise<SavedPart | null> {
  const f = await openText(); if (!f) return null; const p = parsePart(f.text); if (!p) throw new Error(`"${f.name}" is not a saved Tooner part`);
  const q = useMyParts.getState().list.some((x) => x.id === p.id) ? { ...p, id: p.id + "_" + Date.now().toString(36) } : p; await saveMyPart(q); return q;
}
