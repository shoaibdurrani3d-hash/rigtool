// V6 FFD showcase: the owner's dinosaur performing with one FFD layer (5 x 6 lattice, keys with curves) - rendered in the app at 2x,
// once with the lattice shown (CTA style, the moving points red) and once clean.   ART=dir (dino.svg)  OUT=dir  -> ffd-dino.mp4
// ARC=0 = straight in-betweens (to compare with the arc ones); PASSES=lattice,clean; LABEL=text on the frame; CROP=x0,x1 (frame px)
const { chromium } = require("playwright"), fs = require("fs"), path = require("path"), { execSync } = require("child_process");
const OUT = process.env.OUT || "ffd-dino", ART = process.env.ART, URL = process.env.URL || "http://localhost:5200/", ARC = process.env.ARC !== "0";
const PASSES = (process.env.PASSES || "lattice,clean").split(",").map((x) => x === "lattice"), LABEL = process.env.LABEL || "", CROP = (process.env.CROP || "0,1920").split(",").map(Number);
fs.mkdirSync(OUT, { recursive: true });
const SRC = fs.readFileSync(path.join(ART, "dino.svg"), "utf8");
const nx = 5, ny = 6, W = 403.53, H = 537.75;      // the drawing's own units (its viewBox)
const PX = 0.66 * W, PY = 0.64 * H;      // the neck's base: the head turns about it
// a pose = moves of every lattice point (box units) from a few body controls
function pose(o = {}) {
  const out = [], sel = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const x = (i / (nx - 1)) * W, y = (j / (ny - 1)) * H; let dx = 0, dy = 0;
    const head = i >= 3 && j <= 1 ? 1 : i === 2 && j <= 1 ? 0.5 : i >= 3 && j === 2 ? 0.55 : i >= 3 && j === 3 ? 0.12 : 0;
    const body = j >= 3 ? 1 : j === 2 && i <= 2 ? 0.5 : 0, foot = 1 - y / H;
    // the head + neck: a turn about the neck's base, then a move
    if (head && o.turn) { const a = (o.turn * Math.PI / 180) * head, X = x - PX, Y = y - PY; dx += PX + X * Math.cos(a) - Y * Math.sin(a) - x; dy += PY + X * Math.sin(a) + Y * Math.cos(a) - y; }
    if (head) { dx += (o.hx || 0) * head; dy += (o.hy || 0) * head; }
    // the body: squash (k < 0) / stretch about the feet, keeping its volume; a lean from the feet up
    if (o.sq && body) { const k = o.sq * body, s = 1 / Math.sqrt(1 + k) - 1; dx += (x - 0.45 * W) * s; dy += (y - H) * k; }
    if (o.lean) dx += o.lean * foot ** 1.4;
    if (o.tail && i === 0 && j >= 3) { dy -= o.tail * (j === 3 ? 0.55 : 1); dx -= o.tail * 0.25 * (j === 3 ? 0.5 : 1); }
    out.push(dx / W, dy / H); if (head > 0.4 && (o.turn || o.hx || o.hy)) sel.push(j * nx + i);
  }
  return { pts: out, sel };
}
// the performance (24 fps): frame, pose, curve to the next key
const K = [
  [0, {}, "smooth"],
  [14, { sq: 0.025, hy: -4 }, "smooth"],                                   // breathe in
  [26, { sq: -0.01 }, "decel"],                                            // breathe out
  [38, { turn: -10, hx: -22, hy: 8, sq: -0.07, lean: -14, tail: 10 }, "accel"],      // anticipation: pull back, crouch
  [48, { turn: 30, hx: 88, hy: 48, sq: 0.06, lean: 24, tail: 34 }, "elastic"],     // LUNGE forward
  [70, { turn: 14, hx: 34, hy: 18, sq: 0.01, lean: 9, tail: 12 }, "smooth"],      // settles forward
  [84, { turn: -26, hx: -6, hy: -30, sq: 0.06, lean: -6, tail: 6 }, "overshoot"],   // looks up
  [100, { turn: -20, hx: -4, hy: -22, sq: 0.03, lean: -4 }, "decel"],
  [108, { turn: -8, sq: -0.08, hy: 10 }, "accel"],                          // happy bounce
  [114, { turn: -12, sq: 0.06, hy: -12, tail: 14 }, "decel"],
  [120, { turn: -4, sq: -0.07, hy: 8 }, "accel"],
  [126, { sq: 0.04, hy: -6, tail: 8 }, "elastic"],
  [150, {}, "smooth"],
  [156, {}, "smooth"],
].map(([f, o, c]) => ({ f, ...pose(o), c }));

(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 2300, height: 1300 }, deviceScaleFactor: 2 }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 30000 });
  await p.addStyleTag({ content: ".tool-badge, .t2-msg, .toast { display: none !important }" });
  const S = (f, a) => p.evaluate(f, a);
  const box0 = await S(([src, K, nx, ny, ARC]) => {
    const T = window.__t2, st = T.useApp.getState(), { parts, box } = T.ffd.svgDoc(src), nodes = {}, sc = 900 / (box.y1 - box.y0);
    const kids = parts.map((q, i) => { const id = "d_" + i; nodes[id] = { id, kind: "shape", name: id, parent: "dino", visible: true, locked: false, opacity: q.opacity ?? 1, depth: 1, t: { x: -(box.x0 + box.x1) / 2, y: -box.y1, rot: 0, sx: 1, sy: 1 }, geom: { type: "path", d: q.d, ...(q.evenodd ? { evenodd: true } : {}) }, fill: q.fill, stroke: q.stroke }; return id; });
    nodes.dino = { id: "dino", kind: "group", name: "Dino", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 900, y: 1010, rot: 0, sx: sc, sy: sc }, children: kids };
    let s = { ...st.doc.scene, frame: { w: 1920, h: 1080, bg: "#fbf8f2" }, nodes, root: ["dino"], lights: [], autoLights: false, mods: [], anim: { fps: 24, frames: 156, tracks: {} } };
    s = T.ffd.addFfdLayer(s, "dino", "Dino performance", { nx, ny, keys: JSON.stringify(K.map((k) => ({ f: k.f, pts: k.pts, c: k.c }))), ...(ARC ? {} : { arc: false }) }).scene;
    st.loadDoc({ ...st.doc, scene: s }); st.select([]);
    const r = document.querySelector(".t2-gl").getBoundingClientRect(); st.setView({ cx: 960, cy: 545, zoom: Math.min(r.width / 1920, r.height / 1080) * 0.99 });
    return String(s.mods[0].p.box).split(",").map(Number);
  }, [SRC, K, nx, ny, ARC]);
  // the lattice as CTA shows it: thin grey lines, small square points, the moving ones red
  const SEL = K.map((k) => k.sel);
  const lattice = (f, show) => S(([f, show, box0, nx, ny, SEL]) => {
    document.querySelectorAll(".ffd-lat").forEach((e) => e.remove()); if (!show) return;
    const T = window.__t2, sc0 = T.useApp.getState().doc.scene, keys = JSON.parse(sc0.mods[0].p.keys), g = sc0.nodes.dino, r = T.ffd.ffdParts(sc0, "dino", f);
    let i = 0; while (i < keys.length - 2 && keys[i + 1].f <= f) i++;
    const pts = r ? r.ls[0].pts : new Array(nx * ny * 2).fill(0), moving = new Set([...(SEL[i] || []), ...(SEL[i + 1] || [])]);      // the points as the engine has them
    const ns = "http://www.w3.org/2000/svg", sv = document.createElementNS(ns, "svg"); sv.setAttribute("class", "ffd-lat"); sv.style.cssText = "position:fixed;left:0;top:0;width:100vw;height:100vh;z-index:98;pointer-events:none";
    const P = []; for (let j = 0; j < ny; j++) for (let i2 = 0; i2 < nx; i2++) { const k = (j * nx + i2) * 2, u = i2 / (nx - 1) + pts[k], v = j / (ny - 1) + pts[k + 1]; P.push(T.worldToClient(g.t.x + (box0[0] + u * (box0[2] - box0[0])) * g.t.sx, g.t.y + (box0[1] + v * (box0[3] - box0[1])) * g.t.sy)); }
    let d = ""; for (let j = 0; j < ny; j++) d += "M" + P.slice(j * nx, j * nx + nx).map((q) => q.join(" ")).join(" L"); for (let i2 = 0; i2 < nx; i2++) d += "M" + P.filter((_, k) => k % nx === i2).map((q) => q.join(" ")).join(" L");
    const pa = document.createElementNS(ns, "path"); pa.setAttribute("d", d); pa.setAttribute("fill", "none"); pa.setAttribute("stroke", "#8a8f99"); pa.setAttribute("stroke-width", "1"); sv.appendChild(pa);
    P.forEach((q, k) => { const c = document.createElementNS(ns, "rect"), on = moving.has(k); c.setAttribute("x", q[0] - 3.5); c.setAttribute("y", q[1] - 3.5); c.setAttribute("width", 7); c.setAttribute("height", 7); c.setAttribute("fill", on ? "#ff5a6e" : "#ffffff"); c.setAttribute("stroke", on ? "#b0263a" : "#5b616b"); c.setAttribute("stroke-width", "1"); sv.appendChild(c); });
    document.body.appendChild(sv);
  }, [f, show, box0, nx, ny, SEL]);
  if (LABEL) await S(([t, x]) => { const T = window.__t2, a = T.worldToClient(x + 40, 40), d = document.createElement("div"); d.textContent = t;
    d.style.cssText = `position:fixed;left:${a[0]}px;top:${a[1]}px;z-index:99;font:600 30px system-ui,sans-serif;color:#3a3f47;letter-spacing:0.3px`; document.body.appendChild(d); }, [LABEL, CROP[0]]);
  const box = await S(([x0, x1]) => { const T = window.__t2, a = T.worldToClient(x0, 0), c = T.worldToClient(x1, 1080); return { x: Math.ceil(a[0]), y: Math.ceil(a[1]), width: Math.floor(c[0] - a[0]) - 1, height: Math.floor(c[1] - a[1]) - 1 }; }, CROP); let n = 0;
  for (const show of PASSES) for (let f = 0; f <= 156; f++) {
    await S((f) => window.__t2.useApp.getState().setFrame(f), f); await lattice(f, show); await S(() => window.__t2.idle()); await p.waitForTimeout(20);
    await p.screenshot({ path: path.join(OUT, `f${String(n++).padStart(4, "0")}.png`), clip: box });
  }
  console.log("frames", n, errs.length ? "ERRORS " + errs.slice(0, 3).join(" | ") : "no page errors"); await b.close();
  try { execSync(`ffmpeg -v error -y -framerate 24 -i ${OUT}/f%04d.png -vf "scale=${Math.round((1920 * (CROP[1] - CROP[0])) / 1920 / 2) * 2}:-2:flags=lanczos" -c:v libx264 -crf 16 -preset slow -pix_fmt yuv420p ${OUT}/ffd-dino.mp4`); console.log("video", OUT + "/ffd-dino.mp4"); } catch (e) { console.log("ffmpeg failed", String(e).slice(0, 200)); }
})();
