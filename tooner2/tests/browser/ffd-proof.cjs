// V6 FFD proof video (plan rev 2, step 3): in the app (WebGL), frame by frame -> OUT/*.png (+ ffmpeg -> mp4)
// (A) the same lattice moves on the OLD cage (A5 Lattice, Bezier) and the NEW FFD (the art sticks to its points): head lunge, head up
// (B) library clips on sample objects; (C) on a character: a walk without / with FFD.   OUT=dir node tests/browser/ffd-proof.cjs
const { chromium } = require("playwright"), fs = require("fs"), path = require("path"), { execSync } = require("child_process");
const OUT = process.env.OUT || "ffd-proof", URL = process.env.URL || "http://localhost:5200/", ONLY = process.env.ONLY || "ABC";
fs.mkdirSync(OUT, { recursive: true });
const DINO = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 260">
<path d="M250 168 C 320 160, 380 146, 416 112 C 396 162, 336 200, 262 206 Z" fill="#5aa84a" stroke="#1f3a1a" stroke-width="4"/>
<path d="M238 190 L272 190 L278 250 L232 250 Z" fill="#4c9640" stroke="#1f3a1a" stroke-width="4"/>
<ellipse cx="220" cy="168" rx="82" ry="56" fill="#5aa84a" stroke="#1f3a1a" stroke-width="4"/>
<ellipse cx="204" cy="186" rx="52" ry="30" fill="#e9d48c" stroke="#1f3a1a" stroke-width="3"/>
<path d="M168 196 L200 196 L206 250 L162 250 Z" fill="#5aa84a" stroke="#1f3a1a" stroke-width="4"/>
<path d="M186 142 C 158 114, 140 96, 128 84 L 156 70 C 170 90, 196 114, 222 128 Z" fill="#5aa84a" stroke="#1f3a1a" stroke-width="4"/>
<path d="M58 84 L152 84 L152 96 L58 96 Z" fill="#7a1020"/>
<path d="M60 94 L 152 94 C 152 112, 122 128, 82 120 C 66 117, 58 106, 60 94 Z" fill="#5aa84a" stroke="#1f3a1a" stroke-width="4"/>
<path d="M38 60 C 58 28, 122 22, 162 48 C 174 58, 168 82, 152 86 L 62 86 C 46 86, 34 76, 38 60 Z" fill="#5aa84a" stroke="#1f3a1a" stroke-width="4"/>
<path d="M70 86 l7 10 l7 -10 Z M94 86 l7 10 l7 -10 Z M118 86 l7 10 l7 -10 Z" fill="#fff"/>
<circle cx="112" cy="50" r="11" fill="#fff" stroke="#1f3a1a" stroke-width="3"/><circle cx="108" cy="50" r="5" fill="#1f3a1a"/>
<path d="M176 176 l -24 14 l 6 7 l 24 -12 Z" fill="#5aa84a" stroke="#1f3a1a" stroke-width="3"/>
<ellipse cx="236" cy="142" rx="14" ry="9" fill="#8fd06b"/><ellipse cx="262" cy="160" rx="10" ry="7" fill="#8fd06b"/></svg>`;
const BLOB = (c1, c2) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 220">
<rect x="12" y="22" width="176" height="192" rx="84" fill="${c1}" stroke="${c2}" stroke-width="5"/>
<ellipse cx="62" cy="70" rx="20" ry="28" fill="#fff" opacity="0.55"/>
<ellipse cx="78" cy="112" rx="9" ry="12" fill="#2a1606"/><ellipse cx="124" cy="112" rx="9" ry="12" fill="#2a1606"/>
<path d="M82 146 C 92 160, 112 160, 122 146" fill="none" stroke="#2a1606" stroke-width="6" stroke-linecap="round"/></svg>`;
const MUG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 240">
<path d="M150 80 C 215 80, 215 180, 150 180 L 150 160 C 190 160, 190 100, 150 100 Z" fill="#e8eef2" stroke="#6b7a86" stroke-width="5"/>
<path d="M30 60 L160 60 L152 228 L38 228 Z" fill="#f2b632" stroke="#8a5a10" stroke-width="5"/>
<path d="M48 80 L62 80 L58 210 L52 210 Z" fill="#fff" opacity="0.5"/>
<circle cx="45" cy="52" r="24" fill="#fffaf0" stroke="#c9b48a" stroke-width="3"/><circle cx="84" cy="42" r="28" fill="#fffaf0" stroke="#c9b48a" stroke-width="3"/><circle cx="125" cy="46" r="26" fill="#fffaf0" stroke="#c9b48a" stroke-width="3"/><circle cx="150" cy="58" r="18" fill="#fffaf0" stroke="#c9b48a" stroke-width="3"/>
<ellipse cx="80" cy="150" rx="7" ry="9" fill="#5a3606"/><ellipse cx="114" cy="150" rx="7" ry="9" fill="#5a3606"/><path d="M84 176 C 92 186, 106 186, 112 176" fill="none" stroke="#5a3606" stroke-width="5" stroke-linecap="round"/></svg>`;

(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1920, height: 1080 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(() => { try { localStorage.setItem("t2.charMode", "object"); } catch {} });
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 30000 });
  const S = (f, a) => p.evaluate(f, a);
  // build a scene: objects = [{ id, svg, x, y, scale }] -> each a group of path shapes (feet / bottom at y)
  const build = (objs, frames) => S(([objs, frames]) => {
    const T = window.__t2, st = T.useApp.getState(), nodes = {}, root = [];
    for (const o of objs) {
      const parts = T.ffd.svgParts(o.svg); let y1 = -Infinity, x0 = Infinity, x1 = -Infinity;
      for (const q of parts) { const nums = q.d.match(/-?\d+(\.\d+)?/g).map(Number); for (let i = 0; i + 1 < nums.length; i += 2) { x0 = Math.min(x0, nums[i]); x1 = Math.max(x1, nums[i]); y1 = Math.max(y1, nums[i + 1]); } }
      const kids = parts.map((q, i) => { const id = o.id + "_" + i; nodes[id] = { id, kind: "shape", name: q.name || id, parent: o.id, visible: true, locked: false, opacity: q.opacity ?? 1, depth: 1, t: { x: -(x0 + x1) / 2, y: -y1, rot: 0, sx: 1, sy: 1 }, geom: { type: "path", d: q.d }, fill: q.fill, stroke: q.stroke }; return id; });
      nodes[o.id] = { id: o.id, kind: "group", name: o.name || o.id, parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: o.x, y: o.y, rot: 0, sx: o.scale ?? 1, sy: o.scale ?? 1 }, children: kids }; root.push(o.id);
    }
    st.loadDoc({ ...st.doc, scene: { ...st.doc.scene, frame: { w: 1920, h: 1080, bg: "#f3efe6" }, nodes, root, lights: [], autoLights: false, mods: [], sun: undefined, mapLight: undefined, anim: { fps: 24, frames, tracks: {} } } });
  }, [objs, frames]);
  const view = () => S(() => { const s = window.__t2.useApp.getState(), r = document.querySelector(".t2-gl").getBoundingClientRect(); s.select([]); s.setView({ cx: 960, cy: 540, zoom: Math.min(r.width / 1920, r.height / 1080) * 0.98 }); });
  // the lattice drawn over the canvas (world box corners of each object + its point moves in box units)
  const lattice = (L) => S((L) => { document.querySelectorAll(".ffdproof-lat").forEach((e) => e.remove()); const r = document.querySelector(".t2-gl").getBoundingClientRect(), ns = "http://www.w3.org/2000/svg", sv = document.createElementNS(ns, "svg");
    sv.setAttribute("class", "ffdproof-lat"); sv.style.cssText = `position:fixed;left:0;top:0;width:100vw;height:100vh;z-index:98;pointer-events:none`;
    for (const l of L) { const P = []; for (let j = 0; j < l.ny; j++) for (let i = 0; i < l.nx; i++) { const k = (j * l.nx + i) * 2, u = i / (l.nx - 1) + l.pts[k], v = j / (l.ny - 1) + l.pts[k + 1]; P.push(window.__t2.worldToClient(l.x0 + u * (l.x1 - l.x0), l.y0 + v * (l.y1 - l.y0))); }
      let d = ""; for (let j = 0; j < l.ny; j++) d += "M" + P.slice(j * l.nx, j * l.nx + l.nx).map((q) => q.join(" ")).join(" L"); for (let i = 0; i < l.nx; i++) d += "M" + P.filter((_, k) => k % l.nx === i).map((q) => q.join(" ")).join(" L");
      const pa = document.createElementNS(ns, "path"); pa.setAttribute("d", d); pa.setAttribute("fill", "none"); pa.setAttribute("stroke", "#3d7fe0"); pa.setAttribute("stroke-width", "1.5"); sv.appendChild(pa);
      for (const q of P) { const c = document.createElementNS(ns, "rect"); c.setAttribute("x", q[0] - 4); c.setAttribute("y", q[1] - 4); c.setAttribute("width", 8); c.setAttribute("height", 8); c.setAttribute("fill", "#fff"); c.setAttribute("stroke", "#3d7fe0"); c.setAttribute("stroke-width", "1.5"); sv.appendChild(c); } }
    document.body.appendChild(sv); }, L);
  const labels = (L) => S((L) => { document.querySelectorAll(".ffdproof-lab").forEach((e) => e.remove()); for (const l of L) { const [x, y] = window.__t2.worldToClient(l.x, l.y), d = document.createElement("div"); d.className = "ffdproof-lab"; d.textContent = l.t; d.style.cssText = `position:fixed;left:${x}px;top:${y}px;transform:translateX(-50%);font:600 ${l.big ? 22 : 17}px system-ui;color:${l.c || "#222"};background:#ffffffd0;padding:3px 10px;border-radius:8px;z-index:99;pointer-events:none;white-space:nowrap`; document.body.appendChild(d); } }, L);
  await p.addStyleTag({ content: ".tool-badge, .t2-msg, .toast { display: none !important }" });
  const box = await p.locator(".t2-gl").boundingBox(); let n = 0;
  const shot = async (f) => { await S((f) => window.__t2.useApp.getState().setFrame(f), f); await S(() => window.__t2.idle()); await p.waitForTimeout(30); await p.screenshot({ path: path.join(OUT, `f${String(n++).padStart(4, "0")}.png`), clip: box }); };
  const title = async (t, frames = 30) => { await S((t) => { const d = document.createElement("div"), r = document.querySelector(".t2-gl").getBoundingClientRect(); d.className = "ffdproof-title"; d.textContent = t; d.style.cssText = `position:fixed;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;box-sizing:border-box;display:flex;align-items:center;justify-content:center;font:700 36px system-ui;color:#fff;background:#1b1c21;z-index:100;text-align:center;padding:60px;white-space:pre-line;line-height:1.5`; document.body.appendChild(d); }, t); for (let i = 0; i < frames; i++) await p.screenshot({ path: path.join(OUT, `f${String(n++).padStart(4, "0")}.png`), clip: box }); await S(() => document.querySelectorAll(".ffdproof-title").forEach((e) => e.remove())); };

  if (ONLY.includes("A")) {
    await build([], 10); await view(); await title("Tooner 2 · V6 FFD - step 1 proof\nOLD cage vs NEW FFD: the same lattice moves (head lunge · head up + tail · belly squash)", 40);
    // ===== (A) old cage vs new FFD: the same point moves (5 x 4 lattice, as in CTA's dinosaur)
    const DX = 420 * 1.5, DH = 260 * 1.5;
    await build([{ id: "dinoA", svg: DINO, x: 500, y: 820, scale: 1.5 }, { id: "dinoB", svg: DINO, x: 1420, y: 820, scale: 1.5 }], 72);
    const nx = 5, ny = 4, W = 420, H = 260, rest = (i, j) => [i / (nx - 1) * W, j / (ny - 1) * H];
    const pose = (o) => { const out = []; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const [x, y] = rest(i, j); let dx = 0, dy = 0; const head = (i <= 1 && j <= 1) ? 1 : (i === 2 && j <= 1) || (i <= 1 && j === 2) ? 0.35 : 0;
      dx += -95 * (o.lunge || 0) * head; dy += 30 * (o.lunge || 0) * head;
      if (o.up && head) { const [px, py] = rest(2, 1), a = (o.up * Math.PI / 180) * head, X = x + dx - px, Y = y + dy - py; dx = px + X * Math.cos(a) - Y * Math.sin(a) - x; dy = py + X * Math.sin(a) + Y * Math.cos(a) - y; }
      if (o.tail && i === 4 && j <= 1) dy -= o.tail * (j === 0 ? 1 : 0.8);
      if (o.belly && j === 2 && i >= 1 && i <= 3) { dy += o.belly * (i === 2 ? 1 : 0.7); dx += (i - 2) * o.belly * 0.6; }
      if (o.belly && j === 1 && i >= 2 && i <= 3) dy += o.belly * 0.5;
      out.push(dx / W, dy / H); } return out; };
    const K = [[0, pose({})], [16, pose({ lunge: 1 })], [32, pose({ lunge: 0.4, up: 40, tail: 70 })], [50, pose({ belly: 55 })], [66, pose({})], [72, pose({})]];
    await S(([K]) => { const T = window.__t2, st = T.useApp.getState(); let s = st.doc.scene; const r = T.ffd.addFfdLayer(s, "dinoB", "My edit", { nx: 5, ny: 4, keys: JSON.stringify(K.map(([f, pts]) => ({ f, pts, c: "smooth" }))) }); s = r.scene;
      s = { ...s, mods: [...s.mods, { id: "latA", type: "lattice", name: "Lattice", on: true, targets: ["dinoA"], p: { nx: 5, ny: 4, pts: "", amount: 1 } }] }; st.setScene(s, "proof"); }, [K]);
    await view();
    await labels([{ x: 500, y: 150, t: "OLD cage (Bezier lattice)", c: "#a02020", big: 1 }, { x: 1420, y: 150, t: "NEW FFD: the art sticks to its points", c: "#106030", big: 1 }]);
    const sm = (u) => 0.5 - 0.5 * Math.cos(Math.PI * u), at = (f) => { let i = 0; while (i < K.length - 2 && K[i + 1][0] <= f) i++; const [fa, A] = K[i], [fb, B] = K[i + 1], u = sm(Math.max(0, Math.min(1, (f - fa) / (fb - fa)))); return A.map((v, k) => v + (B[k] - v) * u); };
    const bx = (x) => [{ x0: x - DX / 2, x1: x + DX / 2, y0: 820 - DH, y1: 820 }];
    for (let f = 0; f <= 72; f++) {
      const pts = at(f), lat = []; for (let k = 0; k < pts.length; k += 2) lat.push([pts[k], pts[k + 1]]);
      await S((lat) => { const st = window.__t2.useApp.getState(), s = st.doc.scene; st.preview({ ...s, mods: s.mods.map((m) => (m.id === "latA" ? { ...m, p: { ...m.p, pts: JSON.stringify(lat) } } : m)) }); }, lat);
      await lattice([...bx(500), ...bx(1420)].map((b) => ({ ...b, nx, ny, pts })));
      await shot(f);
      if (f === 16 || f === 32 || f === 50) for (let h = 0; h < 14; h++) await p.screenshot({ path: path.join(OUT, `f${String(n++).padStart(4, "0")}.png`), clip: box });      // hold the key poses
    }
    await S(() => document.querySelectorAll(".ffdproof-lat").forEach((e) => e.remove()));
  }
  if (ONLY.includes("B")) {
    await title("Library clips (our own versions), applied in the app - 14 of the 147", 30);
    // ===== (B) library clips on sample objects
    const sets = [[["plopDown", "BLOB"], ["pumpUp", "MUG"], ["hop1S", "BLOB2"], ["flapSlow", "BLOB"], ["stretchTop", "MUG"], ["jellyfish", "BLOB2"], ["bendReboundL", "BLOB"]],
      [["melt", "BLOB2"], ["vortex", "BLOB"], ["hitL", "MUG"], ["slipFall", "BLOB"], ["jiggleLR", "BLOB2"], ["snore", "BLOB"], ["breathe", "MUG"]]];
    const ART = { BLOB: BLOB("#ff8a1f", "#a2410a"), BLOB2: BLOB("#47c7d8", "#1d6b78"), MUG };
    for (const set of sets) {
      const objs = set.map(([c, a], i) => ({ id: "o" + i, svg: ART[a], x: i < 4 ? 260 + i * 466 : 493 + (i - 4) * 466, y: i < 4 ? 440 : 960, scale: 0.85 }));
      await build(objs, 96);
      const names = await S(([set]) => { const T = window.__t2, st = T.useApp.getState(); let s = st.doc.scene; const out = [];
        set.forEach(([c], i) => { const r = T.ffd.applyClip(s, "o" + i, c, 12, { loops: 2 }); if (r) { s = r.scene; out.push(s.mods.find((m) => m.id === r.id).name); } });
        s = { ...s, anim: { ...s.anim, frames: 96 } }; st.setScene(s, "clips"); return out; }, [set]);
      await view();
      await labels(objs.map((o, i) => ({ x: o.x, y: o.y + 40, t: names[i] })));
      for (let f = 0; f <= 96; f++) await shot(f);
    }
  }
  if (ONLY.includes("C")) {
    await title("On a character: FFD on top of the bones (the same walk)", 30);
    // ===== (C) on a character: the same walk, without / with FFD (Jiggle Left & Right + a key making the head bigger)
    await S(() => document.querySelectorAll(".ffdproof-lab").forEach((e) => e.remove()));
    const ok = await S(async () => { const T = window.__t2, st = T.useApp.getState(), lib = await T.ffd.lib(), walk = lib.anims.find((a) => a.id === "walk");
      let s = { ...st.doc.scene, nodes: {}, root: [], mods: [], lights: [], autoLights: false, anim: { fps: 24, frames: 96, tracks: {} } };
      s = { ...s, frame: { w: 1920, h: 1080, bg: "#f3efe6" } };
      const a = T.ffd.addStickPerson(s, 560, 940, 520, "Without FFD"); s = a.scene; const b2 = T.ffd.addStickPerson(s, 1360, 940, 520, "With FFD"); s = b2.scene;
      for (const id of [a.id, b2.id]) s = T.ffd.applyLibAnim(s, id, walk, { start: 0, loops: 4, travel: false }).scene;
      for (const id of [a.id, b2.id]) { const n = s.nodes[id]; s = { ...s, nodes: { ...s.nodes, [id]: { ...n, extra: { ...n.extra, rig: { ...n.extra.rig, view: 90 } } } }, anim: { ...s.anim, tracks: { ...s.anim.tracks, [id]: { ...s.anim.tracks[id], "rig.view": [{ f: 0, v: 90, i: "linear", o: "linear" }] } } } }; }
      // FFD on top of the walk: squash on each step (contact), stretch between (passing), and a bigger head - keys every 6 frames
      const key = (k) => { const pts = []; for (let j = 0; j < 5; j++) for (let i = 0; i < 5; i++) { const X = -1 + i / 2, Y = -1 + j / 2, up = (1 - Y) / 2, head = Math.max(0, up - 0.55) / 0.45;
        const sq = k, w = 1 / Math.sqrt(1 + sq) - 1; pts.push((X * w * (0.6 + 0.6 * (1 - Y * Y)) + X * 0.32 * head) / 2, ((Y - 1) * sq - 0.1 * head) / 2); } return pts; };
      const keys = []; for (let f = 0; f <= 96; f += 6) keys.push({ f, pts: key(f % 12 === 0 ? -0.13 : 0.1), c: f % 12 === 0 ? "decel" : "accel" });
      const r2 = T.ffd.addFfdLayer(s, b2.id, "Step squash + big head", { keys: JSON.stringify(keys) }); s = r2.scene;
      st.loadDoc({ ...st.doc, scene: s }); return [a.id, b2.id]; });
    await view();
    await labels([{ x: 560, y: 150, t: "Walk (bones only)", big: 1 }, { x: 1360, y: 150, t: "Walk + FFD (squash on each step, stretch between, bigger head)", big: 1, c: "#106030" }]);
    for (let f = 0; f <= 96; f++) await shot(f);
  }
  console.log("frames", n, errs.length ? "ERRORS " + errs.slice(0, 3).join(" | ") : "no page errors");
  await b.close();
  try { execSync(`ffmpeg -v error -y -framerate 24 -i ${OUT}/f%04d.png -c:v libx264 -pix_fmt yuv420p -vf "scale=trunc(iw/2)*2:trunc(ih/2)*2" ${OUT}/ffd-proof.mp4`); console.log("video", OUT + "/ffd-proof.mp4"); } catch (e) { console.log("ffmpeg failed", String(e).slice(0, 200)); }
})();
