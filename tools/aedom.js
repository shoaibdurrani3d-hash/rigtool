// Mock of the After Effects scripting DOM (just what StickRig uses), strict
// enough to catch wrong match names, bad property paths and runtime typos.
// Also converts the built comp into an aemock expression Comp for rendering.
var M = require("./aemock");

var DEFAULTS = {
    "ADBE Vector Group": [["ADBE Vectors Group", "Contents", null], ["ADBE Vector Transform Group", "Transform", null]],
    "ADBE Vector Transform Group": [["ADBE Vector Group Opacity", "Opacity", 100]],
    "ADBE Vector Shape - Group": [["ADBE Vector Shape", "Path", null]],
    "ADBE Vector Shape - Ellipse": [["ADBE Vector Ellipse Size", "Size", [100, 100]], ["ADBE Vector Ellipse Position", "Position", [0, 0]]],
    "ADBE Vector Shape - Rect": [["ADBE Vector Rect Size", "Size", [100, 100]], ["ADBE Vector Rect Position", "Position", [0, 0]], ["ADBE Vector Rect Roundness", "Roundness", 0]],
    "ADBE Vector Graphic - Stroke": [["ADBE Vector Stroke Color", "Color", [1, 1, 1, 1]], ["ADBE Vector Stroke Width", "Stroke Width", 2], ["ADBE Vector Stroke Line Cap", "Line Cap", 1], ["ADBE Vector Stroke Line Join", "Line Join", 1]],
    "ADBE Vector Graphic - Fill": [["ADBE Vector Fill Color", "Color", [1, 0, 0, 1]]],
    "ADBE Slider Control": [["ADBE Slider Control-0001", "Slider", 0]],
    "ADBE Checkbox Control": [["ADBE Checkbox Control-0001", "Checkbox", 0]],
    "ADBE Color Control": [["ADBE Color Control-0001", "Color", [1, 0, 0, 1]]],
    "ADBE Layer Control": [["ADBE Layer Control-0001", "Layer", 0]]
};
var GROUPS = { "ADBE Vector Group": 1, "ADBE Vectors Group": 1, "ADBE Vector Transform Group": 1, "ADBE Vector Shape - Group": 1, "ADBE Vector Shape - Ellipse": 1, "ADBE Vector Shape - Rect": 1, "ADBE Vector Graphic - Stroke": 1, "ADBE Vector Graphic - Fill": 1, "ADBE Root Vectors Group": 1, "ADBE Effect Parade": 1, "ADBE Slider Control": 1, "ADBE Checkbox Control": 1, "ADBE Color Control": 1, "ADBE Layer Control": 1 };
var CAN_ADD = { "ADBE Vectors Group": 1, "ADBE Root Vectors Group": 1, "ADBE Effect Parade": 1 };

function env() {
    var E = {};
    E.KeyframeInterpolationType = { LINEAR: 6612, BEZIER: 6613, HOLD: 6614 };
    E.PropertyValueType = { OneD: 1, TwoD: 2, ThreeD: 3, TwoD_SPATIAL: 4, ThreeD_SPATIAL: 5, COLOR: 6, SHAPE: 7 };
    E.KeyframeEase = function (speed, infl) { this.speed = speed; this.influence = infl; };
    E.Shape = function () { this.vertices = []; this.inTangents = []; this.outTangents = []; this.closed = true; };
    E.alerts = [];
    E.alert = function (m) { E.alerts.push(String(m)); };
    E.confirm = function () { return true; };
    E.prompt = function (m, d) { return d; };
    E.evalHook = null; // (layer, prop, t) -> post-expression value

    function Prop(match, name, value, layer, parentGroup) {
        this.matchName = match; this.name = name || match; this.layer = layer; this.parentProperty = parentGroup;
        this.isGroup = !!GROUPS[match];
        this.children = [];
        this._v = value; this.keys = []; this.expression = ""; this.expressionEnabled = true;
        this.isSpatial = match === "ADBE Position";
        this.propertyValueType = Array.isArray(value) ? (this.isSpatial ? E.PropertyValueType.TwoD_SPATIAL : (match === "ADBE Scale" ? E.PropertyValueType.ThreeD : (value.length === 4 ? E.PropertyValueType.COLOR : E.PropertyValueType.TwoD))) : E.PropertyValueType.OneD;
        var d = DEFAULTS[match], i;
        if (d) { for (i = 0; i < d.length; i++) { this.children.push(new Prop(d[i][0], d[i][1], d[i][2], layer, this)); } }
    }
    function chk(p, v) {
        if (p.isGroup) throw new Error("setValue on group " + p.matchName);
        if (p.layer && p.layer.locked) throw new Error("layer is locked: " + p.layer.name);
        if (p.layer && p.layer.removed) throw new Error("layer was removed: " + p.layer.name);
        if (v === undefined || (typeof v === "number" && isNaN(v))) throw new Error("bad value for " + p.name + ": " + v);
        if (Array.isArray(v)) v.forEach(function (x) { if (typeof x !== "number" || isNaN(x)) throw new Error("bad array value for " + p.name); });
    }
    Object.defineProperty(Prop.prototype, "value", { get: function () { return this.valueAtTime(E.comp ? E.comp.time : 0, false); } });
    Object.defineProperty(Prop.prototype, "numKeys", { get: function () { return this.keys.length; } });
    Object.defineProperty(Prop.prototype, "numProperties", { get: function () { return this.children.length; } });
    Prop.prototype.setValue = function (v) {
        chk(this, v);
        if (this.keys.length) throw new Error("setValue on keyframed property " + this.name);
        this._v = Array.isArray(v) ? v.slice(0) : v;
    };
    Prop.prototype.setValueAtTime = function (t, v) {
        chk(this, v);
        var i;
        for (i = 0; i < this.keys.length; i++) { if (Math.abs(this.keys[i].t - t) < 1e-6) { this.keys[i].v = v; return; } }
        this.keys.push({ t: t, v: Array.isArray(v) ? v.slice(0) : v, interp: E.KeyframeInterpolationType.LINEAR });
        this.keys.sort(function (a, b) { return a.t - b.t; });
    };
    Prop.prototype.setValuesAtTimes = function (ts, vs) {
        if (ts.length !== vs.length) throw new Error("setValuesAtTimes length mismatch");
        for (var i = 0; i < ts.length; i++) this.setValueAtTime(ts[i], vs[i]);
    };
    Prop.prototype.rawAt = function (t) {
        var k = this.keys;
        if (!k.length) return this._v;
        if (t <= k[0].t) return k[0].v;
        if (t >= k[k.length - 1].t) return k[k.length - 1].v;
        for (var i = 0; i < k.length - 1; i++) {
            if (t >= k[i].t && t <= k[i + 1].t) {
                if (k[i].interp === E.KeyframeInterpolationType.HOLD) return k[i].v;
                var u = (t - k[i].t) / (k[i + 1].t - k[i].t);
                if (typeof k[i].v === "number") return k[i].v + (k[i + 1].v - k[i].v) * u;
                return k[i].v.map(function (v, j) { return v + (k[i + 1].v[j] - v) * u; });
            }
        }
    };
    Prop.prototype.valueAtTime = function (t, pre) {
        if (this.isGroup) throw new Error("valueAtTime on group");
        if (!pre && this.expression && this.expressionEnabled && E.evalHook) return E.evalHook(this, t);
        return this.rawAt(t);
    };
    Prop.prototype.keyTime = function (i) { return this.keys[i - 1].t; };
    Prop.prototype.keyValue = function (i) { return this.keys[i - 1].v; };
    Prop.prototype.removeKey = function (i) { if (i < 1 || i > this.keys.length) throw new Error("removeKey index"); this.keys.splice(i - 1, 1); };
    Prop.prototype.nearestKeyIndex = function (t) {
        var best = 1, bd = 1e9;
        for (var i = 0; i < this.keys.length; i++) { var d = Math.abs(this.keys[i].t - t); if (d < bd) { bd = d; best = i + 1; } }
        if (!this.keys.length) throw new Error("nearestKeyIndex with no keys on " + this.name);
        return best;
    };
    function keyAt(p, i) { if (i < 1 || i > p.keys.length) throw new Error("bad key index " + i + " on " + p.name); return p.keys[i - 1]; }
    Prop.prototype.setInterpolationTypeAtKey = function (i, a) { keyAt(this, i).interp = a; };
    Prop.prototype.setTemporalEaseAtKey = function (i, a, b) {
        keyAt(this, i);
        var n = this.isSpatial ? 1 : (this.propertyValueType === E.PropertyValueType.ThreeD ? 3 : (this.propertyValueType === E.PropertyValueType.TwoD ? 2 : 1));
        if (a.length !== n || b.length !== n) throw new Error("ease dims " + a.length + " != " + n + " on " + this.name);
    };
    Prop.prototype.setTemporalContinuousAtKey = function (i) { keyAt(this, i); };
    Prop.prototype.setTemporalAutoBezierAtKey = function (i) { keyAt(this, i); };
    Prop.prototype.setSpatialTangentsAtKey = function (i, a) { keyAt(this, i); if (!this.isSpatial) throw new Error("not spatial"); if (a.length !== 3) throw new Error("tangent dims"); };
    Prop.prototype.property = function (k) {
        if (typeof k === "number") return this.children[k - 1] || null;
        for (var i = 0; i < this.children.length; i++) { if (this.children[i].name === k || this.children[i].matchName === k) return this.children[i]; }
        return null;
    };
    Prop.prototype.remove = function () {
        var sib = this.parentProperty.children; sib.splice(sib.indexOf(this), 1);
    };
    Prop.prototype.addProperty = function (match) {
        if (!CAN_ADD[this.matchName]) throw new Error("cannot add " + match + " to " + this.matchName);
        if (this.matchName === "ADBE Effect Parade" ? !/Control$/.test(match) : !DEFAULTS[match]) throw new Error("unknown match name " + match);
        var p = new Prop(match, match, null, this.layer, this);
        // unique default names like AE
        var base = match, n = 1, self = this;
        while (self.property(p.name) && self.property(p.name) !== p) { n++; p.name = base + " " + n; }
        this.children.push(p);
        return p;
    };

    function Layer(comp, kind) {
        this.comp = comp; this.kind = kind; this.name = kind === "null" ? "Null 1" : "Shape Layer 1";
        this.parent = null; this.comment = ""; this.guideLayer = false; this.shy = false; this.locked = false; this.label = 1; this.selected = false;
        var self = this;
        this.transform = {
            anchorPoint: new Prop("ADBE Anchor Point", "Anchor Point", kind === "null" ? [50, 50] : [0, 0], self),
            position: new Prop("ADBE Position", "Position", [comp.width / 2, comp.height / 2], self),
            scale: new Prop("ADBE Scale", "Scale", [100, 100], self),
            rotation: new Prop("ADBE Rotate Z", "Rotation", 0, self),
            opacity: new Prop("ADBE Opacity", "Opacity", 100, self)
        };
        this._effects = new Prop("ADBE Effect Parade", "Effects", null, self);
        this._contents = kind === "shape" ? new Prop("ADBE Root Vectors Group", "Contents", null, self) : null;
    }
    Object.defineProperty(Layer.prototype, "index", { get: function () { return this.comp._layers.indexOf(this) + 1; } });
    Layer.prototype.property = function (k) {
        if (k === "ADBE Effect Parade" || k === "Effects") return this._effects;
        if (k === "ADBE Root Vectors Group" || k === "Contents") { if (!this._contents) throw new Error("no contents on null"); return this._contents; }
        return null;
    };
    Layer.prototype.remove = function () {
        if (this.locked) throw new Error("remove locked layer");
        var i = this.comp._layers.indexOf(this), self = this; this.comp._layers.splice(i, 1); this.removed = true;
        this.comp._layers.forEach(function (l) { if (l.parent === self) { l.parent = null; } });
    };
    Layer.prototype.moveAfter = function (other) {
        var L = this.comp._layers; L.splice(L.indexOf(this), 1); L.splice(L.indexOf(other) + 1, 0, this);
    };
    Layer.prototype.moveBefore = function (other) {
        var L = this.comp._layers; L.splice(L.indexOf(this), 1); L.splice(L.indexOf(other), 0, this);
    };
    Layer.prototype.moveToBeginning = function () { var L = this.comp._layers; L.splice(L.indexOf(this), 1); L.unshift(this); };

    function CompItem() {
        var self = this;
        this.name = "Comp 1"; this.width = 1920; this.height = 1080; this.duration = 10; this.frameDuration = 1 / 24; this.time = 0; this.hideShyLayers = false;
        this.workAreaStart = 0; this.workAreaDuration = 2;
        this._layers = []; // index 0 = top
        this.layers = {
            addNull: function () { var l = new Layer(self, "null"); self._layers.unshift(l); return l; },
            addShape: function () { var l = new Layer(self, "shape"); self._layers.unshift(l); return l; }
        };
    }
    Object.defineProperty(CompItem.prototype, "numLayers", { get: function () { return this._layers.length; } });
    Object.defineProperty(CompItem.prototype, "selectedLayers", { get: function () { return this._layers.filter(function (l) { return l.selected; }); } });
    CompItem.prototype.layer = function (i) { if (typeof i === "string") return this._layers.filter(function (l) { return l.name === i; })[0] || null; return this._layers[i - 1]; };
    E.CompItem = CompItem;
    E.comp = new CompItem();
    E.app = { project: { activeItem: E.comp }, beginUndoGroup: function () {}, endUndoGroup: function () {} };
    E.Folder = function (p) { this.fsName = p; this.exists = true; this.create = function () {}; };
    E.Folder.userData = { fsName: "/tmp" };
    var FS = {};
    E.File = function (p) {
        var self = this; this.fsName = p; this.encoding = "";
        Object.defineProperty(this, "exists", { get: function () { return FS[p] !== undefined; } });
        this.open = function () { return true; }; this.close = function () {};
        this.read = function () { return FS[p] || ""; };
        this.write = function (s) { FS[p] = String(s); };
    };
    E.File.saveDialog = function () { return new E.File("/tmp/pack.txt"); };
    E.File.openDialog = function () { return new E.File("/tmp/pack.txt"); };
    E.Window = null; E.Panel = function () {};
    return E;
}

// Convert DOM comp -> aemock Comp (same structure tests render from).
function toMock(E) {
    var comp = E.comp, specLayers = [];
    comp._layers.slice(0).reverse().forEach(function (l) { specLayers.push({ name: l.name, kind: l.kind === "null" ? "null" : "shape", groups: [] }); });
    var C = new M.Comp({ layers: specLayers });
    comp._layers.forEach(function (l) {
        var L = C.L[l.name];
        L.parentName = l.parent ? l.parent.name : null;
        ["position", "anchorPoint", "rotation", "scale", "opacity"].forEach(function (k) {
            var p = l.transform[k];
            L.props[k] = { v: p._v, expr: p.expression || undefined, keys: p.keys.map(function (q) { return { t: q.t, v: q.v, hold: q.interp === E.KeyframeInterpolationType.HOLD }; }) };
        });
        L.fx = {};
        l._effects.children.forEach(function (e) {
            var p = e.children[0];
            if (e.matchName === "ADBE Layer Control") { L.fx[e.name] = { v: 0, keys: [], layerRef: p._v ? comp._layers[p._v - 1].name : null }; return; }
            L.fx[e.name] = { v: p._v, expr: p.expression || undefined, keys: p.keys.map(function (q) { return { t: q.t, v: q.v, hold: q.interp === E.KeyframeInterpolationType.HOLD }; }) };
        });
        L.dom = l;
        if (l.pathPts) { L.pathPts = l.pathPts; }
        L.spec.guide = l.guideLayer;
    });
    return C;
}
module.exports = { env: env, toMock: toMock };
