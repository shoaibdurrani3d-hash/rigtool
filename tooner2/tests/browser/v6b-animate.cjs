// V6 / V6b Animate mode, driven by the mouse like a user: FFD Editor (lattice points with falloff, keys, a preset), Free bones (a tail and
// a neck drawn by clicks, pins on the feet), Pose bones (IK drag = keys), Spring group (Bouncy) on the tail while the dino moves.
// ART=dir (dino.svg)  OUT=dir  -> screenshots + v6b-animate.mp4 (frames 0..72)
const { chromium } = require("playwright"), fs = require("fs"), path = require("path"), { execSync } = require("child_process");
const OUT = process.env.OUT || "v6b-out", ART = process.env.ART, URL = process.env.URL || "http://localhost:5200/";
fs.mkdirSync(OUT, { recursive: true });
const SRC = fs.readFileSync(path.join(ART, "dino.svg"), "utf8");
let fails = 0; const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1700, height: 1000 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 30000 });
  await p.click('button[data-mode="animate"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady && window.__t2.useApp.getState().mode === "animate");
  const S = (f, a) => p.evaluate(f, a);
  // the dino as one group (its parts inside), frames 0..72
  await S((src) => {
    const T = window.__t2, st = T.useApp.getState(), { parts, box } = T.ffd.svgDoc(src), nodes = {}, sc = 700 / (box.y1 - box.y0);
    const kids = parts.map((q, i) => { const id = "d_" + i; nodes[id] = { id, kind: "shape", name: id, parent: "dino", visible: true, locked: false, opacity: q.opacity ?? 1, depth: 1, t: { x: -(box.x0 + box.x1) / 2, y: -box.y1, rot: 0, sx: 1, sy: 1 }, geom: { type: "path", d: q.d, ...(q.evenodd ? { evenodd: true } : {}) }, fill: q.fill, stroke: q.stroke }; return id; });
    nodes.dino = { id: "dino", kind: "group", name: "Dino", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 820, y: 930, rot: 0, sx: sc, sy: sc }, children: kids };
    st.loadDoc({ ...st.doc, scene: { ...st.doc.scene, frame: { w: 1920, h: 1080, bg: "#fbf8f2" }, nodes, root: ["dino"], lights: [], autoLights: false, mods: [], anim: { fps: 24, frames: 72, tracks: {} } } });
    const r = document.querySelector(".t2-gl").getBoundingClientRect(); st.setView({ cx: 960, cy: 560, zoom: Math.min(r.width / 1920, r.height / 1080) * 0.98 });
    window.__dbox = box; window.__dsc = sc; st.select(["dino"]);
  }, SRC);
  // a point of the drawing (u, v in 0..1 of its box) -> the screen
  const at = (u, v) => S(([u, v]) => { const T = window.__t2, B = window.__dbox, g = T.useApp.getState().doc.scene.nodes.dino, X = B.x0 + u * (B.x1 - B.x0), Y = B.y0 + v * (B.y1 - B.y0), c = T.worldToClient(g.t.x + (X - (B.x0 + B.x1) / 2) * g.t.sx, g.t.y + (Y - B.y1) * g.t.sy); return c; }, [u, v]);
  const shot = async (n) => { await S(() => window.__t2.idle()); await p.waitForTimeout(60); await p.screenshot({ path: path.join(OUT, n + ".png") }); };
  const frame = (f) => S((f) => window.__t2.useApp.getState().setFrame(f), f);
  const range = (sel, v) => S(([sel, v]) => { const el = document.querySelector(sel), set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; set.call(el, String(v)); el.dispatchEvent(new Event("input", { bubbles: true })); }, [sel, v]);
  const drag = async (a, b2, steps = 12) => { await p.mouse.move(a[0], a[1]); await p.mouse.down(); for (let i = 1; i <= steps; i++) await p.mouse.move(a[0] + ((b2[0] - a[0]) * i) / steps, a[1] + ((b2[1] - a[1]) * i) / steps); await p.mouse.up(); };
  const tool = async (id) => { const l = p.locator(`button[data-tool="${id}"]:visible`); if (await l.count()) await l.first().click(); else await S((id) => window.__t2.useApp.setState({ tool: id }), id); await p.waitForFunction((id) => window.__t2.useApp.getState().tool === id, id); };
  const scene = () => S(() => { const s = window.__t2.useApp.getState().doc.scene; return { mods: s.mods.map((m) => ({ id: m.id, type: m.type, p: m.p })), tracks: Object.keys(s.anim.tracks) }; });

  // ---- FFD ----
  await tool("ffd"); await p.waitForSelector(".ffd-panel");
  await frame(0); await p.click(".ffd-setkey"); await range(".ffd-fall", 45);
  let sc = await scene(); ok(sc.mods.length === 1 && sc.mods[0].type === "ffd" && JSON.parse(sc.mods[0].p.keys).length === 1, "FFD: Set Key makes the FFD layer on the dino + a key at 0");
  const box = String(sc.mods[0].p.box).split(",").map(Number);
  const latt = (i, j) => S(([i, j, box]) => { const T = window.__t2, sc = T.useApp.getState().doc.scene, m = T.worldAff(sc, sc.nodes.dino, false), X = box[0] + (i / 4) * (box[2] - box[0]), Y = box[1] + (j / 4) * (box[3] - box[1]); return T.worldToClient(m[0] * X + m[2] * Y + m[4], m[1] * X + m[3] * Y + m[5]); }, [i, j, box]);
  await frame(0); await shot("01-ffd-lattice");
  const hp = await latt(4, 0); await frame(24); await drag(hp, [hp[0] + 70, hp[1] + 60]);
  sc = await scene(); const k1 = JSON.parse(sc.mods[0].p.keys);
  ok(k1.length === 2 && k1[1].f === 24, "FFD: dragging the head's corner point = a key at frame 24");
  const pts = k1[1].pts, moved = (k) => Math.hypot(pts[k * 2], pts[k * 2 + 1]);
  ok(moved(4) > 0.05 && moved(3) > 0.01 && moved(9) > 0.005 && moved(24) < 1e-9, `FFD falloff: the dragged point moved ${moved(4).toFixed(3)}, its neighbours follow (${moved(3).toFixed(3)}, ${moved(9).toFixed(3)}), the far corner stays`);
  await shot("02-ffd-drag-falloff");
  await frame(48); await p.click(".ffd-tabs2 button:nth-child(2)"); await p.click('.ffd-shape[data-shape="topDown"]');
  sc = await scene(); ok(JSON.parse(sc.mods[0].p.keys).length === 3 && (await S(() => document.querySelectorAll(".ffd-grid4 .ffd-shape").length)) === 24, "FFD preset (Edges tab, 24 presets: Top edge down) = a key at frame 48");
  await frame(30); await p.click('[data-sec="ffd-keys"] .sec-head'); await p.selectOption(".ffd-curve", "elastic"); sc = await scene(); ok(JSON.parse(sc.mods[0].p.keys).find((k) => k.f === 24)?.c === "elastic", "FFD curve: Elastic from frame 24");
  await shot("03-ffd-preset");
  await frame(60); await p.click(".ffd-setkey"); sc = await scene(); ok(JSON.parse(sc.mods[0].p.keys).length === 4, "FFD Set Key at frame 60");

  // ---- Free bones: the tail (3 bones), the neck (3 bones), pins on the feet ----
  await tool("fbones"); await p.waitForSelector(".bone-panel");
  for (const [u, v] of [[0.3, 0.74], [0.17, 0.8], [0.07, 0.74], [0.08, 0.6]]) { const c = await at(u, v); await p.mouse.click(c[0], c[1]); await p.waitForTimeout(40); }
  await p.keyboard.press("Escape");
  for (const [u, v] of [[0.62, 0.64], [0.66, 0.42], [0.72, 0.22], [0.82, 0.1]]) { const c = await at(u, v); await p.mouse.click(c[0], c[1]); await p.waitForTimeout(40); }
  await p.keyboard.press("Escape");
  await p.click('button[data-bmode="pin"]'); for (const [u, v] of [[0.38, 0.95], [0.62, 0.96], [0.45, 0.55]]) { const c = await at(u, v); await p.mouse.click(c[0], c[1]); await p.waitForTimeout(40); }
  sc = await scene(); const fb = sc.mods.find((m) => m.type === "bones"), bones = fb ? JSON.parse(fb.p.bones) : [], pins = fb ? JSON.parse(fb.p.pins) : [];
  ok(bones.length === 6 && bones.filter((q) => q.par).length === 4 && pins.length === 3, `Bones: clicks made ${bones.length} bones (2 chains) + ${pins.length} pins`);
  await shot("04-bones");

  // ---- Spring on the tail (Rubbery) + the dino moves ----
  await p.click(".lm-row.bone"); await tool("spring"); await p.waitForSelector(".spring-panel"); await p.click(".spr-assign"); await p.click('.spr-presets button[data-spr="rubbery"]');
  sc = await scene(); const spr = JSON.parse(sc.mods.find((m) => m.type === "bones").p.spr); ok(spr.length === 1 && spr[0].bones.length === 3 && spr[0].preset === "rubbery", "Spring Editor: Assign to Group (+ child bones) + Rubbery on the 3 tail bones");
  await S(() => { const T = window.__t2, st = T.useApp.getState(); let s = st.doc.scene; const key = (p, f, v) => { s = { ...s, anim: { ...s.anim, tracks: { ...s.anim.tracks, dino: { ...(s.anim.tracks.dino || {}), [p]: [...((s.anim.tracks.dino || {})[p] || []), { f, v, i: "ease", o: "ease" }] } } } }; };
    key("t.y", 0, 930); key("t.y", 10, 800); key("t.y", 20, 930); key("t.y", 40, 930); key("t.y", 48, 860); key("t.y", 56, 930); st.setScene(s, "jumps"); });

  console.log("dino tracks", await S(() => { const s = window.__t2.useApp.getState(); s.setFrame(10); return JSON.stringify(s.doc.scene.anim.tracks.dino) + " t.y@10=" + window.__t2.useApp.getState().doc.scene.nodes.dino.t.y; }));
  // ---- Pose: rest keys at 0 and 60, the neck's end bone dragged with IK at frame 30 ----
  await tool("fpose"); await frame(0); await p.click(".mk-keyall"); await frame(60); await p.click(".mk-keyall"); await frame(30);      // P6: the Motion Key Editor's ◆ Key all holds the rest pose at 0 and 60
  const tip = await at(0.82, 0.1); await drag(tip, [tip[0] + 90, tip[1] + 70]);
  sc = await scene(); const fbm = sc.mods.find((m) => m.type === "bones"); ok(sc.tracks.includes("mod:" + fbm.id), "Pose: the IK drag keyed the neck bones (modifier keys)");
  await shot("05-pose-ik");

  // ---- the timeline: FFD keys on the layer row, bone keys as named rows ----
  await S(() => window.__t2.useApp.setState({ timeline: true })); await p.waitForTimeout(300);
  ok(await p.locator(".kf.ffdk").count() === 4, "Timeline: the 4 FFD keys show on the FFD layer's row");
  { // CTA's FFD Clip track: the layer's span is a bar - drag it = move the clip, drag its end = its speed, double-click = edit it
    const ks0 = JSON.parse((await scene()).mods[0].p.keys).map((k) => k.f), xs = await p.$$eval(".kf.ffdk", (e) => e.map((q) => q.getBoundingClientRect().x)), ppf = (xs[xs.length - 1] - xs[0]) / (ks0[ks0.length - 1] - ks0[0]);
    const bar = await p.locator(".ffd-clipbar").boundingBox(), y = bar.y + bar.height / 2, x = bar.x + (ks0[0] + 9 - ks0[0]) * ppf;
    await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + 6 * ppf, y, { steps: 4 }); await p.mouse.move(x + 12 * ppf, y, { steps: 4 }); await p.mouse.up();
    const ks1 = JSON.parse((await scene()).mods[0].p.keys).map((k) => k.f); ok(ks1.join() === ks0.map((f) => f + 12).join(), `FFD clip bar: dragged 12 frames, keys ${ks0} -> ${ks1}`);
    const b2 = await p.locator(".ffd-clipend").boundingBox(), ex = b2.x + b2.width / 2; await p.mouse.move(ex, y); await p.mouse.down(); await p.mouse.move(ex - 15 * ppf, y, { steps: 6 }); await p.mouse.move(ex - 30 * ppf, y, { steps: 6 }); await p.mouse.up();
    const ks2 = JSON.parse((await scene()).mods[0].p.keys).map((k) => k.f); ok(ks2[0] === ks1[0] && Math.abs(ks2[ks2.length - 1] - (ks1[ks1.length - 1] - 30)) <= 1 && ks2.length === 4, `FFD clip bar end: faster clip, keys ${ks2}`);
    await shot("05b-ffd-clip-track");
    await S(() => { const a = window.__t2.useApp.getState(); a.undo(); a.undo(); window.__t2.useApp.setState({ tool: "select" }); });
    await p.dblclick(".ffd-clipbar", { position: { x: 10 * ppf, y: 7 } }); ok((await S(() => window.__t2.useApp.getState().tool)) === "ffd" && JSON.parse((await scene()).mods[0].p.keys).map((k) => k.f).join() === ks0.join(), "FFD clip bar: undo restores it; double-click opens the FFD Editor");
  }
  await tool("ffd"); await frame(24); await shot("06-ffd-panel-timeline");
  await tool("fbones"); await shot("07-bones-panel");
  // ---- play it: frames 0..72 ----
  await S(() => window.__t2.useApp.setState({ tool: "select" })); await S(() => window.__t2.useApp.getState().select([]));
  const head = []; for (let f = 0; f <= 72; f++) { await frame(f); await S(() => window.__t2.idle()); await p.screenshot({ path: path.join(OUT, `f${String(f).padStart(3, "0")}.png`), clip: await S(() => { const T = window.__t2, a = T.worldToClient(250, 150), c = T.worldToClient(1650, 1000); return { x: a[0], y: a[1], width: c[0] - a[0], height: c[1] - a[1] }; }) }); }
  try { execSync(`ffmpeg -v error -y -framerate 24 -i ${OUT}/f%03d.png -vf "scale=1280:-2:flags=lanczos" -c:v libx264 -crf 18 -pix_fmt yuv420p ${OUT}/v6b-animate.mp4`); console.log("video", OUT + "/v6b-animate.mp4"); } catch (e) { console.log("ffmpeg failed", String(e).slice(0, 200)); }
  void head;
  ok(!errs.length, errs.length ? "page errors: " + errs.slice(0, 3).join(" | ") : "no page errors");
  console.log(fails ? fails + " FAILED" : "all ok"); await b.close(); process.exit(fails ? 1 : 0);
})();
