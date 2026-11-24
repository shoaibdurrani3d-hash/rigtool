// The AI worker runs from the unpacked part of the installed app (native code cannot load from inside app.asar).
// Everything it requires at run time must be unpacked next to it, or the installed app says "Cannot find module ...".
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
const root = path.join(__dirname, "..");
const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const unpack: string[] = pkg.build.asarUnpack;

function requiresOf(dir: string): Set<string> {
  const out = new Set<string>();
  for (const f of fs.readdirSync(dir)) { const full = path.join(dir, f); if (fs.statSync(full).isDirectory()) { for (const r of requiresOf(full)) out.add(r); } else if (/\.(c?js)$/.test(f)) for (const m of fs.readFileSync(full, "utf8").matchAll(/require\(["']([^."'/][^"']*)["']\)/g)) out.add(m[1].startsWith("@") ? m[1].split("/").slice(0, 2).join("/") : m[1].split("/")[0]); }
  return out;
}
const BUILTIN = new Set(["fs", "path", "os", "https", "http", "child_process", "crypto", "stream", "url", "util", "events", "zlib", "net", "tls", "assert", "buffer", "module", "worker_threads", "node:fs", "node:path", "node:os"]);

describe("packaging: the AI worker's files", () => {
  it("unpacks the worker files and the native runtime", () => {
    for (const f of ["electron/ai.cjs", "electron/ai-worker.cjs", "node_modules/onnxruntime-node/**"]) expect(unpack).toContain(f);
  });
  it("unpacks every module onnxruntime-node requires at run time (it was onnxruntime-common that was missing)", () => {
    const need = requiresOf(path.join(root, "node_modules/onnxruntime-node/dist"));
    const missing = [...need].filter((m) => !BUILTIN.has(m) && m !== "onnxruntime-node" && !unpack.includes(`node_modules/${m}/**`));
    expect(missing).toEqual([]);
  });
  it("unpacks every module the worker itself requires", () => {
    const src = ["ai.cjs", "ai-worker.cjs"].flatMap((f) => [...fs.readFileSync(path.join(root, "electron", f), "utf8").matchAll(/require\(["']([^."'/][^"']*)["']\)/g)].map((m) => m[1]));
    const missing = src.filter((m) => !BUILTIN.has(m) && !BUILTIN.has("node:" + m) && !unpack.includes(`node_modules/${m}/**`));
    expect(missing).toEqual([]);
  });
});
