// A collapsible panel section. Open / closed is remembered (localStorage); `force` opens it when it becomes relevant (the active tool's feature).
import { useEffect, useState, type ReactNode } from "react";
import { GuideButton } from "./guideView";

const KEY = "t2.sections";
const load = (): Record<string, boolean> => { try { return JSON.parse(localStorage.getItem(KEY) || "{}"); } catch { return {}; } };
const save = (id: string, v: boolean) => { try { const m = load(); m[id] = v; localStorage.setItem(KEY, JSON.stringify(m)); } catch { /* storage blocked: still works for this session */ } };

export function Section({ id, title, force = false, defaultOpen = false, children, note }: { id: string; title: string; force?: boolean; defaultOpen?: boolean; children: ReactNode; note?: string }) {
  const [open, setOpen] = useState<boolean>(() => load()[id] ?? (defaultOpen || force));
  useEffect(() => { if (force) setOpen(true); }, [force]);
  const toggle = () => { setOpen(!open); save(id, !open); };
  return (
    <section className={"sec" + (open ? " open" : "") + (force ? " hot" : "")} data-sec={id}>
      <button className="sec-head" onClick={toggle} aria-expanded={open}><span className="chev">{open ? "▾" : "▸"}</span><GuideButton id={id} />{title}{note ? <span className="dim sec-note">{note}</span> : null}</button>
      {open ? <div className="sec-body">{children}</div> : null}
    </section>
  );
}
