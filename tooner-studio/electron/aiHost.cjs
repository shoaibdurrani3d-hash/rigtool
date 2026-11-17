// The app side of the AI worker: starts it, sends it jobs, survives it dying.
const path = require("path");
const { fork } = require("child_process");

function createAiHost({ modelsDir, providers, workerPath = path.join(__dirname, "ai-worker.cjs"), execPath = process.execPath, env = {}, jobTimeoutMs = 20 * 60 * 1000 }) {
  let child = null, seq = 0, ready = null;
  const pending = new Map(), cpuOnly = new Set();       // cpuOnly: models that crashed the worker on the GPU: from then on the CPU only

  function start() {
    if (child && child.connected) return ready;
    const c = fork(workerPath, [], { execPath, env: { ...process.env, ELECTRON_RUN_AS_NODE: "1", ...env }, serialization: "advanced", stdio: ["ignore", "ignore", "ignore", "ipc"] });
    child = c;
    c.on("message", (m) => { if (m && m.id !== undefined && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); clearTimeout(p.timer); m.ok ? p.resolve(m.value) : p.reject(new Error(m.error)); } });
    const died = (why) => { if (child === c) child = null; for (const [id, p] of pending) if (p.child === c) { pending.delete(id); clearTimeout(p.timer); p.reject(Object.assign(new Error(why), { crashed: true })); } };
    c.on("exit", (code, sig) => died("The AI engine stopped unexpectedly (" + (sig || "code " + code) + ")."));
    c.on("error", (e) => died("The AI engine could not start: " + e.message));
    ready = call(c, { op: "init", modelsDir, providers, cpuOnly: [...cpuOnly] });
    return ready;
  }
  function call(c, msg) {
    return new Promise((resolve, reject) => {
      const id = ++seq, timer = setTimeout(() => { pending.delete(id); reject(new Error("The AI engine took too long and was stopped.")); try { c.kill("SIGKILL"); } catch { /* gone */ } }, jobTimeoutMs);
      pending.set(id, { resolve, reject, timer, child: c });
      try { c.send({ ...msg, id }); } catch (e) { pending.delete(id); clearTimeout(timer); reject(e); }
    });
  }
  async function job(msg, name, retried = false) {
    await start();
    try { return await call(child, msg); }
    catch (e) {
      if (e && e.crashed && !retried && !cpuOnly.has(name)) { cpuOnly.add(name); return job(msg, name, true); }        // a crash on the GPU: once more, on the CPU
      throw e;
    }
  }
  return {
    run: (name, feeds) => job({ op: "run", name, feeds }, name),
    info: (name) => job({ op: "info", name }, name),
    crashTest: () => job({ op: "crash" }, "test"),
    stop: () => { try { child && child.kill(); } catch { /* gone */ } child = null; },
    isCpuOnly: (n) => cpuOnly.has(n)
  };
}
module.exports = { createAiHost };
