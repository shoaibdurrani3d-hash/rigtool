import { useStore, type Tool } from "./store";

const TOOLS: { id: Tool; icon: string; name: string; key: string }[] = [
  { id: "select", icon: "↖", name: "Select", key: "V" },
  { id: "direct", icon: "⬉", name: "Direct Select (points & handles)", key: "A" },
  { id: "pen", icon: "✒", name: "Pen", key: "P" },
  { id: "rect", icon: "▭", name: "Rectangle", key: "M" },
  { id: "ellipse", icon: "◯", name: "Ellipse", key: "L" },
  { id: "polygon", icon: "⬡", name: "Polygon", key: "Y" },
  { id: "star", icon: "☆", name: "Star", key: "S" },
  { id: "line", icon: "╱", name: "Line", key: "\\" },
  { id: "width", icon: "⟗", name: "Width tool", key: "Shift+W" }
];
export const TOOL_KEYS: Record<string, Tool> = { v: "select", a: "direct", p: "pen", m: "rect", l: "ellipse", y: "polygon", s: "star", "\\": "line" };

export default function ToolStrip() {
  const tool = useStore((s) => s.tool);
  const setTool = useStore((s) => s.setTool);
  return (
    <div className="toolstrip">
      {TOOLS.map((t) => (
        <button key={t.id} className={tool === t.id ? "on" : ""} title={`${t.name} (${t.key})`} onClick={() => setTool(t.id)} data-tool={t.id}>{t.icon}</button>
      ))}
    </div>
  );
}
