// The 🎭 Dexter builder running out of sight: Character › Create › Ready-made (and the pictures in the guides) ask it for one of its ready
// people, so a ready character is exactly what the builder makes. The builder loads the first time it is needed and goes away when unused.
import type { DexData } from "../core/dexter/toRig";
interface BuilderWin extends Window { __tn?: { make(i: number): DexData } }

let page: Promise<HTMLIFrameElement> | null = null, timer = 0;
function open(): Promise<HTMLIFrameElement> {
  page ??= import("../../docs/prototypes/dexter/character-builder.html?raw").then((m) => new Promise<HTMLIFrameElement>((ok, no) => {
    const f = document.createElement("iframe"); f.title = "Dexter builder"; f.tabIndex = -1; f.setAttribute("aria-hidden", "true"); f.style.cssText = "position:fixed;left:-3000px;top:0;width:900px;height:700px;border:0;visibility:hidden";
    f.onload = () => ((f.contentWindow as BuilderWin | null)?.__tn ? ok(f) : no(new Error("The builder did not start"))); f.srcdoc = m.default; document.body.append(f);
  })).catch((e) => { page = null; throw e; });
  return page;
}
const made = new Map<number, DexData>();
/** the ready person number i (the order of data/dexReady.json), as the builder hands it over */
export async function makeReady(i: number): Promise<DexData> {
  const old = made.get(i); if (old) return structuredClone(old);
  const f = await open(); window.clearTimeout(timer); timer = window.setTimeout(() => { const p = page; page = null; void p?.then((q) => q.remove()); }, 60000);
  await new Promise((r) => setTimeout(r, 0)); const D = structuredClone((f.contentWindow as BuilderWin).__tn!.make(i)); made.set(i, D); return structuredClone(D);
}
