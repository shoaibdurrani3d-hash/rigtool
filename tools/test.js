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
    var spec = SR.spec(N, P, opts.look || {});
    var c = new M.Comp(spec);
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
        p.v = tr.get(sol);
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
            var armPath = rig.c.evalItem(rig.N + " | Arm R", rig.spec.layers.filter(function (l) { return l.name === "T | Arm R"; })[0].groups[1].items[0].expr, 0);
            ok(near(armPath.points[2], ctrlToComp(rig, sol.pts.handR), 0.01), type + " " + id + " arm art path end");
            // toe point from Leg art = solver toe
            var legPath = rig.c.evalItem("T | Leg R", rig.spec.layers.filter(function (l) { return l.name === "T | Leg R"; })[0].groups[0].items[0].expr, 0);
            ok(near(legPath.points[3], ctrlToComp(rig, sol.pts.toeR), 0.01), type + " " + id + " toe");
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

console.log(checks + " checks, " + fails + " failed");

// ---------------------------------------------------------------- 5. render (expression-driven)
function renderRig(rig, t) {
    var c = rig.c, out = [];
    rig.spec.layers.forEach(function (s) {
        if (s.kind !== "shape" || s.guide) return;
        var L = c.L[s.name];
        var op = c.evalProp(L, L.props.opacity, t);
        if (op <= 0) return;
        var Mx = c.matrix(L, t);
        // groups draw bottom-up: last group in the list is the bottom
        s.groups.slice(0).reverse().forEach(function (g) {
            if (g.opacity && c.evalItem(s.name, g.opacity, t) <= 0) return;
            var stroke = null, fill = null, shapes = [];
            g.items.forEach(function (it) {
                if (it.t === "stroke") stroke = { col: c.evalItem(s.name, it.color, t), w: c.evalItem(s.name, it.width, t) };
                else if (it.t === "fill") fill = c.evalItem(s.name, it.color, t);
                else shapes.push(it);
            });
            var sc = Math.sqrt(Mx[0] * Mx[0] + Mx[2] * Mx[2]);
            function col(cv) { return "rgb(" + cv.slice(0, 3).map(function (v) { return Math.round(v * 255); }).join(",") + ")"; }
            var st = stroke ? ' stroke="' + col(stroke.col) + '" stroke-width="' + (stroke.w * sc).toFixed(2) + '" stroke-linecap="round" stroke-linejoin="round"' : "";
            var fl = ' fill="' + (fill ? col(fill) : "none") + '"';
            shapes.forEach(function (it) {
                if (it.t === "path") {
                    var p = c.evalItem(s.name, it.expr, t);
                    var pts = p.points.map(function (q) { return M.applyA(Mx, q); });
                    var d = "M" + pts[0].join(",");
                    for (var i = 1; i < pts.length; i++) {
                        var o = p.outTangents && p.outTangents[i - 1] ? M.applyA(Mx, [p.points[i - 1][0] + p.outTangents[i - 1][0], p.points[i - 1][1] + p.outTangents[i - 1][1]]) : pts[i - 1];
                        var n = p.inTangents && p.inTangents[i] ? M.applyA(Mx, [p.points[i][0] + p.inTangents[i][0], p.points[i][1] + p.inTangents[i][1]]) : pts[i];
                        d += " C" + o.join(",") + " " + n.join(",") + " " + pts[i].join(",");
                    }
                    if (p.closed) d += " Z";
                    out.push('<path d="' + d + '"' + fl + st + "/>");
                } else if (it.t === "ellipse") {
                    var sz = c.evalItem(s.name, it.size, t), ps = c.evalItem(s.name, it.pos, t);
                    var cc = M.applyA(Mx, ps);
                    var rot = Math.atan2(Mx[2], Mx[0]) * 180 / Math.PI;
                    var sy = Math.sqrt(Mx[1] * Mx[1] + Mx[3] * Mx[3]);
                    out.push('<ellipse cx="' + cc[0] + '" cy="' + cc[1] + '" rx="' + (sz[0] / 2 * sc) + '" ry="' + (sz[1] / 2 * sy) + '" transform="rotate(' + rot + " " + cc[0] + " " + cc[1] + ')"' + fl + st + "/>");
                } else if (it.t === "rect") {
                    var rs = c.evalItem(s.name, it.size, t), rp = c.evalItem(s.name, it.pos, t), rr = c.evalItem(s.name, it.round, t);
                    var rc = M.applyA(Mx, rp), ang = Math.atan2(Mx[2], Mx[0]) * 180 / Math.PI;
                    var w = rs[0] * sc, h = rs[1] * sc, r = Math.min(rr * sc, w / 2, h / 2);
                    out.push('<rect x="' + (rc[0] - w / 2) + '" y="' + (rc[1] - h / 2) + '" width="' + w + '" height="' + h + '" rx="' + r + '" transform="rotate(' + ang + " " + rc[0] + " " + rc[1] + ')"' + fl + st + "/>");
                }
            });
        });
    });
    return out.join("");
}
var html = ['<!doctype html><meta charset="utf-8"><style>body{font:12px sans-serif;margin:10px;background:#eee}.c{display:inline-block;background:#fff;margin:4px;text-align:center}</style>'];
var shots = [
    ["man", "relaxed", {}], ["woman", "wave", {}], ["oldman", "walkcontact", { hunch: true }], ["child", "excited", {}],
    ["man", "chairsit", { look: { hose: 100 } }], ["woman", "akimbo", { look: { round: 55 } }], ["man", "runcontact", { look: { hose: 100, hand: 14 } }],
    ["child", "surrender", { look: { round: 50, headW: 130 } }], ["man", "sleepside", {}], ["woman", "lotus", {}], ["man", "aggressive", {}], ["oldman", "thinking", {}],
    ["man", "relaxed", { faceLeft: true, look: { hose: 50 } }], ["man", "frontkick", { faceLeft: true }], ["woman", "jumpair", {}], ["man", "scared", {}]
];
shots.forEach(function (s) {
    var rig = makeRig(s[0], { pos: [150, 330], scale: 65, faceLeft: s[2].faceLeft, look: s[2].look });
    setPose(rig, SR.POSES[s[1]]);
    if (s[2].look && s[2].look.hose) { rig.L("CTRL").fx["Rubber Hose"].v = s[2].look.hose; rig.c.clearCache(); }
    html.push('<div class=c><svg width="300" height="350">' + renderRig(rig, 0) + '<line x1="0" x2="300" y1="330" y2="330" stroke="#ccc"/></svg><br>' + s[0] + " / " + s[1] + (s[2].faceLeft ? " (left)" : "") + "</div>");
});
var outp = path.join(__dirname, "..", "preview", "rig-render.html");
fs.writeFileSync(outp, html.join(""));
console.log("wrote " + outp);
if (fails) process.exit(1);
