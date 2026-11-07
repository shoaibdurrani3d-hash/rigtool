// Renders the transition curves at low / mid / high strength to preview/transitions.html
var SR = require("./load")();
var fs = require("fs"), path = require("path");
var cells = [];
for (var st = 1; st < SR.TRANSITIONS.length; st++) {
    var paths = [[0.1, "#9ab"], [0.5, "#468"], [0.95, "#d33"]].map(function (c) {
        var pts = [];
        for (var i = 0; i <= 100; i++) { var u = i / 100; pts.push((10 + u * 180).toFixed(1) + "," + (150 - SR.ease(u, st, c[0], 2) * 100).toFixed(1)); }
        return '<polyline points="' + pts.join(" ") + '" fill="none" stroke="' + c[1] + '" stroke-width="2.5"/>';
    }).join("");
    cells.push('<div class=c><svg width="200" height="190"><line x1="10" x2="190" y1="150" y2="150" stroke="#ccc"/><line x1="10" x2="190" y1="50" y2="50" stroke="#ccc" stroke-dasharray="4 4"/>' + paths + '</svg><br>' + SR.TRANSITIONS[st] + "</div>");
}
fs.writeFileSync(path.join(__dirname, "..", "preview", "transitions.html"), '<!doctype html><meta charset="utf-8"><style>body{font:13px sans-serif;margin:12px}.c{display:inline-block;text-align:center;margin:6px;border:1px solid #ddd;padding:4px}</style><h3>Transition styles: pose A (bottom line) to pose B (dashed). Strength: <span style="color:#9ab">low</span> · <span style="color:#468">mid</span> · <span style="color:#d33">high</span></h3>' + cells.join(""));
