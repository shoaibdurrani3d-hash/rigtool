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

export async function openText(): Promise<{ name: string; text: string } | null> {
  if (isDesktop()) {
    const { open } = await import("@tauri-apps/plugin-dialog");
    const fs = await import("@tauri-apps/plugin-fs");
    const path = await open({ multiple: false, filters: FILTERS });
    if (!path || Array.isArray(path)) return null;
    return { name: path, text: await fs.readTextFile(path) };
  }
  return new Promise((res) => {
    const inp = document.createElement("input");
    inp.type = "file"; inp.accept = ".json,application/json"; inp.className = "t2-open-input"; inp.style.display = "none";
    inp.onchange = async () => { const f = inp.files?.[0]; inp.remove(); res(f ? { name: f.name, text: await f.text() } : null); };
    document.body.appendChild(inp);
    inp.click();
  });
}
