// 14M item 1: REAL pointer input in the viewport (pan, alt-orbit, bone ring drag, layer gizmo, marquee, drags leaving the viewport).
const { asset, ok, open, cvShot, mods, client, drag, done } = require("./h.cjs");
(async () => {
  const { b, p } = await open();
  const view = () => p.evaluate(() => window.__toonerVp.view());
  const dragging = () => p.evaluate(() => window.__toonerVp.dragging());

  // ---- pan: middle, right ----
  let v0 = await view(), s0 = await cvShot(p);
  await drag(p, [{ x: 700, y: 300 }, { x: 760, y: 330 }, { x: 800, y: 350 }], { button: "middle" });
  let v1 = await view();
  ok(v1.panX !== v0.panX && v1.panY !== v0.panY && (await cvShot(p)) !== s0, `middle-drag pans (${v0.panX},${v0.panY}) -> (${v1.panX},${v1.panY})`);
  await drag(p, [{ x: 700, y: 300 }, { x: 650, y: 280 }], { button: "right" });
  let v2 = await view(); ok(v2.panX < v1.panX, "right-drag pans"); ok(!(await dragging()), "pan ended cleanly");
  // space + left drag pan
  await p.keyboard.down("Space"); await drag(p, [{ x: 700, y: 300 }, { x: 740, y: 320 }]); await p.keyboard.up("Space");
  let v3 = await view(); ok(v3.panX !== v2.panX, "space+left drag pans");

  // ---- Alt + drag orbits the viewport / camera ----
  await p.evaluate(() => window.__tooner.getState().select(null));
  const cam0 = await p.evaluate(() => JSON.stringify([window.__tooner.getState().viewCam, window.__tooner.getState().project.camera]));
  await p.keyboard.down("Alt"); await drag(p, [{ x: 900, y: 400 }, { x: 960, y: 430 }, { x: 1000, y: 440 }]); await p.keyboard.up("Alt");
  const cam1 = await p.evaluate(() => JSON.stringify([window.__tooner.getState().viewCam, window.__tooner.getState().project.camera]));
  ok(cam0 !== cam1, "Alt+drag rotates the viewport"); ok(!(await dragging()), "orbit ended cleanly");
  await p.reload(); await p.waitForFunction(() => window.__tooner && window.__toonerVp); await p.waitForTimeout(500);   // back to the normal view

  // ---- bone ring drag on a custom humanoid rig ----
  const rigId = await mods(p, async (M, st, a) => {
    const svg = a.felix;
    const pr = M.project.newProject(); const r = M.project.newRigLayer(pr, M.svg.importSvg(svg, { split: M.bones.splitGroup }), "F", "front"); r.skeleton = { bones: M.skel.humanoidFromJoints(r.joints) }; M.skel.autoBind(r.parts, r.skeleton.bones); pr.layers.push(r);
    st.setState({ project: pr, time: 0, autoKey: false }); st.getState().select(r.id); return r.id;
  }, { felix: asset("humanoid-felix.svg") });
  await p.waitForTimeout(400);
  const boneId = await mods(p, (M, st, id) => { const l = st.getState().project.layers.find((q) => q.id === id); const bn = l.skeleton.bones.find((q) => q.parent && /upper.?arm|arm/i.test(q.name)) || l.skeleton.bones.find((q) => q.parent); return bn.id; }, rigId);
  await p.evaluate((id) => window.__tooner.getState().setSelPart("bone:" + id), boneId);
  await p.waitForTimeout(400);
  const bg = await p.evaluate(() => { const g = window.__toonerVp.boneGiz(); return g && { kind: g.kind, h: g.h }; });
  ok(!!bg && bg.kind === "rotate", "bone gizmo (ring) is shown for the selected bone");
  const rot = () => mods(p, (M, st, a) => { const l = st.getState().project.layers.find((q) => q.id === a.id); return M.tracks.trackAt(l, "rot." + a.b, 0); }, { id: rigId, b: boneId });
  const r0 = await rot(), shotA = await cvShot(p);
  const R = bg.h.ringR, H = bg.h.head;
  const pA = await client(p, H.x + R, H.y), pB = await client(p, H.x, H.y + R), pC = await client(p, H.x - R, H.y);
  await drag(p, [pA, pB, pC], { steps: 8 });
  const r1 = await rot();
  ok(Math.abs(r1 - r0) > 20, `dragging the bone ring changes rot.<bone> (${r0} -> ${r1})`);
  ok((await cvShot(p)) !== shotA, "the picture moved with the bone"); ok(!(await dragging()), "bone drag ended cleanly");

  // ---- the drag keeps going when the pointer leaves the viewport and crosses panels, ends on mouseup, next drag works ----
  const g2 = await p.evaluate(() => { const g = window.__toonerVp.boneGiz(); return g && g.h; });
  const q0 = await client(p, g2.head.x + g2.ringR, g2.head.y);
  const rb = await rot();
  await p.mouse.move(q0.x, q0.y); await p.mouse.down();
  await p.mouse.move(q0.x + 20, q0.y + 40, { steps: 4 });
  const rIn = await rot();
  await p.mouse.move(100, 700, { steps: 8 });         // over the library panel (left)
  const rOut1 = await rot(); ok(await dragging(), "drag still running over another panel");
  await p.mouse.move(1350, 780, { steps: 8 });        // over the inspector (right)
  const rOut2 = await rot();
  ok(rIn !== rb && rOut1 !== rIn && rOut2 !== rOut1, `bone keeps following outside the viewport (${rb} ${rIn} ${rOut1} ${rOut2})`);
  // ... and past the edge of the WINDOW itself (pointer capture keeps the events coming)
  ok(await p.evaluate(() => document.querySelector(".viewport canvas").hasPointerCapture(1)), "the canvas holds pointer capture during the drag");
  await p.mouse.move(1700, 400, { steps: 6 }); const rWin1 = await rot(); await p.mouse.move(700, -120, { steps: 6 }); const rWin2 = await rot();
  ok((await dragging()) && rWin1 !== rOut2 && rWin2 !== rWin1, `drag still follows outside the window (${rOut2.toFixed(0)} ${rWin1.toFixed(0)} ${rWin2.toFixed(0)})`);
  await p.mouse.up(); await p.waitForTimeout(100);
  ok(!(await dragging()), "mouseup outside the viewport / window ends the drag");
  ok(!(await p.evaluate(() => document.querySelector(".viewport canvas").hasPointerCapture(1))), "pointer capture released");
  const rEnd = await rot(); await p.mouse.move(600, 600, { steps: 3 }); ok((await rot()) === rEnd, "no drag after release");
  // next drag works
  const g3 = await p.evaluate(() => window.__toonerVp.boneGiz().h); const n0 = await client(p, g3.head.x + g3.ringR, g3.head.y), n1 = await client(p, g3.head.x, g3.head.y - g3.ringR);
  await drag(p, [n0, n1]); ok((await rot()) !== rEnd, "the next drag works");

  // ---- an SVG-layer scene: layer gizmo drag + marquee ----
  await mods(p, async (M, st, a) => {
    const svg = a.scene;
    const pr = M.project.newProject(); pr.layers = [];
    const L = M.vl.vectorLayersWithGroups(pr, M.vl.importSvgLayers(svg, "scene.svg"), { parallax: false, groupParts: false });
    pr.layers.push(...L); st.setState({ project: pr, time: 0, selection: null, multi: [] });
  }, { scene: asset("layered-scene.svg") });
  await p.waitForTimeout(500);
  const ids = await p.evaluate(() => window.__tooner.getState().project.layers.map((l) => l.id));
  ok(ids.length >= 3, `scene has ${ids.length} layers`);
  // marquee from outside the frame over everything
  const cvb = await p.locator(".viewport canvas").first().boundingBox();
  await drag(p, [{ x: cvb.x + 4, y: cvb.y + 4 }, { x: cvb.x + cvb.width - 4, y: cvb.y + cvb.height - 4 }], { steps: 10 });
  const sel = await p.evaluate(() => { const s = window.__tooner.getState(); return [s.selection, ...(s.multi || [])].filter(Boolean); });
  ok(sel.length >= 3, `marquee selects several layers (${sel.length})`); ok(!(await dragging()), "marquee ended cleanly");
  // marquee that leaves the viewport
  await p.evaluate(() => window.__tooner.getState().select(null));
  await p.mouse.move(cvb.x + 4, cvb.y + 4); await p.mouse.down(); await p.mouse.move(cvb.x + 300, cvb.y + 300, { steps: 5 }); await p.mouse.move(1380, 800, { steps: 8 }); ok(await dragging(), "marquee keeps going over the inspector"); await p.mouse.up();
  ok(!(await dragging()), "marquee ends on mouseup outside");
  // layer gizmo: select the house, drag its X arrow
  const houseId = await p.evaluate(() => window.__tooner.getState().project.layers.find((l) => l.name === "house").id);
  await p.evaluate((id) => { const st = window.__tooner.getState(); st.select(id); useStoreMulti(st); function useStoreMulti(s) { window.__tooner.setState({ multi: [] }); } }, houseId);
  await p.evaluate(() => window.__tooner.getState().setGizmoMode("move")); await p.waitForTimeout(500);
  ok(await p.evaluate(() => !!window.__toonerGiz3), "layer gizmo is shown for the selected vector layer");
  const lay = () => p.evaluate((id) => { const l = window.__tooner.getState().project.layers.find((q) => q.id === id); return l.x; }, houseId);
  const x0 = await lay(), shotL = await cvShot(p);
  const G = await p.evaluate(() => JSON.parse(JSON.stringify(window.__toonerGiz3)));
  const e0 = await client(p, G.ends.x.x, G.ends.x.y), e1 = await client(p, G.ends.x.x + 60, G.ends.x.y);
  await drag(p, [e0, e1, { x: e1.x + 40, y: e1.y }]);
  const x1 = await lay(); ok(x1 !== x0, `dragging the gizmo X arrow moves the layer (${x0} -> ${x1})`);
  ok((await cvShot(p)) !== shotL, "the picture changed"); ok(!(await dragging()), "gizmo drag ended cleanly");
  await b.close();
  await done({ close: async () => {} });
})();
