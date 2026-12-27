// V6 FFD proof 2 (the owner's own art): ART=dir with dino.svg, jelly.svg, character.svg; OUT=dir -> frames + ffd-proof2.mp4
// (A) OLD cage (A5 Lattice, Bezier) vs NEW FFD on the dinosaur: look forward, bend down to eat, belly squash + tail lift
// (A2) rows x columns (3 x 3 / 8 x 8 / 16 x 16, the same poke) and Softness (0 / 0.5 / 1, the same zig-zag) on the jelly
// (B) library clips on the jelly and the dinosaur; (C) library clips on the character drawing
const { chromium } = require("playwright"), fs = require("fs"), path = require("path"), { execSync } = require("child_process");
const OUT = process.env.OUT || "ffd-proof2", ART = process.env.ART, URL = process.env.URL || "http://localhost:5200/", ONLY = process.env.ONLY || "AXBC";
fs.mkdirSync(OUT, { recursive: true });
const SVG = Object.fromEntries(["dino", "jelly", "character"].map((k) => [k, fs.readFileSync(path.join(ART, k + ".svg"), "utf8")]));

(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1920, height: 1080 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(() => { try { localStorage.setItem("t2.charMode", "object"); } catch {} });
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 30000 });
  await p.addStyleTag({ content: ".tool-badge, .t2-msg, .toast { display: none !important }" });
  const S = (f, a) => p.evaluate(f, a);
  // objects: [{ id, art, x, y (feet), h (height) }] -> each a group of the drawing's shapes, origin at its bottom centre
  const build = (objs, frames) => S(([objs, frames, SVG]) => {
    const T = window.__t2, st = T.useApp.getState(), nodes = {}, root = [];
    for (const o of objs) {
      const { parts, box } = T.ffd.svgDoc(SVG[o.art]), sc = o.h / (box.y1 - box.y0);
      const kids = parts.map((q, i) => { const id = o.id + "_" + i; nodes[id] = { id, kind: "shape", name: q.name || id, parent: o.id, visible: true, locked: false, opacity: q.opacity ?? 1, depth: 1, t: { x: -(box.x0 + box.x1) / 2, y: -box.y1, rot: 0, sx: 1, sy: 1 }, geom: { type: "path", d: q.d, ...(q.evenodd ? { evenodd: true } : {}) }, fill: q.fill, stroke: q.stroke, ...(q.blend ? { blend: q.blend } : {}) }; return id; });
      nodes[o.id] = { id: o.id, kind: "group", name: o.name || o.id, parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: o.x, y: o.y, rot: 0, sx: sc, sy: sc }, children: kids }; root.push(o.id);
    }
    st.loadDoc({ ...st.doc, scene: { ...st.doc.scene, frame: { w: 1920, h: 1080, bg: "#f3efe6" }, nodes, root, lights: [], autoLights: false, mods: [], sun: undefined, mapLight: undefined, anim: { fps: 24, frames, tracks: {} } } });
  }, [objs, frames, SVG]);
  const view = () => S(() => { const s = window.__t2.useApp.getState(), r = document.querySelector(".t2-gl").getBoundingClientRect(); s.select([]); s.setView({ cx: 960, cy: 540, zoom: Math.min(r.width / 1920, r.height / 1080) * 0.98 }); });
  const clearOv = () => S(() => document.querySelectorAll(".ffdproof-lab, .ffdproof-lat").forEach((e) => e.remove()));
  const labels = (L) => S((L) => { document.querySelectorAll(".ffdproof-lab").forEach((e) => e.remove()); for (const l of L) { const [x, y] = window.__t2.worldToClient(l.x, l.y), d = document.createElement("div"); d.className = "ffdproof-lab"; d.textContent = l.t; d.style.cssText = `position:fixed;left:${x}px;top:${y}px;transform:translateX(-50%);font:600 ${l.big ? 20 : 15}px system-ui;color:${l.c || "#222"};background:#ffffffd8;padding:3px 10px;border-radius:8px;z-index:99;pointer-events:none;white-space:nowrap`; document.body.appendChild(d); } }, L);
  // the lattice of an FFD layer (or the old Lattice modifier) over the canvas: its stored / target box, the point moves now
  const lattice = (L) => S((L) => { document.querySelectorAll(".ffdproof-lat").forEach((e) => e.remove()); const T = window.__t2, sc0 = T.useApp.getState().doc.scene, ns = "http://www.w3.org/2000/svg", sv = document.createElementNS(ns, "svg");
    sv.setAttribute("class", "ffdproof-lat"); sv.style.cssText = "position:fixed;left:0;top:0;width:100vw;height:100vh;z-index:98;pointer-events:none";
    for (const l of L) { const g = sc0.nodes[l.id], bx = l.box, P = [];
      for (let j = 0; j < l.ny; j++) for (let i = 0; i < l.nx; i++) { const k = (j * l.nx + i) * 2, u = i / (l.nx - 1) + (l.pts[k] || 0), v = j / (l.ny - 1) + (l.pts[k + 1] || 0); P.push(T.worldToClient(g.t.x + (bx[0] + u * (bx[2] - bx[0])) * g.t.sx, g.t.y + (bx[1] + v * (bx[3] - bx[1])) * g.t.sy)); }
      let d = ""; for (let j = 0; j < l.ny; j++) d += "M" + P.slice(j * l.nx, j * l.nx + l.nx).map((q) => q.join(" ")).join(" L"); for (let i = 0; i < l.nx; i++) d += "M" + P.filter((_, k) => k % l.nx === i).map((q) => q.join(" ")).join(" L");
      const pa = document.createElementNS(ns, "path"); pa.setAttribute("d", d); pa.setAttribute("fill", "none"); pa.setAttribute("stroke", "#3d7fe0"); pa.setAttribute("stroke-width", l.nx * l.ny > 100 ? "0.7" : "1.2"); pa.setAttribute("opacity", l.nx * l.ny > 40 ? "0.5" : "0.85"); sv.appendChild(pa);
      const r = l.nx * l.ny > 100 ? 1.6 : l.nx * l.ny > 40 ? 2.6 : 4; for (const q of P) { const c = document.createElementNS(ns, "rect"); c.setAttribute("x", q[0] - r); c.setAttribute("y", q[1] - r); c.setAttribute("width", 2 * r); c.setAttribute("height", 2 * r); c.setAttribute("fill", "#fff"); c.setAttribute("stroke", "#3d7fe0"); sv.appendChild(c); } }
    document.body.appendChild(sv); }, L);
  const box = await p.locator(".t2-gl").boundingBox(); let n = 0;
  const snap = async () => p.screenshot({ path: path.join(OUT, `f${String(n++).padStart(4, "0")}.png`), clip: box });
  const shot = async (f) => { await S((f) => window.__t2.useApp.getState().setFrame(f), f); await S(() => window.__t2.idle()); await p.waitForTimeout(30); await snap(); };
  const title = async (t, frames = 36) => { await S((t) => { const d = document.createElement("div"), r = document.querySelector(".t2-gl").getBoundingClientRect(); d.className = "ffdproof-title"; d.textContent = t; d.style.cssText = `position:fixed;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;box-sizing:border-box;display:flex;align-items:center;justify-content:center;font:700 34px system-ui;color:#fff;background:#1b1c21;z-index:100;text-align:center;padding:60px;white-space:pre-line;line-height:1.5`; document.body.appendChild(d); }, t); for (let i = 0; i < frames; i++) await snap(); await S(() => document.querySelectorAll(".ffdproof-title").forEach((e) => e.remove())); };
  const sm = (u) => 0.5 - 0.5 * Math.cos(Math.PI * u), interp = (K, f) => { let i = 0; while (i < K.length - 2 && K[i + 1][0] <= f) i++; const [fa, A] = K[i], [fb, B] = K[i + 1], u = sm(Math.max(0, Math.min(1, (f - fa) / (fb - fa)))); return A.map((v, k) => v + (B[k] - v) * u); };
  const boxOf = (id) => S((id) => { const m = window.__t2.useApp.getState().doc.scene.mods.find((q) => q.type === "ffd" && q.targets[0] === id); return m ? String(m.p.box).split(",").map(Number) : null; }, id);

  if (ONLY.includes("A")) {
    await build([], 10); await view(); await title("Tooner 2 · V6 FFD - proof 2 with your art\nOLD cage vs NEW FFD on your dinosaur (6 x 6 lattice, the same moves)");
    await build([{ id: "dA", art: "dino", x: 520, y: 1000, h: 820 }, { id: "dB", art: "dino", x: 1400, y: 1000, h: 820 }], 80);
    const nx = 6, ny = 6, W = 403.53, H = 537.75;      // moves in the drawing's units (its viewBox), then / its size = box units
    const pose = (o) => { const out = []; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const x = (i / (nx - 1)) * W, y = (j / (ny - 1)) * H; let dx = 0, dy = 0;
      const head = i >= 4 && j <= 1 ? 1 : (i === 3 && j <= 1) || (i >= 4 && j === 2) ? 0.45 : 0;
      dx += 50 * (o.look || 0) * head; dy += 18 * (o.look || 0) * head;
      if (o.eat) { const neck = j <= 1 && i >= 3 ? 1 : j === 2 && i >= 3 ? 0.5 : j === 3 && i >= 3 ? 0.15 : 0; if (neck) { const px = 0.66 * W, py = 0.5 * H, a = (o.eat * Math.PI / 180) * neck, X = x + dx - px, Y = y + dy - py; dx = px + X * Math.cos(a) - Y * Math.sin(a) - x; dy = py + X * Math.sin(a) + Y * Math.cos(a) - y; } }
      if (o.belly && j === 4 && i >= 1 && i <= 3) { dy += o.belly; dx += (i - 2) * o.belly * 0.5; }
      if (o.belly && j === 3 && i >= 1 && i <= 3) dy += o.belly * 0.55;
      if (o.tail && i === 0 && j >= 3) dy -= o.tail * (j === 3 ? 0.6 : 1), dx -= o.tail * 0.3;
      out.push(dx / W, dy / H); } return out; };
    const K = [[0, pose({})], [16, pose({ look: 1 })], [34, pose({ eat: 34 })], [54, pose({ belly: 28, tail: 45 })], [72, pose({})], [80, pose({})]];
    await S(([K]) => { const T = window.__t2, st = T.useApp.getState(); let s = st.doc.scene; s = T.ffd.addFfdLayer(s, "dB", "My edit", { nx: 6, ny: 6, keys: JSON.stringify(K.map(([f, pts]) => ({ f, pts, c: "smooth" }))) }).scene;
      s = { ...s, mods: [...s.mods, { id: "latA", type: "lattice", name: "Lattice", on: true, targets: ["dA"], p: { nx: 6, ny: 6, pts: "", amount: 1 } }] }; st.setScene(s, "proof"); }, [K]);
    await view(); const bxB = await boxOf("dB");
    await labels([{ x: 520, y: 70, t: "OLD cage (Bezier lattice)", c: "#a02020", big: 1 }, { x: 1400, y: 70, t: "NEW FFD: the art sticks to its points", c: "#106030", big: 1 }]);
    for (let f = 0; f <= 80; f++) {
      const pts = interp(K, f), lat = []; for (let k = 0; k < pts.length; k += 2) lat.push([pts[k], pts[k + 1]]);
      await S((lat) => { const st = window.__t2.useApp.getState(), s = st.doc.scene; st.preview({ ...s, mods: s.mods.map((m) => (m.id === "latA" ? { ...m, p: { ...m.p, pts: JSON.stringify(lat) } } : m)) }); }, lat);
      await lattice([{ id: "dA", box: bxB, nx, ny, pts }, { id: "dB", box: bxB, nx, ny, pts }]);
      await shot(f); if (f === 16 || f === 34 || f === 54) for (let h = 0; h < 14; h++) await snap();
    }
    await clearOv();
  }
  if (ONLY.includes("X")) {
    await title("As many rows and columns as you want + smoothing options\n(your jelly: the same poke on 3 x 3, 8 x 8 and 16 x 16; Softness 0 / 0.5 / 1 on the same zig-zag)");
    const objs = [0, 1, 2].map((i) => ({ id: "g" + i, art: "jelly", x: 330 + i * 630, y: 470, h: 300 })).concat([0, 1, 2].map((i) => ({ id: "s" + i, art: "jelly", x: 330 + i * 630, y: 1010, h: 300 })));
    await build(objs, 60);
    const grids = [3, 8, 16], softs = [0, 0.5, 1];
    // poke: the point nearest (0.3, 0.55) pulled up-left (box units); zig-zag: the top row of an 8 x 8 alternately up / down
    const poke = (N, k) => { const out = new Array(N * N * 2).fill(0), i = Math.round(0.3 * (N - 1)), j = Math.round(0.55 * (N - 1)); out[(j * N + i) * 2] = -0.3 * k; out[(j * N + i) * 2 + 1] = -0.22 * k; return out; };
    const zig = (k) => { const N = 8, out = new Array(N * N * 2).fill(0); for (let i = 0; i < N; i++) { out[i * 2 + 1] = (i % 2 ? 0.2 : -0.2) * k; out[(N + i) * 2 + 1] = (i % 2 ? 0.1 : -0.1) * k; } return out; };
    await S(([grids, softs, P, Z]) => { const T = window.__t2, st = T.useApp.getState(); let s = st.doc.scene;
      grids.forEach((N, i) => { s = T.ffd.addFfdLayer(s, "g" + i, N + " x " + N, { nx: N, ny: N, detail: 2, keys: JSON.stringify([{ f: 0, pts: new Array(N * N * 2).fill(0), c: "smooth" }, { f: 20, pts: P[i], c: "smooth" }, { f: 44, pts: P[i], c: "smooth" }, { f: 60, pts: new Array(N * N * 2).fill(0) }]) }).scene; });
      softs.forEach((so, i) => { s = T.ffd.addFfdLayer(s, "s" + i, "soft " + so, { nx: 8, ny: 8, soft: so, detail: 2, keys: JSON.stringify([{ f: 0, pts: new Array(128).fill(0), c: "smooth" }, { f: 20, pts: Z, c: "smooth" }, { f: 44, pts: Z, c: "smooth" }, { f: 60, pts: new Array(128).fill(0) }]) }).scene; });
      st.setScene(s, "grids"); }, [grids, softs, grids.map((N) => poke(N, 1)), zig(1)]);
    await view();
    const bx = {}; for (const o of objs) bx[o.id] = await boxOf(o.id);
    await labels([...grids.map((N, i) => ({ x: objs[i].x, y: 110, t: `${N} x ${N} lattice` })), ...softs.map((so, i) => ({ x: objs[3 + i].x, y: 650, t: `8 x 8 · Softness ${so}${so === 0 ? " (exact)" : so === 1 ? " (extra smooth)" : ""}` }))]);
    const sm2 = (f) => (f <= 20 ? sm(f / 20) : f <= 44 ? 1 : sm(1 - (f - 44) / 16));
    for (let f = 0; f <= 60; f++) {
      const k = sm2(f); await lattice([...grids.map((N, i) => ({ id: "g" + i, box: bx["g" + i], nx: N, ny: N, pts: poke(N, k) })), ...softs.map((_, i) => ({ id: "s" + i, box: bx["s" + i], nx: 8, ny: 8, pts: zig(k) }))]);
      await shot(f); if (f === 20) for (let h = 0; h < 20; h++) await snap();
    }
    await clearOv();
  }
  if (ONLY.includes("B")) {
    await title("Library clips (our own versions) on your jelly and dinosaur");
    const sets = [[["plopDown", "jelly"], ["pumpUp", "jelly"], ["hop1S", "dino"], ["jiggleLR", "jelly"], ["bendReboundL", "dino"], ["melt", "jelly"], ["stretchTop", "dino"]],
      [["snore", "jelly"], ["hitL", "dino"], ["flapSlow", "jelly"], ["slipFall", "dino"], ["breathe", "jelly"], ["vortex", "jelly"], ["jellyfish", "dino"]]];
    for (const set of sets) {
      const objs = set.map(([c, a], i) => ({ id: "o" + i, art: a, x: i < 4 ? 250 + i * 473 : 487 + (i - 4) * 473, y: i < 4 ? 470 : 1010, h: a === "dino" ? 330 : 230 }));
      await build(objs, 96);
      const names = await S(([set]) => { const T = window.__t2, st = T.useApp.getState(); let s = st.doc.scene; const out = [];
        set.forEach(([c], i) => { const r = T.ffd.applyClip(s, "o" + i, c, 12, { loops: 2 }); if (r) { s = r.scene; out.push(s.mods.find((m) => m.id === r.id).name); } });
        s = { ...s, anim: { ...s.anim, frames: 96 } }; st.setScene(s, "clips"); return out; }, [set]);
      await view(); await labels(objs.map((o, i) => ({ x: o.x, y: o.y + 18, t: names[i] })));
      for (let f = 0; f <= 96; f++) await shot(f);
    }
    await clearOv();
  }
  if (ONLY.includes("C")) {
    await title("Your character (as a drawing - rigging comes with the character plan) with library clips");
    const clips = ["jiggleLR", "hop1S", "bendReboundL", "snore"], objs = clips.map((c, i) => ({ id: "c" + i, art: "character", x: 270 + i * 460, y: 1000, h: 700 }));
    await build(objs, 96);
    const names = await S(([clips]) => { const T = window.__t2, st = T.useApp.getState(); let s = st.doc.scene; const out = [];
      clips.forEach((c, i) => { const r = T.ffd.applyClip(s, "c" + i, c, 8, { loops: 3 }); if (r) { s = r.scene; out.push(s.mods.find((m) => m.id === r.id).name); } });
      s = { ...s, anim: { ...s.anim, frames: 96 } }; st.setScene(s, "char clips"); return out; }, [clips]);
    await view(); await labels(objs.map((o, i) => ({ x: o.x, y: 110, t: names[i], big: 1 })));
    for (let f = 0; f <= 96; f++) await shot(f);
    await clearOv();
  }
  console.log("frames", n, errs.length ? "ERRORS " + errs.slice(0, 3).join(" | ") : "no page errors");
  await b.close();
  try { execSync(`ffmpeg -v error -y -framerate 24 -i ${OUT}/f%04d.png -c:v libx264 -pix_fmt yuv420p -vf "scale=trunc(iw/2)*2:trunc(ih/2)*2" ${OUT}/ffd-proof2.mp4`); console.log("video", OUT + "/ffd-proof2.mp4"); } catch (e) { console.log("ffmpeg failed", String(e).slice(0, 200)); }
})();
