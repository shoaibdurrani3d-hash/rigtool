// Physics panels (11B), like Blender's Physics / Collision / Bake panels: a rigid body, its collider, impact
// modifiers (breakable, bouncy, soft, sticky) each limited to a zone if wanted, zones drawn on the object, and the
// bake (rate, range, simplify, channels) that writes it all into keys.
import { useEffect, useRef, useState } from "react";
import { usePanelStore } from "./store";
import { Check, Num } from "./controls";
import { defaultBake, defaultPhysics, newModifier, newZone } from "../engine/bake";
import type { Animated, BakeOpts, Layer, PhysicsSettings, PhysModifier, PhysZone, PropLayer } from "../engine/types";
import { drawAppearance } from "../vector/stroke";
import { appearanceAt } from "../vector/animate";

const MOD_LABEL: Record<PhysModifier["kind"], string> = { breakable: "Breakable", bouncy: "Bouncy (trampoline)", soft: "Soft (give, no break)", sticky: "Sticky (stops dead)", softbody: "Soft body (Jolt: a sheet that gives and throws back)" };

export function PhysicsPanel({ L }: { L: PropLayer | Animated }) {
  const s = usePanelStore();
  const isChar = L.kind === "character" || L.kind === "rig";
  const kind = isChar ? "character" : (L as PropLayer).model ? "model" : "prop";
  const P = (L as { physics?: PhysicsSettings }).physics;
  const [open, setOpen] = useState(!!P);
  const set = (fn: (q: PhysicsSettings) => void) => s.updateLayer(L.id, (l) => { const o = l as { physics?: PhysicsSettings }; o.physics = JSON.parse(JSON.stringify(o.physics || defaultPhysics(kind))); fn(o.physics!); });
  if (!isChar && ((L as PropLayer).fx || (L as PropLayer).cloth || (L as PropLayer).model?.env)) return null;
  return (
    <div className="phys-panel">
      <h5 className="fold" onClick={() => setOpen(!open)}>{open ? "▾" : "▸"} Physics {P && P.body !== "off" ? <small>· {P.body}</small> : null}</h5>
      {open && (
        <>
          <div className="prop"><span className="lbl">Rigid body</span>
            <select className="phys-body" value={P?.body || "off"} onChange={(e) => set((q) => { q.body = e.target.value as PhysicsSettings["body"]; })}>
              <option value="off">Off</option><option value="dynamic">Dynamic (falls, is pushed)</option><option value="static">Static (never moves)</option><option value="animated">Animated (follows its keys, pushes)</option>
            </select>
          </div>
          {P && P.body !== "off" && (
            <>
              <Num label="Mass kg" value={P.mass} min={0.05} max={500} step={0.1} onChange={(v) => set((q) => { q.mass = v; })} />
              <Num label="Bounce" value={P.bounce} min={0} max={1} step={0.01} onChange={(v) => set((q) => { q.bounce = v; })} />
              <Num label="Friction" value={P.friction} min={0} max={1} step={0.01} onChange={(v) => set((q) => { q.friction = v; })} />
              <Num label="Air drag" value={P.drag} min={0} max={3} step={0.01} onChange={(v) => set((q) => { q.drag = v; })} />
              {P.body === "dynamic" && (
                <>
                  <div className="prop"><span className="lbl">Takes over</span>
                    <select value={P.start} onChange={(e) => set((q) => { q.start = e.target.value as PhysicsSettings["start"]; if (q.start === "time" && q.t0 === undefined) q.t0 = s.time; })}>
                      <option value="start">From the start</option><option value="time">At a time (its keys until then)</option><option value="contact">When it first touches something</option>
                    </select>
                  </div>
                  {P.start === "time" && <div className="prop"><span className="lbl">At</span><input type="number" step={0.01} value={P.t0 ?? 0} onChange={(e) => set((q) => { q.t0 = Number(e.target.value); })} /><button className="mini" onClick={() => set((q) => { q.t0 = Math.round(s.time * 1000) / 1000; })}>Playhead</button></div>}
                  <div className="prop"><span className="lbl">Push m/s</span>
                    {[0, 1, 2].map((i) => <input key={i} type="number" step={0.1} className="num3" title={["right", "up", "away"][i]} value={P.vel0?.[i] ?? 0} onChange={(e) => set((q) => { const v = [...(q.vel0 || [0, 0, 0])] as [number, number, number]; v[i] = Number(e.target.value); q.vel0 = v; })} />)}
                  </div>
                </>
              )}
              <h6>Collider</h6>
              <div className="prop"><span className="lbl">Shape</span>
                <select value={P.collider.shape} onChange={(e) => set((q) => { q.collider.shape = e.target.value as PhysicsSettings["collider"]["shape"]; })}>
                  <option value="auto">Auto (its box)</option><option value="box">Box</option><option value="sphere">Sphere</option><option value="capsule">Capsule</option>{kind === "model" && <option value="mesh">Mesh (its own parts)</option>}
                </select>
              </div>
              <div className="prop"><span className="lbl">Size m</span>
                {[0, 1, 2].map((i) => <input key={i} type="number" step={0.05} min={0} className="num3" title={["width (0 = from the object)", "height", "depth"][i]} value={P.collider.size?.[i] ?? 0} onChange={(e) => set((q) => { const v = [...(q.collider.size || [0, 0, 0])] as [number, number, number]; v[i] = Math.max(0, Number(e.target.value)); q.collider.size = v; })} />)}
              </div>
              <Check label="Show the collider" value={!!P.collider.show} onChange={(v) => set((q) => { q.collider.show = v; })} />
              {isChar && (
                <>
                  <h6>Character</h6>
                  <Check label="Breaks breakable things it hits (else bounces off)" value={P.breaks !== false} onChange={(v) => set((q) => { q.breaks = v; })} />
                  <div className="prop"><span className="lbl">Hard landing</span>
                    <select value={P.land || "ragdoll"} onChange={(e) => set((q) => { q.land = e.target.value as "ragdoll" | "feet"; })}><option value="ragdoll">Goes limp (ragdoll)</option><option value="feet">Lands on its feet</option></select>
                  </div>
                </>
              )}
              {!isChar && <Modifiers P={P} set={set} />}
              {!isChar && <Zones L={L as PropLayer} P={P} set={set} />}
            </>
          )}
          <BakePanel compact />
        </>
      )}
    </div>
  );
}

function Modifiers({ P, set }: { P: PhysicsSettings; set: (fn: (q: PhysicsSettings) => void) => void }) {
  const zones = P.zones || [];
  const zoneSel = (m: PhysModifier, i: number) => (
    <div className="prop"><span className="lbl">Where</span>
      <select value={m.zone || ""} onChange={(e) => set((q) => { q.modifiers[i] = { ...q.modifiers[i], zone: e.target.value || undefined } as PhysModifier; })}>
        <option value="">Everywhere on it</option>{zones.map((z, k) => <option key={z.id} value={z.id}>Zone {k + 1} ({z.shape})</option>)}
      </select>
    </div>
  );
  return (
    <>
      <h6>Impact modifiers</h6>
      {P.modifiers.map((m, i) => (
        <div key={i} className="phys-mod">
          <div className="phys-mod-head">
            <label><input type="checkbox" checked={m.on} onChange={(e) => set((q) => { q.modifiers[i] = { ...q.modifiers[i], on: e.target.checked } as PhysModifier; })} /> {MOD_LABEL[m.kind]}</label>
            <button className="mini" title="Move up" disabled={!i} onClick={() => set((q) => { const [x] = q.modifiers.splice(i, 1); q.modifiers.splice(i - 1, 0, x); })}>↑</button>
            <button className="mini" title="Remove" onClick={() => set((q) => { q.modifiers.splice(i, 1); })}>×</button>
          </div>
          {m.kind === "breakable" && <>
            <Num label="Strength m/s" value={m.strength} min={0.2} max={30} step={0.1} onChange={(v) => set((q) => { (q.modifiers[i] as typeof m).strength = v; })} />
            <Num label="Pieces" value={m.pieces} min={3} max={30} step={1} onChange={(v) => set((q) => { (q.modifiers[i] as typeof m).pieces = Math.round(v); })} />
            <Num label="Hitter keeps" value={m.keepSpeed} min={0} max={1} step={0.05} onChange={(v) => set((q) => { (q.modifiers[i] as typeof m).keepSpeed = v; })} />
          </>}
          {m.kind === "bouncy" && <>
            <Num label="Rebound" value={m.rebound} min={0} max={2} step={0.01} onChange={(v) => set((q) => { (q.modifiers[i] as typeof m).rebound = v; })} />
            <Num label="Squash" value={m.squash} min={0} max={0.8} step={0.01} onChange={(v) => set((q) => { (q.modifiers[i] as typeof m).squash = v; })} />
          </>}
          {m.kind === "soft" && <>
            <Num label="Give" value={m.give} min={0} max={1} step={0.01} onChange={(v) => set((q) => { (q.modifiers[i] as typeof m).give = v; })} />
            <Num label="Wobble" value={m.wobble} min={0} max={1} step={0.01} onChange={(v) => set((q) => { (q.modifiers[i] as typeof m).wobble = v; })} />
          </>}
          {m.kind === "softbody" && <>
            <div className="hint">Its top becomes a cloth sheet pinned at the rim (Jolt): it sags under what lands and throws it back. Tip: stiffer = a harder, higher bounce; more damping = it settles sooner.</div>
            <Num label="Stiffness" value={m.stiffness} min={0} max={1} step={0.01} onChange={(v) => set((q) => { (q.modifiers[i] as typeof m).stiffness = v; })} />
            <Num label="Damping" value={m.damping} min={0} max={1} step={0.01} onChange={(v) => set((q) => { (q.modifiers[i] as typeof m).damping = v; })} />
            <Num label="Sheet mass kg" value={m.mass} min={0.5} max={60} step={0.5} onChange={(v) => set((q) => { (q.modifiers[i] as typeof m).mass = v; })} />
            <Num label="Detail (cells)" value={m.res} min={6} max={24} step={1} onChange={(v) => set((q) => { (q.modifiers[i] as typeof m).res = v; })} />
          </>}
          {m.kind !== "softbody" && zoneSel(m, i)}
        </div>
      ))}
      <div className="prop"><span className="lbl">Add</span>
        <select className="phys-add-mod" value="" onChange={(e) => { const k = e.target.value as PhysModifier["kind"]; if (k) set((q) => { q.modifiers.push(newModifier(k)); }); }}>
          <option value="">Modifier…</option>{(Object.keys(MOD_LABEL) as PhysModifier["kind"][]).map((k) => <option key={k} value={k}>{MOD_LABEL[k]}</option>)}
        </select>
      </div>
    </>
  );
}

function Zones({ L, P, set }: { L: PropLayer; P: PhysicsSettings; set: (fn: (q: PhysicsSettings) => void) => void }) {
  const s = usePanelStore();
  const zones = P.zones || [];
  const [sel, setSel] = useState(0);
  const z = zones[Math.min(sel, zones.length - 1)];
  const masks = s.project.layers.filter((l): l is Layer => (l.kind === "shape" || l.kind === "image") && l.id !== L.id);
  const zset = (fn: (q: PhysZone) => void) => set((q) => { const i = Math.min(sel, (q.zones || []).length - 1); if (q.zones && q.zones[i]) fn(q.zones[i]); });
  return (
    <>
      <h6>Zones <small>where the modifiers work</small></h6>
      <div className="seg phys-zone-add">{(["circle", "rect", "path", "mask"] as const).map((k) => <button key={k} onClick={() => { set((q) => { q.zones = [...(q.zones || []), newZone(k)]; }); setSel(zones.length); }}>+ {k === "rect" ? "Rectangle" : k === "path" ? "Draw" : k === "mask" ? "Mask layer" : "Circle"}</button>)}</div>
      {zones.length > 0 && (
        <>
          <div className="seg">{zones.map((q, i) => <button key={q.id} className={i === sel ? "on" : ""} onClick={() => setSel(i)}>Zone {i + 1}</button>)}</div>
          {z && <>
            <ZoneEditor L={L} z={z} onChange={(nz) => zset((q) => Object.assign(q, nz))} />
            {z.shape === "mask" && <div className="prop"><span className="lbl">Mask</span><select value={z.mask || ""} onChange={(e) => zset((q) => { q.mask = e.target.value || undefined; })}><option value="">Pick a layer…</option>{masks.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></div>}
            <Num label="Strength" value={z.strength} min={0} max={1} step={0.01} onChange={(v) => zset((q) => { q.strength = v; })} />
            <Num label="Soft edge" value={z.falloff} min={0} max={0.5} step={0.01} onChange={(v) => zset((q) => { q.falloff = v; })} />
            <Check label="Invert (everywhere but the zone)" value={!!z.invert} onChange={(v) => zset((q) => { q.invert = v; })} />
            <button className="mini" onClick={() => { const id = z.id; set((q) => { q.zones = (q.zones || []).filter((x) => x.id !== id); q.modifiers = q.modifiers.map((m) => (m.zone === id ? { ...m, zone: undefined } : m)) as PhysModifier[]; }); setSel(0); }}>Remove zone</button>
          </>}
        </>
      )}
    </>
  );
}

// the object's front view with the zone on it: drag to move, the corner handle to size, click to add outline points
function ZoneEditor({ L, z, onChange }: { L: PropLayer; z: PhysZone; onChange: (z: Partial<PhysZone>) => void }) {
  const cv = useRef<HTMLCanvasElement>(null);
  const [art, setArt] = useState<HTMLCanvasElement | null>(null);
  const W = 230, aspect = L.model ? 1 : Math.max(0.25, Math.min(3, L.h / Math.max(1, L.w))), H = Math.round(W * aspect);
  useEffect(() => {
    let dead = false;
    if (L.model) { void import("../engine/models").then(async (M) => { await M.loadModel(L.model!.src); if (!dead) setArt(M.frontView(L.model!.src, 256)); }); }
    else {
      const c = document.createElement("canvas"); c.width = W; c.height = H;
      const x = c.getContext("2d")!; x.scale(W / Math.max(1, L.w), H / Math.max(1, L.h));
      const loads: Promise<void>[] = [];
      for (const it of L.items) {
        if (it.kind === "vector") drawAppearance(x, it.paths, appearanceAt(it.appearance, 0), { scale: 1 });
        else loads.push(new Promise((res) => { const im = new Image(); im.onload = () => { x.save(); x.transform(...it.m); x.drawImage(im, 0, 0, it.w, it.h); x.restore(); res(); }; im.onerror = () => res(); im.src = it.src; }));
      }
      void Promise.all(loads).then(() => { if (!dead) setArt(c); });
    }
    return () => { dead = true; };
  }, [L.id, L.model?.src, L.items, W, H]);
  useEffect(() => {
    const c = cv.current; if (!c) return;
    const x = c.getContext("2d")!; x.clearRect(0, 0, W, H);
    x.fillStyle = "#2a2e38"; x.fillRect(0, 0, W, H);
    if (art) { const k = Math.min(W / art.width, H / art.height); x.drawImage(art, (W - art.width * k) / 2, (H - art.height * k) / 2, art.width * k, art.height * k); }
    x.strokeStyle = "#ffd640"; x.fillStyle = "rgba(255,214,64,0.25)"; x.lineWidth = 2;
    x.beginPath();
    if (z.shape === "circle") x.ellipse(z.x * W, z.y * H, (z.w / 2) * W, (z.h / 2) * H, 0, 0, Math.PI * 2);
    else if (z.shape === "rect") x.rect((z.x - z.w / 2) * W, (z.y - z.h / 2) * H, z.w * W, z.h * H);
    else if (z.shape === "path" && z.points) z.points.forEach(([u, v], i) => (i ? x.lineTo(u * W, v * H) : x.moveTo(u * W, v * H)));
    x.closePath(); if (z.invert) { x.rect(W, 0, -W, H); } x.fill("evenodd"); x.stroke();
    x.fillStyle = "#ffd640";
    if (z.shape === "circle" || z.shape === "rect") x.fillRect((z.x + z.w / 2) * W - 4, (z.y + z.h / 2) * H - 4, 8, 8);
    if (z.shape === "path") for (const [u, v] of z.points || []) x.fillRect(u * W - 3, v * H - 3, 6, 6);
    if (z.shape === "mask") { x.fillStyle = "#cfd3dc"; x.font = "11px sans-serif"; x.fillText("the mask layer's filled area", 8, H - 8); }
  });
  const down = (e: React.MouseEvent) => {
    const r = cv.current!.getBoundingClientRect(), u0 = (e.clientX - r.left) / W, v0 = (e.clientY - r.top) / H;
    const near = (u: number, v: number) => Math.hypot((u - u0) * W, (v - v0) * H) < 8;
    let mode: "move" | "size" | "pt" = "move", pi = -1;
    if ((z.shape === "circle" || z.shape === "rect") && near(z.x + z.w / 2, z.y + z.h / 2)) mode = "size";
    if (z.shape === "path") {
      pi = (z.points || []).findIndex(([u, v]) => near(u, v));
      if (pi < 0) { onChange({ points: [...(z.points || []), [u0, v0]] }); return; }
      if (e.altKey) { onChange({ points: (z.points || []).filter((_, i) => i !== pi) }); return; }
      mode = "pt";
    }
    const z0 = { ...z, points: z.points ? z.points.map((q) => [...q] as [number, number]) : undefined };
    const mv = (ev: MouseEvent) => {
      const du = (ev.clientX - e.clientX) / W, dv = (ev.clientY - e.clientY) / H;
      if (mode === "size") onChange({ w: Math.max(0.03, z0.w + du * 2), h: Math.max(0.03, z0.h + dv * 2) });
      else if (mode === "pt" && z0.points) { const P = z0.points.map((q) => [...q] as [number, number]); P[pi] = [z0.points[pi][0] + du, z0.points[pi][1] + dv]; onChange({ points: P }); }
      else if (z.shape === "path" && z0.points) onChange({ points: z0.points.map(([u, v]) => [u + du, v + dv] as [number, number]) });
      else onChange({ x: z0.x + du, y: z0.y + dv });
    };
    const up = () => { window.removeEventListener("mousemove", mv); window.removeEventListener("mouseup", up); };
    window.addEventListener("mousemove", mv); window.addEventListener("mouseup", up);
  };
  return (
    <div className="zone-ed">
      <canvas ref={cv} width={W} height={H} onMouseDown={down} />
      <div className="hint">{z.shape === "path" ? "Click to add points, drag them, Alt+click removes one." : z.shape === "mask" ? "Pick a shape or picture layer below." : "Drag to move, the corner square to size it."}</div>
    </div>
  );
}

export function BakePanel({ compact }: { compact?: boolean }) {
  const s = usePanelStore(), p = s.project;
  const o: BakeOpts = { ...defaultBake(p), ...(p.bake?.opts || {}) };
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState<string[]>(p.bake?.last?.notes || []);
  const setO = (patch: Partial<BakeOpts>) => s.commit((q) => { q.bake = { ...(q.bake || {}), opts: { ...o, ...patch } }; });
  const bodies = p.layers.filter((l) => (l as { physics?: PhysicsSettings }).physics?.body && (l as { physics?: PhysicsSettings }).physics!.body !== "off").length;
  return (
    <div className="bake-panel">
      <h6>Bake {compact ? <small>(the whole scene)</small> : null}</h6>
      <div className="prop"><span className="lbl">Frames</span>
        <input type="number" className="num3" step={1} value={Math.round(o.t0 * p.fps)} onChange={(e) => setO({ t0: Math.max(0, Number(e.target.value) / p.fps) })} />
        <span>to</span><input type="number" className="num3" step={1} value={Math.round(o.t1 * p.fps)} onChange={(e) => setO({ t1: Math.max(o.t0 + 1 / p.fps, Number(e.target.value) / p.fps) })} />
      </div>
      <div className="prop"><span className="lbl">A key every</span>
        <select className="bake-every" value={o.every} onChange={(e) => setO({ every: Number(e.target.value) })}>{[1, 2, 3, 4, 6, 8, 12].map((n) => <option key={n} value={n}>{n === 1 ? "frame" : n + " frames"} ({Math.round((p.fps / n) * 10) / 10} a second)</option>)}</select>
      </div>
      <Num label="Simplify" value={o.tolerance} min={0} max={10} step={0.1} onChange={(v) => setO({ tolerance: v })} />
      <div className="prop"><span className="lbl">Solver</span>
        <select className="bake-solver" value={o.solver || "jolt"} onChange={(e) => setO({ solver: e.target.value as "jolt" | "classic" })}>
          <option value="jolt">Jolt (rigid + soft bodies, force fields)</option>
          <option value="classic">Built-in (simple, older scenes)</option>
        </select>
      </div>
      {(o.solver || "jolt") === "jolt" && <div className="prop"><span className="lbl">Substeps</span>
        <select className="bake-substeps" value={o.substeps || 120} onChange={(e) => setO({ substeps: Number(e.target.value) })} title="Physics steps per second: more = fast, thin things are hit more exactly (slower to bake)">{[60, 120, 240, 480].map((n) => <option key={n} value={n}>{n} a second</option>)}</select>
      </div>}
      <div className="prop"><span className="lbl">Bake</span>
        <label><input type="checkbox" checked={o.channels.pos} onChange={(e) => setO({ channels: { ...o.channels, pos: e.target.checked } })} /> position</label>
        <label><input type="checkbox" checked={o.channels.rot} onChange={(e) => setO({ channels: { ...o.channels, rot: e.target.checked } })} /> rotation</label>
      </div>
      {(p.shots?.length || 0) > 0 && <Check label="Shot cameras follow the baked motion" value={o.reframe !== false} onChange={(v) => setO({ reframe: v })} />}
      <div className="prop">
        <button className="bake-go" disabled={busy || !bodies} onClick={async () => { setBusy(true); try { setMsg(await s.bakePhysics()); } finally { setBusy(false); } }}>{busy ? "Baking…" : p.bake?.last ? "Bake again" : "Bake physics"}</button>
        <button className="bake-clear" disabled={!p.bake?.last} onClick={() => { s.clearBake(); setMsg([]); }}>Clear bake</button>
      </div>
      {!bodies && <div className="hint">Give objects a rigid body (Physics) to bake them.</div>}
      {msg.length > 0 && <div className="hint bake-notes">{msg.map((m, i) => <div key={i}>{m}</div>)}</div>}
    </div>
  );
}
