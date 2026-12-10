// P5 (CTA plan: live drag + Record in the Bone Editor, Spring Editor and FFD). The Spring Editor's part is in springed / p4spring.
//  - Bone Editor Preview: the spring bones swing LIVE while a bone is dragged; ● Record my drag = that drag keyed from the playhead
//  - FFD Editor: ● Record my drag = a lattice drag keyed frame by frame (off = one key); Spring › Preview: drag the object, the jelly
//    reacts live, right-click = off and back; ● Record = the object's position keys
const { chromium } = require("playwright"), fs = require("fs"), path = require("path");
const OUT = process.env.OUT || "p5live-out", URL = process.env.URL || "http://localhost:5200/";
fs.mkdirSync(OUT, { recursive: true });
let fails = 0; const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 1000 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  const S = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms), shot = async (n) => { await S(() => window.__t2.idle()); await wait(80); await p.screenshot({ path: path.join(OUT, n + ".png") }); };
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 30000 });
  await p.click('button[data-mode="animate"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady && window.__t2.useApp.getState().mode === "animate");
  // a flag (3 bones up, Bone_2 / Bone_3 spring) and a blob for the FFD
  await S(async () => {
    const st = window.__t2.useApp.getState(), M = await import("/src/core/mods.ts"), F = await import("/src/core/freeBones.ts");
    const flag = { id: "flag", name: "Flag", kind: "shape", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 600, y: 560, rot: 0, sx: 1, sy: 1 }, geom: { type: "rect", w: 40, h: 200 }, fill: { type: "solid", color: "#f1c40f" }, stroke: null };
    const blob = { id: "blob", name: "Blob", kind: "shape", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 1250, y: 560, rot: 0, sx: 1, sy: 1 }, geom: { type: "ellipse", rx: 130, ry: 100 }, fill: { type: "solid", color: "#2fb35a" }, stroke: null };
    const bones = [0, 1, 2].map((i) => ({ id: "f" + i, n: "Bone_" + (i + 1), par: i ? "f" + (i - 1) : null, h: [0, 90 - i * 60], t: [0, 30 - i * 60] }));
    const m = M.newMod("bones", ["flag"]); m.id = "fm"; m.p = { ...m.p, bones: JSON.stringify(bones), pins: "[]", spr: JSON.stringify([{ id: "g1", name: "Default", bones: ["f1", "f2"], preset: "default", color: "#ff3b30", ...F.springOf("default") }]) };
    st.loadDoc({ ...st.doc, scene: { ...st.doc.scene, frame: { w: 1920, h: 1080, bg: "#24304a" }, nodes: { flag, blob }, root: ["flag", "blob"], lights: [], autoLights: false, mods: [m], anim: { fps: 24, frames: 96, tracks: {} } } });
    const rc = document.querySelector(".t2-gl").getBoundingClientRect(); st.setView({ cx: 960, cy: 540, zoom: Math.min(rc.width / 1920, rc.height / 1080) * 0.9 });
    st.select(["flag"]); st.setTool("fbones");
  });
  await p.waitForSelector(".bone-panel .be-preview");
  const cl = (id, x, y) => S(([id, x, y]) => { const T = window.__t2, s = T.useApp.getState().doc.scene, m = T.worldAff(s, s.nodes[id]); return T.worldToClient(m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]); }, [id, x, y]);
  const mod = (id) => S((id) => window.__t2.useApp.getState().doc.scene.mods.find((q) => q.id === id), id);
  const tracks = (k) => S((k) => { const t = window.__t2.useApp.getState().doc.scene.anim.tracks; return t[k] ?? null; }, k);
  const live = () => S(() => import("/src/core/freeBones.ts").then((F) => { const o = F.LIVE_SPRING.get("fm"); return o ? Math.max(...[...o.values()].map((v) => Math.abs(v[0]) * 100 + Math.abs(v[2]) + Math.abs(v[3]))) : -1; }));
  // ---- Bone Editor Preview: drag Bone_1 (FK turn) - the spring bones swing live ----
  await p.click(".be-preview"); await wait(150); await p.click(".be-pvmode button:nth-child(1)");      // FK
  const a = await cl("flag", 0, 45);      // on Bone_1, near its tip
  await p.mouse.move(a[0], a[1]); await p.mouse.down(); let swing = 0;
  for (let i = 1; i <= 10; i++) { await p.mouse.move(a[0] + i * 12, a[1] + i * 2); await wait(30); swing = Math.max(swing, await live()); }
  let m = await mod("fm");
  ok(Math.abs(m.p.r_f0 || 0) > 5 && swing > 1, `Preview: Bone_1 turned ${Math.round(m.p.r_f0)}° and the spring bones swing live behind it (${swing.toFixed(1)})`);
  await shot("1-bone-preview-live"); await p.mouse.up(); await wait(80);
  ok(!(await tracks("mod:fm")), "nothing is keyed without Record");
  // ---- ● Record my drag ----
  await p.click(".be-preview"); await wait(80); await p.click(".be-preview"); await wait(120); await p.click(".be-pvmode button:nth-child(1)");      // a fresh Preview (the rig back at rest)
  await S(() => window.__t2.useApp.getState().setFrame(10)); await p.click(".be-rec");
  await p.mouse.move(a[0], a[1]); await p.mouse.down();
  for (let i = 1; i <= 12; i++) { await p.mouse.move(a[0] + (i % 2 ? 70 : -70), a[1]); await wait(50); }
  await p.mouse.up(); await wait(150);
  const tr = await tracks("mod:fm"), kr = tr && tr["p.r_f0"] ? tr["p.r_f0"] : [];
  ok(kr.length >= 5 && kr[0].f >= 10 && kr[kr.length - 1].f > kr[0].f + 4 && Math.max(...kr.map((k) => k.v)) > 5 && Math.min(...kr.map((k) => k.v)) < -5, `● Record: the drag became ${kr.length} turn keys of Bone_1 from frame ${kr[0]?.f} to ${kr[kr.length - 1]?.f} (swinging ${Math.round(Math.min(...kr.map((k) => k.v)))}° .. ${Math.round(Math.max(...kr.map((k) => k.v)))}°)`);
  ok(!(await p.locator(".be-rec").isChecked()), "one drag = one take (Record switches off)");
  await p.mouse.click(a[0] + 400, a[1] + 250, { button: "right" }); await wait(120); m = await mod("fm");
  ok(!(await S(() => import("/src/ui/boneEditor.tsx").then((B) => B.useBoneEd.getState().preview))) && Math.abs((m.p.r_f0 || 0) - kr[0].v) < 0.01, "right-click: Preview off, the rig shows the keyed pose at the playhead");
  // ---- FFD: a drag without Record = one key; with ● Record = a key per frame ----
  await S(() => { const st = window.__t2.useApp.getState(); st.select(["blob"]); st.setTool("ffd"); st.setFrame(0); }); await p.waitForSelector(".ffd-panel .ffd-rec");
  const lat = () => S(() => import("/src/ui/ffdEditor.tsx").then(() => { const s = window.__t2.useApp.getState().doc.scene, m = s.mods.find((q) => q.type === "ffd"); return m ? { id: m.id, keys: JSON.parse(m.p.keys || "[]").map((k) => k.f) } : null; }));
  const top = await cl("blob", 0, -100);      // the lattice's top-middle point (3 x 3 by default? found by its place)
  const pt = await S(() => { const T = window.__t2, s = T.useApp.getState().doc.scene, m = T.worldAff(s, s.nodes.blob); return T.worldToClient(m[4] - 130, m[5] - 100); });      // the top-left corner point
  await p.mouse.move(pt[0], pt[1]); await p.mouse.down(); await p.mouse.move(pt[0] - 30, pt[1] - 30, { steps: 5 }); await p.mouse.up(); await wait(120);
  let L1 = await lat(); ok(L1 && L1.keys.length === 1 && L1.keys[0] === 0, `FFD: a plain drag of a lattice point = one key at the playhead (${L1 && L1.keys.join()})`);
  await S(() => window.__t2.useApp.getState().setFrame(20)); await p.click(".ffd-rec");
  const pt2 = [pt[0] - 30, pt[1] - 30]; await p.mouse.move(pt2[0], pt2[1]); await p.mouse.down();
  for (let i = 1; i <= 12; i++) { await p.mouse.move(pt2[0] + (i % 2 ? 40 : -10), pt2[1] + (i % 2 ? -20 : 10)); await wait(50); }
  await p.mouse.up(); await wait(150); L1 = await lat(); const rk = L1.keys.filter((f) => f >= 20);
  ok(rk.length >= 5 && L1.keys.includes(0) && rk[rk.length - 1] > 24, `● Record my drag: the lattice drag became ${rk.length} keys from frame ${rk[0]} to ${rk[rk.length - 1]} (the key at 0 kept)`);
  ok(!(await p.locator(".ffd-rec").isChecked()), "one drag = one take");
  await shot("2-ffd-recorded");
  // ---- FFD Spring › Preview: drag the object, the jelly reacts live; right-click = off and back; ● Record = position keys ----
  if (!(await p.locator(".ffd-spr").count())) await p.click('[data-sec="ffd-spring"] .sec-head');
  await p.check(".ffd-spr"); await wait(100); await S(() => window.__t2.useApp.getState().setFrame(0));
  const x0 = await S(() => window.__t2.useApp.getState().doc.scene.nodes.blob.t.x);
  await p.click(".ffd-pv"); await wait(200);
  const c = await cl("blob", 0, 0), liveF = () => S(() => import("/src/core/freeBones.ts").then((F) => { let a = 0; for (const v of F.LIVE_FFD.values()) for (const q of v) a = Math.max(a, Math.abs(q)); return a; }));
  await p.mouse.move(c[0], c[1]); await p.mouse.down(); let wob = 0;
  for (let i = 1; i <= 10; i++) { await p.mouse.move(c[0] - i * 16, c[1]); await wait(30); wob = Math.max(wob, await liveF()); }
  const x1 = await S(() => window.__t2.useApp.getState().doc.scene.nodes.blob.t.x);
  ok(x0 - x1 > 100 && wob > 0.01, `FFD Spring Preview: the blob follows the drag (${Math.round(x1 - x0)}) and its lattice wobbles live (${wob.toFixed(3)} of the box)`);
  await shot("3-ffd-spring-preview"); await p.mouse.up(); await wait(80);
  await p.mouse.click(c[0], c[1] + 300, { button: "right" }); await wait(150);
  const x2 = await S(() => window.__t2.useApp.getState().doc.scene.nodes.blob.t.x), pvOff = await S(() => import("/src/ui/ffdEditor.tsx").then((M) => !M.useFfdEd.getState().pv)), liveN = await S(() => import("/src/core/freeBones.ts").then((F) => F.LIVE_FFD.size));
  ok(pvOff && Math.abs(x2 - x0) < 1e-6 && liveN === 0, "right-click: Preview off, the blob back where it was, the live jelly cleared");
  await p.click(".ffd-pv"); await wait(120); await p.click(".ffd-pvrec"); await p.mouse.move(c[0], c[1]); await p.mouse.down();
  for (let i = 1; i <= 12; i++) { await p.mouse.move(c[0] + i * 10, c[1] - Math.sin(i / 2) * 30); await wait(45); }
  await p.mouse.up(); await wait(150); const bx = ((await tracks("blob")) || {})["t.x"] || [];
  ok(bx.length >= 5 && bx[bx.length - 1].v > bx[0].v + 60, `● Record: the drag became ${bx.length} position keys of the blob (frames ${bx[0]?.f}-${bx[bx.length - 1]?.f})`);
  await p.mouse.click(c[0], c[1] + 300, { button: "right" }); await wait(100);
  ok(errs.length === 0, "no page errors" + (errs.length ? ": " + errs.join(" | ") : ""));
  await b.close(); console.log(fails ? `${fails} FAILED` : "all ok"); process.exit(fails ? 1 : 0);
})();
