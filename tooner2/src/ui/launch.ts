// P3 🖼 Launch (Cartoon Animator's Layer Manager: "launch to external image editor"; the layer updates when the file is saved there).
// Desktop app: the layer's picture (what it shows) is written into the app's data folder (launch/) and opened in the picture app picked
// with a right-click on 🖼 (Photoshop, Krita, GIMP...) or else the system's default app for pictures; every save there is read back into
// the layer (same size = same box; another size = same pixel size round the same middle). No Update button, no import, no Esc.
// Browser: 🖼 downloads the picture and turns into ⟳ - edit it anywhere, then ⟳ picks the saved file.
import { create } from "zustand";
import type { Id, Scene, Texture } from "../core/types";
import { uid } from "../core/doc";
import { replaceLayerPicture } from "../core/layerMask";
import { fileTime, isDesktop, launchFile, pickApp, readBinary, saveBinary } from "../platform";
import { useApp } from "./store";

const S = () => useApp.getState();
const KEY = "t2.launchApp";
export function launchApp(): string | null { try { return localStorage.getItem(KEY) || null; } catch { return null; } }
function setLaunchApp(a: string | null) { try { if (a) localStorage.setItem(KEY, a); else localStorage.removeItem(KEY); } catch { /* private window */ } }
export const appName = (a = launchApp()) => (a ? a.split(/[\\/]/).pop()!.replace(/\.(exe|app)$/i, "") : "your default picture app");
// pending = a browser downloaded it and waits for the edited file; watching = the desktop app reads every save back
export const useLaunch = create<{ pending: Id[]; watching: Id[] }>(() => ({ pending: [], watching: [] }));
const L = () => useLaunch.getState(), setL = (p: Partial<{ pending: Id[]; watching: Id[] }>) => useLaunch.setState(p);

// the picture a layer shows: a picture shape (a picture character's Root, a Duplicate Layer / Add Image layer, a plain picture)
export function launchable(sc: Scene, id: Id | null | undefined): (Texture & { kind: "image" }) | null {
  const n = id ? sc.nodes[id] : undefined; if (!n || n.kind !== "shape" || n.fill?.type !== "texture" || n.geom.type !== "rect") return null;
  const t = sc.textures?.[n.fill.tex]; return t && t.kind === "image" ? t : null;
}
const safe = (s: string) => s.replace(/[^\w\- ]+/g, "_").trim().slice(0, 40) || "layer";
const extOf = (data: string) => (/^data:image\/jpe?g/.test(data) ? "jpg" : /^data:image\/webp/.test(data) ? "webp" : "png");
const mimeOf = (ext: string) => (ext === "jpg" ? "image/jpeg" : "image/" + ext);
const bytesOf = async (data: string) => new Uint8Array(await (await fetch(data)).arrayBuffer());
async function texFrom(blob: Blob, name: string): Promise<Texture & { kind: "image" }> {
  const data = await new Promise<string>((ok, bad) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => bad(r.error); r.readAsDataURL(blob); });
  const im = new Image(); im.src = data; await im.decode(); if (!im.naturalWidth) throw new Error("not a picture");
  return { id: uid("tx"), name, kind: "image", data, w: im.naturalWidth, h: im.naturalHeight };
}
// the edited picture into the layer (one undo step)
export function applyEdited(id: Id, tex: Texture & { kind: "image" }): boolean {
  const sc = S().doc.scene, n = sc.nodes[id]; if (!n || !launchable(sc, id)) return false;
  S().setScene(replaceLayerPicture(sc, id, tex), "Update picture (🖼 Launch)"); S().say(`🖼 ${n.name} updated from the saved picture (${tex.w}×${tex.h})`); return true;
}

// ---------------- desktop: open + read back every save ----------------
const timers = new Map<Id, number>();
function stopWatch(id: Id) { const t = timers.get(id); if (t !== undefined) clearInterval(t); timers.delete(id); setL({ watching: L().watching.filter((q) => q !== id) }); }
async function startWatch(id: Id, path: string, name: string, mime: string) {
  stopWatch(id); let last = await fileTime(path).catch(() => null), busy = false;
  const timer = window.setInterval(async () => {
    if (busy || !S().doc.scene.nodes[id]) return;      // another file tab: waits
    const t = await fileTime(path).catch(() => null); if (t === null || t === last) return; busy = true;
    try { await new Promise((r) => setTimeout(r, 250)); const tex = await texFrom(new Blob([new Uint8Array(await readBinary(path))], { type: mime }), name); last = t; applyEdited(id, tex); }
    catch { /* still being written: tried again next second */ } finally { busy = false; }
  }, 1000);
  timers.set(id, timer); setL({ watching: [...L().watching.filter((q) => q !== id), id] });
}

// 🖼: open the layer's picture in the picture app (desktop) / download it, then pick the edited file (browser)
export async function launchLayer(id: Id) {
  const sc = S().doc.scene, tex = launchable(sc, id), n = sc.nodes[id]; if (!tex || !n) { S().say("🖼 Launch works on a picture layer (PNG / JPG / WebP)"); return; }
  const ext = extOf(tex.data), name = `${safe(n.name)}_${id}.${ext}`;
  if (isDesktop()) {
    try { const path = await launchFile(name, await bytesOf(tex.data), launchApp()); await startWatch(id, path, n.name, mimeOf(ext)); S().say(`🖼 ${n.name} is open in ${appName()} - save it there and it updates here (right-click 🖼 = pick the picture app)`); }
    catch (e) { const msg = String(e); if (/not found/.test(msg)) setLaunchApp(null); S().say("🖼 Launch: " + msg + (/not found/.test(msg) ? " - back to your default picture app; click 🖼 again" : "")); }
    return;
  }
  if (L().pending.includes(id)) { await pickEdited(id); return; }
  await saveBinary(name, new Blob([await bytesOf(tex.data)], { type: mimeOf(ext) }), { name: "Picture", extensions: [ext] });
  setL({ pending: [...L().pending, id] }); S().say(`🖼 ${name} downloaded - edit it in any picture app, save, then click ⟳ to bring it back`);
}
// pick a saved picture for the layer (browser ⟳, or right-click 🖼 › Bring back an edited file)
export function pickEdited(id: Id): Promise<boolean> {
  return new Promise((done) => {
    const inp = document.createElement("input"); inp.type = "file"; inp.accept = "image/png,image/jpeg,image/webp"; inp.className = "lm-launchfile"; inp.style.display = "none"; document.body.appendChild(inp);
    inp.onchange = async () => { const f = inp.files?.[0]; inp.remove(); if (!f) return done(false);
      try { const ok = applyEdited(id, await texFrom(f, S().doc.scene.nodes[id]?.name ?? f.name)); if (ok) setL({ pending: L().pending.filter((q) => q !== id) }); done(ok); } catch { S().say("🖼 That file is not a picture"); done(false); } };
    inp.click();
  });
}
// right-click 🖼: which picture app Launch opens
export async function chooseApp() { const a = await pickApp(); if (a) { setLaunchApp(a); S().say(`🖼 Launch opens pictures in ${appName(a)} now`); } }
export function useDefaultApp() { setLaunchApp(null); S().say("🖼 Launch opens pictures in your default picture app"); }
