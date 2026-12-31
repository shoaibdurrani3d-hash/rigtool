// Files: in the desktop app (Tauri) native dialogs + a crash-safe write (temp file, then rename); in a browser, the File System Access API or a download.
// The Tauri plugins are imported only inside the desktop app, so the browser build never loads them.
export const isDesktop = () => typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
const FILTERS = [{ name: "Tooner 2 scene", extensions: ["t2.json", "json"] }];

export async function saveText(suggested: string, text: string, existing?: string | null): Promise<string | null> {
  if (isDesktop()) {
    const { save } = await import("@tauri-apps/plugin-dialog");
    const fs = await import("@tauri-apps/plugin-fs");
    const path = existing || (await save({ defaultPath: suggested, filters: FILTERS }));
    if (!path) return null;
    const tmp = path + ".tmp";
    await fs.writeTextFile(tmp, text);
    await fs.rename(tmp, path);
    return path;
  }
  const w = window as unknown as { showSaveFilePicker?: (o: unknown) => Promise<{ name: string; createWritable: () => Promise<{ write: (t: string) => Promise<void>; close: () => Promise<void> }> }> };
  if (w.showSaveFilePicker && !(window as unknown as { __t2NoPicker?: boolean }).__t2NoPicker) {
    try {
      const h = await w.showSaveFilePicker({ suggestedName: suggested, types: [{ description: "Tooner 2 scene", accept: { "application/json": [".json"] } }] });
      const s = await h.createWritable(); await s.write(text); await s.close();
      return h.name;
    } catch (e) { if ((e as Error).name === "AbortError") return null; }
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  a.download = suggested;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  return suggested;
}

export async function openText(): Promise<{ name: string; text: string } | null> { return (await openTexts(false))[0] ?? null; }
// one or more scene files (each opens in its own tab)
export async function openTexts(multiple = true): Promise<{ name: string; text: string }[]> {
  if (isDesktop()) {
    const { open } = await import("@tauri-apps/plugin-dialog");
    const fs = await import("@tauri-apps/plugin-fs");
    const got = await open({ multiple, filters: FILTERS });
    if (!got) return [];
    const paths = Array.isArray(got) ? got : [got];
    return Promise.all(paths.map(async (path) => ({ name: path, text: await fs.readTextFile(path) })));
  }
  return new Promise((res) => {
    const inp = document.createElement("input");
    inp.type = "file"; inp.accept = ".json,application/json"; inp.multiple = multiple; inp.className = "t2-open-input"; inp.style.display = "none";
    inp.onchange = async () => { const fl = [...(inp.files ?? [])]; inp.remove(); res(await Promise.all(fl.map(async (f) => ({ name: f.name, text: await f.text() })))); };
    document.body.appendChild(inp);
    inp.click();
  });
}
// the desktop window's close button: ask first (handler returns true = close now)
export async function onWindowClose(ask: () => Promise<boolean>): Promise<void> {
  if (!isDesktop()) return;
  const { getCurrentWindow } = await import("@tauri-apps/api/window");
  const w = getCurrentWindow();
  await w.onCloseRequested(async (e) => { e.preventDefault(); if (await ask()) await w.destroy(); });
}

// export files (A6): a video / zip saved through the native dialog in the desktop app, a download in a browser
export async function saveBinary(suggested: string, blob: Blob, filter: { name: string; extensions: string[] }): Promise<string | null> {
  if (isDesktop()) {
    const { save } = await import("@tauri-apps/plugin-dialog");
    const fs = await import("@tauri-apps/plugin-fs");
    const path = await save({ defaultPath: suggested, filters: [filter] });
    if (!path) return null;
    await fs.writeFile(path, new Uint8Array(await blob.arrayBuffer()));
    return path;
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = suggested; a.className = "t2-download";
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  return suggested;
}
// a PNG sequence: the desktop app writes the files into a folder you pick; a browser downloads them as one .zip
export async function saveFrames(base: string, files: { name: string; data: Uint8Array }[]): Promise<string | null> {
  if (isDesktop()) {
    const { open } = await import("@tauri-apps/plugin-dialog");
    const fs = await import("@tauri-apps/plugin-fs");
    const dir = await open({ directory: true, title: "Folder for the PNG frames" });
    if (!dir || Array.isArray(dir)) return null;
    const sep = dir.includes("\\") ? "\\" : "/";
    for (const f of files) await fs.writeFile(dir + sep + f.name, f.data);
    return dir;
  }
  const { zip } = await import("../core/zip");
  return saveBinary(base + "_frames.zip", zip(files), { name: "ZIP", extensions: ["zip"] });
}
// P3 Launch (Layer Manager 🖼): the desktop app writes the layer's picture into its data folder (launch/), opens it in the chosen picture
// app (or the system's default one) and reads it back each time it is saved there (its file time changes)
export async function launchFile(name: string, data: Uint8Array, app: string | null): Promise<string> {
  const fs = await import("@tauri-apps/plugin-fs"), P = await import("@tauri-apps/api/path"), { invoke } = await import("@tauri-apps/api/core");
  const dir = await P.join(await P.appLocalDataDir(), "launch"); await fs.mkdir(dir, { recursive: true }).catch(() => {});
  const path = await P.join(dir, name); await fs.writeFile(path, data);
  await invoke("open_in_app", { path, app }); return path;
}
export async function fileTime(path: string): Promise<number | null> { const { invoke } = await import("@tauri-apps/api/core"); return (await invoke<number | null>("file_mtime", { path })) ?? null; }
export async function readBinary(path: string): Promise<Uint8Array> { const fs = await import("@tauri-apps/plugin-fs"); return fs.readFile(path); }
// the picture app Launch opens pictures with (Windows .exe, macOS .app); null = cancelled
export async function pickApp(): Promise<string | null> {
  const { open } = await import("@tauri-apps/plugin-dialog");
  const r = await open({ title: "Picture editor for 🖼 Launch (Photoshop, Krita, GIMP, Paint.NET...)", multiple: false, directory: false, filters: [{ name: "Programs", extensions: ["exe", "app"] }, { name: "All files", extensions: ["*"] }] });
  return typeof r === "string" ? r : null;
}
// F9 Text to Speech with the system's voices (desktop app on Windows: System.Speech; see src-tauri tts_*): the installed voices, and a text
// said into a WAV (read back and the temp file deleted). Elsewhere: no voices (the Built-in ones are used).
export interface SysVoice { name: string; gender: string; culture: string }
export async function ttsVoices(): Promise<SysVoice[]> {
  if (!isDesktop()) return [];
  try { const { invoke } = await import("@tauri-apps/api/core"); return (await invoke<string[]>("tts_voices")).map((l) => { const [name, gender = "", culture = ""] = l.split("|"); return { name, gender, culture }; }); } catch { return []; }
}
export async function ttsSpeak(text: string, voice: string, rate: number, volume: number): Promise<Uint8Array> {
  const { invoke } = await import("@tauri-apps/api/core"), fs = await import("@tauri-apps/plugin-fs");
  const path = await invoke<string>("tts_speak", { text, voice, rate: Math.round(rate), volume: Math.round(volume) });
  try { return await fs.readFile(path); } finally { await fs.remove(path).catch(() => {}); }
}

// the mouse goes to a point of the window (Motion Pilot: the cursor starts on the object's pivot, as in Cartoon Animator). A browser cannot
// do that: false, and the caller brings the object to the cursor softly
export async function warpCursor(x: number, y: number): Promise<boolean> {
  if (!isDesktop()) return false;
  try { const { getCurrentWindow, LogicalPosition } = await import("@tauri-apps/api/window"); await getCurrentWindow().setCursorPosition(new LogicalPosition(x, y)); return true; } catch { return false; }
}
