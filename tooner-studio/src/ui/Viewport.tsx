import { fastClone } from "../engine/clone";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { cameraStateAt as camStateAt, makeProjector } from "../engine/camera";
import type { Camera, CameraState, Project as Proj } from "../engine/types";
// free view (C): the viewport looks through an editor-only camera; everything else uses the shot camera
const freeView = () => useStore.getState().viewCam;
const cameraStateAt = (cam: Camera, t: number): CameraState => freeView() || camStateAt(cam, t);
const viewProject = (P: Proj, v: CameraState | null): Proj => (v ? { ...P, camera: { ...P.camera, base: { ...v, fstop: 0 }, keys: {}, paths: [] } } : P);   // (sharp: no depth of field while looking round)
import { evalKeys, setKey } from "../engine/keys";
import { getImage, placementOf, renderFrame, RING_DROP, type CharHit } from "../engine/render";
import { restAffine } from "../rig/rigpose";
import { BONES, JOINT_LABEL } from "../rig/bones";
import { PART, partSeg, pickPart } from "../engine/parts";
import { setTrack, trackAt } from "../engine/tracks";
import { aimPart, constrain, moveHips, poseCtx, reachLimb, toPose2D } from "../engine/posing";
import { partGizmo, ringHit, trackGain, worldSkeleton, type Gizmo } from "../engine/gizmo";
import { AXIS_COLOR, boneGizmoKind, boneHandles, hitBoneGizmo, hitRings3, lengthDelta, modalDelta, modalHint, ringDelta, ringShape, zHandle, type Axis3, type BoneGizmoKind } from "../engine/boneGizmo";
import { dragGizmo3d, drawGizmo3d, gizmo3d, hitGizmo3d, type G3, type G3Axis } from "./gizmo3d";
import { propWorld } from "../engine/props";
import { jointWorld, modelCornersOf, pickModelAt } from "../engine/render";
import { drawHelpers, type HelperHit } from "../engine/helpers";
import { AddMenu } from "./Outliner";
import { chainPaths, drawChain, drawTurnArrow } from "../engine/motionChain";
import PartCard from "./PartCard";
import { FaceOverlay } from "./FaceControls";
const KitOverlay = lazy(() => import("./KitBoard").then((m) => ({ default: m.KitOverlay })));     // loads with the face tools
import { newShapeLayer, worldToLocal } from "../engine/shapes";
import { dragStep, type DragKind } from "./dragController";
import { applySolo } from "../engine/solo";
import { applyMarquee, boxOfPoints, marqueeLayers, marqueeMode, normBox, partsInBox, segTouchesBox, type MarqueeItem } from "../engine/marquee";
import { applyGroupGizmo, groupCentre, groupVal, lockedByGroup, unturn, upXf } from "../engine/groups";
import { applyShapeGizmo, lookOfPath, setShapeValAuto, shapeAt, shapeVal } from "../engine/vectorLayers";
import type { Animated, CharacterLayer, Ease, Project, RigLayer, ShapeLayer, SkBone } from "../engine/types";
import { fk, newBoneId, solveIK } from "../rig/skeleton";
import { flatten, mapPath, node, pointAt, tracePath, type VPath } from "../vector/geom";
import { newStroke, widthAt, type StrokeStyle } from "../vector/stroke";
import { mixColor, paintAt, widthsAt, type PaintKey } from "../vector/animate";
import { newFill, type FillStyle, type Paint } from "../vector/stroke";
import { torsoPath } from "../engine/charart";
import type { VecItem } from "../rig/svg";
import { useStore, type KitSel } from "./store";
import { DRAG as LIBDRAG } from "./Library";
import { activeAttach, propFrame } from "../engine/props";
import { faceMod, onFaceLoaded } from "../face/loader";
import { onModelsReady, setModelQuality } from "../engine/render";
import { drawPhysics } from "./physOverlay";
import { KIT_PLACE } from "../engine/kitPlace";
import { altClickTargets, compToFaceDelta, dragTargets, drawEditPoints, drawGrid3d, drawPartOutline, kitEntries, kitPartAt, partCenter, pickEditPoint, startPtDrag, type PtDrag } from "./kitCanvas";
import { flatB } from "../facekit/bez";
import {
  activeStrokeIndex, addNodeAt, appendPenNode, cornerWidgets, drawOverlay, hitShape, makeShapeLayer, moveNodes, pickNode, pickSegment,
  planePoint, screenPaths, setHandle, shapeFromDrag, shapeOf, SHAPE_TOOLS, toggleSmooth, widthHit, type NodeHit
} from "./vectorTools";

type Drag = {
  mode: string; x: number; y: number; cx: number; cy: number; id?: string;
  cam?: ReturnType<typeof cameraStateAt>; w0?: [number, number]; hit?: NodeHit; si?: number; wi?: number; z?: number;
};

// Editor view: shows the comp frame fitted into the panel, with zoom/pan and the editing tools.
export default function Viewport() {
  const wrap = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const hits = useRef<CharHit[]>([]);
  const view = useRef({ zoom: 1, panX: 0, panY: 0, fit: 1, ox: 0, oy: 0 });
  const pen = useRef<string | null>(null);        // shape layer being drawn with the pen
  const [size, setSize] = useState({ w: 800, h: 450 });
  const viewCam = useStore((s) => s.viewCam);
  const soloIds = useStore((s) => s.solo), rawProject = useStore((s) => s.project), project = useMemo(() => applySolo(viewProject(rawProject, viewCam), soloIds), [rawProject, viewCam, soloIds]);   // 14K: solo hides the rest here (not in the saved project)
  const time = useStore((s) => s.time);
  const selection = useStore((s) => s.selection);
  const cameraMode = useStore((s) => s.cameraMode);
  const tool = useStore((s) => s.tool);
  const multi = useStore((s) => s.multi);
  const nodeSel = useStore((s) => s.nodeSel);
  const activeItem = useStore((s) => s.activeItem);
  const rigEdit = useStore((s) => s.rigEdit);
  const pivotSel = useStore((s) => s.pivotSel);
  const rigPart = useStore((s) => s.rigPart);
  const selPart = useStore((s) => s.selPart);
  const shapeEdit = useStore((s) => s.shapeEdit);
  const kitEdit = useStore((s) => s.kitEdit);
  const kitSelPart = useStore((s) => s.kitSel);
  const selKind = useStore((s) => s.project.layers.find((l) => l.id === s.selection)?.kind);
  const grid3d = useStore((s) => s.grid3d);
  const kitHover = useRef<KitSel | null>(null);
  const kitHandles = useRef<{ kind: string; axis: string; p: [number, number] }[]>([]);
  const kitScope = useStore((s) => s.kitScope), kitMulti = useStore((s) => s.kitMulti);
  const onion = useStore((s) => s.onion);
  const gizmoMode = useStore((s) => s.gizmoMode), motionChain = useStore((s) => s.motionChain), gizmoSize = useStore((s) => s.gizmoSize), gizmoSpace = useStore((s) => s.gizmoSpace);
  const fine = useRef<{ d: unknown; cx: number; cy: number; ex: number; ey: number } | null>(null);   // Shift while dragging: a quarter of the speed
  const moveGiz = useRef<{ x: number; y: number; kind: "part" | "char"; part?: string; ang?: number; size?: number } | null>(null);
  const playing = useStore((s) => s.playing);
  const ghosts = useRef(new Map<string, HTMLCanvasElement>());
  const marquee = useRef<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const gizmo = useRef<Gizmo | null>(null);
  const boneGiz = useRef<{ kind: BoneGizmoKind; h: ReturnType<typeof boneHandles>; id: string; layer: string } | null>(null);   // 14H: the gizmo of the selected bone
  const giz3 = useRef<G3 | null>(null);
  const helperHits = useRef<HelperHit[]>([]);
  const [addAt, setAddAt] = useState<{ x: number; y: number } | null>(null);   // Shift+A: the Add menu at the mouse       // 12B: colliders / force fields on screen             // 12A: the gizmo of a selected 3D object
  const mouse = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const lastClient = useRef<{ x: number; y: number }>({ x: -1, y: -1 });
  const [tick, force] = useState(0);

  useEffect(() => {
    const ro = new ResizeObserver(() => {
      const r = wrap.current!.getBoundingClientRect();
      setSize({ w: Math.max(100, Math.floor(r.width)), h: Math.max(100, Math.floor(r.height)) });
    });
    ro.observe(wrap.current!);
    return () => ro.disconnect();
  }, []);

  // the mouse in comp px wherever it is (G / R / S start from it even if the canvas missed a move)
  useEffect(() => {
    const mv = (e: MouseEvent) => {
      const c = cv.current; if (!c) return;
      const r = c.getBoundingClientRect(), v = view.current, k = v.fit * v.zoom;
      mouse.current = { x: (e.clientX - r.left - v.ox) / k, y: (e.clientY - r.top - v.oy) / k };
    };
    window.addEventListener("mousemove", mv, true);
    return () => window.removeEventListener("mousemove", mv, true);
  }, []);
  // 14K item 6: a drag follows the mouse over ANY panel and past the window edge, and ends only on release (Blender behaviour); Esc cancels and
  // restores, Enter / a click confirms a G / R / S transform. The window gets the events while a drag runs (the canvas used to drop the object when the mouse left it).
  const dragFns = useRef({ onMove, finish, cancelModal });
  dragFns.current = { onMove, finish, cancelModal };
  useEffect(() => {
    const kind = (): DragKind | null => { const d = drag.current; return d ? (d.mode.startsWith("modal") ? "modal" : "button") : null; };
    const mv = (e: MouseEvent) => { const a = dragStep(kind(), { type: "move", buttons: e.buttons }); if (a === "update") dragFns.current.onMove(e as unknown as React.MouseEvent); else if (a === "finish") dragFns.current.finish(); };
    const up = () => { if (dragStep(kind(), { type: "up" }) === "finish") dragFns.current.finish(); };
    const blur = () => { if (dragStep(kind(), { type: "blur" }) === "finish") dragFns.current.finish(); };
    const key = (e: KeyboardEvent) => {
      const a = dragStep(kind(), { type: "key", key: e.key });
      if (a === "none") return;
      e.preventDefault(); e.stopImmediatePropagation();
      if (a === "cancel") dragFns.current.cancelModal(); else dragFns.current.finish();
    };
    window.addEventListener("mousemove", mv, true); window.addEventListener("mouseup", up, true); window.addEventListener("blur", blur); window.addEventListener("keydown", key, true);
    return () => { window.removeEventListener("mousemove", mv, true); window.removeEventListener("mouseup", up, true); window.removeEventListener("blur", blur); window.removeEventListener("keydown", key, true); };
  }, []);
  // Space held = left drag pans (Blender / Figma style); not while typing in a field
  const spaceDown = useRef(false);
  useEffect(() => {
    const typing = () => { const a = document.activeElement as HTMLElement | null; return !!a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || a.tagName === "SELECT" || a.isContentEditable); };
    const kd = (e: KeyboardEvent) => { if (e.code === "Space" && !typing()) spaceDown.current = true; };
    const ku = (e: KeyboardEvent) => { if (e.code === "Space") spaceDown.current = false; };
    const bl = () => { spaceDown.current = false; };
    window.addEventListener("keydown", kd, true); window.addEventListener("keyup", ku, true); window.addEventListener("blur", bl);
    return () => { window.removeEventListener("keydown", kd, true); window.removeEventListener("keyup", ku, true); window.removeEventListener("blur", bl); };
  }, []);
  // test hook for the real-pointer browser tests: comp px -> client px, and the bone gizmo's handles
  useEffect(() => {
    (window as unknown as { __toonerVp?: unknown }).__toonerVp = {
      client: (x: number, y: number) => { const r = cv.current!.getBoundingClientRect(), v = view.current, k = v.fit * v.zoom; return { x: r.left + v.ox + x * k, y: r.top + v.oy + y * k }; },
      boneGiz: () => boneGiz.current, hits: () => hits.current.map((h) => ({ id: h.id, kind: h.kind, shape: !!h.shape })), view: () => ({ ...view.current }), dragging: () => !!drag.current,
    };
  }, []);
  // finish the pen path on Enter / Esc / tool change
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Enter" || e.key === "Escape") pen.current = null; };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);
  useEffect(() => { if (tool !== "pen") pen.current = null; }, [tool]);

  // Blender-style keys on a selected body part: R rotate, G grab, X/Y/Z pick the
  // ring (bend / open / twist), Esc cancels, click or Enter confirms
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const st = useStore.getState();
      const tag = (document.activeElement as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
      if (e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === "a" && !st.kitSel && !st.rigEdit) {
        const r = wrap.current?.getBoundingClientRect(), m = lastClient.current;
        if (r && m.x >= r.left && m.x <= r.right && m.y >= r.top && m.y <= r.bottom) { e.preventDefault(); e.stopImmediatePropagation(); setAddAt({ x: m.x - r.left, y: m.y - r.top }); return; }
      }
      // face kit part: G move, R rotate, S scale (X / Y lock the move), Enter / click confirm, Esc cancel
      if (st.kitSel && !st.kitEdit && !e.ctrlKey && !e.metaKey) {
        const key = e.key.toLowerCase(), d = drag.current, kmodal = d && d.mode.startsWith("modalKit");
        if (kmodal && e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); cancelModal(); return; }
        if (kmodal && e.key === "Enter") { e.preventDefault(); e.stopImmediatePropagation(); finish(); return; }
        if (kmodal && (d!.mode === "modalKitG" || d!.mode === "modalKitS") && (key === "x" || key === "y")) { e.preventDefault(); e.stopImmediatePropagation(); const K = d as Drag & { axis?: string }; K.axis = K.axis === key ? "" : key; return; }
        if (key === "g" || key === "r" || key === "s") { e.preventDefault(); e.stopImmediatePropagation(); if (kmodal) cancelModal(); startKitModal(key.toUpperCase() as "G" | "R" | "S"); return; }
      }
      // I: a keyframe on every camera channel at the playhead (when nothing but the camera is selected)
      if ((e.key === "i" || e.key === "I") && !e.ctrlKey && !e.metaKey && !e.altKey && (!st.selection || st.selection === "__camera")) { e.preventDefault(); e.stopImmediatePropagation(); st.keyAllCamera(); return; }
      // stacking order: Ctrl+] forward, Ctrl+[ backward, Ctrl+Shift+] to the front, Ctrl+Shift+[ to the back (like Illustrator / Figma)
      if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === "]" || e.key === "[" || e.key === "}" || e.key === "{") && st.selection) {
        e.preventDefault(); e.stopImmediatePropagation();
        st.arrangeLayer(st.selection, e.key === "}" ? "front" : e.key === "{" ? "back" : e.key === "]" ? "forward" : "backward"); return;
      }
      // Blender's numpad views: 1 front, 3 right, 7 top (Ctrl = the opposite side), 0 = through the camera
      if (/^Numpad[0137]$/.test(e.code) && !e.altKey && !e.metaKey) {
        e.preventDefault(); e.stopImmediatePropagation();
        const n = e.code.slice(6), opp = e.ctrlKey;
        st.setViewPreset(n === "0" ? "camera" : n === "1" ? (opp ? "back" : "front") : n === "3" ? (opp ? "left" : "right") : (opp ? "bottom" : "top")); return;
      }
      // gizmo: [ / ] smaller / bigger, Q local / world (like 3ds Max's reference coordinate system)
      if (!e.ctrlKey && !e.metaKey && (e.key === "[" || e.key === "]")) { e.preventDefault(); st.setGizmoSize(st.gizmoSize + (e.key === "]" ? 0.25 : -0.25)); return; }
      if (!e.ctrlKey && !e.metaKey && e.key.toLowerCase() === "q" && !st.kitSel) { e.preventDefault(); st.setGizmoSpace(st.gizmoSpace === "local" ? "world" : "local"); return; }
      // a 3D object: G / R / S = move / rotate / scale gizmo
      if (st.tool === "select" && !e.ctrlKey && !e.metaKey && !e.altKey && (e.key === "g" || e.key === "r" || e.key === "s")) {
        const O = st.project.layers.find((l) => l.id === st.selection);
        if (st.selection === "__camera" && (e.key === "g" || e.key === "r")) { e.preventDefault(); e.stopImmediatePropagation(); st.setGizmoMode(e.key === "g" ? "move" : "rotate"); force((n) => n + 1); return; }
        if (O && (O.kind === "prop" || (O.kind === "shape" && !O.guide))) { e.preventDefault(); e.stopImmediatePropagation(); st.setGizmoMode(e.key === "g" ? "move" : e.key === "r" ? "rotate" : "scale"); force((n) => n + 1); return; }
      }
      // 14O: Blender modal keys on a selected bone: R rotate, G grab, S scale, then X / Y / Z picks the axis; mouse drives it, click / Enter confirms, Esc / right click cancels
      if (st.selPart?.startsWith("bone:") && st.tool === "select" && !st.rigEdit && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const BL = st.project.layers.find((l) => l.id === st.selection), k2 = e.key.toLowerCase(), dm = drag.current as (Drag & { axis?: Axis3 | null; op?: string }) | null;
        if (BL && BL.kind === "rig" && BL.skeleton?.bones.length) {
          if (dm && dm.mode === "modalB" && (k2 === "x" || k2 === "y" || k2 === "z")) {
            e.preventDefault(); e.stopImmediatePropagation(); dm.axis = k2 as Axis3;
            if (dragBase.current) useStore.setState({ project: dragBase.current });     // the earlier axis goes back to its start value
            force((n) => n + 1); return;
          }
          if (k2 === "r" || k2 === "g" || k2 === "s") {
            e.preventDefault(); e.stopImmediatePropagation();
            if (drag.current && drag.current.mode.startsWith("modal")) cancelModal();
            begin({ mode: "modalB", x: 0, y: 0, cx: 0, cy: 0, id: BL.id });
            Object.assign(drag.current!, { part: st.selPart, op: k2.toUpperCase(), axis: null, bfrom: { ...mouse.current } });
            st.setGizmoMode(k2 === "g" ? "move" : k2 === "r" ? "rotate" : "scale"); useStore.setState({ gizmoAuto: false });
            force((n) => n + 1); return;
          }
        }
      }
      // 14H: a selected bone: G / R / S switch its gizmo (move arrows / rotate ring / length handle)
      if (st.selPart?.startsWith("bone:") && st.tool === "select" && !st.rigEdit && !e.ctrlKey && !e.metaKey && !e.altKey && (e.key === "g" || e.key === "r" || e.key === "s")) {
        e.preventDefault(); e.stopImmediatePropagation(); st.setGizmoMode(e.key === "g" ? "move" : e.key === "r" ? "rotate" : "scale"); useStore.setState({ gizmoAuto: false }); force((n) => n + 1); return;
      }
      // a character without a part: G / R pick which gizmo shows (move arrows / rotate rings)
      if (!st.selPart && st.tool === "select" && !st.rigEdit && !e.ctrlKey && !e.metaKey && (e.key === "g" || e.key === "r")) {
        const C = st.project.layers.find((l) => l.id === st.selection);
        if (C && (C.kind === "character" || C.kind === "rig")) { e.preventDefault(); e.stopImmediatePropagation(); st.setGizmoMode(e.key === "g" ? "move" : "rotate"); force((n) => n + 1); return; }
      }
      if (!st.selPart || st.tool !== "select" || st.rigEdit || e.ctrlKey || e.metaKey) return;
      const L = st.project.layers.find((l) => l.id === st.selection) as Animated | undefined;
      if (!L || (L.kind !== "character" && L.kind !== "rig")) return;
      const key = e.key.toLowerCase(), d = drag.current;
      const modal = d && d.mode.startsWith("modal");
      if (modal && (e.key === "Escape")) { e.preventDefault(); e.stopImmediatePropagation(); cancelModal(); return; }
      if (modal && e.key === "Enter") { e.preventDefault(); e.stopImmediatePropagation(); finish(); return; }
      const g = gizmo.current;
      if (key === "r" && !modal) st.setGizmoMode("rotate");
      if (key === "g" && !modal) st.setGizmoMode("move");
      if (key === "r" || (modal && "xyz".includes(key) && key.length === 1)) {
        const g2 = g && g.rings.length ? g : partGizmo(L, st.project, st.time, makeProjector(cameraStateAt(st.project.camera, st.time), st.project.width, st.project.height), st.selPart, st.gizmoSize, st.gizmoSpace);
        if (g2) gizmo.current = g2;
        if (!g2 || !g2.rings.length) return;
        e.preventDefault(); e.stopImmediatePropagation();
        const want = key === "r" ? "X" : key.toUpperCase();
        const ring = g2.rings.find((r) => r.key === want) || g2.rings[0];
        if (modal) cancelModal();
        startRing(L, g2, ring.track, "modalR", mouse.current);
        return;
      }
      if (key === "g") {
        e.preventDefault(); e.stopImmediatePropagation();
        if (modal) cancelModal();
        begin({ mode: "modalG", x: 0, y: 0, cx: 0, cy: 0, id: L.id });
        (drag.current as Drag & { part?: string }).part = st.selPart;
        force((n) => n + 1);
      }
    };
    window.addEventListener("keydown", k, true);
    return () => window.removeEventListener("keydown", k, true);
  });

  // redraw
  useEffect(() => {
    const c = cv.current!, dpr = window.devicePixelRatio || 1;
    if (c.width !== Math.round(size.w * dpr) || c.height !== Math.round(size.h * dpr)) { c.width = Math.round(size.w * dpr); c.height = Math.round(size.h * dpr); }   // resizing reallocates: only when needed
    const ctx = c.getContext("2d")!;
    const v = view.current;
    v.fit = Math.min((size.w - 40) / project.width, (size.h - 40) / project.height);
    const sc = v.fit * v.zoom;
    v.ox = (size.w - project.width * sc) / 2 + v.panX;
    v.oy = (size.h - project.height * sc) / 2 + v.panY;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#1b1d22"; ctx.fillRect(0, 0, size.w, size.h);
    ctx.setTransform(dpr * sc, 0, 0, dpr * sc, dpr * v.ox, dpr * v.oy);
    if (!project.background) {
      ctx.fillStyle = checker(ctx); ctx.fillRect(0, 0, project.width, project.height);
    }
    // onion skin: the selected layer (and what sits on it) a few frames before (red) and
    // after (green), behind the current frame like Animate (or on top, as chosen)
    const opts = { selection, guides: true, transparent: !project.background, rigEdit, shapeEdit: useStore.getState().shapeEdit };
    const keep = onion.on && !playing && selection ? new Set([selection, ...project.layers.filter((l) => (l as { attach?: { layer: string } | null }).attach?.layer === selection).map((l) => l.id)]) : null;
    const layer = (key: string) => {
      let g = ghosts.current.get(key);
      if (!g) { g = document.createElement("canvas"); ghosts.current.set(key, g); }
      if (g.width !== c.width || g.height !== c.height) { g.width = c.width; g.height = c.height; }
      const gx = g.getContext("2d")!;
      gx.setTransform(1, 0, 0, 1, 0, 0); gx.clearRect(0, 0, g.width, g.height);
      gx.setTransform(dpr * sc, 0, 0, dpr * sc, dpr * v.ox, dpr * v.oy);
      return { g, gx };
    };
    const blit = (g: HTMLCanvasElement, a = 1) => { ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = a; ctx.drawImage(g, 0, 0); ctx.restore(); };
    setModelQuality(playing || drag.current ? 0.5 : 1);
    if (!keep) {
      ctx.save();
      const t0 = performance.now();
      hits.current = renderFrame(ctx, project, time, { ...opts, gpu: (window as unknown as { __toonerGpu?: boolean }).__toonerGpu });                 // not clipped: what is outside the frame shows under a veil
      (window as unknown as { __toonerFrameMs?: number }).__toonerFrameMs = performance.now() - t0;
      ctx.restore();
    } else {
      const solo = { ...project, background: "", layers: project.layers.map((l) => (keep.has(l.id) ? l : { ...l, visible: false })) } as Project;
      // face ghosts leave out the head shape so the features' motion shows
      const ghostP = { ...solo, layers: solo.layers.map((l) => (l.kind === "facekit" ? { ...l, parts: l.parts.filter((q) => q.kind !== "head") } : l)) } as Project;
      const selL = project.layers.find((l) => l.id === selection);
      const onTop = onion.top ?? (!!selL && (selL.kind === "face" || selL.kind === "facerig" || selL.kind === "facekit"));
      const rest = { ...project, layers: project.layers.map((l) => (keep.has(l.id) ? { ...l, visible: false } : l)) } as Project;
      const ghostList: { g: HTMLCanvasElement; a: number }[] = [];
      const ks: number[] = [];
      for (let i = onion.before; i >= 1; i--) ks.push(-i);
      for (let i = 1; i <= onion.after; i++) ks.push(i);
      for (const k of ks) {
        const tt = time + (k * onion.step) / project.fps;
        if (tt < 0) continue;
        const { g, gx } = layer("g" + k);
        gx.save(); gx.beginPath(); gx.rect(0, 0, project.width, project.height); gx.clip();
        renderFrame(gx, ghostP, tt, { transparent: true, noCaptions: true, noTransition: true });
        gx.restore();
        gx.setTransform(1, 0, 0, 1, 0, 0); gx.globalCompositeOperation = "source-atop";
        gx.fillStyle = k < 0 ? "rgba(255,60,80,0.6)" : "rgba(40,210,110,0.6)"; gx.fillRect(0, 0, g.width, g.height);
        gx.globalCompositeOperation = "source-over";
        const far = (Math.abs(k) - 1) / Math.max(1, k < 0 ? onion.before : onion.after);
        ghostList.push({ g, a: Math.max(0.05, Math.min(1, onion.opacity * (1 - far * 0.6))) });
      }
      ctx.save();
      const ha = renderFrame(ctx, rest, time, opts);
      ctx.restore();
      const { g: cur, gx: cx } = layer("cur");
      cx.save(); cx.beginPath(); cx.rect(0, 0, project.width, project.height); cx.clip();
      const hb = renderFrame(cx, solo, time, { ...opts, transparent: true, noCaptions: true });
      cx.restore();
      if (onTop) { blit(cur); for (const q of ghostList) blit(q.g, q.a); }
      else { for (const q of ghostList) blit(q.g, q.a); blit(cur); }
      hits.current = [...ha, ...hb];
    }
    (window as unknown as { __toonerHits?: CharHit[] }).__toonerHits = hits.current;     // read by the e2e tests
    (window as unknown as { __toonerView?: { ox: number; oy: number; sc: number } }).__toonerView = { ox: v.ox, oy: v.oy, sc };
    (window as unknown as { __toonerLow?: unknown }).__toonerLow = (id: string, t: number) => { const P = useStore.getState().project, L = P.layers.find((l) => l.id === id); if (!L || (L.kind !== "character" && L.kind !== "rig")) return null; let lo = -Infinity; for (const n of ["hip", "neckTop", "headC", "handR", "handL", "kneeR", "kneeL", "ankleR", "ankleL", "elbowR", "elbowL"]) { const q = jointWorld(L, P, t, [n]); if (q) lo = Math.max(lo, q[1]); } return lo; };   // (e2e: the lowest point of the body)
    (window as unknown as { __toonerPlace?: unknown }).__toonerPlace = (id: string, t: number) => { const P = useStore.getState().project, L = P.layers.find((l) => l.id === id); return L && (L.kind === "character" || L.kind === "rig") ? placementOf(L, P, t) : null; };
    // outside the frame: still visible, under a light gray veil (only the frame is exported)
    if (viewCam) {
      // where the shot camera is, seen from the free view: a camera mark, its line of sight and its target
      const real = useStore.getState().project, rc = camStateAt(real.camera, time), rp = makeProjector(rc, real.width, real.height), fp = makeProjector(viewCam, project.width, project.height);
      const a = fp.project(rp.pos), b = fp.project([rc.tx, rc.ty, rc.tz]);
      ctx.save(); ctx.lineWidth = 3 / sc; ctx.strokeStyle = "#ff8a3d"; ctx.fillStyle = "#ff8a3d";
      if (a && b) { ctx.setLineDash([12 / sc, 8 / sc]); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); ctx.setLineDash([]); }
      if (a) { const r = 18 / sc; ctx.fillRect(a.x - r, a.y - r * 0.7, r * 2, r * 1.4); ctx.beginPath(); ctx.moveTo(a.x + r, a.y); ctx.lineTo(a.x + r * 1.9, a.y - r * 0.7); ctx.lineTo(a.x + r * 1.9, a.y + r * 0.7); ctx.closePath(); ctx.fill(); }
      if (b) { ctx.beginPath(); ctx.arc(b.x, b.y, 8 / sc, 0, Math.PI * 2); ctx.stroke(); }
      ctx.restore();
    }
    if (!viewCam) { const W = project.width, H = project.height, B = 1e5; ctx.save(); ctx.fillStyle = "rgba(196,198,204,0.62)"; ctx.fillRect(-B, -B, 2 * B, B); ctx.fillRect(-B, H, 2 * B, B); ctx.fillRect(-B, 0, B, H); ctx.fillRect(W, 0, B, H); ctx.restore(); }
    drawOverlay(ctx, project, time, tool, selection, multi, nodeSel, activeItem, sc);
    drawPhysics(ctx, project, time, selection, sc);
    if (cameraMode || grid3d) drawGrid3d(ctx, project, time, sc);
    // face kit: hover / selected part, points being edited
    const hv = kitHover.current, KS = useStore.getState();
    if (KS.kitScope && !kitEdit) drawPartOutline(ctx, project, time, KS.kitScope, sc, false, true);
    if (hv && !kitEdit && !(kitSelPart && kitSelPart.layer === hv.layer && kitSelPart.part === hv.part && (kitSelPart.role || "") === ((hv as KitSel).role || ""))) drawPartOutline(ctx, project, time, hv, sc, false);
    if (!kitSelPart || kitEdit) kitHandles.current = [];
    if (kitSelPart && !kitEdit) {
      for (const m of KS.kitMulti) drawPartOutline(ctx, project, time, m, sc, true);
      const o = drawPartOutline(ctx, project, time, kitSelPart, sc, true);
      kitHandles.current = o ? o.handles : [];
      if (o) { ctx.save(); for (const h of o.handles) { ctx.fillStyle = "#fff"; ctx.strokeStyle = "#e0a800"; ctx.lineWidth = 1.5 / sc; ctx.beginPath(); if (h.kind === "r") ctx.arc(h.p[0], h.p[1], 5 / sc, 0, Math.PI * 2); else ctx.rect(h.p[0] - 4 / sc, h.p[1] - 4 / sc, 8 / sc, 8 / sc); ctx.fill(); ctx.stroke(); } ctx.restore(); }
      // a small name tag next to the selection (the keys are in the hint bar)
      if (o) { const label = o.name + (KS.kitMulti.length ? "  +" + KS.kitMulti.length : ""); ctx.save(); ctx.font = `600 ${11 / sc}px sans-serif`; const w = ctx.measureText(label).width + 10 / sc; ctx.fillStyle = "rgba(20,22,26,0.85)"; ctx.fillRect(o.top[0] - w / 2, o.top[1] - 24 / sc, w, 16 / sc); ctx.fillStyle = "#ffd34d"; ctx.textAlign = "center"; ctx.fillText(label, o.top[0], o.top[1] - 12 / sc); ctx.restore(); }
    }
    (window as unknown as { __toonerKitParts?: unknown }).__toonerKitParts = project.layers.filter((l) => l.kind === "facekit").flatMap((l) => l.kind === "facekit" ? l.parts.map((q) => ({ layer: l.id, part: q.id, c: partCenter(project, time, { layer: l.id, part: q.id }) })) : []);   // read by the e2e tests
    if (kitEdit) drawEditPoints(ctx, kitEntries(project, time, kitEdit), sc, ptSel.current);
    if (rigEdit) {
      const RL = project.layers.find((l) => l.id === rigEdit) as RigLayer | undefined;
      const m = RL && restAffine(RL, placementOf(RL, project, time), makeProjector(cameraStateAt(project.camera, time), project.width, project.height));
      if (RL && m && rigPart && tool === "direct") drawRigNodes(ctx, rigPartPaths(RL, rigPart).map((q) => mapPath(q, (x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]])), nodeSel, sc);
      else {
        if (RL && m && rigPart) {
          const sp = rigPartPaths(RL, rigPart).map((q) => mapPath(q, (x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]));
          ctx.save(); ctx.strokeStyle = "#ffd34d"; ctx.lineWidth = 2 / sc; ctx.setLineDash([5 / sc, 4 / sc]); ctx.beginPath(); for (const q of sp) tracePath(ctx, q); ctx.stroke(); ctx.restore();
        }
        if (RL?.skeleton?.bones.length) drawSkeleton(ctx, hits.current.find((h) => h.id === rigEdit), RL.skeleton.bones, sc, selPart, pivotSel, true);
        else drawRigOverlay(ctx, hits.current.find((h) => h.id === rigEdit), sc, pivotSel);
      }
    }
    drawMarquee(ctx, marquee.current, sc);
    const selLayer = project.layers.find((l) => l.id === selection);
    if (selLayer && selLayer.kind === "rig" && selLayer.skeleton?.bones.length && !rigEdit) drawSkeleton(ctx, hits.current.find((h) => h.id === selection), selLayer.skeleton.bones, sc, selPart, [], false);
    moveGiz.current = null;
    giz3.current = null;
    // colliders and force fields (12B): wireframes, clickable
    helperHits.current = project.layers.some((l) => l.kind === "prop" && l.helper) ? drawHelpers(ctx, project, time, makeProjector(cameraStateAt(project.camera, time), project.width, project.height), sc, selection) : [];
    if (selLayer && selLayer.kind === "prop" && tool === "select" && !playing) {      // every object (3D model, cut-out piece, picture, effect) gets the move / rotate / scale gizmo
      const camP = makeProjector(cameraStateAt(project.camera, time), project.width, project.height), Wp = propWorld(project, selLayer, time, camP);
      // its outline: the box around it, through the camera
      const K = selLayer.model ? modelCornersOf(selLayer.id) : null, Pc = K ? K.map((q) => camP.project(q)) : [];
      if (K && Pc.every(Boolean)) {
        ctx.save(); ctx.strokeStyle = "#4fc3ff"; ctx.lineWidth = 1.5 / sc; ctx.setLineDash([6 / sc, 4 / sc]);
        ctx.beginPath();
        for (const [a, b] of [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]]) { ctx.moveTo(Pc[a]!.x, Pc[a]!.y); ctx.lineTo(Pc[b]!.x, Pc[b]!.y); }
        ctx.stroke(); ctx.restore();
      }
      if (!selLayer.model && !selLayer.helper && !selLayer.fx) {                 // a flat object: its outline, so you can see what is selected
        const fr = propFrame(project, selLayer, time, camP);
        if (fr) {
          const hw = selLayer.w / 2, hh = selLayer.h / 2, cn = ([[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]] as [number, number][]).map(([u, v]) => [fr.o.x + fr.ax[0] * u + fr.ay[0] * v, fr.o.y + fr.ax[1] * u + fr.ay[1] * v]);
          ctx.save(); ctx.strokeStyle = "#4fc3ff"; ctx.lineWidth = 1.5 / sc; ctx.setLineDash([6 / sc, 4 / sc]); ctx.beginPath(); cn.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.stroke(); ctx.restore();
        }
      }
      const G3 = Wp ? gizmo3d(camP, Wp.pos, gizmoMode, (78 * gizmoSize) / sc) : null;
      if (G3) { giz3.current = G3; (window as unknown as { __toonerGiz3?: G3 }).__toonerGiz3 = G3; drawGizmo3d(ctx, G3, sc, (drag.current as Drag & { axis3?: G3Axis } | null)?.axis3 || null); }
    }
    if (selLayer && selLayer.kind === "shape" && !selLayer.guide && tool === "select" && !playing) {      // 14F: a vector layer gets the same move / rotate / scale gizmo
      const camP = makeProjector(cameraStateAt(project.camera, time), project.width, project.height), E = shapeAt(selLayer, project, time);
      const G3 = gizmo3d(camP, [E.x, E.y, E.z], gizmoMode, (78 * gizmoSize) / sc);
      if (G3) { giz3.current = G3; (window as unknown as { __toonerGiz3?: G3 }).__toonerGiz3 = G3; drawGizmo3d(ctx, G3, sc, (drag.current as Drag & { axis3?: G3Axis } | null)?.axis3 || null); }
    }
    if (selLayer && selLayer.kind === "group" && tool === "select" && !playing) {      // 14K: a group's gizmo sits at its pivot (as moved)
      const camP = makeProjector(cameraStateAt(project.camera, time), project.width, project.height), gc = groupCentre(project, selLayer, time);
      const G3 = gizmo3d(camP, [gc[0], gc[1], 0], gizmoMode, (78 * gizmoSize) / sc);
      if (G3) { giz3.current = G3; (window as unknown as { __toonerGiz3?: G3 }).__toonerGiz3 = G3; drawGizmo3d(ctx, G3, sc, (drag.current as Drag & { axis3?: G3Axis } | null)?.axis3 || null); }
    }
    // the shot camera as an object: select it in the Outliner (then "Edit the camera in the scene"): a move / turn gizmo at the camera, seen from the free view
    if (viewCam && selection === "__camera" && tool === "select" && !playing) {
      const real = useStore.getState().project, rc = camStateAt(real.camera, time), rp = makeProjector(rc, real.width, real.height), fp = makeProjector(viewCam, project.width, project.height);
      const Gc = gizmo3d(fp, rp.pos, gizmoMode === "rotate" ? "rotate" : "move", (78 * gizmoSize) / sc);
      if (Gc) { giz3.current = Gc; (window as unknown as { __toonerGiz3?: G3 }).__toonerGiz3 = Gc; drawGizmo3d(ctx, Gc, sc, (drag.current as Drag & { axis3?: G3Axis } | null)?.axis3 || null); }
    }
    const isBody = !!selLayer && (selLayer.kind === "character" || selLayer.kind === "rig") && !rigEdit;
    if (isBody && motionChain && !playing) {
      // the motion chain: where the part (or hands, feet, head) goes over the frames around the playhead
      const camP = makeProjector(cameraStateAt(project.camera, time), project.width, project.height), part = selPart && !selPart.startsWith("bone:") ? selPart : null;
      drawChain(ctx, chainPaths(selLayer as Animated, project, time, camP, part), sc);
      const def = part ? PART[part] : null;
      if (def && def.seg[0] !== def.seg[1]) {
        const [ja, jb] = selLayer!.kind === "rig" ? def.rseg : def.seg;
        const ang = (tt: number) => { const w = worldSkeleton(selLayer as Animated, project, tt), a = w.j[ja] && camP.project(w.j[ja]), b = w.j[jb] && camP.project(w.j[jb]); return a && b ? { a, d: Math.atan2(b.y - a.y, b.x - a.x) } : null; };
        const A0 = ang(time), A1 = ang(time + 2 / project.fps);
        if (A0 && A1) drawTurnArrow(ctx, A0.a.x, A0.a.y, ((((A1.d - A0.d) * 180) / Math.PI + 540) % 360) - 180, 24 / sc, sc);
      }
    }
    boneGiz.current = null;
    if (selPart && selPart.startsWith("bone:") && isBody && tool === "select" && !playing && selLayer!.kind === "rig") {
      // 14H: a bone of the custom skeleton: rotate ring (FK), move arrows (root / IK tip), scale handle (length)
      const bn = (selLayer as RigLayer).skeleton?.bones.find((q) => q.id === selPart.slice(5)), hh = hits.current.find((q) => q.id === selection);
      const A = bn && hh?.joints["h:" + bn.id], B = bn && hh?.joints["t:" + bn.id];
      if (bn && A && B) {
        const kind = boneGizmoKind(bn, gizmoMode, useStore.getState().gizmoAuto), H = boneHandles(A, B, sc, gizmoSize);
        boneGiz.current = { kind, h: H, id: bn.id, layer: selection! };
        const dr = drag.current as (Drag & { axis?: Axis3 | null }) | null;
        drawBoneGizmo(ctx, kind, H, sc, dr && (dr.mode === "bgiz" || dr.mode === "modalB") ? true : false, dr && (dr.mode === "bgiz" || dr.mode === "modalB") ? dr.axis || (dr.mode === "modalB" ? "z" : null) : null, gizmoSize);
      }
    }
    if (selPart && !selPart.startsWith("bone:") && isBody) {
      drawPartHighlight(ctx, hits.current.find((h) => h.id === selection), selPart, selLayer!.kind === "rig", (selLayer!.pins || []), sc);
      if (tool === "select") {
        if (gizmoMode === "move") {
          // G: move arrows at the part's end (hand / foot reach, hips, or the end it aims)
          gizmo.current = null;
          const def = PART[selPart], h = hits.current.find((q) => q.id === selection);
          const jn = def ? (def.ik ? (selLayer!.kind === "rig" ? def.rseg[0] : def.seg[0]) : (selLayer!.kind === "rig" ? def.rseg[1] : def.seg[1])) : "";
          const J = h?.joints[jn];
          // local: arrows along the bone (and across it); world: screen right / up
          const jb = def ? (selLayer!.kind === "rig" ? def.rseg : def.seg) : null, A0 = jb && h?.joints[jb[0]], B0 = jb && h?.joints[jb[1]];
          const ang = gizmoSpace === "local" && A0 && B0 ? Math.atan2(B0.y - A0.y, B0.x - A0.x) : 0;
          if (J) { moveGiz.current = { x: J.x, y: J.y, kind: "part", part: selPart, ang, size: gizmoSize }; drawMoveGizmo(ctx, J.x, J.y, sc, "XY", gizmoSize, ang); }
        } else {
          const g = partGizmo(selLayer as Animated, project, time, makeProjector(cameraStateAt(project.camera, time), project.width, project.height), selPart, gizmoSize, gizmoSpace);
          gizmo.current = g;
          if (g) drawGizmo(ctx, g, sc, drag.current && (drag.current as Drag & { track?: string }).track || null, gizmoSize);
        }
      }
    } else {
      gizmo.current = null;
      if (isBody && (!selPart || selPart.startsWith("bone:")) && tool === "select" && !playing && !boneGiz.current && (gizmoMode === "move" || (selLayer!.kind === "rig" && !selPart))) {
        const hq = hits.current.find((q) => q.id === selection), G = hq?.ground || (selLayer!.kind === "rig" ? hq?.joints.hip : null);
        if (G) { moveGiz.current = { x: G.x, y: G.y, kind: "char", ang: 0, size: gizmoSize }; drawMoveGizmo(ctx, G.x, G.y, sc, "XZ", gizmoSize, 0); }
      }
    }
    ctx.strokeStyle = "#555"; ctx.lineWidth = 1 / sc; ctx.strokeRect(0, 0, project.width, project.height);
  }, [project, time, selection, size, cameraMode, tool, multi, nodeSel, activeItem, rigEdit, pivotSel, rigPart, selPart, shapeEdit, tick, kitEdit, onion, playing, kitSelPart, grid3d, kitScope, kitMulti, gizmoMode, motionChain, gizmoSize, gizmoSpace]);

  // face kit point editing: the selected point (layer role + flat index)
  const ptSel = useRef<{ role: string; at: number } | null>(null);
  // face kit part transforms are keyed at the playhead
  function keyKit(L: { tracks: Record<string, { t: number; v: number; ease?: Ease }[]>; trackAnim?: Record<string, boolean> }, k: string, t: number, v: number) {
    if (!L.trackAnim?.[k]) { L.trackAnim = { ...(L.trackAnim || {}), [k]: true }; L.tracks[k] = (L.tracks[k] || []).length > 1 ? L.tracks[k] : []; }
    L.tracks[k] = setKey(L.tracks[k] || [], t, v, "smooth");
  }
  // what G / R / S / a drag move: the selected part(s) or layer(s), each with its key prefix
  type KitTarget = { pre: string; c: [number, number]; v0: { x: number; y: number; rot: number; scale: number; sx: number; sy: number } };
  function kitTargets(P: Project, t: number, sels: KitSel[]): KitTarget[] {
    const out: KitTarget[] = [];
    for (const sel of sels) {
      const L = P.layers.find((l) => l.id === sel.layer);
      if (!L || L.kind !== "facekit") continue;
      const ly = sel.role ? L.parts.find((q) => q.id === sel.part)?.layers.find((q) => q.role === sel.role) : undefined;
      const pre = "fk." + sel.part + "." + (ly ? ly.id + "." : ""), c = partCenter(P, t, sel);
      if (!c) continue;
      const tv = (k: string) => trackAt(L as never, pre + k, t);
      out.push({ pre, c, v0: { x: tv("x"), y: tv("y"), rot: tv("rot"), scale: tv("scale"), sx: tv("sx"), sy: tv("sy") } });
    }
    return out;
  }
  function startKitModal(mode: "G" | "R" | "S") {
    const st = useStore.getState(), sel = st.kitSel;
    if (!sel) return;
    const T = kitTargets(st.project, st.time, [sel, ...st.kitMulti]);
    if (!T.length) return;
    const m = mouse.current;
    begin({ mode: "modalKit" + mode, x: m.x, y: m.y, cx: 0, cy: 0, id: sel.layer });
    Object.assign(drag.current!, { T, axis: "" });
    force((n) => n + 1);
  }
  // write new base positions for some points of a layer as a path keyframe (tied to the pose showing)
  function writePts(P: Project, layerId: string, partId: string, role: string, pose: string, t: number, b0: number[], targets: Record<number, [number, number]>) {
    const FM = faceMod();
    const L = P.layers.find((l) => l.id === layerId);
    const ly = L && L.kind === "facekit" ? L.parts.find((x) => x.id === partId)?.layers.find((x) => x.role === role) : null;
    if (!FM || !ly) return;
    const off = FM.pathOffsetAt(ly, t, b0.length, pose);
    for (const [k, v] of Object.entries(targets)) { const i = Number(k); off[i] += v[0] - b0[i]; off[i + 1] += v[1] - b0[i + 1]; }
    FM.setPathKey(ly, t, off, pose);
  }

  useEffect(() => onFaceLoaded(() => force((n) => n + 1)), []);
  useEffect(() => onModelsReady(() => force((n) => n + 1)), []);
  useEffect(() => {
    const pending = project.layers.filter((l) => l.kind === "image" && !getImage(l.src));
    if (pending.length) { const id = setTimeout(() => force((n) => n + 1), 150); return () => clearTimeout(id); }
  });

  const sc = () => view.current.fit * view.current.zoom;
  function toComp(e: React.MouseEvent | React.WheelEvent) {
    const r = cv.current!.getBoundingClientRect(), v = view.current;
    return { x: (e.clientX - r.left - v.ox) / sc(), y: (e.clientY - r.top - v.oy) / sc() };
  }
  // 14K: comp-space bounds of every pickable object (vector layers, rigs / characters, flat pictures / effects, 3D objects, colliders / fields)
  function marqueeItems(P: Project, t: number): MarqueeItem[] {
    const out: MarqueeItem[] = [], camP = makeProjector(cameraStateAt(P.camera, t), P.width, P.height);
    for (const h of hits.current) {
      let b: [number, number, number, number] | null = null;
      if (h.kind === "shape" && h.shape) b = boxOfPoints(h.shape.flatMap((q) => q.nodes.map((n) => ({ x: n.x, y: n.y }))));
      else if (h.kind === "rig" && h.box) b = h.box;
      else if (h.kind !== "image") b = boxOfPoints([...Object.values(h.joints), h.head, ...(h.ground ? [h.ground] : [])].filter(Boolean));
      if (b) out.push({ id: h.id, box: b });
    }
    for (const l of P.layers) {
      if (l.kind !== "prop" || !l.visible || out.some((q) => q.id === l.id)) continue;
      if (l.helper) { const H = helperHits.current.find((q) => q.id === l.id); if (H) out.push({ id: l.id, box: [H.x0, H.y0, H.x1, H.y1] }); continue; }
      if (l.model) { const K = modelCornersOf(l.id), b = K && boxOfPoints(K.map((q) => camP.project(q)).filter((q): q is NonNullable<typeof q> => !!q)); if (b) out.push({ id: l.id, box: b }); continue; }
      const fr = propFrame(P, l, t, camP);
      if (fr) { const hw = l.w / 2, hh = l.h / 2, b = boxOfPoints(([[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]] as [number, number][]).map(([u, v]) => ({ x: fr.o.x + fr.ax[0] * u + fr.ay[0] * v, y: fr.o.y + fr.ax[1] * u + fr.ay[1] * v }))); if (b) out.push({ id: l.id, box: b }); }
    }
    return out;
  }
  const HLbleed = (P: Project, id: string) => { const l = P.layers.find((q) => q.id === id); return !!(l && l.kind === "shape" && l.bleed && Object.keys(l.bleed).length); };
  // topmost layer under the point (shapes by outline/fill, characters by joints)
  function pick(x: number, y: number): string | null {
    const tol = 8 / sc();
    const PJ = useStore.getState().project;
    for (let i = hits.current.length - 1; i >= 0; i--) {
      const h = hits.current[i];
      { const HL = PJ.layers.find((q) => q.id === h.id); if (HL && lockedByGroup(PJ, HL)) continue; }   // 14K: locked layers / groups cannot be picked
      if (h.kind === "shape" && h.shape) {
        // 14M: a backdrop's overscan (the bleed grown past the frame) is not clickable outside the frame, so a drag that starts in the grey margin is a box-select, not a move of the sky
        if (HLbleed(PJ, h.id) && (x < 0 || y < 0 || x > PJ.width || y > PJ.height)) continue;
        if (hitShape(h.shape, x, y, tol)) return h.id;
        continue;
      }
      if (h.kind === "rig" && h.box && x >= h.box[0] - tol && x <= h.box[2] + tol && y >= h.box[1] - tol && y <= h.box[3] + tol) return h.id;
      for (const p of Object.values(h.joints)) if (Math.hypot(p.x - x, p.y - y) < 45) return h.id;
    }
    // colliders / force fields: their middle, or their outline's box when small on screen
    for (const H of helperHits.current) if (Math.hypot(x - H.cx, y - H.cy) < 14 / sc()) return H.id;
    for (const H of helperHits.current) { const pad = 6 / sc(); if (x >= H.x0 - pad && x <= H.x1 + pad && y >= H.y0 - pad && y <= H.y1 + pad && (H.x1 - H.x0) * (H.y1 - H.y0) < 400 * 400 / (sc() * sc())) return H.id; }
    // 3D objects under the point (a set only where nothing else is: clicking its ground deselects)
    const v = view.current, dpr = window.devicePixelRatio || 1, c = cv.current;
    if (c) return pickModelAt((x * sc() + v.ox) * dpr, (y * sc() + v.oy) * dpr, c.width, c.height);
    return null;
  }

  // Drags edit the project live; on release the whole drag becomes one undo step.
  const drag = useRef<Drag | null>(null);
  const dragBase = useRef<Project | null>(null);
  function begin(d: Drag) { drag.current = d; dragBase.current = useStore.getState().project; }
  function live(fn: (p: Project) => void, fromBase = false) {
    const src = fromBase && dragBase.current ? dragBase.current : useStore.getState().project;
    const temp = fastClone(src);
    fn(temp);
    useStore.setState({ project: temp });
  }
  function finish() { const wasModalB = drag.current?.mode === "modalB"; finishInner(); if (wasModalB) force((n) => n + 1); }      // 14O: the modal hint line goes when a bone modal ends
  function finishInner() {
    const dm = drag.current;
    if (dm && dm.mode === "marquee" && marquee.current) {
      const m = marquee.current, s = useStore.getState();
      marquee.current = null; drag.current = null; dragBase.current = null;
      const x0 = Math.min(m.x0, m.x1), x1 = Math.max(m.x0, m.x1), y0 = Math.min(m.y0, m.y1), y1 = Math.max(m.y0, m.y1);
      const inside = (x: number, y: number) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
      const P = s.project, t = s.time;
      const keysIn = (sp: VPath[]) => { const out: string[] = []; sp.forEach((q, pi) => q.nodes.forEach((n, ni) => { if (inside(n.x, n.y)) out.push(pi + ":" + ni); })); return out; };
      if (dm.id === "pivots") {
        const h = hits.current.find((x) => x.id === s.rigEdit);
        const got = h ? Object.entries(h.joints).filter(([, q]) => inside(q.x, q.y)).map(([k]) => k) : [];
        s.setPivotSel(Array.from(new Set([...s.pivotSel, ...got])));
      } else if (dm.id === "rignodes") {
        const RL = P.layers.find((l) => l.id === s.rigEdit) as RigLayer | undefined;
        const mm = RL && restAffine(RL, placementOf(RL, P, t), makeProjector(cameraStateAt(P.camera, t), P.width, P.height));
        if (RL && mm) s.setNodeSel(Array.from(new Set([...s.nodeSel, ...keysIn(rigPartPaths(RL, s.rigPart).map((q) => mapPath(q, (x, y) => [mm[0] * x + mm[2] * y + mm[4], mm[1] * x + mm[3] * y + mm[5]])))])));
      } else if (dm.id === "layers") {
        const mode = (dm as Drag & { mq?: ReturnType<typeof marqueeMode> }).mq || "set", box = normBox(m);
        const cur = [s.selection || "", ...s.multi].filter(Boolean);
        if (Math.hypot(m.x1 - m.x0, m.y1 - m.y0) * sc() < 4) { if (mode === "set") s.select(null); }     // a click, not a drag
        else {
          const selL = P.layers.find((l) => l.id === s.selection), h = selL && hits.current.find((q) => q.id === selL.id);
          const inRig = selL && (selL.kind === "rig" || selL.kind === "character") && h && mode === "set";
          const parts = inRig ? (selL!.kind === "rig" && selL!.skeleton?.bones.length ? selL!.skeleton!.bones.filter((b) => { const a = h!.joints["h:" + b.id], c = h!.joints["t:" + b.id]; return a && c && segTouchesBox(a, c, box); }).map((b) => "bone:" + b.id) : partsInBox(h!.joints, selL!.kind === "rig", box)) : [];
          if (parts.length) s.setSelPart(parts[0]);                       // a rig is already selected: its parts the box touches (the first one is the active part)
          else {
            const found = marqueeLayers(P, marqueeItems(P, t), box, s.entered), next = applyMarquee(cur, found, mode);
            if (next.length) { s.select(next[0]); useStore.setState({ multi: next.slice(1) }); } else s.select(null);
          }
        }
      } else {
        const L = shapeOf(P, s.selection);
        const sp = L && screenPaths(P, t, L);
        if (sp) s.setNodeSel(Array.from(new Set([...s.nodeSel, ...keysIn(sp.paths)])));
      }
      force((n) => n + 1);
      return;
    }
    const d = drag.current, base = dragBase.current;
    drag.current = null; dragBase.current = null;
    if (d) force((n) => n + 1);           // back to full quality
    if (d && d.mode === "kitpt") {
      const K = d as Drag & { pd: PtDrag; alt: boolean; moved: boolean };
      if (K.alt && !K.moved && K.pd.pt.kind === "h") {
        // Alt+click a handle: pull it in (no curve on that side)
        const en = K.pd.e, tg = altClickTargets(en, K.pd.pt), st = useStore.getState();
        st.commit((Q) => writePts(Q, en.L.id, en.d.part.id, en.d.layer.role, en.d.pose, st.time, K.pd.b0, tg));
        return;
      }
    }
    if (!d || d.mode === "pan" || !base) return;
    if (d.mode === "shape" && !d.id) {
      // a click without dragging: default-size shape
      const s = useStore.getState();
      const w = d.w0!;
      const L = makeShapeLayer(s.tool, s.project, w[0] - 60, w[1] - 60, w[0] + 60, w[1] + 60, 0, true);
      s.commit((p) => { p.layers.push(L); });
      s.select(L.id);
      return;
    }
    const final = useStore.getState().project;
    if (final === base) return;
    useStore.setState({ project: base });
    useStore.getState().commit((p) => { Object.assign(p, fastClone(final)); });
  }
  const findShape = (p: Project, id?: string) => p.layers.find((l) => l.id === id) as ShapeLayer | undefined;

  // a ring drag (or R modal): rotation of the mouse around the joint drives one track
  function startRing(L: Animated, g: Gizmo, track: string, mode: string, p: { x: number; y: number }) {
    const st = useStore.getState();
    const cam = makeProjector(cameraStateAt(st.project.camera, st.time), st.project.width, st.project.height);
    const gain = trackGain(L, st.project, st.time, cam, g, track);
    begin({ mode, x: 0, y: 0, cx: Math.atan2(p.y - g.pivot.y, p.x - g.pivot.x) * 180 / Math.PI, cy: 0, id: L.id });
    Object.assign(drag.current!, { track, gain, piv: { x: g.pivot.x, y: g.pivot.y }, acc: 0, last: Math.atan2(p.y - g.pivot.y, p.x - g.pivot.x) * 180 / Math.PI });
    force((n) => n + 1);
  }
  function onDown(e: React.MouseEvent) {
    const s = useStore.getState();
    const p = toComp(e), t = s.time, P = s.project;
    mouse.current = p;
    // modal R / G: a click confirms, right-click cancels
    if (drag.current && drag.current.mode.startsWith("modal")) {
      if (e.button === 2) cancelModal(); else finish();
      return;
    }
    if (e.button === 1 || e.button === 2 || (e.button === 0 && spaceDown.current)) { drag.current = { mode: "pan", x: e.clientX, y: e.clientY, cx: view.current.panX, cy: view.current.panY }; return; }

    if (s.tool === "select" && giz3.current && s.selection === "__camera") {      // the camera's own gizmo wins over the free view's orbit-on-drag when the mouse is on it
      const ax = hitGizmo3d(giz3.current, p.x, p.y, sc());
      if (ax) {
        const cam = s.project.camera, c0 = camStateAt({ ...cam, base: { ...cam.base, shake: 0 }, keys: { ...cam.keys, shake: undefined } }, t);       // (without the shake: it must not get baked into the target)
        begin({ mode: "gcam", x: p.x, y: p.y, cx: 0, cy: 0 });
        Object.assign(drag.current!, { axis3: ax, g3: giz3.current, c0 });
        return;
      }
    }
    if (s.cameraMode) { begin({ mode: e.shiftKey ? "campan" : "orbit", x: e.clientX, y: e.clientY, cx: 0, cy: 0, cam: cameraStateAt(P.camera, t) }); return; }
    const tool = s.tool;
    // Alt + drag orbits the camera (Shift + Alt pans), like Blender: no need to pick the camera
    const altBox = e.altKey && tool === "select" && !!s.selection && s.selection !== "__camera" && !s.rigEdit && !pick(p.x, p.y);   // 14K: Alt + drag on empty space = box that takes layers out of the selection
    if (e.altKey && !altBox && !s.kitEdit && !["direct", "pen", "width"].includes(tool)) { begin({ mode: e.shiftKey ? "campan" : "orbit", x: e.clientX, y: e.clientY, cx: 0, cy: 0, cam: cameraStateAt(P.camera, t) }); return; }
    // a 3D object's gizmo: move along / turn about / scale on one world axis
    if (tool === "select" && giz3.current && s.selection && s.selection !== "__camera") {
      const ax = hitGizmo3d(giz3.current, p.x, p.y, sc());
      const O = P.layers.find((l) => l.id === s.selection);
      if (ax && O && O.kind === "prop") {
        const att = activeAttach(O, t), pre = att ? "o" : "";
        const v0: Record<string, number> = {};
        for (const k of ["x", "y", "z"]) v0[k] = trackAt(O, pre + k, t);
        if (!att) v0.z = trackAt(O, "z", t) || O.z;
        for (const k of ["rx", "ry", "rot", "scale"]) v0[k] = trackAt(O, k, t);
        if (!O.tracks.scale?.length) v0.scale = 1;
        begin({ mode: "g3", x: p.x, y: p.y, cx: 0, cy: 0, id: O.id });
        Object.assign(drag.current!, { axis3: ax, g3: giz3.current, v0, pre });
        return;
      }
    }
    if (tool === "select" && giz3.current && s.selection && s.selection !== "__camera") {
      const ax = hitGizmo3d(giz3.current, p.x, p.y, sc()), O = P.layers.find((l) => l.id === s.selection);
      if (ax && O && O.kind === "shape" && !O.guide) {
        const v0 = { x: shapeVal(O, "x", t), y: shapeVal(O, "y", t), z: shapeVal(O, "z", t), rot: shapeVal(O, "rot", t), scale: shapeVal(O, "scale", t) };
        begin({ mode: "gshape", x: p.x, y: p.y, cx: 0, cy: 0, id: O.id });
        Object.assign(drag.current!, { axis3: ax, g3: giz3.current, v0 });
        return;
      }
    }
    if (tool === "select" && giz3.current && s.selection && s.selection !== "__camera") {
      const ax = hitGizmo3d(giz3.current, p.x, p.y, sc()), O = P.layers.find((l) => l.id === s.selection);
      if (ax && O && O.kind === "group") {
        begin({ mode: "ggroup", x: p.x, y: p.y, cx: 0, cy: 0, id: O.id });
        Object.assign(drag.current!, { axis3: ax, g3: giz3.current, v0: { x: groupVal(O, "x", t), y: groupVal(O, "y", t), rot: groupVal(O, "rot", t), scale: groupVal(O, "scale", t) } });
        return;
      }
    }
    // G mode arrows
    if (tool === "select" && moveGiz.current) {
      const G = moveGiz.current, ax = moveGizmoHit(G, G.kind === "char" ? "XZ" : "XY", p.x, p.y, sc(), G.size || 1, G.ang || 0);
      if (ax && G.kind === "char") {
        const C = P.layers.find((l) => l.id === s.selection) as CharacterLayer | undefined;
        if (C) { begin({ mode: ax === "z" ? "z" : "move", x: e.clientX, y: e.clientY, cx: evalKeys(C.x, t, 0), cy: evalKeys(C.z, t, 0), id: C.id }); return; }
      }
      if (ax && G.kind === "part" && G.part) {
        begin({ mode: "gmove", x: e.clientX, y: e.clientY, cx: G.x, cy: G.y, id: s.selection! });
        Object.assign(drag.current!, { part: G.part, axis: ax, ang: G.ang || 0 });
        return;
      }
    }

    if (s.kitEdit) {
      const E = kitEntries(P, t, s.kitEdit);
      const hit = pickEditPoint(E, p.x, p.y, 7 / sc(), ptSel.current, e.shiftKey);
      if (hit) {
        const en = hit.e, pt = hit.pt;
        ptSel.current = { role: en.d.layer.role, at: pt.at };
        if (pt.kind === "a" && e.altKey) {
          // Alt+click an anchor: corner <-> smooth
          const tg = altClickTargets(en, pt), b0 = flatB(en.d.base);
          s.commit((Q) => writePts(Q, en.L.id, en.d.part.id, en.d.layer.role, en.d.pose, t, b0, tg));
          return;
        }
        begin({ mode: "kitpt", x: p.x, y: p.y, cx: 0, cy: 0 });
        Object.assign(drag.current!, { pd: startPtDrag(en, pt), alt: e.altKey, moved: false });
        force((q) => q + 1);
        return;
      }
    }
    // the selected part's handles: corners / sides scale, the round knob rotates (drag, release to finish)
    if (tool === "select" && s.kitSel && !s.kitEdit) {
      const h = kitHandles.current.find((q) => Math.hypot(q.p[0] - p.x, q.p[1] - p.y) < 8 / sc());
      const T = h ? kitTargets(P, t, [s.kitSel, ...s.kitMulti]) : [];
      if (h && T.length) { begin({ mode: h.kind === "r" ? "dragKitR" : "dragKitS", x: p.x, y: p.y, cx: 0, cy: 0, id: s.kitSel.layer }); Object.assign(drag.current!, { T, axis: h.axis }); return; }
    }
    // face kit: click a part (inside a double-clicked part: one of its layers); Ctrl adds more;
    // dragging moves them all (keyed at the playhead)
    if (tool === "select" && !e.shiftKey && !s.kitEdit) {
      let hp: KitSel | null = s.kitScope ? kitPartAt(P, t, p.x, p.y, sc(), s.kitScope) : null;
      if (!hp) { hp = kitPartAt(P, t, p.x, p.y, sc()); if (hp && s.kitScope && hp.part !== s.kitScope.part) s.setKitScope(null); if (!hp && s.kitScope) s.setKitScope(null); }
      if (hp) {
        if (s.selection !== hp.layer) s.select(hp.layer);
        const same = (a: KitSel, b: KitSel) => a.layer === b.layer && a.part === b.part && (a.role || "") === (b.role || "");
        const st2 = useStore.getState();
        if ((e.ctrlKey || e.metaKey) && st2.kitSel && st2.kitSel.layer === hp.layer) {
          if (same(st2.kitSel, hp)) { const [first, ...rest] = st2.kitMulti; if (first) { st2.setKitSel(first); st2.setKitMulti(rest); } }
          else st2.setKitMulti(st2.kitMulti.some((q) => same(q, hp!)) ? st2.kitMulti.filter((q) => !same(q, hp!)) : [...st2.kitMulti, hp]);
          return;
        }
        const keep = st2.kitSel && (same(st2.kitSel, hp) || st2.kitMulti.some((q) => same(q, hp!)));
        if (!keep) st2.setKitSel(hp);
        const S2 = useStore.getState();
        const T = kitTargets(P, t, S2.kitSel ? [S2.kitSel, ...S2.kitMulti] : [hp]);
        begin({ mode: "kitmove", x: p.x, y: p.y, cx: 0, cy: 0, id: hp.layer });
        Object.assign(drag.current!, { T });
        return;
      }
      if (s.kitSel) s.setKitSel(null);
    }

    if (tool === "pen") {
      const cur = shapeOf(P, pen.current), curE = cur && shapeAt(cur, P, t);   // 14E: as placed at t
      const z = curE ? curE.z : 0;
      const w = planePoint(P, t, p.x, p.y, z);
      if (!w) return;
      if (!cur) {
        const L = newShapeLayer("Path " + (P.layers.filter((l) => l.kind === "shape").length + 1), w[0], w[1], 0, [{ closed: false, nodes: [node(0, 0)] }], { items: [newStroke("#141414", 6)] });
        s.commit((q) => { q.layers.push(L); });
        s.select(L.id); s.setNodeSel(["0:0"]);
        pen.current = L.id;
        begin({ mode: "penhandle", x: e.clientX, y: e.clientY, cx: 0, cy: 0, id: L.id, z });
        return;
      }
      const sp = screenPaths(P, t, cur);
      const last = cur.paths.length - 1, first = sp?.paths[last]?.nodes[0];
      if (first && cur.paths[last].nodes.length >= 2 && Math.hypot(first.x - p.x, first.y - p.y) < 9 / sc()) {
        s.commit((q) => { const L = findShape(q, cur.id); if (L) L.paths[last].closed = true; });
        pen.current = null;
        return;
      }
      begin({ mode: "penhandle", x: e.clientX, y: e.clientY, cx: 0, cy: 0, id: cur.id, z });
      const lp = worldToLocal(curE!, w[0], w[1]);
      live((q) => { const L = findShape(q, cur.id); if (L) appendPenNode(L, lp[0], lp[1]); });
      s.setNodeSel([last + ":" + cur.paths[last].nodes.length]);
      return;
    }

    // gradient tool: drag on a fill to place a gradient (Alt = radial)
    if (tool === "gradient") {
      const g = gradientTarget(P, t, s.selection, s.rigEdit, s.rigPart, hits.current, p.x, p.y);
      if (g) {
        begin({ mode: "gradient", x: e.clientX, y: e.clientY, cx: 0, cy: 0, id: s.selection || "" });
        (drag.current as Drag & { grad?: GradTarget }).grad = { ...g, p0: [p.x, p.y] };
      }
      return;
    }

    if (SHAPE_TOOLS.includes(tool)) {
      const w = planePoint(P, t, p.x, p.y, 0);
      if (w) begin({ mode: "shape", x: e.clientX, y: e.clientY, cx: 0, cy: 0, w0: w });
      return;
    }

    // rig editing: pivots (select tool) or the selected part's points (direct select)
    if (s.rigEdit && (tool === "select" || tool === "direct")) {
      const RL = P.layers.find((l) => l.id === s.rigEdit) as RigLayer | undefined;
      const cam = makeProjector(cameraStateAt(P.camera, t), P.width, P.height);
      const m = RL && restAffine(RL, placementOf(RL, P, t), cam);
      if (RL && m) {
        const toArt = invAff(m);
        if (tool === "direct" && s.rigPart) {
          const sp = rigPartPaths(RL, s.rigPart).map((q) => mapPath(q, (x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]));
          const hit = pickNode(sp, p.x, p.y, 7 / sc(), s.nodeSel);
          if (hit) {
            const key = hit.pi + ":" + hit.ni;
            if (hit.part === "node") {
              if (e.shiftKey) s.setNodeSel(s.nodeSel.includes(key) ? s.nodeSel.filter((k) => k !== key) : [...s.nodeSel, key]);
              else if (!s.nodeSel.includes(key)) s.setNodeSel([key]);
              begin({ mode: "rignodes", x: e.clientX, y: e.clientY, cx: 0, cy: 0, id: RL.id, w0: toArt(p.x, p.y) });
            } else begin({ mode: "righandle", x: e.clientX, y: e.clientY, cx: 0, cy: 0, id: RL.id, hit });
            return;
          }
          const other = pickRigPart(RL, m, p.x, p.y, 6 / sc());
          if (other && other !== s.rigPart && !e.shiftKey) { s.setRigPart(other); return; }
          if (!e.shiftKey) s.setNodeSel([]);
          marquee.current = { x0: p.x, y0: p.y, x1: p.x, y1: p.y };
          begin({ mode: "marquee", x: e.clientX, y: e.clientY, cx: 0, cy: 0, id: "rignodes" });
          return;
        }
        if (tool === "direct") {
          const other = pickRigPart(RL, m, p.x, p.y, 6 / sc());
          if (other) { s.setRigPart(other); return; }
        }
        if (tool === "select" && RL.skeleton && s.boneTool) {
          // draw a new bone: start near a bone tip to chain it to that bone
          const h = hits.current.find((x) => x.id === s.rigEdit);
          let parent: string | null = null, start = toArt(p.x, p.y);
          if (h) for (const b of RL.skeleton.bones) { const q = h.joints["t:" + b.id]; if (q && Math.hypot(q.x - p.x, q.y - p.y) < 12 / sc()) { parent = b.id; start = [b.tail[0], b.tail[1]]; } }
          if (!parent && s.selPart?.startsWith("bone:")) parent = s.selPart.slice(5);
          begin({ mode: "newbone", x: e.clientX, y: e.clientY, cx: 0, cy: 0, id: RL.id, w0: start });
          Object.assign(drag.current!, { parent, bid: newBoneId() });
          return;
        }
        if (tool === "select") {
          const h = hits.current.find((x) => x.id === s.rigEdit);
          let best = "", bd = 10 / sc();
          if (h) for (const [k, q] of Object.entries(h.joints)) { const d = Math.hypot(q.x - p.x, q.y - p.y); if (d < bd) { bd = d; best = k; } }
          if (best) {
            let sel = s.pivotSel;
            if (e.shiftKey) sel = sel.includes(best) ? sel.filter((k) => k !== best) : [...sel, best];
            else if (!sel.includes(best)) sel = [best];
            s.setPivotSel(sel);
            begin({ mode: "pivot", x: e.clientX, y: e.clientY, cx: 0, cy: 0, id: RL.id, w0: toArt(p.x, p.y) });
            return;
          }
          if (!e.shiftKey) { s.setPivotSel([]); const pp = pickRigPart(RL, m, p.x, p.y, 4 / sc()); if (pp && pp !== s.rigPart) s.setRigPart(pp); }
          marquee.current = { x0: p.x, y0: p.y, x1: p.x, y1: p.y };
          begin({ mode: "marquee", x: e.clientX, y: e.clientY, cx: 0, cy: 0, id: "pivots" });
          return;
        }
      }
    }

    if (tool === "direct" || tool === "width") {
      const L = shapeOf(P, s.selection);
      const sp = L ? screenPaths(P, t, L) : null;
      if (tool === "direct" && L && sp) {
        // a round-corner widget of a selected corner: drag it to round the selected corners
        const cw = cornerWidgets(L, sp, s.nodeSel, sc()).find((w) => Math.hypot(w.x - p.x, w.y - p.y) < 8 / sc());
        if (cw) {
          begin({ mode: "corner", x: e.clientX, y: e.clientY, cx: L.paths[cw.pi]?.nodes[cw.ni]?.r || 0, cy: sp.s, id: L.id });
          (drag.current as Drag & { cw?: typeof cw }).cw = cw;
          return;
        }
        const hit = pickNode(sp.paths, p.x, p.y, 7 / sc(), s.nodeSel);
        if (hit) {
          const key = hit.pi + ":" + hit.ni;
          if (hit.part === "node") {
            if (e.shiftKey) s.setNodeSel(s.nodeSel.includes(key) ? s.nodeSel.filter((k) => k !== key) : [...s.nodeSel, key]);
            else if (!s.nodeSel.includes(key)) s.setNodeSel([key]);
            const LE = shapeAt(L, P, t), w = planePoint(P, t, p.x, p.y, LE.z)!;
            begin({ mode: "nodes", x: e.clientX, y: e.clientY, cx: 0, cy: 0, id: L.id, w0: worldToLocal(LE, w[0], w[1]) });
          } else begin({ mode: "handle", x: e.clientX, y: e.clientY, cx: 0, cy: 0, id: L.id, hit });
          return;
        }
        if (e.altKey) {
          const seg = pickSegment(sp.paths, p.x, p.y, 8 / sc());
          if (seg) { s.commit((q) => { const T = findShape(q, L!.id); if (T) addNodeAt(T, seg.pi, seg.seg, seg.t); }); return; }
        }
        // 14E: an imported SVG layer: a click inside one of its shapes selects that shape's points (its look shows in Appearance)
        if (L.looks?.length) {
          for (let pi = sp.paths.length - 1; pi >= 0; pi--) {
            if (!hitShape([sp.paths[pi]], p.x, p.y, 3 / sc())) continue;
            const look = lookOfPath(L, pi), keys: string[] = [];
            sp.paths.forEach((q, i) => { if (lookOfPath(L, i) === look) q.nodes.forEach((_, ni) => keys.push(i + ":" + ni)); });
            s.setNodeSel(e.shiftKey ? Array.from(new Set([...s.nodeSel, ...keys])) : keys);
            return;
          }
        }
      }
      if (tool === "width" && L && sp) {
        const si = activeStrokeIndex(L, s.activeItem);
        if (si >= 0) {
          const st0 = L.appearance.items[si] as StrokeStyle;
          const animW = !!st0.widthKeys?.length;
          const st = animW ? { ...st0, widths: widthsAt(st0, t) } : st0;
          const wh = widthHit(sp.paths, st, sp.s, p.x, p.y);
          if (wh) {
            begin({ mode: "width", x: e.clientX, y: e.clientY, cx: wh.u, cy: 0, id: L.id, si, wi: wh.idx });
            // animated: start from the widths at the playhead
            if (animW) { live((q) => { const T = findShape(q, L!.id); (T!.appearance.items[si] as StrokeStyle).widths = st.widths.map((w) => ({ ...w })); }); dragBase.current = useStore.getState().project; }
            if (wh.idx < 0) {
              const [l, r] = widthAt(st.widths, wh.u);
              // like Illustrator: the first width point keeps the ends at the stroke weight
              const seed = st.widths.length ? [] : [{ u: 0, l: 1, r: 1 }, { u: 1, l: 1, r: 1 }];
              live((q) => { const T = findShape(q, L!.id); (T!.appearance.items[si] as StrokeStyle).widths.push(...seed, { u: wh.u, l, r }); });
              drag.current!.wi = st.widths.length + seed.length;
              dragBase.current = useStore.getState().project;
            }
            return;
          }
        }
      }
      const id = pick(p.x, p.y);
      const other = shapeOf(P, id);
      if (tool === "direct" && L && (!other || other.id === L.id)) {
        // drag a box to select points
        if (!e.shiftKey) s.setNodeSel([]);
        marquee.current = { x0: p.x, y0: p.y, x1: p.x, y1: p.y };
        begin({ mode: "marquee", x: e.clientX, y: e.clientY, cx: 0, cy: 0, id: "shape" });
        return;
      }
      s.select(other ? other.id : null);
      return;
    }

    // select tool: on an already selected character, clicking a body part selects
    // it; dragging it poses it (FK, or IK for hands / feet, position for the hips)
    const selL = P.layers.find((l) => l.id === s.selection);
    if (selL && (selL.kind === "character" || selL.kind === "rig") && !e.shiftKey && !e.altKey) {
      // 14H: the selected bone's own gizmo (ring / tip handle / move arrow) wins
      const bg = boneGiz.current;
      if (bg && bg.layer === selL.id && selL.kind === "rig") {
        const ringAxis = bg.kind === "rotate" ? hitRings3(bg.h.head, bg.h.ringR, p.x, p.y, sc()) : null, zh = bg.kind === "move" ? zHandle(bg.h.tail, sc(), gizmoSize) : null;
        const zHit = !!zh && Math.hypot(p.x - zh.x, p.y - zh.y) < 10 / sc();
        const hit = ringAxis ? "ring" : zHit ? "zmove" : bg.kind === "rotate" ? null : hitBoneGizmo(bg.h, bg.kind, p.x, p.y, sc());
        if (hit) {
          begin({ mode: "bgiz", x: p.x, y: p.y, cx: 0, cy: 0, id: selL.id });
          Object.assign(drag.current!, { part: "bone:" + bg.id, bk: zHit ? "zmove" : bg.kind, bh: bg.h, bfrom: p, axis: ringAxis || undefined });
          force((n) => n + 1);
          return;
        }
      }
      // gizmo rings first, unless the click is right on another body part
      const g = gizmo.current;
      const h0 = hits.current.find((x) => x.id === selL.id);
      const direct = h0 && !(selL.kind === "rig" && selL.skeleton?.bones.length) ? pickPart(h0.joints, selL.kind === "rig", p.x, p.y, 5 / sc()) : null;
      // the red ring under the feet moves the character, unless the click is right on a body part (a foot)
      if (selL.kind === "character" && h0?.ground && !direct) {
        const G = h0.ground, k = G.s * selL.scale, dx = (p.x - G.x) / (70 * k + 6 / sc()), dy = (p.y - (G.y + RING_DROP * k)) / (14 * k + 8 / sc());
        if (dx * dx + dy * dy <= 1 && p.y > G.y + 4 * k) { begin({ mode: e.ctrlKey ? "z" : "move", x: e.clientX, y: e.clientY, cx: evalKeys(selL.x, t, 0), cy: evalKeys(selL.z, t, 0), id: selL.id }); return; }
      }
      const ring = g && s.selPart && !(direct && direct !== s.selPart) ? ringHit(g, p.x, p.y, 7 / sc()) : null;
      if (g && ring) { startRing(selL, g, ring.track, "ring", p); return; }
      const h = hits.current.find((x) => x.id === selL.id);
      const part = h ? (selL.kind === "rig" && selL.skeleton?.bones.length ? pickBone(h.joints, selL.skeleton.bones, p.x, p.y, 12 / sc()) : pickPart(h.joints, selL.kind === "rig", p.x, p.y, 14 / sc())) : null;
      if (part) {
        s.setSelPart(part);
        begin({ mode: "part", x: e.clientX, y: e.clientY, cx: 0, cy: 0, id: selL.id });
        (drag.current as Drag & { part?: string }).part = part;
        return;
      }
    }
    const id = pick(p.x, p.y);
    if (!id && tool === "select" && !s.kitEdit && !s.cameraMode) {       // 14K: drag on empty space = rubber-band box (Shift adds, Alt removes); a plain click still clears the selection
      marquee.current = { x0: p.x, y0: p.y, x1: p.x, y1: p.y };
      begin({ mode: "marquee", x: e.clientX, y: e.clientY, cx: 0, cy: 0, id: "layers" });
      Object.assign(drag.current!, { mq: marqueeMode(e) });
      return;
    }
    if (e.shiftKey && id && s.selection && id !== s.selection) { s.toggleMulti(id); return; }
    s.select(id);
    const layer = P.layers.find((l) => l.id === id);
    if (!layer) return;
    if (layer.kind === "character" || layer.kind === "rig") {
      begin({ mode: e.ctrlKey ? "z" : "move", x: e.clientX, y: e.clientY, cx: evalKeys(layer.x, t, 0), cy: evalKeys(layer.z, t, 0), id: layer.id });
    } else if (layer.kind === "prop" && (layer.model || layer.helper)) {
      force((n) => n + 1);                       // a 3D object: selected (highlighted, its gizmo moves it)
    } else if (layer.kind === "prop") {
      const att = activeAttach(layer, t);
      const host = att && project.layers.find((l) => l.id === att.layer);
      const attached = !!(att && host);
      begin({ mode: attached ? "propbone" : "propmove", x: e.clientX, y: e.clientY, cx: trackAt(layer, attached ? "ox" : "x", t), cy: trackAt(layer, attached ? "oy" : "y", t), id: layer.id });
    } else if (layer.kind === "light") {
      begin({ mode: "propmove", x: e.clientX, y: e.clientY, cx: trackAt(layer, "x", t), cy: trackAt(layer, "y", t), id: layer.id });
    } else if (layer.kind === "shape") {
      const LE = shapeAt(layer, P, t), w = planePoint(P, t, p.x, p.y, LE.z);
      if (w) begin({ mode: "shapemove", x: e.clientX, y: e.clientY, cx: shapeVal(layer, "x", t), cy: shapeVal(layer, "y", t), id: layer.id, w0: w, z: LE.z });
    }
  }

  function cancelModal() {
    if (dragBase.current) useStore.setState({ project: dragBase.current });
    marquee.current = null; drag.current = null; dragBase.current = null;
    force((n) => n + 1);
  }
  function onMove(e0: React.MouseEvent) {
    let e = e0;
    if (drag.current) {
      const F = fine.current;
      if (!F || F.d !== drag.current) fine.current = { d: drag.current, cx: e0.clientX, cy: e0.clientY, ex: e0.clientX, ey: e0.clientY };
      else { const k = e0.shiftKey ? 0.25 : 1; F.ex += (e0.clientX - F.cx) * k; F.ey += (e0.clientY - F.cy) * k; F.cx = e0.clientX; F.cy = e0.clientY; }
      const G = fine.current!;
      // a Proxy: clientX / clientY are read-only getters on a real MouseEvent, so Object.assign(Object.create(e0), ...) THREW on every move (14K bug: no drag worked)
      const over: Record<string, number> = { clientX: G.ex, clientY: G.ey };
      e = new Proxy(e0 as object, { get: (t, k) => (typeof k === "string" && k in over ? over[k] : (() => { const v = Reflect.get(t, k, t); return typeof v === "function" ? v.bind(t) : v; })()) }) as React.MouseEvent;
    } else fine.current = null;
    mouse.current = toComp(e);
    const d = drag.current;
    if (!d) {
      const st = useStore.getState();
      if (st.tool === "select" && !st.kitEdit && st.project.layers.some((l) => l.kind === "facekit")) {
        const hp = (st.kitScope && kitPartAt(st.project, st.time, mouse.current.x, mouse.current.y, sc(), st.kitScope)) || kitPartAt(st.project, st.time, mouse.current.x, mouse.current.y, sc()), cur = kitHover.current as KitSel | null;
        const key = (q: KitSel | null) => (q ? q.layer + q.part + (q.role || "") : "");
        if (key(hp) !== key(cur)) { kitHover.current = hp; force((n) => n + 1); }
      } else if (kitHover.current) { kitHover.current = null; force((n) => n + 1); }
      return;
    }
    if (d.mode === "kitpt") {
      const FM = faceMod(), q = toComp(e), st = useStore.getState();
      const K = d as Drag & { pd: PtDrag; alt: boolean; moved: boolean };
      if (!FM) return;
      if (!K.moved && Math.hypot(q.x - d.x, q.y - d.y) * sc() < 2) return;
      K.moved = true;
      const f = compToFaceDelta(K.pd.e.place, q.x - d.x, q.y - d.y), inv = FM.mInv(K.pd.e.d.mat);
      const dx = inv[0] * f[0] + inv[2] * f[1], dy = inv[1] * f[0] + inv[3] * f[1];
      const tg = dragTargets(K.pd, dx, dy, K.alt || e.altKey), en = K.pd.e;
      live((P) => writePts(P, en.L.id, en.d.part.id, en.d.layer.role, en.d.pose, st.time, K.pd.b0, tg), true);
      return;
    }
    if (d.mode === "kitmove" || d.mode === "modalKitG" || d.mode === "modalKitR" || d.mode === "modalKitS" || d.mode === "dragKitR" || d.mode === "dragKitS") {
      const q = toComp(e), st = useStore.getState();
      const K = d as Drag & { moved?: boolean; axis?: string };
      const place = KIT_PLACE.get(d.id!);
      if (!place) return;
      if (d.mode === "kitmove") { if (!K.moved && Math.hypot(q.x - d.x, q.y - d.y) * sc() < 3) return; K.moved = true; }
      const T = (d as Drag & { T: KitTarget[] }).T || [];
      live((P) => {
        const L = P.layers.find((l) => l.id === d.id);
        if (!L || L.kind !== "facekit") return;
        // one shared pivot for the gesture, so several parts get exactly the same turn / scale
        const cAll: [number, number] = [T.reduce((a, g) => a + g.c[0], 0) / (T.length || 1), T.reduce((a, g) => a + g.c[1], 0) / (T.length || 1)];
        for (const g of T) {
          if (d.mode === "kitmove" || d.mode === "modalKitG") {
            const f = compToFaceDelta(place, q.x - d.x, q.y - d.y);
            if (K.axis === "x") f[1] = 0; if (K.axis === "y") f[0] = 0;
            if (f[0] || !K.axis) keyKit(L, g.pre + "x", st.time, Math.round((g.v0.x + f[0]) * 100) / 100);
            if (f[1] || !K.axis) keyKit(L, g.pre + "y", st.time, Math.round((g.v0.y + f[1]) * 100) / 100);
          } else if (d.mode.endsWith("KitR")) {
            const c = cAll, a0 = Math.atan2(d.y - c[1], d.x - c[0]), a1 = Math.atan2(q.y - c[1], q.x - c[0]);
            let deg = ((a1 - a0) * 180) / Math.PI; deg = ((deg % 360) + 540) % 360 - 180;
            keyKit(L, g.pre + "rot", st.time, Math.round((g.v0.rot + deg) * 10) / 10);
          } else {
            // S scales; S then X or Y scales one way only
            const c = cAll, r0 = K.axis === "x" ? Math.abs(d.x - c[0]) || 1 : K.axis === "y" ? Math.abs(d.y - c[1]) || 1 : Math.hypot(d.x - c[0], d.y - c[1]) || 1;
            const r1 = K.axis === "x" ? Math.abs(q.x - c[0]) : K.axis === "y" ? Math.abs(q.y - c[1]) : Math.hypot(q.x - c[0], q.y - c[1]);
            const k = Math.max(0.05, r1 / r0);
            if (K.axis === "x") keyKit(L, g.pre + "sx", st.time, Math.round(g.v0.sx * k * 1000) / 1000);
            else if (K.axis === "y") keyKit(L, g.pre + "sy", st.time, Math.round(g.v0.sy * k * 1000) / 1000);
            else keyKit(L, g.pre + "scale", st.time, Math.round(g.v0.scale * k * 1000) / 1000);
          }
        }
      }, true);
      return;
    }
    if ((d.mode === "ring" || d.mode === "modalR") && d.id) {
      const q = toComp(e), R = d as Drag & { track: string; gain: number; piv: { x: number; y: number }; acc: number; last: number };
      const a = Math.atan2(q.y - R.piv.y, q.x - R.piv.x) * 180 / Math.PI;
      R.acc += (((a - R.last) % 360) + 540) % 360 - 180; R.last = a;
      const base = dragBase.current!, L = base.layers.find((l) => l.id === d.id) as Animated;
      if (R.track === "yaw") {
        // the hips' turn ring turns the whole body (its facing)
        const t2 = useStore.getState().time;
        live((qq) => { const T = qq.layers.find((l) => l.id === d.id) as Animated | undefined; if (T) T.yaw = setStatic(L.yaw, t2, evalKeys(L.yaw, t2, L.kind === "character" ? 90 : 0) - R.acc); }, true);
        return;
      }
      const ctx = poseCtx(L, base, useStore.getState().time);
      useStore.getState().nudgeTracks(d.id, constrain(ctx, { [R.track]: R.acc / R.gain }), base);
      return;
    }
    if (d.mode === "gcam") {
      const D = d as Drag & { axis3: G3Axis; g3: G3; c0: CameraState }, q = toComp(e), c0 = D.c0, v = dragGizmo3d(D.g3, D.axis3, d.x, d.y, q.x, q.y);
      const patch: Partial<CameraState> = {};
      if (D.g3.mode === "move") {
        // the camera's own position moves; its aim, lens and distance stay, so the target moves the same amount
        if (D.axis3 === "x") patch.tx = c0.tx + v; else if (D.axis3 === "y") patch.ty = c0.ty - v; else if (D.axis3 === "z") patch.tz = c0.tz + v;
        else { const k = D.g3.len / 78; patch.tx = c0.tx + (q.x - d.x) * k * 2; patch.ty = c0.ty + (q.y - d.y) * k * 2; }
      } else {
        // turn about the camera itself: it stays where it is, the target swings round it
        const D2R = Math.PI / 180, fwd = (y: number, p2: number): [number, number, number] => [Math.sin(y * D2R) * Math.cos(p2 * D2R), Math.sin(p2 * D2R), Math.cos(y * D2R) * Math.cos(p2 * D2R)];
        const f0 = fwd(c0.yaw, c0.pitch), pos0 = [c0.tx - f0[0] * c0.dist, c0.ty - f0[1] * c0.dist, c0.tz - f0[2] * c0.dist];
        let yaw = c0.yaw, pitch = c0.pitch, roll = c0.roll;
        if (D.axis3 === "y") yaw = c0.yaw - v; else if (D.axis3 === "x") pitch = Math.max(-89, Math.min(89, c0.pitch + v)); else if (D.axis3 === "z") roll = c0.roll + v; else yaw = c0.yaw - (q.x - d.x) * 0.3, pitch = Math.max(-89, Math.min(89, c0.pitch + (q.y - d.y) * 0.3));
        const f1 = fwd(yaw, pitch);
        Object.assign(patch, { yaw: Math.round(yaw * 10) / 10, pitch: Math.round(pitch * 10) / 10, roll: Math.round(roll * 10) / 10, tx: pos0[0] + f1[0] * c0.dist, ty: pos0[1] + f1[1] * c0.dist, tz: pos0[2] + f1[2] * c0.dist });
      }
      useStore.getState().setCameraBase(patch);
      return;
    }
    if (d.mode === "g3" && d.id) {
      const D = d as Drag & { axis3: G3Axis; g3: G3; v0: Record<string, number>; pre: string }, q = toComp(e), tt = useStore.getState().time;
      const v = dragGizmo3d(D.g3, D.axis3, d.x, d.y, q.x, q.y);
      live((qq) => {
        const O = qq.layers.find((l) => l.id === d.id); if (!O || O.kind !== "prop") return;
        if (D.g3.mode === "move") {
          // world axes: X right, Y up (world y grows down), Z away
          if (D.axis3 === "x") setTrack(O, D.pre + "x", tt, D.v0.x + v);
          if (D.axis3 === "y") setTrack(O, D.pre + "y", tt, D.v0.y - v);
          if (D.axis3 === "z") setTrack(O, D.pre + "z", tt, D.v0.z + v);
          if (D.axis3 === "free") { const k = D.g3.len / 78; setTrack(O, D.pre + "x", tt, D.v0.x + (q.x - d.x) * k * 2); setTrack(O, D.pre + "y", tt, D.v0.y + (q.y - d.y) * k * 2); }
        } else if (D.g3.mode === "rotate") {
          const tr = D.axis3 === "x" ? "rx" : D.axis3 === "z" ? "rot" : "ry";
          setTrack(O, tr, tt, Math.round((D.v0[tr] + (D.axis3 === "y" ? -v : v)) * 10) / 10);
        } else setTrack(O, "scale", tt, Math.max(0.02, D.v0.scale * v));
      }, true);
      return;
    }
    if (d.mode === "ggroup" && d.id) {
      const D = d as Drag & { axis3: G3Axis; g3: G3; v0: Record<"x" | "y" | "rot" | "scale", number> }, q = toComp(e), tt = useStore.getState().time, auto = useStore.getState().autoKey;
      const v = dragGizmo3d(D.g3, D.axis3, d.x, d.y, q.x, q.y), base = dragBase.current!, G0 = base.layers.find((l) => l.id === d.id);
      const camB = makeProjector(cameraStateAt(base.camera, tt), base.width, base.height), roll = camB.roll || 0, gc = G0 && G0.kind === "group" ? groupCentre(base, G0, tt) : [0, 0], sP = camB.project([gc[0], gc[1], 0]);
      const dxs = q.x - d.x, dys = q.y - d.y, wpp = sP ? 1 / (sP.s || 1) : 1;
      const free: [number, number] = [(dxs * Math.cos(roll) - dys * Math.sin(roll)) * wpp, (dxs * Math.sin(roll) + dys * Math.cos(roll)) * wpp];
      const up = G0 ? upXf(base, G0, tt) : { rot: 0, scale: 1 };
      live((qq) => { const T = qq.layers.find((l) => l.id === d.id); if (T && T.kind === "group") applyGroupGizmo(T, D.v0, { mode: D.g3.mode, axis: D.axis3, v, free }, tt, auto, up); }, true);
      return;
    }
    if (d.mode === "gshape" && d.id) {
      const D = d as Drag & { axis3: G3Axis; g3: G3; v0: Record<"x" | "y" | "z" | "rot" | "scale", number> }, q = toComp(e), tt = useStore.getState().time, auto = useStore.getState().autoKey;
      const v = dragGizmo3d(D.g3, D.axis3, d.x, d.y, q.x, q.y), base = dragBase.current!;
      const B = findShape(base, d.id), E0 = B ? shapeAt(B, base, tt) : null, f = B && E0 ? shapeVal(B, "scale", tt) / (E0.scale || 1) : 1;
      const camB = makeProjector(cameraStateAt(base.camera, tt), base.width, base.height), roll = camB.roll || 0, sP = E0 ? camB.project([E0.x, E0.y, E0.z]) : null;
      // a free move: the screen move, un-rolled, in the layer's world px
      const dxs = q.x - d.x, dys = q.y - d.y, wpp = sP ? 1 / (sP.s || 1) : 1;
      const free: [number, number] = [(dxs * Math.cos(roll) - dys * Math.sin(roll)) * wpp, (dxs * Math.sin(roll) + dys * Math.cos(roll)) * wpp];
      const gturn = B && E0 ? E0.rotation - shapeVal(B, "rot", tt) : 0;   // 14K: in a turned group a move is un-turned (as a free move)
      const mv = D.g3.mode === "move" && gturn !== 0 && D.axis3 !== "z" ? { axis: "free" as const, free: unturn(...(D.axis3 === "x" ? [v, 0] : D.axis3 === "y" ? [0, -v] : free) as [number, number], gturn) as [number, number] } : { axis: D.axis3, free };
      live((qq) => {
        const T = findShape(qq, d.id); if (!T) return;
        applyShapeGizmo(T, D.v0, f, { mode: D.g3.mode, axis: mv.axis, v, free: mv.free }, tt, auto);
        // everything else selected moves / turns / scales by the same amount
        for (const id of useStore.getState().multi.filter((m) => m !== d.id)) {
          const O = findShape(qq, id), Bo = findShape(base, id); if (!O || !Bo || O.kind !== "shape") continue;
          const o0 = { x: shapeVal(Bo, "x", tt), y: shapeVal(Bo, "y", tt), z: shapeVal(Bo, "z", tt), rot: shapeVal(Bo, "rot", tt), scale: shapeVal(Bo, "scale", tt) };
          const fo = o0.scale / (shapeAt(Bo, base, tt).scale || 1);
          applyShapeGizmo(O, o0, fo, { mode: D.g3.mode, axis: D.axis3, v, free }, tt, auto);
        }
      }, true);
      return;
    }
    if ((d.mode === "modalG" || d.mode === "gmove") && d.id) {
      const st = useStore.getState(), base = dragBase.current!, L = base.layers.find((l) => l.id === d.id) as Animated;
      const part = PART[(d as Drag & { part?: string }).part || ""], q = toComp(e);
      if (d.mode === "gmove") {
        // along one arrow only: the move projected on it (local arrows follow the bone)
        const D2 = d as Drag & { axis?: string; ang?: number }, ax = D2.axis, an = D2.ang || 0;
        if (ax === "x" || ax === "y") { const ux = ax === "x" ? Math.cos(an) : Math.sin(an), uy = ax === "x" ? Math.sin(an) : -Math.cos(an), k2 = (q.x - d.cx) * ux + (q.y - d.cy) * uy; q.x = d.cx + ux * k2; q.y = d.cy + uy * k2; }
      }
      const cam = makeProjector(cameraStateAt(base.camera, st.time), base.width, base.height);
      const ctx = poseCtx(L, base, st.time), T = toPose2D(ctx, cam, base.width, base.height, q.x, q.y);
      if (!T || !part) return;
      st.nudgeTracks(d.id, constrain(ctx, part.ik ? reachLimb(ctx, part.ik, T) : part.id === "hips" ? moveHips(ctx, T, L.pins || []) : aimPart(ctx, part.track, T)), base);
      return;
    }
    const s = useStore.getState(), v = view.current, k = sc(), t = s.time;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    // everything else selected (Ctrl+A / Shift+click) moves along by the same amount
    const moveOthers = (q: Project, wx: number, wy: number) => {
      const B0 = dragBase.current, ids = useStore.getState().multi.filter((id) => id !== d.id);
      if (!B0 || !ids.length) return;
      for (const id of ids) {
        const B = B0.layers.find((l) => l.id === id), T = q.layers.find((l) => l.id === id);
        if (!B || !T) continue;
        if ((B.kind === "character" || B.kind === "rig") && (T.kind === "character" || T.kind === "rig")) T.x = setStatic(T.x, t, evalKeys(B.x, t, 0) + wx);
        else if (B.kind === "shape" && T.kind === "shape") { const ak = useStore.getState().autoKey; setShapeValAuto(T, "x", t, shapeVal(B, "x", t) + wx, ak); setShapeValAuto(T, "y", t, shapeVal(B, "y", t) + wy, ak); }
        else if (B.kind === "prop" && T.kind === "prop" && !activeAttach(B, t)) { setTrack(T, "x", t, trackAt(B, "x", t) + wx); setTrack(T, "y", t, trackAt(B, "y", t) + wy); }
      }
    };
    const p = toComp(e);
    if (d.mode === "pan") { v.panX = d.cx + dx; v.panY = d.cy + dy; force((n) => n + 1); return; }
    if ((d.mode === "orbit" || d.mode === "campan") && d.cam && freeView()) {
      // free view: turn / move the editor view (yaw turns the pan direction with it)
      const c = d.cam, yr = (c.yaw * Math.PI) / 180, kk = c.dist / 1000;
      useStore.getState().setViewCam(d.mode === "orbit" ? { ...c, yaw: c.yaw - dx * 0.3, pitch: Math.max(-85, Math.min(85, c.pitch + dy * 0.3)) } : { ...c, tx: c.tx - (dx * Math.cos(yr)) * kk * 1.5, tz: c.tz + (dx * Math.sin(yr)) * kk * 1.5, ty: c.ty - dy * kk * 1.5 });
      return;
    }
    if (d.mode === "orbit" && d.cam) { liveCamera({ yaw: d.cam.yaw - dx * 0.3, pitch: Math.max(-80, Math.min(80, d.cam.pitch + dy * 0.3)) }); return; }
    if (d.mode === "campan" && d.cam) { liveCamera({ tx: d.cam.tx - dx / k, ty: d.cam.ty - dy / k }); return; }
    if (d.mode === "propbone" && d.id) {
      // attached: turn the screen move into an offset along the bone's own axes
      const base = dragBase.current!, L = base.layers.find((l) => l.id === d.id);
      if (L && L.kind === "prop") {
        const cam = makeProjector(cameraStateAt(base.camera, t), base.width, base.height);
        const g = propFrame(base, L, t, cam), T = fastClone(L);
        setTrack(T, "ox", t, d.cx + 1); const gx = propFrame(base, T, t, cam);
        setTrack(T, "ox", t, d.cx); setTrack(T, "oy", t, d.cy + 1); const gy = propFrame(base, T, t, cam);
        if (g && gx && gy) {
          const a = gx.x - g.x, b = gx.y - g.y, c = gy.x - g.x, e2 = gy.y - g.y, det = a * e2 - b * c;
          if (Math.abs(det) > 1e-9) {
            const mx = dx / k, my = dy / k, ux = (e2 * mx - c * my) / det, uy = (-b * mx + a * my) / det;
            live((q) => { const P = q.layers.find((l) => l.id === d.id); if (P && P.kind === "prop") { setTrack(P, "ox", t, d.cx + ux); setTrack(P, "oy", t, d.cy + uy); } }, true);
          }
        }
      }
      return;
    }
    if (d.mode === "corner" && d.id) {
      const cw = (d as Drag & { cw?: { w: [number, number]; th: number } }).cw;
      if (cw) {
        const along = (dx * cw.w[0] + dy * cw.w[1]) / k, r = Math.max(0, d.cx + (along * Math.sin(cw.th / 2)) / Math.max(1e-6, d.cy));
        live((q) => { const T = findShape(q, d.id!); if (T) for (const key of useStore.getState().nodeSel) { const [pi, ni] = key.split(":").map(Number); const n = T.paths[pi]?.nodes[ni]; if (n) n.r = Math.round(r * 10) / 10; } }, true);
      }
      return;
    }
    if (d.mode === "propmove" && d.id) {
      live((q) => { const T = q.layers.find((l) => l.id === d.id); if (T && (T.kind === "prop" || T.kind === "light")) { setTrack(T, "x", t, d.cx + dx / k); setTrack(T, "y", t, d.cy + dy / k); moveOthers(q, dx / k, dy / k); } }, true);
      return;
    }
    if (d.mode === "gradient") {
      const g = (d as Drag & { grad?: GradTarget }).grad;
      if (!g || Math.hypot(dx, dy) < 3) return;
      const b = g.box, W = Math.max(1, b.x1 - b.x0), H = Math.max(1, b.y1 - b.y0);
      const n = (x: number, y: number): [number, number] => [(x - b.x0) / W, (y - b.y0) / H];
      live((q) => applyGradient(q, g, n(g.p0![0], g.p0![1]), n(p.x, p.y), e.altKey, t), true);
      return;
    }
    if (d.mode === "modalB" && d.id) {
      // 14O: modal R / G / S on a bone (the mouse drives the value, X / Y / Z picks the axis)
      const D = d as Drag & { part: string; op: "R" | "G" | "S"; axis: Axis3 | null; bfrom: { x: number; y: number } };
      const base = dragBase.current!, L = base.layers.find((l) => l.id === d.id) as RigLayer | undefined, bid = D.part.slice(5);
      const hh = hits.current.find((h) => h.id === d.id), A = hh?.joints["h:" + bid], B = hh?.joints["t:" + bid];
      if (!L || !A || !B) return;
      const q = toComp(e), st = useStore.getState();
      const m = restAffine(L, placementOf(L, base, t), makeProjector(cameraStateAt(base.camera, t), base.width, base.height));
      const mirrored = !!m && m[0] * m[3] - m[1] * m[2] < 0, toArt = m ? invAff(m) : null;
      const a1 = toArt ? toArt(q.x, q.y) : [q.x, q.y], a0 = toArt ? toArt(D.bfrom.x, D.bfrom.y) : [D.bfrom.x, D.bfrom.y];
      const dl = modalDelta({ op: D.op, axis: D.axis, bone: bid, dx: q.x - D.bfrom.x, dy: q.y - D.bfrom.y, angle: ringDelta(A, D.bfrom, q, mirrored), artDx: a1[0] - a0[0], artDy: a1[1] - a0[1], lenDelta: lengthDelta(A, B, D.bfrom, q, trackAt(L, "len." + bid, t) || 1) });
      st.nudgeTracks(d.id, dl, base);
      return;
    }
    if (d.mode === "bgiz" && d.id) {
      // 14H: dragging the bone gizmo: ring = rotate (FK), tip handle = length, arrow = move the root / reach with the IK tip
      const D = d as Drag & { part: string; bk: BoneGizmoKind; bh: ReturnType<typeof boneHandles>; bfrom: { x: number; y: number } };
      const base = dragBase.current!, L = base.layers.find((l) => l.id === d.id) as RigLayer | undefined, bid = D.part.slice(5), b = L?.skeleton?.bones.find((x) => x.id === bid);
      if (!L || !b) return;
      const q = toComp(e), st = useStore.getState();
      if (D.bk === "rotate") {
        const m = restAffine(L, placementOf(L, base, t), makeProjector(cameraStateAt(base.camera, t), base.width, base.height));
        const mirrored = !!m && m[0] * m[3] - m[1] * m[2] < 0;
        const ax = (D as Drag & { axis?: Axis3 }).axis || "z";
        st.nudgeTracks(d.id, modalDelta({ op: "R", axis: ax, bone: bid, dx: q.x - D.bfrom.x, dy: q.y - D.bfrom.y, angle: ringDelta(D.bh.head, D.bfrom, q, mirrored), artDx: 0, artDy: 0, lenDelta: 0 }), base);
      } else if ((D.bk as string) === "zmove") {
        const m = restAffine(L, placementOf(L, base, t), makeProjector(cameraStateAt(base.camera, t), base.width, base.height)), k = m ? Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) || 1 : 1;
        st.nudgeTracks(d.id, { ["mz." + bid]: (q.x - D.bfrom.x) / k }, base);
      } else if (D.bk === "scale") {
        st.nudgeTracks(d.id, { ["len." + bid]: lengthDelta(D.bh.head, D.bh.tail, D.bfrom, q, trackAt(L, "len." + bid, t) || 1) }, base);
      } else {
        const m = restAffine(L, placementOf(L, base, t), makeProjector(cameraStateAt(base.camera, t), base.width, base.height));
        if (!m) return;
        const toArt = invAff(m), A = toArt(q.x, q.y), A0 = toArt(D.bfrom.x, D.bfrom.y);
        if (b.ik && b.ik > 0) {
          const ex = solveIK(L, t, b.id, A, b.ik);
          st.nudgeTracks(d.id, Object.fromEntries(Object.entries(ex).map(([k2, v]) => ["rot." + k2, v])), base);
        } else if (!b.parent) st.nudgeTracks(d.id, { "root.x": A[0] - A0[0], "root.y": A[1] - A0[1] }, base);
        else {
          const P = fk(L, t), qq = P[b.id];
          const da = Math.atan2(A[1] - qq.head[1], A[0] - qq.head[0]) - Math.atan2(qq.tail[1] - qq.head[1], qq.tail[0] - qq.head[0]);
          st.nudgeTracks(d.id, { ["rot." + bid]: ((da * 180 / Math.PI + 540) % 360) - 180 }, base);
        }
      }
      return;
    }
    if (d.mode === "part" && d.id && ((d as Drag & { part?: string }).part || "").startsWith("bone:")) {
      // custom skeleton: IK chains reach, the root moves, other bones rotate (FK)
      const base = dragBase.current!, L = base.layers.find((l) => l.id === d.id) as RigLayer | undefined;
      const bid = (d as Drag & { part?: string }).part!.slice(5), b = L?.skeleton?.bones.find((x) => x.id === bid);
      if (!L || !b || Math.hypot(dx, dy) < 2) return;
      const m = restAffine(L, placementOf(L, base, t), makeProjector(cameraStateAt(base.camera, t), base.width, base.height));
      if (!m) return;
      const toArt = invAff(m), A = toArt(p.x, p.y);
      if (b.ik && b.ik > 0) {
        const ex = solveIK(L, t, b.id, A, b.ik);
        s.nudgeTracks(d.id, Object.fromEntries(Object.entries(ex).map(([k, v]) => ["rot." + k, v])), base);
      } else if (!b.parent) {
        const A0 = toArt(p.x - dx / k, p.y - dy / k);
        s.nudgeTracks(d.id, { "root.x": A[0] - A0[0], "root.y": A[1] - A0[1] }, base);
      } else {
        const P = fk(L, t), q = P[b.id];
        const da = Math.atan2(A[1] - q.head[1], A[0] - q.head[0]) - Math.atan2(q.tail[1] - q.head[1], q.tail[0] - q.head[0]);
        s.nudgeTracks(d.id, { ["rot." + b.id]: ((da * 180 / Math.PI + 540) % 360) - 180 }, base);
      }
      return;
    }
    if (d.mode === "part" && d.id) {
      const part = PART[(d as Drag & { part?: string }).part || ""];
      const base = dragBase.current!;
      const L = base.layers.find((l) => l.id === d.id) as Animated | undefined;
      if (!part || !L || Math.hypot(dx, dy) < 2) return;
      const cam = makeProjector(cameraStateAt(base.camera, t), base.width, base.height);
      const ctx = poseCtx(L, base, t);
      const T = toPose2D(ctx, cam, base.width, base.height, p.x, p.y);
      if (!T) return;
      const deltas = constrain(ctx, part.ik ? reachLimb(ctx, part.ik, T) : part.id === "hips" ? moveHips(ctx, T, L.pins || []) : aimPart(ctx, part.track, T));
      s.nudgeTracks(d.id, deltas, base);
      return;
    }
    if ((d.mode === "move" || d.mode === "z") && d.id) {
      live((temp) => {
        const T = temp.layers.find((l) => l.id === d.id) as CharacterLayer | undefined;
        if (!T) return;
        if (d.mode === "move") { T.x = setStatic(T.x, t, d.cx + dx / k); moveOthers(temp, dx / k, dy / k); }
        else T.z = setStatic(T.z, t, d.cy - dy * 3);
      });
      return;
    }
    const base = dragBase.current!;
    if (d.mode === "newbone" && d.id) {
      const base = dragBase.current!, L = base.layers.find((l) => l.id === d.id) as RigLayer | undefined;
      if (!L || !L.skeleton || Math.hypot(dx, dy) < 4) return;
      const m = restAffine(L, placementOf(L, base, t), makeProjector(cameraStateAt(base.camera, t), base.width, base.height));
      if (!m) return;
      const end = invAff(m)(p.x, p.y), N = d as Drag & { parent: string | null; bid: string };
      live((q) => { const T = q.layers.find((l) => l.id === d.id) as RigLayer; T.skeleton!.bones.push({ id: N.bid, name: "Bone " + (T.skeleton!.bones.length + 1), parent: N.parent, head: d.w0 as [number, number], tail: [end[0], end[1]] }); }, true);
      return;
    }
    if (d.mode === "marquee" && marquee.current) {
      marquee.current.x1 = p.x; marquee.current.y1 = p.y; force((n) => n + 1);
      return;
    }
    if (d.mode === "pivot" || d.mode === "rignodes" || d.mode === "righandle") {
      const L = base.layers.find((l) => l.id === d.id) as RigLayer | undefined;
      if (!L) return;
      const cam = makeProjector(cameraStateAt(base.camera, t), base.width, base.height);
      const m = restAffine(L, placementOf(L, base, t), cam);
      if (!m) return;
      const [ax, ay] = invAff(m)(p.x, p.y);
      const st = useStore.getState();
      if (d.mode === "pivot") {
        const dx = ax - d.w0![0], dy = ay - d.w0![1];
        live((q) => {
          const T = q.layers.find((l) => l.id === d.id) as RigLayer | undefined;
          if (!T) return;
          const J = { ...T.joints };
          for (const k of st.pivotSel) if (L.joints[k]) J[k] = [L.joints[k][0] + dx, L.joints[k][1] + dy];
          T.joints = J;
          // custom skeleton: bone heads / tails (joined ends move together)
          if (T.skeleton && L.skeleton) for (const k of st.pivotSel) {
            const m2 = /^([ht]):(.+)$/.exec(k);
            const src = m2 && L.skeleton.bones.find((b) => b.id === m2[2]);
            if (!src) continue;
            const old = m2![1] === "h" ? src.head : src.tail, nw: [number, number] = [old[0] + dx, old[1] + dy];
            for (const b of T.skeleton.bones) {
              const ob = L.skeleton.bones.find((x) => x.id === b.id)!;
              if (Math.hypot(ob.head[0] - old[0], ob.head[1] - old[1]) < 1e-6) b.head = nw;
              if (Math.hypot(ob.tail[0] - old[0], ob.tail[1] - old[1]) < 1e-6) b.tail = nw;
            }
          }
        }, true);
      } else {
        live((q) => {
          const T = q.layers.find((l) => l.id === d.id) as RigLayer | undefined;
          if (!T) return;
          const fake = { paths: rigPartPaths(T, st.rigPart) } as ShapeLayer;
          if (d.mode === "rignodes") moveNodes(fake, st.nodeSel, ax - d.w0![0], ay - d.w0![1]);
          else setHandle(fake, d.hit!, ax, ay, e.altKey);
        }, true);
      }
      return;
    }
    if (d.mode === "shapemove" && d.w0) {
      const w = planePoint(base, t, p.x, p.y, d.z || 0);
      // 14E: keyed at the playhead when animated; a parallax layer moves by the drag scaled back to its own depth
      const B = findShape(base, d.id), f = B ? shapeVal(B, "scale", t) / (shapeAt(B, base, t).scale || 1) : 1;
      const gturn = B ? shapeAt(B, base, t).rotation - shapeVal(B, "rot", t) : 0;   // 14K: inside a turned group the move is un-turned
      const [ux, uy] = w ? unturn(w[0] - d.w0![0], w[1] - d.w0![1], gturn) : [0, 0];
      if (w) live((q) => { const T = findShape(q, d.id); if (T) { const ak = useStore.getState().autoKey; setShapeValAuto(T, "x", t, d.cx + ux * f, ak); setShapeValAuto(T, "y", t, d.cy + uy * f, ak); moveOthers(q, w[0] - d.w0![0], w[1] - d.w0![1]); } }, true);
      return;
    }
    if (d.mode === "shape" && d.w0) {
      if (!d.id && Math.hypot(dx, dy) < 3) return;
      const w = planePoint(base, t, p.x, p.y, 0);
      if (!w) return;
      if (!d.id) {
        const L = makeShapeLayer(s.tool, base, d.w0[0], d.w0[1], w[0], w[1], 0, e.shiftKey);
        d.id = L.id;
        live((q) => { q.layers.push(L); }, true);
        s.select(L.id);
      } else {
        const sh = shapeFromDrag(s.tool, d.w0[0], d.w0[1], w[0], w[1], e.shiftKey);
        live((q) => { const T = findShape(q, d.id); if (T) { T.x = sh.cx; T.y = sh.cy; T.paths = [sh.path]; } });
      }
      return;
    }
    if (d.mode === "penhandle") {
      const cur = findShape(useStore.getState().project, d.id);
      if (!cur || Math.hypot(dx, dy) < 3) return;
      const w = planePoint(base, t, p.x, p.y, d.z || 0);
      if (!w) return;
      const lp = worldToLocal(shapeAt(cur, useStore.getState().project, t), w[0], w[1]);
      live((q) => {
        const T = findShape(q, d.id)!; const path = T.paths[T.paths.length - 1]; const n = path.nodes[path.nodes.length - 1];
        n.ox = lp[0] - n.x; n.oy = lp[1] - n.y; n.ix = -n.ox; n.iy = -n.oy; n.smooth = true;
      });
      return;
    }
    if (d.mode === "nodes" && d.w0) {
      const L0 = findShape(base, d.id);
      if (!L0) return;
      const L = shapeAt(L0, base, t), w = planePoint(base, t, p.x, p.y, L.z);
      if (!w) return;
      const lp = worldToLocal(L, w[0], w[1]);
      live((q) => { const T = findShape(q, d.id); if (T) moveNodes(T, useStore.getState().nodeSel, lp[0] - d.w0![0], lp[1] - d.w0![1]); }, true);
      return;
    }
    if (d.mode === "handle" && d.hit) {
      const L0 = findShape(base, d.id);
      if (!L0) return;
      const L = shapeAt(L0, base, t), w = planePoint(base, t, p.x, p.y, L.z);
      if (!w) return;
      const lp = worldToLocal(L, w[0], w[1]);
      live((q) => { const T = findShape(q, d.id); if (T) setHandle(T, d.hit!, lp[0], lp[1], e.altKey); }, true);
      return;
    }
    if (d.mode === "width" && d.si !== undefined && d.wi !== undefined) {
      const L = findShape(base, d.id);
      const sp = L && screenPaths(base, t, L);
      if (!L || !sp) return;
      const st = L.appearance.items[d.si] as StrokeStyle;
      const f = flatten(sp.paths[0], 0.5), pt = pointAt(f, d.cx);
      const nd = (p.x - pt.x) * -pt.ty + (p.y - pt.y) * pt.tx;     // signed distance along the normal
      const m = Math.min(8, Math.abs(nd) / Math.max(0.5, (st.width * sp.s) / 2));
      live((q) => {
        const T = findShape(q, d.id)!; const ws = (T.appearance.items[d.si!] as StrokeStyle).widths; const wp = ws[d.wi!];
        if (!wp) return;
        if (e.altKey) { if (nd >= 0) wp.l = m; else wp.r = m; } else { wp.l = m; wp.r = m; }
        const S = T.appearance.items[d.si!] as StrokeStyle;
        if (S.widthKeys?.length) S.widthKeys = [...S.widthKeys.filter((k) => Math.abs(k.t - t) > 1e-3), { t, widths: S.widths.map((w) => ({ ...w })) }].sort((a, b) => a.t - b.t);
      }, true);
    }
  }
  function liveCamera(patch: Record<string, number>) {
    const t = useStore.getState().time;
    live((temp) => {
      for (const k of Object.keys(patch)) {
        const keys = (temp.camera.keys as Record<string, { t: number; v: number }[] | undefined>)[k];
        if (keys && keys.length) (temp.camera.keys as Record<string, unknown>)[k] = setStatic(keys, t, patch[k]);
        else (temp.camera.base as unknown as Record<string, number>)[k] = patch[k];
      }
    });
  }
  function onDouble(e: React.MouseEvent) {
    const s = useStore.getState();
    if (s.tool === "select" && !s.kitEdit) {
      // double-click a part: go inside it (its layers can be picked); double-click a layer
      // inside: edit that layer's points
      const p0 = toComp(e);
      const inner = s.kitScope ? kitPartAt(s.project, s.time, p0.x, p0.y, sc(), s.kitScope) : null;
      if (inner && inner.role) { s.setKitSel(inner); s.setKitTab("Layers"); ptSel.current = null; s.setKitEdit({ layer: inner.layer, part: inner.part, role: inner.role }); return; }
      const hp = kitPartAt(s.project, s.time, p0.x, p0.y, sc());
      if (hp) {
        s.select(hp.layer); s.setKitScope({ layer: hp.layer, part: hp.part });
        const sub = kitPartAt(s.project, s.time, p0.x, p0.y, sc(), { layer: hp.layer, part: hp.part });
        s.setKitSel(sub || hp);
        s.setKitTab("Layers");                              // its layer settings open in the side panel
        return;
      }
    }
    const L = shapeOf(s.project, s.selection);
    if (s.tool === "direct" && L) {
      const sp = screenPaths(s.project, s.time, L), p = toComp(e);
      if (sp) {
        const hit = pickNode(sp.paths, p.x, p.y, 7 / sc(), []);
        if (hit && hit.part === "node") { s.commit((q) => { const T = findShape(q, L.id); if (T) toggleSmooth(T, hit.pi, hit.ni); }); return; }
        const seg = pickSegment(sp.paths, p.x, p.y, 8 / sc());
        if (seg) { s.commit((q) => { const T = findShape(q, L.id); if (T) addNodeAt(T, seg.pi, seg.seg, seg.t); }); return; }
      }
    }
    if (s.tool === "pen") { pen.current = null; return; }
    if (s.tool === "select") { view.current = { ...view.current, zoom: 1, panX: 0, panY: 0 }; force((n) => n + 1); }
  }
  const wheelTimer = useRef<number | null>(null);
  function onWheel(e: React.WheelEvent) {
    const s = useStore.getState();
    if (s.cameraMode && s.viewCam) { s.setViewCam({ ...s.viewCam, dist: Math.max(30, s.viewCam.dist * (e.deltaY > 0 ? 1.1 : 1 / 1.1)) }); return; }
    if (s.cameraMode) {
      if (!drag.current) begin({ mode: "wheel", x: 0, y: 0, cx: 0, cy: 0 });
      const st = cameraStateAt(s.project.camera, s.time);
      liveCamera({ dist: Math.max(50, st.dist * (e.deltaY > 0 ? 1.08 : 1 / 1.08)) });
      if (wheelTimer.current) clearTimeout(wheelTimer.current);
      wheelTimer.current = window.setTimeout(finish, 300);
      return;
    }
    // zoom toward the cursor
    const v = view.current, r = cv.current!.getBoundingClientRect();
    const mx = e.clientX - r.left, my = e.clientY - r.top;
    const old = v.fit * v.zoom;
    v.zoom = Math.max(0.02, Math.min(64, v.zoom * (e.deltaY > 0 ? 1 / 1.12 : 1.12)));
    const nw = v.fit * v.zoom;
    const cx = (mx - v.ox) / old, cy = (my - v.oy) / old;      // comp point under the cursor stays put
    const baseX = (size.w - project.width * nw) / 2, baseY = (size.h - project.height * nw) / 2;
    v.panX = mx - cx * nw - baseX; v.panY = my - cy * nw - baseY;
    force((n) => n + 1);
  }

  const HINTS: Record<string, string> = {
    select: "Select (V): click to select · drag to move · click a part of the selected character to pose it (drag = rotate, hands/feet = IK, hips = position) · Esc = deselect part · Ctrl+drag = depth · Alt+drag = orbit the camera · G / R = move / rotate gizmo",
    direct: "Direct Select (A): drag points & handles · Shift+click multi · Alt+drag handle = break · double-click point = smooth/corner · double-click segment = add point · Delete = remove points",
    pen: "Pen (P): click = corner · drag = smooth · click first point to close · Enter/Esc = finish",
    rect: "Rectangle (M): drag · Shift = square", ellipse: "Ellipse (L): drag · Shift = circle", polygon: "Polygon (Y): drag from centre", star: "Star (S): drag from centre", line: "Line (\\): drag",
    gradient: "Gradient (G): select a shape (or a character, or a rig part in Edit pivots), then drag on it: start = first colour, end = last · Alt = radial · animated colours get a key at the playhead",
    width: "Width (Shift+W): drag on a stroke to widen/narrow at that point · Alt = one side · Delete point in the Appearance panel"
  };
  return (
    <div className={"viewport" + (cameraMode ? " cam" : "") + " tool-" + tool + (rigEdit ? " rigedit" : "")} ref={wrap} onMouseMove={(e) => { lastClient.current = { x: e.clientX, y: e.clientY }; }}>
      {addAt && <AddMenu style={{ left: addAt.x, top: addAt.y, right: "auto" }} onClose={() => setAddAt(null)} />}
      <canvas ref={cv} style={{ width: size.w, height: size.h }} onPointerDown={(e) => { if (e.buttons) try { cv.current?.setPointerCapture(e.pointerId); } catch { /* not capturable */ } }} onPointerCancel={() => { if (drag.current && !drag.current.mode.startsWith("modal")) finish(); }} onMouseDown={onDown} onMouseMove={(e) => { if (!drag.current) onMove(e); }} onContextMenu={(e) => e.preventDefault()} onWheel={onWheel} onDragOver={(e) => { if (LIBDRAG.current) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; } }} onDrop={(e) => {
        // a library object / effect dropped into the scene: placed where it was dropped
        const a = LIBDRAG.current; LIBDRAG.current = null;
        if (!a) return;
        e.preventDefault();
        const st = useStore.getState(), q = toComp(e as unknown as React.MouseEvent), w = planePoint(st.project, st.time, q.x, q.y, -10);
        st.addAsset(a, w || [q.x, q.y]);
      }} onDoubleClick={onDouble} />
      {selPart && !rigEdit && <PartCard view={view.current} hits={hits.current} />}
      <FaceOverlay />
      {(selKind === "facekit" || selKind === "face") && <Suspense fallback={null}><KitOverlay /></Suspense>}
      {viewCam && <div className="vp-free">
        <span>Free view</span>
        <button title="Put the shot camera here (keys it at the playhead when the camera is animated)" onClick={() => { const v = useStore.getState().viewCam!; useStore.getState().setCameraBase({ tx: v.tx, ty: v.ty, tz: v.tz, dist: v.dist, yaw: v.yaw, pitch: v.pitch, roll: v.roll, fov: v.fov }); }}>Camera to this view</button>
        <button onClick={() => useStore.getState().setCameraMode(false)}>Back to camera (C)</button>
      </div>}
      {drag.current?.mode === "modalB" && <div className="vp-modal-hint" style={{ position: "absolute", left: 12, top: 10, padding: "4px 10px", borderRadius: 6, background: "rgba(20,22,28,0.88)", color: "#fff", font: "600 13px system-ui", pointerEvents: "none", zIndex: 5 }}>{modalHint((drag.current as Drag & { op: "R" | "G" | "S" }).op, (drag.current as Drag & { axis?: Axis3 | null }).axis || null)}</div>}
      <div className="vp-hint">{kitEdit ? "Points: click a point to show its handles · drag · Alt+drag a handle breaks it · Alt+click a handle = no curve that side · Alt+click a point = corner / smooth · Shift = show hidden points · every drag is a path key at the playhead · Esc = back" : kitSelPart ? (kitScope ? "Inside " + "the part: click a layer (eyeball, lid, shadow…) · G move · R rotate · S scale (then X / Y = one direction) · Ctrl+click adds · double-click a layer = edit its points · Esc = back" : "Face part: G move · R rotate · S scale (then X / Y = one direction) · drag to move · Ctrl+click adds parts · double-click = go inside · Esc = back") : cameraMode ? "Free view: drag = orbit · Shift+drag = pan · wheel = dolly · the shot camera is not changed · C = back to the camera" : selPart && tool === "select" ? "Part selected: R = rotate rings (red bend · green open/turn · blue twist) · G = move arrows · then X/Y/Z = ring · click/Enter confirm · Esc cancel · drag the part = FK / IK · Alt+drag = orbit" : rigEdit ? (tool === "direct" ? "Edit points (A): pick a part in the Rig panel · drag points/handles · drag a box to select many · Shift = add · Delete = remove points" : "Edit pivots (V): drag a pivot · drag a box or Shift+click to select several and move them together · A = edit the selected part's points") : HINTS[tool]}</div>
    </div>
  );
}

function setStatic(keys: { t: number; v: number; ease?: string }[], t: number, v: number) {
  if (keys.length <= 1) return [{ t: 0, v, ease: keys[0]?.ease as never }];
  const out = keys.filter((k) => Math.abs(k.t - t) > 1e-4);
  out.push({ t, v, ease: "smooth" as never });
  return out.sort((a, b) => a.t - b.t) as never;
}

// rig part paths (art space) as one flat list, so path tools address them as "pi:ni"
export function rigPartPaths(L: RigLayer, partId: string | null): VPath[] {
  const part = L.parts.find((q) => q.id === partId);
  if (!part) return [];
  // editing a shape key: its points instead of the base drawing
  const se = useStore.getState().shapeEdit;
  const items = se && se.part === part.id ? part.shapeKeys?.find((k) => k.id === se.key)?.items || part.items : part.items;
  return items.flatMap((it) => (it.kind === "vector" ? it.paths : []));
}
// topmost rig part under a screen point (rest view)
function pickRigPart(L: RigLayer, m: number[], x: number, y: number, tol: number): string | null {
  for (let i = L.parts.length - 1; i >= 0; i--) {
    const part = L.parts[i];
    if (part.visible === false) continue;
    for (const it of part.items) {
      if (it.kind === "vector") {
        const sp = it.paths.map((q) => mapPath(q, (px, py) => [m[0] * px + m[2] * py + m[4], m[1] * px + m[3] * py + m[5]]));
        if (hitShape(sp, x, y, tol)) return part.id;
      } else {
        const q = invAff([m[0] * it.m[0] + m[2] * it.m[1], m[1] * it.m[0] + m[3] * it.m[1], m[0] * it.m[2] + m[2] * it.m[3], m[1] * it.m[2] + m[3] * it.m[3], m[0] * it.m[4] + m[2] * it.m[5] + m[4], m[1] * it.m[4] + m[3] * it.m[5] + m[5]])(x, y);
        if (q[0] >= 0 && q[1] >= 0 && q[0] <= it.w && q[1] <= it.h) return part.id;
      }
    }
  }
  return null;
}
function invAff(m: number[]) {
  const det = m[0] * m[3] - m[1] * m[2] || 1e-9;
  return (x: number, y: number): [number, number] => { const X = x - m[4], Y = y - m[5]; return [(m[3] * X - m[2] * Y) / det, (-m[1] * X + m[0] * Y) / det]; };
}
function drawRigNodes(ctx: CanvasRenderingContext2D, sp: VPath[], sel: string[], sc: number) {
  const px = 1 / sc;
  ctx.save();
  ctx.strokeStyle = "#3d9bff"; ctx.lineWidth = 1 * px;
  ctx.beginPath(); for (const q of sp) tracePath(ctx, q); ctx.stroke();
  sp.forEach((q, pi) => q.nodes.forEach((n, ni) => {
    const on = sel.includes(pi + ":" + ni);
    if (on) for (const [hx, hy] of [[n.ix, n.iy], [n.ox, n.oy]]) if (hx || hy) {
      ctx.beginPath(); ctx.moveTo(n.x, n.y); ctx.lineTo(n.x + hx, n.y + hy); ctx.stroke();
      ctx.beginPath(); ctx.arc(n.x + hx, n.y + hy, 3 * px, 0, Math.PI * 2); ctx.fillStyle = "#3d9bff"; ctx.fill();
    }
    ctx.fillStyle = on ? "#3d9bff" : "#fff";
    ctx.fillRect(n.x - 3.5 * px, n.y - 3.5 * px, 7 * px, 7 * px); ctx.strokeRect(n.x - 3.5 * px, n.y - 3.5 * px, 7 * px, 7 * px);
  }));
  ctx.restore();
}
function drawMarquee(ctx: CanvasRenderingContext2D, m: { x0: number; y0: number; x1: number; y1: number } | null, sc: number) {
  if (!m) return;
  ctx.save();
  ctx.strokeStyle = "#3d9bff"; ctx.fillStyle = "#3d9bff22"; ctx.lineWidth = 1 / sc; ctx.setLineDash([4 / sc, 3 / sc]);
  ctx.fillRect(Math.min(m.x0, m.x1), Math.min(m.y0, m.y1), Math.abs(m.x1 - m.x0), Math.abs(m.y1 - m.y0));
  ctx.strokeRect(Math.min(m.x0, m.x1), Math.min(m.y0, m.y1), Math.abs(m.x1 - m.x0), Math.abs(m.y1 - m.y0));
  ctx.restore();
}

// bones and pivots of the rig being built (drawn over the art as drawn)
const SIDE_COL: Record<string, string> = { R: "#3d9bff", L: "#ff7a3d" };
function drawRigOverlay(ctx: CanvasRenderingContext2D, h: CharHit | undefined, sc: number, sel: string[] = []) {
  if (!h) return;
  const J = h.joints;
  ctx.save();
  ctx.lineCap = "round";
  for (const b of BONES) {
    if (b.chain || !J[b.a] || !J[b.b]) continue;
    ctx.strokeStyle = b.side ? SIDE_COL[b.side] : "#2ecc71";
    ctx.lineWidth = 3 / sc; ctx.globalAlpha = 0.8;
    ctx.beginPath(); ctx.moveTo(J[b.a].x, J[b.a].y); ctx.lineTo(J[b.b].x, J[b.b].y); ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.font = `${11 / sc}px Segoe UI, sans-serif`;
  for (const [k, q] of Object.entries(J)) {
    const side = /[RL]$/.test(k) && k !== "hip" ? k.slice(-1) : "";
    ctx.fillStyle = side ? SIDE_COL[side] : "#2ecc71";
    ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.5 / sc;
    ctx.beginPath(); ctx.arc(q.x, q.y, (sel.includes(k) ? 7.5 : 5.5) / sc, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    if (sel.includes(k)) { ctx.save(); ctx.strokeStyle = "#ffd34d"; ctx.lineWidth = 2.5 / sc; ctx.beginPath(); ctx.arc(q.x, q.y, 10 / sc, 0, Math.PI * 2); ctx.stroke(); ctx.restore(); }
    ctx.fillStyle = "#111";
    ctx.fillText(JOINT_LABEL[k] || k, q.x + 8 / sc, q.y - 6 / sc);
  }
  ctx.restore();
}

// highlight of the selected body part (+ pins)
function drawPartHighlight(ctx: CanvasRenderingContext2D, h: CharHit | undefined, part: string, rig: boolean, pins: string[], sc: number) {
  const def = PART[part];
  if (!h || !def) return;
  const sg = partSeg(def, h.joints, rig);
  if (!sg) return;
  ctx.save();
  ctx.lineCap = "round"; ctx.strokeStyle = "#ff7a3d"; ctx.globalAlpha = 0.55; ctx.lineWidth = 14 / sc;
  ctx.beginPath(); ctx.moveTo(sg[0].x, sg[0].y); ctx.lineTo(sg[1].x + 0.01, sg[1].y); ctx.stroke();
  ctx.globalAlpha = 1; ctx.fillStyle = "#ff7a3d"; ctx.strokeStyle = "#fff"; ctx.lineWidth = 2 / sc;
  for (const q of [sg[0], sg[1]]) { ctx.beginPath(); ctx.arc(q.x, q.y, 6 / sc, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
  if (def.id === "head" && !rig) { const r = Math.hypot(sg[1].x - sg[0].x, sg[1].y - sg[0].y); ctx.strokeStyle = "#ff7a3d"; ctx.lineWidth = 3 / sc; ctx.beginPath(); ctx.arc(sg[1].x, sg[1].y, r, 0, Math.PI * 2); ctx.stroke(); }
  // pins
  ctx.font = `${16 / sc}px Segoe UI Emoji, sans-serif`;
  for (const pn of pins) {
    const d = PART[pn];
    const q = d && partSeg(d, h.joints, rig);
    if (q) ctx.fillText("📌", q[1].x - 6 / sc, q[1].y - 8 / sc);
  }
  ctx.restore();
}

// ------------------------------------------------------------ gradient tool
export interface GradTarget { kind: "shape" | "rigpart" | "head" | "body"; id: string; part?: string; item: number; box: { x0: number; y0: number; x1: number; y1: number }; p0?: [number, number] }
function gradientTarget(P: Project, t: number, sel: string | null, rigEdit: string | null, rigPart: string | null, hits: CharHit[], x: number, y: number): GradTarget | null {
  const L = P.layers.find((l) => l.id === sel);
  if (!L) return null;
  if (L.kind === "shape") {
    const sp = screenPaths(P, t, L);
    if (!sp) return null;
    let item = L.appearance.items.findIndex((i) => i.kind === "fill");
    if (item < 0) item = -1;
    return { kind: "shape", id: L.id, item, box: bboxOf(sp.paths) };
  }
  if (L.kind === "rig" && rigEdit === L.id && rigPart) {
    const part = L.parts.find((q) => q.id === rigPart);
    const m = restAffine(L, placementOf(L, P, t), makeProjector(cameraStateAt(P.camera, t), P.width, P.height));
    if (!part || !m) return null;
    const items = part.items.map((it, i) => ({ it, i })).filter((q) => q.it.kind === "vector");
    if (!items.length) return null;
    // the shape under the mouse (else the biggest filled one)
    const boxes = items.map((q) => ({ i: q.i, fill: (q.it as VecItem).appearance.items.some((a) => a.kind === "fill"), b: bboxOf((q.it as VecItem).paths.map((pp) => mapPath(pp, (px, py) => [m[0] * px + m[2] * py + m[4], m[1] * px + m[3] * py + m[5]]))) }));
    const inside = boxes.filter((q) => q.fill && x >= q.b.x0 && x <= q.b.x1 && y >= q.b.y0 && y <= q.b.y1).sort((a, b) => (a.b.x1 - a.b.x0) * (a.b.y1 - a.b.y0) - (b.b.x1 - b.b.x0) * (b.b.y1 - b.b.y0));
    const pick = inside[0] || boxes.filter((q) => q.fill).sort((a, b) => (b.b.x1 - b.b.x0) * (b.b.y1 - b.b.y0) - (a.b.x1 - a.b.x0) * (a.b.y1 - a.b.y0))[0] || boxes[0];
    return { kind: "rigpart", id: L.id, part: rigPart, item: pick.i, box: pick.b };
  }
  if (L.kind === "character") {
    const h = hits.find((q) => q.id === L.id);
    if (!h) return null;
    const H = h.joints.headC, N = h.joints.neckTop, R = Math.hypot(H.x - N.x, H.y - N.y);
    if (Math.hypot(x - H.x, y - H.y) <= R * 1.15) return { kind: "head", id: L.id, item: 0, box: { x0: H.x - R, y0: H.y - R, x1: H.x + R, y1: H.y + R } };
    const tp = torsoPath(h.joints.hip, h.joints.chest, L.look.bodyStyle || 0);
    if (tp) return { kind: "body", id: L.id, item: 0, box: bboxOf([tp]) };
  }
  return null;
}
function bboxOf(paths: VPath[]) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of paths) for (const n of p.nodes) { x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y); x1 = Math.max(x1, n.x); y1 = Math.max(y1, n.y); }
  return { x0, y0, x1, y1 };
}
function gradOf(old: Paint, p0: [number, number], p1: [number, number], radial: boolean): Paint {
  const stops = old.type === "solid" ? [{ o: 0, c: old.color }, { o: 1, c: mixColor(old.color, old.color.toLowerCase() === "#ffffff" ? "#ff9a8a" : "#000000", 0.45) }] : old.stops;
  const type = radial ? "radial" : old.type === "solid" ? "linear" : old.type;
  return { type, angle: (Math.atan2(p1[1] - p0[1], p1[0] - p0[0]) * 180) / Math.PI, stops, p0, p1 };
}
// writes the gradient into the target (into the key at the playhead when the paint is animated)
function applyGradient(q: Project, g: GradTarget, p0: [number, number], p1: [number, number], radial: boolean, t: number) {
  const L = q.layers.find((l) => l.id === g.id);
  if (!L) return;
  const setPaint = (cur: Paint, keys: PaintKey[] | undefined, put: (p: Paint, k: PaintKey[] | undefined) => void) => {
    const now = paintAt(cur, keys, t), np = gradOf(now, p0, p1, radial);
    if (keys?.length) put(cur, [...keys.filter((k) => Math.abs(k.t - t) > 1e-3), { t, paint: np, ease: "smooth" as const }].sort((a, b) => a.t - b.t));
    else put(np, keys);
  };
  if (g.kind === "shape" && L.kind === "shape") {
    if (g.item < 0) { L.appearance.items.unshift(newFill("#ffffff")); g.item = 0; }
    const f = L.appearance.items[g.item] as FillStyle;
    setPaint(f.paint, f.paintKeys, (pp, k) => { f.paint = pp; f.paintKeys = k; });
  } else if (g.kind === "rigpart" && L.kind === "rig") {
    const it = L.parts.find((x) => x.id === g.part)?.items[g.item];
    if (!it || it.kind !== "vector") return;
    let f = it.appearance.items.find((a) => a.kind === "fill") as FillStyle | undefined;
    if (!f) { f = newFill("#ffffff"); it.appearance.items.unshift(f); }
    const F = f;
    setPaint(F.paint, F.paintKeys, (pp, k) => { F.paint = pp; F.paintKeys = k; });
  } else if (L.kind === "character") {
    const lk = L.look;
    if (g.kind === "head") setPaint(lk.headPaint || { type: "solid", color: lk.headFill }, lk.headPaintKeys, (pp, k) => { lk.headPaint = pp; lk.headPaintKeys = k; });
    else setPaint(lk.bodyPaint || { type: "solid", color: lk.bodyFill || "#ffffff" }, lk.bodyPaintKeys, (pp, k) => { lk.bodyPaint = pp; lk.bodyPaintKeys = k; });
  }
}

// G mode: arrows to move along one axis (X red, Y green, Z blue = depth) + a square for free moves
const ARROW = 52;
function moveGizmoHit(G: { x: number; y: number }, axes: string, x: number, y: number, sc: number, size = 1, ang = 0): "x" | "y" | "z" | "free" | null {
  const L = (ARROW * size) / sc, tol = (8 + 2 * size) / sc;
  // into the arrows' own frame (local arrows are turned with the bone)
  const dx = x - G.x, dy = y - G.y, c = Math.cos(-ang), s = Math.sin(-ang), lx = dx * c - dy * s, ly = dx * s + dy * c;
  if (Math.abs(lx) < tol && Math.abs(ly) < tol) return "free";
  if (Math.abs(ly) < tol && lx > 0 && lx < L + tol) return "x";
  if (Math.abs(lx) < tol && ly < 0 && ly > -L - tol) return axes.includes("Z") ? "z" : "y";
  return null;
}
function drawMoveGizmo(ctx: CanvasRenderingContext2D, x: number, y: number, sc: number, axes: "XY" | "XZ", size = 1, ang = 0) {
  const L = (ARROW * size) / sc, h = (9 + 3 * size) / sc;
  ctx.save(); ctx.lineWidth = (2 + 1.2 * size) / sc; ctx.lineCap = "round";
  ctx.translate(x, y); ctx.rotate(ang); ctx.translate(-x, -y);
  const arrow = (dx: number, dy: number, c: string, lab: string) => {
    ctx.strokeStyle = c; ctx.fillStyle = c;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + dx * L, y + dy * L); ctx.stroke();
    const ex = x + dx * (L + h), ey = y + dy * (L + h);
    ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(x + dx * L - dy * h * 0.6, y + dy * L + dx * h * 0.6); ctx.lineTo(x + dx * L + dy * h * 0.6, y + dy * L - dx * h * 0.6); ctx.closePath(); ctx.fill();
    ctx.font = `bold ${11 / sc}px Segoe UI, sans-serif`; ctx.fillText(lab, ex + 4 / sc, ey - 2 / sc);
  };
  arrow(1, 0, "#ff4d5e", "X");
  arrow(0, -1, axes === "XZ" ? "#4d8dff" : "#5ed15e", axes === "XZ" ? "Z" : "Y");
  ctx.fillStyle = "rgba(255,255,255,.85)"; ctx.strokeStyle = "#111"; ctx.lineWidth = 1.5 / sc;
  const b = (4 + 2 * size) / sc;
  ctx.fillRect(x - b, y - b, 2 * b, 2 * b); ctx.strokeRect(x - b, y - b, 2 * b, 2 * b);
  ctx.restore();
}
function drawBoneGizmo(ctx: CanvasRenderingContext2D, kind: BoneGizmoKind, H: ReturnType<typeof boneHandles>, sc: number, active: boolean, axis: Axis3 | null = null, size = 1) {
  ctx.save(); ctx.lineCap = "round"; ctx.lineWidth = (active ? 4 : 2.5) / sc;
  if (kind === "rotate") {
    // 14O: three rings, red X (turns about the horizontal axis), green Y (vertical axis), blue Z (the view axis); the one in use is bright, the others dim
    for (const a of ["x", "y", "z"] as Axis3[]) {
      const { rx, ry } = ringShape(a, H.ringR); ctx.strokeStyle = AXIS_COLOR[a]; ctx.globalAlpha = axis && axis !== a ? 0.3 : 0.95; ctx.lineWidth = (axis === a ? 5 : 2.5) / sc;
      ctx.beginPath(); ctx.ellipse(H.head.x, H.head.y, rx, ry, 0, 0, Math.PI * 2); ctx.stroke();
    }
  } else if (kind === "scale") {
    ctx.strokeStyle = ctx.fillStyle = "#ffb43d"; ctx.beginPath(); ctx.moveTo(H.head.x, H.head.y); ctx.lineTo(H.tail.x, H.tail.y); ctx.stroke();
    const b = 6 / sc; ctx.fillRect(H.tail.x - b, H.tail.y - b, 2 * b, 2 * b);
  } else {
    drawMoveGizmo(ctx, H.tail.x, H.tail.y, sc, "XY", 1, 0);
    const z = zHandle(H.tail, sc, size), b = 6 / sc;       // 14O: the blue Z handle (depth)
    ctx.strokeStyle = ctx.fillStyle = AXIS_COLOR.z; ctx.globalAlpha = axis === "z" ? 1 : 0.85; ctx.lineWidth = 2 / sc;
    ctx.beginPath(); ctx.moveTo(H.tail.x, H.tail.y); ctx.lineTo(z.x, z.y); ctx.stroke(); ctx.fillRect(z.x - b, z.y - b, 2 * b, 2 * b);
  }
  ctx.globalAlpha = 1; ctx.fillStyle = "#fff"; ctx.strokeStyle = "#111"; ctx.lineWidth = 1.5 / sc;
  ctx.beginPath(); ctx.arc(H.head.x, H.head.y, 4 / sc, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.restore();
}
function drawGizmo(ctx: CanvasRenderingContext2D, g: Gizmo, sc: number, active: string | null, size = 1) {
  ctx.save();
  ctx.lineCap = "round";
  for (const r of g.rings) {
    ctx.strokeStyle = r.color; ctx.globalAlpha = active && active !== r.track ? 0.35 : 0.95;
    ctx.lineWidth = ((active === r.track ? 4 : 2.5) + size) / sc;
    ctx.beginPath(); r.pts.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y))); ctx.stroke();
    const top = r.pts.reduce((b, q) => (q.y < b.y ? q : b), r.pts[0]);
    if (top) { ctx.globalAlpha = 1; ctx.fillStyle = r.color; ctx.font = `bold ${11 / sc}px Segoe UI, sans-serif`; ctx.fillText(r.key, top.x + 4 / sc, top.y - 3 / sc); }
  }
  ctx.globalAlpha = 1; ctx.fillStyle = "#fff"; ctx.strokeStyle = "#111"; ctx.lineWidth = 1.5 / sc;
  ctx.beginPath(); ctx.arc(g.pivot.x, g.pivot.y, 4 / sc, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.restore();
}

// custom skeleton overlay: bones as tapered shapes, joints as dots
function pickBone(J: Record<string, { x: number; y: number }>, bones: SkBone[], x: number, y: number, tol: number): string | null {
  let best: string | null = null, bd = tol;
  for (const b of bones) {
    const a = J["h:" + b.id], c = J["t:" + b.id];
    if (!a || !c) continue;
    const dx = c.x - a.x, dy = c.y - a.y, l2 = dx * dx + dy * dy || 1;
    const u = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / l2));
    const d = Math.hypot(x - (a.x + dx * u), y - (a.y + dy * u)) - (u > 0.85 ? tol * 0.3 : 0);   // tips win (IK)
    if (d < bd) { bd = d; best = "bone:" + b.id; }
  }
  return best;
}
function drawSkeleton(ctx: CanvasRenderingContext2D, h: CharHit | undefined, bones: SkBone[], sc: number, sel: string | null, pivotSel: string[], edit: boolean) {
  if (!h) return;
  ctx.save();
  for (const b of bones) {
    const a = h.joints["h:" + b.id], c = h.joints["t:" + b.id];
    if (!a || !c) continue;
    const on = sel === "bone:" + b.id, L = Math.hypot(c.x - a.x, c.y - a.y) || 1, nx = -(c.y - a.y) / L, ny = (c.x - a.x) / L, w = Math.min(10 / sc, L * 0.12);
    const col = on ? "#ff7a3d" : b.ik ? "#c792ff" : b.elastic ? "#5fd35f" : b.wave ? "#4dd0e1" : "#3d9bff";
    ctx.globalAlpha = edit ? 0.85 : 0.6;
    ctx.fillStyle = col; ctx.strokeStyle = "#fff"; ctx.lineWidth = 1 / sc;
    const mx = a.x + (c.x - a.x) * 0.2, my = a.y + (c.y - a.y) * 0.2;
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(mx + nx * w, my + ny * w); ctx.lineTo(c.x, c.y); ctx.lineTo(mx - nx * w, my - ny * w); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.globalAlpha = 1;
    for (const [k, q] of [["h:" + b.id, a], ["t:" + b.id, c]] as [string, { x: number; y: number }][]) {
      ctx.fillStyle = pivotSel.includes(k) ? "#ffd34d" : "#fff"; ctx.strokeStyle = col; ctx.lineWidth = 1.5 / sc;
      ctx.beginPath(); ctx.arc(q.x, q.y, (edit ? 4.5 : 3) / sc, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    if (edit || on) { ctx.fillStyle = "#111"; ctx.font = `${10 / sc}px Segoe UI, sans-serif`; ctx.fillText(b.name, mx + nx * (w + 3 / sc), my + ny * (w + 3 / sc)); }
  }
  ctx.restore();
}

// transparency checkerboard as one cached pattern (instead of hundreds of rects per frame)
let CHECK: { ctx: CanvasRenderingContext2D; pat: CanvasPattern } | null = null;
function checker(ctx: CanvasRenderingContext2D): CanvasPattern | string {
  if (CHECK && CHECK.ctx === ctx) return CHECK.pat;
  const t = document.createElement("canvas"); t.width = t.height = 80;
  const g = t.getContext("2d")!;
  g.fillStyle = "#ccc"; g.fillRect(0, 0, 80, 80); g.fillStyle = "#eee"; g.fillRect(0, 0, 40, 40); g.fillRect(40, 40, 40, 40);
  const pat = ctx.createPattern(t, "repeat");
  if (!pat) return "#ccc";
  CHECK = { ctx, pat };
  return pat;
}

