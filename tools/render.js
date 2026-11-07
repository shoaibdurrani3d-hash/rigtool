// Renders a rig (spec + aemock Comp) to SVG markup at time t.
var M = require("./aemock");
function renderRig(rig, t) {
    var c = rig.c, out = [];
    rig.spec.layers.forEach(function (s) {
        if (!c.L[s.name]) return;
        if (s.kind === "null" || s.kind === "bone" || s.guide) return;
        var L = c.L[s.name];
        var op = c.evalProp(L, L.props.opacity, t);
        if (op <= 0) return;
        var Mx = c.matrix(L, t);
        // groups draw bottom-up: last group in the list is the bottom
        renderGroups(s.groups);
        function renderGroups(groups) {
        groups.slice(0).reverse().forEach(function (g) {
            if (g.opacity !== undefined && g.opacity !== null && (typeof g.opacity === "number" ? g.opacity : c.evalItem(s.name, g.opacity, t)) <= 0) return;
            var stroke = null, fill = null, shapes = [], subs = [];
            g.items.forEach(function (it) {
                if (it.t === "group") subs.push(it);
                else if (it.t === "stroke") stroke = { col: c.evalItem(s.name, it.color, t), w: c.evalItem(s.name, it.width, t) };
                else if (it.t === "fill") fill = c.evalItem(s.name, it.color, t);
                else shapes.push(it);
            });
            if (subs.length) renderGroups(subs);
            var sc = Math.sqrt(Mx[0] * Mx[0] + Mx[2] * Mx[2]);
            function col(cv) { return "rgb(" + cv.slice(0, 3).map(function (v) { return Math.round(v * 255); }).join(",") + ")"; }
            var st = stroke ? ' stroke="' + col(stroke.col) + '" stroke-width="' + (stroke.w * sc).toFixed(2) + '" stroke-linecap="round" stroke-linejoin="round"' : "";
            var fl = ' fill="' + (fill ? col(fill) : "none") + '"';
            shapes.forEach(function (it) {
                if (it.t === "path" || it.t === "shape") {
                    var p = it.t === "shape" ? { points: it.v, inTangents: it.i, outTangents: it.o, closed: it.closed } : c.evalItem(s.name, it.expr, t);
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
        }
    });
    return out.join("");
}
module.exports = { renderRig: renderRig };
