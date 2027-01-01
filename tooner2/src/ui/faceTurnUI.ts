// @ts-nocheck
// 🔄 360 Turn tab of the Face Creator window (mockup v2, owner 2026-12-21): the angle pad (click a point to edit it, drag to try any
// angle), ▶ Preview / ● Record with the mouse (Space), Layout (Quick 4 / Normal 9 / Advanced 25 / Full 360), Quick Head Turn Setup
// (max angles, Auto Masking, Auto Layering, optional turn on a ball), Layers with ✂ masks (clipped by the Face, the same at every point)
// and the order at the point (drag rows), Fix this point (Transform: drag the part on the face, wheel = size, Alt+wheel = turn, H = hide;
// Deform: 2×2 / 3×3 / 4×4 lattice or Perspective), Mirror / Copy / Paste / Average / Reset, and this face's cards at every point.
// Plain DOM like the rest of the window. What it works on is a source: a face of the Face Creator (fcSource below: core/faceCreator/turn.ts), or
// the head of any character on the canvas (ui/turnWindow.tsx: core/turnRig.ts). One maker for both.
import { averageTurnPoint, defaultTurn, layersAt, mirrorTurnPoint, pointAngles, pointName, quickTurn, resetPoint, setPointDv, setPointOrder, setPointXf, turnHead, turnOf, turnSVG } from "../core/faceCreator/turn";
import { dvGrid, dvLen, gridOf, gridValue, latticeAt, padPoints, padRange, pkey, restHandles } from "../core/head360";

/** the look both turn windows share */
export const FC_CSS = `.fcx{--bg:#15161a;--pan:#1d1f25;--pan2:#24272f;--line:#30343d;--tx:#e6e7ea;--mut:#9095a0;--acc:#3b82f6;--acc2:#2563eb;--ok:#36c08a;--warn:#e5484d}
.fcx *{box-sizing:border-box}
.fcx{background:var(--bg);color:var(--tx);font:13px/1.35 "Segoe UI",system-ui,sans-serif;display:flex;flex-direction:column;user-select:none;overflow:hidden}
.fcx button{font:inherit;color:inherit;background:var(--pan2);border:1px solid var(--line);border-radius:6px;padding:5px 9px;cursor:pointer}
.fcx button:hover{border-color:#4a5060}
.fcx button.on{background:var(--acc2);border-color:var(--acc)}
.fcx #fc-top{display:flex;align-items:center;gap:6px;padding:7px 10px;background:var(--pan);border-bottom:1px solid var(--line)}
.fcx #fc-top h1{font-size:14px;margin:0 10px 0 2px;font-weight:600}
.fcx #fc-top h1 small{color:var(--mut);font-weight:400;margin-left:6px}
.fcx #fc-top .sp{flex:1}
.fcx #fc-top .tab{border-radius:6px 6px 0 0;border-bottom:none;background:transparent;color:var(--mut)}
.fcx #fc-top .tab.on{background:var(--pan2);color:var(--tx);border-color:var(--line)}
.fcx #fc-top .tab.off{opacity:.45;cursor:default}
.fcx #fc-main{flex:1;display:flex;min-height:0}
.fcx .st{padding:3px;display:flex;flex-direction:column;align-items:center;gap:1px;min-width:94px;background:#d9d3c8;color:#222;border:2px solid transparent}
.fcx .st.on{border-color:var(--acc)}
.fcx .st span{font-size:11px}
.fcx .st svg{display:block}
.fcx .card{background:var(--pan2);border:1px solid var(--line);border-radius:8px;padding:6px 10px 8px;margin-bottom:8px}
.fcx .card .ch{display:flex;align-items:center;gap:6px;font-weight:600;padding:2px 0 6px;border-bottom:1px solid var(--line);margin-bottom:4px}
.fcx .card .ch span{flex:1}
.fcx .card .ch small{color:var(--mut);font-weight:400}
.fcx .card .ch .gd,.fcx .card .ch .mini{padding:1px 6px}
.fcx .glob{border-color:#3b4a66;background:#222a38}
.fcx .row{padding:5px 0 3px}
.fcx .row .lab{display:flex;justify-content:space-between;align-items:center}
.fcx .row .val{font-weight:500;color:var(--mut);font-variant-numeric:tabular-nums}
.fcx .row.mod .val{color:#8fb7ff}
.fcx input[type=range]{-webkit-appearance:none;appearance:none;width:100%;height:4px;border-radius:2px;background:linear-gradient(90deg,var(--acc) var(--p),#3a3f4b var(--p));outline:none;position:relative}
.fcx input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;width:14px;height:14px;border-radius:50%;background:#fff;border:2px solid var(--acc2);cursor:pointer}
.fcx input[type=range]::-moz-range-thumb{width:12px;height:12px;border-radius:50%;background:#fff;border:2px solid var(--acc2)}
.fcx .ends{display:flex;justify-content:space-between;font-size:10.5px;color:#737a87;margin-top:-1px}
.fcx .seg{display:flex;gap:3px;margin-top:4px;flex-wrap:wrap}
.fcx .seg button{flex:1;padding:4px 4px;font-size:12px}
.fcx .grid{display:grid;grid-template-columns:repeat(3,1fr);gap:3px;margin-top:4px}
.fcx .grid button{padding:4px 2px;font-size:12px}
.fcx .sw{display:flex;flex-wrap:wrap;gap:4px;margin-top:4px}
.fcx .sw button{width:22px;height:22px;padding:0;border-radius:50%;border:2px solid #0006}
.fcx .sw button.on{outline:2px solid #fff;outline-offset:1px}
.fcx input[type=color]{width:30px;height:20px;border:none;background:none;padding:0}
.fcx .seg.small{margin:2px 0 4px}
.fcx .seg.small button{padding:3px 4px;font-size:11.5px}
.fcx .sw .auto{width:auto;height:22px;border-radius:11px;padding:0 7px;font-size:11px;background:#30343d}
.fcx .pad{width:100%;height:110px;border-radius:6px;cursor:crosshair;margin:4px 0;touch-action:none;background:#f2e6da}
.fcx .empty{color:var(--mut)}
.fcx .ft{font-weight:600;font-size:15px;margin-bottom:8px}
.fcx .fv{background:#d9d3c8;padding:2px;border:2px solid transparent}
.fcx .fv.on{border-color:var(--acc)}
.fcx .fv svg{width:100%;height:auto;display:block}
.fcx .vr{display:flex;align-items:center;gap:4px}
.fcx .num{width:58px;background:transparent;border:1px solid transparent;border-radius:4px;color:var(--mut);font:inherit;font-weight:500;text-align:right;padding:0 2px}
.fcx .num:hover,.fcx .num:focus{border-color:var(--line);background:#111318;outline:none;color:var(--tx)}
.fcx .row.mod .num{color:#8fb7ff}
.fcx{position:fixed;inset:0;z-index:950;height:100vh;width:100vw}
.fcx .seg button,.fcx .grid button{min-width:0;white-space:normal;line-height:1.15}
.fcx input[type=color]{cursor:pointer}`;
export const TURN_CSS = `
.fcx #fc-turn{flex:1;display:flex;min-height:0}
.fcx .tl{width:300px;background:var(--pan);border-right:1px solid var(--line);padding:8px;overflow:auto}
.fcx .tc{flex:1;display:flex;flex-direction:column;min-width:0}
.fcx .tr{width:360px;background:var(--pan);border-left:1px solid var(--line);padding:8px;overflow:auto}
.fcx #fc-tstage{flex:1;position:relative;min-height:0;display:flex;align-items:center;justify-content:center;background:radial-gradient(ellipse at 50% 40%,#2b2e36,#191b20 70%)}
.fcx #fc-tcanvas{position:relative;height:100%;aspect-ratio:400/470;max-width:100%}
.fcx #fc-tface,.fcx #fc-thand{position:absolute;inset:0;width:100%;height:100%}.fcx #fc-tface svg{width:100%;height:100%;display:block}
.fcx #fc-thand{overflow:visible;pointer-events:none}.fcx #fc-thand .h{pointer-events:all;cursor:grab}
.fcx #fc-tface [data-tl]{cursor:move}.fcx #fc-tstage.pv{cursor:crosshair}
.fcx .tpad{width:100%;height:190px;border-radius:8px;background:#111318;border:1px solid var(--line);display:block;cursor:crosshair;touch-action:none}
.fcx .tpad .pt{fill:#3b82f6;stroke:#111318;stroke-width:2;cursor:pointer}.fcx .tpad .pt.ed{fill:#d63384}.fcx .tpad .pt.sel{stroke:#fff;stroke-width:2.5}
.fcx .tpad .dot{fill:#fff;stroke:#3b82f6;stroke-width:3;pointer-events:none}
.fcx .trow{display:flex;justify-content:space-between;align-items:center;margin:4px 0 0}.fcx .trow b{color:#8fb7ff;font-weight:500}
.fcx .tbtns{display:flex;gap:4px;margin-top:6px}.fcx .tbtns button{flex:1;padding:5px 4px;font-size:12px}
.fcx .tbtns .rec{background:#5a1a20;border-color:#e5484d}.fcx .tbtns .rec.on{background:#e5484d}
.fcx .tly{display:grid;grid-template-columns:22px 1fr 58px;gap:4px;align-items:center;padding:3px 4px;border-radius:5px;cursor:pointer;user-select:none}
.fcx .tly.sel{background:#2f4d70}.fcx .tly .hid{opacity:.35}.fcx .tly .mk{text-align:center;padding:1px 0;font-size:12px;color:#5a606c}.fcx .tly .mk.on{color:#fff;background:#2563eb;border-color:#3b82f6}.fcx .tly .src{color:#ffd88a;font-size:11.5px;text-align:center}
.fcx .tly.drop{outline:2px solid #3b82f6}
.fcx .tnum{display:grid;grid-template-columns:repeat(3,1fr);gap:4px;margin-top:4px}.fcx .tnum label{display:flex;flex-direction:column;font-size:11px;color:var(--mut)}
.fcx .tnum input{background:#111318;border:1px solid var(--line);border-radius:4px;color:var(--tx);padding:3px 4px;font:inherit;width:100%}
.fcx .tcards{display:flex;gap:6px;padding:6px 10px 8px;border-top:1px solid var(--line);background:var(--pan);overflow-x:auto;min-height:118px;align-items:center}
.fcx .tcard{padding:2px;background:#d9d3c8;color:#222;border:2px solid transparent;border-radius:6px;position:relative;min-width:86px;display:flex;flex-direction:column;align-items:center;font-size:10.5px}
.fcx .tcard span{white-space:nowrap}.fcx .tcard.on span{color:#fff}.fcx .tcard.on{border-color:var(--acc)}.fcx .tcard .ed{position:absolute;right:4px;top:1px;color:#d63384;font-weight:700}.fcx .tcard svg{display:block}
.fcx .ttrack{height:40px;margin:0 10px 6px;background:#111318;border:1px solid var(--line);border-radius:6px;position:relative;font-size:11px;color:var(--mut);padding:2px 6px}.fcx .ttrack svg{position:absolute;left:92px;right:6px;top:3px;width:calc(100% - 100px);height:34px}
.fcx .thint{color:var(--mut);font-size:12px;margin-top:4px}
.fcx .ttabs{display:flex;gap:2px;margin:4px 0}.fcx .ttabs button{padding:3px 9px;font-size:12px;border-radius:6px 6px 0 0}
`;
const HTML = `
<div class="tl">
 <div class="card"><div class="ch"><span>🎯 Angle pad</span><small>click a point to edit it</small><button class="gd" title="Guide">📖</button></div>
  <svg class="tpad" id="fc-tpad" viewBox="0 0 276 190"></svg>
  <div class="trow"><span>Yaw (left ↔ right)</span><b id="fc-tyawv">0°</b></div><input id="fc-tyaw" type="range" min="-1" max="1" step="0.01" value="0">
  <div class="trow"><span>Pitch (down ↕ up)</span><b id="fc-tpitv">0°</b></div><input id="fc-tpit" type="range" min="-1" max="1" step="0.01" value="0">
  <div class="tbtns"><button id="fc-tprev" title="Space: move the mouse over the pad or the face - the head turns live">▶ Preview (Space)</button><button id="fc-trec" class="rec" title="Record the mouse turn as Head keys (written on the character when you Put it on)">● Record</button></div>
  <div class="tbtns"><button id="fc-tonion" title="See the neighbouring points faintly">Onion</button><button id="fc-tmask" class="on" title="Show the ✂ masks">Masked view</button></div>
  <div class="thint" id="fc-tpvhint">Preview: the head follows the mouse; every part blends between your points every frame (no drawing flips).</div></div>
 <div class="card"><div class="ch"><span>📐 Layout</span></div><div class="seg" id="fc-tlay"><button data-l="quick" title="Quick: 5 points">Quick</button><button data-l="9" title="Normal: 9 points">Normal</button><button data-l="25" title="Advanced: 25 points">Adv. 25</button><button data-l="full" title="Full 360: profile at ±90°, back at 180°">360°</button></div>
  <div class="thint">Full 360: Profile at ±90°, Back at 180°.</div></div>
</div>
<div class="tc"><div id="fc-tstage"><div id="fc-tcanvas"><div id="fc-tface"></div><svg id="fc-thand"></svg></div><div id="fc-ttip" style="opacity:0;position:absolute;left:50%;top:10px;transform:translateX(-50%);background:#000a;padding:4px 10px;border-radius:12px;font-size:12px"></div></div>
 <div class="ttrack" id="fc-ttrack"><b style="color:var(--tx)">Head track</b><br><span id="fc-ttrackt">nothing recorded</span><svg viewBox="0 0 1000 34" preserveAspectRatio="none"></svg></div>
 <div class="tcards" id="fc-tcards"></div></div>
<div class="tr">
 <div class="card"><div class="ch"><span>⚡ Quick Head Turn Setup</span><small>as Cartoon Animator</small></div>
  ${["r:Max angle Right", "l:Max angle Left", "u:Max angle Up", "d:Max angle Down"].map((q) => { const [k, l] = q.split(":"); return `<div class="trow"><span>${l}</span><b id="fc-tq${k}v"></b></div><input id="fc-tq${k}" type="range" min="5" max="90" step="1">`; }).join("")}
  <label class="trow" style="justify-content:flex-start;gap:6px"><input type="checkbox" id="fc-tqmask"> Auto Masking (eyes, brows, mouth clipped by the Face)</label>
  <label class="trow" style="justify-content:flex-start;gap:6px"><input type="checkbox" id="fc-tqlayer"> Auto Layering (near ear over the face, far parts behind)</label>
  <label class="trow" style="justify-content:flex-start;gap:6px"><input type="checkbox" id="fc-tqball"> Turn on a ball (optional - for round faces)</label>
  <div class="tbtns"><button id="fc-tqapply" class="on">Apply</button><button id="fc-tqcancel">Cancel</button></div></div>
 <div class="card"><div class="ch"><span>🗂 Layers · ✂ Mask</span><small>top = front</small></div><div id="fc-tlayers"></div>
  <div class="thint">✂ = clipped by the Face (the same at every point). 👁 = hide at this point. Drag rows = the order at this point. Keys: G move, R turn, S size, arrows nudge, Page Up / Down order, H hide.</div></div>
 <div class="card"><div class="ch"><span id="fc-tfixt">✎ Fix this point</span></div><div id="fc-tfix"></div></div>
</div>`;

/** a face made in the Face Creator (its sliders P, the turn on P.turn) */
const fcSource = (ctx) => { const P = () => ctx.get(), T = () => turnOf(P()), setT = (t) => ctx.set({ ...P(), turn: t }); let n = 0; return {
  T, setT, ensure: () => { const t = T(); if (!P().turn || !Object.keys(t.pts).length) ctx.set({ ...P(), turn: quickTurn(P(), t) }); }, vb: () => [-200, -250, 400, 470], at: (hx, hy) => layersAt(P(), T(), hx, hy),
  stage: (el, hx, hy, o) => { el.innerHTML = turnSVG(P(), hx, hy, { id: "tv", w: "100%", h: "100%", vb: "-200 -250 400 470", masked: o.masked, ghost: o.ghost, tag: true }); },
  card: (el, x, y, masked) => { el.innerHTML = turnSVG(P(), x, y, { id: "tc" + n++, w: 80, h: 88, vb: "-175 -255 350 390", masked }); }, key: () => JSON.stringify(P()),
  mask: (q) => !!T().mask?.[q], setMask: (q, v) => { const t = T(); setT({ ...t, mask: { ...(t.mask ?? {}), [q]: v } }); }, pick: (e) => e.target.closest("[data-tl]")?.dataset.tl ?? null,
  fresh: (k) => quickTurn(P(), T(), true).pts[k], average: (t, k) => averageTurnPoint(t, k, P()), layout: (l) => setT(quickTurn(P(), { ...T(), layout: l }, false)), quick: (q, ball) => setT(quickTurn(P(), { ...T(), quick: q, ball }, true)) }; };
export function mountTurn(root, ctx) {
  const src = ctx.src ?? fcSource(ctx);
  const $ = (s) => root.querySelector(s);
  const el = document.createElement("div"); el.id = "fc-turn"; el.style.display = "none"; el.innerHTML = HTML; $("#fc-main").after(el);
  const VB = src.vb(), U = VB[2] / 400;      // U = one picture unit of the Face Creator (its picture is 400 wide)
  let on = false, hx = 0, hy = 0, key = "0:0", layer = null, tab = "xf", preview = false, rec = null, onion = false, masked = true, clip = null, raf = 0, cardsKey = "", cardsTimer = 0;
  const T = src.T, setT = src.setT, ensure = src.ensure;
  // what the maker works on decides these (a body's turn has its own points, names and store: ui/turnWindow.tsx bodySource)
  const B = !!src.body, what = B ? "character" : "face";
  const PTS = () => (src.points ? src.points() : padPoints(T().layout));
  const R = () => (src.range ? src.range() : padRange(T().layout));
  const nameOf = (x, y) => (src.name ? src.name(x, y) : pointName(T(), x, y));
  const anglesOf = (x, y) => (src.angles ? src.angles(x, y) : pointAngles(T(), x, y));
  const val = (n, x, y) => (src.value ? src.value(n, x, y) : gridValue(turnHead(T()), n, x, y));
  const putXf = (k, n, o) => (src.setXf ? src.setXf(k, n, o) : setT(setPointXf(T(), k, n, o)));
  const putOrder = (k, o) => (src.setOrder ? src.setOrder(k, o) : setT(setPointOrder(T(), k, o)));
  const lab = (n) => (src.label ? src.label(n) : n);
  const padXY = (x, y) => [138 + (x / R()) * 118, 95 - y * 76];
  const fromPad = (px, py) => [Math.max(-R(), Math.min(R(), ((px - 138) / 118) * R())), Math.max(-1, Math.min(1, (95 - py) / 76))];
  const tip = (s) => { $("#fc-ttip").textContent = s; $("#fc-ttip").style.opacity = s ? 1 : 0; };

  // ---- drawing ----
  function fill(i) { i.style.setProperty("--p", ((+i.value - +i.min) / (+i.max - +i.min || 1)) * 100 + "%"); }
  function drawPad() {
    const t = T(), pts = PTS(), ed = t.ed ?? {};
    $("#fc-tpad").innerHTML = `<g stroke="#30343d">${[0, 1, 2, 3, 4].map((i) => `<line x1="${i * 69}" y1="0" x2="${i * 69}" y2="190"/>`).join("")}${[0, 1, 2, 3, 4].map((i) => `<line x1="0" y1="${i * 47.5}" x2="276" y2="${i * 47.5}"/>`).join("")}</g>` +
      pts.map(([x, y]) => { const [a, b] = padXY(x, y), k = pkey(x, y); return `<circle class="pt${ed[k]?.length ? " ed" : ""}${k === key ? " sel" : ""}" data-k="${k}" cx="${a}" cy="${b}" r="${k === "0:0" ? 6 : 5.5}"><title>${nameOf(x, y)}</title></circle>`; }).join("") +
      (() => { const [a, b] = padXY(hx, hy); return `<circle class="dot" cx="${a}" cy="${b}" r="7"/>`; })();
    const [yaw, pitch] = anglesOf(hx, hy); $("#fc-tyawv").textContent = Math.round(yaw) + "°"; $("#fc-tpitv").textContent = B ? (hy > 0.33 ? "up" : hy < -0.33 ? "down" : "level") : Math.round(pitch) + "°";
    $("#fc-tyaw").min = -R(); $("#fc-tyaw").max = R(); $("#fc-tyaw").value = hx; $("#fc-tpit").value = hy; fill($("#fc-tyaw")); fill($("#fc-tpit"));
    el.querySelectorAll("#fc-tlay button").forEach((b) => b.classList.toggle("on", b.dataset.l === t.layout));
  }
  function ghosts() { if (!onion) return []; const pts = PTS().filter(([x, y]) => pkey(x, y) !== key); pts.sort((a, b) => Math.hypot(a[0] - hx, a[1] - hy) - Math.hypot(b[0] - hx, b[1] - hy)); return pts.slice(0, 2); }
  function drawStage() {
    src.stage($("#fc-tface"), hx, hy, { masked, ghost: ghosts() });
    drawHand();
  }
  const ap = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  function drawHand() {
    const svg = $("#fc-thand"); svg.setAttribute("viewBox", VB.join(" "));
    if (!layer || preview) { svg.innerHTML = ""; return; }
    const { S, at } = src.at(hx, hy), b = S.box[layer], A = at[layer]; if (!b) { svg.innerHTML = ""; return; }
    const M = A?.T ?? [1, 0, 0, 1, 0, 0], c = [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]].map(([x, y]) => ap(M, x, y));
    let s = `<polygon points="${c.map((p) => p.join(",")).join(" ")}" fill="none" stroke="#3b82f6" stroke-width="${1.2 * U}" stroke-dasharray="${4 * U} ${3 * U}"/><text x="${c[0][0]}" y="${c[0][1] - 5 * U}" fill="#8fb7ff" font-size="${11 * U}" font-family="Segoe UI,sans-serif">${lab(layer)}${key ? "" : " (pick a point to edit)"}</text>`;
    if (tab === "dv" && key && key !== "0:0") {
      const H = turnHead(T()), g = gridOf(H, layer), [x, y] = key.split(":").map(Number), dv = dvGrid(H, layer, x, y), bw = b[2] - b[0], bh = b[3] - b[1];
      const hp = restHandles(g).map(([u, v], i) => ap(M, b[0] + (u + (dv[2 * i] ?? 0)) * bw, b[1] + (v + (dv[2 * i + 1] ?? 0)) * bh));
      if (g === "p") s += `<polygon points="${hp.slice(0, 4).map((p) => p.join(",")).join(" ")}" fill="none" stroke="#3b82f6" stroke-width="${U}"/>`;
      else { const n = g; for (let j = 0; j < n; j++) s += `<polyline fill="none" stroke="#3b82f6" stroke-width="${U}" points="${hp.slice(j * n, j * n + n).map((p) => p.join(",")).join(" ")}"/>`; for (let i = 0; i < n; i++) s += `<polyline fill="none" stroke="#3b82f6" stroke-width="${U}" points="${Array.from({ length: n }, (_, j) => hp[j * n + i].join(",")).join(" ")}"/>`; }
      s += hp.map((p, i) => `<g class="h" data-h="${i}"><circle cx="${p[0]}" cy="${p[1]}" r="${10 * U}" fill="transparent"/><circle cx="${p[0]}" cy="${p[1]}" r="${4 * U}" fill="#fff" stroke="#2563eb" stroke-width="${2 * U}"/></g>`).join("");
    }
    svg.innerHTML = s;
    svg.querySelectorAll(".h").forEach((h) => (h.onpointerdown = (e) => dragHandle(e, +h.dataset.h)));
  }
  function drawLayers() {
    const { order } = src.at(hx, hy), [x, y] = key ? key.split(":").map(Number) : [0, 0];
    $("#fc-tlayers").innerHTML = [...order].reverse().map((n) => { const hid = key ? val(n, x, y).h >= 0.5 : false;
      return `<div class="tly${n === layer ? " sel" : ""}" draggable="true" data-n="${n}"><button class="mini eye${hid ? " hid" : ""}" title="Hide at this point">👁</button><span>${lab(n)}</span>${B ? "<span></span>" : n === "Face" ? `<span class="src" title="The mask shape">◼ mask</span>` : `<button class="mini mk${src.mask(n) ? " on" : ""}" title="Clipped by the Face (every point)">✂</button>`}</div>`; }).join("");
    el.querySelectorAll(".tly").forEach((row) => {
      const n = row.dataset.n;
      row.onclick = (e) => { if (e.target.closest("button")) return; layer = n; drawLayers(); drawHand(); drawFix(); };
      const mk = row.querySelector(".mk"); if (mk) mk.onclick = () => { ctx.push(); src.setMask(n, !src.mask(n)); drawLayers(); drawStage(); };
      row.querySelector(".eye").onclick = () => { if (!key || key === "0:0") { tip("Pick a point (not the Front) to hide a part there"); return; } ctx.push(); const [a, b] = key.split(":").map(Number), cur = val(n, a, b); putXf(key, n, { ...pick(cur), h: cur.h >= 0.5 ? 0 : 1 }); refresh(); };      // (the picture too: it showed the part until the next click)
      row.ondragstart = (e) => { e.dataTransfer.setData("text/plain", n); };
      row.ondragover = (e) => { e.preventDefault(); row.classList.add("drop"); }; row.ondragleave = () => row.classList.remove("drop");
      row.ondrop = (e) => { e.preventDefault(); row.classList.remove("drop"); const from = e.dataTransfer.getData("text/plain"); if (!from || from === n) return; if (!key || key === "0:0") { tip("Pick a point (not the Front) to change the order there"); return; }
        const front = [...src.at(hx, hy).order].reverse().filter((q) => q !== from); front.splice(front.indexOf(n), 0, from); ctx.push(); putOrder(key, [...front].reverse()); refresh(); };
    });
  }
  const pick = (o) => ({ x: o.x, y: o.y, r: o.r, sx: o.sx, sy: o.sy });
  function drawFix() {
    const t = T(), [x, y] = key ? key.split(":").map(Number) : [0, 0];
    $("#fc-tfixt").textContent = key && key !== "0:0" ? `✎ ${nameOf(x, y)}${layer ? " · " + lab(layer) : ""}` : "✎ Fix this point";
    if (!key || key === "0:0") { $("#fc-tfix").innerHTML = `<div class="thint">Click a point on the pad (or a card below), then pick a part (click it on the ${what} or in ${B ? "Parts" : "Layers"}). The Front is the drawing itself.</div>`; return; }
    const H = B ? null : turnHead(t), o = layer ? val(layer, x, y) : null, g = layer && H ? gridOf(H, layer) : 3; if (B) tab = "xf";
    $("#fc-tfix").innerHTML = (B ? "" : `<div class="ttabs"><button data-t="xf" class="${tab === "xf" ? "on" : ""}">Transform</button><button data-t="dv" class="${tab === "dv" ? "on" : ""}">Deform</button></div>`) +
      (!layer ? `<div class="thint">Pick a part: click it on the ${what} or in ${B ? "Parts" : "Layers"}.</div>` : tab === "xf" ? `<div class="tnum">${[["x", "Move X", o.x * 100], ["y", "Move Y", o.y * 100], ["r", "Turn °", o.r], ["sx", "Width %", o.sx * 100], ["sy", "Height %", o.sy * 100]].map(([k, l, v]) => `<label>${l}<input data-k="${k}" type="number" step="any" value="${Math.round(v * 10) / 10}"></label>`).join("")}<label>Hide<input data-k="h" type="checkbox"${o.h >= 0.5 ? " checked" : ""} style="width:auto"></label></div><div class="thint">Or drag the part on the ${what} (wheel = size, Alt+wheel = turn, H = hide). Keys: G move, R turn, S size (X / Y = one way only).</div>`
        : `<div class="seg" id="fc-tgrid">${[[2, "2×2"], [3, "3×3"], [4, "4×4"], [8, "8×8"], ["p", "Perspective"]].map(([v, l]) => `<button data-g="${v}" class="${String(g) === String(v) ? "on" : ""}">${l}</button>`).join("")}</div><div class="thint">Drag the handles on the face. Perspective: corners squash, sides bow.</div><div class="tbtns"><button id="fc-tdvreset">↺ Deform</button></div>`) +
      `<div class="tbtns"><button id="fc-tmirror" title="Copy this point to the other side, left / right swapped">⇋ Mirror</button><button id="fc-tcopy">⧉ Copy</button><button id="fc-tpaste">📋 Paste</button></div><div class="tbtns"><button id="fc-tavg" title="Made from the points beside it">≈ Average</button><button id="fc-treset" title="This part back to Quick setup / as drawn here">↺ Part</button><button id="fc-tresetp" title="The whole point">↺ Point</button></div>`;
    el.querySelectorAll("#fc-tfix .ttabs button").forEach((b) => (b.onclick = () => { tab = b.dataset.t; drawFix(); drawHand(); }));
    el.querySelectorAll("#fc-tfix .tnum input").forEach((inp) => (inp.onchange = () => { const k = inp.dataset.k, v = inp.type === "checkbox" ? (inp.checked ? 1 : 0) : parseFloat(inp.value); if (Number.isNaN(v)) return; ctx.push();
      const nv = k === "x" || k === "y" || k === "sx" || k === "sy" ? v / 100 : v, cur = val(layer, x, y); putXf(key, layer, { ...pick(cur), h: cur.h, [k]: nv }); refresh(); }));
    el.querySelectorAll("#fc-tgrid button").forEach((b) => (b.onclick = () => { const gg = b.dataset.g === "p" ? "p" : +b.dataset.g; ctx.push(); const t2 = T(); setT({ ...t2, grid: { ...(t2.grid ?? {}), [layer]: gg } }); drawFix(); drawHand(); }));
    const btn = (id, f) => { const b = $(id); if (b) b.onclick = f; };
    btn("#fc-tdvreset", () => { ctx.push(); const t2 = T(), p = { ...(t2.pts[key] ?? {}) }; if (p.dv) { const d = { ...p.dv }; delete d[layer]; p.dv = d; } setT({ ...t2, pts: { ...t2.pts, [key]: p } }); refresh(); });
    btn("#fc-tmirror", () => { ctx.push(); if (src.mirror) src.mirror(key); else setT(mirrorTurnPoint(T(), key)); refresh(); tip("Mirrored to " + nameOf(-x, y)); });
    btn("#fc-tcopy", () => { clip = src.copy ? src.copy(key) : JSON.parse(JSON.stringify(T().pts[key] ?? {})); tip("Point copied"); });
    btn("#fc-tpaste", () => { if (!clip) return; ctx.push(); if (src.paste) src.paste(key, clip); else { const t2 = T(); setT({ ...t2, pts: { ...t2.pts, [key]: JSON.parse(JSON.stringify(clip)) }, ed: { ...(t2.ed ?? {}), [key]: Object.keys(clip.xf ?? {}) } }); } refresh(); });
    btn("#fc-tavg", () => { ctx.push(); if (src.avg) src.avg(key); else setT(src.average(T(), key)); refresh(); });
    if (src.reset) { btn("#fc-treset", () => { if (!layer) return; ctx.push(); src.reset(key, layer); refresh(); }); btn("#fc-tresetp", () => { ctx.push(); src.reset(key); refresh(); }); return; }
    btn("#fc-treset", () => { if (!layer) return; ctx.push(); const fresh = src.fresh(key); let t2 = resetPoint(T(), key, layer); if (fresh?.xf?.[layer]) t2 = { ...t2, pts: { ...t2.pts, [key]: { ...(t2.pts[key] ?? {}), xf: { ...(t2.pts[key]?.xf ?? {}), [layer]: fresh.xf[layer] } } } }; setT(t2); refresh(); });
    btn("#fc-tresetp", () => { ctx.push(); const fresh = src.fresh(key); const t2 = resetPoint(T(), key); setT(fresh ? { ...t2, pts: { ...t2.pts, [key]: fresh } } : t2); refresh(); });
  }
  function drawQuick() { const t = T(); for (const k of ["r", "l", "u", "d"]) { $("#fc-tq" + k).value = t.quick[k]; fill($("#fc-tq" + k)); $("#fc-tq" + k + "v").textContent = t.quick[k] + "°"; } $("#fc-tqmask").checked = t.quick.mask; $("#fc-tqlayer").checked = t.quick.layer; $("#fc-tqball").checked = !!t.ball; }
  function drawTrack() {
    const tk = T().take, svg = $("#fc-ttrack svg");
    if (!tk || !tk.hx.length) { svg.innerHTML = ""; $("#fc-ttrackt").textContent = "● Record to make one"; return; }
    $("#fc-ttrackt").textContent = (tk.hx.length / tk.fps).toFixed(1) + " s"; const n = tk.hx.length, X = (i) => (i / Math.max(1, n - 1)) * 1000;
    svg.innerHTML = `<polyline fill="none" stroke="#3b82f6" stroke-width="2" points="${tk.hx.map((v, i) => `${X(i)},${17 - (v / R()) * 15}`).join(" ")}"/><polyline fill="none" stroke="#ffd88a" stroke-width="1.5" points="${tk.hy.map((v, i) => `${X(i)},${17 - v * 15}`).join(" ")}"/>`;
  }
  function drawCards(force) {
    // the picked card goes to the middle of the strip (only the strip moves: scrollIntoView could also scroll the window around it)
    const t = T(), k = src.key() + masked, show = () => { const c = el.querySelector(".tcard.on"), bx = $("#fc-tcards"); if (!c || !bx) return; const r = c.getBoundingClientRect(), q = bx.getBoundingClientRect(); bx.scrollLeft += r.left + r.width / 2 - (q.left + q.width / 2); }; if (!force && k === cardsKey) { el.querySelectorAll(".tcard").forEach((c) => c.classList.toggle("on", c.dataset.k === key)); show(); return; } const at = $("#fc-tcards").scrollLeft; cardsKey = k;
    const pts = PTS().slice().sort((a, b) => b[1] - a[1] || a[0] - b[0]), box = $("#fc-tcards"); clearTimeout(cardsTimer);
    box.innerHTML = pts.map(([x, y]) => { const kk = pkey(x, y); return `<button class="tcard${kk === key ? " on" : ""}" data-k="${kk}"><div class="ci" style="width:80px;height:88px"></div><span>${nameOf(x, y)}</span>${t.ed?.[kk]?.length ? '<b class="ed">✎</b>' : ""}</button>`; }).join("");
    box.scrollLeft = at; box.querySelectorAll(".tcard").forEach((c) => (c.onclick = () => selectPoint(c.dataset.k))); show();
    let i = 0; const step = () => { const c = box.querySelectorAll(".tcard")[i]; if (!c || !on) return; const [x, y] = c.dataset.k.split(":").map(Number); src.card(c.querySelector(".ci"), x, y, masked); i++; cardsTimer = setTimeout(step, 0); };
    step();
  }
  function refresh() { drawPad(); drawStage(); drawLayers(); drawFix(); drawTrack(); drawCards(); }
  function selectPoint(k) { key = k; const [x, y] = k.split(":").map(Number); hx = x; hy = y; refresh(); }

  // ---- input ----
  function svgPt(e) { const r = $("#fc-tface").getBoundingClientRect(), k = VB[2] / r.width; return [VB[0] + (e.clientX - r.left) * k, VB[1] + (e.clientY - r.top) * k, k]; }
  $("#fc-tpad").onpointerdown = (e) => {
    const c = e.target.closest(".pt"); if (c) { selectPoint(c.dataset.k); return; }
    const r = $("#fc-tpad").getBoundingClientRect(), to = (ev) => fromPad(((ev.clientX - r.left) / r.width) * 276, ((ev.clientY - r.top) / r.height) * 190);
    key = null; [hx, hy] = to(e); live();
    const mv = (ev) => { [hx, hy] = to(ev); live(); }, up = () => { removeEventListener("pointermove", mv); removeEventListener("pointerup", up); refresh(); };
    addEventListener("pointermove", mv); addEventListener("pointerup", up);
  };
  $("#fc-tyaw").oninput = (e) => { key = null; hx = +e.target.value; live(); }; $("#fc-tpit").oninput = (e) => { key = null; hy = +e.target.value; live(); };
  $("#fc-tyaw").onchange = $("#fc-tpit").onchange = () => refresh();
  function live() { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { drawPad(); drawStage(); if (rec) sample(); }); }
  // Preview / Record: the head follows the mouse over the pad or the face (Space starts / stops)
  const pvMove = (e) => {
    const pr = $("#fc-tpad").getBoundingClientRect(), sr = $("#fc-tstage").getBoundingClientRect();
    if (e.clientX >= pr.left && e.clientX <= pr.right && e.clientY >= pr.top && e.clientY <= pr.bottom) [hx, hy] = fromPad(((e.clientX - pr.left) / pr.width) * 276, ((e.clientY - pr.top) / pr.height) * 190);
    else { const cx = (sr.left + sr.right) / 2, cy = (sr.top + sr.bottom) / 2; hx = Math.max(-R(), Math.min(R(), ((e.clientX - cx) / (sr.width * 0.4)) * R())); hy = Math.max(-1, Math.min(1, -(e.clientY - cy) / (sr.height * 0.4))); }
    live();
  };
  function setPreview(v) { preview = v; $("#fc-tprev").classList.toggle("on", v); $("#fc-tstage").classList.toggle("pv", v); if (v) { key = null; addEventListener("pointermove", pvMove); } else { removeEventListener("pointermove", pvMove); if (rec) stopRec(); refresh(); } tip(v ? (rec ? "● Recording - move the mouse; Space stops" : "▶ Preview - move the mouse; Space stops") : ""); drawHand(); }
  let recLast = 0;
  function sample() { const now = performance.now(); if (!rec) return; while (now - recLast >= 1000 / 30) { rec.hx.push(Math.round(hx * 1000) / 1000); rec.hy.push(Math.round(hy * 1000) / 1000); recLast += 1000 / 30; } }
  function startRec() { rec = { hx: [], hy: [] }; recLast = performance.now(); $("#fc-trec").classList.add("on"); $("#fc-trec").textContent = "■ Stop"; setPreview(true); const tick = () => { if (!rec) return; sample(); requestAnimationFrame(tick); }; tick(); }
  function stopRec() { const r = rec; rec = null; $("#fc-trec").classList.remove("on"); $("#fc-trec").textContent = "● Record"; if (r && r.hx.length > 3) { ctx.push(); const take = { fps: 30, hx: r.hx, hy: r.hy }; setT({ ...T(), take }); tip("Recorded " + (r.hx.length / 30).toFixed(1) + " s - " + (src.recorded ? src.recorded(take) : "Put on a character to write it as Head keys")); } if (preview) setPreview(false); drawTrack(); }
  $("#fc-tprev").onclick = () => setPreview(!preview);
  $("#fc-trec").onclick = () => (rec ? stopRec() : startRec());
  $("#fc-tonion").onclick = () => { onion = !onion; $("#fc-tonion").classList.toggle("on", onion); drawStage(); };
  $("#fc-tmask").onclick = () => { masked = !masked; $("#fc-tmask").classList.toggle("on", masked); drawStage(); drawCards(true); };
  el.querySelectorAll("#fc-tlay button").forEach((b) => (b.onclick = () => { ctx.push(); src.layout(b.dataset.l); selectPoint("0:0"); drawCards(true); }));
  for (const k of ["r", "l", "u", "d"]) $("#fc-tq" + k).oninput = (e) => { $("#fc-tq" + k + "v").textContent = e.target.value + "°"; fill(e.target); };
  $("#fc-tqapply").onclick = () => { ctx.push(); const t = T(), q = { ...t.quick, r: +$("#fc-tqr").value, l: +$("#fc-tql").value, u: +$("#fc-tqu").value, d: +$("#fc-tqd").value, mask: $("#fc-tqmask").checked, layer: $("#fc-tqlayer").checked };
    src.quick(q, $("#fc-tqball").checked); refresh(); drawCards(true); tip("Quick Head Turn Setup applied to every point"); };
  $("#fc-tqcancel").onclick = () => drawQuick();
  el.querySelectorAll(".gd").forEach((b) => (b.onclick = () => ctx.guide && ctx.guide()));
  // the parts on the face: click = pick it; drag (Transform, at a point) = move it there; wheel = size, Alt+wheel = turn
  $("#fc-tface").addEventListener("pointerdown", (e) => {
    if (preview) return; const g = src.pick(e, svgPt(e)); if (!g) return; e.preventDefault(); layer = g; drawLayers(); drawFix(); drawHand();
    if (!key || key === "0:0" || tab !== "xf") { if (!key || key === "0:0") tip("Pick a point on the pad to move " + lab(layer) + " there"); return; }
    const [x, y] = key.split(":").map(Number), W = src.at(hx, hy).S.W, start = val(layer, x, y), [x0, y0] = svgPt(e); let pushed = false;
    const mv = (ev) => { const [x1, y1] = svgPt(ev); if (!pushed) { ctx.push(); pushed = true; } putXf(key, layer, { ...pick(start), h: start.h, x: start.x + (x1 - x0) / W, y: start.y + (y1 - y0) / W }); drawStage(); };
    const up = () => { removeEventListener("pointermove", mv); removeEventListener("pointerup", up); refresh(); };
    addEventListener("pointermove", mv); addEventListener("pointerup", up);
  });
  $("#fc-tface").addEventListener("wheel", (e) => {
    const g = preview ? null : src.pick(e, svgPt(e)); if (g && g !== layer) { layer = g; drawLayers(); drawHand(); }
    if (preview || !layer || !key || key === "0:0") return; e.preventDefault(); const [x, y] = key.split(":").map(Number), c = val(layer, x, y);
    ctx.push(); if (e.altKey) putXf(key, layer, { ...pick(c), h: c.h, r: c.r + e.deltaY * 0.05 }); else { const f = 1 - e.deltaY * 0.001; putXf(key, layer, { ...pick(c), h: c.h, sx: c.sx * f, sy: c.sy * f }); } drawStage(); drawFix();
  }, { passive: false });
  function dragHandle(e, i) {
    e.preventDefault(); e.stopPropagation(); const t = T(), H = turnHead(t), g = gridOf(H, layer), [x, y] = key.split(":").map(Number), dv0 = dvGrid(H, layer, x, y).slice();
    const { S, at } = src.at(hx, hy), b = S.box[layer], M = at[layer]?.T ?? [1, 0, 0, 1, 0, 0], det = M[0] * M[3] - M[1] * M[2] || 1, bw = b[2] - b[0], bh = b[3] - b[1];
    const inv = (dx, dy) => [(M[3] * dx - M[2] * dy) / det, (-M[1] * dx + M[0] * dy) / det]; const [sx0, sy0] = svgPt(e); let pushed = false;
    const mv = (ev) => { const [sx1, sy1] = svgPt(ev), [ux, uy] = inv(sx1 - sx0, sy1 - sy0), dv = dv0.slice(); dv[2 * i] = (dv0[2 * i] ?? 0) + ux / bw; dv[2 * i + 1] = (dv0[2 * i + 1] ?? 0) + uy / bh; if (!pushed) { ctx.push(); pushed = true; } setT(setPointDv(T(), key, layer, dv.length === dvLen(g) ? dv : dv.slice(0, dvLen(g)), g)); drawStage(); };
    const up = () => { removeEventListener("pointermove", mv); removeEventListener("pointerup", up); refresh(); };
    addEventListener("pointermove", mv); addEventListener("pointerup", up);
  }
  // G / R / S as in Blender: the picked part follows the mouse at this point (X / Y = only that way, Shift = fine); click or Enter = done, Esc = back
  let grab = null, mouse = null;
  el.addEventListener("pointermove", (e) => { mouse = e; if (grab) grab.move(e); });
  function startGrab(m) {
    const t0 = T(), back = src.hold ? src.hold() : () => setT(t0), [x, y] = key.split(":").map(Number), k0 = key, n = layer, was = val(n, x, y), { S, at } = src.at(hx, hy), b = S.box[n]; if (!b) return;
    const c = ap(at[n]?.T ?? [1, 0, 0, 1, 0, 0], (b[0] + b[2]) / 2, (b[1] + b[3]) / 2); let p0 = mouse ? svgPt(mouse) : null, ax = "", used = false;
    const name = { g: "Move", r: "Turn", s: "Size" }[m], say = (v) => tip(name + " " + lab(n) + (ax ? " · " + ax.toUpperCase() : "") + v + " - click = done, Esc = back");
    const end = (ok) => { grab = null; removeEventListener("pointerdown", down, true); $("#fc-tstage").style.cursor = ""; if (!ok) back(); tip(""); refresh(); };
    const down = (e) => { e.preventDefault(); e.stopPropagation(); end(e.button === 0); };
    grab = { end, axis: (a) => { ax = ax === a ? "" : a; if (mouse) grab.move(mouse); }, move: (e) => {
      const p = svgPt(e); p0 ??= p; const f = e.shiftKey ? 0.1 : 1, o = { ...pick(was), h: was.h }; let v = "";
      if (m === "g") { const dx = ax === "y" ? 0 : (p[0] - p0[0]) * f, dy = ax === "x" ? 0 : (p[1] - p0[1]) * f; o.x += dx / S.W; o.y += dy / S.W; v = ` ${Math.round((dx / S.W) * 100)} · ${Math.round((dy / S.W) * 100)}`; }
      else if (m === "r") { const a = ((Math.atan2(p[1] - c[1], p[0] - c[0]) - Math.atan2(p0[1] - c[1], p0[0] - c[0])) * 180) / Math.PI, d = (((a % 360) + 540) % 360 - 180) * f; o.r += d; v = ` ${Math.round(d)}°`; }
      else { const d0 = Math.max(1e-3, Math.hypot(p0[0] - c[0], p0[1] - c[1])), z = 1 + (Math.hypot(p[0] - c[0], p[1] - c[1]) / d0 - 1) * f; if (ax !== "y") o.sx *= z; if (ax !== "x") o.sy *= z; v = ` ${Math.round(z * 100)} %`; }
      if (!used) { ctx.push(); used = true; } putXf(k0, n, o); drawStage(); say(v); } };
    addEventListener("pointerdown", down, true); $("#fc-tstage").style.cursor = "move"; say(": move the mouse");
  }
  if (src.rig) { for (const q of ["#fc-tqmask", "#fc-tqlayer", "#fc-tqball"]) $(q).closest("label").style.display = "none"; $("#fc-tqapply").closest(".card").querySelector("small").textContent = "how far the outer points turn"; }      // (a character's own layers: ✂ and the order are in the list; its turn is already drawn or made)
  if (B) {
    $("#fc-tlay").closest(".card").style.display = "none"; $("#fc-tqapply").closest(".card").style.display = "none"; $("#fc-tmask").style.display = "none";
    $("#fc-tpad").previousElementSibling.querySelector("span").textContent = "🎯 Turn pad"; const rows = el.querySelectorAll(".tl .trow span"); rows[0].textContent = "Turn (left ↔ right)"; if (!src.rows) { rows[1].parentElement.style.display = "none"; $("#fc-tpit").style.display = "none"; } else rows[1].textContent = "Up / down";
    $("#fc-tpvhint").textContent = "Preview: the character turns with the mouse; every part blends between your points every frame.";
    $("#fc-ttrack b").textContent = "Turn track"; $("#fc-tlayers").nextElementSibling.textContent = "👁 = hide at this point. Drag rows = the order of the parts at this angle (left and right twin share it). Keys: G move, R turn, S size, arrows nudge, Page Up / Down order, H hide.";
    $("#fc-tlayers").closest(".card").querySelector(".ch span").textContent = "🗂 Parts"; $("#fc-trec").title = "Record the mouse turn as Turn keys on the timeline";
  }
  void latticeAt; void defaultTurn;
  return {
    show(v) { on = v; el.style.display = v ? "flex" : "none"; if (v) { ensure(); drawQuick(); refresh(); drawCards(true); } else { if (preview) setPreview(false); } },
    visible: () => on,
    redraw: () => { if (on) { drawQuick(); refresh(); } },
    key(e, typing) {
      if (!on) return false;
      if (e.key === " " && !typing) { e.preventDefault(); if (rec) stopRec(); else setPreview(!preview); return true; }
      if (e.key === "Escape" && (preview || rec)) { if (rec) stopRec(); else setPreview(false); return true; }
      if (grab && !typing) { const k = e.key.toLowerCase(); if (k === "escape") grab.end(false); else if (k === "enter" || k === " ") grab.end(true); else if (k === "x" || k === "y") grab.axis(k); e.preventDefault(); return true; }
      if (/^[grs]$/i.test(e.key) && !typing && !e.ctrlKey && !e.metaKey) { if (!layer) tip("Pick a part first (click it on the " + what + " or in " + (B ? "Parts" : "Layers") + ")"); else if (!key || key === "0:0") tip("Pick a point first (not the Front): the change belongs to that angle"); else startGrab(e.key.toLowerCase()); return true; }
      // (a slider or a list that has the focus keeps its own arrow / Page keys: Yaw, Pitch, the Quick setup angles)
      const at = (e.composedPath?.()[0] ?? e.target) as HTMLElement | null, own = at?.tagName === "SELECT" || (at?.tagName === "INPUT" && (at as HTMLInputElement).type === "range");
      if (own && /^(Arrow|Page|Home|End)/.test(e.key)) return false;
      if (/^Arrow/.test(e.key) && !typing && layer && key && key !== "0:0") { e.preventDefault(); ctx.push(); const [x, y] = key.split(":").map(Number), c = val(layer, x, y), d = e.shiftKey ? 0.05 : 0.01, D = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, -d], ArrowDown: [0, d] }[e.key]; putXf(key, layer, { ...pick(c), h: c.h, x: c.x + D[0], y: c.y + D[1] }); refresh(); return true; }
      if (/^Page(Up|Down)$/.test(e.key) && !typing && layer && key && key !== "0:0") { e.preventDefault(); const o = [...src.at(hx, hy).order], i = o.indexOf(layer), j = i + (e.key === "PageUp" ? 1 : -1); if (i >= 0 && j >= 0 && j < o.length) { ctx.push(); o.splice(i, 1); o.splice(j, 0, layer); putOrder(key, o); refresh(); tip(lab(layer) + (e.key === "PageUp" ? " one layer forward here" : " one layer back here")); } return true; }
      if ((e.key === "h" || e.key === "H") && !typing && layer && key && key !== "0:0") { ctx.push(); const [x, y] = key.split(":").map(Number), c = val(layer, x, y); putXf(key, layer, { ...pick(c), h: c.h >= 0.5 ? 0 : 1 }); refresh(); return true; }
      return false;
    },
    api: { select: selectPoint, layer: (n) => { layer = n; refresh(); }, tab: (t) => { tab = t; refresh(); }, angle: () => [hx, hy], state: () => ({ key, layer, preview, rec: !!rec }), setAngle: (a, b) => { key = null; hx = a; hy = b; live(); } },
  };
}
