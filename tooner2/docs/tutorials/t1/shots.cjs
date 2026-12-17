// Tutorial 1 pictures: rig your own art with free bones (Animate › 🦴 Bone Editor, 🗂 Layer Manager, 🎭 Mask Editor).
// Run from tooner2: node docs/tutorials/t1/shots.cjs   (dev server on http://localhost:5200)
const T = require("../lib.cjs");
(async () => {
  const { p, S, shot, done } = await T.open(__dirname, { mode: "animate" });
  await p.addStyleTag({ content: ".tool-badge{display:none!important}" });      // the tool's hint badge fades by itself after 5 s
  // the layered Ben drawing (its part groups as the file's top-level groups), dropped in the middle of the frame
  const dropSvg = () => S(async () => {
    const { LAYERED_CHARACTER_SVG } = await import("/src/data/layeredCharacter.ts"), { importFiles } = await import("/src/ui/importArt.ts");
    const d = new DOMParser().parseFromString(LAYERED_CHARACTER_SVG, "image/svg+xml"), svg = d.documentElement;
    for (const g of [...svg.children]) if (g.tagName === "g" && !g.id) { while (g.firstChild) svg.insertBefore(g.firstChild, g); g.remove(); }
    const sc = window.__t2.useApp.getState().doc.scene; await importFiles([new File([new XMLSerializer().serializeToString(d)], "Ben.svg", { type: "image/svg+xml" })], [sc.frame.w / 2, sc.frame.h / 2]);
  });
  // target space (the character's own units) -> page pixels
  const P = (x, y) => S(async ([x, y]) => { const a = window.__t2.useApp.getState(), sc = a.doc.scene, G = await import("/src/core/geom.ts"), m = (sc.mods || []).find((q) => q.type === "bones");
    const w = G.affApply(G.worldAff(sc, sc.nodes[m ? m.targets[0] : a.selection[0]]), x, y), r = document.querySelector(".t2-viewport").getBoundingClientRect(), v = a.view;
    return [Math.round(r.left + r.width / 2 + (w[0] - v.cx) * v.zoom), Math.round(r.top + r.height / 2 + (w[1] - v.cy) * v.zoom)]; }, [x, y]);
  const bones = () => S(() => { const sc = window.__t2.useApp.getState().doc.scene, m = sc.mods.find((q) => q.type === "bones"); return JSON.parse(m.p.bones); });
  const B = async (n) => (await bones()).find((b) => b.n === n);
  const mid = (b) => [(b.h[0] + b.t[0]) / 2, (b.h[1] + b.t[1]) / 2];
  // change bones in code (the same as doing it by hand with the tools shown)
  const setBones = (fn) => S(async (src) => { const a = window.__t2.useApp.getState(), sc = a.doc.scene, m = sc.mods.find((q) => q.type === "bones"), BE = await import("/src/ui/boneEditor.tsx");
    const f = eval("(" + src + ")"), list = f(JSON.parse(m.p.bones), sc); a.setScene(BE.setP(sc, m.id, { bones: JSON.stringify(list) }), "tutorial"); }, fn.toString());
  const pick = (n) => S(async (n) => { const a = window.__t2.useApp.getState(), sc = a.doc.scene, m = sc.mods.find((q) => q.type === "bones"), BE = await import("/src/ui/boneEditor.tsx");
    const b = JSON.parse(m.p.bones).find((q) => q.n === n); BE.selectBone(sc, m.targets[0], b.id); }, n);
  const drag = async (a, b, steps = 12) => { await p.mouse.move(a[0], a[1]); await p.mouse.down(); await p.mouse.move(b[0], b[1], { steps }); await p.mouse.up(); await p.waitForTimeout(250); };
  // a mark at the right end of a button (its label stays readable)
  const RB = async (sel) => { const b = await p.locator(sel).first().boundingBox(); return [Math.round(b.x + b.width - 13), Math.round(b.y + b.height / 2)]; };
  const C = async (sel) => { const b = await p.locator(sel).first().boundingBox(); return [Math.round(b.x + b.width / 2), Math.round(b.y + b.height / 2)]; };
  const VIEW = { cx: 1238, cy: 634, zoom: 0.9 };      // Ben just right of the Bone Editor window
  const rclick = async (x, y) => { await p.mouse.click(x, y, { button: "right" }); await p.waitForTimeout(250); };

  // ① drop the layered SVG
  await dropSvg(); await p.waitForTimeout(800);
  await S((v) => window.__t2.useApp.getState().setView(v), VIEW); await p.waitForTimeout(500);
  { const t = await p.locator(".ew-win[data-editor=lmgr] .ew-tb").boundingBox(); await drag([t.x + 60, t.y + t.height / 2], [t.x + 60 - 470, t.y + t.height / 2], 6); }      // the Layer Manager window next to Ben
  const box = await S(() => { const r = document.querySelector(".t2-viewport").getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }); console.log("viewport", box);
  await shot("01_drop", [[...(await P(0, -100)), "1"], [...(await RB(".be-info")), "2"], [".lm-list", "3"], [...(await RB("[data-bmode=add]")), "4"]]);

  // ② Transform Bone: the body's bone from the hip to the neck (move it by its middle, then turn / size it by its tip)
  await p.click("[data-bmode=xform]"); await p.waitForTimeout(200);
  let b = await B("body"); await drag(await P(...b.t), await P(b.h[0], b.h[1] - 189));      // its tip first: turn / size it (long enough to reach the neck)
  b = await B("body"); await drag(await P(...mid(b)), await P(mid(b)[0] - b.h[0], mid(b)[1] + (-37 - b.h[1])));      // then the bone: move it down onto the hip
  // ... and the same for every other layer (as by hand)
  const J = { head: [[0, -229], [0, -317]], arm_R: [[71, -182], [82, -81]], arm_L: [[-71, -182], [-92, 20]], hand_R: [[92, 20], [89, 63]], hand_L: [[-92, 20], [-89, 63]],
    leg_R: [[49, -14], [49, 273]], leg_L: [[-48, -14], [-48, 273]], foot_R: [[49, 273], [68, 319]], foot_L: [[-48, 273], [-67, 319]] };
  await setBones(`(bs) => bs.map((b) => { const J = ${JSON.stringify(J)}; return J[b.n] ? { ...b, h: J[b.n][0], t: J[b.n][1] } : b; })`);
  await pick("body"); b = await B("body");
  await shot("02_transform", [[...(await RB("[data-bmode=xform]")), "1"], [...(await P(0, -80)), "2"], [...(await P(...b.t)), "3"]]);


  // ③ Add Bone from a selected bone: one click at the wrist = the forearm
  await p.click("[data-bmode=add]"); await pick("arm_R"); await p.waitForTimeout(200);
  { const w = await P(92, 20); await p.mouse.click(w[0], w[1]); await p.waitForTimeout(300); }
  const aR = await B("arm_R"), fa = (await bones()).find((q) => q.par === aR.id);
  await shot("03_addbone", [[...(await RB("[data-bmode=add]")), "1"], [...(await P(76, -130)), "2"], [...(await P(...mid(fa))), "3"]]);
  { const w = await P(150, 120); await rclick(w[0], w[1]); }      // right-click = the chain ends (Add Bone stays on)
  await rclick(...(await P(150, 120)));      // right-click again = Add Bone off

  // ④ Insert… on the other arm (and the legs)
  await pick("arm_L"); await p.waitForTimeout(200);
  await p.click("button:has-text('Insert…')"); await p.waitForTimeout(250);
  b = await B("arm_L");
  await shot("04_insert", [[...(await RB("button:has-text('Insert…')")), "1"], [".cta-opt input[type=number]", "2"], [".cta-opt .be-ok", "3"], [...(await P(-86, -40)), "4"]]);
  await p.click(".cta-opt .be-ok"); await p.waitForTimeout(300);
  for (const n of ["leg_R", "leg_L", "body"]) { await pick(n); await S(async () => (await import("/src/ui/boneEditor.tsx")).boneOps.insert(1)); await p.waitForTimeout(150); }

  const bodyB = await B("body"), bodyId = bodyB.id, bodyL = bodyB.l;
  // ⑤ Connect: every limb hangs from the body (all but the left arm in code; the left arm by hand)
  await setBones(`(bs) => { const id = (n) => bs.find((b) => b.n === n).id, kid = (n) => bs.find((b) => b.par === id(n) && b.l === bs.find((q) => q.n === n).l).id;
    const par = { head: kid("body"), arm_R: kid("body"), leg_R: id("body"), leg_L: id("body"), hand_R: kid("arm_R"), hand_L: kid("arm_L"), foot_R: kid("leg_R"), foot_L: kid("leg_L") };
    return bs.map((b) => (par[b.n] ? { ...b, par: par[b.n] } : b)); }`);
  const chest = (await bones()).find((q) => q.par === (bodyId) && q.l === bodyL); await pick(chest.n); await p.waitForTimeout(150); await p.click("[data-bmode=connect]"); await p.waitForTimeout(250);
  b = await B("arm_L");
  await shot("05_connect", [[...(await RB("[data-bmode=connect]")), "1"], [...(await P(0, -185)), "2"], [...(await P(...mid(b))), "3"], [...(await P(24, -73)), "4"]]);
  await p.mouse.click(...(await P(...mid(b)))); await p.waitForTimeout(300);
  await rclick(...(await P(200, 150))); await rclick(...(await P(200, 150)));
  console.log("parents", JSON.stringify((await bones()).map((q) => [q.n, q.par && (q.par.slice(-4))])));

  // ⑥ Preview (FK): turn the upper arm out and the forearm up
  await p.click(".be-preview"); await p.waitForTimeout(250); await p.click(".be-pvmode button:has-text('FK')"); await p.waitForTimeout(150);
  b = await B("arm_R"); await drag(await P(...mid(b)), await P(b.h[0] + 55, b.h[1] + 10));
  const fa2 = (await bones()).find((q) => q.par === b.id && q.l === b.l);
  const pw = await S(async (id) => { const a = window.__t2.useApp.getState(), sc = a.doc.scene, m = sc.mods.find((q) => q.type === "bones"), BE = await import("/src/ui/boneEditor.tsx"), r = BE.posedWorld(sc, m), bb = r.def.bones.find((q) => q.id === id), w = r.w(bb), v = a.view, R = document.querySelector(".t2-viewport").getBoundingClientRect();
    const s = (q) => [Math.round(R.left + R.width / 2 + (q[0] - v.cx) * v.zoom), Math.round(R.top + R.height / 2 + (q[1] - v.cy) * v.zoom)]; return { H: s(w.H), T: s(w.T) }; }, fa2.id);
  await drag([(pw.H[0] + pw.T[0]) / 2, (pw.H[1] + pw.T[1]) / 2], [pw.H[0] + 10, pw.H[1] - 70]);
  await shot("06_preview", [[...(await RB(".be-preview")), "1"], [".be-pvmode", "2"], [...(await RB(".be-recwrap")), "3"], [pw.H[0] + 5, pw.H[1] - 60, "4"]]);
  await rclick(...(await P(-250, 200)));      // right-click = Preview ends, the pose goes back


  // ⑦ ◇ Stretch Bind on the right hand + the ◉ active bones (Layer Manager)
  const lid = (n) => S((n) => { const sc = window.__t2.useApp.getState().doc.scene; return Object.values(sc.nodes).find((q) => q.name === n && q.parent && sc.nodes[q.parent].extra?.bchar !== undefined || (q.name === n && q.parent))?.id; }, n);
  await p.click(".lm-menubtn"); await p.click("[data-lm=collapse]"); await p.waitForTimeout(200);
  const hR = await lid("hand_R"), aRl = await lid("arm_R");
  await p.click(`.lm-row.layer[data-layer="${aRl}"] .lm-fold`); await p.click(`.lm-row.layer[data-layer="${hR}"] .lm-fold`); await p.waitForTimeout(200);
  await p.click(`.lm-row.layer[data-layer="${hR}"] [data-act=sbind]`); await p.waitForTimeout(250);
  await p.click(".be-preview"); await p.waitForTimeout(250);
  b = await B("hand_R"); { const a = await P(...mid(b)), z = await P(mid(b)[0] + 45, mid(b)[1] + 75); await p.keyboard.down("Alt"); await drag(a, z); await p.keyboard.up("Alt"); }
  const fr = (await bones()).find((q) => q.par === (aR.id) && q.l === aR.l);
  await shot("07_stretch", [[`.lm-row.layer[data-layer="${hR}"] [data-act=sbind]`, "1"], [...(await P(97, 45)), "2"], [`.lm-row.bone[data-bone="${fr.id}"] [data-act=bact]`, "3"], [`.lm-row.layer[data-layer="${aRl}"] [data-act=lact]`, "4"]]);
  await rclick(...(await P(-250, 200)));

  // ⑧ Subdivision: Show Wireframe + Density
  await p.click(`.lm-row.layer[data-layer="${await lid("arm_L")}"]`); await p.waitForTimeout(200);
  await p.locator(".be-wire").scrollIntoViewIfNeeded(); await p.check(".be-wire"); await p.locator(".be-density").fill("3"); await p.waitForTimeout(400);
  await shot("08_subdiv", [[".be-wire", "1"], [...(await RB(".be-density")), "2"], [...(await C(".be-area")).map((v, i) => (i ? v : v - 50)), "3"], [...(await P(-85, -60)), "4"]]);
  await p.uncheck(".be-wire");

  // ⑨ one picture: a picture of Ben (the same drawing as a PNG) -> Root, a spine chain, an arm chain, Mirror
  await S(async () => { const D = await import("/src/core/doc.ts"), a = window.__t2.useApp.getState(); a.loadDoc(D.newDoc("Untitled")); });
  await p.waitForTimeout(500);
  await S(async () => { const { LAYERED_CHARACTER_SVG } = await import("/src/data/layeredCharacter.ts"), { importFiles } = await import("/src/ui/importArt.ts");
    const d = new DOMParser().parseFromString(LAYERED_CHARACTER_SVG, "image/svg+xml"), svg = d.documentElement; svg.setAttribute("width", "330"); svg.setAttribute("height", "900");
    const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(d)], { type: "image/svg+xml" })), im = new Image(); im.src = url; await im.decode();
    const c = document.createElement("canvas"); c.width = 330; c.height = 900; c.getContext("2d").drawImage(im, 0, 0, 330, 900);
    const blob = await new Promise((r) => c.toBlob(r, "image/png")), sc = window.__t2.useApp.getState().doc.scene;
    await importFiles([new File([blob], "Ben.png", { type: "image/png" })], [sc.frame.w / 2, sc.frame.h / 2]); });
  await p.waitForTimeout(1200);
  await S((v) => window.__t2.useApp.getState().setView(v), VIEW); await p.waitForTimeout(400);
  const k = 900 / 642.82, Q = (x, y) => P(x * k, y * k), clickAt = async (x, y) => { const w = await Q(x, y); await p.mouse.click(w[0], w[1]); await p.waitForTimeout(200); };
  for (const [x, y] of [[0, -37], [0, -131], [0, -226], [0, -317]]) await clickAt(x, y);
  await rclick(...(await Q(-200, 250)));
  for (const [x, y] of [[0, -226], [71, -182], [82, -81], [92, 20], [89, 63]]) await clickAt(x, y);      // the neck joint lights green: a branch from it
  await rclick(...(await Q(-200, 250))); await rclick(...(await Q(-200, 250)));
  const cl = (await bones()).find((q) => Math.abs(q.t[0] - 71 * k) < 3); await pick(cl.n); await p.waitForTimeout(150);
  await p.click("button:has-text('Mirror…')"); await p.waitForTimeout(150); await p.click(".cta-opt .be-ok"); await p.waitForTimeout(300);
  await pick(cl.n);
  await shot("09_mirror", [[...(await RB("button:has-text('Mirror…')")), "1"], [...(await Q(82, -130)), "2"], [...(await Q(-82, -130)), "3"], [...(await RB(".lm-row.layer")), "4"]]);

  // ⑩ Add Pin: pins that hold the legs still
  await p.click("[data-bmode=pin]"); await p.waitForTimeout(200);
  for (const [x, y] of [[-48, 120], [49, 120], [-48, 250], [49, 250], [-70, 300], [70, 300]]) await clickAt(x, y);
  await shot("10_pins", [[...(await RB("[data-bmode=pin]")), "1"], [...(await RB(".be-pinstate")), "2"], [...(await Q(49, 120)), "3"]]);
  await p.click("[data-bmode=pin]");

  // ⑪ Duplicate Layer + Mask Editor: the right arm gets its own layer
  const ua = (await bones()).find((q) => q.par === cl.id); await pick(ua.n); await p.waitForTimeout(200);
  const pts = [[-100, -310], [-190, -340], [190, -340], [190, -200], [62, -200], [76, -130], [70, 0], [70, 75], [190, 75], [190, 340], [-190, 340], [-190, -330]], ptsW = [];
  for (const q of pts) ptsW.push(await Q(...q));      // the lasso round everything but the arm
  const m4 = await Q(95, -120);
  await p.click("[data-ba=duplayer]"); await p.waitForTimeout(1500);
  await p.waitForFunction(() => { const b = document.querySelector(".lmk-clear"); return b && !b.disabled; }, null, { timeout: 15000 }).catch(() => console.log("mask session not ready"));
  await p.click("[data-lmk=lasso]"); await p.waitForTimeout(150);
  { const w0 = ptsW[0]; await p.mouse.move(w0[0], w0[1]); await p.mouse.down();
    for (const w of ptsW.slice(1)) await p.mouse.move(w[0], w[1], { steps: 8 }); await p.mouse.up(); await p.waitForTimeout(900); }
  { const r = await p.locator(".ew-win[data-editor=cmask] .ew-rz-se").boundingBox(); await drag([r.x + r.width / 2, r.y + r.height / 2], [r.x + 60, r.y + 230], 6); }
  const newL = await S(() => window.__t2.useApp.getState().selection[0]);
  await p.click(".lmk-removebg"); await p.waitForTimeout(1200);
  await shot("11_mask", [["[data-lmk=lasso]", "1"], [`.lm-row.layer[data-layer="${newL}"]`, "2"], [...(await RB(".lmk-removebg")), "3"], [...m4, "4"]]);
  await p.click(".lmk-ok"); await p.waitForTimeout(300);

  // ⑫ Add Image on a bone + 🖼 Launch
  await S(() => window.__t2.useApp.getState().setTool("fbones")); await p.waitForTimeout(300);
  const hb = (await bones()).find((q) => Math.abs(q.t[1] - 63 * k) < 3 && q.t[0] > 0); await pick(hb.n); await p.waitForTimeout(200);
  await p.click("[data-lm=addimg]"); await p.waitForTimeout(400);
  await shot("12_addimg", [[".ai-keep", "1"], [...(await RB(".ai-file")), "2"], [...(await RB(".ai-pick")), "3"], ["[data-lm=launch]", "4"]]);
  await p.click(".ai-cancel");

  await done();
})();
