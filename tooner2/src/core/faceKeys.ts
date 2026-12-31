// F4 (owner 2026-12-12, face mockup sheet F4 = Cartoon Animator's Face Key Editor + Face Puppet, Stage): keys for a head made from your own
// layers (F1-F3). Cartoon Animator keeps them on three tracks - Head (turn + tilt), Face (expressions) and Eye (looking + iris size) - plus
// Face Motion (per-frame Transform / Deform of a feature). Here they are the character's keyable rig values:
//   Head: rig.hx / rig.hy (the 360 turn) + rig.r.<head bone> (tilt);  Face: rig.e.<feature>.<expression> (not the irises);
//   Eye: rig.e.irisL / irisR.<Look… / Small / Big>;  Face Motion: rig.k.<layer>.<x|y|r|sx|sy> and rig.d.<layer>.<0..23>.
// Face Key Editor: Morph (pick features on the dummy, drag in the pane = keys), head buttons (turn / tilt), Template (expression styles ×
// strength = a combination of the Detail Settings sliders), Detail Settings (a slider per expression), Default Key (neutral at this
// frame), Transform / Deform (one feature at this frame; Face = the whole face; Reset Sprite / Reset All / Default Pose; Mirror).
// Face Puppet: Face Animation Profile -> Full Face Control presets (a base expression + which features follow the mouse, with weights),
// Solo Feature Selection, Advanced weights, Preview (Space), Record (Ctrl+Enter, keys every frame while the timeline plays), Blend.
// What the material does not show (assumed, Cartoon Animator-like): the drag directions per feature, the template / preset recipes, the
// mouse mapping (the whole screen: x = left / right, y = up / down; moving fast = talking) and the auto blink every ~3 s.
import type { Id, Scene } from "./types";
import { rigOf, setRig } from "./rig";
import { setKey, valueAt } from "./anim";
import { faceLayer } from "./headLayers";
import { expList, featureLayer, FEATS, flip12, fxOf, propOf, type FFeat } from "./faceSetup";

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const headBoneOf = (s: Scene, charId: Id): string | null => rigOf(s.nodes[charId])?.bones.find((b) => b.role === "head")?.id ?? null;
const kindOf = (f: FFeat) => (f === "nose" || f === "mouth" ? f : f.slice(0, -1)) as "brow" | "eye" | "iris" | "nose" | "mouth";
// the expressions this character really has for a feature (made in the Facial Animation Setup)
const has = (s: Scene, charId: Id, f: FFeat, e: string) => !!fxOf(s, charId)?.exp[f]?.[e];
// the value of a rig prop as the character shows it now
export const valNow = (s: Scene, charId: Id, p: string): number => {
  const r = rigOf(s.nodes[charId]); if (!r) return 0;
  if (p === "rig.hx") return r.hx ?? 0; if (p === "rig.hy") return r.hy ?? 0;
  if (p.startsWith("rig.e.")) return r.fv?.[p.slice(6)] ?? 0;
  if (p.startsWith("rig.k.") || p.startsWith("rig.d.")) return r.fk?.[p.slice(4)] ?? 0;
  if (p.startsWith("rig.r.")) return r.pose?.[p.slice(6)] ?? 0;
  return 0;
};
// key many props at frame f (and show them now). A value that gets its first key here keeps what it was at the face keys that are there already
// (none before = at frame 0): a new expression at 30 is not on the face at 12. live = a recording, every frame gets its key
export function keyMany(s: Scene, charId: Id, f: number, vals: Record<string, number>, live = false): Scene {
  const tr = s.anim?.tracks[charId] ?? {}, at = [...new Set(Object.entries(tr).filter(([p]) => p.startsWith("rig.e.")).flatMap(([, k]) => k.map((q) => q.f)))].filter((q) => q !== f), before = at.some((q) => q < f) ? at : [0, ...at];
  let out = s; for (const [p, v] of Object.entries(vals)) { if (!live && f > 0 && !tr[p]?.length) { const v0 = valNow(s, charId, p); if (Math.abs(v - v0) > 1e-4) for (const q of p.startsWith("rig.e.") ? before : [0]) out = setKey(out, charId, p, q, v0); } out = setKey(out, charId, p, f, +v.toFixed(4)); }
  return showVals(out, charId, vals);
}
// show values without keys (live preview of a drag / the puppet)
export function showVals(s: Scene, charId: Id, vals: Record<string, number>): Scene {
  return setRig(s, charId, (r) => {
    const fv = { ...(r.fv ?? {}) }, fk = { ...(r.fk ?? {}) }, pose = { ...r.pose }; let hx = r.hx, hy = r.hy;
    for (const [p, v] of Object.entries(vals)) {
      if (p === "rig.hx") hx = v; else if (p === "rig.hy") hy = v;
      else if (p.startsWith("rig.e.")) fv[p.slice(6)] = v;
      else if (p.startsWith("rig.k.") || p.startsWith("rig.d.")) fk[p.slice(4)] = v;
      else if (p.startsWith("rig.r.")) pose[p.slice(6)] = v;
    }
    return { ...r, fv, fk, pose, ...(r.h360 ? { hx, hy } : {}) };
  });
}

// ---------------- Morph tab: the face dummy + drag in the pane ----------------
// picks on the dummy: a feature, both eyes' looking (Eyes) or their size (Eye Scale); head buttons: Head Orientation / Head Tilting
export type MorphPick = FFeat | "look" | "scale";
export const PICK_LABEL: Partial<Record<MorphPick, string>> = { browL: "Brow L", browR: "Brow R", eyeL: "Eye L", eyeR: "Eye R", look: "Eyes (look)", scale: "Eye scale", nose: "Nose", mouth: "Mouth" };
// what a drag does: y = [up, down], x = [left / outward, right / inward] (inward: toward the nose - the two sides mirror)
type Axes = { x?: [string, string]; xIn?: boolean; y?: [string, string] };
export const MORPH_AXES: Record<"brow" | "eye" | "look" | "scale" | "nose" | "mouth", Axes> = {
  brow: { y: ["Raise", "Drop"], x: ["Sad", "Angry"], xIn: true },      // up = raised, down = dropped, toward the nose = angry, away = sad (inner up)
  eye: { y: ["Wide", "Blink"], x: ["Happy", "Squint"], xIn: true },     // down = closing (a blink), up = wide open
  look: { x: ["Look Left", "Look Right"], y: ["Look Up", "Look Down"] },
  scale: { y: ["Big", "Small"] },
  nose: { y: ["Up", "Down"], x: ["Wrinkle", "Flare"] },
  mouth: { x: ["Sad", "Smile"], y: ["Narrow", "Open"] },                // right = smile, left = sad; down = the jaw open, up = pressed
};
const featsOfPick = (p: MorphPick): FFeat[] => (p === "look" || p === "scale" ? ["irisL", "irisR"] : [p]);
const axesOfPick = (p: MorphPick): Axes => (p === "look" || p === "scale" ? MORPH_AXES[p] : MORPH_AXES[kindOf(p) as "brow" | "eye" | "nose" | "mouth"] ?? {});
// the values a drag (dx, dy: -1..1 of the pane, from the press; dy + = down) gives, starting from `base` (the values at the press)
export function morphVals(s: Scene, charId: Id, picks: MorphPick[], base: (p: string) => number, dx: number, dy: number): Record<string, number> {
  const out: Record<string, number> = {};
  for (const pk of picks) { const ax = axesOfPick(pk);
    for (const f of featsOfPick(pk)) {
      const inner = f.endsWith("L") ? 1 : f.endsWith("R") ? -1 : 1;      // L = the left one on screen: its inner side is to the right
      const pair = (names: [string, string] | undefined, d: number) => { if (!names) return; const [neg, pos] = names; if (!has(s, charId, f, neg) && !has(s, charId, f, pos)) return;
        const pn = propOf(f, neg), pp = propOf(f, pos), a = clamp(base(pp) - base(pn) + d, -1, 1);
        if (has(s, charId, f, pos)) out[pp] = Math.max(0, a); if (has(s, charId, f, neg)) out[pn] = Math.max(0, -a); };
      pair(ax.x, ax.xIn ? dx * inner : dx); pair(ax.y, dy);
    } }
  return out;
}
// head buttons: Head Orientation (drag = turn left / right, up / down) and Head Tilting (drag left / right = tilt)
export function headVals(s: Scene, charId: Id, kind: "turn" | "tilt", base: (p: string) => number, dx: number, dy: number): Record<string, number> {
  const r = rigOf(s.nodes[charId]); if (!r) return {};
  if (kind === "turn") return r.h360 ? { "rig.hx": clamp(base("rig.hx") + dx * 1.6, -1, 1), "rig.hy": clamp(base("rig.hy") - dy * 1.6, -1, 1) } : {};
  const hb = headBoneOf(s, charId); return hb ? { ["rig.r." + hb]: clamp(base("rig.r." + hb) + dx * 30, -35, 35) } : {};
}

// ---------------- Detail Settings: every expression slider of the head (by track) ----------------
export interface Slider { prop: string; f: FFeat; e: string; track: "face" | "eye" }
export function sliders(s: Scene, charId: Id): Slider[] {
  const fx = fxOf(s, charId); if (!fx) return [];
  return FEATS.flatMap((f) => expList(fx, f).filter((e) => fx.exp[f]?.[e]).map((e) => ({ prop: propOf(f, e), f, e, track: (f === "irisL" || f === "irisR" ? "eye" : "face") as "face" | "eye" })));
}
// Reset (Detail Settings): every slider back to 0, keyed
export const resetSliders = (s: Scene, charId: Id, f: number) => keyMany(s, charId, f, Object.fromEntries(sliders(s, charId).map((q) => [q.prop, 0])));

// ---------------- Template tab: expression styles (each = a combination of slider values) ----------------
// key: "<kind>.<expression>" (both sides) or "<feature>.<expression>" (one side); missing expressions are skipped
export interface Template { name: string; v: Record<string, number> }
export const TEMPLATE_STYLES: Record<string, Template[]> = {
  Comic: [
    { name: "Happy", v: { "brow.Raise": 0.35, "eye.Happy": 0.8, "mouth.Smile Open": 1 } },
    { name: "Sad", v: { "brow.Sad": 1, "eye.Sad": 0.7, "mouth.Sad": 1, "iris.Look Down": 0.4 } },
    { name: "Angry", v: { "brow.Angry": 1, "eye.Angry": 0.7, "mouth.Frown": 0.8, "nose.Wrinkle": 0.5 } },
    { name: "Surprise", v: { "brow.Raise": 1, "eye.Surprise": 1, "mouth.Surprise": 1, "iris.Small": 0.4 } },
    { name: "Evil", v: { "brow.Angry": 0.7, "eye.Squint": 0.6, "mouth.Smile": 0.6, "mouth.Sneer L": 0.5 } },
    { name: "Scared", v: { "brow.Inner Up": 1, "eye.Wide": 0.8, "mouth.Frown": 0.5, "iris.Small": 0.6 } },
    { name: "Smug", v: { "browL.Raise": 0.7, "browR.Drop": 0.3, "eye.Half Close": 0.5, "mouth.Sneer R": 0.5, "mouth.Smile": 0.3 } },
    { name: "Blink", v: { "eye.Blink": 1 } },
  ],
  Basic: [
    { name: "Neutral", v: {} },
    { name: "Smile", v: { "mouth.Smile": 0.8, "eye.Happy": 0.3 } },
    { name: "Laugh", v: { "mouth.Smile Open": 1, "eye.Closed Happy": 1, "eye.Happy": 0.8, "brow.Raise": 0.5 } },
    { name: "Cry", v: { "brow.Sad": 1, "eye.Cry": 1, "eye.Sad": 0.8, "mouth.Sad": 1 } },
    { name: "Disgust", v: { "eye.Disgust": 0.8, "nose.Wrinkle": 1, "mouth.Sneer L": 0.8, "brow.Squeeze": 0.6 } },
    { name: "Shy", v: { "iris.Look Down": 0.7, "iris.Look Left": 0.4, "mouth.Smile": 0.4, "eye.Half Close": 0.3 } },
    { name: "Sleepy", v: { "eye.Sleepy": 1, "brow.Drop": 0.4, "mouth.Narrow": 0.3 } },
    { name: "Thinking", v: { "browL.Raise": 0.7, "browR.Drop": 0.3, "iris.Look Up": 0.8, "iris.Look Right": 0.4, "mouth.Narrow": 0.6 } },
  ],
};
// a template's values on this character (only the expressions it has), × strength (0..1)
export function templateVals(s: Scene, charId: Id, t: Template, k: number): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [key, v] of Object.entries(t.v)) { const at = key.indexOf("."), who = key.slice(0, at), e = key.slice(at + 1);
    for (const f of FEATS) if ((f === who || kindOf(f) === who) && has(s, charId, f, e)) out[propOf(f, e)] = clamp(v * k, 0, 1.5); }
  return out;
}
// Apply a template at frame f: its sliders × strength, every other Face / Eye slider 0 (a template is a whole expression)
export function applyTemplate(s: Scene, charId: Id, f: number, t: Template, k: number): Scene {
  return keyMany(s, charId, f, { ...Object.fromEntries(sliders(s, charId).map((q) => [q.prop, 0])), ...templateVals(s, charId, t, k) });
}

// ---------------- Default Key: neutral Head, Face and Eye (and Face Motion) at this frame ----------------
export function defaultKey(s: Scene, charId: Id, f: number): Scene {
  const r = rigOf(s.nodes[charId]); if (!r) return s; const hb = headBoneOf(s, charId);
  return keyMany(s, charId, f, { ...Object.fromEntries(sliders(s, charId).map((q) => [q.prop, 0])), ...(r.h360 ? { "rig.hx": 0, "rig.hy": 0 } : {}), ...(hb ? { ["rig.r." + hb]: 0 } : {}), ...Object.fromEntries(Object.keys(r.fk ?? {}).map((k) => ["rig." + k, 0])) });
}

// ---------------- Transform / Deform tabs: one feature (or the whole Face) at this frame ----------------
export type FPick = FFeat | "face";
export const FPICKS: FPick[] = [...FEATS, "face"];
export const fpickLayer = (s: Scene, charId: Id, p: FPick): Id | null => (p === "face" ? faceLayer(s, charId) : featureLayer(s, charId, p)?.id ?? null);
export const XF_C = ["x", "y", "r", "sx", "sy"] as const;
export type FXf = Partial<Record<(typeof XF_C)[number], number>>;
export const frameXf = (s: Scene, charId: Id, layer: Id): FXf => { const fk = rigOf(s.nodes[charId])?.fk ?? {}; return Object.fromEntries(XF_C.map((c) => [c, fk[`k.${layer}.${c}`] ?? 0])); };
export const frameDv = (s: Scene, charId: Id, layer: Id): number[] => { const fk = rigOf(s.nodes[charId])?.fk ?? {}; return Array.from({ length: 24 }, (_, i) => fk[`d.${layer}.${i}`] ?? 0); };
// a transform key (all five values, like Cartoon Animator's T track) / a deform key (the whole box)
export const xfVals = (layer: Id, xf: FXf) => Object.fromEntries(XF_C.map((c) => [`rig.k.${layer}.${c}`, xf[c] ?? 0]));
export const dvVals = (layer: Id, dv: number[]) => Object.fromEntries(dv.map((v, i) => [`rig.d.${layer}.${i}`, v]));
export const keyFrameXf = (s: Scene, charId: Id, f: number, layer: Id, xf: FXf) => keyMany(s, charId, f, xfVals(layer, xf));
export const keyFrameDv = (s: Scene, charId: Id, f: number, layer: Id, dv: number[]) => keyMany(s, charId, f, dvVals(layer, dv));
// Reset Sprite (this feature's Transform or Deform at this frame) / Reset All (every feature's) / Default Pose (both, every feature)
export const resetSprite = (s: Scene, charId: Id, f: number, layer: Id, what: "transform" | "deform") => what === "transform" ? keyFrameXf(s, charId, f, layer, {}) : keyFrameDv(s, charId, f, layer, new Array(24).fill(0));
const fkLayers = (s: Scene, charId: Id, t: "k" | "d") => [...new Set(Object.keys(rigOf(s.nodes[charId])?.fk ?? {}).filter((k) => k.startsWith(t + ".")).map((k) => k.split(".")[1]))];
export function resetAll(s: Scene, charId: Id, f: number, what: "transform" | "deform" | "both"): Scene {
  let out = s;
  if (what !== "deform") for (const L of fkLayers(s, charId, "k")) out = keyFrameXf(out, charId, f, L, {});
  if (what !== "transform") for (const L of fkLayers(s, charId, "d")) out = keyFrameDv(out, charId, f, L, new Array(24).fill(0));
  return out;
}
// Mirror Forward (this feature -> its pair) / Reverse (the pair -> this one), at this frame
export function mirrorFrame(s: Scene, charId: Id, f: number, p: FPick, what: "transform" | "deform", reverse: boolean): Scene {
  if (p === "face" || p === "nose" || p === "mouth") return s;
  const other = (p.endsWith("L") ? p.slice(0, -1) + "R" : p.slice(0, -1) + "L") as FFeat, a = fpickLayer(s, charId, p), b = fpickLayer(s, charId, other); if (!a || !b) return s;
  const [from, to] = reverse ? [b, a] : [a, b];
  if (what === "transform") { const q = frameXf(s, charId, from); return keyFrameXf(s, charId, f, to, { ...q, x: -(q.x ?? 0), r: -(q.r ?? 0) }); }
  return keyFrameDv(s, charId, f, to, flip12(frameDv(s, charId, from)));
}

// ---------------- Face Puppet ----------------
export type PF = "head" | "eyes" | "blink" | "brows" | "mouth" | "nose";
export const PFEATS: PF[] = ["head", "eyes", "blink", "brows", "mouth", "nose"];
export const PF_LABEL: Record<PF, string> = { head: "Head", eyes: "Eyes (look)", blink: "Blink", brows: "Brows", mouth: "Mouth (talk)", nose: "Nose" };
export interface Preset { name: string; feats: PF[]; base: Record<string, number>; w?: Partial<Record<PF, number>> }
// Face Animation Profile -> Full Face Control presets (base = an expression held while puppeting, in template keys)
export const PROFILES: Record<string, Preset[]> = {
  Comic: [
    { name: "Talk", feats: ["head", "eyes", "blink", "brows", "mouth"], base: { "mouth.Smile": 0.25 }, w: { head: 0.6, brows: 0.6 } },
    { name: "Laugh", feats: ["head", "blink", "mouth"], base: { "mouth.Smile Open": 0.9, "eye.Happy": 0.9, "brow.Raise": 0.4 }, w: { head: 0.5, mouth: 0.6 } },
    { name: "Shout", feats: ["head", "brows", "mouth"], base: { "brow.Angry": 0.8, "eye.Angry": 0.5, "mouth.Open": 0.4 }, w: { head: 0.7, mouth: 1.2 } },
    { name: "Look Around", feats: ["head", "eyes", "blink"], base: {}, w: { head: 1, eyes: 1 } },
    { name: "Happy", feats: ["head", "eyes", "blink", "mouth"], base: { "mouth.Smile": 0.8, "eye.Happy": 0.5 }, w: { head: 0.6 } },
    { name: "Sad", feats: ["head", "eyes", "blink"], base: { "brow.Sad": 1, "eye.Sad": 0.6, "mouth.Sad": 0.9 }, w: { head: 0.4, eyes: 0.5 } },
    { name: "Angry", feats: ["head", "eyes", "mouth"], base: { "brow.Angry": 1, "eye.Angry": 0.6, "mouth.Frown": 0.7 }, w: { head: 0.5 } },
    { name: "Scared", feats: ["head", "eyes", "brows"], base: { "brow.Inner Up": 0.9, "eye.Wide": 0.8, "iris.Small": 0.5, "mouth.Frown": 0.4 }, w: { head: 0.5, eyes: 1.2 } },
  ],
  Basic: [
    { name: "Neutral", feats: ["head", "eyes", "blink"], base: {}, w: { head: 0.7 } },
    { name: "Talk only", feats: ["mouth", "blink"], base: {} },
    { name: "Eyes only", feats: ["eyes", "blink"], base: {} },
    { name: "Head only", feats: ["head"], base: {} },
  ],
};
export interface PuppetIn { x: number; y: number; speed: number; t: number; blink?: boolean }      // x, y: -1..1 (y + = up), speed: 0.. (screens / s, smoothed), t: seconds
// the values the puppet gives now (every prop it drives, so a recording keys them all)
export function puppetVals(s: Scene, charId: Id, feats: PF[], w: Partial<Record<PF, number>>, base: Record<string, number>, inp: PuppetIn): Record<string, number> {
  const r = rigOf(s.nodes[charId]); if (!r) return {};
  const W = (k: PF) => w[k] ?? 1, on = new Set(feats), out: Record<string, number> = templateVals(s, charId, { name: "", v: base }, 1);
  const put = (f: FFeat, e: string, v: number) => { if (has(s, charId, f, e)) { const p = propOf(f, e); out[p] = clamp((out[p] ?? 0) + v, 0, 1.5); } };
  const zero = (f: FFeat, e: string) => { if (has(s, charId, f, e) && out[propOf(f, e)] === undefined) out[propOf(f, e)] = 0; };
  if (on.has("head")) { if (r.h360) { out["rig.hx"] = clamp(inp.x * W("head"), -1, 1); out["rig.hy"] = clamp(inp.y * W("head"), -1, 1); } const hb = headBoneOf(s, charId); if (hb) out["rig.r." + hb] = -inp.x * 6 * W("head"); }
  if (on.has("eyes")) for (const f of ["irisL", "irisR"] as FFeat[]) { ["Look Left", "Look Right", "Look Up", "Look Down"].forEach((e) => zero(f, e)); const k = W("eyes"); put(f, inp.x < 0 ? "Look Left" : "Look Right", Math.abs(inp.x) * k); put(f, inp.y > 0 ? "Look Up" : "Look Down", Math.abs(inp.y) * k); }
  if (on.has("blink")) { const ph = (inp.t % 3.2) / 3.2, b = ph > 0.94 ? Math.sin(((ph - 0.94) / 0.06) * Math.PI) : 0, bw = inp.blink ? 1 : b * W("blink"); for (const f of ["eyeL", "eyeR"] as FFeat[]) { zero(f, "Blink"); put(f, "Blink", bw); } }
  if (on.has("brows")) for (const f of ["browL", "browR"] as FFeat[]) { zero(f, "Raise"); zero(f, "Drop"); put(f, inp.y > 0 ? "Raise" : "Drop", Math.abs(inp.y) * W("brows")); }
  if (on.has("mouth")) { zero("mouth", "Open"); put("mouth", "Open", clamp(inp.speed * 1.4) * (0.55 + 0.45 * Math.sin(inp.t * Math.PI * 2 * 4)) * W("mouth")); }
  if (on.has("nose")) { zero("nose", "Up"); zero("nose", "Down"); put("nose", inp.y > 0 ? "Up" : "Down", Math.abs(inp.y) * 0.6 * W("nose")); }
  return out;
}
// Blend data on next recording: the new values on top of the keys already there (head turn / tilt added, sliders added and capped)
export function blendVals(s: Scene, charId: Id, f: number, vals: Record<string, number>): Record<string, number> {
  const tr = s.anim?.tracks[charId] ?? {}, out: Record<string, number> = {};
  for (const [p, v] of Object.entries(vals)) { const old = tr[p]?.length ? Number(valueAt(tr[p], f) ?? 0) : 0; out[p] = p === "rig.hx" || p === "rig.hy" ? clamp(old + v, -1, 1) : p.startsWith("rig.r.") ? old + v : clamp(old + v, 0, 1.5); }
  return out;
}
