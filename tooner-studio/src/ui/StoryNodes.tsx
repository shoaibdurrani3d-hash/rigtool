// Story Nodes editor (Phase 10C): the story as a ComfyUI-style node graph. Nodes with settings, typed coloured
// sockets, curved wires, pan / zoom, double-click (or drop a wire on empty space) to search and add a node,
// right-click menus, Delete / Ctrl+D / Ctrl+C / Ctrl+V. The graph compiles to a Story 2 script and builds the scene.
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { usePreviewBuild } from "./previewBuild";
import { pickFile, pickFiles, readAsDataURL } from "./bridge";
import { useStore } from "./store";
import { parseScript } from "../story/script";
import { buildStory, type BuildReport } from "../story/build";
import { DEF, NODE_DEFS, NODE_SAMPLE, NODE_W, NODE_HEAD, NODE_ROW, nodeHeight, SOCK_COLOR, compile, connect, fromScript, makeNode, removeNode, type GNode, type Graph, type Sock } from "../story/nodes";

const W0 = NODE_W, HEAD = NODE_HEAD, ROW = NODE_ROW;
const WorldMap = lazy(() => import("./WorldMap"));
import type { MapPlace } from "./WorldMap";
const lsGet = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } };
const sockRows = (n: GNode) => Math.max(DEF[n.type].ins.length, DEF[n.type].outs.length);
const nodeH = nodeHeight;
const inPos = (n: GNode, k: string): [number, number] => { const i = DEF[n.type].ins.findIndex((q) => q.k === k); return n.collapsed ? [n.x, n.y + HEAD / 2] : [n.x, n.y + HEAD + i * ROW + ROW / 2]; };
const outPos = (n: GNode, k: string): [number, number] => { const i = DEF[n.type].outs.findIndex((q) => q.k === k); return n.collapsed ? [n.x + (n.w || W0), n.y + HEAD / 2] : [n.x + (n.w || W0), n.y + HEAD + i * ROW + ROW / 2]; };
const curve = (a: [number, number], b: [number, number]) => { const dx = Math.max(40, Math.abs(b[0] - a[0]) * 0.5); return `M${a[0]},${a[1]} C${a[0] + dx},${a[1]} ${b[0] - dx},${b[1]} ${b[0]},${b[1]}`; };
const CATS = Array.from(new Set(NODE_DEFS.map((d) => d.cat)));

type Drag =
  | { k: "pan"; sx: number; sy: number; vx: number; vy: number }
  | { k: "move"; sx: number; sy: number; start: Record<string, [number, number]> }
  | { k: "wire"; from: string; out: string; t: Sock; x: number; y: number }
  | { k: "box"; sx: number; sy: number; x: number; y: number };
interface Search { x: number; y: number; gx: number; gy: number; q: string; from?: { node: string; out: string; t: Sock }; cat?: string }

export default function StoryNodes({ onClose }: { onClose: () => void }) {
  const [g, setG] = useState<Graph>(() => {
    const p = useStore.getState().project.storyGraph;
    if (p?.nodes?.length) return p;
    const ls = lsGet("tooner.nodes");
    if (ls) { try { const q = JSON.parse(ls) as Graph; if (q.nodes?.length) return q; } catch { /* ignore */ } }
    return fromScript(NODE_SAMPLE);
  });
  const [view, setView] = useState(() => g.view || { x: 40, y: 40, z: 0.7 });
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [drag, setDrag] = useState<Drag | null>(null);
  const [search, setSearch] = useState<Search | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; node?: string } | null>(null);
  const [showScript, setShowScript] = useState(true);
  const [tab, setTab] = useState<"map" | "script">("map");
  const [rightW, setRightW] = useState(() => Number(lsGet("tooner.nodes.rightW")) || 460);
  const [busy, setBusy] = useState("");
  const [report, setReport] = useState<BuildReport | null>(null);
  const [files, setFiles] = useState<Record<string, { src: string; name: string }>>({});
  const [lib, setLib] = useState<Record<string, string[]>>({});
  const clip = useRef<GNode[] | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const undo = useRef<Graph[]>([]);
  const comp = useMemo(() => compile(g), [g]);
  // live preview for the map (the same build as "Build scene", into a copy; the real project stays as it was)
  const { preview, busy: previewing } = usePreviewBuild(comp.text, files, showScript && tab === "map");
  const named = useMemo(() => Array.from(new Set(Array.from(comp.text.matchAll(/([^\s|=:,(){}"]+\.(?:png|jpe?g|webp|gif|svg|glb|gltf|wav|mp3|ogg))/gi)).map((m) => m[1].replace(/\\/g, "/").split("/").pop()!.toLowerCase()))), [comp.text]);

  useEffect(() => { const h = setTimeout(() => lsSet("tooner.nodes", JSON.stringify({ ...g, view })), 300); return () => clearTimeout(h); }, [g, view]);
  useEffect(() => {
    void import("../story/cli").then(async (m) => {
      const L = await m.libraryJson() as unknown as { animations: { name: string }[]; poses: { name: string }[]; expressions: string[]; expressionWords: string[]; effects: string[]; effectWords: string[] };
      setLib({ actions: [...L.animations.map((a) => a.name), ...L.poses.map((a) => a.name)], poses: L.poses.map((a) => a.name), expressions: [...L.expressions, ...L.expressionWords], effects: [...L.effects, ...L.effectWords] });
    }).catch(() => undefined);
  }, []);
  const edit = (f: (q: Graph) => Graph, snap = true) => setG((q) => { if (snap) { undo.current.push(q); if (undo.current.length > 80) undo.current.shift(); } return f(q); });
  const toGraph = (cx: number, cy: number): [number, number] => { const r = box.current!.getBoundingClientRect(); return [(cx - r.left - view.x) / view.z, (cy - r.top - view.y) / view.z]; };
  const setV = (id: string, k: string, v: string | number | boolean) => edit((q) => ({ ...q, nodes: q.nodes.map((n) => (n.id === id ? { ...n, v: { ...n.v, [k]: v } } : n)) }), false);

  function addNode(type: string, gx: number, gy: number, from?: Search["from"]) {
    const n = makeNode(type, gx, gy);
    if (type === "shot") n.v.n = g.nodes.filter((q) => q.type === "shot").length + 1;
    edit((q) => {
      let r: Graph = { ...q, nodes: [...q.nodes, n] };
      if (from) { const i = DEF[type].ins.find((s) => s.t.includes(from.t)); if (i) r = connect(r, from.node, from.out, n.id, i.k); }
      return r;
    });
    setSel(new Set([n.id]));
  }
  // right-click on the docked map: new nodes for that spot (in metres from the stage centre), next to the view's middle
  function placeFromMap(q: MapPlace) {
    const W = preview?.width || 1920, U = preview?.units || 180, mx = Math.round(((q.x - W / 2) / U) * 10) / 10, mz = Math.round((q.z / U) * 10) / 10;
    const r = box.current?.getBoundingClientRect(), [gx, gy] = r ? toGraph(r.left + r.width * 0.45, r.top + r.height * 0.4) : [0, 0];
    const pos = `(${mx}, 0, ${mz})`, made: GNode[] = [];
    const sel1 = g.nodes.find((n) => sel.has(n.id));
    if (q.kind === "character") made.push(makeNode("character", gx, gy, { name: "New" + (g.nodes.filter((n) => n.type === "character").length + 1) }));
    if (q.kind === "object" || q.kind === "light") { const nm = q.kind === "light" ? "Lamp" : "Crate"; made.push(makeNode("object", gx, gy, { name: nm, kind: q.kind === "light" ? "light" : "prop" }), makeNode("place", gx + 260, gy, { position: pos })); }
    if (q.kind === "effect") made.push(makeNode("effect", gx, gy, { what: (q.what || "sparks").toLowerCase(), at: pos }));
    if (q.kind === "walk") made.push(makeNode("walk", gx, gy, { to: pos }));
    if (!made.length) return;
    edit((x) => {
      let r2: Graph = { ...x, nodes: [...x.nodes, ...made] };
      // an object and its placing: wired together
      if (made.length === 2 && made[1].type === "place") r2 = connect(r2, made[0].id, "out", made[1].id, "what");
      // walk: under the selected character's actor node, if there is one
      if (q.kind === "walk" && sel1) { const o = DEF[sel1.type]?.outs.find((s2) => DEF.walk.ins.some((i) => i.t.includes(s2.t))); const i = o && DEF.walk.ins.find((i2) => i2.t.includes(o.t)); if (o && i) r2 = connect(r2, sel1.id, o.k, made[0].id, i.k); }
      return r2;
    });
    setSel(new Set(made.map((n) => n.id)));
  }
  function duplicate(ids: string[], dx = 30, dy = 30) {
    const src = g.nodes.filter((n) => ids.includes(n.id)), map: Record<string, string> = {};
    const copies = src.map((n) => { const c = makeNode(n.type, n.x + dx, n.y + dy, { ...n.v }); map[n.id] = c.id; return { ...c, collapsed: n.collapsed }; });
    edit((q) => ({ ...q, nodes: [...q.nodes, ...copies], wires: [...q.wires, ...q.wires.filter((w) => map[w.from] && map[w.to]).map((w) => ({ ...w, id: "w_" + Math.random().toString(36).slice(2), from: map[w.from], to: map[w.to] }))] }));
    setSel(new Set(copies.map((c) => c.id)));
  }
  function fit() {
    if (!g.nodes.length || !box.current) return;
    const r = box.current.getBoundingClientRect();
    const x0 = Math.min(...g.nodes.map((n) => n.x)), y0 = Math.min(...g.nodes.map((n) => n.y)), x1 = Math.max(...g.nodes.map((n) => n.x + (n.w || W0))), y1 = Math.max(...g.nodes.map((n) => n.y + nodeH(n)));
    const z = Math.max(0.15, Math.min(1.2, Math.min((r.width - 60) / (x1 - x0), (r.height - 60) / (y1 - y0))));
    setView({ z, x: 30 - x0 * z + (r.width - 60 - (x1 - x0) * z) / 2, y: 30 - y0 * z });
  }
  useEffect(() => { const h = setTimeout(fit, 30); return () => clearTimeout(h); }, []);   // eslint-disable-line react-hooks/exhaustive-deps

  // keys
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const tg = e.target as HTMLElement;
      if (tg && /INPUT|TEXTAREA|SELECT/.test(tg.tagName)) return;
      if ((e.key === "Delete" || e.key === "Backspace") && sel.size) { edit((q) => [...sel].reduce((a, id) => removeNode(a, id), q)); setSel(new Set()); e.preventDefault(); }
      else if (e.key === "d" && (e.ctrlKey || e.metaKey) && sel.size) { duplicate([...sel]); e.preventDefault(); }
      else if (e.key === "c" && (e.ctrlKey || e.metaKey) && sel.size) { clip.current = g.nodes.filter((n) => sel.has(n.id)); }
      else if (e.key === "v" && (e.ctrlKey || e.metaKey) && clip.current?.length) { const ids = clip.current.map((n) => n.id).filter((id) => g.nodes.some((n) => n.id === id)); if (ids.length) duplicate(ids, 60, 60); }
      else if (e.key === "z" && (e.ctrlKey || e.metaKey)) { const p = undo.current.pop(); if (p) setG(p); e.preventDefault(); }
      else if (e.key === "a" && (e.ctrlKey || e.metaKey)) { setSel(new Set(g.nodes.map((n) => n.id))); e.preventDefault(); }
      else if (e.key === "f" || e.key === "Home") fit();
      else if (e.key === "Escape") { if (search) setSearch(null); else if (menu) setMenu(null); else onClose(); }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  });

  // 14K item 6: a node / pan / box / wire drag follows the mouse over any panel and past the window edge; it ends on release only
  const dragFns = useRef({ onMove, onUp });
  dragFns.current = { onMove, onUp };
  const dragging = !!drag;
  useEffect(() => {
    if (!dragging) return;
    const mv = (e: MouseEvent) => { if (e.buttons === 0) dragFns.current.onUp(e as unknown as React.MouseEvent); else dragFns.current.onMove(e as unknown as React.MouseEvent); };
    const up = (e: MouseEvent) => dragFns.current.onUp(e as unknown as React.MouseEvent);
    window.addEventListener("mousemove", mv, true); window.addEventListener("mouseup", up, true);
    return () => { window.removeEventListener("mousemove", mv, true); window.removeEventListener("mouseup", up, true); };
  }, [dragging]);
  function onDown(e: React.MouseEvent) {
    setMenu(null);
    if (e.button === 2) return;
    if (search) { setSearch(null); }
    if (e.shiftKey || e.ctrlKey) { const [x, y] = toGraph(e.clientX, e.clientY); setDrag({ k: "box", sx: x, sy: y, x, y }); return; }
    setSel(new Set());
    setDrag({ k: "pan", sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y });
  }
  function onMove(e: React.MouseEvent) {
    if (!drag) return;
    if (drag.k === "pan") setView((v) => ({ ...v, x: drag.vx + e.clientX - drag.sx, y: drag.vy + e.clientY - drag.sy }));
    else if (drag.k === "move") { const dx = (e.clientX - drag.sx) / view.z, dy = (e.clientY - drag.sy) / view.z; edit((q) => ({ ...q, nodes: q.nodes.map((n) => (drag.start[n.id] ? { ...n, x: Math.round(drag.start[n.id][0] + dx), y: Math.round(drag.start[n.id][1] + dy) } : n)) }), false); }
    else { const [x, y] = toGraph(e.clientX, e.clientY); setDrag({ ...drag, x, y }); }
  }
  function onUp(e: React.MouseEvent) {
    if (drag?.k === "wire") {
      // dropped on empty space: search for a node that takes this wire
      const [gx, gy] = toGraph(e.clientX, e.clientY), r = box.current!.getBoundingClientRect();
      setSearch({ x: e.clientX - r.left, y: e.clientY - r.top, gx, gy, q: "", from: { node: drag.from, out: drag.out, t: drag.t } });
    } else if (drag?.k === "box") {
      const x0 = Math.min(drag.sx, drag.x), x1 = Math.max(drag.sx, drag.x), y0 = Math.min(drag.sy, drag.y), y1 = Math.max(drag.sy, drag.y);
      setSel(new Set(g.nodes.filter((n) => n.x < x1 && n.x + (n.w || W0) > x0 && n.y < y1 && n.y + nodeH(n) > y0).map((n) => n.id)));
    }
    setDrag(null);
  }
  function onWheel(e: React.WheelEvent) {
    const r = box.current!.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
    const z = Math.max(0.12, Math.min(2.5, view.z * Math.exp(-e.deltaY * 0.0015)));
    setView({ z, x: mx - ((mx - view.x) * z) / view.z, y: my - ((my - view.y) * z) / view.z });
  }
  function startMove(e: React.MouseEvent, id: string) {
    if (e.button !== 0) return;
    e.stopPropagation(); setMenu(null); setSearch(null);
    let s2 = sel;
    if (e.ctrlKey || e.metaKey || e.shiftKey) { s2 = new Set(sel); if (s2.has(id)) s2.delete(id); else s2.add(id); }
    else if (!sel.has(id)) s2 = new Set([id]);
    setSel(s2);
    undo.current.push(g);
    setDrag({ k: "move", sx: e.clientX, sy: e.clientY, start: Object.fromEntries(g.nodes.filter((n) => s2.has(n.id)).map((n) => [n.id, [n.x, n.y]])) });
  }
  function startWire(e: React.MouseEvent, n: GNode, out: string) {
    e.stopPropagation();
    const t = DEF[n.type].outs.find((o) => o.k === out)!.t, [x, y] = toGraph(e.clientX, e.clientY);
    setDrag({ k: "wire", from: n.id, out, t, x, y });
  }
  function grabInput(e: React.MouseEvent, n: GNode, inp: string) {
    e.stopPropagation();
    // pull the last wire off this input and carry it
    const w = [...g.wires].reverse().find((q) => q.to === n.id && q.in === inp);
    if (!w) return;
    const from = g.nodes.find((q) => q.id === w.from)!, t = DEF[from.type].outs.find((o) => o.k === w.out)!.t, [x, y] = toGraph(e.clientX, e.clientY);
    edit((q) => ({ ...q, wires: q.wires.filter((z) => z.id !== w.id) }));
    setDrag({ k: "wire", from: w.from, out: w.out, t, x, y });
  }
  function dropOnInput(e: React.MouseEvent, n: GNode, inp: string) {
    if (drag?.k !== "wire") return;
    e.stopPropagation();
    edit((q) => connect(q, drag.from, drag.out, n.id, inp));
    setDrag(null);
  }

  async function build() {
    if (comp.errors.length && !confirm("The graph has problems:\n\n" + comp.errors.join("\n") + "\n\nBuild anyway?")) return;
    const doc = parseScript(comp.text);
    if (doc.errors.length && !confirm("The script has problems:\n\n" + doc.errors.slice(0, 8).map((q) => "line " + q.line + ": " + q.msg).join("\n") + "\n\nBuild anyway?")) return;
    if (useStore.getState().dirty && !confirm("Build a new scene from the nodes? Unsaved changes to the current project are replaced (Undo brings them back).")) return;
    setBusy("Building the scene…");
    try {
      const r = await buildStory(doc, null, { files });
      useStore.getState().commit((p) => { p.storyGraph = { ...g, view }; });
      setReport(r);
    } catch (e) { alert("Could not build: " + (e as Error).message); }
    setBusy("");
  }

  const byId = (id: string) => g.nodes.find((n) => n.id === id);
  const results = search ? NODE_DEFS.filter((d) => (!search.from || d.ins.some((i) => i.t.includes(search.from!.t))) && (!search.cat || d.cat === search.cat) && (d.title + " " + d.cat + " " + d.help).toLowerCase().includes(search.q.toLowerCase())) : [];
  const wireType = (from: string, out: string) => { const n = byId(from); return n ? DEF[n.type].outs.find((o) => o.k === out)?.t : undefined; };

  return (
    <div className="nodes-dlg" onMouseDown={(e) => e.stopPropagation()}>
      <header>
        <h3>🧩 Story Nodes</h3>
        <span className="hint">double-click: add · drag a wire to empty space: add a node that takes it · right-click: menu · wheel: zoom · drag: pan · Shift-drag: select</span>
        <button onClick={() => { const r = box.current!.getBoundingClientRect(); const [gx, gy] = toGraph(r.left + r.width / 2, r.top + r.height / 2); setSearch({ x: r.width / 2 - 140, y: 80, gx, gy, q: "" }); }}>+ Node</button>
        <button onClick={fit} title="Fit all nodes (F)">Fit</button>
        <button onClick={() => { const t = lsGet("tooner.story"); if (!t) { alert("The Story editor has no script yet."); return; } if (confirm("Replace the graph with the script from the Story editor?")) { edit(() => fromScript(t)); setTimeout(fit, 20); } }} title="Turn the Story editor's script into nodes">From script</button>
        <button onClick={async () => { const f = await pickFile(".txt,.json"); if (!f) return; const t = await f.text(); try { const q = /^\s*\{/.test(t) ? JSON.parse(t) as Graph : fromScript(t); edit(() => q); setTimeout(fit, 20); } catch (e) { alert("Could not open: " + (e as Error).message); } }}>Open…</button>
        <button onClick={() => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify({ ...g, view }, null, 1)], { type: "application/json" })); a.download = "story.nodes.json"; a.click(); }}>Save graph</button>
        <button onClick={() => { lsSet("tooner.story", comp.text); alert("The script is in the Story editor now (📜 Story)."); }} title="Send the compiled script to the Story editor">To script</button>
        <button onClick={() => { if (confirm("Replace the graph with the example?")) { edit(() => fromScript(NODE_SAMPLE)); setTimeout(fit, 20); } }}>Example</button>
        <button className={showScript ? "on" : ""} onClick={() => setShowScript(!showScript)}>Script</button>
        <button className="primary nodes-build" onClick={build} disabled={!!busy}>▶ Build scene</button>
        <button onClick={onClose}>Close</button>
      </header>
      <div className="nodes-body">
        <div ref={box} className="nodes-canvas" onMouseDown={onDown} onWheel={onWheel}
          onDoubleClick={(e) => { if (e.target !== box.current && !(e.target as HTMLElement).classList.contains("nodes-grid")) return; const r = box.current!.getBoundingClientRect(); const [gx, gy] = toGraph(e.clientX, e.clientY); setSearch({ x: e.clientX - r.left, y: e.clientY - r.top, gx, gy, q: "" }); }}
          onContextMenu={(e) => { e.preventDefault(); const r = box.current!.getBoundingClientRect(); setMenu({ x: e.clientX - r.left, y: e.clientY - r.top }); }}
          style={{ backgroundPosition: `${view.x}px ${view.y}px`, backgroundSize: `${24 * view.z}px ${24 * view.z}px` }}>
          <div className="nodes-grid" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})` }}>
            <svg className="nodes-wires" width="1" height="1">
              {g.wires.map((w) => { const a = byId(w.from), b = byId(w.to); if (!a || !b) return null; const t = wireType(w.from, w.out); const hot = sel.has(a.id) || sel.has(b.id);
                return <path key={w.id} d={curve(outPos(a, w.out), inPos(b, w.in))} stroke={t ? SOCK_COLOR[t] : "#999"} strokeWidth={hot ? 4 : 2.6} fill="none" opacity={hot ? 1 : 0.85} />; })}
              {drag?.k === "wire" && (() => { const a = byId(drag.from); return a ? <path d={curve(outPos(a, drag.out), [drag.x, drag.y])} stroke={SOCK_COLOR[drag.t]} strokeWidth={3} strokeDasharray="6 4" fill="none" /> : null; })()}
            </svg>
            {g.nodes.map((n) => {
              const d = DEF[n.type]; if (!d) return null;
              const W = n.w || W0, rows = sockRows(n);
              return (
                <div key={n.id} className={"gnode" + (sel.has(n.id) ? " sel" : "")} data-type={n.type} style={{ left: n.x, top: n.y, width: W, height: nodeH(n) }} onMouseDown={(e) => startMove(e, n.id)}
                  onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); const r = box.current!.getBoundingClientRect(); setSel(new Set([n.id])); setMenu({ x: e.clientX - r.left, y: e.clientY - r.top, node: n.id }); }}>
                  <div className="gnode-head" style={{ background: d.color }} title={d.help}>
                    <span className="gcol" onMouseDown={(e) => e.stopPropagation()} onClick={() => edit((q) => ({ ...q, nodes: q.nodes.map((m) => (m.id === n.id ? { ...m, collapsed: !m.collapsed } : m)) }))}>{n.collapsed ? "▸" : "▾"}</span>
                    {d.title}{n.type !== "story" && (n.v.name || n.v.label) ? <i> · {String(n.v.name || n.v.label)}</i> : n.type === "shot" ? null : null}
                    {n.type === "shot" && <b className="gnum">#{String(n.v.n)}</b>}
                  </div>
                  {d.ins.map((s, i) => { const has = g.wires.some((w) => w.to === n.id && w.in === s.k); const ok = drag?.k === "wire" && s.t.includes(drag.t);
                    return <div key={s.k} className={"gsock in" + (ok ? " ok" : "") + (n.collapsed ? " hidden" : "")} style={{ top: HEAD + i * ROW }} onMouseDown={(e) => grabInput(e, n, s.k)} onMouseUp={(e) => dropOnInput(e, n, s.k)}>
                      <span className="dot" style={{ background: has ? SOCK_COLOR[s.t[0]] : "transparent", borderColor: SOCK_COLOR[s.t[0]], borderRadius: s.multi ? 3 : 8 }} />{s.label}{s.multi ? " ⋯" : ""}</div>; })}
                  {d.outs.map((s, i) => <div key={s.k} className={"gsock out" + (n.collapsed ? " hidden" : "")} style={{ top: HEAD + i * ROW }} onMouseDown={(e) => startWire(e, n, s.k)}>{s.label}<span className="dot" style={{ background: SOCK_COLOR[s.t], borderColor: SOCK_COLOR[s.t] }} /></div>)}
                  {!n.collapsed && <div className="gwidgets" style={{ top: HEAD + rows * ROW }} onMouseDown={(e) => e.stopPropagation()}>
                    {d.widgets.map((w) => {
                      const v = n.v[w.k];
                      return <label key={w.k} className={"gw " + w.type}><span>{w.label}</span>
                        {w.type === "select" ? <select value={String(v)} onChange={(e) => setV(n.id, w.k, e.target.value)}>{w.options!.map((o) => <option key={o}>{o}</option>)}</select>
                          : w.type === "bool" ? <input type="checkbox" checked={!!v} onChange={(e) => setV(n.id, w.k, e.target.checked)} />
                          : w.type === "num" ? <input type="number" step="any" value={Number(v)} onChange={(e) => setV(n.id, w.k, Number(e.target.value))} />
                          : w.type === "area" ? <textarea value={String(v ?? "")} placeholder={w.ph} onChange={(e) => setV(n.id, w.k, e.target.value)} />
                          : <input value={String(v ?? "")} placeholder={w.ph} list={w.list && lib[w.list] ? "nl-" + w.list : undefined} onChange={(e) => setV(n.id, w.k, e.target.value)} />}
                      </label>;
                    })}
                  </div>}
                </div>
              );
            })}
            {drag?.k === "box" && <div className="nodes-box" style={{ left: Math.min(drag.sx, drag.x), top: Math.min(drag.sy, drag.y), width: Math.abs(drag.x - drag.sx), height: Math.abs(drag.y - drag.sy) }} />}
          </div>
          {Object.entries(lib).map(([k, list]) => <datalist key={k} id={"nl-" + k}>{list.slice(0, 400).map((o) => <option key={o} value={o} />)}</datalist>)}
          {search && <div className="nodes-search" style={{ left: Math.min(search.x, (box.current?.clientWidth || 800) - 300), top: Math.min(search.y, (box.current?.clientHeight || 600) - 340) }} onMouseDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
            <input autoFocus placeholder={search.from ? "a node that takes " + search.from.t + "…" : "search nodes…"} value={search.q} onChange={(e) => setSearch({ ...search, q: e.target.value })}
              onKeyDown={(e) => { if (e.key === "Enter" && results[0]) { addNode(results[0].type, search.gx, search.gy, search.from); setSearch(null); } if (e.key === "Escape") setSearch(null); }} />
            <div className="cats">{CATS.map((c) => <button key={c} className={search.cat === c ? "on" : ""} onClick={() => setSearch({ ...search, cat: search.cat === c ? undefined : c })}>{c}</button>)}</div>
            <div className="list">{results.map((d) => <div key={d.type} className="item" onClick={() => { addNode(d.type, search.gx, search.gy, search.from); setSearch(null); }} title={d.help}><span className="sw" style={{ background: d.color }} />{d.title}<i>{d.cat}</i></div>)}
              {!results.length && <div className="hint">nothing matches</div>}</div>
          </div>}
          {menu && <div className="nodes-menu" style={{ left: menu.x, top: menu.y }} onMouseDown={(e) => e.stopPropagation()}>
            {menu.node ? <>
              <div onClick={() => { duplicate([menu.node!]); setMenu(null); }}>Duplicate <kbd>Ctrl+D</kbd></div>
              <div onClick={() => { edit((q) => ({ ...q, nodes: q.nodes.map((m) => (m.id === menu.node ? { ...m, collapsed: !m.collapsed } : m)) })); setMenu(null); }}>Collapse / expand</div>
              <div onClick={() => { edit((q) => ({ ...q, wires: q.wires.filter((w) => w.from !== menu.node && w.to !== menu.node) })); setMenu(null); }}>Disconnect all</div>
              <div className="danger" onClick={() => { edit((q) => removeNode(q, menu.node!)); setMenu(null); }}>Delete <kbd>Del</kbd></div>
            </> : CATS.map((c) => <div key={c} className="sub">{c} ▸
              <div className="subm">{NODE_DEFS.filter((d) => d.cat === c).map((d) => <div key={d.type} onClick={() => { const r = box.current!.getBoundingClientRect(); const [gx, gy] = toGraph(menu.x + r.left, menu.y + r.top); addNode(d.type, gx, gy); setMenu(null); }}><span className="sw" style={{ background: d.color }} />{d.title}</div>)}</div></div>)}
          </div>}
        </div>
        {showScript && <div className="nodes-right" style={{ width: rightW }}>
          <div className="nodes-split" onMouseDown={(e) => { const x0 = e.clientX, w0 = rightW; const mv = (ev: MouseEvent) => setRightW(Math.max(260, Math.min(window.innerWidth * 0.7, w0 - (ev.clientX - x0)))); const up = () => { window.removeEventListener("mousemove", mv); window.removeEventListener("mouseup", up); lsSet("tooner.nodes.rightW", String(rightW)); }; window.addEventListener("mousemove", mv); window.addEventListener("mouseup", up); }} />
          <div className="tabs"><button className={"nodes-tab-map" + (tab === "map" ? " on" : "")} onClick={() => setTab("map")}>🗺 Map</button><button className={tab === "script" ? "on" : ""} onClick={() => setTab("script")}>Script</button>
            <span className="hint" style={{ marginLeft: "auto" }}>{comp.errors.length ? comp.errors.length + " problem(s)" : "Graph OK"}</span></div>
          {tab === "map" && <div className="pane nodes-map"><Suspense fallback={null}><WorldMap docked preview={preview} busy={previewing} onPlace={placeFromMap} /></Suspense></div>}
          {tab === "script" && <div className="pane"><div className="nodes-side">
          <h5>Script from the nodes</h5>
          {comp.errors.length ? <div className="errs">{comp.errors.map((q, i) => <div key={i}>{q}</div>)}</div> : <div className="ok">Graph OK</div>}
          <pre className="nodes-script">{comp.text}</pre>
          {named.length > 0 && <><h5>Files the nodes use</h5>
            <div className="row"><button onClick={async () => { const fs = await pickFiles("image/*,audio/*,.svg,.glb,.gltf"); const add: typeof files = {}; for (const f of fs) add[f.name.toLowerCase()] = { src: await readAsDataURL(f), name: f.name.replace(/\.[^.]+$/, "") }; setFiles((o) => ({ ...o, ...add })); }}>Add files…</button>
              <span>{named.filter((n) => files[n]).length} / {named.length}</span></div>
            <div className="hint">{named.map((n) => <span key={n} style={{ color: files[n] ? "#8fe08f" : "#ff8a8a", marginRight: 8 }}>{files[n] ? "✓" : "✗"} {n}</span>)}</div></>}
          {busy && <div>{busy}</div>}
          {report && <div className="ok nodes-report">Built: {report.duration.toFixed(1)} s · {report.shots} shots{report.actions.length ? " · " + report.actions.length + " actions" : ""}{report.rules?.length ? " · " + report.rules.length + " rule firings" : ""}
            {report.missing.length > 0 && <div className="errs">{report.missing.map((m, i) => <div key={i}>Not found: {m}</div>)}</div>}
            {(report.notYet || []).length > 0 && <div className="hint">{report.notYet!.map((m, i) => <div key={i}>Later: {m}</div>)}</div>}</div>}
        </div></div>}
        </div>}
      </div>
    </div>
  );
}
