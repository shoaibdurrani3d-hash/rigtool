// P3 step 2 (approved mockup p3_mock; CTA transcripts "Intro to Layer Manager" + "Multi-Sprite Free Bone Characters"): layers made from
// one picture. Drop a picture -> bones (spine + arm) -> select the arm's first bone -> L (Duplicate Layer + Mask): the picture becomes a
// character with its layer Root + a new layer "<Bone>_Layer" owning the arm bones, the Mask Editor opens on it -> Lasso masks the body
// out -> Remove Background ▸ fix parent: the arm is cut out of Root and the editor goes to Root with the Eraser -> erase at the shoulder
// = brought back on Root -> Preview: turning the arm bone moves only the arm layer.
const { chromium } = require("playwright"), fs = require("fs"), path = require("path");
const OUT = process.env.OUT || "p3layers-out", URL = process.env.URL || "http://localhost:5200/";
fs.mkdirSync(OUT, { recursive: true });
let fails = 0; const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 1000 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  const S = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms), shot = async (n) => { await S(() => window.__t2.idle()); await wait(80); await p.screenshot({ path: path.join(OUT, n + ".png") }); };
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 30000 });
  await p.click('button[data-mode="animate"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady && window.__t2.useApp.getState().mode === "animate");
  await S(() => { const st = window.__t2.useApp.getState(); st.loadDoc({ ...st.doc, scene: { ...st.doc.scene, frame: { w: 1920, h: 1080, bg: "#24304a" }, nodes: {}, root: [], mods: [], anim: { fps: 24, frames: 48, tracks: {} } } }); const rc = document.querySelector(".t2-gl").getBoundingClientRect(); window.__t2.useApp.getState().setView({ cx: 960, cy: 540, zoom: Math.min(rc.width / 1920, rc.height / 1080) * 0.98 }); });
  // a 300 x 500 picture: grey body + head, a RED right arm (x 180..270, y 160..185)
  const vb = await p.locator(".t2-viewport").boundingBox();
  await S(async ([x, y]) => {
    const cv = document.createElement("canvas"); cv.width = 300; cv.height = 500; const g = cv.getContext("2d");
    g.fillStyle = "#9a9aa6"; g.fillRect(110, 140, 80, 190); g.beginPath(); g.arc(150, 90, 50, 0, 7); g.fill(); g.fillRect(118, 330, 26, 150); g.fillRect(156, 330, 26, 150); g.fillRect(40, 160, 70, 25);
    g.fillStyle = "#d8352a"; g.fillRect(190, 160, 80, 25);
    const blob = await new Promise((r) => cv.toBlob(r, "image/png")), dt = new DataTransfer(); dt.items.add(new File([blob], "Mummy.png", { type: "image/png" }));
    document.querySelector(".t2-viewport").dispatchEvent(new DragEvent("drop", { dataTransfer: dt, clientX: x, clientY: y, bubbles: true, cancelable: true }));
  }, [vb.x + vb.width / 2, vb.y + vb.height / 2]);
  await p.waitForFunction(() => Object.keys(window.__t2.useApp.getState().doc.scene.nodes).length === 1, null, { timeout: 8000 }); await wait(200);
  const g = await S(() => Object.keys(window.__t2.useApp.getState().doc.scene.nodes)[0]);
  // picture pixel -> client, through the character (its group keeps the picture's space once it is one)
  const pc = (px, py) => S(([id, px, py]) => { const T = window.__t2, s = T.useApp.getState().doc.scene, n = s.nodes[id], m = T.worldAff(s, n), x = -150 + px, y = -250 + py; const k = (n.geom?.w ?? 300) / 300; return T.worldToClient(m[0] * x * k + m[2] * y * k + m[4], m[1] * x * k + m[3] * y * k + m[5]); }, [g, px, py]);
  const click = async (px, py, o) => { const c = await pc(px, py); await p.mouse.click(c[0], c[1], o); await wait(50); };
  const mod = () => S((id) => { const m = (window.__t2.useApp.getState().doc.scene.mods || []).find((q) => q.type === "bones" && q.targets[0] === id); return m ? { id: m.id, p: m.p, bones: JSON.parse(m.p.bones || "[]") } : null; }, g);
  const BE = () => S(() => import("/src/ui/boneEditor.tsx").then((M) => { const b = M.useBoneEd.getState(); return { sel: b.sel, mode: b.mode }; }));
  // spine (hip, chest, neck) then the arm from the chest joint (shoulder, elbow, hand)
  for (const [x, y] of [[150, 330], [150, 165], [150, 135]]) await click(x, y);
  await click(20, 480, { button: "right" }); await click(150, 165); for (const [x, y] of [[195, 172], [232, 172], [268, 172]]) await click(x, y);
  await click(20, 480, { button: "right" }); await click(20, 480, { button: "right" });
  let m = await mod(); const clav = m.bones.find((q) => q.n === "Bone_3"), shoulder = m.bones.find((q) => q.n === "Bone_4"), chest = m.bones.find((q) => q.n === "Bone_1");      // Bone_3 = chest -> shoulder, Bone_4 = the upper arm
  ok(m.bones.length === 5 && clav && clav.par === chest.id && shoulder.par === clav.id, `bones: a spine + an arm from the chest (${m.bones.map((q) => q.n).join(",")})`);
  // ---- select the shoulder bone, L = Duplicate Layer + Mask ----
  await click(212, 172); ok((await BE()).sel === shoulder.id, "the upper arm bone (Bone_4) selected by clicking it on the canvas");
  ok(await p.locator('[data-bonebar] button[data-ba="duplayer"]').count() === 1, "⧉ Duplicate Layer + Mask is on the bone's toolbar");
  await p.keyboard.press("l"); await wait(400);
  let sc = await S(() => window.__t2.useApp.getState().doc.scene);
  const kids = sc.nodes[g].children || [], root = kids[0], armL = kids[1];
  ok(sc.nodes[g].kind === "group" && sc.nodes[g].extra?.bchar && kids.length === 2 && sc.nodes[root].name === "Root" && sc.nodes[armL].name === "Bone_4_Layer", `L: the picture is a character with its layer Root + a new layer in front: ${kids.map((k) => sc.nodes[k].name).join(", ")}`);
  m = await mod(); const own = m.bones.filter((q) => q.l === armL).map((q) => q.n).sort().join(",");
  ok(own === "Bone_4,Bone_5" && m.bones.filter((q) => q.l === root).length === 3, `the upper arm + forearm bones moved to Bone_4_Layer (${own}); the spine + collarbone stay on Root`);
  ok(await S(() => window.__t2.useApp.getState().tool) === "cmask" && await p.locator('.ew-win[data-editor="cmask"] .lmk-panel').count() === 1 && (await p.locator(".lmk-on").textContent()).includes("Bone_4_Layer"), "the Mask Editor opened on Bone_4_Layer (floating window)");
  await p.waitForFunction(() => !document.querySelector(".lmk-on")?.textContent.includes("loading"), null, { timeout: 5000 }).catch(() => {});
  await shot("1-duplicated-mask-editor");
  // ---- Lasso round everything left of the arm = masked out ----
  await p.click('button[data-lmk="lasso"]'); const lp = [[-20, -20], [212, -20], [212, 150], [189, 150], [189, 520], [-20, 520]];      // round the body and the head (it reaches x 200)
  let c0 = await pc(...lp[0]); await p.mouse.move(c0[0], c0[1]); await p.mouse.down(); for (const q of lp.slice(1)) { const c = await pc(...q); await p.mouse.move(c[0], c[1], { steps: 8 }); } await p.mouse.move(c0[0], c0[1], { steps: 8 }); await p.mouse.up(); await wait(700);
  const alphaAt = (id, pts) => S(async ([id, pts]) => { const s = window.__t2.useApp.getState().doc.scene, n = s.nodes[id], t = s.textures[n.fill.tex], im = await createImageBitmap(await (await fetch(t.data)).blob()), c = new OffscreenCanvas(t.w, t.h), x = c.getContext("2d"); x.drawImage(im, 0, 0); return pts.map(([a, b]) => x.getImageData(a, b, 1, 1).data[3]); }, [id, pts]);
  let a = await alphaAt(armL, [[150, 250], [150, 90], [230, 172]]);
  ok(a[0] === 0 && a[1] === 0 && a[2] === 255, `Lasso: on Bone_4_Layer the body and head are masked out (alpha ${a[0]}, ${a[1]}), the arm stays (${a[2]})`);
  await shot("2-arm-layer-masked");
  // ---- Remove Background ▸ fix parent ----
  await p.click(".lmk-removebg"); await wait(900);
  a = await alphaAt(root, [[230, 172], [150, 250]]);
  ok(a[0] === 0 && a[1] === 255, `Remove Background: the arm is cut out of Root (alpha ${a[0]}), the body stays (${a[1]})`);
  ok(await S(() => window.__t2.useApp.getState().selection[0]) === root && await p.locator('button[data-lmk="eraser"].on').count() === 1 && (await p.locator(".lmk-on").textContent()).includes("Root"), "the editor went to Root with the Eraser on (fix the parent)");
  await shot("3-root-cut");
  // ---- erase on Root at the shoulder = brought back ----
  const s1 = await pc(192, 172); await p.mouse.move(s1[0], s1[1]); await p.mouse.down(); await p.mouse.move(s1[0] + 2, s1[1] + 1, { steps: 3 }); await p.mouse.up(); await wait(700);
  a = await alphaAt(root, [[192, 172], [260, 172]]);
  ok(a[0] > 200 && a[1] === 0, `Eraser on Root: the shoulder is back (alpha ${a[0]}), the rest of the arm stays cut (${a[1]})`);
  // ---- each layer bends only by its own bones: turn the shoulder bone ----
  const mv = await S(async ([g, sh, armL, root]) => { const s0 = window.__t2.useApp.getState().doc.scene, mm = s0.mods.find((q) => q.type === "bones" && q.targets[0] === g), D = await import("/src/core/deform.ts"), F = await import("/src/core/freeBones.ts");
    const s = { ...s0, mods: s0.mods.map((q) => (q.id === mm.id ? { ...q, p: { ...q.p, ["r_" + sh]: 40 } } : q)) }, P = D.ffdParts(s, g, 0), at = (node, x, y) => { const sk = F.restrictSkin(P.fb, F.skinBindFor(s, g, node, s.nodes[node].extra, P.fb)), q = sk ? F.skinPoint(sk, x, y) : [x, y]; return Math.hypot(q[0] - x, q[1] - y); };
    return { arm: at(armL, 110, -78), body: at(root, 0, 0) }; }, [g, shoulder.id, armL, root]);
  ok(mv.arm > 10 && mv.body < 1e-6, `turn the upper arm bone: the arm layer moves (${mv.arm.toFixed(0)}), Root does not (${mv.body.toFixed(3)})`);
  await S(([g, sh]) => { const st = window.__t2.useApp.getState(), s = st.doc.scene, mm = s.mods.find((q) => q.type === "bones" && q.targets[0] === g); st.preview({ ...s, mods: s.mods.map((q) => (q.id === mm.id ? { ...q, p: { ...q.p, ["r_" + sh]: 40 } } : q)) }); }, [g, shoulder.id]);
  await shot("4-arm-turned"); await S(() => { const st = window.__t2.useApp.getState(); st.preview(st.doc.scene); });
  // ---- Layer Manager: ⧉ needs a bone, OK closes the editor ----
  await S(() => import("/src/ui/boneEditor.tsx").then((M) => M.useBoneEd.getState().set({ sel: null }))); await wait(60);
  ok(await p.locator('.lm-btns button[data-lm="duplayer"]:disabled').count() === 1, "Layer Manager ⧉ is greyed with no bone selected (CTA)");
  await p.click(".lmk-ok"); await wait(80); ok(await p.locator('.ew-win[data-editor="cmask"]').count() === 0, "OK closes the Mask Editor (its strokes stay)");
  console.log(errs.length ? "page errors:\n" + errs.join("\n") : "no page errors"); if (errs.length) fails++;
  await b.close(); console.log(fails ? `${fails} FAILED` : "all ok"); process.exit(fails ? 1 : 0);
})();
