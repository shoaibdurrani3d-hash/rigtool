// P6 (CTA plan: Motion Key Editor - bone tree, IK Constraints, Lock Selected Bone, Reset / Reset All - and layer order keys;
// mockup tests/browser/mockups-p6-motionkey.html)
//  - the Pose bones tool's window is the Motion Key Editor: the tree selects bones, typed values key at the playhead
//  - 🔒 Lock a foot, Move the hip: the foot stays, thigh + shin follow by IK (without the lock the foot goes along)
//  - IK Constraints: Chain 2 leaves the bones above alone; Stretch to reach lengthens the chain; Keep bend direction never flips a knee
//  - Reset / Reset All / ◆ Key all
//  - Layer tab: moving a layer = a layer order key (frame 0 keeps the order before); the order follows the playhead; chips; timeline row
const { chromium } = require("playwright"), fs = require("fs"), path = require("path");
const OUT = process.env.OUT || "p6motion-out", URL = process.env.URL || "http://localhost:5200/";
fs.mkdirSync(OUT, { recursive: true });
let fails = 0; const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 1000 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  const S = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms), shot = async (n) => { await S(() => window.__t2.idle()); await wait(80); await p.screenshot({ path: path.join(OUT, n + ".png") }); };
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 30000 });
  await p.click('button[data-mode="animate"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady && window.__t2.useApp.getState().mode === "animate");
  // a leg (hip -> thigh -> shin -> foot) and a bone character "Kid" with two layers (Arm behind, Hand in front)
  await S(async () => {
    const st = window.__t2.useApp.getState(), M = await import("/src/core/mods.ts");
    const shape = (id, name, parent, x, y, w, h, color) => ({ id, name, kind: "shape", parent, visible: true, locked: false, opacity: 1, depth: 1, t: { x, y, rot: 0, sx: 1, sy: 1 }, geom: { type: "rect", w, h }, fill: { type: "solid", color }, stroke: null });
    const group = (id, name, parent, children, t, extra) => ({ id, name, kind: "group", parent, visible: true, locked: false, opacity: 1, depth: 1, t: t || { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, children, ...(extra ? { extra } : {}) });
    const nodes = { leg: shape("leg", "Leg", null, 600, 500, 70, 300, "#6c7486"),
      kid: group("kid", "Kid", null, ["arm", "hand"], { x: 1200, y: 500, rot: 0, sx: 1, sy: 1 }, { bchar: true }), arm: group("arm", "Arm", "kid", ["armS"]), hand: group("hand", "Hand", "kid", ["handS"]), armS: shape("armS", "armS", "arm", 60, 0, 200, 60, "#d8352a"), handS: shape("handS", "handS", "hand", 150, 0, 110, 90, "#e9c39b") };
    const lb = [["hip", "Hip", null, [0, -140], [0, -60]], ["thigh", "Thigh", "hip", [0, -60], [0, 20]], ["shin", "Shin", "thigh", [0, 20], [0, 100]], ["foot", "Foot", "shin", [0, 100], [40, 100]]].map(([id, n, par, h, t]) => ({ id, n, par, h, t }));
    const m1 = M.newMod("bones", ["leg"]); m1.id = "lm"; m1.p = { ...m1.p, bones: JSON.stringify(lb), pins: "[]" };
    const m2 = M.newMod("bones", ["kid"]); m2.id = "km"; m2.p = { ...m2.p, bones: JSON.stringify([{ id: "a0", n: "Arm", par: null, h: [-40, 0], t: [150, 0], l: "arm" }, { id: "h0", n: "Hand", par: "a0", h: [150, 0], t: [200, 0], l: "hand" }]), pins: "[]" };
    st.loadDoc({ ...st.doc, scene: { ...st.doc.scene, frame: { w: 1920, h: 1080, bg: "#24304a" }, nodes, root: ["leg", "kid"], lights: [], autoLights: false, mods: [m1, m2], anim: { fps: 24, frames: 96, tracks: {} } } });
    const rc = document.querySelector(".t2-gl").getBoundingClientRect(); st.setView({ cx: 960, cy: 540, zoom: Math.min(rc.width / 1920, rc.height / 1080) * 0.9 });
    st.select(["leg"]); st.setTool("fpose");
  });
  await p.waitForSelector(".mk .mk-tree");
  const cl = (id, x, y) => S(([id, x, y]) => { const T = window.__t2, s = T.useApp.getState().doc.scene, m = T.worldAff(s, s.nodes[id]); return T.worldToClient(m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]); }, [id, x, y]);
  const P = (mid) => S((mid) => window.__t2.useApp.getState().doc.scene.mods.find((q) => q.id === mid).p, mid);
  const pose = () => S(() => import("/src/core/freeBones.ts").then((F) => { const m = window.__t2.useApp.getState().doc.scene.mods.find((q) => q.id === "lm"), Q = F.poseFb(F.fbDef(m.p), m.p); return Object.fromEntries([...Q].map(([k, v]) => [k, { H: v.H, T: v.T, a: v.a }])); }));
  const tr = (k) => S((k) => window.__t2.useApp.getState().doc.scene.anim.tracks[k] ?? null, k);
  const BE = () => S(() => import("/src/ui/boneEditor.tsx").then((B) => { const e = B.useBoneEd.getState(); return { sel: e.sel, locks: e.locks, ik: e.ik }; }));
  const setF = async (f) => { await S((f) => window.__t2.useApp.getState().setFrame(f), f); await wait(60); };
  const dragW = async (id, from, to, steps = 6) => { const a = await cl(id, from[0], from[1]), c = await cl(id, to[0], to[1]); await p.mouse.move(a[0], a[1]); await p.mouse.down(); await p.mouse.move(c[0], c[1], { steps }); await wait(40); await p.mouse.up(); await wait(100); };
  ok((await p.locator(".ew-win[data-editor='fpose'] .ew-title, .ew-win[data-editor='fpose']").first().textContent()).includes("Motion Key Editor") && await p.locator(".mk-bone").count() === 4, "P opens the Motion Key Editor: the bone tree lists Hip > Thigh > Shin > Foot");
  // ---- the tree selects; a typed value keys ----
  await p.click('.mk-bone[data-mkbone="thigh"]'); ok((await BE()).sel === "thigh", "a click in the tree selects the bone");
  await p.fill(".mk-r", "25"); await wait(120); let pp = await P("lm"), t = await tr("mod:lm");
  ok(pp.r_thigh === 25 && t["p.r_thigh"].some((k) => k.f === 0 && k.v === 25) && await p.locator('.mk-bone[data-mkbone="thigh"] .mk-k.on').count() === 1, "Turn ° typed = the bone turns and is keyed at the playhead (◆ in the tree)");
  await p.click(".mk-reset"); await wait(80); pp = await P("lm"); ok(pp.r_thigh === 0, "Reset: the selected bone back at rest (keyed)");
  // ---- Move the hip: without a lock the foot goes along; with 🔒 the foot stays and thigh + shin follow by IK ----
  await p.click('[data-mkdrag="move"]'); const q0 = await pose();
  await dragW("leg", [0, -100], [70, -50]); let q1 = await pose();
  ok(Math.abs(q1.foot.H[0] - q0.foot.H[0] - 70) < 6 && Math.abs(q1.foot.H[1] - q0.foot.H[1] - 50) < 6, `Move the hip, nothing locked: the foot goes along (+${Math.round(q1.foot.H[0] - q0.foot.H[0])}, +${Math.round(q1.foot.H[1] - q0.foot.H[1])})`);
  await S(() => window.__t2.useApp.getState().undo()); await wait(80);
  await p.click('.mk-lk[data-mklock="foot"]'); ok((await BE()).locks.join() === "foot" && await p.locator('.mk-bone.locked[data-mkbone="foot"]').count() === 1, "🔒 on the Foot row locks it (red in the tree)");
  await dragW("leg", [0, -100], [70, -50]); q1 = await pose(); pp = await P("lm");
  const off = Math.hypot(q1.foot.H[0] - q0.foot.H[0], q1.foot.H[1] - q0.foot.H[1]);
  ok(Math.abs(pp.x_hip - 70) < 6 && off < 3 && Math.abs(q1.foot.a - q0.foot.a) < 0.03 && Math.abs(pp.r_thigh) + Math.abs(pp.r_shin) > 10, `Foot locked + Move the hip: the foot stays (${off.toFixed(2)} off, same direction), thigh ${Math.round(pp.r_thigh)}° and shin ${Math.round(pp.r_shin)}° follow by IK`);
  t = await tr("mod:lm"); ok(t["p.r_thigh"].length && t["p.r_shin"].length && t["p.x_hip"].length, "the IK is keyed with the hip's move");
  await shot("1-lock-foot-move-hip");
  await p.click('.mk-lk[data-mklock="foot"]'); await p.click(".mk-resetall"); await wait(100); pp = await P("lm");
  ok(pp.r_thigh === 0 && pp.r_shin === 0 && pp.x_hip === 0 && pp.y_hip === 0, "Reset All: every bone back at rest");
  // ---- IK Constraints ----
  await p.click('[data-mkdrag="turn"]'); await p.click('[data-mk="ik"]'); await p.click('[data-mkchain="2"]');
  await dragW("leg", [36, 100], [90, 40]); pp = await P("lm");
  ok(Math.abs(pp.r_foot || 0) + Math.abs(pp.r_shin || 0) > 5 && !(pp.r_thigh) && !(pp.r_hip), `Chain 2: an IK drag of the foot's tip turns foot + shin only (thigh ${pp.r_thigh || 0}°, hip ${pp.r_hip || 0}°)`);
  await p.click(".mk-resetall"); await wait(80); await p.check(".mk-stretch");
  await dragW("leg", [36, 100], [260, 180]); pp = await P("lm"); q1 = await pose();
  ok(pp.s_foot > 1.05 && pp.s_shin > 1.05 && Math.hypot(q1.foot.T[0] - 260, q1.foot.T[1] - 180) < 25, `Stretch to reach: the chain lengthens (foot x${pp.s_foot.toFixed(2)}, shin x${pp.s_shin.toFixed(2)}) and the tip gets there (${Math.hypot(q1.foot.T[0] - 260, q1.foot.T[1] - 180).toFixed(0)} off)`);
  await p.uncheck(".mk-stretch"); await p.click(".mk-resetall"); await wait(80);
  await p.click('[data-mkchain="2"]'); await p.click('.mk-bone[data-mkbone="shin"]'); await p.fill(".mk-r", "35"); await wait(80); await p.check(".mk-keep");      // the knee bends one way
  const wrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
  const k0 = await pose(), s0 = Math.sign(wrap(k0.shin.a - k0.thigh.a));
  await dragW("leg", [k0.shin.T[0] - 2, k0.shin.T[1] - 2], [70, 60], 10); const k1 = await pose(), rel1 = wrap(k1.shin.a - k1.thigh.a);
  ok(Math.sign(rel1) === s0 || Math.abs(rel1) < 0.02, `Keep bend direction: the knee did not flip over (bend ${Math.round(wrap(k0.shin.a - k0.thigh.a) * 57.3)}° -> ${Math.abs(Math.round(rel1 * 57.3))}°)`);
  await p.uncheck(".mk-keep"); await p.click('[data-mkchain="4"]');
  // ---- ◆ Key all ----
  await setF(20); await p.click(".mk-keyall"); await wait(80); t = await tr("mod:lm");
  ok(["hip", "thigh", "shin", "foot"].every((id) => t["p.r_" + id]?.some((k) => k.f === 20)), "◆ Key all: every bone has a turn key at frame 20");
  // ---- Layer tab: layer order keys ----
  await S(() => { const st = window.__t2.useApp.getState(); st.select(["kid"]); st.setFrame(30); }); await wait(120); await p.click('[data-mktab="layer"]'); await p.waitForSelector(".mk-lay");
  const kids = () => S(() => window.__t2.useApp.getState().doc.scene.nodes.kid.children.join(","));
  ok((await p.$$eval(".mk-lay", (r) => r.map((q) => q.dataset.mklayer))).join() === "hand,arm" && (await kids()) === "arm,hand", "Layer tab: the layers front at the top (Hand, Arm)");
  await p.click('[data-mkdown="hand"]'); await wait(120); const ot = (await tr("kid"))?.order ?? [];
  ok(ot.map((k) => k.f + ":" + k.v + ":" + k.o).join(" ") === "0:arm,hand:hold 30:hand,arm:hold" && (await kids()) === "hand,arm", `▼ on Hand at frame 30 = a layer order key there; frame 0 keeps the order before (${ot.map((k) => k.f + ":" + k.v).join(" ")})`);
  await setF(10); const at10 = await kids(); await setF(40); const at40 = await kids();
  ok(at10 === "arm,hand" && at40 === "hand,arm", `the order follows the playhead: frame 10 ${at10} · frame 40 ${at40}`);
  ok(await p.locator(".mk-okeys .spr-k").count() === 2, "two key chips (frame 0, frame 30)");
  if (!(await p.locator(".tl-play").count())) { await p.keyboard.press("Shift+T"); await wait(250); }
  const krow = p.locator('.tl-layer[data-layer="kid"] .tw').first(); if (await krow.count() && !(await p.locator('.tlprop[data-prop="kid|order"]').count())) { await krow.click(); await wait(150); }
  ok(await p.locator('.tlprop[data-prop="kid|order"]').count() === 1 && await p.locator('.kf[data-kf^="kid|order|"]').count() === 2, "timeline: the character has a ⧉ Layer order row with its 2 hold keys");
  await shot("2-layer-order-keys");
  await p.click(".mk-oclear"); await wait(100); ok(!((await tr("kid"))?.order?.length), "Remove all keys: one order for the whole animation again");
  ok(errs.length === 0, "no page errors" + (errs.length ? ": " + errs.join(" | ") : ""));
  await b.close(); console.log(fails ? `${fails} FAILED` : "all ok"); process.exit(fails ? 1 : 0);
})();
