// 📚 Spring Library (P3 step 4, approved mockup p3_mock item 4; Cartoon Animator's Content Manager › Props › _Spring): the 14 spring
// templates and 14 samples. Drag one onto the canvas = a spring object right there; onto your drawing = your drawing on that structure
// (the rig fitted to it, the template's own picture hidden, the drawing stays where it is). Click = add it in the middle. The Spring
// Editor opens on what was added, ready for Preview.
import { useState } from "react";
import type { GroupNode, Id, Scene, SceneNode } from "../core/types";
import { affInv, affMul, worldAff, type Aff } from "../core/geom";
import { targetBox } from "../core/deform";
import { isBoneChar, springGroups } from "../core/freeBones";
import { SPRING_TEMPLATES, addSpringTemplate, templateSvg, type SpringTemplate } from "../core/springTemplates";
import { SPRING_SAMPLES, addSpringSample, rigBox, sampleSvg, type SpringSample } from "../core/springSamples";
import { rootOf } from "../core/anim";
import { hitTest } from "./hit";
import { useApp } from "./store";
import { GuideButton } from "./guideView";
import { fbMod, useBoneEd } from "./boneEditor";
import { springOps, useSpringEd } from "./springEditor";
import { dragStart, onDragDrop, type DropAt } from "./dragDrop";
import { wm } from "./editorWindows";

const S = () => useApp.getState();
type Item = { t: SpringTemplate; smp?: SpringSample };
const itemOf = (key: string): Item | null => { const [k, id] = key.split(":"); if (k === "tpl") { const t = SPRING_TEMPLATES.find((q) => q.id === id); return t ? { t } : null; } const s = SPRING_SAMPLES.find((q) => q.id === id); return s ? { t: s, smp: s } : null; };
const short = (t: SpringTemplate) => t.name.replace(/^\d+_/, "");
// what was added: selected, the Spring Editor on it (its first group picked)
function added(s: Scene, id: Id, label: string) {
  S().setScene(s, label); S().select([id]); useBoneEd.getState().set({ sel: null });
  const m = fbMod(s, id); useSpringEd.getState().set({ gsel: m ? springGroups(m.p)[0]?.id ?? null : null }); wm.open("spring");
}
// an item at a point (world): the rig's middle there
export function placeItem(key: string, wx: number, wy: number, size = 1.5) {
  const it = itemOf(key); if (!it) return; const B = rigBox(it.t), x = wx - size * (B.x0 + B.x1) / 2, y = wy - size * (B.y0 + B.y1) / 2, sc = S().doc.scene;
  const r = it.smp ? addSpringSample(sc, it.smp, x, y, size) : addSpringTemplate(sc, it.t, x, y, size);
  added(r.scene, r.id, (it.smp ? "Spring sample " : "Spring template ") + short(it.t));
}
const tOfAff = (m: Aff) => { const sx = Math.hypot(m[0], m[1]) || 1e-9; return { x: m[4], y: m[5], rot: (Math.atan2(m[1], m[0]) * 180) / Math.PI, sx, sy: (m[0] * m[3] - m[1] * m[2]) / sx }; };
// a drawing that can take a rig: the top object under the point, not locked, without bones of its own, not a template / Null / character
function artAt(sc: Scene, a: DropAt): Id | null {
  const hit = hitTest(sc, a.wx, a.wy, 4 / a.zoom); if (!hit) return null; const id = rootOf(sc, hit), n = sc.nodes[id]; if (!n || n.locked) return null;
  const ex = n.extra as { springTemplate?: unknown; null?: unknown } | undefined;
  return ex?.springTemplate || ex?.null || isBoneChar(n) || fbMod(sc, id) ? null : id;
}
// your drawing on the item's structure: the rig fitted to the drawing's own box (turned / scaled with it), the drawing moved into it
// without moving on the page
export function rigOnArt(key: string, art: Id) {
  const it = itemOf(key), sc = S().doc.scene, n = sc.nodes[art]; if (!it || !n) return;
  const B = targetBox(sc, art), W = worldAff(sc, n, false), R = rigBox(it.t);
  const ks = [R.x1 - R.x0 > 20 ? (B.x1 - B.x0) / (R.x1 - R.x0) : Infinity, R.y1 - R.y0 > 20 ? (B.y1 - B.y0) / (R.y1 - R.y0) : Infinity];
  let k = Math.min(...ks); if (!isFinite(k)) k = 1; k = Math.max(0.01, Math.min(100, k));
  const Wg = affMul(W, [k, 0, 0, k, (B.x0 + B.x1) / 2 - k * (R.x0 + R.x1) / 2, (B.y0 + B.y1) / 2 - k * (R.y0 + R.y1) / 2]);      // the rig in the drawing's frame
  const at = sc.root.indexOf(art), r = addSpringTemplate(sc, it.smp ? { ...it.t, id: "smp_" + it.t.id } : it.t, 0, 0, 1), s = r.scene, g = s.nodes[r.id] as GroupNode, nodes = { ...s.nodes };
  for (const c of g.children) if ((nodes[c]?.extra as { springSprite?: boolean } | undefined)?.springSprite) nodes[c] = { ...nodes[c], visible: false };      // the template's own picture hidden
  const op = n.parent; if (op && nodes[op]?.kind === "group") nodes[op] = { ...(nodes[op] as GroupNode), children: (nodes[op] as GroupNode).children.filter((c) => c !== art) };
  nodes[art] = { ...n, parent: r.id, t: { ...n.t, ...tOfAff(affMul(affInv(Wg), W)) } } as SceneNode;
  nodes[r.id] = { ...g, t: { ...g.t, ...tOfAff(Wg) }, name: `${n.name} · ${short(it.t)}`, children: [...g.children, art], ...(it.smp ? { extra: { ...(g.extra ?? {}), springSample: it.smp.id } } : {}) };
  const root = s.root.filter((id) => id !== art && id !== r.id); root.splice(at < 0 ? root.length : Math.min(at, root.length), 0, r.id);
  added({ ...s, nodes, root }, r.id, `${n.name} on the ${short(it.t)} spring rig`);
}
onDragDrop({
  hover(d, a) { if (d.kind !== "lib" || !a.canvas) return null; const art = artAt(S().doc.scene, a); return art ? `→ ${S().doc.scene.nodes[art].name} on this spring structure` : "→ a new spring object here"; },
  drop(d, a) { if (d.kind !== "lib" || !a.canvas) return false; if (useSpringEd.getState().preview) return true; const art = artAt(S().doc.scene, a); if (art) rigOnArt(d.item, art); else placeItem(d.item, a.wx, a.wy); return true; },
});
// a click: in the middle of the frame (a few apart)
function addMid(key: string) { const sc = S().doc.scene, n = Object.values(sc.nodes).filter((q) => (q.extra as { springTemplate?: string } | undefined)?.springTemplate).length; placeItem(key, sc.frame.w / 2 + ((n % 4) - 1.5) * 380, sc.frame.h / 2 + (Math.floor(n / 4) % 2) * 300 - 80); }

const TAB_KEY = "t2.slibTab";
export function SpringLibraryPanel() {
  const [tab, setTab0] = useState<string>(() => { try { return localStorage.getItem(TAB_KEY) || "tpl"; } catch { return "tpl"; } });
  const setTab = (v: string) => { setTab0(v); try { localStorage.setItem(TAB_KEY, v); } catch { /* no storage */ } };
  const sel = useApp((s) => s.selection), preview = useSpringEd((s) => s.preview);
  const cell = (key: string, name: string, svg: string, title: string, attr: Record<string, string>) => <button key={key} {...attr} disabled={preview} title={title + "\nDrag onto the canvas = a spring object there; onto your drawing = your drawing on this structure. Click = add it in the middle."}
    onPointerDown={(e) => dragStart(e, { kind: "lib", item: key }, name, svg)} onClick={() => key.startsWith("tpl:") ? springOps.addTemplate(SPRING_TEMPLATES.findIndex((t) => "tpl:" + t.id === key)) : addMid(key)}><span dangerouslySetInnerHTML={{ __html: svg }} /><small>{name}</small></button>;
  return <div className="slib">
    <h4><GuideButton id="spring-library" />📚 Spring Library</h4>
    <div className="row slib-tabs"><button data-slibtab="tpl" className={tab === "tpl" ? "on" : ""} onClick={() => setTab("tpl")}>Templates ({SPRING_TEMPLATES.length})</button><button data-slibtab="smp" className={tab === "smp" ? "on" : ""} onClick={() => setTab("smp")}>Samples ({SPRING_SAMPLES.length})</button></div>
    <p className="dim slib-how">Drag onto the canvas = a spring object there · onto your drawing = your drawing on that structure · click = add it in the middle.</p>
    {tab === "smp" ? <div className="spr-tpl slib-smp">{SPRING_SAMPLES.map((s) => cell("smp:" + s.id, s.name, sampleSvg(s), `${s.name}: ${s.note}`, { "data-smp": s.id }))}</div>
      : <div className="spr-tpl">{SPRING_TEMPLATES.map((t) => cell("tpl:" + t.id, t.name, templateSvg(t), t.note, { "data-tpl": t.id }))}</div>}
    <button className="cta-wide spr-useart" disabled={preview || sel.length < 2} title="Select a template and your drawing (Shift+click both): the drawing goes in the template, fitted, and the template's white sprite is hidden (or just drag the template onto your drawing)" onClick={springOps.useArt}>Use my art in the template</button>
  </div>;
}
