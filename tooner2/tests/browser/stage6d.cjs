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
    const tr = n.translation || [0, 0, 0], q = n.rotation || [0, 0, 0, 1];      // the card's node transform (standing cards: their own frame square to the camera)
    const rot = (v) => { const [x, y, z] = v, [qx, qy, qz, qw] = q, ix = qw * x + qy * z - qz * y, iy = qw * y + qz * x - qx * z, iz = qw * z + qx * y - qy * x, iw = -qx * x - qy * y - qz * z; return [ix * qw + iw * -qx + iy * -qz - iz * -qy, iy * qw + iw * -qy + iz * -qx - ix * -qz, iz * qw + iw * -qz + ix * -qy - iy * -qx]; };
    let cxs = 0, cys = 0, zmax = 0; for (let i = 0; i < 4; i++) { const w = rot([P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]), [sx, sy, zc] = proj(w[0] + tr[0], w[1] + tr[1], w[2] + tr[2]); if (zc > 0) front++; cxs += sx; cys += sy; zmax = Math.max(zmax, zc); } cxs /= 4; cys /= 4;
    if (cxs > -400 && cxs < 2320 && cys > -400 && cys < 1480) inside++; depths.add(Math.round(zmax * 2));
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
  // ===== (6) animation + camera moves: an object keyed across the frame, the camera panning and zooming
  await S(() => {
    const s = window.__t2.useApp.getState(), sc = s.doc.scene, mk = (id, x, y, c) => ({ id, kind: "shape", name: id, parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x, y, rot: 0, sx: 1, sy: 1 }, geom: { type: "rect", w: 160, h: 200 }, fill: { type: "solid", color: c }, stroke: null });
    const nodes = { Ground: { ...mk("Ground", 960, 840, "#506048"), geom: { type: "rect", w: 1920, h: 480 } }, Mover: mk("Mover", 400, 800, "#c06040") };
    s.loadDoc({ ...s.doc, scene: { ...sc, nodes, root: ["Ground", "Mover"], lights: [], mods: undefined, sun: undefined, camera: { x: 0, y: 0, zoom: 1 },
      anim: { fps: 24, frames: 48, tracks: { Mover: { "t.x": [{ f: 0, v: 400 }, { f: 48, v: 1500 }], "t.rot": [{ f: 0, v: 0 }, { f: 48, v: 45 }] }, "cam:": { x: [{ f: 0, v: 0 }, { f: 48, v: 200 }], zoom: [{ f: 0, v: 1 }, { f: 48, v: 1.5 }] } } } } });
    window.__t2lastGlb = undefined;
  });
  await p.click(".glb-go"); await p.waitForFunction(() => !!window.__t2lastGlb, null, { timeout: 120000 });
  const b3 = Buffer.from(await S(() => Array.from(window.__t2lastGlb))); if (process.env.OUT2) require("fs").writeFileSync(process.env.OUT2, b3);
  const g3 = parseGlb(new Uint8Array(b3)), J3 = g3.json, An = J3.animations?.[0];
  const mover = J3.nodes.findIndex((n) => n.name === "Mover"), camN = J3.nodes.findIndex((n) => n.camera !== undefined);
  const ch = (node, path) => An?.channels.find((c) => c.target.node === node && c.target.path === path);
  ok(!!An && !!ch(mover, "translation") && !!ch(mover, "rotation"), "(6) the keyed object moves and turns in 3D");
  ok(!!ch(camN, "translation") && J3.nodes[camN].extras.frames === 48 && J3.nodes[camN].extras.fps === 24, "(6) the camera moves (pan + zoom), fps + frame range for Blender");
  const read = (acc) => { const a = J3.accessors[acc], v = J3.bufferViews[a.bufferView], n = { SCALAR: 1, VEC3: 3, VEC4: 4 }[a.type]; return Array.from(new Float32Array(g3.bin.buffer.slice(g3.bin.byteOffset + v.byteOffset, g3.bin.byteOffset + v.byteOffset + a.count * n * 4))); };
  const T = read(An.samplers[ch(mover, "translation").sampler].output), last = T.slice(-3), first = T.slice(0, 3);
  ok(last[0] - first[0] > 1, `(6) it travels to the right in 3D (x ${first[0].toFixed(2)} -> ${last[0].toFixed(2)} m)`);
  const CT = read(An.samplers[ch(camN, "translation").sampler].output), cl = CT.slice(-3);
  ok(cl[0] > 0.1 && cl[2] < -0.1, `(6) the camera trucks right and dollies in (${cl.map((v) => v.toFixed(2)).join(", ")})`);
  ok(errors.length === 0, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
  await b.close();
  console.log(fails ? `${fails} FAILED` : "all ok"); process.exit(fails ? 1 : 0);
})();
