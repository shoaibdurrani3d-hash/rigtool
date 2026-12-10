// P3 rest: 🖼 Launch (CTA Layer Manager "launch to external image editor"). The desktop app opens the picture in the picture app and reads
// every save back (Rust: open_in_app / file_mtime - not testable in a browser); here the browser path that shares the update code:
//  - 🖼 downloads the layer's picture and turns into ⟳; ⟳ picks the saved file -> the layer shows it (same size = the same box)
//  - right-click 🖼 › Bring back an edited file: a bigger picture (canvas grown) keeps its pixel size round the same middle; undo = back
const { chromium } = require("playwright"), fs = require("fs"), path = require("path");
const OUT = path.resolve(process.env.OUT || "p3launch-out"), URL = process.env.URL || "http://localhost:5200/";
fs.mkdirSync(OUT, { recursive: true });
let fails = 0; const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  const S = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms), shot = async (n) => { await S(() => window.__t2.idle()); await wait(80); await p.screenshot({ path: path.join(OUT, n + ".png") }); };
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 30000 });
  await p.click('button[data-mode="animate"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady && window.__t2.useApp.getState().mode === "animate");
  const png = (w, h, color, mark) => S(([w, h, color, mark]) => { const c = document.createElement("canvas"); c.width = w; c.height = h; const x = c.getContext("2d"); x.fillStyle = color; x.fillRect(0, 0, w, h); if (mark) { x.fillStyle = "#fff"; x.fillRect(w / 2 - 6, 4, 12, h - 8); } return c.toDataURL("image/png"); }, [w, h, color, mark]);
  const red = await png(100, 50, "#d8352a");
  await S(async (red) => {
    const st = window.__t2.useApp.getState(), M = await import("/src/core/mods.ts");
    const pic = { id: "pic", name: "Pic", kind: "shape", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 900, y: 500, rot: 0, sx: 1, sy: 1 }, geom: { type: "rect", w: 200, h: 100 }, fill: { type: "texture", tex: "t1", scale: 200, angle: 0, ox: -100, oy: -50, bg: null, tint: "#ffffff", tintAmount: 0 }, stroke: null };
    const m = M.newMod("bones", ["pic"]); m.id = "pm"; m.p = { ...m.p, bones: JSON.stringify([{ id: "b0", n: "Bone_1", par: null, h: [-80, 0], t: [80, 0] }]), pins: "[]" };
    st.loadDoc({ ...st.doc, scene: { ...st.doc.scene, frame: { w: 1920, h: 1080, bg: "#24304a" }, nodes: { pic }, root: ["pic"], lights: [], autoLights: false, mods: [m], textures: { t1: { id: "t1", name: "red", kind: "image", data: red, w: 100, h: 50 } }, anim: { fps: 24, frames: 48, tracks: {} } } });
    const rc = document.querySelector(".t2-gl").getBoundingClientRect(); st.setView({ cx: 960, cy: 540, zoom: Math.min(rc.width / 1920, rc.height / 1080) * 0.9 });
    st.select(["pic"]); st.setTool("fbones");
  }, red);
  await p.waitForSelector(".bone-panel .cta-grid"); await S(() => import("/src/ui/editorWindows.tsx").then((W) => W.wm.open("lmgr", false))); await p.waitForSelector('.lm-btns button[data-lm="launch"]');
  const node = () => S(() => { const s = window.__t2.useApp.getState().doc.scene, n = s.nodes.pic, t = s.textures[n.fill.tex]; return { geom: n.geom, fill: n.fill, w: t.w, h: t.h, data: t.data.slice(0, 40), nTex: Object.keys(s.textures).length, lmask: n.extra?.lmask }; });
  ok(!(await p.locator('button[data-lm="launch"]').isDisabled()), "🖼 is on for a picture (Root layer)");
  // ---- 🖼: the picture is downloaded, the button turns into ⟳ ----
  const [dl] = await Promise.all([p.waitForEvent("download"), p.click('button[data-lm="launch"]')]);
  const got = path.join(OUT, dl.suggestedFilename()); await dl.saveAs(got);
  ok(/^Pic_pic\.png$/.test(dl.suggestedFilename()) && fs.statSync(got).size > 50, `🖼 downloads the layer's picture (${dl.suggestedFilename()}, ${fs.statSync(got).size} bytes)`);
  ok((await p.locator('button[data-lm="launch"]').textContent()) === "⟳" && await p.locator('button[data-lm="launch"].on').count() === 1, "the button turns into ⟳ (bring the edited file back)");
  // ---- "edited" in another app: the same size, green with a white stripe ----
  const save = async (name, data) => { const f = path.join(OUT, name); fs.writeFileSync(f, Buffer.from(data.split(",")[1], "base64")); return f; };
  const green = await save("edited-green.png", await png(100, 50, "#2fb35a", true));
  const [fc] = await Promise.all([p.waitForEvent("filechooser"), p.click('button[data-lm="launch"]')]); await fc.setFiles(green); await wait(300);
  let n = await node();
  ok(n.w === 100 && n.h === 50 && n.fill.tex !== "t1" && n.geom.w === 200 && n.geom.h === 100 && n.fill.scale === 200 && n.fill.ox === -100 && n.fill.oy === -50, `⟳ + the saved file: the layer shows it in the same box (${n.geom.w}×${n.geom.h}, ${n.w}×${n.h} px)`);
  ok(n.nTex === 1 && n.lmask && n.lmask.src === n.fill.tex, "the old picture is dropped from the file (undo still has it)");
  ok((await p.locator('button[data-lm="launch"]').textContent()) === "🖼", "back to 🖼");
  await shot("1-updated-green");
  // ---- right-click 🖼 › Bring back an edited file: the canvas grew to 140×50 in the picture app ----
  await p.click('button[data-lm="launch"]', { button: "right" }); await p.waitForSelector(".lm-lmenu");
  ok(await p.locator('.lm-lmenu button[data-lm="launch-back"]').count() === 1 && await p.locator('.lm-lmenu button[data-lm="launch-app"]').count() === 0, "right-click 🖼: a small menu (in a browser: Bring back an edited file; the app pick is a desktop thing)");
  const wide = await save("edited-wide.png", await png(140, 50, "#2f6fd0", true));
  const [fc2] = await Promise.all([p.waitForEvent("filechooser"), p.click('.lm-lmenu button[data-lm="launch-back"]')]); await fc2.setFiles(wide); await wait(300);
  n = await node();
  ok(n.w === 140 && Math.abs(n.geom.w - 280) < 1e-6 && n.geom.h === 100 && Math.abs(n.fill.ox + 140) < 1e-6 && n.fill.oy === -50, `a bigger picture keeps its pixel size round the same middle (box ${n.geom.w}×${n.geom.h}, left edge ${n.fill.ox})`);
  await shot("2-updated-wide");
  await S(() => window.__t2.useApp.getState().undo()); n = await node();
  ok(n.w === 100 && n.geom.w === 200, "undo: back to the picture before");
  ok(errs.length === 0, "no page errors" + (errs.length ? ": " + errs.join(" | ") : ""));
  await b.close(); console.log(fails ? `${fails} FAILED` : "all ok"); process.exit(fails ? 1 : 0);
})();
