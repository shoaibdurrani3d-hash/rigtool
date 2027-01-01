// P3 step 4 (approved mockup p3_mock "Springs by drag & drop"): drag things between the editor windows and the canvas - a spring preset
// onto a bone, a bone (canvas / Layer Manager row) onto a spring group, a template / sample from the Spring Library onto the canvas or onto
// a drawing. Pointer drags, not the browser's drag and drop (the desktop app's webview handles that differently per system): a ghost
// follows the pointer and says what a drop there would do; an element marked data-drop lights up under it; letting go asks the handlers.
import { useApp } from "./store";
import { clientToWorld } from "./viewPos";

export type DragLoad = { kind: "pprof"; id: string } | { kind: "preset"; id: string } | { kind: "bone"; target: string; bone: string } | { kind: "lib"; item: string } | { kind: "fclip"; ref: string } | { kind: "m3"; ref: string };      // m3 = a 3D motion of Pose › Animation 3D (3D-1)      // fclip = a 📚 Facial Clip Library item (F8)
export interface DropAt { x: number; y: number; el: Element | null; canvas: boolean; wx: number; wy: number; zoom: number; alt?: boolean }      // alt = the Alt key is down (Cartoon Animator: Alt + drag a motion = it takes the place of the clip)
interface Handler { hover?: (d: DragLoad, a: DropAt) => string | null; drop: (d: DragLoad, a: DropAt) => boolean }
const HANDLERS: Handler[] = [];
export function onDragDrop(h: Handler) { HANDLERS.push(h); }

// where a point is: the element under it, and whether that is the canvas (then its world position)
export function dropAt(x: number, y: number): DropAt {
  const el = document.elementFromPoint(x, y), vp = document.querySelector(".t2-viewport"), v = useApp.getState().view;
  const canvas = !!(el && vp && vp.contains(el)), [wx, wy] = clientToWorld(x, y);
  return { x, y, el, canvas, wx, wy, zoom: v.zoom };
}
let now: DragLoad | null = null;
export const dragging = () => now;
// where the last press was (a canvas tool starts a drag from its own pointer-down, which has world coordinates only)
let last = { x: 0, y: 0 };
if (typeof window !== "undefined") window.addEventListener("pointerdown", (e) => { last = { x: e.clientX, y: e.clientY }; }, true);

// start watching a press: past 6 px it becomes a drag (a plain click stays a click)
export function dragStart(e: { clientX: number; clientY: number; button?: number } | null, d: DragLoad, label: string, icon = "") {
  if (e && e.button) return; const x0 = e ? e.clientX : last.x, y0 = e ? e.clientY : last.y; let ghost: HTMLDivElement | null = null, hot: Element | null = null;
  const move = (ev: PointerEvent) => {
    if (!ghost) { if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return; ghost = document.createElement("div"); ghost.className = "t2-dragghost"; document.body.appendChild(ghost); document.body.classList.add("t2-dragging"); now = d; }
    const a = { ...dropAt(ev.clientX, ev.clientY), alt: ev.altKey }; let say: string | null = null; for (const h of HANDLERS) { say = h.hover?.(d, a) ?? null; if (say) break; }
    const zone = a.el?.closest("[data-drop]") ?? null; if (zone !== hot) { hot?.classList.remove("drop-hot"); zone?.classList.add("drop-hot"); hot = zone; }
    ghost.innerHTML = ""; const i = document.createElement("span"); i.className = "dg-ico"; i.innerHTML = icon; const b = document.createElement("b"); b.textContent = label; ghost.append(i, b);
    if (say) { const s = document.createElement("small"); s.textContent = say; ghost.append(s); } ghost.classList.toggle("no", !say);
    ghost.style.transform = `translate(${ev.clientX + 14}px, ${ev.clientY + 12}px)`;
  };
  const up = (ev: PointerEvent) => {
    window.removeEventListener("pointermove", move, true); window.removeEventListener("pointerup", up, true); window.removeEventListener("pointercancel", up, true);
    if (!ghost) return; ghost.remove(); document.body.classList.remove("t2-dragging"); hot?.classList.remove("drop-hot"); now = null;
    const stop = (c: Event) => { c.stopPropagation(); c.preventDefault(); }; window.addEventListener("click", stop, true); setTimeout(() => window.removeEventListener("click", stop, true), 0);      // the click that follows a drag is not a click
    if (ev.type === "pointercancel") return; const a = { ...dropAt(ev.clientX, ev.clientY), alt: ev.altKey }; for (const h of HANDLERS) if (h.drop(d, a)) return;
  };
  window.addEventListener("pointermove", move, true); window.addEventListener("pointerup", up, true); window.addEventListener("pointercancel", up, true);
}
