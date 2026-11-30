// Save as SVG (round 8f): the scene as vector shapes, each top-level layer / group an SVG <g> with its name (so the layers come back on
// import), every shape a <path> with its full transform, solid / gradient fills, strokes, opacity. Hidden layers are written too, marked
// data-t2-hidden (and display:none for other programs) so an imported asset keeps them as layers that start switched off. Guides,
// mask sources and text are left out (text: convert it first). The frame is the SVG canvas.
import type { Paint, Scene, SceneNode, ShapeNode } from "../core/types";
import { worldAff } from "../core/geom";
import { geomToPaths, toD } from "../core/paths";
import { isGuide } from "./assetTemplates";
import { useApp } from "../ui/store";
import { saveBinary } from "../platform";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const n4 = (v: number) => String(Math.round(v * 1000) / 1000);
// "#rrggbbaa" -> colour + opacity
const col = (c: string): [string, number] => (c.length > 7 ? [c.slice(0, 7), parseInt(c.slice(7, 9), 16) / 255] : [c, 1]);

export interface SvgOut { svg: string; shapes: number; layers: string[]; skipped: number }
export function sceneToSVG(s: Scene, opt: { hidden?: boolean } = {}): SvgOut {
  const defs: string[] = [], layers: string[] = []; let gid = 0, shapes = 0, skipped = 0;
  const paintAttr = (p: Paint | null, what: "fill" | "stroke"): string => {
    if (!p) return `${what}="none"`;
    if (p.type === "solid") { const [c, a] = col(p.color); return `${what}="${c}"${a < 0.999 ? ` ${what}-opacity="${n4(a)}"` : ""}`; }
    if (p.type === "linear" || p.type === "radial") {
      const id = "t2g" + ++gid, stops = p.stops.map((q) => { const [c, a] = col(q.color); return `<stop offset="${n4(q.at)}" stop-color="${c}"${a < 0.999 ? ` stop-opacity="${n4(a)}"` : ""}/>`; }).join("");
      defs.push(p.type === "linear" ? `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${n4(p.x0)}" y1="${n4(p.y0)}" x2="${n4(p.x1)}" y2="${n4(p.y1)}">${stops}</linearGradient>`
        : `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${n4(p.cx)}" cy="${n4(p.cy)}" r="${n4(p.r)}">${stops}</radialGradient>`);
      return `${what}="url(#${id})"`;
    }
    const any = (p as { stops?: { color: string }[]; color?: string; bg?: string | null }).stops?.[0]?.color ?? (p as { color?: string }).color ?? (p as { bg?: string | null }).bg ?? "#808080";      // textures / patterns: their main colour
    return `${what}="${col(any)[0]}"`;
  };
  const shapeEl = (n: ShapeNode, pad: string): string => {
    if (n.geom.type === "text") { skipped++; return ""; }
    const d = toD(geomToPaths(n.geom)); if (!d) return "";
    const m = worldAff(s, n, false), st = n.stroke;
    shapes++;
    return `${pad}<path data-name="${esc(n.name)}" transform="matrix(${m.map(n4).join(" ")})" d="${d}" ${paintAttr(n.fill, "fill")}${st ? ` stroke="${col(st.color)[0]}" stroke-width="${n4(st.width)}" stroke-linecap="round" stroke-linejoin="round"${st.dash ? ` stroke-dasharray="${n4(st.dash)} ${n4(st.dash * 0.8)}"` : ""}` : ""}${n.opacity < 0.999 ? ` opacity="${n4(n.opacity)}"` : ""}${n.geom.type === "path" && n.geom.evenodd ? ' fill-rule="evenodd"' : ""}/>`;
  };
  const walk = (id: string, pad: string, top: boolean): string => {
    const n: SceneNode | undefined = s.nodes[id]; if (!n || isGuide(n) || (n.extra as { isMask?: boolean } | undefined)?.isMask) return "";
    if (!n.visible && opt.hidden === false) return "";      // (default: hidden layers are written, marked)
    const hid = !n.visible ? ' data-t2-hidden="1" style="display:none"' : "";
    if (n.kind === "shape") { const e = shapeEl(n, pad); return e && hid ? `${pad}<g data-name="${esc(n.name)}"${hid}>\n${e}\n${pad}</g>` : e; }
    const inner = n.children.map((c) => walk(c, pad + "  ", false)).filter(Boolean).join("\n");
    if (!inner) return "";
    if (top) layers.push(n.name);
    return `${pad}<g id="${esc(n.name.replace(/\s+/g, "_"))}" data-name="${esc(n.name)}"${n.opacity < 0.999 ? ` opacity="${n4(n.opacity)}"` : ""}${hid}>\n${inner}\n${pad}</g>`;
  };
  const body = s.root.map((id) => walk(id, "  ", true)).filter(Boolean).join("\n");
  const W = s.frame.w, H = s.frame.h, cat = s.assetTemplate?.cat;
  const svg = `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"${cat ? ` data-t2-cat="${esc(cat)}"` : ""}>\n<!-- made in Tooner 2: each <g> is a layer -->\n${defs.length ? `<defs>${defs.join("")}</defs>\n` : ""}${body}\n</svg>\n`;
  return { svg, shapes, layers, skipped };
}

// save the current document as an SVG file (Environment → Quick scenes, and Export)
export async function saveSVG(): Promise<string | null> {
  const s = useApp.getState(), out = sceneToSVG(s.doc.scene);
  if (!out.shapes) { s.say("Nothing to save: the document has no shapes outside the guides"); return null; }
  const base = (s.doc.meta.name || "drawing").replace(/^Template:\s*/, "").replace(/[^\w\- ]+/g, "").trim() || "drawing";
  const name = await saveBinary(base + ".svg", new Blob([out.svg], { type: "image/svg+xml" }), { name: "SVG image", extensions: ["svg"] });
  if (name) s.say(`Saved ${name}: ${out.shapes} shapes in ${out.layers.length} layers${out.skipped ? ` (${out.skipped} text objects left out: convert text first)` : ""}`);
  (window as unknown as { __t2lastSvg?: string }).__t2lastSvg = out.svg;      // test hook
  return name;
}
