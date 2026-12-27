// C7: face on anything (a plain shape gets a face: both go into one group, its keys move to the group) and the Build canvas
// (draw the mouth 3 times on the canvas -> 3 states, the Mouth open slider morphs them), Done; the talking-tree demo plays.
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/";
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 1000 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(() => { try { localStorage.setItem("t2.charTab", "all"); } catch {} }); await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const S = (f, a) => p.evaluate(f, a);
  await S(() => { const s = window.__t2.useApp.getState(); s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, frame: { ...s.doc.scene.frame, bg: "#ece6d8" }, nodes: {}, root: [], lights: [], mods: undefined, sun: undefined, anim: { fps: 24, frames: 48, tracks: {} }, world: undefined } }); });
  await S(() => { const a = window.__t2.useApp.getState(), sc = a.doc.scene; const box = { id: "box", kind: "shape", name: "Box", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 800, y: 500, rot: 0, sx: 1, sy: 1 }, geom: { type: "rect", w: 300, h: 300, r: 20 }, fill: { type: "solid", color: "#d9a066" }, stroke: { color: "#333", width: 3 } };
    a.setScene({ ...sc, nodes: { box }, root: ["box"], anim: { ...sc.anim, tracks: { box: { "t.x": [{ f: 0, v: 800 }, { f: 24, v: 900 }] } } } }, "box"); a.select(["box"]); });
  await p.click('button[data-mode="character"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady);
  ok(/Put a face on "Box"/.test(await p.$eval(".face-hint", (e) => e.textContent)), "(1) a plain object selected: 'Put a face on \"Box\"'");
  await p.click('.face-style[data-face="round"]'); await p.waitForTimeout(100);
  const st = await S(() => { const sc = window.__t2.useApp.getState().doc.scene, f = Object.values(sc.nodes).find((n) => n.extra && n.extra.face), w = sc.nodes[f.parent]; return { fid: f.id, wrap: w && w.children.join(","), keys: Object.keys(sc.anim.tracks[w.id] || {}), boxKeys: Object.keys(sc.anim.tracks.box || {}), sel: window.__t2.useApp.getState().selection[0] }; });
  ok(st.wrap === "box," + st.fid && st.keys.includes("t.x") && !st.boxKeys.includes("t.x") && st.sel === st.fid, "(1) face on the box: one group [box, face], its move keys now on the group: " + JSON.stringify(st));
  const fid = st.fid;
  await p.click(".face-step:has(.face-build) > summary"); await p.click(".face-build"); await p.waitForSelector(".build-box"); await p.click('.face-slot[data-slot="mouth"]');
  const drawMouth = async (rw, rh) => {
    await p.click('.build-box .draw-tool[data-tool="ellipse"]');
    const [cx, cy] = await S((f) => { const sc = window.__t2.useApp.getState().doc.scene, F = sc.nodes[f], W = sc.nodes[F.parent]; return window.__t2.worldToClient(W.t.x + F.t.x, W.t.y + F.t.y + 0.45 * F.extra.face.size); }, fid);
    await p.mouse.move(cx - rw, cy - rh); await p.mouse.down(); await p.mouse.move(cx + rw, cy + rh, { steps: 5 }); await p.mouse.up(); await p.waitForTimeout(80);
    await p.click(".build-add"); await p.waitForTimeout(80);
  };
  await drawMouth(30, 12); await drawMouth(26, 12); await drawMouth(22, 26);
  const n = await S((f) => (window.__t2.useApp.getState().doc.scene.nodes[f].extra.face.drawn?.mouth || []).length, fid);
  ok(n === 3, "(2) Build: the mouth drawn 3 times on the canvas = 3 states (" + n + ")");
  ok((await p.$$(".build-state")).length === 3, "(2) the 3 states show as pictures");
  const left = await S(() => Object.values(window.__t2.useApp.getState().doc.scene.nodes).filter((q) => q.kind === "shape" && !q.parent && q.id !== "box").length);
  ok(left === 0, "(2) the drawings went into the face (none left loose)");
  const md = () => S((f) => { const sc = window.__t2.useApp.getState().doc.scene; return sc.nodes[f].children.filter((k) => k.includes("Drawn_mouth")).map((k) => sc.nodes[k].geom.d).join("|"); }, fid);
  const slide = async (v) => { await p.$eval(".build-drive", (el, v) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; set.call(el, String(v)); el.dispatchEvent(new Event("input", { bubbles: true })); }, v); await p.waitForTimeout(50); };
  await slide(0); const a0 = await md(); await slide(0.5); const a5 = await md(); await slide(0.75); const a7 = await md(); await slide(1); const a1 = await md();
  ok(new Set([a0, a5, a7, a1]).size === 4, "(3) Mouth open slider: closed -> half -> (morph) -> open");
  const made = await S((f) => window.__t2.useApp.getState().doc.scene.nodes[f].children.some((k) => k.endsWith("~Mouth")), fid); ok(!made, "(3) the drawn mouth replaced the made one");
  await p.screenshot({ path: process.env.SHOT || "/tmp/c7build.png" });
  await p.click(".build-done"); await p.waitForTimeout(80); ok(!(await p.$(".build-box")), "(4) Done closes the Build section");
  await p.click('.char-demo-btn[data-ex="faceany"]'); await p.waitForTimeout(700);
  const demo = await S(() => { const s = window.__t2.useApp.getState(), fs = Object.values(s.doc.scene.nodes).filter((n) => n.extra && n.extra.face); return { faces: fs.length, sway: fs.some((f) => { const k = s.doc.scene.nodes[f.children[0]]; return k && k.motion && k.motion[0].type === "sway"; }), playing: s.playing }; });
  ok(demo.faces === 3 && demo.sway && demo.playing, "(5) the talking-tree demo opens and plays (tree, cup, rock; the tree's face sways): " + JSON.stringify(demo));
  ok(!errs.length, "no page errors " + errs.join(" | "));
  await b.close(); console.log(fails ? fails + " FAILED" : "all ok"); process.exit(fails ? 1 : 0);
})();
