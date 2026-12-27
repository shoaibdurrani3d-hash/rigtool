// 3D-L check sheets for the owner: our own 3D motions (data/tooner3d.ts) on the layered demo character, seen from 5 projections
// (0 front, 45, 90 side, 135, 180 back); rows = moments of the motion (start, the key frames between, the end). Root motion off (on
// the spot), foot contact on. SKEL=1: one motion on the 3 kinds of skeleton (person, stickman, full body) instead.
// MOTIONS=t3_turn180,t3_hug OUT=dir node lib3d-sheet.cjs   (vite on :5200)
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const URL = process.env.URL || "http://localhost:5200/", OUT = process.env.OUT || "lib3d-sheet", SKEL = !!process.env.SKEL;
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1700, height: 1150 }, deviceScaleFactor: 1 }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(() => { try { localStorage.setItem("t2.turnWidget", "0"); localStorage.setItem("t2.bendMesh", "1"); } catch {} });
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 30000 });
  await p.addStyleTag({ content: ".tool-badge,.t2-hud{display:none!important}" });
  const ids = process.env.MOTIONS ? process.env.MOTIONS.split(",") : await p.evaluate(async () => (await import("/src/data/tooner3d.ts")).TOONER3D.map((a) => a.id));
  for (const mid of ids) {
    const info = await p.evaluate(async ({ mid, SKEL }) => {
      const [doc, anim, rig, ex, m3, l3, sv, mp, hit] = await Promise.all(["/src/core/doc.ts", "/src/core/anim.ts", "/src/core/rig.ts", "/tests/fixtures/charExamples.ts", "/src/core/motion3d.ts", "/src/core/lib3d.ts", "/src/core/skelVariants.ts", "/src/ui/motion3dPanel.tsx", "/src/ui/hit.ts"].map((u) => import(u)));
      const L3 = l3.toLib3D((await mp.loadLib()).lib), A = L3.anims.find((q) => q.id === mid);
      const projs = [0, 45, 90, 135, 180], G = 120;
      const moments = SKEL ? [Math.round(A.len * 0.5)] : (A.loop ? [0, 0.25, 0.5, 0.75] : [0, 1 / 3, 2 / 3, 1]).map((u) => Math.round(A.len * u));
      const rows = SKEL ? ["person", "stick", "full"] : moments;
      let s = { ...doc.emptyScene(), frame: { w: 1540, h: (SKEL ? 3 : 4) * 380 + 40, bg: "#ece6d8" }, anim: { ...anim.newAnim(), frames: G + 10 } };
      const cw = 300, rh = 380;
      rows.forEach((row, r) => projs.forEach((pr, c) => {
        const a = ex.addLayeredCharacter(s); s = a.scene; const id = a.id;
        if (row === "stick") s = sv.stickmanSkeleton(s, id); if (row === "full") s = sv.fullBodySkeleton(s, id);
        const R = rig.rigOf(s.nodes[id]), H = rig.rigHeight(R), k = 300 / H, nd = s.nodes[id];
        s = { ...s, nodes: { ...s.nodes, [id]: { ...nd, t: { ...nd.t, sx: k, sy: k } } } };
        const sc = anim.applyPose(s, 0); let x0 = 1e9, x1 = -1e9, y1 = -1e9; for (const q of doc.subtree(sc, id, [])) { const n = sc.nodes[q]; if (!n || n.kind !== "shape" || !n.visible) continue; const bb = hit.worldBox(sc, n); if (bb) { x0 = Math.min(x0, bb.x0); x1 = Math.max(x1, bb.x1); y1 = Math.max(y1, bb.y1); } }
        if (!(x1 > x0)) { x0 = nd.t.x - 50; x1 = nd.t.x + 50; y1 = nd.t.y; }
        const tx = 160 + c * cw, ty = 380 + r * rh; s = { ...s, nodes: { ...s.nodes, [id]: { ...s.nodes[id], t: { ...s.nodes[id].t, x: s.nodes[id].t.x + tx - (x0 + x1) / 2, y: s.nodes[id].t.y + ty - y1 } } } };
        const t = SKEL ? moments[0] : row;
        s = m3.applyMotion3D(s, id, { kind: "lib", anim: A }, { ...m3.M3_DEFAULT, proj: pr, root: false, loops: 1, blend: 0, start: G - t, zOn: false }).scene;
      }));
      const app = window.__t2.useApp.getState(); app.loadDoc({ ...app.doc, scene: s }); window.__t2.useApp.setState({ timeline: false });
      return { n: A.n, rows: rows.length, moments, G };
    }, { mid, SKEL });
    const box = await p.locator(".t2-viewport").boundingBox();
    const W = 5 * 300, Hh = info.rows * 380 + 40, zoom = Math.min(box.width / (W + 40), box.height / Hh);
    await p.evaluate(({ W, Hh, zoom }) => window.__t2.useApp.getState().setView({ cx: 10 + W / 2, cy: 30 + Hh / 2, zoom }), { W, Hh, zoom });
    await p.evaluate((G) => window.__t2.useApp.getState().setFrame(G), info.G); await p.waitForTimeout(150); await p.evaluate(() => window.__t2.idle && window.__t2.idle());
    await p.screenshot({ path: path.join(OUT, `${SKEL ? "skel-" : ""}${mid}.png`), clip: box });
    console.log(mid, info.n, "moments", info.moments.join(","));
  }
  console.log(errs.length ? "page errors: " + errs.slice(0, 3).join(" | ") : "ok");
  await b.close();
})();
