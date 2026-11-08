import { useEffect, useMemo, useRef, useState } from "react";
import { SR, type Anim, type Pose } from "../core/sr";
import { useStore } from "./store";

// tiny 2D drawing of a pose for thumbnails
function drawThumb(c: HTMLCanvasElement, pose: Pose) {
  const P = SR.CHAR_TYPES.man;
  const sol = SR.solve(pose, P);
  const ctx = c.getContext("2d")!;
  const W = c.width, H = c.height;
  ctx.clearRect(0, 0, W, H);
  const pts = sol.pts;
  let minX = 1e9, maxX = -1e9, minY = 1e9;
  for (const k of Object.keys(pts)) { minX = Math.min(minX, pts[k][0]); maxX = Math.max(maxX, pts[k][0]); minY = Math.min(minY, pts[k][1]); }
  minY -= P.headR;
  const span = Math.max(maxX - minX + 2 * P.headR, -minY, 10);
  const sc = Math.min((W - 10) / span, (H - 10) / Math.max(-minY, 10));
  const ox = W / 2 - ((minX + maxX) / 2) * sc, oy = H - 5;
  const X = (p: number[]) => [ox + p[0] * sc, oy + p[1] * sc];
  const line = (list: number[][], col: string) => {
    ctx.strokeStyle = col; ctx.lineWidth = Math.max(1.6, 8 * sc); ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.beginPath(); list.forEach((p, i) => { const q = X(p); if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); }); ctx.stroke();
  };
  line([pts.chest, pts.elbowL, pts.handL], "#9aa0aa"); line([pts.hip, pts.kneeL, pts.ankleL, pts.toeL], "#9aa0aa");
  line([pts.hip, pts.chest, pts.neckTop], "#e8e8ea");
  const h = X(pts.headC);
  ctx.beginPath(); ctx.arc(h[0], h[1], P.headR * sc, 0, Math.PI * 2); ctx.fillStyle = "#2a2d34"; ctx.fill(); ctx.lineWidth = Math.max(1.6, 8 * sc); ctx.strokeStyle = "#e8e8ea"; ctx.stroke();
  line([pts.hip, pts.kneeR, pts.ankleR, pts.toeR], "#e8e8ea"); line([pts.chest, pts.elbowR, pts.handR], "#e8e8ea");
}

function Thumb({ pose }: { pose: Pose }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = ref.current!;
    const io = new IntersectionObserver((ents) => { if (ents[0].isIntersecting) { drawThumb(el, pose); io.disconnect(); } });
    io.observe(el);
    return () => io.disconnect();
  }, [pose]);
  return <canvas ref={ref} width={72} height={80} />;
}

type Item = { kind: "pose"; it: Pose } | { kind: "anim"; it: Anim };

export default function Library() {
  const [tab, setTab] = useState<"anim" | "pose">("anim");
  const [cat, setCat] = useState("All");
  const [q, setQ] = useState("");
  const custom = useStore((s) => s.project.customPoses);
  const addClip = useStore((s) => s.addClip);
  const hasChar = useStore((s) => s.project.layers.some((l) => l.kind === "character" || l.kind === "rig"));

  const cats = tab === "anim" ? SR.ANIM_CATS.map((c) => c.name) : SR.POSE_CATS.map((c) => c.name).concat(custom.length ? ["My Poses"] : []);
  const items: Item[] = useMemo(() => {
    let list: (Pose | Anim)[];
    if (tab === "anim") list = cat === "All" ? SR.allAnims() : (SR.ANIM_CATS.find((c) => c.name === cat)?.anims || []);
    else if (cat === "My Poses") list = custom;
    else list = cat === "All" ? SR.allPoses(custom) : (SR.POSE_CATS.find((c) => c.name === cat)?.poses || []);
    if (q.trim()) list = tab === "anim" ? SR.search<Anim>(SR.allAnims(), q) : SR.search<Pose>(SR.allPoses(custom), q);
    return list.map((it) => (tab === "anim" ? { kind: "anim", it: it as Anim } : { kind: "pose", it: it as Pose }));
  }, [tab, cat, q, custom]);

  function add(x: Item) {
    if (x.kind === "anim") addClip("anim", x.it.id, (x.it as Anim & { custom?: boolean }).custom ? x.it : undefined);
    else addClip("pose", x.it.id || "", x.it.cat === "Custom" ? x.it : undefined);
  }
  const thumbPose = (x: Item): Pose => (x.kind === "pose" ? x.it : x.it.keys[Math.floor(x.it.keys.length / 2)][1]);

  return (
    <div className="library panel">
      <div className="tabs">
        <button className={tab === "anim" ? "on" : ""} onClick={() => { setTab("anim"); setCat("All"); }}>Animations</button>
        <button className={tab === "pose" ? "on" : ""} onClick={() => { setTab("pose"); setCat("All"); }}>Poses</button>
      </div>
      <input className="search" placeholder={"Search " + (tab === "anim" ? "164 animations" : "665 poses") + "…"} value={q} onChange={(e) => setQ(e.target.value)} />
      <select value={cat} onChange={(e) => setCat(e.target.value)} disabled={!!q.trim()}>
        <option>All</option>
        {cats.map((c) => <option key={c}>{c}</option>)}
      </select>
      <div className="count">{items.length} {items.length === 1 ? "item" : "items"} · click to add at playhead{hasChar ? "" : " (add a character first)"}</div>
      <div className="grid">
        {items.slice(0, 400).map((x) => (
          <div key={x.kind + (x.it.id || x.it.n)} className="item" title={x.it.n + (x.it.cat ? " — " + x.it.cat : "")} onClick={() => add(x)}>
            <Thumb pose={thumbPose(x)} />
            <div className="name">{x.it.n}</div>
          </div>
        ))}
        {items.length > 400 && <div className="more">Showing 400 of {items.length}: refine with search or a category</div>}
      </div>
    </div>
  );
}
