// Camera mode (H3): the scene camera with parallax by depth (0 = fixed to the picture, 1 = main plane, above 1 = in front). The tool and the
// panel: ui/cameraPanel.tsx; the camera itself: core/camera.ts.
import { CameraPanel, cameraTool } from "../ui/cameraPanel";
import type { ModeModule } from "./registry";

const mode: ModeModule = { id: "camera", start: "camera", tools: [{ id: "camera", label: "Camera", key: "C", icon: "🎥", hint: "Drag = move the camera, wheel = zoom", handler: cameraTool }, { id: "select", label: "Select", key: "V", hint: "Select and move shapes" }], Panel: CameraPanel };
export default mode;
