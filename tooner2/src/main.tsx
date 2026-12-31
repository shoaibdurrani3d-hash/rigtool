import { createRoot } from "react-dom/client";
import App from "./ui/App";
import { Guard } from "./ui/guard";
import "./ui/app.css";
import { fontsChanged, loadBuiltinFonts, onFontsChanged } from "./core/fonts";
import { clearTextMeasures } from "./core/geom";

// the built-in fonts: when they are in, text is measured again and the picture redrawn
onFontsChanged(() => { clearTextMeasures(); (window as unknown as { __t2redraw?: () => void }).__t2redraw?.(); });
void loadBuiltinFonts(document.fonts).then(fontsChanged);

createRoot(document.getElementById("root")!).render(<Guard name="Tooner" whole><App /></Guard>);
