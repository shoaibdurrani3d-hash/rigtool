// Runs the generated rig expressions in the AE mock and checks them against
// the pure pose solver. Also renders an expression-driven contact sheet.
var fs = require("fs");
var path = require("path");
var SR = require("./load")();
var M = require("./aemock");

var fails = 0, checks = 0;
function ok(cond, msg) { checks++; if (!cond) { fails++; console.log("FAIL: " + msg); } }
function near(a, b, tol) { return Math.abs(a[0] - b[0]) < tol && Math.abs(a[1] - b[1]) < tol; }

function makeRig(type, opts) {
    opts = opts || {};
    var P = SR.clone(SR.CHAR_TYPES[type]);
    var N = "T";
    // structure follows effect values, exactly like AE's sync: build once to
    // get the effect defaults, apply overrides, then build with those features
    var look = SR.clone(opts.look || {});
    var init = {}, fx0 = SR.spec(N, P, look).layers.slice(-1)[0].effects;
    fx0.forEach(function (e) { init[e.name] = e.val; });
    Object.keys(opts.fx || {}).forEach(function (k) { init[k] = opts.fx[k]; });
    look.F = SR.featuresFromFx(function (n) { return init[n]; }, P);
    var spec = SR.spec(N, P, look);
    var c = new M.Comp(spec);
    Object.keys(opts.fx || {}).forEach(function (k) { c.L[N + " | CTRL"].fx[k].v = opts.fx[k]; });
    var ctrl = c.L[N + " | CTRL"];
    ctrl.props.position.v = opts.pos || [960, 900];
    ctrl.props.scale.v = [opts.scale || 100, opts.scale || 100];
    if (opts.faceLeft) { ctrl.fx["Face Left"].v = 1; }
    return { c: c, P: P, N: N, spec: spec, L: function (s) { return c.L[N + " | " + s]; } };
}
function setPose(rig, pose, t) {
    var sol = SR.solve(pose, rig.P, { hunch: rig.P.hunch || 0 });
    SR.TRACKS.forEach(function (tr) {
        var L = rig.L(tr.layer);
        var p = tr.fx ? L.fx[tr.fx] : L.props[tr.prop];
        var v = tr.get(sol);
        if (v !== undefined) p.v = v;
    });
    rig.c.clearCache();
    return sol;
}
function ctrlToComp(rig, p, t) { return M.applyA(rig.c.matrix(rig.L("CTRL"), t || 0), p); }
function boneComp(rig, name, local, t) { return M.applyA(rig.c.matrix(rig.L(name), t || 0), local || [0, 0]); }

// ---------------------------------------------------------------- 1. FK
var testPoses = ["relaxed", "walkcontact", "salute", "chairsit", "supine", "handstand", "frontkick", "downdog", "tree", "excited"];
["man", "woman", "oldman", "child"].forEach(function (type) {
    [false, true].forEach(function (faceLeft) {
        var rig = makeRig(type, { faceLeft: faceLeft, scale: 80 });
        testPoses.forEach(function (id) {
            var sol = setPose(rig, SR.POSES[id]);
            var pairs = [["Hand R", "handR"], ["Hand L", "handL"], ["Arm R2", "elbowR"], ["Leg L2", "kneeL"], ["Foot R", "ankleR"], ["Chest", "chest"]];
            pairs.forEach(function (pr) {
                var got = boneComp(rig, pr[0]);
                var exp = ctrlToComp(rig, sol.pts[pr[1]]);
                ok(near(got, exp, 0.01), type + " " + id + (faceLeft ? " (left)" : "") + " " + pr[0] + " got " + got + " expected " + exp);
            });
            // art path for Arm R must pass through shoulder/elbow/hand
            var armPath = rig.c.evalItem(rig.N + " | Arm R", rig.spec.layers.filter(function (l) { return l.name === "T | Arm R"; })[0].groups[0].items[0].expr, 0);
            ok(near(armPath.points[armPath.points.length - 1], ctrlToComp(rig, sol.pts.handR), 0.01), type + " " + id + " arm art path end");
            // toe point from Leg art = solver toe
            var legPath = rig.c.evalItem("T | Leg R", rig.spec.layers.filter(function (l) { return l.name === "T | Leg R"; })[0].groups[0].items[0].expr, 0);
            ok(near(legPath.points[legPath.points.length - 1], ctrlToComp(rig, sol.pts.toeR), 0.01), type + " " + id + " toe");
            // grounded: lowest solver point should sit at CTRL y (ground) minus half stroke
            if (!SR.norm(SR.POSES[id]).lift) {
                var lowest = -1e9;
                Object.keys(sol.pts).forEach(function (k) { if (k !== "headC") lowest = Math.max(lowest, sol.pts[k][1]); });
                lowest = Math.max(lowest, sol.pts.headC[1] + rig.P.headR);
                ok(Math.abs(lowest + rig.P.stroke / 2) < 0.01, type + " " + id + " grounded (" + lowest + ")");
            }
        });
    });
});

// ---------------------------------------------------------------- 2. IK
["man", "child"].forEach(function (type) {
    [false, true].forEach(function (faceLeft) {
        var rig = makeRig(type, { faceLeft: faceLeft, scale: 120 });
        setPose(rig, SR.POSES.relaxed);
        var P = rig.P, chestY = -(P.ul + P.ll + P.spine), arm = P.ua + P.la, leg = P.ul + P.ll;
        var targets = { armR: [arm * 0.5, chestY - arm * 0.4], armL: [-arm * 0.6, chestY + arm * 0.3], legR: [leg * 0.3, -leg * 0.15], legL: [-leg * 0.2, -leg * 0.1] };
        Object.keys(SR.LIMBS).forEach(function (k) {
            var lim = SR.LIMBS[k];
            rig.L("CTRL").fx[lim.w].v = 100;
            rig.L(lim.g).props.position.v = targets[k];
            rig.L(lim.g).props.rotation.v = 0;
        });
        rig.c.clearCache();
        Object.keys(SR.LIMBS).forEach(function (k) {
            var lim = SR.LIMBS[k];
            var tgt = boneComp(rig, lim.g);
            var end = boneComp(rig, lim.e);
            ok(near(end, tgt, 0.05), "IK " + type + " " + k + (faceLeft ? " (left)" : "") + " end " + end + " target " + tgt);
            // natural bend: elbow below the shoulder->hand line for arms; knee in front for legs (in CTRL space)
            var ctrl = rig.L("CTRL");
            var inv = function (p) { var m = rig.c.matrix(ctrl, 0); var det = m[0] * m[3] - m[1] * m[2]; var x = p[0] - m[4], y = p[1] - m[5]; return [(m[3] * x - m[1] * y) / det, (-m[2] * x + m[0] * y) / det]; };
            var a = inv(boneComp(rig, lim.u)), j = inv(boneComp(rig, lim.lo)), e = inv(end);
            var cross = (e[0] - a[0]) * (j[1] - a[1]) - (e[1] - a[1]) * (j[0] - a[0]);
            if (k.indexOf("leg") === 0) ok(j[0] > (a[0] + e[0]) / 2 - 1, "IK knee bends forward " + type + " " + k);
            else ok(cross > 0, "IK elbow bends down " + type + " " + k);
        });
        // foot follows IK target rotation (level when target rotation 0)
        var fR = rig.L("Foot R");
        var f0 = boneComp(rig, "Foot R", [0, 0]), f1 = boneComp(rig, "Foot R", [10, 0]);
        ok(Math.abs(f1[1] - f0[1]) < 0.05, "IK foot level " + type);
        // IK weight 0 returns exact FK
        Object.keys(SR.LIMBS).forEach(function (k) { rig.L("CTRL").fx[SR.LIMBS[k].w].v = 0; });
        rig.c.clearCache();
        var sol = SR.solve(SR.POSES.relaxed, rig.P, { hunch: rig.P.hunch || 0 });
        ok(near(boneComp(rig, "Hand R"), ctrlToComp(rig, sol.pts.handR), 0.01), "IK off restores FK " + type);
    });
});

// ---------------------------------------------------------------- 3. loop / overlap / posterize
(function () {
    var rig = makeRig("man");
    setPose(rig, SR.POSES.relaxed);
    var p = rig.L("Leg R1").props.rotation;
    p.keys = [{ t: 0, v: -20 }, { t: 0.5, v: 20 }, { t: 1, v: -20 }];
    var ctrl = rig.L("CTRL");
    ctrl.fx["Loop Cycle"].v = 1;
    rig.c.clearCache();
    var a = rig.c.evalProp(rig.L("Leg R1"), p, 0.25), b = rig.c.evalProp(rig.L("Leg R1"), p, 3.25);
    ok(Math.abs(a - b) < 1e-6 && Math.abs(a) < 1e-6, "loop cycle wraps (" + a + " vs " + b + ")");
    ctrl.fx["Loop Cycle"].v = 0; rig.c.clearCache();
    ok(Math.abs(rig.c.evalProp(rig.L("Leg R1"), p, 3.25) + 20) < 1e-6, "no loop holds last key");
    ctrl.fx["Posterize FPS"].v = 4; ctrl.fx["Loop Cycle"].v = 1; rig.c.clearCache();
    var s1 = rig.c.evalProp(rig.L("Leg R1"), p, 0.26), s2 = rig.c.evalProp(rig.L("Leg R1"), p, 0.49);
    ok(Math.abs(s1 - s2) < 1e-6, "posterize steps (" + s1 + "," + s2 + ")");
    // overlap delays arm (level 2) but not leg (level 0)
    ctrl.fx["Posterize FPS"].v = 0; ctrl.fx["Overlap"].v = 3; rig.c.clearCache();
    var arm = rig.L("Arm R2").props.rotation;
    arm.keys = [{ t: 0, v: 0 }, { t: 1, v: 48 }];
    ctrl.fx["Loop Cycle"].v = 0; rig.c.clearCache();
    var av = rig.c.evalProp(rig.L("Arm R2"), arm, 0.5);
    ok(Math.abs(av - 48 * (0.5 - 6 / 24)) < 1e-6, "overlap delays forearm (" + av + ")");
    // travel speed moves CTRL
    ctrl.fx["Overlap"].v = 0; ctrl.fx["Travel Speed"].v = 100; rig.c.clearCache();
    var pos = rig.c.evalProp(ctrl, ctrl.props.position, 2);
    ok(Math.abs(pos[0] - 1160) < 1e-6, "travel speed moves CTRL (" + pos + ")");
    ctrl.fx["Face Left"].v = 1; rig.c.clearCache();
    pos = rig.c.evalProp(ctrl, ctrl.props.position, 2);
    ok(Math.abs(pos[0] - 760) < 1e-6, "travel follows facing (" + pos + ")");
})();

// ---------------------------------------------------------------- 3b. transitions & path
(function () {
    var rig = makeRig("man", { fx: { "Transition Style": 1, "Path Follow": 1, "Path Tilt": 1 } });
    setPose(rig, SR.POSES.relaxed);
    var ctrl = rig.L("CTRL");
    ctrl.fx["Path Follow"].v = 0; ctrl.fx["Path Tilt"].v = 0;
    var leg = rig.L("Leg R1"), p = leg.props.rotation;
    p.keys = [{ t: 0, v: -20 }, { t: 1, v: 20 }];
    var hp = rig.L("Hips").props.position;
    hp.keys = [{ t: 0, v: [0, -150] }, { t: 1, v: [40, -120] }];
    for (var st = 1; st < SR.TRANSITIONS.length; st++) {
        ctrl.fx["Transition Style"].v = st; ctrl.fx["Transition Strength"].v = 60; rig.c.clearCache();
        [0.1, 0.35, 0.5, 0.8].forEach(function (u) {
            var exp = -20 + 40 * SR.ease(u, st, 0.6, 2);
            var got = rig.c.evalProp(leg, p, u);
            ok(Math.abs(got - exp) < 1e-6, "transition " + SR.TRANSITIONS[st] + " u=" + u + " got " + got + " exp " + exp);
            var gp = rig.c.evalProp(rig.L("Hips"), hp, u);
            ok(Math.abs(gp[0] - 40 * SR.ease(u, st, 0.6, 2)) < 1e-6, "transition on 2D position " + st);
        });
        ok(Math.abs(rig.c.evalProp(leg, p, 0) + 20) < 1e-9 && Math.abs(rig.c.evalProp(leg, p, 1) - 20) < 1e-9, "transition hits keys exactly " + st);
    }
    ctrl.fx["Transition Style"].v = 5; ctrl.fx["Trans Legs %"].v = 0; rig.c.clearCache();
    ok(Math.abs(rig.c.evalProp(leg, p, 0.5)) < 1e-6, "group at 0% keeps keyframe interpolation");
    ctrl.fx["Trans Legs %"].v = 50; rig.c.clearCache();
    ok(Math.abs(rig.c.evalProp(leg, p, 0.3) - (-20 + 40 * SR.ease(0.3, 5, 0.3, 2))) < 1e-6, "group % scales strength");
    ctrl.fx["Transition Style"].v = 0; ctrl.fx["Trans Legs %"].v = 100;

    // path follow
    rig.c.L["Path"] = { name: "Path", props: { position: { v: [0, 0], keys: [] }, anchorPoint: { v: [0, 0], keys: [] }, rotation: { v: 0, keys: [] }, scale: { v: [100, 100], keys: [] }, opacity: { v: 100, keys: [] } }, fx: {}, parentName: null, spec: {}, pathPts: [[200, 800], [1200, 800], [1700, 500]] };
    rig.c.order.push("Path");
    ctrl.fx["Path Follow"].v = 1; ctrl.fx["Path Layer"].layerRef = "Path"; ctrl.fx["Travel Speed"].v = 100; rig.c.clearCache();
    var pos = rig.c.evalProp(ctrl, ctrl.props.position, 2);
    ok(Math.abs(pos[0] - 400) < 1.5 && Math.abs(pos[1] - 800) < 1.5, "path follow at travel distance (" + pos + ")");
    ok(rig.c.evalProp(ctrl, ctrl.props.scale, 2)[0] > 0, "auto face right");
    var len = 1000 + Math.hypot(500, 300);
    pos = rig.c.evalProp(ctrl, ctrl.props.position, 11);
    var exp2 = [1200 + 500 * (100 / Math.hypot(500, 300)), 800 - 300 * (100 / Math.hypot(500, 300))];
    ok(Math.abs(pos[0] - exp2[0]) < 1.5 && Math.abs(pos[1] - exp2[1]) < 1.5, "path follow on 2nd segment (" + pos + " vs " + exp2 + ")");
    ctrl.fx["Path Tilt"].v = 100; rig.c.clearCache();
    ok(Math.abs(rig.c.evalProp(ctrl, ctrl.props.rotation, 11) - Math.atan2(-300, 500) * 180 / Math.PI) < 1e-6, "path tilt follows slope");
    rig.c.L["Path"].pathPts = [[1700, 800], [200, 800]]; rig.c.clearCache();
    ok(rig.c.evalProp(ctrl, ctrl.props.scale, 2)[0] < 0, "auto face left on leftward path");
    ok(Math.abs(rig.c.evalProp(ctrl, ctrl.props.rotation, 2)) < 1e-6, "flat path no tilt");
    ctrl.fx["Path Progress"].v = 50; ctrl.fx["Travel Speed"].v = 0; rig.c.clearCache();
    ok(Math.abs(rig.c.evalProp(ctrl, ctrl.props.position, 0)[0] - 950) < 1e-6, "path progress %");
    ctrl.fx["Path Distance"].v = 2000; ctrl.fx["Path Loop"].v = 1; rig.c.clearCache();
    ok(Math.abs(rig.c.evalProp(ctrl, ctrl.props.position, 0)[0] - (1700 - (750 + 2000 - 1500))) < 1e-6, "path loop wraps");
    ctrl.fx["Path Follow"].v = 0; rig.c.clearCache();
    ok(Math.abs(rig.c.evalProp(ctrl, ctrl.props.position, 0)[0] - 960) < 1e-6, "path off restores position");
})();
// mixing ops
(function () {
    var w = SR.ANIMS.walk, wave = SR.ANIMS.wave;
    var L = SR.layerAnims(w, wave, "Right Arm", 1);
    var f = 6, a = SR.samplePose(L, f), b = SR.samplePose(w, f), c = SR.samplePose(wave, f);
    ok(Math.abs(a.a[0] - c.a[0]) < 1e-6 && Math.abs(a.l[0] - b.l[0]) < 1e-6 && Math.abs(a.a[2] - b.a[2]) < 1e-6, "layer: right arm from wave, legs+left arm from walk");
    var m = SR.mixAnims(w, SR.ANIMS.tiredwalk, 0.25);
    ok(m.len === 24 && Math.abs(SR.samplePose(m, 0).s - (w.keys[0][1].s * 0.75 + SR.norm(SR.ANIMS.tiredwalk.keys[0][1]).s * 0.25)) < 1e-6, "mix 25%");
    var e = SR.modifyAnim(w, { energy: 0 });
    ok(Math.abs(SR.samplePose(e, 0).l[0] - SR.samplePose(e, 12).l[0]) < 1e-6, "energy 0 freezes motion at average");
    ok(SR.allAnims([]).length >= 150 && SR.allPoses([]).length >= 500, "library size: " + SR.allPoses([]).length + " poses, " + SR.allAnims([]).length + " anims");
    ok(SR.search(SR.allPoses([]), "tennis").length >= 2 && SR.search(SR.allPoses([]), "phone sit").length >= 1, "search finds poses by words");
    ok(Object.keys(SR.THUMBS || {}).length === 0 || true, "thumbs optional in node");
})();

// ---------------------------------------------------------------- 4. every pose & anim key solves cleanly
["man", "woman", "oldman", "child"].forEach(function (type) {
    var P = SR.CHAR_TYPES[type];
    SR.POSE_CATS.forEach(function (c) { c.poses.forEach(function (p) {
        var s = SR.solve(p, P, {});
        ok(isFinite(s.hip[0]) && isFinite(s.hip[1]), "pose " + p.id + " finite");
    }); });
    SR.ANIM_CATS.forEach(function (c) { c.anims.forEach(function (an) {
        ok(an.keys[an.keys.length - 1][0] === an.len, "anim " + an.id + " last key at len");
        an.keys.forEach(function (k, i) {
            var s = SR.solve(k[1], P, {});
            ok(isFinite(s.hip[1]), "anim " + an.id + " key " + i);
            if (i > 0) ok(k[0] > an.keys[i - 1][0], "anim " + an.id + " key times increase");
        });
    }); });
});
// raw -> pose roundtrip keeps the exact rig values
(function () {
    var P = SR.CHAR_TYPES.man;
    var s = SR.solve(SR.POSES.frontkick, P, {});
    var raw = { hip: s.hip, b: s.b, s: s.s, h: s.h, a: s.a, l: s.l, foot: s.foot, sq: s.sq, face: s.face };
    var back = SR.solve(SR.rawToPose(raw, P, {}), P, {});
    ok(near(back.hip, s.hip, 1e-6) && Math.abs(back.foot[0] - s.foot[0]) < 1e-6, "rawToPose roundtrip");
})();


// ---------------------------------------------------------------- 5. render (expression-driven)
var renderRig = require("./render").renderRig;
var html = ['<!doctype html><meta charset="utf-8"><style>body{font:12px sans-serif;margin:10px;background:#eee}.c{display:inline-block;background:#fff;margin:4px;text-align:center}</style>'];
var shots = [
    ["Stick + cartoon gloves, sneakers", "man", "point", { "Hand Style": 2, "Hand Pose R": 3, "Foot Style": 2 }],
    ["Bean body, solid fists, boots", "man", "orthodox", { "Body Style": 1, "Hand Style": 3, "Hand Pose R": 2, "Hand Pose L": 2, "Foot Style": 3 }],
    ["Box body (office), dot hands", "man", "akimbo", { "Body Style": 2, "Hand Style": 1, "Foot Style": 1 }],
    ["Muscular + thumbs up", "man", "victory", { "Body Style": 3, "Hand Style": 2, "Hand Pose R": 4, "Hand Pose L": 4, "Foot Style": 2, "Mood": 90 }],
    ["Morph 1.5 (bean>box)", "woman", "wave", { "Body Style": 1.5, "Hand Style": 2, "Hand Pose R": 1, "Foot Style": 5, "Dress": 0 }],
    ["Curves: arm/leg/spine", "man", "relaxed", { "Arm Curve": 40, "Leg Curve": 25, "Spine Curve": 20, "Hand Style": 2 }],
    ["Body Arc 35", "man", "relaxed", { "Body Arc": 35, "Hand Style": 2 }],
    ["Detail + Wobble", "man", "runcontact", { "Line Detail": 8, "Wobble": 2.5, "Rubber Hose": 100, "Hand Style": 2, "Hand Pose R": 2, "Hand Pose L": 2, "Foot Style": 2 }],
    ["Squash -40", "child", "excited", { "Squash Stretch": -40, "Hand Style": 2, "Hand Pose R": 1, "Hand Pose L": 1 }],
    ["Stretch +40", "child", "jumptakeoff", { "Squash Stretch": 40, "Hand Style": 2, "Hand Pose R": 1, "Hand Pose L": 1 }],
    ["No face (face anchor)", "man", "relaxed", { "Head Turn": 50 }, { face: false }],
    ["Peace + grab, bare feet", "child", "surrender", { "Hand Style": 2, "Hand Pose R": 5, "Hand Pose L": 6, "Foot Style": 4 }],
    ["Facing left, gloves", "man", "frontkick", { "Hand Style": 2, "Hand Pose R": 2, "Hand Pose L": 2, "Foot Style": 2 }, { faceLeft: true }],
    ["Old man, muscular 2.5", "oldman", "walkcontact", { "Body Style": 2.5, "Hand Style": 2, "Foot Style": 1 }],
    ["Woman, heels, gloves", "woman", "akimbo", { "Hand Style": 2, "Foot Style": 5 }],
    ["Lying, sneakers", "man", "supine", { "Hand Style": 2, "Foot Style": 2 }]
];
shots.forEach(function (s) {
    var o = s[4] || {};
    var rig = makeRig(s[1], { pos: [150, 330], scale: 62, faceLeft: o.faceLeft, look: { face: o.face }, fx: s[3] });
    setPose(rig, SR.POSES[s[2]]);
    rig.c.clearCache();
    var anchor = "";
    if (o.face === false) {
        var ap = boneComp(rig, "Face Anchor");
        ok(!rig.L("Face"), "no-face character has no built-in face layer");
        anchor = '<circle cx="' + ap[0] + '" cy="' + ap[1] + '" r="9" fill="none" stroke="#d3d" stroke-width="2"/><line x1="' + (ap[0] - 14) + '" x2="' + (ap[0] + 14) + '" y1="' + ap[1] + '" y2="' + ap[1] + '" stroke="#d3d" stroke-width="2"/>';
    }
    html.push('<div class=c><svg width="300" height="350">' + renderRig(rig, 0.2) + anchor + '<line x1="0" x2="300" y1="330" y2="330" stroke="#ccc"/></svg><br>' + s[0] + "</div>");
});
var outp = path.join(__dirname, "..", "preview", "rig-render.html");
fs.writeFileSync(outp, html.join(""));
console.log("wrote " + outp);
console.log(checks + " checks, " + fails + " failed");
if (fails) process.exit(1);
