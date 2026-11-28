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
