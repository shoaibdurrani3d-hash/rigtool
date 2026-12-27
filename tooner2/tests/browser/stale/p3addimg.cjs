// P3 step 3 (approved mockup p3_mock; CTA "Intro to Layer Manager" 13:58 + the G3 video): Add Image to a bone.
//  - ＋ (Layer Manager, a bone selected) -> "Add Image" with Keep Parent Transform -> a PNG saved on the parent's canvas lands in place as
//    "<Bone>_Layer" at the top, owning that bone (+ the bones below it in its layer)
//  - a PNG dropped straight onto a bone on the canvas = the same in one move
//  - "Pick an object on the canvas": a drawing in the scene joins the character as that bone's layer and stays where it was
const { chromium } = require("playwright"), fs = require("fs"), path = require("path");
const OUT = process.env.OUT || "p3addimg-out", URL = process.env.URL || "http://localhost:5200/";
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
  // ---- ＋ Add Image on the forearm/hand bone, Keep Parent Transform, a glove PNG saved on the same 300 x 500 canvas ----
  await click(252, 172); ok(await S(() => import("/src/ui/boneEditor.tsx").then((M) => M.useBoneEd.getState().sel)) === hand.id, "the forearm bone (Bone_5) selected");
  await p.click('.lm-btns button[data-lm="addimg"]'); await wait(80);
  ok(await p.locator("[data-addimg]").count() === 1 && await p.locator(".ai-keep:checked").count() === 1, "＋: the Add Image dialog, Keep Parent Transform on (CTA)");
  await shot("1-add-image-dialog");
  const glove = await png('g.fillStyle="#2f6fd0"; g.beginPath(); g.arc(275,172,22,0,7); g.fill(); g.fillRect(250,158,18,28);');
  await p.setInputFiles(".ai-file input", { name: "Glove.png", mimeType: "image/png", buffer: Buffer.from(glove, "base64") }); await wait(600);
  let sc = await S(() => window.__t2.useApp.getState().doc.scene); const kids = sc.nodes[g].children, gl = kids[kids.length - 1];
  bones = await mod();
  ok(sc.nodes[g].extra?.bchar && sc.nodes[kids[0]].name === "Root" && sc.nodes[gl].name === "Bone_5_Layer" && bones.find((q) => q.id === hand.id).l === gl, `the glove is a new layer at the top, "${sc.nodes[gl].name}", owning Bone_5 (layers: ${kids.map((k) => sc.nodes[k].name)})`);
  { const G = sc.nodes[gl], Rt = sc.nodes[kids[0]], k = Rt.geom.w / 300, dx = (G.t.x - Rt.t.x) / k, dy = (G.t.y - Rt.t.y) / k;      // owner 2026-12-10: the glove is trimmed to its pixels, and still lands where it was drawn (the glove's middle ~ 273.5, 172 on the 300 x 500 canvas)
    ok(G.geom.w < Rt.geom.w * 0.3 && Math.abs(dx - (273.5 - 150)) < 3 && Math.abs(dy - (172 - 250)) < 6, `Keep Parent Transform: the glove (trimmed to its pixels) lands where it was drawn on the Root picture's canvas (${Math.round(dx + 150)}, ${Math.round(dy + 250)})`); }
  // ---- turn the hand bone: the glove layer moves with it ----
  const mv = await S(async ([g, h, gl, root]) => { const s0 = window.__t2.useApp.getState().doc.scene, mm = s0.mods.find((q) => q.type === "bones" && q.targets[0] === g), D = await import("/src/core/deform.ts"), F = await import("/src/core/freeBones.ts");
    const s = { ...s0, mods: s0.mods.map((q) => (q.id === mm.id ? { ...q, p: { ...q.p, ["r_" + h]: 50 } } : q)) }, P = D.ffdParts(s, g, 0), at = (node, x, y) => { const sk = F.restrictSkin(P.fb, F.skinBindFor(s, g, node, s.nodes[node].extra, P.fb)), q = sk ? F.skinPoint(sk, x, y) : [x, y]; return Math.hypot(q[0] - x, q[1] - y); };
    return { glove: at(gl, 125, -78), body: at(root, 0, 0) }; }, [g, hand.id, gl, kids[0]]);
  ok(mv.glove > 10 && mv.body < 1e-6, `turn the hand bone: the glove layer moves (${mv.glove.toFixed(0)}), the body does not`);
  await S(([g, h]) => { const st = window.__t2.useApp.getState(), s = st.doc.scene, mm = s.mods.find((q) => q.type === "bones" && q.targets[0] === g); st.preview({ ...s, mods: s.mods.map((q) => (q.id === mm.id ? { ...q, p: { ...q.p, ["r_" + h]: 50 } } : q)) }); }, [g, hand.id]);
  await shot("2-glove-on-hand-turned"); await S(() => { const st = window.__t2.useApp.getState(); st.preview(st.doc.scene); });
  // ---- a PNG dropped straight onto the upper arm bone ----
  const sleeve = await png('g.fillStyle="#2fb35a"; g.fillRect(190,156,44,32);'), on = await pc(214, 172);
  await drop(sleeve, "Sleeve.png", on[0], on[1]); await wait(700);
  sc = await S(() => window.__t2.useApp.getState().doc.scene); bones = await mod(); const sl = sc.nodes[g].children[sc.nodes[g].children.length - 1];
  ok(sc.nodes[sl].name === "Bone_4_Layer" && bones.find((q) => q.id === upper.id).l === sl && sc.root.length === 1, `a PNG dropped on the upper arm bone = a layer on it (${sc.nodes[sl].name}), nothing else imported`);
  // ---- pick an object on the canvas: a hat drawn in the scene goes on the neck bone, staying where it is ----
  const hatW = await S(() => { const T = window.__t2, st = T.useApp.getState(), s = st.doc.scene; st.setScene({ ...s, nodes: { ...s.nodes, hat: { id: "hat", kind: "shape", name: "Hat", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 1180, y: 300, rot: 0, sx: 1, sy: 1 }, geom: { type: "rect", w: 90, h: 50 }, fill: { type: "solid", color: "#ffcf4a" }, stroke: null } }, root: [...s.root, "hat"] }, "hat"); return T.worldAff(T.useApp.getState().doc.scene, T.useApp.getState().doc.scene.nodes.hat); });
  await S(([g]) => window.__t2.useApp.getState().select([window.__t2.useApp.getState().doc.scene.nodes[g].children[0]]), [g]);
  await p.click('.lm-row.layer >> nth=-1').catch(() => {}); await wait(60); const nrow = p.locator(`.lm-row.bone[data-bone="${neck.id}"]`); if (!(await nrow.count())) { await p.click(".lm-menubtn"); await p.click('[data-lm="expand"]'); } await p.click(`.lm-row.bone[data-bone="${neck.id}"]`); await wait(60);
  ok(await S(() => import("/src/ui/boneEditor.tsx").then((M) => M.useBoneEd.getState().sel)) === neck.id, "the neck bone selected (its Layer Manager row)");
  const nc = await pc(150, 148); await p.mouse.click(nc[0], nc[1], { button: "right" }); await wait(80);
  ok(await p.locator("[data-bonemenu]").count() === 1, "right-click the neck bone: its menu"); await p.click('[data-bm="addimg"]'); await wait(60);
  await p.click(".ai-pick"); await wait(100); ok((await p.locator(".t2-hint").textContent()).includes("Add Image: click the object"), "Pick an object: the hint asks for the object");
  const hc = await S(() => window.__t2.worldToClient(1180, 300)); await p.mouse.click(hc[0], hc[1]); await wait(150);
  sc = await S(() => window.__t2.useApp.getState().doc.scene); bones = await mod();
  const hatW2 = await S(() => { const T = window.__t2, s = T.useApp.getState().doc.scene; return T.worldAff(s, s.nodes.hat); });
  ok(sc.nodes.hat.parent === g && !sc.root.includes("hat") && bones.find((q) => q.id === neck.id).l === "hat" && hatW.every((v, i) => Math.abs(v - hatW2[i]) < 1e-6), "the hat joined the character as the neck bone's layer, exactly where it was");
  await shot("3-hat-on-neck");
  console.log(errs.length ? "page errors:\n" + errs.join("\n") : "no page errors"); if (errs.length) fails++;
  await b.close(); console.log(fails ? `${fails} FAILED` : "all ok"); process.exit(fails ? 1 : 0);
})();
