// V5.1: a mode can take over the right sidebar (the scene list + properties) while a tool of its own is open - 3D Motion's settings
// (owner 2026-12-06: "show the widget and the settings in the right hand sidebar"). Returns the fallback when it does not want it.
import type React from "react";
export const rightSlot: { C: null | ((p: { fallback: React.ReactNode }) => React.ReactElement) } = { C: null };
