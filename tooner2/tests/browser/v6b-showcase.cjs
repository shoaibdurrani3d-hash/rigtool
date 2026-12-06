// V6b showcase: Spring on free bones (the dino slides and stops: the tail swings on a Bouncy spring, the head follows through on a Firm one,
// the feet pinned) next to Spring on FFD (the jelly hops: its lattice lags and wobbles, the bottom row anchored). Rendered in the app.
// ART=dir (dino.svg, jelly.svg)  OUT=dir  BONES=1 shows the bones  -> v6b-showcase.mp4
const { chromium } = require("playwright"), fs = require("fs"), path = require("path"), { execSync } = require("child_process");
const OUT = process.env.OUT || "v6b-show", ART = process.env.ART, URL = process.env.URL || "http://localhost:5200/", N = 110;
fs.mkdirSync(OUT, { recursive: true });
const DINO = fs.readFileSync(path.join(ART, "dino.svg"), "utf8"), JELLY = fs.readFileSync(path.join(ART, "jelly.svg"), "utf8");
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1920, height: 1150 }, deviceScaleFactor: 1 }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 30000 });
  await p.addStyleTag({ content: ".tool-badge, .t2-msg, .toast { display: none !important }" });
  await p.evaluate(([dino, jelly, N]) => {
    const T = window.__t2, st = T.useApp.getState(), nodes = {}, root = [], mods = [], tracks = {};
    const add = (gid, name, src, x, y, h) => { const { parts, box } = T.ffd.svgDoc(src), sc = h / (box.y1 - box.y0), cx = (box.x0 + box.x1) / 2;
      const kids = parts.map((q, i) => { const id = gid + "_" + i; nodes[id] = { id, kind: "shape", name: id, parent: gid, visible: true, locked: false, opacity: q.opacity ?? 1, depth: 1, t: { x: -cx, y: -box.y1, rot: 0, sx: 1, sy: 1 }, geom: { type: "path", d: q.d, ...(q.evenodd ? { evenodd: true } : {}) }, fill: q.fill, stroke: q.stroke }; return id; });
      nodes[gid] = { id: gid, kind: "group", name, parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x, y, rot: 0, sx: sc, sy: sc }, children: kids }; root.push(gid);
      return (u, v) => [box.x0 + u * (box.x1 - box.x0) - cx, box.y0 + v * (box.y1 - box.y0) - box.y1]; };
    const D = add("dino", "Dino", dino, 520, 960, 620), J = add("jelly", "Jelly", jelly, 1480, 960, 360);
    const bone = (id, par, a, c) => ({ id, n: id, par, h: D(...a), t: D(...c) });
    const bones = [bone("t1", null, [0.3, 0.74], [0.17, 0.8]), bone("t2", "t1", [0.17, 0.8], [0.07, 0.74]), bone("t3", "t2", [0.07, 0.74], [0.08, 0.6]),
      bone("n1", null, [0.62, 0.64], [0.66, 0.42]), bone("n2", "n1", [0.66, 0.42], [0.72, 0.22]), bone("n3", "n2", [0.72, 0.22], [0.86, 0.12])];
    bones[1].h = bones[0].t; bones[2].h = bones[1].t; bones[4].h = bones[3].t; bones[5].h = bones[4].t;
    const pins = [D(0.38, 0.95), D(0.62, 0.96), D(0.45, 0.6), D(0.3, 0.62)];
    const pr = { bouncy: { bounce: 85, speed: 60, gravity: 10, cw: 80, ccw: 80, translate: false, stretch: 10, squash: 10 }, firm: { bounce: 45, speed: 55, gravity: 0, cw: 30, ccw: 30, translate: false, stretch: 0, squash: 0 } };
    mods.push({ id: "fb", type: "bones", name: "Free bones", on: true, targets: ["dino"], p: { bones: JSON.stringify(bones), pins: JSON.stringify(pins), soft: 0.55, spr: JSON.stringify([{ id: "g1", name: "Tail", bones: ["t1", "t2", "t3"], preset: "bouncy", ...pr.bouncy }, { id: "g2", name: "Neck", bones: ["n2", "n3"], preset: "firm", ...pr.firm }]) } });
    mods.push({ id: "fj", type: "ffd", name: "Jelly spring", on: true, targets: ["jelly"], p: { nx: 5, ny: 5, mode: "smooth", keys: "", intensity: 1, sprOn: true, sprPreset: "jelly", sprB: 90, sprS: 38, sprG: 5, sprAnchor: "bottom", sprK: 1.2, detail: 2 } });
    const K = (id, prop, ks) => { tracks[id] = tracks[id] || {}; tracks[id][prop] = ks.map(([f, v, e]) => ({ f, v, i: e || "ease", o: e || "ease" })); };
    K("dino", "t.x", [[0, 380], [14, 760], [50, 760], [62, 420], [N, 420]]);      // slides right, stops; back left, stops
    K("jelly", "t.y", [[0, 960], [10, 960], [18, 760, "linear"], [26, 960, "linear"], [40, 960], [48, 800, "linear"], [56, 960, "linear"], [N, 960]]);
    st.loadDoc({ ...st.doc, scene: { ...st.doc.scene, frame: { w: 1920, h: 1080, bg: "#fbf8f2" }, nodes, root, lights: [], autoLights: false, mods, anim: { fps: 24, frames: N, tracks } } });
    const r = document.querySelector(".t2-gl").getBoundingClientRect(); st.setView({ cx: 960, cy: 545, zoom: Math.min(r.width / 1920, r.height / 1080) * 0.99 }); st.select([]);
  }, [DINO, JELLY, N]);
  const clip = await p.evaluate(() => { const T = window.__t2, a = T.worldToClient(0, 0), c = T.worldToClient(1920, 1080); return { x: Math.ceil(a[0]), y: Math.ceil(a[1]), width: Math.floor(c[0] - a[0]) - 1, height: Math.floor(c[1] - a[1]) - 1 }; });
  for (let f = 0; f <= N; f++) { await p.evaluate((f) => window.__t2.useApp.getState().setFrame(f), f); await p.evaluate(() => window.__t2.idle()); await p.waitForTimeout(15); await p.screenshot({ path: path.join(OUT, `f${String(f).padStart(3, "0")}.png`), clip }); }
  console.log("frames", N + 1, errs.length ? "ERRORS " + errs.slice(0, 3).join(" | ") : "no page errors"); await b.close();
  try { execSync(`ffmpeg -v error -y -framerate 24 -i ${OUT}/f%03d.png -vf "scale=1600:-2:flags=lanczos" -c:v libx264 -crf 17 -pix_fmt yuv420p ${OUT}/v6b-showcase.mp4`); console.log("video", OUT + "/v6b-showcase.mp4"); } catch (e) { console.log("ffmpeg failed", String(e).slice(0, 200)); }
})();
