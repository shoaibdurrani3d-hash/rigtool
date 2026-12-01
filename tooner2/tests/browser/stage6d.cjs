// Tooner 2 round 10a: Export for Blender (.glb): every object a card in 3D, placed so the camera sees exactly the frame; camera, lights,
// normal maps; Blender add-on download. Run: cd tooner2 && (npx vite preview --port 5200 &) ; node tests/browser/stage6d.cjs
// (OUT=file.glb saves the exported file)
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/";
let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
const parseGlb = (b) => {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength), jl = dv.getUint32(12, true), json = JSON.parse(Buffer.from(b.subarray(20, 20 + jl)).toString("utf8")), bin = b.subarray(20 + jl + 8);
  return { magic: dv.getUint32(0, true), version: dv.getUint32(4, true), total: dv.getUint32(8, true), json, bin };
};
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true })).newPage();
  const errors = []; p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await p.goto(URL);
  await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const S = (f, a) => p.evaluate(f, a);
  await p.keyboard.press("Escape"); await p.selectOption(".quick-theme", "night").catch(() => {}); await p.click('[data-quick="park"]'); await p.waitForTimeout(2500);
  await S(() => { const s = window.__t2.useApp.getState(), sc = s.doc.scene; s.setScene({ ...sc, mapLight: { ...(sc.mapLight || {}), auto: true } }, "maps by kind"); });
  await p.click('button[data-mode="export"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady); await p.waitForSelector(".glb-go");
  const dl = p.waitForEvent("download", { timeout: 60000 }).catch(() => null);
  await p.click(".glb-go");
  await p.waitForFunction(() => !!window.__t2lastGlb, null, { timeout: 120000 }); await dl;
  const bytes = Buffer.from(await S(() => Array.from(window.__t2lastGlb)));
  if (process.env.OUT) require("fs").writeFileSync(process.env.OUT, bytes);
  const g = parseGlb(new Uint8Array(bytes)), J = g.json;
  ok(g.magic === 0x46546c67 && g.version === 2 && g.total === bytes.length, `(1) a valid GLB container (${(bytes.length / 1048576).toFixed(1)} MB)`);
  const cards = J.nodes.filter((n) => n.mesh !== undefined && !n.extras?.toonerGround), cam = J.nodes.find((n) => n.camera !== undefined), lights = J.nodes.filter((n) => n.extensions?.KHR_lights_punctual);
  ok(cards.length > 20, `(2) every object a card (${cards.length} cards)`);
  ok(!!cam && J.cameras[0].perspective.yfov > 0.1 && cam.extras.toonerW === 1920, "(2) the camera with the frame's size + lens");
  ok(lights.length >= 1, `(2) lights (${lights.length})`);
  ok(J.images.every((im) => { const v = J.bufferViews[im.bufferView]; return g.bin[v.byteOffset] === 0x89 && g.bin[v.byteOffset + 1] === 0x50; }), `(2) ${J.images.length} PNG textures`);
  ok(J.materials.some((m) => m.normalTexture), `(2) normal maps on objects with Maps (${J.materials.filter((m) => m.normalTexture).length})`);
  ok(!!J.nodes.find((n) => n.extras?.toonerGround), "(2) the ground (shadow catcher)");
  // (3) through the camera every card lands inside the frame (the picture is unchanged) and stands in front of the camera
  const f = 1920 * cam.extras.lensMm / 36, h = cam.extras.eye, th = cam.extras.pitch || 0, cT = Math.cos(th), sT = Math.sin(th); let inside = 0, front = 0, depths = new Set();
  const proj = (X, Y, Z) => { const y = Y - h, zc = -(y * sT + Z * cT) /* axial depth (camera pitched down by th) */, yc = y * cT - Z * sT; return [960 + (X * f) / zc, 540 - (yc * f) / zc, zc]; };
  for (const n of cards) {
    const prim = J.meshes[n.mesh].primitives[0], acc = J.accessors[prim.attributes.POSITION], v = J.bufferViews[acc.bufferView];
    const P = new Float32Array(g.bin.buffer.slice(g.bin.byteOffset + v.byteOffset, g.bin.byteOffset + v.byteOffset + v.byteLength));
    let cxs = 0, cys = 0; for (let i = 0; i < 4; i++) { const [sx, sy, zc] = proj(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); if (zc > 0) front++; cxs += sx; cys += sy; } cxs /= 4; cys /= 4;
    if (cxs > -400 && cxs < 2320 && cys > -400 && cys < 1480) inside++; depths.add(Math.round(-P[2] * 2));
  }
  ok(front === cards.length * 4, "(3) every card in front of the camera");
  ok(inside >= cards.length * 0.95, `(3) through the camera the cards land on the frame (${inside} / ${cards.length})`);
  ok(depths.size > 5, `(3) real depth: cards at ${depths.size} different distances`);
  // (4) depth layers layout
  await p.click('.glb-layout [data-v="layers"]'); await S(() => { window.__t2lastGlb = undefined; });
  await p.click(".glb-go"); await p.waitForFunction(() => !!window.__t2lastGlb, null, { timeout: 120000 });
  const g2 = parseGlb(new Uint8Array(Buffer.from(await S(() => Array.from(window.__t2lastGlb)))));
  ok(g2.json.nodes.filter((n) => n.mesh !== undefined).length === J.nodes.filter((n) => n.mesh !== undefined).length, "(4) Depth layers: the same cards, stacked by depth");
  await p.click('.glb-layout [data-v="ground"]');
  ok(await p.locator(".glb-addon").isVisible(), "(5) Get the Blender add-on");
  ok(errors.length === 0, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
  await b.close();
  console.log(fails ? `${fails} FAILED` : "all ok"); process.exit(fails ? 1 : 0);
})();
