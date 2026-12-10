// owner 2026-12-10: "when we add an image to a bone it just needs the bounding box around the image ... and the density needs to show the
// mesh the shape of the object or png image like cartoon animator has" (CTA Smoothing with Subdivisions)
//  - Add Image trims the file's empty margin (the layer's box hugs the picture) and Keep Parent Transform still lands it in place
//  - Show Wireframe: every layer's mesh follows its outline; Area Mask / Full Image, Density, Expand, Alignment, Affect All Layers
const { chromium } = require("playwright"), fs = require("fs"), path = require("path");
const OUT = process.env.OUT || "r2mesh-out", URL = process.env.URL || "http://localhost:5200/";
fs.mkdirSync(OUT, { recursive: true });
let fails = 0; const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 1000 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  const S = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms), shot = async (n) => { await S(() => window.__t2.idle()); await wait(80); await p.screenshot({ path: path.join(OUT, n + ".png") }); };
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 30000 });
  await p.click('button[data-mode="animate"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady && window.__t2.useApp.getState().mode === "animate");
  await S(() => { const st = window.__t2.useApp.getState(); st.loadDoc({ ...st.doc, scene: { ...st.doc.scene, frame: { w: 1920, h: 1080, bg: "#24304a" }, nodes: {}, root: [], mods: [], anim: { fps: 24, frames: 48, tracks: {} } } }); const rc = document.querySelector(".t2-gl").getBoundingClientRect(); window.__t2.useApp.getState().setView({ cx: 960, cy: 540, zoom: Math.min(rc.width / 1920, rc.height / 1080) * 0.98 }); });
  const png = (draw) => S(async (draw) => { const cv = document.createElement("canvas"); cv.width = 300; cv.height = 500; const g = cv.getContext("2d"); new Function("g", draw)(g); return cv.toDataURL("image/png").split(",")[1]; }, draw);
  const body = await png('g.fillStyle="#9a9aa6"; g.fillRect(110,140,80,190); g.beginPath(); g.arc(150,90,50,0,7); g.fill(); g.fillRect(118,330,26,150); g.fillRect(156,330,26,150); g.fillRect(40,160,70,25); g.fillStyle="#d8352a"; g.fillRect(190,160,80,25); g.fillStyle="#e9c39b"; g.beginPath(); g.arc(275,172,14,0,7); g.fill();');
  const vb = await p.locator(".t2-viewport").boundingBox();
  const drop = (b64, name, x, y) => S(([b64, name, x, y]) => { const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); const dt = new DataTransfer(); dt.items.add(new File([u], name, { type: "image/png" })); document.querySelector(".t2-viewport").dispatchEvent(new DragEvent("drop", { dataTransfer: dt, clientX: x, clientY: y, bubbles: true, cancelable: true })); }, [b64, name, x, y]);
  await drop(body, "Mummy.png", vb.x + vb.width / 2, vb.y + vb.height / 2);
  await p.waitForFunction(() => Object.keys(window.__t2.useApp.getState().doc.scene.nodes).length === 1, null, { timeout: 8000 }); await wait(200);
  const g = await S(() => Object.keys(window.__t2.useApp.getState().doc.scene.nodes)[0]);
  const pc = (px, py) => S(([id, px, py]) => { const T = window.__t2, s = T.useApp.getState().doc.scene, n = s.nodes[id], m = T.worldAff(s, n), x = -150 + px, y = -250 + py, k = (n.geom?.w ?? 300) / 300; return T.worldToClient(m[0] * x * k + m[2] * y * k + m[4], m[1] * x * k + m[3] * y * k + m[5]); }, [g, px, py]);
  const click = async (px, py, o) => { const c = await pc(px, py); await p.mouse.click(c[0], c[1], o); await wait(50); };
  const mod = () => S((id) => { const m = (window.__t2.useApp.getState().doc.scene.mods || []).find((q) => q.type === "bones" && q.targets[0] === id); return m ? JSON.parse(m.p.bones || "[]") : []; }, g);
  for (const [x, y] of [[150, 330], [150, 165], [150, 135]]) await click(x, y);
  await click(20, 480, { button: "right" }); await click(150, 165); for (const [x, y] of [[195, 172], [232, 172], [272, 172]]) await click(x, y);
  await click(20, 480, { button: "right" }); await click(20, 480, { button: "right" });
  let bones = await mod(); const hand = bones.find((q) => q.n === "Bone_5"), upper = bones.find((q) => q.n === "Bone_4"), neck = bones.find((q) => q.n === "Bone_2");
  ok(bones.length === 5 && !!hand, `bones: spine + arm (${bones.map((q) => q.n)})`);
  // ---- ＋ Add Image on the hand bone: a glove drawn on the full 300 x 500 canvas (lots of empty margin) ----
  await click(252, 172); await p.click('.lm-btns button[data-lm="addimg"]'); await wait(80);
  const glove = await png('g.fillStyle="#2f6fd0"; g.beginPath(); g.arc(275,172,22,0,7); g.fill(); g.fillRect(250,158,18,28);');
  await p.setInputFiles(".ai-file input", { name: "Glove.png", mimeType: "image/png", buffer: Buffer.from(glove, "base64") }); await wait(700);
  let sc = await S(() => window.__t2.useApp.getState().doc.scene); const kids = sc.nodes[g].children, gl = kids[kids.length - 1], root = kids[0], G = sc.nodes[gl], Rt = sc.nodes[root];
  ok(G.geom.w < Rt.geom.w * 0.3 && G.geom.h < Rt.geom.h * 0.2, `the glove layer's box hugs the glove (${Math.round(G.geom.w)} x ${Math.round(G.geom.h)}, the file was ${Math.round(Rt.geom.w)} x ${Math.round(Rt.geom.h)})`);
  // where the glove's middle lands = where it was drawn on the canvas (275-ish, 172) in the Root picture's frame
  const gc = await S(([g, gl]) => { const T = window.__t2, s = T.useApp.getState().doc.scene, W = T.worldAff(s, s.nodes[gl], false), Wg = T.worldAff(s, s.nodes[g], false), inv = (m) => { const d = m[0] * m[3] - m[1] * m[2]; return [m[3] / d, -m[1] / d, -m[2] / d, m[0] / d, (m[2] * m[5] - m[3] * m[4]) / d, (m[1] * m[4] - m[0] * m[5]) / d]; }, I = inv(Wg), x = W[4], y = W[5]; return [I[0] * x + I[2] * y + I[4], I[1] * x + I[3] * y + I[5]]; }, [g, gl]);
  const k = Rt.geom.w / 300; ok(Math.abs(gc[0] - (-150 + 273.5) * k) < 3 * k && Math.abs(gc[1] - (-250 + 172) * k) < 3 * k, `Keep Parent Transform: the trimmed glove lands where it was drawn (${gc.map((v) => Math.round(v / k))})`);
  // ---- Show Wireframe: the meshes follow the outlines ----
  await S(() => import("/src/ui/boneEditor.tsx").then((M) => M.useBoneEd.getState().set({ sel: null, mode: "edit" }))); await p.check(".be-wire"); await wait(150);
  const pts = (layer, e, a) => S(([l, e, a]) => import("/src/ui/layerMesh.ts").then((M) => M.edgePoints(window.__t2.useApp.getState().doc.scene, l, e, a)), [layer, e, a]);
  await wait(300); const p5 = await pts(root, 2, 5), p0 = await pts(root, 2, 0), p10 = await pts(root, 2, 10);
  ok(p5 > 20 && p10 > p5 && p5 > p0, `Root's mesh edge follows the mummy's outline: ${p0} / ${p5} / ${p10} edge points at Alignment 0 / 5 / 10`);
  const box = (layer, e) => S(([l, e]) => import("/src/ui/layerMesh.ts").then((M) => { const L = M.layerEdge(window.__t2.useApp.getState().doc.scene, l, e, 5).flat(); return [Math.min(...L.map((q) => q[0])), Math.max(...L.map((q) => q[0]))]; }), [layer, e]);
  const b0 = await box(gl, 0), b8 = await box(gl, 8); ok(b8[0] < b0[0] && b8[1] > b0[1], `Expand 8 pushes the glove's mesh edge out (${b0.map(Math.round)} -> ${b8.map(Math.round)})`);
  await shot("1-wireframe-mask");
  // the panel: Expand / Alignment / Area / Density with Affect All Layers on = every layer
  const wf = () => S(([g]) => { const m = window.__t2.useApp.getState().doc.scene.mods.find((q) => q.type === "bones" && q.targets[0] === g); return JSON.parse(m.p.wf || "{}"); }, [g]);
  const range = (sel, v) => S(([sel, v]) => { const el = document.querySelector(sel), set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; set.call(el, String(v)); el.dispatchEvent(new Event("input", { bubbles: true })); }, [sel, v]);
  await range(".be-align", 9); await range(".be-expand", 4); await wait(80); let w = await wf();
  ok(w["*"] && w["*"].g === 9 && w["*"].e === 4, "Affect All Layers on: Alignment 9 / Expand 4 for every layer");
  await S(([gl]) => window.__t2.useApp.getState().select([gl]), [gl]); await p.uncheck(".be-wfall"); await range(".be-density", 3); await p.selectOption(".be-area", "full"); await wait(80); w = await wf();
  ok(w[gl] && w[gl].d === 3 && w[gl].a === "full" && w["*"].d !== 3, "Affect All Layers off: Density High + Full Image only on the selected glove layer");
  const q = await S(([g, gl, root]) => import("/src/core/freeBones.ts").then((F) => { const s = window.__t2.useApp.getState().doc.scene; return [F.skinBindFor(s, g, gl, s.nodes[gl].extra, { lay: ["x"] }), F.skinBindFor(s, g, root, s.nodes[root].extra, { lay: ["x"] })]; }), [g, gl, root]);
  ok(q[0].q === 3 && !q[1].q, "the renderer bends the glove layer with its own (High) density, the body with the shared one");
  await shot("2-glove-full-image-dense");
  ok(errs.length === 0, "no page errors" + (errs.length ? ": " + errs.join(" | ") : ""));
  await b.close(); console.log(fails ? `${fails} FAILED` : "all ok"); process.exit(fails ? 1 : 0);
})();
