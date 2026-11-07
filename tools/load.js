// Loads the ES3 source files into a Node context and returns the SR namespace.
var fs = require("fs");
var path = require("path");
var vm = require("vm");

module.exports = function load(files) {
    var ctx = { console: console };
    vm.createContext(ctx);
    files = files || ["core.js", "rig.js", "poses.js", "anims.js", "library.js"];
    files.forEach(function (f) {
        var p = path.join(__dirname, "..", "src", f);
        if (fs.existsSync(p)) {
            vm.runInContext(fs.readFileSync(p, "utf8"), ctx, { filename: p });
        }
    });
    return ctx.SR;
};
