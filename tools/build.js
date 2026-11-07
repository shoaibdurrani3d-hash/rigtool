// Builds dist/StickRig.jsx (single file for After Effects) and checks that the
// result parses as ES3, which is what ExtendScript understands.
var fs = require("fs");
var path = require("path");
var acorn = require("acorn");

var SRC = path.join(__dirname, "..", "src");
var files = ["core.js", "rig.js", "poses.js", "anims.js", "library.js", "thumbs.js", "ae.jsx", "ui.jsx"];
var version = /SR\.VERSION = "([^"]+)"/.exec(fs.readFileSync(path.join(SRC, "core.js"), "utf8"))[1];

var parts = [
    "// StickRig " + version + " — stick figure rigging & animation toolkit for After Effects",
    "// Install: copy to <After Effects>/Scripts/ScriptUI Panels/ and restart AE,",
    "// then open it from the Window menu. Or run it via File > Scripts > Run Script File.",
    "// Built from src/ by tools/build.js — edit the sources, not this file.",
    "(function (STICKRIG_THIS) {"
];
files.forEach(function (f) {
    var code = fs.readFileSync(path.join(SRC, f), "utf8");
    if (f === "ui.jsx") { code = code.replace(/\}\)\(this\);\s*$/, "})(STICKRIG_THIS);\n"); }
    parts.push("// ---- " + f + " ----");
    parts.push(code);
});
parts.push("})(this);");
var out = parts.join("\n");

// ES3 check: the whole bundle must parse with ecmaVersion 3.
try {
    acorn.parse(out, { ecmaVersion: 3, allowReserved: true, locations: true });
} catch (e) {
    var line = out.split("\n")[e.loc.line - 1];
    console.error("ES3 parse error: " + e.message + "\n  > " + line);
    process.exit(1);
}
// Things that parse in ES3 but don't exist in ExtendScript's runtime.
var banned = [/\.forEach\(/, /\.map\(/, /\.filter\(/, /\bJSON\./, /Object\.keys/, /\.trim\(\)/, /Array\.isArray/];
out.split("\n").forEach(function (l, i) {
    banned.forEach(function (re) {
        // ignore strings that are AE expressions (they run in AE's JS engine)
        if (re.test(l) && !/^(\/\/|['"])/.test(l.trim())) {
            console.error("Non-ES3 API at bundle line " + (i + 1) + ": " + l.trim());
            process.exitCode = 1;
        }
    });
});
var dst = path.join(__dirname, "..", "dist", "StickRig.jsx");
fs.writeFileSync(dst, out);
console.log("built " + dst + " (" + Math.round(out.length / 1024) + " KB, ES3 OK)");
