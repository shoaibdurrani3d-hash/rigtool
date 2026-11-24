// Story 2.0 logic (Phase 10B): RULES turn what happens (facts) into more happenings. Worked out once at build
// time in story order, so the result is baked into ordinary keys and every render is the same.
//
//   RULES:
//     - when Bob turns_face to Ann: Ann smiles 0.8s
//     - when Bob hits Anvil with Hammer:
//         Light A: intensity x1.8 over 0.05s, back over 0.4s
//         effect: sparks at contact | burst 40
//         camera: shake 0.2
//     - when Ann near Bob < 1m once: Ann: expression happy 60 over 0.3s
//     - when Bob expression angry > 50: Light A: color red 0.5s
//     - when Bob says "ticket": Ann: look_at Bob
//     - every 2s while Fire: effect embers at Fire | burst 6
//     - at 3.5s: camera: shake 0.3
import type { Mix } from "./behave";

export interface Fact { type: string; who?: string; target?: string; with?: string; t: number; mix?: Mix[]; word?: string; action?: string; at?: { x: number; z: number }; why?: string }
export interface Trigger { k: string; who?: string; target?: string; with?: string; d?: number; name?: string; op?: string; v?: number; word?: string; action?: string; t?: number; dt?: number; while?: string }
export interface Rule { src: number; text: string; trig: Trigger; once: boolean; cooldown: number; delay: number; cond?: { v: string; op: string; n: number }; actions: string[] }
export interface RuleCtx {
  duration: number;
  isName: (n: string) => boolean;                      // a cast member / object / light
  near: (a: string, b: string, d: number) => number[];   // times a comes within d metres of b
  run: (action: string, t: number, fact: Fact) => Fact[] | string;   // do it; returns new facts, or why it could not
}
export interface Firing { t: number; rule: string; src: number; because: string; did: string[]; at?: { x: number; z: number } }

const lc = (s: string) => s.toLowerCase().trim();
const same = (a?: string, b?: string) => !a || !b || /^(anyone|someone|any|\*)$/i.test(a) || lc(a) === lc(b);
// first ":" that is not inside quotes
function splitColon(s: string): [string, string] | null {
  let q = false;
  for (let i = 0; i < s.length; i++) { if (s[i] === '"') q = !q; if (!q && s[i] === ":") return [s.slice(0, i), s.slice(i + 1)]; }
  return null;
}

export function parseRule(text: string, src: number): Rule | string {
  const lines = text.split("\n");
  const head = lines[0].trim(), sp = splitColon(head);
  if (!sp) return `rule "${head.slice(0, 50)}" needs a ":" between the trigger and what happens`;
  let trigText = sp[0].trim();
  const actions = [...sp[1].split(";").map((q) => q.trim()).filter(Boolean), ...lines.slice(1).map((q) => q.trim().replace(/^-\s*/, "")).filter(Boolean)];
  // conditions at the end of the trigger
  let once = false, cooldown = 0, delay = 0, cond: Rule["cond"];
  let m: RegExpExecArray | null;
  if (/\bonce\b/i.test(trigText)) { once = true; trigText = trigText.replace(/\bonce\b/i, ""); }
  if ((m = /\bcooldown\s+([\d.]+)\s*s?/i.exec(trigText))) { cooldown = Number(m[1]); trigText = trigText.replace(m[0], ""); }
  if ((m = /\bdelay\s+([\d.]+)\s*s?/i.exec(trigText))) { delay = Number(m[1]); trigText = trigText.replace(m[0], ""); }
  if ((m = /\b(?:if|and if)\s+(\w+)\s*(>=|<=|==|=|>|<|!=)\s*(-?[\d.]+)/i.exec(trigText))) { cond = { v: lc(m[1]), op: m[2], n: Number(m[3]) }; trigText = trigText.replace(m[0], ""); }
  const t = trigText.replace(/\s+/g, " ").trim();
  let trig: Trigger | null = null;
  if ((m = /^when (\w+) (?:turns?_?face|turns?|faces?) (?:to(?:ward)?s? )?(\w+)$/i.exec(t))) trig = { k: "turns_face", who: m[1], target: m[2] };
  else if ((m = /^when (\w+) (?:looks?_?at|looks? at|gazes?(?: at)?|watches) (\w+)$/i.exec(t))) trig = { k: "looks_at", who: m[1], target: m[2] };
  else if ((m = /^when (\w+) (hits?|strikes?|touches?|punch(?:es)?|kicks?) (\w+)(?: with (?:the |a )?(\w+))?$/i.exec(t))) trig = { k: /touch/i.test(m[2]) ? "touches" : "hits", who: m[1], target: m[3], with: m[4] };
  else if ((m = /^when (\w+) (?:is )?(?:near|close to|within [\d.]+\s*m? of) (\w+)(?: (?:<|under|within) ?([\d.]+)\s*m?)?$/i.exec(t))) trig = { k: "near", who: m[1], target: m[2], d: Number(m[3] || /within ([\d.]+)/i.exec(t)?.[1] || 1) };
  else if ((m = /^when (\w+)(?:'s)? expression (\w+) (>=|>|<|<=) ?([\d.]+)%?$/i.exec(t))) trig = { k: "expression", who: m[1], name: lc(m[2]), op: m[3], v: Number(m[4]) };
  else if ((m = /^when (\w+) (?:is|gets|becomes|looks) (\w+)$/i.exec(t))) trig = { k: "expression", who: m[1], name: lc(m[2]), op: ">", v: 40 };
  else if ((m = /^when (\w+) says "(.+)"$/i.exec(t))) trig = { k: "says", who: m[1], word: lc(m[2]) };
  else if ((m = /^when (\w+) (starts|ends|finishes|stops) (\w+)$/i.exec(t))) trig = { k: /start/i.test(m[2]) ? "start" : "end", who: m[1], action: lc(m[3]) };
  else if ((m = /^when (\w+) (picks?(?: up)?|takes?|grabs?|drops?|catch(?:es)?|throws?|tosses|gives?)(?: the| a)? (\w+)(?: to (\w+))?$/i.exec(t))) trig = { k: /drop/i.test(m[2]) ? "drops" : /catch/i.test(m[2]) ? "catches" : /throw|toss/i.test(m[2]) ? "throws" : /give/i.test(m[2]) ? "gives" : "picks", who: m[1], target: /give/i.test(m[2]) ? m[4] || "anyone" : m[3] };
  else if ((m = /^when (\w+) (?:arrives?|gets?|reaches?) (?:at |to )?(\w+)$/i.exec(t))) trig = { k: "arrives", who: m[1], target: m[2] };
  else if ((m = /^when (\w+) (?:breaks|shatters|smashes|is broken)$/i.exec(t))) trig = { k: "breaks", who: m[1] };
  else if ((m = /^at ([\d.]+)\s*s?$/i.exec(t))) trig = { k: "at", t: Number(m[1]) };
  else if ((m = /^every ([\d.]+)\s*s?(?: while (\w+))?$/i.exec(t))) trig = { k: "every", dt: Math.max(0.1, Number(m[1])), while: m[2] };
  if (!trig) return `rule trigger "${t}" is not known (turns_face to, looks_at, hits … with, touches, near … < 1m, expression NAME > 50, says "word", starts / ends ACTION, picks / drops, arrives at, at 3s, every 2s)`;
  if (!actions.length) return `rule "${t}" does nothing (write what happens after the ":")`;
  return { src, text: t, trig, once, cooldown, delay, cond, actions };
}

const cmp = (a: number, op: string, b: number) => (op === ">" ? a > b : op === ">=" ? a >= b : op === "<" ? a < b : op === "<=" ? a <= b : op === "!=" ? a !== b : a === b);
function matches(r: Rule, f: Fact, prevW: Map<string, number>): boolean {
  const T = r.trig;
  switch (T.k) {
    case "breaks": return f.type === "breaks" && same(T.who, f.who);
    case "turns_face": return f.type === "turns_face" && same(T.who, f.who) && same(T.target, f.target);
    case "looks_at": return (f.type === "looks_at" || f.type === "turns_face") && same(T.who, f.who) && same(T.target, f.target);
    case "hits": return f.type === "hits" && same(T.who, f.who) && same(T.target, f.target) && same(T.with, f.with);
    case "touches": return (f.type === "touches" || f.type === "hits") && same(T.who, f.who) && same(T.target, f.target);
    case "near": return f.type === "near" && same(T.who, f.who) && same(T.target, f.target) && Math.abs((f as { d?: number }).d! - T.d!) < 1e-6;
    case "expression": {
      if (f.type !== "expression" || !same(T.who, f.who)) return false;
      const w = (f.mix || []).filter((q) => lc(q.name) === T.name).reduce((a, q) => a + q.w, 0), key = (f.who || "") + ":" + T.name;
      const before = prevW.get(key) ?? 0; prevW.set(key, w);
      return cmp(w, T.op!, T.v!) && !cmp(before, T.op!, T.v!);          // when it crosses the line
    }
    case "says": return f.type === "says" && same(T.who, f.who) && (f.word === T.word || (T.word!.includes(" ") && (f.word || "").includes(T.word!)));
    case "start": case "end": return f.type === T.k && same(T.who, f.who) && !!f.action && lc(f.action).includes(T.action!);
    case "picks": case "drops": case "catches": case "throws": case "gives": return f.type === T.k && same(T.who, f.who) && same(T.target, f.target);
    case "arrives": return f.type === "arrives" && same(T.who, f.who) && same(T.target, f.target);
    case "at": case "every": return f.type === "time" && (f as { rule?: Rule }).rule === r;
  }
  return false;
}

// work every rule out over the story: facts in time order, rules fire, their actions add facts (chains), with
// once / cooldown / delay / variables. Returns what fired (for the report and the world map).
export function runRules(rules: Rule[], facts0: Fact[], ctx: RuleCtx): { firings: Firing[]; notes: string[] } {
  const notes: string[] = [], firings: Firing[] = [], vars: Record<string, number> = {};
  const queue: Fact[] = [...facts0];
  // facts the rules ask for: times, distances
  for (const r of rules) {
    if (r.trig.k === "at") queue.push({ type: "time", t: r.trig.t!, rule: r } as Fact & { rule: Rule });
    if (r.trig.k === "every") for (let t = r.trig.dt!; t < ctx.duration; t += r.trig.dt!) queue.push({ type: "time", t, rule: r, why: r.trig.while } as Fact & { rule: Rule });
    if (r.trig.k === "near") for (const t of ctx.near(r.trig.who!, r.trig.target!, r.trig.d!)) queue.push({ type: "near", who: r.trig.who, target: r.trig.target, t, d: r.trig.d } as Fact & { d: number });
  }
  const last = new Map<Rule, number>(), done = new Set<Rule>(), prevW = new Map<string, number>();
  let guard = 0;
  queue.sort((a, b) => a.t - b.t);
  while (queue.length && guard++ < 2000) {
    const f = queue.shift()!;
    if (f.type === "var") continue;
    for (const r of rules) {
      if (!matches(r, f, prevW)) continue;
      if (r.once && done.has(r)) continue;
      if (r.cooldown && last.has(r) && f.t - last.get(r)! < r.cooldown) continue;
      if (r.cond && !cmp(vars[r.cond.v] ?? 0, r.cond.op, r.cond.n)) continue;
      if (r.trig.k === "every" && r.trig.while && !ctx.isName(r.trig.while)) continue;
      done.add(r); last.set(r, f.t);
      const t = f.t + r.delay, did: string[] = [];
      for (const a of r.actions) {
        let m: RegExpExecArray | null;
        // variables
        if ((m = /^(?:set\s+)?(\w+)\s*(=|\+=|-=)\s*(-?[\d.]+)$/i.exec(a)) && !ctx.isName(m[1])) {
          const k = lc(m[1]), v = Number(m[3]);
          vars[k] = m[2] === "=" ? v : (vars[k] ?? 0) + (m[2] === "+=" ? v : -v);
          did.push(`${k} = ${vars[k]}`); continue;
        }
        const res = ctx.run(a, t, f);
        if (typeof res === "string") { notes.push(`rule line ${r.src}: "${a}": ${res}`); continue; }
        did.push(a);
        for (const nf of res) { if (nf.t >= f.t) { const i = queue.findIndex((q) => q.t > nf.t); if (i < 0) queue.push(nf); else queue.splice(i, 0, nf); } }
      }
      firings.push({ t, rule: r.text, src: r.src, because: describe(f), did, at: f.at });
    }
  }
  if (guard >= 2000) notes.push("rules: stopped after 2000 steps (a rule may trigger itself)");
  return { firings, notes };
}
const describe = (f: Fact) => f.type === "time" ? `at ${f.t.toFixed(2)} s` : `${f.who || ""} ${f.type.replace(/_/g, " ")} ${f.target || f.word || f.action || (f.mix ? f.mix.map((q) => q.name + " " + q.w).join(", ") : "")}`.trim() + ` (${f.t.toFixed(2)} s)`;
