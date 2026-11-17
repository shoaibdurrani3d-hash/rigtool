// Runs the AI models in a process of their own. onnxruntime is native code: if it ever crashes (a graphics driver problem, a model
// the GPU cannot run), only this process dies. The app keeps running and shows a message instead of closing.
const { createAi } = require("./ai.cjs");
let ai = null;
const send = (m) => { try { process.send(m); } catch { /* parent gone */ } };
process.on("message", async (m) => {
  try {
    if (m.op === "init") { ai = createAi({ modelsDir: m.modelsDir, ort: () => require("onnxruntime-node"), providers: m.providers, cpuOnly: m.cpuOnly || [] }); send({ id: m.id, ok: true, value: true }); return; }
    if (!ai) throw new Error("the AI engine was not started");
    if (m.op === "crash" && process.env.TOONER_AI_TEST === "1") process.kill(process.pid, "SIGKILL");          // tests only
    if (m.op === "run") send({ id: m.id, ok: true, value: await ai.run(m.name, m.feeds) });
    else if (m.op === "info") send({ id: m.id, ok: true, value: await ai.info(m.name) });
    else throw new Error("unknown op " + m.op);
  } catch (e) { send({ id: m.id, ok: false, error: String((e && e.message) || e) }); }
});
send({ ready: true });
