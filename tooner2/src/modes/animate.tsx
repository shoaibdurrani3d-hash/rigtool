// Animate mode (V6 / V6b, Cartoon Animator's animation tools): ▦ FFD Editor (lattice keys, falloff, presets, clips, Spring on FFD),
// 🦴 Bone Editor (free bones + pins on any object or part), 🤸 Pose bones (FK / IK / move / stretch keys), 🌀 Spring Editor (spring
// groups, presets, templates, a Null + live drag), 🎭 Character Mask (a picture cut into parts by painted masks). The timeline (under
// the canvas) plays it all; scrubbing, playback and export agree.
import { ActingPanel } from "../ui/actingPanel";
import { AnimalPanel } from "../ui/animalPanel";
import { ContactPanel } from "../ui/contactPanel";
import { SpringPart, openSpring } from "../ui/springPart";
import { PartPanel } from "../ui/partPanel";
import { View3D } from "../ui/view3d";
import { Fb3dPanel } from "../ui/fbHumanUI";
import { GuideButton } from "../ui/guideView";
import { useApp } from "../ui/store";
import { ffdTool, FfdPanel } from "../ui/ffdEditor";
import { boneEditTool, BonePanel, BoneCanvasUI } from "../ui/boneEditor";
import { MotionKeyPanel } from "../ui/motionKey";
import { springTool, SpringPanel } from "../ui/springEditor";
import { AddImageDialog, layerMaskTool, LayerMaskPanel } from "../ui/layerMask";
import { LayerManagerPanel } from "../ui/layerManager";
import { SpringLibraryPanel } from "../ui/springLibrary";
import { FClipLibraryPanel } from "../ui/fclipLibrary";
import { lifecycle } from "./placeholder";
import type { ModeModule } from "./registry";
import { deformTools, drawTools } from "./drawTools";
import { DrawToolOptions } from "./drawToolPanel";
import { PadStage } from "../ui/padStage";
import { wm, registerEditors, registerOverlays } from "../ui/editorWindows";
import { faceChar, FaceKeyPanel, faceKeyTool } from "../ui/faceKeys";
import { openExprMaker } from "../ui/exprMaker";
import { MotionPilotPanel, motionPilotTool } from "../ui/motionPilot";
import { FacePuppetPanel, facePuppetTool } from "../ui/facePuppet";
import { HeadTurnPanel, headTurnTool } from "../ui/headTurn";
import { LipsPanel } from "../ui/lips";
import { MotionClipPanel } from "../ui/motionClipUI";
import { RigKeyPanel } from "../ui/rigKeyEditor";
import { poseAnyTool } from "../ui/poseAny";
import { SmootherPanel } from "../ui/smoother";
import { ItemsPanel } from "../ui/itemsPanel";

// P1: the editors are windows (owner 2026-12-10: separate FLOATING windows like Cartoon Animator; dock / float / close them yourself - Esc never closes them)
registerEditors("animate", [
  { id: "ffd", title: "FFD Editor", icon: "▦", guide: "ffd-modify", Body: () => <FfdPanel />, at: "left" },
  { id: "fbones", title: "Bone Editor", icon: "🦴", guide: "fb-tools", Body: () => <BonePanel />, at: "left" },
  { id: "fpose", title: "Motion Key Editor", icon: "🤸", guide: "fb-pose", Body: () => <MotionKeyPanel />, at: "left" },      // P6: the Pose bones tool's panel = Cartoon Animator's Motion Key Editor
  { id: "spring", title: "Spring Editor", icon: "🌀", guide: "spring-editor", Body: () => <SpringPanel />, at: "mid" },
  { id: "cmask", title: "Mask Editor", icon: "🎭", guide: "char-mask", Body: () => <LayerMaskPanel />, at: "mid" },
  // F4: Cartoon Animator's Face Key Editor (Ctrl+K) and Face Puppet, for a head made from your own layers (Character › Face, F1-F3)
  { id: "fke", title: "Face Key Editor", icon: "😀", guide: "an-facekey", Body: () => <FaceKeyPanel />, at: "left", w: 330, h: 700 },
  { id: "hturn", title: "Head Turn", icon: "🎯", guide: "an-headturn", Body: () => <HeadTurnPanel />, at: "left", off: [52, 52], w: 300, h: 330 },      // F4: the head-turn gizmo on the canvas
  { id: "lips", title: "Voice & Lips", icon: "👄", guide: "an-lips", Body: () => <LipsPanel />, tool: false, at: "right", off: [-88, 72], rail: true, w: 330, h: 640 },      // F5: Cartoon Animator's Voice Clip / Lips tracks
  { id: "fpup", title: "Face Puppet", icon: "🎎", guide: "an-facepuppet", Body: () => <FacePuppetPanel />, at: "left", off: [26, 26], w: 330, h: 620 },
  { id: "pilot", title: "Motion Pilot", icon: "🕹", guide: "an-pilot", Body: () => <MotionPilotPanel />, at: "left", off: [34, 34], w: 340, h: 760 },      // MP-1: Cartoon Animator's Motion Pilot (puppet anything with the mouse)
  // F8: Cartoon Animator's facial motion library (Content Manager): ready-made + your saved facial clips, onto a character at the playhead
  // 3D-4: the picked motion clip's settings (Cartoon Animator's motion clip: speed, loop, trim, blend, align, break, flatten)
  { id: "mke", title: "2D Motion Key Editor", icon: "🤸", guide: "ch-mke", Body: () => <RigKeyPanel />, tool: false, at: "right", off: [-150, 60], rail: true, w: 470, h: 760 },      // 3D-6: Cartoon Animator's 2D Motion Key Editor for rigged characters (Shift+K)
  { id: "sprffd", title: "Spring · FFD", icon: "🌀", guide: "ch-spring", Body: () => <SpringPart />, tool: false, at: "right", off: [-70, 70], rail: true, w: 380, h: 640 },      // on the whole body or on picked parts of an animated character
  { id: "part", title: "Part", icon: "🧩", guide: "ch-part", Body: () => <PartPanel />, tool: false, at: "right", off: [-40, 40], rail: true, w: 400, h: 800 },      // any part of a character at any frame: replace, edit, flip, order, move, turn, scale
  { id: "items", title: "Items", icon: "🎒", guide: "ch-items", Body: () => <ItemsPanel />, tool: false, at: "right", off: [-50, 50], rail: true, w: 400, h: 780 },
  { id: "acting", title: "Acting", icon: "🎭", guide: "an-acting", Body: () => <ActingPanel />, tool: false, at: "right", off: [-80, 50], rail: true, w: 420, h: 820 },      // a row of poses with timing: wind-up, overshoot, limbs follow, moving hold
  { id: "animals", title: "Animals", icon: "🐾", guide: "ch-animals", Body: () => <AnimalPanel />, tool: false, at: "right", off: [-120, 70], rail: true, w: 420, h: 760 },      // ready animals and what they do (walk, trot, run, sit, lie down, eat…)
  { id: "contact", title: "Contact", icon: "🤝", guide: "an-contact", Body: () => <ContactPanel />, tool: false, at: "right", off: [-60, 60], rail: true, w: 400, h: 640 },      // a hand holds on to another character or an object: handshake, hug, hand on a shoulder      // what a character carries: any art on any bone, from the back into the hand at a frame
  { id: "pads", title: "Puppet Stage", icon: "🎛", guide: "an-pads", Body: () => <PadStage />, tool: false, at: "right", off: [-90, 40], rail: true, w: 380, h: 620 },      // E8: keys of the keyboard that act: faces, poses, motions, shots, sounds
  { id: "smooth", title: "Smoother", icon: "✨", guide: "smoother", Body: () => <SmootherPanel />, tool: false, at: "right", off: [-60, 60], rail: true, w: 330, h: 330 },
  { id: "mclip", title: "Motion clip", icon: "🎞", guide: "an-mclips", Body: () => <MotionClipPanel />, tool: false, at: "right", off: [-110, 90], rail: true, w: 320, h: 640 },
  { id: "fb3d", title: "3D Motion (free bones)", icon: "🎥", guide: "fb-3d", Body: () => <Fb3dPanel />, tool: false, at: "right", off: [-380, 50], rail: true, w: 340, h: 680 },      // 3D-B: 3D motion on a free-bone character
  { id: "v3d", title: "3D View", icon: "🧊", guide: "an-3dview", Body: () => <View3D />, tool: false, at: "right", off: [-450, 60], rail: true, w: 340, h: 470 },      // 3D-9: the 3D stage from above (depth)
  { id: "fclib", title: "Facial Clip Library", icon: "🎬", guide: "an-fcliplib", Body: () => <FClipLibraryPanel />, tool: false, at: "right", off: [-66, 54], rail: true, w: 310, h: 600 },
  // P2: the Layer Manager is a window, not a tool (floating on the right of the canvas; 🗂 on the rail; opens with the Bone Editor the first time)
  { id: "lmgr", title: "Layer Manager", icon: "🗂", guide: "layer-manager", Body: () => <LayerManagerPanel />, tool: false, at: "right", rail: true, opensWith: ["fbones"], w: 320, h: 600 },
  // P3 step 4: the Spring Library (14 templates + 14 samples to drag onto the canvas) - over the right side bar like the Layer Manager, a
  // little below / left of it so both stay reachable (the canvas stays clear; 📚 / 🗂 on the rail bring either to the front); opens with
  // the Spring Editor the first time
  { id: "slib", title: "Spring Library", icon: "📚", guide: "spring-library", Body: () => <SpringLibraryPanel />, tool: false, at: "right", off: [-44, 36], rail: true, opensWith: ["spring"], w: 300, h: 540 },
]);
registerOverlays("animate", [BoneCanvasUI, AddImageDialog]);      // P3: the toolbar at the selected bone + its right-click menu; the Add Image dialog

function Panel() {
  const tool = useApp((s) => s.tool);
  const opts = DrawToolOptions({ tool }); if (opts) return opts;
  return <>
    <h4><GuideButton id="animate" />Animate</h4>
    <p className="dim">Select an object, then pick a tool:</p>
    <div className="col anim-start">
      <button data-open-pads title="Act with the keyboard: every key is a face, a pose, a motion, a camera cut or a sound; record it while the timeline plays" onClick={() => wm.open("pads", false)}>🎛 Puppet Stage - act with the keys: faces, poses, motions, camera, sounds</button>
      <button data-open-spring title="After you animated a character: spring or FFD on the whole body, or on the parts you picked" onClick={() => openSpring()}>🌀 Spring · ▦ FFD on a character (Alt+W) - whole body or picked parts, on top of its motion</button>
      <button onClick={() => useApp.getState().setTool("ffd")}>▦ FFD Editor (F) - bend it with a lattice, presets, clips</button>
      <button onClick={() => useApp.getState().setTool("fbones")}>🦴 Bone Editor (Shift+B) - put bones and pins on it</button>
      <button onClick={() => useApp.getState().setTool("fpose")}>🤸 Motion Key Editor (P) - pose a character or any bones (FK / IK keys, lock a hand / foot, layer order keys)</button>
      <button onClick={() => useApp.getState().setTool("spring")}>🌀 Spring Editor (Shift+S) - springs on the bones, templates, drag to try</button>
      <button onClick={() => useApp.getState().setTool("cmask")}>🎭 Mask Editor (Shift+M) - mask a picture layer (Duplicate Layer + Remove Background)</button>
      <button data-open-fke title="Expressions, templates, eyes, head: keys at the playhead (Cartoon Animator's Face Key Editor)" onClick={() => useApp.getState().setTool("fke")}>😀 Face Key Editor (Ctrl+K) - happy, angry, blink, eyes, head turn: keys</button>
      <button data-open-expr title="The Face Creator's sliders for eyes, brows, nose and mouth: make an expression, it is saved in the Face Key Editor" onClick={() => openExprMaker(faceChar(useApp.getState().doc.scene))}>😀 Make an expression - sliders for eyes, brows, nose, mouth</button>
      <button data-open-fpup title="The mouse moves the face; record it as a facial clip (Cartoon Animator's Face Puppet)" onClick={() => useApp.getState().setTool("fpup")}>🎎 Face Puppet (Ctrl+U) - move the mouse and the face acts; record it</button>
      <button data-open-lips onClick={() => wm.open("lips")}>👄 Voice &amp; Lips - lip-sync from a voice or from typed words</button>
      <button data-open-smooth onClick={() => wm.open("smooth", false)}>✨ Smoother - clean shapes, even lines and a calmer motion for the characters</button>
    </div>
    <p className="dim">Open the timeline (under the canvas) to see the keys; Space plays.</p>
  </>;
}
const mode: ModeModule = {
  id: "animate",
  tools: [
    { id: "select", label: "Select", key: "V", group: "Select", hint: "Select and move objects" },
    ...drawTools(undefined, {}, { pen: null, paintbrush: null }),      // K4: the same Draw · Paint · Deform as every mode (P / Shift+B stay Pose bones / Free bones here)
    ...deformTools(),
    { id: "ffd", icon: "▦", label: "FFD Editor", key: "F", group: "Deform", hint: "A lattice round the object: drag points (falloff bends round them), W / E / T move / rotate / scale, M mirror, R reset, A average, 1-6 presets; every edit is a key at the playhead", handler: ffdTool },
    { id: "fbones", label: "Bone Editor", key: "Shift+B", group: "Bones", hint: "Free bones (Cartoon Animator's Bone Editor): Add Bone click, click... = a chain; Add Pin holds an area; Connect, Insert, Reduce, Mirror, Duplicate; Preview tries FK / IK", handler: boneEditTool },
    { id: "fpose", label: "Motion Key Editor", key: "P", group: "Bones", hint: "Drag a bone to turn it (tip = IK), Alt = move, Shift = stretch; keys at the playhead; lock a bone, exact values and layer order keys in its window. A rigged character: drag a hand / foot (IK), any other bone, or the hips", handler: poseAnyTool },
    { id: "spring", label: "Spring Editor", key: "Shift+S", group: "Bones", hint: "Spring groups on the bones (presets, bounciness, speed, gravity, limits, stretch / squash), 14 templates, a Null to drag; Preview = drag it and see the springs live", handler: springTool },
    { id: "fke", icon: "😀", label: "Face Key Editor", key: "Ctrl+K", group: "Bones", hint: "Face Key Editor: pick features on the face dummy and drag in its pane, templates, detail sliders, head turn / tilt, Transform / Deform one feature - keys at the playhead", handler: faceKeyTool },
    { id: "hturn", icon: "🎯", label: "Head Turn", key: "H", group: "Bones", hint: "Head turn gizmo (360 heads): drag the blue dot = turn / look up-down, the orange handle = tilt; double-click = front; keys at the playhead", handler: headTurnTool },
    { id: "fpup", icon: "🎎", label: "Face Puppet", key: "Ctrl+U", group: "Bones", hint: "Face Puppet: a preset (Talk, Laugh...) or picked features follow the mouse; Space = preview, Ctrl+Enter = record keys while the timeline plays", handler: facePuppetTool },
    { id: "pilot", icon: "🕹", label: "Motion Pilot", key: "Ctrl+M", group: "Bones", hint: "Motion Pilot: puppet the selected character or object with the mouse - Space = preview, ● Record then Space = a take (transform keys + one 🕹 Puppet Clip)", handler: motionPilotTool },
    { id: "cmask", label: "Mask Editor", key: "Shift+M", group: "Bones", hint: "Cartoon Animator's Mask Editor on a picture layer: Brush hides, Eraser brings back, Lasso, Magic Wand; Remove Background cuts the layer out of the one it was made from", handler: layerMaskTool },
  ],
  Panel,
  activate: () => lifecycle.push({ id: "animate", ev: "activate", at: performance.now() }),
  deactivate: () => lifecycle.push({ id: "animate", ev: "deactivate", at: performance.now() }),
};
export default mode;
