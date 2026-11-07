// Minimal After Effects expression-engine mock: enough of the layer/transform/
// effect model to evaluate the expressions StickRig generates, so rig math can
// be tested outside AE. 2D only.
function rotM(deg) { var r = deg * Math.PI / 180; return [Math.cos(r), -Math.sin(r), Math.sin(r), Math.cos(r)]; }
// affine: [a,b,c,d,tx,ty]  maps p -> [a*x+b*y+tx, c*x+d*y+ty]
function mulA(A, B) {
    return [A[0] * B[0] + A[1] * B[2], A[0] * B[1] + A[1] * B[3], A[2] * B[0] + A[3] * B[2], A[2] * B[1] + A[3] * B[3],
        A[0] * B[4] + A[1] * B[5] + A[4], A[2] * B[4] + A[3] * B[5] + A[5]];
}
function applyA(A, p) { return [A[0] * p[0] + A[1] * p[1] + A[4], A[2] * p[0] + A[3] * p[1] + A[5]]; }
function invA(A) {
    var det = A[0] * A[3] - A[1] * A[2];
    var a = A[3] / det, b = -A[1] / det, c = -A[2] / det, d = A[0] / det;
    return [a, b, c, d, -(a * A[4] + b * A[5]), -(c * A[4] + d * A[5])];
}

// arc-length parametrised polyline path (stands in for AE mask paths)
function polyPath(pts) {
    var segs = [], total = 0;
    for (var i = 0; i < pts.length - 1; i++) { var l = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]); segs.push(l); total += l; }
    function at(u) {
        var d = Math.max(0, Math.min(1, u)) * total;
        for (var i = 0; i < segs.length; i++) { if (d <= segs[i] || i === segs.length - 1) { var f = segs[i] ? d / segs[i] : 0; return { i: i, f: Math.min(1, f) }; } d -= segs[i]; }
    }
    return {
        pointOnPath: function (u) { var a = at(u), p = pts[a.i], q = pts[a.i + 1]; return [p[0] + (q[0] - p[0]) * a.f, p[1] + (q[1] - p[1]) * a.f]; },
        tangentOnPath: function (u) { var a = at(u), p = pts[a.i], q = pts[a.i + 1], l = segs[a.i] || 1; return [(q[0] - p[0]) / l, (q[1] - p[1]) / l]; }
    };
}
var H = {
    add: function (a, b) { if (typeof a === "number") return a + b; return a.map(function (v, i) { return v + (b[i] || 0); }); },
    sub: function (a, b) { if (typeof a === "number") return a - b; return a.map(function (v, i) { return v - (b[i] || 0); }); },
    mul: function (a, k) { if (typeof a === "number") return a * k; return a.map(function (v) { return v * k; }); },
    length: function (a, b) { if (b) a = H.sub(a, b); return Math.sqrt(a.reduce(function (s, v) { return s + v * v; }, 0)); },
    normalize: function (a) { var l = H.length(a) || 1; return H.mul(a, 1 / l); },
    dot: function (a, b) { return a[0] * b[0] + a[1] * b[1]; },
    radiansToDegrees: function (r) { return r * 180 / Math.PI; },
    degreesToRadians: function (d) { return d * Math.PI / 180; },
    createPath: function (pts, inT, outT, closed) { return { points: pts, inTangents: inT, outTangents: outT, closed: closed }; }
};

function Comp(spec, opts) {
    this.frameDuration = 1 / 24;
    this.time = 0;
    this.L = {};
    this.order = [];
    var self = this;
    spec.layers.forEach(function (s) {
        var props = {
            position: { v: s.pos ? s.pos.slice(0) : [0, 0], expr: s.exprs && s.exprs.position, keys: [] },
            anchorPoint: { v: [0, 0], keys: [] },
            rotation: { v: 0, expr: s.exprs && s.exprs.rotation, keys: [] },
            scale: { v: [100, 100], expr: s.exprs && s.exprs.scale, keys: [] },
            opacity: { v: 100, expr: s.exprs && s.exprs.opacity, keys: [] }
        };
        var fx = {};
        (s.effects || []).forEach(function (e) {
            fx[e.name] = { v: e.val !== undefined ? e.val : 0, expr: e.expr, keys: [] };
            if (e.type === "layer") fx[e.name].layerRef = null;
        });
        self.L[s.name] = { spec: s, name: s.name, props: props, fx: fx, parentName: s.parent || null };
        self.order.push(s.name);
    });
}
Comp.prototype.rawAt = function (p, t) {
    if (!p.keys.length) return p.v;
    var k = p.keys;
    if (t <= k[0].t) return k[0].v;
    if (t >= k[k.length - 1].t) return k[k.length - 1].v;
    for (var i = 0; i < k.length - 1; i++) {
        if (t >= k[i].t && t <= k[i + 1].t) {
            if (k[i].hold) return k[i].v;
            var u = (t - k[i].t) / (k[i + 1].t - k[i].t);
            if (typeof k[i].v === "number") return k[i].v + (k[i + 1].v - k[i].v) * u;
            return k[i].v.map(function (v, j) { return v + (k[i + 1].v[j] - v) * u; });
        }
    }
};
Comp.prototype.evalProp = function (layer, p, t, extra) {
    if (!p.expr) return this.rawAt(p, t);
    var key = t.toFixed(6);
    p.cache = p.cache || {};
    if (p.cache[key] !== undefined) return p.cache[key];
    if (p.busy) throw new Error("circular expression on " + layer.name);
    p.busy = true;
    try {
        var v = this.runExpr(layer, p, t, p.expr, extra);
    } finally { p.busy = false; }
    p.cache[key] = v;
    return v;
};
Comp.prototype.clearCache = function () {
    var self = this;
    this.order.forEach(function (n) {
        var L = self.L[n];
        Object.keys(L.props).forEach(function (k) { L.props[k].cache = {}; });
        Object.keys(L.fx).forEach(function (k) { L.fx[k].cache = {}; });
    });
};
Comp.prototype.matrix = function (layer, t) {
    var P = layer.props;
    var pos = this.evalProp(layer, P.position, t), anc = this.evalProp(layer, P.anchorPoint, t);
    var rot = this.evalProp(layer, P.rotation, t), sc = this.evalProp(layer, P.scale, t);
    var R = rotM(rot);
    var M = [R[0] * sc[0] / 100, R[1] * sc[1] / 100, R[2] * sc[0] / 100, R[3] * sc[1] / 100, 0, 0];
    var a = applyA(M, anc);
    M[4] = pos[0] - a[0]; M[5] = pos[1] - a[1];
    if (layer.parentName) M = mulA(this.matrix(this.L[layer.parentName], t), M);
    return M;
};
Comp.prototype.propObj = function (layer, p, t) {
    var self = this;
    var v = self.evalProp(layer, p, t);
    var o = {
        get value() { return self.evalProp(layer, p, t); },
        numKeys: p.keys.length,
        valueAtTime: function (tt) { return self.evalProp(layer, p, tt); },
        valueOf: function () { return v; }
    };
    if (Array.isArray(v)) { var arr = v.slice(0); arr.numKeys = p.keys.length; arr.value = v; arr.valueAtTime = o.valueAtTime; return arr; }
    return o;
};
Comp.prototype.layerProxy = function (layer, t) {
    var self = this;
    if (!layer) return null;
    var tf = {};
    ["position", "anchorPoint", "rotation", "scale", "opacity"].forEach(function (k) {
        Object.defineProperty(tf, k, { get: function () { return self.evalProp(layer, layer.props[k], t); } });
    });
    return {
        name: layer.name,
        transform: tf,
        effect: function (name) {
            var f = layer.fx[name];
            if (!f) throw new Error("no effect '" + name + "' on " + layer.name);
            if (f.layerRef !== undefined) return function () { return f.layerRef ? self.layerProxy(self.L[f.layerRef], t) : null; };
            return function () { return self.propObj(layer, f, t); };
        },
        get parent() { return layer.parentName ? self.layerProxy(self.L[layer.parentName], t) : null; },
        index: self.order.length - self.order.indexOf(layer.name),
        mask: function (i) { if (!layer.pathPts) throw new Error("no mask"); return { maskPath: polyPath(layer.pathPts) }; },
        content: function () { throw new Error("no contents"); },
        toComp: function (p) { return applyA(self.matrix(layer, t), p); },
        fromComp: function (p) { return applyA(invA(self.matrix(layer, t)), p); }
    };
};
Comp.prototype.runExpr = function (layer, p, t, expr) {
    var self = this;
    var me = this.layerProxy(layer, t);
    var seed = 1;
    var ctx = {
        thisComp: { layer: function (n) { if (!self.L[n]) throw new Error("no layer '" + n + "'"); return self.layerProxy(self.L[n], t); }, frameDuration: self.frameDuration },
        thisLayer: me, transform: me.transform, effect: me.effect, parent: me.parent,
        toComp: me.toComp, fromComp: me.fromComp, time: t,
        value: self.rawAt(p, t), numKeys: p.keys.length,
        key: function (i) { return { time: p.keys[i - 1].t, value: p.keys[i - 1].v, index: i }; },
        nearestKey: function (tt) { var b = 0, bd = 1e9; p.keys.forEach(function (k, i) { var dd = Math.abs(k.t - tt); if (dd < bd) { bd = dd; b = i; } }); return { time: p.keys[b].t, value: p.keys[b].v, index: b + 1 }; },
        valueAtTime: function (tt) { return self.rawAt(p, tt); },
        seedRandom: function (s) { seed = s * 9301 + 49297; },
        random: function (a, b) { seed = (seed * 9301 + 49297) % 233280; var r = seed / 233280; return a + (b - a) * r; }
    };
    Object.keys(H).forEach(function (k) { ctx[k] = H[k]; });
    var names = Object.keys(ctx);
    var fn = new Function(names.join(","), "return eval(" + JSON.stringify(expr) + ");");
    var r = fn.apply(null, names.map(function (k) { return ctx[k]; }));
    if (r && typeof r === "object" && !Array.isArray(r) && r.valueOf && !r.points) r = r.valueOf();
    if (Array.isArray(r) && r.value) r = r.slice(0);
    if (Array.isArray(r)) r.forEach(function (x) { if (typeof x !== "number") throw new Error("non-numeric array element in expression on " + layer.name + ":\n" + expr); });
    return r;
};
// evaluate a shape item property (path/ellipse/rect values) in a layer's context
Comp.prototype.evalItem = function (layerName, exprOrVal, t) {
    if (typeof exprOrVal !== "string") return exprOrVal;
    var L = this.L[layerName];
    return this.runExpr(L, { v: 0, keys: [] }, t, exprOrVal);
};
module.exports = { Comp: Comp, applyA: applyA };
