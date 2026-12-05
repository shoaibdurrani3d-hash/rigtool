// Phase C2 in the app: select a bone with the Bones tool (real click), "Toward front" sends the arm behind / in front of the body, "Own view
// turn" turns the head over the shoulder, "+ Shape" adds a shape set and the Shape slider morphs it. SHOTS=dir writes screenshots.
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/";
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch(), p = await (await b.newContext({ viewport: { width: 1600, height: 1000 } })).newPage();
  const errors = []; p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await p.addInitScript(() => { try { localStorage.setItem("t2.charTab", "all"); } catch {} }); await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const S = (f, a) => p.evaluate(f, a), w2c = (x, y) => S(([a, c]) => window.__t2.worldToClient(a, c), [x, y]);
  await p.keyboard.press("Escape");
  await S(() => { const s = window.__t2.useApp.getState(); s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, nodes: {}, root: [], lights: [], mods: undefined, sun: undefined, anim: undefined } }); });
  await p.click('button[data-mode="character"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady); await p.waitForSelector(".char-new");
  await p.click(".char-new").then(() => p.click(".ced-stick")).then(() => p.click(".ced-done")); await p.waitForTimeout(300);
  const st = () => S(() => { const sc = window.__t2.useApp.getState().doc.scene, ch = Object.values(sc.nodes).find((n) => n.extra && n.extra.rig), by = (nm) => Object.values(sc.nodes).find((n) => n.name === nm);
    return { id: ch.id, ct: ch.t, rig: ch.extra.rig, kids: ch.children.map((c) => sc.nodes[c].name), face: by("Face").geom, torso: by("Torso").id, torsoGeom: by("Torso").geom }; });
  const shot = async (name) => { if (!process.env.SHOTS) return; const s = await st(), [x0, y0] = await w2c(s.ct.x - 140, s.ct.y - 330), [x1, y1] = await w2c(s.ct.x + 140, s.ct.y + 20); require("fs").mkdirSync(process.env.SHOTS, { recursive: true }); await p.screenshot({ path: `${process.env.SHOTS}/${name}.png`, clip: { x: x0, y: y0, width: x1 - x0, height: y1 - y0 } }); };
  let s = await st(); const ua = s.rig.bones.find((q) => q.id === "uaR").rest[0], mid = [s.ct.x + ua.x + Math.cos(ua.ang * Math.PI / 180) * ua.len * 0.5, s.ct.y + ua.y + Math.sin(ua.ang * Math.PI / 180) * ua.len * 0.5];
  const [cx, cy] = await w2c(mid[0], mid[1]); await p.mouse.click(cx, cy); await p.waitForTimeout(150);
  ok((await p.locator(".char-bone-name").textContent()) === "Upper arm R", "(1) a real click on the bone selects it");
  // Toward front: -1 (swung back) -> behind the body
  await p.locator(".char-bone-z").scrollIntoViewIfNeeded(); let bb = await p.locator(".char-bone-z").boundingBox(); await p.mouse.click(bb.x + 3, bb.y + bb.height / 2); await p.waitForTimeout(150); s = await st();
  const i = (nm) => s.kids.indexOf(nm);
  ok(s.rig.z.uaR < -0.8 && i("Upper arm R") < i("Torso") && i("Hand R") < i("Torso"), `(2) swung back (z ${s.rig.z.uaR}): arm + hand behind the body`); await shot("arm-back");
  await p.locator(".char-bone-z").scrollIntoViewIfNeeded(); bb = await p.locator(".char-bone-z").boundingBox(); await p.mouse.click(bb.x + bb.width - 3, bb.y + bb.height / 2); await p.waitForTimeout(150); s = await st();
  ok(s.rig.z.uaR > 0.8 && i("Hand R") > i("Torso"), "(2) swung forward: in front of the body"); await shot("arm-front");
  // head over the shoulder
  const hd = s.rig.bones.find((q) => q.id === "head").rest[0], hm = [s.ct.x + hd.x, s.ct.y + hd.y - hd.len * 0.5]; const [hx, hy] = await w2c(hm[0], hm[1]);
  await p.mouse.click(hx, hy); await p.waitForTimeout(150);
  const nm = await p.locator(".char-bone-name").textContent(); const face0 = s.face;
  await p.locator(".char-bone-vo").focus(); for (let k = 0; k < 90; k++) await p.keyboard.press("ArrowRight"); await p.waitForTimeout(150); s = await st();
  ok(nm === "Head" && Math.abs(s.rig.vo.head - 90) < 8 && JSON.stringify(s.face) !== JSON.stringify(face0), `(3) head selected, own view turn ${Math.round(s.rig.vo.head)}°: the face is redrawn for that view`); await shot("head-turn");
  // shape sets on the torso
  await S((id) => window.__t2.useApp.getState().select([id]), s.torso); await p.waitForTimeout(150);
  await p.click(".char-add-set"); await p.waitForTimeout(150);
  ok(await p.locator(".char-shape").isVisible() && (await p.locator(".char-set").count()) === 2, "(4) + Shape: a second shape set, the Shape slider shows");
  ok(errors.length === 0, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
  await b.close(); console.log(fails ? `${fails} FAILED` : "all ok"); process.exit(fails ? 1 : 0);
})();
