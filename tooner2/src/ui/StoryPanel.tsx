// Story editor (under the canvas): a node graph of Shots, Actions, Say (dialogue), Camera moves and Transitions, and the same story as a
// text script. Drag nodes, drag from a port (● next / ▼ actions / ● then) onto another node to link, click a wire + Delete to unlink.
// Build writes it all into the timeline (keyframes, dialogue text, camera keys, transition overlays) through named commands.
import { useMemo, useRef, useState } from "react";
import { applyPose } from "../core/anim";
import { ACTION_VERBS } from "../core/commands";
import { CAM_VERBS, KIND_LABEL, TRANSITIONS, buildStory, canLink, emptyStory, findNode, link, newNode, outPorts, parseScript, plan, toScript, type Port, type Story, type StoryKind, type StoryNode, type Val } from "../core/story";
import type { Scene } from "../core/types";
import { useApp } from "./store";

const S = () => useApp.getState();
const NW = 200, NH = 62;
const ICON: Record<StoryKind, string> = { shot: "🎬", action: "🏃", say: "💬", camera: "🎥", transition: "◐" };
type Field = { k: string; label: string; type: "text" | "num" | "bool" | "select" | "target" | "area"; options?: readonly string[]; step?: number; show?: (p: Record<string, Val>) => boolean };
const FIELDS: Record<StoryKind, Field[]> = {
  shot: [{ k: "name", label: "Name", type: "text" }, { k: "dur", label: "Length (s, 0 = auto)", type: "num", step: 0.1 }, { k: "show", label: "Show only (layers, commas)", type: "text" },
    { k: "camSet", label: "Set the camera at the cut", type: "bool" }, { k: "camX", label: "Camera X", type: "num", show: (p) => !!p.camSet }, { k: "camY", label: "Camera Y", type: "num", show: (p) => !!p.camSet }, { k: "camZoom", label: "Camera zoom", type: "num", step: 0.05, show: (p) => !!p.camSet }],
  action: [{ k: "target", label: "Object", type: "target" }, { k: "verb", label: "Action", type: "select", options: ACTION_VERBS },
    { k: "x", label: "X", type: "num", show: (p) => p.verb === "moveTo" || p.verb === "moveBy" }, { k: "y", label: "Y", type: "num", show: (p) => p.verb === "moveTo" || p.verb === "moveBy" },
    { k: "amount", label: "Amount", type: "num", show: (p) => ["jump", "shake", "spin", "scaleTo"].includes(String(p.verb)), step: 0.1 },
    { k: "dur", label: "Duration (s)", type: "num", step: 0.1 }, { k: "at", label: "Delay (s)", type: "num", step: 0.1 }, { k: "ease", label: "Easing", type: "select", options: ["ease", "linear", "hold"] }],
  say: [{ k: "who", label: "Who (for a bubble)", type: "target" }, { k: "text", label: "Text", type: "area" }, { k: "style", label: "Style", type: "select", options: ["caption", "bubble"] },
    { k: "dur", label: "Duration (s)", type: "num", step: 0.1 }, { k: "at", label: "Delay (s)", type: "num", step: 0.1 }, { k: "size", label: "Text size (0 = auto)", type: "num" }],
  camera: [{ k: "verb", label: "Move", type: "select", options: CAM_VERBS }, { k: "x", label: "X", type: "num", show: (p) => p.verb === "move" || p.verb === "pan" }, { k: "y", label: "Y", type: "num", show: (p) => p.verb === "move" || p.verb === "pan" },
    { k: "zoom", label: "Zoom", type: "num", step: 0.05, show: (p) => p.verb === "move" || p.verb === "zoom" }, { k: "amount", label: "Shake amount", type: "num", show: (p) => p.verb === "shake" },
    { k: "dur", label: "Duration (s)", type: "num", step: 0.1 }, { k: "at", label: "Delay (s)", type: "num", step: 0.1 }, { k: "ease", label: "Easing", type: "select", options: ["ease", "linear", "hold"] }],
  transition: [{ k: "type", label: "Type", type: "select", options: TRANSITIONS }, { k: "dur", label: "Duration (s)", type: "num", step: 0.1 }],
};
const nm = (sc: Scene, ref: Val) => { const id = findNode(sc, String(ref ?? "")); return id ? sc.nodes[id].name : String(ref || "?"); };
function summary(sc: Scene, n: StoryNode): string {
  const p = n.p;
  switch (n.kind) {
    case "shot": return `${p.name} · ${Number(p.dur) > 0 ? p.dur + "s" : "auto"}`;
    case "action": return `${nm(sc, p.target)} ${p.verb} · ${p.dur}s`;
    case "say": return `${p.who ? nm(sc, p.who) + ": " : ""}“${String(p.text).slice(0, 22)}”`;
    case "camera": return `${p.verb}${p.verb === "zoom" ? " " + p.zoom : ""} · ${p.dur}s`;
    case "transition": return `${p.type} · ${p.dur}s`;
  }
}
// where a port sits on its node
const portXY = (n: StoryNode, port: Port | "in"): [number, number] => port === "in" ? [n.x, n.y + NH / 2] : port === "do" ? [n.x + NW / 2, n.y + NH] : [n.x + NW, n.y + NH / 2];
const wire = (a: [number, number], b: [number, number], down: boolean) => { const d = Math.max(40, Math.abs(b[0] - a[0]) / 2); return down ? `M ${a[0]} ${a[1]} C ${a[0]} ${a[1] + 60} ${b[0] - d} ${b[1]} ${b[0]} ${b[1]}` : `M ${a[0]} ${a[1]} C ${a[0] + d} ${a[1]} ${b[0] - d} ${b[1]} ${b[0]} ${b[1]}`; };

export function StoryPanel() {
  const scene = useApp((s) => s.doc.scene), frame = useApp((s) => s.frame);
  const st: Story = scene.story ?? emptyStory();
  const [sel, setSel] = useState<string | null>(null), [selLink, setSelLink] = useState<number | null>(null), [tab, setTab] = useState<"graph" | "script">("graph");
  const [view, setView] = useState({ x: 0, y: 0, z: 1 }), [drag, setDrag] = useState<{ id: string; dx: number; dy: number } | null>(null);
  const [pend, setPend] = useState<{ from: string; port: Port; x: number; y: number } | null>(null), [msg, setMsg] = useState("");
  const [script, setScript] = useState(""), [scriptErr, setScriptErr] = useState<string[]>([]);
  const area = useRef<HTMLDivElement>(null);
  const commit = (next: Story, label: string, key: string | null = null) => S().setScene({ ...S().doc.scene, story: next }, label, key);
  const P = useMemo(() => plan(st), [st]), fps = scene.anim?.fps ?? 24, tNow = frame / fps;
  const live = new Set([...P.shots, ...P.items, ...P.transitions].filter((q) => tNow >= q.t0 && tNow < q.t1).map((q) => q.node.id));
  const toWorld = (cx: number, cy: number) => { const r = area.current!.getBoundingClientRect(); return [(cx - r.left - view.x) / view.z, (cy - r.top - view.y) / view.z] as [number, number]; };
  const nodes = st.nodes.map((n) => (drag && drag.id === n.id ? { ...n, x: n.x + drag.dx, y: n.y + drag.dy } : n));
  const by = new Map(nodes.map((n) => [n.id, n]));
  const node = sel ? st.nodes.find((n) => n.id === sel) : undefined;

  const add = (kind: StoryKind) => {
    const r = area.current?.getBoundingClientRect(), [cx, cy] = r ? toWorld(r.left + r.width / 2, r.top + r.height / 2) : [300, 150];
    // a free spot: next to / under the node it will link to, else around the middle of the view
    const cur0 = node, seq = kind === "shot" || kind === "transition";
    const free = (x: number, y: number, dx: number, dy: number) => { for (let i = 0; i < 40; i++) { const X = x + dx * i, Y = y + dy * i; if (!st.nodes.some((n) => Math.abs(n.x - X) < NW + 10 && Math.abs(n.y - Y) < NH + 10)) return [X, Y]; } return [x, y]; };
    const [px, py] = cur0 ? (seq ? free(cur0.x + (kind === "transition" || cur0.kind === "transition" ? 230 : 460), cur0.y, 230, 0) : free(cur0.x, cur0.y + 90, 0, 90)) : free(Math.round(cx - NW / 2), Math.round(cy - NH / 2), 0, 80);
    let n = newNode(kind, Math.round(px), Math.round(py));
    const tgt = S().selection.find((id) => scene.nodes[id]);
    if (kind === "action" && tgt) n = { ...n, p: { ...n.p, target: scene.nodes[tgt].name, x: Math.round(scene.nodes[tgt].t.x + 300), y: Math.round(scene.nodes[tgt].t.y) } };
    if (kind === "say" && tgt) n = { ...n, p: { ...n.p, who: scene.nodes[tgt].name } };
    if (kind === "shot") n = { ...n, p: { ...n.p, name: "Shot " + (st.nodes.filter((q) => q.kind === "shot").length + 1) } };
    let next: Story = { ...st, nodes: [...st.nodes, n] };
    // handy auto-links: a new shot / transition goes after the selected one (inserted into the chain); an action / say / camera node joins the
    // selected shot or follows the selected action
    const cur = node;
    if (cur) {
      const seq = kind === "shot" || kind === "transition", curSeq = cur.kind === "shot" || cur.kind === "transition";
      const port: Port | null = seq ? (curSeq ? "next" : null) : cur.kind === "shot" ? "do" : curSeq ? null : "then";
      if (port) {
        const after = port !== "do" ? st.links.find((l) => l.from === cur.id && l.port === port)?.to : undefined;
        next = link(next, cur.id, port, n.id);
        if (after) next = link(next, n.id, port, after);
      }
    }
    commit(next, "Story: add " + KIND_LABEL[kind]); setSel(n.id); setSelLink(null);
  };
  const del = () => {
    if (selLink !== null) { commit({ ...st, links: st.links.filter((_, i) => i !== selLink) }, "Story: remove link"); setSelLink(null); return; }
    if (!sel) return;
    commit({ ...st, nodes: st.nodes.filter((n) => n.id !== sel), links: st.links.filter((l) => l.from !== sel && l.to !== sel) }, "Story: delete node"); setSel(null);
  };
  const setP = (k: string, v: Val) => { if (!node) return; commit({ ...st, nodes: st.nodes.map((n) => (n.id === node.id ? { ...n, p: { ...n.p, [k]: v } } : n)) }, "Story: " + k, "story:" + node.id + k); };
  const build = (play = false) => {
    const r = buildStory(S().doc.scene), f = play ? 0 : S().frame;
    S().setScene(applyPose(r.scene, Math.min(f, r.scene.anim?.frames ?? f)), "Build story", null, true);
    if (play) { S().setFrame(0); useApp.setState({ playing: true }); }
    setMsg(r.errors.length ? "Built with problems: " + r.errors.join("; ") : `Built: ${P.shots.length} shot${P.shots.length === 1 ? "" : "s"}, ${r.cmds.length} commands, ${(r.scene.anim!.frames / fps).toFixed(1)} s`);
  };
  const autoLayout = () => {      // the script's layout (shots in a row, their actions in a column under each), matched by story order
    const laid = parseScript(toScript(st, scene)).story.nodes, mine = orderOf(st);
    commit({ ...st, nodes: st.nodes.map((n) => { const i = mine.indexOf(n.id); return i >= 0 && laid[i] ? { ...n, x: laid[i].x, y: laid[i].y } : n; }) }, "Story: tidy layout");
  };
  // pointer handling on the graph
  const onDown = (e: React.PointerEvent) => {
    if (e.button !== 0 && e.button !== 1) return;
    const el = e.target as HTMLElement, sx = e.clientX, sy = e.clientY, v0 = view;
    area.current?.focus();
    if (el.dataset.port) {      // start a link
      e.stopPropagation(); const from = el.dataset.node!, port = el.dataset.port as Port, [wx, wy] = toWorld(sx, sy);
      setPend({ from, port, x: wx, y: wy });
      const mv = (ev: PointerEvent) => { const [x, y] = toWorld(ev.clientX, ev.clientY); setPend({ from, port, x, y }); };
      const up = (ev: PointerEvent) => {
        window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); setPend(null);
        const [x, y] = toWorld(ev.clientX, ev.clientY), a = st.nodes.find((n) => n.id === from), b = [...st.nodes].reverse().find((n) => n.id !== from && x >= n.x && x <= n.x + NW && y >= n.y && y <= n.y + NH);
        if (a && b && canLink(a, port, b)) commit(link(st, a.id, port, b.id), "Story: link"); else if (b && a && b.id !== a.id) setMsg(`A "${port}" link cannot go to a ${KIND_LABEL[b.kind]}`);
      };
      window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up); return;
    }
    const nid = (el.closest("[data-snode]") as HTMLElement | null)?.dataset.snode;
    if (nid && e.button === 0) {      // move a node
      setSel(nid); setSelLink(null);
      const mv = (ev: PointerEvent) => setDrag({ id: nid, dx: (ev.clientX - sx) / view.z, dy: (ev.clientY - sy) / view.z });
      const up = (ev: PointerEvent) => {
        window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); setDrag(null);
        const dx = Math.round((ev.clientX - sx) / view.z), dy = Math.round((ev.clientY - sy) / view.z);
        if (dx || dy) { const s2 = S().doc.scene.story ?? st; commit({ ...s2, nodes: s2.nodes.map((n) => (n.id === nid ? { ...n, x: n.x + dx, y: n.y + dy } : n)) }, "Story: move node"); }
      };
      window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up); return;
    }
    if (!(el.dataset.link)) { setSel(null); setSelLink(null); }
    const mv = (ev: PointerEvent) => setView({ ...v0, x: v0.x + ev.clientX - sx, y: v0.y + ev.clientY - sy });      // pan
    const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
  };
  const onWheel = (e: React.WheelEvent) => {
    const r = area.current!.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top, z = Math.min(2.5, Math.max(0.3, view.z * (e.deltaY < 0 ? 1.12 : 1 / 1.12)));
    setView({ z, x: mx - ((mx - view.x) * z) / view.z, y: my - ((my - view.y) * z) / view.z });
  };
  const onKey = (e: React.KeyboardEvent) => {
    const t = e.target as HTMLElement; if (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT") return;
    if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); e.stopPropagation(); del(); }
    else if (e.key === "Escape") { setSel(null); setSelLink(null); e.stopPropagation(); }
  };
  const applyScript = () => {
    const r = parseScript(script, scene);
    setScriptErr(r.errors);
    commit({ ...r.story, owned: st.owned, rest: st.rest }, "Story: from script");
  };

  return (
    <div className="t2-story" onKeyDown={onKey}>
      <div className="st-head">
        <b>🎬 Story</b>
        <span className="st-tabs"><button className={"st-tab-graph" + (tab === "graph" ? " on" : "")} onClick={() => setTab("graph")}>Nodes</button><button className={"st-tab-script" + (tab === "script" ? " on" : "")} onClick={() => { setScript(toScript(S().doc.scene.story ?? emptyStory(), S().doc.scene)); setScriptErr([]); setTab("script"); }}>Script</button></span>
        {tab === "graph" ? <span className="st-add">{(["shot", "action", "say", "camera", "transition"] as StoryKind[]).map((k) => <button key={k} className={"st-add-" + k} title={`Add a ${KIND_LABEL[k]} node (linked to the selected node when it fits)`} onClick={() => add(k)}>{ICON[k]} {KIND_LABEL[k]}</button>)}
          <button className="st-tidy" title="Lay the nodes out in story order" onClick={autoLayout}>Tidy</button></span> : null}
        <span className="st-len dim">{P.shots.length} shots · {P.length.toFixed(1)} s</span>
        <button className="primary st-build" title="Write the story into the timeline (replaces what the last Build wrote)" onClick={() => build(false)}>⚙ Build timeline</button>
        <button className="st-play" title="Build, then play from the start" onClick={() => build(true)}>▶ Build &amp; play</button>
        <button className="st-close" title="Close the story editor" onClick={() => useApp.setState({ story: false })}>×</button>
      </div>
      {tab === "graph" ? (
        <div className="st-body">
          <div className="st-graph" ref={area} tabIndex={0} onPointerDown={onDown} onWheel={onWheel}>
            <div className="st-layer" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})` }}>
              <svg className="st-wires" width="4000" height="3000">
                {st.links.map((l, i) => { const a = by.get(l.from), b = by.get(l.to); if (!a || !b) return null; const d = wire(portXY(a, l.port), portXY(b, "in"), l.port === "do");
                  return <g key={i}><path d={d} className={"st-wire st-" + l.port + (selLink === i ? " sel" : "")} /><path d={d} className="st-hit" data-link={i} onPointerDown={(e) => { e.stopPropagation(); setSelLink(i); setSel(null); area.current?.focus(); }} /></g>; })}
                {pend ? (() => { const a = by.get(pend.from); return a ? <path className="st-wire pending" d={wire(portXY(a, pend.port), [pend.x, pend.y], pend.port === "do")} /> : null; })() : null}
              </svg>
              {nodes.map((n) => (
                <div key={n.id} data-snode={n.id} data-kind={n.kind} className={"st-node k-" + n.kind + (sel === n.id ? " sel" : "") + (live.has(n.id) ? " live" : "")} style={{ left: n.x, top: n.y, width: NW, height: NH }}>
                  <div className="st-title">{ICON[n.kind]} {KIND_LABEL[n.kind]}</div>
                  <div className="st-sum">{summary(scene, n)}</div>
                  <span className="st-port in" />
                  {outPorts(n.kind).map((pt) => <span key={pt} className={"st-port out p-" + pt} data-port={pt} data-node={n.id} title={pt === "next" ? "next shot / transition" : pt === "do" ? "this shot's actions" : "then (starts when this one ends)"} />)}
                </div>
              ))}
            </div>
            {!st.nodes.length ? <div className="st-empty dim">Add a 🎬 Shot, then select it and add 🏃 Actions, 💬 Say and 🎥 Camera nodes (they link to it). Or write a script in the Script tab.</div> : null}
          </div>
          <div className="st-props">
            {node ? (<>
              <h4>{ICON[node.kind]} {KIND_LABEL[node.kind]}</h4>
              {FIELDS[node.kind].filter((f) => !f.show || f.show(node.p)).map((f) => {
                const v = node.p[f.k];
                if (f.type === "bool") return <label key={f.k} className="prop chk" data-sk={f.k}><input type="checkbox" checked={!!v} onChange={(e) => setP(f.k, e.target.checked)} /><span>{f.label}</span></label>;
                if (f.type === "select") return <label key={f.k} className="prop" data-sk={f.k}><span>{f.label}</span><select value={String(v)} onChange={(e) => setP(f.k, e.target.value)}>{f.options!.map((o) => <option key={o} value={o}>{o}</option>)}</select></label>;
                if (f.type === "area") return <label key={f.k} className="prop col" data-sk={f.k}><span>{f.label}</span><textarea rows={3} value={String(v ?? "")} onChange={(e) => setP(f.k, e.target.value)} /></label>;
                if (f.type === "num") return <label key={f.k} className="prop" data-sk={f.k}><span>{f.label}</span><input type="number" step={f.step ?? 1} value={Number(v) || 0} onChange={(e) => setP(f.k, +e.target.value)} /></label>;
                if (f.type === "target") return <label key={f.k} className="prop" data-sk={f.k}><span>{f.label}</span><input list="st-names" value={String(v ?? "")} onChange={(e) => setP(f.k, e.target.value)} />
                  <button className="mini st-usesel" title="Use the selected object" disabled={!S().selection.length} onClick={() => { const id = S().selection[0]; if (id && scene.nodes[id]) setP(f.k, scene.nodes[id].name); }}>⇐ sel</button></label>;
                return <label key={f.k} className="prop" data-sk={f.k}><span>{f.label}</span><input value={String(v ?? "")} onChange={(e) => setP(f.k, e.target.value)} /></label>;
              })}
              {(node.kind === "action" || node.kind === "say") && node.p[node.kind === "action" ? "target" : "who"] && !findNode(scene, String(node.p[node.kind === "action" ? "target" : "who"])) ? <p className="warn">No object with that name</p> : null}
              {node.kind === "shot" && node.p.camSet ? <button className="st-camnow" onClick={() => { const c = S().doc.scene.camera; commit({ ...st, nodes: st.nodes.map((n) => (n.id === node.id ? { ...n, p: { ...n.p, camX: c.x, camY: c.y, camZoom: c.zoom } } : n)) }, "Story: camera from scene"); }}>Use the current camera</button> : null}
              <button className="st-del" onClick={del}>Delete node</button>
            </>) : <p className="dim">{selLink !== null ? "Link selected: Delete removes it." : "Select a node to edit it. Drag from a port onto a node to link them."}</p>}
            {P.errors.length ? <p className="warn st-errors">{P.errors.join("; ")}</p> : null}
            {msg ? <p className="st-msg">{msg}</p> : null}
          </div>
          <datalist id="st-names">{Object.values(scene.nodes).filter((n) => !(n.extra as { story?: boolean } | undefined)?.story).map((n) => <option key={n.id} value={n.name} />)}</datalist>
        </div>
      ) : (
        <div className="st-body st-scriptbody">
          <textarea className="st-script" spellCheck={false} value={script} onChange={(e) => setScript(e.target.value)} placeholder={'SHOT "Camp at night" 4s\n  Fox moveTo 1200 700 2s\n  then Fox jump 120 0.6s\n  at 0.5s SAY Fox "Nice fire!" 2s bubble\n  CAMERA zoom 1.4 2s\nTRANSITION fade 0.5s\nSHOT "Morning" auto'} />
          <div className="st-props">
            <button className="primary st-apply" onClick={applyScript}>Apply script → nodes</button>
            <button className="st-fromgraph" onClick={() => { setScript(toScript(S().doc.scene.story ?? emptyStory(), S().doc.scene)); setScriptErr([]); }}>Reload from nodes</button>
            {scriptErr.length ? <div className="warn st-script-err">{scriptErr.map((e) => <div key={e}>{e}</div>)}</div> : null}
            <p className="dim">SHOT "name" 4s | auto [camera x y zoom z] [show A, B]<br />Object moveTo x y 2s · moveBy · jump h · shake a · spin deg · scaleTo s · grow · fadeIn · fadeOut · appear · disappear<br />SAY [Who] "text" 2s [bubble]<br />CAMERA move x y zoom z 2s · zoom z · pan dx dy · shake a<br />TRANSITION fade | flash | dip | cut 0.5s<br />Indented lines belong to the shot; "then" waits for the line above; "at 1s" adds a delay; ease | linear | hold.</p>
            {msg ? <p className="st-msg">{msg}</p> : null}
          </div>
        </div>
      )}
    </div>
  );
}
// node ids in story order (shots / transitions along the chain, each shot's actions depth first) - the order parseScript lays out
function orderOf(st: Story): string[] {
  const out: string[] = [], seen = new Set<string>();
  const by = new Map(st.nodes.map((n) => [n.id, n])), hasIn = new Set(st.links.filter((l) => l.port === "next").map((l) => l.to));
  const starts = st.nodes.filter((n) => (n.kind === "shot" || n.kind === "transition") && !hasIn.has(n.id)).sort((a, b) => a.x - b.x || a.y - b.y);
  const walkA = (id: string) => { if (seen.has(id) || !by.has(id)) return; seen.add(id); out.push(id); for (const l of st.links) if (l.from === id && l.port === "then") walkA(l.to); };
  for (const s0 of starts) { let c: string | undefined = s0.id; while (c && !seen.has(c)) { seen.add(c); out.push(c); for (const l of st.links) if (l.from === c && l.port === "do") walkA(l.to); c = st.links.find((l) => l.from === c && l.port === "next")?.to; } }
  return out;
}
