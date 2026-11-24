// Shared shell for modes that arrive in later stages: their tools / panels are real code bundles already, so lazy loading is tested from day one.
import type { ModeId, ModeModule } from "./registry";

export const lifecycle: { id: ModeId; ev: "activate" | "deactivate"; at: number }[] = [];
export function placeholder(id: ModeId, title: string, stage: string, features: string[]): ModeModule {
  return {
    id,
    tools: [{ id: "select", label: "Select", key: "V", hint: "Select and move shapes" }],
    Panel: () => (
      <>
        <h4>{title}</h4>
        <p className="dim">Coming in {stage} (see TOONER2_PLAN.md). The scene can still be selected and moved here.</p>
        <ul>{features.map((f) => <li key={f}>{f}</li>)}</ul>
      </>
    ),
    activate: () => lifecycle.push({ id, ev: "activate", at: performance.now() }),
    deactivate: () => lifecycle.push({ id, ev: "deactivate", at: performance.now() }),
  };
}
