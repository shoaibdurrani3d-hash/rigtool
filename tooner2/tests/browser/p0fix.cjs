// P0 owner fixes (2026-12-09, from the owner's 2 screen recordings):
//  (1) cat picture: bones up the tail (the last bone stays selected), Add Pin round the body -> the pins must HOLD STILL (they followed
//      the tail bone, the whole cat bent); a pin follows a bone only when that bone is picked in the list on purpose.
//  (2) Preview on -> the object deleted -> a new object: Preview must be off and Add Bone working (it was stuck, everything greyed out).
//  (3) leaving Preview puts back only the pose (never the whole scene). (4) Esc never closes an editor. (5) Spring Preview off puts back
//  only the dragged object; a preset picked during Preview stays (one undo step).
const { chromium } = require("playwright"), fs = require("fs"), path = require("path");
const OUT = process.env.OUT || "p0fix-out", URL = process.env.URL || "http://localhost:5200/";
fs.mkdirSync(OUT, { recursive: true });
let fails = 0; const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 1000 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  const S = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms);
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 30000 });
  await p.click('button[data-mode="animate"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady && window.__t2.useApp.getState().mode === "animate");
  // a "cat" picture 400 x 400: a body (ellipse) + a tail to the left
  await S(async () => {
    const T = window.__t2, st = T.useApp.getState(), cv = document.createElement("canvas"); cv.width = 400; cv.height = 400; const x = cv.getContext("2d");
    x.fillStyle = "#c98a4a"; x.beginPath(); x.ellipse(250, 220, 90, 150, 0, 0, 7); x.fill(); x.fillStyle = "#8a5a2a"; x.fillRect(30, 330, 140, 22);
    const A = await import("/src/ui/importArt.ts"); let s = { ...st.doc.scene, frame: { w: 1920, h: 1080, bg: "#24304a" }, nodes: {}, root: [], lights: [], autoLights: false, mods: [], anim: { fps: 24, frames: 48, tracks: {} } };
    const r = A.artFromImage(s, { id: "txcat", name: "Cat", kind: "image", data: cv.toDataURL("image/png"), w: 400, h: 400 }); s = r.scene; window.__cat = r.id;
    st.loadDoc({ ...st.doc, scene: s }); const rc = document.querySelector(".t2-gl").getBoundingClientRect(); T.useApp.getState().setView({ cx: 960, cy: 540, zoom: Math.min(rc.width / 1920, rc.height / 1080) * 0.98 }); T.useApp.getState().select([r.id]);
  });
  const cat = await S(() => window.__cat);
  const scr = (px, py, id) => S(([px, py, id]) => { const T = window.__t2, s = T.useApp.getState().doc.scene, n = s.nodes[id || window.__cat], m = T.worldAff(s, n); const x = -200 + px, y = -200 + py; return T.worldToClient(m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]); }, [px, py, id]);
  const mod = () => S((id) => { const s = window.__t2.useApp.getState().doc.scene, m = (s.mods || []).find((q) => q.type === "bones" && q.targets[0] === id); return m ? { id: m.id, p: m.p } : null; }, cat);
  const BE = () => S(() => import("/src/ui/boneEditor.tsx").then((M) => { const b = M.useBoneEd.getState(); return { sel: b.sel, mode: b.mode, preview: b.preview }; }));
  const click = async (px, py) => { const c = await scr(px, py); await p.mouse.click(c[0], c[1]); await wait(40); };

  // ---- (1) bones up the tail, then Add Pin straight away (the last bone still selected) ----
  await p.click('button[data-tool="fbones"]').catch(() => S(() => window.__t2.useApp.setState({ tool: "fbones" })));
  await p.waitForSelector(".bone-panel .cta-grid");
  for (const [x, y] of [[170, 340], [125, 340], [80, 340], [35, 340]]) await click(x, y);
  ok((await BE()).sel !== null && JSON.parse((await mod()).p.bones).length === 3, "tail: 3 bones, the last one selected (as in the recording)");
  await p.click('button[data-bmode="pin"]');
  ok((await BE()).sel === null && await p.locator(".be-pinstate", { hasText: "New pins hold still" }).count() === 1, "Add Pin: the bone selection is cleared - 'New pins hold still'");
  for (const [x, y] of [[250, 80], [330, 160], [330, 290], [250, 360], [170, 220]]) await click(x, y);
  let pins = JSON.parse((await mod()).p.pins); ok(pins.length === 5 && pins.every((q) => q.length === 2), `5 pins round the body, none tied to a bone (${JSON.stringify(pins.map((q) => q.length))})`);
  // a pin that follows a bone only on purpose: pick Bone 2 in the list while Add Pin is on
  await p.click(".lm-row.bone >> nth=1"); ok(await p.locator(".be-pinstate", { hasText: "New pins follow" }).count() === 1, "picking a bone in the list while Add Pin is on: 'New pins follow Bone 2'");
  await click(100, 300); pins = JSON.parse((await mod()).p.pins); ok(pins.length === 6 && pins[5].length === 3, "that pin follows the bone (it is drawn orange with a line to it)");
  await p.click(".be-pinfix"); ok((await BE()).sel === null, "'Hold still' goes back to pins that hold still");
  await click(100, 300); pins = JSON.parse((await mod()).p.pins); ok(pins.length === 5, "(clicking that pin again removes it)");
  await p.click('button[data-bmode="pin"]');      // Add Pin off
  // Preview IK: drag the tail tip -> the pinned body stays
  await p.click(".be-preview"); const tip = await scr(35, 340); await p.mouse.move(tip[0], tip[1]); await p.mouse.down(); await p.mouse.move(tip[0] + 40, tip[1] - 140, { steps: 10 }); await p.mouse.up(); await wait(80);
  const moveAt = await S(async (id) => { const s = window.__t2.useApp.getState().doc.scene, D = await import("/src/core/deform.ts"), F = await import("/src/core/freeBones.ts"), P = D.ffdParts(s, id, 0);
    const d = (x, y) => { const q = F.skinPoint(P.fb, x, y); return Math.hypot(q[0] - x, q[1] - y); }; return { head: d(50, -120), pin: d(50, -120), side: d(130, 90), tail: d(-165, 140) }; }, cat);
  ok(moveAt.head < 2 && moveAt.side < 3 && moveAt.tail > 20, `Preview drag of the tail: the tail moves ${moveAt.tail.toFixed(0)}, the pinned body stays (head ${moveAt.head.toFixed(2)}, side ${moveAt.side.toFixed(2)})`);
  await S(() => window.__t2.idle()); await p.screenshot({ path: path.join(OUT, "1-cat-pins-hold.png") });
  const posed = (await mod()).p; await p.click(".be-preview"); const back = (await mod()).p;
  ok(Object.keys(posed).some((k) => /^r_/.test(k) && posed[k]) && Object.keys(back).filter((k) => /^r_/.test(k)).every((k) => !back[k]), "Preview off: the bones back to rest");

  // ---- (3) Preview off puts back only the pose: a shape added meanwhile stays ----
  await p.click(".be-preview"); await p.mouse.move(tip[0], tip[1]); await p.mouse.down(); await p.mouse.move(tip[0] + 30, tip[1] - 90, { steps: 6 }); await p.mouse.up();
  await S(() => { const st = window.__t2.useApp.getState(), s = st.doc.scene; st.setScene({ ...s, nodes: { ...s.nodes, extra1: { id: "extra1", kind: "shape", name: "Added during preview", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 300, y: 300, rot: 0, sx: 1, sy: 1 }, geom: { type: "rect", w: 60, h: 60 }, fill: { type: "solid", color: "#5c5" }, stroke: null } }, root: [...s.root, "extra1"] }, "add"); });
  await p.click(".be-preview"); let s = await S(() => window.__t2.useApp.getState().doc.scene);
  ok(!!s.nodes.extra1 && Object.keys((await mod()).p).filter((k) => /^r_/.test(k)).every((k) => !(s.mods[0].p[k])), "Preview off: the shape added meanwhile stays, only the pose is put back");

  // ---- (2) Preview on -> the object deleted -> a new object: Preview off, Add Bone works ----
  await p.click(".be-preview"); ok((await BE()).preview, "Preview on again");
  await S((id) => { const st = window.__t2.useApp.getState(), s = st.doc.scene, nodes = { ...s.nodes }; delete nodes[id]; st.setScene({ ...s, nodes, root: s.root.filter((r) => r !== id), mods: [] }, "delete"); st.select([]); }, cat);
  await wait(100); ok(!(await BE()).preview, "the object deleted: Preview is off by itself");
  await S(() => { const st = window.__t2.useApp.getState(), s = st.doc.scene; st.setScene({ ...s, nodes: { ...s.nodes, egg: { id: "egg", kind: "shape", name: "Ellipse", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 960, y: 540, rot: 0, sx: 1, sy: 1 }, geom: { type: "ellipse", rx: 120, ry: 200 }, fill: { type: "solid", color: "#d6a" }, stroke: null } }, root: [...s.root, "egg"] }, "new"); st.select(["egg"]); });
  await wait(100);
  ok(await p.locator(".be-add:not([disabled])").count() === 1 && await p.locator(".be-preview.on").count() === 0, "the new object: Add Bone enabled, Preview not stuck");
  const e0 = await S(() => window.__t2.worldToClient(960, 640)), e1 = await S(() => window.__t2.worldToClient(960, 440));
  await p.mouse.click(e0[0], e0[1]); await wait(40); await p.mouse.click(e1[0], e1[1]); await wait(60);
  const eb = await S(() => { const m = (window.__t2.useApp.getState().doc.scene.mods || []).find((q) => q.targets[0] === "egg"); return m ? JSON.parse(m.p.bones).length : 0; });
  ok(eb === 1 && !(await S(() => window.__t2.useApp.getState().doc.scene.nodes[window.__cat])), `click, click on the new object = a bone (${eb}); the deleted object did not come back`);
  await S(() => window.__t2.idle()); await p.screenshot({ path: path.join(OUT, "2-new-object-after-delete.png") });

  // ---- (4) Esc never closes an editor ----
  for (const t of ["fbones", "fpose", "spring", "ffd", "cmask"]) {
    await S((t) => { const st = window.__t2.useApp.getState(); st.setTool(t); st.select(["egg"]); }, t); await wait(80);
    await p.mouse.move(200, 200); await p.keyboard.press("Escape"); await wait(60);
    const r = await S(() => ({ tool: window.__t2.useApp.getState().tool, sel: window.__t2.useApp.getState().selection.join() }));
    ok(r.tool === t && r.sel === "egg", `Esc in ${t}: the editor stays open, the object stays selected`);
  }
  // ---- (5) Spring Preview off puts back only the dragged object; a preset picked meanwhile stays (one undo step) ----
  await S(() => { const st = window.__t2.useApp.getState(); st.setTool("fbones"); st.select(["egg"]); }); await wait(80);
  const e2 = await S(() => window.__t2.worldToClient(960, 340)); await p.mouse.click(e1[0], e1[1]); await wait(40); await p.mouse.click(e2[0], e2[1]); await wait(40); await p.keyboard.press("Enter").catch(() => {});
  await S(() => window.__t2.useApp.getState().setTool("spring")); await p.waitForSelector(".spring-panel");
  await p.click(".lm-row.bone").catch(() => {}); await S(() => import("/src/ui/boneEditor.tsx").then((M) => { const m = window.__t2.useApp.getState().doc.scene.mods.find((q) => q.targets[0] === "egg"); M.useBoneEd.getState().set({ sel: JSON.parse(m.p.bones)[0].id }); }));
  await p.click(".spr-assign"); await wait(60);
  const t0 = await S(() => ({ ...window.__t2.useApp.getState().doc.scene.nodes.egg.t }));
  await p.click(".spr-preview"); const c0 = await S(() => window.__t2.worldToClient(960, 540)); await p.mouse.move(c0[0], c0[1]); await p.mouse.down(); await p.mouse.move(c0[0] + 120, c0[1], { steps: 8 }); await p.mouse.up();
  await p.click('.spr-presets button[data-spr="rubbery"]'); await wait(50); await p.click(".spr-preview"); await wait(50);
  s = await S(() => window.__t2.useApp.getState().doc.scene); const g = JSON.parse(s.mods.find((q) => q.targets[0] === "egg").p.spr);
  ok(Math.abs(s.nodes.egg.t.x - t0.x) < 1e-6 && g[0].preset === "rubbery", `Spring Preview off: the object back where it was (x ${s.nodes.egg.t.x}), the Rubbery preset kept`);
  await S(() => window.__t2.useApp.getState().undo()); s = await S(() => window.__t2.useApp.getState().doc.scene);
  ok(JSON.parse(s.mods.find((q) => q.targets[0] === "egg").p.spr)[0].preset !== "rubbery" && Math.abs(s.nodes.egg.t.x - t0.x) < 1e-6, "one Undo takes the preset back (the drag was never an undo step)");

  ok(!errs.length, errs.length ? "page errors: " + errs.slice(0, 3).join(" | ") : "no page errors");
  console.log(fails ? fails + " FAILED" : "all ok"); await b.close(); process.exit(fails ? 1 : 0);
})();
