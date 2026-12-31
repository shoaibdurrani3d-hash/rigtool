// K5 (TOONER2_FEATURE_PLAN.md "K plan"): your own presets - brushes, light setups, FFD modifiers, character poses, animations - in ONE
// format: a JSON file per preset { format, version, kind, id, name, created, data } (kept by ui/presetStore.ts; Export / Import copy
// them anywhere). They show in their section under the category "User Created".
export type PresetKind = "brush" | "light" | "ffd" | "pose" | "anim" | "fclip" | "m3" | "pilot" | "oanim" | "scenepilot" | "vfx" | "fexpr" | "item";      // item = something a character carries (core/items.ts)      // fexpr = an expression made in the 😀 Expression editor      // vfx = one of your own effects (F1)      // scenepilot = a Motion Pilot 🌿 Scene profile (E6)      // oanim = an object animation for Motion Pilot's Blend Motion (MP-2)      // m3 = a ★ My 3D motion (3D-9: a motion clip saved for any character)      // fclip = a facial clip (F8, the 📚 Facial Clip Library)
export const PRESET_FORMAT = "tooner2-preset";
export const USER_CAT = "User Created";
export const PRESET_LABEL: Record<PresetKind, string> = { brush: "Brush", light: "Light setup", ffd: "FFD modifier", pose: "Pose", anim: "Animation", fclip: "Facial clip", m3: "3D motion", pilot: "Puppet Profile", oanim: "Object animation", scenepilot: "Scene Profile", vfx: "Effect", item: "item", fexpr: "Expression" };
export interface Preset<T = unknown> { format: typeof PRESET_FORMAT; version: 1; kind: PresetKind; id: string; name: string; created: number; data: T }
const KINDS: PresetKind[] = ["brush", "light", "ffd", "pose", "anim", "fclip", "m3", "pilot", "oanim", "scenepilot", "vfx", "fexpr", "item"];
let seq = 0;
export const presetId = (kind: PresetKind) => kind[0] + Date.now().toString(36) + (seq++).toString(36) + Math.floor(Math.random() * 1296).toString(36);
export function makePreset<T>(kind: PresetKind, name: string, data: T, id = presetId(kind)): Preset<T> {
  return { format: PRESET_FORMAT, version: 1, kind, id, name: name.trim() || PRESET_LABEL[kind], created: Date.now(), data };
}
export const isPreset = (x: unknown): x is Preset => !!x && typeof x === "object" && (x as Preset).format === PRESET_FORMAT && KINDS.includes((x as Preset).kind) && typeof (x as Preset).id === "string" && (x as Preset).data !== undefined;
// a file's presets: one preset, a list of them, or { presets: [...] }; anything else -> []
export function parsePresets(text: string, kind?: PresetKind): Preset[] {
  let v: unknown; try { v = JSON.parse(text); } catch { return []; }
  const list = Array.isArray(v) ? v : v && typeof v === "object" && Array.isArray((v as { presets?: unknown[] }).presets) ? (v as { presets: unknown[] }).presets : [v];
  return list.filter(isPreset).filter((p) => !kind || p.kind === kind);
}
export const fileNameOf = (p: Preset) => `${p.name.replace(/[^\w\- ]+/g, "_").trim() || p.kind} (${PRESET_LABEL[p.kind].toLowerCase()}).t2preset.json`;
// the lists kept before K5 (this computer's browser storage) -> presets
export function fromLegacy(kind: PresetKind, raw: unknown): Preset[] {
  if (!Array.isArray(raw)) return [];
  const n = (x: { name?: string; n?: string; label?: string }) => x.name ?? x.n ?? x.label ?? PRESET_LABEL[kind];
  return raw.filter((x) => x && typeof x === "object").map((x: Record<string, unknown>) => {
    if (kind === "brush") return makePreset(kind, n(x), x.s ?? x);
    if (kind === "light") return makePreset(kind, n(x), x, String(x.id ?? presetId(kind)));
    if (kind === "pose") return makePreset(kind, n(x), { ...x, cat: USER_CAT }, String(x.id ?? presetId(kind)));
    return makePreset(kind, n(x), x, String(x.id ?? presetId(kind)));
  });
}
