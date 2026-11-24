// Shots and how one shot changes to the next (Phase 9). The shots themselves are baked into the
// camera's keys (shots.ts), so everything that reads the camera keeps working; a transition only
// changes how two neighbouring shots are mixed for a few frames.
export type ShotFraming = "establish" | "wide" | "full" | "medium" | "close" | "xclose" | "two" | "ots";
export type ShotMove = "static" | "dolly-in" | "dolly-out" | "pan-left" | "pan-right" | "orbit-left" | "orbit-right" | "crane-up" | "crane-down" | "push-punch" | "shake" | "handheld";
export type ShotAngle = "eye" | "low" | "high" | "dutch";
export type TransKind = "cut" | "dissolve" | "fade" | "wipe" | "whip" | "zoom" | "move";   // move: the camera itself travels into the new framing (a punch-in)
export interface Shot {
  id: string; name?: string;
  t0: number; t1: number;                   // on the timeline (s)
  framing: ShotFraming; targets: string[];  // layer ids it frames (none = everyone)
  move: ShotMove; angle: ShotAngle; amount?: number;   // move strength (1 = normal)
  side?: number;                            // camera turned round the subject (degrees)
  in: { kind: TransKind; dur: number };     // how this shot starts (from the one before)
}
export const FRAMINGS: { v: ShotFraming; label: string }[] = [
  { v: "establish", label: "Establishing (very wide)" }, { v: "wide", label: "Wide" }, { v: "full", label: "Full body" }, { v: "medium", label: "Medium (waist up)" },
  { v: "close", label: "Close-up (head & shoulders)" }, { v: "xclose", label: "Extreme close-up (face)" }, { v: "two", label: "Two-shot (fit the targets)" }, { v: "ots", label: "Over the shoulder" }
];
export const MOVES: { v: ShotMove; label: string }[] = [
  { v: "static", label: "Static" }, { v: "dolly-in", label: "Dolly in" }, { v: "dolly-out", label: "Dolly out" }, { v: "pan-left", label: "Pan left" }, { v: "pan-right", label: "Pan right" },
  { v: "orbit-left", label: "Orbit left" }, { v: "orbit-right", label: "Orbit right" }, { v: "crane-up", label: "Crane up" }, { v: "crane-down", label: "Crane down" },
  { v: "push-punch", label: "Punch in (fast)" }, { v: "shake", label: "Shake (impact)" }, { v: "handheld", label: "Handheld" }
];
export const ANGLES: { v: ShotAngle; label: string }[] = [{ v: "eye", label: "Eye level" }, { v: "low", label: "Low angle (looking up)" }, { v: "high", label: "High angle (looking down)" }, { v: "dutch", label: "Dutch (tilted)" }];
export const TRANSITIONS: { v: TransKind; label: string }[] = [
  { v: "cut", label: "Cut" }, { v: "move", label: "Camera move (punch-in / glide)" }, { v: "dissolve", label: "Dissolve" }, { v: "fade", label: "Fade through black" }, { v: "wipe", label: "Wipe" }, { v: "whip", label: "Whip pan" }, { v: "zoom", label: "Zoom" }
];
export const sortedShots = (shots?: Shot[]) => (shots || []).slice().sort((a, b) => a.t0 - b.t0);
// the change in progress at t: between shot A (ending at T) and shot B (starting at T); u = 0..1
export function transitionAt(shots: Shot[] | undefined, t: number): { kind: TransKind; T: number; u: number } | null {
  if (!shots?.length) return null;
  for (const s of shots) {
    if (s.in.kind === "cut" || s.in.kind === "move" || s.in.dur <= 0) continue;
    const a = s.t0 - s.in.dur / 2, b = s.t0 + s.in.dur / 2;
    if (t >= a && t < b && shots.some((q) => q !== s && q.t1 >= s.t0 - 1e-3 && q.t0 < s.t0)) return { kind: s.in.kind, T: s.t0, u: (t - a) / (b - a) };
  }
  return null;
}
// mix the outgoing (A) and incoming (B) frames
export function drawTransition(ctx: CanvasRenderingContext2D, A: CanvasImageSource, B: CanvasImageSource, W: number, H: number, kind: TransKind, u: number) {
  const e = u * u * (3 - 2 * u);
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (kind === "dissolve") { ctx.drawImage(A, 0, 0); ctx.globalAlpha = e; ctx.drawImage(B, 0, 0); }
  else if (kind === "fade") {
    ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H);
    if (u < 0.5) { ctx.globalAlpha = 1 - u * 2; ctx.drawImage(A, 0, 0); } else { ctx.globalAlpha = u * 2 - 1; ctx.drawImage(B, 0, 0); }
  } else if (kind === "wipe") {
    ctx.drawImage(A, 0, 0);
    ctx.beginPath(); ctx.rect(0, 0, W * e, H); ctx.clip(); ctx.drawImage(B, 0, 0);
  } else if (kind === "whip") {
    const blur = Math.round(Math.sin(u * Math.PI) * W * 0.02);
    if (blur > 0) ctx.filter = `blur(${blur}px)`;
    ctx.drawImage(A, -W * e, 0); ctx.drawImage(B, W * (1 - e), 0);
  } else if (kind === "zoom") {
    const k = 1 + e * 0.6;
    ctx.globalAlpha = 1 - e; ctx.translate(W / 2, H / 2); ctx.scale(k, k); ctx.translate(-W / 2, -H / 2); ctx.drawImage(A, 0, 0);
    ctx.setTransform(1, 0, 0, 1, 0, 0); const k2 = 0.7 + 0.3 * e; ctx.globalAlpha = e; ctx.translate(W / 2, H / 2); ctx.scale(k2, k2); ctx.translate(-W / 2, -H / 2); ctx.drawImage(B, 0, 0);
  } else ctx.drawImage(u < 0.5 ? A : B, 0, 0);
  ctx.restore();
}
