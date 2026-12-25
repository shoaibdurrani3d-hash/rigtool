// V3 Bend & mesh (2026-12-05, TOONER2_FEATURE_PLAN.md section 9 "V3 plan"): the Character Editor's step 5. Part row (bends / rigid),
// bend shape presets, zone sliders, dragging a yellow bar, keep thickness, mesh points (the arm's warp carries the rows), test bend +
// wave (not saved), copy to every bending part, Bends / Rigid, the Attach step's "Bend settings" link, the mesh on the canvas.
// SHOTDIR = screenshots (DSF=2 for sharp ones).
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path"), os = require("os");
const URL = process.env.URL || "http://localhost:5200/", SHOT = process.env.SHOTDIR;
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
(async () => {
  const src = fs.readFileSync(path.join(__dirname, "../../src/data/sampleCharacter.ts"), "utf8"), svg = src.slice(src.indexOf("`") + 1, src.lastIndexOf("`"));
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "t2v3-")), "hero.svg"); fs.writeFileSync(file, svg);
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: Number(process.env.DSF || 1) }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(() => { try { localStorage.setItem("t2.meshView", "0"); localStorage.setItem("t2.bendMesh", "1"); } catch {} });
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const S = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms), shot = async (n) => { if (SHOT) await p.screenshot({ path: `${SHOT}/v3-${n}.png` }); };
  const setRange = (sel, v) => p.evaluate(([q, x]) => { const el = document.querySelector(q); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; set.call(el, String(x)); el.dispatchEvent(new Event("input", { bubbles: true })); }, [sel, v]);
  await S(() => { const s = window.__t2.useApp.getState(); s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, frame: { ...s.doc.scene.frame, bg: "#ece6d8" }, nodes: {}, root: [], lights: [], mods: undefined, sun: undefined, anim: { fps: 24, frames: 48, tracks: {} }, world: undefined } }); });
  await p.click('button[data-mode="character"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady);
  await p.click(".char-new"); await p.setInputFiles(".ced-svg-file", file); await p.waitForSelector(".ced-found-item");
  await p.click('.ced-step[data-step="skeleton"]'); await p.click(".ced-autofit"); await p.click(".ced-next"); await p.click(".ced-auto"); await p.click(".ced-nearest");
  const skin = (nm) => S((n) => { const sc = window.__t2.useApp.getState().doc.scene, ch = Object.values(sc.nodes).find((q) => q.extra && q.extra.rig), part = Object.values(sc.nodes).find((q) => q.parent === ch.id && q.name === n), pr = ch.extra.rig.parts.find((q) => q.node === part.id); return pr && pr.skin ? JSON.parse(JSON.stringify(pr.skin)) : null; }, nm);
  const pose = () => S(() => { const sc = window.__t2.useApp.getState().doc.scene, ch = Object.values(sc.nodes).find((q) => q.extra && q.extra.rig); return JSON.stringify(ch.extra.rig.pose || {}); });
  const armWarp = () => S(() => { const sc = window.__t2.useApp.getState().doc.scene, a = Object.values(sc.nodes).find((q) => q.name === "arm_r"), sh = sc.nodes[a.children[0]]; return sh.warp ? { kind: sh.warp.kind, g: sh.warp.g } : null; });
  // ⑤ opens; the part row says which parts bend
  await p.click('.ced-tab[data-tab="bend"]'); await wait(300);
  const row = await p.$$eval(".ced-slot", (e) => e.map((q) => q.querySelector("b").textContent + ":" + q.querySelector("i").textContent));
  ok(row.includes("arm_r:✓ bends") && row.includes("torso:rigid") && !(await p.$('.ced-step[data-step="bend"]:disabled')), `(1) step ⑤ open; the part row: ${row.join(" ")}`);
  await p.click('.ced-slot:has(b:text-is("arm_r"))'); await wait(300); let sk = await skin("arm_r");
  ok(sk && sk.shape === "round" && (await p.$('.ced-shape[data-shape="round"].on')) && (await armWarp()).kind === "bend", `(2) arm_r: Round by default (${sk && sk.shape}), its shapes carry a bend warp`); await shot("1-round");
  // presets
  await p.click('.ced-shape[data-shape="rubber"]'); await wait(150); sk = await skin("arm_r");
  ok(sk.shape === "rubber" && Object.values(sk.zones).every((z) => z.a === 0.9 && z.b === 0.9) && sk.smooth === 1, "(3) Rubber: zones 90 % / 90 %, smoothness 1");
  await p.click('.ced-shape[data-shape="round"]'); await wait(150);
  // zone slider, then drag the "above" bar away from the elbow
  const joint = (await S(() => window.__t2ced.bend()))[0];
  await setRange(".ced-zone-a", 30); await wait(100); sk = await skin("arm_r");
  ok(Math.abs(sk.zones[joint.lower].a - 0.3) < 1e-9 && sk.shape === "custom", `(4) Above joint slider: ${sk.zones[joint.lower].a} (shape "${sk.shape}")`);
  const bars = (await S(() => window.__t2ced.bend()))[0], A = bars.A, dirUp = [-bars.du[0], -bars.du[1]];
  await p.mouse.move(A[0], A[1]); await p.mouse.down(); await p.mouse.move(A[0] + dirUp[0] * 25, A[1] + dirUp[1] * 25, { steps: 6 }); await p.mouse.up(); await wait(150); sk = await skin("arm_r");
  ok(sk.zones[joint.lower].a > 0.35, `(5) dragging the yellow "above" bar away from the elbow: zone ${(sk.zones[joint.lower].a * 100).toFixed(0)} %`);
  await setRange(".ced-keep", 60); await wait(80); sk = await skin("arm_r"); ok(Math.abs(sk.keep - 0.6) < 1e-9, "(6) Keep thickness 60 %");
  await setRange(".ced-keep", 100); await setRange(".ced-mesh-bend", 12); await setRange(".ced-mesh-across", 6); await wait(150); const w = await armWarp();
  ok(w.g && w.g.bend === 12 && w.g.across === 6 && w.g.zs.length === 2, `(7) Mesh points: the arm's warp has ${w.g && w.g.bend} rows in the bend, ${w.g && w.g.across} across (zone ${w.g && w.g.zs.map((q) => q.toFixed(0)).join("..")})`);
  // test bend + wave: a test, the pose comes back
  const p0 = await pose(); await setRange(".ced-testbend", 90); await wait(300); const p1 = await pose(); await shot("2-testbend");
  await p.click(".ced-bend-reset"); await wait(100); const p2 = await pose();
  ok(p1 !== p0 && /"faR":90/.test(p1) && p2 === p0, `(8) Test bend 90°: ${p1}; ↺ back to ${p2}`);
  await p.click(".ced-wave"); await wait(250); const q1 = await pose(); await wait(300); const q2 = await pose(); await p.click(".ced-wave"); await wait(100); const q3 = await pose();
  ok(q1 !== q2 && q3 === p0, "(9) ▶ Wave moves the elbow; ⏹ Stop puts the pose back");
  // copy to every bending part
  await p.click(".ced-mesh-copy"); await wait(100); const l = await skin("arm_l"), r = await skin("arm_r"), lj = Object.keys(l.zones).find((k) => k !== Object.keys(l.zones)[0]) || Object.keys(l.zones)[0];
  ok(l.mesh.bend === 12 && l.shape === r.shape && Math.abs(l.zones[lj].a - r.zones[joint.lower].a) < 1e-9, `(10) Copy to every bending part: arm_l mesh ${l.mesh.bend}, zone above ${(l.zones[lj].a * 100).toFixed(0)} %`);
  // a rigid part: Bends / Rigid
  await p.click('.ced-slot:has(b:text-is("torso"))'); await wait(150); await p.click(".ced-bends"); await wait(150); const t1 = await skin("torso"); await p.click(".ced-rigid"); await wait(150); const t2 = await skin("torso");
  ok(t1 && t1.shape === "round" && !t2, `(11) torso: Bends (${t1 && t1.bones.join("+")}, Round) / Rigid again`);
  // the Attach step's part card links here
  await p.click('.ced-tab[data-tab="attach"]'); await p.click('.ced-slot:has(b:text-is("leg_l"))'); await p.click(".ced-bend-settings"); await wait(200);
  ok((await p.$('.ced-step[data-step="bend"].on')) && (await p.$eval(".ced-slot.on b", (e) => e.textContent)) === "leg_l" && !(await p.$(".ced-part .ced-soft")), "(12) Attach > Bend settings ▸ opens ⑤ on that part (smoothness is no longer in Attach)");
  // the mesh on the canvas too
  await p.click(".ced-mesh-canvas"); const mv = await S(() => localStorage.getItem("t2.meshView"));
  await p.click(".ced-done"); await wait(300);
  await S(() => { const a = window.__t2.useApp.getState(), ch = Object.values(a.doc.scene.nodes).find((q) => q.extra && q.extra.rig), sc = a.doc.scene; a.setScene({ ...sc, nodes: { ...sc.nodes, [ch.id]: { ...ch, extra: { ...ch.extra, rig: { ...ch.extra.rig, pose: { faR: 100, shL: 70 } } } } } }, "pose"); a.setView({ cx: ch.t.x, cy: ch.t.y - 380, zoom: 0.9 }); a.select([]); }); await wait(400); await shot("3-canvas");
  ok(mv === "1" && (await armWarp()).g.bend === 12, "(13) Show the mesh on the canvas: on; after Done the arm keeps its bend settings");
  ok(!errs.length, "no page errors " + errs.join(" | "));
  await b.close(); console.log(fails ? fails + " FAILED" : "all ok"); process.exit(fails ? 1 : 0);
})();
