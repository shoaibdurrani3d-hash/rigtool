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
  // ===== (7) round 10c: physics, each generator item's own motion, wind sway (shape keys), fades, keyed lights, Sun & time, a moving ground band
  await S(() => {
    const s = window.__t2.useApp.getState(), sc = s.doc.scene, mk = (id, x, y, c, ex) => ({ id, kind: "shape", name: id, parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x, y, rot: 0, sx: 1, sy: 1 }, geom: { type: "rect", w: 120, h: 160 }, fill: { type: "solid", color: c }, stroke: null, ...(ex || {}) });
    const nodes = {
      Ground: { ...mk("Ground", 960, 840, "#506048"), geom: { type: "rect", w: 1920, h: 480 } },
      Faller: mk("Faller", 300, 700, "#c06040"),
      Grass: { ...mk("Grass", 700, 800, "#4a8040"), geom: { type: "rect", w: 60, h: 260 }, motion: [{ type: "sway", strength: 1, stiffness: 0.3, flutter: 0.2 }] },
      Star: { ...mk("Star", 1500, 300, "#ffffff"), motion: [{ type: "twinkle", amount: 0.8, speed: 1 }] },
      Boats: { id: "Boats", kind: "group", name: "Boats", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, children: ["B0", "B1"], gen: { asset: "rock", mode: "single", seed: 1, size: 60, variation: 0, colors: ["#555555", "#888888"], points: [] } },
      B0: { ...mk("B0", 1100, 760, "#8080c0"), parent: "Boats", gi: 0, motion: [{ type: "bob", height: 30, speed: 0.5 }] },
      B1: { ...mk("B1", 1350, 760, "#8080c0"), parent: "Boats", gi: 1, motion: [{ type: "bob", height: 30, speed: 0.5 }] },
    };
    s.loadDoc({ ...s.doc, scene: { ...sc, nodes, root: ["Ground", "Faller", "Grass", "Star", "Boats"], wind: { strength: 1, direction: 1, gustSize: 600, gustSpeed: 140 }, camera: { x: 0, y: 0, zoom: 1 },
      lights: [{ id: "L1", type: "point", name: "Lamp", on: true, x: 400, y: 500, angle: 0, color: "#ffcc88", intensity: 1, radius: 300, spread: 30, rim: 0, halo: 0, link: "all", ids: [] }],
      sun: { on: true, time: 8, warmth: 0, cloud: 0, strength: 1, horizon: 0.62, dir: 1, sky: true, shadows: true },
      mods: [{ id: "g1", type: "gravity", name: "Gravity", on: true, targets: ["Faller"], p: { strength: 1, angle: 90 } }],
      anim: { fps: 24, frames: 48, tracks: { Ground: { "t.x": [{ f: 0, v: 960 }, { f: 48, v: 1060 }] }, "light:L1": { x: [{ f: 0, v: 400 }, { f: 48, v: 900 }], intensity: [{ f: 0, v: 1 }, { f: 48, v: 3 }] }, "sun:": { time: [{ f: 0, v: 8 }, { f: 48, v: 17 }] } } } } });
    window.__t2lastGlb = undefined;
  });
  await p.click(".glb-go"); await p.waitForFunction(() => !!window.__t2lastGlb, null, { timeout: 120000 });
  const b4 = Buffer.from(await S(() => Array.from(window.__t2lastGlb))); if (process.env.OUT3) require("fs").writeFileSync(process.env.OUT3, b4);
  const g4 = parseGlb(new Uint8Array(b4)), J4 = g4.json, A4 = J4.animations?.[0], nd = (nm) => J4.nodes.findIndex((n) => n.name === nm || n.name.startsWith(nm));
  const ch4 = (node, path) => A4?.channels.find((c) => c.target.node === node && c.target.path === path);
  const read4 = (acc) => { const a = J4.accessors[acc], v = J4.bufferViews[a.bufferView], n = { SCALAR: 1, VEC3: 3, VEC4: 4 }[a.type]; return Array.from(new Float32Array(g4.bin.buffer.slice(g4.bin.byteOffset + v.byteOffset, g4.bin.byteOffset + v.byteOffset + a.count * n * 4))); };
  const fT = ch4(nd("Faller"), "translation"), fv = fT ? read4(A4.samplers[fT.sampler].output) : [];
  ok(!!fT && fv[fv.length - 2] < fv[1] - 0.1, `(7) physics: the falling object drops in 3D (y ${fv[1]?.toFixed(2)} -> ${fv[fv.length - 2]?.toFixed(2)})`);
  const gw = ch4(nd("Grass"), "weights"), gm = J4.meshes[J4.nodes[nd("Grass")].mesh];
  ok(!!gw && gm.primitives[0].targets?.length === 6 && read4(A4.samplers[gw.sampler].output).some((v) => v > 0.5), "(7) wind sway: the plant bends + flutters (2 + 4 shape keys, weights animated)");
  const i0 = J4.nodes.findIndex((n) => n.name === "Boats 0"), i1 = J4.nodes.findIndex((n) => n.name === "Boats 1"), c0 = ch4(i0, "translation"), c1 = ch4(i1, "translation");
  const y0 = c0 ? read4(A4.samplers[c0.sampler].output).filter((_, i) => i % 3 === 1) : [], y1 = c1 ? read4(A4.samplers[c1.sampler].output).filter((_, i) => i % 3 === 1) : [];
  ok(!!c0 && !!c1 && y0.some((v, i) => Math.abs(v - y1[i]) > 0.01), "(7) generator items bob each on their own (own channels, different motion)");
  ok(Array.isArray(J4.nodes[nd("Star")].extras?.toonerAlpha) && Math.min(...J4.nodes[nd("Star")].extras.toonerAlpha) < 0.5, "(7) fades (twinkle) for the add-on to key");
  const lamp = J4.nodes.findIndex((n) => n.name === "Lamp" && n.extensions?.KHR_lights_punctual);
  ok(!!ch4(lamp, "translation") && J4.nodes[lamp].extras?.toonerAnim?.i.slice(-1)[0] > 2, "(7) keyed light: moves + gets stronger");
  const sunN = J4.nodes.findIndex((n) => (n.name === "Sun & time" || n.name === "Sun") && n.extensions?.KHR_lights_punctual);
  ok(!!ch4(sunN, "rotation") && !!J4.nodes[sunN].extras?.toonerAnim, "(7) Sun & time: the sun turns, its colour / strength change");
  ok(!!ch4(nd("Ground"), "translation"), "(7) the ground band moves");
  ok(!!J4.nodes[J4.nodes.findIndex((n) => n.camera !== undefined)].extras?.toonerGrade?.sky?.length, "(7) Sun & time: sky + colour grade over time for the add-on");
  // ===== (8) round 10d: deformers (shape keys per frame), stagger / freeze / posterize timing
  await S(() => {
    const s = window.__t2.useApp.getState(), sc = s.doc.scene, mk = (id, x, y, c) => ({ id, kind: "shape", name: id, parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x, y, rot: 0, sx: 1, sy: 1 }, geom: { type: "rect", w: 100, h: 240 }, fill: { type: "solid", color: c }, stroke: null });
    const nodes = { Ground: { ...mk("Ground", 960, 840, "#506048"), geom: { type: "rect", w: 1920, h: 480 } }, Bender: mk("Bender", 400, 760, "#c06040"), S1: mk("S1", 800, 760, "#4060c0"), S2: mk("S2", 1000, 760, "#4060c0"), Frz: mk("Frz", 1300, 760, "#40c060"), Pst: mk("Pst", 1600, 760, "#c0c040") };
    const kx = (a) => [{ f: 0, v: a }, { f: 48, v: a + 200 }];
    s.loadDoc({ ...s.doc, scene: { ...sc, nodes, root: Object.keys(nodes), lights: [], sun: undefined, wind: { strength: 0, direction: 1, gustSize: 600, gustSpeed: 140 }, camera: { x: 0, y: 0, zoom: 1 },
      mods: [{ id: "b1", type: "bend", name: "Bend", on: true, targets: ["Bender"], p: { angle: 0, swing: 40, speed: 1, axis: "v", from: "bottom" } },
        { id: "st", type: "stagger", name: "Stagger", on: true, targets: ["S1", "S2"], p: { step: 12, random: 0 } },
        { id: "fz", type: "freeze", name: "Freeze", on: true, targets: ["Frz"], p: { at: 12, length: 0, ramp: 0, resume: "continue" } },
        { id: "po", type: "posterize", name: "Posterize", on: true, targets: ["Pst"], p: { fps: 4 } }],
      anim: { fps: 24, frames: 48, tracks: { S1: { "t.x": kx(800) }, S2: { "t.x": kx(1000) }, Frz: { "t.x": kx(1300) }, Pst: { "t.x": kx(1600) } } } } });
    window.__t2lastGlb = undefined;
  });
  await p.click(".glb-go"); await p.waitForFunction(() => !!window.__t2lastGlb, null, { timeout: 120000 });
  const b5 = Buffer.from(await S(() => Array.from(window.__t2lastGlb))); if (process.env.OUT4) require("fs").writeFileSync(process.env.OUT4, b5);
  const g5 = parseGlb(new Uint8Array(b5)), J5 = g5.json, A5 = J5.animations?.[0], n5 = (nm) => J5.nodes.findIndex((n) => n.name === nm);
  const ch5 = (node, path) => A5?.channels.find((c) => c.target.node === node && c.target.path === path);
  const read5 = (acc) => { const a = J5.accessors[acc], v = J5.bufferViews[a.bufferView], n = { SCALAR: 1, VEC3: 3, VEC4: 4 }[a.type]; return Array.from(new Float32Array(g5.bin.buffer.slice(g5.bin.byteOffset + v.byteOffset, g5.bin.byteOffset + v.byteOffset + a.count * n * 4))); };
  const bm = J5.meshes[J5.nodes[n5("Bender")].mesh].primitives[0], bt = bm.targets || [];
  const tmax = bt.length ? Math.max(...bt.map((q) => Math.max(...J5.accessors[q.POSITION].max.map(Math.abs), ...J5.accessors[q.POSITION].min.map(Math.abs)))) : 0;
  ok(bt.length === 49 && !!ch5(n5("Bender"), "weights") && tmax > 0.05, `(8) Bend deformer: a grid with one shape key per frame (${bt.length} keys, up to ${tmax.toFixed(2)} m)`);
  const xs = (nm) => { const c = ch5(n5(nm), "translation"); return c ? read5(A5.samplers[c.sampler].output).filter((_, i) => i % 3 === 0) : []; };
  const s1 = xs("S1"), s2 = xs("S2"), fz = xs("Frz"), ps = xs("Pst");
  ok(s1.length && s2.length && s1[24] - s1[0] > 0.3 && Math.abs(s2[12] - s2[0]) < 1e-3 && s2[24] - s2[0] > 0.1, "(8) Stagger: the second object starts 12 frames later");
  ok(fz.length && Math.abs(fz[48] - fz[12]) < 1e-3 && fz[12] - fz[0] > 0.05, "(8) Time freeze: stops at frame 12");
  ok(ps.length && Math.abs(ps[3] - ps[1]) < 1e-4 && Math.abs(ps[6] - ps[5]) > 1e-3, "(8) Posterize: moves in steps (4 fps)");
  // ===== (9) round 10e: outline deformers as a flipbook, Echo + Repeater copies, motion blur
  await S(() => {
    const s = window.__t2.useApp.getState(), sc = s.doc.scene, mk = (id, x, y, c) => ({ id, kind: "shape", name: id, parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x, y, rot: 0, sx: 1, sy: 1 }, geom: { type: "rect", w: 100, h: 160 }, fill: { type: "solid", color: c }, stroke: null });
    const nodes = { Ground: { ...mk("Ground", 960, 840, "#506048"), geom: { type: "rect", w: 1920, h: 480 } }, Boiler: mk("Boiler", 300, 760, "#c06040"), Ghost: mk("Ghost", 700, 760, "#4060c0"), Row: mk("Row", 1200, 760, "#40c060") };
    s.loadDoc({ ...s.doc, scene: { ...sc, nodes, root: Object.keys(nodes), lights: [], sun: undefined, camera: { x: 0, y: 0, zoom: 1 },
      mods: [{ id: "bo", type: "boil", name: "Boil", on: true, targets: ["Boiler"], p: { amount: 8, fps: 8, detail: 0.5 } },
        { id: "ec", type: "echo", name: "Echo", on: true, targets: ["Ghost"], p: { count: 3, delay: 2, decay: 0.5 } },
        { id: "rp", type: "repeater", name: "Repeater", on: true, targets: ["Row"], p: { count: 3, dx: 150, dy: 0, rot: 0, scale: 0.9, fade: 0.2 } }],
      anim: { fps: 24, frames: 48, tracks: { Ghost: { "t.x": [{ f: 0, v: 700 }, { f: 48, v: 1000 }] } }, layers: { Ghost: { mb: true } }, mb: { shutter: 180, samples: 8 } } } });
    window.__t2lastGlb = undefined;
  });
  await p.click(".glb-go"); await p.waitForFunction(() => !!window.__t2lastGlb, null, { timeout: 120000 });
  const b6 = Buffer.from(await S(() => Array.from(window.__t2lastGlb))); if (process.env.OUT5) require("fs").writeFileSync(process.env.OUT5, b6);
  const J6 = parseGlb(new Uint8Array(b6)).json, A6 = J6.animations?.[0], N6 = (nm) => J6.nodes.find((n) => n.name === nm), I6 = (nm) => J6.nodes.findIndex((n) => n.name === nm);
  const bo = N6("Boiler"), bmat = J6.materials[J6.meshes[bo.mesh].primitives[0].material];
  ok(bo.extras?.toonerFlip?.cols >= 2 && bo.extras.toonerFlip.at.length === 49 && !!bmat.pbrMetallicRoughness.baseColorTexture.extensions?.KHR_texture_transform && J6.extensionsUsed.includes("KHR_texture_transform"), `(9) Line boil: a flipbook (${bo.extras?.toonerFlip?.cols} x ${bo.extras?.toonerFlip?.rows} cells, cell 0 in glTF)`);
  const echoes = [1, 2, 3].map((k) => I6("Ghost echo " + k));
  const ea = echoes.map((i) => i >= 0 ? J6.materials[J6.meshes[J6.nodes[i].mesh].primitives[0].material].pbrMetallicRoughness.baseColorFactor?.[3] : -1);
  ok(echoes.every((i) => i >= 0 && A6?.channels.some((c) => c.target.node === i && c.target.path === "translation")) && ea[0] === 0.5 && ea[2] === 0.125, `(9) Echo: 3 fainter copies that follow later (alpha ${ea.join(", ")})`);
  const rc = [1, 2].map((k) => N6("Row copy " + k));
  ok(rc.every((n) => !!n) && J6.accessors[J6.meshes[rc[0].mesh].primitives[0].attributes.POSITION].min[0] > J6.accessors[J6.meshes[N6("Row").mesh].primitives[0].attributes.POSITION].min[0] && J6.materials[J6.meshes[rc[1].mesh].primitives[0].material].pbrMetallicRoughness.baseColorFactor[3] === 0.6, "(9) Repeater: 2 copies to the right, fainter");
  const cam6 = J6.nodes.find((n) => n.camera !== undefined);
  ok(cam6.extras.mbShutter === 180 && N6("Ghost").extras?.toonerMB === true && !N6("Row").extras?.toonerMB, "(9) motion blur: Blender's own, for the motion blur layer");
  ok(errors.length === 0, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
  await b.close();
  console.log(fails ? `${fails} FAILED` : "all ok"); process.exit(fails ? 1 : 0);
})();
