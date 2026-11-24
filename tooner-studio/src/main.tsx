import { createRoot } from "react-dom/client";
import App from "./ui/App";
import { useStore } from "./ui/store";
import { renderFrame } from "./engine/render";
import "./ui/styles.css";

Object.assign(window, { __tooner: useStore, __render: renderFrame, __story: () => import("./story/index"), __mods: async () => ({ project: await import("./engine/project"), svg: await import("./rig/svg"), bones: await import("./rig/bones"), vl: await import("./engine/vectorLayers"), skel: await import("./rig/skeleton"), tracks: await import("./engine/tracks"), groups: await import("./engine/groups"), split: await import("./engine/vectorSplit") }), __toonerCli: async (job: unknown) => (await import("./story/cli")).runCli(job as never) });     // for the test scripts
createRoot(document.getElementById("root")!).render(<App />);
