// @ts-nocheck
// Face Creator window (Character › Face): the approved mockup v3 UI in the app (full screen, scoped under .fcx), plus Human / Creature
// modes (owner 2026-12-21: the main creator is human only; creatures have their own settings, start faces and 🎲), the per-part FFD
// lattice and Apply to character. Plain DOM like the mockup: the window builds and binds its own controls.
import { mountTurn } from "./faceTurnUI";
import { engine, HUMAN_STARTS, CREATURE_STARTS, randomHuman, randomCreature, latticeZero, latticeUsed } from "../core/faceCreator";

export const CRE_ICON: Record<string, string> = { "Skin & rot": "🧟", "Eyes FX": "👁", "Mouth & teeth": "🦷", "Horns & ears": "😈", Blood: "🩸", "Ghost & aura": "👻", "More (lines, position, art)": "✎" };
export const CRE_GROUPS: { n: string; keys: string[] }[] = [
  { n: "Skin & rot", keys: ["skin", "sockets", "socketCol", "veinsFace", "veinFaceCol", "cracks", "spots", "spotCol", "stitches"] },
  { n: "Eyes FX", keys: ["sclera", "eyeCol", "pupil", "pupilShape", "pupilCol", "irisGlowIn", "irisGlowOut", "irisGlowR", "irisGlowCol", "pupilGlowIn", "pupilGlowOut", "pupilGlowR", "pupilGlowCol", "eyeGlow", "eyeGlowCol", "veins", "veinCol"] },
  { n: "Mouth & teeth", keys: ["mouthOpen", "openRound", "mouthIn", "teethH", "teethN", "teethSharp", "fangs", "lowerTeeth", "teethRand", "teethCrooked", "teethMissing", "teethDirt", "gums", "tongueSize", "tongueOut", "insideCol", "teethCol", "gumCol", "tongueCol", "lipCol"] },
  { n: "Horns & ears", keys: ["horns", "hornSize", "hornCol", "earStyle", "earSize", "earOut", "earPoint", "earSharp"] },
  { n: "Blood", keys: ["blood", "bloodFrom", "bloodCol"] },
  { n: "Ghost & aura", keys: ["ghost", "aura", "auraCol"] },
];
export const FC_CSS = '.fcx{--bg:#15161a;--pan:#1d1f25;--pan2:#24272f;--line:#30343d;--tx:#e6e7ea;--mut:#9095a0;--acc:#3b82f6;--acc2:#2563eb;--ok:#36c08a;--warn:#e5484d}\n.fcx *{box-sizing:border-box}\n\n.fcx{background:var(--bg);color:var(--tx);font:13px/1.35 "Segoe UI",system-ui,sans-serif;display:flex;flex-direction:column;user-select:none;overflow:hidden}\n.fcx button{font:inherit;color:inherit;background:var(--pan2);border:1px solid var(--line);border-radius:6px;padding:5px 9px;cursor:pointer}\n.fcx button:hover{border-color:#4a5060}\n.fcx button.on{background:var(--acc2);border-color:var(--acc)}\n.fcx #fc-top{display:flex;align-items:center;gap:6px;padding:7px 10px;background:var(--pan);border-bottom:1px solid var(--line)}\n.fcx #fc-top h1{font-size:14px;margin:0 10px 0 2px;font-weight:600}\n.fcx #fc-top h1 small{color:var(--mut);font-weight:400;margin-left:6px}\n.fcx #fc-top .sp{flex:1}\n.fcx #fc-top .tab{border-radius:6px 6px 0 0;border-bottom:none;background:transparent;color:var(--mut)}\n.fcx #fc-top .tab.on{background:var(--pan2);color:var(--tx);border-color:var(--line)}\n.fcx #fc-top .tab.off{opacity:.45;cursor:default}\n.fcx #fc-main{flex:1;display:flex;min-height:0}\n.fcx #fc-rail{width:176px;background:var(--pan);border-right:1px solid var(--line);padding:8px;display:flex;flex-direction:column;gap:3px;overflow:auto}\n.fcx .sec{display:flex;align-items:center;gap:8px;text-align:left;border:1px solid transparent;background:transparent;padding:7px 8px}\n.fcx .sec .ic{width:20px;text-align:center}\n.fcx .sec .nm{flex:1}\n.fcx .sec .ct{background:#3a3f4b;border-radius:9px;padding:0 6px;font-size:11px;color:#cfd3da}\n.fcx .sec.on{background:var(--pan2);border-color:var(--line)}\n.fcx .sec.on .nm{color:#fff;font-weight:600}\n.fcx #fc-centre{flex:1;display:flex;flex-direction:column;min-width:0}\n.fcx #fc-tools{display:flex;gap:5px;align-items:center;padding:7px 10px;border-bottom:1px solid var(--line);white-space:nowrap;overflow-x:auto}\n.fcx #fc-tools button{padding:5px 8px}\n.fcx #fc-tools .sep{width:1px;height:20px;background:var(--line);margin:0 3px}\n.fcx #fc-stage{flex:1;position:relative;min-height:0;display:flex;align-items:center;justify-content:center;gap:12px;padding:10px;background:radial-gradient(ellipse at 50% 40%,#2b2e36,#191b20 70%)}\n.fcx #fc-canvas{position:relative;height:100%;aspect-ratio:400/470;max-width:100%}\n.fcx #fc-face,.fcx #fc-hand{position:absolute;inset:0;width:100%;height:100%}\n.fcx #fc-face svg{width:100%;height:100%;display:block}\n.fcx #fc-hand{overflow:visible;pointer-events:none}\n.fcx #fc-hand .hd{pointer-events:all}\n.fcx #fc-face [data-part]{cursor:move}\n.fcx #fc-face [data-part]:hover{filter:drop-shadow(0 0 2px #3b82f6)}\n.fcx .hd .hit{fill:transparent;cursor:grab}\n.fcx .hd .dot{fill:#fff;stroke:var(--acc2);stroke-width:2;pointer-events:none}\n.fcx .hd .ghost{fill:none;stroke:#fff;stroke-width:1;opacity:.35;pointer-events:none}\n.fcx .hd:hover .dot{fill:var(--acc)}\n.fcx #fc-tip{position:absolute;left:50%;top:12px;transform:translateX(-50%);background:#000a;padding:4px 10px;border-radius:12px;opacity:0;transition:opacity .15s;pointer-events:none}\n.fcx #fc-refImg{display:none;height:100%;max-width:45%;object-fit:contain;border-radius:6px;border:1px solid var(--line)}\n.fcx #fc-stage.hasref #fc-refImg{display:block}\n.fcx #fc-stage.over #fc-refImg{position:absolute;max-width:none;left:50%;transform:translateX(-50%);pointer-events:none;z-index:2;border:none}\n.fcx #fc-refBar{display:none;gap:6px;align-items:center;position:absolute;right:12px;top:10px;background:#000a;padding:4px 6px;border-radius:8px;z-index:3}\n.fcx #fc-strip{border-top:1px solid var(--line);background:var(--pan);padding:6px 10px 8px}\n.fcx #fc-strip .t{color:var(--mut);font-size:12px;margin-bottom:4px}\n.fcx #fc-strip .t b{color:var(--tx);font-weight:600}\n.fcx #fc-starts{display:flex;gap:6px;overflow-x:auto;padding-bottom:2px}\n.fcx .st{padding:3px;display:flex;flex-direction:column;align-items:center;gap:1px;min-width:94px;background:#d9d3c8;color:#222;border:2px solid transparent}\n.fcx .st.on{border-color:var(--acc)}\n.fcx .st span{font-size:11px}\n.fcx .st svg{display:block}\n.fcx #fc-panel{width:340px;background:var(--pan);border-left:1px solid var(--line);overflow:auto;padding:8px}\n.fcx .card{background:var(--pan2);border:1px solid var(--line);border-radius:8px;padding:6px 10px 8px;margin-bottom:8px}\n.fcx .card .ch{display:flex;align-items:center;gap:6px;font-weight:600;padding:2px 0 6px;border-bottom:1px solid var(--line);margin-bottom:4px}\n.fcx .card .ch span{flex:1}\n.fcx .card .ch small{color:var(--mut);font-weight:400}\n.fcx .card .ch .gd,.fcx .card .ch .mini{padding:1px 6px}\n.fcx .glob{border-color:#3b4a66;background:#222a38}\n.fcx .row{padding:5px 0 3px}\n.fcx .row .lab{display:flex;justify-content:space-between;align-items:center}\n.fcx .row .val{font-weight:500;color:var(--mut);font-variant-numeric:tabular-nums}\n.fcx .row.mod .val{color:#8fb7ff}\n.fcx .trk{position:relative;height:18px;display:flex;align-items:center}\n.fcx .trk .def{position:absolute;top:3px;width:2px;height:12px;background:#596071;margin-left:-1px;pointer-events:none}\n.fcx input[type=range]{-webkit-appearance:none;appearance:none;width:100%;height:4px;border-radius:2px;background:linear-gradient(90deg,var(--acc) var(--p),#3a3f4b var(--p));outline:none;position:relative}\n.fcx input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;width:14px;height:14px;border-radius:50%;background:#fff;border:2px solid var(--acc2);cursor:pointer}\n.fcx input[type=range]::-moz-range-thumb{width:12px;height:12px;border-radius:50%;background:#fff;border:2px solid var(--acc2)}\n.fcx .ends{display:flex;justify-content:space-between;font-size:10.5px;color:#737a87;margin-top:-1px}\n.fcx .seg{display:flex;gap:3px;margin-top:4px;flex-wrap:wrap}\n.fcx .seg button{flex:1;padding:4px 4px;font-size:12px}\n.fcx .grid{display:grid;grid-template-columns:repeat(3,1fr);gap:3px;margin-top:4px}\n.fcx .grid button{padding:4px 2px;font-size:12px}\n.fcx .sw{display:flex;flex-wrap:wrap;gap:4px;margin-top:4px}\n.fcx .sw button{width:22px;height:22px;padding:0;border-radius:50%;border:2px solid #0006}\n.fcx .sw button.on{outline:2px solid #fff;outline-offset:1px}\n.fcx input[type=color]{width:30px;height:20px;border:none;background:none;padding:0}\n.fcx #fc-notes{display:flex;gap:8px;padding:6px 10px;background:#111216;border-top:1px solid var(--line);font-size:12px;color:#b8bcc6}\n.fcx #fc-notes div{flex:1}\n.fcx #fc-notes b{display:inline-block;background:var(--warn);color:#fff;border-radius:50%;width:17px;height:17px;text-align:center;font-size:11px;line-height:17px;margin-right:5px}\n.fcx #fc-side{width:350px;display:flex;flex-direction:column;background:var(--pan);border-left:1px solid var(--line)}\n.fcx #fc-side #fc-panel{width:auto;border-left:none;flex:1}\n.fcx #fc-findbox{padding:8px 8px 0}\n.fcx #fc-find{width:100%;background:#111318;border:1px solid var(--line);border-radius:6px;color:var(--tx);padding:7px 10px;font:inherit}\n.fcx .sub{font-weight:600;color:#cfd6e4;background:#2c303a;margin:8px -10px 2px;padding:5px 10px;cursor:pointer;font-size:12.5px;letter-spacing:.2px}\n.fcx .sub.cl{color:#9aa1ad}\n.fcx .subb.cl{display:none}\n.fcx .seg.small{margin:2px 0 4px}\n.fcx .seg.small button{padding:3px 4px;font-size:11.5px}\n.fcx .hairgrid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px;margin-top:4px}\n.fcx .hth{padding:2px;background:#d9d3c8;color:#222;display:flex;flex-direction:column;align-items:center;font-size:10px;line-height:1.1;border:2px solid transparent}\n.fcx .hth.on{border-color:var(--acc)}\n.fcx .hth svg{display:block;width:100%;height:auto}\n.fcx .sw .auto{width:auto;height:22px;border-radius:11px;padding:0 7px;font-size:11px;background:#30343d}\n.fcx .artbox{display:flex;gap:6px;align-items:center;margin-top:4px}\n.fcx .artbox img{width:44px;height:44px;object-fit:contain;background:#fff3;border-radius:4px}\n.fcx .artbox .wide{flex:1;border-style:dashed}\n.fcx .lpad{width:100%;height:auto;aspect-ratio:1.29;border-radius:6px;margin:4px 0;touch-action:none;display:block}\n.fcx .pad{width:100%;height:110px;border-radius:6px;cursor:crosshair;margin:4px 0;touch-action:none;background:#f2e6da}\n.fcx .empty{color:var(--mut)}\n.fcx #fc-fam{position:fixed;inset:0;background:#000a;display:none;align-items:center;justify-content:center;z-index:20}\n.fcx #fc-famIn{background:var(--pan);border:1px solid var(--line);border-radius:10px;width:min(1240px,96vw);height:min(760px,92vh);display:flex;overflow:hidden}\n.fcx .famL{width:300px;padding:12px;border-right:1px solid var(--line);overflow:auto}\n.fcx .ft{font-weight:600;font-size:15px;margin-bottom:8px}\n.fcx .fbase{background:#d9d3c8;border-radius:8px;display:flex;flex-direction:column;align-items:center;color:#333;padding:4px;margin-bottom:8px}\n.fcx .fbase small{font-size:11px}\n.fcx .lk{display:grid;grid-template-columns:1fr 1fr;gap:2px 6px;font-size:12px;margin-bottom:8px}\n.fcx .lk b{grid-column:1/3;margin-bottom:2px}\n.fcx .famR{flex:1;padding:12px;display:grid;grid-template-columns:repeat(6,1fr);gap:8px;overflow:auto;align-content:start}\n.fcx .fv{background:#d9d3c8;padding:2px;border:2px solid transparent}\n.fcx .fv.on{border-color:var(--acc)}\n.fcx .fv svg{width:100%;height:auto;display:block}\n.fcx .fhint{grid-column:1/-1;color:var(--mut);font-size:12px}\n.fcx .vr{display:flex;align-items:center;gap:4px}\n.fcx .mul{padding:0 5px;font-size:10.5px;line-height:16px;border-radius:4px;color:var(--mut)}\n.fcx .mul.on{color:#fff}\n.fcx .num{width:58px;background:transparent;border:1px solid transparent;border-radius:4px;color:var(--mut);font:inherit;font-weight:500;text-align:right;padding:0 2px}\n.fcx .num:hover,.fcx .num:focus{border-color:var(--line);background:#111318;outline:none;color:var(--tx)}\n.fcx .row.mod .num{color:#8fb7ff}\n.fcx .mulsel{color:var(--mut);font-size:12px;display:flex;align-items:center;gap:4px}\n.fcx .mulsel select{background:var(--pan2);color:var(--tx);border:1px solid var(--line);border-radius:5px;padding:3px}\n.fcx{position:fixed;inset:0;z-index:950;height:100vh;width:100vw}\n.fcx .sep2{width:10px}\n.fcx #fc-what{background:var(--pan2);color:var(--tx);border:1px solid var(--line);border-radius:6px;padding:5px 6px;font:inherit}\n.fcx .seg button,.fcx .grid button{min-width:0;white-space:normal;line-height:1.15}\n.fcx input[type=color]{cursor:pointer}\n.fcx #fc-top #fc-close{padding:5px 11px}\n.fcx #fc-ffdbar select{background:var(--pan2);color:var(--tx);border:1px solid var(--line);border-radius:5px;padding:3px}\n.fcx #fc-ffdbar b{color:#8fb7ff;font-weight:600}\n.fcx.cre #fc-rail .sec.on{border-color:#6a3a7a;background:#2a2230}\n.fcx #fc-hand .fp .dot{fill:#fff;stroke:#3b82f6}\n';
export const FC_HTML = '\n<div id="fc-top">\n  <h1>🙂 Face Creator <small>Character › Face · front</small></h1>\n  <button class="tab on" data-mode="human" title="Human faces: every slider, start face and 🎲 Random makes a human face">🙂 Human face</button><button class="tab" data-mode="creature" title="Creatures: their own settings, start faces and 🎲 Random, on top of the human face">🧟 Creature</button><button class="tab" data-view="turn" title="Turn the face: angle points, Preview / Record, masks (as Cartoon Animator)">🔄 360 Turn</button><button class="tab off" title="Later step">Expressions (later)</button>\n  <span class="sp"></span>\n  <button id="fc-load">📂 Open face</button><button id="fc-save">💾 Save face</button><button id="fc-svg">⬇ Export SVG</button><span class="sep2"></span><button id="fc-new" title="A new stick person with this face as its head (360-ready layers)">➕ New character</button><select id="fc-what" title="Whole head = skin, hair, ears and features; Face only = eyes, brows, nose and mouth (for a cup, a box, a tree...)"><option value="head">Whole head</option><option value="features">Face only</option></select><button id="fc-apply" class="on" title="Put this face on the character as its head">✔ Apply to character</button><button id="fc-close" title="Close (Esc)">✕</button>\n</div>\n<div id="fc-main">\n  <nav id="fc-rail"></nav>\n  <section id="fc-centre">\n    <div id="fc-tools">\n      <button id="fc-undo" title="Undo (Ctrl+Z)">↶</button><button id="fc-redo" title="Redo (Ctrl+Y)">↷</button><span class="sep"></span>\n      <button id="fc-rnd" title="A random human face">🎲 Random</button><button id="fc-rndAll" title="A new random face with a random creature on it" style="display:none">🎲 Face + creature</button><button id="fc-rst" title="Reset all">↺ Reset</button><button id="fc-fambtn" title="Lock parts of this face and make look-alike characters">👪 Look-alikes</button><span class="sep"></span>\n      <button id="fc-hnd" class="on" title="Drag the dots on the face">✥ Handles</button><button id="fc-sym" class="on" title="Symmetry on: both sides move together">⇋ Symmetry</button>\n      <button id="fc-cmp" title="Hold to see the default face">◐ Compare</button><span class="sep"></span><button id="fc-ffd" title="FFD: click a part, drag the lattice points to bend it (stays on the part when sliders change)">▦ FFD</button><span id="fc-ffdbar" style="display:none;align-items:center;gap:5px">Part: <b id="fc-ffdpart">click a part</b><select id="fc-ffdn" title="Lattice points"><option value="2">3×3</option><option value="3" selected>4×4</option><option value="4">5×5</option><option value="7">8×8</option></select><button id="fc-ffdreset" title="Take the bend off this part">↺ Part</button><button id="fc-ffdall" title="Take every bend off">↺ All</button></span><span class="sep"></span>\n      <button id="fc-refBtn" title="Put your reference picture next to or over the face">🖼 Reference</button><span class="sep"></span><label class="mulsel" title="Make every slider reach further">Slider range <select id="fc-mulAll"><option value="1">×1</option><option value="2">×2</option><option value="5">×5</option><option value="10">×10</option></select></label>\n    </div>\n    <div id="fc-stage">\n      <img id="fc-refImg" alt="">\n      <div id="fc-canvas"><div id="fc-face"></div><svg id="fc-hand"></svg></div>\n      <div id="fc-tip"></div>\n      <div id="fc-refBar"><button data-m="side" class="on">Side by side</button><button data-m="over">Over</button><input id="fc-refOp" type="range" min="0.1" max="0.9" step="0.05" value="0.5" style="--p:50%;width:80px"><button id="fc-refX">✕</button></div>\n    </div>\n    <div id="fc-strip"><div class="t"><b>Start from</b> — each one is only slider values; pick one, then change anything.</div><div id="fc-starts"></div></div>\n  </section>\n  <aside id="fc-side"><div id="fc-findbox"><input id="fc-find" type="text" placeholder="🔍 Find a setting (e.g. teeth, glow, hat)…"></div><div id="fc-panel"></div></aside>\n</div>\n<div id="fc-notes">\n  <div><b>1</b>Drag any part on the face to move it (wheel = size, Alt+wheel = rotate, double-click = reset). Every slider: ×1/×2/×5/×10 range or type any value.</div>\n  <div><b>2</b>▦ FFD: click a part, drag the lattice points to bend it into place; the bend stays when you change sliders and goes onto the character.</div>\n  <div><b>3</b>🧟 Creature is its own mode (its own settings, start faces and 🎲). ✔ Apply puts the face on the character as named head layers, ready to turn in 360.</div>\n</div>\n<input id="fc-refFile" type="file" accept="image/*" hidden><input id="fc-loadFile" type="file" accept=".json" hidden><div id="fc-fam"><div id="fc-famIn"></div></div>\n';

export function mountFaceCreator(root, opts) {
'use strict';
const E = engine(), FC = { SCHEMA: E.S, BY: E.BY, GROUPS: E.GROUPS, ICON: E.ICON, HAIR: E.HAIR, defaults: E.defaults, render: E.render, handles: E.handles, X: E }, S = FC.SCHEMA, BY = FC.BY, X = FC.X, ICON = Object.assign({}, FC.ICON, CRE_ICON);
// Human / Creature (owner 2026-12-21): the main creator is human faces only; creatures are their own mode with their own settings,
// start faces and 🎲 randomizer
let mode = opts.P && opts.P.kind === 'creature' ? 'creature' : 'human';
const HUMAN_GROUPS = FC.GROUPS.filter(g => g !== 'Global' && g !== 'Creature FX');
const CRE_SET = new Set(X.CREATURE_KEYS);
const creList = g => { const used = new Set(CRE_GROUPS.flatMap(c => c.keys)); const keys = g === 'More (lines, position, art)' ? S.filter(s => s.grp === 'Creature FX' && !used.has(s.k)).map(s => s.k) : (CRE_GROUPS.find(c => c.n === g) || { keys: [] }).keys; return keys.map(k => BY[k]).filter(Boolean).map((s, i) => (i === 0 ? s : Object.assign({}, s, { h: undefined }))); };
const GROUPS_NOW = () => (mode === 'creature' ? CRE_GROUPS.map(c => c.n).concat(['More (lines, position, art)']) : HUMAN_GROUPS);
const inGroup = g => (mode === 'creature' ? creList(g) : S.filter(s => s.grp === g));
const START_NOW = () => (mode === 'creature' ? CREATURE_STARTS : HUMAN_STARTS);
let ffdOn = false, ffdN = 3, other = null, lashTab = 'up', skinEdit = false, skinSel = 0, lastG = null, shadeDraw = false, shadeSel = 0, hlTool = 'draw', hlSel = -1;
const LOCKS = [
  { n: 'Face shape', test: s => s.grp === 'Head' && s.t !== 'c' }, { n: 'Eyes', test: s => s.grp === 'Eyes' && s.t !== 'c' }, { n: 'Brows', test: s => s.grp === 'Brows' && s.t !== 'c' },
  { n: 'Nose', test: s => s.grp === 'Nose' && s.t !== 'c' }, { n: 'Mouth', test: s => s.grp === 'Mouth' && s.t !== 'c' }, { n: 'Ears', test: s => s.grp === 'Ears' && s.t !== 'c' },
  { n: 'Hair style', test: s => s.grp === 'Hair' && s.t !== 'c' }, { n: 'Facial hair', test: s => s.grp === 'Facial hair' && s.t !== 'c' }, { n: 'Accessories & marks', test: s => s.grp === 'Marks & accessories' },
  { n: 'Creature FX', test: s => s.grp === 'Creature FX' }, { n: 'Skin colour', test: s => s.k === 'skin' }, { n: 'Hair colour', test: s => ['hairCol', 'browCol', 'beardCol', 'hairHi'].includes(s.k) },
  { n: 'Eye colour', test: s => s.grp === 'Eyes' && s.t === 'c' }, { n: 'Shading & lines', test: s => s.grp === 'Colour & shading' }, { n: 'Age', test: s => s.k === 'age' }, { n: 'Gender', test: s => s.k === 'gender' },
];

let mulAll = 1, mulRow = {}, sel = null;
let P = Object.assign(FC.defaults(), opts.P ? JSON.parse(JSON.stringify(opts.P)) : {}), cur = mode === 'creature' ? CRE_GROUPS[0].n : 'Head', hist = [], fut = [], showHandles = true, refImg = null, refMode = 'side', refOp = 0.5, startIdx = -1, query = '', closed = new Set(), hairSex = 'all', hairLvl = 'all';
let famLocks = new Set(['Skin colour', 'Hair colour', 'Eye colour', 'Shading & lines', 'Creature FX', 'Gender', 'Face shape']), famAmt = 0.45, famCol = 0.35, famAge = 0.3, famRes = [], famBase = null;
const $ = s => root.querySelector(s);
const clone = o => JSON.parse(JSON.stringify(o));
const snap = () => JSON.stringify(P);
function push() { hist.push(snap()); if (hist.length > 200) hist.shift(); fut = []; }
function undo() { if (!hist.length) return; fut.push(snap()); P = JSON.parse(hist.pop()); all(); }
function redo() { if (!fut.length) return; hist.push(snap()); P = JSON.parse(fut.pop()); all(); }
const MULS = [1, 2, 5, 10];
function rangeOf(s) {
  const m = mulRow[s.k] || mulAll; let a = s.a, b = s.b;
  if (m !== 1) { a = s.d - (s.d - s.a) * m; b = s.d + (s.b - s.d) * m; if ((s.a0 ?? s.a) >= 0) a = Math.max(a, 0); }
  if (s.min != null) a = Math.max(a, s.min); if (s.max != null) b = Math.min(b, s.max);
  if (s.step === 1) { a = Math.round(a); b = Math.round(b); }
  return { a, b, m };
}
const hardClamp = (s, v) => { if (s.min != null) v = Math.max(v, s.min); if (s.max != null) v = Math.min(v, s.max); if ((s.a0 ?? s.a) >= 0 && v < 0) v = 0; return v; };
const fmt = (s, v) => (s.step === 1 ? String(Math.round(v)) : Math.abs(v) >= 10 ? v.toFixed(0) : v.toFixed(2));
const isMod = s => JSON.stringify(P[s.k]) !== JSON.stringify(s.d);
const visible = s => (!s.vis || s.vis(P)) && (mode === 'creature' || !CRE_SET.has(s.k));

function rail() {
  $('#fc-rail').innerHTML = GROUPS_NOW().map(g => { const c = inGroup(g).filter(isMod).length; return `<button class="sec${g === cur && !query ? ' on' : ''}" data-g="${g}"><span class="ic">${ICON[g]}</span><span class="nm">${g}</span>${c ? `<span class="ct">${c}</span>` : ''}</button>`; }).join('');
  root.querySelectorAll('#fc-rail .sec').forEach(b => (b.onclick = () => { cur = b.dataset.g; query = ''; $('#fc-find').value = ''; rail(); panel(); $('#fc-panel').scrollTop = 0; }));
}
function ctl(s) {
  const v = P[s.k], mod = isMod(s) ? ' mod' : '';
  if (s.t === 'r') {
    const Rg = rangeOf(s), pct = Math.max(0, Math.min(100, (v - Rg.a) / (Rg.b - Rg.a) * 100)), dpct = (s.d - Rg.a) / (Rg.b - Rg.a) * 100;
    return `<div class="row${mod}" data-k="${s.k}"><div class="lab"><span>${s.l}</span><span class="vr"><button class="mul${Rg.m > 1 ? ' on' : ''}" title="Range multiplier: click for ×1 / ×2 / ×5 / ×10">×${Rg.m}</button><input class="val num" type="number" step="any" value="${fmt(s, v)}" title="Type any value"></span></div><div class="trk"><i class="def" style="left:${dpct}%"></i><input type="range" min="${Rg.a}" max="${Rg.b}" step="${s.step || 0.01}" value="${v}" style="--p:${pct}%"></div><div class="ends"><span>${s.lo}</span><span>${s.hi}</span></div></div>`;
  }
  if (s.t === 's') { const oo = mode === 'creature' ? s.o : s.o.filter(o => !(X.CREATURE_OPTS[s.k] || []).includes(o)); return `<div class="row${mod}" data-k="${s.k}"><div class="lab"><span>${s.l}</span></div><div class="${oo.length <= 4 ? 'seg' : 'grid'}">${oo.map(o => `<button class="${o === v ? 'on' : ''}" data-v="${o}">${o}</button>`).join('')}</div></div>`; }
  if (s.t === 'c') return `<div class="row${mod}" data-k="${s.k}"><div class="lab"><span>${s.l}</span><input type="color" value="${v || '#888888'}"></div><div class="sw">${s.auto ? `<button class="auto${!v ? ' on' : ''}" data-v="">auto</button>` : ''}${s.sw.map(c => `<button class="${c === v ? 'on' : ''}" data-v="${c}" style="background:${c}"></button>`).join('')}</div></div>`;
  if (s.t === 'art') return `<div class="row art" data-k="${s.k}"><div class="lab"><span>${s.l}</span></div><div class="artbox">${v ? `<img src="${v}"><button data-a="up">Replace</button><button data-a="rm">✕ Remove</button>` : `<button data-a="up" class="wide">⬆ Upload SVG / PNG for this part</button>`}</div></div>`;
  if (s.t === 'lashdata') return '';
  if (s.t === 'hairpad') { const key = { front: 'hlFront', strands: 'hlStrands', back: 'hlBack' }[P.hlLayer || 'front'], L = Array.isArray(P[key]) ? P[key] : null, lk = L && hlSel >= 0 ? L[hlSel] : null, opt = (a, v, lab) => a.map(o => `<option value="${o}"${o === v ? ' selected' : ''}>${o || lab}</option>`).join('');
    return `<div class="row hairrow" data-k="${s.k}"><div class="lab"><span>✏ Lock pad · ${{ front: 'Hair front', strands: 'Strands', back: 'Hair back' }[P.hlLayer || 'front']}</span></div><div class="seg"><button data-t="draw" class="${hlTool === 'draw' ? 'on' : ''}">✏ Draw lock</button><button data-t="move" class="${hlTool === 'move' ? 'on' : ''}">✥ Move</button><button data-t="del" class="${hlTool === 'del' ? 'on' : ''}">⌫ Delete</button></div><svg class="lpad hairpad" xmlns="http://www.w3.org/2000/svg" style="aspect-ratio:0.85"></svg><div class="ends" style="margin:2px 0 4px">${s.l}</div><div class="seg"><button data-a="preset">↺ Preset locks</button><button data-a="clear">Clear layer</button></div>` +
      (lk ? `<div class="card" style="margin-top:6px;padding:6px 8px"><div class="lab"><b style="color:#ff8fc0">Picked lock ${hlSel + 1}</b><button data-a="lkreset" style="padding:1px 6px">↺ Lock</button></div>${[['len', 'Length', 0.2, 2.5, 1], ['w', 'Width', 0.2, 3, 1], ['wave', 'Wave (own)', 0, 1.5, null]].map(([k2, l, a, b, d]) => { const v = lk[k2] ?? (d ?? P[{ front: 'hf', strands: 'hs', back: 'hb' }[P.hlLayer || 'front'] + 'Wave'] ?? 0); return `<label style="display:block;font-size:11.5px">${l} <b class="val">${Math.round(v * 100) / 100}</b><input type="range" data-lk="${k2}" min="${a}" max="${b}" step="0.01" value="${v}" style="--p:${(v - a) / (b - a) * 100}%"></label>`; }).join('')}<div class="vr" style="gap:6px;margin-top:4px">Tip <select data-lk="tip">${opt(['', ...X.HL_TIPS], lk.tip || '', 'layer')}</select> Shape <select data-lk="shape">${opt(['', ...X.HL_SHAPES], lk.shape || '', 'layer')}</select></div></div>` : '') + `</div>`; }
  if (s.t === 'shades') { const L = Array.isArray(P.shades) ? P.shades : [], nm = sh => sh.kind === 'drawn' ? 'Drawn shade' : sh.kind[0].toUpperCase() + sh.kind.slice(1), sl = (f2, l, v, a, b, st) => `<label style="font-size:11.5px;display:block">${l} <b class="val">${Math.round(v * 100) / 100}</b><input type="range" data-f="${f2}" min="${a}" max="${b}" step="${st}" value="${v}" style="--p:${(v - a) / (b - a) * 100}%"></label>`;
    return `<div class="row shaderow" data-k="${s.k}"><div class="seg"><select data-a="add" style="flex:1;background:var(--pan2);color:var(--tx);border:1px solid var(--line);border-radius:6px;padding:4px"><option value="">＋ Add a shade…</option>${X.SHADE_KINDS.map(k => `<option value="${k}">${k}</option>`).join('')}</select><button data-a="draw" class="${shadeDraw ? 'on' : ''}">✏ Draw one on the face</button></div>` +
      L.map((sh, i) => `<div class="shr" data-i="${i}" style="display:grid;grid-template-columns:26px 1fr 74px 26px 28px 24px;gap:4px;align-items:center;padding:3px 2px;border-radius:5px;${i === shadeSel ? 'background:#2c3a55' : ''}"><button data-f="hide" title="Show / hide" style="padding:2px">${sh.hide ? '🚫' : '👁'}</button><span>${nm(sh)}</span><select data-f="clip" title="Clipped by this part" style="background:var(--pan2);color:var(--tx);border:1px solid var(--line);border-radius:5px;padding:2px">${X.SHADE_CLIPS.map(c => `<option${(sh.clip || 'Face') === c ? ' selected' : ''}>${c}</option>`).join('')}</select><input type="color" data-f="col" value="${sh.col || X.adj(P.skin, -0.35)}" title="Colour"><button data-f="mirror" class="${sh.mirror ? 'on' : ''}" title="Both sides (mirrored)" style="padding:2px">⇋</button><button data-f="del" title="Delete" style="padding:2px">✕</button></div>` + (i === shadeSel ? `<div style="padding:2px 4px 6px 30px">${sl('op', 'Strength', sh.op ?? 0.5, 0, 1, 0.01)}${sl('blur', 'Softness (blur)', sh.blur ?? 4, 0, 15, 0.1)}<button data-f="resetmove" style="margin-top:3px">↺ Move / size / turn</button></div>` : '')).join('') +
      `<div class="ends" style="margin-top:4px">${shadeDraw ? 'Draw the shade on the face: press, drag round it, let go.' : 'Drag a shade on the face to move it (wheel = size, Alt+wheel = turn); ▦ FFD: click it to bend it.'}</div></div>`; }
  if (s.t === 'skinpts') { const pts = X.skinPts(P), fx = q => q.col || X.adj(P.skin, -0.3); return `<div class="row skinrow" data-k="${s.k}"><div class="lab"><span>Free gradient points</span><span class="ends">${skinEdit ? 'click the face = add · drag = move' : ''}</span></div><div class="seg"><button data-a="edit" class="${skinEdit ? 'on' : ''}">✎ Edit points on the face</button><button data-a="mirror">⇋ Mirror points</button><button data-a="reset">↺ Default points</button></div>` + pts.map((q, i) => `<div class="skp${i === skinSel ? ' on' : ''}" data-i="${i}" style="display:grid;grid-template-columns:28px 1fr 1fr 24px;gap:6px;align-items:center;padding:3px 0;${i === skinSel ? 'background:#2c3a55;border-radius:5px' : ''}"><input type="color" value="${fx(q)}" title="Colour"><label style="font-size:11px">Spread<input type="range" data-f="r" min="0.05" max="1.5" step="0.01" value="${q.r}" style="--p:${(q.r - 0.05) / 1.45 * 100}%"></label><label style="font-size:11px">Strength<input type="range" data-f="op" min="0" max="1" step="0.01" value="${q.op ?? 0.5}" style="--p:${(q.op ?? 0.5) * 100}%"></label><button data-del="${i}" title="Delete this point" style="padding:2px 4px">✕</button></div>`).join('') + `</div>`; }
  if (s.t === 'lippad') return `<div class="row liprow" data-k="${s.k}"><div class="lab"><span>✏ Lip pad · draw the right half${P.lipSym === 'off' ? ' (Symmetry off: both halves)' : ' (the left mirrors)'}</span></div><svg class="lpad lippad" xmlns="http://www.w3.org/2000/svg"></svg><div class="ends" style="margin:2px 0 4px">${s.l}</div><div class="seg"><button data-a="reset">↺ Lip points</button></div></div>`;
  if (s.t === 'lashpad') return `<div class="row lashrow" data-k="${s.k}"><div class="lab"><span>✏ Lash pad · right eye (the left mirrors)</span></div><div class="seg"><button data-lt="up" class="${lashTab === 'up' ? 'on' : ''}">Upper lash</button><button data-lt="lo" class="${lashTab === 'lo' ? 'on' : ''}">Lower lash</button></div><svg class="lpad" xmlns="http://www.w3.org/2000/svg">${lashPadSVG()}</svg><div class="ends" style="margin:2px 0 4px">${s.l}</div><div class="seg"><button data-a="reset">↺ Width points</button></div></div>`;
  if (s.t === 'pad') return `<div class="row padrow" data-k="${s.k}"><div class="lab"><span>${s.l}</span></div><canvas class="pad" width="600" height="220"></canvas><div class="seg"><button data-a="undo">↶ Undo stroke</button><button data-a="clear">Clear</button><button data-a="reset">Default arc</button></div></div>`;
  if (s.t === 'hair') {
    const list = FC.HAIR.filter(h => (hairSex === 'all' || h.sex === hairSex || h.sex === 'u') && (hairLvl === 'all' || h.lvl === hairLvl));
    const thumbs = list.map(h => `<button class="hth${h.n === v ? ' on' : ''}" data-v="${h.n}" title="${h.n}">${FC.render(Object.assign({}, P, { hairStyle: h.n, hat: 'none' }), { id: 'h' + h.n.replace(/\W/g, ''), w: 72, h: 80, vb: '-185 -265 370 410' }).svg}<span>${h.n}${h.lvl === 'c' ? ' ★' : ''}</span></button>`).join('');
    return `<div class="row" data-k="${s.k}"><div class="seg small" data-f="sex">${['all', 'f', 'm'].map(x => `<button class="${x === hairSex ? 'on' : ''}" data-x="${x}">${{ all: 'All', f: 'Female', m: 'Male' }[x]}</button>`).join('')}</div><div class="seg small" data-f="lvl">${['all', 's', 'c'].map(x => `<button class="${x === hairLvl ? 'on' : ''}" data-x="${x}">${{ all: 'All', s: 'Simple', c: 'Complex ★' }[x]}</button>`).join('')}</div><div class="hairgrid">${thumbs}</div></div>`;
  }
  return '';
}
function section(list) {
  let out = '', head = null, buf = '';
  const flush = () => { if (head === null && !buf) return; const id = head || ''; const isC = closed.has(cur + '|' + id); out += head ? (buf ? `<div class="sub${isC ? ' cl' : ''}" data-h="${id}">${isC ? '▸' : '▾'} ${id}</div><div class="subb${isC ? ' cl' : ''}">${buf}</div>` : '') : buf; buf = ''; };
  for (const s of list) { if (s.h) { flush(); head = s.h; } if (visible(s)) buf += ctl(s); }
  flush();
  return out;
}
function bind(root) {
  root.querySelectorAll('.row').forEach(row => {
    const s = BY[row.dataset.k]; if (!s) return;
    const inp = ['hairpad', 'skinpts', 'shades', 'lashpad', 'lippad', 'pad'].includes(s.t) ? null : row.querySelector('input[type=range]');
    if (inp) {
      inp.onpointerdown = () => push();
      inp.oninput = () => { const Rg = rangeOf(s); P[s.k] = +inp.value; inp.style.setProperty('--p', ((P[s.k] - Rg.a) / (Rg.b - Rg.a) * 100) + '%'); row.querySelector('.val').value = fmt(s, P[s.k]); row.classList.toggle('mod', isMod(s)); draw(); };
      const num = row.querySelector('.num'); num.onchange = () => { const v = parseFloat(num.value); if (isNaN(v)) return; push(); P[s.k] = hardClamp(s, v); const Rg = rangeOf(s); if (P[s.k] > Rg.b || P[s.k] < Rg.a) { const need = Math.max((P[s.k] - s.d) / ((s.b - s.d) || 1), (s.d - P[s.k]) / ((s.d - s.a) || 1)); mulRow[s.k] = MULS.find(m => m >= need) || 10; } all(); };
      num.onpointerdown = e => e.stopPropagation();
      row.querySelector('.mul').onclick = () => { const Rg = rangeOf(s); mulRow[s.k] = MULS[(MULS.indexOf(Rg.m) + 1) % MULS.length] || 1; panel(); };
      inp.onchange = () => { rail(); if (S.some(x => x.vis && String(x.vis).includes(s.k))) panel(); };
      row.querySelector('.trk').ondblclick = () => { push(); P[s.k] = s.d; all(); };
    }
    row.querySelectorAll('.seg:not(.small) button[data-v],.grid button,.sw button,.hth').forEach(b => (b.onclick = () => { push(); if (s.k === 'hlStart') { X.hlApplyPreset(P, b.dataset.v); hlSel = -1; } else P[s.k] = b.dataset.v; if (s.k === 'hlLayer') hlSel = -1; all(); }));
    row.querySelectorAll('.seg.small button').forEach(b => (b.onclick = () => { if (b.parentNode.dataset.f === 'sex') hairSex = b.dataset.x; else hairLvl = b.dataset.x; panel(); }));
    const col = row.querySelector('input[type=color]');
    if (col) { col.onpointerdown = () => push(); col.oninput = () => { P[s.k] = col.value; draw(); }; col.onchange = () => panel(); }
    if (s.t === 'art') row.querySelectorAll('button[data-a]').forEach(b => (b.onclick = () => {
      if (b.dataset.a === 'rm') { push(); P[s.k] = ''; all(); return; }
      const fi = document.createElement('input'); fi.type = 'file'; fi.accept = 'image/png,image/svg+xml,image/jpeg,image/webp';
      fi.onchange = () => { const fl = fi.files[0]; if (!fl) return; const rd = new FileReader(); rd.onload = () => { const im = new Image(); im.onload = () => { push(); P[s.k] = rd.result; P[s.k + '_w'] = im.naturalWidth || 100; P[s.k + '_h'] = im.naturalHeight || 100; all(); }; im.src = rd.result; }; rd.readAsDataURL(fl); };
      fi.click();
    }));
    if (s.t === 'pad') padBind(row, s);
    if (s.t === 'lashpad') lashBind(row, s);
    if (s.t === 'lippad') lipBind(row, s);
    if (s.t === 'skinpts') skinBind(row, s);
    if (s.t === 'shades') shadeBind(row, s);
    if (s.t === 'hairpad') hairBind(row, s);
  });
  root.querySelectorAll('.sub').forEach(h => (h.onclick = () => { const id = cur + '|' + h.dataset.h; closed.has(id) ? closed.delete(id) : closed.add(id); panel(); }));
}
// ---- lash pad (round 2): the right eye big; ◆ = the line's width points (drag along = where, out / in = width); green = the hair area ----
function lashGeo() {
  const D = X.derive(P), G = X.geom(D), SH = X.eyeOutline(D, G), ew = G.ew, EB = D.eyeBorder ?? 1, up = lashTab === 'up', sc = Math.sqrt(ew / 44);
  const lid = up ? SH.up : SH.lo, side = up ? 1 : -1, key = up ? 'luStops' : 'llStops', a0 = up ? D.luA0 : D.llA0, a1 = up ? D.luA1 : D.llA1;
  const W = up ? (0.8 + D.lidLine * 3.2) * sc * EB : (0.5 + D.lidLine) * sc * EB * Math.min(1.6, D.lowerLine * 2), K = 3;
  const stops = Array.isArray(P[key]) && P[key].length >= 2 ? P[key] : (up ? X.LU_STOPS : X.LL_STOPS);
  const at = u => { const q = X.lashAlong(lid, 3, Math.max(0, u - 0.01), Math.min(1, u + 0.01)), dx = q[2][0] - q[0][0], dy = q[2][1] - q[0][1], l = Math.hypot(dx, dy) || 1; return { p: q[1], n: [(dy / l) * side, (-dx / l) * side] }; };
  return { D, G, SH, ew, EB, up, lid, side, key, a0, a1, W: Math.max(W, 0.3), K, stops, at, hk: up ? ['luH0', 'luH1'] : ['llH0', 'llH1'], hairs: up ? D.luN >= 1 && D.lashes > 0.02 : D.lowLash > 0.01 };
}
function lashPadSVG() {
  const L = lashGeo(), { ew } = L, lcol = L.D.lashCol || '#1a1012', f2 = n => Math.round(n * 100) / 100;
  let s = `<rect x="${-ew}" y="${-ew}" width="${ew * 2}" height="${ew * 2}" fill="#f2e6da"/><path d="${L.SH.path}" fill="#fff" stroke="#c9b09a" stroke-width="${f2(ew * 0.008)}"/>`;
  s += `<g opacity="${L.up ? 1 : 0.9}">${X.pathLashes(L.D, L.SH, ew, 0, lcol, L.EB)}</g>`;
  const pts = X.lashAlong(L.lid, 40, L.a0, L.a1); s += `<polyline fill="none" stroke="#2563eb" stroke-width="${f2(ew * 0.01)}" points="${pts.map(p => f2(p[0]) + ',' + f2(p[1])).join(' ')}"/>`;
  L.stops.forEach((st, i) => { const { p, n } = L.at(L.a0 + (L.a1 - L.a0) * st.t), o = st.w * L.W * L.K, q = [p[0] + n[0] * o, p[1] + n[1] * o], r = ew * 0.035;
    s += `<line x1="${f2(p[0])}" y1="${f2(p[1])}" x2="${f2(q[0])}" y2="${f2(q[1])}" stroke="#2563eb" stroke-width="${f2(ew * 0.006)}"/><rect data-st="${i}" x="${f2(q[0] - r)}" y="${f2(q[1] - r)}" width="${f2(r * 2)}" height="${f2(r * 2)}" transform="rotate(45 ${f2(q[0])} ${f2(q[1])})" fill="#fff" stroke="#2563eb" stroke-width="${f2(ew * 0.01)}" style="cursor:grab"/>`; });
  if (L.hairs) L.hk.forEach((k, i) => { const { p, n } = L.at(L.D[k]), o = ew * 0.2, q = [p[0] + n[0] * o, p[1] + n[1] * o]; s += `<circle data-ha="${i}" cx="${f2(q[0])}" cy="${f2(q[1])}" r="${f2(ew * 0.03)}" fill="#16a34a" stroke="#fff" stroke-width="${f2(ew * 0.008)}" style="cursor:ew-resize"/>`; });
  if (L.hairs) { const A = L.at(L.D[L.hk[0]]), B = L.at(L.D[L.hk[1]]), o = ew * 0.2; s = s + `<line x1="${f2(A.p[0] + A.n[0] * o)}" y1="${f2(A.p[1] + A.n[1] * o)}" x2="${f2(B.p[0] + B.n[0] * o)}" y2="${f2(B.p[1] + B.n[1] * o)}" stroke="#16a34a" stroke-width="${f2(ew * 0.012)}" stroke-dasharray="${f2(ew * 0.03)} ${f2(ew * 0.02)}"/>`; }
  return s;
}
function lashBind(row, s) {
  const svg = row.querySelector('svg.lpad');
  const fit = () => { const ew = lashGeo().ew; svg.setAttribute('viewBox', `${-ew * 0.72} ${-ew * 0.62} ${ew * 1.44} ${ew * 1.12}`); };
  const repaint = () => { fit(); svg.innerHTML = lashPadSVG(); };
  fit();
  row.querySelectorAll('[data-lt]').forEach(b => (b.onclick = () => { lashTab = b.dataset.lt; row.querySelectorAll('[data-lt]').forEach(x => x.classList.toggle('on', x === b)); repaint(); }));
  row.querySelector('[data-a="reset"]').onclick = () => { push(); P[lashGeo().key] = null; repaint(); draw(); };
  const toSvg = e => { const m = svg.getScreenCTM().inverse(), pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY; const q = pt.matrixTransform(m); return [q.x, q.y]; };
  const nearestU = (L, q) => { let best = 0, bd = 1e9; for (let i = 0; i <= 120; i++) { const u = i / 120, { p } = L.at(u), d = Math.hypot(p[0] - q[0], p[1] - q[1]); if (d < bd) { bd = d; best = u; } } return { u: best, d: bd }; };
  svg.onpointerdown = e => {
    const L = lashGeo(), q = toSvg(e), st = e.target.closest('[data-st]'), ha = e.target.closest('[data-ha]');
    if (!st && !ha) { if (!e.altKey) return; const { u, d } = nearestU(L, q); if (d > L.ew * 0.12 || u < L.a0 || u > L.a1) return; push(); const t = (u - L.a0) / (L.a1 - L.a0 || 1); P[L.key] = [...L.stops, { t: Math.round(t * 1000) / 1000, w: X.lashWidthAt(L.stops, t) }].sort((a, b) => a.t - b.t); repaint(); draw(); return; }
    e.preventDefault(); push(); svg.setPointerCapture(e.pointerId);
    const idx = st ? +st.dataset.st : -1, hk = ha ? L.hk[+ha.dataset.ha] : null;
    svg.onpointermove = ev => { const L2 = lashGeo(), q2 = toSvg(ev), { u } = nearestU(L2, q2);
      if (hk) P[hk] = Math.round(u * 1000) / 1000;
      else { const t = Math.max(0, Math.min(1, (u - L2.a0) / (L2.a1 - L2.a0 || 1))), { p, n } = L2.at(L2.a0 + (L2.a1 - L2.a0) * t), w = Math.max(0, Math.min(4, ((q2[0] - p[0]) * n[0] + (q2[1] - p[1]) * n[1]) / (L2.W * L2.K))); const arr = L2.stops.map(x => Object.assign({}, x)); arr[idx] = { t: Math.round(t * 1000) / 1000, w: Math.round(w * 1000) / 1000 }; P[L2.key] = arr; }
      repaint(); draw(); };
    svg.onpointerup = () => { svg.onpointermove = null; svg.onpointerup = null; rail(); };
  };
  svg.ondblclick = e => { const st = e.target.closest('[data-st]'); if (!st) return; const L = lashGeo(); if (L.stops.length <= 2) return; push(); P[L.key] = L.stops.filter((_, i) => i !== +st.dataset.st); repaint(); draw(); };
}
// ---- lip pad (round 2): the lip outline points in half-mouth widths; upper = centre -> corner, lower = corner -> centre ----
function lipBind(row, s) {
  const svg = row.querySelector('svg.lippad'), sym = () => P.lipSym !== 'off', ok = a => Array.isArray(a) && a.length >= 2, cl = a => a.map(q => q.slice());
  const arrs = () => { const I = X.lipInfo(P); return { I, U: ok(P.lipU) ? P.lipU : I.dU, L: ok(P.lipL) ? P.lipL : I.dL, UL: ok(P.lipUL) ? P.lipUL : (ok(P.lipU) ? P.lipU : I.dU), LL: ok(P.lipLL) ? P.lipLL : (ok(P.lipL) ? P.lipL : I.dL) }; };
  const f2 = n => Math.round(n * 1000) / 1000, Y = (I, lower) => (lower ? I.oo / I.hw : 0);
  const paint = () => {
    const A = arrs(), I = A.I, oy = Y(I, true), hw = I.hw, my = I.my;
    const cU = (U, s2) => U.map(q => [s2 * q[0], q[1]]), cL = (L, s2) => L.map(q => [s2 * q[0], q[1] + oy]);
    const RU = cU(A.U, 1), RL = cL(A.L, 1), LU = cU(sym() ? A.U : A.UL, -1), LL = cL(sym() ? A.L : A.LL, -1);
    const Lc = [I.L[0] / hw, (I.L[1] - my) / hw], Rc = [I.R[0] / hw, (I.R[1] - my) / hw], inU = I.lineU.map(p => [p[0] / hw, (p[1] - my) / hw]), inL = I.lineL.map(p => [p[0] / hw, (p[1] - my) / hw]);
    const up = [Lc, ...LU.slice(1).reverse(), RU[0], ...RU.slice(1), Rc], lo = [Rc, ...RL, ...LL.slice(0, -1).reverse(), Lc];
    const yMax = Math.max(...lo.map(p => p[1])) + 0.35, yMin = Math.min(...up.map(p => p[1])) - 0.35;
    svg.setAttribute('viewBox', `-1.45 ${f2(yMin)} 2.9 ${f2(yMax - yMin)}`);
    let h = `<rect x="-2" y="-5" width="4" height="10" fill="#f2e6da"/><line x1="0" y1="-5" x2="0" y2="5" stroke="#3b82f6" stroke-width="0.012" stroke-dasharray="0.05 0.04"/>`;
    h += `<path d="${X.curve([...up, ...inU.slice(1, 4).reverse()], true)}" fill="${P.lipCol}" opacity=".85"/><path d="${X.curve([...inL, ...lo.slice(1, -1)], true)}" fill="${X.adj(P.lipCol, 0.05)}" opacity=".85"/>`;
    h += `<path d="${X.curve(inU)}" fill="none" stroke="#6b3a34" stroke-width="0.02"/>`;
    const dot = (p, k, i, col) => `<circle data-lp="${k}:${i}" cx="${f2(p[0])}" cy="${f2(p[1])}" r="0.055" fill="${col}" stroke="#2563eb" stroke-width="0.018" style="cursor:grab"/>`;
    RU.forEach((p, i) => (h += dot(p, 'U', i, i === 0 ? '#ff5fa2' : '#fff'))); RL.forEach((p, i) => (h += dot(p, 'L', i, i === RL.length - 1 ? '#ff5fa2' : '#fff')));
    if (!sym()) { LU.forEach((p, i) => i && (h += dot(p, 'UL', i, '#d9f99d'))); LL.forEach((p, i) => i < LL.length - 1 && (h += dot(p, 'LL', i, '#d9f99d'))); }
    else { h += `<path d="${X.curve([RU[0], ...LU.slice(1)])}" fill="none" stroke="#2563eb" stroke-width="0.012" stroke-dasharray="0.04 0.03"/><path d="${X.curve(LL)}" fill="none" stroke="#2563eb" stroke-width="0.012" stroke-dasharray="0.04 0.03"/>`; }
    svg.innerHTML = h;
  };
  paint();
  const toSvg = e => { const m = svg.getScreenCTM().inverse(), pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY; const q = pt.matrixTransform(m); return [q.x, q.y]; };
  const key = k => ({ U: 'lipU', L: 'lipL', UL: 'lipUL', LL: 'lipLL' }[k]);
  const own = (k, A) => { const kk = key(k); if (!ok(P[kk])) P[kk] = cl(k === 'U' ? A.U : k === 'L' ? A.L : k === 'UL' ? A.UL : A.LL); if (P.lipShape !== 'drawn') P.lipShape = 'drawn'; return P[kk]; };
  svg.onpointerdown = e => {
    const A = arrs(), q = toSvg(e), c = e.target.closest('[data-lp]'), oy = Y(A.I, true);
    if (!c) {
      if (!e.altKey) return; push();
      let best = null; for (const [k, arr, low] of [['U', A.U, false], ['L', A.L, true]]) for (let i = 0; i < arr.length - 1; i++) { const a = arr[i], b = arr[i + 1], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + (low ? oy : 0)], d = Math.hypot(m[0] - Math.abs(q[0]), m[1] - q[1]); if (!best || d < best.d) best = { k, i, d }; }
      if (best && best.d < 0.35) { const a = own(best.k, A); a.splice(best.i + 1, 0, [f2(Math.abs(q[0])), f2(q[1] - (best.k === 'L' ? oy : 0))]); paint(); draw(); rail(); }
      return;
    }
    e.preventDefault(); push(); svg.setPointerCapture(e.pointerId);
    const [k, iS] = c.dataset.lp.split(':'), i = +iS, low = k === 'L' || k === 'LL', centre = (k === 'U' && i === 0) || (k === 'L' && i === A.L.length - 1);
    svg.onpointermove = ev => { const q2 = toSvg(ev), arr = own(k, arrs()), u = k === 'UL' || k === 'LL' ? -q2[0] : q2[0]; arr[i] = [centre ? 0 : f2(Math.max(0, Math.min(1.3, u))), f2(q2[1] - (low ? Y(arrs().I, true) : 0))]; paint(); draw(); };
    svg.onpointerup = () => { svg.onpointermove = null; svg.onpointerup = null; rail(); };
  };
  svg.ondblclick = e => { const c = e.target.closest('[data-lp]'); if (!c) return; const [k, iS] = c.dataset.lp.split(':'), A = arrs(), arr = own(k, A); if (arr.length <= 2) return; push(); arr.splice(+iS, 1); paint(); draw(); };
  row.querySelector('[data-a="reset"]').onclick = () => { push(); P.lipU = P.lipL = P.lipUL = P.lipLL = null; paint(); draw(); };
}
// ---- free skin gradient points (round 2): the list in the panel + edit on the face ----
const skinOwn = () => { if (!(Array.isArray(P.skPts) && P.skPts.length)) P.skPts = X.SKIN_PTS.map(q => Object.assign({}, q)); return P.skPts; };
function skinBind(row, s) {
  row.querySelector('[data-a="edit"]').onclick = () => { skinEdit = !skinEdit; if (skinEdit && ffdOn) $('#fc-ffd').click(); panel(); draw(); };
  row.querySelector('[data-a="reset"]').onclick = () => { push(); P.skPts = null; skinSel = 0; panel(); draw(); };
  row.querySelector('[data-a="mirror"]').onclick = () => { push(); const a = skinOwn(), add = a.filter(q => Math.abs(q.x) > 0.05 && !a.some(o => Math.abs(o.x + q.x) < 0.04 && Math.abs(o.y - q.y) < 0.04)).map(q => Object.assign({}, q, { x: -q.x })); P.skPts = a.concat(add); panel(); draw(); };
  row.querySelectorAll('.skp').forEach(r => {
    const i = +r.dataset.i;
    r.onpointerdown = () => { if (skinSel !== i) { skinSel = i; row.querySelectorAll('.skp').forEach(x => { const on = +x.dataset.i === i; x.classList.toggle('on', on); x.style.background = on ? '#2c3a55' : ''; }); if (skinEdit) drawSkin(); } };
    r.querySelector('input[type=color]').oninput = e => { const a = skinOwn(); a[i] = Object.assign({}, a[i], { col: e.target.value }); draw(); };
    r.querySelector('input[type=color]').onpointerdown = () => push();
    r.querySelectorAll('input[type=range]').forEach(inp => { inp.onpointerdown = () => push(); inp.oninput = () => { const a = skinOwn(); a[i] = Object.assign({}, a[i], { [inp.dataset.f]: +inp.value }); inp.style.setProperty('--p', ((+inp.value - +inp.min) / (+inp.max - +inp.min) * 100) + '%'); draw(); }; });
    r.querySelector('[data-del]').onclick = () => { push(); const a = skinOwn(); a.splice(i, 1); P.skPts = a.length ? a : null; skinSel = 0; panel(); draw(); };
  });
}
function drawSkin() {
  const svg = $('#fc-hand'); if (!lastG || P.skG !== 'free') return; svg.setAttribute('viewBox', VB.join(' '));
  const pts = X.skinPts(P), fx = q => q.col || X.adj(P.skin, -0.3);
  svg.innerHTML = pts.map((q, i) => { const [x, y, r] = X.skinPtXY(lastG, q); return `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="#fff" stroke-dasharray="3 3" opacity="${i === skinSel ? 0.85 : 0.35}" pointer-events="none"/><g class="hd skd" data-i="${i}"><circle class="hit" cx="${x}" cy="${y}" r="9"/><circle cx="${x}" cy="${y}" r="5.5" fill="${fx(q)}" stroke="${i === skinSel ? '#3b82f6' : '#fff'}" stroke-width="2.2"/></g>`; }).join('');
  svg.querySelectorAll('.skd').forEach(g => (g.onpointerdown = e => {
    e.preventDefault(); e.stopPropagation(); push(); const i = +g.dataset.i; skinSel = i;
    const m = svg.getScreenCTM().inverse(), at = ev => { const q = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(m); return [q.x, q.y]; };
    const mv = ev => { const [x, y] = at(ev), G = lastG, a = skinOwn(); a[i] = Object.assign({}, a[i], { x: Math.round(x / G.cx * 1000) / 1000, y: Math.round((y - G.top) / (G.chinY - G.top) * 1000) / 1000 }); draw(); };
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); panel(); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
  }));
}
function skinAdd(e) {
  const m = $('#fc-hand').getScreenCTM().inverse(), q = new DOMPoint(e.clientX, e.clientY).matrixTransform(m), G = lastG; if (!G) return;
  push(); const a = skinOwn(), src = a[skinSel] || X.SKIN_PTS[1];
  a.push({ x: Math.round(q.x / G.cx * 1000) / 1000, y: Math.round((q.y - G.top) / (G.chinY - G.top) * 1000) / 1000, r: src.r, col: src.col || '#f07a7a', op: src.op ?? 0.5 }); skinSel = a.length - 1; panel(); draw();
}
// ---- your own shades (round 2) ----
function addShade(sh) { const p = 'shd_' + sh.id; P[p + '_mx'] = 0; P[p + '_my'] = 0; P[p + '_ms'] = 1; P[p + '_mr'] = 0; P.shades = [...(Array.isArray(P.shades) ? P.shades : []), sh]; shadeSel = P.shades.length - 1; }
function shadeBind(row, s) {
  const L = () => (Array.isArray(P.shades) ? P.shades : []), set = (i, patch) => { P.shades = L().map((x, j) => (j === i ? Object.assign({}, x, patch) : x)); };
  row.querySelector('[data-a="add"]').onchange = e => { const k = e.target.value; if (!k) return; push(); addShade(X.newShade(k)); panel(); draw(); };
  row.querySelector('[data-a="draw"]').onclick = () => { shadeDraw = !shadeDraw; if (shadeDraw && ffdOn) $('#fc-ffd').click(); panel(); };
  row.querySelectorAll('.shr').forEach(r => {
    const i = +r.dataset.i, sh = L()[i], p = 'shd_' + sh.id;
    r.onpointerdown = e => { if (shadeSel !== i && !e.target.closest('[data-f]')) { shadeSel = i; panel(); } };
    r.querySelector('[data-f="hide"]').onclick = () => { push(); set(i, { hide: !sh.hide }); panel(); draw(); };
    r.querySelector('[data-f="mirror"]').onclick = () => { push(); set(i, { mirror: !sh.mirror }); panel(); draw(); };
    r.querySelector('[data-f="clip"]').onchange = e => { push(); set(i, { clip: e.target.value }); draw(); };
    const ci = r.querySelector('[data-f="col"]'); ci.onpointerdown = () => push(); ci.oninput = e => { set(i, { col: e.target.value }); draw(); };
    r.querySelector('[data-f="del"]').onclick = () => { push(); P.shades = L().filter((_, j) => j !== i); for (const k of ['_mx', '_my', '_ms', '_mr']) delete P[p + k]; if (P.ffd && P.ffd[p]) { P.ffd = Object.assign({}, P.ffd); delete P.ffd[p]; } shadeSel = 0; panel(); draw(); };
  });
  const sel2 = row.querySelector(`.shr[data-i="${shadeSel}"]`), box = sel2 && sel2.nextElementSibling;
  if (box && !box.classList.contains('shr')) {
    box.querySelectorAll('input[type=range]').forEach(inp => { inp.onpointerdown = () => push(); inp.oninput = () => { set(shadeSel, { [inp.dataset.f]: +inp.value }); inp.style.setProperty('--p', ((+inp.value - +inp.min) / (+inp.max - +inp.min) * 100) + '%'); inp.parentElement.querySelector('.val').textContent = Math.round(+inp.value * 100) / 100; draw(); }; });
    const rb = box.querySelector('[data-f="resetmove"]'); if (rb) rb.onclick = () => { push(); const p = 'shd_' + L()[shadeSel].id; P[p + '_mx'] = 0; P[p + '_my'] = 0; P[p + '_ms'] = 1; P[p + '_mr'] = 0; draw(); };
  }
}
function shadeDrawStart(e) {
  const svg = $('#fc-hand'), m = svg.getScreenCTM().inverse(), at = ev => { const q = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(m); return [q.x, q.y]; }, pts = [at(e)];
  svg.setAttribute('viewBox', VB.join(' '));
  const show = () => { svg.innerHTML = `<polyline fill="rgba(59,130,246,.15)" stroke="#3b82f6" stroke-width="1.5" stroke-dasharray="4 3" points="${pts.map(p => p.join(',')).join(' ')}"/>`; };
  const mv = ev => { const q = at(ev), l = pts[pts.length - 1]; if (Math.hypot(q[0] - l[0], q[1] - l[1]) > 3) { pts.push(q); show(); } };
  const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); shadeDraw = false; const G = lastG;
    if (G && pts.length >= 4) { push(); const step = Math.max(1, Math.floor(pts.length / 24)), rel = pts.filter((_, i) => i % step === 0).map(p => [Math.round(p[0] / G.cx * 1000) / 1000, Math.round((p[1] - G.top) / (G.chinY - G.top) * 1000) / 1000]); addShade(X.newShade('drawn', rel)); }
    panel(); draw(); };
  addEventListener('pointermove', mv); addEventListener('pointerup', up);
}
// ---- hair lock pad (round 2): draw / move / delete the current layer's locks; the other layers show faintly ----
function hairBind(row, s) {
  const svg = row.querySelector('svg.hairpad'), layer = () => P.hlLayer || 'front', KEY = { front: 'hlFront', strands: 'hlStrands', back: 'hlBack' };
  const geo = () => { const D = X.derive(P), G = X.geom(D); return { D, G, gd: X.hlGuides(D, G) }; };
  const own = () => { const k = KEY[layer()]; if (!Array.isArray(P[k])) { const { D, G } = geo(); P[k] = X.hlPresetRel(D, G, layer()).map(l => JSON.parse(JSON.stringify(l))); } return P[k]; };
  const f2 = n => Math.round(n * 10) / 10;
  const paint = () => {
    const { G, gd } = geo(); svg.setAttribute('viewBox', `${f2(-G.cx * 2)} ${f2(G.top - 60)} ${f2(G.cx * 4)} ${f2(G.chinY + 170 - (G.top - 60))}`);
    let h = `<rect x="-999" y="-999" width="1998" height="1998" fill="#f2e6da"/><path d="${G.facePath}" fill="#ecd6c2" stroke="#c9b09a" stroke-width="1.2"/>`;
    for (const k of ['back', 'strands', 'front']) if (k !== layer()) h += gd[k].map(l => `<polyline fill="none" stroke="#b8a596" stroke-width="2" points="${l.g.map(p => p.map(f2).join(',')).join(' ')}"/>`).join('');
    gd[layer()].forEach((l, i) => { const pts = l.g.map(p => p.map(f2).join(',')).join(' '), on = i === hlSel;
      h += `<polyline data-lock="${i}" fill="none" stroke="transparent" stroke-width="14" points="${pts}" style="cursor:pointer"/><polyline fill="none" stroke="${on ? '#e0408a' : '#2563eb'}" stroke-width="${on ? 3.4 : 2.4}" stroke-linecap="round" points="${pts}" pointer-events="none"/>`; });
    gd[layer()].forEach((l, i) => { l.g.forEach((p, j) => (h += `<circle data-lk="${i}:${j}" cx="${f2(p[0])}" cy="${f2(p[1])}" r="${j === 0 ? 5 : 4}" fill="${j === 0 ? '#2563eb' : '#fff'}" stroke="#2563eb" stroke-width="1.5" style="cursor:grab"/>`)); });
    svg.innerHTML = h;
  };
  paint();
  row.querySelectorAll('[data-t]').forEach(b => (b.onclick = () => { hlTool = b.dataset.t; row.querySelectorAll('[data-t]').forEach(x => x.classList.toggle('on', x === b)); }));
  row.querySelector('[data-a="preset"]').onclick = () => { push(); P[KEY[layer()]] = null; hlSel = -1; panel(); draw(); };
  row.querySelector('[data-a="clear"]').onclick = () => { push(); P[KEY[layer()]] = []; hlSel = -1; panel(); draw(); };
  const toSvg = e => { const m = svg.getScreenCTM().inverse(), pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY; const q = pt.matrixTransform(m); return [q.x, q.y]; };
  svg.onpointerdown = e => {
    const dot = e.target.closest('[data-lk]'), ln = e.target.closest('[data-lock]'), { G } = geo();
    if (hlTool === 'del' && (dot || ln)) { const i = +(dot ? dot.dataset.lk.split(':')[0] : ln.dataset.lock); push(); own().splice(i, 1); hlSel = -1; panel(); draw(); return; }
    if (dot && hlTool !== 'del') { e.preventDefault(); push(); svg.setPointerCapture(e.pointerId); const [i, j] = dot.dataset.lk.split(':').map(Number); hlSel = i;
      svg.onpointermove = ev => { const a = own(); a[i] = Object.assign({}, a[i], { g: a[i].g.map((q, k) => (k === j ? X.hlToRel(G, toSvg(ev)) : q)) }); paint(); draw(); };
      svg.onpointerup = () => { svg.onpointermove = null; svg.onpointerup = null; panel(); }; return; }
    if (ln) { own(); hlSel = +ln.dataset.lock; panel(); return; }
    if (hlTool !== 'draw') return;
    e.preventDefault(); svg.setPointerCapture(e.pointerId); const pts = [toSvg(e)];
    svg.onpointermove = ev => { const q = toSvg(ev), l = pts[pts.length - 1]; if (Math.hypot(q[0] - l[0], q[1] - l[1]) > 4) { pts.push(q); paint(); svg.insertAdjacentHTML('beforeend', `<polyline fill="none" stroke="#16a34a" stroke-width="2.4" stroke-dasharray="5 3" points="${pts.map(p => p.map(f2).join(',')).join(' ')}"/>`); } };
    svg.onpointerup = () => { svg.onpointermove = null; svg.onpointerup = null; if (pts.length < 3) { paint(); return; }
      push(); const n = pts.length, pick = [0, Math.round(n / 3), Math.round(2 * n / 3), n - 1].map(k => pts[Math.min(n - 1, k)]), rel = pick.map(p => X.hlToRel(G, p)), a = own();
      a.push({ g: rel }); if (P.hlMirror !== 'one side' && Math.abs(rel[0][0]) > 0.05) a.push({ g: rel.map(q => [-q[0], q[1]]) });
      hlSel = a.length - 1; panel(); draw(); };
  };
  row.querySelectorAll('input[data-lk]').forEach(inp => { inp.onpointerdown = () => push(); inp.oninput = () => { const a = own(); a[hlSel] = Object.assign({}, a[hlSel], { [inp.dataset.lk]: +inp.value }); inp.style.setProperty('--p', ((+inp.value - +inp.min) / (+inp.max - +inp.min) * 100) + '%'); inp.parentElement.querySelector('.val').textContent = Math.round(+inp.value * 100) / 100; draw(); }; });
  row.querySelectorAll('select[data-lk]').forEach(se => (se.onchange = () => { push(); const a = own(), o = Object.assign({}, a[hlSel]); if (se.value) o[se.dataset.lk] = se.value; else delete o[se.dataset.lk]; a[hlSel] = o; draw(); }));
  const rb = row.querySelector('[data-a="lkreset"]'); if (rb) rb.onclick = () => { push(); const a = own(); a[hlSel] = { g: a[hlSel].g }; panel(); draw(); };
}
function padBind(row, s) {
  const cv = row.querySelector('canvas'), cx = cv.getContext('2d');
  const strokes = () => (Array.isArray(P[s.k]) ? P[s.k] : clone(X.BROW_DEFAULT));
  const paint = () => {
    const W = cv.width, H = cv.height; cx.clearRect(0, 0, W, H); cx.fillStyle = '#f2e6da'; cx.fillRect(0, 0, W, H);
    cx.strokeStyle = '#d8c8b8'; cx.lineWidth = 1; for (let i = 1; i < 6; i++) { cx.beginPath(); cx.moveTo(i * W / 6, 0); cx.lineTo(i * W / 6, H); cx.stroke(); }
    cx.strokeStyle = '#b8a090'; cx.lineWidth = 3; cx.beginPath(); cx.ellipse(W * 0.5, H * 1.05, W * 0.32, H * 0.28, 0, Math.PI, 0); cx.stroke();
    cx.fillStyle = '#9a8070'; cx.font = '20px sans-serif'; cx.fillText('inner', 8, H - 10); cx.fillText('outer', W - 60, H - 10);
    cx.strokeStyle = P.browCol; cx.lineCap = 'round'; cx.lineJoin = 'round'; cx.lineWidth = 4 + P.browBrush * 3;
    for (const sk of strokes()) { cx.beginPath(); sk.forEach(([u, v], i) => (i ? cx.lineTo(u * W, v * H) : cx.moveTo(u * W, v * H))); cx.stroke(); }
  };
  paint();
  let drawing = null;
  cv.onpointerdown = e => { push(); cv.setPointerCapture(e.pointerId); const r = cv.getBoundingClientRect(); drawing = [[(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]]; P[s.k] = [...strokes(), drawing]; if (P[s.k].length === 2 && JSON.stringify(P[s.k][0]) === JSON.stringify(X.BROW_DEFAULT[0])) P[s.k] = [drawing]; };
  cv.onpointermove = e => { if (!drawing) return; const r = cv.getBoundingClientRect(); const u = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), v = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)), l = drawing[drawing.length - 1]; if (Math.hypot(u - l[0], v - l[1]) > 0.015) { drawing.push([u, v]); paint(); draw(); } };
  cv.onpointerup = () => { drawing = null; paint(); draw(); rail(); };
  row.querySelectorAll('button[data-a]').forEach(b => (b.onclick = () => { push(); const a = b.dataset.a; if (a === 'clear') P[s.k] = []; else if (a === 'reset') P[s.k] = clone(X.BROW_DEFAULT); else P[s.k] = strokes().slice(0, -1); paint(); draw(); }));
}
function panel() {
  const sc = $('#fc-panel').scrollTop;
  const glob = S.filter(s => s.grp === 'Global').map(ctl).join('');
  let body;
  if (query) {
    const q = query.toLowerCase(), pool = mode === 'creature' ? GROUPS_NOW().flatMap(g => creList(g).map(s => Object.assign({}, s, { grp: g }))) : S.filter(s => s.grp !== 'Creature FX'), hits = pool.filter(s => s.grp !== 'Global' && s.l && (s.l.toLowerCase().includes(q) || (s.h || '').toLowerCase().includes(q) || s.grp.toLowerCase().includes(q)) && visible(s));
    const byG = {}; hits.forEach(s => (byG[s.grp] = byG[s.grp] || []).push(s));
    body = Object.keys(byG).length ? Object.entries(byG).map(([g, l]) => `<div class="card"><div class="ch"><span>${ICON[g]} ${g}</span></div>${l.map(ctl).join('')}</div>`).join('') : `<div class="card empty">No setting matches “${query}”.</div>`;
  } else body = `<div class="card"><div class="ch"><span>${ICON[cur]} ${cur}</span><button class="mini" id="fc-rndSec" title="Random values for this section">🎲</button><button class="mini" id="fc-rstSec" title="Reset this section">↺</button><button class="gd" title="Guide">📖</button></div>${section(inGroup(cur))}</div>`;
  $('#fc-panel').innerHTML = mode === 'creature' ? body : `<div class="card glob"><div class="ch"><span>🌐 Global</span><small>move many features at once</small><button class="gd" title="Guide">📖</button></div>${glob}</div>${body}`;
  bind($('#fc-panel'));
  if ($('#fc-rndSec')) { $('#fc-rndSec').onclick = () => { push(); randomize(cur); all(); }; $('#fc-rstSec').onclick = () => { push(); inGroup(cur).forEach(s => (P[s.k] = clone(s.d))); all(); }; }
  root.querySelectorAll('.gd').forEach(b => (b.onclick = () => opts.guide && opts.guide()));
  $('#fc-panel').scrollTop = sc;
}
function randomize(g) {
  // as v1: only the classic sliders, each a little either side of its default inside its own range (no distorted faces)
  if (mode === 'creature') { const R = randomCreature(P); if (g === 'all') P = R; else inGroup(g).forEach(s => (P[s.k] = R[s.k])); return; }
  const R = randomHuman();
  if (g === 'all') { const keep = { ffd: P.ffd }; P = Object.assign(R, keep, { kind: 'human' }); return; }
  inGroup(g).forEach(s => { if (X.CLASSIC.has(s.k)) P[s.k] = R[s.k]; });
}

// ---- look-alike family generator ----
function variant(base, seed) {
  let a = seed * 9301 + 49297; const r = () => ((a = (a * 9301 + 49297) % 233280) / 233280);
  const V = clone(base), lockOf = s => LOCKS.find(L => L.test(s));
  for (const s of S) {
    if (s.t === 'art' || s.t === 'pad' || s.t === 'lashpad' || s.t === 'lashdata' || s.t === 'lippad' || s.t === 'skinpts' || s.t === 'shades' || s.t === 'hairpad' || s.k.startsWith('art_') || s.macro && !['age', 'gender', 'weight'].includes(s.k)) continue;
    const L = lockOf(s), locked = L && famLocks.has(L.n);
    if (s.t === 'c') { const v = base[s.k]; if (!v) continue; if (!locked && r() < famAmt * 0.6) { V[s.k] = s.sw[Math.floor(r() * s.sw.length)]; continue; } V[s.k] = X.adj(v, (r() - 0.5) * 0.14 * famCol, (r() - 0.5) * 24 * famCol, (r() - 0.5) * 0.16 * famCol); continue; }
    if (s.k === 'age') { V.age = Math.min(1.2, Math.max(0, base.age + (r() - 0.5) * famAge * 1.2)); continue; }
    if (locked) continue;
    if (s.t === 'r') { const span = (s.b0 ?? s.b) - (s.a0 ?? s.a); V[s.k] = Math.round(Math.min(s.b, Math.max(s.a, base[s.k] + X.gauss(r) * span * 0.25 * famAmt)) * 100) / 100; if (s.step === 1) V[s.k] = Math.round(V[s.k]); }
    else if ((s.t === 's' || s.t === 'hair') && r() < famAmt * 0.35) {
      if (s.k === 'hairStyle') { const sx = V.gender < -0.2 ? 'f' : V.gender > 0.2 ? 'm' : null; const pool = FC.HAIR.filter(h => !sx || h.sex === sx || h.sex === 'u'); V.hairStyle = pool[Math.floor(r() * pool.length)].n; }
      else if (s.grp === 'Marks & accessories' && r() < 0.6) V[s.k] = s.o[0];
      else V[s.k] = s.o[Math.floor(r() * s.o.length)];
    }
  }
  if (V.gender < 0.1) { V.beardStyle = 'none'; V.stache = 'none'; V.stubble = 0; }
  return V;
}
function famOpen() {
  famBase = clone(P); famRes = [];
  for (let i = 0; i < 12; i++) famRes.push(variant(famBase, Math.floor(Math.random() * 1e6)));
  famDraw();
  $('#fc-fam').style.display = 'flex';
}
function famDraw() {
  const slider = (id, l, v) => `<div class="row"><div class="lab"><span>${l}</span><b class="val">${v.toFixed(2)}</b></div><div class="trk"><input id="fc-${id}" type="range" min="0" max="1" step="0.01" value="${v}" style="--p:${v * 100}%"></div></div>`;
  $('#fc-famIn').innerHTML = `<div class="famL"><div class="ft">👪 Look-alikes from this face</div><div class="fbase">${FC.render(famBase, { id: 'fb', w: 150, h: 170, vb: '-175 -255 350 400' }).svg}<small>Base face (locked parts stay the same)</small></div>
    <div class="lk"><b>Keep the same (lock):</b>${LOCKS.map(L => `<label><input type="checkbox" data-l="${L.n}"${famLocks.has(L.n) ? ' checked' : ''}> ${L.n}</label>`).join('')}</div>
    ${slider('famAmt', 'How different', famAmt)}${slider('famCol', 'Colour spread (slightly up / down)', famCol)}${slider('famAge', 'Age spread', famAge)}
    <div class="seg"><button id="fc-famGo" class="on">🎲 Generate 12 more</button><button id="fc-famX">Close</button></div></div>
    <div class="famR">${famRes.map((v, i) => `<button class="fv" data-i="${i}" title="Use this face">${FC.render(v, { id: 'fv' + i, w: 150, h: 170, vb: '-175 -255 350 400' }).svg}</button>`).join('')}<div class="fhint">Click a face to use it. The base stays in Undo.</div></div>`;
  root.querySelectorAll('#fc-famIn [data-l]').forEach(c => (c.onchange = () => { c.checked ? famLocks.add(c.dataset.l) : famLocks.delete(c.dataset.l); }));
  [['famAmt', v => (famAmt = v)], ['famCol', v => (famCol = v)], ['famAge', v => (famAge = v)]].forEach(([id, set]) => { const el = $('#fc-' + id); el.oninput = () => { set(+el.value); el.style.setProperty('--p', el.value * 100 + '%'); el.closest('.row').querySelector('.val').textContent = (+el.value).toFixed(2); }; });
  $('#fc-famGo').onclick = () => { famRes = []; for (let i = 0; i < 12; i++) famRes.push(variant(famBase, Math.floor(Math.random() * 1e6))); famDraw(); };
  $('#fc-famX').onclick = () => ($('#fc-fam').style.display = 'none');
  root.querySelectorAll('#fc-famIn .fv').forEach(b => (b.onclick = () => { push(); P = clone(famRes[+b.dataset.i]); all(); root.querySelectorAll('#fc-famIn .fv').forEach(x => x.classList.toggle('on', x === b)); }));
}

// ---- canvas ----
const VB = [-200, -250, 400, 470];
let boxes = {};
function draw() { X.WANT_BOX = ffdOn; const R0 = FC.render(P, { id: 'main', w: '100%', h: '100%', vb: VB.join(' ') }); lastG = R0.G; $('#fc-face').innerHTML = R0.svg; boxes = Object.assign({}, X.FFD_BOX); X.WANT_BOX = false; drawHandles(); drawSel(); if (ffdOn) drawLattice(); else if (skinEdit) drawSkin(); if (refImg) $('#fc-refImg').style.opacity = refMode === 'over' ? refOp : 1; ffdBadge(); }
const PAIR = { eyes: 1, brows: 1, ears: 1 };
function drawSel() {
  const old = $('#fc-hand .selbox'); old && old.remove();
  if (!sel) return;
  const els = [...root.querySelectorAll(`#fc-face [data-part="${sel}"]`)]; if (!els.length) return;
  const fr = $('#fc-face').getBoundingClientRect(), k = VB[2] / fr.width; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  els.forEach(e => { const r = e.getBoundingClientRect(); if (!r.width && !r.height) return; x0 = Math.min(x0, r.left); y0 = Math.min(y0, r.top); x1 = Math.max(x1, r.right); y1 = Math.max(y1, r.bottom); });
  if (x0 > x1) return;
  const X0 = VB[0] + (x0 - fr.left) * k, Y0 = VB[1] + (y0 - fr.top) * k, W = (x1 - x0) * k, H = (y1 - y0) * k;
  const g = document.createElementNS('http://www.w3.org/2000/svg', 'g'); g.setAttribute('class', 'selbox');
  g.innerHTML = `<rect x="${X0 - 3}" y="${Y0 - 3}" width="${W + 6}" height="${H + 6}" fill="none" stroke="#3b82f6" stroke-width="1.2" stroke-dasharray="4 3"/><rect x="${X0 - 3}" y="${Y0 - 17}" width="${Math.max(60, FC.X.POS_NAME[sel].length * 6.5 + 12)}" height="13" rx="3" fill="#3b82f6"/><text x="${X0 + 3}" y="${Y0 - 7}" fill="#fff" font-size="9" font-family="Segoe UI,sans-serif">✥ ${FC.X.POS_NAME[sel]}</text>`;
  $('#fc-hand').appendChild(g);
}
function partDrag() {
  const face = $('#fc-face');
  face.addEventListener('pointerdown', e => {
    if (shadeDraw && !ffdOn) { e.preventDefault(); shadeDrawStart(e); return; }      // ✏ Draw a shade: press, drag round, let go
    if (skinEdit && P.skG === 'free' && !ffdOn) { e.preventDefault(); skinAdd(e); return; }      // ✎ Edit points: click the face = a new gradient point
    const el = e.target.closest('[data-part]'); if (!el) { if (!ffdOn) { sel = null; drawSel(); } return; }
    if (ffdOn) { e.preventDefault(); sel = el.dataset.part; draw(); return; }
    e.preventDefault(); const p = el.dataset.part, side = +(el.dataset.side || 1); sel = p; push();
    const k = VB[2] / face.getBoundingClientRect().width; let lx = e.clientX, ly = e.clientY, moved = 0;
    $('#fc-tip').textContent = `${FC.X.POS_NAME[p] || (p.startsWith('shd_') ? 'Shade' : p)}: drag to move · wheel = size · Alt+wheel = rotate · double-click = reset`; $('#fc-tip').style.opacity = 1;
    const mv = ev => { const dx = (ev.clientX - lx) * k, dy = (ev.clientY - ly) * k; lx = ev.clientX; ly = ev.clientY; moved += Math.abs(dx) + Math.abs(dy); P[p + '_mx'] += PAIR[p] && side < 0 ? -dx : dx; P[p + '_my'] += dy; draw(); };
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); $('#fc-tip').style.opacity = 0; if (moved < 2) { hist.pop(); const g = FC.X.POS_GROUP[p]; if (g && g !== cur) { cur = g; query = ''; $('#fc-find').value = ''; } } rail(); panel(); drawSel(); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
  });
  face.addEventListener('wheel', e => {
    if (ffdOn) return;
    const el = e.target.closest('[data-part]'); const p = el ? el.dataset.part : sel; if (!p) return;
    e.preventDefault(); sel = p;
    if (e.altKey) P[p + '_mr'] = Math.max(-180, Math.min(180, P[p + '_mr'] + e.deltaY * 0.05)); else P[p + '_ms'] = Math.max(0.05, Math.min(5, P[p + '_ms'] * (1 - e.deltaY * 0.001)));
    draw(); panelValues();
  }, { passive: false });
  face.addEventListener('dblclick', e => { if (ffdOn) return; const el = e.target.closest('[data-part]'); if (!el) return; const p = el.dataset.part; push(); P[p + '_mx'] = 0; P[p + '_my'] = 0; P[p + '_ms'] = 1; P[p + '_mr'] = 0; all(); });
}
function drawHandles() {
  const hs = FC.handles(P), svg = $('#fc-hand');
  svg.setAttribute('viewBox', VB.join(' '));
  if (!showHandles || ffdOn) { svg.innerHTML = ''; return; }
  svg.innerHTML = hs.map(h => `<g class="hd" data-id="${h.id}"><circle cx="${-h.at[0]}" cy="${h.at[1]}" r="4" class="ghost"/><circle cx="${h.at[0]}" cy="${h.at[1]}" r="12" class="hit"/><circle cx="${h.at[0]}" cy="${h.at[1]}" r="4.5" class="dot"/><title>${h.tip}</title></g>`).join('');
  svg.querySelectorAll('.hd').forEach(g => {
    const h = hs.find(x => x.id === g.dataset.id);
    g.onpointerdown = e => {
      e.preventDefault(); push(); g.setPointerCapture(e.pointerId);
      const k = VB[2] / svg.getBoundingClientRect().width; let lx = e.clientX, ly = e.clientY;
      $('#fc-tip').textContent = h.tip; $('#fc-tip').style.opacity = 1;
      g.onpointermove = ev => { const dx = (ev.clientX - lx) * k, dy = (ev.clientY - ly) * k; lx = ev.clientX; ly = ev.clientY; const mv = (ax, d) => { if (!ax) return; const s = BY[ax[0]], Rg = rangeOf(s); P[ax[0]] = Math.min(Rg.b, Math.max(Rg.a, P[ax[0]] + d * ax[1])); }; mv(h.x, dx); mv(h.y, dy); draw(); panelValues(); };
      g.onpointerup = () => { g.onpointermove = null; $('#fc-tip').style.opacity = 0; rail(); panel(); };
    };
  });
}
function panelValues() { root.querySelectorAll('#fc-panel .row').forEach(row => { const s = BY[row.dataset.k], inp = row.querySelector('input[type=range]'); if (s && inp) { const Rg = rangeOf(s); inp.value = P[s.k]; inp.style.setProperty('--p', ((P[s.k] - Rg.a) / (Rg.b - Rg.a) * 100) + '%'); row.querySelector('.val').value = fmt(s, P[s.k]); row.classList.toggle('mod', isMod(s)); } }); }
function starts() {
  const START = START_NOW();
  $('#fc-starts').innerHTML = START.map((st, i) => `<button class="st${i === startIdx ? ' on' : ''}" data-i="${i}" title="Start from ${st.n} (just slider values)">${FC.render(Object.assign(FC.defaults(), st.p, { kind: mode }), { id: 's' + i, w: 80, h: 88, vb: '-165 -250 330 360' }).svg}<span>${st.n}</span></button>`).join('');
  root.querySelectorAll('#fc-starts .st').forEach(b => (b.onclick = () => { push(); startIdx = +b.dataset.i; P = Object.assign(FC.defaults(), clone(START[startIdx].p), { kind: mode }); all(); starts(); }));
}
function all() { rail(); panel(); draw(); if (turnUI) turnUI.redraw(); }

function setup() {
  $('#fc-undo').onclick = undo; $('#fc-redo').onclick = redo;
  $('#fc-rnd').onclick = () => { push(); randomize('all'); startIdx = -1; all(); starts(); };
  $('#fc-rndAll').onclick = () => { push(); P = randomCreature(randomHuman()); startIdx = -1; all(); starts(); };
  $('#fc-rst').onclick = () => { push(); if (mode === 'creature') { const D = FC.defaults(); X.CREATURE_KEYS.forEach(k => (P[k] = D[k])); for (const k of Object.keys(X.CREATURE_OPTS)) if (X.CREATURE_OPTS[k].includes(P[k])) P[k] = D[k]; } else P = Object.assign(FC.defaults(), { kind: 'human' }); startIdx = -1; all(); starts(); };
  root.querySelectorAll('#fc-top [data-mode]').forEach(b => (b.onclick = () => { setView('edit'); setMode(b.dataset.mode); }));
  root.querySelectorAll('#fc-top [data-view]').forEach(b => (b.onclick = () => setView('turn')));
  if (opts.what) $('#fc-what').value = opts.what;
  $('#fc-apply').onclick = () => opts.onApply && opts.onApply(clone(P), $('#fc-what').value);
  $('#fc-new').onclick = () => opts.onNew && opts.onNew(clone(P));
  $('#fc-close').onclick = () => opts.onClose && opts.onClose();
  $('#fc-ffd').onclick = () => { ffdOn = !ffdOn; $('#fc-ffd').classList.toggle('on', ffdOn); $('#fc-ffdbar').style.display = ffdOn ? 'flex' : 'none'; if (ffdOn && !sel) sel = 'mouth'; draw(); };
  $('#fc-ffdn').onchange = e => { ffdN = +e.target.value; if (sel) { push(); P.ffd = Object.assign({}, P.ffd, { [sel]: latticeZero(ffdN) }); } draw(); };
  $('#fc-ffdreset').onclick = () => { if (!sel || !P.ffd || !P.ffd[sel]) return; push(); const f = Object.assign({}, P.ffd); delete f[sel]; P.ffd = f; draw(); };
  $('#fc-ffdall').onclick = () => { if (!P.ffd) return; push(); delete P.ffd; draw(); };
  if (opts.applyLabel) $('#fc-apply').textContent = opts.applyLabel; if (!opts.onApply) $('#fc-apply').style.display = 'none';
  $('#fc-fambtn').onclick = famOpen;
  $('#fc-hnd').onclick = e => { showHandles = !showHandles; e.currentTarget.classList.toggle('on', showHandles); drawHandles(); };
  $('#fc-sym').onclick = e => { const on = !e.currentTarget.classList.contains('on'); e.currentTarget.classList.toggle('on', on); if (!on) { cur = 'Head'; closed.delete('Head|Asymmetry (Symmetry off)'); all(); setTimeout(() => { const el = root.querySelector('[data-h="Asymmetry (Symmetry off)"]'); el && el.scrollIntoView(); }, 30); } };
  $('#fc-find').oninput = e => { query = e.target.value.trim(); rail(); panel(); };
  $('#fc-refBtn').onclick = () => $('#fc-refFile').click();
  $('#fc-refFile').onchange = e => { const fl = e.target.files[0]; if (!fl) return; refImg = URL.createObjectURL(fl); $('#fc-refImg').src = refImg; $('#fc-stage').classList.add('hasref'); $('#fc-refBar').style.display = 'flex'; draw(); };
  root.querySelectorAll('#fc-refBar [data-m]').forEach(b => (b.onclick = () => { refMode = b.dataset.m; $('#fc-stage').classList.toggle('over', refMode === 'over'); root.querySelectorAll('#fc-refBar [data-m]').forEach(x => x.classList.toggle('on', x === b)); draw(); }));
  $('#fc-refOp').oninput = e => { refOp = +e.target.value; draw(); };
  $('#fc-refX').onclick = () => { refImg = null; $('#fc-stage').classList.remove('hasref', 'over'); $('#fc-refBar').style.display = 'none'; };
  $('#fc-save').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(P, null, 1)], { type: 'application/json' })); a.download = 'face.json'; a.click(); };
  $('#fc-svg').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([FC.render(P, { id: 'x' }).svg], { type: 'image/svg+xml' })); a.download = 'face.svg'; a.click(); };
  $('#fc-load').onclick = () => $('#fc-loadFile').click();
  $('#fc-loadFile').onchange = e => { const fl = e.target.files[0]; if (!fl) return; fl.text().then(t => { push(); P = Object.assign(FC.defaults(), JSON.parse(t)); all(); }); };
  $('#fc-cmp').onpointerdown = () => { $('#fc-face').innerHTML = FC.render(FC.defaults(), { id: 'cmp', w: '100%', h: '100%', vb: VB.join(' ') }).svg; };
  $('#fc-cmp').onpointerup = $('#fc-cmp').onpointerleave = () => draw();
  // keys stay in the Face Creator while it is open (the app's own shortcuts wait)
  addEventListener('keydown', keys, true);
  partDrag();
  $('#fc-mulAll').onchange = e => { mulAll = +e.target.value; panel(); };
  starts(); all();
  setMode(mode, true);
  window.__fcView = v => setView(v); window.__fcTurn = () => turnUI && turnUI.api;
  window.__fc = { set: (p, sec) => { P = Object.assign(FC.defaults(), p); if (sec) cur = sec; all(); }, get: () => P, mode: m => setMode(m), pick: i => { startIdx = i; P = Object.assign(FC.defaults(), clone(START_NOW()[i].p), { kind: mode }); all(); starts(); }, ffd: (on, part) => { if (on !== ffdOn) $('#fc-ffd').click(); if (part) { sel = part; draw(); } }, lattice: () => latticePts(), sec: g => { cur = g; query = ''; all(); }, fam: famOpen, sel: p => { sel = p; drawSel(); }, mul: m => { mulAll = m; panel(); } };
}
function keys(e) {
  const t = (e.composedPath && e.composedPath()[0]) || e.target, typing = t && t.tagName === 'INPUT' && (t.type === 'text' || t.type === 'number');
  if (e.key === 'F5' || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'r')) return;
  if (document.querySelector('.guide-bg')) return;      // the guide is open over the window
  if (turnUI && turnUI.key(e, typing)) { e.stopImmediatePropagation(); return; }
  e.stopImmediatePropagation();
  if (e.key === 'Escape') { if ($('#fc-fam').style.display === 'flex') { $('#fc-fam').style.display = 'none'; return; } if (ffdOn) { $('#fc-ffd').click(); return; } opts.onClose && opts.onClose(); return; }
  if (typing) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
}
function setMode(m, quiet) {
  if (!quiet && m === mode) return;
  if (!quiet) {      // each mode keeps its own face + undo: creature edits never change the human face
    const mine = { P, hist, fut };
    if (other) { P = other.P; hist = other.hist; fut = other.fut; } else { P = Object.assign(clone(P), { kind: m }); hist = []; fut = []; }
    other = mine;
  }
  mode = m; P.kind = m; cur = GROUPS_NOW()[0]; query = ''; startIdx = -1; $('#fc-find').value = '';
  root.querySelectorAll('#fc-top [data-mode]').forEach(b => b.classList.toggle('on', b.dataset.mode === m));
  $('#fc-rndAll').style.display = m === 'creature' ? '' : 'none';
  $('#fc-rnd').title = m === 'creature' ? 'A random creature layer on this face (the face stays)' : 'A random human face (realistic, as v1)';
  $('#fc-strip .t').innerHTML = m === 'creature' ? '<b>Creature start</b> — a creature layer with its own settings; switch to 🙂 Human face to change the face under it.' : '<b>Start from</b> — each one is only slider values; pick one, then change anything.';
  root.classList.toggle('cre', m === 'creature');
  all(); starts();
}
// ---- FFD lattice (owner: "any part that does not align, fix it in a few clicks") ----
function partEl(p) { const l = [...root.querySelectorAll(`#fc-face [data-part="${p}"]`)]; return l.find(e => e.dataset.side === '1') || l[l.length - 1] || null; }
function latticePts() {
  if (!sel || !boxes[sel]) return null; const el = partEl(sel); if (!el) return null;
  const b = boxes[sel], L = (P.ffd && P.ffd[sel]) || latticeZero(ffdN), n = L.n, w = b[2] - b[0], h = b[3] - b[1];
  const m = $('#fc-hand').getScreenCTM().inverse().multiply(el.getScreenCTM()), pt = (x, y) => { const q = new DOMPoint(x, y).matrixTransform(m); return [q.x, q.y]; };
  const pts = []; for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const d = L.d[j * (n + 1) + i] || [0, 0]; pts.push(pt(b[0] + (i / n + d[0]) * w, b[1] + (j / n + d[1]) * h)); }
  return { pts, n, L, b, el, frame: [pt(b[0], b[1]), pt(b[2], b[1]), pt(b[2], b[3]), pt(b[0], b[3])] };
}
function drawLattice() {
  const svg = $('#fc-hand'); svg.setAttribute('viewBox', VB.join(' '));
  const Q = latticePts(); $('#fc-ffdpart').textContent = sel ? (sel === 'eyes' ? 'Eye white (iris inside)' : X.POS_NAME[sel] || sel) + (sel === 'eyes' || sel === 'iris' || sel === 'brows' || sel === 'ears' ? ' (both sides)' : '') : 'click a part';
  if (!Q) { svg.innerHTML = ''; return; }
  const { pts, n } = Q, line = [];
  for (let j = 0; j <= n; j++) line.push('M' + pts.slice(j * (n + 1), j * (n + 1) + n + 1).map(p => p.join(' ')).join('L'));
  for (let i = 0; i <= n; i++) { const col = []; for (let j = 0; j <= n; j++) col.push(pts[j * (n + 1) + i].join(' ')); line.push('M' + col.join('L')); }
  svg.innerHTML = `<path d="M${Q.frame.map(p => p.join(' ')).join('L')}Z" fill="none" stroke="#fff" stroke-width="0.8" stroke-dasharray="3 3" opacity="0.5"/><path d="${line.join('')}" fill="none" stroke="#3b82f6" stroke-width="1.2"/>` + pts.map((p, k) => `<g class="hd fp" data-k="${k}"><circle cx="${p[0]}" cy="${p[1]}" r="9" class="hit"/><circle cx="${p[0]}" cy="${p[1]}" r="3.6" class="dot"/></g>`).join('');
  svg.querySelectorAll('.fp').forEach(g => (g.onpointerdown = e => {
    e.preventDefault(); e.stopPropagation(); push();
    const k = +g.dataset.k, part = sel, Q0 = latticePts(); if (!Q0) return;
    const L = JSON.parse(JSON.stringify((P.ffd && P.ffd[part] && P.ffd[part].n === Q0.n) ? P.ffd[part] : latticeZero(Q0.n)));
    const inv = Q0.el.getScreenCTM().inverse(), w = Q0.b[2] - Q0.b[0], h = Q0.b[3] - Q0.b[1];
    let last = new DOMPoint(e.clientX, e.clientY).matrixTransform(inv);
    // window listeners: the lattice is redrawn on every move, so the dot under the mouse is a new element each time
    const mv = ev => { const q = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(inv), d = L.d[k]; d[0] += (q.x - last.x) / w; d[1] += (q.y - last.y) / h; last = q; P.ffd = Object.assign({}, P.ffd, { [part]: JSON.parse(JSON.stringify(L)) }); draw(); };
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); rail(); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
  }));
}
function ffdBadge() { const used = Object.keys(P.ffd || {}).filter(p => latticeUsed(P.ffd[p])); const b = $('#fc-ffd'); if (b) b.textContent = '▦ FFD' + (used.length ? ` (${used.length})` : ''); }
let turnUI = null;
function setView(v) { const turn = v === 'turn'; if (turn && !turnUI) turnUI = mountTurn(root, { get: () => P, set: q => { P = q; }, push, guide: () => opts.guide && opts.guide() }); $('#fc-main').style.display = turn ? 'none' : ''; const nt = $('#fc-notes'); if (nt) nt.style.display = turn ? 'none' : ''; if (turnUI) turnUI.show(turn); root.querySelectorAll('#fc-top [data-view]').forEach(b => b.classList.toggle('on', turn)); root.querySelectorAll('#fc-top [data-mode]').forEach(b => b.classList.toggle('on', !turn && b.dataset.mode === mode)); if (!turn) all(); }
setup(); if (opts.view === 'turn') setView('turn');
return () => { removeEventListener('keydown', keys, true); if (window.__fc) delete window.__fc; root.innerHTML = ''; };
}
