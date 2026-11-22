// Phase 14E: "SVG as vector layers…": every top-level group of the SVG becomes an editable, animatable vector layer.
import { bridge, pickFile } from "./bridge";
import { useStore } from "./store";
import { importSvgLayers, vectorLayersFromSvg } from "../engine/vectorLayers";

export async function importSvgLayersFlow() {
  let f: { name: string; data: ArrayBuffer } | null = null;
  if (bridge) f = await bridge.importArt();
  else { const q = await pickFile(".svg,image/svg+xml"); f = q ? { name: q.name, data: await q.arrayBuffer() } : null; }
  if (!f) return;
  if (!/\.svg$/i.test(f.name)) { alert("Pick an SVG file (Illustrator: File > Export > Export As… > SVG, one named layer per depth)."); return; }
  try {
    const svg = importSvgLayers(new TextDecoder().decode(new Uint8Array(f.data)), f.name);
    if (!svg.groups.length) { alert("No vector shapes were found in this SVG."); return; }
    const parallax = confirm(`${svg.groups.length} layers: ${svg.groups.map((g) => g.name).join(", ")}.\n\nParallax depth from order?\nOK = the back layer moves like the sky, the front one like the foreground.\nCancel = all at one depth.`);
    const st = useStore.getState();
    const layers = vectorLayersFromSvg(st.project, svg, { parallax });
    st.commit((p) => { p.layers.push(...layers); });
    st.select(layers[layers.length - 1].id);
    if (svg.warnings.length) alert(svg.warnings.join("\n"));
  } catch (e) { alert("Could not import the SVG: " + (e as Error).message); }
}
