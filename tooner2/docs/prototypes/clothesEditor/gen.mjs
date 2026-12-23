// Clothes Editor mockup (own art: every figure is drawn by the Character Creator engine, core/bodyCreator)
import { START_BODIES, drawView, KEY_VIEWS, setVal } from "./bc.mjs";
import fs from "fs";
const sb = (n) => structuredClone(START_BODIES.find((b) => b.n === n).p);
const put = (P, o) => { const Q = structuredClone(P); for (const [k, v] of Object.entries(o)) setVal(Q, k, v); return Q; };
// the outfit being edited: denim jacket (open) over a striped tee, pleated skirt, belt
const OUTFIT = { "top.kind": "jacket", "top.col": "#4a6fa5", "top.open": 0.42, "top.inner": "#f7f4ee", "top.neck": "crew", "top.sleeve": 0.96, "top.hem": 0.86, "top.cuff": "on", "top.acc": "#3a5a8a",
  "top.pattern": "plain", "bottom.type": "skirt", "bottom.col": "#c8463c", "bottom.len": 0.42, "bottom.flare": 0.55, "bottom.pattern": "vstripes", "bottom.patN": 14, "bottom.patW": 0.3, "bottom.acc": "#a8352d", "bottom.belt": "on" };
const lena = put(sb("Lena"), OUTFIT);
// a figure: the body drawn in one view, fitted into a box (w x h) with feet on the bottom
function fig(P, v, w, h, sel = false) {
  const r = drawView(P, v), H = P.H, s = Math.min((h - 14) / (H + 20), w / Math.max(H * 0.42, 2.3 * (Math.max(...r.S.torso.lv.map((l) => l.hw)) + P.arm.w[0] * 1.6))), tx = w / 2, ty = h - 8, S = r.S;
  const hw = Math.max(...S.torso.lv.map((l) => l.hw)) * 1.55, y0 = S.shY - 0.12 * S.T, y1 = S.shY + P.top.hem * S.T + 0.08 * S.T;
  const box = sel ? `<rect x="${-hw}" y="${y0}" width="${2 * hw}" height="${y1 - y0}" rx="8" fill="#3b82f61a" stroke="#3b82f6" stroke-width="${2 / s}" stroke-dasharray="${6 / s} ${4 / s}"/>` : "";
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><ellipse cx="${tx}" cy="${ty}" rx="${w * 0.32}" ry="5" fill="#0000001a"/><g transform="translate(${tx} ${ty}) scale(${s})">${r.svg}${box}</g></svg>`;
}
const css = `
*{box-sizing:border-box}body{margin:0;background:#0e0f12;font:13px/1.35 system-ui,Segoe UI,sans-serif;color:#e6e7ea}
.sheet{width:1680px;padding:22px}.h1{font-size:26px;font-weight:700;margin:4px 0 2px}.sub{color:#9095a0;margin-bottom:14px}
.win{border:1px solid #30343d;border-radius:10px;overflow:hidden;background:#15161a;box-shadow:0 10px 40px #0008}
.top{display:flex;align-items:center;gap:8px;padding:8px 12px;background:#1d1f25;border-bottom:1px solid #30343d}
.crumb{font-weight:600}.crumb i{color:#9095a0;font-style:normal}.chip{background:#24272f;border:1px solid #30343d;border-radius:14px;padding:3px 10px}
.b{background:#24272f;border:1px solid #30343d;border-radius:6px;padding:4px 10px;color:#e6e7ea;white-space:nowrap}.b.p{background:#2563eb;border-color:#3b82f6}.b.ok{background:#1f6f52;border-color:#36c08a}
.sp{flex:1}.main{display:grid;grid-template-columns:250px 1fr 340px;height:760px}
.left{border-right:1px solid #30343d;padding:10px;background:#18191e;overflow:hidden}.cap{color:#9095a0;font-size:11px;text-transform:uppercase;letter-spacing:.06em;margin:6px 0}
.lay{display:flex;align-items:center;gap:6px;padding:6px 7px;border:1px solid #30343d;border-radius:7px;margin-bottom:5px;background:#1d1f25}.lay.on{border-color:#3b82f6;background:#1c2740}
.sw{width:16px;height:16px;border-radius:4px;border:1px solid #0006}.lay .n{flex:1}.lay .m{color:#9095a0;font-size:11px}.ic{opacity:.75}
.grip{color:#5b606b}.note{color:#9095a0;font-size:11.5px;margin:6px 2px}
.centre{display:flex;flex-direction:column}.tools{display:flex;gap:6px;align-items:center;padding:8px 10px;border-bottom:1px solid #30343d;background:#1a1b20}
.stage{flex:1;background:radial-gradient(#f1efe9,#d9d6cf);position:relative;display:flex;justify-content:space-around;align-items:flex-end;padding:20px 10px 26px}
.vw{text-align:center;color:#555;font-size:11px}.sel{position:absolute;border:2px dashed #3b82f6;border-radius:8px;pointer-events:none}
.tag{position:absolute;background:#3b82f6;color:#fff;font-size:11px;padding:1px 6px;border-radius:4px}
.strip{border-top:1px solid #30343d;padding:8px 10px;background:#18191e}.pre{display:flex;gap:6px;flex-wrap:wrap}.pre span{background:#24272f;border:1px solid #30343d;border-radius:6px;padding:4px 8px}
.right{border-left:1px solid #30343d;background:#18191e;padding:10px;overflow:hidden}
.card{background:#1d1f25;border:1px solid #30343d;border-radius:8px;padding:8px 10px;margin-bottom:8px}.card h4{margin:0 0 6px;font-size:13px;display:flex;justify-content:space-between}
.row{margin:5px 0}.lab{display:flex;justify-content:space-between;color:#c9ccd3;font-size:12px}.trk{height:5px;background:#30343d;border-radius:3px;margin-top:4px;position:relative}
.trk i{position:absolute;left:0;top:0;bottom:0;background:#3b82f6;border-radius:3px}.trk b{position:absolute;top:-4px;width:12px;height:12px;border-radius:6px;background:#e6e7ea}
.seg{display:flex;gap:3px;flex-wrap:wrap;margin-top:4px}.seg span{background:#24272f;border:1px solid #30343d;border-radius:5px;padding:2px 7px;font-size:11.5px}.seg span.on{background:#2563eb;border-color:#3b82f6}
.cols{display:flex;gap:4px;margin-top:4px}.cols span{width:18px;height:18px;border-radius:4px;border:1px solid #0006}.cols span.on{outline:2px solid #3b82f6}
.grey{opacity:.45}.sec{display:grid;gap:16px;margin-top:18px}.g2{display:grid;grid-template-columns:1.35fr 1fr;gap:16px}
.box{background:#15161a;border:1px solid #30343d;border-radius:10px;padding:12px}.box h3{margin:0 0 4px;font-size:16px}.box .d{color:#9095a0;margin-bottom:8px}
.row5{display:flex;gap:4px;justify-content:space-between;background:radial-gradient(#f1efe9,#d9d6cf);border-radius:8px;padding:6px}
.lib{display:grid;grid-template-columns:repeat(6,1fr);gap:8px}.it{background:#1d1f25;border:1px solid #30343d;border-radius:8px;text-align:center;padding:4px;font-size:11.5px}
.it .th{background:radial-gradient(#f1efe9,#d9d6cf);border-radius:6px}ol,ul{margin:4px 0 0 18px;padding:0}li{margin:3px 0}.q{color:#ffd27a}
.fits{display:flex;justify-content:space-around;background:radial-gradient(#f1efe9,#d9d6cf);border-radius:8px;padding:8px 4px 2px}.fits div{text-align:center;color:#444;font-size:11.5px}
`;
const sl = (l, v, a = 0, b = 1, unit = "") => { const p = Math.max(0, Math.min(100, ((v - a) / (b - a)) * 100)); return `<div class="row"><div class="lab"><span>${l}</span><span>${v}${unit}</span></div><div class="trk"><i style="width:${p}%"></i><b style="left:calc(${p}% - 6px)"></b></div></div>`; };
const seg = (l, o, on) => `<div class="row"><div class="lab"><span>${l}</span></div><div class="seg">${o.map((x) => `<span class="${x === on ? "on" : ""}">${x}</span>`).join("")}</div></div>`;
const colr = (l, c, on) => `<div class="row"><div class="lab"><span>${l}</span></div><div class="cols">${c.map((x) => `<span class="${x === on ? "on" : ""}" style="background:${x}"></span>`).join("")}</div></div>`;
const lay = (sw, n, m, on, extra = "") => `<div class="lay${on ? " on" : ""}"><span class="grip">⋮⋮</span><span class="sw" style="background:${sw}"></span><span class="n">${n}<div class="m">${m}</div></span><span class="ic">👁</span><span class="ic">🔒</span>${extra}</div>`;

// ---- the window
const views = KEY_VIEWS.map((v) => `<div class="vw">${fig(lena, v, 200, 590, true)}<div>${v}°</div></div>`).join("");
const win = `<div class="win">
<div class="top"><span class="crumb">Character <i>›</i> 👗 Clothes Editor</span><span class="chip">Wearing: <b>Lena</b> ▾</span><span class="chip">Outfit: <b>Weekend</b> ▾</span>
<span class="sp"></span><button class="b">↶</button><button class="b">↷</button><button class="b">📂 Open</button><button class="b">💾 Save outfit</button><button class="b">📚 Library</button><button class="b p">👕 Put on another character…</button><button class="b ok">✔ Apply to Lena</button><button class="b">✕</button></div>
<div class="main">
 <div class="left"><div class="cap">Outfit layers · top = drawn on top</div>
  ${lay("#4a6fa5", "Denim jacket", "Jacket · open · cuffs", true)}
  ${lay("#f7f4ee", "Tee", "T-shirt · crew neck (under the jacket)", false)}
  ${lay("#c8463c", "Pleated skirt", "Skirt · knee · v-stripes · waistband", false)}
  ${lay("#8a6a4a", "Belt", "Detail of the skirt", false)}
  ${lay("#f2efe9", "Sneakers", "Shoes (C5 shapes)", false)}
  <button class="b" style="width:100%;margin-top:4px">＋ Add garment</button>
  <div class="note">Drag to change what is over what (tee tucked in / out, jacket over the skirt). 👁 hide, 🔒 lock. Right-click: duplicate, rename, save to the library, remove.</div>
  <div class="cap" style="margin-top:12px">Garment presets</div>
  <div class="note">Click = a new layer from a preset, then shape it: T-shirt · Shirt · Polo · Tank · Jacket · Blazer · Hoodie · Sweater · Coat · Vest · Dress · Skirt · Pants · Jeans · Shorts · Leggings · Overalls</div>
 </div>
 <div class="centre"><div class="tools"><button class="b">All 5</button><button class="b">One ◀ ▶</button><span class="sep"></span><button class="b">◐ Without this garment</button><button class="b">◑ Body only</button><button class="b">🔍 Zoom</button><span class="sp"></span><button class="b">✎ Fix this view</button><button class="b">🎲 Colours</button><button class="b">👪 Variations</button></div>
  <div class="stage">${views}<div class="tag" style="left:12px;top:10px">Selected: Denim jacket (blue box in every view)</div></div>
  <div class="strip"><div class="cap" style="margin:0 0 5px">Colours of this outfit · click = change everywhere it is used</div><div class="cols">${["#4a6fa5", "#3a5a8a", "#f7f4ee", "#c8463c", "#a8352d", "#8a6a4a", "#f2efe9"].map((c) => `<span style="background:${c};width:26px;height:22px"></span>`).join("")}</div></div>
 </div>
 <div class="right">
  <div class="card"><h4><span>👕 Denim jacket</span><span>📖</span></h4>${seg("Kind", ["T-shirt", "Shirt", "Jacket", "Hoodie", "Sweater", "Coat"], "Jacket")}${sl("Length (hem)", 0.86)}${sl("Fit: tight → loose", 0.35)}</div>
  <div class="card"><h4><span>Neck &amp; opening</span><span>↺</span></h4>${seg("Collar", ["None", "Collar", "Lapels", "Hood"], "Lapels")}${sl("Open front", 0.42)}${seg("Closes with", ["Open", "Buttons", "Zip"], "Buttons")}</div>
  <div class="card"><h4><span>Sleeves</span><span>↺</span></h4>${sl("Sleeve length", 0.96)}${sl("Sleeve width", 0.4)}${seg("Cuff", ["None", "Band", "Rolled up"], "Band")}</div>
  <div class="card"><h4><span>Pattern &amp; colour</span><span>↺</span></h4>${colr("Main colour", ["#4a6fa5", "#2b4f8a", "#242226", "#7a6a5a", "#c8302c", "#f7f4ee"], "#4a6fa5")}${seg("Pattern", ["Plain", "Stripes", "V-stripes", "Band", "Checks", "Dots", "Own picture"], "Plain")}</div>
  <div class="card"><h4><span>Details</span><span>↺</span></h4><div class="seg"><span class="on">2 pockets</span><span>Chest pocket</span><span class="on">Seams</span><span>Patch</span><span>Print / logo…</span></div></div>
  <div class="card grey"><h4><span>〰 Swing (spring)</span><span>later</span></h4><div class="note" style="margin:0">Spring / follow-through on the hem: the animation step, after face, body and clothes.</div></div>
 </div>
</div></div>`;

// ---- any character: the same outfit put on other bodies (fitted to each body)
const OUT2 = { ...OUTFIT };
const fits = ["Big Mo", "Nico", "Theo", "Marco", "Aunt Vee", "Tess"].map((n) => { const P = put(sb(n), OUT2); return `<div>${fig(P, 45, 150, 250)}<div>${n}</div></div>`; }).join("");
// ---- library thumbs
const LIB = [["Weekend", "Lena", OUTFIT], ["School", "Tess", { "top.kind": "shirt", "top.neck": "collar", "top.col": "#f7f4ee", "top.sleeve": 0.3, "bottom.type": "skirt", "bottom.col": "#2b4f8a", "bottom.len": 0.4, "bottom.flare": 0.4, "bottom.pattern": "vstripes", "bottom.patN": 12, "bottom.acc": "#24426f" }],
  ["Sailor", "Nico", { "top.kind": "tee", "top.pattern": "stripes", "top.col": "#f7f4ee", "top.acc": "#2b4f8a", "top.patN": 6, "top.sleeve": 0.5, "bottom.type": "pants", "bottom.col": "#2b4f8a" }],
  ["Gym hoodie", "Theo", { "top.kind": "hoodie", "top.col": "#7a8f6a", "top.sleeve": 1, "top.hem": 0.9, "top.acc": "#f7f4ee", "bottom.type": "shorts", "bottom.col": "#242226", "bottom.len": 0.4 }],
  ["Office", "Dad", { "top.kind": "jacket", "top.col": "#3a3a44", "top.open": 0.35, "top.inner": "#f7f4ee", "top.sleeve": 1, "top.hem": 0.9, "bottom.col": "#3a3a44", "bottom.len": 0.95 }],
  ["Party dress", "Mom", { "top.col": "#8a5a8f", "top.neck": "v", "top.sleeve": 0.15, "top.hem": 1, "bottom.type": "dress", "bottom.len": 0.5, "bottom.flare": 0.8, "top.pattern": "plain" }]];
const lib = LIB.map(([n, c, o]) => `<div class="it"><div class="th">${fig(put(sb(c), o), 0, 150, 210)}</div><b>${n}</b><div style="color:#9095a0">outfit · 3-4 garments</div></div>`).join("");

const html = `<html><head><meta charset="utf-8"><style>${css}</style></head><body><div class="sheet">
<div class="h1">👗 Clothes Editor — mockup (waiting for your OK)</div><div class="sub">One window to change a character's clothes or make new ones, on any character. Every figure here is drawn by the Character Creator engine (own art), not a picture.</div>
${win}
<div class="sec"><div class="g2">
 <div class="box"><h3>👕 Works on any character</h3><div class="d">"Put on another character…" fits the same outfit to each body: every garment is made on that body's hidden 3D stand-in, so it follows its shape in all 5 views (Weekend outfit, 45° view).</div><div class="fits">${fits}</div></div>
 <div class="box"><h3>How it works</h3><ul>
  <li><b>Outfit = layers</b> of garments (jacket over tee over skirt...). Each garment = a kind + sliders, drawn on the body in all 5 key views with the same points per view (turning morphs), as C4 already does.</li>
  <li><b>Edit</b>: pick a layer, change its sliders; the 5 views redraw live. <b>✎ Fix this view</b> = move points of that garment in one view (FFD), kept on top of the sliders.</li>
  <li><b>New garment</b>: ＋ Add garment / a preset, then shape it. Save it or the whole outfit to the <b>📚 Library</b>.</li>
  <li><b>Any character</b>: characters made in the Character Creator use their body directly. <span class="q">Other characters (drawn / imported, e.g. Max, Mia, stick person): a body stand-in is fitted to their bones first (needs your choice, below).</span></li>
  <li><b>On the rig</b>: each garment becomes layers in the character's parts (torso, arms, legs, skirt on the hips), as C4; ✔ Apply keeps pose, keys and motions.</li>
 </ul></div>
</div>
<div class="box"><h3>📚 Clothes library</h3><div class="d">Saved outfits and single garments; click = put it on the character (fitted to its body); drag a single garment onto the layers list to add it.</div><div class="lib">${lib}</div></div>
<div class="g2"><div class="box"><h3>Build order (after your OK)</h3><ol>
 <li><b>E1</b> engine: outfit = a list of garments (several tops over each other, inner / outer), garment kinds + presets; old bodies convert to a 2-garment outfit.</li>
 <li><b>E2</b> the Clothes Editor window: layers list, garment cards, live 5 views, Without this garment / Body only.</li>
 <li><b>E3</b> library: save / open outfits and garments, put on another Character Creator character.</li>
 <li><b>E4</b> new kinds and details: sweater, coat, vest, polo, leggings, overalls, checks, dots, own picture, pockets, seams, print.</li>
 <li><b>E5</b> ✎ Fix this view (per-view point edits on a garment) + guides.</li>
 <li><b>E6</b> any character: fit a body stand-in to a drawn / imported character's bones so clothes can go on it.</li>
</ol></div>
<div class="box"><h3 class="q">Questions for you</h3><ol>
 <li>Should the Clothes Editor be its own window (as shown), or a <b>👗 Clothes</b> tab inside the Character Creator?</li>
 <li>For drawn / imported characters (not made in the Character Creator): is fitting a body to their bones (E6) wanted now, or only Character Creator characters at first?</li>
 <li>Anything missing from the garment list or the details (e.g. scarves, belts as their own garment, socks, gloves)?</li>
</ol><div class="note" style="margin-top:8px">Shoes and hands stay in C5; hats / hair in C6; spring swing comes with the animation step.</div></div></div>
</div></div></body></html>`;
fs.writeFileSync(new URL("./mockup.html", import.meta.url), html);
console.log("ok");
