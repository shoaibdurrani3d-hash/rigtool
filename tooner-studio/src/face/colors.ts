// Face colour events: gradients that fade over the skin (blush, embarrassed
// flush, rage, horror drain, shocked, sick, cold, fever, love, gloom), clipped to
// the head shape with a blend mode, linked to expressions.
import type { FaceColorEvent, FaceLayer } from "../engine/types";
import type { VPath } from "../vector/geom";
import { tracePath } from "../vector/geom";

type Box = { x0: number; y0: number; x1: number; y1: number };
interface Layer { kind: "linear" | "radial"; from: [number, number]; to: [number, number] | number; stops: [number, string][] }
export interface ColorEventDef { label: string; blend: GlobalCompositeOperation; layers: Layer[] }
// gradient points are fractions of the head box; radial "to" = radius (fraction of width)
export const COLOR_EVENTS: Record<string, ColorEventDef> = {
  blush: { label: "Blush 😊", blend: "multiply", layers: [
    { kind: "radial", from: [0.27, 0.66], to: 0.17, stops: [[0, "rgba(255,90,120,0.85)"], [1, "rgba(255,90,120,0)"]] },
    { kind: "radial", from: [0.73, 0.66], to: 0.17, stops: [[0, "rgba(255,90,120,0.85)"], [1, "rgba(255,90,120,0)"]] }] },
  flush: { label: "Embarrassed flush 😳", blend: "multiply", layers: [
    { kind: "linear", from: [0.5, 1], to: [0.5, 0.25], stops: [[0, "rgba(255,70,80,0.9)"], [1, "rgba(255,70,80,0)"]] },
    { kind: "radial", from: [0.5, 0.62], to: 0.45, stops: [[0, "rgba(255,110,130,0.6)"], [1, "rgba(255,110,130,0)"]] }] },
  rage: { label: "Rage 😡", blend: "multiply", layers: [
    { kind: "linear", from: [0.5, 1], to: [0.5, 0], stops: [[0, "rgba(220,20,20,1)"], [0.55, "rgba(255,80,40,0.85)"], [1, "rgba(255,120,60,0.15)"]] }] },
  horror: { label: "Scared / horror drain 😱", blend: "source-over", layers: [
    { kind: "linear", from: [0.5, 0], to: [0.5, 0.75], stops: [[0, "rgba(70,80,140,0.95)"], [0.6, "rgba(150,170,220,0.5)"], [1, "rgba(200,215,240,0)"]] }] },
  shocked: { label: "Shocked (pale) 😨", blend: "screen", layers: [
    { kind: "linear", from: [0.5, 0], to: [0.5, 1], stops: [[0, "rgba(255,255,255,0.95)"], [1, "rgba(220,235,255,0.6)"]] }] },
  sick: { label: "Sick 🤢", blend: "multiply", layers: [
    { kind: "linear", from: [0.5, 1], to: [0.5, 0.2], stops: [[0, "rgba(120,190,60,0.95)"], [1, "rgba(150,210,90,0)"]] }] },
  cold: { label: "Cold 🥶", blend: "multiply", layers: [
    { kind: "radial", from: [0.5, 0.5], to: 0.75, stops: [[0, "rgba(140,190,255,0.35)"], [1, "rgba(70,130,230,0.95)"]] }] },
  fever: { label: "Fever 🤒", blend: "multiply", layers: [
    { kind: "radial", from: [0.5, 0.35], to: 0.6, stops: [[0, "rgba(255,70,40,0.9)"], [1, "rgba(255,150,80,0.15)"]] }] },
  love: { label: "Love 😍", blend: "multiply", layers: [
    { kind: "radial", from: [0.5, 0.6], to: 0.7, stops: [[0, "rgba(255,120,190,0.75)"], [1, "rgba(255,160,210,0.1)"]] }] },
  gloom: { label: "Gloom 😞", blend: "source-over", layers: [
    { kind: "linear", from: [0.5, 0], to: [0.5, 0.6], stops: [[0, "rgba(45,30,80,0.9)"], [1, "rgba(60,40,100,0)"]] }] }
};
// expressions that bring their colour along (when linking is on)
export const RECIPE_COLOR: Record<string, string> = {
  Happy: "blush", Flirty: "blush", Embarrassed: "flush", Angry: "rage", Rage: "rage", "WTF?!": "shocked", Scared: "horror",
  "Shocked / Surprised": "shocked", Sick: "sick", Cold: "cold", Crying: "flush", Laughing: "blush", Excited: "blush", Tired: "gloom", Sad: "gloom", Drunk: "fever", Nervous: "flush"
};
// strength of an event at t: fade in (25% of dur), hold, fade out (25% of dur)
export function eventWeight(e: FaceColorEvent, t: number): number {
  const fin = Math.max(0.05, e.dur * 0.25), end = e.t + fin + e.hold + fin;
  if (t < e.t || t > end) return 0;
  const a = t - e.t, k = a < fin ? a / fin : t > e.t + fin + e.hold ? (end - t) / fin : 1;
  const s = k * k * (3 - 2 * k);
  return s * e.amount;
}
export function drawColorEvents(ctx: CanvasRenderingContext2D, F: FaceLayer, t: number, head: VPath[], bb: Box) {
  const act = F.colorEvents.map((e) => ({ e, w: eventWeight(e, t) })).filter((q) => q.w > 0.003);
  if (!act.length) return;
  const W = bb.x1 - bb.x0, H = bb.y1 - bb.y0;
  for (const { e, w } of act) {
    const def = COLOR_EVENTS[e.kind];
    if (!def) continue;
    ctx.save();
    ctx.beginPath(); for (const q of head) tracePath(ctx, q); ctx.clip();
    ctx.globalCompositeOperation = def.blend;
    ctx.globalAlpha *= Math.min(1, w);
    for (const L of def.layers) {
      const fx = bb.x0 + L.from[0] * W, fy = bb.y0 + L.from[1] * H;
      const g = L.kind === "radial" ? ctx.createRadialGradient(fx, fy, 0, fx, fy, (L.to as number) * W) : ctx.createLinearGradient(fx, fy, bb.x0 + (L.to as [number, number])[0] * W, bb.y0 + (L.to as [number, number])[1] * H);
      for (const [o, c] of L.stops) g.addColorStop(o, c);
      ctx.fillStyle = g;
      ctx.fillRect(bb.x0 - 2, bb.y0 - 2, W + 4, H + 4);
    }
    ctx.restore();
  }
}
