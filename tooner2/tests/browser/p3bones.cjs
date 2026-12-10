// P3 step 1 (approved mockup p3_mock; owner: "yes build P3"; "don't give me a workflow where I click hundreds of times, keep pressing Esc,
// keep looking for tools"): drop a file = a ready character; bones without Esc.
//  - a PNG dropped on the canvas in Animate: placed where dropped, the Bone Editor + Layer Manager open, Add Bone already on (CTA), layer "Root"
//  - click joints = a chain; right-click ends it and Add Bone STAYS on; a joint under the pointer = a branch from it; right-click again = off
//  - 3 = Transform Bone; Alt + drag = Transform Bone for that drag; Space + drag a bone = try it live (back as it was on release)
//  - right-click a bone = its menu at the pointer; a small toolbar over the selected bone
//  - an SVG dropped = a bone character (one layer per group, each first bone named after its layer)
const { chromium } = require("playwright"), fs = require("fs"), path = require("path");
const OUT = process.env.OUT || "p3bones-out", URL = process.env.URL || "http://localhost:5200/";
fs.mkdirSync(OUT, { recursive: true });
let fails = 0; const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 1000 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  const S = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms), shot = async (n) => { await S(() => window.__t2.idle()); await wait(60); await p.screenshot({ path: path.join(OUT, n + ".png") }); };
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 30000 });
  await p.click('button[data-mode="animate"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady && window.__t2.useApp.getState().mode === "animate");
  await S(() => { const st = window.__t2.useApp.getState(); st.loadDoc({ ...st.doc, scene: { ...st.doc.scene, frame: { w: 1920, h: 1080, bg: "#24304a" }, nodes: {}, root: [], mods: [], anim: { fps: 24, frames: 48, tracks: {} } } }); const rc = document.querySelector(".t2-gl").getBoundingClientRect(); window.__t2.useApp.getState().setView({ cx: 960, cy: 540, zoom: Math.min(rc.width / 1920, rc.height / 1080) * 0.98 }); });
  // ---- drop a PNG (a stick figure 300 x 500) on the canvas ----
  const vb = await p.locator(".t2-viewport").boundingBox(), dropAt = [vb.x + vb.width / 2, vb.y + vb.height / 2];
  await S(async ([x, y]) => {
    const cv = document.createElement("canvas"); cv.width = 300; cv.height = 500; const g = cv.getContext("2d");
    g.fillStyle = "#c98a4a"; g.fillRect(120, 140, 60, 180); g.beginPath(); g.arc(150, 90, 50, 0, 7); g.fill(); g.fillRect(40, 160, 80, 22); g.fillRect(180, 160, 80, 22); g.fillRect(120, 320, 24, 160); g.fillRect(156, 320, 24, 160);
    const blob = await new Promise((r) => cv.toBlob(r, "image/png")), file = new File([blob], "Stick.png", { type: "image/png" }), dt = new DataTransfer(); dt.items.add(file);
    const el = document.querySelector(".t2-viewport"); el.dispatchEvent(new DragEvent("dragover", { dataTransfer: dt, clientX: x, clientY: y, bubbles: true, cancelable: true })); el.dispatchEvent(new DragEvent("drop", { dataTransfer: dt, clientX: x, clientY: y, bubbles: true, cancelable: true }));
  }, dropAt);
  await p.waitForFunction(() => Object.keys(window.__t2.useApp.getState().doc.scene.nodes).length === 1, null, { timeout: 8000 }); await wait(200);
  const pic = await S(() => Object.keys(window.__t2.useApp.getState().doc.scene.nodes)[0]);
  const st0 = await S(([x, y]) => { const T = window.__t2, s = T.useApp.getState(), n = s.doc.scene.nodes[s.selection[0]], c = T.worldToClient(n.t.x, n.t.y); return { tool: s.tool, sel: s.selection, at: [Math.round(c[0] - x), Math.round(c[1] - y)] }; }, dropAt);
  const BE = () => S(() => import("/src/ui/boneEditor.tsx").then((M) => { const b = M.useBoneEd.getState(); return { sel: b.sel, mode: b.mode, preview: b.preview }; }));
  ok(st0.tool === "fbones" && st0.sel[0] === pic && Math.abs(st0.at[0]) < 3 && Math.abs(st0.at[1]) < 3, `PNG dropped on the canvas: placed where it was dropped (${st0.at}), selected, the Bone Editor is the tool`);
  ok(await p.locator('.ew-win[data-editor="fbones"]').count() === 1 && await p.locator('.ew-win[data-editor="lmgr"]').count() === 1 && (await BE()).mode === "add", "the Bone Editor and the Layer Manager open (floating), Add Bone is already on (CTA)");
  ok((await p.locator(".lm-row.layer .lm-name").first().textContent()) === "Root", "the Layer Manager shows the picture's layer as Root (CTA)");
  // picture point (pixels of the 300 x 500 picture) -> client
  const pc = (px, py) => S(([id, px, py]) => { const T = window.__t2, s = T.useApp.getState().doc.scene, n = s.nodes[id], m = T.worldAff(s, n), x = -n.geom.w / 2 + px * n.geom.w / 300, y = -n.geom.h / 2 + py * n.geom.h / 500; return T.worldToClient(m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]); }, [pic, px, py]);
  const mod = () => S((id) => { const m = (window.__t2.useApp.getState().doc.scene.mods || []).find((q) => q.type === "bones" && q.targets[0] === id); return m ? { p: m.p, bones: JSON.parse(m.p.bones || "[]") } : { p: {}, bones: [] }; }, pic);
  const click = async (px, py, o) => { const c = await pc(px, py); await p.mouse.click(c[0], c[1], o); await wait(50); };
  await shot("1-dropped-addbone-on");
  // ---- the spine: hip, chest, neck, head - then right-click: Add Bone stays on ----
  for (const [x, y] of [[150, 320], [150, 160], [150, 135], [150, 50]]) await click(x, y);
  let m = await mod(); ok(m.bones.length === 3 && m.bones.map((q) => q.n).join(",") === "Bone_1,Bone_2,Bone_3", `click 4 joints = a chain of 3 bones (${m.bones.map((q) => q.n)})`);
  await click(150, 470, { button: "right" }); ok((await BE()).mode === "add", "right-click ends the chain - Add Bone stays on (no re-clicking the tool)");
  // a branch from the chest joint (a bone's tip): hover = green, click = start there; shoulder, elbow
  const chest = await pc(150, 160); await p.mouse.move(chest[0], chest[1]); await wait(60); await shot("2-green-joint");
  await p.mouse.click(chest[0], chest[1]); await wait(40); await click(120, 170); await click(45, 170);
  m = await mod(); const b1 = m.bones.find((q) => q.n === "Bone_1"), arm = m.bones.filter((q) => q.n === "Bone_4" || q.n === "Bone_5");
  ok(arm.length === 2 && arm.find((q) => q.n === "Bone_4").par === b1.id, `clicking the chest joint starts a branch from it: Bone_4 hangs from Bone_1 (${arm.map((q) => q.n + "<" + (m.bones.find((z) => z.id === q.par) || {}).n)})`);
  await click(150, 470, { button: "right" }); await click(150, 470, { button: "right" });
  ok((await BE()).mode === "edit", "right-click again = Add Bone off");
  // ---- 3 = Transform Bone; Alt + drag = Transform Bone for that drag ----
  await p.keyboard.press("3"); ok((await BE()).mode === "xform", "3 = Transform Bone (CTA's shortcut)"); await p.keyboard.press("3"); ok((await BE()).mode === "edit", "3 again = off");
  const b5 = (await mod()).bones.find((q) => q.n === "Bone_5"), art0 = JSON.stringify((await S(() => window.__t2.useApp.getState().doc.scene.nodes)));
  const e1 = await pc(45, 170); await p.keyboard.down("Alt"); await p.mouse.move(e1[0], e1[1]); await p.mouse.down(); await p.mouse.move(e1[0] - 10, e1[1] - 30, { steps: 5 }); await p.mouse.up(); await p.keyboard.up("Alt"); await wait(40);
  const b5b = (await mod()).bones.find((q) => q.n === "Bone_5");
  ok(Math.hypot(b5b.t[0] - b5.t[0], b5b.t[1] - b5.t[1]) > 5 && JSON.stringify((await S(() => window.__t2.useApp.getState().doc.scene.nodes))) === art0 && (await BE()).mode === "edit", "Alt + drag the hand joint = Transform Bone (the bone turns, the art does not move, the mode stays Edit)");
  // ---- Space + drag a bone = try it live; let go = back ----
  const mid = await pc(135, 165); let during = 0;      // the middle of the upper arm (Bone_4)
  await p.keyboard.down("Space"); await p.mouse.move(mid[0], mid[1]); await p.mouse.down(); await p.mouse.move(mid[0], mid[1] + 60, { steps: 6 });
  during = await S((id) => { const m = window.__t2.useApp.getState().doc.scene.mods.find((q) => q.targets[0] === id); return Object.entries(m.p).filter(([k, v]) => /^r_/.test(k) && Math.abs(Number(v)) > 1).length; }, pic);
  await shot("3-space-drag-try"); await p.mouse.up(); await p.keyboard.up("Space"); await wait(60);
  const after = await S((id) => { const m = window.__t2.useApp.getState().doc.scene.mods.find((q) => q.targets[0] === id); return Object.entries(m.p).filter(([k, v]) => /^r_/.test(k) && Math.abs(Number(v)) > 1e-6).length; }, pic);
  ok(during > 0 && after === 0 && !(await BE()).preview && (await BE()).mode === "edit", `Space + drag a bone: it turns live (${during} bone turned), let go = back as it was, Preview off`);
  // ---- right-click a bone = its menu; the toolbar over the selected bone ----
  const nb0 = (await mod()).bones.length, spine = await pc(150, 240); await p.mouse.click(spine[0], spine[1], { button: "right" }); await wait(80);
  ok(await p.locator("[data-bonemenu]").count() === 1 && (await BE()).sel === b1.id && await p.locator('[data-bm="mirror"]').count() === 1, "right-click a bone (nothing being drawn): its menu at the pointer, the bone selected");
  await shot("4-bone-menu");
  await p.keyboard.press("Escape"); await wait(40); ok(await p.locator("[data-bonemenu]").count() === 0, "Esc / a click elsewhere closes the menu");
  ok(await p.locator('[data-bonebar] button[data-ba="insert"]').count() === 1, "a small toolbar sits over the selected bone");
  await shot("5-bone-bar");
  await p.click('[data-bonebar] button[data-ba="insert"]'); await wait(60); ok((await mod()).bones.length === nb0 + 1, "the toolbar's Insert cuts the bone in two");
  await p.mouse.click(spine[0], spine[1] + 20, { button: "right" }); await wait(60); await p.click('[data-bm="mirror"]'); await wait(60);
  ok((await mod()).bones.length > nb0 + 1, "the menu's Mirror copies the bone + its children");
  // ---- an SVG dropped = a bone character at once ----
  await S(async ([x, y]) => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 300"><g id="Layer_1"><g id="Body"><rect x="70" y="80" width="60" height="120" fill="#888"/><rect x="72" y="120" width="56" height="5" fill="#aaa"/></g><g id="Head"><circle cx="100" cy="50" r="30" fill="#fc9"/><circle cx="110" cy="45" r="5" fill="#222"/></g></g></svg>`;
    const dt = new DataTransfer(); dt.items.add(new File([svg], "Doll.svg", { type: "image/svg+xml" })); document.querySelector(".t2-viewport").dispatchEvent(new DragEvent("drop", { dataTransfer: dt, clientX: x + 300, clientY: y, bubbles: true, cancelable: true }));
  }, dropAt);
  await p.waitForFunction(() => window.__t2.useApp.getState().doc.scene.root.length === 2, null, { timeout: 8000 }); await wait(150);
  const doll = await S(() => { const s = window.__t2.useApp.getState().doc.scene, g = s.root[1], m = s.mods.find((q) => q.targets[0] === g); return { bchar: !!s.nodes[g].extra?.bchar, names: m ? JSON.parse(m.p.bones).map((b) => b.n) : [], sel: window.__t2.useApp.getState().selection[0] === g }; });
  ok(doll.bchar && doll.names.join(",") === "Body,Head" && doll.sel, `an SVG dropped in Animate = a bone character at once: one layer per group, each first bone named after it (${doll.names})`);
  await shot("6-svg-dropped");
  console.log(errs.length ? "page errors:\n" + errs.join("\n") : "no page errors"); if (errs.length) fails++;
  await b.close(); console.log(fails ? `${fails} FAILED` : "all ok"); process.exit(fails ? 1 : 0);
})();
