// Idle life: breathing, sway and weight shifts on top of poses (characters and rigs)
import { DEFAULT_LIFE } from "../engine/timeline";
import type { Animated, IdleLife } from "../engine/types";
import { usePanelStore } from "./store";
import { Check, Num } from "./controls";

export default function LifeBox({ L }: { L: Animated }) {
  const s = usePanelStore();
  const life = L.life || { ...DEFAULT_LIFE, on: false };
  const set = (patch: Partial<IdleLife>) => s.updateLayer(L.id, (l) => { const a = l as Animated; a.life = { ...(a.life || { ...DEFAULT_LIFE, on: false }), ...patch }; });
  return (
    <>
      <h5>Idle life</h5>
      <Check label="Breathe and move while idle" value={life.on} onChange={(v) => set({ on: v })} />
      {life.on && <>
        <Num label="Breathing" value={life.breath} min={0} max={4} step={0.05} onChange={(v) => set({ breath: v })} />
        <Num label="Body sway" value={life.sway} min={0} max={4} step={0.05} onChange={(v) => set({ sway: v })} />
        <Num label="Legs (weight shift)" value={life.legs} min={0} max={4} step={0.05} onChange={(v) => set({ legs: v })} />
        <Num label="Arms" value={life.arms} min={0} max={4} step={0.05} onChange={(v) => set({ arms: v })} />
        <Num label="Head" value={life.head} min={0} max={4} step={0.05} onChange={(v) => set({ head: v })} />
        <Num label="Speed" value={life.speed} min={0.1} max={4} step={0.05} onChange={(v) => set({ speed: v })} />
        <div className="hint">Added on top of every pose and action, so the character is never frozen. 1 = natural.</div>
      </>}
    </>
  );
}
