// Phase 10C: hands (which hand holds / lets go / catches), 3D sets in the script, Story Nodes (graph <-> script)
import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { parseHandOp, attachFor } from "../src/story/hands";
import { parseScript } from "../src/story/script";
import { parseRule } from "../src/story/rules";
import { DEF, NODE_DEFS, NODE_SAMPLE, canWire, compile, connect, fromScript, makeNode, nodeHeight, removeNode, type Graph } from "../src/story/nodes";

describe("hands", () => {
  it("parses hold / pick / drop / give / throw / put with hands", () => {
    expect(parseHandOp("Rusty", "hold Ball (left hand)", 0)).toMatchObject({ kind: "hold", what: "ball", hand: "L", handSet: true });
    expect(parseHandOp("Rusty", "pick up the Hammer", 1)).toMatchObject({ kind: "pick", what: "hammer", hand: "R", handSet: false });
    expect(parseHandOp("Rusty", "drop Ball", 2)).toMatchObject({ kind: "drop", handSet: false });
    expect(parseHandOp("Rusty", "give Ticket to Ann", 2)).toMatchObject({ kind: "give", to: "ann" });
    expect(parseHandOp("Rusty", "throw Ball at Anvil", 2)).toMatchObject({ kind: "throw", on: "hit", to: "anvil" });
    expect(parseHandOp("Rusty", "put Cup on Table", 2)).toMatchObject({ kind: "put", on: "table" });
    expect(parseHandOp("Rusty", "hold Plank (both hands)", 0)).toMatchObject({ hand: "both" });
  });
  it("a throw names the throwing hand and the catching hand", () => {
    const a = parseHandOp("Rusty", "throw Ball to Bo (left hand) (catch left)", 1)!;
    expect(a).toMatchObject({ kind: "throw", on: "catch", hand: "L", handSet: true, toHand: "L", to: "bo" });
    expect(parseHandOp("Rusty", "give Ticket to Ann's left hand", 1)).toMatchObject({ kind: "give", to: "ann", toHand: "L" });
    expect(parseHandOp("Rusty", "throw Ball to Bo", 1)!.handSet).toBe(false);   // the hand holding it throws
  });
  it("attaches to the right joint", () => {
    expect(attachFor("x", "L").joint).toBe("handL");
    expect(attachFor("x", "both")).toMatchObject({ joint: "hands", order: "between" });
  });
  it("rules know catches / throws / gives", () => {
    for (const t of ["when Bo catches Ball: Bo: smiles 1s", "when Rusty throws Ball: camera: shake 0.1", "when Rusty gives Ticket to Ann: Ann: smiles"]) expect(typeof parseRule(t, 1)).toBe("object");
  });
});

describe("3D sets", () => {
  it("CAST: X = set (file.glb) | size | spot | turn | sky", () => {
    const d = parseScript("STORY: 2\nCAST:\n  Rusty = man (kit)\n  Park = set (assets/park.glb) | size: 45m | spot: 0, 2.1 | turn: 30 | sky: #9cf\nSHOT 1: wide\nDURATION: 2s\n");
    expect(d.errors).toEqual([]);
    const o = d.objects!.find((q) => q.name === "Park")!;
    expect(o).toMatchObject({ kind: "set", file: "assets/park.glb", size: 45 });
    expect(o.opts.spot).toBe("0, 2.1");
    expect(d.props.some((p) => p.name === "park")).toBe(false);   // not a picture prop
  });
  it("a glb prop is a prop object", () => {
    const d = parseScript("STORY: 2\nCAST:\n  Car = vehicle (car.glb) | size: 4m\nSHOT 1: wide\nDURATION: 2s\n");
    expect(d.objects![0]).toMatchObject({ kind: "vehicle", file: "car.glb" });
  });
});

describe("Story Nodes", () => {
  it("every node type is well formed", () => {
    for (const d of NODE_DEFS) { const n = makeNode(d.type, 0, 0); expect(nodeHeight(n)).toBeGreaterThan(20); for (const w of d.widgets) expect(n.v[w.k]).toBe(w.def); }
  });
  it("wires only join matching socket types; single inputs replace", () => {
    let g: Graph = { nodes: [makeNode("camera", 0, 0), makeNode("camera", 0, 300), makeNode("shot", 400, 0), makeNode("character", 0, 600)], wires: [] };
    const [c1, c2, sh, ch] = g.nodes;
    expect(canWire(g, c1.id, "out", sh.id, "camera")).toBe(true);
    expect(canWire(g, ch.id, "out", sh.id, "camera")).toBe(false);
    g = connect(g, c1.id, "out", sh.id, "camera"); g = connect(g, c2.id, "out", sh.id, "camera");
    expect(g.wires.length).toBe(1); expect(g.wires[0].from).toBe(c2.id);
    g = removeNode(g, c2.id); expect(g.wires.length).toBe(0);
  });
  it("the example graph compiles to a script that parses and has the rules", () => {
    const g = fromScript(NODE_SAMPLE), r = compile(g);
    expect(r.errors).toEqual([]);
    const d = parseScript(r.text);
    expect(d.errors).toEqual([]);
    expect(d.shots.length).toBe(1);
    expect(r.text).toMatch(/when Bob turns_face to Ann: Ann: smiles 1s/);
    expect(r.text).toMatch(/LampA: intensity x2.5/);
    expect(g.nodes.filter((n) => n.type === "when").length).toBe(2);
    expect(g.nodes.some((n) => n.type === "look")).toBe(true);
  });
  it("examples survive script -> nodes -> script", () => {
    for (const f of ["blacksmith", "hands", "park"]) {
      const src = readFileSync("examples/" + f + ".story.txt", "utf8"), a = parseScript(src);
      const r = compile(fromScript(src)), b = parseScript(r.text);
      expect(b.errors, f).toEqual([]);
      expect(b.shots.length, f).toBe(a.shots.length);
      expect(b.cast.map((c) => c.name), f).toEqual(a.cast.map((c) => c.name));
      expect((b.objects || []).map((o) => o.name + o.kind), f).toEqual((a.objects || []).map((o) => o.name + o.kind));
      const timed = (d: typeof a) => d.shots.flatMap((s) => s.items.filter((i) => i.kind === "timed").length);
      expect(timed(b), f).toEqual(timed(a));
    }
  });
  it("When → If → Then → Do compiles to one rule line", () => {
    let g: Graph = { nodes: [], wires: [] };
    const add = (t: string, v = {}) => { const n = makeNode(t, 0, 0, v); g.nodes.push(n); return n; };
    const st = add("story"), sh = add("shot"), w = add("when", { who: "Bob", verb: "hits", target: "Anvil", with: "Hammer" }), f = add("if", { once: true, delay: 0.2 }), th = add("then");
    const d1 = add("do_light", { light: "LampA", change: "flicker 0.5s" }), d2 = add("do_var", { name: "hits", op: "+=", value: 1 });
    for (const [a, b, k] of [[sh, st, "shots"], [w, f, "in"], [f, th, "when"], [d1, th, "do"], [d2, th, "do"], [th, sh, "rules"]] as const) g = connect(g, a.id, "out", b.id, k);
    const r = compile(g);
    expect(r.text).toMatch(/- when Bob hits Anvil with Hammer once delay 0.2s:\n\s+LampA: flicker 0.5s\n\s+set hits \+= 1/);
    const rule = parseRule(r.text.split("RULES:\n")[1].replace(/^\s*- /, "").replace(/\n\s+/g, "\n"), 1);
    expect(typeof rule).toBe("object");
  });
  it("hands node: auto hand, catch hand", () => {
    let g: Graph = { nodes: [], wires: [] };
    const add = (t: string, v = {}) => { const n = makeNode(t, 0, 0, v); g.nodes.push(n); return n; };
    const st = add("story"), sh = add("shot"), ch = add("character", { name: "Rusty" }), ac = add("actor"), h = add("hands", { t: "2s", op: "throw to", what: "Ball", to: "Bo", hand: "auto", catch: "left" });
    for (const [a, b, k] of [[sh, st, "shots"], [ch, ac, "who"], [h, ac, "actions"], [ac, sh, "actors"]] as const) g = connect(g, a.id, "out", b.id, k);
    expect(compile(g).text).toMatch(/- 2s: throw Ball to Bo \(catch left\)\n/);
    expect(DEF.hands.widgets.find((w) => w.k === "hand")!.options).toContain("auto");
  });
});
