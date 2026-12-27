// Tooner 2 story / node system: Story panel - add Shot + Action nodes (auto-linked, target from the selection), link by dragging a port,
// unlink with Delete, Build writes keys (the object moves), Script tab both ways with errors, dialogue caption + fade transition drawn,
// Delete in the graph never deletes scene objects, one undo for a Build. Run: cd tooner2 && (npx vite preview --port 5200 &) ; node tests/browser/stage5a.cjs
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/";
let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1600, height: 1000 } })).newPage();
  const errors = []; p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await p.goto(URL);
  await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const S = (f, a) => p.evaluate(f, a);
  const probe = async (pts) => { await S(() => window.__t2.idle()); await p.waitForTimeout(80); await S(() => window.__t2.idle()); return S((q) => window.__t2.probe(q), pts); };
  const red = (px) => px[0] > 180 && px[1] < 120;
  const story = () => S(() => window.__t2.useApp.getState().doc.scene.story ?? { nodes: [], links: [] });
  const frame = (f) => S((f) => window.__t2.useApp.getState().setFrame(f), f);
  const box = { id: "F", kind: "shape", name: "Fox", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 300, y: 700, rot: 0, sx: 1, sy: 1 }, geom: { type: "rect", w: 120, h: 120 }, fill: { type: "solid", color: "#e03030" }, stroke: null };
  await S((a) => { const s = window.__t2.useApp.getState(); s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, nodes: { F: a }, root: ["F"], anim: undefined, mods: undefined } }); }, box);
  await p.keyboard.press("Home");
  await p.click(".story-toggle"); await p.waitForSelector(".t2-story");
  ok(await p.locator(".st-empty").isVisible(), "(1) empty story shows how to start");
  // shot + action (auto-linked to the selected shot, target = the selected object)
  await p.click(".st-add-shot"); await S(() => window.__t2.useApp.setState({ selection: ["F"] }));
  await p.click(".st-add-action");
  let st = await story();
  ok(st.nodes.length === 2 && st.links.length === 1 && st.links[0].port === "do", "(1) + Shot, then + Action: the action is linked to the shot's actions port");
  ok(st.nodes[1].p.target === "Fox", "(1) the action targets the selected object (Fox)");
  await p.fill('.st-props [data-sk="x"] input', "1100"); await p.fill('.st-props [data-sk="y"] input', "700"); await p.fill('.st-props [data-sk="dur"] input', "2");
  ok((await p.locator('[data-snode] .st-sum').nth(1).textContent()).includes("Fox moveTo"), "(1) the node shows what it does");
  // build -> keys; the object moves along the timeline
  await p.click(".st-build");
  ok((await p.locator(".st-msg").textContent()).startsWith("Built"), "(2) Build reports what it wrote");
  const A = await S(() => window.__t2.useApp.getState().doc.scene.anim);
  ok(A && A.tracks.F && A.tracks.F["t.x"].length === 2 && A.frames === 48, `(2) Build wrote position keys and set the length (${A && A.frames} frames)`);
  await frame(48); let px = await probe([[1100, 700], [300, 700]]); ok(red(px[0]) && !red(px[1]), "(2) at the end of the shot the Fox is at x 1100");
  await frame(0); px = await probe([[300, 700]]); ok(red(px[0]), "(2) ...and at the start where it was");
  // link by dragging a port: an unlinked Say node, then drag from the shot's actions port onto it
  await p.click(".st-graph", { position: { x: 600, y: 20 } });      // empty space: deselect
  await p.click(".st-add-say"); st = await story(); const say = st.nodes.find((n) => n.kind === "say");
  ok(!st.links.some((l) => l.to === say.id), "(3) a node added with nothing selected is not linked");
  const port = p.locator(`[data-snode="${st.nodes[0].id}"] .p-do`), tgt = p.locator(`[data-snode="${say.id}"]`);
  const pb = await port.boundingBox(), tb = await tgt.boundingBox();
  await p.mouse.move(pb.x + pb.width / 2, pb.y + pb.height / 2); await p.mouse.down(); await p.mouse.move(tb.x + tb.width / 2, tb.y + tb.height / 2, { steps: 8 }); await p.mouse.up();
  st = await story(); ok(st.links.some((l) => l.from === st.nodes[0].id && l.to === say.id && l.port === "do"), "(3) dragging from the shot's ▼ port onto the Say node links it");
  // unlink: click the wire, Delete; the Fox is still there
  const nLinks = st.links.length;
  const wire = p.locator(".st-hit").last(); await wire.dispatchEvent("pointerdown", { button: 0 });
  await p.keyboard.press("Delete");
  st = await story(); ok(st.links.length === nLinks - 1, "(4) click a wire + Delete removes the link");
  ok(await S(() => !!window.__t2.useApp.getState().doc.scene.nodes.F), "(4) ...and Delete in the graph never deletes scene objects");
  // script tab: graph -> script, edit, script -> graph; errors with line numbers
  await p.click(".st-tab-script");
  const txt = await p.inputValue(".st-script"); ok(txt.includes("Fox moveTo 1100 700 2s"), "(5) the Script tab shows the story as text");
  await p.fill(".st-script", 'SHOT "Camp" 2s\n  Fox moveTo 900 700 1s\n  then SAY "Hello there" 1s\nTRANSITION fade 1s\nSHOT "Two" 2s\n  Wolf jump 50 1s\n');
  await p.click(".st-apply");
  ok((await p.locator(".st-script-err").textContent()).includes("line 6") , "(5) a missing object is reported with its line number");
  st = await story(); ok(st.nodes.length === 6 && st.links.filter((l) => l.port === "next").length === 2, `(5) Apply script rebuilt the graph (${st.nodes.length} nodes)`);
  await p.click(".st-tab-graph"); await p.click(".st-build");
  ok((await p.locator(".st-msg").textContent()).includes("Wolf"), "(6) Build with an unknown object says so");
  // caption at frame 30 (1.25 s), fade overlay at the cut (48)
  const row = Array.from({ length: 60 }, (_, i) => [800 + i * 5, 1080 * 0.87]), white = (a) => a.some((q) => q[0] > 200 && q[1] > 200 && q[2] > 200);
  await frame(30); ok(white(await probe(row)), "(6) the dialogue caption is drawn at the bottom");
  await frame(12); ok(!white(await probe(row)), "(6) ...and not before its time");
  const bg = (await probe([[200, 200]]))[0]; await frame(48); px = await probe([[200, 200]]);
  ok(px[0][0] + px[0][1] + px[0][2] < (bg[0] + bg[1] + bg[2]) * 0.3, `(6) the fade transition darkens the frame at the cut (${px[0].slice(0, 3)} vs ${bg.slice(0, 3)})`);
  const xs = await S(() => window.__t2.useApp.getState().doc.scene.anim.tracks.F["t.x"].map((k) => k.v)); ok(xs[xs.length - 1] === 900 && xs[0] === 300, `(6) rebuild starts from the original position (${xs})`);
  // one undo for the build
  await p.keyboard.press("Escape"); await p.locator(".st-graph").focus();
  await S(() => window.__t2.useApp.getState().undo());
  const after = await S(() => window.__t2.useApp.getState().doc.scene.anim.tracks.F["t.x"].map((k) => k.v)); ok(after[after.length - 1] === 1100, "(7) one undo goes back to the previous build");
  // node drag = one undo step
  const n0 = (await story()).nodes[0], nb = await p.locator(`[data-snode="${n0.id}"]`).boundingBox();
  await p.mouse.move(nb.x + 30, nb.y + 15); await p.mouse.down(); await p.mouse.move(nb.x + 130, nb.y + 75, { steps: 6 }); await p.mouse.up();
  const n1 = (await story()).nodes.find((n) => n.id === n0.id); ok(Math.abs(n1.x - n0.x - 100) < 3 && Math.abs(n1.y - n0.y - 60) < 3, "(8) dragging a node moves it");
  ok(errors.length === 0, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
  await b.close();
  console.log(fails ? `\n${fails} FAILED` : "\nall ok");
  process.exit(fails ? 1 : 0);
})();
