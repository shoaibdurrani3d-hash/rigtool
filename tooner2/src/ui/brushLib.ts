// BR2b (TOONER2_FEATURE_PLAN.md "BR plan", mockup m16 B): the built-in brushes in sets, as Photoshop's Brushes panel groups them - General,
// Dry media, Wet media, Special effects (User Created = your presets, K5). Each brush = BrushSettings: size / opacity / smoothing + the
// engine recipe (dab: only what differs from the defaults; fullRecipe fills the rest).
import { COLOR0, DUAL0, DYN0, SCAT0, TEX0, XFER0, type DabRecipe } from "../core/brushEngine";
import type { BrushPreset, BrushSettings } from "./brushTool";

export const base: BrushSettings = { size: 16, hardness: 1, opacity: 1, tip: "round", angle: 45, roundness: 1, pressureSize: true, pressureOpacity: false, taper: 0.3, stabilizer: 0.3, smooth: 0.4 };
const B = (name: string, s: Partial<BrushSettings>, dab?: Partial<DabRecipe>): BrushPreset => ({ name, s: { ...base, ...s, ...(dab ? { dab: dab as DabRecipe } : {}) } });
const dyn = (o: Partial<typeof DYN0>) => ({ ...DYN0, on: true, ...o }), scat = (o: Partial<typeof SCAT0>) => ({ ...SCAT0, on: true, ...o }), xfer = (o: Partial<typeof XFER0>) => ({ ...XFER0, on: true, ...o });
const tex = (o: Partial<typeof TEX0>) => ({ ...TEX0, on: true, ...o }), color = (o: Partial<typeof COLOR0>) => ({ ...COLOR0, on: true, ...o }), dual = (o: Partial<typeof DUAL0>) => ({ ...DUAL0, on: true, ...o });

export const BRUSH_SETS: { name: string; brushes: BrushPreset[] }[] = [
  { name: "General", brushes: [
    B("Hard round", {}),
    B("Soft round", { size: 30, hardness: 0.3, opacity: 0.85 }),
    B("Airbrush", { size: 70, hardness: 0, opacity: 0.35, taper: 0, pressureOpacity: true, pressureSize: false }),
    B("Hard round pressure", { size: 24 }, { hardness: 1, spacing: 0.08, dyn: dyn({ sizeC: "pressure", minD: 0.05 }), xfer: xfer({ opC: "pressure", minOp: 0.3 }) }),
    B("Soft round pressure", { size: 50, opacity: 0.9 }, { hardness: 0.1, spacing: 0.08, flow: 0.5, dyn: dyn({ sizeC: "off" }), xfer: xfer({ opC: "pressure", flowC: "pressure" }) }),
    B("Calligraphy", { size: 22, tip: "flat", angle: 40, roundness: 0.18, taper: 0.2 }),
    B("Marker", { size: 24, hardness: 0.85, opacity: 0.7, taper: 0, pressureSize: false }),
    B("Square", { size: 20, opacity: 1, taper: 0 }, { tip: "square", spacing: 0.08, dyn: dyn({ sizeC: "off" }) }),
    B("Glow streak", { size: 40, hardness: 0.1, opacity: 0.6, taper: 0.9 }),
    B("Ink pen", { size: 8, taper: 0.8, stabilizer: 0.5 }),
  ] },
  { name: "Dry media", brushes: [
    B("Pencil", { size: 4, hardness: 0.75, opacity: 0.9, taper: 0.5, stabilizer: 0.1, smooth: 0.15 }),
    B("Soft pencil 6B", { size: 7, opacity: 0.9, stabilizer: 0.1 }, { tip: "pencil", spacing: 0.06, flow: 0.8, dyn: dyn({ sizeC: "pressure", minD: 0.5, angJ: 1 }), tex: tex({ grain: "paper", depth: 0.5, scale: 0.4 }) }),
    B("Charcoal", { size: 28 }, { tip: "charcoal", spacing: 0.12, flow: 0.8, dyn: dyn({ angJ: 0.08, angC: "direction", sizeC: "pressure", minD: 0.3 }) }),
    B("Charcoal pencil", { size: 10 }, { tip: "charcoal", spacing: 0.08, flow: 0.9, dyn: dyn({ angC: "direction", sizeC: "pressure", minD: 0.4 }), tex: tex({ grain: "paper", depth: 0.7, scale: 0.5, mode: "subtract" }) }),
    B("Chalk", { size: 36 }, { tip: "chalk", spacing: 0.22, flow: 0.9, dyn: dyn({ angJ: 1, sizeC: "pressure", minD: 0.4 }) }),
    B("Pastel", { size: 30 }, { tip: "chalk", spacing: 0.1, flow: 0.85, dyn: dyn({ angJ: 1, sizeC: "pressure", minD: 0.6 }), tex: tex({ grain: "canvas", depth: 0.6, scale: 0.6, each: true, depthJ: 0.3 }) }),
    B("Crayon", { size: 14 }, { tip: "round", hardness: 0.9, spacing: 0.06, dyn: dyn({ sizeC: "pressure", minD: 0.6 }), tex: tex({ grain: "paper", depth: 0.85, mode: "height", scale: 0.5 }) }),
    B("Graphite grain", { size: 18, opacity: 0.85 }, { tip: "round", hardness: 0.6, spacing: 0.06, flow: 0.6, dyn: dyn({ sizeC: "pressure", minD: 0.3 }), tex: tex({ grain: "concrete", depth: 0.7, scale: 0.4 }), noise: true }),
    B("Dry bristle", { size: 40 }, { tip: "bristle", spacing: 0.06, flow: 0.7, dyn: dyn({ angC: "direction", sizeC: "pressure", minD: 0.5 }), xfer: xfer({ flowJ: 0.3 }) }),
    B("Conte", { size: 16 }, { tip: "square", spacing: 0.08, dyn: dyn({ angC: "direction", sizeC: "pressure", minD: 0.5, roundJ: 0.2 }), tex: tex({ grain: "burlap", depth: 0.5, scale: 0.3 }) }),
  ] },
  { name: "Wet media", brushes: [
    B("Watercolour", { size: 50, opacity: 0.8 }, { tip: "wet", spacing: 0.3, flow: 0.25, dyn: dyn({ sizeJ: 0.15, angJ: 1, sizeC: "pressure", minD: 0.5 }) }),
    B("Watercolour wash", { size: 80, opacity: 0.7 }, { tip: "round", hardness: 0.3, spacing: 0.15, flow: 0.15, wet: true, dyn: dyn({ sizeJ: 0.2, sizeC: "off" }), tex: tex({ grain: "paper", depth: 0.3, scale: 1.2 }) }),
    B("Wet round", { size: 30 }, { tip: "round", hardness: 0.8, spacing: 0.1, flow: 0.5, wet: true, dyn: dyn({ sizeC: "pressure", minD: 0.3 }) }),
    B("Gouache", { size: 34, opacity: 0.95 }, { tip: "bristle", spacing: 0.05, flow: 0.9, dyn: dyn({ angC: "direction", sizeC: "pressure", minD: 0.6 }), tex: tex({ grain: "canvas", depth: 0.25, scale: 0.8 }) }),
    B("Oil bristle", { size: 44 }, { tip: "hair", spacing: 0.04, flow: 0.8, dyn: dyn({ angC: "direction", sizeC: "pressure", minD: 0.7 }), color: color({ perTip: false, briJ: 0.06, hueJ: 0.02 }), tex: tex({ grain: "canvas", depth: 0.35, scale: 0.7 }) }),
    B("Inking brush", { size: 14, taper: 0.6, stabilizer: 0.45 }, { tip: "round", hardness: 1, spacing: 0.05, taper: 0.35, dyn: dyn({ sizeC: "pressure", minD: 0.08 }) }),
    B("Sumi", { size: 26, stabilizer: 0.3 }, { tip: "bristle", spacing: 0.04, flow: 0.85, taper: 0.3, dyn: dyn({ sizeC: "pressure", minD: 0.1, angC: "direction" }), xfer: xfer({ flowC: "fade", minFlow: 0.2 }), fade: 300 }),
    B("Sponge", { size: 46, opacity: 0.85 }, { tip: "sponge", spacing: 0.35, dyn: dyn({ sizeJ: 0.3, angJ: 1, sizeC: "off" }), scat: scat({ scatter: 0.4 }) }),
    B("Glaze", { size: 60, opacity: 0.6 }, { tip: "round", hardness: 0.2, spacing: 0.1, flow: 0.12, build: true, dyn: dyn({ sizeC: "off" }) }),
    B("Splatter wash", { size: 60, opacity: 0.85 }, { tip: "round", hardness: 0.5, spacing: 0.15, flow: 0.4, dyn: dyn({ sizeC: "off" }), dual: dual({ tip: "spatter", size: 0.8, spacing: 0.3, scatter: 1.2, both: true, count: 2 }) }),
  ] },
  { name: "Special effects", brushes: [
    B("Spatter", { size: 40 }, { tip: "spatter", spacing: 0.6, dyn: dyn({ sizeJ: 0.4, angJ: 1, sizeC: "off" }), scat: scat({ scatter: 1, both: true }) }),
    B("Splatter big", { size: 90, opacity: 0.9 }, { tip: "spatter", spacing: 1.2, dyn: dyn({ sizeJ: 0.6, angJ: 1, sizeC: "off" }), scat: scat({ scatter: 1.6, both: true, count: 2 }) }),
    B("Stars", { size: 26 }, { tip: "star", spacing: 1.1, dyn: dyn({ sizeJ: 0.6, angJ: 1, sizeC: "off" }), scat: scat({ scatter: 1.8, both: true, count: 2, countJ: 0.5 }) }),
    B("Sparkle", { size: 22 }, { tip: "star", spacing: 1.4, dyn: dyn({ sizeJ: 0.7, angJ: 1, sizeC: "off" }), scat: scat({ scatter: 2.5, both: true, count: 2, countJ: 0.5 }), color: color({ hueJ: 0.15, briJ: 0.2 }), xfer: xfer({ opJ: 0.5 }) }),
    B("Leaves", { size: 30 }, { tip: "leaf", spacing: 0.9, dyn: dyn({ sizeJ: 0.4, angJ: 0.15, angC: "direction", sizeC: "off" }), scat: scat({ scatter: 1.2 }) }),
    B("Autumn leaves", { size: 34 }, { tip: "leaf", spacing: 0.8, dyn: dyn({ sizeJ: 0.5, angJ: 1, sizeC: "off", flipXJ: true }), scat: scat({ scatter: 2, both: true }), color: color({ fgbgJ: 0.8, hueJ: 0.08, briJ: 0.15 }), bg: "#e0a020" }),
    B("Grass", { size: 34 }, { tip: "grass", spacing: 0.35, dyn: dyn({ sizeJ: 0.4, sizeC: "off" }) }),
    B("Dots", { size: 24 }, { tip: "dots", spacing: 1.2, dyn: dyn({ sizeC: "off" }) }),
    B("Rings", { size: 30, opacity: 0.9 }, { tip: "ring", spacing: 1, dyn: dyn({ sizeJ: 0.5, sizeC: "off" }), scat: scat({ scatter: 1.4, both: true }) }),
    B("Bubbles", { size: 30, opacity: 0.8 }, { tip: "ring", spacing: 1.3, dyn: dyn({ sizeJ: 0.8, sizeC: "off" }), scat: scat({ scatter: 2.2, both: true, count: 2, countJ: 0.5 }), xfer: xfer({ opJ: 0.5 }) }),
  ] },
];
export const BRUSH_PRESETS: BrushPreset[] = BRUSH_SETS.flatMap((s) => s.brushes);
