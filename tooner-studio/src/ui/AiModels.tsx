// 14C stage 2: which offline AI models are installed, and a way to get them (download once, or pick a file you already have).
import { useCallback, useEffect, useState } from "react";
import { bridge, type AiModelName, type AiModelStatus } from "./bridge";
import { runnerFrom } from "../engine/aiModels";

export function useAiModels() {
  const ai = bridge?.ai;
  const [status, setStatus] = useState<AiModelStatus[] | null>(null);
  const [prog, setProg] = useState<Record<string, { got: number; total: number }>>({});
  const [err, setErr] = useState("");
  const refresh = useCallback(async () => { if (!ai) return; const r = await ai.status(); if (r.ok) setStatus(r.value); else setErr(r.error); }, [ai]);
  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => ai ? ai.onProgress((p) => setProg((q) => ({ ...q, [p.name]: p }))) : undefined, [ai]);
  const get = async (name: AiModelName) => { if (!ai) return; setErr(""); const r = await ai.download(name); if (!r.ok) setErr(r.error); setProg((q) => { const n = { ...q }; delete n[name]; return n; }); await refresh(); };
  const pick = async (name: AiModelName) => { if (!ai) return; setErr(""); const r = await ai.pick(name); if (!r.ok) setErr(r.error); await refresh(); };
  const has = (name: AiModelName) => !!status?.find((m) => m.name === name)?.present;
  return { ai, status, prog, err, has, get, pick, runner: ai ? runnerFrom(ai) : null };
}

export function AiModelBar({ need, models }: { need: AiModelName[]; models: ReturnType<typeof useAiModels> }) {
  if (!models.ai) return <div className="hint">The AI steps run in the Tooner Studio desktop app (they use your graphics card). They are not available in the browser preview.</div>;
  if (!models.status) return <div className="hint">Checking the AI models…{models.err && " " + models.err}</div>;
  return (
    <div className="aibar">
      {models.status.filter((m) => need.includes(m.name)).map((m) => {
        const p = models.prog[m.name];
        return (
          <div key={m.name} className="aimodel">
            <b>{m.present ? "✓" : "○"} {m.title}</b> <span className="hint">{m.use}</span>
            {!m.present && !p && <span> <button onClick={() => models.get(m.name)}>Download (~{m.mb} MB, once)</button> <button onClick={() => models.pick(m.name)} title="If you already have the .onnx file, or the download is blocked on this network">Choose file…</button></span>}
            {p && <span> Downloading… {p.total ? Math.round((p.got / p.total) * 100) + "%" : Math.round(p.got / 1e6) + " MB"}</span>}
          </div>
        );
      })}
      {models.err && <div className="hint" style={{ color: "#ff6b5e" }}>{models.err}</div>}
    </div>
  );
}
