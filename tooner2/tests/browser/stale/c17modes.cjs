// V2 Character canvas modes (2026-12-05, TOONER2_FEATURE_PLAN.md section 9 / V2): Object / Edit / Pose + Face. Each mode shows only its
// own tools (left rail) and cards; Tab / Ctrl+Tab and tool keys switch modes; Edit fades the other parts and what you draw goes into the
// chosen part; the Look card recolours a part; Pose has key / rest / mirror + the library; removed controls are gone.
// SHOTDIR = a screenshot per mode (DSF=2 for sharp ones).
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path"), os = require("os");
const URL = process.env.URL || "http://localhost:5200/", SHOT = process.env.SHOTDIR;
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
(async () => {
  const src = fs.readFileSync(path.join(__dirname, "../../src/data/sampleCharacter.ts"), "utf8"), svg = src.slice(src.indexOf("`") + 1, src.lastIndexOf("`"));
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "t2v2-")), "hero.svg"); fs.writeFileSync(file, svg);
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: Number(process.env.DSF || 1) }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(() => { try { localStorage.removeItem("t2.charMode"); localStorage.removeItem("t2.charTab"); } catch {} });
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const S = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms), shot = async (n) => { if (SHOT) await p.screenshot({ path: `${SHOT}/v2-${n}.png` }); };
  await S(() => { const s = window.__t2.useApp.getState(); s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, frame: { ...s.doc.scene.frame, bg: "#ece6d8" }, nodes: {}, root: [], lights: [], mods: undefined, sun: undefined, anim: { fps: 24, frames: 48, tracks: {} }, world: undefined } }); });
  await p.click('button[data-mode="character"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady);
  await p.click(".char-new"); await p.setInputFiles(".ced-svg-file", file); await p.waitForSelector(".ced-found-item");
  await p.click('.ced-step[data-step="skeleton"]'); await p.click(".ced-autofit"); await p.click(".ced-next"); await p.click(".ced-auto"); await p.click(".ced-nearest"); await p.click(".ced-done"); await wait(300);
  const cid = await S(() => { const a = window.__t2.useApp.getState(), ch = Object.values(a.doc.scene.nodes).find((n) => n.extra && n.extra.rig); a.select([ch.id]); a.setView({ cx: ch.t.x, cy: ch.t.y - 380, zoom: 0.9 }); return ch.id; });
  const st = () => S(() => { const a = window.__t2.useApp.getState(); return { tool: a.tool, rail: [...document.querySelectorAll(".t2-tools .rail-hidden button")].map((q) => q.dataset.tool), on: document.querySelector(".char-mode.on")?.dataset.cmode }; });
  const has = (sel) => p.$(sel).then((x) => !!x);
  // ⬚ Object
  await p.click('.char-mode[data-cmode="object"]'); await wait(200); let s = await st();
  ok((await p.$$(".char-mode")).length === 4 && s.on === "object" && s.tool === "select" && s.rail.join() === "select,stage,xform", `(1) 4 mode buttons; ⬚ Object: tool ${s.tool}, rail ${s.rail.join(" ")}`);
  ok((await has(".char-size")) && (await has(".char-opacity")) && (await has(".char-turn-grid")) && (await has(".prop-kind")) && !(await has(".lib-tabs")) && !(await has(".char-part-chip")), "(2) Object cards: size, opacity, turn, props - no library, no part chips"); await shot("object");
  await p.fill(".char-opacity", "60").catch(() => {}); await S(() => { const el = document.querySelector(".char-opacity"); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; set.call(el, "60"); el.dispatchEvent(new Event("input", { bubbles: true })); }); await wait(100);
  const op = await S((c) => window.__t2.useApp.getState().doc.scene.nodes[c].opacity, cid); await S((c) => { const a = window.__t2.useApp.getState(), sc = a.doc.scene; a.setScene({ ...sc, nodes: { ...sc.nodes, [c]: { ...sc.nodes[c], opacity: 1 } } }, "op"); }, cid);
  ok(Math.abs(op - 0.6) < 0.01, `(3) Opacity slider: the character's opacity ${op}`);
  // ✎ Edit (Tab)
  await p.mouse.move(800, 500); await p.keyboard.press("Tab"); await wait(200); s = await st();
  ok(s.on === "edit" && s.tool === "direct" && s.rail.includes("pen") && s.rail.includes("liquify") && !s.rail.includes("bones") && !s.rail.includes("select"), `(4) Tab = ✎ Edit: tool ${s.tool}, ${s.rail.length} tools (${s.rail.join(" ")})`);
  const headAt = await S(() => { const sc = window.__t2.useApp.getState().doc.scene, h = Object.values(sc.nodes).find((n) => n.name === "head"), sh = sc.nodes[h.children[0]], W = window.__t2.worldAff(sc, sh), nums = sh.geom.d.match(/-?\d+(\.\d+)?/g).map(Number); let x = 0, y = 0, n = 0; for (let i = 0; i + 1 < nums.length; i += 2) { x += W[0] * nums[i] + W[2] * nums[i + 1] + W[4]; y += W[1] * nums[i] + W[3] * nums[i + 1] + W[5]; n++; } return [x / n, y / n]; });
  const pix = async (w) => { const [cx, cy] = await S((q) => window.__t2.worldToClient(q[0], q[1]), w), buf = await p.screenshot({ clip: { x: cx - 3, y: cy - 3, width: 6, height: 6 } });      // the GPU canvas can't be read back: a screenshot
    return p.evaluate(async (b64) => { const img = new Image(); img.src = "data:image/png;base64," + b64; await img.decode(); const c = document.createElement("canvas"); c.width = img.width; c.height = img.height; const x = c.getContext("2d"); x.drawImage(img, 0, 0); return [...x.getImageData(img.width >> 1, img.height >> 1, 1, 1).data]; }, buf.toString("base64")); };
  await p.mouse.move(5, 500); const px0 = await pix(headAt);
  await p.click('.char-part-chip[data-part="torso"]'); await p.mouse.move(5, 500); await wait(300); const px1 = await pix(headAt);
  const bg = [0xec, 0xe6, 0xd8], dist = (a) => Math.hypot(a[0] - bg[0], a[1] - bg[1], a[2] - bg[2]);
  ok(dist(px1) < dist(px0) * 0.6, `(5) a part chosen (torso): the head fades toward the background (${px0.slice(0, 3)} -> ${px1.slice(0, 3)})`); await shot("edit");
  // draw a rectangle on the torso -> it goes INTO the torso part
  const torsoShapes = () => S(() => { const sc = window.__t2.useApp.getState().doc.scene, t = Object.values(sc.nodes).find((n) => n.name === "torso"); const out = []; const walk = (id) => { const n = sc.nodes[id]; if (!n) return; if (n.kind === "shape") out.push(id); if (n.children) n.children.forEach(walk); }; walk(t.id); return { n: out.length, loose: sc.root.filter((q) => sc.nodes[q].kind === "shape").length }; });
  const t0 = await torsoShapes(); await p.keyboard.press("r"); await wait(100);
  const tc = await S(() => { const sc = window.__t2.useApp.getState().doc.scene, t = Object.values(sc.nodes).find((n) => n.name === "torso"), sh = sc.nodes[t.children[0]], W = window.__t2.worldAff(sc, sh), nums = sh.geom.d.match(/-?\d+(\.\d+)?/g).map(Number); let x = 0, y = 0, n = 0; for (let i = 0; i + 1 < nums.length; i += 2) { x += W[0] * nums[i] + W[2] * nums[i + 1] + W[4]; y += W[1] * nums[i] + W[3] * nums[i + 1] + W[5]; n++; } return window.__t2.worldToClient(x / n, y / n); });
  await p.mouse.move(tc[0] - 15, tc[1] - 10); await p.mouse.down(); await p.mouse.move(tc[0] + 15, tc[1] + 10, { steps: 6 }); await p.mouse.up(); await wait(300);
  const t1 = await torsoShapes();
  ok((await st()).tool === "rect" && t1.n === t0.n + 1 && t1.loose === 0, `(6) R = Rectangle (stays in Edit); the drawn rect went into torso (${t0.n} -> ${t1.n} shapes, ${t1.loose} loose)`);
  await p.click('.char-part-chip[data-part="torso"]'); await wait(150); await p.locator(".char-fill").fill("#00aa44"); await wait(150);
  const fills = await S(() => { const sc = window.__t2.useApp.getState().doc.scene, t = Object.values(sc.nodes).find((n) => n.name === "torso"); return t.children.map((q) => sc.nodes[q]).filter((n) => n.kind === "shape").map((n) => n.fill && n.fill.color); });
  ok(fills.length >= 2 && fills.every((c) => c === "#00aa44"), `(7) Look card: Fill recolours every shape of the part (${fills.join(" ")})`);
  // 🦴 Pose (Ctrl+Tab)
  await p.mouse.move(800, 500); await p.keyboard.press("Control+Tab"); await wait(300); s = await st();
  ok(s.on === "pose" && s.tool === "bones" && s.rail.join() === "bones,stage" && (await has(".lib-tabs, .lib-loading")) && (await has(".char-key-pose")) && !(await has(".char-size")), `(8) Ctrl+Tab = 🦴 Pose: tool ${s.tool}, rail ${s.rail.join(" ")}; pose card + library, no Object cards`); await shot("pose");
  await S((c) => { const a = window.__t2.useApp.getState(), sc = a.doc.scene, n = sc.nodes[c]; a.setScene({ ...sc, nodes: { ...sc.nodes, [c]: { ...n, extra: { ...n.extra, rig: { ...n.extra.rig, pose: { uaR: 40 } } } } } }, "pose"); }, cid);
  await p.click(".char-mirror"); await wait(100); const pz = await S((c) => window.__t2.useApp.getState().doc.scene.nodes[c].extra.rig.pose, cid);
  ok(Math.abs(Math.abs(pz.uaL || 0) - 40) < 0.01 && Math.abs(pz.uaR || 0) < 0.01, "(9) ⇋ Mirror: the right arm's turn moved to the left arm " + JSON.stringify(pz));
  await p.click(".char-reset-pose"); await wait(100);
  ok(JSON.stringify(await S((c) => window.__t2.useApp.getState().doc.scene.nodes[c].extra.rig.pose, cid)) === "{}", "(10) ↺ Rest pose");
  // a tool key of another mode switches to that mode
  await p.mouse.move(800, 500); await p.keyboard.press("p"); await wait(150); s = await st();
  ok(s.on === "edit" && s.tool === "pen", `(11) P (Pen) in Pose mode -> ✎ Edit (${s.on}, ${s.tool})`);
  await p.keyboard.press("Escape"); await p.keyboard.press("v"); await wait(150); s = await st();
  ok(s.on === "object" && s.tool === "select", `(12) V (Select) -> ⬚ Object (${s.on})`);
  // 🙂 Face
  await p.click('.char-mode[data-cmode="face"]'); await wait(200); s = await st();
  ok(s.on === "face" && (await has(".face-style, .face-box")) && !(await has(".char-key-pose")) && !(await has(".char-size")), `(13) 🙂 Face: the face rig only (rail ${s.rail.join(" ")})`);
  // removed controls
  await p.click('.char-mode[data-cmode="object"]'); await wait(100);
  const gone = await S(() => [".char-tool-fit", ".char-tool-addbones", ".char-bind-near", ".char-role", ".char-side", ".char-bone-lock", ".char-del-bone", ".char-tab", ".draw-tool"].filter((q) => document.querySelector(q)));
  const exN = await p.$$eval(".char-example", (e) => e.length), menuOpen = await p.$eval(".char-examples-menu", (e) => e.open);
  ok(!gone.length && exN === 17 && !menuOpen, `(14) removed: Fit joints / Add bones / Bind / bone setup / tabs / Draw section (${gone.join(" ") || "none left"}); Examples = one closed menu with ${exN}`);
  await S((c) => window.__t2.useApp.getState().select([c]), cid); await wait(100);
  const css = await p.evaluate(() => { const h = document.querySelector(".char-card > h4"), r = document.querySelector(".char-card .prop"); return [parseFloat(getComputedStyle(h).fontSize), Number(getComputedStyle(h).fontWeight), parseFloat(getComputedStyle(r).fontSize)]; });
  ok(css[0] >= css[2] + 1 && css[1] >= 700, `(15) card headings ${css[0]}px / ${css[1]} vs settings ${css[2]}px`);
  ok(!errs.length, "no page errors " + errs.join(" | "));
  await b.close(); console.log(fails ? fails + " FAILED" : "all ok"); process.exit(fails ? 1 : 0);
})();
