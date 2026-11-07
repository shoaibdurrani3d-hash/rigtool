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
["core.js", "rig.js", "poses.js", "anims.js", "ae.jsx"].forEach(function (f) {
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

// ---------------------------------------------------------------- render what AE code built
function domSpec() {
    var layers = [];
    comp._layers.slice(0).reverse().forEach(function (l) {
        var groups = [];
        if (l._contents) {
            l._contents.children.forEach(function (g) {
                var items = [], cont = g.property("ADBE Vectors Group");
                cont.children.forEach(function (it) {
                    function v(p) { return p.expression || p._v; }
                    if (it.matchName === "ADBE Vector Shape - Group") {
                        var sp = it.property("ADBE Vector Shape");
                        if (sp.expression) items.push({ t: "path", expr: sp.expression });
                        else if (sp._v) items.push({ t: "shape", v: sp._v.vertices, i: sp._v.inTangents, o: sp._v.outTangents, closed: sp._v.closed });
                    } else if (it.matchName === "ADBE Vector Shape - Ellipse") items.push({ t: "ellipse", size: v(it.property(1)), pos: v(it.property(2)) });
                    else if (it.matchName === "ADBE Vector Shape - Rect") items.push({ t: "rect", size: v(it.property(1)), pos: v(it.property(2)), round: v(it.property(3)) });
                    else if (it.matchName === "ADBE Vector Graphic - Stroke") items.push({ t: "stroke", color: v(it.property(1)), width: v(it.property(2)) });
                    else if (it.matchName === "ADBE Vector Graphic - Fill") items.push({ t: "fill", color: v(it.property(1)) });
                });
                var op = g.property("ADBE Vector Transform Group").property("ADBE Vector Group Opacity");
                groups.push({ name: g.name, opacity: op.expression || undefined, items: items });
            });
        }
        layers.push({ name: l.name, kind: l.kind === "null" ? "null" : (l.guideLayer ? "bone" : "shape"), guide: l.guideLayer, groups: groups });
    });
    return { layers: layers };
}
var html = ['<!doctype html><meta charset="utf-8"><style>body{font:12px sans-serif;margin:10px;background:#eee}.c{display:inline-block;background:#fff;margin:4px;text-align:center}</style><h3>Built by ae.jsx in the AE DOM mock, rendered from its expressions</h3>'];
step("render", function () {
    // re-apply some motion for the frames
    A.setActive("Man"); comp.time = 0;
    A.applyAnim(SR.ANIMS.run, { mode: "loop", travel: true });
    A.setActive("Lisa"); comp.time = 0;
    A.applyAnim(SR.ANIMS.wave, { mode: "loop" });
    var spec = domSpec();
    [0, 0.12, 0.25, 0.4].forEach(function (t) {
        var C = D.toMock(E);
        var svg = renderRig({ c: C, spec: spec }, t);
        html.push('<div class=c><svg width="640" height="360" viewBox="0 0 1920 1080">' + svg + '<line x1="0" x2="1920" y1="918" y2="918" stroke="#ccc" stroke-width="3"/></svg><br>t=' + t + "s</div>");
    });
});
var out = path.join(__dirname, "..", "preview", "e2e.html");
fs.writeFileSync(out, html.join(""));
console.log("wrote " + out);
console.log("e2e: " + checks + " checks, " + fails + " failed");
if (fails) process.exit(1);
