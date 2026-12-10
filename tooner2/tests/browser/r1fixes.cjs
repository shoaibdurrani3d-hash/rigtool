// owner 2026-12-10 fixes:
//  - right-click ends Preview (Spring Editor and Bone Editor)
//  - playback crawled (300 ms a frame) when the springy object also has keys: the spring sim re-ran every frame -> now cached
//  - "? turn" rows in the timeline: the keys of a deleted bone are removed with it
const { chromium } = require("playwright"), fs = require("fs"), path = require("path");
const OUT = process.env.OUT || "r1fixes-out", URL = process.env.URL || "http://localhost:5200/";
fs.mkdirSync(OUT, { recursive: true });
let fails = 0; const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 1000 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  const S = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms);
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 30000 });
  await p.click('button[data-mode="animate"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady && window.__t2.useApp.getState().mode === "animate");
  // the owner's water: a 1000 x 300 rect, 16 bones along the top in one spring group, 1128 frames @ 60 fps, the rect itself keyed (moves)
  await S(async () => {
    const st = window.__t2.useApp.getState(), M = await import("/src/core/mods.ts"), F = await import("/src/core/freeBones.ts");
    const rect = { id: "r1", kind: "shape", name: "Water", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 960, y: 620, rot: 0, sx: 1, sy: 1 }, geom: { type: "rect", w: 1000, h: 300 }, fill: { type: "solid", color: "#4a7fd0" }, stroke: null };
    const bones = []; for (let i = 0; i < 16; i++) bones.push({ id: "b" + i, n: "Bone_" + (i + 1), par: i ? "b" + (i - 1) : null, h: [-500 + i * 62.5, -150], t: [-500 + (i + 1) * 62.5, -150] });
    const m = M.newMod("bones", ["r1"]); m.id = "wm"; m.p = { ...m.p, bones: JSON.stringify(bones), pins: "[]", spr: JSON.stringify([{ id: "g1", name: "Default", bones: bones.map((q) => q.id), preset: "default", color: "#ff3b30", ...F.springOf("default") }]) };
    const tracks = { "mod:wm": { "p.r_b0": [{ f: 0, v: 0 }, { f: 120, v: 20 }, { f: 1128, v: 0 }], "p.r_b15": [{ f: 0, v: 0 }, { f: 60, v: 10 }] }, r1: { "t.x": [{ f: 0, v: 860 }, { f: 300, v: 1060 }, { f: 600, v: 860 }, { f: 1128, v: 960 }] } };
    st.loadDoc({ ...st.doc, scene: { ...st.doc.scene, frame: { w: 1920, h: 1080, bg: "#24304a" }, nodes: { r1: rect }, root: ["r1"], mods: [m], anim: { fps: 60, frames: 1128, tracks } } });
    const rc = document.querySelector(".t2-gl").getBoundingClientRect(); st.setView({ cx: 960, cy: 540, zoom: Math.min(rc.width / 1920, rc.height / 1080) * 0.9 });
  });
  await wait(800);
  // ---- playback speed with a keyed springy object ----
  const ms = await S(async () => { const st = window.__t2.useApp.getState(); st.setFrame(5); await window.__t2.idle(); const t0 = performance.now(); for (let f = 100; f < 130; f++) { st.setFrame(f); await window.__t2.idle(); await new Promise((r) => requestAnimationFrame(() => r())); } return (performance.now() - t0) / 30; });
  ok(ms < 120, `a keyed object with 16 spring bones: ${ms.toFixed(0)} ms a frame (was ~400 ms: the springs were simulated again every frame)`);
  // ---- right-click ends the Spring Editor's Preview ----
  const vb = await p.locator(".t2-viewport").boundingBox(), spot = [vb.x + vb.width * 0.5, vb.y + vb.height * 0.2];
  await S(() => { window.__t2.useApp.getState().select(["r1"]); window.__t2.useApp.getState().setTool("spring"); }); await p.waitForSelector(".spr-preview");
  await p.click(".spr-preview"); await wait(150);
  ok(await S(() => import("/src/ui/springEditor.tsx").then((M) => M.useSpringEd.getState().preview)), "Spring Editor: Preview on");
  await p.mouse.click(spot[0], spot[1], { button: "right" }); await wait(150);
  ok(!(await S(() => import("/src/ui/springEditor.tsx").then((M) => M.useSpringEd.getState().preview))), "right-click on the canvas: Preview off");
  // ---- right-click ends the Bone Editor's Preview ----
  await S(() => window.__t2.useApp.getState().setTool("fbones")); await p.waitForSelector(".be-preview");
  await p.click(".be-preview"); await wait(100);
  ok(await S(() => import("/src/ui/boneEditor.tsx").then((M) => M.useBoneEd.getState().preview)), "Bone Editor: Preview on");
  await p.mouse.click(spot[0], spot[1], { button: "right" }); await wait(150);
  ok(!(await S(() => import("/src/ui/boneEditor.tsx").then((M) => M.useBoneEd.getState().preview))) && await p.locator(".bone-menu").count() === 0, "right-click: Preview off (no bone menu)");
  // ---- a deleted bone takes its keys with it ----
  await S(() => import("/src/ui/boneEditor.tsx").then((M) => { M.useBoneEd.getState().set({ sel: "b15", mode: "edit" }); M.boneOps.remove(); }));
  const tr = await S(() => Object.keys(window.__t2.useApp.getState().doc.scene.anim.tracks["mod:wm"]));
  ok(!tr.includes("p.r_b15") && tr.includes("p.r_b0"), `Bone_16 removed: its turn keys went with it (left: ${tr.join(", ")})`);
  // ---- a picture shown in the app, then exported: the exporter's own raster workers get it too (it was missing from the video) ----
  const px = await S(async () => {
    const st = window.__t2.useApp.getState(), cv = document.createElement("canvas"); cv.width = 64; cv.height = 64; const x = cv.getContext("2d"); x.fillStyle = "#ff0000"; x.fillRect(8, 8, 48, 48);
    const tex = { id: "txr", name: "red", kind: "image", data: cv.toDataURL("image/png"), w: 64, h: 64 };
    const pic = { id: "pic", kind: "shape", name: "Pic", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 960, y: 540, rot: 0, sx: 1, sy: 1 }, geom: { type: "rect", w: 400, h: 400 }, fill: { type: "texture", tex: "txr", scale: 400, angle: 0, ox: -200, oy: -200, bg: null, tint: "#ffffff", tintAmount: 0 }, stroke: null };
    st.loadDoc({ ...st.doc, scene: { ...st.doc.scene, frame: { w: 1920, h: 1080, bg: "#000000" }, nodes: { pic }, root: ["pic"], mods: [], textures: { txr: tex }, anim: { fps: 24, frames: 4, tracks: {} } } });
    for (let i = 0; i < 20; i++) { await window.__t2.idle(); await new Promise((r) => setTimeout(r, 30)); }      // shown in the app first (this thread has the picture)
    const E = await import("/src/render/exporter.ts"); let out = null;
    await E.renderFrames(window.__t2.useApp.getState().doc.scene, { from: 0, to: 0, fps: 24, scale: 0.25, format: "png" }, { cancel: false }, (c) => { const c2 = document.createElement("canvas"); c2.width = c.width; c2.height = c.height; const g = c2.getContext("2d"); g.drawImage(c, 0, 0); out = Array.from(g.getImageData(c.width / 2, c.height / 2, 1, 1).data); });
    return out;
  });
  ok(px && px[0] > 200 && px[1] < 60, `exported frame 0 has the picture in it (centre pixel ${px})`);
  ok(errs.length === 0, "no page errors" + (errs.length ? ": " + errs.join(" | ") : ""));
  await b.close(); console.log(fails ? `${fails} FAILED` : "all ok"); process.exit(fails ? 1 : 0);
})();
