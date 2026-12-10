// P2 (approved mockup p2_mock; owner: "yes build P2, right dock"): characters made of layers that own their bones.
// The owner's flow: import a layered SVG mummy (its <g> groups inside a "Layer_1" wrapper) -> 🦴 Bone Editor -> Make Bone Character
// (6 layers, Bone_1..Bone_6 each in its layer's middle; the 🗂 Layer Manager opens as a floating window on the right) -> Transform Bone (the head's
// pivot to the neck, the arm's bone onto the shoulder + turned / sized along the arm; the art does not move) -> Add Bone on the arm layer
// (Bone_7 to the hand) -> Connect (the arm hangs from the torso's bone) -> Preview: turning the torso carries the arm, turning the arm
// does not bend the torso -> Layer Manager: rename, hide, lock, bone lock, drag order, Shift-select + menu, delete a layer, rail 🗂.
const { chromium } = require("playwright"), fs = require("fs"), path = require("path");
const OUT = process.env.OUT || "p2layers-out", URL = process.env.URL || "http://localhost:5200/";
fs.mkdirSync(OUT, { recursive: true });
let fails = 0; const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) fails++; };
const SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 600"><g id="Layer_1">
 <g id="L_Arm"><rect x="40" y="210" width="110" height="26" rx="10" fill="#b02a20"/><circle cx="35" cy="223" r="14" fill="#e9c39b"/></g>
 <g id="L_Leg"><rect x="156" y="400" width="34" height="170" rx="10" fill="#5a6070"/><rect x="151" y="560" width="44" height="14" fill="#333"/></g>
 <g id="R_Leg"><rect x="210" y="400" width="34" height="170" rx="10" fill="#6c7486"/><rect x="205" y="560" width="44" height="14" fill="#333"/></g>
 <g id="Torso"><rect x="150" y="200" width="100" height="200" rx="16" fill="#8a8f9c"/><rect x="152" y="250" width="96" height="6" fill="#b6bac4"/><rect x="152" y="300" width="96" height="6" fill="#b6bac4"/></g>
 <g id="Head"><circle cx="200" cy="140" r="50" fill="#e9c39b"/><rect x="180" y="130" width="10" height="10" fill="#222"/><rect x="210" y="130" width="10" height="10" fill="#222"/></g>
 <g id="R_Arm"><rect x="250" y="210" width="110" height="26" rx="10" fill="#d8352a"/><circle cx="365" cy="223" r="14" fill="#e9c39b"/></g>
</g></svg>`;
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 1000 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  const S = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms), shot = async (n) => { await S(() => window.__t2.idle()); await wait(60); await p.screenshot({ path: path.join(OUT, n + ".png") }); };
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 30000 });
  await p.click('button[data-mode="animate"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady && window.__t2.useApp.getState().mode === "animate");
  // import the SVG with the same code as Top bar › Import
  await S(async (src) => {
    const T = window.__t2, st = T.useApp.getState(), A = await import("/src/ui/importArt.ts");
    let s = { ...st.doc.scene, frame: { w: 1920, h: 1080, bg: "#24304a" }, nodes: {}, root: [], lights: [], autoLights: false, mods: [], anim: { fps: 24, frames: 48, tracks: {} } };
    const r = A.artFromSvg(s, src, "Mummy"); s = r.scene; window.__g = r.id;
    st.loadDoc({ ...st.doc, scene: s }); T.useApp.getState().setView({ cx: 960, cy: 540, zoom: 1.05 }); T.useApp.getState().select([r.id]);
  }, SVG);
  const g = await S(() => window.__g), sc = () => S(() => window.__t2.useApp.getState().doc.scene);
  const kids = await S((g) => { const s = window.__t2.useApp.getState().doc.scene; return s.nodes[g].children.map((c) => ({ id: c, name: s.nodes[c].name, kind: s.nodes[c].kind, n: s.nodes[c].children?.length ?? 0 })); }, g);
  ok(kids.map((k) => k.name).join(",") === "L_Arm,L_Leg,R_Leg,Torso,Head,R_Arm" && kids.every((k) => k.kind === "group" && k.n >= 2), `SVG import: the "Layer_1" wrapper skipped, its 6 groups became groups inside (${kids.map((k) => k.name + ":" + k.n).join(" ")})`);
  const id = Object.fromEntries(kids.map((k) => [k.name, k.id]));
  // svg point -> client (shapes keep the SVG coordinates under their group); group-space point (bones) -> client
  const cl = (x, y) => S(([g, x, y]) => { const T = window.__t2, s = T.useApp.getState().doc.scene, c = s.nodes[g].children[0], n = s.nodes[s.nodes[c].children?.[0] ?? c], m = T.worldAff(s, n); return T.worldToClient(m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]); }, [g, x, y]);
  const gcl = (q) => S(([g, q]) => { const T = window.__t2, s = T.useApp.getState().doc.scene, m = T.worldAff(s, s.nodes[g]); return T.worldToClient(m[0] * q[0] + m[2] * q[1] + m[4], m[1] * q[0] + m[3] * q[1] + m[5]); }, [g, q]);
  const mod = () => S((g) => { const m = window.__t2.useApp.getState().doc.scene.mods.find((q) => q.type === "bones" && q.targets[0] === g); return m ? { id: m.id, p: m.p, bones: JSON.parse(m.p.bones || "[]"), pins: JSON.parse(m.p.pins || "[]") } : null; }, g);
  const BE = () => S(() => import("/src/ui/boneEditor.tsx").then((M) => { const b = M.useBoneEd.getState(); return { sel: b.sel, mode: b.mode, preview: b.preview }; }));
  const drag = async (a, z, steps = 8) => { await p.mouse.move(a[0], a[1]); await p.mouse.down(); await p.mouse.move(z[0], z[1], { steps }); await p.mouse.up(); await wait(60); };
  const row = (name) => `.lm-row.layer[data-layer="${id[name]}"]`;

  // ---- 🦴 Bone Editor: not a bone character yet -> Make Bone Character; the Layer Manager opens on the right ----
  await p.click('button[data-rail="Bones"]').catch(() => {}); await S(() => window.__t2.useApp.getState().setTool("fbones")); await p.waitForSelector(".bone-panel .cta-grid");
  ok(await p.locator("[data-be-make] .be-makebtn").count() === 1, "Bone Editor on the imported group: 'Not a bone character yet' + Make Bone Character");
  await shot("1-before-make");
  await p.click("[data-be-make] .be-makebtn"); await wait(100);
  let m = await mod(); const L = (b) => kids.find((k) => k.id === b.l)?.name;
  ok(m && m.bones.length === 6 && m.bones.map((b) => b.n).join(",") === "L_Arm,L_Leg,R_Leg,Torso,Head,R_Arm" && m.bones.map(L).join(",") === "L_Arm,L_Leg,R_Leg,Torso,Head,R_Arm", `Make Bone Character: 6 layers, one bone in each layer's middle named after the layer (CTA) (${m && m.bones.map((b) => b.n + "@" + L(b)).join(" ")})`);
  ok(await S(() => window.__t2.useApp.getState().doc.scene.nodes[window.__g].extra?.bchar === true), "the group is a bone character now");
  ok(await p.locator('.ew-win[data-editor="lmgr"] .lm').count() === 1 && await p.locator('.ew-win[data-editor="fbones"] .bone-panel').count() === 1, "the 🗂 Layer Manager and the Bone Editor are separate floating windows (owner 2026-12-10)");
  const order = await p.$$eval(".lm-row.layer", (rs) => rs.map((r) => r.querySelector(".lm-name").textContent));
  ok(order.join(",") === "R_Arm,Head,Torso,R_Leg,L_Leg,L_Arm", `Layer Manager: front at the top (${order.join(", ")})`);
  ok(await p.locator(".lm-row.layer img").count() === 6 && await p.locator(".lm-row.bone").count() === 0, "each layer has a thumbnail; bones folded (no layer picked)");
  ok(await p.locator("[data-be-make]").count() === 0 && (await p.locator("[data-be-info]").textContent()).includes("6 layers · 6 bones"), "Bone Editor info: Character Mummy · 6 layers · 6 bones");
  ok(await p.locator(".bone-panel .fb-bone").count() === 0 && await p.locator(".be-lm").count() === 1, "the bones list left the Bone Editor (a link to the Layer Manager instead)");

  // ---- Transform Bone: the head's pivot to the neck (the art does not move) ----
  await p.click(row("Head")); await wait(60);
  ok(await S(() => window.__t2.useApp.getState().selection[0]) === id.Head && (await p.locator("[data-be-info]").textContent()).includes("Layer: Head"), "click a layer row: that part is selected, the info says Layer: Head");
  ok(await p.locator(`${row("Head")} + .lm-row.bone`).count() === 1 || await p.locator(".lm-row.bone").count() === 1, "the picked layer shows its bone (▾)");
  const headB = (await mod()).bones.find((b) => b.l === id.Head), art0 = JSON.stringify((await sc()).nodes);
  await p.click('button[data-bmode="xform"]'); await wait(50);
  ok((await BE()).mode === "xform", "Transform Bone on");
  await drag(await gcl(headB.h), await gcl([headB.h[0], headB.h[1] + 48]));
  let hb = (await mod()).bones.find((b) => b.id === headB.id);
  ok(Math.abs(hb.h[1] - headB.h[1] - 48) < 3 && Math.abs(hb.t[1] - headB.t[1] - 48) < 3 && JSON.stringify((await sc()).nodes) === art0, `Transform Bone: the head's bone moved down to the neck (${headB.h[1].toFixed(0)} -> ${hb.h[1].toFixed(0)}); no art moved`);
  // the arm's bone: move it onto the shoulder, then drag its tip along the arm (turn + size)
  await p.click(row("R_Arm")); await wait(60); const armB0 = (await mod()).bones.find((b) => b.l === id.R_Arm);
  const toG = (x, y) => [x - 200, y - 332];      // svg -> group space (the import centres the drawing)
  await drag(await gcl(armB0.h), await gcl(toG(258, 223)));
  await drag(await gcl((await mod()).bones.find((b) => b.id === armB0.id).t), await gcl(toG(318, 223)));
  let ab = (await mod()).bones.find((b) => b.id === armB0.id);
  ok(Math.hypot(ab.h[0] - toG(258, 223)[0], ab.h[1] - toG(258, 223)[1]) < 4 && Math.hypot(ab.t[0] - toG(318, 223)[0], ab.t[1] - toG(318, 223)[1]) < 4, `Transform Bone on the arm: on the shoulder, turned and sized along the arm (h ${ab.h.map((v) => v.toFixed(0))} t ${ab.t.map((v) => v.toFixed(0))})`);
  await p.click('button[data-bmode="xform"]');
  // ---- Add Bone on the arm layer: from the elbow (the arm bone's tip) to the hand ----
  await p.click(`.lm-row.bone[data-bone="${armB0.id}"]`); await p.click('button[data-bmode="add"]');
  await p.mouse.click(...(await gcl(toG(362, 223)))); await wait(60); await p.keyboard.press("Enter"); await wait(40);
  m = await mod(); const b7 = m.bones.find((b) => b.n === "Bone_1");
  ok(!!b7 && b7.l === id.R_Arm && b7.par === armB0.id, `Add Bone with the arm bone selected: one click = Bone_1 from its tip, owned by R_Arm (${b7 && b7.n + "@" + L(b7) + " par " + (m.bones.find((q) => q.id === b7.par) || {}).n})`);
  await p.click('button[data-bmode="add"]');
  // ---- Connect (CTA): select the torso's bone, Connect, click the arm's first bone = it hangs from the torso; then Add Bone goes on from it ----
  const torsoB = m.bones.find((b) => b.l === id.Torso);
  await p.click(row("Torso")); await p.click(`.lm-row.bone[data-bone="${torsoB.id}"]`); await p.click('button[data-bmode="connect"]');
  ok((await BE()).mode === "connect" && (await p.locator(".t2-hint").textContent()).includes("Connect: click the bone point"), "Connect: the hint asks for the bone point that should hang from the selected bone");
  await p.mouse.click(...(await gcl(armB0.h))); await wait(60);
  ab = (await mod()).bones.find((b) => b.id === armB0.id);
  ok(ab.par === torsoB.id && (await BE()).mode === "add" && Math.hypot(ab.h[0] - toG(258, 223)[0], ab.h[1] - toG(258, 223)[1]) < 4, `Connect: ${ab.n} (R_Arm) now hangs from ${torsoB.n} (Torso), its head did not move, and Add Bone goes on from it (mode ${(await BE()).mode})`);
  const cc = await p.locator(".t2-viewport").boundingBox(); await p.mouse.click(cc.x + 20, cc.y + cc.height - 20, { button: "right" }); await wait(40); await p.mouse.click(cc.x + 20, cc.y + cc.height - 20, { button: "right" }); await wait(40);
  ok((await BE()).mode === "edit", "right-click ends it, right-click again = Add Bone off (no Esc)");
  await shot("2-layers-connected");

  // ---- Preview: each layer bends only by its own bones ----
  const probe = (pose) => S(async ([g, pose, pts]) => {
    const T = window.__t2, st = T.useApp.getState(), s0 = st.doc.scene, mm = s0.mods.find((q) => q.type === "bones" && q.targets[0] === g), D = await import("/src/core/deform.ts"), F = await import("/src/core/freeBones.ts");
    const s = { ...s0, mods: s0.mods.map((q) => (q.id === mm.id ? { ...q, p: { ...q.p, ...pose } } : q)) }, P = D.ffdParts(s, g, 0), out = {};
    for (const [name, node, x, y] of pts) { const sk = F.restrictSkin(P.fb, F.skinBindFor(s, g, node, s.nodes[node].extra, P.fb)), q = sk ? F.skinPoint(sk, x, y) : [x, y]; out[name] = Math.hypot(q[0] - x, q[1] - y); }
    return out;
  }, [g, pose, [["torso", id.Torso, 30, -60], ["arm", id.R_Arm, 150, -109], ["head", id.Head, 0, -192], ["leg", id.R_Leg, 27, 150]]]);
  let mv = await probe({ ["r_" + armB0.id]: 35 });
  ok(mv.arm > 10 && mv.torso < 1e-6 && mv.head < 1e-6, `turn the arm bone: the arm moves ${mv.arm.toFixed(0)}, the torso ${mv.torso.toFixed(3)} (does not bend), the head ${mv.head.toFixed(3)}`);
  mv = await probe({ ["r_" + torsoB.id]: 20 });
  ok(mv.torso > 3 && mv.arm > 3 && mv.head < 1e-6 && mv.leg < 1e-6, `turn the torso bone: the torso ${mv.torso.toFixed(0)} and the arm hanging from it ${mv.arm.toFixed(0)} move; the head / legs (not connected) stay`);
  // the same through the UI: Preview FK, drag the torso bone
  await p.click(".be-preview"); await p.click(".be-pvmode button:has-text('FK')");
  const tc = await gcl([(torsoB.h[0] + torsoB.t[0]) / 2, (torsoB.h[1] + torsoB.t[1]) / 2]); await drag(tc, [tc[0] + 40, tc[1]]);
  const rTorso = Number((await mod()).p["r_" + torsoB.id] || 0); await shot("3-preview-torso-turned");
  ok(Math.abs(rTorso) > 5, `Preview (FK): dragging the torso bone turns it (${rTorso.toFixed(0)} deg) - see 3-preview-torso-turned.png: arm follows, head and legs stay`);
  await p.click(".be-preview"); ok(!Number((await mod()).p["r_" + torsoB.id] || 0), "Preview off: back to rest");

  // ---- Layer Manager ----
  await p.dblclick(`${row("L_Leg")} .lm-name`); await wait(60);
  await p.fill(".lm-edit", "Left leg"); await p.keyboard.press("Enter"); await wait(40);
  ok((await sc()).nodes[id.L_Leg].name === "Left leg", "double-click a layer name = rename");
  await p.click(`${row("Head")} button[data-act="vis"]`); await wait(40);
  ok((await sc()).nodes[id.Head].visible === false && await p.locator(`${row("Head")}.hidden`).count() === 1, "👁: the head layer hidden (its bones are hidden too)");
  await shot("4-head-hidden");
  await p.click(`${row("Head")} button[data-act="vis"]`); await p.click(`${row("R_Leg")} button[data-act="lock"]`); await wait(40);
  ok((await sc()).nodes[id.Head].visible !== false && (await sc()).nodes[id.R_Leg].locked === true, "👁 again shows it; 🔒 locks the R_Leg layer");
  await p.click(row("R_Arm")); await wait(40); await p.click(`.lm-row.bone[data-bone="${b7.id}"] button[data-act="block"]`); await wait(40);
  ok((await mod()).bones.find((b) => b.id === b7.id).k === true, "a bone's own 🔒 (Bone_7 locked)");
  // a locked bone cannot be picked on the canvas
  await p.click(row("R_Arm")); const b7m = await gcl([(b7.h[0] + b7.t[0]) / 2, (b7.h[1] + b7.t[1]) / 2]); await S(() => import("/src/ui/boneEditor.tsx").then((M) => M.useBoneEd.getState().set({ sel: null }))); await p.mouse.click(b7m[0], b7m[1]); await wait(40);
  ok((await BE()).sel !== b7.id, "a locked bone cannot be picked on the canvas");
  // drag order: L_Arm (bottom) to the top = in front
  const a0 = await p.locator(row("L_Arm")).boundingBox(), t0 = await p.locator(row("R_Arm")).boundingBox();
  await drag([a0.x + 120, a0.y + a0.height / 2], [t0.x + 120, t0.y + 4], 10);
  let disp = await p.$$eval(".lm-row.layer", (rs) => rs.map((r) => r.querySelector(".lm-name").textContent));
  ok(disp[0] === "L_Arm" && (await sc()).nodes[g].children.slice(-1)[0] === id.L_Arm, `drag a layer to the top = drawn in front (${disp.join(", ")})`);
  // Shift-select two + menu: Hide Unselected, Unhide All, Invert Selected, Thumbnail Size, List Expand / Collapse
  await p.click(row("Torso")); await p.click(row("Head"), { modifiers: ["Shift"] }); await wait(40);
  ok((await S(() => window.__t2.useApp.getState().selection)).length === 2, "Shift-click: two layers selected");
  await p.click(".lm-menubtn"); await p.click('[data-lm="hide-unsel"]'); await wait(40);
  let s = await sc(); ok(s.nodes[id.Torso].visible !== false && s.nodes[id.Head].visible !== false && s.nodes[id.R_Arm].visible === false && s.nodes[id.L_Arm].visible === false, "▾ Hide Unselected");
  await shot("5-hide-unselected");
  await p.click(".lm-menubtn"); await p.click('[data-lm="unhide"]'); await wait(40);
  s = await sc(); ok(kids.every((k) => s.nodes[k.id].visible !== false), "▾ Unhide All");
  await p.click(".lm-menubtn"); await p.click('[data-lm="invert"]'); await wait(40);
  const selNow = await S(() => window.__t2.useApp.getState().selection); ok(selNow.length === 4 && !selNow.includes(id.Torso) && !selNow.includes(id.Head), "▾ Invert Selected");
  await p.click(".lm-menubtn"); await p.click('[data-lm="size-l"]'); await wait(40);
  ok((await p.locator(".lm-row.layer img").first().boundingBox()).width > 45, "▾ Thumbnail Size: Large");
  await p.click(".lm-menubtn"); await p.click('[data-lm="expand"]'); await wait(40); const nb = await p.locator(".lm-row.bone").count();
  await p.click(".lm-menubtn"); await p.click('[data-lm="collapse"]'); await wait(40);
  ok(nb === 7 && await p.locator(".lm-row.bone").count() === 0, `▾ List Expand shows every layer's bones (${nb}) / Collapse hides them`);
  await p.click(".lm-menubtn"); await shot("6-lm-menu"); await p.keyboard.press("Escape"); await p.click(".lm-menubtn");
  // ✕ delete a layer: the left leg and its bone go
  await p.click(row("L_Leg")); await p.click('[data-lm="delete"]'); await wait(60);
  s = await sc(); m = await mod();
  ok(!s.nodes[id.L_Leg] && m.bones.length === 6 && !m.bones.some((b) => b.l === id.L_Leg) && await p.locator(".lm-row.layer").count() === 5, "✕ deletes the selected layer with its bone (5 layers, 6 bones)");
  // P3 buttons greyed; rail 🗂 closes / opens the window; Esc keeps it; the guide
  ok((await p.$$eval(".lm-btns button", (bs) => bs.slice(0, 3).map((x) => x.disabled))).every(Boolean), "🖼 ⧉ ＋ greyed (P3)");
  await p.keyboard.press("Escape"); await wait(40); ok(await p.locator('.ew-win[data-editor="lmgr"]').count() === 1, "Esc keeps the Layer Manager open");
  await p.click('button[data-railwin="lmgr"]'); await wait(40); ok(await p.locator('.ew-win[data-editor="lmgr"]').count() === 0 && await S(() => window.__t2.useApp.getState().tool) === "fbones", "🗂 on the rail closes it (the tool stays the Bone Editor)");
  await p.click('button[data-railwin="lmgr"]'); await wait(40); ok(await p.locator('.ew-win[data-editor="lmgr"]').count() === 1, "🗂 again opens it");
  await p.click('.ew-win[data-editor="lmgr"] .guide-btn[data-guide="layer-manager"]'); await wait(100); ok(await p.locator('.guide-win[data-guide-open="layer-manager"]').count() === 1, "📖 on the Layer Manager opens its guide");
  await p.mouse.click(5, 500); await wait(60);
  // Pose bones on a layer selection = the character's bones
  await S(() => window.__t2.useApp.getState().setTool("fpose")); await p.click(row("Torso")).catch(() => {}); await wait(60);
  ok(await S(() => import("/src/ui/boneEditor.tsx").then((M) => M.fbTarget(window.__t2.useApp.getState().doc.scene))) === g, "a layer selected: Pose bones / Spring work on the character's bones");
  console.log(errs.length ? "page errors:\n" + errs.join("\n") : "no page errors"); if (errs.length) fails++;
  await b.close(); console.log(fails ? `${fails} FAILED` : "all ok"); process.exit(fails ? 1 : 0);
})();
