// Renders every pose (and animation key) to an HTML contact sheet using the
// pure-JS solver, so pose data can be checked without After Effects.
// usage: node tools/preview.js [charType] [--anims]
var fs = require("fs");
var path = require("path");
var SR = require("./load")();

var type = process.argv[2] && process.argv[2].indexOf("--") !== 0 ? process.argv[2] : "man";
var P = SR.CHAR_TYPES[type];

function fig(sol, w, h) {
    var p = sol.pts, sw = P.stroke;
    // fit: ground at y=0 of CTRL; figure is about 400px tall
    var scale = Math.min(w, h) / 520;
    var ox = w / 2, oy = h - 18;
    function X(v) { return (ox + v[0] * scale).toFixed(1) + "," + (oy + v[1] * scale).toFixed(1); }
    function line(pts, col) { return '<polyline points="' + pts.map(X).join(" ") + '" fill="none" stroke="' + (col || "#111") + '" stroke-width="' + (sw * scale) + '" stroke-linecap="round" stroke-linejoin="round"/>'; }
    var s = "";
    s += '<line x1="0" y1="' + oy + '" x2="' + w + '" y2="' + oy + '" stroke="#bbb" stroke-dasharray="4 4"/>';
    s += line([p.chest, p.elbowL, p.handL], "#777");
    s += line([p.hip, p.kneeL, p.ankleL, p.toeL], "#777");
    s += line([p.hip, p.chest, p.neckTop]);
    var hc = p.headC;
    s += '<circle cx="' + (ox + hc[0] * scale) + '" cy="' + (oy + hc[1] * scale) + '" r="' + (P.headR * scale) + '" fill="#fff" stroke="#111" stroke-width="' + (sw * scale) + '"/>';
    // face direction dot (head turn) rotated with head
    var ang = (sol.b + sol.s + sol.h) * Math.PI / 180;
    var tx = (sol.face.t / 100) * P.headR * 0.42 * scale;
    s += '<circle cx="' + (ox + hc[0] * scale + Math.cos(ang) * tx) + '" cy="' + (oy + hc[1] * scale + Math.sin(ang) * tx) + '" r="' + (3) + '" fill="#e33"/>';
    s += line([p.hip, p.kneeR, p.ankleR, p.toeR]);
    s += line([p.chest, p.elbowR, p.handR]);
    return '<svg width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + " " + h + '">' + s + "</svg>";
}

var html = ['<!doctype html><meta charset="utf-8"><title>StickRig poses</title><style>body{font:12px sans-serif;margin:16px;background:#f6f6f6}h2{margin:18px 0 6px}.g{display:flex;flex-wrap:wrap;gap:8px}.c{background:#fff;border:1px solid #ddd;padding:4px;text-align:center;width:170px}.c div{height:30px;overflow:hidden}</style>'];
html.push("<h1>StickRig — " + P.label + " (grey = far/left limbs)</h1>");

if (process.argv.indexOf("--anims") < 0) {
    var only = process.argv.filter(function (a) { return a.indexOf("--cat=") === 0; }).map(function (a) { return a.slice(6); });
    SR.POSE_CATS.forEach(function (c) {
        if (only.length && !only.some(function (o) { return c.name.indexOf(o) === 0; })) return;
        html.push("<h2>" + c.name + "</h2><div class=g>");
        c.poses.forEach(function (pz) {
            var sol = SR.solve(pz, P);
            html.push('<div class=c>' + fig(sol, 170, 190) + "<div>" + pz.n + "</div></div>");
        });
        html.push("</div>");
    });
} else {
    var onlyA = process.argv.filter(function (a) { return a.indexOf("--cat=") === 0; }).map(function (a) { return a.slice(6); });
    SR.ANIM_CATS.forEach(function (c) {
        if (onlyA.length && !onlyA.some(function (o) { return c.name.indexOf(o) === 0; })) return;
        c.anims.forEach(function (an) {
            html.push("<h2>" + c.name + " — " + an.n + " (" + an.len + "f" + (an.loop ? ", loop" : "") + ")</h2><div class=g>");
            an.keys.slice(0, 9).forEach(function (k) {
                var sol = SR.solve(k[1], P);
                html.push('<div class=c style="width:120px">' + fig(sol, 120, 140) + "<div>f" + k[0] + "</div></div>");
            });
            html.push("</div>");
        });
    });
}
var out = path.join(__dirname, "..", "preview", (process.argv.indexOf("--anims") < 0 ? "poses-" : "anims-") + type + ".html");
fs.writeFileSync(out, html.join("\n"));
console.log("wrote", out);
