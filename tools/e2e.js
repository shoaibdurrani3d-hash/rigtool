// End-to-end: runs the real ae.jsx + ui.jsx against the mocked AE DOM, then
// renders what was built. Catches scripting errors without After Effects.
var fs = require("fs");
var path = require("path");
var vm = require("vm");
var D = require("./aedom");
var M = require("./aemock");
var renderRig = require("./render").renderRig;

var fails = 0, checks = 0;
function ok(c, m) { checks++; if (!c) { fails++; console.log("FAIL: " + m); } }

var E = D.env();
// ---- permissive ScriptUI mock
function El(type, a1, a2) {
    var self = this;
    this.type = type; this.children = []; this.items = []; this.preferredSize = {}; this.margins = 0;
    this.layout = { layout: function () {}, resize: function () {} };
    if ((type === "dropdownlist" || type === "listbox") && Array.isArray(a2)) { a2.forEach(function (t) { self.add("item", t); }); }
    if (type === "button" || type === "checkbox" || type === "statictext" || type === "radiobutton" || type === "tab" || type === "panel") { this.text = a2; }
    if (type === "edittext") { this.text = a2; }
    if (type === "slider") { this.value = a2; }
    var sel = null;
    Object.defineProperty(this, "selection", {
        get: function () { return sel; },
        set: function (v) { sel = (typeof v === "number") ? (self.items[v] || null) : v; }
    });
}
El.prototype.add = function (type, b, c, d, e) {
    if (type === "item") { var it = { text: b, index: this.items.length }; this.items.push(it); return it; }
    var el = new El(type, b, c, d, e); this.children.push(el); return el;
};
El.prototype.removeAll = function () { this.items = []; this.selection = null; };
El.prototype.show = function () {}; El.prototype.center = function () {};
function allEls(el, out) { out = out || []; out.push(el); el.children.forEach(function (c) { allEls(c, out); }); return out; }
function find(root, type, text) { return allEls(root).filter(function (e) { return e.type === type && e.text === text; })[0]; }

var ROOT = null;
E.Window = function (type, title) { ROOT = new El("window", null, title); return ROOT; };
E.Panel = function () {};
E.$ = { colorPicker: function () { return -1; } };

var ctx = vm.createContext(Object.assign({ console: console }, E));
var SRC = path.join(__dirname, "..", "src");
["core.js", "rig.js", "poses.js", "anims.js", "library.js", "thumbs.js", "ae.jsx"].forEach(function (f) {
    vm.runInContext(fs.readFileSync(path.join(SRC, f), "utf8"), ctx, { filename: f });
});
var SR = ctx.SR, A = SR.AE, comp = E.comp;
// ExtendScript's toSource, used for metadata
vm.runInContext("Object.defineProperty(Object.prototype, \"toSource\", { value: function () { return \"(\" + JSON.stringify(this) + \")\"; }, enumerable: false });", ctx);

// post-expression evaluation through the expression mock
E.evalHook = function (prop, t) {
    var C = D.toMock(E);
    var lname = prop.layer.name, L = C.L[lname];
    var key = { "ADBE Position": "position", "ADBE Rotate Z": "rotation", "ADBE Scale": "scale", "ADBE Anchor Point": "anchorPoint", "ADBE Opacity": "opacity" }[prop.matchName];
    if (key) return C.evalProp(L, L.props[key], t);
    return C.evalProp(L, L.fx[prop.parentProperty.name], t);
};

function step(name, fn) {
    try { fn(); } catch (e) { fails++; console.log("FAIL (" + name + "): " + (e.stack || e).toString().split("\n").slice(0, 3).join(" | ")); }
    if (E.alerts.length) { console.log("  alerts during " + name + ": " + E.alerts.join(" / ")); E.alerts.length = 0; }
}
function L(n) { return comp.layer(n); }

// ---------------------------------------------------------------- UI build
step("ui build", function () {
    vm.runInContext(fs.readFileSync(path.join(SRC, "ui.jsx"), "utf8"), ctx, { filename: "ui.jsx" });
    ok(ROOT !== null, "panel built");
});
// ---------------------------------------------------------------- scenario
step("create via UI", function () { find(ROOT, "button", "Create Character").onClick(); });
ok(A.listChars().length === 1 && A.activeName === "Man", "first character created + active (" + A.listChars() + ")");
step("create woman, no face", function () {
    A.createCharacter({ type: "woman", name: "Lisa", face: false, handStyle: 2, footStyle: 5, bodyStyle: 1 });
});
ok(A.listChars().length === 2 && A.activeName === "Lisa", "second character active");
ok(L("Lisa | Face Anchor") && L("Lisa | CTRL").property("ADBE Effect Parade").property("Show Face").property(1).value === 0, "no-face character has anchor + face off");
ok(L("Man | Arm R1").locked === false && L("Man | Arm L").locked === true, "bones unlocked, art locked");

step("switch to Man + pose", function () {
    A.setActive("Man");
    comp.time = 0;
    A.applyPose(SR.POSES.point, { style: "snappy" });
});
ok(L("Man | Arm R1").transform.rotation.numKeys === 1, "Man posed");
ok(L("Lisa | Arm R1").transform.rotation.numKeys === 0, "Lisa untouched while Man active");

step("walk loop", function () {
    comp.time = 1;
    A.applyAnim(SR.ANIMS.walk, { mode: "loop", travel: true, style: "smooth" });
});
var man = A.getChar(true);
ok(man.fx("Loop Cycle").value === 1 && man.fx("Travel Speed").value > 0, "walk loop sets cycle + travel");
ok(L("Man | Leg R1").transform.rotation.numKeys === SR.ANIMS.walk.keys.length, "walk keys written");

step("Lisa jump insert x2", function () {
    A.setActive("Lisa");
    comp.time = 2;
    A.applyAnim(SR.ANIMS.jump, { mode: "insert", repeats: 2, transition: 6, style: "snappy", withFace: true });
});
ok(L("Lisa | Hips").transform.position.numKeys > 10, "Lisa jump keyed");
step("pose with hand gesture keys hold", function () {
    comp.time = 6;
    A.applyPose(vm.runInContext("SR.merge(SR.POSES.wave, { hg: [1, 0] })", ctx), { style: "snappy" });
    var hp = L("Lisa | CTRL").property("ADBE Effect Parade").property("Hand Pose R").property(1);
    ok(hp.keys.every(function (k) { return k.interp === E.KeyframeInterpolationType.HOLD; }), "hand pose keyed with hold " + JSON.stringify(hp.keys));
});
step("talk loop with mouth", function () {
    A.setActive("Man");
    comp.time = 0;
    A.applyAnim(SR.ANIMS.talk, { mode: "loop", travel: false });
});
step("mirror + key all", function () { comp.time = 0.5; A.mirrorPose("flip"); A.keyAll(); });
step("IK switch roundtrip", function () {
    comp.time = 0.5;
    var before = E.evalHook(L("Man | IK Hand R").transform.position, 0.5);
    var C0 = D.toMock(E), h0 = M.applyA(C0.matrix(C0.L["Man | Hand R"], 0.5), [0, 0]);
    A.switchIK("armR", true, true);
    var C1 = D.toMock(E), h1 = M.applyA(C1.matrix(C1.L["Man | Hand R"], 0.5), [0, 0]);
    ok(Math.abs(h0[0] - h1[0]) < 0.05 && Math.abs(h0[1] - h1[1]) < 0.05, "FK->IK keeps the hand in place " + h0 + " vs " + h1);
    A.switchIK("armR", false, true);
    var C2 = D.toMock(E), h2 = M.applyA(C2.matrix(C2.L["Man | Hand R"], 0.5), [0, 0]);
    ok(Math.abs(h0[0] - h2[0]) < 0.05 && Math.abs(h0[1] - h2[1]) < 0.05, "IK->FK keeps the hand in place " + h0 + " vs " + h2);
    A.switchIK("legL", true, false);
    var C3 = D.toMock(E), f3 = M.applyA(C3.matrix(C3.L["Man | Foot L"], 0.5), [0, 0]), f0 = M.applyA(C0.matrix(C0.L["Man | Foot L"], 0.5), [0, 0]);
    ok(Math.abs(f0[0] - f3[0]) < 0.05 && Math.abs(f0[1] - f3[1]) < 0.05, "leg FK->IK keeps the foot in place");
    A.switchIK("legL", false, false);
});
step("attach face", function () {
    A.setActive("Lisa");
    var f = comp.layers.addShape(); f.name = "MyFace eyes";
    comp._layers.forEach(function (l) { l.selected = false; }); f.selected = true;
    A.attachFace();
    ok(f.parent === L("Lisa | Face Anchor"), "face parented to anchor");
});
step("props", function () {
    comp._layers.forEach(function (l) { l.selected = false; });
    var p = A.createProp("Chair"); A.createProp("Ball"); A.createProp("Sign");
    p.selected = true; A.attachToHand("L");
    ok(p.parent === L("Lisa | Hand L"), "prop attached to hand");
});
step("save custom pose", function () { A.setActive("Man"); ok(A.saveCurrentPose("test") === true, "custom pose saved"); });
step("UI look controls", function () {
    var all = allEls(ROOT);
    all.filter(function (e) { return e.type === "slider" && e.onChange; }).forEach(function (s) { s.value = s.value; s.onChange(); });
    all.filter(function (e) { return e.type === "dropdownlist" && e.onChange; }).forEach(function (d) { d.selection = 1; d.onChange(); });
    all.filter(function (e) { return e.type === "checkbox" && e.onClick; }).forEach(function (c) { c.value = !c.value; c.onClick(); c.value = !c.value; c.onClick(); });
});
step("UI apply anim + pose buttons", function () {
    find(ROOT, "button", "Apply Pose at Playhead").onClick();
    find(ROOT, "button", "Apply Animation").onClick();
    find(ROOT, "button", "Key Hand Poses at Playhead").onClick();
});
step("delete character", function () {
    A.createCharacter({ type: "child", name: "Tmp" });
    A.deleteChar();
    ok(!L("Tmp | CTRL") && A.listChars().length === 2, "character deleted");
});
step("clear anim", function () { A.setActive("Man"); A.clearAnim(); ok(L("Man | Leg R1").transform.rotation.numKeys === 0, "cleared"); });

// ---------------------------------------------------------------- focus regression
// Clicking the panel makes AE report a non-comp active item; this used to
// trigger an endless "open a composition first" alert loop.
step("panel focus without active comp", function () {
    var ui = E.app.project.activeItem;
    E.app.project.activeItem = null;
    E.alerts.length = 0;
    for (var i = 0; i < 5; i++) { ROOT.onActivate(); }
    ok(E.alerts.length === 0, "no alerts when the panel takes focus (" + E.alerts.join(" / ") + ")");
    ok(A.getChar(true) !== null && A.listChars().length === 2, "panel keeps working on the last comp");
    find(ROOT, "button", "Apply Pose at Playhead").onClick();
    ok(E.alerts.length === 0, "buttons work while the panel has focus");
    E.app.project.activeItem = { name: "Solids folder" };
    ROOT.onActivate();
    ok(E.alerts.length === 0, "non-comp project item selected: still no alerts");
    E.app.project.activeItem = ui;
});

// ---------------------------------------------------------------- Stage 2
step("mix + save + record + reload", function () {
    A.setActive("Man");
    var mixed = vm.runInContext("SR.modifyAnim(SR.layerAnims(SR.ANIMS.walk, SR.ANIMS.wave, 'Right Arm', 1), {energy: 120, lean: 5})", ctx);
    comp.time = 0;
    A.applyAnim(mixed, { mode: "loop", travel: true });
    ok(L("Man | Arm R1").transform.rotation.numKeys === mixed.keys.length, "mix applied");
    A.addCustomAnim(mixed);
    comp.workAreaStart = 0; comp.workAreaDuration = 1;
    var rec = A.recordAnim("Recorded", 0, 1, true);
    ok(rec && rec.keys.length >= 5 && rec.len === 24, "recorded animation (" + (rec && rec.keys.length) + " keys, len " + (rec && rec.len) + ")");
    A.addCustomAnim(rec);
    var list = A.loadCustomAnims();
    ok(list.length === 2 && list[1].n === "Recorded", "custom anims persisted + reloaded");
    // a recorded loop re-applied reproduces the original motion
    A.setActive("Lisa"); comp.time = 0; A.applyAnim(list[1], { mode: "loop", travel: false });
    var C = D.toMock(E), C2;
    var a1 = C.evalProp(C.L["Lisa | Leg R1"], C.L["Lisa | Leg R1"].props.rotation, 0.5);
    var a0 = C.evalProp(C.L["Man | Leg R1"], C.L["Man | Leg R1"].props.rotation, 0.5);
    ok(Math.abs(a1 - a0) < 1.5, "recorded walk reproduces leg angle (" + a0.toFixed(2) + " vs " + a1.toFixed(2) + ")");
    A.exportPack(); A.importPack();
    ok(A.loadCustomAnims().length === 4, "pack export/import");
});
step("sequencer", function () {
    A.setActive("Man"); A.clearAnim(); comp.time = 0;
    var an = SR.ANIMS;
    A.buildSequence([{ anim: an.walk, repeats: 2, speed: 100 }, { anim: an.jump, repeats: 1 }, { anim: an.wave, repeats: 2 }], { blend: 6 });
    var hp = L("Man | Hips").transform.position;
    ok(comp.time > 4 && hp.numKeys > 20, "sequence built to t=" + comp.time.toFixed(2));
    var px = L("Man | CTRL").transform.position;
    ok(px.numKeys >= 2 && px.keys[px.keys.length - 1].v[0] > px.keys[0].v[0], "sequence travels forward");
});
step("path follow walk", function () {
    var road = comp.layers.addShape(); road.name = "Road";
    road.transform.position.setValue([0, 0]);
    road.pathPts = [[100, 900], [700, 900], [1300, 650], [1850, 650]];
    comp._layers.forEach(function (l) { l.selected = false; }); road.selected = true;
    A.setActive("Man"); A.clearAnim();
    L("Man | CTRL").transform.position.keys = [];
    A.setPathFromSelection();
    var ch = A.getChar(true);
    ok(ch.fx("Path Follow").value === 1 && ch.fx("Path Layer").value === road.index, "path picked");
    ch.fx("Path Tilt").setValue(40);
    comp.time = 0;
    A.applyAnim(SR.ANIMS.walk, { mode: "insert", repeats: 6, travel: true, transition: 0 });
    var pd = ch.fx("Path Distance");
    ok(pd.numKeys === 2 && pd.keys[1].v > 300, "walk keys path distance (" + (pd.keys[1] && pd.keys[1].v) + ")");
    var C = D.toMock(E);
    var p0 = C.evalProp(C.L["Man | CTRL"], C.L["Man | CTRL"].props.position, 0), p3 = C.evalProp(C.L["Man | CTRL"], C.L["Man | CTRL"].props.position, 3);
    ok(Math.abs(p0[0] - 100) < 1 && p3[1] < 900, "walks along path uphill (" + p0 + " -> " + p3 + ")");
});
step("UI stage 2 buttons", function () {
    find(ROOT, "button", "Apply Mix").onClick();
    find(ROOT, "button", "Save Mix as Animation...").onClick();
    find(ROOT, "button", "Add Base").onClick();
    find(ROOT, "button", "Add Mix").onClick();
    find(ROOT, "button", "Build Sequence at Playhead").onClick();
    find(ROOT, "button", "Save Work Area as Animation...").onClick();
    find(ROOT, "button", "Stop Following").onClick();
});

// ---------------------------------------------------------------- optimisation + sync + recording
function exprCount(prefix) {
    var n = 0;
    comp._layers.forEach(function (l) {
        if (l.name.indexOf(prefix + " | ") !== 0) return;
        function walk(p) { if (p.expression) n++; p.children.forEach(walk); }
        Object.keys(l.transform).forEach(function (k) { if (l.transform[k].expression) n++; });
        walk(l._effects); if (l._contents) walk(l._contents);
    });
    return n;
}
function stackOf(prefix) { return comp._layers.filter(function (l) { return l.name.indexOf(prefix + " | ") === 0; }).map(function (l) { return l.name.slice(prefix.length + 3); }); }
step("lean rig + sync", function () {
    A.createCharacter({ type: "man", name: "Perf" });
    ok(exprCount("Perf") <= 70, "plain character expression count (" + exprCount("Perf") + ")");
    ok(!L("Perf | Palm R") && !L("Perf | Shoe R") && !L("Perf | Torso"), "unused parts are not built");
    var before = stackOf("Perf").length;
    A.setFx("Hand Style", 2);
    ok(L("Perf | Palm R") && L("Perf | Palm L"), "hand style adds palm layers");
    var st = stackOf("Perf");
    ok(st.indexOf("Palm R") === st.indexOf("Arm R") - 1, "palm R sits right above arm R (" + st.slice(0, 8).join(",") + ")");
    ok(st.indexOf("Palm L") > st.indexOf("Arm L"), "palm L sits right below arm L");
    var n1 = exprCount("Perf");
    A.setFx("Foot Style", 3); A.setFx("Body Style", 1.5);
    ok(L("Perf | Shoe L") && L("Perf | Torso"), "shoes + torso added");
    A.setFx("Hand Style", 0); A.setFx("Foot Style", 0); A.setFx("Body Style", 0);
    ok(stackOf("Perf").length === before && !L("Perf | Palm R"), "turning parts off removes their layers");
    // control size rebuilds only the icons; keys survive
    comp.time = 0; A.applyPose(SR.POSES.point, {});
    A.setFx("Control Size", 40);
    ok(L("Perf | Arm R1").transform.rotation.numKeys === 1, "keys survive sync");
    ok(L("Perf | Hips")._contents.children[0].property("ADBE Vectors Group").children[0].property(1)._v[0] === 40 * 1.1, "joint icon resized");
    // face toggle keeps attached face
    var f = comp.layers.addShape(); f.name = "Perf eyes";
    comp._layers.forEach(function (l) { l.selected = false; }); f.selected = true;
    A.attachFace();
    ok(!L("Perf | Face") && f.parent === L("Perf | Face Anchor"), "attach face removes built-in face, keeps anchor link");
    A.setFx("Show Face", 1);
    ok(L("Perf | Face") && f.parent === L("Perf | Face Anchor"), "built-in face back, external face still attached");
    A.setFx("Transition Style", 3);
    ok(/ez\(uu/.test(L("Perf | Leg R1").transform.rotation.expression), "transition code added when style on");
    A.setFx("Transition Style", 0);
    ok(!/ez\(uu/.test(L("Perf | Leg R1").transform.rotation.expression), "transition code removed when off");
    A.sync(); A.sync();
    ok(stackOf("Perf").length === before, "repeated sync is a no-op");
});
step("record IK-handle animation and copy to a new character", function () {
    A.setActive("Perf"); A.clearAnim();
    var ch = A.getChar(true);
    A.switchIK("armR", true, false);
    var G = L("Perf | IK Hand R").transform.position, g0 = G.valueAtTime(0, true);
    G.setValueAtTime(0, g0); G.setValueAtTime(0.5, [g0[0] + 60, g0[1] - 140]); G.setValueAtTime(1, g0);
    var pos = ch.ctrl.transform.position, p0 = pos.valueAtTime(0, true);
    pos.setValueAtTime(0, p0); pos.setValueAtTime(1, [p0[0] + 200, p0[1]]);
    var an = A.recordAnim("IK wave", 0, 1, false);
    ok(an.keys.length >= 3 && an.keys.length < 26, "recording reduced to " + an.keys.length + " keys");
    ok(an.travel && Math.abs(an.travel.px - 200) < 1, "travel recorded (" + (an.travel && an.travel.px) + ")");
    var a0 = SR.norm(an.keys[0][1]).a[0], aMid = SR.samplePose(an, 12).a[0];
    ok(Math.abs(aMid - a0) > 30, "IK-driven arm motion captured (" + a0.toFixed(1) + " -> " + aMid.toFixed(1) + ")");
    A.createCharacter({ type: "child", name: "Kid" });
    A.setActive("Perf");
    A.copyAnimTo("Kid", 0, 1, { loop: false });
    var kr = L("Kid | Arm R1").transform.rotation;
    ok(kr.numKeys >= 3, "copied onto the new character (" + kr.numKeys + " keys)");
    var kp = L("Kid | CTRL").transform.position;
    ok(kp.numKeys === 2 && kp.keys[1].v[0] - kp.keys[0].v[0] > 50, "copy travels too");
    A.setActive("Kid"); A.deleteChar(); A.setActive("Perf"); A.deleteChar();
});

// ---------------------------------------------------------------- Stage 3 browser
step("library browser search + thumbnails", function () {
    A.setActive("Man");
    var search = allEls(ROOT).filter(function (e) { return e.type === "edittext" && e.onChanging; });
    ok(search.length === 2, "two search boxes (poses, anims)");
    var lists = allEls(ROOT).filter(function (e) { return e.type === "listbox" && e.onDoubleClick; });
    allEls(ROOT).filter(function (e) { return e.type === "dropdownlist" && e.items.length && e.items[0].text === "All"; }).forEach(function (d) { d.selection = 0; d.onChange(); });
    search[0].text = "golf"; search[0].onChanging();
    ok(lists[0].items.length === 2, "pose search 'golf' -> " + lists[0].items.length);
    lists[0].selection = 1; lists[0].onChange();
    var img = allEls(ROOT).filter(function (e) { return e.type === "image"; })[0];
    ok(typeof img.image === "string" && img.image.charCodeAt(0) === 0x89 && img.image.substr(1, 3) === "PNG", "thumbnail is PNG data");
    comp.time = 0;
    find(ROOT, "button", "Apply Pose at Playhead").onClick();
    ok(L("Man | Spine").transform.rotation.numKeys >= 1, "applied pose from search");
    search[1].text = "robot"; search[1].onChanging();
    ok(lists[1].items.length >= 1 && /Robot Walk/.test(lists[1].items[0].text), "anim search robot: " + lists[1].items.map(function (x) { return x.text; }).join(" / "));
    find(ROOT, "button", "Apply Animation").onClick();
    var k = L("Man | Leg R1").transform.rotation.keys;
    ok(k.length > 2 && k.every(function (q) { return q.interp === E.KeyframeInterpolationType.HOLD; }), "Auto easing uses the animation's own (stepped) style");
    search[0].text = ""; search[0].onChanging(); search[1].text = ""; search[1].onChanging();
    ok(lists[0].items.length > 0, "clear search restores list");
});
step("every animation applies", function () {
    A.setActive("Man");
    var all = SR.allAnims([]), n = 0;
    for (var i = 0; i < all.length; i++) { A.clearAnim(); comp.time = 0; A.applyAnim(all[i], { mode: all[i].loop ? "loop" : "insert", travel: true }); n++; }
    ok(n === all.length, "applied " + n + " animations without errors");
});

// ---------------------------------------------------------------- render what AE code built
function domSpec() {
    var layers = [];
    comp._layers.slice(0).reverse().forEach(function (l) {
        var groups = [];
        function conv(g) {
                var items = [], cont = g.property("ADBE Vectors Group");
                cont.children.forEach(function (it) {
                    function v(p) { return p.expression || p._v; }
                    if (it.matchName === "ADBE Vector Group") { items.push(Object.assign({ t: "group" }, conv(it))); }
                    else if (it.matchName === "ADBE Vector Shape - Group") {
                        var sp = it.property("ADBE Vector Shape");
                        if (sp.expression) items.push({ t: "path", expr: sp.expression });
                        else if (sp._v) items.push({ t: "shape", v: sp._v.vertices, i: sp._v.inTangents, o: sp._v.outTangents, closed: sp._v.closed });
                    } else if (it.matchName === "ADBE Vector Shape - Ellipse") items.push({ t: "ellipse", size: v(it.property(1)), pos: v(it.property(2)) });
                    else if (it.matchName === "ADBE Vector Shape - Rect") items.push({ t: "rect", size: v(it.property(1)), pos: v(it.property(2)), round: v(it.property(3)) });
                    else if (it.matchName === "ADBE Vector Graphic - Stroke") items.push({ t: "stroke", color: v(it.property(1)), width: v(it.property(2)) });
                    else if (it.matchName === "ADBE Vector Graphic - Fill") items.push({ t: "fill", color: v(it.property(1)) });
                });
                var op = g.property("ADBE Vector Transform Group").property("ADBE Vector Group Opacity");
                return { name: g.name, opacity: op.expression || op._v, items: items };
        }
        if (l._contents) { l._contents.children.forEach(function (g) { groups.push(conv(g)); }); }
        layers.push({ name: l.name, kind: l.kind === "null" ? "null" : (l.guideLayer ? "bone" : "shape"), guide: l.guideLayer, groups: groups });
    });
    return { layers: layers };
}
var html = ['<!doctype html><meta charset="utf-8"><style>body{font:12px sans-serif;margin:10px;background:#eee}.c{display:inline-block;background:#fff;margin:4px;text-align:center}</style><h3>Built by ae.jsx in the AE DOM mock, rendered from its expressions</h3>'];
step("render", function () {
    A.setActive("Man");
    var ch = A.getChar(true);
    ch.fx("Path Follow").setValue(1);
    A.setActive("Lisa"); comp.time = 0;
    A.clearAnim();
    A.applyAnim(SR.ANIMS.wave, { mode: "loop" });
    A.getChar(true).fx("Transition Style").setValue(5);
    var spec = domSpec();
    [0, 1, 2, 3, 4, 5].forEach(function (t) {
        var C = D.toMock(E);
        var svg = renderRig({ c: C, spec: spec }, t);
        html.push('<div class=c><svg width="420" height="236" viewBox="0 0 1920 1080"><polyline points="100,900 700,900 1300,650 1850,650" fill="none" stroke="#9c9" stroke-width="6"/>' + svg + '</svg><br>t=' + t + "s</div>");
    });
});
var out = path.join(__dirname, "..", "preview", "e2e.html");
fs.writeFileSync(out, html.join(""));
console.log("wrote " + out);
console.log("e2e: " + checks + " checks, " + fails + " failed");
if (fails) process.exit(1);
