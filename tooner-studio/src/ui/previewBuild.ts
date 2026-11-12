// A live preview of a story for the world map (10D): the same build as "Build scene", into a copy of the store;
// the real project, the selection and the undo history are put back exactly as they were.
import { useEffect, useRef, useState } from "react";
import type { Project } from "../engine/types";
import { useStore } from "./store";
import { parseScript } from "../story/script";
import { buildStory } from "../story/build";

export function usePreviewBuild(text: string, files: Record<string, { src: string; name: string }>, enabled: boolean, delay = 900) {
  const [preview, setPreview] = useState<Project | null>(null);
  const [busy, setBusy] = useState(false);
  const building = useRef(false), want = useRef("");
  useEffect(() => {
    if (!enabled) return;
    want.current = text;
    const h = setTimeout(async () => {
      if (building.current) return;
      building.current = true; setBusy(true);
      let done = "";
      try {
        while (done !== want.current) {
          done = want.current;
          const doc = parseScript(done);
          if (!doc.shots.length) break;
          const snap = useStore.getState();
          try { await buildStory(doc, null, { files }); setPreview(JSON.parse(JSON.stringify(useStore.getState().project)) as Project); }
          catch { /* keep the last preview */ }
          finally { useStore.setState(snap, true); }
        }
      } finally { building.current = false; setBusy(false); }
    }, delay);
    return () => clearTimeout(h);
  }, [text, files, enabled, delay]);
  return { preview, busy };
}
