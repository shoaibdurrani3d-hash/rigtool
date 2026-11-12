import { test, expect } from "vitest";
import { simulate } from "../src/engine/physics";
const U = 250;
test("phys", () => {
  // ball dropped from 2 m bounces and settles
  let r = simulate({ gravity: 9.8 * U, groundY: 0, units: U, t0: 0, t1: 4, bodies: [{ id: "ball", name: "Ball", kind: "dynamic", shape: { type: "sphere", r: 30 }, mass: 0.5, bounce: 0.6, friction: 0.4, pos: [0, -500, 0], vel: [0, 0, 0] }] });
  const tr = r.tracks.ball; const hits = r.contacts.filter(c => c.b === "ground");
  console.log("bounces", hits.map(h => h.t + "@" + h.speed).join(" "), "end y", tr[tr.length-1].pos[1]);
  expect(hits.length).toBeGreaterThan(1); expect(Math.abs(tr[tr.length-1].pos[1] + 30)).toBeLessThan(2);
  // ball thrown at a crate: bounces back
  r = simulate({ gravity: 9.8 * U, groundY: 0, units: U, t0: 0, t1: 2, bodies: [
    { id: "ball", name: "Ball", kind: "dynamic", shape: { type: "sphere", r: 30 }, mass: 0.5, bounce: 0.6, friction: 0.4, pos: [0, -200, 0], vel: [1500, -300, 0] },
    { id: "crate", name: "Crate", kind: "static", shape: { type: "box", h: [100, 100, 100] }, mass: 50, bounce: 0.3, friction: 0.5, pos: [800, -100, 0], vel: [0, 0, 0] }] });
  console.log("crate", r.contacts.map(c => c.t + ":" + c.a + ">" + c.b + "@" + c.speed).join(" "));
  expect(r.contacts.some(c => c.b === "crate")).toBe(true);
  // a moving car (kinematic) hits a resting ball
  r = simulate({ gravity: 9.8 * U, groundY: 0, units: U, t0: 0, t1: 2, bodies: [
    { id: "ball", name: "Ball", kind: "dynamic", shape: { type: "sphere", r: 30 }, mass: 0.5, bounce: 0.5, friction: 0.3, pos: [0, -30, 0], vel: [0, 0, 0], sleep: true },
    { id: "car", name: "Car", kind: "kinematic", shape: { type: "box", h: [250, 150, 120] }, mass: 1000, bounce: 0.2, friction: 0.5, pos: [0, 0, 0], vel: [0, 0, 0], path: (t) => [-1500 + t * 2000, -150, 0] }] });
  const b = r.tracks.ball; console.log("car hit", r.contacts.slice(0, 3), "ball end", b[b.length-1].pos);
  expect(b[b.length-1].pos[0]).toBeGreaterThan(500);
  // two balls
  r = simulate({ gravity: 9.8 * U, groundY: 0, units: U, t0: 0, t1: 1, bodies: [
    { id: "a", name: "A", kind: "dynamic", shape: { type: "sphere", r: 30 }, mass: 1, bounce: 0.9, friction: 0.2, pos: [0, -30, 0], vel: [800, 0, 0] },
    { id: "b", name: "B", kind: "dynamic", shape: { type: "sphere", r: 30 }, mass: 1, bounce: 0.9, friction: 0.2, pos: [400, -30, 0], vel: [0, 0, 0] }] });
  console.log("billiard", r.contacts.filter(c => c.b === "b"), r.tracks.a.at(-1)!.pos[0], r.tracks.b.at(-1)!.pos[0]);
});
