// The work comes back after a crash, a power cut or a killed app. While a file has unsaved changes a copy of it is kept (IndexedDB: the same
// in the desktop app and a browser), at most every 15 seconds and never in the middle of a drag or while playing. It goes away when
// the files are saved, or when the app is closed the normal way. The next start offers what is left over (Restore / Throw away; Esc = ask
// again next time). Each open window holds a lock with its own name, so a second window never takes the first one's copy for a crash.
import { fromJSON, toJSON } from "../core/serialize";
import type { Doc } from "../core/types";
import { askUser, fitFrame } from "./actions";
import { useApp, type Tab } from "./store";

export interface Kept { id: string; at: number; build: string; files: { doc: Doc; fileName: string | null }[] }
export const EVERY = 15000;
/** the copies nobody has open, newest first */
export const leftOver = (all: Kept[], held: string[], me: string) => all.filter((k) => k.id !== me && !held.includes(k.id) && k.files?.length).sort((a, b) => b.at - a.at);
export function whenAgo(ms: number): string { const m = Math.round(ms / 60000); return m < 1 ? "less than a minute ago" : m < 60 ? `${m} minute${m === 1 ? "" : "s"} ago` : m < 1440 ? `${Math.round(m / 60)} hour${Math.round(m / 60) === 1 ? "" : "s"} ago` : `${Math.round(m / 1440)} day${Math.round(m / 1440) === 1 ? "" : "s"} ago`; }
/** the unsaved files of the open tabs */
export const unsaved = (tabs: Pick<Tab, "doc" | "dirty" | "fileName">[]): Kept["files"] => tabs.filter((t) => t.dirty && Object.keys(t.doc.scene.nodes).length > 0).map((t) => ({ doc: t.doc, fileName: t.fileName }));

const ME = "t2-open-" + Math.random().toString(36).slice(2, 10), S = () => useApp.getState();
let dbP: Promise<IDBDatabase> | null = null;
const db = () => (dbP ??= new Promise<IDBDatabase>((ok, bad) => { const r = indexedDB.open("t2-recover", 1); r.onupgradeneeded = () => r.result.createObjectStore("work", { keyPath: "id" }); r.onsuccess = () => ok(r.result); r.onerror = () => bad(r.error); }));
const run = async <T,>(mode: IDBTransactionMode, f: (o: IDBObjectStore) => IDBRequest<T>): Promise<T> => { const o = (await db()).transaction("work", mode).objectStore("work"); return new Promise((ok, bad) => { const r = f(o); r.onsuccess = () => ok(r.result); r.onerror = () => bad(r.error); }); };

let kept = false, last: Doc[] = [], down = false, busy = false;
/** keep a copy now (when something changed since the last one); nothing unsaved = no copy */
export async function keepWork(): Promise<void> {
  if (busy) return; const files = unsaved(S().snapTabs());
  if (!files.length) { if (kept) { kept = false; last = []; await dropWork(); } return; }
  if (kept && files.length === last.length && files.every((f, i) => f.doc === last[i])) return;
  busy = true;
  try { const rec: Kept = { id: ME, at: Date.now(), build: __T2_BUILD__, files };
    await run("readwrite", (o) => o.put(rec)).catch(() => run("readwrite", (o) => o.put(JSON.parse(JSON.stringify(rec)))));      // (something in the scene that cannot be copied as it is: as plain data)
    kept = true; last = files.map((f) => f.doc); } catch { /* no storage, or the disk is full: the app goes on */ } finally { busy = false; }
}
export async function dropWork(id = ME): Promise<void> { try { await run("readwrite", (o) => o.delete(id)); } catch { /* nothing kept */ } }

async function offer() {
  let all: Kept[] = [], held: string[] = [];
  try { all = await run("readonly", (o) => o.getAll() as IDBRequest<Kept[]>); held = ((await navigator.locks?.query())?.held ?? []).map((q) => q.name ?? ""); } catch { return; }
  for (const k of leftOver(all, held, ME)) {
    const names = k.files.map((f) => `"${f.doc.meta.name || "Untitled"}"`).join(", "), a = await askUser("Get your unsaved work back?", `Tooner closed before ${names} ${k.files.length > 1 ? "were" : "was"} saved (${whenAgo(Date.now() - k.at)}).`, ["Restore", "Throw away"]);
    if (a === "Restore") {
      for (const f of k.files) try {
        const { doc } = fromJSON(toJSON(f.doc)), s = S(), empty = !s.dirty && !s.fileName && !s.doc.scene.root.length;
        if (empty) s.loadDoc(doc, f.fileName); else s.newTab(doc, f.fileName); useApp.setState({ dirty: true });
      } catch (e) { S().say("Could not restore " + f.doc.meta.name + ": " + (e as Error).message); }
      requestAnimationFrame(fitFrame); await keepWork(); await dropWork(k.id); S().say("Your work is back. Save it with Ctrl+S");
    } else if (a === "Throw away") await dropWork(k.id);
  }
}
let on = false;
export function installRecover(): void {
  if (on || typeof indexedDB === "undefined") return; on = true;
  void navigator.locks?.request(ME, () => new Promise(() => undefined));      // held until this window is gone
  window.addEventListener("pointerdown", () => { down = true; }, true); for (const e of ["pointerup", "pointercancel", "blur"]) window.addEventListener(e, () => { down = false; }, true);
  const idle = (f: () => void) => ("requestIdleCallback" in window ? window.requestIdleCallback(f, { timeout: 4000 }) : setTimeout(f, 50));
  window.setInterval(() => { if (!down && !S().playing) idle(() => { if (!down) void keepWork(); }); }, EVERY);
  void offer();
}
