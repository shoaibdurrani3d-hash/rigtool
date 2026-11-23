// 14N item 4 on the REAL rigs (auc, thaA, kid1): the art of a rigged character stays editable with real clicks / drags (Edit art -> Direct Select -> drag a point),
// the bone binding is kept, the change shows when posed; unbound / wrongly bound parts are listed and fixed with the panel buttons.
const { ok, open, mods, client, drag, done } = require("./h.cjs");
const { loadReal, P2_02 } = require("./real.cjs");
(async () => {
  const { b, p } = await open(1500, 900);
  await loadReal(p, P2_02, 0); await p.waitForTimeout(2500);
  const pre = await mods(p, (M, st) => { const L = st.getState().project.layers.find((l) => l.name === "auc"); st.setState({ selection: L.id }); return { id: L.id, parts: L.parts.length }; });
  await p.waitForTimeout(500);
  // ---- unbound / wrong parts: break two bindings, the panel lists them, one click fixes them
  const bad = await mods(p, (M, st) => { const L = st.getState().project.layers.find((l) => l.name === "auc"); st.getState().commit((P) => { const R = P.layers.find((l) => l.id === L.id); R.parts.find((q) => q.name === "hand_L").bone = "gone"; const hr = R.parts.find((q) => q.name === "foot_R"); hr.bone = R.skeleton.bones.find((q) => /Arm L 1/.test(q.name)).id; }); return 1; });
  await p.waitForTimeout(400);
  const txt = await p.locator(".bind-issues").first().innerText();
  console.log(txt.replace(/\n+/g, " | "));
  ok(/2 parts unbound/.test(txt) && /hand_L/.test(txt) && /foot_R/.test(txt), "the rig panel lists the unbound hand_L and the wrongly bound foot_R");
  await p.getByRole("button", { name: "Auto bind all unbound" }).click(); await p.waitForTimeout(300);
  const fixed = await mods(p, (M, st) => { const L = st.getState().project.layers.find((l) => l.name === "auc"); const nm = (n) => L.skeleton.bones.find((b) => b.id === L.parts.find((q) => q.name === n).bone)?.name; return { hl: nm("hand_L"), fr: nm("foot_R"), left: M.skel.bindReport(L).length }; });
  console.log(JSON.stringify(fixed));
  ok(/^Hand L|Arm L/.test(fixed.hl) && /Foot R|Leg R/.test(fixed.fr) && fixed.left === 0, `Auto bind all unbound: hand_L -> ${fixed.hl}, foot_R -> ${fixed.fr}, nothing left unbound`);
  ok((await p.locator(".bind-issues").count()) === 0, "the warning box is gone once everything is bound");
  // ---- edit the art of the rigged character with real pointer events
  await p.getByRole("button", { name: /Edit art/ }).click(); await p.waitForTimeout(400);
  await p.locator(".rig-part .nm", { hasText: /^hand_R$/ }).first().click(); await p.waitForTimeout(300);
  const node = await mods(p, async (M, st) => {
    const R = await import("/src/engine/render.ts"), RP = await import("/src/rig/rigpose.ts"), C = await import("/src/engine/camera.ts");
    const P = st.getState().project, L = P.layers.find((l) => l.name === "auc"), part = L.parts.find((q) => q.name === "hand_R");
    const cam = C.makeProjector(C.cameraStateAt(P.camera, st.getState().time), P.width, P.height), m = RP.restAffine(L, R.placementOf(L, P, st.getState().time), cam);
    const path = part.items.find((i) => i.kind === "vector").paths[0], n = path.nodes[0];
    return { x: m[0] * n.x + m[2] * n.y + m[4], y: m[1] * n.x + m[3] * n.y + m[5], art: [n.x, n.y], bone: part.bone, n: path.nodes.length, tool: st.getState().tool, edit: st.getState().rigEdit };
  });
  ok(node.tool === "direct" && node.edit, "Edit art switches on Direct Select in the art-edit view");
  const a = await client(p, node.x, node.y), a2 = await client(p, node.x + 25, node.y + 18);
  await drag(p, [a, a2], { steps: 8 });
  const after = await mods(p, (M, st) => { const L = st.getState().project.layers.find((l) => l.name === "auc"), part = L.parts.find((q) => q.name === "hand_R"); const n = part.items.find((i) => i.kind === "vector").paths[0].nodes[0]; return { art: [n.x, n.y], bone: part.bone, parts: L.parts.length }; });
  console.log(JSON.stringify(node.art), "->", JSON.stringify(after.art));
  ok(Math.hypot(after.art[0] - node.art[0], after.art[1] - node.art[1]) > 5, "dragging a point of hand_R changed its path");
  ok(after.bone === node.bone && after.parts === pre.parts, "the part keeps its bone binding, no part lost");
  // recolour + delete via the store, still bound; then back to the posed view
  await mods(p, (M, st) => { st.getState().commit((P) => { const L = P.layers.find((l) => l.name === "auc"); const hand = L.parts.find((q) => q.name === "hand_L"); L.parts.splice(L.parts.indexOf(hand), 1); }); });
  await p.getByRole("button", { name: /Done editing pivots/ }).click(); await p.waitForTimeout(300);
  const posed = await mods(p, async (M, st) => { const R = await import("/src/engine/render.ts"), P = st.getState().project; const c = document.createElement("canvas"); c.width = 1920; c.height = 1080; const ctx = c.getContext("2d"); R.renderFrame(ctx, P, 0, { transparent: false }); return true; });
  ok(posed, "the edited rig renders posed (no exception)");
  await done(b);
})();
